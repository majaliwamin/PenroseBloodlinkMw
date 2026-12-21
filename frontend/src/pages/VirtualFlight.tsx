import { memo, useEffect, useRef, useState } from 'react';
import { apiPost, ApiError, api } from '../lib/api';
import { Garage3D } from '../garage/Garage3D';
import {closedAccess} from '../garage/droneModelTypes';
import { HOME_CAMERA, type Camera } from '../garage/DroneViewport';
import { PARTS, standard, clamp, type Assembly, type PartId } from '../garage/model';
import { flight, FLIGHT_MODES, type FlightMode, type FlightSnapshot } from '../garage/flight';
import './VirtualFlight.css';
import {restoreDesktop,rememberDesktop} from '../lib/mobilePairing';
import {MobileFlightSession,freshPhone,type PhoneStatus} from '../garage/mobileFlight';
import {PhysicalController,usePhysicalController} from '../garage/PhysicalController';
import {historyPoints} from '../garage/flightHistory';
import {cleanVisualEdits,type VisualEdits} from '../garage/visualEdits';
import {DEFAULT_LOCATION_ID,LOCATION_PRESETS,REGION_KIND_LABEL,formatCoordinate,formatDistance,locationById,locationByCoords,type LocationPreset,type RegionKind} from '../world/geo';
import {DEFAULT_TIME_HOURS,WEATHER_LABEL,WEATHER_ORDER,WEATHER_PRESETS,sampleWeather,weatherPreset,type WeatherPresetId} from '../world/weather';
import type {EnvironmentSettings,EnvironmentStats} from '../world/environment';
import { MUST_DESTINATION_ID, MUST_CAMPUS_MAP_URL, MUST_OFFICIAL_PHOTO_URL, MUST_PROSPECTUS_URL, MUST_PRACTICE_LANDING, evaluateMustApproach } from '../world/mustHospital';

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

const HistoryCharts=memo(function HistoryCharts({history}:{history:FlightSnapshot['history']}){
  return <>{(['altitude','speed','battery'] as const).map(key=><div key={key}><small>{key==='altitude'?'AGL (m)':key==='speed'?'Ground speed (m/s)':'Battery (%)'}</small><svg role="img" aria-label={key+' history'} viewBox="0 0 300 60" style={{width:'100%',height:60}}><polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={historyPoints(history,key)}/></svg></div>)}</>;
},(a,b)=>a.history.length===b.history.length&&a.history[a.history.length-1]===b.history[b.history.length-1]);

