import { describe,expect,it,vi } from 'vitest';
import {FlightSim,MOTOR_LAYOUT,acquireFlightTicker} from './flight';
import {mixThrust,rotorWrench,rotorPosition,MODEL_YAW} from './flightDynamics';
const run=(s:FlightSim,t:number)=>{for(let i=0;i<Math.round(t*100);i++)s.step(.01);};
function airborne(c1=.8,c2=.8){const s=new FlightSim();s.payload1Kg=c1;s.payload2Kg=c2;s.start();run(s,7);s.requestTakeoff();run(s,6);return s;}
describe('Motor-driven concept aircraft',()=>{
 it('advances the shared clock without relying on a WebGL render loop',()=>{
  let frame:FrameRequestCallback|undefined;let id=0;
  vi.stubGlobal('window',{});vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{frame=fn;return ++id;});
  vi.stubGlobal('cancelAnimationFrame',()=>{frame=undefined;});
  try{
   const s=new FlightSim();s.start();
   const release1=acquireFlightTicker(s),release2=acquireFlightTicker(s);
   expect(id).toBe(1);frame!(performance.now()+50);expect(s.snapshot().simTimeSec).toBeGreaterThan(0);
   release1();expect(frame).toBeDefined();release2();expect(frame).toBeUndefined();
  }finally{vi.unstubAllGlobals();}
 });
 it('catches up ordinary frame stalls without integrating an unbounded suspended-tab gap',()=>{
  let frame:FrameRequestCallback|undefined;
  vi.stubGlobal('window',{});vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{frame=fn;return 1});
  vi.stubGlobal('cancelAnimationFrame',()=>{frame=undefined;});
  try{
   const s=new FlightSim(),release=acquireFlightTicker(s),start=performance.now();
   frame!(start+300);
   expect(s.getState().simTimeSec).toBeCloseTo(.3,1);
   const before=s.getState().simTimeSec;
   frame!(start+10000);
   expect(s.getState().simTimeSec-before).toBeCloseTo(.5,6);
   release();
  }finally{vi.unstubAllGlobals();}
 });
 it('allocates physical force and torque in the corrected frame',()=>{
  const f=mixThrust(60,-2,-.2,-1,MOTOR_LAYOUT,0,0,50);
  const w=rotorWrench(MOTOR_LAYOUT.map((m,i)=>({...m,thrustN:f[i]})),0,0);
  expect(w.lift).toBeCloseTo(60);expect(w.tx).toBeCloseTo(-2);expect(w.ty).toBeCloseTo(-.2);expect(w.tz).toBeCloseTo(-1);
  expect(rotorPosition(90).x).toBeLessThan(0);expect(rotorPosition(180).z).toBeLessThan(0);expect(MODEL_YAW).toBe(-Math.PI/2);
 });
 it.each([['forward',1,'zM',-1],['forward',-1,'zM',1],['strafe',1,'xM',1],['strafe',-1,'xM',-1]] as const)('moves %s %s through differential thrust', (axis,value,coord,sign)=>{
  const s=airborne();const before=s.snapshot();s.setInputs({[axis]:value});run(s,.2);
  expect(new Set(s.snapshot().motors.map(m=>Math.round(m.rpm))).size).toBeGreaterThan(1);
  run(s,2);const after=s.snapshot();expect((after[coord]-before[coord])*sign).toBeGreaterThan(1);
  expect(after.motors.every(m=>m.escPct>=0&&m.escPct<=100&&m.thrustN>=0)).toBe(true);
 });
 it('pays more power for payload and responds to wind',()=>{
  const light=airborne(0,0),heavy=airborne(2,2);
  expect(heavy.snapshot().powerW).toBeGreaterThan(light.snapshot().powerW);
  expect(heavy.snapshot().motors.reduce((sum,m)=>sum+m.thrustN,0)).toBeGreaterThan(light.snapshot().motors.reduce((sum,m)=>sum+m.thrustN,0));
  light.windMS=5;light.windDeg=90;run(light,1);
  expect(light.snapshot().xM).toBeGreaterThan(.1);
 });
 it('yaw changes heading in both directions and power discharges battery',()=>{
  for(const sign of [-1,1]){const s=airborne();const battery=s.snapshot().batteryPct;s.setInputs({yaw:sign});run(s,1.5);
  const heading=(s.snapshot().headingDeg+180)%360-180;expect(heading*sign).toBeGreaterThan(20);expect(s.snapshot().batteryPct).toBeLessThan(battery);}
 });
 it('returns and lands at home using motor-derived motion',()=>{
  const s=airborne();s.setInputs({forward:1});run(s,3);s.releaseInputs();s.setFlightMode('Return to home');run(s,25);
  expect(s.snapshot().phase).toBe('READY');expect(Math.hypot(s.snapshot().xM,s.snapshot().zM)).toBeLessThan(2);
 });
});

