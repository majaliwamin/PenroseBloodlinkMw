import { useEffect, useRef, useState } from 'react';
import './MobileSimulator.css';
import {restoreDesktop,rememberDesktop} from '../lib/mobilePairing';
import { api, ApiError, apiPost } from '../lib/api';

type Fix = {
  latitude: number; longitude: number; altitude: number | null;
  accuracy: number; altitudeAccuracy: number | null; speed: number | null;
  heading: number | null; timestamp: number;
};
type Sample = Fix & { pressureAltitude: number | null; headingDevice: number | null; pitch: number | null; roll: number | null; };
type SensorWindow = Window & { PressureSensor?: new (options?: { frequency?: number }) => EventTarget & { pressure: number | null; start(): void; stop(): void; addEventListener(type: string, listener: EventListener): void } };

const fmt = (n: number | null | undefined, digits = 6) => n == null || !Number.isFinite(n) ? '—' : n.toFixed(digits);
const metres = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(1)} m`;
const elevationCache = new Map<string, number>();
const coordinateKey = (latitude: number, longitude: number) => latitude.toFixed(4) + ',' + longitude.toFixed(4);
const csvCell = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;


type TrackPoint = { latitude: number; longitude: number; altitude: number | null; timestamp: number };
const haversine = (a: TrackPoint, b: TrackPoint) => {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(b.latitude-a.latitude), dLon = rad(b.longitude-a.longitude);
  const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dLon/2)**2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1-h));
};
const mapGeometry = (points: TrackPoint[], zoom = 15) => {
  const size=256, world=size*2**zoom, centerLat=points.reduce((n,p)=>n+p.latitude,0)/points.length, centerLon=points.reduce((n,p)=>n+p.longitude,0)/points.length;
  const project=(lat:number,lon:number)=>({x:(lon+180)/360*world,y:(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*world});
  const center=project(centerLat,centerLon), left=Math.floor(center.x/size)-1, top=Math.floor(center.y/size)-1;
  const xy=points.map(p=>{const q=project(p.latitude,p.longitude);return {x:q.x-left*size,y:q.y-top*size};});
  return {tiles:Array.from({length:9},(_,i)=>({x:(i%3)*size,y:Math.floor(i/3)*size,z:zoom,tx:left+i%3,ty:top+Math.floor(i/3)})),xy};
};

type PairSession = { pair_id: string; expires_in_seconds: number; connect_url: string; qr_svg_data: string };
type PairStatus = { connected: boolean; device_label: string | null; latest: Record<string, number | string | null> | null; sample_count: number; samples: Array<Record<string, number | string | null>> };

export function MobileSimulatorPage() {
  const [fix, setFix] = useState<Fix | null>(null);
  const [gpsStatus, setGpsStatus] = useState('Waiting for permission');
  const [orientation, setOrientation] = useState<{ alpha: number | null; beta: number | null; gamma: number | null }>({ alpha: null, beta: null, gamma: null });
  const [motion, setMotion] = useState<{ x: number | null; y: number | null; z: number | null }>({ x: null, y: null, z: null });
  const [pressure, setPressure] = useState<number | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const [pair, setPair] = useState<PairSession | null>(()=>restoreDesktop('field'));
  const [pairStatus, setPairStatus] = useState<PairStatus | null>(null);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState('');
  const [groundElevations, setGroundElevations] = useState<Record<string, number>>({});
  const pairedPoints: TrackPoint[] = (pairStatus?.samples || []).map(p => ({
    latitude:Number(p.latitude), longitude:Number(p.longitude),
    altitude:p.altitude_m == null ? null : Number(p.altitude_m),
    timestamp:Number(p.captured_at_ms || p.received_at_ms || 0),
  })).filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
  const localPoints: TrackPoint[] = samples.map(p=>({latitude:p.latitude,longitude:p.longitude,altitude:p.altitude,timestamp:p.timestamp}));
  const routePoints = pairedPoints.length ? pairedPoints : (localPoints.length ? localPoints : (fix ? [{latitude:fix.latitude,longitude:fix.longitude,altitude:fix.altitude,timestamp:fix.timestamp}] : []));
  const map = routePoints.length ? mapGeometry(routePoints) : null;
  const routeCoordinateKey = routePoints.map(p=>coordinateKey(p.latitude,p.longitude)).join("|");
  useEffect(() => {
    const missing = [...new Map(routePoints.map(p => [coordinateKey(p.latitude,p.longitude), p])).entries()]
      .filter(([key]) => !elevationCache.has(key));
    const loadElevations = async () => {
      for (let i=0; i<missing.length; i+=100) {
        const batch = missing.slice(i,i+100);
        if (!batch.length) continue;
        try {
          const url = new URL("https://api.open-meteo.com/v1/elevation");
          url.searchParams.set("latitude", batch.map(([,p])=>p.latitude).join(","));
          url.searchParams.set("longitude", batch.map(([,p])=>p.longitude).join(","));
          const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
          if (!response.ok) throw new Error("Terrain elevation service returned HTTP " + response.status);
          const data = await response.json() as { elevation?: number[]; error?: boolean; reason?: string };
          if (!Array.isArray(data.elevation)) throw new Error(data.reason || "Terrain elevation response was incomplete");
          data.elevation.forEach((value,index) => {
            if (Number.isFinite(value) && batch[index]) elevationCache.set(batch[index][0], value);
          });
          // Publish each batch immediately. A moving GPS route must not cancel
          // the state update for earlier terrain lookups.
          setGroundElevations(previous => ({...previous, ...Object.fromEntries(elevationCache.entries())}));
        } catch (e) {
          console.warn("Penrose terrain elevation lookup failed:", e);
        }
      }
      setGroundElevations(previous => ({...previous, ...Object.fromEntries(elevationCache.entries())}));
    };
    void loadElevations();
  }, [routeCoordinateKey]);
  const distances = routePoints.map((p,i)=>i===0?0:haversine(routePoints[i-1],p));
  const cumulative = distances.reduce<number[]>((a,d)=>[...a,(a[a.length-1]||0)+d],[]);
  const startTime = routePoints.length ? routePoints[0].timestamp : 0;
  const elapsedMinutes = routePoints.map(p=>Math.max(0,(p.timestamp-startTime)/60000));
  const timedAltitudePoints = routePoints.map((p,i)=>{
    const ground = groundElevations[coordinateKey(p.latitude,p.longitude)];
    return {minutes:elapsedMinutes[i], altitude:p.altitude == null || ground == null ? null : Math.max(0,p.altitude-ground)};
  }).filter(p=>p.altitude!=null&&Number.isFinite(p.altitude));
  const altMin = timedAltitudePoints.length ? Math.min(...timedAltitudePoints.map(p=>p.altitude as number)) : 0;
  const altMax = timedAltitudePoints.length ? Math.max(...timedAltitudePoints.map(p=>p.altitude as number)) : 1;
  const timeMax = Math.max(elapsedMinutes[elapsedMinutes.length-1] || 0, 1);
  const chartX = (minutes:number) => 72+(minutes/timeMax)*650;
  const chartY = (altitude:number) => 190-((altitude-altMin)/Math.max(altMax-altMin,1))*150;
  const altitudePolyline = timedAltitudePoints.map(p=>`${chartX(p.minutes)},${chartY(p.altitude as number)}`).join(' ');
  const latestPair = pairStatus?.latest || null;
  const latestLocal = samples[samples.length-1] || fix;
  const aviation = latestPair ? {
    altitude:latestPair.altitude_m, speed:latestPair.speed_mps, heading:latestPair.gps_heading_deg,
    accuracy:latestPair.horizontal_accuracy_m, verticalAccuracy:latestPair.vertical_accuracy_m,
    pitch:latestPair.pitch_deg, roll:latestPair.roll_deg, latitude:latestPair.latitude, longitude:latestPair.longitude,
    timestamp:latestPair.captured_at_ms,
  } : latestLocal ? {
    altitude:latestLocal.altitude, speed:latestLocal.speed, heading:latestLocal.heading,
    accuracy:latestLocal.accuracy, verticalAccuracy:latestLocal.altitudeAccuracy,
    pitch:'pitch' in latestLocal ? latestLocal.pitch : orientation.beta,
    roll:'roll' in latestLocal ? latestLocal.roll : orientation.gamma,
    latitude:latestLocal.latitude, longitude:latestLocal.longitude, timestamp:latestLocal.timestamp,
  } : null;
  const latestGroundElevation = routePoints.length ? groundElevations[coordinateKey(routePoints[routePoints.length-1].latitude,routePoints[routePoints.length-1].longitude)] : undefined;
  const latestHeightAgl = aviation?.altitude == null || latestGroundElevation == null ? null : Math.max(0, Number(aviation.altitude)-latestGroundElevation);
  const verticalRate = timedAltitudePoints.length>1 ? ((timedAltitudePoints[timedAltitudePoints.length-1].altitude as number)-(timedAltitudePoints[0].altitude as number))/Math.max((timedAltitudePoints[timedAltitudePoints.length-1].minutes-timedAltitudePoints[0].minutes)*60,1) : null;

  const watchId = useRef<number | null>(null);
  const recordingRef = useRef(false);
  const sensorRef = useRef<{ stop(): void } | null>(null);

  useEffect(() => {
    const onOrientation = (e: DeviceOrientationEvent) => setOrientation({ alpha: e.alpha, beta: e.beta, gamma: e.gamma });
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      setMotion({ x: a?.x ?? null, y: a?.y ?? null, z: a?.z ?? null });
    };
    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('devicemotion', onMotion);
    const w = window as SensorWindow;
    if (w.PressureSensor) {
      try {
        const sensor = new w.PressureSensor({ frequency: 1 });
        sensor.addEventListener('reading', (() => {
          const p = (sensor as unknown as { pressure: number | null }).pressure;
          if (p != null && Number.isFinite(p)) setPressure(p);
        }) as EventListener);
        sensor.addEventListener('error', (() => setError('Barometer sensor could not be started on this device.')) as EventListener);
        sensor.start();
        sensorRef.current = sensor;
      } catch { /* Pressure sensor is optional and not exposed by most browsers. */ }
    }
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
      sensorRef.current?.stop();
    };
  }, []);

  useEffect(() => { recordingRef.current = recording; }, [recording]);

  useEffect(() => {
    if (!pair?.pair_id) return;
    let active=true,timer:number|undefined,controller:AbortController|undefined;
    const poll=async()=>{
      controller=new AbortController();const timeout=window.setTimeout(()=>controller?.abort(),8000);
      try{
        const result=await api<PairStatus>('/mobile-pairing/'+pair.pair_id,{signal:controller.signal});
        if(active){setPairStatus(result);setPairError('');}
      }catch(e){if(active){
        if(e instanceof ApiError&&e.status===404){rememberDesktop('field',null);setPair(null);setPairStatus(null);setPairError('Pairing expired or was revoked. Generate a new QR code.');active=false;}
        else setPairError('Telemetry temporarily delayed. Retrying existing pairing.');
      }}finally{clearTimeout(timeout);if(active)timer=window.setTimeout(poll,2000);}
    };
    void poll();return()=>{active=false;clearTimeout(timer);controller?.abort();};
  }, [pair?.pair_id]);

  const createPhonePairing = async () => {
    setPairBusy(true); setPairError(''); setPairStatus(null);
    try {
      if(pair)await api('/mobile-pairing/'+pair.pair_id,{method:'DELETE'});
      const result = await apiPost<PairSession>('/mobile-pairing/create');
      rememberDesktop('field',result);
      setPair(result);
    } catch (e) { setPairError(e instanceof Error ? e.message : 'Could not create QR pairing.'); }
    finally { setPairBusy(false); }
  };

  const revokePhonePairing = async () => {
    if (!pair) return;
    try { await api('/mobile-pairing/' + pair.pair_id, { method: 'DELETE' }); }
    finally { rememberDesktop('field',null);setPair(null); setPairStatus(null); }
  };

  const startSensors = async () => {
    setError('');
    if (!('geolocation' in navigator)) { setGpsStatus('Geolocation unavailable'); setError('This browser does not expose GPS location.'); return; }
    try {
      const D = DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
      if (typeof D.requestPermission === 'function') {
        const permission = await D.requestPermission();
        if (permission !== 'granted') setError('Motion/orientation permission was not granted. GPS can still operate.');
      }
    } catch { setError('Motion/orientation permission was not granted. GPS can still operate.'); }
    setGpsStatus('Acquiring GPS fix…');
    watchId.current = navigator.geolocation.watchPosition((position) => {
      const c = position.coords;
      const next: Fix = {
        latitude: c.latitude, longitude: c.longitude, altitude: c.altitude,
        accuracy: c.accuracy, altitudeAccuracy: c.altitudeAccuracy,
        speed: c.speed, heading: c.heading, timestamp: position.timestamp,
      };
      setFix(next);
      setGpsStatus(c.accuracy <= 15 ? 'GPS fix · good accuracy' : 'GPS fix · accuracy needs attention');
      if (recordingRef.current) setSamples((old) => [...old, {
        ...next, pressureAltitude: null, headingDevice: orientation.alpha, pitch: orientation.beta, roll: orientation.gamma,
      }]);
    }, (e) => { setGpsStatus('GPS unavailable'); setError(e.message); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  };

  const stopSensors = () => {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setGpsStatus('Stopped');
    setRecording(false);
  };

  const exportCsv = () => {
    const header = ['timestamp_iso','latitude_deg','longitude_deg','ground_elevation_m','height_agl_m','gps_altitude_amsl_m','horizontal_accuracy_m','vertical_accuracy_m','speed_mps','gps_heading_deg','device_heading_deg','pitch_deg','roll_deg'];
    const rows = samples.map(s => { const ground=groundElevations[coordinateKey(s.latitude,s.longitude)]; return [new Date(s.timestamp).toISOString(),s.latitude,s.longitude,ground,ground == null || s.altitude == null ? null : Math.max(0,s.altitude-ground),s.altitude,s.accuracy,s.altitudeAccuracy,s.speed,s.heading,s.headingDevice,s.pitch,s.roll].map(csvCell).join(','); });
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'penrose-mobile-field-log.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const startRecording = () => { setSamples([]); setRecording(true); };
  const stopRecording = () => setRecording(false);
  const openMap = () => { if (fix) window.open(`https://www.google.com/maps?q=${fix.latitude},${fix.longitude}`, '_blank', 'noopener,noreferrer'); };

  return <div className="page mobile-sim-page">
    <div className="page-heading"><div><h2>Mobile Field Simulator</h2><p>Use this phone as a portable GPS, altitude and movement sensor source for field testing.</p></div><span className="sim-chip">PHONE SENSOR MODE</span></div>
    <div className="sim-notice"><strong>Experimental ground-relative measurements</strong><span>Displayed height is GPS altitude minus terrain elevation from a 90 m digital elevation model. Terrain height is approximate and may not represent the exact surface, building, canopy or obstacle beneath the phone. These readings are not aircraft navigation or flight-clearance instruments.</span></div>
    <section className="sim-toolbar">
      <div><span className={watchId.current != null ? 'sim-live-dot active' : 'sim-live-dot'} /> <strong>{gpsStatus}</strong><small>Keep this page open and the screen awake while collecting data.</small></div>
      <div className="sim-actions"><button className="btn btn-primary" onClick={startSensors} disabled={watchId.current != null}>Connect phone sensors</button><button className="btn" onClick={stopSensors} disabled={watchId.current == null}>Disconnect</button></div>
    </section>
    {error && <div className="sim-error" role="alert">{error}</div>}
    <section className="sim-panel sim-pair-panel">
      <div className="sim-log-head"><div><h3>Connect a second phone to this dashboard</h3><p>Generate a short-lived QR code, scan it using the Android phone, then carry the phone while this dashboard receives its measurements.</p></div><span className={pairStatus?.connected ? 'sim-pair-state connected' : 'sim-pair-state'}>{pairStatus?.connected ? 'PHONE CONNECTED' : 'NOT PAIRED'}</span></div>
      <div className="sim-pair-body">
        <div className="sim-pair-qr">{pair?.qr_svg_data&&!pairStatus?.connected ? <img src={pair.qr_svg_data} alt="One-time phone pairing QR code" /> : <div className="sim-pair-placeholder">QR code appears here</div>}</div>
        <div className="sim-pair-info">
          <div className="sim-actions"><button className="btn btn-primary" onClick={createPhonePairing} disabled={pairBusy}>{pairBusy ? 'Generating…' : 'Generate phone QR code'}</button><button className="btn" onClick={revokePhonePairing} disabled={!pair}>Revoke connection</button></div>
          {pair && <p className="sim-pair-hint">The QR code is single-use and valid for 3 minutes. The connected phone pairing renews while active and expires after 8 hours of inactivity or when revoked.</p>}
          {pairStatus?.connected && <div className="sim-pair-readings"><strong>{pairStatus.device_label || 'Mobile device'} · {pairStatus.sample_count} received samples</strong>{pairStatus.latest && <span>GPS {Number(pairStatus.latest.latitude).toFixed(6)}, {Number(pairStatus.latest.longitude).toFixed(6)} · Height AGL {latestHeightAgl == null ? 'calculating terrain…' : latestHeightAgl.toFixed(1) + ' m'}</span>}</div>}
          {pairError && <p className="sim-error">{pairError}</p>}
          <p className="sim-pair-hint">The phone must open the QR link over the same reachable application origin. For GPS permission, use the deployed HTTPS app or a properly configured HTTPS development address. Pairing only transfers sensor estimates; it cannot issue aircraft commands.</p>
        </div>
      </div>
    </section>

    <div className="sim-metrics">
      <article className="sim-metric"><span>Latitude</span><strong>{fmt(fix?.latitude)}</strong><small>Decimal degrees · GPS</small></article>
      <article className="sim-metric"><span>Longitude</span><strong>{fmt(fix?.longitude)}</strong><small>Decimal degrees · GPS</small></article>
      <article className="sim-metric"><span>Height above ground (AGL)</span><strong>{metres(fix?.altitude == null || groundElevations[coordinateKey(fix.latitude,fix.longitude)] == null ? null : Math.max(0,fix.altitude-groundElevations[coordinateKey(fix.latitude,fix.longitude)]))}</strong><small>GPS altitude minus terrain elevation</small></article>
      <article className="sim-metric"><span>Horizontal accuracy</span><strong>{metres(fix?.accuracy)}</strong><small>Estimated GPS uncertainty</small></article>
      <article className="sim-metric"><span>Vertical accuracy</span><strong>{metres(fix?.altitudeAccuracy)}</strong><small>May not be provided</small></article>
      <article className="sim-metric"><span>Ground speed</span><strong>{fix?.speed == null ? '—' : `${(fix.speed * 3.6).toFixed(1)} km/h`}</strong><small>GPS-derived</small></article>
    </div>

    <section className="sim-panel sim-route-panel">
      <div className="sim-log-head"><div><h3>Live field map</h3><p>{pairedPoints.length ? 'Showing measurements received from the paired phone.' : 'Showing this phone’s recorded journey or current GPS position.'}</p></div><span>{routePoints.length} GPS points</span></div>
      {map && <div className="sim-map-frame"><svg viewBox="0 0 768 512" role="img" aria-label="OpenStreetMap route plot">
        {map.tiles.map(t=><image key={t.tx+'-'+t.ty} href={`https://tile.openstreetmap.org/${t.z}/${t.tx}/${t.ty}.png`} x={t.x} y={t.y} width="256" height="256"/>)}
        {map.xy.length>1 && <polyline points={map.xy.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="#e34b42" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>}
        {map.xy.length>0 && <><circle cx={map.xy[0].x} cy={map.xy[0].y} r="8" fill="#16875d" stroke="white" strokeWidth="3"/><circle cx={map.xy[map.xy.length-1].x} cy={map.xy[map.xy.length-1].y} r="9" fill="#e34b42" stroke="white" strokeWidth="3"/></>}
      </svg></div>}
      {!map && <div className="sim-map-empty">Waiting for GPS points. Connect the phone sensors or pair a second phone.</div>}
      <p className="sim-map-attribution">© OpenStreetMap contributors · Map tiles require an internet connection. Route is a visual record only, not a navigation instruction.</p>
    </section>
    <section className="sim-panel sim-altitude-panel">
      <div className="sim-log-head"><div><h3>Flight / elevation recording</h3><p>Elapsed time in minutes on the X-axis and terrain-corrected height above ground level (AGL) in metres on the Y-axis.</p></div><span>{timedAltitudePoints.length} altitude fixes</span></div>
      {timedAltitudePoints.length>0 ? <><svg viewBox="0 0 760 230" role="img" aria-label="Height above ground in metres against elapsed time in minutes" className="sim-altitude-chart">
        {[0,1,2,3].map(i=><g key={i}><line x1="72" x2="722" y1={40+i*50} y2={40+i*50} stroke="currentColor" opacity=".16"/><text x="62" y={44+i*50} textAnchor="end">{(altMax-(altMax-altMin)*i/3).toFixed(0)}</text></g>)}
        {[0,1,2,3,4].map(i=><g key={i}><line x1={72+i*162.5} x2={72+i*162.5} y1="40" y2="190" stroke="currentColor" opacity=".08"/><text x={72+i*162.5} y="211" textAnchor="middle">{(timeMax*i/4).toFixed(1)}</text></g>)}
        {altitudePolyline && <polyline points={altitudePolyline} fill="none" stroke="#277db8" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>}
        {timedAltitudePoints.map((p,i)=><circle key={i} cx={chartX(p.minutes)} cy={chartY(p.altitude as number)} r="3.5" fill="#277db8"/>)}
        <text x="397" y="228" textAnchor="middle">Elapsed time (minutes)</text>
        <text x="12" y="16">Height AGL (m)</text>
      </svg><div className="sim-altitude-summary"><span>Minimum height AGL <b>{metres(altMin)}</b></span><span>Maximum height AGL <b>{metres(altMax)}</b></span><span>Height change <b>{metres((timedAltitudePoints[timedAltitudePoints.length-1].altitude as number)-(timedAltitudePoints[0].altitude as number))}</b></span><span>Distance travelled <b>{(cumulative[cumulative.length-1]||0).toFixed(0)} m</b></span></div></> : <div className="sim-map-empty">No GPS altitude values are available yet. Connect or pair a phone and start recording.</div>}
      <div className="sim-aviation-grid">
        <div><span>Ground speed</span><b>{aviation?.speed == null ? '—' : `${(Number(aviation.speed)*3.6).toFixed(1)} km/h`}</b></div>
        <div><span>GPS heading / track</span><b>{aviation?.heading == null ? '—' : `${Number(aviation.heading).toFixed(1)}°`}</b></div>
        <div><span>Height above ground</span><b>{metres(latestHeightAgl)}</b></div>
        <div><span>Ground terrain elevation</span><b>{metres(latestGroundElevation)}</b></div>
        <div><span>Vertical rate (AGL)</span><b>{verticalRate == null ? '—' : `${verticalRate.toFixed(2)} m/s`}</b></div>
        <div><span>Horizontal accuracy</span><b>{metres(aviation?.accuracy == null ? null : Number(aviation.accuracy))}</b></div>
        <div><span>Vertical accuracy</span><b>{metres(aviation?.verticalAccuracy == null ? null : Number(aviation.verticalAccuracy))}</b></div>
        <div><span>Pitch / roll</span><b>{aviation?.pitch == null || aviation?.roll == null ? '—' : `${Number(aviation.pitch).toFixed(1)}° / ${Number(aviation.roll).toFixed(1)}°`}</b></div>
        <div><span>Latitude / longitude</span><b>{aviation ? `${Number(aviation.latitude).toFixed(5)}, ${Number(aviation.longitude).toFixed(5)}` : '—'}</b></div>
        <div><span>Recorded time</span><b>{aviation?.timestamp == null ? '—' : new Date(Number(aviation.timestamp)).toLocaleTimeString()}</b></div>
      </div>
      <p>Additional field telemetry is observational only. GPS-derived height, speed and vertical rate can be noisy; this is not certified aircraft instrumentation or a flight-clearance system.</p>
    </section>
    <div className="sim-columns">
      <section className="sim-panel"><h3>Phone orientation</h3><div className="sim-readings"><div><span>Heading / azimuth</span><b>{orientation.alpha == null ? '—' : `${orientation.alpha.toFixed(1)}°`}</b></div><div><span>Pitch</span><b>{orientation.beta == null ? '—' : `${orientation.beta.toFixed(1)}°`}</b></div><div><span>Roll</span><b>{orientation.gamma == null ? '—' : `${orientation.gamma.toFixed(1)}°`}</b></div></div><p>Orientation is relative to the phone and can be affected by magnetic interference and device/browser support.</p></section>
      <section className="sim-panel"><h3>Motion and pressure sensors</h3><div className="sim-readings"><div><span>Acceleration X</span><b>{fmt(motion.x,2)} m/s²</b></div><div><span>Acceleration Y</span><b>{fmt(motion.y,2)} m/s²</b></div><div><span>Acceleration Z</span><b>{fmt(motion.z,2)} m/s²</b></div><div><span>Ambient pressure</span><b>{pressure == null ? 'Not exposed' : `${pressure.toFixed(2)} kPa`}</b></div></div><p>Barometric altitude will be enabled only where the browser exposes a pressure sensor. Pressure alone needs a reference pressure to estimate altitude.</p></section>
    </div>
    <section className="sim-panel sim-log"><div className="sim-log-head"><div><h3>Field journey recorder</h3><p>Capture a timestamped route as you walk or travel with the phone.</p></div><span>{samples.length} points</span></div><div className="sim-actions"><button className="btn btn-primary" onClick={startRecording} disabled={!fix || recording}>Start recording</button><button className="btn" onClick={stopRecording} disabled={!recording}>Stop recording</button><button className="btn" onClick={exportCsv} disabled={!samples.length}>Export CSV</button><button className="btn" onClick={openMap} disabled={!fix}>Open current position in Maps</button></div>{recording && <p className="sim-recording">● Recording location samples…</p>}{samples.length > 0 && <div className="sim-table-wrap"><table className="sim-table"><thead><tr><th>Time</th><th>Latitude</th><th>Longitude</th><th>Altitude</th><th>Accuracy</th><th>Speed</th></tr></thead><tbody>{samples.slice(-8).reverse().map((s,i)=><tr key={s.timestamp+'-'+i}><td>{new Date(s.timestamp).toLocaleTimeString()}</td><td>{fmt(s.latitude)}</td><td>{fmt(s.longitude)}</td><td>{metres(groundElevations[coordinateKey(s.latitude,s.longitude)] == null || s.altitude == null ? null : Math.max(0,s.altitude-groundElevations[coordinateKey(s.latitude,s.longitude)]))}</td><td>{metres(s.accuracy)}</td><td>{s.speed == null ? '—' : `${(s.speed*3.6).toFixed(1)} km/h`}</td></tr>)}</tbody></table></div>}</section>
    <p className="sim-footnote">Data stays in this browser session unless you export it. For best results, open the app directly on the Android phone over HTTPS, allow location access, enable device location services, and disable battery optimisation for the browser during longer tests.</p>
  </div>;
}
