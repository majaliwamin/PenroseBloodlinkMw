/**
 * Streaming geospatial environment for the unlimited Bloodlink flight world.
 *
 * Renders deterministic terrain chunks, instanced vegetation and settlement
 * buildings, carved water bodies, a bright daylight sky dome, clouds and rain.
 * Chunk generation is budgeted so the flight loop stays responsive. Positions
 * are kept in metres relative to a floating origin to retain precision during
 * effectively unlimited exploration.
 */
import * as THREE from 'three';
import {
  CHUNK_SEGMENTS, CHUNK_SIZE_M, WATER_LEVEL_M, LAUNCH_CLEARING_M, createRegionProfile, terrainHeightAt, sampleTerrain, slopeAt,
  type RegionProfile,
} from './terrain';
import {
  sampleWeather, skyPalette, sunDirection, weatherPreset, type WeatherPresetId,
} from './weather';
import { campusCoverage, campusClearOfStructures } from './mustCampus';
import { campusChunkMesh } from './mustCampusMeshes';
import { ORIGIN_REBASE_M, localToGeo, type GeoPoint, type RegionKind } from './geo';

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
}

export interface EnvironmentStats {
  chunksLoaded: number;
  chunksPending: number;
  chunksBuilt: number;
  chunksDisposed: number;
  trees: number;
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
  instanced: THREE.InstancedMesh[];
  trees: number;
  buildings: number;
  campusMesh?: THREE.Mesh;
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

  private readonly terrainTexture: THREE.DataTexture;
  private readonly terrainMaterial: THREE.MeshStandardMaterial;
  private readonly trunkMaterial: THREE.MeshStandardMaterial;
  private readonly canopyMaterial: THREE.MeshStandardMaterial;
  private readonly wallMaterial: THREE.MeshStandardMaterial;
  private readonly roofMaterial: THREE.MeshStandardMaterial;
  private readonly trunkGeometry: THREE.BufferGeometry;
  private readonly canopyGeometry: THREE.BufferGeometry;
  private readonly boxGeometry: THREE.BufferGeometry;
  private readonly roofGeometry: THREE.BufferGeometry;

