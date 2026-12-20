/** Browser Gamepad input, strictly for the virtual flight simulator. No hardware output. */
import {clamp,type FlightInputs,type FlightSim} from './flight';

export const CHANNELS=['yaw','collective','strafe','forward'] as const;
export type Channel=typeof CHANNELS[number];
export const ACTIONS=['armStop','land','emergency'] as const;
export type Action=typeof ACTIONS[number];
export const CHANNEL_LABEL:Record<Channel,string>={yaw:'Yaw',collective:'Climb / descent',strafe:'Roll',forward:'Pitch'};
export const ACTION_LABEL:Record<Action,string>={armStop:'Start / stop motors',land:'Land',emergency:'Emergency stop'};
export type AxisCalibration={min:number;center:number;max:number};
export type AxisBinding={axis:number;reverse:boolean};
export type Profile={
  axes:Record<Channel,AxisBinding>;
  buttons:Record<Action,number|null>;
  calibration:AxisCalibration[];
  calibrated:boolean;
  deadzone:number;
  expo:number;
};
export type PadFrame={index:number;id:string;mapping:string;axes:number[];buttons:boolean[]};
export const neutral=():FlightInputs=>({yaw:0,collective:0,strafe:0,forward:0});
const defaultCal=():AxisCalibration=>({min:-1,center:0,max:1});
export const deviceKey=(p:PadFrame)=>JSON.stringify([p.id,p.mapping,p.axes.length,p.buttons.length]);
export const connectionKey=(p:PadFrame)=>JSON.stringify([p.index,deviceKey(p)]);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export function defaultProfile(p:PadFrame):Profile{
  return {
    axes:{yaw:{axis:0,reverse:false},collective:{axis:1,reverse:true},strafe:{axis:2,reverse:false},forward:{axis:3,reverse:true}},
    buttons:{armStop:p.buttons.length>0?0:null,land:p.buttons.length>1?1:null,emergency:p.buttons.length>3?3:null},
    calibration:p.axes.map(defaultCal),calibrated:false,deadzone:.08,expo:.25,
  };
}
export function validProfile(profile:Profile,pad:PadFrame):boolean{
  if(!profile||!profile.axes||!profile.buttons||!Array.isArray(profile.calibration)||typeof profile.calibrated!=='boolean')return false;
  const axes=CHANNELS.map(c=>profile.axes[c]);
  if(!axes.every(a=>a&&Number.isInteger(a.axis)&&a.axis>=0&&a.axis<pad.axes.length&&typeof a.reverse==='boolean'))return false;
  if(new Set(axes.map(a=>a.axis)).size!==CHANNELS.length)return false;
  const buttons=ACTIONS.map(a=>profile.buttons[a]);
  if(!buttons.every(b=>b===null||(Number.isInteger(b)&&b>=0&&b<pad.buttons.length)))return false;
  const bound=buttons.filter(b=>b!==null);
  if(new Set(bound).size!==bound.length)return false;
  if(!finite(profile.deadzone)||profile.deadzone<0||profile.deadzone>.3||!finite(profile.expo)||profile.expo<0||profile.expo>1)return false;
  if(profile.calibration.length!==pad.axes.length)return false;
  return axes.every(a=>{
    const c=profile.calibration[a.axis];
    return c&&finite(c.min)&&finite(c.center)&&finite(c.max)&&c.min>=-1&&c.max<=1&&c.center-c.min>=.2&&c.max-c.center>=.2;
  });
}
export function readProfile(raw:unknown,pad:PadFrame):Profile{
  const p=raw as Profile;
  return p&&validProfile(p,pad)?p:defaultProfile(pad);
}
export function shapeAxis(raw:number,c:AxisCalibration,reverse:boolean,deadzone:number,expo:number):number{
  const delta=raw-c.center;
  const v=clamp(delta/(delta>=0?c.max-c.center:c.center-c.min),-1,1)*(reverse?-1:1);
  if(Math.abs(v)<=deadzone)return 0;
  const n=Math.sign(v)*(Math.abs(v)-deadzone)/(1-deadzone);
  return (1-expo)*n+expo*n*n*n;
}
export function mapController(pad:PadFrame,profile:Profile):FlightInputs|null{
  if(!validProfile(profile,pad)||!pad.axes.every(finite))return null;
  const result=neutral();
  for(const channel of CHANNELS){const {axis,reverse}=profile.axes[channel];result[channel]=shapeAxis(pad.axes[axis],profile.calibration[axis],reverse,profile.deadzone,profile.expo)}
  return result;
}
export function beginCalibration(pad:PadFrame):AxisCalibration[]|null{
  if(!pad.axes.every(finite))return null;
  return pad.axes.map(center=>({center,min:center,max:center}));
}
export function sampleCalibration(cal:AxisCalibration[],pad:PadFrame):AxisCalibration[]|null{
  if(cal.length!==pad.axes.length||!pad.axes.every(finite))return null;
  return cal.map((c,i)=>({center:c.center,min:Math.min(c.min,pad.axes[i]),max:Math.max(c.max,pad.axes[i])}));
}
export function finishCalibration(profile:Profile,cal:AxisCalibration[],pad:PadFrame):Profile|null{
  // Non-mapped trigger axes may be one-sided; only mapped flight axes must have a two-sided sweep.
  const next={...profile,calibration:cal,calibrated:true};
  if(!validProfile(next,pad))return null;
  return next;
}
export function learnAxis(baseline:number[],axes:number[]):number|null{
  if(baseline.length!==axes.length||!axes.every(finite))return null;
  const deltas=axes.map((v,i)=>Math.abs(v-baseline[i]));
  const largest=Math.max(...deltas),index=deltas.indexOf(largest);
  return largest>=.55&&deltas.every((v,i)=>i===index||v<largest-.15)?index:null;
}
export function readGamepads(nav:Pick<Navigator,'getGamepads'>):{pads:PadFrame[];error:string}{
  try{
    if(typeof nav.getGamepads!=='function')return {pads:[],error:'This browser does not expose the Gamepad API.'};
    return {pads:Array.from(nav.getGamepads()).flatMap(g=>g?.connected?[{id:g.id,index:g.index,mapping:g.mapping,axes:Array.from(g.axes),buttons:Array.from(g.buttons,b=>b.pressed||b.value>.7)}]:[]),error:''};
  }catch{return {pads:[],error:'Controller access is blocked by this browser or page.'}}
}
const allNeutral=(inputs:FlightInputs)=>CHANNELS.every(c=>Math.abs(inputs[c])<=.12);
const buttonsReleased=(p:PadFrame,profile:Profile)=>ACTIONS.every(a=>profile.buttons[a]===null||!p.buttons[profile.buttons[a]!]);

