import {campusLanduse} from './campusLanduse';
/**
 * Deterministic procedural terrain for the unlimited Bloodlink world.
 *
 * The terrain is generated from geographic coordinates and a region profile.
 * It combines layered value noise, ridged highlands, escarpments, plateaus,
 * lake shorelines, rivers, streams, ponds, patchwork farmland, a rural road
 * network, settlement clusters and vegetation density. Every function is pure
 * and deterministic so chunks stream without seams or patterns repeating.
 *
 * Values are visual simulation data, not surveyed elevation.
 */
import type { RegionKind } from './geo';
import { seedFromCoords } from './geo';
import { MUST_LOCATION_ID, campusTerrain, campusCoverage, campusRoadDistance } from './mustCampus';

export const CHUNK_SIZE_M = 256;
export const CHUNK_SEGMENTS = 32;
export const WATER_LEVEL_M = -1.35;
// Clear, level takeoff area. Blend into the surrounding procedural landscape.
export const LAUNCH_CLEARING_M = 24;

export interface RegionProfileInput {
  lat: number;
  lng: number;
  kind: RegionKind;
  id?: string;
}

export interface RegionProfile {
  seed: number;
  campus: boolean;
  kind: RegionKind;
  lat: number;
  lng: number;
  relief: number;
  forestBias: number;
  settlementBias: number;
  fieldBias: number;
  riverStrength: number;
}

export type Biome =
  | 'water'
  | 'wetland'
  | 'beach'
  | 'farmland'
  | 'village'
  | 'forest'
  | 'woodland'
  | 'grassland'
  | 'rock'
  | 'highland';

export interface TerrainSample {
  heightM: number;
  water: boolean;
  biome: Biome;
  road: number;
  field: number;
  treeDensity: number;
  buildingDensity: number;
  moisture: number;
  color: [number, number, number];
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) return value < edge0 ? 0 : 1;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function valueNoise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, seed: number, octaves = 4, gain = 0.5): number {
  let amplitude = 0.5;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amplitude * valueNoise(x * frequency, z * frequency, seed + i * 101);
    norm += amplitude;
    amplitude *= gain;
    frequency *= 2.03;
  }
  return sum / norm;
}

export function ridgedNoise(x: number, z: number, seed: number, octaves = 3): number {
  let amplitude = 0.5;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1 - Math.abs(2 * valueNoise(x * frequency, z * frequency, seed + i * 131) - 1);
    sum += amplitude * n * n;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.07;
  }
  return sum / norm;
}

const KIND_TUNING: Record<RegionKind, Pick<RegionProfile, 'relief' | 'forestBias' | 'settlementBias' | 'fieldBias' | 'riverStrength'>> = {
  mountain: { relief: 1.5, forestBias: 0.35, settlementBias: -0.2, fieldBias: 0.15, riverStrength: 0.85 },
  highlands: { relief: 1.15, forestBias: 0.25, settlementBias: 0.1, fieldBias: 0.15, riverStrength: 0.9 },
  plateau: { relief: 0.9, forestBias: 0.2, settlementBias: 0, fieldBias: 0.1, riverStrength: 0.8 },
  escarpment: { relief: 1.35, forestBias: 0.15, settlementBias: 0.05, fieldBias: 0.05, riverStrength: 0.9 },
  plains: { relief: 0.55, forestBias: 0, settlementBias: 0.15, fieldBias: 0.4, riverStrength: 1 },
  valley: { relief: 0.75, forestBias: -0.05, settlementBias: 0.1, fieldBias: 0.25, riverStrength: 1.15 },
  lake: { relief: 0.5, forestBias: 0.05, settlementBias: 0.15, fieldBias: 0.15, riverStrength: 0.95 },
  wetland: { relief: 0.3, forestBias: 0.1, settlementBias: -0.15, fieldBias: 0.1, riverStrength: 1.2 },
};

