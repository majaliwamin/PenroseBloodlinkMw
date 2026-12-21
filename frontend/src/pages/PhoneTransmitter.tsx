import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {PHONE_TIMEOUT,type DashboardStatus,type PhoneCommand,type PhoneFrame} from '../garage/mobileFlight';
import {openPhone,resumePhone,forgetPhone,PairingError,pairingGone} from '../lib/mobilePairing';
const initial=():PhoneFrame=>({pitch:0,roll:0,yaw:0,climb:0,sequence:0,command_id:0,command:'none'});
function Stick({label,xLabel,yLabel,x,y,onMove,disabled}:{label:string;xLabel:string;yLabel:string;x:number;y:number;onMove:(x:number,y:number)=>void;disabled:boolean}){
  const pointer=useRef<number|null>(null);
  const move=(e:PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),dx=(e.clientX-r.left-r.width/2)/(r.width*.37),dy=(r.top+r.height/2-e.clientY)/(r.height*.37),scale=Math.max(1,Math.hypot(dx,dy));onMove(dx/scale,dy/scale);};
  const end=(e:PointerEvent<HTMLDivElement>)=>{if(pointer.current!==e.pointerId)return;pointer.current=null;onMove(0,0);};
  return <div className="phone-stick-wrap"><strong>{label}</strong><small>{yLabel}</small><div className="phone-stick" role="group" aria-label={label+' touch joystick'} aria-disabled={disabled} onPointerDown={e=>{if(disabled||pointer.current!==null)return;pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e);}} onPointerMove={e=>{if(!disabled&&pointer.current===e.pointerId)move(e);}} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}><div className="phone-stick-knob" style={{left:50+x*37+'%',top:50-y*37+'%'}}/></div><small>{xLabel}</small><output>{Math.round(x*100)}% / {Math.round(y*100)}%</output></div>;
}
export function PhoneTransmitter(){
  const [status,setStatus]=useState('Pairing…'),[online,setOnline]=useState(false),[error,setError]=useState('');
  const [dashboard,setDashboard]=useState<DashboardStatus|null>(null),[rtt,setRtt]=useState<number|null>(null);
  const [frame,setFrame]=useState(initial),ref=useRef(initial());
  const wake=useRef<(urgent?:boolean)=>void>(()=>{});
  const update=(p:Partial<PhoneFrame>)=>{ref.current={...ref.current,...p};setFrame({...ref.current});wake.current(p.command!==undefined&&['stop','land','emergency'].includes(p.command));};
  const command=(c:PhoneCommand)=>update({pitch:0,roll:0,climb:0,yaw:0,command:c,command_id:ref.current.command_id+1});
  useEffect(()=>{
    let active=true,timer:number|undefined,token='',abort:AbortController|undefined,inFlight=false,lastSuccess=performance.now(),lastSent=0,lastMetric=0,serverEpoch=0,pairedAt=0,expired=false,preempted=false;
    const code=new URLSearchParams(location.hash.slice(1)).get('code');

    const captured=()=>Math.round(serverEpoch+Date.now()-pairedAt);
    const neutralize=()=>{if(!ref.current.pitch&&!ref.current.roll&&!ref.current.climb&&!ref.current.yaw)return;ref.current={...ref.current,pitch:0,roll:0,climb:0,yaw:0};setFrame({...ref.current});wake.current();};
    const leave=()=>{
      neutralize();if(!token||expired)return;
      ref.current={...ref.current,command:'stop',command_id:ref.current.command_id+1};
      setFrame({...ref.current});
      // Prioritize stop even when a normal heartbeat is pending or the browser suspends the page.
      void fetch('/api/mobile-pairing/control',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({...ref.current,sequence:++ref.current.sequence,captured_at_ms:captured()}),keepalive:true}).catch(()=>{});
    };
    const hidden=()=>{if(document.hidden)leave();else wake.current();};
    const tick=async()=>{
      if(!active||inFlight||expired||!token||document.hidden)return;
      if(performance.now()-lastSuccess>=PHONE_TIMEOUT&&(ref.current.command==='start'||ref.current.command==='takeoff')){ref.current={...ref.current,command:'none',command_id:ref.current.command_id+1};setFrame({...ref.current});}
      inFlight=true;preempted=false;lastSent=performance.now();
      const current={...ref.current,sequence:++ref.current.sequence,captured_at_ms:captured()};
      const controller=new AbortController();abort=controller;
      const timeout=window.setTimeout(()=>controller.abort(),4500);
      try{
        const r=await fetch('/api/mobile-pairing/control',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(current),signal:controller.signal});
        if(pairingGone(r.status)){expired=true;forgetPhone('flight');throw Error('Pairing expired or revoked.');}
        if(r.status===422){const reply=await resumePhone('flight',token);apply(reply);throw Error('Resynchronizing clock and inputs.');}
        if(!r.ok)throw Error('Control update delayed.');
        const data=await r.json() as {accepted:boolean;dashboard?:DashboardStatus|null;server_time_ms?:number};
        if(data.server_time_ms){serverEpoch=data.server_time_ms;pairedAt=Date.now();}
        if(!data.accepted&&!preempted){const reply=await resumePhone('flight',token);if(active)apply(reply);return;}
        if(active&&!preempted){
          const now=performance.now();lastSuccess=now;
          const d=data.dashboard&&data.dashboard.age_ms<6500?data.dashboard:null;
          setDashboard(old=>old?.enabled===d?.enabled&&old?.phase===d?.phase&&old?.command_id===d?.command_id&&old?.message===d?.message?old:d);
          if(now-lastMetric>=1000||!lastMetric){lastMetric=now;setRtt(Math.round(now-lastSent));}
          setOnline(true);setError('');setStatus(d?.enabled?'Transmitting · desktop enabled':d?'Paired · enable phone control on desktop':'Paired · waiting for desktop');
          if(!d?.enabled)neutralize();
        }
      }catch{
        if(active&&!preempted){
          neutralize();setOnline(false);setDashboard(null);
          if(expired){setStatus('Session expired');setError('Scan a new QR code.');}
          else if(performance.now()-lastSuccess>=PHONE_TIMEOUT){
            if(ref.current.command==='start'||ref.current.command==='takeoff'){ref.current={...ref.current,command:'none',command_id:ref.current.command_id+1};setFrame({...ref.current});}
            setStatus('Signal lost · retrying');setError('Re-enable on desktop if flight control has stopped.');
          }else{setStatus('Signal delayed · retrying');setError('Sticks neutralized while reconnecting.');}
        }
      }finally{clearTimeout(timeout);inFlight=false;if(active&&!expired&&!document.hidden)timer=window.setTimeout(tick,preempted?0:120);}
    };
    wake.current=(urgent=false)=>{if(!active||!token||expired||document.hidden)return;if(inFlight){if(urgent){preempted=true;abort?.abort();}return;}clearTimeout(timer);timer=window.setTimeout(tick,urgent?0:Math.max(0,80-(performance.now()-lastSent)));};
    const apply=(reply:Awaited<ReturnType<typeof openPhone>>)=>{token=reply.device_token;serverEpoch=reply.server_time_ms??Date.now();pairedAt=Date.now();ref.current={...initial(),sequence:reply.sequence,command_id:reply.command_id,command:reply.command_id>0?'stop':'none'};setFrame({...ref.current});lastSuccess=performance.now();};
    const connect=async()=>{try{const reply=await openPhone('flight',code,'Phone transmitter');if(!active)return;apply(reply);history.replaceState(null,'',location.pathname+'?mode=flight');void tick();}catch(e){if(!active)return;if(e instanceof PairingError&&pairingGone(e.status)){forgetPhone('flight');setStatus('Not paired');setError(e.message);}else{setStatus('Connecting · retrying');setError('Temporary connection delay. Retrying the existing pairing.');timer=window.setTimeout(connect,2000);}}};
    void connect();
    window.addEventListener('blur',neutralize);window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',hidden);
    return()=>{active=false;wake.current=()=>{};abort?.abort();clearTimeout(timer);window.removeEventListener('blur',neutralize);window.removeEventListener('pagehide',leave);document.removeEventListener('visibilitychange',hidden);};
  },[]);
  const enabled=online&&!!dashboard?.enabled;
  const awaiting=frame.command_id>(dashboard?.command_id??0)&&frame.command!=='none';
  return <main className="phone-transmitter"><header><span>PENROSE BLOODLINKMw</span><h1>Virtual transmitter</h1><p className={online?'phone-online':'phone-offline'} role="status">{status}</p></header>{error&&<p className="mobile-connect-error">{error}</p>}<p>Keep the desktop flight page visible. Center both sticks and enable phone control there before starting.</p>
    <p role="status">Aircraft: {dashboard?.phase??'Awaiting desktop'}{rtt!==null?' · Last server round trip '+rtt+' ms':''}{awaiting?' · '+frame.command+' awaiting desktop acknowledgement':frame.command_id>0&&dashboard?' · Command acknowledged':''}</p>
    {dashboard?.message&&<small>{dashboard.message}</small>}
    <div className="phone-sticks"><Stick label="LEFT · YAW / CLIMB" xLabel="← Yaw →" yLabel="↑ Climb / ↓ Descend" x={frame.yaw} y={frame.climb} onMove={(yaw,climb)=>update({yaw,climb})} disabled={!enabled}/><Stick label="RIGHT · ROLL / PITCH" xLabel="← Roll →" yLabel="↑ Forward / ↓ Reverse" x={frame.roll} y={frame.pitch} onMove={(roll,pitch)=>update({roll,pitch})} disabled={!enabled}/></div><div className="phone-command-grid"><button disabled={!enabled||awaiting||dashboard?.phase!=='OFF'} onClick={()=>command('start')}>Start motors</button><button disabled={!enabled||awaiting||dashboard?.phase!=='READY'} onClick={()=>command('takeoff')}>Take off</button><button disabled={!enabled||dashboard?.phase!=='FLYING'} onClick={()=>command('land')}>Land</button><button disabled={!enabled} onClick={()=>command('stop')}>Stop motors</button><button className="phone-emergency" disabled={!online} onClick={()=>command('emergency')}>Emergency stop</button></div><small>Simulation only · No GPS or real aircraft connection. Releasing sticks returns them to neutral.</small></main>;
}
