import { memo, useEffect, useRef, useState } from 'react';
import { apiPost, ApiError, api } from '../lib/api';
import { Garage3D } from '../garage/Garage3D';
import {closedAccess} from '../garage/droneModelTypes';
import type { Camera } from '../garage/DroneViewport';
import {FLIGHT_HOME_CAMERA} from '../garage/orbitFraming';
import { PARTS, standard, clamp, type Assembly, type PartId } from '../garage/model';
import { flight, FLIGHT_MODES, type FlightMode, type FlightSnapshot } from '../garage/flight';
import './VirtualFlight.css';
import {restoreDesktop,rememberDesktop} from '../lib/mobilePairing';
import {MobileFlightSession,freshPhone,type PhoneStatus} from '../garage/mobileFlight';
import {PhysicalController,usePhysicalController} from '../garage/PhysicalControllerView';
import {historyPoints} from '../garage/flightHistory';
import {cleanVisualEdits,type VisualEdits} from '../garage/visualEdits';
import {LOCATION_PRESETS,REGION_KIND_LABEL,formatCoordinate,formatDistance,locationById,locationByCoords,type LocationPreset,type RegionKind} from '../world/geo';
import {DEFAULT_TIME_HOURS,WEATHER_LABEL,WEATHER_ORDER,WEATHER_PRESETS,sampleWeather,weatherPreset,type WeatherPresetId} from '../world/weather';
import type {EnvironmentSettings,EnvironmentStats} from '../world/environment';
import {ENVIRONMENT_QUALITIES,type EnvironmentQuality} from '../world/quality';
import {MUST_LOCATION_ID,MUST_CLINIC,MUST_ARRIVAL,MUST_CRUISE_HEIGHT,MUST_REFERENCE_PAGE,MUST_REFERENCE_PHOTO,MUST_CAMPUS,campusRouteClearance} from '../world/mustCampus';

