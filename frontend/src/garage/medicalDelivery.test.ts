import {describe,expect,it} from 'vitest';
import {FlightSim} from './flight';
import {MUST_ARRIVAL,MUST_CRUISE_HEIGHT} from '../world/mustCampus';
const run=(s:FlightSim,t:number)=>{for(let i=0;i<Math.round(t*50);i++)s.step(.02);};
const launch=(wind=1.5)=>{const s=new FlightSim();s.windMS=wind;s.windDeg=58;s.config.windGustMS=.5;s.start();run(s,7);expect(s.requestMedicalDelivery(MUST_ARRIVAL,MUST_CRUISE_HEIGHT,'Blood products (training)')).toBe(true);return s;};
describe('simulated clinic cargo flight',()=>{
 it('blocks takeoff before startup and with no payload',()=>{const s=new FlightSim();expect(s.requestMedicalDelivery(MUST_ARRIVAL,MUST_CRUISE_HEIGHT,'Blood')).toBe(false);s.start();run(s,7);s.payload1Kg=0;s.payload2Kg=0;expect(s.requestMedicalDelivery(MUST_ARRIVAL,MUST_CRUISE_HEIGHT,'Blood')).toBe(false);});
 it('climbs before transit, lands at the mapped-scene virtual pad, and only records handover after arrival',()=>{
   const s=launch();expect(s.completeMedicalHandover()).toBe(false);
   run(s,5);expect(s.snapshot().medicalMission?.stage).toBe('climb');expect(Math.hypot(s.snapshot().xM,s.snapshot().zM)).toBeLessThan(4);
   let peak=0;const stages=new Set<string>();for(let i=0;i<170;i++){run(s,1);const f=s.snapshot();peak=Math.max(peak,f.altitudeM);stages.add(f.medicalMission!.stage);if(['arrived','aborted'].includes(f.medicalMission!.stage))break;}
   const f=s.snapshot();
   expect(peak).toBeGreaterThan(27);expect(stages.has('transit')).toBe(true);expect(stages.has('landing')).toBe(true);
   expect(f.medicalMission?.stage).toBe('arrived');expect(f.phase).toBe('READY');expect(f.altitudeM).toBe(0);
   expect(Math.hypot(f.xM-MUST_ARRIVAL.x,f.zM-MUST_ARRIVAL.z)).toBeLessThan(5);
   expect(s.completeMedicalHandover()).toBe(true);expect(s.snapshot().medicalMission?.stage).toBe('delivered');
 });
 it('aborts on manual control, emergency, and resets mission state accurately',()=>{
   const s=launch();run(s,3);s.setInputs({forward:1});expect(s.snapshot().medicalMission?.stage).toBe('aborted');expect(s.completeMedicalHandover()).toBe(false);
   const e=launch();run(e,3);e.emergencyShutdown();expect(e.snapshot().medicalMission?.stage).toBe('aborted');e.reset();expect(e.snapshot().medicalMission).toBeNull();
 });
});

it('keeps the adjustable time-compressed mission at 20 simulated seconds with measured touchdown',()=>{
 const s=new FlightSim();s.start();run(s,7);
 expect(s.requestMedicalDelivery(MUST_ARRIVAL,MUST_CRUISE_HEIGHT,'Training cargo',20)).toBe(true);
 run(s,19);expect(s.snapshot().medicalMission?.stage).toBe('landing');
 run(s,1.02);const f=s.snapshot();expect(f.medicalMission?.stage).toBe('arrived');
 expect(f.medicalMission?.touchdownErrorM).toBeLessThan(.2);
 expect(f.medicalMission?.touchdownSpeedMS).toBe(0);
});
