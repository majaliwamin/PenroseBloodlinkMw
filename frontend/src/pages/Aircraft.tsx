import { useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPatch, apiPost, errorMessage } from '../lib/api';
import { dateOnly, statusLabel, timeAgo } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';

interface Compartment {
  id: string; code: string; label: string; product: string; sensor_id: string; sensor_model: string; min_c: number; max_c: number;
  target_c: number; current_temp_c: number | null; sensor_connected: boolean; last_reading_at: string; agitation: boolean; note: string; status: string;
}
interface Aircraft {
  id: string; code: string; name: string; model: string; manufacturer: string; status: string; battery_pct: number; firmware: string;
  adapter: string; adapter_info: { manufacturer: string; model: string; firmware: string; source: string; simulated: boolean };
  total_flight_minutes: number; cycles: number; last_maintenance: string; next_maintenance_due: string; payload_serial: string;
  approvals: Record<string, string>; lat: number; lng: number; altitude_m: number; speed_kmh: number; last_seen: string; notes: string;
  compartments: Compartment[];
}
interface FleetResponse {
  aircraft: Aircraft[]; real_flight_enabled: boolean; real_transport_enabled: boolean;
  adapters: Record<string, string[]>; approval_note: string;
}

const STATUS_TONE: Record<string, string> = { IN_FLIGHT: 'ok', CHARGING: 'warn', STANDBY: 'info', MAINTENANCE: 'crit' };

