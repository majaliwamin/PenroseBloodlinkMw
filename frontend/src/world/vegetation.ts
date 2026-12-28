import {campusLanduse} from "./campusLanduse";
/**
 * Deterministic batched broadleaf vegetation for the Bloodlink natural world.
 *
 * Trees and shrubs are built from tapered branching tubes and irregular lobed
 * leaf clusters (no cylinder/cone/sphere primitives). Each chunk contributes at
 * most two vertex-coloured meshes (bark + foliage) so draw calls stay bounded.
 * Placement is derived from world coordinates and existing terrain land-cover
 * data; launch clearing, roads, buildings, water and medical pads stay clear.
 */
import * as THREE from 'three';
import { LAUNCH_CLEARING_M, sampleTerrain, slopeAt, terrainHeightAt, type RegionProfile } from './terrain';
import { campusCoverage, campusClearOfStructures, campusRoadDistance, MUST_ARRIVAL, MUST_PAD_RADIUS, segmentDistance } from './mustCampus';
import { CHUNK_SIZE_M } from './terrain';
import type { EnvironmentQualityProfile } from './quality';

type P = [number, number, number];
type RGB = [number, number, number];

export interface VegetationChunk {
  bark: THREE.Mesh | null;
  foliage: THREE.Mesh | null;
  trees: number;
  dispose(): void;
}

export interface VegetationMaterials {
  bark: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
}

export function createVegetationMaterials(): VegetationMaterials {
  return {
    bark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 }),
    foliage: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide }),
  };
}

const BARK_PALETTE = ['#584432', '#6d523a', '#7c6046', '#493b2f', '#84694d'].map(hex => new THREE.Color(hex));
const LEAF_PALETTE = ['#244a22', '#2f5729', '#3c6831', '#4a7638', '#5b8842', '#6d9448', '#3a602c'].map(hex => new THREE.Color(hex));
const DRY_LEAF_PALETTE = ['#5f6a32', '#70743a', '#827943'].map(hex => new THREE.Color(hex));

function rngFor(x: number, z: number, seed: number): () => number {
  let state = (Math.imul(Math.round(x * 131), 374761393) ^ Math.imul(Math.round(z * 257), 668265263) ^ Math.imul(seed, 1442695041)) >>> 0;
  state = (state ^ (state >>> 13)) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

class GeometryBatch {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  tri(a: P, b: P, c: P, color: THREE.Color): void {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i += 1) this.colors.push(color.r, color.g, color.b);
  }

  quad(a: P, b: P, c: P, d: P, color: THREE.Color): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  get empty(): boolean { return this.positions.length === 0; }

  mesh(material: THREE.Material, name: string): THREE.Mesh | null {
    if (this.empty) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}

function tube(
  batch: GeometryBatch, a: P, b: P, ra: number, rb: number,
  sides: number, color: THREE.Color,
): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const axis = new THREE.Vector3(dx / len, dy / len, dz / len);
  const ref = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(axis, ref).normalize();
  const v = new THREE.Vector3().crossVectors(axis, u);
  const ring = (p: P, rad: number, t: number): P => [
    p[0] + rad * (u.x * Math.cos(t) + v.x * Math.sin(t)),
    p[1] + rad * (u.y * Math.cos(t) + v.y * Math.sin(t)),
    p[2] + rad * (u.z * Math.cos(t) + v.z * Math.sin(t)),
  ];
  for (let i = 0; i < sides; i += 1) {
    const t0 = i * Math.PI * 2 / sides, t1 = (i + 1) * Math.PI * 2 / sides;
    const shade = color.clone().multiplyScalar(0.88 + 0.22 * Math.sin(t0 + 0.6));
    batch.quad(ring(a, ra, t0), ring(a, ra, t1), ring(b, rb, t1), ring(b, rb, t0), shade);
  }
}

