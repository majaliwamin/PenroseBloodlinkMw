import {describe,it,expect} from 'vitest';
import {FlightSim} from './flight';
import {MobileFlightSession,phoneInputs,type PhoneFrame,type PhoneStatus} from './mobileFlight';
const frame=(p:Partial<PhoneFrame>={}):PhoneFrame=>({pitch:0,roll:0,climb:0,yaw:0,sequence:1,command_id:0,command:'none',...p});
const status=(p:Partial<PhoneFrame>={}):PhoneStatus=>({connected:true,device_label:'phone',control:frame(p),control_age_ms:0});
describe('phone transmitter',()=>{
 it('maps four signed axes and requires a recent centered frame',()=>{const s=new MobileFlightSession(),sim=new FlightSim();expect(phoneInputs(frame({yaw:.5,roll:-.3,climb:1,pitch:.2}))).toEqual({yaw:.5,strafe:-.3,collective:1,forward:.2});expect(s.enable(status({climb:1}),0,0,sim,false)).toBe(false);expect(s.enable(status(),0,2600,sim,false)).toBe(false);expect(s.enable(status(),0,0,sim,true)).toBe(false);expect(s.enable(status(),0,0,sim,false)).toBe(true);});
 it('does not replay pre-enable commands; starts on new command and stops on loss',()=>{const s=new MobileFlightSession(),sim=new FlightSim();const old=status({command:'start',command_id:1});s.enable(old,0,0,sim,false);s.tick(old,0,10,sim,false);expect(sim.getState().phase).toBe('OFF');s.tick(status({sequence:2,command_id:2,command:'start'}),10,20,sim,false);expect(sim.getState().phase).toBe('STARTING');s.tick(null,20,30,sim,false);expect(s.active).toBe(false);expect(sim.getState().phase).toBe('STOPPING');});
 it('emergency latches and stale samples disable remote',()=>{const s=new MobileFlightSession(),sim=new FlightSim();s.enable(status(),0,0,sim,false);s.tick(status({sequence:2,command_id:1,command:'start'}),0,5,sim,false);s.tick(status({sequence:3,command_id:2,command:'emergency'}),0,10,sim,false);expect(s.active).toBe(false);expect(sim.getState().phase).toBe('SAFE_STOP');sim.reset();s.enable(status(),0,0,sim,false);s.tick(status(),0,6001,sim,false);expect(s.active).toBe(false);});
});

it('neutralizes delayed inputs and recovers without disarming, then stops after sustained loss',()=>{
 const session=new MobileFlightSession(),sim=new FlightSim();
 session.enable(status(),0,0,sim,false);
 session.tick(status({sequence:2,command_id:1,command:'start'}),0,10,sim,false);
 for(let i=0;i<700;i++)sim.step(.02);
 expect(sim.getState().phase).toBe('READY');
 session.tick(status({sequence:3,command_id:2,command:'takeoff'}),0,2600,sim,false);
 expect(sim.getState().phase).toBe('READY');
 expect(session.acknowledgedCommandId).toBe(1);
 session.tick(status({sequence:4,command_id:2,command:'takeoff'}),2700,2700,sim,false);
 expect(sim.getState().phase).toBe('FLYING');
 session.tick(status({sequence:5,command_id:2,pitch:1}),2700,2700,sim,false);
 expect(sim.getState().inputs.forward).toBe(1);
 session.tick(status({sequence:5,command_id:2,pitch:1}),2700,5500,sim,false);
 expect(session.active).toBe(true);expect(sim.getState().inputs.forward).toBe(0);
 session.tick(status({sequence:6,command_id:2,pitch:-1}),5600,5600,sim,false);
 expect(sim.getState().inputs.forward).toBe(-1);
 session.tick(status({sequence:6,command_id:2,pitch:-1}),5600,11601,sim,false);
 expect(session.active).toBe(false);expect(sim.getState().inputs.forward).toBe(0);
});
