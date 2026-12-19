import { useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { dateTime } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, ErrorState, Loading, StatusPill, Toast } from '../components/ui';

interface MissionRow { id: string; ref: string; status: string; aircraft_code: string; destination: string; }
interface DeviceRow {
  id: string; device_type: string; manufacturer: string; model: string; serial_number: string;
  firmware: string; owner_ref: string; adapter_name: string; connection_status: string;
  data_source: string; last_seen_at: string; last_sequence: number | null;
}
interface CheckRow { name: string; status: 'PASS' | 'FAIL' | 'NOT_VERIFIED'; reason: string; }
interface Assessment {
  assessment_id: string; mission_ref: string; assessed_at: string; overall_status: string;
  checks: CheckRow[]; authorises_dispatch: false; authorises_flight: false; disclaimer: string;
}

export function EvidenceCenterPage() {
  const { user } = useAuth();
  const isHospitalClinician = user?.role === 'hospital_clinician';
  const missionsApi = useApi<{ missions: MissionRow[] }>('/missions');
  const devicesApi = useApi<{ devices: DeviceRow[] }>('/evidence/devices');
  const [missionRef, setMissionRef] = useState('');
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [unitRef, setUnitRef] = useState('');
  const [eventType, setEventType] = useState(isHospitalClinician ? 'HANDOVER_AT_DESTINATION' : 'SEALED');
  const [facilityId, setFacilityId] = useState('BANK-BT');
  const [sealId, setSealId] = useState('');
  const [note, setNote] = useState('');
  const [deviceType, setDeviceType] = useState('TEMPERATURE');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [serial, setSerial] = useState('');
  const [adapter, setAdapter] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);

  const refresh = () => { devicesApi.reload(); missionsApi.reload(); };
  const notifyError = (e: unknown) => setToast({ message: errorMessage(e), tone: 'error' });

  const assess = async () => {
    if (!missionRef) return;
    setBusy(true);
    try {
      const result = await apiPost<Assessment>(`/evidence/missions/${encodeURIComponent(missionRef)}/readiness`);
      setAssessment(result);
      setToast({ message: `Readiness evidence recorded: ${result.overall_status}.`, tone: 'ok' });
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const registerDevice = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiPost('/evidence/devices', {
        device_type: deviceType, manufacturer, model, serial_number: serial,
        adapter_name: adapter, data_source: 'SIMULATED',
      });
      setManufacturer(''); setModel(''); setSerial(''); setAdapter('');
      refresh();
      setToast({ message: 'Simulated device metadata registered. No physical connection was made.', tone: 'ok' });
    } catch (err) { notifyError(err); }
    finally { setBusy(false); }
  };

  const recordCustody = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiPost('/evidence/custody', {
        unit_ref: unitRef, event_type: eventType, facility_id: facilityId, mission_ref: missionRef,
        seal_id: sealId, note,
      });
      setUnitRef(''); setSealId(''); setNote('');
      setToast({ message: 'Custody event recorded in the unit trace.', tone: 'ok' });
    } catch (err) { notifyError(err); }
    finally { setBusy(false); }
  };

  return (
    <div className="page">
      <Banner tone="danger">
        <strong>Evidence workspace — not an operational clearance.</strong> Records may describe simulated equipment. A software readiness report cannot approve blood release, carrier safety, aircraft airworthiness, dispatch or flight.
      </Banner>

      <div className="grid-2">
        <Card title="Mission readiness assessment">
          {missionsApi.loading && !missionsApi.data && <Loading />}
          {missionsApi.error && !missionsApi.data && <ErrorState message={missionsApi.error} onRetry={missionsApi.reload} />}
          <div className="form-grid">
            <label className="field">
              <span>Mission</span>
              <select value={missionRef} onChange={(e) => { setMissionRef(e.target.value); setAssessment(null); }}>
                <option value="">Select a mission…</option>
                {(missionsApi.data?.missions ?? []).map((m) => <option key={m.id} value={m.ref}>{m.ref} · {m.destination} · {m.status}</option>)}
              </select>
            </label>
            <button className="btn btn-primary" onClick={assess} disabled={!missionRef || busy}>
              <Icon name="shieldCheck" size={15} /> {busy ? 'Assessing…' : 'Run evidence assessment'}
            </button>
          </div>
          {assessment && (
            <div className="action-box" style={{ marginTop: 16 }}>
              <div className="row-between">
                <strong>{assessment.mission_ref}</strong>
                <StatusPill status={assessment.overall_status.replaceAll('_', ' ')} tone={assessment.overall_status === 'BLOCKED' ? 'crit' : 'warn'} />
              </div>
              <p className="hint">Assessed {dateTime(assessment.assessed_at)} · {assessment.checks.length} checks</p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Check</th><th>Result</th><th>Evidence / reason</th></tr></thead>
                  <tbody>{assessment.checks.map((c) => (
                    <tr key={c.name}><td>{c.name.replaceAll('_', ' ')}</td><td><StatusPill status={c.status} tone={c.status === 'PASS' ? 'ok' : c.status === 'FAIL' ? 'crit' : 'warn'} /></td><td>{c.reason}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="hint">{assessment.disclaimer}</p>
            </div>
          )}
        </Card>

        <Card title="Registered hardware devices"
          actions={<button className="btn btn-sm" onClick={devicesApi.reload}><Icon name="refresh" size={14} /> Refresh</button>}>
          {devicesApi.loading && !devicesApi.data && <Loading />}
          {devicesApi.error && !devicesApi.data && <ErrorState message={devicesApi.error} onRetry={devicesApi.reload} />}
          {devicesApi.data && devicesApi.data.devices.length === 0 && <p className="hint">No device records registered.</p>}
          {(devicesApi.data?.devices ?? []).map((d) => (
            <div className="list-row" key={d.id}>
              <div><strong>{d.device_type} · {d.serial_number}</strong><div className="hint">{d.manufacturer} {d.model} · {d.adapter_name || 'No adapter'}</div></div>
              <div className="stack-right"><StatusPill status={d.connection_status.replaceAll('_', ' ')} tone="warn" /><small>{d.data_source}</small></div>
            </div>
          ))}
          <form className="form-grid" onSubmit={registerDevice}>
            <strong>Register simulated device metadata</strong>
            <label className="field"><span>Device type</span><select value={deviceType} onChange={(e) => setDeviceType(e.target.value)}><option value="TEMPERATURE">Temperature sensor</option><option value="GPS">GPS</option><option value="BATTERY">Battery monitor</option><option value="PAYLOAD_LOCK">Payload lock</option><option value="AGITATION">Platelet agitator</option></select></label>
            <label className="field"><span>Manufacturer</span><input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} /></label>
            <label className="field"><span>Model</span><input value={model} onChange={(e) => setModel(e.target.value)} /></label>
            <label className="field"><span>Serial number</span><input required value={serial} onChange={(e) => setSerial(e.target.value)} /></label>
            <label className="field"><span>Adapter name</span><input value={adapter} onChange={(e) => setAdapter(e.target.value)} /></label>
            <button className="btn" type="submit" disabled={busy || !serial.trim()}>Register simulated device</button>
          </form>
        </Card>
      </div>

      <Card title="Blood-unit custody event">
        <form className="form-grid" onSubmit={recordCustody}>
          <label className="field"><span>Blood unit reference</span><input required value={unitRef} onChange={(e) => setUnitRef(e.target.value)} placeholder="Enter unit code" /></label>
          <label className="field"><span>Event</span><select value={eventType} onChange={(e) => setEventType(e.target.value)}>{(isHospitalClinician ? ['HANDOVER_AT_DESTINATION','SEAL_VERIFIED','TEMPERATURE_REVIEWED','RECEIVED','REJECTED_AT_RECEIPT'] : ['PACKED','SEALED','RELEASED_TO_COURIER','HANDOVER_AT_DESTINATION','SEAL_VERIFIED','TEMPERATURE_REVIEWED','RECEIVED','REJECTED_AT_RECEIPT']).map(x => <option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label>
          <label className="field"><span>Linked mission {isHospitalClinician ? '(required)' : '(optional)'}</span><select required={isHospitalClinician} value={missionRef} onChange={(e) => setMissionRef(e.target.value)}><option value="">No mission selected</option>{(missionsApi.data?.missions ?? []).map(m => <option key={m.id} value={m.ref}>{m.ref} · {m.destination}</option>)}</select></label>
          <label className="field"><span>Facility ID</span><input value={facilityId} onChange={(e) => setFacilityId(e.target.value)} /></label>
          <label className="field"><span>Seal ID</span><input value={sealId} onChange={(e) => setSealId(e.target.value)} /></label>
          <label className="field"><span>Note</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className="btn btn-primary" type="submit" disabled={busy || !unitRef.trim()}>Record custody event</button>
        </form>
      </Card>
      {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
