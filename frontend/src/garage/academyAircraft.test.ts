import {describe,it,expect} from 'vitest';
import {aircraftCases,benchTotals,dimensionStudy,passAircraft,restoreAircraft} from './academyAircraft';
import {physicalDefaults} from './physical';
describe('current aircraft supplement',()=>{
 it('covers each module and preserves separately validated progress',()=>{
  expect(aircraftCases).toHaveLength(12);
  let progress={};
  for(const [i,c] of aircraftCases.entries()){
   expect(c.lesson.length).toBeGreaterThan(100);
   expect(passAircraft(i+1,(c.correct+1)%3,progress)).toBe(progress);
   progress=passAircraft(i+1,c.correct,progress);
  }
  expect(Object.keys(restoreAircraft(JSON.stringify(progress)))).toHaveLength(12);
  expect(restoreAircraft('{"1":0,"2":true,"99":0}')).toEqual({});
  expect(restoreAircraft('bad')).toEqual({});
 });
 it('calculates static totals, not an installation release',()=>{
  const r=benchTotals(6);
  expect(r.currentA).toBeCloseTo(207.6);expect(r.connectorMargin).toBeCloseTo(-137.6);expect(r.moduleMargin).toBeCloseTo(-7.6);
  expect(r.powerW).toBe(9750);
 });
 it('screens current dimensional geometry and cover width',()=>{
  const r=dimensionStudy(physicalDefaults);
  expect(r.gap).toBeCloseTo(91.2);expect(r.mountEnvelopeGap).toBeCloseTo(-3.8);expect(r.tubeArea).toBe(224);
  expect(r.coverReduction).toBeCloseTo(43.75);expect(r.energyWh).toBe(444);expect(r.releaseStatus).toContain('BLOCKED');
 });
});
