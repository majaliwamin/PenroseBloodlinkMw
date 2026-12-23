/**
 * Hybrid GPU-animated grass for the Bloodlink natural environment.
 *
 * Instanced blade tufts sway with the sampled visual wind and bend away from
 * the drone's rotor downwash. Downwash uses read-only flight telemetry passed
 * in by the renderer; it never feeds back into flight physics or controls.
 * All geometry and placement are deterministic and chunk-streamed.
 */
import * as THREE from 'three';
import { LAUNCH_CLEARING_M, sampleTerrain, terrainHeightAt, type RegionProfile } from './terrain';
import { campusCoverage, campusClearOfStructures, campusRoadDistance, MUST_ARRIVAL, MUST_PAD_RADIUS, segmentDistance } from './mustCampus';
import { CHUNK_SIZE_M } from './terrain';
import type { EnvironmentQualityProfile } from './quality';
import type { sampleWeather } from './weather';

export interface GrassUniforms {
  uTime: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uWindStrength: { value: number };
  uDroneWorld: { value: THREE.Vector2 };
  uDroneAltitude: { value: number };
  uDroneStrength: { value: number };
  uDaylight: { value: number };
  uRain: { value: number };
}

const VERTEX_SHADER = `
  attribute vec3 aOffset;
  attribute vec4 aParams;    // height, rotation, phase, tint
  attribute vec2 aChunkOrigin;
  varying float vHeight;
  varying float vTint;
  varying vec3 vNormalApprox;
  uniform float uTime;
  uniform vec2 uWindDir;
  uniform float uWindStrength;
  uniform vec2 uDroneWorld;
  uniform float uDroneAltitude;
  uniform float uDroneStrength;
  uniform float uDaylight;
  #include <fog_pars_vertex>

  void main() {
    float h = clamp(position.y, 0.0, 1.0);
    float angle = aParams.y;
    float ca = cos(angle), sa = sin(angle);
    vec3 local = vec3(
      position.x * ca - position.z * sa,
      position.y * aParams.x,
      position.x * sa + position.z * ca
    );
    vec2 worldXZ = aOffset.xz + aChunkOrigin;
    // Sway is smooth across neighbouring tufts and scales with the visual wind.
    float wave = sin(uTime * (1.6 + uWindStrength * 0.28) + dot(aOffset.xz, uWindDir) * 0.14 + aParams.z);
    float gust = sin(uTime * 0.55 + dot(aOffset.xz, uWindDir) * 0.045) * 0.35 + 0.65;
    float windBend = (0.045 + uWindStrength * 0.036) * gust * h * h;
    vec2 sway = uWindDir * (wave * windBend + windBend * 0.65);

    // Rotor downwash visual cone: read-only telemetry, no force on the aircraft.
    vec2 fromDrone = worldXZ - uDroneWorld;
    float dist = length(fromDrone);
    float coneRadius = 6.0 + uDroneAltitude * 0.42;
    float heightFalloff = 1.0 - smoothstep(0.0, 26.0, uDroneAltitude);
    float radial = (1.0 - smoothstep(0.0, coneRadius, dist)) * heightFalloff * uDroneStrength;
    vec2 radialDir = dist > 0.001 ? fromDrone / dist : vec2(cos(aParams.z), sin(aParams.z));
    float ripple = 0.65 + 0.35 * sin(uTime * 8.5 - dist * 1.6 + aParams.z);
    vec2 wash = radialDir * radial * (0.85 + 0.3 * ripple) * h * h;

    local.xz += sway + wash;
    local.y *= 1.0 - radial * 0.52 * h;
    vec3 pos = local + vec3(aOffset.x, aOffset.y, aOffset.z);
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vHeight = h;
    vTint = aParams.w;
    vNormalApprox = normalize(vec3(local.x * 0.4 + sway.x + wash.x, 1.0, local.z * 0.4 + sway.y + wash.y));
    #include <fog_vertex>
  }
`;

