import { useEffect, useRef, useState } from 'react';
import { apiPost, apiGet } from '../lib/api';
import { DroneViewport, HOME_CAMERA, type Camera } from '../garage/DroneViewport';
import { PARTS, standard, type Assembly, type PartId } from '../garage/model';
import './VirtualFlight.css';

type PairSession = { pair_id: string; expires_in_seconds: number; connect_url: string; qr_svg_data: string };
type PairStatus = { connected: boolean; device_label: string | null; latest: Record<string, number | string | null> | null };
type Flight = { x:number; y:number; altitude:number; heading:number; speed:number; pitch:number; roll:number };
const initial:Flight={x:0,y:0,altitude:0,heading:0,speed:0,pitch:0,roll:0};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

function loadGarageAssembly():{parts:Assembly;aircraftKey:string;linked:boolean}{
  const fallback=standard();
  try{
    const aircraftKey=sessionStorage.getItem('penrose-garage-selected-aircraft')||'concept';
    const raw=sessionStorage.getItem('penrose-garage-assembly-v1:'+aircraftKey);
    if(!raw)return {parts:fallback,aircraftKey,linked:false};
    const parsed=JSON.parse(raw) as Partial<Assembly>;
    for(const part of PARTS){
      const item=parsed[part.id];
      if(!item||typeof item!=='object'||typeof item.installed!=='boolean'||!['scale','x','y','z','angle','mass'].every(k=>typeof item[k as keyof typeof item]==='number')||typeof item.color!=='string'){
        return {parts:fallback,aircraftKey,linked:false};
      }
    }
    return {parts:parsed as Assembly,aircraftKey,linked:true};
  }catch{return {parts:fallback,aircraftKey:'concept',linked:false};}
}

