import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { WorldEnvironment, type EnvironmentSettings, type EnvironmentStats } from './environment';
import { DEFAULT_LOCATION_ID, locationById } from './geo';
import { CHUNK_SIZE_M, createRegionProfile, terrainHeightAt } from './terrain';
import { campusChunkMesh } from './mustCampusMeshes';
import { createGroundTextures } from './groundTextures';
import { GrassField } from './grass';
import { campusVegetationChunk, createVegetationMaterials, regionalVegetationChunk } from './vegetation';
import {
  ENVIRONMENT_QUALITIES, ENVIRONMENT_QUALITY_PROFILES, qualityProfile, resolveEnvironmentQuality,
} from './quality';
import { DEFAULT_TIME_HOURS, sampleWeather } from './weather';

function makeWorld() {
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => null,
    }),
  });
  let clock = 1000;
  const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const scene = new THREE.Scene();
  const renderer = { toneMappingExposure: 1 } as THREE.WebGLRenderer;
  const lights = {
    hemi: new THREE.HemisphereLight(),
    key: new THREE.DirectionalLight(),
    fill: new THREE.DirectionalLight(),
    rim: new THREE.DirectionalLight(),
  };
  const scale = 2.72 / .62;
  const world = new WorldEnvironment(scene, renderer, scale, lights);
  return { scene, renderer, lights, world, scale, setClock: (v: number) => { clock = v; }, restore: () => now.mockRestore() };
}

function settings(overrides: Partial<EnvironmentSettings> = {}): EnvironmentSettings {
  const location = locationById(DEFAULT_LOCATION_ID);
  return {
    enabled: true, locationId: location.id, label: location.name,
    lat: location.lat, lng: location.lng, kind: location.kind,
    weatherId: 'clear', timeHours: DEFAULT_TIME_HOURS, ...overrides,
  };
}

describe('environment 2.0 quality profiles', () => {
  it('exposes Low/Medium/High/Ultra/Auto with monotonic visual budgets', () => {
    expect([...ENVIRONMENT_QUALITIES]).toEqual(['Auto', 'Low', 'Medium', 'High', 'Ultra']);
    const order = ['Low', 'Medium', 'High', 'Ultra'] as const;
    for (let i = 1; i < order.length; i += 1) {
      const prev = ENVIRONMENT_QUALITY_PROFILES[order[i - 1]];
      const next = ENVIRONMENT_QUALITY_PROFILES[order[i]];
      expect(next.terrainTextureSize).toBeGreaterThanOrEqual(prev.terrainTextureSize);
      expect(next.chunkRadius).toBeGreaterThanOrEqual(prev.chunkRadius);
      expect(next.treeDensity).toBeGreaterThanOrEqual(prev.treeDensity);
      expect(next.grassDensity).toBeGreaterThanOrEqual(prev.grassDensity);
      expect(next.cloudCount).toBeGreaterThanOrEqual(prev.cloudCount);
    }
    expect(resolveEnvironmentQuality('Ultra')).toBe('Ultra');
    expect(resolveEnvironmentQuality('Low', { cores: 16, memoryGB: 32 })).toBe('Low');
    expect(resolveEnvironmentQuality('Auto', { coarsePointer: true, cores: 4, memoryGB: 4 })).toBe('Low');
    expect(resolveEnvironmentQuality('Auto', { cores: 4, memoryGB: 8 })).toBe('Medium');
    expect(resolveEnvironmentQuality('Auto', { cores: 16, memoryGB: 16 })).toBe('High');
    expect(qualityProfile('High').grassRangeM).toBeGreaterThan(qualityProfile('Low').grassRangeM);
  });
});

describe('procedural PBR ground textures', () => {
  it('produces tileable albedo, normal and roughness maps without external assets', () => {
    const textures = createGroundTextures(128, 2);
    expect(textures.size).toBe(128);
    expect(textures.map.colorSpace).toBe(THREE.SRGBColorSpace);
    for (const tex of [textures.map, textures.normalMap, textures.roughnessMap]) {
      expect(tex.wrapS).toBe(THREE.RepeatWrapping);
      expect(tex.wrapT).toBe(THREE.RepeatWrapping);
      expect(tex.generateMipmaps).toBe(true);
      expect(tex.anisotropy).toBe(2);
    }
    const albedo = textures.map.image.data as Uint8Array;
    const normal = textures.normalMap.image.data as Uint8Array;
    const rough = textures.roughnessMap.image.data as Uint8Array;
    let minR = 255, maxR = 0, variedNormals = 0, variedRough = 0;
    for (let i = 0; i < albedo.length; i += 4) {
      minR = Math.min(minR, albedo[i]); maxR = Math.max(maxR, albedo[i]);
      if (normal[i] !== 128 || normal[i + 1] !== 128) variedNormals += 1;
      if (rough[i] !== 255) variedRough += 1;
    }
    expect(maxR - minR).toBeGreaterThan(12);
    expect(variedNormals).toBeGreaterThan(1000);
    expect(variedRough).toBeGreaterThan(1000);
    // Tile seams stay continuous: left/right and top/bottom edge deltas are bounded.
    for (let y = 0; y < 128; y += 1) {
      const left = (y * 128) * 4, right = (y * 128 + 127) * 4;
      expect(Math.abs(albedo[left] - albedo[right])).toBeLessThan(40);
    }
    textures.dispose();
  });
});

