/**
 * Geospatial helpers for the unlimited Bloodlink flight world.
 *
 * World coordinates use metres: +X = east, +Z = south, -Z = north and +Y = up.
 * Flight heading 0 therefore points north (-Z). All conversions are spherical
 * approximations suitable for a regional simulation; they are not surveying or
 * navigation-grade coordinates.
 */
export interface GeoPoint {
  lat: number;
  lng: number;
}

export type RegionKind =
  | 'mountain'
  | 'highlands'
  | 'plateau'
  | 'escarpment'
  | 'plains'
  | 'valley'
  | 'lake'
  | 'wetland';

export interface LocationPreset extends GeoPoint {
  id: string;
  name: string;
  country: string;
  kind: RegionKind;
  description: string;
}

export const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export const REGION_KIND_LABEL: Record<RegionKind, string> = {
  mountain: 'Mountain massif',
  highlands: 'Rolling highlands',
  plateau: 'Elevated plateau',
  escarpment: 'Rift escarpment',
  plains: 'Open plains',
  valley: 'River valley',
  lake: 'Lake shoreline',
  wetland: 'Wetland basin',
};

/** Malawi and southern African presets. The architecture is not limited to these. */
export const LOCATION_PRESETS: readonly LocationPreset[] = [
  {
    id: 'must-teaching-hospital',
    name: 'MUST Teaching Hospital · campus vicinity (unverified footprint)',
    country: 'Malawi',
    lat: -15.90241,
    lng: 35.21693,
    kind: 'highlands',
    description: 'Ndata campus reference coordinates only; exact teaching-hospital building and landing location unverified. Visual layout is a training reconstruction, not a surveyed site.',
  },
  {
    id: 'blantyre',
    name: 'Blantyre · Southern Highlands',
    country: 'Malawi',
    lat: -15.7861,
    lng: 35.0058,
    kind: 'highlands',
    description: 'Rolling highlands, scattered woodland, farmland and rural settlements.',
  },
  {
    id: 'zomba',
    name: 'Zomba Plateau',
    country: 'Malawi',
    lat: -15.386,
    lng: 35.333,
    kind: 'plateau',
    description: 'High plateau with escarpment edges, forest and descending valleys.',
  },
  {
    id: 'mulanje',
    name: 'Mount Mulanje Massif',
    country: 'Malawi',
    lat: -15.95,
    lng: 35.62,
    kind: 'mountain',
    description: 'Steep mountain massif with rocky ridges, valleys and montane forest.',
  },
  {
    id: 'lilongwe',
    name: 'Lilongwe Plains',
    country: 'Malawi',
    lat: -13.9626,
    lng: 33.7741,
    kind: 'plains',
    description: 'Broad agricultural plains with villages, roads, trees and river channels.',
  },
  {
    id: 'mzuzu',
    name: 'Mzuzu Highlands',
    country: 'Malawi',
    lat: -11.458,
    lng: 34.015,
    kind: 'highlands',
    description: 'Green northern highlands with forested hills and farmland.',
  },
  {
    id: 'nyika',
    name: 'Nyika Plateau',
    country: 'Malawi',
    lat: -10.6,
    lng: 33.8,
    kind: 'plateau',
    description: 'High open plateau with rolling grassland and woodland patches.',
  },
  {
    id: 'lake-malawi',
    name: 'Lake Malawi Shore · Salima',
    country: 'Malawi',
    lat: -13.78,
    lng: 34.46,
    kind: 'lake',
    description: 'Inland plain meeting a large lake with shoreline, wetlands and fishing villages.',
  },
  {
    id: 'cape-maclear',
    name: 'Cape Maclear · Lake Malawi',
    country: 'Malawi',
    lat: -14.0,
    lng: 34.85,
    kind: 'lake',
    description: 'Lake shore with beaches, scattered trees, hills and small settlements.',
  },
  {
    id: 'lower-shire',
    name: 'Lower Shire Valley',
    country: 'Malawi',
    lat: -16.55,
    lng: 35.0,
    kind: 'valley',
    description: 'Hot low river valley with flanking hills and cultivated floodplains.',
  },
  {
    id: 'dedza',
    name: 'Dedza Escarpment',
    country: 'Malawi',
    lat: -14.38,
    lng: 34.33,
    kind: 'escarpment',
    description: 'Rift escarpment zone between highland plateau and low plains.',
  },
  {
    id: 'ruaha',
    name: 'Ruaha Basin · Tanzania',
    country: 'Tanzania',
    lat: -7.75,
    lng: 34.9,
    kind: 'valley',
    description: 'Expandable regional preset outside Malawi: dry valley basin and hills.',
  },
  {
    id: 'zambezi',
    name: 'Zambezi Floodplain · Zambia',
    country: 'Zambia',
    lat: -15.6,
    lng: 23.1,
    kind: 'wetland',
    description: 'Expandable regional preset outside Malawi: flat wetland and open woodland.',
  },
];

