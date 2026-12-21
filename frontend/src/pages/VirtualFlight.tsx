import { useEffect, useRef, useState } from 'react';
import { apiPost, apiGet, api } from '../lib/api';
import { Garage3D } from '../garage/Garage3D';
import {closedAccess} from '../garage/drone3d';
import { HOME_CAMERA, type Camera } from '../garage/DroneViewport';
import { PARTS, standard, clamp, type Assembly, type PartId } from '../garage/model';
import { flight, type FlightSnapshot, type LightingPreset, type TimeOfDay, type FlightScenario, LIGHTING_PRESETS, SCENARIO_PRESETS } from '../garage/flight';
import './VirtualFlight.css';
import {MobileFlightSession,freshPhone,type PhoneStatus} from '../garage/mobileFlight';
import {PhysicalController,usePhysicalController} from '../garage/PhysicalController.tsx';
import {cleanVisualEdits,type VisualEdits} from '../garage/visualEdits';

type PairSession = { pair_id: string; expires_in_seconds: number; connect_url: string; qr_svg_data: string };
type PairStatus = PhoneStatus;

function loadGarageAssembly():{parts:Assembly;visualEdits:VisualEdits;aircraftKey:string;linked:boolean}{
  const fallback=standard();
  try{
    const aircraftKey=sessionStorage.getItem('penrose-garage-selected-aircraft')||'concept';
    const raw=sessionStorage.getItem('penrose-garage-assembly-v1:'+aircraftKey);
    if(!raw)return {parts:fallback,visualEdits:{},aircraftKey,linked:false};
    const parsed=JSON.parse(raw) as Partial<Assembly>;
    for(const part of PARTS){
      const item=parsed[part.id];
      if(!item||typeof item!=='object'||typeof item.installed!=='boolean'||!['scale','x','y','z','angle','mass'].every(k=>typeof item[k as keyof typeof item]==='number')||typeof item.color!=='string'){
        return {parts:fallback,visualEdits:{},aircraftKey,linked:false};
      }
    }
    return {parts:parsed as Assembly,visualEdits:cleanVisualEdits(JSON.parse(sessionStorage.getItem('penrose-garage-visual-v1:'+aircraftKey)??'{}')),aircraftKey,linked:true};
  }catch{return {parts:fallback,visualEdits:{},aircraftKey:'concept',linked:false};}
}

const snapshotSignature=(s:FlightSnapshot)=>[s.phase,s.startupProgress.toFixed(2),s.altitudeM.toFixed(2),s.speedMS.toFixed(1),s.climbRateMS.toFixed(1),s.headingDeg.toFixed(0),s.pitchDeg.toFixed(1),s.rollDeg.toFixed(1),s.batteryPct.toFixed(1),s.manualMotors?1:0,s.autoTakeoff?1:0,s.assistForward.toFixed(2),...Object.values(s.inputs).map(v=>v.toFixed(2)),s.motors.map(m=>Math.round(m.rpm)+'/'+Math.round(m.targetRpm)).join(','),s.message,s.lighting.nav?1:0,s.lighting.beacon?1:0,s.lighting.strobe?1:0,s.lighting.landing?1:0,s.lighting.search?1:0,s.lighting.downward?1:0,s.lighting.preset,s.lighting.beaconOn?1:0,s.lighting.strobeOn?1:0,s.environment.timeOfDay,s.environment.transition.toFixed(2),s.environment.scenario,s.environment.visibility.toFixed(2)].join('|');

