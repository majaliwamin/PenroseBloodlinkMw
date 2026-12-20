import {describe,it,expect} from 'vitest';
import {newPhysical} from './physical';
import {dynamicsDefaults,patch3d,radialReturn,vonMises,static3d,runDynamics3d,modes3d,harmonicAmplitude,newmark,calibrate,dynamicsSignature,type CalibrationRecord} from './dynamics3d';
describe('3D structural dynamics and calibration',()=>{
 it('reproduces affine six-component strain on every tetrahedron',()=>expect(patch3d(newPhysical())).toBeLessThan(1e-12));
 it('returns J2 stress to the hardening surface and preserves plastic deformation on elastic unload',()=>{
  const m={E:70000,nu:.3,yield:100,H:1000,density:2700},old={ep:[0,0,0,0,0,0],alpha:0};
  const s=radialReturn([.01,-.003,-.003,0,0,0],old,m);expect(s.plastic).toBe(true);expect(s.state.alpha).toBeGreaterThan(0);expect(vonMises(s.stress)).toBeCloseTo(m.yield+m.H*s.state.alpha,6);expect(s.state.ep.slice(0,3).reduce((a,b)=>a+b,0)).toBeCloseTo(0,12);
  const unloaded=radialReturn(s.state.ep,s.state,m);expect(unloaded.plastic).toBe(false);expect(vonMises(unloaded.stress)).toBeCloseTo(0,8);expect(unloaded.state.alpha).toBe(s.state.alpha);
 });
 it('solves two distinct solid meshes and conserves upper-body force balance',()=>{
  const p=newPhysical(),r=runDynamics3d(p);expect(r.refined.tets.length).toBeGreaterThan(r.base.tets.length);expect(r.refined.nd).toBeGreaterThan(r.base.nd);
  expect(Math.abs(r.refined.equilibrium.upperNormal)).toBeLessThan(1e-4);expect(Math.abs(r.refined.equilibrium.upperShear)).toBeLessThan(1e-4);expect(r.refined.peak.pressures.every(x=>x.force>=0)).toBe(true);
  expect(r.dynamic.modes).toHaveLength(4);expect(r.dynamic.modes.every(x=>x.frequency>0&&x.residual<1e-3)).toBe(true);expect(r.dynamic.timeResolution).toBe(true);expect(r.dynamic.transient.length).toBeGreaterThan(100);
 });
 it('resolves complete contact lift off and real plastic load history',()=>{
  const p=newPhysical();p.dynamics3d={...dynamicsDefaults(),normalLoad:2000,shearLoad:0};const a=static3d(p);expect(a.peak.contactForce).toBeCloseTo(0,5);expect(a.peak.maxGap).toBeGreaterThan(0);
  p.dynamics3d={...dynamicsDefaults(),upperYield:.1,lowerYield:.1,normalLoad:-1000,shearLoad:0};const b=static3d(p);expect(b.peak.maxPlastic).toBeGreaterThan(0);expect(Math.abs(b.permanent)).toBeGreaterThan(1e-6);expect(b.unload.maxPlastic).toBeGreaterThanOrEqual(b.peak.maxPlastic-1e-10);
 });
 it('matches diagonal generalized eigenvalues and orthonormal modes',()=>{
  const m=modes3d([[8,0,0],[0,18,0],[0,0,40]],[2,2,2],3);expect(m.map(x=>x.lambda)).toEqual(expect.arrayContaining([expect.closeTo(4,8),expect.closeTo(9,8),expect.closeTo(20,8)]));expect(m.every(x=>x.residual<1e-6)).toBe(true);for(const x of m)expect(x.vector.reduce((s,v)=>s+2*v*v,0)).toBeCloseTo(1,8);
 });
 it('matches closed-form SDOF harmonic and step transient benchmarks',()=>{
  expect(harmonicAmplitude(100,.05,0,10)).toBeCloseTo(.1,10);expect(harmonicAmplitude(100,.05,10,10)).toBeCloseTo(1,10);
  const dt=.001,steps=1000,out=newmark(100,0,()=>10,dt,steps);expect(out.at(-1)).toBeCloseTo(.1*(1-Math.cos(10)),5);
 });
 it('fits only calibration records, predicts separate holdouts and ignores stale signatures',()=>{
  const p=newPhysical(),sig=dynamicsSignature(p),r:CalibrationRecord={specimen:'specimen',date:'2026-12-20',instrument:'CAL-1',evidence:'test',role:'calibration',measuredHz:90,uncertaintyHz:1,predictedHz:100,measuredMm:.1,uncertaintyMm:.01,predictedMm:.1,signature:sig};
  const f=calibrate([r,{...r,role:'verification',measuredHz:95},{...r,signature:'stale',measuredHz:20}],sig)!;expect(f.factor).toBeCloseTo(.9);expect(f.massMultiplier).toBeCloseTo(1/.81);expect(f.holdout[0].error).toBeCloseTo(-5);expect(f.train).toHaveLength(1);expect(calibrate([{...r,role:'verification'}],sig)).toBeNull();
  p.dynamics3d={...dynamicsDefaults(),massScale:2};expect(dynamicsSignature(p)).not.toBe(sig);
 });
});
