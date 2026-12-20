import type {FlightInputs,FlightSim} from './flight';

export type PhoneCommand='none'|'start'|'stop'|'takeoff'|'land'|'emergency';
export type PhoneFrame={pitch:number;roll:number;climb:number;yaw:number;sequence:number;command_id:number;command:PhoneCommand};
export type PhoneStatus={connected:boolean;device_label:string|null;control:PhoneFrame|null;control_age_ms:number|null};
export const PHONE_TIMEOUT=1500;
export function validFrame(f:PhoneFrame|null|undefined):f is PhoneFrame{
  return !!f&&[f.pitch,f.roll,f.climb,f.yaw].every(v=>Number.isFinite(v)&&Math.abs(v)<=1)&&Number.isSafeInteger(f.sequence)&&f.sequence>=0&&Number.isSafeInteger(f.command_id)&&f.command_id>=0&&['none','start','stop','takeoff','land','emergency'].includes(f.command);
}
export function phoneInputs(f:PhoneFrame):FlightInputs{return {forward:f.pitch,strafe:f.roll,collective:f.climb,yaw:f.yaw};}
export const neutral=(f:PhoneFrame)=>Object.values(phoneInputs(f)).every(n=>Math.abs(n)<=.1);
export function freshPhone(status:PhoneStatus|null,receivedAt:number,now:number):status is PhoneStatus & {control:PhoneFrame}{
  return !!status?.connected&&validFrame(status.control)&&typeof status.control_age_ms==='number'&&status.control_age_ms>=0&&status.control_age_ms+Math.max(0,now-receivedAt)<PHONE_TIMEOUT;
}
export class MobileFlightSession{
  active=false;
  reason='Pair your phone and enable remote control.';
  private id=0;
  private sequence=-1;
  enable(status:PhoneStatus|null,receivedAt:number,now:number,sim:FlightSim,missingCore:boolean){
    if(missingCore||sim.getState().phase!=='OFF'||sim.getState().manualMotors){this.reason='Restore the assembly and stop the motors before enabling.';return false;}
    if(!freshPhone(status,receivedAt,now)||!neutral(status.control)){this.reason='Wait for a live phone signal and center both sticks.';return false;}
    this.id=status.control.command_id;this.sequence=status.control.sequence;this.active=true;sim.releaseInputs();this.reason='Phone enabled. Start motors from your phone.';return true;
  }
  disable(sim:FlightSim,reason:string){if(this.active){sim.releaseInputs();sim.stop();}this.active=false;this.reason=reason;}
  tick(status:PhoneStatus|null,receivedAt:number,now:number,sim:FlightSim,missingCore:boolean){
    if(!this.active)return;
    if(missingCore||!freshPhone(status,receivedAt,now)||status.control.sequence<this.sequence){this.disable(sim,'Phone signal lost or assembly incomplete. Controlled stop/landing; re-enable after motors stop.');return;}
    const f=status.control;this.sequence=f.sequence;
    if(f.command_id>this.id){
      this.id=f.command_id;
      if(f.command==='emergency'){this.active=false;sim.releaseInputs();sim.emergencyShutdown();this.reason='Emergency stop. Reset flight and re-enable.';return;}
      if(f.command==='stop'||f.command==='land'){this.disable(sim,'Landing / stopping. Re-enable after motors stop.');return;}
      if(f.command==='start'&&neutral(f)&&sim.getState().phase==='OFF')sim.start();
      if(f.command==='takeoff'&&neutral(f))sim.requestTakeoff();
    }
    const phase=sim.getState().phase;
    if(phase==='READY'||phase==='FLYING')sim.setInputs(phoneInputs(f));else sim.releaseInputs();
  }
}
