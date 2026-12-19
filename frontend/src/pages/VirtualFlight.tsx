import { useEffect, useRef, useState } from 'react';
import { apiPost, apiGet } from '../lib/api';
import './VirtualFlight.css';

type PairSession = { pair_id: string; expires_in_seconds: number; connect_url: string; qr_svg_data: string };
type PairStatus = { connected: boolean; device_label: string | null; latest: Record<string, number | string | null> | null };
type Flight = { x:number; y:number; altitude:number; heading:number; speed:number; pitch:number; roll:number };
const initial:Flight={x:0,y:0,altitude:0,heading:0,speed:0,pitch:0,roll:0};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

export function VirtualFlightPage(){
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
        const lateral=mode==='mobile'?phoneRoll:((held.current.has('d')||held.current.has('arrowright')?1:0)-(held.current.has('a')||held.current.has('arrowleft')?1:0));
        const climb=mode==='mobile'&&remote?.connected&&p?.acceleration_z_mps2!=null?clamp(Number(p.acceleration_z_mps2)/3,-1,1):(held.current.has('e')?1:held.current.has('q')?-1:0);
        const yaw=(held.current.has('arrowright')||held.current.has('d')?1:0)-(held.current.has('arrowleft')||held.current.has('a')?1:0);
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
  return <main className="virtual-flight">
    <header className="vf-heading"><div><h2>Virtual Flight Control</h2><p>Desktop flight simulator with optional paired-phone remote steering.</p></div><span className="vf-status"><i/> SIMULATION ACTIVE</span></header>
    <section className="vf-stage">
      <div className="vf-stage-top"><span>VIRTUAL AIRSPACE</span><span>LOCAL SIMULATION · NOT CONNECTED TO AIRCRAFT</span></div>
      <svg viewBox="0 0 900 500" role="img" aria-label="Virtual drone flight view" className="vf-scene">
        <defs><pattern id="vf-grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#496078" strokeWidth="1" opacity=".42"/></pattern><radialGradient id="vf-glow"><stop stopColor="#28435b"/><stop offset="1" stopColor="#111d2c"/></radialGradient></defs>
        <rect width="900" height="500" fill="url(#vf-glow)"/><g transform={`translate(${450-flight.x*22} ${250+flight.y*22}) rotate(${flight.heading})`}><rect x="-450" y="-250" width="900" height="500" fill="url(#vf-grid)"/></g>
        <g transform={`translate(450 250) rotate(${flight.heading})`}><ellipse cx="0" cy="20" rx="78" ry="18" fill="#050b12" opacity=".35"/><g stroke="#d5e1ed" strokeWidth="8" strokeLinecap="round"><path d="M-54 -34L54 34M-54 34L54 -34"/></g><g fill="#243b52" stroke="#9bb5ca" strokeWidth="3"><circle cx="-58" cy="-38" r="18"/><circle cx="58" cy="-38" r="18"/><circle cx="-58" cy="38" r="18"/><circle cx="58" cy="38" r="18"/></g><path d="M0 -28L22 18L0 12L-22 18Z" fill="#8fe0c0" stroke="#d9fff1" strokeWidth="2"/><circle r="7" fill="#f5bf65"/></g>
        <g fill="#d7e5f2" fontSize="12" fontFamily="monospace"><text x="20" y="28">N ↑</text><text x="20" y="48">X {flight.x.toFixed(1)} m</text><text x="20" y="66">Y {flight.y.toFixed(1)} m</text><text x="20" y="84">SIM ALT {flight.altitude.toFixed(1)} m</text></g>
        <path d="M450 210V290M410 250H490" stroke="#9bb5ca" strokeDasharray="4 5" opacity=".55"/>
      </svg>
      <div className="vf-hud"><div><small>ALTITUDE</small><b>{flight.altitude.toFixed(1)} <em>m</em></b></div><div><small>GROUND SPEED</small><b>{flight.speed.toFixed(1)} <em>m/s</em></b></div><div><small>HEADING</small><b>{flight.heading.toFixed(0)}<em>°</em></b></div><div><small>PITCH / ROLL</small><b>{flight.pitch.toFixed(0)}° / {flight.roll.toFixed(0)}°</b></div></div>
    </section>
    <div className="vf-layout">
      <section className="vf-panel"><div className="vf-panel-head"><h3>Control source</h3><div className="vf-toggle"><button className={mode==='computer'?'active':''} onClick={()=>setMode('computer')}>Computer</button><button className={mode==='mobile'?'active':''} onClick={()=>setMode('mobile')}>Mobile</button></div></div>
        {mode==='computer'?<><p>Use keyboard controls or the buttons below. Hold to move; release to stop.</p><div className="vf-pad"><button onPointerDown={()=>hold('w',true)} onPointerUp={()=>hold('w',false)} onPointerLeave={()=>hold('w',false)}>▲</button><button onPointerDown={()=>hold('a',true)} onPointerUp={()=>hold('a',false)} onPointerLeave={()=>hold('a',false)}>◀</button><button onPointerDown={()=>hold('s',true)} onPointerUp={()=>hold('s',false)} onPointerLeave={()=>hold('s',false)}>▼</button><button onPointerDown={()=>hold('d',true)} onPointerUp={()=>hold('d',false)} onPointerLeave={()=>hold('d',false)}>▶</button></div><div className="vf-keyhelp">W / ↑ forward · S / ↓ reverse · A / ← left · D / → right · E climb · Q descend</div></>:<><p>Pair your phone, open the QR link and grant motion and location permissions. Tilt the phone to steer.</p><button className="vf-primary" onClick={pairPhone} disabled={busy}>{busy?'Creating QR…':'Pair remote phone'}</button>{pair&&<div className="vf-qr"><img src={pair.qr_svg_data} alt="Phone pairing QR code"/><span>{remote?.connected?remote.device_label+' connected':'Scan with your phone camera'}</span></div>}<div className={remote?.connected?'vf-connected':'vf-disconnected'}>{remote?.connected?'PHONE CONNECTED':'WAITING FOR PHONE'}</div>{error&&<p className="vf-error">{error}</p>}</>}
        <div className="vf-actions"><button onClick={release}>Release controls</button><button onClick={stop}>Reset flight</button></div>
      </section>
      <section className="vf-panel"><h3>Flight status</h3><div className="vf-stats"><div><span>Control input</span><b>{mode==='mobile'?(remote?.connected?'Paired mobile':'Awaiting mobile'):'Keyboard / touch'}</b></div><div><span>Active inputs</span><b>{keys.length?keys.join(', ').toUpperCase():'None'}</b></div><div><span>Flight envelope</span><b>0–120 m simulated</b></div><div><span>Horizontal area</span><b>Local virtual coordinates</b></div></div><p className="vf-warning">All values are simulated. This interface has no connection to a real aircraft, flight controller, motor, payload or mission dispatch system.</p></section>
    </div>
  </main>;
}
