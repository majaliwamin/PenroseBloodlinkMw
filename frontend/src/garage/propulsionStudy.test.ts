import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {physicalDefaults} from './physical';
import {PROPULSION,BENCH_POINTS,propulsionAssessment,ARM_VISUAL} from './propulsionStudy';
import {buildDrone,ROTOR_RADIUS} from './drone3d';
describe('Propulsion candidate and arm streamlining',()=>{
 it('checks the voltage, rotor gap and separate connector and distribution limitations',()=>{
  const a=propulsionAssessment(physicalDefaults);
  expect(a.candidateMatchesMotorAndEsc).toBe(true);
  expect(a.energyWh).toBe(444);expect(a.gap).toBeCloseTo(91.2);expect(a.peak).toBeCloseTo(207.6);
  expect(a.connectorHeadroomA).toBeCloseTo(-137.6);expect(a.moduleHeadroomA).toBeCloseTo(-7.6);
  expect(a.mountEnvelopeGap).toBeCloseTo(-3.8);expect(a.packFootprint).toBe(true);
  expect(a.releaseStatus).toMatch(/BLOCKED/);
  expect(physicalDefaults.propDiameter).toBeNull();
  expect(BENCH_POINTS.every(b=>b.currentA<=PROPULSION.motor.peakA)).toBe(true);
  expect(propulsionAssessment({...physicalDefaults,armLength:350,trayWidth:50,propDiameter:600})).toMatchObject({packFootprint:false,chosenPropMismatch:true});
 });
 it('keeps the actual 30 mm visual tube and narrows its removable cable cover',()=>{
  const h=buildDrone();
  for(let i=0;i<6;i++){
   const tube=h.root.getObjectByName(`arm-${i}-tube`) as THREE.Mesh;
   const lid=h.root.getObjectByName(`arm-${i}-raceway-lid`) as THREE.Mesh;
   tube.geometry.computeBoundingBox();lid.geometry.computeBoundingBox();
   expect(tube.geometry.boundingBox!.getSize(new THREE.Vector3()).z).toBeCloseTo(30*ROTOR_RADIUS/650);
   expect(lid.geometry.boundingBox!.getSize(new THREE.Vector3()).z).toBeCloseTo(ARM_VISUAL.racewayScene);
   expect(lid.geometry.boundingBox!.getSize(new THREE.Vector3()).z).toBeLessThan(ARM_VISUAL.previousRacewayScene);
  }h.dispose();
 });
});
