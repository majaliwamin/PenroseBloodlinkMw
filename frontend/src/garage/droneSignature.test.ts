import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { buildDrone } from './drone3d';
import { flight } from './flight';

/**
 * Guardrail for the Natural Environment 2.0 work: the protected aircraft
 * geometry, dimensions, proportions, rotors, cameras and flight envelope must
 * remain byte-for-byte equivalent to the pre-2.0 baseline.
 */
const BASELINE_GEOMETRY_SHA256 = 'c38ad021967acc78d04ea3980e00f7dea53a97b39d917e726674b4fb8dd56f98';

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
      meshCount: 1305,
      vertexCount: 719770,
      sha256: BASELINE_GEOMETRY_SHA256,
    });
    const s = flight.snapshot();
    expect(s.limits).toMatchObject({ maxSpeedMS: 14, maxAltitudeM: 5000, maxClimbRateMS: 2.5, maxYawRateDegS: 90 });
  });
});