const MUST_PLANNED_CLEARANCE=Math.max(MUST_CRUISE_HEIGHT,campusRouteClearance({x:0,z:0},MUST_ARRIVAL));
const MUST_HOME_CAMERA:Camera={yaw:-1.3,pitch:.25,zoom:1.18};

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
  const [camera,setCamera]=useState<Camera>(FLIGHT_HOME_CAMERA);
  const [campusOverview,setCampusOverview]=useState(false);
  const [referenceExpanded,setReferenceExpanded]=useState(false);
  const [referenceFailed,setReferenceFailed]=useState(false);
  const [durationSec,setDurationSec]=useState(30);
  const [cargo,setCargo]=useState('Blood products (training)');
  const [onboardView,setOnboardView]=useState<'orbit'|'front'|'down'|'chase'>('orbit');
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
  const [location,setLocation]=useState<LocationPreset>(()=>locationById(MUST_LOCATION_ID));
  const [customLat,setCustomLat]=useState(()=>locationById(MUST_LOCATION_ID).lat.toFixed(4));
  const [customLng,setCustomLng]=useState(()=>locationById(MUST_LOCATION_ID).lng.toFixed(4));
  const [customKind,setCustomKind]=useState<RegionKind>('highlands');
  const [weatherId,setWeatherId]=useState<WeatherPresetId>('clear');
  const [timeHours,setTimeHours]=useState(()=>{try{return document.documentElement.dataset.theme==='dark'||localStorage.getItem('bloodlink-theme')==='dark'?1:DEFAULT_TIME_HOURS;}catch{return DEFAULT_TIME_HOURS;}});
  // The global header calls its theme switch Day/Night. Synchronize that
  // action with actual scene time, while allowing independent time-slider edits.
  useEffect(()=>{
    const root=document.documentElement;
    let previous=root.dataset.theme;
    const observer=new MutationObserver(()=>{
      const next=root.dataset.theme;
      if(next===previous)return;
      previous=next;setTimeHours(next==='dark'?1:DEFAULT_TIME_HOURS);
    });
    observer.observe(root,{attributes:true,attributeFilter:['data-theme']});
    return()=>observer.disconnect();
  },[]);
  const [worldOn,setWorldOn]=useState(true);
  const [environmentQuality,setEnvironmentQuality]=useState<EnvironmentQuality>(()=>{try{const saved=localStorage.getItem('bloodlink-env-quality');return ENVIRONMENT_QUALITIES.includes(saved as EnvironmentQuality)?saved as EnvironmentQuality:'Auto';}catch{return 'Auto';}});
  const changeEnvironmentQuality=(q:EnvironmentQuality)=>{setEnvironmentQuality(q);try{localStorage.setItem('bloodlink-env-quality',q);}catch{/* storage unavailable */}};
  const [worldStats,setWorldStats]=useState<EnvironmentStats|null>(null);
  const environment:EnvironmentSettings={enabled:worldOn,locationId:location.id,label:location.name,lat:location.lat,lng:location.lng,kind:location.kind,weatherId,timeHours,quality:environmentQuality};
  useEffect(()=>{setWorldStats(null);},[location.lat,location.lng,location.kind]);
  // Weather supplies the base wind, drifting direction and gust amplitude used by the shared flight physics.
  const applyPresetLocation=(id:string,resetForCampus=false)=>{
    if(!resetForCampus&&(flight.getState().phase!=='OFF'||flight.getState().armed))return;
    if(resetForCampus){held.current.clear();setKeys([]);phoneSession.current.disable(flight,'Switching to MUST clinic simulation');syncPhone();if(modeRef.current==='controller')controller.disable('Switching to MUST clinic simulation');modeRef.current='computer';setMode('computer');setThrottle(50);setManualMotors(false);flight.releaseInputs();}
    flight.reset();setCampusOverview(false);setOnboardView('orbit');setCamera(id===MUST_LOCATION_ID?MUST_HOME_CAMERA:FLIGHT_HOME_CAMERA);setWorldOn(true);
    if(id==='custom'){setLocation(locationByCoords(parseFloat(customLat)||0,parseFloat(customLng)||0,customKind));return;}
    const next=locationById(id);setLocation(next);setCustomLat(next.lat.toFixed(6));setCustomLng(next.lng.toFixed(6));setCustomKind(next.kind);
  };
  const applyCustomLocation=()=>applyPresetLocation('custom');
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
    flight.cancelMedicalDelivery('Control source changed');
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
      const mission=flight.getState().medicalMission;
      if(mission&&['climb','transit','landing'].includes(mission.stage)){flight.releaseInputs();pushSnapshot(false);return;}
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
  const release=()=>{flight.cancelMedicalDelivery('Controls released');if(modeRef.current==='mobile')disablePhone('Controls released. Re-enable after motors stop.');if(modeRef.current==='controller')controller.disable('Controls released. Controlled stop/landing.');held.current.clear();setKeys([]);flight.releaseInputs();};
  const hold=(key:string,on:boolean)=>{if(on)held.current.add(key);else held.current.delete(key);setKeys([...held.current]);};
  const refreshGarage=()=>{if(modeRef.current==='mobile')disablePhone('Garage refreshed. Re-enable control.');if(modeRef.current==='controller')controller.disable('Garage assembly refreshed. Re-enable control.');flight.reset();setGarage(loadGarageAssembly());};
  const resetFlight=()=>{release();flight.reset();setManualMotors(false);setThrottle(50);setMotorRpm([1400,1400,1400,1400,1400,1400]);pushSnapshot();};
  const emergency=()=>{if(modeRef.current==='mobile')disablePhone('Emergency stop. Reset and re-enable.');if(modeRef.current==='controller')controller.disable('Emergency shutdown. Reset flight and re-enable control.');held.current.clear();setKeys([]);flight.emergencyShutdown();pushSnapshot();};
  const toggleManual=(on:boolean)=>{setManualMotors(on);flight.setManualMotors(on,on?motorRpm:undefined);pushSnapshot();};
  const changeMotor=(index:number,value:number)=>{setMotorRpm(old=>old.map((n,j)=>j===index?value:n));flight.setMotorTestTarget(index,value);pushSnapshot();};
  const act=(fn:()=>boolean)=>{fn();pushSnapshot();};
  const phase=snap.phase;
  const campus=location.id===MUST_LOCATION_ID;
  const mission=snap.medicalMission;
  const activeMission=!!mission&&['climb','transit','landing'].includes(mission.stage);
  const locationLocked=phase!=='OFF'||snap.armed;
  const missionDistance=Math.hypot(snap.xM-MUST_ARRIVAL.x,snap.zM-MUST_ARRIVAL.z);
  const toggleCampusOverview=()=>{setOnboardView('orbit');setCampusOverview(!campusOverview);setCamera(campusOverview?MUST_HOME_CAMERA:{yaw:.20,pitch:.87,zoom:1});};
  const startCampusDelivery=()=>{if(missingCore||modeRef.current!=='computer')return;if(!campus){const next=locationById(MUST_LOCATION_ID);setLocation(next);setCustomLat(next.lat.toFixed(6));setCustomLng(next.lng.toFixed(6));setCustomKind(next.kind);}setWorldOn(true);held.current.clear();setKeys([]);setThrottle(50);flight.releaseInputs();setCampusOverview(false);setOnboardView('orbit');act(()=>flight.requestMedicalDelivery(MUST_ARRIVAL,Math.max(MUST_CRUISE_HEIGHT,campusRouteClearance({x:flight.getState().xM,z:flight.getState().zM},MUST_ARRIVAL)),cargo,durationSec));};

  const running=phase==='READY'||phase==='FLYING';
  const startLabel=phase==='OFF'?'START MOTORS':phase==='READY'?'STOP MOTORS':phase==='FLYING'||phase==='LANDING'?'STOP · LAND':'IN SEQUENCE';
  const startAction=()=>{if(phase==='OFF'&&(missingCore||(mode==='computer'&&!snap.armed)||(mode==='controller'&&!controller.canStart)||(mode==='mobile'&&!phoneUi.active)))return;if(phase==='OFF')act(()=>flight.start());else if(phase==='READY'||phase==='FLYING'||phase==='LANDING'){if(mode==='mobile')disablePhone('Desktop stop. Re-enable after motors stop.');act(()=>flight.stop());}};
  const startDisabled=(phase==='OFF'&&(missingCore||(mode==='computer'&&!snap.armed)||(mode==='controller'&&!controller.canStart)||(mode==='mobile'&&!phoneUi.active)))||!(phase==='OFF'||phase==='READY'||phase==='FLYING'||phase==='LANDING');
  return <main className="virtual-flight">
    <section className="vf-stage">
      <div className="vf-model">
        <Garage3D parts={garage.parts} visualEdits={garage.visualEdits} camera={camera} setCamera={setCamera} selected={null} onSelect={(_id:PartId)=>{}} onSelectDetail={(detail)=>{if(phase!=='OFF')return;const match=/carrier-drawer-(C1|C2)-/.exec(detail);if(!match)return;const code=match[1] as 'C1'|'C2';if(drawers[code])setAccess(prev=>({...prev,[code+'Lid']:false}));setDrawers(prev=>({...prev,[code]:!prev[code]}));}} explode={0} cutaway={false} isolate={null} hidden={[]} wireframe={false} drawers={drawers} onDrawersChange={setDrawers} access={access} onAccessChange={setAccess} serviceLocked={phase!=='OFF'} onServiceClosedChange={setServiceClosed} flightBound campusOverview={campusOverview} onboardView={onboardView} onboardFov={onboardFov} onboardAngle={onboardAngle} onResetView={()=>{setOnboardView('orbit');setCampusOverview(false);if(campus)setCamera(MUST_HOME_CAMERA);}} onSceneTimeChange={setTimeHours} environment={environment} environmentQuality={environmentQuality} onEnvironmentQualityChange={changeEnvironmentQuality} onWorldStats={setWorldStats} flightControls={<>
          <div className="garage-flight-status"><strong>Flight controller · {mode==='computer'?'Keyboard / touch':mode==='mobile'?'Phone':'Gamepad'}</strong><span>{snap.phaseLabel} · {snap.altitudeM.toFixed(1)} m · {snap.speedMS.toFixed(1)} m/s · {snap.headingDeg.toFixed(0)}°</span></div>
          <div className="garage-flight-actions"><button disabled={phase!=='OFF'||missingCore||mode!=='computer'} onClick={()=>act(()=>snap.armed?flight.disarm():flight.arm())}>{snap.armed?'Disarm':'Arm'}</button><button className={phase==='OFF'?'flight-primary':''} disabled={startDisabled} onClick={startAction}>{startLabel}</button><button disabled={mode!=='computer'||phase!=='READY'||snap.manualMotors||missingCore||Math.hypot(snap.xM,snap.zM)>4||snap.payloadKg<=0||snap.batteryPct<25||activeMission} onClick={startCampusDelivery}>Take off to MUST Clinic</button><button disabled={phase!=='FLYING'||mode==='mobile'} onClick={()=>act(()=>flight.hover())}>Hover</button><button disabled={phase!=='FLYING'||mode==='mobile'} onClick={()=>act(()=>flight.cruise())}>Cruise</button><button disabled={phase!=='FLYING'} onClick={()=>{if(mode==='mobile')disablePhone('Desktop landing. Re-enable after motors stop.');act(()=>flight.requestLanding());}}>Land</button><button className="flight-emergency" disabled={phase==='OFF'} onClick={emergency}>Emergency stop</button><button onClick={resetFlight}>Reset</button><button onClick={release}>Release controls</button></div>
          {mode==='computer'&&<><div className="garage-flight-actions garage-flight-directions" aria-label="Virtual flight directions">{([['w','Forward'],['s','Reverse'],['a','Left'],['d','Right'],['e','Climb'],['q','Descend'],['arrowleft','Yaw left'],['arrowright','Yaw right']] as const).map(([key,label])=><button key={key} disabled={phase!=='FLYING'} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);hold(key,true)}} onPointerUp={()=>hold(key,false)} onPointerCancel={()=>hold(key,false)} onLostPointerCapture={()=>hold(key,false)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(key,true)}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(key,false)}}} onBlur={()=>hold(key,false)}>{label}</button>)}</div><label className="flight-collective">Collective <b>{throttle}%</b><input type="range" min="0" max="100" value={throttle} disabled={!running} onChange={e=>setThrottle(Number(e.target.value))}/></label></>}
          <details className="vf-flight-settings"><summary>Flight mode, camera &amp; environment</summary><div className="vf-motor-grid"><label>Flight mode<select value={snap.mode} onChange={e=>{flight.setFlightMode(e.target.value as FlightMode);pushSnapshot();}}>{FLIGHT_MODES.map(m=><option key={m} value={m}>{m==='Autonomous delivery'?'Autonomous delivery (25 m north)':m}</option>)}</select></label>
          <label>Camera view<select value={onboardView} onChange={e=>setOnboardView(e.target.value as typeof onboardView)}><option value="orbit">External</option><option value="chase">Heading-follow chase</option><option value="front">Forward live</option><option value="down">Downward live</option></select></label>
          <label>Camera field of view {onboardFov}°<input type="range" min="45" max="110" disabled={onboardView==='orbit'||onboardView==='chase'} value={onboardFov} onChange={e=>setOnboardFov(+e.target.value)}/></label>
          <label>Camera viewing angle {onboardAngle}°<input type="range" min="-25" max="25" disabled={onboardView==='orbit'||onboardView==='chase'} value={onboardAngle} onChange={e=>setOnboardAngle(+e.target.value)}/></label>
          <label className="vf-world-toggle"><input type="checkbox" checked={worldOn} disabled={activeMission} onChange={e=>{setWorldOn(e.target.checked);if(!e.target.checked)setCampusOverview(false);}}/> Geospatial world</label>