export function AircraftPage() {
  const { user, publicDemo } = useAuth();
  const canManage = hasRole(user, ['aviation_operator', 'admin']);
  const { data, loading, error, reload } = useApi<FleetResponse>('/aircraft');
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [maintaining, setMaintaining] = useState<Aircraft | null>(null);
  const [advisoryFor, setAdvisoryFor] = useState<Aircraft | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Loading label="Loading fleet…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const tryCommand = async (a: Aircraft) => {
    setBusy(true);
    try {
      await apiPost(`/aircraft/${a.code}/command`, { command: 'ARM_MOTORS' });
      setToast({ msg: 'Unexpected: command accepted.', tone: 'error' });
    } catch (e) {
      setToast({ msg: `Command blocked: ${errorMessage(e)}`, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const setBattery = async (a: Aircraft, pct: number) => {
    setBusy(true);
    try {
      await apiPost('/demo/simulate/battery', { aircraft_id: a.code, battery_pct: pct });
      setToast({ msg: `DEMO: ${a.code} battery set to ${pct}%.`, tone: 'ok' });
      reload();
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <Banner tone="danger">{data.approval_note} <strong>No real aircraft is connected.</strong></Banner>

      <Card
        title={`Fleet (${data.aircraft.length} demo aircraft)`}
        actions={
          <>
            <button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Refresh</button>
            {canManage && <button className="btn btn-primary" onClick={() => setShowNew(true)}><Icon name="plus" size={15} /> Register aircraft</button>}
          </>
        }
      >
        <div className="fleet-grid">
          {data.aircraft.map((a) => (
            <div key={a.id} className="fleet-item">
              <div className="fleet-head">
                <span className="fleet-ic"><Icon name="plane" size={22} /></span>
                <div className="fleet-title">
                  <strong>{a.name}</strong>
                  <span>{a.model} · {a.manufacturer} · fw {a.firmware}</span>
                </div>
                <StatusPill status={statusLabel(a.status)} tone={STATUS_TONE[a.status] ?? 'neutral'} />
              </div>

              <div className="tele-grid">
                <div className="tele"><span>Battery</span><strong>{a.battery_pct}%</strong></div>
                <div className="tele"><span>Cycles</span><strong>{a.cycles}</strong></div>
                <div className="tele"><span>Flight minutes</span><strong>{a.total_flight_minutes}</strong></div>
                <div className="tele"><span>Adapter</span><strong>{a.adapter}</strong></div>
                <div className="tele"><span>Last maintenance</span><strong>{dateOnly(a.last_maintenance)}</strong></div>
                <div className="tele"><span>Next due</span><strong>{dateOnly(a.next_maintenance_due)}</strong></div>
              </div>

              <div className="approvals-row">
                {Object.entries(a.approvals).map(([k, v]) => (
                  <span key={k} className={`approval approval-${v.toLowerCase()}`}>{k}: {v}</span>
                ))}
              </div>

              <div className="carrier-title">Medical carrier <span className="mono">{a.payload_serial}</span> · enclosed, two independent compartments</div>
              <div className="comp-grid">
                {a.compartments.map((c) => (
                  <div key={c.id} className={`comp-box${c.status === 'NORMAL' ? '' : ' bad'}`}>
                    <div className="comp-head">
                      <strong>{c.code} · {c.label}</strong>
                      <StatusPill status={statusLabel(c.status)} tone={c.status === 'NORMAL' ? 'ok' : 'crit'} />
                    </div>
                    <div className="comp-temp">{c.sensor_connected && c.current_temp_c !== null ? `${c.current_temp_c.toFixed(1)} °C` : '— sensor fault'} <small>range {c.min_c}–{c.max_c} °C</small></div>
                    <div className="sub-text">Sensor <span className="mono">{c.sensor_id}</span> · {c.sensor_model}</div>
                    <div className="sub-text">Agitation: {c.agitation ? 'flagged required' : 'not required'} · reading {timeAgo(c.last_reading_at)}</div>
                  </div>
                ))}
              </div>

              <div className="sub-text">Payload security (demo): {a.status === 'IN_FLIGHT' ? 'locked and sealed' : 'open at base'} · last seen {timeAgo(a.last_seen)} · notes: {a.notes}</div>

              <div className="btn-row">
                {canManage && <button className="btn btn-sm" onClick={() => setMaintaining(a)}>Log maintenance</button>}
                {!publicDemo && <button className="btn btn-sm" onClick={() => setAdvisoryFor(a)}>Supervisor advisory</button>}
                {canManage && <button className="btn btn-sm" disabled={busy} onClick={() => tryCommand(a)}><Icon name="lock" size={13} /> Real command (blocked)</button>}
                {canManage && (
                  <>
                    <button className="btn btn-sm" disabled={busy} onClick={() => setBattery(a, 20)}>DEMO: battery 20%</button>
                    <button className="btn btn-sm" disabled={busy} onClick={() => setBattery(a, 90)}>DEMO: battery 90%</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="hint">Hardware adapters available in this release: {Object.entries(data.adapters).map(([k, v]) => `${k}: ${v.join(', ')}`).join(' · ')}. New adapters plug in through the adapter registry (see docs/HARDWARE_ADAPTERS.md).</p>
      </Card>

      {showNew && <NewAircraftModal adapters={data.adapters.aircraft} onClose={() => setShowNew(false)} onDone={(msg) => { setShowNew(false); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {maintaining && <MaintenanceModal aircraft={maintaining} onClose={() => setMaintaining(null)} onDone={(msg) => { setMaintaining(null); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {advisoryFor && <AdvisoryModal aircraft={advisoryFor} onClose={() => setAdvisoryFor(null)} onDone={(msg) => { setAdvisoryFor(null); setToast({ msg, tone: 'ok' }); }} />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

function NewAircraftModal({ adapters, onClose, onDone }: { adapters: string[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [model, setModel] = useState('MediLift X2 (demo carrier)');
  const [manufacturer, setManufacturer] = useState('Penrose demo airframe');
  const [adapter, setAdapter] = useState(adapters[0] ?? 'demo');
  const [serial, setSerial] = useState('PLD-2C-0003');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiPost<Aircraft>('/aircraft', { code, name, model, manufacturer, adapter, payload_serial: serial });
      onDone(`${res.name} registered with 2 independent compartments (DEMO).`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Register aircraft" onClose={onClose}>
      <form className="form-grid two" onSubmit={submit}>
        <Field label="Aircraft code" hint="Letters, numbers and dash, e.g. PB003"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required pattern="[A-Za-z0-9-]{2,16}" /></Field>
        <Field label="Display name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Drone #PB003" /></Field>
        <Field label="Model"><input value={model} onChange={(e) => setModel(e.target.value)} /></Field>
        <Field label="Manufacturer"><input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} /></Field>
        <Field label="Aircraft adapter" hint="Only the demo adapter exists in this release.">
          <select value={adapter} onChange={(e) => setAdapter(e.target.value)}>{adapters.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        </Field>
        <Field label="Carrier payload serial"><input value={serial} onChange={(e) => setSerial(e.target.value)} /></Field>
        <p className="hint span-2">A new aircraft starts with compartment C1 (RBC, 2–10 °C, sensor TMP-&lt;code&gt;-01) and C2 (Platelets, 20–24 °C, sensor TMP-&lt;code&gt;-02). All approvals start as PENDING.</p>
        {error && <div className="form-error span-2"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions span-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Register aircraft'}</button>
        </div>
      </form>
    </Modal>
  );
}

function MaintenanceModal({ aircraft, onClose, onDone }: { aircraft: Aircraft; onClose: () => void; onDone: (msg: string) => void }) {
  const [note, setNote] = useState('');
  const [days, setDays] = useState(30);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiPost(`/aircraft/${aircraft.code}/maintenance-log`, { note, interval_days: days });
      onDone(`Maintenance logged for ${aircraft.code}. Next due in ${days} days.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Maintenance log — ${aircraft.code}`} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Work done / finding"><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={400} placeholder="Propeller check, firmware update, carrier seal inspection…" /></Field>
        <Field label="Next inspection interval (days)"><input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} /></Field>
        {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Log maintenance (DEMO record)'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AdvisoryModal({ aircraft, onClose, onDone }: { aircraft: Aircraft; onClose: () => void; onDone: (msg: string) => void }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiPost(`/aircraft/${aircraft.code}/advisory`, { message });
      onDone('Supervisor advisory recorded for the pilot. It was not sent to any aircraft.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Supervisor advisory — ${aircraft.code}`} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <p className="modal-lead">This records a message for the human pilot. The system does not send commands to aircraft.</p>
        <Field label="Message"><textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} required minLength={3} maxLength={400} placeholder="Hold at base due to weather…" /></Field>
        {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record advisory'}</button>
        </div>
      </form>
    </Modal>
  );
}
