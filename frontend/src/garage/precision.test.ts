import {describe,it,expect} from 'vitest';
import {newPhysical} from './physical';
import {manufacturingDefaults,type Vec3} from './manufacturing';
import {cadDefaults,cadSolids,solid,validateSolid} from './cad';
import {precisionDefaults,decompose,intersection,bodies,exactPairs,trialFasteners,mechanics,positionCheck,inspectionSignature,sweptInterval,motionCheck} from './precision';
const box=(x:number,y:number,z:number,center:Vec3=[0,0,0])=>{const p=newPhysical(),r=cadSolids(p)[0].row,a:Vec3=[-x/2,-y/2,-z/2],b:Vec3=[x/2,y/2,z/2],v:Vec3[]=[[a[0],a[1],a[2]],[b[0],a[1],a[2]],[b[0],b[1],a[2]],[a[0],b[1],a[2]],[a[0],a[1],b[2]],[b[0],a[1],b[2]],[b[0],b[1],b[2]],[a[0],b[1],b[2]]];return solid({...r,id:'test-box',bounds:[x,y,z],center},[[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].map(f=>f.map(i=>v[i])));};
describe('Precision polyhedral intersection and mechanics',()=>{
 it('computes exact box overlaps, containment, contact and disjoint solids',()=>{
  const a=decompose(box(10,10,10));expect(intersection(a,decompose(box(10,10,10,[5,0,0])))).toBeCloseTo(500,6);
  expect(intersection(a,decompose(box(2,2,2)))).toBeCloseTo(8,6);
  expect(intersection(a,decompose(box(10,10,10,[10,0,0])))).toBe(0);
  expect(intersection(a,decompose(box(10,10,10,[11,0,0])))).toBe(0);
 });
 it('resolves hollow arm interior and perforated mount without false envelope collision',()=>{
  const p=newPhysical(),s=cadSolids(p),arm=s.find(s=>s.id==='arm-0')!;
  expect(intersection(decompose(arm),decompose(box(10,10,10,arm.row.center)))).toBe(0);
  expect(intersection(decompose(arm),decompose(box(10,10,10,[arm.row.center[0],0,14])))).toBeCloseTo(200,5);
  p.manufacturing=manufacturingDefaults();p.manufacturing.mount.enabled=true;p.precision=precisionDefaults();p.precision.hardware=true;
  const parts=cadSolids(p),h=trialFasteners(p,parts);expect(h).toHaveLength(5);expect(h.every(x=>validateSolid(x).valid)).toBe(true);
  const plate=parts.find(s=>s.id==='mount-0')!,shaft=h.find(s=>s.id==='trial-bolt-shaft')!,nut=h.find(s=>s.id==='trial-nut')!;
  expect(intersection(decompose(plate),decompose(shaft))).toBeCloseTo(0,6);
  expect(intersection(decompose(nut),decompose(shaft))).toBeCloseTo(0,6);
  p.cad=cadDefaults();p.cad.offsetX=2;
  expect(intersection(decompose(plate),decompose(trialFasteners(p,parts)[0]))).toBeGreaterThan(1);
 });
 it('decomposes all current CAD solids and detects actual positive-volume landing joints',()=>{
  const p=newPhysical(),b=bodies(cadSolids(p)),pairs=exactPairs(b);
  expect(b).toHaveLength(39);expect(pairs.some(x=>x.a==='skid-0'&&x.b==='leg-0-0'&&x.mm3>0)).toBe(true);
  expect(pairs.some(x=>x.a==='arm-0'&&x.b==='mount-0')).toBe(false);
 });
 it('continuous translation detects between-endpoint collision and rejects contact-only passage',()=>{
  const a=decompose(box(2,2,2,[-4,0,0])),b=decompose(box(2,2,2));
  const intervals=a.flatMap(x=>b.flatMap(y=>{const t=sweptInterval(x,y,[8,0,0]);return t?[t]:[];}));
  expect(Math.min(...intervals.map(x=>x[0]))).toBeCloseTo(.25,6);expect(Math.max(...intervals.map(x=>x[1]))).toBeCloseTo(.75,6);
  const c=decompose(box(2,2,2,[-4,2,0]));expect(c.every(x=>b.every(y=>sweptInterval(x,y,[8,0,0])===null))).toBe(true);
 });
 it('calculates bounded preload and conservative clamp/friction from entered inputs',()=>{
  const p=newPhysical();p.precision={...precisionDefaults(),torque:.3,kMin:.1,kMax:.2,axialLoad:100,stiffnessRatio:.2,mu:.25,shearLoad:110,proofMPa:100};
  const r=mechanics(p)!;expect(r.low).toBeCloseTo(500);expect(r.high).toBeCloseTo(1000);expect(r.clamp).toBeCloseTo(420);expect(r.slip).toBeCloseTo(105);expect(r.slipRisk).toBe(true);
  p.precision.kMax=.05;expect(mechanics(p)).toBeNull();
 });
 it('uses diametral position with uncertainty and stamps design changes',()=>{
  const p=newPhysical(),r={x:.1,y:.1,u:.02,datum:'A/B/C',instrument:'calibrated',reference:'record',signature:inspectionSignature(p)};
  expect(positionCheck(r,.5).status).toBe('Within draft position limit');expect(positionCheck(r,.29).status).toBe('Indeterminate');expect(positionCheck(r,.2).status).toBe('Outside draft position limit');
  p.precision={...precisionDefaults(),positionTolerance:.25};expect(inspectionSignature(p)).not.toBe(r.signature);
 });
 it('fixed pose motion uses one sample',()=>{const p=newPhysical();p.precision={...precisionDefaults(),motion:'fixed'};expect(motionCheck(p,bodies(cadSolids(p)))?.frames).toHaveLength(1);});
});