export const DEFAULT_LOCATION_ID = 'blantyre';

export function locationById(id: string): LocationPreset {
  return LOCATION_PRESETS.find((item) => item.id === id) ?? LOCATION_PRESETS[0];
}

export function locationByCoords(lat: number, lng: number, kind: RegionKind = 'plains'): LocationPreset {
  const safeLat = clampLat(lat);
  const safeLng = clampLng(lng);
  let nearest: LocationPreset | null = null;
  let nearestDistance = Infinity;
  for (const item of LOCATION_PRESETS) {
    const d = distanceMeters({ lat: safeLat, lng: safeLng }, item);
    if (d < nearestDistance) { nearestDistance = d; nearest = item; }
  }
  if (nearest && nearestDistance < 12000) {
    return { ...nearest, lat: safeLat, lng: safeLng, id: 'custom' };
  }
  return {
    id: 'custom', name: `Custom location · ${formatCoordinate({ lat: safeLat, lng: safeLng })}`,
    country: 'Custom', lat: safeLat, lng: safeLng, kind,
    description: `${REGION_KIND_LABEL[kind]} generated around the selected coordinates.`,
  };
}

export function clampLat(lat: number): number {
  return Number.isFinite(lat) ? Math.max(-85, Math.min(85, lat)) : 0;
}

export function clampLng(lng: number): number {
  if (!Number.isFinite(lng)) return 0;
  return ((lng + 180) % 360 + 360) % 360 - 180;
}

export function normalizeLng(lng: number): number {
  return ((lng + 180) % 360 + 360) % 360 - 180;
}

/**
 * Convert a geographic point to local metres around an origin.
 * x = east metres, z = south metres (north is -z).
 */
export function geoToLocal(origin: GeoPoint, target: GeoPoint): { x: number; z: number } {
  const phi1 = origin.lat * RAD;
  const phi2 = target.lat * RAD;
  const dLng = (target.lng - origin.lng) * RAD;
  const y = Math.sin(dLng) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
  const bearing = Math.atan2(y, x);
  const cosAngle = Math.max(-1, Math.min(1,
    Math.sin(phi1) * Math.sin(phi2) + Math.cos(phi1) * Math.cos(phi2) * Math.cos(dLng)));
  const distance = Math.acos(cosAngle) * EARTH_RADIUS_M;
  return { x: distance * Math.sin(bearing), z: -distance * Math.cos(bearing) };
}

/** Convert local metres around an origin back to a geographic point. */
export function localToGeo(origin: GeoPoint, x: number, z: number): GeoPoint {
  const distance = Math.hypot(x, z);
  if (distance < 1e-6) return { lat: origin.lat, lng: origin.lng };
  const bearing = Math.atan2(x, -z);
  const delta = distance / EARTH_RADIUS_M;
  const phi1 = origin.lat * RAD;
  const lambda1 = origin.lng * RAD;
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(delta) +
    Math.cos(phi1) * Math.sin(delta) * Math.cos(bearing));
  const lambda2 = lambda1 + Math.atan2(
    Math.sin(bearing) * Math.sin(delta) * Math.cos(phi1),
    Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2),
  );
  return { lat: phi2 * DEG, lng: normalizeLng(lambda2 * DEG) };
}

export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const local = geoToLocal(a, b);
  return Math.hypot(local.x, local.z);
}

export function bearingDeg(a: GeoPoint, b: GeoPoint): number {
  const local = geoToLocal(a, b);
  return ((Math.atan2(local.x, -local.z) * DEG) + 360) % 360;
}

export function formatCoordinate(point: GeoPoint): string {
  const lat = `${Math.abs(point.lat).toFixed(4)}°${point.lat >= 0 ? 'N' : 'S'}`;
  const lng = `${Math.abs(point.lng).toFixed(4)}°${point.lng >= 0 ? 'E' : 'W'}`;
  return `${lat}, ${lng}`;
}

export function formatDistance(metres: number): string {
  const m = Math.max(0, Number.isFinite(metres) ? metres : 0);
  if (m < 1000) return `${m.toFixed(0)} m`;
  if (m < 100000) return `${(m / 1000).toFixed(2)} km`;
  return `${(m / 1000).toFixed(1)} km`;
}

/** Stable non-zero seed from geographic coordinates and a region kind. */
export function seedFromCoords(lat: number, lng: number, kind: RegionKind): number {
  const text = `${lat.toFixed(4)}:${lng.toFixed(4)}:${kind}`;
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

/** Floating-origin threshold in metres. Rendering rebases beyond this range. */
export const ORIGIN_REBASE_M = 1024;

export function shouldRebaseOrigin(origin: { x: number; z: number }, position: { x: number; z: number }): boolean {
  return Math.hypot(position.x - origin.x, position.z - origin.z) >= ORIGIN_REBASE_M;
}