/** Explicit control latch. A reconnect, changed device, focus loss or polling interruption requires re-enabling. */
export class ControllerSession {
  active=false;
  reason='Enable control after calibration.';
  private key='';
  private profile:Profile|null=null;
  private previous: boolean[]=[];
  private lastPoll=0;
  enable(pad:PadFrame,profile:Profile,sim:FlightSim,now:number,missingCore=false):boolean{
    const mapped=mapController(pad,profile);
    if(missingCore||sim.getState().phase!=='OFF'||sim.getState().manualMotors){this.reason='Restore the assembly and stop the simulated motors before enabling.';return false}
    if(!profile.calibrated||!mapped){this.reason='Complete calibration with four distinct axis mappings.';return false}
    if(!allNeutral(mapped)||!buttonsReleased(pad,profile)){this.reason='Center both sticks and release mapped buttons before enabling.';return false}
    this.active=true;this.key=connectionKey(pad);this.profile=profile;this.previous=[...pad.buttons];this.lastPoll=now;
    sim.releaseInputs();this.reason='Controller enabled. Start the simulated motors to fly.';return true;
  }
  disable(sim:FlightSim,reason:string){
    if(this.active){sim.releaseInputs();sim.stop()}
    this.active=false;this.key='';this.profile=null;this.previous=[];this.reason=reason;
  }
  poll(pad:PadFrame|null,sim:FlightSim,now:number,missingCore=false){
    if(!this.active||!this.profile)return;
    if(!pad||connectionKey(pad)!==this.key||now-this.lastPoll>500||missingCore){
      this.disable(sim,missingCore?'Assembly incomplete: controller disabled.':'Controller signal lost or interrupted. Controlled stop/landing; re-enable after motors stop.');return;
    }
    this.lastPoll=now;const p=this.profile,inputs=mapController(pad,p);
    if(!inputs||pad.buttons.length!==this.previous.length){this.disable(sim,'Invalid controller data. Controlled stop/landing.');return}
    const pressed=(action:Action)=>{const i=p.buttons[action];return i!==null&&pad.buttons[i]&&!this.previous[i]};
    const emergency=pressed('emergency'),land=pressed('land'),arm=pressed('armStop');this.previous=[...pad.buttons];
    if(emergency){sim.releaseInputs();sim.emergencyShutdown('Physical controller emergency stop');this.active=false;this.profile=null;this.reason='Emergency stop. Reset flight, then re-enable control.';return}
    if(sim.getState().phase==='SAFE_STOP'||sim.getState().phase==='EMERGENCY'){this.active=false;this.profile=null;this.reason='Emergency stop. Reset flight, then re-enable control.';return}
    if(land){sim.releaseInputs();sim.requestLanding();return}
    if(arm){
      if(sim.getState().phase==='OFF'){if(allNeutral(inputs)&&!sim.getState().manualMotors)sim.start();else this.reason='Center the sticks before starting motors.'}
      else {sim.releaseInputs();sim.stop();return}
    }
    if(['LANDING','STOPPING'].includes(sim.getState().phase)){sim.releaseInputs();return}
    sim.setInputs(inputs);
  }
}
