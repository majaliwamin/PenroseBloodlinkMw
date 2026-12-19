import { useEffect, useRef, useState } from 'react';
import './MobileSimulator.css';
import { api, apiGet, apiPost } from '../lib/api';

type Fix = {
  latitude: number; longitude: number; altitude: number | null;
  accuracy: number; altitudeAccuracy: number | null; speed: number | null;
  heading: number | null; timestamp: number;
};
type Sample = Fix & { pressureAltitude: number | null; headingDevice: number | null; pitch: number | null; roll: number | null; };
type SensorWindow = Window & { PressureSensor?: new (options?: { frequency?: number }) => EventTarget & { pressure: number | null; start(): void; stop(): void; addEventListener(type: string, listener: EventListener): void } };

const fmt = (n: number | null | undefined, digits = 6) => n == null || !Number.isFinite(n) ? '—' : n.toFixed(digits);
const metres = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(1)} m`;
const csvCell = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;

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
  const [pair, setPair] = useState<PairSession | null>(null);
  const [pairStatus, setPairStatus] = useState<PairStatus | null>(null);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState('');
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
    let active = true;
    const poll = async () => {
      try {
        const result = await apiGet<PairStatus>('/mobile-pairing/' + pair.pair_id);
        if (active) { setPairStatus(result); setPairError(''); }
      } catch (e) {
        if (active) setPairError(e instanceof Error ? e.message : 'Unable to read paired phone status.');
      }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pair?.pair_id]);

  const createPhonePairing = async () => {
    setPairBusy(true); setPairError(''); setPairStatus(null);
    try {
      const result = await apiPost<PairSession>('/mobile-pairing/create');
      setPair(result);
    } catch (e) { setPairError(e instanceof Error ? e.message : 'Could not create QR pairing.'); }
    finally { setPairBusy(false); }
  };

  const revokePhonePairing = async () => {
    if (!pair) return;
    try { await api('/mobile-pairing/' + pair.pair_id, { method: 'DELETE' }); }
    finally { setPair(null); setPairStatus(null); }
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
    const header = ['timestamp_iso','latitude_deg','longitude_deg','gps_altitude_m','horizontal_accuracy_m','vertical_accuracy_m','speed_mps','gps_heading_deg','device_heading_deg','pitch_deg','roll_deg'];
    const rows = samples.map(s => [new Date(s.timestamp).toISOString(),s.latitude,s.longitude,s.altitude,s.accuracy,s.altitudeAccuracy,s.speed,s.heading,s.headingDevice,s.pitch,s.roll].map(csvCell).join(','));
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'penrose-mobile-field-log.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const startRecording = () => { setSamples([]); setRecording(true); };
  const stopRecording = () => setRecording(false);
  const openMap = () => { if (fix) window.open(`https://www.google.com/maps?q=${fix.latitude},${fix.longitude}`, '_blank', 'noopener,noreferrer'); };

  return <div className="page mobile-sim-page">
    <div className="page-heading"><div><h2>Mobile Field Simulator</h2><p>Use this phone as a portable GPS, altitude and movement sensor source for field testing.</p></div><span className="sim-chip">PHONE SENSOR MODE</span></div>
    <div className="sim-notice"><strong>Experimental field measurements</strong><span>GPS altitude is an estimate above mean sea level. Barometric altitude is not available on most mobile browsers. These readings are not aircraft navigation or flight-clearance instruments.</span></div>
    <section className="sim-toolbar">
      <div><span className={watchId.current != null ? 'sim-live-dot active' : 'sim-live-dot'} /> <strong>{gpsStatus}</strong><small>Keep this page open and the screen awake while collecting data.</small></div>
      <div className="sim-actions"><button className="btn btn-primary" onClick={startSensors} disabled={watchId.current != null}>Connect phone sensors</button><button className="btn" onClick={stopSensors} disabled={watchId.current == null}>Disconnect</button></div>
    </section>
    {error && <div className="sim-error" role="alert">{error}</div>}
    <section className="sim-panel sim-pair-panel">
      <div className="sim-log-head"><div><h3>Connect a second phone to this dashboard</h3><p>Generate a short-lived QR code, scan it using the Android phone, then carry the phone while this dashboard receives its measurements.</p></div><span className={pairStatus?.connected ? 'sim-pair-state connected' : 'sim-pair-state'}>{pairStatus?.connected ? 'PHONE CONNECTED' : 'NOT PAIRED'}</span></div>
      <div className="sim-pair-body">
        <div className="sim-pair-qr">{pair ? <img src={pair.qr_svg_data} alt="One-time phone pairing QR code" /> : <div className="sim-pair-placeholder">QR code appears here</div>}</div>
        <div className="sim-pair-info">
          <div className="sim-actions"><button className="btn btn-primary" onClick={createPhonePairing} disabled={pairBusy}>{pairBusy ? 'Generating…' : 'Generate phone QR code'}</button><button className="btn" onClick={revokePhonePairing} disabled={!pair}>Revoke connection</button></div>
          {pair && <p className="sim-pair-hint">Scan within {Math.ceil(pair.expires_in_seconds / 60)} minutes. The code is single-use. Phone pairing expires after 8 hours or when revoked.</p>}
          {pairStatus?.connected && <div className="sim-pair-readings"><strong>{pairStatus.device_label || 'Mobile device'} · {pairStatus.sample_count} received samples</strong>{pairStatus.latest && <span>GPS {Number(pairStatus.latest.latitude).toFixed(6)}, {Number(pairStatus.latest.longitude).toFixed(6)} · Altitude {pairStatus.latest.altitude_m == null ? '—' : Number(pairStatus.latest.altitude_m).toFixed(1) + ' m'}</span>}</div>}
          {pairError && <p className="sim-error">{pairError}</p>}
          <p className="sim-pair-hint">The phone must open the QR link over the same reachable application origin. For GPS permission, use the deployed HTTPS app or a properly configured HTTPS development address. Pairing only transfers sensor estimates; it cannot issue aircraft commands.</p>
        </div>
      </div>
    </section>

    <div className="sim-metrics">
      <article className="sim-metric"><span>Latitude</span><strong>{fmt(fix?.latitude)}</strong><small>Decimal degrees · GPS</small></article>
      <article className="sim-metric"><span>Longitude</span><strong>{fmt(fix?.longitude)}</strong><small>Decimal degrees · GPS</small></article>
      <article className="sim-metric"><span>GPS altitude</span><strong>{metres(fix?.altitude)}</strong><small>Above mean sea level, if supplied</small></article>
      <article className="sim-metric"><span>Horizontal accuracy</span><strong>{metres(fix?.accuracy)}</strong><small>Estimated GPS uncertainty</small></article>
      <article className="sim-metric"><span>Vertical accuracy</span><strong>{metres(fix?.altitudeAccuracy)}</strong><small>May not be provided</small></article>
      <article className="sim-metric"><span>Ground speed</span><strong>{fix?.speed == null ? '—' : `${(fix.speed * 3.6).toFixed(1)} km/h`}</strong><small>GPS-derived</small></article>
    </div>
    <div className="sim-columns">
      <section className="sim-panel"><h3>Phone orientation</h3><div className="sim-readings"><div><span>Heading / azimuth</span><b>{orientation.alpha == null ? '—' : `${orientation.alpha.toFixed(1)}°`}</b></div><div><span>Pitch</span><b>{orientation.beta == null ? '—' : `${orientation.beta.toFixed(1)}°`}</b></div><div><span>Roll</span><b>{orientation.gamma == null ? '—' : `${orientation.gamma.toFixed(1)}°`}</b></div></div><p>Orientation is relative to the phone and can be affected by magnetic interference and device/browser support.</p></section>
      <section className="sim-panel"><h3>Motion and pressure sensors</h3><div className="sim-readings"><div><span>Acceleration X</span><b>{fmt(motion.x,2)} m/s²</b></div><div><span>Acceleration Y</span><b>{fmt(motion.y,2)} m/s²</b></div><div><span>Acceleration Z</span><b>{fmt(motion.z,2)} m/s²</b></div><div><span>Ambient pressure</span><b>{pressure == null ? 'Not exposed' : `${pressure.toFixed(2)} kPa`}</b></div></div><p>Barometric altitude will be enabled only where the browser exposes a pressure sensor. Pressure alone needs a reference pressure to estimate altitude.</p></section>
    </div>
    <section className="sim-panel sim-log"><div className="sim-log-head"><div><h3>Field journey recorder</h3><p>Capture a timestamped route as you walk or travel with the phone.</p></div><span>{samples.length} points</span></div><div className="sim-actions"><button className="btn btn-primary" onClick={startRecording} disabled={!fix || recording}>Start recording</button><button className="btn" onClick={stopRecording} disabled={!recording}>Stop recording</button><button className="btn" onClick={exportCsv} disabled={!samples.length}>Export CSV</button><button className="btn" onClick={openMap} disabled={!fix}>Open current position in Maps</button></div>{recording && <p className="sim-recording">● Recording location samples…</p>}{samples.length > 0 && <div className="sim-table-wrap"><table className="sim-table"><thead><tr><th>Time</th><th>Latitude</th><th>Longitude</th><th>Altitude</th><th>Accuracy</th><th>Speed</th></tr></thead><tbody>{samples.slice(-8).reverse().map((s,i)=><tr key={s.timestamp+'-'+i}><td>{new Date(s.timestamp).toLocaleTimeString()}</td><td>{fmt(s.latitude)}</td><td>{fmt(s.longitude)}</td><td>{metres(s.altitude)}</td><td>{metres(s.accuracy)}</td><td>{s.speed == null ? '—' : `${(s.speed*3.6).toFixed(1)} km/h`}</td></tr>)}</tbody></table></div>}</section>
    <p className="sim-footnote">Data stays in this browser session unless you export it. For best results, open the app directly on the Android phone over HTTPS, allow location access, enable device location services, and disable battery optimisation for the browser during longer tests.</p>
  </div>;
}