export function createRegionProfile(input: RegionProfileInput): RegionProfile {
  const tuning = KIND_TUNING[input.kind];
  return {
    campus: input.id === MUST_LOCATION_ID,
    seed: seedFromCoords(input.lat, input.lng, input.kind),
    kind: input.kind,
    lat: input.lat,
    lng: input.lng,
    ...tuning,
  };
}

const datumCache = new WeakMap<RegionProfile, number>();

function rawElevation(profile: RegionProfile, x: number, z: number): number {
  const s = profile.seed;
  const detail = 4.5 * fbm(x / 78, z / 78, s + 23, 3) + 1.9 * fbm(x / 27, z / 27, s + 29, 2);
  const rolling = fbm(x / 1050, z / 1050, s + 2, 4);
  switch (profile.kind) {
    case 'mountain': {
      const massif = Math.pow(ridgedNoise(x / 1050, z / 1150, s + 3, 4), 1.35);
      const crags = ridgedNoise(x / 410, z / 450, s + 17, 3);
      return 70 + 470 * massif + 150 * crags + 22 * fbm(x / 260, z / 260, s + 7, 3) + detail;
    }
    case 'highlands': {
      const hills = ridgedNoise(x / 1550, z / 1650, s + 3, 3);
      return 35 + 175 * hills + 60 * fbm(x / 520, z / 520, s + 7, 4) + detail;
    }
    case 'plateau': {
      const table = 150 + 135 * fbm(x / 2350, z / 2350, s + 3, 3);
      const rim = 60 * ridgedNoise(x / 900, z / 900, s + 9, 3);
      return table + rim + 24 * fbm(x / 430, z / 430, s + 5, 3) + detail;
    }
    case 'escarpment': {
      const warp = 210 * Math.sin(z / 980 + s * 0.01) + 90 * fbm(x / 700, z / 700, s + 9, 3);
      const step = smoothstep(-140, 120, x - warp);
      return 25 + 265 * step + 75 * ridgedNoise(x / 1250, z / 1250, s + 3, 3) + detail;
    }
    case 'valley': {
      const channel = Math.abs(x - 150 * Math.sin(z / 680 + s * 0.013));
      const walls = smoothstep(150, 720, channel);
      return 10 + 32 * fbm(x / 900, z / 900, s + 2, 3) + 150 * ridgedNoise(x / 1350, z / 1350, s + 8, 3) * walls + detail;
    }
    case 'lake': {
      const shore = 185 + 72 * Math.sin(z / 430 + s * 0.001) + 38 * Math.sin(z / 173 + s * 0.003);
      const inland = Math.max(0, shore - x);
      return 5 + 42 * fbm(x / 1050, z / 1050, s + 2, 3) + 26 * ridgedNoise(x / 950, z / 950, s + 5, 3) +
        Math.min(38, inland * 0.075) + detail;
    }
    case 'wetland':
      return 4 + 15 * rolling + 5 * ridgedNoise(x / 700, z / 700, s + 5, 2) + detail * 0.5;
    case 'plains':
    default:
      return 16 + 34 * rolling + 12 * ridgedNoise(x / 660, z / 660, s + 7, 2) + detail;
  }
}

function datumFor(profile: RegionProfile): number {
  let datum = datumCache.get(profile);
  if (datum === undefined) {
    datum = rawElevation(profile, 0, 0);
    datumCache.set(profile, datum);
  }
  return datum;
}

export function roadDistance(profile: RegionProfile, x: number, z: number): number {
  if (profile.campus && campusCoverage(x,z)) return campusRoadDistance(x,z);
  const s = profile.seed;
  const roadZ = 68 + 34 * Math.sin(x / 355 + s * 0.1) + 15 * Math.sin(x / 132 + s * 0.2);
  const roadX = 132 + 58 * Math.sin(z / 430 + s * 0.05) + 24 * Math.sin(z / 166 + s * 0.15);
  const d1 = Math.abs(z - roadZ);
  const d2 = Math.abs(x - roadX);
  return Math.min(d1, d2);
}

