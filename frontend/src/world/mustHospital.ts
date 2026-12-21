/**
 * MUST Teaching Hospital: evidence-aware virtual destination.
 *
 * IMPORTANT: The only independently supported coordinate here is the Ndata
 * campus reference point. No exact hospital footprint or suitable real drone
 * landing location has been verified. These local metre offsets are explicitly
 * a TRAINING LAYOUT, NOT GPS coordinates or flight planning instructions.
 */
export const MUST_DESTINATION_ID = 'must-teaching-hospital';
export const MUST_CAMPUS_REFERENCE = { lat: -15.90241, lng: 35.21693 } as const;
export const MUST_CLINIC_REFERENCE = { lat: -15.90229, lng: 35.21509 } as const;
export const MUST_VISUAL_BUILDING = { x: 0, z: -175 } as const;
export const MUST_PRACTICE_LANDING = { x: 0, z: -83, radiusM: 9 } as const;
export const MUST_PROSPECTUS_URL =
  'https://must.ac.mw/storage/186/MUST-PROSPECTUS-NEW-3.pdf#page=13';
export const MUST_OFFICIAL_PHOTO_URL =
  'https://www.must.ac.mw/imgs/hospital/img-1.jpg';
export const MUST_CAMPUS_MAP_URL =
  'https://www.openstreetmap.org/?mlat=-15.90241&mlon=35.21693#map=17/-15.90241/35.21693';

export type MustApproachState = {
  distanceM: number;
  bearingDeg: number;
  headingErrorDeg: number;
  withinLandingZone: boolean;
  controlledDescent: boolean;
  touchdownVerified: boolean;
};

export function evaluateMustApproach(
  state: {
    xM: number;
    zM: number;
    headingDeg: number;
    altitudeM: number;
    speedMS: number;
    climbRateMS: number;
    phase: string;
  },
): MustApproachState {
  const dx = MUST_PRACTICE_LANDING.x - state.xM;
  const dz = MUST_PRACTICE_LANDING.z - state.zM;
  const distanceM = Math.hypot(dx, dz);
  const bearingDeg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  const headingErrorDeg = ((bearingDeg - state.headingDeg + 540) % 360) - 180;
  const withinLandingZone = distanceM <= MUST_PRACTICE_LANDING.radiusM;
  const controlledDescent = withinLandingZone &&
    state.speedMS <= 1.5 && Math.abs(state.climbRateMS) <= 1 &&
    state.altitudeM <= 3;
  const touchdownVerified = withinLandingZone &&
    state.altitudeM <= 0.35 && state.speedMS <= 0.6 &&
    (state.phase === 'READY' || state.phase === 'OFF');
  return { distanceM, bearingDeg, headingErrorDeg, withinLandingZone, controlledDescent, touchdownVerified };
}
