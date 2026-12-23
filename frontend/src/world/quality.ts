/**
 * Environment-only visual quality profiles for the Bloodlink flight world.
 *
 * Profiles tune terrain surface detail, vegetation, grass, clouds and rain.
 * They never alter terrain heights, landing pads, drone geometry, flight
 * dynamics, controllers, weather sampling or mission parameters.
 */

export type EnvironmentQuality = 'Low' | 'Medium' | 'High' | 'Ultra' | 'Auto';
export type ResolvedEnvironmentQuality = Exclude<EnvironmentQuality, 'Auto'>;

export const ENVIRONMENT_QUALITIES: readonly EnvironmentQuality[] = ['Auto', 'Low', 'Medium', 'High', 'Ultra'];

export interface EnvironmentQualityProfile {
  id: ResolvedEnvironmentQuality;
  label: string;
  chunkRadius: number;
  terrainTextureSize: number;
  textureAnisotropy: number;
  treeDensity: number;
  crownDetail: number;
  grassDensity: number;
  grassRangeM: number;
  cloudCount: number;
  rainCount: number;
}

export const ENVIRONMENT_QUALITY_PROFILES: Record<ResolvedEnvironmentQuality, EnvironmentQualityProfile> = {
  Low: {
    id: 'Low', label: 'Low',
    chunkRadius: 2, terrainTextureSize: 128, textureAnisotropy: 1,
    treeDensity: 0.55, crownDetail: 0,
    grassDensity: 0.3, grassRangeM: 70,
    cloudCount: 16, rainCount: 400,
  },
  Medium: {
    id: 'Medium', label: 'Medium',
    chunkRadius: 3, terrainTextureSize: 256, textureAnisotropy: 2,
    treeDensity: 0.8, crownDetail: 1,
    grassDensity: 0.65, grassRangeM: 120,
    cloudCount: 30, rainCount: 800,
  },
  High: {
    id: 'High', label: 'High',
    chunkRadius: 3, terrainTextureSize: 256, textureAnisotropy: 4,
    treeDensity: 1, crownDetail: 2,
    grassDensity: 1, grassRangeM: 180,
    cloudCount: 46, rainCount: 1200,
  },
  Ultra: {
    id: 'Ultra', label: 'Ultra',
    chunkRadius: 4, terrainTextureSize: 512, textureAnisotropy: 8,
    treeDensity: 1.2, crownDetail: 2,
    grassDensity: 1.45, grassRangeM: 260,
    cloudCount: 64, rainCount: 1800,
  },
};

export interface DeviceCapabilityHint {
  coarsePointer?: boolean;
  smallViewport?: boolean;
  cores?: number;
  memoryGB?: number;
}

/** Deterministic Auto selection from device capability; no frame-rate dependent oscillation. */
export function resolveEnvironmentQuality(
  requested: EnvironmentQuality | undefined,
  device: DeviceCapabilityHint = {},
): ResolvedEnvironmentQuality {
  if (requested && requested !== 'Auto') return requested;
  const cores = device.cores ?? (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 8 : 8);
  const memoryGB = device.memoryGB ?? (typeof navigator !== 'undefined'
    ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
    : 8);
  // Ultra is intentionally manual: Auto keeps headroom for the flight loop.
  if (device.coarsePointer && (cores <= 4 || memoryGB <= 4)) return 'Low';
  if (cores <= 2 || memoryGB <= 2) return 'Low';
  if (cores <= 4 || memoryGB <= 4 || device.smallViewport) return 'Medium';
  return 'High';
}

export function qualityProfile(requested: EnvironmentQuality | undefined, device?: DeviceCapabilityHint): EnvironmentQualityProfile {
  return ENVIRONMENT_QUALITY_PROFILES[resolveEnvironmentQuality(requested, device)];
}