const FRAGMENT_SHADER = `
  varying float vHeight;
  varying float vTint;
  varying vec3 vNormalApprox;
  uniform float uDaylight;
  uniform float uRain;
  #include <fog_pars_fragment>

  void main() {
    vec3 base = mix(vec3(0.13, 0.19, 0.07), vec3(0.28, 0.29, 0.10), vTint);
    vec3 tip = mix(vec3(0.35, 0.46, 0.17), vec3(0.58, 0.52, 0.24), vTint);
    vec3 color = mix(base, tip, smoothstep(0.0, 0.95, vHeight));
    float sun = clamp(dot(vNormalApprox, normalize(vec3(0.35, 0.9, 0.2))), 0.2, 1.0);
    color *= (0.62 + 0.48 * sun) * (0.22 + 0.78 * uDaylight);
    color = mix(color, color * vec3(0.86, 0.92, 0.96), uRain * 0.25);
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Three crossed tapered curved blades per tuft, built once and shared by all chunks. */
function createTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const blades = 3;
  for (let b = 0; b < blades; b += 1) {
    const a = b * Math.PI / blades;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz * 0.035, pz = dx * 0.035;
    const mx = dx * 0.055, mz = dz * 0.055;
    const tx = dx * 0.16, tz = dz * 0.16;
    const bl: [number, number, number] = [-px, 0, -pz];
    const br: [number, number, number] = [px, 0, pz];
    const ml: [number, number, number] = [mx - px * 0.55, 0.52, mz - pz * 0.55];
    const mr: [number, number, number] = [mx + px * 0.55, 0.52, mz + pz * 0.55];
    const tip: [number, number, number] = [tx, 1, tz];
    positions.push(...bl, ...br, ...ml, ...br, ...mr, ...ml, ...ml, ...mr, ...tip);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

export class GrassField {
  readonly uniforms: GrassUniforms = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.7, -0.7) },
    uWindStrength: { value: 1.5 },
    uDroneWorld: { value: new THREE.Vector2(0, 0) },
    uDroneAltitude: { value: 0 },
    uDroneStrength: { value: 0 },
    uDaylight: { value: 1 },
    uRain: { value: 0 },
  };
  private readonly material: THREE.ShaderMaterial;
  private readonly baseGeometry: THREE.BufferGeometry;

  constructor() {
    this.baseGeometry = createTuftGeometry();
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.uniforms },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.material.name = 'Hybrid wind grass';
  }

  update(
    weather: ReturnType<typeof sampleWeather>,
    simTimeSec: number,
    droneWorldX: number,
    droneWorldZ: number,
    droneAltitudeM: number,
    downwashStrength: number,
    daylight: number,
  ): void {
    const rad = weather.effectiveWindDirDeg * Math.PI / 180;
    this.uniforms.uTime.value = simTimeSec;
    this.uniforms.uWindDir.value.set(Math.sin(rad), -Math.cos(rad));
    this.uniforms.uWindStrength.value = weather.effectiveWindMS;
    this.uniforms.uDroneWorld.value.set(droneWorldX, droneWorldZ);
    this.uniforms.uDroneAltitude.value = droneAltitudeM;
    this.uniforms.uDroneStrength.value = downwashStrength;
    this.uniforms.uDaylight.value = daylight;
    this.uniforms.uRain.value = weather.rain;
  }

  buildChunk(
    profile: RegionProfile, startX: number, startZ: number,
    quality: EnvironmentQualityProfile, enabled: boolean,
  ): THREE.Mesh | null {
    if (!enabled || quality.grassDensity <= 0) return null;
    const step = quality.id === 'Low' ? 8 : quality.id === 'Medium' ? 5 : quality.id === 'High' ? 3.5 : 2.6;
    const maxTufts = quality.id === 'Low' ? 160 : quality.id === 'Medium' ? 360 : quality.id === 'High' ? 620 : 1000;
    const ix0 = Math.ceil(startX / step), ix1 = Math.floor((startX + CHUNK_SIZE_M) / step);
    const iz0 = Math.ceil(startZ / step), iz1 = Math.floor((startZ + CHUNK_SIZE_M) / step);
    const offsets: number[] = [], params: number[] = [];

    for (let iz = iz0; iz <= iz1 && offsets.length / 3 < maxTufts; iz += 1) {
      for (let ix = ix0; ix <= ix1 && offsets.length / 3 < maxTufts; ix += 1) {
        // Quality scales probability and count without shifting the deterministic grid.
        if (hash(ix, iz, 421) > Math.min(1, quality.grassDensity * 0.78)) continue;
        const x = ix * step + (hash(ix, iz, 431) - 0.5) * step * 0.8;
        const z = iz * step + (hash(ix, iz, 439) - 0.5) * step * 0.8;
        if (x < startX || x >= startX + CHUNK_SIZE_M || z < startZ || z >= startZ + CHUNK_SIZE_M) continue;
        if (Math.hypot(x, z) < LAUNCH_CLEARING_M - 4 || Math.hypot(x - MUST_ARRIVAL.x, z - MUST_ARRIVAL.z) < MUST_PAD_RADIUS + 2) continue;
        let tint = 0.35;
        let y = 0;
        if (campusCoverage(x, z)) {
          if (segmentDistance(x, z, [0, 0], [MUST_ARRIVAL.x, MUST_ARRIVAL.z]) < 3.2) continue;
          if (campusRoadDistance(x, z) < 2.6 || !campusClearOfStructures(x, z, 0.7)) continue;
          y = terrainHeightAt(profile, x, z) + 0.02;
          tint = 0.18 + hash(ix, iz, 449) * 0.35;
        } else {
          const sample = sampleTerrain(profile, x, z);
          if (sample.water || sample.road > 0.2 || sample.biome === 'rock' || sample.buildingDensity > 0.3) continue;
          if (sample.field > 0.65) continue;
          y = sample.heightM + 0.02;
          tint = sample.biome === 'forest' || sample.biome === 'woodland' ? 0.12 + hash(ix, iz, 457) * 0.22 : 0.42 + hash(ix, iz, 463) * 0.48;
        }
        offsets.push(x - startX, y, z - startZ);
        params.push(
          0.32 + hash(ix, iz, 467) * 0.46,
          hash(ix, iz, 479) * Math.PI * 2,
          hash(ix, iz, 487) * Math.PI * 2,
          tint,
        );
      }
    }
    const tufts = offsets.length / 3;
    if (!tufts) return null;
    const chunkOrigins = new Float32Array(tufts * 2);
    for (let i = 0; i < tufts; i += 1) { chunkOrigins[i * 2] = startX; chunkOrigins[i * 2 + 1] = startZ; }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.attributes.position = this.baseGeometry.attributes.position;
    geometry.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
    geometry.setAttribute('aParams', new THREE.InstancedBufferAttribute(new Float32Array(params), 4));
    geometry.setAttribute('aChunkOrigin', new THREE.InstancedBufferAttribute(chunkOrigins, 2));
    geometry.instanceCount = tufts;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(CHUNK_SIZE_M / 2, 4, CHUNK_SIZE_M / 2), CHUNK_SIZE_M);
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'Wind grass';
    mesh.frustumCulled = true;
    return mesh;
  }

  dispose(): void {
    this.baseGeometry.dispose();
    this.material.dispose();
  }
}
