import { useState } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { dateTime, statusLabel, mm } from '../lib/format';
import { Icon } from '../components/Icons';
import { LineChart } from '../components/LineChart';
import { Banner, Card, ErrorState, Loading, StatusPill, Toast } from '../components/ui';

interface Compartment {
  id: string; aircraft_id: string; aircraft_code: string; aircraft_status: string; code: string; label: string; product: string;
  sensor_id: string; sensor_model: string; min_c: number; max_c: number; target_c: number; current_temp_c: number | null;
  sensor_connected: boolean; last_reading_at: string; agitation: boolean; note: string; status: string; within_range: boolean;
  readings: { id: string; at: string; temp_c: number | null; connected: boolean; source: string }[];
}
interface ColdResponse { compartments: Compartment[]; all_normal: boolean; generated_at: string; disclaimer: string }

const STATUS_TONE: Record<string, string> = { NORMAL: 'ok', EXCURSION: 'crit', SENSOR_FAULT: 'crit', NO_DATA: 'warn' };

export function ColdChainPage() {
  const { user } = useAuth();
  const canSim = hasRole(user, ['aviation_operator', 'admin']);
  const canThreshold = hasRole(user, ['blood_bank_officer', 'admin']);
  const { data, loading, error, reload } = useApi<ColdResponse>('/cold-chain');
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [minV, setMinV] = useState('');
  const [maxV, setMaxV] = useState('');

  if (loading && !data) return <Loading label="Loading cold-chain data…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const simulate = async (c: Compartment, mode: 'disconnect' | 'reconnect' | 'abnormal' | 'normal') => {
    setBusy(c.id + mode);
    try {
      const res = await apiPost<{ status: string; alert_created: boolean }>('/demo/simulate/coldchain', { compartment_id: c.id, mode });
      setToast({ msg: `DEMO ${mode} on ${c.sensor_id}: status ${statusLabel(res.status)}${res.alert_created ? ' · alert raised' : ''}.`, tone: mode === 'disconnect' || mode === 'abnormal' ? 'error' : 'ok' });
      reload();
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const saveThreshold = async (c: Compartment) => {
    setBusy(c.id + 'thr');
    try {
      await apiPost(`/cold-chain/${c.id}/thresholds`, { min_c: Number(minV), max_c: Number(maxV) });
      setToast({ msg: `${c.label} demo thresholds updated to ${minV}–${maxV} °C.`, tone: 'ok' });
      setEditing(null);
      reload();
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      <Banner tone="demo">{data.disclaimer} Each carrier has two independent compartments with their own sensor, range and history. Ranges are reference values pending transfusion medicine approval.</Banner>

      <div className="cold-grid">
        {data.compartments.map((c) => {
          const isRbc = c.product === 'PRBC';
          const color = isRbc ? '#2f6fe0' : '#8b3ddf';
          const domain: [number, number] = isRbc ? [0, Math.max(10, c.max_c)] : [c.min_c - 2, c.max_c + 2];
          const ticks = isRbc ? [Math.max(10, c.max_c), 5, 0] : [c.max_c + 2, (c.max_c + c.min_c) / 2, c.min_c - 2];
          const sensorMissing = !c.sensor_connected || c.status === 'SENSOR_FAULT';
          return (
            <Card key={c.id} className="cold-card-page">
              <div className="cold-card-head">
                <span className={`cold-ic ${isRbc ? 'cold-ic-rbc' : 'cold-ic-plt'}`}><Icon name={isRbc ? 'dropFilled' : 'sunFilled'} size={24} /></span>
                <div>
                  <div className="cold-card-title">{c.label}</div>
                  <div className="sub-text">{c.aircraft_code} · Compartment {c.code} · Sensor <span className="mono">{c.sensor_id}</span></div>
                </div>
                <StatusPill status={statusLabel(c.status)} tone={STATUS_TONE[c.status] ?? 'neutral'} />
              </div>

              <div className="cold-card-value">
                <strong>{sensorMissing || c.current_temp_c === null ? '—' : c.current_temp_c.toFixed(1)} <small>°C</small></strong>
                <span className={c.within_range ? 'ok' : 'bad'}>
                  {sensorMissing ? 'Sensor disconnected — temperature unavailable' : c.within_range ? `Within range (${c.min_c}–${c.max_c} °C)` : `Out of range (${c.min_c}–${c.max_c} °C)`}
                </span>
              </div>
              <LineChart points={c.readings} domain={domain} ticks={ticks} color={color} height={140} />

              <dl className="kv compact">
                <dt>Last reading</dt><dd>{dateTime(c.last_reading_at)}</dd>
                <dt>Target</dt><dd>{c.target_c} °C</dd>
                <dt>Agitation</dt><dd>{c.agitation ? 'Required (not verified in demo)' : 'Not required'}</dd>
                <dt>Sensor model</dt><dd>{c.sensor_model}</dd>
              </dl>
              <p className="hint">{c.note}</p>

              {canThreshold && (
                editing === c.id ? (
                  <div className="inline-form">
                    <input className="input narrow" type="number" value={minV} onChange={(e) => setMinV(e.target.value)} aria-label="Minimum °C" />
                    <span>to</span>
                    <input className="input narrow" type="number" value={maxV} onChange={(e) => setMaxV(e.target.value)} aria-label="Maximum °C" />
                    <button className="btn btn-sm btn-primary" disabled={busy !== null} onClick={() => saveThreshold(c)}>Save</button>
                    <button className="btn btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                ) : (
                  <div className="btn-row">
                    <button className="btn btn-sm" onClick={() => { setEditing(c.id); setMinV(String(c.min_c)); setMaxV(String(c.max_c)); }}>Edit demo thresholds</button>
                  </div>
                )
              )}
              {editing === c.id && <p className="hint">Threshold changes are for DEMO demonstration only. Real clinical ranges need transfusion medicine approval.</p>}

              {canSim && (
                <div className="sim-box">
                  <div className="action-title">DEMO sensor simulation <span className="tag-demo">records only · no hardware</span></div>
                  <div className="btn-row">
                    <button className="btn btn-sm btn-danger" disabled={busy !== null || !c.sensor_connected} onClick={() => simulate(c, 'disconnect')}>Disconnect sensor</button>
                    <button className="btn btn-sm" disabled={busy !== null || c.sensor_connected} onClick={() => simulate(c, 'reconnect')}>Reconnect sensor</button>
                    <button className="btn btn-sm btn-warn" disabled={busy !== null} onClick={() => simulate(c, 'abnormal')}>Inject abnormal reading</button>
                    <button className="btn btn-sm" disabled={busy !== null} onClick={() => simulate(c, 'normal')}>Restore normal reading</button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <p className="page-note"><Icon name="info" size={14} /> Readings, excursions and sensor faults are DEMO values produced by the demo adapter. A real sensor adapter posts readings to <span className="mono">/api/cold-chain/ingest</span>.</p>
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
      {void mm}
    </div>
  );
}
