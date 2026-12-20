import {describe,it,expect} from 'vitest';
import {newPhysical} from './physical';
import {contactDefaults,clampSolids,contactIssues,geometry,elasticPatch,runContact,contactSignature,classifyRecord,type LoadRecord} from './contact';
import {validateSolid,step} from './cad';
const model=()=>{const p=newPhysical();p.contact={...contactDefaults(),mesh:1,steps:5};return p;};
describe('local nonlinear contact FEM',()=>{
 it('produces watertight bored clamp plates and two round saddle inserts',()=>{
  const p=model();let s=clampSolids(p);expect(s).toHaveLength(2);expect(s.every(x=>validateSolid(x).valid)).toBe(true);
  const g=geometry(p);expect(validateSolid(s[0]).mm3).toBeLessThan(g.span*p.contact.depth*p.contact.thickness);
  p.contact.kind='landing';s=clampSolids(p);expect(s).toHaveLength(4);expect(s.every(x=>validateSolid(x).valid)).toBe(true);expect(step(s,true)).toContain('MANIFOLD_SOLID_BREP');
 });
 it('blocks hole/shaft and flange inconsistencies',()=>{const p=model();p.contact.holeDiameter=1;expect(contactIssues(p).length).toBeGreaterThan(0);expect(clampSolids(p)).toEqual([]);expect(()=>runContact(p)).toThrow();});
 it('passes constant-strain patch and strain-energy checks',()=>{const r=elasticPatch(model());expect(r.error).toBeLessThan(1e-12);expect(r.energy).toBeCloseTo(r.expected,8);});
 it('balances preload and applied loads, restricts contact to compression and Coulomb friction',()=>{
  const p=model(),r=runContact(p);expect(Math.abs(r.equilibrium.normalError)).toBeLessThan(1e-4);expect(Math.abs(r.equilibrium.shearError)).toBeLessThan(1e-4);
  expect(r.initial.clamp).toBeCloseTo(r.initial.bolts.reduce((s,b)=>s+b.tension,0),5);
  for(const c of r.peak.contacts){expect(c.normal).toBeGreaterThanOrEqual(0);expect(Math.abs(c.shear)).toBeLessThanOrEqual(p.contact.mu*c.normal+1e-7);}
  expect(r.mesh.elements.length).toBeGreaterThan(0);expect(r.peakResidual).toBeLessThan(1e-4);expect(r.vibration.frequency).toBeGreaterThan(0);
 });
 it('allows lift-off under opening load',()=>{const p=model();p.contact.normalLoad=2000;p.contact.shearLoad=0;const r=runContact(p);expect(r.peak.clamp).toBeCloseTo(0,5);expect(r.peak.maxGap).toBeGreaterThan(0);expect(r.peak.bolts.reduce((s,b)=>s+b.tension,0)).toBeCloseTo(2000,4);});
 it('has zero friction at mu=0 and routes shear through the bolt springs',()=>{const p=model();p.contact.mu=0;p.contact.normalLoad=0;p.contact.shearLoad=100;const r=runContact(p);expect(r.peak.contacts.every(c=>c.shear===0)).toBe(true);expect(r.peak.bolts.reduce((s,b)=>s+b.shear,0)).toBeCloseTo(100,5);});
 it('exposes mesh refinement, zero-load increment and unknown fatigue strength',()=>{const p=model();p.contact.normalLoad=p.contact.shearLoad=0;let a=runContact(p),b=runContact(p,1);expect(a.incrementalDisplacement).toBeCloseTo(0,10);expect(b.mesh.dofs).toBeGreaterThan(a.mesh.dofs);expect(b.fatigue.every(x=>x.utilization===null)).toBe(true);p.contact.fatigueStrength=100;p.contact.boltUltimate=400;expect(runContact(p).fatigue.every(x=>x.utilization!==null)).toBe(true);});
 it('distinguishes measured evidence, uncertainty, stale setup and no generated records',()=>{
  const p=model(),sig=contactSignature(p),r:LoadRecord={specimen:'S1',date:'2026-12-20',instrument:'CAL1',evidence:'review',normalN:40,shearN:20,measuredMm:.12,uncertaintyMm:.01,predictedMm:.1,limitMm:.04,signature:sig};
  expect(p.contact.records).toHaveLength(0);expect(classifyRecord(r,sig).status).toBe('Within entered comparison limit');
  expect(classifyRecord({...r,limitMm:.015},sig).status).toBe('Indeterminate');expect(classifyRecord({...r,limitMm:.005},sig).status).toBe('Outside entered comparison limit');
  p.contact.preload+=1;expect(classifyRecord(r,contactSignature(p)).status).toBe('Stale model / setup');
 });
});