function leafCluster(
  batch: GeometryBatch, center: P, rx: number, ry: number, rz: number,
  rand: () => number, detail: number, dry: boolean,
): void {
  const rings = detail === 0 ? 4 : detail === 1 ? 5 : 6;
  const segments = detail === 0 ? 6 : detail === 1 ? 8 : 10;
  const lobePhase = rand() * Math.PI * 2;
  const palette = dry && rand() < 0.28 ? DRY_LEAF_PALETTE : LEAF_PALETTE;
  const grid: P[][] = [];
  for (let j = 0; j <= rings; j += 1) {
    const phi = Math.PI * j / rings;
    const row: P[] = [];
    for (let i = 0; i < segments; i += 1) {
      const theta = i * Math.PI * 2 / segments;
      // Irregular lobed silhouette: no smooth sphere or cone profile.
      const lobe = 0.78 + 0.22 * Math.sin(theta * 3 + lobePhase) + 0.14 * (rand() - 0.5);
      const k = (0.84 + rand() * 0.32) * lobe;
      row.push([
        center[0] + Math.sin(phi) * Math.cos(theta) * rx * k,
        center[1] + Math.cos(phi) * ry * k,
        center[2] + Math.sin(phi) * Math.sin(theta) * rz * k,
      ]);
    }
    grid.push(row);
  }
  for (let j = 0; j < rings; j += 1) {
    const heightShade = 0.78 + 0.34 * (1 - j / rings);
    for (let i = 0; i < segments; i += 1) {
      const q = (i + 1) % segments;
      const base = palette[Math.min(palette.length - 1, Math.floor(rand() * (palette.length - 1)) + (j < rings / 2 ? 2 : 0))];
      const shade = base.clone().multiplyScalar(heightShade * (0.9 + rand() * 0.2));
      batch.quad(grid[j][i], grid[j + 1][i], grid[j + 1][q], grid[j][q], shade);
    }
  }
  // Outer pointed leaf sprays break up the silhouette at higher detail levels.
  if (detail >= 1) {
    const sprays = detail === 1 ? 4 : 8;
    for (let s = 0; s < sprays; s += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = (0.25 + rand() * 0.55) * Math.PI;
      const base: P = [
        center[0] + Math.sin(phi) * Math.cos(theta) * rx * 0.82,
        center[1] + Math.cos(phi) * ry * 0.82,
        center[2] + Math.sin(phi) * Math.sin(theta) * rz * 0.82,
      ];
      const tip: P = [
        base[0] + Math.sin(phi) * Math.cos(theta) * rx * 0.42,
        base[1] + Math.cos(phi) * ry * 0.34 + ry * 0.16,
        base[2] + Math.sin(phi) * Math.sin(theta) * rz * 0.42,
      ];
      const perp: P = [-Math.sin(theta) * rx * 0.14, ry * 0.06, Math.cos(theta) * rz * 0.14];
      const shade = palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(1.08);
      batch.tri(base, [tip[0] + perp[0], tip[1] + perp[1], tip[2] + perp[2]], [tip[0] - perp[0], tip[1] - perp[1], tip[2] - perp[2]], shade);
    }
  }
}