function applyWaterAndRoads(profile: RegionProfile, x: number, z: number, heightM: number): number {
  const s = profile.seed;
  let h = heightM;

  // Lake body shoreline for lake regions (lake is to the east).
  if (profile.kind === 'lake') {
    const shore = 185 + 72 * Math.sin(z / 430 + s * 0.001) + 38 * Math.sin(z / 173 + s * 0.003);
    const inside = x - shore;
    if (inside > 0) {
      const depth = smoothstep(0, 155, inside);
      h = mix(h, Math.min(h, 3.5 - 19 * depth), smoothstep(-35, 55, inside));
    }
  }

  // Two main river channels plus finer stream contours and ponds.
  const river1 = Math.abs(x - (-335 + 150 * Math.sin(z / 560 + s * 0.011) + 55 * Math.sin(z / 212 + s * 0.023)));
  const river2 = Math.abs(z - (318 + 130 * Math.sin(x / 470 + s * 0.017) + 40 * Math.sin(x / 182 + s * 0.031)));
  const widthVar = 0.72 + 0.62 * valueNoise(x / 92, z / 92, s + 41);
  const riverDist = Math.min(river1, river2);
  const riverCarve = (1 - smoothstep(7 * widthVar, 40 * widthVar, riverDist)) * profile.riverStrength;

  const streamA = Math.abs(fbm(x / 540 + 3, z / 540 + 9, s + 51, 3) - 0.5);
  const streamB = Math.abs(fbm(x / 470 + 11, z / 470 + 21, s + 67, 3) - 0.5);
  const stream = Math.max(1 - smoothstep(0.0035, 0.02, streamA), 1 - smoothstep(0.0035, 0.02, streamB)) * 0.82;

  const pond = fbm(x / 265 + 7, z / 265 + 2, s + 73, 3);
  const pondCarve = profile.kind === 'wetland' ? smoothstep(0.56, 0.72, pond) : smoothstep(0.69, 0.8, pond);

  // Keep the takeoff datum (0,0) on dry land.
  const guard = smoothstep(28, 120, Math.hypot(x, z));
  const carve = Math.max(riverCarve, stream * 0.6, pondCarve * 0.9) * guard;
  if (carve > 0.001) {
    const bed = -2.6 - 3.8 * Math.max(riverCarve * 0.55, pondCarve * 0.6) - 1.1 * valueNoise(x / 55, z / 55, s + 89);
    h = h * (1 - carve) + Math.min(h, bed) * carve;
  }
  if (profile.kind === 'wetland') h -= 1.15 * smoothstep(0.42, 0.68, fbm(x / 310, z / 310, s + 91, 3));

  // Keep a dry, gently rolling launch meadow around the takeoff datum.
  const clearance = Math.hypot(x, z);
  const pad = smoothstep(0.05, 6, clearance) * (1 - smoothstep(38, 78, clearance));
  if (pad > 0.001) {
    const meadow = 0.45 + 0.55 * fbm(x / 19, z / 19, s + 97, 2);
    h = h * (1 - pad) + Math.max(h, meadow) * pad;
  }
  return h;
}

export function heightAt(profile: RegionProfile, x: number, z: number): number {
  const relative = rawElevation(profile, x, z) - datumFor(profile);
  const elevation = applyWaterAndRoads(profile, x, z, relative);
  const procedural = elevation * smoothstep(LAUNCH_CLEARING_M, LAUNCH_CLEARING_M + 24, Math.hypot(x, z));
  return profile.campus ? campusTerrain(x,z,procedural) : procedural;
}

/** Height on the actual rendered mesh, not the unsampled analytic surface.
 * Chunk indices use triangles (a,c,b) and (b,c,d); interpolate the same plane. */
