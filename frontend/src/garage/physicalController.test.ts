import {describe,it,expect} from 'vitest';
import {FlightSim} from './flight';
import {defaultProfile,readProfile,mapController,beginCalibration,sampleCalibration,finishCalibration,learnAxis,ControllerSession,readGamepads,type PadFrame} from './physicalController';
const pad=(axes=[0,0,0,0],buttons=[false,false,false,false]):PadFrame=>({index:0,id:'Test gaming controller',mapping:'standard',axes,buttons});
const calibrated=(p=pad())=>({...defaultProfile(p),calibrated:true});
const run=(s:FlightSim,sec:number)=>{for(let i=0;i<sec*50;i++)s.step(.02)};
describe('Physical game controller simulation adapter',()=>{
 it('maps Mode 2 dual sticks to the shared virtual flight inputs and deadzone',()=>{
  const p=pad([.9,-.7,.5,-1]),profile=calibrated(p);profile.expo=0;profile.deadzone=0;
  expect(mapController(p,profile)).toEqual({yaw:.9,collective:.7,strafe:.5,forward:1});
  expect(mapController(pad([.04,0,-.04,0]),calibrated())).toEqual({yaw:0,collective:0,strafe:0,forward:0});
  profile.axes.yaw.reverse=true;expect(mapController(p,profile)?.yaw).toBe(-.9);
 });
 it('requires a two-sided calibration sweep and learns uniquely moved axes',()=>{
  const p=pad([.05,-.05,.02,-.1]),profile=defaultProfile(p),start=beginCalibration(p)!;
  expect(finishCalibration(profile,start,p)).toBeNull();
  const low=sampleCalibration(start,pad([-.8,-.9,-.9,-.8]))!;
  const full=sampleCalibration(low,pad([.8,.9,.8,.9]))!;
  const complete=finishCalibration(profile,full,p)!;expect(complete.calibrated).toBe(true);
  expect(mapController(p,complete)).toEqual({yaw:0,collective:0,strafe:0,forward:0});
  expect(learnAxis([0,0,0,0],[.1,0,.8,.1])).toBe(2);
  expect(learnAxis([0,0,0,0],[.8,.75,0,0])).toBeNull();
 });
 it('rejects malformed profiles, duplicate axes/buttons and nonfinite inputs',()=>{
  const p=pad(),a=calibrated();a.axes.forward.axis=0;expect(mapController(p,a)).toBeNull();
  const b=calibrated();b.buttons.land=b.buttons.armStop;expect(mapController(p,b)).toBeNull();
  expect(readProfile({bad:true},p)).toEqual(defaultProfile(p));
  expect(mapController(pad([0,0,0,NaN]),calibrated())).toBeNull();
 });
 it('detects supported pads and handles blocked browser access',()=>{
  const g={...pad(),connected:true,buttons:[{pressed:false,value:.8}]} as unknown as Gamepad;
  expect(readGamepads({getGamepads:()=>[null,g]}).pads[0].buttons).toEqual([true]);
  expect(readGamepads({getGamepads:()=>{throw Error('blocked')}}).error).toContain('blocked');
 });
 it('requires explicit calibrated neutral activation and rising-edge buttons',()=>{
  const sim=new FlightSim(),session=new ControllerSession(),p=pad(),profile=calibrated();
  expect(session.enable(p,defaultProfile(p),sim,0)).toBe(false);
  expect(session.enable(pad([0,-1,0,0]),profile,sim,0)).toBe(false);
  expect(session.enable(pad(undefined,[true,false,false,false]),profile,sim,0)).toBe(false);
  expect(session.enable(p,profile,sim,0,true)).toBe(false);
  expect(session.enable(p,profile,sim,0)).toBe(true);
  session.poll(pad(undefined,[true,false,false,false]),sim,50);
  expect(sim.getState().phase).toBe('STARTING');
  session.poll(pad(undefined,[true,false,false,false]),sim,100);
  expect(sim.getState().phase).toBe('STARTING');
  run(sim,7);session.poll(p,sim,150);sim.step(.02);
  session.poll(pad([0,-.9,0,0]),sim,200);run(sim,2);
  expect(sim.getState().phase).toBe('FLYING');
  session.poll(pad(undefined,[false,true,false,false]),sim,250);
  expect(sim.getState().phase).toBe('LANDING');
 });
 it('disconnect initiates controlled landing and never re-enables on reconnect or source replacement',()=>{
  const sim=new FlightSim(),s=new ControllerSession(),p=pad();expect(s.enable(p,calibrated(),sim,0)).toBe(true);
  sim.start();run(sim,7);sim.requestTakeoff();run(sim,3);
  s.poll(null,sim,50);expect(s.active).toBe(false);expect(sim.getState().phase).toBe('LANDING');
  expect(sim.getState().inputs).toEqual({yaw:0,collective:0,strafe:0,forward:0});
  s.poll(pad([1,-1,1,-1]),sim,100);expect(s.active).toBe(false);
  const sim2=new FlightSim(),s2=new ControllerSession();s2.enable(p,calibrated(),sim2,0);sim2.start();
  s2.poll({...p,index:1},sim2,50);expect(sim2.getState().phase).toBe('STOPPING');
 });
 it('disables on an interrupted polling loop or incomplete assembly and supports emergency priority',()=>{
  const s=new ControllerSession(),sim=new FlightSim();s.enable(pad(),calibrated(),sim,0);sim.start();s.poll(pad(),sim,501);expect(s.active).toBe(false);expect(sim.getState().phase).toBe('STOPPING');
  sim.reset();s.enable(pad(),calibrated(),sim,1000);sim.start();s.poll(pad(),sim,1050,true);expect(s.active).toBe(false);
  sim.reset();s.enable(pad(),calibrated(),sim,2000);sim.start();s.poll(pad(undefined,[true,true,false,true]),sim,2050);expect(sim.getState().phase).toBe('SAFE_STOP');expect(s.active).toBe(false);
 });
});