function buildTree(
  bark: GeometryBatch, foliage: GeometryBatch,
  x: number, y: number, z: number, height: number, radius: number,
  rand: () => number, profile: EnvironmentQualityProfile, dry: boolean,
): void {
  const detail = profile.crownDetail;
  const trunkColor = BARK_PALETTE[Math.floor(rand() * BARK_PALETTE.length)];
  const trunkTop: P = [x + (rand() - 0.5) * 0.25, y + height * 0.56, z + (rand() - 0.5) * 0.25];
  const trunkMid: P = [x + (trunkTop[0] - x) * 0.45, y + height * 0.25, z + (trunkTop[2] - z) * 0.45];
  tube(bark, [x, y - 0.12, z], trunkMid, 0.2 + height * 0.012, 0.13 + height * 0.006, detail === 0 ? 6 : 8, trunkColor);
  tube(bark, trunkMid, trunkTop, 0.13 + height * 0.006, 0.07, detail === 0 ? 6 : 8, trunkColor);

  const branches = detail === 0 ? 4 : detail === 1 ? 6 : 7;
  const phase = rand() * Math.PI * 2;
  for (let b = 0; b < branches; b += 1) {
    const t = phase + b * Math.PI * 2 / branches + (rand() - 0.5) * 0.45;
    const reach = radius * (0.55 + rand() * 0.4);
    const fork: P = [
      trunkTop[0] + Math.cos(t) * reach * 0.48,
      trunkTop[1] + height * (0.04 + rand() * 0.1),
      trunkTop[2] + Math.sin(t) * reach * 0.48,
    ];
    const tip: P = [
      x + Math.cos(t) * reach,
      y + height * (0.68 + rand() * 0.14),
      z + Math.sin(t) * reach,
    ];
    tube(bark, trunkTop, fork, 0.075, 0.04, detail === 0 ? 4 : 6, trunkColor);
    tube(bark, fork, tip, 0.04, 0.015, 4, trunkColor);
    leafCluster(foliage, tip, radius * 0.44, height * 0.17, radius * 0.44, rand, detail, dry);
    if (detail >= 1) {
      for (let k = 0; k < (detail === 2 ? 2 : 1); k += 1) {
        const a = t + (k === 0 ? -0.7 : 0.75) + (rand() - 0.5) * 0.3;
        const leaf: P = [
          tip[0] + Math.cos(a) * radius * 0.32,
          tip[1] + (rand() - 0.3) * height * 0.14,
          tip[2] + Math.sin(a) * radius * 0.32,
        ];
        tube(bark, tip, leaf, 0.018, 0.006, 4, trunkColor);
        leafCluster(foliage, leaf, radius * 0.27, height * 0.1, radius * 0.27, rand, Math.max(0, detail - 1), dry);
      }
    }
  }
  leafCluster(foliage, [x, y + height * 0.86, z], radius * 0.58, height * 0.17, radius * 0.56, rand, detail, dry);
}

function buildShrub(
  bark: GeometryBatch, foliage: GeometryBatch,
  x: number, y: number, z: number, radius: number, rand: () => number, detail: number, dry: boolean,
): void {
  const color = BARK_PALETTE[Math.floor(rand() * BARK_PALETTE.length)];
  tube(bark, [x, y - 0.04, z], [x, y + radius * 0.42, z], 0.055, 0.02, 4, color);
  leafCluster(foliage, [x, y + radius * 0.52, z], radius, radius * 0.55, radius * 0.92, rand, Math.max(0, detail - 1), dry);
}

/** Visual-only landscaping inside the mapped MUST campus; footprints stay unchanged. */
export function campusVegetationChunk(
  profile: RegionProfile, startX: number, startZ: number, quality: EnvironmentQualityProfile,
  materials: VegetationMaterials,
): VegetationChunk {
  const bark = new GeometryBatch(), foliage = new GeometryBatch();
  const endX = startX + CHUNK_SIZE_M, endZ = startZ + CHUNK_SIZE_M;
  let trees = 0;
  const gridStep = quality.id === 'Low' ? 20 : 15;
  const maxTrees = quality.id === 'Low' ? 24 : quality.id === 'Medium' ? 36 : 48;
  for (let z = Math.ceil(startZ / gridStep) * gridStep; z < endZ; z += gridStep) {
    for (let x = Math.ceil(startX / gridStep) * gridStep; x < endX; x += gridStep) {
      if (trees >= maxTrees) break;
      if (x < startX || x >= endX || z < startZ || z >= endZ) continue;
      if (!campusCoverage(x,z)||campusLanduse(x,z)==='pitch'||campusLanduse(x,z)==='industrial'||!campusClearOfStructures(x, z, 4) || campusRoadDistance(x, z) < 3.5) continue;
      if (segmentDistance(x, z, [0, 0], [MUST_ARRIVAL.x, MUST_ARRIVAL.z]) < 10) continue;
      if (Math.hypot(x, z) < MUST_PAD_RADIUS + 4 || Math.hypot(x - MUST_ARRIVAL.x, z - MUST_ARRIVAL.z) < MUST_PAD_RADIUS + 4) continue;
      const rand = rngFor(x, z, 613);
      if (rand() > 0.42 * Math.min(1.2, quality.treeDensity)) continue;
      const y = terrainHeightAt(profile, x, z);
      const height = 4.3 + rand() * 3.7;
      const radius = 1.35 + rand() * 0.95;
      buildTree(bark, foliage, x, y, z, height, radius, rand, quality, false);
      trees += 1;
    }
  }
  if(!trees&&!campusCoverage(startX+CHUNK_SIZE_M/2,startZ+CHUNK_SIZE_M/2))return regionalVegetationChunk(profile,startX,startZ,quality,materials);
  return finalize(bark, foliage, materials, trees);
}

