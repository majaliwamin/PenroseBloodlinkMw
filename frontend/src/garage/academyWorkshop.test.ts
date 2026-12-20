import {describe,expect,it,vi} from 'vitest';
import {buildDrone} from './drone3d';
import {standard} from './model';
import {patchVisual} from './visualEdits';
import {checkAssembly,installedComponent,emptyEvidence,updateEvidence,restoreWorkshop,workshops} from './academyWorkshop';
import {acquireFlightTicker,FlightSim} from './flight';
import {flightPresentation} from './flightPresentation';

describe('3D academy workshop',()=>{
 it('uses actual model pieces, endpoints and parent hierarchy for checks',()=>{
  const drone=buildDrone();
  try{
   const components=drone.components,parts=standard(), initial=checkAssembly(components,parts,{},true);
   expect(components.length).toBeGreaterThan(200);expect(initial.links).toBeGreaterThan(40);expect(initial.ready).toBe(true);
   const link=components.find(c=>c.kind==='connection'&&!c.protects&&c.fromId&&c.toId)!;
   const endpoint=components.find(c=>c.id===link.fromId)!;
   const disconnected=patchVisual({},link.id,{installed:false});
   expect(checkAssembly(components,parts,disconnected,true).broken.map(c=>c.id)).toContain(link.id);
   expect(checkAssembly(components,parts,patchVisual(disconnected,link.id,{installed:true}),true).ready).toBe(true);
   const removed=patchVisual({},endpoint.id,{installed:false});
   expect(checkAssembly(components,parts,removed,true).ready).toBe(false);
   expect(installedComponent(endpoint,components,parts,removed)).toBe(false);
   expect(checkAssembly(components,parts,{},false).ready).toBe(false);
   expect(checkAssembly(components,parts,patchVisual({},endpoint.id,{x:.2}),true).ready).toBe(false);
   parts.motors.installed=false;expect(checkAssembly(components,parts,{},true).ready).toBe(false);
  } finally {drone.dispose()}
 },60000);
 it('tracks actual simulated takeoff, hover, motion, yaw and landing',()=>{
  const sim=new FlightSim();let e=emptyEvidence();
  const run=(n:number)=>{for(let t=0;t<n;t+=.02){sim.step(.02);e=updateEvidence(e,sim.snapshot())}};
  expect(sim.start()).toBe(true);run(7);expect(sim.requestTakeoff()).toBe(true);run(8);
  expect(e.airborne&&e.hover).toBe(true);
  sim.setInputs({forward:.5,yaw:.5});run(3);expect(e.distance&&e.turned).toBe(true);
  sim.releaseInputs();sim.requestLanding();run(8);expect(e.landed).toBe(true);sim.stop();run(4);expect(sim.snapshot().phase).toBe('OFF');
  expect(flightPresentation(0,0,0).y).toBe(0);expect(flightPresentation(0,0,3).y).toBeGreaterThan(1);
  expect(flightPresentation(10,10,3).x).toBeGreaterThan(2);expect(flightPresentation(10,10,3).cameraX).toBeGreaterThan(0);
 });
 it('advances each store once even with multiple subscribers',()=>{
  const frames=new Map<number,FrameRequestCallback>();let id=0;
  vi.stubGlobal('window',{});vi.stubGlobal('requestAnimationFrame',(f:FrameRequestCallback)=>{frames.set(++id,f);return id});vi.stubGlobal('cancelAnimationFrame',(n:number)=>frames.delete(n));
  const a=new FlightSim(),b=new FlightSim();a.start();b.start();
  const x=acquireFlightTicker(a),y=acquireFlightTicker(a),z=acquireFlightTicker(b);
  try{
   expect(frames.size).toBe(2);
   const tick=(t:number)=>{const current=[...frames];frames.clear();current.forEach(([,f])=>f(t))};
   tick(performance.now()+80);
   expect(a.snapshot().simTimeSec).toBeGreaterThan(0);expect(b.snapshot().simTimeSec).toBeGreaterThan(0);
   expect(a.snapshot().simTimeSec).toBeCloseTo(b.snapshot().simTimeSec,1);
   x();expect(frames.size).toBe(2);y();expect(frames.size).toBe(1);z();expect(frames.size).toBe(0);
  }finally{x();y();z();vi.unstubAllGlobals()}
 });
 it('preserves separate validated module progress IDs',()=>{expect(workshops).toHaveLength(12);expect(restoreWorkshop('[1,2,2,12,13,"1",null]')).toEqual([1,2,12]);expect(restoreWorkshop('bad')).toEqual([])});
});