export function VirtualFlightPage(){
  const [garage,setGarage]=useState(loadGarageAssembly);
  const [access,setAccess]=useState(closedAccess);
  const [drawers,setDrawers]=useState({C1:false,C2:false});
  const serviceOpen=Object.values(access).some(Boolean)||Object.values(drawers).some(Boolean);
  const [serviceClosed,setServiceClosed]=useState(true);
  const missingCore=serviceOpen||!serviceClosed||['frame','arms','esc','motors','propellers','battery','controller','landing','carrier'].some(id=>!garage.parts[id as PartId].installed)||Object.entries(garage.visualEdits).some(([id,e])=>!e.installed&&/^(frame|arms|esc|motors|propellers|battery|controller|landing|carrier):/.test(id));
  useEffect(()=>{if(missingCore)flight.reset();},[missingCore]);
  const [camera,setCamera]=useState<Camera>(HOME_CAMERA);
  const [onboardView,setOnboardView]=useState<'orbit'|'front'|'down'|'destination'|'approach'|'landing'>('orbit');
  const [onboardFov,setOnboardFov]=useState(70);
  const [onboardAngle,setOnboardAngle]=useState(0);
  const [pair,setPair]=useState<PairSession|null>(()=>restoreDesktop('flight'));
  const [remote,setRemote]=useState<PairStatus|null>(null);
  const remoteRef=useRef<PairStatus|null>(null);
  const [linkMetric,setLinkMetric]=useState<{rtt:number;age:number|null}|null>(null);
  const remoteAt=useRef(0);const phoneSession=useRef(new MobileFlightSession());
  const [phoneUi,setPhoneUi]=useState({active:false,reason:phoneSession.current.reason,live:false});
  const missingRef=useRef(missingCore);missingRef.current=missingCore;
  const pairRef=useRef<PairSession|null>(pair);
  const syncPhone=()=>{const session=phoneSession.current,live=freshPhone(remoteRef.current,remoteAt.current,performance.now());setPhoneUi(old=>old.active===session.active&&old.reason===session.reason&&old.live===live?old:{active:session.active,reason:session.reason,live});};
  const disablePhone=(reason:string)=>{phoneSession.current.disable(flight,reason);syncPhone();};
  const [snap,setSnap]=useState<FlightSnapshot>(()=>flight.snapshot());
  const [location,setLocation]=useState<LocationPreset>(()=>locationById(DEFAULT_LOCATION_ID));
  const [customLat,setCustomLat]=useState(()=>locationById(DEFAULT_LOCATION_ID).lat.toFixed(4));
  const [customLng,setCustomLng]=useState(()=>locationById(DEFAULT_LOCATION_ID).lng.toFixed(4));
  const [customKind,setCustomKind]=useState<RegionKind>('highlands');
  const [weatherId,setWeatherId]=useState<WeatherPresetId>('clear');
  const [timeHours,setTimeHours]=useState(DEFAULT_TIME_HOURS);
  const [worldOn,setWorldOn]=useState(true);
  const [mustApproved,setMustApproved]=useState(false);
  const [showMustCampusMap,setShowMustCampusMap]=useState(false);
  const [worldStats,setWorldStats]=useState<EnvironmentStats|null>(null);
  const environment:EnvironmentSettings={enabled:worldOn,locationId:location.id,label:location.name,lat:location.lat,lng:location.lng,kind:location.kind,weatherId,timeHours};
  useEffect(()=>{setWorldStats(null);},[location.lat,location.lng,location.kind]);
  // Weather supplies the base wind, drifting direction and gust amplitude used by the shared flight physics.
  const applyPresetLocation=(id:string)=>{
    setMustApproved(false);
    setShowMustCampusMap(false);
    setOnboardView('orbit');
    if(id==='custom'){setLocation(locationByCoords(parseFloat(customLat)||0,parseFloat(customLng)||0,customKind));return;}
    const next=locationById(id);setLocation(next);setCustomLat(next.lat.toFixed(4));setCustomLng(next.lng.toFixed(4));setCustomKind(next.kind);
  };
  const applyCustomLocation=()=>{setMustApproved(false);setShowMustCampusMap(false);setLocation(locationByCoords(parseFloat(customLat)||0,parseFloat(customLng)||0,customKind));};
  const lastPublish=useRef(0);
  const lastIdle=useRef('');
  const [throttle,setThrottle]=useState(50);
  const throttleRef=useRef(throttle);throttleRef.current=throttle;
  const [manualMotors,setManualMotors]=useState(false);
  const manualRef=useRef(manualMotors);manualRef.current=manualMotors;
  const [motorRpm,setMotorRpm]=useState<number[]>([1400,1400,1400,1400,1400,1400]);
  const [keys,setKeys]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [mode,setMode]=useState<'computer'|'mobile'|'controller'>(()=>pair?'mobile':'computer');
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
  const pushSnapshot=(force=true)=>{
    const now=performance.now(),s=flight.getState();
    if(!force&&now-lastPublish.current<100)return;
    const idle=[s.phase,s.armed,s.mode,s.message,s.batteryPct,s.history[s.history.length-1]?.t,...Object.values(s.inputs)].join('|');
    if(!force&&s.phase==='OFF'&&!s.armed&&!s.motors.some(m=>m.rpm>0)&&idle===lastIdle.current)return;
    lastIdle.current=idle;lastPublish.current=now;setSnap(flight.snapshot());
  };
  // Weather supplies the base wind, drifting direction and gust amplitude used by the shared flight physics.
  useEffect(()=>{
    const preset=weatherPreset(weatherId);
    flight.windMS=preset.windMS;flight.windDeg=preset.windDirDeg;flight.config.windGustMS=preset.gustMS;
    pushSnapshot();
    const timer=window.setInterval(()=>{
      const s=flight.getState(),w=sampleWeather(weatherId,s.simTimeSec);
      flight.windMS=preset.windMS;flight.windDeg=Math.round(w.effectiveWindDirDeg);
      pushSnapshot(false);
    },1500);
    return()=>window.clearInterval(timer);
  },[weatherId]);
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{if(modeRef.current!=='computer'||e.defaultPrevented)return;if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','q','e','r','f',' '].includes(e.key.toLowerCase())){if(e.target instanceof HTMLElement&&(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||(e.target.tagName==='BUTTON'&&e.key===' ')))return;e.preventDefault();held.current.add(e.key.toLowerCase());setKeys([...held.current]);}};
    const up=(e:KeyboardEvent)=>{held.current.delete(e.key.toLowerCase());setKeys([...held.current]);};
    const blur=()=>{held.current.clear();setKeys([]);if(modeRef.current==='computer')flight.releaseInputs();};
    const visibility=()=>{if(document.hidden){blur();if(modeRef.current==='mobile')disablePhone('Desktop page hidden. Re-enable after motors stop.');}};document.addEventListener('visibilitychange',visibility);
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[]);
  // Control loop: keyboard, on-screen pad and paired phone all write into the one shared flight store.
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(modeRef.current==='controller'){pushSnapshot(false);return;}
      if(modeRef.current==='mobile'){phoneSession.current.tick(remoteRef.current,remoteAt.current,performance.now(),flight,missingRef.current);syncPhone();pushSnapshot(false);return;}
      const k=(...names:string[])=>names.some(n=>held.current.has(n));
      const keyForward=(k('w','arrowup')?1:0)-(k('s','arrowdown')?1:0);
      const keyStrafe=(k('d')?1:0)-(k('a')?1:0);
      const yaw=(k('arrowright')?1:0)-(k('arrowleft')?1:0);
      const climb=(k('e')?1:0)-(k('q')?1:0);
      const trim=(k('r')?2:0)-(k('f')?2:0);
      if(trim)setThrottle(t=>clamp(t+trim,0,100));
      flight.setInputs({forward:keyForward,strafe:keyStrafe,collective:clamp((throttleRef.current-50)/50+climb,-1,1),yaw});
      pushSnapshot(false);
    },50);
    return()=>window.clearInterval(timer);
  },[]);
  useEffect(()=>():void=>{held.current.clear();phoneSession.current.disable(flight,'Page closed.');flight.releaseInputs();flight.disarm();},[]);
  useEffect(()=>{
    if(!pair?.pair_id)return;
    let active=true,timer:number|undefined,abort:AbortController|undefined,lastMetric=0;
    const poll=async()=>{
      const started=performance.now(),session=phoneSession.current;
      abort=new AbortController();const timeout=window.setTimeout(()=>abort?.abort(),4500);
      try{
        const s=await api<PairStatus>('/mobile-pairing/'+pair.pair_id+'/flight-sync',{method:'POST',signal:abort.signal,body:{enabled:modeRef.current==='mobile'&&session.active,phase:flight.getState().phase,message:session.reason,command_id:session.acknowledgedCommandId}});
        if(active&&pairRef.current?.pair_id===pair.pair_id){
          const now=performance.now();remoteAt.current=now-Math.min(1000,(now-started)/2);remoteRef.current=s;
          setRemote(old=>old?.connected===s.connected&&old?.device_label===s.device_label?old:s);
          if(modeRef.current==='mobile')session.tick(s,remoteAt.current,now,flight,missingRef.current);
          syncPhone();setError('');
          if(now-lastMetric>=1000){lastMetric=now;setLinkMetric({rtt:Math.round(now-started),age:s.control_age_ms});}
        }
      }catch(e){if(active&&pairRef.current?.pair_id===pair.pair_id){
        if(e instanceof ApiError&&e.status===404){remoteRef.current=null;setRemote(null);disablePhone('Pairing expired or revoked. Pair again.');rememberDesktop('flight',null);pairRef.current=null;setPair(null);active=false;}else if(e instanceof ApiError&&[401,403].includes(e.status)){disablePhone('Desktop authentication interrupted. Sign in again to resume pairing.');}
        setError(active?'Connection delayed; retrying. Stale stick inputs are neutralized.':'Pairing expired or revoked.');
      }}finally{clearTimeout(timeout);if(active&&pairRef.current?.pair_id===pair.pair_id)timer=window.setTimeout(poll,140);}
    };
    void poll();return()=>{active=false;clearTimeout(timer);abort?.abort();};
  },[pair?.pair_id]);
  const disconnectPhone=async()=>{disablePhone('Phone disconnected. Pair again.');const old=pairRef.current;pairRef.current=null;rememberDesktop('flight',null);setPair(null);setLinkMetric(null);remoteRef.current=null;setRemote(null);if(old)try{await api('/mobile-pairing/'+old.pair_id,{method:'DELETE'});}catch{setError('Could not revoke old session; remote control is disabled locally.');}};
  const pairPhone=async()=>{setBusy(true);setError('');try{await disconnectPhone();const s=await apiPost<PairSession>('/mobile-pairing/create',{purpose:'flight'});pairRef.current=s;rememberDesktop('flight',s);setPair(s);}catch{setError('Could not create phone pairing.');}finally{setBusy(false);}};
  const enablePhone=()=>{phoneSession.current.enable(remoteRef.current,remoteAt.current,performance.now(),flight,missingCore);syncPhone();};
  const release=()=>{if(modeRef.current==='mobile')disablePhone('Controls released. Re-enable after motors stop.');if(modeRef.current==='controller')controller.disable('Controls released. Controlled stop/landing.');held.current.clear();setKeys([]);flight.releaseInputs();};
  const hold=(key:string,on:boolean)=>{if(on)held.current.add(key);else held.current.delete(key);setKeys([...held.current]);};
  const refreshGarage=()=>{if(modeRef.current==='mobile')disablePhone('Garage refreshed. Re-enable control.');if(modeRef.current==='controller')controller.disable('Garage assembly refreshed. Re-enable control.');flight.reset();setGarage(loadGarageAssembly());};
  const resetFlight=()=>{setMustApproved(false);release();flight.reset();setManualMotors(false);setThrottle(50);setMotorRpm([1400,1400,1400,1400,1400,1400]);pushSnapshot();};
  const emergency=()=>{if(modeRef.current==='mobile')disablePhone('Emergency stop. Reset and re-enable.');if(modeRef.current==='controller')controller.disable('Emergency shutdown. Reset flight and re-enable control.');held.current.clear();setKeys([]);flight.emergencyShutdown();pushSnapshot();};
  const toggleManual=(on:boolean)=>{setManualMotors(on);flight.setManualMotors(on,on?motorRpm:undefined);pushSnapshot();};
  const changeMotor=(index:number,value:number)=>{setMotorRpm(old=>old.map((n,j)=>j===index?value:n));flight.setMotorTestTarget(index,value);pushSnapshot();};
  const act=(fn:()=>boolean)=>{fn();pushSnapshot();};
  const phase=snap.phase;
  const mustSelected=location.id===MUST_DESTINATION_ID;
  const mustApproach=mustSelected?evaluateMustApproach(snap):null;
  const mustTouchdown=mustApproved&&mustApproach?.touchdownVerified;
  const running=phase==='READY'||phase==='FLYING';
  const startLabel=phase==='OFF'?'START MOTORS':phase==='READY'?'STOP MOTORS':phase==='FLYING'||phase==='LANDING'?'STOP · LAND':'IN SEQUENCE';
  const startAction=()=>{if(phase==='OFF'&&(missingCore||(mustSelected&&!mustApproved)||(mode==='computer'&&!snap.armed)||(mode==='controller'&&!controller.canStart)||(mode==='mobile'&&!phoneUi.active)))return;if(phase==='OFF')act(()=>flight.start());else if(phase==='READY'||phase==='FLYING'||phase==='LANDING'){if(mode==='mobile')disablePhone('Desktop stop. Re-enable after motors stop.');act(()=>flight.stop());}};
  const startDisabled=(phase==='OFF'&&(missingCore||(mode==='computer'&&!snap.armed)||(mode==='controller'&&!controller.canStart)||(mode==='mobile'&&!phoneUi.active)))||!(phase==='OFF'||phase==='READY'||phase==='FLYING'||phase==='LANDING')||(phase==='OFF'&&mustSelected&&!mustApproved);
  return <main className="virtual-flight">
    <header className="vf-heading"><div><h2>Virtual Flight Control</h2><p>Fly the same 3D Penrose BloodlinkMw model and shared aircraft state used in the Garage workbench.</p></div><span className="vf-status"><i/> SIMULATION ACTIVE</span></header>
    <section className="vf-stage">
      <div className="vf-stage-top"><span>Penrose BloodlinkMw · 3D ENGINEERED MODEL</span><span>{garage.linked?'GARAGE ASSEMBLY LINKED':'STANDARD GARAGE ASSEMBLY'} · {snap.phaseLabel.toUpperCase()} · SIMULATION</span></div>
      <div className="vf-model">
        <Garage3D parts={garage.parts} visualEdits={garage.visualEdits} camera={camera} setCamera={setCamera} selected={null} onSelect={(_id:PartId)=>{}} explode={0} cutaway={false} isolate={null} hidden={[]} wireframe={false} drawers={drawers} onDrawersChange={setDrawers} access={access} onAccessChange={setAccess} serviceLocked={phase!=='OFF'} onServiceClosedChange={setServiceClosed} flightBound onboardView={onboardView} onboardFov={onboardFov} onboardAngle={onboardAngle} environment={environment} onWorldStats={setWorldStats} flightControls={<>
          <div className="garage-flight-status"><strong>Flight controller · {mode==='computer'?'Keyboard / touch':mode==='mobile'?'Phone':'Gamepad'}</strong><span>{snap.phaseLabel} · {snap.altitudeM.toFixed(1)} m · {snap.speedMS.toFixed(1)} m/s · {snap.headingDeg.toFixed(0)}°</span></div>
          <div className="garage-flight-actions"><button disabled={phase!=='OFF'||missingCore||mode!=='computer'} onClick={()=>act(()=>snap.armed?flight.disarm():flight.arm())}>{snap.armed?'Disarm':'Arm'}</button><button className={phase==='OFF'?'flight-primary':''} disabled={startDisabled} onClick={startAction}>{startLabel}</button><button disabled={phase!=='READY'||snap.manualMotors||missingCore||(mode==='controller'&&!controller.status.active)||(mode==='mobile'&&!phoneUi.active)} onClick={()=>act(()=>flight.requestTakeoff())}>Take off</button><button disabled={phase!=='FLYING'||mode==='mobile'} onClick={()=>act(()=>flight.hover())}>Hover</button><button disabled={phase!=='FLYING'||mode==='mobile'} onClick={()=>act(()=>flight.cruise())}>Cruise</button><button disabled={phase!=='FLYING'} onClick={()=>{if(mode==='mobile')disablePhone('Desktop landing. Re-enable after motors stop.');act(()=>flight.requestLanding());}}>Land</button><button className="flight-emergency" disabled={phase==='OFF'} onClick={emergency}>Emergency stop</button><button onClick={resetFlight}>Reset</button><button onClick={release}>Release controls</button></div>
          {mode==='computer'&&<><div className="garage-flight-actions garage-flight-directions" aria-label="Virtual flight directions">{([['w','Forward'],['s','Reverse'],['a','Left'],['d','Right'],['e','Climb'],['q','Descend'],['arrowleft','Yaw left'],['arrowright','Yaw right']] as const).map(([key,label])=><button key={key} disabled={phase!=='FLYING'} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);hold(key,true)}} onPointerUp={()=>hold(key,false)} onPointerCancel={()=>hold(key,false)} onLostPointerCapture={()=>hold(key,false)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(key,true)}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(key,false)}}} onBlur={()=>hold(key,false)}>{label}</button>)}</div><label className="flight-collective">Collective <b>{throttle}%</b><input type="range" min="0" max="100" value={throttle} disabled={!running} onChange={e=>setThrottle(Number(e.target.value))}/></label></>}
          <div className="vf-motor-grid">          <label>Flight mode<select value={snap.mode} onChange={e=>{flight.setFlightMode(e.target.value as FlightMode);pushSnapshot();}}>{FLIGHT_MODES.map(m=><option key={m} value={m}>{m==='Autonomous delivery'?'Autonomous delivery (25 m north)':m}</option>)}</select></label>
          <label>Camera view<select value={onboardView} onChange={e=>setOnboardView(e.target.value as typeof onboardView)}><option value="orbit">External</option><option value="front">Forward live</option><option value="down">Downward live</option>{mustSelected&&<><option value="destination">Hospital overview</option><option value="approach">Hospital approach</option><option value="landing">Practice landing area</option></>}</select></label>
          <label>Camera field of view {onboardFov}°<input type="range" min="45" max="110" value={onboardFov} onChange={e=>setOnboardFov(+e.target.value)}/></label>
          <label>Camera viewing angle {onboardAngle}°<input type="range" min="-25" max="25" value={onboardAngle} onChange={e=>setOnboardAngle(+e.target.value)}/></label>
          <label className="vf-world-toggle"><input type="checkbox" checked={worldOn} onChange={e=>setWorldOn(e.target.checked)}/> Geospatial world &amp; daylight</label>