export function VirtualFlightPage(){
  const [garage,setGarage]=useState(loadGarageAssembly);
  const [camera,setCamera]=useState<Camera>(HOME_CAMERA);
  const [pair,setPair]=useState<PairSession|null>(null);
  const [remote,setRemote]=useState<PairStatus|null>(null);
  const [flight,setFlight]=useState(initial);
  const [keys,setKeys]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [mode,setMode]=useState<'computer'|'mobile'>('computer');
  const held=useRef(new Set<string>());
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','q','e',' '].includes(e.key)){e.preventDefault();held.current.add(e.key.toLowerCase());setKeys([...held.current]);}};
    const up=(e:KeyboardEvent)=>{held.current.delete(e.key.toLowerCase());setKeys([...held.current]);};
    const blur=()=>{held.current.clear();setKeys([]);};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      setFlight(f=>{
        const p=remote?.latest;
        const phonePitch=mode==='mobile'&&remote?.connected&&p?.pitch_deg!=null?clamp(Number(p.pitch_deg)/35,-1,1):0;
        const phoneRoll=mode==='mobile'&&remote?.connected&&p?.roll_deg!=null?clamp(Number(p.roll_deg)/35,-1,1):0;
        const forward=mode==='mobile'?phonePitch:((held.current.has('w')||held.current.has('arrowup')?1:0)-(held.current.has('s')||held.current.has('arrowdown')?1:0));
        const lateral=mode==='mobile'?phoneRoll:((held.current.has('d')?1:0)-(held.current.has('a')?1:0));
        const climb=mode==='mobile'&&remote?.connected&&p?.acceleration_z_mps2!=null?clamp(Number(p.acceleration_z_mps2)/3,-1,1):(held.current.has('e')?1:held.current.has('q')?-1:0);
        const yaw=(held.current.has('arrowright')?1:0)-(held.current.has('arrowleft')?1:0);
        const heading=(f.heading+yaw*2.2+360)%360;
        const radians=heading*Math.PI/180;
        const speed=clamp(f.speed+(forward*0.18)-0.07,0,24);
        return {x:f.x+Math.sin(radians)*speed*.035+lateral*.035,y:f.y-Math.cos(radians)*speed*.035,altitude:clamp(f.altitude+climb*.12+forward*.025,0,120),heading,speed,pitch:-forward*18,roll:lateral*22};
      });
    },50);
    return()=>window.clearInterval(timer);
  },[mode,remote]);
  useEffect(()=>{
    if(!pair?.pair_id)return;
    let active=true;
    const poll=async()=>{try{const s=await apiGet<PairStatus>('/mobile-pairing/'+pair.pair_id);if(active)setRemote(s);}catch(e){if(active)setError(e instanceof Error?e.message:'Remote connection lost.');}};
    void poll();const t=window.setInterval(()=>void poll(),500);
    return()=>{active=false;window.clearInterval(t);};
  },[pair?.pair_id]);
  const pairPhone=async()=>{setBusy(true);setError('');try{const s=await apiPost<PairSession>('/mobile-pairing/create');setPair(s);setRemote(null);}catch(e){setError(e instanceof Error?e.message:'Could not create phone pairing.');}finally{setBusy(false);}};
  const stop=()=>{held.current.clear();setKeys([]);setFlight(initial);};
  const release=()=>{held.current.clear();setKeys([]);};
  const hold=(key:string,on:boolean)=>{if(on)held.current.add(key);else held.current.delete(key);setKeys([...held.current]);};
  const refreshGarage=()=>setGarage(loadGarageAssembly());
  return <main className="virtual-flight">
    <header className="vf-heading"><div><h2>Virtual Flight Control</h2><p>Fly the same configurable MediLift X2 assembly used in the Garage workbench.</p></div><span className="vf-status"><i/> SIMULATION ACTIVE</span></header>
    <section className="vf-stage">
      <div className="vf-stage-top"><span>MEDILIFT X2 · LIVE MODEL VIEW</span><span>{garage.linked?'GARAGE ASSEMBLY LINKED':'STANDARD GARAGE ASSEMBLY'} · SOFTWARE SIMULATION</span></div>
      <div className="vf-model">
        <DroneViewport parts={garage.parts} camera={camera} setCamera={setCamera} selected={null} onSelect={(_id:PartId)=>{}} explode={0} cutaway={false} isolate={null} hidden={[]} wireframe={false} flightPose={flight}/>
      </div>
      <div className="vf-model-caption"><span>{garage.linked?'Loaded from Garage session assembly':'Using the standard Garage MediLift X2 assembly'}</span><button onClick={refreshGarage}>Refresh Garage assembly</button></div>
      <div className="vf-hud"><div><small>ALTITUDE</small><b>{flight.altitude.toFixed(1)} <em>m</em></b></div><div><small>GROUND SPEED</small><b>{flight.speed.toFixed(1)} <em>m/s</em></b></div><div><small>HEADING</small><b>{flight.heading.toFixed(0)}<em>°</em></b></div><div><small>PITCH / ROLL</small><b>{flight.pitch.toFixed(0)}° / {flight.roll.toFixed(0)}°</b></div></div>
    </section>
    <div className="vf-layout">
      <section className="vf-panel"><div className="vf-panel-head"><h3>Control source</h3><div className="vf-toggle"><button className={mode==='computer'?'active':''} onClick={()=>setMode('computer')}>Computer</button><button className={mode==='mobile'?'active':''} onClick={()=>setMode('mobile')}>Mobile</button></div></div>
        {mode==='computer'?<><p>Use keyboard controls or the buttons below. Hold to move; release to stop.</p><div className="vf-pad"><button onPointerDown={()=>hold('w',true)} onPointerUp={()=>hold('w',false)} onPointerLeave={()=>hold('w',false)}>▲</button><button onPointerDown={()=>hold('a',true)} onPointerUp={()=>hold('a',false)} onPointerLeave={()=>hold('a',false)}>◀</button><button onPointerDown={()=>hold('s',true)} onPointerUp={()=>hold('s',false)} onPointerLeave={()=>hold('s',false)}>▼</button><button onPointerDown={()=>hold('d',true)} onPointerUp={()=>hold('d',false)} onPointerLeave={()=>hold('d',false)}>▶</button></div><div className="vf-keyhelp">W / ↑ forward · S / ↓ reverse · A / D lateral · ← / → yaw · E climb · Q descend</div></>:<><p>Pair your phone, open the QR link and grant motion and location permissions. Tilt the phone or use its on-screen remote to steer the Garage drone model.</p><button className="vf-primary" onClick={pairPhone} disabled={busy}>{busy?'Creating QR…':'Pair remote phone'}</button>{pair&&<div className="vf-qr"><img src={pair.qr_svg_data} alt="Phone pairing QR code"/><span>{remote?.connected?remote.device_label+' connected':'Scan with your phone camera'}</span></div>}<div className={remote?.connected?'vf-connected':'vf-disconnected'}>{remote?.connected?'PHONE CONNECTED':'WAITING FOR PHONE'}</div>{error&&<p className="vf-error">{error}</p>}</>}
        <div className="vf-actions"><button onClick={release}>Release controls</button><button onClick={stop}>Reset flight</button></div>
      </section>
      <section className="vf-panel"><h3>Flight status</h3><div className="vf-stats"><div><span>Control input</span><b>{mode==='mobile'?(remote?.connected?'Paired mobile':'Awaiting mobile'):'Keyboard / touch'}</b></div><div><span>Active inputs</span><b>{keys.length?keys.join(', ').toUpperCase():'None'}</b></div><div><span>Garage assembly</span><b>{PARTS.filter(p=>garage.parts[p.id].installed).length} / {PARTS.length} component groups installed</b></div><div><span>Virtual flight envelope</span><b>0–120 m simulated</b></div></div><p className="vf-warning">The model, motion, altitude and speed are simulated. Garage component edits affect the rendered model, but no physical aircraft, motor, flight controller, payload or mission dispatch is connected.</p></section>
    </div>
  </main>;
}
