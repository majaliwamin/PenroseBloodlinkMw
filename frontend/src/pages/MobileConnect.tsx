import './MobileConnect.css';
import {PhoneTransmitter} from './PhoneTransmitter';
import { useEffect, useRef, useState } from 'react';

import {openPhone,forgetPhone,PairingError,pairingGone,timedFetch,resumePhone} from '../lib/mobilePairing';
type Orientation = { alpha: number | null; beta: number | null; gamma: number | null };

function FieldConnectPage() {
  const [status, setStatus] = useState('Reading secure pairing code…');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [control, setControl] = useState({ pitch: 0, roll: 0, throttle: 0, engineStarted: false, throttlePct: 0 });
  const controlRef = useRef({ pitch: 0, roll: 0, throttle: 0, engineStarted: false, throttlePct: 0 });
  const [latest, setLatest] = useState<{ latitude: number; longitude: number; altitude: number | null } | null>(null);
  const watch = useRef<number | null>(null);
  const token = useRef('');
  const orientation = useRef<Orientation>({ alpha: null, beta: null, gamma: null });
  const motion = useRef<{ x: number | null; y: number | null; z: number | null }>({ x: null, y: null, z: null });
  const lastSent = useRef(0);
  const telemetrySequence = useRef(0);
  const controlSequence = useRef(0);
  const lastPosition = useRef<GeolocationPosition | null>(null);
  const heartbeat = useRef<number | null>(null);

  useEffect(() => {
    const onOrientation = (e: DeviceOrientationEvent) => { orientation.current = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }; };
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      motion.current = { x: a?.x ?? null, y: a?.y ?? null, z: a?.z ?? null };
    };
    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('devicemotion', onMotion);
    let active = true, expired=false, sendingGPS=false, clockOffset=0;
    let retry:number|undefined;
    const resetControls=()=>{controlRef.current={pitch:0,roll:0,throttle:0,engineStarted:false,throttlePct:0};setControl({...controlRef.current});};
    const fail=(status:number,kind:string)=>{
      if(pairingGone(status)){expired=true;forgetPhone('field');setConnected(false);resetControls();setStatus('Pairing expired or revoked');setError('Scan a new QR code.');}
      else {setError(kind+' temporarily delayed. Retrying existing pairing.');}
    };
    const hidden=()=>{if(document.hidden)resetControls();};
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('blur',resetControls);
    const connect = async () => {
      const code = new URLSearchParams(window.location.hash.slice(1)).get('code');
      try {
        const data=await openPhone('field',code,navigator.userAgent.includes('Android')?'Android phone':'Mobile device');
        if(!active)return;
        token.current=data.device_token;clockOffset=data.server_time_ms-Date.now();
        telemetrySequence.current=data.telemetry_sequence+1;controlSequence.current=data.sequence+1;
        window.history.replaceState(null,'',window.location.pathname+'?mode=field');
        setConnected(true);
        setStatus('Paired · waiting for GPS permission');
        const send = async (position: GeolocationPosition) => {
          if(!active||expired||sendingGPS)return;
          sendingGPS=true;
          lastPosition.current = position;
          const c = position.coords;
          const o = orientation.current;
          const a = motion.current;
          const payload = {
            latitude: c.latitude, longitude: c.longitude, altitude_m: c.altitude,
            horizontal_accuracy_m: c.accuracy, vertical_accuracy_m: c.altitudeAccuracy,
            speed_mps: c.speed, gps_heading_deg: c.heading,
            device_heading_deg: o.alpha, pitch_deg: controlRef.current.pitch !== 0 ? controlRef.current.pitch * 30 : o.beta, roll_deg: controlRef.current.roll !== 0 ? controlRef.current.roll * 30 : o.gamma,
            acceleration_x_mps2: a.x, acceleration_y_mps2: a.y, acceleration_z_mps2: controlRef.current.throttle !== 0 ? controlRef.current.throttle * 3 : a.z,
            engine_started: controlRef.current.engineStarted, throttle_pct: controlRef.current.throttlePct,
            captured_at_ms: Math.round(Date.now()+clockOffset), sequence: telemetrySequence.current++, source: 'PHONE_BROWSER_GPS',
          };
          setLatest({ latitude: c.latitude, longitude: c.longitude, altitude: c.altitude });
          lastSent.current = Date.now();
          try{const sent = await timedFetch('/api/mobile-pairing/telemetry', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.current}` },
            body: JSON.stringify(payload),
          },8000);
          if(!active)return;
          if(!sent.ok){fail(sent.status,'GPS telemetry');return;}
          setError('');setStatus('Connected · sending live phone measurements');
          }catch{if(active)fail(0,'GPS telemetry');}finally{sendingGPS=false;}
        };
        if (navigator.geolocation) {
          watch.current = navigator.geolocation.watchPosition((p) => {
            lastPosition.current = p;
            void send(p).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Telemetry upload failed.'));
          }, (e) => setStatus(`Paired · GPS unavailable (${e.message}); remote controls remain active`),
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
        } else {
          setStatus('Paired · GPS unavailable; remote controls active');
        }
        // Remote inputs are sent independently: GPS permission is not required to fly the software simulation.
        const heartbeatTick=async()=>{
          if(!active||expired)return;
          try{
            const response=await timedFetch('/api/mobile-pairing/control',{
              method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token.current},
              body:JSON.stringify({pitch:controlRef.current.pitch,roll:controlRef.current.roll,climb:controlRef.current.throttle,engine_started:controlRef.current.engineStarted,throttle_pct:controlRef.current.throttlePct,captured_at_ms:Math.round(Date.now()+clockOffset),sequence:controlSequence.current++}),
            },8000);
            if(!active)return;
            if(response.status===422){const resumed=await resumePhone('field',token.current);clockOffset=resumed.server_time_ms-Date.now();telemetrySequence.current=resumed.telemetry_sequence+1;controlSequence.current=resumed.sequence+1;resetControls();}
            else if(!response.ok){fail(response.status,'Remote control');resetControls();}
            else{setError('');setStatus('Connected · remote controls active');}
          }catch(e){if(active){fail(e instanceof PairingError?e.status:0,'Remote control');resetControls();}}
          finally{if(active&&!expired)heartbeat.current=window.setTimeout(heartbeatTick,200);}
        };
        void heartbeatTick();
      }catch(e){
        if(!active)return;
        if(e instanceof PairingError&&pairingGone(e.status)){forgetPhone('field');setStatus('Not paired');setError(e.message);}
        else{setStatus('Connecting · retrying');setError('Temporary connection delay. Retrying existing pairing.');retry=window.setTimeout(connect,2000);}
      }
    };
    void connect();
    return () => {
      active = false;clearTimeout(retry);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',resetControls);
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      if (heartbeat.current !== null) window.clearTimeout(heartbeat.current);
      token.current = '';
    };
  }, []);

  return <main className="mobile-connect">
    <div className="mobile-connect-card">
      <div className="mobile-connect-brand">PENROSE <span>BLOODLINKMw</span></div>
      <h1>Phone field connection</h1>
      <p className="mobile-connect-status">{status}</p>
      {error && <div className="mobile-connect-error">{error}</div>}
      {latest && <div className="mobile-connect-reading"><strong>Current GPS position</strong><span>{latest.latitude.toFixed(6)}, {latest.longitude.toFixed(6)}</span><span>GPS altitude: {latest.altitude == null ? 'Not supplied' : latest.altitude.toFixed(1) + ' m'}</span></div>}
      {connected && <section className="mobile-remote-pad">
        <strong>Virtual drone remote</strong>
        <p>Start the simulated motors first. Increase collective throttle only after the rotors have spooled up.</p>
        <div className="mobile-engine-control"><div><span>PROPULSION</span><b>{control.engineStarted ? 'MOTORS STARTED · SPOOLING' : 'MOTORS STOPPED'}</b></div><button className={control.engineStarted ? 'mobile-engine-stop' : 'mobile-engine-start'} onClick={() => { controlRef.current.engineStarted = !controlRef.current.engineStarted; if (!controlRef.current.engineStarted) controlRef.current.throttlePct = 0; setControl({ ...controlRef.current }); }}>{control.engineStarted ? 'STOP MOTORS' : 'START MOTORS'}</button></div>
        <label className="mobile-throttle">COLLECTIVE THROTTLE <b>{control.throttlePct}%</b><input type="range" min="0" max="100" value={control.throttlePct} disabled={!control.engineStarted} onChange={e => { controlRef.current.throttlePct = Number(e.target.value); setControl({ ...controlRef.current }); }} /></label>
        <div className="mobile-remote-grid">
          <button onPointerDown={()=>{controlRef.current.pitch=1;setControl({...controlRef.current});}} onPointerUp={()=>{controlRef.current.pitch=0;setControl({...controlRef.current});}} onPointerLeave={()=>{controlRef.current.pitch=0;setControl({...controlRef.current});}}>FORWARD</button>
          <button onPointerDown={()=>{controlRef.current.roll=-1;setControl({...controlRef.current});}} onPointerUp={()=>{controlRef.current.roll=0;setControl({...controlRef.current});}} onPointerLeave={()=>{controlRef.current.roll=0;setControl({...controlRef.current});}}>LEFT</button>
          <button onPointerDown={()=>{controlRef.current.pitch=-1;setControl({...controlRef.current});}} onPointerUp={()=>{controlRef.current.pitch=0;setControl({...controlRef.current});}} onPointerLeave={()=>{controlRef.current.pitch=0;setControl({...controlRef.current});}}>BACK</button>
          <button onPointerDown={()=>{controlRef.current.roll=1;setControl({...controlRef.current});}} onPointerUp={()=>{controlRef.current.roll=0;setControl({...controlRef.current});}} onPointerLeave={()=>{controlRef.current.roll=0;setControl({...controlRef.current});}}>RIGHT</button>
          <button onPointerDown={()=>{controlRef.current.throttle=1;setControl({...controlRef.current});}} onPointerUp={()=>{controlRef.current.throttle=0;setControl({...controlRef.current});}} onPointerLeave={()=>{controlRef.current.throttle=0;setControl({...controlRef.current});}}>CLIMB</button>
          <button onPointerDown={()=>{controlRef.current.throttle=-1;setControl({...controlRef.current});}} onPointerUp={()=>{controlRef.current.throttle=0;setControl({...controlRef.current});}} onPointerLeave={()=>{controlRef.current.throttle=0;setControl({...controlRef.current});}}>DESCEND</button>
        </div>
        <small>Active input: {control.pitch>0?"Forward":control.pitch<0?"Reverse":control.roll<0?"Left":control.roll>0?"Right":control.throttle>0?"Climb":control.throttle<0?"Descend":"Neutral"}</small>
      </section>}
      {connected && <p className="mobile-connect-help">Keep this page open, allow location access and keep the phone online. Start motors, spool up, then raise collective throttle. This remote controls a software simulation only.</p>}
      {!connected && !error && <p className="mobile-connect-help">This one-time pairing code expires shortly and can only be used once.</p>}
    </div>
  </main>;
}


export function MobileConnectPage(){
  const [flightMode]=useState(()=>new URLSearchParams(location.hash.slice(1)).get("mode")==="flight"||new URLSearchParams(location.search).get("mode")==="flight");
  return flightMode?<PhoneTransmitter/>:<FieldConnectPage/>;
}
