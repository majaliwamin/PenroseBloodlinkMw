import {describe,it,expect} from 'vitest';
import {skyLayout,lightsOn} from './flightEnvironment';
import {flightWorldPosition,wrapWorld,positiveModulo} from './flightPresentation';
describe('Flight environment',()=>{
 it('randomizes a stable night sky per simulation seed',()=>{
  expect(skyLayout(20)).toEqual(skyLayout(20));
  expect(skyLayout(20).moon).not.toEqual(skyLayout(21).moon);
  expect(skyLayout(20).stars).toHaveLength(520);
  expect(skyLayout(20).clouds).toHaveLength(42);
 });
 it('turns exterior lights off at night by default but allows an explicit override',()=>{
  expect(lightsOn(false,null)).toBe(true);expect(lightsOn(true,null)).toBe(false);
  expect(lightsOn(true,true)).toBe(true);expect(lightsOn(false,false)).toBe(false);
 });
 it('wraps moving environment instead of allowing objects to disappear at long distances',()=>{
  const p=flightWorldPosition(10000000,-10000000,3);
  expect(p.y).toBeGreaterThan(1);expect(Math.abs(wrapWorld(p.worldX,160))).toBeLessThanOrEqual(80);
  expect(positiveModulo(-.5,1)).toBe(.5);
 });
});