describe('advanced vegetation and hybrid grass', () => {
  it('builds branched campus trees with bark and lobed leaf clusters, clear of pads and roads', () => {
    const profile = createRegionProfileForCampus();
    const mats = createVegetationMaterials();
    const chunk = campusVegetationChunk(profile, 0, 0, ENVIRONMENT_QUALITY_PROFILES.High, mats);
    expect(chunk.trees).toBeGreaterThan(4);
    expect(chunk.bark).not.toBeNull();
    expect(chunk.foliage).not.toBeNull();
    expect(chunk.foliage!.geometry.getAttribute('position').count).toBeGreaterThan(3000);
    // No simple THREE.CylinderGeometry/ConeGeometry/SphereGeometry primitives.
    expect(chunk.bark!.geometry.type).toBe('BufferGeometry');
    expect(chunk.foliage!.geometry.type).toBe('BufferGeometry');
    const pos = chunk.bark!.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1) {
      expect(Math.hypot(pos.getX(i), pos.getZ(i))).toBeGreaterThan(6);
    }
    chunk.dispose(); mats.bark.dispose(); mats.foliage.dispose();
  });

  it('builds regional trees only on suitable land cover and generates wind/downwash grass', () => {
    const profile = createRegionProfile({ id: 'highland', lat: -15.7861, lng: 35.0058, kind: 'highlands' });
    const mats = createVegetationMaterials();
    const unsuitable = regionalVegetationChunk(profile, 0, -2048, ENVIRONMENT_QUALITY_PROFILES.High, mats);
    expect(unsuitable.trees).toBe(0);
    unsuitable.dispose();
    const veg = regionalVegetationChunk(profile, 0, -1024, ENVIRONMENT_QUALITY_PROFILES.High, mats);
    expect(veg.trees).toBeGreaterThan(0);
    expect(veg.foliage?.geometry.getAttribute('color')).toBeTruthy();
    veg.dispose(); mats.bark.dispose(); mats.foliage.dispose();

    const grass = new GrassField();
    const mesh = grass.buildChunk(profile, 0, 0, ENVIRONMENT_QUALITY_PROFILES.High, true);
    expect(mesh).not.toBeNull();
    expect(mesh!.geometry.instanceCount).toBeGreaterThan(100);
    expect(grass.uniforms.uWindStrength.value).toBeGreaterThanOrEqual(0);
    grass.update(sampleWeather('storm', 12), 12, 20, -15, 8, 0.75, 1);
    expect(grass.uniforms.uDroneWorld.value.x).toBe(20);
    expect(grass.uniforms.uDroneAltitude.value).toBe(8);
    expect(grass.uniforms.uDroneStrength.value).toBe(0.75);
    expect(grass.uniforms.uRain.value).toBeGreaterThan(0);
    mesh!.geometry.dispose(); grass.dispose();
  });

  it('keeps campus road and pad alignment while adding visual paving detail', () => {
    const profile = createRegionProfileForCampus();
    const mesh = campusChunkMesh(profile, 0, 0).mesh;
    expect(mesh).not.toBeNull();
    expect(mesh!.geometry.getAttribute('color').count).toBeGreaterThan(10000);
    expect(mesh!.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    mesh!.geometry.dispose(); (mesh!.material as THREE.Material).dispose();
  });
});

describe('streaming environment integration', () => {
  it('reports PBR terrain, trees, grass, quality and read-only rotor downwash', () => {
    const { world, setClock, restore } = makeWorld();
    try {
      let stats: EnvironmentStats | null = null;
      world.setStatsCallback(s => { stats = s; });
      const s = settings({ quality: 'High' });
      for (let i = 0; i < 30; i += 1) {
        setClock(1000 + i * 60);
        world.update(s, 0, 0, i * 0.1);
      }
      expect(stats).not.toBeNull();
      expect(stats!.quality).toBe('High');
      expect(stats!.trees).toBeGreaterThan(0);
      expect(stats!.grassTufts).toBeGreaterThan(0);
      expect(stats!.chunksLoaded).toBeGreaterThan(1);
      expect(world.landingSurfaceHeightM(0, 0)).toBeCloseTo(terrainHeightAt(createRegionProfileForCampus(), 0, 0), 5);
      world.setRotorDownwash(12, -8, 6, 0.8);
      expect(() => world.update(s, 0, 0, 3)).not.toThrow();
    } finally {
      world.dispose();
      restore();
    }
  });

  it('switches quality profiles without altering landing elevations', () => {
    const { world, setClock, restore } = makeWorld();
    try {
      setClock(1000);
      const low = settings({ quality: 'Low' });
      const high = settings({ quality: 'High' });
      world.update(low, 0, 0, 0);
      const lowGround = world.landingSurfaceHeightM(0, 0);
      setClock(2000);
      for (let i = 0; i < 30; i += 1) {
        setClock(2000 + i * 60);
        world.update(high, 0, 0, i * 0.1);
      }
      expect(world.landingSurfaceHeightM(0, 0)).toBeCloseTo(lowGround, 9);
      setClock(4000);
      let stats: EnvironmentStats | null = null;
      world.setStatsCallback(s => { stats = s; });
      world.update(high, 0, 0, 3);
      expect(stats?.quality).toBe('High');
    } finally {
      world.dispose();
      restore();
    }
  });
});

function createRegionProfileForCampus() {
  return createRegionProfile({ id: 'must-clinic', lat: -15.7861, lng: 35.0058, kind: 'highlands' });
}

export { CHUNK_SIZE_M };