  private readonly sky: THREE.Mesh;
  private readonly skyUniforms: {
    topColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    sunColor: { value: THREE.Color };
    sunDirection: { value: THREE.Vector3 };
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
  private readonly rainCount = 1200;

  private readonly tempColor = new THREE.Color();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempPos = new THREE.Vector3();
  private readonly tempScale = new THREE.Vector3();
  private readonly tempEuler = new THREE.Euler();

  private readonly treeCanopyColors = [
    '#2f5a2c', '#3d6a31', '#4e7a37', '#5d8440', '#6b8c46', '#385f38', '#7c8a45',
  ].map((hex) => new THREE.Color(hex));
  private readonly trunkColors = ['#5b4633', '#66513b', '#4e3d2e', '#705a41'].map((hex) => new THREE.Color(hex));
  private readonly wallColors = ['#d8c9ab', '#c4a882', '#b9865b', '#d7bda1', '#e3ddd0', '#a98b66', '#9e8d7a']
    .map((hex) => new THREE.Color(hex));
  private readonly roofColors = ['#8c4a34', '#a1553a', '#6f6a63', '#9c8a6c', '#7a4a3a', '#5e6a6c'].map((hex) => new THREE.Color(hex));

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
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.unitsPerMeter = unitsPerMeter;
    this.lights = lights;

    this.group.name = 'Streaming world';
    // Every child (terrain, trees, buildings, water and rebased positions)
    // is authored in metres. The aircraft and camera use scene units.
    this.group.scale.setScalar(this.unitsPerMeter);
    this.group.visible = false;
    scene.add(this.group);

    // Shared geometry (instanced meshes keep local coordinates within one chunk).
    this.trunkGeometry = new THREE.CylinderGeometry(0.72, 1, 1, 5, 1);
    this.trunkGeometry.translate(0, 0.5, 0);
    this.canopyGeometry = new THREE.IcosahedronGeometry(1, 1);
    this.boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.boxGeometry.translate(0, 0.5, 0);
    this.roofGeometry = new THREE.ConeGeometry(1, 1, 4, 1);
    this.roofGeometry.rotateY(Math.PI / 4);
    this.roofGeometry.translate(0, 0.5, 0);

    const detailSize=64;
    const detailBytes=new Uint8Array(detailSize*detailSize*4);
    for(let z=0;z<detailSize;z++)for(let x=0;x<detailSize;x++){
      const i=(z*detailSize+x)*4;
      const tint=Math.round(208+47*(.55*hash(x,z,89)+.45*hash(Math.floor(x/4),Math.floor(z/4),101)));
      detailBytes[i]=detailBytes[i+1]=detailBytes[i+2]=tint;detailBytes[i+3]=255;
    }
    this.terrainTexture=new THREE.DataTexture(detailBytes,detailSize,detailSize,THREE.RGBAFormat);
    this.terrainTexture.wrapS=this.terrainTexture.wrapT=THREE.RepeatWrapping;
    this.terrainTexture.magFilter=THREE.LinearFilter;
    this.terrainTexture.minFilter=THREE.LinearMipmapLinearFilter;
    this.terrainTexture.generateMipmaps=true;
    this.terrainTexture.anisotropy=4;
    this.terrainTexture.needsUpdate=true;
    this.terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, map:this.terrainTexture, roughness: 0.96, metalness: 0 });
    this.trunkMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, flatShading: true });
    this.canopyMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, flatShading: true });
    this.wallMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    this.roofMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0, flatShading: true });

    // Daylight sky dome with a warm sun disc and horizon haze.
    this.skyUniforms = {
      topColor: { value: new THREE.Color() },
      horizonColor: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDirection: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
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
        varying vec3 vDirection;
        void main() {
          vec3 dir = normalize(vDirection);
          float h = clamp(dir.y, 0.0, 1.0);
          float blend = pow(1.0 - h, 2.4);
          vec3 col = mix(topColor, horizonColor, blend);
          float sunDot = max(dot(dir, normalize(sunDirection)), 0.0);
          float disc = pow(sunDot, 900.0);
          float halo = pow(sunDot, 28.0) * 0.22;
          col += sunColor * (disc * 1.6 + halo);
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
    const count = 46;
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

  hasPendingChunks(): boolean { return this.queue.length>0; }

  getSunDirection(): { x: number; y: number; z: number } {
    return this.sunVector;
  }

  groundHeightM(xM: number, zM: number): number {
    return this.profile ? (this.profile.campus && campusCoverage(xM,zM) ? terrainHeightAt(this.profile,xM,zM) : Math.max(WATER_LEVEL_M, terrainHeightAt(this.profile, xM, zM))) : 0;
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
      for (let dz = -WORLD_CHUNK_RADIUS; dz <= WORLD_CHUNK_RADIUS; dz += 1) {
        for (let dx = -WORLD_CHUNK_RADIUS; dx <= WORLD_CHUNK_RADIUS; dx += 1) {
          if (Math.hypot(dx, dz) > WORLD_CHUNK_RADIUS + 0.25) continue;
          const cx = pCx + dx, cz = pCz + dz;
          const chunkKey = `${cx},${cz}`;
          wanted.add(chunkKey);
          if (!this.chunks.has(chunkKey)) {
            const distance = Math.hypot((cx + 0.5) * CHUNK_SIZE_M - xM, (cz + 0.5) * CHUNK_SIZE_M - zM);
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
      const record = this.buildChunk(item.cx, item.cz, Math.hypot(item.cx - pCx, item.cz - pCz));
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

    this.scene.background = toColor(palette.horizon, new THREE.Color());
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
    const visibleCount = Math.ceil(cover * this.clouds.length * 1.1);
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
    const shown = Math.floor(this.rainCount * Math.min(1, 0.35 + amount * 0.65));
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

  private buildChunk(cx: number, cz: number, lodDistance: number): ChunkRecord {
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

    // ---- Vegetation (instanced canopy + trunk) ----
    const trunkMatrices: THREE.Matrix4[] = [];
    const canopyMatrices: THREE.Matrix4[] = [];
    const trunkColorList: THREE.Color[] = [];
    const canopyColorList: THREE.Color[] = [];
    const seed = profile.seed;
    const treeCell = 19;
    const perSide = Math.floor(size / treeCell);
    const lodFactor = lodDistance > 1.25 ? WORLD_LOD_FAR_DENSITY : 1;
    for (let gz = 0; gz < perSide; gz += 1) {
      for (let gx = 0; gx < perSide; gx += 1) {
        const h1 = hash(cx * 73 + gx, cz * 91 + gz, seed + 301);
        const h2 = hash(cx * 37 + gx, cz * 59 + gz, seed + 307);
        const h3 = hash(cx * 19 + gx, cz * 43 + gz, seed + 311);
        const h4 = hash(cx * 11 + gx, cz * 13 + gz, seed + 313);
        const lx = (gx + h1) * treeCell;
        const lz = (gz + h2) * treeCell;
        const sample = samples[Math.min(n, Math.round(lz / size * n)) * (n + 1) + Math.min(n, Math.round(lx / size * n))];
        if (sample.water || sample.road > 0.35) continue;
        const density = sample.treeDensity;
        if (density <= 0.04) continue;
        if (h3 > density * 1.05 * lodFactor) continue;
        const wx = startX + lx;
        const wz = startZ + lz;
        if (Math.hypot(wx, wz) < LAUNCH_CLEARING_M || slopeAt(profile, wx, wz, 6) > 0.78) continue;
        const ground = terrainHeightAt(profile, wx, wz);
        if ((!profile.campus||!campusCoverage(wx,wz)) && ground <= WATER_LEVEL_M) continue;
        if(profile.campus&&campusCoverage(wx,wz)&&!campusClearOfStructures(wx,wz,5))continue;
        const conifer = (sample.biome === 'forest' || sample.biome === 'highland' || sample.biome === 'rock') && h4 < 0.34;
        const acacia = !conifer && (sample.moisture < 0.48 || sample.biome === 'grassland') && h4 > 0.55;
        const trunkH = (conifer ? 4.6 : 2.4) + h4 * (conifer ? 6.2 : 4.2);
        const trunkR = 0.13 + h1 * 0.12 + (acacia ? 0.06 : 0);
        const canopyR = (conifer ? 1.3 : acacia ? 2.9 : 1.7) + h2 * (conifer ? 1.0 : 1.7);
        const canopyH = conifer ? canopyR * 2.15 : acacia ? canopyR * 0.55 : canopyR * 1.15;
        const yaw = h1 * Math.PI * 2;
        this.tempQuat.setFromEuler(this.tempEuler.set(0, yaw, 0));
        this.tempPos.set(lx, ground, lz);
        this.tempScale.set(trunkR, trunkH, trunkR);
        trunkMatrices.push(new THREE.Matrix4().compose(this.tempPos, this.tempQuat, this.tempScale));
        this.tempPos.set(lx, ground + trunkH + canopyH * 0.62 - 0.3, lz);
        this.tempScale.set(canopyR * (acacia ? 1.35 : 1), canopyH, canopyR);
        canopyMatrices.push(new THREE.Matrix4().compose(this.tempPos, this.tempQuat, this.tempScale));
        const canopyColor = this.treeCanopyColors[Math.floor(h3 * this.treeCanopyColors.length) % this.treeCanopyColors.length];
        canopyColorList.push(canopyColor.clone().multiplyScalar(0.82 + h4 * 0.32));
        const trunkColor = this.trunkColors[Math.floor(h2 * this.trunkColors.length) % this.trunkColors.length];
        trunkColorList.push(trunkColor.clone().multiplyScalar(0.85 + h4 * 0.25));
      }
    }

    // ---- Rural buildings (instanced walls + pitched roofs) ----
    const wallMatrices: THREE.Matrix4[] = [];
    const roofMatrices: THREE.Matrix4[] = [];
    const wallColorList: THREE.Color[] = [];
    const roofColorList: THREE.Color[] = [];
    const houseCell = 26;
    const housePerSide = Math.floor(size / houseCell);
    let buildings = 0;
    outer: for (let gz = 0; gz < housePerSide; gz += 1) {
      for (let gx = 0; gx < housePerSide; gx += 1) {
        const h1 = hash(cx * 61 + gx, cz * 67 + gz, seed + 401);
        const h2 = hash(cx * 41 + gx, cz * 53 + gz, seed + 409);
        const h3 = hash(cx * 31 + gx, cz * 47 + gz, seed + 419);
        const h4 = hash(cx * 23 + gx, cz * 29 + gz, seed + 421);
        const lx = (gx + h1) * houseCell;
        const lz = (gz + h2) * houseCell;
        const sample = samples[Math.min(n, Math.round(lz / size * n)) * (n + 1) + Math.min(n, Math.round(lx / size * n))];
        if (sample.water || sample.road > 0.3) continue;
        if (sample.buildingDensity <= 0.5) continue;
        if (h3 > (sample.buildingDensity - 0.28) * 1.5) continue;
        const wx = startX + lx;
        const wz = startZ + lz;
        if(profile.campus&&campusCoverage(wx,wz))continue;
        if (Math.hypot(wx, wz) < LAUNCH_CLEARING_M || slopeAt(profile, wx, wz, 5) > 0.34) continue;
        const ground = terrainHeightAt(profile, wx, wz);
        if ((!profile.campus||!campusCoverage(wx,wz)) && ground <= WATER_LEVEL_M) continue;
        if(profile.campus&&campusCoverage(wx,wz)&&!campusClearOfStructures(wx,wz,5))continue;
        const width = 4.2 + h1 * 4.8;
        const depth = 3.8 + h2 * 3.6;
        const wallH = 2.5 + h3 * 2.5;
        const roofH = 1.4 + h4 * 1.8;
        const yaw = (Math.floor(h4 * 4) * Math.PI) / 2 + (h1 - 0.5) * 0.16;
        this.tempQuat.setFromEuler(this.tempEuler.set(0, yaw, 0));
        this.tempPos.set(lx, ground, lz);
        this.tempScale.set(width, wallH, depth);
        wallMatrices.push(new THREE.Matrix4().compose(this.tempPos, this.tempQuat, this.tempScale));
        this.tempPos.set(lx, ground + wallH, lz);
        this.tempScale.set(width * 0.78, roofH, depth * 0.78);
        roofMatrices.push(new THREE.Matrix4().compose(this.tempPos, this.tempQuat, this.tempScale));
        const wallColor = this.wallColors[Math.floor(h2 * this.wallColors.length) % this.wallColors.length];
        wallColorList.push(wallColor.clone().multiplyScalar(0.86 + h4 * 0.24));
        const roofColor = this.roofColors[Math.floor(h3 * this.roofColors.length) % this.roofColors.length];
        roofColorList.push(roofColor.clone().multiplyScalar(0.84 + h1 * 0.24));
        buildings += 1;
        if (buildings >= 48) break outer;
      }
    }

    const instanced: THREE.InstancedMesh[] = [];
    const addInstanced = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      matrices: THREE.Matrix4[],
      instanceColors: THREE.Color[],
      name: string,
    ): void => {
      if (!matrices.length) return;
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      mesh.name = name;
      for (let i = 0; i < matrices.length; i += 1) {
        mesh.setMatrixAt(i, matrices[i]);
        const instanceColor = instanceColors[i];
        if (instanceColor) mesh.setColorAt(i, instanceColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();
      else mesh.frustumCulled = false;
      group.add(mesh);
      instanced.push(mesh);
    };
    addInstanced(this.trunkGeometry, this.trunkMaterial, trunkMatrices, trunkColorList, 'Tree trunks');
    addInstanced(this.canopyGeometry, this.canopyMaterial, canopyMatrices, canopyColorList, 'Tree canopies');
    addInstanced(this.boxGeometry, this.wallMaterial, wallMatrices, wallColorList, 'Building walls');
    addInstanced(this.roofGeometry, this.roofMaterial, roofMatrices, roofColorList, 'Building roofs');

    group.position.set(startX - this.origin.x, 0, startZ - this.origin.z);
    this.group.add(group);
    this.lastChunkMs = performance.now() - started;
    const campus=profile.campus?campusChunkMesh(profile,startX,startZ):null;
    if(campus?.mesh)group.add(campus.mesh);
    return {
      campusMesh:campus?.mesh??undefined,
      key: `${cx},${cz}`,
      cx,
      cz,
      group,
      terrain,
      instanced,
      trees: trunkMatrices.length,
      buildings:buildings+(campus?.buildings??0),
    };
  }

  private disposeChunk(record: ChunkRecord): void {
    this.group.remove(record.group);
    record.terrain.geometry.dispose();
    if(record.campusMesh){record.campusMesh.geometry.dispose();(record.campusMesh.material as THREE.Material).dispose();}
    for (const mesh of record.instanced) mesh.dispose();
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
    this.terrainTexture.dispose();
    this.trunkMaterial.dispose();
    this.canopyMaterial.dispose();
    this.wallMaterial.dispose();
    this.roofMaterial.dispose();
    this.trunkGeometry.dispose();
    this.canopyGeometry.dispose();
    this.boxGeometry.dispose();
    this.roofGeometry.dispose();
    this.cloudTexture.dispose();
    for (const sprite of this.clouds) {
      (sprite.material as THREE.SpriteMaterial).dispose();
    }
    this.rainGeometry.dispose();
    this.rainMaterial.dispose();
    this.statsCallback = null;
  }
}

