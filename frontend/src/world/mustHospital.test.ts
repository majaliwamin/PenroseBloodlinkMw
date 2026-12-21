import { describe, expect, it } from 'vitest';
import { locationById } from './geo';
import {
  MUST_DESTINATION_ID, MUST_CAMPUS_REFERENCE, MUST_CLINIC_REFERENCE,
  MUST_PRACTICE_LANDING, MUST_PROSPECTUS_URL, evaluateMustApproach,
} from './mustHospital';

describe('MUST Teaching Hospital evidence-aware virtual destination', () => {
  it('is selectable and labels the campus position as unverified hospital footprint', () => {
    const p = locationById(MUST_DESTINATION_ID);
    expect(p.name).toContain('MUST Teaching Hospital');
    expect(p.country).toBe('Malawi');
    expect(p.lat).toBe(MUST_CAMPUS_REFERENCE.lat);
    expect(p.lng).toBe(MUST_CAMPUS_REFERENCE.lng);
    expect(p.description).toMatch(/not|unverified/i);
    expect(MUST_CLINIC_REFERENCE.lng).not.toBe(p.lng);
    expect(MUST_PROSPECTUS_URL).toContain('MUST-PROSPECTUS');
  });

  it('guides the aircraft northwards to the fictional practice target', () => {
    const result = evaluateMustApproach({
      xM: 0, zM: 0, headingDeg: 0, altitudeM: 8, speedMS: 3,
      climbRateMS: 0, phase: 'FLYING',
    });
    expect(result.distanceM).toBeCloseTo(83, 3);
    expect(result.bearingDeg).toBeCloseTo(0, 5);
    expect(result.headingErrorDeg).toBeCloseTo(0, 5);
    expect(result.withinLandingZone).toBe(false);
    expect(result.touchdownVerified).toBe(false);
  });

  it('rejects premature touchdown and only verifies a slow, near-ground landing', () => {
    const near = {
      xM: MUST_PRACTICE_LANDING.x,
      zM: MUST_PRACTICE_LANDING.z + 3,
      headingDeg: 0, altitudeM: 0.12,
      speedMS: 0.2, climbRateMS: 0, phase: 'READY',
    };
    expect(evaluateMustApproach(near).touchdownVerified).toBe(true);
    expect(evaluateMustApproach({ ...near, speedMS: 3 }).touchdownVerified).toBe(false);
    expect(evaluateMustApproach({ ...near, altitudeM: 4 }).touchdownVerified).toBe(false);
    expect(evaluateMustApproach({ ...near, phase: 'FLYING' }).touchdownVerified).toBe(false);
    expect(evaluateMustApproach({ ...near, xM: 30 }).touchdownVerified).toBe(false);
  });
});
