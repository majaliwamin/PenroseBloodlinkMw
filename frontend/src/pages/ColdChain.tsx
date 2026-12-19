import { useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, apiPatch, errorMessage } from '../lib/api';
import { dateTime, statusLabel, mm } from '../lib/format';
import { Icon } from '../components/Icons';
import { LineChart } from '../components/LineChart';
import { Banner, Card, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';

interface Compartment {
  id: string; aircraft_id: string; aircraft_code: string; aircraft_status: string; code: string; label: string; product: string;
  sensor_id: string; sensor_model: string; min_c: number; max_c: number; target_c: number; current_temp_c: number | null;
  sensor_connected: boolean; last_reading_at: string; agitation: boolean; note: string; status: string; within_range: boolean;
  sensor_manufacturer?: string; sensor_serial?: string; sensor_firmware?: string; calibration_status?: string;
  calibration_certificate?: string; calibrated_at?: string; calibration_due_at?: string; power_status?: string; agitation_status?: string;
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
  const [evidenceFor, setEvidenceFor] = useState<Compartment | null>(null);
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
                    {canSim && <button className="btn btn-sm" onClick={() => setEvidenceFor(c)}>Sensor &amp; calibration evidence</button>}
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
      {evidenceFor && <CompartmentEvidenceModal compartment={evidenceFor} onClose={() => setEvidenceFor(null)} onDone={(msg) => { setEvidenceFor(null); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
      {void mm}
    </div>
  );
}



function CompartmentEvidenceModal({ compartment, onClose, onDone }: {
  compartment: Compartment; onClose: () => void; onDone: (message: string) => void;
}) {
  const [manufacturer, setManufacturer] = useState(compartment.sensor_manufacturer ?? '');
  const [serial, setSerial] = useState(compartment.sensor_serial ?? '');
  const [firmware, setFirmware] = useState(compartment.sensor_firmware ?? '');
  const [calibration, setCalibration] = useState(compartment.calibration_status ?? 'NOT_VERIFIED');
  const [certificate, setCertificate] = useState(compartment.calibration_certificate ?? '');
  const [calibratedAt, setCalibratedAt] = useState(compartment.calibrated_at ?? '');
  const [dueAt, setDueAt] = useState(compartment.calibration_due_at ?? '');
  const [power, setPower] = useState(compartment.power_status ?? 'NOT_VERIFIED');
  const [agitation, setAgitation] = useState(compartment.agitation_status ?? (compartment.product === 'PLATELETS' ? 'NOT_VERIFIED' : 'NOT_APPLICABLE'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiPatch('/cold-chain/' + compartment.id + '/evidence', {
        sensor_manufacturer: manufacturer, sensor_serial: serial, sensor_firmware: firmware,
        calibration_status: calibration, calibration_certificate: certificate,
        calibrated_at: calibratedAt, calibration_due_at: dueAt,
        power_status: power, agitation_status: agitation,
      });
      onDone('Compartment evidence saved. Physical sensor, calibration and actuator performance still require independent verification.');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={'Sensor evidence — ' + compartment.aircraft_code + ' / ' + compartment.code} onClose={onClose} wide>
      <form className="form-grid two" onSubmit={submit}>
        <Field label="Sensor manufacturer"><input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} /></Field>
        <Field label="Sensor serial number"><input value={serial} onChange={(e) => setSerial(e.target.value)} /></Field>
        <Field label="Sensor firmware"><input value={firmware} onChange={(e) => setFirmware(e.target.value)} /></Field>
        <Field label="Calibration status"><select value={calibration} onChange={(e) => setCalibration(e.target.value)}><option value="NOT_VERIFIED">Not verified</option><option value="VALID">Valid</option><option value="EXPIRED">Expired</option><option value="FAILED">Failed</option></select></Field>
        <Field label="Calibration certificate reference"><input value={certificate} onChange={(e) => setCertificate(e.target.value)} /></Field>
        <Field label="Calibrated at (ISO-8601)"><input value={calibratedAt} onChange={(e) => setCalibratedAt(e.target.value)} placeholder="2026-12-01T10:00:00Z" /></Field>
        <Field label="Calibration due (ISO-8601)"><input value={dueAt} onChange={(e) => setDueAt(e.target.value)} placeholder="2027-12-01T10:00:00Z" /></Field>
        <Field label="Compartment power status"><select value={power} onChange={(e) => setPower(e.target.value)}><option value="NOT_VERIFIED">Not verified</option><option value="OPERATIONAL">Operational</option><option value="FAULT">Fault</option></select></Field>
        <Field label="Agitation status"><select value={agitation} onChange={(e) => setAgitation(e.target.value)}><option value="NOT_VERIFIED">Not verified</option><option value="OPERATIONAL">Operational</option><option value="FAULT">Fault</option><option value="NOT_APPLICABLE">Not applicable</option></select></Field>
        <p className="hint span-2">Only enter values supported by calibration certificates and witnessed hardware tests. This form records evidence metadata; it does not calibrate or test a physical device.</p>
        {error && <div className="form-error span-2"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions span-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save sensor evidence'}</button>
        </div>
      </form>
    </Modal>
  );
}
