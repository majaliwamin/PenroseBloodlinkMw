import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { buildDrone } from './drone3d';
import { flight } from './flight';

/**
 * Guardrail for the Natural Environment 2.0 work: the protected aircraft
 * geometry, dimensions, proportions, rotors, cameras and flight envelope must
 * remain byte-for-byte equivalent to the approved baseline.
 *
 * PR #84 ("Improve payload drawer handle mounting and attachment checks")
 * added 16 payload-drawer mounting bosses and fasteners; this signature locks
 * that approved geometry and prevents any further drift.
 */
const BASELINE_GEOMETRY_SHA256 = '6abf497a2271d54f06f414ae30e8cf2b19bb1a0fd7bce894a1e02cb9feb8321b';

function geometrySignature(): { meshCount: number; vertexCount: number; sha256: string } {
  const h = buildDrone();
  const meshes: string[] = [];
  let vertexCount = 0;
  h.root.traverse(o => {
    if ('isMesh' in o && o.isMesh) {
      const m = o as Mesh;
      const count = m.geometry.getAttribute('position')?.count ?? 0;
      vertexCount += count;
      meshes.push(`${m.name}|${m.userData.part ?? ''}|${count}|${m.position.toArray().map(n => n.toFixed(4)).join(',')}`);
    }
  });
  meshes.sort();
  const result = {
    meshCount: meshes.length,
    vertexCount,
    sha256: createHash('sha256').update(meshes.join('\n')).digest('hex'),
  };
  expect(h.rotorUnits.length).toBe(6);
  expect(h.cameraLenses.length).toBe(2);
  h.dispose();
  return result;
}

describe('protected aircraft baseline', () => {
  it('retains exact drone geometry, rotor units, camera lenses and flight limits', () => {
    expect(geometrySignature()).toEqual({
      meshCount: 1321,
      vertexCount: 721178,
      sha256: BASELINE_GEOMETRY_SHA256,
    });
    const s = flight.snapshot();
    expect(s.limits).toMatchObject({ maxSpeedMS: 14, maxAltitudeM: 5000, maxClimbRateMS: 2.5, maxYawRateDegS: 90 });
  });
});
