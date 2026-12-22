import {useEffect,useRef,useState} from 'react';
import {flight} from './flight';
import {ACTIONS,ACTION_LABEL,CHANNELS,CHANNEL_LABEL,ControllerSession,beginCalibration,sampleCalibration,finishCalibration,connectionKey,deviceKey,defaultProfile,readProfile,readGamepads,mapController,learnAxis,validProfile,type PadFrame,type Profile,type AxisCalibration,type Channel} from './physicalController';
import './PhysicalController.css';

const STORAGE='penrose-virtual-controller-v1:';
const STANDARD_BUTTONS=['A / Cross','B / Circle','X / Square','Y / Triangle','LB / L1','RB / R1','LT / L2','RT / R2','Back / Share','Start / Options','Left stick','Right stick','D-pad up','D-pad down','D-pad left','D-pad right','Home'];
const buttonName=(p:PadFrame,i:number)=>'Button '+(i+1)+(p.mapping==='standard'&&STANDARD_BUTTONS[i]?' · '+STANDARD_BUTTONS[i]:'');
function loadProfile(pad:PadFrame):Profile{
  try{return readProfile(JSON.parse(localStorage.getItem(STORAGE+deviceKey(pad))??'null'),pad)}catch{return defaultProfile(pad)}
}
export function usePhysicalController(selectedMode:boolean,missingCore:boolean){
  const session=useRef(new ControllerSession()).current;
  const enabledRef=useRef(selectedMode);enabledRef.current=selectedMode;
  const missingRef=useRef(missingCore);missingRef.current=missingCore;
  const selectedRef=useRef('');
  const profileRef=useRef<Profile|null>(null);
  const padRef=useRef<PadFrame|null>(null);
  const calibrationRef=useRef<AxisCalibration[]|null>(null);
  const learnRef=useRef<{channel:Channel;baseline:number[]}|null>(null);
  const [pads,setPads]=useState<PadFrame[]>([]);
  const [selected,setSelected]=useState('');
  const [profile,setProfile]=useState<Profile|null>(null);
  const [calibration,setCalibration]=useState<AxisCalibration[]|null>(null);
  const [learning,setLearning]=useState<Channel|null>(null);
  const [error,setError]=useState('');
  const [browserError,setBrowserError]=useState('');
  const [status,setStatus]=useState({active:false,reason:session.reason});
  const [storageWarning,setStorageWarning]=useState(false);
  const publish=()=>setStatus(old=>old.active===session.active&&old.reason===session.reason?old:{active:session.active,reason:session.reason});
  function disable(reason='Controller disabled. Re-enable after motors stop.'){
    session.disable(flight,reason);publish();
  }
  function setConfig(next:Profile,pad:PadFrame){
    profileRef.current=next;setProfile(next);
    // Persist only valid settings; uncalibrated mappings still persist when using default calibration.
    if(validProfile(next,pad)){
      try{localStorage.setItem(STORAGE+deviceKey(pad),JSON.stringify(next));setStorageWarning(false)}
      catch{setStorageWarning(true)}
    }
  }
  function choose(pad:PadFrame){
    disable('Controller selected. Complete calibration and enable control.');
    selectedRef.current=connectionKey(pad);setSelected(selectedRef.current);padRef.current=pad;
    calibrationRef.current=null;setCalibration(null);learnRef.current=null;setLearning(null);
    const next=loadProfile(pad);profileRef.current=next;setProfile(next);setError('');
  }
  useEffect(()=>{
    const poll=()=>{
      const read=readGamepads(navigator),devices=read.pads;
      setPads(old=>(enabledRef.current?JSON.stringify(old)===JSON.stringify(devices):old.map(connectionKey).join('|')===devices.map(connectionKey).join('|'))?old:devices);
      setBrowserError(read.error);
      if(!enabledRef.current)return;
      if(!selectedRef.current&&devices.length)choose(devices[0]);
      const pad=devices.find(p=>connectionKey(p)===selectedRef.current)??null;
      padRef.current=pad;
      if(document.hidden){if(session.active)disable('Page hidden. Controlled stop/landing; re-enable to resume.');return}
      if(!pad){
        if(calibrationRef.current){calibrationRef.current=null;setCalibration(null)}
        if(learnRef.current){learnRef.current=null;setLearning(null)}
      }else{
        if(calibrationRef.current){
          const next=sampleCalibration(calibrationRef.current,pad);
          calibrationRef.current=next;setCalibration(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);
        }
        if(learnRef.current&&profileRef.current){
          const learn=learnRef.current,axis=learnAxis(learn.baseline,pad.axes);
          if(axis!==null){
            const current=profileRef.current,oldAxis=current.axes[learn.channel].axis;
            // Swap occupied channels rather than leaving duplicate axis bindings.
            const axes={...current.axes};
            const other=CHANNELS.find(c=>c!==learn.channel&&axes[c].axis===axis);
            if(other)axes[other]={...axes[other],axis:oldAxis};
            axes[learn.channel]={...axes[learn.channel],axis};
            setConfig({...current,axes,calibrated:false,calibration:defaultProfile(pad).calibration},pad);
            learnRef.current=null;setLearning(null);
          }
        }
      }
      session.poll(pad,flight,performance.now(),missingRef.current);
      publish();
    };
    const immediate=()=>poll();
    const disconnected=(event:GamepadEvent)=>{
      if(padRef.current?.index===event.gamepad.index&&session.active)disable('Controller disconnected. Controlled stop/landing; re-enable after motors stop.');
      poll();
    };
    const lostFocus=()=>{if(session.active)disable('Controller focus lost. Controlled stop/landing; re-enable to resume.')};
    const visibility=()=>{if(document.hidden)lostFocus();else poll()};
    poll();const timer=window.setInterval(poll,50);
    window.addEventListener('gamepadconnected',immediate);window.addEventListener('gamepaddisconnected',disconnected);
    window.addEventListener('blur',lostFocus);document.addEventListener('visibilitychange',visibility);
    return()=>{
      window.clearInterval(timer);window.removeEventListener('gamepadconnected',immediate);window.removeEventListener('gamepaddisconnected',disconnected);
      window.removeEventListener('blur',lostFocus);document.removeEventListener('visibilitychange',visibility);
      session.disable(flight,'Controller disconnected from this page.');
    };
  },[session]);
  useEffect(()=>{
    if(selectedMode&&!session.active){session.reason='Complete calibration and enable control.';publish();}
    if(!selectedMode){
      disable('Controller not selected.');calibrationRef.current=null;setCalibration(null);learnRef.current=null;setLearning(null);
    }
  },[selectedMode]);
  const pad=pads.find(p=>connectionKey(p)===selected)??null;
  const mapped=pad&&profile?mapController(pad,profile):null;
  const canStart=status.active&&!!mapped&&CHANNELS.every(c=>Math.abs(mapped[c])<=.12)&&!missingCore;
  const enable=()=>{
    const now=padRef.current,config=profileRef.current;
    if(!now||!config||calibrationRef.current||learnRef.current)return;
    session.enable(now,config,flight,performance.now(),missingRef.current);publish();
  };
  const update=(fn:(p:Profile)=>Profile)=>{
    if(session.active||calibrationRef.current||learnRef.current||!padRef.current||!profileRef.current)return;
    setConfig(fn(profileRef.current),padRef.current);
  };
  const startCalibration=()=>{
    const p=padRef.current;if(!p||session.active||learnRef.current)return;
    const next=beginCalibration(p);calibrationRef.current=next;setCalibration(next);
    if(next)setError('');
  };
  const completeCalibration=()=>{
    const p=padRef.current,config=profileRef.current,cal=calibrationRef.current;
    if(!p||!config||!cal)return;
    const next=finishCalibration(config,cal,p);
    if(!next){setError('Move all four mapped axes fully in both directions before saving.');return}
    setConfig(next,p);calibrationRef.current=null;setCalibration(null);setError('');
  };
  const cancelCalibration=()=>{calibrationRef.current=null;setCalibration(null);setError('')};
  const startLearn=(channel:Channel)=>{
    const p=padRef.current;if(!p||session.active||calibrationRef.current)return;
    learnRef.current={channel,baseline:[...p.axes]};setLearning(channel)
  };
  const cancelLearn=()=>{learnRef.current=null;setLearning(null)};
  const resetProfile=()=>update(()=>defaultProfile(padRef.current!));
  return {pads,pad,selected,profile,calibration,learning,error:error||browserError,status,mapped,canStart,storageWarning,choose,enable,disable,update,startCalibration,completeCalibration,cancelCalibration,startLearn,cancelLearn,resetProfile};
}
export type PhysicalControllerState=ReturnType<typeof usePhysicalController>;
export function PhysicalController({control,phase,missingCore}:{control:PhysicalControllerState;phase:string;missingCore:boolean}){
  const {pads,pad,selected,profile,calibration,learning,error,status,mapped,storageWarning}=control;
  const locked=status.active||!!calibration||!!learning;
  const ready=!!pad&&!!profile&&profile.calibrated&&validProfile(profile,pad);
  return <div className="pc-panel">
    <div className="pc-heading"><div><strong>Physical gaming controller</strong><p>USB or Bluetooth · browser gamepad input</p></div><span className={pad?'pc-connected':'pc-waiting'}>{pad?'DETECTED':'NOT CONNECTED'}</span></div>
    <p>Plug in the USB data cable or pair the controller in your device’s Bluetooth settings. Press a controller button while this page is focused. Compatible devices appear automatically.</p>
    <label className="pc-field">Detected controller<select value={selected} disabled={status.active||!!calibration||!!learning} onChange={e=>{const p=pads.find(x=>connectionKey(x)===e.target.value);if(p)control.choose(p)}}>
      <option value="">Waiting for controller…</option>
      {selected&&!pad&&<option value={selected}>Previously selected controller (disconnected)</option>}
      {pads.map(p=><option key={connectionKey(p)} value={connectionKey(p)}>{p.id||'Game controller'} · {p.axes.length} axes / {p.buttons.length} buttons</option>)}
    </select></label>
    <div className="pc-status" role="status">{status.reason}</div>
    {error&&<p className="vf-error">{error}</p>}
    {pad&&profile&&<>
      <p className="pc-device">{pad.mapping==='standard'?'Standard dual-stick mapping':'Custom / nonstandard mapping'} · Transport is managed by the operating system.</p>
      {pad.axes.length<4&&<p className="vf-error">Four independent axes are required for this simulator.</p>}
      <div className="pc-channels">{CHANNELS.map(c=><div key={c}><span>{CHANNEL_LABEL[c]}</span><div className="pc-meter"><i style={{left:mapped?((mapped[c]+1)*50)+'%':'50%'}}/></div><b>{mapped?Math.round(mapped[c]*100):'—'}%</b></div>)}</div>
      <div className="pc-raw"><details><summary>Raw axes and button diagnostics</summary><div className="pc-raw-grid">{pad.axes.map((v,i)=><span key={i}>A{i+1} <b>{Number.isFinite(v)?v.toFixed(2):'Invalid'}</b></span>)}</div><div className="pc-raw-grid">{pad.buttons.map((v,i)=><span key={i} className={v?'pc-pressed':''}>B{i+1} <b>{v?'On':'Off'}</b></span>)}</div></details></div>
      <details open className="pc-config"><summary>Calibration and channel mapping</summary>
        <div className="pc-row"><span className={ready?'pc-connected':'pc-waiting'}>{ready?'CALIBRATED':'CALIBRATION REQUIRED'}</span><button type="button" disabled={locked} onClick={control.resetProfile}>Reset profile</button></div>
        <p>{learning?'Move only the requested joystick axis until detected.':calibration?'Move all four mapped stick axes fully in both directions, then return them to center. Save the measured range.':'Center both sticks and start calibration to capture their neutral positions.'}</p>
        {calibration?<div className="pc-row"><button type="button" onClick={control.completeCalibration}>Save calibration</button><button type="button" onClick={control.cancelCalibration}>Cancel</button></div>:learning?<div className="pc-row"><strong>Learning {CHANNEL_LABEL[learning]}</strong><button type="button" onClick={control.cancelLearn}>Cancel</button></div>:<button type="button" disabled={locked||pad.axes.length<4} onClick={control.startCalibration}>Start joystick calibration</button>}
        {calibration&&<div className="pc-raw-grid">{CHANNELS.map(c=>{const m=calibration[profile.axes[c].axis];return <span key={c}>{CHANNEL_LABEL[c]}<b>{m?m.min.toFixed(2)+' / '+m.center.toFixed(2)+' / '+m.max.toFixed(2):'—'}</b></span>})}</div>}
        <fieldset disabled={locked}><legend>Stick assignments</legend>{CHANNELS.map(c=><div key={c} className="pc-map"><label>{CHANNEL_LABEL[c]}<select value={profile.axes[c].axis} onChange={e=>control.update(p=>{
          const axis=Number(e.target.value),previous=p.axes[c].axis,axes={...p.axes};const other=CHANNELS.find(k=>k!==c&&axes[k].axis===axis);if(other)axes[other]={...axes[other],axis:previous};axes[c]={...axes[c],axis};return {...p,axes,calibrated:false,calibration:defaultProfile(pad).calibration}
        })}>{pad.axes.map((_,i)=><option value={i} key={i}>Axis {i+1}</option>)}</select></label><button type="button" onClick={()=>control.startLearn(c)}>Learn</button><label className="pc-check"><input type="checkbox" checked={profile.axes[c].reverse} onChange={e=>control.update(p=>({...p,axes:{...p.axes,[c]:{...p.axes[c],reverse:e.target.checked}}}))}/> Reverse</label></div>)}</fieldset>
        <fieldset disabled={locked}><legend>Response</legend><label className="pc-field">Deadzone: {Math.round(profile.deadzone*100)}%<input type="range" min="0" max=".3" step=".01" value={profile.deadzone} onChange={e=>control.update(p=>({...p,deadzone:Number(e.target.value)}))}/></label><label className="pc-field">Soft center (expo): {Math.round(profile.expo*100)}%<input type="range" min="0" max="1" step=".05" value={profile.expo} onChange={e=>control.update(p=>({...p,expo:Number(e.target.value)}))}/></label></fieldset>
        <fieldset disabled={locked}><legend>Button assignments</legend>{ACTIONS.map(a=><label key={a} className="pc-field">{ACTION_LABEL[a]}<select value={profile.buttons[a]??''} onChange={e=>control.update(p=>{
          const n=e.target.value===''?null:Number(e.target.value),buttons={...p.buttons};const other=ACTIONS.find(k=>k!==a&&n!==null&&buttons[k]===n);if(other)buttons[other]=null;buttons[a]=n;return {...p,buttons}
        })}><option value="">Not assigned</option>{pad.buttons.map((_,i)=><option key={i} value={i}>{buttonName(pad,i)}</option>)}</select></label>)}</fieldset>
      </details>
      {storageWarning&&<p className="vf-warning">Browser storage unavailable; settings will not survive reload.</p>}
      <p>Profiles stay in this browser. The left vertical stick commands ascent/descent around neutral, not direct motor throttle.</p>
      <button type="button" className="vf-primary" disabled={!status.active&&(!ready||locked||missingCore||phase!=='OFF')} onClick={()=>status.active?control.disable('Controller disabled. Controlled stop/landing.'):control.enable()}>{status.active?'Disable controller · controlled stop':'Enable simulated controller'}</button>
    </>}
    <p className="vf-warning">Simulation only. On loss of controller connection, page focus or polling, input is released and the simulator attempts a controlled stop or landing. Reconnecting never automatically arms the motors.</p>
  </div>
}
