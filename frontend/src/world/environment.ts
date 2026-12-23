/**
 * Streaming geospatial environment for the unlimited Bloodlink flight world.
 *
 * Renders deterministic terrain chunks, mapped campus buildings,
 * carved water bodies, a bright daylight sky dome, clouds and rain.
 * Chunk generation is budgeted so the flight loop stays responsive. Positions
 * are kept in metres relative to a floating origin to retain precision during
 * effectively unlimited exploration.
 */
import * as THREE from 'three';
import {
  CHUNK_SEGMENTS, CHUNK_SIZE_M, WATER_LEVEL_M, createRegionProfile, terrainHeightAt, sampleTerrain,
  type RegionProfile,
} from './terrain';
import {
  sampleWeather, skyPalette, sunDirection, daylightFactor, weatherPreset, type WeatherPresetId,
} from './weather';
import { campusCoverage,campusPadLift } from './mustCampus';
import type { GroundLights } from './groundLights';
import { campusChunkMesh } from './mustCampusMeshes';
import { ORIGIN_REBASE_M, localToGeo, type GeoPoint, type RegionKind } from './geo';
import { qualityProfile, resolveEnvironmentQuality, type EnvironmentQuality, type EnvironmentQualityProfile, type ResolvedEnvironmentQuality } from './quality';
import { createGroundTextures, type GroundTextures } from './groundTextures';
import { GrassField } from './grass';
import { campusVegetationChunk, createVegetationMaterials, regionalVegetationChunk, type VegetationChunk, type VegetationMaterials } from './vegetation';

export const WORLD_CHUNK_RADIUS = 3;
export const WORLD_LOD_FAR_DENSITY = 0.38;

export interface EnvironmentSettings {
  enabled: boolean;
  locationId: string;
  label: string;
  lat: number;
  lng: number;
  kind: RegionKind;
  weatherId: WeatherPresetId;
  timeHours: number;
  /** Environment-only visual quality; never changes flight physics or landing surfaces. */
  quality?: EnvironmentQuality;
}

export interface EnvironmentStats {
  chunksLoaded: number;
  chunksPending: number;
  chunksBuilt: number;
  chunksDisposed: number;
  trees: number;
  grassTufts: number;
  quality: ResolvedEnvironmentQuality;
  buildings: number;
  lastChunkMs: number;
  originX: number;
  originZ: number;
  groundM: number;
  geo: GeoPoint;
  locationLabel: string;
  weatherLabel: string;
  profileKind: RegionKind;
}

export interface EnvironmentFrameInfo {
  originX: number;
  originZ: number;
  groundM: number;
}

interface ChunkRecord {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  terrain: THREE.Mesh;
  trees: number;
  buildings: number;
  campusMesh?: THREE.Mesh;
  vegetation?: VegetationChunk;
  grass?: THREE.Mesh;
}

interface CloudField {
  angle: number;
  radiusM: number;
  heightM: number;
  sizeM: number;
  shade: number;
  speed: number;
}

