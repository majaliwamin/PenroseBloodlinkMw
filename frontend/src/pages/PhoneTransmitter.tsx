import {useEffect,useRef,useState,type PointerEvent} from 'react';
import type {PhoneCommand,PhoneFrame} from '../garage/mobileFlight';
type Reply={device_token:string;purpose:string};
let pending:{code:string;promise:Promise<Reply>}|null=null;
function connect(code:string){
  if(pending?.code===code)return pending.promise;
  const promise=fetch('/api/mobile-pairing/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pairing_code:code,device_label:'Phone transmitter'})}).then(async r=>{const d=await r.json();if(!r.ok||d.purpose!=='flight')throw Error(d.detail||'Invalid flight pairing.');return d as Reply;});
  pending={code,promise};return promise;
}
const initial=():PhoneFrame=>({pitch:0,roll:0,yaw:0,climb:0,sequence:0,command_id:0,command:'none'});
function Stick({label,xLabel,yLabel,x,y,onMove,disabled}:{label:string;xLabel:string;yLabel:string;x:number;y:number;onMove:(x:number,y:number)=>void;disabled:boolean}){
  const pointer=useRef<number|null>(null);
  const move=(e:PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),dx=(e.clientX-r.left-r.width/2)/(r.width*.37),dy=(r.top+r.height/2-e.clientY)/(r.height*.37),scale=Math.max(1,Math.hypot(dx,dy));onMove(dx/scale,dy/scale);};
  const end=(e:PointerEvent<HTMLDivElement>)=>{if(pointer.current!==e.pointerId)return;pointer.current=null;onMove(0,0);};
  return <div className="phone-stick-wrap"><strong>{label}</strong><small>{yLabel}</small><div className="phone-stick" role="group" aria-label={label+' touch joystick'} aria-disabled={disabled} onPointerDown={e=>{if(disabled||pointer.current!==null)return;pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e);}} onPointerMove={e=>{if(!disabled&&pointer.current===e.pointerId)move(e);}} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}><div className="phone-stick-knob" style={{left:50+x*37+'%',top:50-y*37+'%'}}/></div><small>{xLabel}</small><output>{Math.round(x*100)}% / {Math.round(y*100)}%</output></div>;
}
export function PhoneTransmitter(){
  const [status,setStatus]=useState('Pairing…'),[online,setOnline]=useState(false),[error,setError]=useState('');
  const [frame,setFrame]=useState(initial),ref=useRef(initial());
  const update=(p:Partial<PhoneFrame>)=>{ref.current={...ref.current,...p};setFrame({...ref.current});};
  const command=(c:PhoneCommand)=>update({pitch:0,roll:0,climb:0,yaw:0,command:c,command_id:ref.current.command_id+1});
  useEffect(()=>{
    let active=true,timer:number|undefined,token='',abort:AbortController|undefined,failed=false;
    const code=new URLSearchParams(location.hash.slice(1)).get('code');
    if(!code){setError('Scan a new Virtual Flight QR code on your desktop.');return;}
    const stop=()=>{command('stop');};
    const hidden=()=>{if(document.hidden)stop();};
    const tick=async()=>{
      if(!active)return;
      const current={...ref.current,sequence:++ref.current.sequence,captured_at_ms:Date.now()};
      abort=new AbortController();const timeout=window.setTimeout(()=>abort?.abort(),900);
      try{
        const r=await fetch('/api/mobile-pairing/control',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(current),signal:abort.signal});
        if(!r.ok)throw Error(r.status===401?'Session expired. Scan a new QR code.':'Control update failed.');
        if(active){failed=false;setOnline(true);setError('');setStatus('Transmitting · enable on desktop');}
      }catch(e){if(active){if(!failed){failed=true;stop();}setOnline(false);setStatus('Signal interrupted');setError(e instanceof Error?e.message:'Connection lost.');}}
      finally{clearTimeout(timeout);if(active)timer=window.setTimeout(tick,100);}
    };
    void connect(code).then(reply=>{if(!active)return;token=reply.device_token;history.replaceState(null,'',location.pathname);void tick();}).catch(e=>{if(active){setStatus('Pairing failed');setError(String(e.message||e));}});
    window.addEventListener('blur',stop);window.addEventListener('pagehide',stop);document.addEventListener('visibilitychange',hidden);
    return()=>{active=false;abort?.abort();clearTimeout(timer);window.removeEventListener('blur',stop);window.removeEventListener('pagehide',stop);document.removeEventListener('visibilitychange',hidden);};
  },[]);
  return <main className="phone-transmitter"><header><span>PENROSE BLOODLINKMw</span><h1>Virtual transmitter</h1><p className={online?'phone-online':'phone-offline'} role="status">{status}</p></header>{error&&<p className="mobile-connect-error">{error}</p>}<p>Keep this page open. Flight and telemetry appear on the desktop. Center both sticks before enabling or starting.</p><div className="phone-sticks"><Stick label="LEFT · YAW / CLIMB" xLabel="← Yaw →" yLabel="↑ Climb / ↓ Descend" x={frame.yaw} y={frame.climb} onMove={(yaw,climb)=>update({yaw,climb})} disabled={!online}/><Stick label="RIGHT · ROLL / PITCH" xLabel="← Roll →" yLabel="↑ Forward / ↓ Reverse" x={frame.roll} y={frame.pitch} onMove={(roll,pitch)=>update({roll,pitch})} disabled={!online}/></div><div className="phone-command-grid"><button disabled={!online} onClick={()=>command('start')}>Start motors</button><button disabled={!online} onClick={()=>command('takeoff')}>Take off</button><button disabled={!online} onClick={()=>command('land')}>Land</button><button disabled={!online} onClick={()=>command('stop')}>Stop motors</button><button className="phone-emergency" disabled={!online} onClick={()=>command('emergency')}>Emergency stop</button></div><small>Simulation only · No GPS or real aircraft connection. Releasing sticks returns them to neutral.</small></main>;
}