export function VirtualFlightPage(){
  const [garage,setGarage]=useState(loadGarageAssembly);
  const [access,setAccess]=useState(closedAccess);
  const [drawers,setDrawers]=useState({C1:false,C2:false});
  const serviceOpen=Object.values(access).some(Boolean)||Object.values(drawers).some(Boolean);
  const [serviceClosed,setServiceClosed]=useState(true);
  const missingCore=serviceOpen||!serviceClosed||['frame','arms','esc','motors','propellers','battery','controller'].some(id=>!garage.parts[id as PartId].installed)||Object.entries(garage.visualEdits).some(([id,e])=>!e.installed&&/^(frame|arms|esc|motors|propellers|battery|controller):/.test(id));
  useEffect(()=>{if(missingCore)flight.reset();},[missingCore]);
  const [camera,setCamera]=useState<Camera>(HOME_CAMERA);
  const [pair,setPair]=useState<PairSession|null>(null);
  const [remote,setRemote]=useState<PairStatus|null>(null);
  const remoteRef=useRef<PairStatus|null>(null);
  const remoteAt=useRef(0);const phoneSession=useRef(new MobileFlightSession());
  const [phoneUi,setPhoneUi]=useState({active:false,reason:phoneSession.current.reason,live:false});
  const missingRef=useRef(missingCore);missingRef.current=missingCore;
  const pairRef=useRef<PairSession|null>(null);
  const syncPhone=()=>{const session=phoneSession.current,live=freshPhone(remoteRef.current,remoteAt.current,performance.now());setPhoneUi(old=>old.active===session.active&&old.reason===session.reason&&old.live===live?old:{active:session.active,reason:session.reason,live});};
  const disablePhone=(reason:string)=>{phoneSession.current.disable(flight,reason);syncPhone();};
  const [snap,setSnap]=useState<FlightSnapshot>(()=>flight.snapshot());
  const lastSig=useRef('');
  const [throttle,setThrottle]=useState(50);
  const throttleRef=useRef(throttle);throttleRef.current=throttle;
  const [manualMotors,setManualMotors]=useState(false);
  const manualRef=useRef(manualMotors);manualRef.current=manualMotors;
  const [motorRpm,setMotorRpm]=useState<number[]>([1400,1400,1400,1400,1400,1400]);
  const [keys,setKeys]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [mode,setMode]=useState<'computer'|'mobile'|'controller'>('computer');
  const modeRef=useRef(mode);modeRef.current=mode;
  const controller=usePhysicalController(mode==='controller',missingCore);
  const held=useRef(new Set<string>());
  const changeMode=(next:typeof mode)=>{
    if(next===modeRef.current)return;
    if(modeRef.current==='controller')controller.disable('Control source changed. Controlled stop/landing.');
    if(modeRef.current==='mobile')disablePhone('Control source changed. Re-enable phone control.');
    if(next!=='computer'){
      flight.releaseInputs();flight.stop();flight.setManualMotors(false);setManualMotors(false);setThrottle(50);
    }
    held.current.clear();setKeys([]);modeRef.current=next;setMode(next);
  };
  const pushSnapshot=()=>{const s=flight.snapshot();const sig=snapshotSignature(s);if(sig!==lastSig.current){lastSig.current=sig;setSnap(s);}};
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{if(modeRef.current!=='computer'||e.defaultPrevented)return;if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','q','e','r','f',' '].includes(e.key.toLowerCase())){if(e.target instanceof HTMLElement&&(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||(e.target.tagName==='BUTTON'&&e.key===' ')))return;e.preventDefault();held.current.add(e.key.toLowerCase());setKeys([...held.current]);}};
    const up=(e:KeyboardEvent)=>{held.current.delete(e.key.toLowerCase());setKeys([...held.current]);};
    const blur=()=>{if(modeRef.current==='mobile')disablePhone('Desktop lost focus. Re-enable after motors stop.');held.current.clear();setKeys([]);flight.setInputs({forward:0,strafe:0,collective:0,yaw:0});};
    const visibility=()=>{if(document.hidden)blur();};document.addEventListener('visibilitychange',visibility);
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[]);
  // Control loop: keyboard, on-screen pad and paired phone all write into the one shared flight store.
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(modeRef.current==='controller'){pushSnapshot();return;}
      if(modeRef.current==='mobile'){phoneSession.current.tick(remoteRef.current,remoteAt.current,performance.now(),flight,missingRef.current);syncPhone();pushSnapshot();return;}
      const k=(...names:string[])=>names.some(n=>held.current.has(n));
      const keyForward=(k('w','arrowup')?1:0)-(k('s','arrowdown')?1:0);
      const keyStrafe=(k('d')?1:0)-(k('a')?1:0);
      const yaw=(k('arrowright')?1:0)-(k('arrowleft')?1:0);
      const climb=(k('e')?1:0)-(k('q')?1:0);
      const trim=(k('r')?2:0)-(k('f')?2:0);
      if(trim)setThrottle(t=>clamp(t+trim,0,100));
      flight.setInputs({forward:keyForward,strafe:keyStrafe,collective:clamp((throttleRef.current-50)/50+climb,-1,1),yaw});
      pushSnapshot();
    },50);
    return()=>window.clearInterval(timer);
  },[]);
  useEffect(()=>():void=>{held.current.clear();phoneSession.current.disable(flight,'Page closed.');const oldPair=pairRef.current;pairRef.current=null;if(oldPair)void api('/mobile-pairing/'+oldPair.pair_id,{method:'DELETE'}).catch(()=>{});flight.releaseInputs();const phase=flight.getState().phase;if(phase==='FLYING'||phase==='LANDING')flight.stop();},[]);
  useEffect(()=>{
    if(!pair?.pair_id)return;
    let active=true,timer:number|undefined;
    const poll=async()=>{const started=performance.now();try{const s=await apiGet<PairStatus>('/mobile-pairing/'+pair.pair_id);if(active&&pairRef.current?.pair_id===pair.pair_id){remoteAt.current=started;remoteRef.current=s;setRemote(s);syncPhone();setError('');}}catch(e){if(active&&pairRef.current?.pair_id===pair.pair_id){remoteRef.current=null;setRemote(null);disablePhone('Phone connection lost. Re-enable after motors stop.');setError(e instanceof Error?e.message:'Remote connection lost.');}}finally{if(active&&pairRef.current?.pair_id===pair.pair_id)timer=window.setTimeout(poll,140);}};
    void poll();return()=>{active=false;clearTimeout(timer);};
  },[pair?.pair_id]);
  const disconnectPhone=async()=>{disablePhone('Phone disconnected. Pair again.');const old=pairRef.current;pairRef.current=null;setPair(null);remoteRef.current=null;setRemote(null);if(old)try{await api('/mobile-pairing/'+old.pair_id,{method:'DELETE'});}catch{setError('Could not revoke old session; remote control is disabled locally.');}};
  const pairPhone=async()=>{setBusy(true);setError('');try{await disconnectPhone();const s=await apiPost<PairSession>('/mobile-pairing/create',{purpose:'flight'});pairRef.current=s;setPair(s);}catch{setError('Could not create phone pairing.');}finally{setBusy(false);}};
  const enablePhone=()=>{phoneSession.current.enable(remoteRef.current,remoteAt.current,performance.now(),flight,missingCore);syncPhone();};
  const release=()=>{if(modeRef.current==='mobile')disablePhone('Controls released. Re-enable after motors stop.');if(modeRef.current==='controller')controller.disable('Controls released. Controlled stop/landing.');held.current.clear();setKeys([]);flight.releaseInputs();};
  const hold=(key:string,on:boolean)=>{if(on)held.current.add(key);else held.current.delete(key);setKeys([...held.current]);};
  const refreshGarage=()=>{if(modeRef.current==='mobile')disablePhone('Garage refreshed. Re-enable control.');if(modeRef.current==='controller')controller.disable('Garage assembly refreshed. Re-enable control.');flight.reset();setGarage(loadGarageAssembly());};
  const resetFlight=()=>{release();flight.reset();setManualMotors(false);setThrottle(50);setMotorRpm([1400,1400,1400,1400,1400,1400]);pushSnapshot();};
  const emergency=()=>{if(modeRef.current==='mobile')disablePhone('Emergency stop. Reset and re-enable.');if(modeRef.current==='controller')controller.disable('Emergency shutdown. Reset flight and re-enable control.');held.current.clear();setKeys([]);flight.emergencyShutdown();pushSnapshot();};
  const toggleManual=(on:boolean)=>{setManualMotors(on);flight.setManualMotors(on,on?motorRpm:undefined);pushSnapshot();};
  const changeMotor=(index:number,value:number)=>{setMotorRpm(old=>old.map((n,j)=>j===index?value:n));flight.setMotorTestTarget(index,value);pushSnapshot();};
  const act=(fn:()=>boolean)=>{fn();pushSnapshot();};
  const phase=snap.phase;
  const running=phase==='READY'||phase==='FLYING';
  const startLabel=phase==='OFF'?'START MOTORS':phase==='READY'?'STOP MOTORS':phase==='FLYING'||phase==='LANDING'?'STOP Â· LAND':'IN SEQUENCE';
  const startAction=()=>{if(phase==='OFF'&&(missingCore||(mode==='controller'&&!controller.canStart)||(mode==='mobile'&&!phoneUi.active)))return;if(phase==='OFF')act(()=>flight.start());else if(phase==='READY'||phase==='FLYING'||phase==='LANDING'){if(mode==='mobile')disablePhone('Desktop stop. Re-enable after motors stop.');act(()=>flight.stop());}};
  const startDisabled=(phase==='OFF'&&(missingCore||(mode==='controller'&&!controller.canStart)||(mode==='mobile'&&!phoneUi.active)))||!(phase==='OFF'||phase==='READY'||phase==='FLYING'||phase==='LANDING');
  return <main className="virtual-flight">
    <header className="vf-heading"><div><h2>Virtual Flight Control</h2><p>Fly the same 3D Penrose BloodlinkMw model and shared aircraft state used in the Garage workbench.</p></div><span className="vf-status"><i/> SIMULATION ACTIVE</span></header>
    <section className="vf-stage">
      <div className="vf-stage-top"><span>Penrose BloodlinkMw Â· 3D ENGINEERED MODEL</span><span>{garage.linked?'GARAGE ASSEMBLY LINKED':'STANDARD GARAGE ASSEMBLY'} Â· {snap.phaseLabel.toUpperCase()} Â· SIMULATION</span></div>
      <div className="vf-model">
        <Garage3D parts={garage.parts} visualEdits={garage.visualEdits} camera={camera} setCamera={setCamera} selected={null} onSelect={(_id:PartId)=>{}} explode={0} cutaway={false} isolate={null} hidden={[]} wireframe={false} drawers={drawers} onDrawersChange={setDrawers} access={access} onAccessChange={setAccess} serviceLocked={phase!=='OFF'} onServiceClosedChange={setServiceClosed} flightBound flightControls={<>
          <div className="garage-flight-status"><strong>Flight controller Â· {mode==='computer'?'Keyboard / touch':mode==='mobile'?'Phone':'Gamepad'}</strong><span>{snap.phaseLabel} Â· {snap.altitudeM.toFixed(1)} m Â· {snap.speedMS.toFixed(1)} m/s Â· {snap.headingDeg.toFixed(0)}Â°</span></div>
          <div className="garage-flight-actions"><button className={phase==='OFF'?'flight-primary':''} disabled={startDisabled} onClick={startAction}>{startLabel}</button><button disabled={phase!=='READY'||snap.manualMotors||missingCore||(mode==='controller'&&!controller.status.active)||(mode==='mobile'&&!phoneUi.active)} onClick={()=>act(()=>flight.requestTakeoff())}>Take off</button><button disabled={phase!=='FLYING'||mode==='mobile'} onClick={()=>act(()=>flight.hover())}>Hover</button><button disabled={phase!=='FLYING'||mode==='mobile'} onClick={()=>act(()=>flight.cruise())}>Cruise</button><button disabled={phase!=='FLYING'} onClick={()=>{if(mode==='mobile')disablePhone('Desktop landing. Re-enable after motors stop.');act(()=>flight.requestLanding());}}>Land</button><button className="flight-emergency" disabled={phase==='OFF'} onClick={emergency}>Emergency stop</button><button onClick={resetFlight}>Reset</button><button onClick={release}>Release controls</button></div>
          {mode==='computer'&&<><div className="garage-flight-actions garage-flight-directions" aria-label="Virtual flight directions">{([['w','Forward'],['s','Reverse'],['a','Left'],['d','Right'],['e','Climb'],['q','Descend'],['arrowleft','Yaw left'],['arrowright','Yaw right']] as const).map(([key,label])=><button key={key} disabled={phase!=='FLYING'} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);hold(key,true)}} onPointerUp={()=>hold(key,false)} onPointerCancel={()=>hold(key,false)} onLostPointerCapture={()=>hold(key,false)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(key,true)}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(key,false)}}} onBlur={()=>hold(key,false)}>{label}</button>)}</div><label className="flight-collective">Collective <b>{throttle}%</b><input type="range" min="0" max="100" value={throttle} disabled={!running} onChange={e=>setThrottle(Number(e.target.value))}/></label></>}
          <span className="garage-flight-help" role="status">{snap.message}</span>
        </>} />
      </div>
      <div className="vf-model-caption"><span>{garage.linked?'Loaded from Garage session assembly':'Using the standard Garage Penrose BloodlinkMw assembly'} Â· Rotor animation is slowed and position is emphasized for display</span><button onClick={refreshGarage}>Refresh Garage assembly</button></div>
      <div className="vf-hud"><div><small>ALTITUDE</small><b>{snap.altitudeM.toFixed(1)} <em>m</em></b></div><div><small>GROUND SPEED</small><b>{snap.speedMS.toFixed(1)} <em>m/s</em></b></div><div><small>HEADING</small><b>{snap.headingDeg.toFixed(0)}<em>Â°</em></b></div><div><small>PITCH / ROLL</small><b>{snap.pitchDeg.toFixed(0)}Â° / {snap.rollDeg.toFixed(0)}Â°</b></div><div><small>VERTICAL RATE</small><b>{snap.climbRateMS.toFixed(1)} <em>m/s</em></b></div><div><small>COLLECTIVE</small><b>{snap.manualMotors?'MANUAL':Math.round(snap.inputs.collective*100)}<em>{snap.manualMotors?'':'%'}</em></b></div></div>
    </section>
    <div className="vf-layout">
      <section className="vf-panel"><div className="vf-panel-head"><h3>Control source</h3><div className="vf-toggle"><button className={mode==='computer'?'active':''} onClick={()=>changeMode('computer')}>Computer</button><button className={mode==='mobile'?'active':''} onClick={()=>changeMode('mobile')}>Mobile</button><button className={mode==='controller'?'active':''} onClick={()=>changeMode('controller')}>Controller{controller.pads.length>0?' Â· '+controller.pads.length:''}</button></div></div>
        {mode==='computer'?<p>Use the flight controller directly below the 3D aircraft. Hold a direction to move; release to stop. W / â†‘ forward Â· S / â†“ reverse Â· A / D lateral Â· â† / â†’ yaw Â· E / Q climb or descend Â· R / F collective trim.</p>:mode==='controller'?<PhysicalController control={controller} phase={phase} missingCore={missingCore}/>:<><p>Use your phone as a wireless dual-stick transmitter. Scan the QR code, center both sticks and enable here. No GPS permission needed.</p><button className="vf-primary" onClick={pairPhone} disabled={busy}>{busy?'Creating QRâ€¦':pair?'Pair a new phone':'Pair remote phone'}</button>{pair&&<div className="vf-qr">{!remote?.connected&&<img src={pair.qr_svg_data} alt="Phone transmitter pairing QR code"/>}<span>{remote?.connected?remote.device_label+' paired':'Scan with your phone camera Â· expires in 3 minutes'}</span>{!remote?.connected&&<a href={pair.connect_url} target="_blank" rel="noreferrer">Open pairing link</a>}<button onClick={()=>void disconnectPhone()}>Disconnect phone</button></div>}<div className={phoneUi.live?'vf-connected':'vf-disconnected'}>{phoneUi.active?'PHONE CONTROL ENABLED':phoneUi.live?'PHONE SIGNAL LIVE Â· DISABLED':'WAITING FOR PHONE SIGNAL'}</div><button className="vf-primary" disabled={!phoneUi.active&&(!phoneUi.live||phase!=='OFF'||missingCore)} onClick={()=>phoneUi.active?disablePhone('Controller disabled. Controlled stop/landing.'):enablePhone()}>{phoneUi.active?'Disable phone control':'Enable phone control'}</button><p role="status">{phoneUi.reason}</p>{error&&<p className="vf-error">{error}</p>}</>}
        <div className="vf-engine-controls"><h3>Motor diagnostics</h3>{phase==='STARTING'&&<progress max={100} value={Math.round(snap.startupProgress*100)} aria-label="Propulsion startup progress"/>}
          <label className="vf-override"><input type="checkbox" checked={manualMotors} disabled={!running||mode!=='computer'} onChange={e=>toggleManual(e.target.checked)}/> Independent motor test mode</label>
          {manualMotors&&<div className="vf-motor-grid">{motorRpm.map((rpm,i)=><label key={i}>Motor {i+1} Â· {snap.motors[i].position}<b>{rpm} RPM target</b><input type="range" min="0" max="6200" step="50" value={rpm} disabled={!running} onChange={e=>changeMotor(i,Number(e.target.value))}/></label>)}</div>}
          <div className="vf-motor-readouts">{snap.motors.map((m,i)=><span key={i}>M{i+1} {m.position}<b>{Math.round(m.rpm)} RPM</b><em>{m.dir>0?'CCW':'CW'} Â· target {Math.round(m.targetRpm)}</em></span>)}</div>
        </div>
      </section>
      <section className="vf-panel"><h3>Flight status</h3>{missingCore&&<p className="vf-warning" role="status">Core components removed or service access open: restore components and close all covers and drawers before startup or take-off.</p>}<div className="vf-stats"><div><span>Control input</span><b>{mode==='mobile'?(phoneUi.active?'Phone transmitter enabled':phoneUi.live?'Phone paired Â· disabled':'Awaiting mobile'):mode==='controller'?(controller.status.active?'Physical controller enabled':controller.pad?'Controller detected Â· disabled':'Awaiting controller'):'Keyboard / touch'}</b></div><div><span>Active inputs</span><b>{mode==='mobile'?(phoneUi.active?'Phone joystick channels':'None'):mode==='controller'?(controller.status.active?'Mapped joystick channels':'None'):keys.length?keys.join(', ').toUpperCase():'None'}</b></div><div><span>Garage assembly</span><b>{PARTS.filter(p=>garage.parts[p.id].installed).length} / {PARTS.length} component groups installed</b></div><div><span>Simulated battery</span><b>{snap.batteryPct.toFixed(0)}% (simulated)</b></div><div><span>Flight envelope</span><b>0â€“{snap.limits.maxAltitudeM} m Â· max {snap.limits.maxSpeedMS} m/s (simulated)</b></div><div><span>Startup gate</span><b>{phase==='OFF'?'Start motors first':phase==='STARTING'?'Startup running Â· take-off locked':'Take-off permitted'}</b></div></div>
        <details className="vf-settings"><summary>Flight model settings (simulated, configurable)</summary><div className="vf-motor-grid">
          <label>Max horizontal speed <b>{snap.limits.maxSpeedMS} m/s</b><input type="range" min="4" max="24" step="1" value={snap.limits.maxSpeedMS} onChange={e=>{flight.config.maxSpeedMS=Number(e.target.value);pushSnapshot();}}/></label>
          <label>Max altitude <b>{snap.limits.maxAltitudeM} m</b><input type="range" min="5" max="120" step="5" value={snap.limits.maxAltitudeM} onChange={e=>{flight.config.maxAltitudeM=Number(e.target.value);pushSnapshot();}}/></label>
          <label>Max climb rate <b>{snap.limits.maxClimbRateMS} m/s</b><input type="range" min="0.5" max="5" step="0.5" value={snap.limits.maxClimbRateMS} onChange={e=>{flight.config.maxClimbRateMS=Number(e.target.value);pushSnapshot();}}/></label>
          <label>Max yaw rate <b>{snap.limits.maxYawRateDegS} deg/s</b><input type="range" min="20" max="180" step="10" value={snap.limits.maxYawRateDegS} onChange={e=>{flight.config.maxYawRateDegS=Number(e.target.value);pushSnapshot();}}/></label>
        </div></details>
        <p className="vf-warning">The flight model uses simplified, non-certified simulation physics. Rotor RPM, blade animation, thrust response, attitude, movement, battery drain and altitude are simulated values, not validated aircraft performance. Take-off is blocked until the propulsion startup sequence completes. Emergency shutdown cuts all motors and latches a safe stop until reset. Desktop controls, the on-screen pad, paired phone and enabled physical gaming controller drive the same simulated aircraft state. Detailed component edits change only the rendered model, not mass or flight physics. Removed core parts block simulated startup and take-off; no physical aircraft, flight controller or sensor is connected.</p></section>
      <section className="vf-panel vf-lighting-panel"><div className="vf-panel-head"><h3>Lighting &amp; night operations (simulation)</h3><span className="vf-lighting-badge">{snap.environment.timeOfDay.toUpperCase()} Â· {snap.lighting.preset.toUpperCase()}</span></div>
        <p>Controls affect the simulated aircraft lights and 3D environment only. No real aircraft hardware is connected.</p>
        <div className="vf-light-grid">
          {([['nav','Navigation (red/green/white)'],['beacon','Anti-collision beacon (red)'],['strobe','Strobe lights (white)'],['landing','Landing lights'],['search','Search/inspection light'],['downward','Downward inspection light']] as const).map(([k,label])=>
            <label key={k} className="vf-light-toggle"><input type="checkbox" checked={(snap.lighting as any)[k]} onChange={e=>{flight.setLighting({[k]:e.target.checked,preset:'off'} as any);pushSnapshot();}}/><span><b>{label}</b><em>{(snap.lighting as any)[k]?((k==='beacon'?snap.lighting.beaconOn:k==='strobe'?snap.lighting.strobeOn:true)?'ACTIVE':'ARMED (flashing)'):'OFF'}</em></span></label>
          )}
        </div>
        <div className="vf-presets"><span>Lighting presets</span><div>{([['off','Off'],['day','Day operation'],['night','Night operation'],['takeoff_landing','Take-off/Landing'],['navigation','Navigation'],['emergency','Emergency visibility']] as const).map(([id,label])=><button key={id} className={snap.lighting.preset===id?'active':''} onClick={()=>{flight.applyLightingPreset(id as LightingPreset);pushSnapshot();}}>{label}</button>)}</div></div>
        <div className="vf-presets"><span>Environment (virtual flight)</span><div>{([['day','Day'],['dusk','Dusk'],['night','Night'],['dawn','Dawn']] as const).map(([id,label])=><button key={id} className={snap.environment.timeOfDay===id?'active':''} onClick={()=>{flight.setEnvironment({timeOfDay:id as TimeOfDay});pushSnapshot();}}>{label}</button>)}</div></div>
        <label className="vf-env-slider">Environment transition <b>{Math.round(snap.environment.transition*100)}%</b><input type="range" min="0" max="100" value={Math.round(snap.environment.transition*100)} onChange={e=>{flight.setEnvironment({transition:Number(e.target.value)/100});pushSnapshot();}}/></label>
        <div className="vf-presets"><span>Night-flight scenario</span><div>{(Object.entries(SCENARIO_PRESETS) as [FlightScenario,typeof SCENARIO_PRESETS[FlightScenario]][]).map(([id,sc])=><button key={id} className={snap.environment.scenario===id?'active':''} onClick={()=>{flight.applyScenario(id);pushSnapshot();}}>{sc.label}</button>)}</div></div>
        <p className="vf-scenario-note"><strong>Scenario:</strong> {snap.environment.scenarioLabel} â€” {snap.environment.scenarioNote}</p>
        {flight.lightingWarning() && <p className="vf-light-warning" role="status">{flight.lightingWarning()}</p>}
        <div className="vf-light-status" aria-label="Active lighting indicators">
          <span className={snap.lighting.nav?'on':''}>NAV</span>
          <span className={snap.lighting.beacon&&snap.lighting.beaconOn?'on warn':''}>BEACON</span>
          <span className={snap.lighting.strobe&&snap.lighting.strobeOn?'on':''}>STROBE</span>
          <span className={snap.lighting.landing?'on':''}>LAND</span>
          <span className={snap.lighting.search?'on':''}>SEARCH</span>
          <span className={snap.lighting.downward?'on':''}>DOWN</span>
        </div>
        <p className="vf-warning">Simulation only. Lighting presets/visibility do not establish real-world aviation compliance, certification, or safe-to-fly status.</p>
      </section>
    </div>
  </main>;
}