function toColor(rgb: readonly number[], target: THREE.Color): THREE.Color {
  return target.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

function wrap(value: number, span: number): number {
  const s = span * 2;
  return ((value + span) % s + s) % s - span;
}

function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class WorldEnvironment {
  readonly group = new THREE.Group();
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly unitsPerMeter: number;
  private readonly lights: {
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
  };

  private profile: RegionProfile | null = null;
  private profileKey = '';
  private origin = { x: 0, z: 0 };
  private active = false;

  private readonly chunks = new Map<string, ChunkRecord>();
  private chunkCenter = '';
  private queue: { cx: number; cz: number; distance: number }[] = [];
  private chunksBuilt = 0;
  private chunksDisposed = 0;
  private lastChunkMs = 0;
  private lastStatsAt = 0;
  private statsCallback: ((stats: EnvironmentStats) => void) | null = null;

  private readonly terrainMaterial: THREE.MeshStandardMaterial;
  private groundTextures: GroundTextures;
  private readonly vegetationMaterials: VegetationMaterials;
  private readonly grassField: GrassField;
  private quality: EnvironmentQualityProfile;
  private resolvedQuality: ResolvedEnvironmentQuality;

  private readonly sky: THREE.Mesh;
  private readonly groundLights?: GroundLights;
  private readonly skyUniforms: {
    topColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    sunColor: { value: THREE.Color };
    sunDirection: { value: THREE.Vector3 };
    night: {value:number};
    moonDirection: {value:THREE.Vector3};
    stars: {value:number};
  };
  private readonly fog: THREE.Fog;
  private readonly sunVector = { x: 0.4, y: 0.8, z: 0.3 };

  private readonly waterGeometry: THREE.PlaneGeometry;
  private readonly waterMaterial: THREE.MeshStandardMaterial;

  private readonly cloudGroup = new THREE.Group();
  private readonly clouds: THREE.Sprite[] = [];
  private readonly cloudField: CloudField[] = [];
  private readonly cloudTexture: THREE.CanvasTexture;
  private readonly cloudColors = { color: new THREE.Color(), shadow: new THREE.Color() };

  private readonly rain: THREE.Points;
  private readonly rainGeometry: THREE.BufferGeometry;
  private readonly rainMaterial: THREE.PointsMaterial;
  private readonly rainMeta: { x: number; y: number; z: number; speed: number }[] = [];
  private readonly rainCount = 1800;

  private readonly drone = { xM: 0, zM: 0, altitudeM: 0, strength: 0 };
  private readonly tempColor = new THREE.Color();


  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    unitsPerMeter: number,
    lights: {
      hemi: THREE.HemisphereLight;
      key: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
      rim: THREE.DirectionalLight;
    },
    groundLights?:GroundLights,
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.unitsPerMeter = unitsPerMeter;
    this.lights = lights;
    this.groundLights=groundLights;

    this.group.name = 'Streaming world';
    // Every child (terrain, trees, buildings, water and rebased positions)
    // is authored in metres. The aircraft and camera use scene units.
    this.group.scale.setScalar(this.unitsPerMeter);
    this.group.visible = false;
    scene.add(this.group);

    this.resolvedQuality = resolveEnvironmentQuality('Auto', {
      coarsePointer: typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches,
      smallViewport: typeof window !== 'undefined' && window.innerWidth < 820,
    });
    this.quality = qualityProfile(this.resolvedQuality);
    this.groundTextures = createGroundTextures(this.quality.terrainTextureSize, this.quality.textureAnisotropy);
    this.vegetationMaterials = createVegetationMaterials();
    this.grassField = new GrassField();
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.groundTextures.map,
      normalMap: this.groundTextures.normalMap,
      roughnessMap: this.groundTextures.roughnessMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.96,
      metalness: 0,
    });

    groundLights?.attach(this.terrainMaterial);
    // Daylight sky dome with a warm sun disc and horizon haze.
    this.skyUniforms = {
      topColor: { value: new THREE.Color() },
      horizonColor: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDirection: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
      night:{value:0}, stars:{value:0},
      moonDirection:{value:new THREE.Vector3(Math.random()-.5,.35+Math.random()*.4,Math.random()-.5).normalize()},
    };
    const skyGeometry = new THREE.SphereGeometry(16000, 32, 18);
    const skyMaterial = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDirection;
        void main() {
          vDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        uniform vec3 moonDirection;
        uniform float night,stars;
        float starHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        varying vec3 vDirection;
        void main() {
          vec3 dir = normalize(vDirection);
          float h = clamp(dir.y, 0.0, 1.0);
          float blend = pow(1.0 - h, 2.4);
          vec3 col = mix(topColor, horizonColor, blend);
          float sunHeight = normalize(sunDirection).y;
          float twilight = (1.0 - smoothstep(0.0, 0.32, abs(sunHeight))) * (1.0 - night);
          vec3 hazeColor = mix(horizonColor, sunColor, twilight * 0.42);
          col += hazeColor * pow(1.0 - h, 7.0) * 0.14;
          float sunDot = max(dot(dir, normalize(sunDirection)), 0.0);
          float disc = pow(sunDot, 900.0);
          float halo = pow(sunDot, 28.0) * 0.22;
          float aureole = pow(sunDot, 6.0) * (0.05 + twilight * 0.10);
          col += sunColor * (disc * 1.6 + halo + aureole)*(1.0-night);
          if(night>0.0 && dir.y>0.0){
            vec2 uv=vec2(atan(dir.z,dir.x)/6.283185,asin(dir.y)/3.14159)*vec2(480.0,240.0);
            vec2 cell=floor(uv), offset=vec2(starHash(cell+9.0),starHash(cell+25.0))*.6+.2;
            float star=step(.985,starHash(cell))*(1.0-smoothstep(.025,.16,length(fract(uv)-offset)));
            col+=vec3(.72,.83,1.0)*star*stars*night*1.8;
            float moonDot=dot(dir,moonDirection);
            col+=vec3(.85,.89,1.0)*night*stars*(smoothstep(.99965,.99982,moonDot)*1.5+pow(max(moonDot,0.0),450.0)*.035);
          }
          if (dir.y < 0.0) col = mix(col, horizonColor * 0.82, clamp(-dir.y * 4.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(skyGeometry, skyMaterial);
    this.sky.name = 'Daylight sky dome';
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    this.sky.visible = false;
    scene.add(this.sky);
    this.fog = new THREE.Fog(0xbfd9ee, 800, 4000);

    // Large water surface at the carved water level; dry terrain hides it.
    this.waterMaterial = new THREE.MeshStandardMaterial({
      color: 0x2f7da6, roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.88,
      depthWrite: false,
    });
    this.waterGeometry = new THREE.PlaneGeometry(CHUNK_SIZE_M, CHUNK_SIZE_M, 1, 1);

    // Cloud sprites share one soft canvas texture.
    this.cloudTexture = this.makeCloudTexture();
    this.createClouds();

    // Rain point cloud around the camera.
    this.rainGeometry = new THREE.BufferGeometry();
    const rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i += 1) {
      const x = (hash(i, 1, 71) - 0.5) * 46;
      const y = hash(i, 2, 71) * 26;
      const z = (hash(i, 3, 71) - 0.5) * 46;
      const speed = 9 + hash(i, 4, 71) * 9;
      this.rainMeta.push({ x, y, z, speed });
      rainPositions[i * 3] = 0;
      rainPositions[i * 3 + 1] = -9999;
      rainPositions[i * 3 + 2] = 0;
    }
    this.rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    this.rainMaterial = new THREE.PointsMaterial({
      color: 0xd4e6f7, size: 0.16 * unitsPerMeter, sizeAttenuation: true, transparent: true, opacity: 0.55,
      depthWrite: false, fog: true,
    });
    this.rain = new THREE.Points(this.rainGeometry, this.rainMaterial);
    this.rain.name = 'Rain';
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
  }

  private makeCloudTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      const blobs = [
        [44, 72, 34], [66, 56, 40], [90, 70, 32], [60, 80, 36], [80, 84, 28],
      ];
      for (const [cx, cy, r] of blobs) {
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, 'rgba(255,255,255,0.92)');
        g.addColorStop(0.55, 'rgba(255,255,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createClouds(): void {
    this.cloudGroup.name = 'Clouds';
    this.cloudGroup.visible = false;
    this.scene.add(this.cloudGroup);
    const count = 64;
    for (let i = 0; i < count; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: this.cloudTexture, transparent: true, depthWrite: false, fog: false, opacity: 0,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      this.cloudGroup.add(sprite);
      this.clouds.push(sprite);
      this.cloudField.push({
        angle: hash(i, 11, 17) * Math.PI * 2,
        radiusM: 150 + Math.sqrt(hash(i, 12, 17)) * 1450,
        heightM: 300 + hash(i, 13, 17) * 520,
        sizeM: 95 + hash(i, 14, 17) * 190,
        shade: 0.72 + hash(i, 15, 17) * 0.28,
        speed: 0.65 + hash(i, 16, 17) * 0.7,
      });
    }
  }

  setStatsCallback(callback: ((stats: EnvironmentStats) => void) | null): void {
    this.statsCallback = callback;
  }

  /** Read-only flight telemetry for visual-only grass downwash; never affects physics. */
  setRotorDownwash(xM: number, zM: number, altitudeM: number, strength: number): void {
    this.drone.xM = xM;
    this.drone.zM = zM;
    this.drone.altitudeM = altitudeM;
    this.drone.strength = strength;
  }

  hasPendingChunks(): boolean { return this.queue.length>0; }

  getSunDirection(): { x: number; y: number; z: number } {
    return this.sunVector;
  }

  groundHeightM(xM: number, zM: number): number {
    return this.profile ? (this.profile.campus && campusCoverage(xM,zM) ? terrainHeightAt(this.profile,xM,zM) : Math.max(WATER_LEVEL_M, terrainHeightAt(this.profile, xM, zM))) : 0;
  }

  /** Render-only support plane: the marked campus pad is above its terrain. */
  landingSurfaceHeightM(xM:number,zM:number,includePaint=false):number {
    return this.groundHeightM(xM,zM)+(this.profile?.campus?campusPadLift(xM,zM,includePaint):0);
  }

  private profileKeyFor(settings: EnvironmentSettings): string {
    return `${settings.locationId},${settings.lat.toFixed(6)},${settings.lng.toFixed(4)},${settings.kind}`;
  }

  deactivate(): void {
    if (!this.active) return;
    this.active = false;
    this.group.visible = false;
    this.sky.visible = false;
    this.cloudGroup.visible = false;
    this.rain.visible = false;
  }

  update(
    settings: EnvironmentSettings,
    xM: number,
    zM: number,
    simTimeSec: number,
  ): EnvironmentFrameInfo {
    if (!settings.enabled) {
      this.deactivate();
      return { originX: xM, originZ: zM, groundM: 0 };
    }

    this.active = true;
    this.group.visible = true;
    this.sky.visible = true;

    const resolved = resolveEnvironmentQuality(settings.quality, {
      coarsePointer: typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches,
      smallViewport: typeof window !== 'undefined' && window.innerWidth < 820,
    });
    if (resolved !== this.resolvedQuality) {
      this.resolvedQuality = resolved;
      this.quality = qualityProfile(resolved);
      this.groundTextures.dispose();
      this.groundTextures = createGroundTextures(this.quality.terrainTextureSize, this.quality.textureAnisotropy);
      this.terrainMaterial.map = this.groundTextures.map;
      this.terrainMaterial.normalMap = this.groundTextures.normalMap;
      this.terrainMaterial.roughnessMap = this.groundTextures.roughnessMap;
      this.terrainMaterial.needsUpdate = true;
      this.clearChunks();
    }

    const key = this.profileKeyFor(settings);
    if (key !== this.profileKey) {
      this.profileKey = key;
      this.profile = createRegionProfile({ id:settings.locationId, lat: settings.lat, lng: settings.lng, kind: settings.kind });
      this.clearChunks();
      this.origin = { x: xM, z: zM };
    }

    if (Math.hypot(xM - this.origin.x, zM - this.origin.z) >= ORIGIN_REBASE_M) {
      this.origin = { x: xM, z: zM };
    }
    const originX = this.origin.x;
    const originZ = this.origin.z;

    // Streaming: request nearby chunks, build within a frame budget, unload distant ones.
    const pCx = Math.floor(xM / CHUNK_SIZE_M);
    const pCz = Math.floor(zM / CHUNK_SIZE_M);
    // Rebuild the request list only when entering a different chunk.
    // Never re-append existing requests: that formerly duplicated pending work every frame.
    const center = `${pCx},${pCz}`;
    if (center !== this.chunkCenter) {
      this.chunkCenter = center;
      const wanted = new Set<string>();
      this.queue = [];
      const radius = this.quality.chunkRadius;
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.hypot(dx, dz) > radius + 0.25) continue;
          const cx = pCx + dx, cz = pCz + dz;
          const chunkKey = `${cx},${cz}`;
          wanted.add(chunkKey);
          if (!this.chunks.has(chunkKey)) {
            const nearX = Math.max(cx * CHUNK_SIZE_M, Math.min(xM, (cx + 1) * CHUNK_SIZE_M));
            const nearZ = Math.max(cz * CHUNK_SIZE_M, Math.min(zM, (cz + 1) * CHUNK_SIZE_M));
            const distance = Math.hypot(nearX - xM, nearZ - zM);
            this.queue.push({ cx, cz, distance });
          }
        }
      }
      this.queue.sort((a, b) => a.distance - b.distance);
      for (const [chunkKey, record] of this.chunks) {
        if (!wanted.has(chunkKey)) {
          this.disposeChunk(record);
          this.chunks.delete(chunkKey);
          this.chunksDisposed += 1;
        }
      }
    }

    const budgetStart = performance.now();
    let builtThisFrame = 0;
    while (this.queue.length && builtThisFrame < 1 && performance.now() - budgetStart < 5) {
      const item = this.queue.shift()!;
      const chunkKey = `${item.cx},${item.cz}`;
      if (this.chunks.has(chunkKey)) continue;
      const record = this.buildChunk(item.cx, item.cz, item.distance);
      this.chunks.set(chunkKey, record);
      this.chunksBuilt += 1;
      builtThisFrame += 1;
    }

    for (const record of this.chunks.values()) {
      record.group.position.set(
        record.cx * CHUNK_SIZE_M - originX,
        0,
        record.cz * CHUNK_SIZE_M - originZ,
      );
    }

    // Atmosphere, weather, lighting and sky.
    const preset = weatherPreset(settings.weatherId);
    const weather = sampleWeather(settings.weatherId, simTimeSec, this.profile?.seed ?? 7);
    const palette = skyPalette(settings.timeHours, preset);
    const sun = sunDirection(settings.timeHours);
    this.sunVector.x = sun.x; this.sunVector.y = sun.y; this.sunVector.z = sun.z;

    toColor(palette.top, this.skyUniforms.topColor.value);
    toColor(palette.horizon, this.skyUniforms.horizonColor.value);
    toColor(palette.sun, this.skyUniforms.sunColor.value);
    this.skyUniforms.sunDirection.value.set(sun.x, sun.y, sun.z);
    const night=daylightFactor(settings.timeHours)<.1;
    this.skyUniforms.night.value=night?1:0;
    this.skyUniforms.stars.value=1-weather.cloudCover*.82;

    this.scene.background = this.skyUniforms.horizonColor.value;
    const fogFarM = Math.max(180, Math.min(900, preset.visibilityM * 0.12));
    this.fog.color.setRGB(palette.fog[0], palette.fog[1], palette.fog[2], THREE.SRGBColorSpace);
    this.fog.near = fogFarM * 0.24 * this.unitsPerMeter;
    this.fog.far = fogFarM * this.unitsPerMeter;
    this.scene.fog = this.fog;
    this.renderer.toneMappingExposure = palette.exposure;

    this.lights.key.color.setRGB(palette.sun[0], palette.sun[1], palette.sun[2], THREE.SRGBColorSpace);
    this.lights.key.intensity = palette.sunIntensity;
    this.lights.hemi.color.setRGB(palette.hemiSky[0], palette.hemiSky[1], palette.hemiSky[2], THREE.SRGBColorSpace);
    this.lights.hemi.groundColor.setRGB(palette.hemiGround[0], palette.hemiGround[1], palette.hemiGround[2], THREE.SRGBColorSpace);
    this.lights.hemi.intensity = palette.hemiIntensity;
    this.lights.fill.color.setRGB(palette.hemiSky[0], palette.hemiSky[1], palette.hemiSky[2], THREE.SRGBColorSpace);
    this.lights.fill.intensity = 1.0 * (0.15 + 0.85 * palette.hemiIntensity / 1.55);
    this.lights.rim.color.setRGB(palette.sun[0], palette.sun[1], palette.sun[2], THREE.SRGBColorSpace);
    this.lights.rim.intensity = 1.20 * (0.12 + 0.88 * palette.hemiIntensity / 1.55);

    this.waterMaterial.opacity = 0.86;
    this.waterMaterial.roughness = 0.16 + Math.max(preset.rain, preset.fog) * 0.25;

    this.updateClouds(weather, palette, xM, zM, originX, originZ, simTimeSec);
    this.updateRain(weather, xM, zM, originX, originZ, simTimeSec);
    this.grassField.update(
      weather, simTimeSec,
      this.drone.xM, this.drone.zM, this.drone.altitudeM, this.drone.strength,
      daylightFactor(settings.timeHours),
    );

    const groundM = this.groundHeightM(xM, zM);
    const now = performance.now();
    if (this.statsCallback && now - this.lastStatsAt > 500) {
      this.lastStatsAt = now;
      const stats: EnvironmentStats = {
        chunksLoaded: this.chunks.size,
        chunksPending: this.queue.length,
        chunksBuilt: this.chunksBuilt,
        chunksDisposed: this.chunksDisposed,
        trees: this.countTrees(),
        grassTufts: this.countGrassTufts(),
        quality: this.resolvedQuality,
        buildings: this.countBuildings(),
        lastChunkMs: Math.round(this.lastChunkMs * 10) / 10,
        originX,
        originZ,
        groundM,
        geo: localToGeo({ lat: settings.lat, lng: settings.lng }, xM, zM),
        locationLabel: settings.label,
        weatherLabel: preset.label,
        profileKind: settings.kind,
      };
      this.statsCallback(stats);
    }
    return { originX, originZ, groundM };
  }

  /** Called after the final orbit/onboard camera has been positioned this frame. */
  syncCamera(camera: THREE.Camera): void {
    if (this.active) {
      this.sky.position.copy(camera.position);
      this.rain.position.y = camera.position.y;
    }
  }

  private countTrees(): number {
    let total = 0;
    for (const record of this.chunks.values()) total += record.trees;
    return total;
  }

  private countGrassTufts(): number {
    let total = 0;
    for (const record of this.chunks.values()) {
      const geometry = record.grass?.geometry;
      if (geometry instanceof THREE.InstancedBufferGeometry) total += geometry.instanceCount;
    }
    return total;
  }

  private countBuildings(): number {
    let total = 0;
    for (const record of this.chunks.values()) total += record.buildings;
    return total;
  }

  private updateClouds(
    weather: ReturnType<typeof sampleWeather>,
    palette: ReturnType<typeof skyPalette>,
    xM: number,
    zM: number,
    originX: number,
    originZ: number,
    simTimeSec: number,
  ): void {
    const cover = Math.max(0, Math.min(1, weather.cloudCover));
    const visibleCount = Math.min(this.quality.cloudCount, Math.ceil(cover * this.clouds.length * 1.1));
    this.cloudGroup.visible = visibleCount > 0;
    const windRad = weather.effectiveWindDirDeg * Math.PI / 180;
    const windX = Math.sin(windRad) * weather.effectiveWindMS;
    const windZ = -Math.cos(windRad) * weather.effectiveWindMS;
    toColor(palette.sun, this.cloudColors.color);
    toColor(palette.horizon, this.cloudColors.shadow);
    const playerSceneX = (xM - originX) * this.unitsPerMeter;
    const playerSceneZ = (zM - originZ) * this.unitsPerMeter;
    const spanM = 1500;
    for (let i = 0; i < this.clouds.length; i += 1) {
      const sprite = this.clouds[i];
      const field = this.cloudField[i];
      if (i >= visibleCount) { sprite.visible = false; continue; }
      sprite.visible = true;
      const driftX = windX * simTimeSec * field.speed * 0.45;
      const driftZ = windZ * simTimeSec * field.speed * 0.45;
      const baseX = Math.cos(field.angle) * field.radiusM;
      const baseZ = Math.sin(field.angle) * field.radiusM;
      const relX = wrap(baseX + driftX - xM, spanM);
      const relZ = wrap(baseZ + driftZ - zM, spanM);
      const heightM = field.heightM + Math.sin(simTimeSec * 0.03 + i) * 14;
      sprite.position.set(
        playerSceneX + relX * this.unitsPerMeter,
        heightM * this.unitsPerMeter,
        playerSceneZ + relZ * this.unitsPerMeter,
      );
      const size = field.sizeM * this.unitsPerMeter;
      sprite.scale.set(size, size * 0.56, 1);
      const material = sprite.material as THREE.SpriteMaterial;
      material.color.copy(this.cloudColors.color).lerp(this.cloudColors.shadow, 0.25 + (1 - palette.sunIntensity / 3.1) * 0.4);
      material.opacity = Math.min(0.92, 0.22 + cover * 0.78) * field.shade;
      if(palette.sunIntensity<.5)material.color.multiplyScalar(.22);
      material.rotation = (i % 7) * 0.2;
    }
  }

  private updateRain(
    weather: ReturnType<typeof sampleWeather>,
    xM: number,
    zM: number,
    originX: number,
    originZ: number,
    simTimeSec: number,
  ): void {
    const active = weather.rain > 0.04;
    this.rain.visible = active;
    if (!active) return;
    const attr = this.rainGeometry.getAttribute('position') as THREE.BufferAttribute;
    const positions = attr.array as Float32Array;
    const playerSceneX = (xM - originX) * this.unitsPerMeter;
    const playerSceneZ = (zM - originZ) * this.unitsPerMeter;
    const windRad = weather.effectiveWindDirDeg * Math.PI / 180;
    const windX = Math.sin(windRad) * weather.effectiveWindMS * 0.35;
    const windZ = -Math.cos(windRad) * weather.effectiveWindMS * 0.35;
    const amount = Math.max(0, Math.min(1, weather.rain));
    const shown = Math.min(this.quality.rainCount, Math.floor(this.rainCount * Math.min(1, 0.35 + amount * 0.65)));
    for (let i = 0; i < this.rainCount; i += 1) {
      const meta = this.rainMeta[i];
      if (i >= shown) {
        positions[i * 3 + 1] = -9999;
        continue;
      }
      const fall = (meta.y - simTimeSec * meta.speed) % 26;
      const y = ((fall + 26) % 26) + 1;
      const drift = (simTimeSec * 3.5) % 46;
      const dx = wrap(meta.x + windX * 2 + drift * windX * 0.15, 23);
      const dz = wrap(meta.z + windZ * 2 + drift * windZ * 0.15, 23);
      positions[i * 3] = playerSceneX + dx * this.unitsPerMeter;
      positions[i * 3 + 1] = -6 * this.unitsPerMeter + y * this.unitsPerMeter;
      positions[i * 3 + 2] = playerSceneZ + dz * this.unitsPerMeter;
    }
    attr.needsUpdate = true;
    this.rainMaterial.opacity = 0.35 + amount * 0.35;
  }

  private buildChunk(cx: number, cz: number, distanceM: number): ChunkRecord {
    const started = performance.now();
    const profile = this.profile!;
    const startX = cx * CHUNK_SIZE_M;
    const startZ = cz * CHUNK_SIZE_M;
    const group = new THREE.Group();
    group.name = `Chunk ${cx},${cz}`;

    const n = CHUNK_SEGMENTS;
    const size = CHUNK_SIZE_M;
    const count = (n + 1) * (n + 1);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const samples = new Array(count);
    const color = this.tempColor;

    for (let iz = 0; iz <= n; iz += 1) {
      for (let ix = 0; ix <= n; ix += 1) {
        const index = iz * (n + 1) + ix;
        const lx = (ix / n) * size;
        const lz = (iz / n) * size;
        const wx = startX + lx;
        const wz = startZ + lz;
        const sample = sampleTerrain(profile, wx, wz);
        samples[index] = sample;
        positions[index * 3] = lx;
        positions[index * 3 + 1] = sample.heightM;
        positions[index * 3 + 2] = lz;
        uvs[index*2]=lx/4;uvs[index*2+1]=lz/4;
        color.setRGB(sample.color[0], sample.color[1], sample.color[2], THREE.SRGBColorSpace);
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
      }
    }

    const indices: number[] = [];
    for (let iz = 0; iz < n; iz += 1) {
      for (let ix = 0; ix < n; ix += 1) {
        const a = iz * (n + 1) + ix;
        const b = a + 1;
        const c = a + (n + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const terrainGeometry = new THREE.BufferGeometry();
    terrainGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    terrainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    terrainGeometry.setIndex(indices);
    terrainGeometry.computeVertexNormals();
    terrainGeometry.computeBoundingSphere();
    const terrain = new THREE.Mesh(terrainGeometry, this.terrainMaterial);
    terrain.name = 'Terrain';
    terrain.receiveShadow = true;
    group.add(terrain);
    // Water belongs only to loaded chunks that actually contain submerged terrain.
    // A single world-wide water plane otherwise fills unloaded land with false ocean.
    if (!profile.campus && samples.some(sample => sample.water)) {
      const water = new THREE.Mesh(this.waterGeometry, this.waterMaterial);
      water.name = 'Chunk water surface';
      water.rotation.x = -Math.PI / 2;
      water.position.set(size / 2, WATER_LEVEL_M, size / 2);
      water.renderOrder = 2;
      group.add(water);
    }

    group.position.set(startX - this.origin.x, 0, startZ - this.origin.z);
    this.group.add(group);
    const campus = profile.campus ? campusChunkMesh(profile, startX, startZ) : null;
    if (campus?.mesh) {
      this.groundLights?.attach(campus.mesh.material as THREE.MeshStandardMaterial);
      group.add(campus.mesh);
    }
    const vegetation = profile.campus
      ? campusVegetationChunk(profile, startX, startZ, this.quality, this.vegetationMaterials)
      : regionalVegetationChunk(profile, startX, startZ, this.quality, this.vegetationMaterials);
    if (vegetation.bark) group.add(vegetation.bark);
    if (vegetation.foliage) group.add(vegetation.foliage);
    const grass = this.grassField.buildChunk(
      profile, startX, startZ, this.quality,
      distanceM <= this.quality.grassRangeM,
    );
    if (grass) group.add(grass);
    this.lastChunkMs = performance.now() - started;
    return {
      campusMesh: campus?.mesh ?? undefined,
      vegetation,
      grass: grass ?? undefined,
      key: `${cx},${cz}`,
      cx,
      cz,
      group,
      terrain,
      trees: vegetation.trees,
      buildings: campus?.buildings ?? 0,
    };
  }

  private disposeChunk(record: ChunkRecord): void {
    this.group.remove(record.group);
    record.terrain.geometry.dispose();
    if (record.campusMesh) { record.campusMesh.geometry.dispose(); (record.campusMesh.material as THREE.Material).dispose(); }
    record.vegetation?.dispose();
    record.grass?.geometry.dispose();
    record.group.clear();
  }

  private clearChunks(): void {
    for (const record of this.chunks.values()) {
      this.disposeChunk(record);
      this.chunksDisposed += 1;
    }
    this.chunks.clear();
    this.chunkCenter = '';
    this.queue = [];
  }

  dispose(): void {
    this.clearChunks();
    this.scene.remove(this.group);
    this.scene.remove(this.sky);
    this.scene.remove(this.cloudGroup);
    this.scene.remove(this.rain);
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.waterGeometry.dispose();
    this.waterMaterial.dispose();
    this.terrainMaterial.dispose();
    this.groundTextures.dispose();
    this.vegetationMaterials.bark.dispose();
    this.vegetationMaterials.foliage.dispose();
    this.grassField.dispose();
    this.cloudTexture.dispose();
    for (const sprite of this.clouds) {
      (sprite.material as THREE.SpriteMaterial).dispose();
    }
    this.rainGeometry.dispose();
    this.rainMaterial.dispose();
    this.statsCallback = null;
  }
}

