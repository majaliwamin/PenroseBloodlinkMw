import { useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPatch, apiPost, errorMessage } from '../lib/api';
import { dateOnly } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';

interface Hospital {
  id: string; code: string; name: string; district: string; level: string; contact_name: string; phone: string; email: string;
  lat: number; lng: number; has_cold_storage: boolean; cold_storage_note: string; services: string; connected: boolean;
  registered_at: string; open_requests: number; delivered_missions: number;
}

export function HospitalsPage() {
  const { user } = useAuth();
  const canManage = hasRole(user, ['control_director', 'dispatcher', 'admin']);
  const { data, loading, error, reload } = useApi<{ hospitals: Hospital[]; total: number; connected: number }>('/hospitals');
  const [showNew, setShowNew] = useState(false);
  const [editing, setEditing] = useState<Hospital | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);

  return (
    <div className="page">
      <Banner tone="demo">All hospitals below are <strong>DEMO records</strong>. No real partnership exists. "Connected" means the demo telemetry link is on.</Banner>

      <Card
        title={`Partner hospitals (${data?.total ?? '—'} · ${data?.connected ?? '—'} connected)`}
        actions={
          <>
            <button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Refresh</button>
            {canManage && <button className="btn btn-primary" onClick={() => setShowNew(true)}><Icon name="plus" size={15} /> Register hospital</button>}
          </>
        }
        noPad
      >
        {loading && !data && <Loading />}
        {error && !data && <ErrorState message={error} onRetry={reload} />}
        {data && data.hospitals.length === 0 && <EmptyState title="No hospitals registered" text="Register the first hospital." icon="hospital" />}
        {data && data.hospitals.length > 0 && (
          <div className="hosp-grid">
            {data.hospitals.map((h) => (
              <div key={h.id} className="hosp-card">
                <div className="hosp-head">
                  <span className="hosp-ic"><Icon name="hospital" size={20} /></span>
                  <div className="hosp-title">
                    <strong>{h.name}</strong>
                    <span>{h.code} · {h.level}{h.district ? ` · ${h.district}` : ''}</span>
                  </div>
                  <StatusPill status={h.connected ? 'Connected' : 'Offline'} tone={h.connected ? 'ok' : 'crit'} />
                </div>
                <dl className="kv compact">
                  <dt>Contact</dt><dd>{h.contact_name || '—'} · {h.phone || '—'}</dd>
                  <dt>Email</dt><dd>{h.email || '—'}</dd>
                  <dt>Services</dt><dd>{h.services || '—'}</dd>
                  <dt>Cold storage</dt><dd>{h.has_cold_storage ? `Yes — ${h.cold_storage_note || 'details not recorded'}` : `No — ${h.cold_storage_note || 'not available'}`}</dd>
                  <dt>Open requests</dt><dd>{h.open_requests} · Delivered missions: {h.delivered_missions}</dd>
                  <dt>Registered</dt><dd>{dateOnly(h.registered_at)} · DEMO record</dd>
                </dl>
                {canManage && (
                  <div className="btn-row">
                    <button className="btn btn-sm" onClick={() => setEditing(h)}>Edit details</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {showNew && <HospitalFormModal onClose={() => setShowNew(false)} onDone={(msg) => { setShowNew(false); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {editing && <HospitalFormModal hospital={editing} onClose={() => setEditing(null)} onDone={(msg) => { setEditing(null); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

function HospitalFormModal({ hospital, onClose, onDone }: { hospital?: Hospital; onClose: () => void; onDone: (msg: string) => void }) {
  const editing = !!hospital;
  const [name, setName] = useState(hospital?.name ?? '');
  const [district, setDistrict] = useState(hospital?.district ?? '');
  const [level, setLevel] = useState(hospital?.level ?? 'District hospital');
  const [contact, setContact] = useState(hospital?.contact_name ?? '');
  const [phone, setPhone] = useState(hospital?.phone ?? '');
  const [email, setEmail] = useState(hospital?.email ?? '');
  const [services, setServices] = useState(hospital?.services ?? '');
  const [cold, setCold] = useState(hospital?.has_cold_storage ?? false);
  const [coldNote, setColdNote] = useState(hospital?.cold_storage_note ?? '');
  const [connected, setConnected] = useState(hospital?.connected ?? true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editing && hospital) {
        await apiPatch(`/hospitals/${hospital.id}`, { name, district, level, contact_name: contact, phone, email, services, has_cold_storage: cold, cold_storage_note: coldNote, connected });
        onDone(`${name} updated (DEMO record).`);
      } else {
        const res = await apiPost<Hospital>('/hospitals', { name, district, level, contact_name: contact, phone, email, services, has_cold_storage: cold, cold_storage_note: coldNote });
        onDone(`${res.name} registered as ${res.code} (DEMO record).`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? `Edit ${hospital?.name}` : 'Register hospital'} onClose={onClose}>
      <form className="form-grid two" onSubmit={submit}>
        <Field label="Hospital name"><input value={name} onChange={(e) => setName(e.target.value)} required minLength={3} maxLength={120} /></Field>
        <Field label="District"><input value={district} onChange={(e) => setDistrict(e.target.value)} maxLength={80} /></Field>
        <Field label="Level">
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option>Tertiary referral hospital</option><option>Central hospital</option><option>District hospital</option><option>Primary health centre</option><option>Private clinic</option>
          </select>
        </Field>
        <Field label="Contact person"><input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={80} /></Field>
        <Field label="Phone"><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} /></Field>
        <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} /></Field>
        <div className="span-2"><Field label="Services"><input value={services} onChange={(e) => setServices(e.target.value)} maxLength={300} placeholder="Maternity, surgery, haematology…" /></Field></div>
        <div className="span-2 check-row">
          <label><input type="checkbox" checked={cold} onChange={(e) => setCold(e.target.checked)} /> Hospital has blood cold storage</label>
          {editing && <label><input type="checkbox" checked={connected} onChange={(e) => setConnected(e.target.checked)} /> Telemetry link connected</label>}
        </div>
        <div className="span-2"><Field label="Cold storage note"><input value={coldNote} onChange={(e) => setColdNote(e.target.value)} maxLength={300} /></Field></div>
        {error && <div className="form-error span-2"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions span-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Register hospital'}</button>
        </div>
      </form>
    </Modal>
  );
}
