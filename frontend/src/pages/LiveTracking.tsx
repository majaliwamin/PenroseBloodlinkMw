import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { clockTime, dateTime, statusLabel, timeAgo } from '../lib/format';
import { Icon } from '../components/Icons';
import { MapView, type MapRoute } from '../components/MapView';
import { Banner, Card, ErrorState, Loading, StatusPill } from '../components/ui';
import { useState } from 'react';
import { Toast } from '../components/ui';

interface TrackAircraft {
  id: string; code: string; name: string; model: string; status: string; battery_pct: number; firmware: string; adapter: string;
  adapter_info: { manufacturer: string; model: string; firmware: string; source: string; simulated: boolean };
  telemetry: { lat: number; lng: number; altitude_m: number; speed_kmh: number; heading_deg: number; battery_pct: number; at: string; source: string; simulated: boolean };
  payload_security: { payload_serial: string; locked: boolean; sealed: boolean; simulated: boolean };
  payload_serial: string; last_seen: string;
  mission: { id: string; ref: string; status: string; priority: string; progress: number; eta_min: number; distance_km: number; origin: string; destination: string } | null;
  route: MapRoute | null;
  compartments: { id: string; code: string; label: string; product: string; sensor_id: string; current_temp_c: number | null; min_c: number; max_c: number; sensor_connected: boolean; status: string }[];
}
interface TrackingResponse {
  aircraft: TrackAircraft[]; active_route: MapRoute | null; active_mission: TrackAircraft['mission']; generated_at: string;
  flight_ops_enabled: boolean; adapters: Record<string, string[]>; disclaimer: string;
}

const AIRCRAFT_TONE: Record<string, string> = { IN_FLIGHT: 'ok', CHARGING: 'warn', STANDBY: 'info', MAINTENANCE: 'crit' };

export function LiveTrackingPage() {
  const { data, loading, error, reload } = useApi<TrackingResponse>('/tracking/overview');
  const { user } = useAuth();
  const canSim = hasRole(user, ['aviation_operator', 'admin']);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Loading label="Loading tracking overview…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const active = data.aircraft.find((a) => a.mission?.status === 'IN_FLIGHT') ?? null;

  const setBattery = async (code: string, pct: number) => {
    setBusy(true);
    try {
      await apiPost('/demo/simulate/battery', { aircraft_id: code, battery_pct: pct });
      setToast({ msg: `DEMO: ${code} battery set to ${pct}%.`, tone: 'ok' });
      reload();
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <Banner tone="demo">{data.disclaimer} Adapters: {Object.entries(data.adapters).map(([k, v]) => `${k}=${v.join('/')}`).join(' · ')}</Banner>

      <div className="tracking-grid">
        <Card title={<><span className="dot-green inline" /> Live map <span className="tag-demo">DEMO</span></>} noPad className="tracking-map-card">
          <div className="tracking-map-body">
            <MapView
              route={data.active_route}
              aircraftName={active?.name}
              aircraftCode={active?.code}
              status={active?.mission?.status}
              etaMin={active?.mission?.eta_min}
              distanceKm={active?.mission?.distance_km}
            />
          </div>
          <div className="map-foot">
            <span>Last DEMO telemetry update: {dateTime(data.generated_at)}</span>
            {active?.mission && <span>Mission <strong className="mono">{active.mission.ref}</strong> · {active.mission.origin} → {active.mission.destination}</span>}
          </div>
        </Card>

        <div className="tracking-side">
          {data.aircraft.map((a) => (
            <Card key={a.id} title={<>{a.name} <StatusPill status={statusLabel(a.status)} tone={AIRCRAFT_TONE[a.status] ?? 'neutral'} /></>} className="fleet-card">
              <div className="tele-grid">
                <div className="tele"><span>Battery</span><strong>{a.telemetry.battery_pct}%</strong></div>
                <div className="tele"><span>Altitude</span><strong>{a.telemetry.altitude_m} m</strong></div>
                <div className="tele"><span>Speed</span><strong>{a.telemetry.speed_kmh} km/h</strong></div>
                <div className="tele"><span>Heading</span><strong>{a.telemetry.heading_deg}°</strong></div>
                <div className="tele"><span>Position (demo)</span><strong>{a.telemetry.lat.toFixed(4)}, {a.telemetry.lng.toFixed(4)}</strong></div>
                <div className="tele"><span>Last seen</span><strong title={dateTime(a.last_seen)}>{timeAgo(a.last_seen) || clockTime(a.last_seen)}</strong></div>
              </div>
              <div className="sub-text">
                Adapter: <strong>{a.adapter}</strong> ({a.adapter_info.manufacturer} · {a.adapter_info.model} · fw {a.adapter_info.firmware}, simulated) · Payload{' '}
                {a.payload_serial}: {a.payload_security.locked ? 'locked and sealed' : 'open at base'} (demo)
              </div>
              {a.mission ? (
                <div className="mission-line">
                  <Icon name="route" size={16} />
                  <span><strong className="mono">{a.mission.ref}</strong> {a.mission.origin} → {a.mission.destination}</span>
                  <span className="sub-text">ETA {a.mission.eta_min} min · {Math.round(a.mission.progress * 100)}%</span>
                </div>
              ) : (
                <div className="mission-line muted"><Icon name="info" size={16} /> No active mission.</div>
              )}
              <div className="cold-mini-row">
                {a.compartments.map((c) => (
                  <div key={c.id} className={`cold-mini${c.status === 'NORMAL' ? '' : ' bad'}`}>
                    <span>{c.code} · {c.product === 'PRBC' ? 'RBC' : 'Platelets'}</span>
                    <strong>{c.sensor_connected && c.current_temp_c !== null ? `${c.current_temp_c.toFixed(1)} °C` : '— sensor fault'}</strong>
                    <em>{c.sensor_id}</em>
                  </div>
                ))}
              </div>
              {canSim && (
                <div className="btn-row">
                  <button className="btn btn-sm" disabled={busy} onClick={() => setBattery(a.code, 20)}>DEMO: battery 20%</button>
                  <button className="btn btn-sm" disabled={busy} onClick={() => setBattery(a.code, 85)}>DEMO: battery 85%</button>
                </div>
              )}
            </Card>
          ))}
        </div>
      </div>
      {!data.flight_ops_enabled && (
        <p className="page-note"><Icon name="lock" size={14} /> Real flight commands are disabled. The tracking page is supervisory and shows DEMO telemetry only.</p>
      )}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