export function terrainHeightAt(profile: RegionProfile, x: number, z: number): number {
  const step = CHUNK_SIZE_M / CHUNK_SEGMENTS;
  const gx = Math.floor(x / step), gz = Math.floor(z / step);
  const tx = x / step - gx, tz = z / step - gz;
  const a = heightAt(profile, gx * step, gz * step);
  const b = heightAt(profile, (gx + 1) * step, gz * step);
  const c = heightAt(profile, gx * step, (gz + 1) * step);
  if (tx + tz <= 1) return a + (b - a) * tx + (c - a) * tz;
  const d = heightAt(profile, (gx + 1) * step, (gz + 1) * step);
  return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
}

export function slopeAt(profile: RegionProfile, x: number, z: number, stepM = 7): number {
  const dx = heightAt(profile, x + stepM, z) - heightAt(profile, x - stepM, z);
  const dz = heightAt(profile, x, z + stepM) - heightAt(profile, x, z - stepM);
  return Math.hypot(dx, dz) / (2 * stepM);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const CROP_PALETTE: readonly [number, number, number][] = [
  '#7fa24a', '#93ab55', '#b7a35b', '#6f9146', '#9da85d', '#8a7c4f', '#a5b36a', '#c0aa62', '#708f42',
].map(hexToRgb);

const BASE_COLORS = {
  water: hexToRgb('#263f3f'),
  wetland: hexToRgb('#566b3a'),
  beach: hexToRgb('#c8b88d'),
  grassland: hexToRgb('#6f9a44'),
  dryGrass: hexToRgb('#96994f'),
  forest: hexToRgb('#1f4b26'),
  woodland: hexToRgb('#3d6a30'),
  village: hexToRgb('#9a8e6f'),
  rock: hexToRgb('#8a887e'),
  highland: hexToRgb('#547f40'),
  road: hexToRgb('#59554f'),
} as const;

function blendColor(a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

function scaleColor(c: readonly [number, number, number], factor: number): [number, number, number] {
  return [clamp(c[0] * factor, 0, 1), clamp(c[1] * factor, 0, 1), clamp(c[2] * factor, 0, 1)];
}

/** Colour-only mapped ground, also used by the fast surface builder. */
function campusSurfaceColor(profile:RegionProfile,x:number,z:number,micro:number):[number,number,number]{
 const s=profile.seed;
 const land=campusLanduse(x,z);
 const cover=fbm(x/35+11,z/35-17,s+337,3);
 const grass: [number,number,number]=[.40,.50,.23],soil: [number,number,number]=[.59,.40,.29];
 const wear=smoothstep(.34,.67,cover);
 let color=scaleColor(blendColor(grass,soil,wear*(land==='residential'?.86:.48)),micro);
 if(land==='pitch')color=scaleColor(blendColor([.39,.51,.24],[.62,.49,.32],wear*.65),micro);
 if(land==='industrial')color=scaleColor(blendColor([.52,.51,.45],soil,wear*.5),micro);
 return color;
}
/** Same DEM and 8m height grid; no redundant procedural elevation where the
 * DEM blend is exactly one. This is exclusively a rendering optimization. */
export function visualHeightAt(profile:RegionProfile,x:number,z:number):number{
 return profile.campus&&campusCoverage(x-100,z-100)&&campusCoverage(x+100,z+100)?campusTerrain(x,z,0):heightAt(profile,x,z);
}
export function visualTerrainSample(profile:RegionProfile,x:number,z:number){
 if(!profile.campus||!campusCoverage(x,z))return sampleTerrain(profile,x,z);
 const s=profile.seed,micro=.8+.4*fbm(x/18,z/18,s+211,2);
 const macro=.93+.14*fbm(x/320+7,z/320+11,s+263,3),speckle=.93+.14*valueNoise(x/7.5,z/7.5,s+219);
 return {heightM:visualHeightAt(profile,x,z),color:scaleColor(campusSurfaceColor(profile,x,z,micro),macro*speckle)};
}
/** Exact triangle interpolation with memoized visual samples. */
export function createVisualHeightSampler(profile:RegionProfile){
 const heights=new Map<string,number>(),step=CHUNK_SIZE_M/CHUNK_SEGMENTS;
 const sample=(x:number,z:number)=>{const key=x+','+z;let value=heights.get(key);if(value===undefined){value=visualHeightAt(profile,x*step,z*step);heights.set(key,value);}return value;};
 return (x:number,z:number)=>{
  const gx=Math.floor(x/step),gz=Math.floor(z/step),tx=x/step-gx,tz=z/step-gz;
  const a=sample(gx,gz),b=sample(gx+1,gz),c=sample(gx,gz+1);
  if(tx+tz<=1)return a+(b-a)*tx+(c-a)*tz;
  const d=sample(gx+1,gz+1);return d+(c-d)*(1-tx)+(b-d)*(1-tz);
 };
}

export function sampleTerrain(profile: RegionProfile, x: number, z: number): TerrainSample {
  const s = profile.seed;
  const heightM = heightAt(profile, x, z);
  const mapped = profile.campus && campusCoverage(x,z);
  const water = !mapped && heightM < WATER_LEVEL_M;

  const roadDist = roadDistance(profile, x, z);
  const road = mapped ? 0 : 1 - smoothstep(3.2, 6.8, roadDist);

  const moisture = fbm(x / 800, z / 800, s + 163, 4);
  const villageField = fbm(x / 460 + 19, z / 460 + 13, s + 101, 4);
  const roadNear = 1 - smoothstep(24, 155, roadDist);
  const baseBuilding = clamp((villageField - 0.43) * 5.2, 0, 1) * (0.35 + 0.65 * roadNear) * (water ? 0 : 1);
  // Scatter a few rural homes around the launch meadow without turning it into bare village ground.
  const hamlet = (1 - smoothstep(34, 110, Math.hypot(x, z))) * (water ? 0 : 1);
  const buildingDensity = clamp(baseBuilding + hamlet * 0.55, 0, 1) * (water ? 0 : 1);
  const settlement = clamp((baseBuilding + profile.settlementBias * 0.5 - 0.32) * 2.1, 0, 1);

  // Patchwork field grid oriented per region, kept away from steep mountain tops.
  const angle = 0.24 + (s % 360) / 360 * 0.72;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const fu = (x * cosA + z * sinA) / 62;
  const fv = (-x * sinA + z * cosA) / 40;
  const cellU = Math.floor(fu);
  const cellV = Math.floor(fv);
  const cellHash = hash2(cellU, cellV, s + 131);
  const patchNoise = fbm(x / 820 + 5, z / 820 + 2, s + 151, 3);
  const rockFactor = smoothstep(230, 380, heightM);
  const field = water ? 0 : smoothstep(0.4, 0.58, patchNoise + profile.fieldBias * 0.28) *
    (0.35 + 0.65 * smoothstep(0.28, 0.52, cellHash)) * (1 - rockFactor) * (1 - settlement * 0.55);

  const forestNoise = fbm(x / 620 + 4, z / 620 + 7, s + 177, 4);
  const forestCore = forestNoise * (0.68 + 0.46 * moisture) + profile.forestBias * 0.14;
  const forest = smoothstep(0.46, 0.63, forestCore);
  const highAltitudeLimit = profile.kind === 'mountain' ? 1 - smoothstep(190, 330, heightM) : 1 - smoothstep(420, 620, heightM);
  const treeDensity = water ? 0 :
    clamp(
      forest * 0.92 * highAltitudeLimit * (1 - field * 0.85) * (1 - settlement * 0.78) * (1 - road) +
      0.16 * smoothstep(0.3, 0.72, moisture) * (1 - field * 0.6) * (1 - settlement * 0.6) * (1 - road),
      0, 1,
    );

  let biome: Biome;
  let color: [number, number, number];
  const micro = 0.8 + 0.4 * fbm(x / 18, z / 18, s + 211, 2);

  if (water) {
    biome = 'water';
    color = scaleColor(BASE_COLORS.water, 0.85 + 0.2 * valueNoise(x / 30, z / 30, s + 223));
  } else if (road > 0.45) {
    biome = 'grassland';
    color = blendColor(BASE_COLORS.grassland, BASE_COLORS.road, road);
  } else if (!mapped && heightM < WATER_LEVEL_M + 1.3) {
    biome = 'beach';
    color = scaleColor(BASE_COLORS.beach, micro);
  } else if (profile.kind === 'wetland' || (!mapped && heightM < 2.6 && moisture > 0.55)) {
    biome = 'wetland';
    color = scaleColor(BASE_COLORS.wetland, micro);
  } else if (settlement > 0.55) {
    biome = 'village';
    color = scaleColor(BASE_COLORS.village, micro);
  } else if (field > 0.5 && cellHash > 0.18) {
    biome = 'farmland';
    const cropBase = CROP_PALETTE[Math.floor(hash2(cellU, cellV, s + 241) * CROP_PALETTE.length) % CROP_PALETTE.length];
    const rowShade = 0.93 + 0.09 * Math.sin((x * cosA + z * sinA) / 3.2);
    color = scaleColor(blendColor(cropBase, BASE_COLORS.grassland, 0.15), micro * rowShade);
  } else if (rockFactor > 0.55 && treeDensity < 0.3) {
    biome = 'rock';
    color = scaleColor(BASE_COLORS.rock, 0.88 + 0.22 * fbm(x / 45, z / 45, s + 251, 2));
  } else if (treeDensity > 0.55) {
    biome = 'forest';
    color = scaleColor(blendColor(BASE_COLORS.forest, BASE_COLORS.woodland, 0.25 * moisture), micro);
  } else if (treeDensity > 0.26) {
    biome = 'woodland';
    color = scaleColor(BASE_COLORS.woodland, micro);
  } else if (profile.kind === 'mountain' || profile.kind === 'highlands' || profile.kind === 'plateau' || profile.kind === 'escarpment') {
    biome = 'highland';
    color = scaleColor(blendColor(BASE_COLORS.highland, BASE_COLORS.dryGrass, 0.24 * (1 - moisture)), micro);
  } else {
    biome = 'grassland';
    color = scaleColor(blendColor(BASE_COLORS.grassland, BASE_COLORS.dryGrass, smoothstep(0.4, 0.78, 1 - moisture)), micro);
  }

  // Map-derived land-use colours with irregular lateritic soil and grass.
  // Surface appearance only; neither elevation nor aircraft physics is changed.
  if(mapped)color=campusSurfaceColor(profile,x,z,micro);
  // Subtle large-scale colour variation avoids a flat uniform surface.
  const macro = 0.93 + 0.14 * fbm(x / 320 + 7, z / 320 + 11, s + 263, 3);
  const speckle = 0.93 + 0.14 * valueNoise(x / 7.5, z / 7.5, s + 219);
  color = scaleColor(color, macro * speckle);

  return {
    heightM,
    water,
    biome,
    road,
    field,
    treeDensity,
    buildingDensity: (mapped ? 0 : buildingDensity) * (water ? 0 : 1) * (roadDist > 8 ? 1 : 0),
    moisture,
    color,
  };
}

/** Deterministic site suitability for placing a building. */
export function canPlaceBuilding(profile: RegionProfile, x: number, z: number): boolean {
  const sample = sampleTerrain(profile, x, z);
  if (Math.hypot(x, z) < LAUNCH_CLEARING_M || sample.water || sample.road > 0.3 || sample.biome === 'rock') return false;
  if (sample.buildingDensity < 0.52) return false;
  return slopeAt(profile, x, z, 5) < 0.3;
}

