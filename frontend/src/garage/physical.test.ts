import {describe,expect,it} from 'vitest';
import {newPhysical,items,initialEntry,physicalSummary,physicalIssues} from './physical';
describe('physical assembly planner',()=>{
 it('has six independent hollow arms and uses material volume',()=>{
   const p=newPhysical(),a=items(p.dimensions).filter(r=>r.id.startsWith('arm-'));
   expect(a).toHaveLength(6);
   expect(a[0].massG).toBeCloseTo((30**2-26**2)*500*2700/1e6);
   expect(physicalSummary(p).cg![0]).toBeCloseTo(0);
   expect(physicalSummary(p).cg![1]).toBeCloseTo(0);
 });
 it('does not count unmeasured or unquoted items as actual',()=>{
   const p=newPhysical();p.records['arm-0']={...initialEntry,massG:160,priceMwk:4000,status:'Assembled'};
   const s=physicalSummary(p);
   expect(s.known).toBe(1);expect(s.measured).toBe(160);expect(s.cost).toBe(4000);expect(s.priced).toBe(1);expect(s.assembled).toBe(1);
 });
 it('rejects impossible sections and leaves rotor clearance pending',()=>{
   const p=newPhysical();expect(physicalSummary(p).clearance).toBeNull();
   p.dimensions.propDiameter=700;expect(physicalSummary(p).clearance).toBe(-50);
   p.dimensions.armWall=15;expect(physicalIssues(p.dimensions)).not.toHaveLength(0);expect(items(p.dimensions)).toHaveLength(0);
 });
 it('uses hollow second moment and cantilever formula',()=>{
   const p=newPhysical(),s=physicalSummary(p),I=(30**4-26**4)/12;
   expect(s.beam!.stress).toBeCloseTo(40*500*15/I);
   expect(s.beam!.deflection).toBeCloseTo(40*500**3/(3*70000*I));
 });
});