</div>
<div className="vf-world-controls" aria-label="World, weather and daylight controls">
          {!campus&&<button className="vf-campus-shortcut" type="button" onClick={()=>applyPresetLocation(MUST_LOCATION_ID,true)}>Fly at MUST Clinic</button>}{campus&&<button className="vf-campus-shortcut" onClick={toggleCampusOverview}>{campusOverview?'Aircraft view':'Campus overview'}</button>}
          <label>Location<select aria-label="World location" disabled={locationLocked} value={LOCATION_PRESETS.some(p=>p.id===location.id)?location.id:'custom'} onChange={e=>applyPresetLocation(e.target.value)}>{LOCATION_PRESETS.map(p=><option key={p.id} value={p.id}>{p.name} · {p.country}</option>)}<option value="custom">Custom coordinates</option></select></label>
          <label>Weather<select aria-label="Weather preset" value={weatherId} onChange={e=>setWeatherId(e.target.value as WeatherPresetId)}>{WEATHER_ORDER.map(id=><option key={id} value={id}>{WEATHER_LABEL[id] ?? WEATHER_PRESETS[id].label}</option>)}</select></label>
          <label>Latitude (deg)<input type="number" min="-85" max="85" step="0.0001" value={customLat} onChange={e=>setCustomLat(e.target.value)}/></label>
          <label>Longitude (deg)<input type="number" min="-180" max="180" step="0.0001" value={customLng} onChange={e=>setCustomLng(e.target.value)}/></label>
          <label>Region type<select aria-label="Region type" value={customKind} onChange={e=>setCustomKind(e.target.value as RegionKind)}>{(Object.keys(REGION_KIND_LABEL) as RegionKind[]).map(kind=><option key={kind} value={kind}>{REGION_KIND_LABEL[kind]}</option>)}</select></label>
          <button type="button" disabled={locationLocked} onClick={applyCustomLocation}>Fly at coordinates</button>
          <label>Time of day <b>{timeHours.toFixed(1)} h</b><input aria-label="Time of day" type="range" min="0" max="24" step="0.25" value={timeHours} onChange={e=>setTimeHours(+e.target.value)}/></label>
          <label>Environment quality<select aria-label="Environment quality" value={environmentQuality} onChange={e=>changeEnvironmentQuality(e.target.value as EnvironmentQuality)}>{ENVIRONMENT_QUALITIES.map(q=><option key={q} value={q}>{q}</option>)}</select></label>
          <div className="vf-world-presets"><button type="button" onClick={()=>{setTimeHours(DEFAULT_TIME_HOURS);setWeatherId('clear');}}>Bright midday</button><button type="button" onClick={()=>setTimeHours(20.5)}>Dusk</button><button type="button" onClick={()=>setTimeHours(1)}>Night</button></div>
        </div>
        </details>
        {campus&&<details className="vf-flight-settings vf-campus-mission"><summary>MUST Clinic medical delivery · {mission?mission.stage.toUpperCase():'training'}</summary>
          <div className="vf-campus-tools"><label>Simulated cargo<select aria-label="Medical cargo" value={cargo} disabled={activeMission} onChange={e=>setCargo(e.target.value)}><option>Blood products (training)</option><option>Laboratory specimen (training)</option><option>Medical supplies (training)</option></select></label>
          <div className="vf-campus-metrics"><span>Payload <b>{snap.payloadKg.toFixed(1)} kg</b></span><span>To clinic pad <b>{missionDistance.toFixed(1)} m</b></span><span>Planned clearance <b>{MUST_PLANNED_CLEARANCE} m AGL</b></span><span>Stage <b>{mission?.stage??'Ready to prepare'}</b></span>{mission?.durationSec&&<span>Mission elapsed <b>{Math.min(mission.durationSec,Math.max(0,snap.simTimeSec-mission.startedAt)).toFixed(1)} / {mission.durationSec} s</b></span>}{mission?.touchdownErrorM!==undefined&&<span>Touchdown error <b>{mission.touchdownErrorM.toFixed(2)} m</b></span>}</div>
          <label>Timed visual flight (seconds) <input type="number" min={5} max={180} step={1} value={durationSec} disabled={activeMission} onChange={e=>setDurationSec(Math.max(5,Math.min(180,Number(e.target.value)||30)))}/></label><div className="garage-flight-actions"><button className="flight-primary" disabled={phase!=='READY'||missingCore||snap.manualMotors||mode!=='computer'||!worldOn||activeMission||Math.hypot(snap.xM,snap.zM)>4||snap.payloadKg<=0||snap.batteryPct<25||throttle!==50} onClick={startCampusDelivery}>Launch training delivery</button><button disabled={!activeMission} onClick={()=>act(()=>flight.cancelMedicalDelivery())}>Abort delivery</button><button disabled={mission?.stage!=='arrived'||!['READY','OFF'].includes(phase)} onClick={()=>act(()=>flight.completeMedicalHandover())}>Confirm simulated handover</button></div>
          <p>Arm and start motors at the virtual departure pad, then launch. Timed training flights use a time-compressed visual trajectory rather than free-flight motor physics. Manual flights retain the motor physics. Manual steering, hover or landing overrides automatic navigation and returns to free-flight physics. No real medical shipment or approved landing site.</p>
          {mission?.reason&&<p role="status">{mission.reason}</p>}</div></details>}
        <span className="garage-flight-help" role="status">{snap.message}</span>
        </>} />
      </div>
      <div className="vf-model-caption"><span>{garage.linked?'Loaded from Garage session assembly':'Using the standard Garage Penrose BloodlinkMw assembly'} · {worldOn?'Streaming geospatial terrain, vegetation, mapped buildings and sky':'Studio view'} · 1 m = 4.39 scene units</span><button onClick={refreshGarage}>Refresh Garage assembly</button></div>
      <div className="vf-world-bar" aria-live="off"><span><b>{location.name}</b> · {location.description}</span><span>{worldStats?`Position ${formatCoordinate(worldStats.geo)} · flown ${formatDistance(Math.hypot(snap.xM,snap.zM))} · last origin rebase ${formatDistance(Math.hypot(worldStats.originX,worldStats.originZ))} from start`:`Position ${formatCoordinate(location)}`}</span><span>{worldStats?`Terrain ${worldStats.groundM.toFixed(1)} m · ${worldStats.chunksLoaded} chunks loaded / ${worldStats.chunksPending} pending · ${worldStats.trees} trees · ${worldStats.grassTufts} grass tufts · ${worldStats.buildings} buildings · ${worldStats.quality} quality · last chunk ${worldStats.lastChunkMs.toFixed(1)} ms`:'Building terrain chunks…'}</span><span>Wind {snap.windMS.toFixed(1)} m/s + gusts {snap.windGustMS.toFixed(1)} m/s @ {snap.windDeg}°</span></div>
      {campus&&<details className="vf-campus-source" onToggle={e=>setReferenceExpanded(e.currentTarget.open)}><summary>MUST Clinic reference &amp; terrain sources</summary><div>{referenceExpanded&&!referenceFailed&&<img className="vf-campus-reference" src={MUST_REFERENCE_PHOTO} alt="MUST official campus clinic reference photograph" referrerPolicy="no-referrer" onError={()=>setReferenceFailed(true)}/>} {referenceFailed&&<p>The university image server is not responding. Use the official clinic page below.</p>}<a href={MUST_REFERENCE_PHOTO} target="_blank" rel="noreferrer">View official building photograph</a> · <a href={MUST_REFERENCE_PAGE} target="_blank" rel="noreferrer">MUST campus clinic</a> · <a href="https://www.must.ac.mw/academics/departments/clinical-sciences/details" target="_blank" rel="noreferrer">Department of Clinical Sciences</a><p>Clinic: {MUST_CLINIC.lat.toFixed(5)}°, {MUST_CLINIC.lng.toFixed(5)}°. Actual mapped outline, {MUST_CAMPUS.buildings.length} surrounding building records and {MUST_CAMPUS.roads.length} road records from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors (ODbL)</a>. Terrain: <a href="https://open-meteo.com/en/docs/elevation-api" target="_blank" rel="noreferrer">Copernicus DEM GLO-90 via Open-Meteo (CC BY 4.0)</a>, sampled at 140 m and interpolated. Facade, heights and road widths estimated; training pads are virtual overlays. Outside the mapped area, procedural landscape resumes.</p></div></details>}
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