/** Deterministic regional trees and shrubs from the existing land-cover density. */
export function regionalVegetationChunk(
  profile: RegionProfile, startX: number, startZ: number, quality: EnvironmentQualityProfile,
  materials: VegetationMaterials,
): VegetationChunk {
  const bark = new GeometryBatch(), foliage = new GeometryBatch();
  const step = quality.id === 'Low' ? 34 : quality.id === 'Medium' ? 26 : quality.id === 'High' ? 21 : 17;
  const maxTrees = quality.id === 'Low' ? 16 : quality.id === 'Medium' ? 24 : quality.id === 'High' ? 32 : 40;
  let trees = 0;
  const ix0 = Math.ceil(startX / step), ix1 = Math.floor((startX + CHUNK_SIZE_M) / step);
  const iz0 = Math.ceil(startZ / step), iz1 = Math.floor((startZ + CHUNK_SIZE_M) / step);
  for (let iz = iz0; iz <= iz1 && trees < maxTrees; iz += 1) {
    for (let ix = ix0; ix <= ix1 && trees < maxTrees; ix += 1) {
      const rand = rngFor(ix, iz, 977);
      const x = ix * step + (rand() - 0.5) * step * 0.65;
      const z = iz * step + (rand() - 0.5) * step * 0.65;
      if (x < startX || x >= startX + CHUNK_SIZE_M || z < startZ || z >= startZ + CHUNK_SIZE_M) continue;
      if (campusCoverage(x, z) || Math.hypot(x, z) < LAUNCH_CLEARING_M + 5) continue;
      if (Math.hypot(x - MUST_ARRIVAL.x, z - MUST_ARRIVAL.z) < MUST_PAD_RADIUS + 6) continue;
      const sample = sampleTerrain(profile, x, z);
      if (sample.water || sample.road > 0.25 || sample.biome === 'rock' || sample.field > 0.55) continue;
      if (sample.buildingDensity > 0.25 || slopeAt(profile, x, z) > 0.36) continue;
      // Sparse scattered trees even in dry highland grassland; dense canopy in forest zones.
      const probability = (0.07 + sample.treeDensity * 0.92) * Math.min(1.25, quality.treeDensity);
      if (rand() > probability) continue;
      const height = 4.4 + sample.treeDensity * 4.4 + rand() * 2.6;
      const radius = 1.4 + sample.treeDensity * 1.0 + rand() * 0.7;
      buildTree(bark, foliage, x, sample.heightM, z, height, radius, rand, quality, sample.biome === 'woodland' || sample.biome === 'grassland');
      trees += 1;
      if (quality.crownDetail >= 2 && rand() < 0.45) {
        const a = rand() * Math.PI * 2;
        const sx = x + Math.cos(a) * (radius + 1.6), sz = z + Math.sin(a) * (radius + 1.6);
        if (sx >= startX && sx < startX + CHUNK_SIZE_M && sz >= startZ && sz < startZ + CHUNK_SIZE_M && !campusCoverage(sx, sz)) {
          buildShrub(bark, foliage, sx, terrainHeightAt(profile, sx, sz), sz, 0.9 + rand() * 0.6, rand, quality.crownDetail, true);
        }
      }
    }
  }
  return finalize(bark, foliage, materials, trees);
}

function finalize(bark: GeometryBatch, foliage: GeometryBatch, materials: VegetationMaterials, trees: number): VegetationChunk {
  const barkMesh = bark.mesh(materials.bark, 'Vegetation trunks and branches');
  const foliageMesh = foliage.mesh(materials.foliage, 'Vegetation foliage');
  return {
    bark: barkMesh,
    foliage: foliageMesh,
    trees,
    dispose() {
      barkMesh?.geometry.dispose();
      foliageMesh?.geometry.dispose();
    },
  };
}