</div>
<div className="vf-world-controls" aria-label="World, weather and daylight controls">
          <label>Location<select aria-label="World location" value={LOCATION_PRESETS.some(p=>p.id===location.id)?location.id:'custom'} onChange={e=>applyPresetLocation(e.target.value)}>{LOCATION_PRESETS.map(p=><option key={p.id} value={p.id}>{p.name} · {p.country}</option>)}<option value="custom">Custom coordinates</option></select></label>
          <label>Weather<select aria-label="Weather preset" value={weatherId} onChange={e=>setWeatherId(e.target.value as WeatherPresetId)}>{WEATHER_ORDER.map(id=><option key={id} value={id}>{WEATHER_LABEL[id] ?? WEATHER_PRESETS[id].label}</option>)}</select></label>
          <label>Latitude (deg)<input type="number" min="-85" max="85" step="0.0001" value={customLat} onChange={e=>setCustomLat(e.target.value)}/></label>
          <label>Longitude (deg)<input type="number" min="-180" max="180" step="0.0001" value={customLng} onChange={e=>setCustomLng(e.target.value)}/></label>
          <label>Region type<select aria-label="Region type" value={customKind} onChange={e=>setCustomKind(e.target.value as RegionKind)}>{(Object.keys(REGION_KIND_LABEL) as RegionKind[]).map(kind=><option key={kind} value={kind}>{REGION_KIND_LABEL[kind]}</option>)}</select></label>
          <button type="button" onClick={applyCustomLocation}>Fly at coordinates</button>
          <label>Time of day <b>{timeHours.toFixed(1)} h</b><input aria-label="Time of day" type="range" min="0" max="24" step="0.25" value={timeHours} onChange={e=>setTimeHours(+e.target.value)}/></label>
          <div className="vf-world-presets"><button type="button" onClick={()=>{setTimeHours(DEFAULT_TIME_HOURS);setWeatherId('clear');}}>Bright midday</button><button type="button" onClick={()=>setTimeHours(20.5)}>Dusk</button><button type="button" onClick={()=>setTimeHours(1)}>Night</button></div>
        </div>
        <span className="garage-flight-help" role="status">{snap.message}</span>
        </>} />
      </div>
      <div className="vf-model-caption"><span>{garage.linked?'Loaded from Garage session assembly':'Using the standard Garage Penrose BloodlinkMw assembly'} · {worldOn?'Streaming geospatial terrain, vegetation, settlements and daylight':'Studio view'} · 1 m = 4.39 scene units</span><button onClick={refreshGarage}>Refresh Garage assembly</button></div>
      <div className="vf-world-bar" aria-live="off"><span><b>{location.name}</b> · {location.description}</span><span>{worldStats?`Position ${formatCoordinate(worldStats.geo)} · flown ${formatDistance(Math.hypot(snap.xM,snap.zM))} · last origin rebase ${formatDistance(Math.hypot(worldStats.originX,worldStats.originZ))} from start`:`Position ${formatCoordinate(location)}`}</span><span>{worldStats?`Terrain ${worldStats.groundM.toFixed(1)} m · ${worldStats.chunksLoaded} chunks loaded / ${worldStats.chunksPending} pending · ${worldStats.trees} trees · ${worldStats.buildings} buildings · last chunk ${worldStats.lastChunkMs.toFixed(1)} ms`:'Building terrain chunks…'}</span><span>Wind {snap.windMS.toFixed(1)} m/s + gusts {snap.windGustMS.toFixed(1)} m/s @ {snap.windDeg}°</span></div>
      {mustSelected&&mustApproach&&<details className="vf-must-destination">
        <summary><strong>MUST Teaching Hospital · Virtual delivery</strong><span>{mustTouchdown?'Practice touchdown verified':mustApproved?'Virtual approach authorised':'Authorisation required'} · {mustApproach.distanceM.toFixed(0)} m to practice target</span></summary>
        <div className="vf-must-content">
          <p className="vf-must-warning"><strong>Campus vicinity only — precise hospital footprint NOT verified.</strong> The three-wing 3D model follows the university's published teaching-hospital courtyard photograph, but its placement, size, roof geometry and orientation are illustrative. The terrain is generated, not a surveyed campus. The green target is a virtual exercise aid, not a real approved drone landing area or an operational blood-delivery authorisation.</p>
          <div className="vf-must-columns">
            <div>
              <h3>Manual practice approach</h3>
              <p>Use existing motors, desktop/gamepad/paired-phone flight controls. The building is 175 m north in the illustrative world; the practice target is 83 m north of simulation origin. Approach carefully and issue Land yourself.</p>
              <div className="vf-must-guidance"><span><b>{mustApproach.distanceM.toFixed(1)} m</b> target range</span><span><b>{mustApproach.bearingDeg.toFixed(0)}°</b> target bearing</span><span><b>{mustApproach.headingErrorDeg.toFixed(0)}°</b> heading correction</span><span><b>{snap.altitudeM.toFixed(1)} m</b> altitude AGL</span></div>
              <button className="vf-primary" disabled={mustApproved||phase!=='OFF'} onClick={()=>setMustApproved(true)}>{mustApproved?'Practice approach authorised':'Authorise virtual practice approach'}</button>
              <p role="status">{mustTouchdown?'Practice touchdown confirmed within 9 m of the training target, at low ground speed. No real-world landing is certified.':mustApproach.controlledDescent?'Within practice target with low speed — operator may request controlled descent.':mustApproach.withinLandingZone?'Target area reached. Reduce speed and descent rate.':'Fly towards target; monitor distance, heading, speed and altitude.'}</p>
              <p><a href={MUST_CAMPUS_MAP_URL} target="_blank" rel="noopener noreferrer">Open actual Ndata campus map reference</a> · MUST Clinic is a separately mapped building. The map pin denotes campus vicinity, not the hospital roof or entrance.</p>
              <button type="button" className="vf-must-map-toggle" onClick={()=>setShowMustCampusMap(v=>!v)}>{showMustCampusMap?'Hide geographical campus map':'Show geographical campus map (online)'}</button>
              {showMustCampusMap&&<div className="vf-must-geo-map"><iframe title="OpenStreetMap of MUST campus vicinity; campus reference marker, not confirmed teaching hospital location" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=35.2119%2C-15.9055%2C35.2219%2C-15.8980&layer=mapnik&marker=-15.90241%2C35.21693"/><small>OpenStreetMap — marker is campus reference only. Hospital footprint and virtual touchdown site are not geocoded.</small></div>}
            </div>
            <div className="vf-must-map">
              <h3>Illustrative local navigation — not a geographic map</h3>
              <svg viewBox="0 0 220 245" role="img" aria-label="Training schematic with hospital at north, landing target and aircraft track">
                <rect x="1" y="1" width="218" height="243" rx="8" fill="#e9f0e4" stroke="#afbdaf"/>
                <path d="M110 235V20" stroke="#c1bca8" strokeWidth="14"/>
                <path d="M110 235V20" stroke="#f1efe5" strokeWidth="9"/>
                <rect x="64" y="34" width="92" height="17" rx="2" fill="#bd7762" stroke="#fefaf1" strokeWidth="3"/>
                <rect x="64" y="34" width="16" height="44" fill="#bd7762" stroke="#fefaf1" strokeWidth="3"/>
                <rect x="140" y="34" width="16" height="44" fill="#bd7762" stroke="#fefaf1" strokeWidth="3"/>
                <text x="110" y="27" textAnchor="middle" fontSize="9" fill="#304238">Hospital illustration</text>
                <circle cx="110" cy="116" r="10" fill="#0d827a" stroke="#fff" strokeWidth="2"/>
                <text x="110" y="120" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#fff">H</text>
                <text x="110" y="142" textAnchor="middle" fontSize="9" fill="#284c49">Virtual landing target</text>
                <circle cx={Math.max(8,Math.min(212,110+snap.xM*.75))} cy={Math.max(8,Math.min(237,194+snap.zM*.94))} r="6" fill="#194e91" stroke="#fff" strokeWidth="2"/>
                <text x="195" y="17" fontSize="10" fill="#253d31">N ↑</text>
                <text x="110" y="232" fontSize="9" textAnchor="middle" fill="#52655b">Simulation origin</text>
              </svg>
              <small>Blue = existing aircraft. H = exercise target. This diagram deliberately has no claim to hospital GPS precision.</small>
            </div>
            <div className="vf-must-reference">
              <h3>Photographic reference and evidence</h3>
              <img src={MUST_OFFICIAL_PHOTO_URL} alt="University health-facility photograph published on MUST's official website" loading="lazy" />
              <p><strong>Official MUST health-facility image:</strong> building identification against the teaching hospital is not independently confirmed.</p>
              <a href={MUST_PROSPECTUS_URL} target="_blank" rel="noopener noreferrer">View MUST's labelled teaching-hospital photograph (2022/23 prospectus, page 1)</a>
              <p>Missing evidence: user-provided multi-angle photographs, surveyed footprint, roof/back elevations, actual access roads, obstacle inventory and approved ground landing site. Until verified, never treat the 3D building or touchdown target as real geospatial features.</p>
            </div>
          </div>
        </div>
      </details>}
      <div className="vf-hud"><div><small>HEIGHT AGL</small><b>{snap.altitudeM.toFixed(1)} <em>m</em></b></div><div><small>GROUND SPEED</small><b>{snap.speedMS.toFixed(1)} <em>m/s</em></b></div><div><small>HEADING</small><b>{snap.headingDeg.toFixed(0)}<em>°</em></b></div><div><small>PITCH / ROLL</small><b>{snap.pitchDeg.toFixed(0)}° / {snap.rollDeg.toFixed(0)}°</b></div><div><small>VERTICAL RATE</small><b>{snap.climbRateMS.toFixed(1)} <em>m/s</em></b></div><div><small>COLLECTIVE</small><b>{snap.manualMotors?'MANUAL':Math.round(snap.inputs.collective*100)}<em>{snap.manualMotors?'':'%'}</em></b></div></div>
    </section>
    <div className="vf-layout">
      <section className="vf-panel"><div className="vf-panel-head"><h3>Control source</h3><div className="vf-toggle"><button className={mode==='computer'?'active':''} onClick={()=>changeMode('computer')}>Computer</button><button className={mode==='mobile'?'active':''} onClick={()=>changeMode('mobile')}>Mobile</button><button className={mode==='controller'?'active':''} onClick={()=>changeMode('controller')}>Controller{controller.pads.length>0?' · '+controller.pads.length:''}</button></div></div>
        {mode==='computer'?<p>Use the flight controller directly below the 3D aircraft. Hold a direction to move; release to stop. W / ↑ forward · S / ↓ reverse · A / D lateral · ← / → yaw · E / Q climb or descend · R / F collective trim.</p>:mode==='controller'?<PhysicalController control={controller} phase={phase} missingCore={missingCore}/>:<><p>Use your phone as a wireless dual-stick transmitter. Scan the QR code, center both sticks and enable here. No GPS permission needed.</p><button className="vf-primary" onClick={pairPhone} disabled={busy}>{busy?'Creating QR…':pair?'Pair a new phone':'Pair remote phone'}</button>{pair&&<div className="vf-qr">{!remote?.connected&&pair.qr_svg_data&&<img src={pair.qr_svg_data} alt="Phone transmitter pairing QR code"/>}<span>{remote?.connected?remote.device_label+' paired':pair.qr_svg_data?'Scan with your phone camera · code expires in 3 minutes':'Restoring pairing… If not paired, create a new QR code.'}</span>{!remote?.connected&&pair.connect_url&&<a href={pair.connect_url} target="_blank" rel="noreferrer">Open pairing link</a>}<button onClick={()=>void disconnectPhone()}>Disconnect phone</button></div>}<div className={phoneUi.live?'vf-connected':'vf-disconnected'}>{phoneUi.active?(phoneUi.live?'PHONE CONTROL ENABLED':'SIGNAL DELAYED · NEUTRAL STICKS'):phoneUi.live?'PHONE SIGNAL LIVE · DISABLED':'WAITING FOR PHONE SIGNAL'}</div><button className="vf-primary" disabled={!phoneUi.active&&(!phoneUi.live||phase!=='OFF'||missingCore)} onClick={()=>phoneUi.active?disablePhone('Controller disabled. Controlled stop/landing.'):enablePhone()}>{phoneUi.active?'Disable phone control':'Enable phone control'}</button><p role="status">{phoneUi.reason}</p>{linkMetric&&<small>Last sync round trip: {linkMetric.rtt} ms · received frame age: {linkMetric.age??"—"} ms</small>}{error&&<p className="vf-error">{error}</p>}</>}
        <div className="vf-engine-controls"><h3>Motor diagnostics</h3>{phase==='STARTING'&&<progress max={100} value={Math.round(snap.startupProgress*100)} aria-label="Propulsion startup progress"/>}
          <label className="vf-override"><input type="checkbox" checked={snap.manualMotors} disabled={phase!=='READY'||mode!=='computer'} onChange={e=>toggleManual(e.target.checked)}/> Independent motor test mode</label>
          {snap.manualMotors&&<div className="vf-motor-grid">{motorRpm.map((rpm,i)=><label key={i}>Motor {i+1} · {snap.motors[i].position}<b>{rpm} RPM target</b><input type="range" min="0" max="6200" step="50" value={rpm} disabled={!running} onChange={e=>changeMotor(i,Number(e.target.value))}/></label>)}</div>}
          <div className="vf-motor-readouts">{snap.motors.map((m,i)=><span key={i}>M{i+1} {m.position}<b>{Math.round(m.rpm)} RPM</b><progress aria-label={m.name+" ESC output"} max={100} value={m.escPct}/><em>ESC {i+1} · {m.escPct.toFixed(0)}% · {m.thrustN.toFixed(1)} N · {m.rpm>1?"Running":"Stopped"}</em><em>{m.dir>0?'CCW':'CW'} · target {Math.round(m.targetRpm)}</em></span>)}</div>
        </div>
      </section>
      <section className="vf-panel"><h3>Flight status</h3>
        <div className="vf-stats"><div><span>Body orientation</span><b>FRONT −X · REAR +X · LEFT +Z (C1/C2) · RIGHT −Z</b></div>
        <div><span>Angular rates (pitch / yaw / roll)</span><b>{snap.angularVelocity.map(v=>v.toFixed(1)).join(' / ')} °/s</b></div>
        <div><span>Battery (simulated)</span><b>{snap.voltage.toFixed(1)} V · {snap.current.toFixed(1)} A · {snap.powerW.toFixed(0)} W</b></div>
        <div><span>Estimated endurance at current load</span><b>{snap.current>0?snap.enduranceMin.toFixed(1)+' min':'—'}</b></div>
        <div><span>Payload / wind</span><b>{snap.payloadKg.toFixed(1)} kg · {snap.windMS.toFixed(1)} m/s + gusts {snap.windGustMS.toFixed(1)} m/s @ {snap.windDeg}°</b></div></div>
        {snap.batteryPct<25&&<p className="vf-warning">Low simulated battery</p>}
        <div className="vf-motor-grid">
          <label>C1 payload (kg)<input type="number" min="0" max="3" step=".1" disabled={phase!=='OFF'} value={flight.payload1Kg} onChange={e=>{flight.payload1Kg=clamp(+e.target.value,0,3);pushSnapshot();}}/></label>
          <label>C2 payload (kg)<input type="number" min="0" max="3" step=".1" disabled={phase!=='OFF'} value={flight.payload2Kg} onChange={e=>{flight.payload2Kg=clamp(+e.target.value,0,3);pushSnapshot();}}/></label>
          <label><input type="checkbox" checked={snap.unlimitedEndurance} onChange={e=>{flight.config.unlimitedEndurance=e.target.checked;pushSnapshot();}}/> Unlimited endurance (simulated)</label>
        </div>
        <h4>Flight history (last 300 samples)</h4>
        <HistoryCharts history={snap.history}/>{missingCore&&<p className="vf-warning" role="status">Core components removed or service access open: restore components and close all covers and drawers before startup or take-off.</p>}<div className="vf-stats"><div><span>Control input</span><b>{mode==='mobile'?(phoneUi.active?'Phone transmitter enabled':phoneUi.live?'Phone paired · disabled':'Awaiting mobile'):mode==='controller'?(controller.status.active?'Physical controller enabled':controller.pad?'Controller detected · disabled':'Awaiting controller'):'Keyboard / touch'}</b></div><div><span>Active inputs</span><b>{mode==='mobile'?(phoneUi.active?'Phone joystick channels':'None'):mode==='controller'?(controller.status.active?'Mapped joystick channels':'None'):keys.length?keys.join(', ').toUpperCase():'None'}</b></div><div><span>Garage assembly</span><b>{PARTS.filter(p=>garage.parts[p.id].installed).length} / {PARTS.length} component groups installed</b></div><div><span>Simulated battery</span><b>{snap.batteryPct.toFixed(0)}% (simulated)</b></div>        <div><span>Flight envelope</span><b>No distance limit · ceiling 0–{snap.limits.maxAltitudeM} m · max {snap.limits.maxSpeedMS} m/s (simulated)</b></div><div><span>Startup gate</span><b>{phase==='OFF'?'Start motors first':phase==='STARTING'?'Startup running · take-off locked':'Take-off permitted'}</b></div></div>
        <details className="vf-settings"><summary>Flight model settings (simulated, configurable)</summary><div className="vf-motor-grid">
          <label>Max horizontal speed <b>{snap.limits.maxSpeedMS} m/s</b><input type="range" min="4" max="24" step="1" value={snap.limits.maxSpeedMS} onChange={e=>{flight.config.maxSpeedMS=Number(e.target.value);pushSnapshot();}}/></label>
          <label>Max altitude <b>{snap.limits.maxAltitudeM} m</b><input type="range" min="100" max="5000" step="100" value={snap.limits.maxAltitudeM} onChange={e=>{flight.config.maxAltitudeM=Number(e.target.value);pushSnapshot();}}/></label>
          <label>Max climb rate <b>{snap.limits.maxClimbRateMS} m/s</b><input type="range" min="0.5" max="5" step="0.5" value={snap.limits.maxClimbRateMS} onChange={e=>{flight.config.maxClimbRateMS=Number(e.target.value);pushSnapshot();}}/></label>
          <label>Max yaw rate <b>{snap.limits.maxYawRateDegS} °/s</b><input type="range" min="20" max="180" step="10" value={snap.limits.maxYawRateDegS} onChange={e=>{flight.config.maxYawRateDegS=Number(e.target.value);pushSnapshot();}}/></label>
        </div></details>
        <p className="vf-warning">The flight model uses simplified, non-certified simulation physics. Rotor RPM, blade animation, thrust response, attitude, movement, battery drain and altitude are simulated values, not validated aircraft performance. Take-off is blocked until the propulsion startup sequence completes. Parameters are provisional and not hardware-calibrated. Emergency shutdown cuts all motors and latches a safe stop until reset. Desktop controls, the on-screen pad, paired phone and enabled physical gaming controller drive the same simulated aircraft state. Payload settings affect the physics; detailed component edits change only the rendered model. The 12S / 10 Ah electrical model uses provisional coefficients, not supplier-verified installed performance. Removed core parts block simulated startup and take-off; no physical aircraft, flight controller or sensor is connected.</p></section>
    </div>
  </main>;
}

