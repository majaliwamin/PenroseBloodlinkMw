import { useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { clockTime, dateOnly, statusLabel, PRODUCT_LABELS, PRODUCT_SHORT } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';

interface DeliveryRequest {
  id: string; ref: string; hospital_id: string; hospital_name: string; product: string; units_requested: number;
  urgency: string; needed_by: string; status: string; notes: string; requested_by: string; created_at: string;
  reviewed_by: string; reviewed_at: string; review_note: string; mission_ref: string | null; mission_status: string | null; mission_id: string | null;
}
interface RequestsResponse { requests: DeliveryRequest[]; clinical_note: string; statuses: string[] }
interface AircraftBrief { id: string; code: string; name: string; status: string; battery_pct: number }
interface HospitalBrief { id: string; name: string }

const STATUS_TONE: Record<string, string> = {
  REQUESTED: 'warn', APPROVED: 'info', REJECTED: 'crit', ASSIGNED: 'info', DELIVERED: 'ok', CANCELLED: 'neutral',
};
const URGENCY_TONE: Record<string, string> = { ROUTINE: 'neutral', URGENT: 'warn', EMERGENCY: 'crit' };

export function DeliveryRequestsPage() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [reviewing, setReviewing] = useState<DeliveryRequest | null>(null);
  const [assigning, setAssigning] = useState<DeliveryRequest | null>(null);

  const { data, loading, error, reload } = useApi<RequestsResponse>(`/delivery-requests${statusFilter ? `?status=${statusFilter}` : ''}`);
  const canCreate = hasRole(user, ['hospital_clinician', 'dispatcher', 'control_director', 'admin']);
  const canReview = hasRole(user, ['blood_bank_officer', 'dispatcher', 'control_director', 'admin']);
  const canAssign = hasRole(user, ['dispatcher', 'control_director', 'admin']);
  const canCancel = (r: DeliveryRequest) =>
    hasRole(user, ['dispatcher', 'control_director', 'admin']) || (user?.role === 'hospital_clinician' && user.hospital_id === r.hospital_id);

  const cancel = async (r: DeliveryRequest) => {
    try {
      await apiPost(`/delivery-requests/${r.ref}/cancel`);
      setToast({ msg: `${r.ref} cancelled.`, tone: 'ok' });
      reload();
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    }
  };

  return (
    <div className="page">
      <Banner tone="info">{data?.clinical_note ?? 'Compatibility testing, patient identification and final issuing are done by the hospital blood bank.'}</Banner>

      <Card
        title="Delivery requests"
        actions={
          <>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
              <option value="">All statuses</option>
              {(data?.statuses ?? ['REQUESTED', 'APPROVED', 'REJECTED', 'ASSIGNED', 'DELIVERED', 'CANCELLED']).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
            <button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Refresh</button>
            {canCreate && <button className="btn btn-primary" onClick={() => setShowNew(true)}><Icon name="plus" size={15} /> New request</button>}
          </>
        }
        noPad
      >
        {loading && !data && <Loading />}
        {error && !data && <ErrorState message={error} onRetry={reload} />}
        {data && data.requests.length === 0 && <EmptyState title="No delivery requests" text="Create a request to start a DEMO delivery workflow." icon="clipboard" />}
        {data && data.requests.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Ref</th><th>Hospital</th><th>Request</th><th>Urgency</th><th>Needed by</th><th>Status</th><th>Mission</th><th>Requested</th><th /></tr>
              </thead>
              <tbody>
                {data.requests.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.ref}</td>
                    <td>{r.hospital_name}</td>
                    <td><strong>{r.units_requested} × {PRODUCT_SHORT[r.product] ?? r.product}</strong>{r.notes && <div className="sub-text">{r.notes}</div>}{r.review_note && <div className="sub-text">Review: {r.review_note}</div>}</td>
                    <td><StatusPill status={statusLabel(r.urgency)} tone={URGENCY_TONE[r.urgency] ?? 'neutral'} /></td>
                    <td>{dateOnly(r.needed_by)} {clockTime(r.needed_by)}</td>
                    <td><StatusPill status={statusLabel(r.status)} tone={STATUS_TONE[r.status] ?? 'neutral'} /></td>
                    <td>{r.mission_ref ? <span className="mono">{r.mission_ref}</span> : '—'}</td>
                    <td>{r.requested_by}<div className="sub-text">{dateOnly(r.created_at)} {clockTime(r.created_at)}</div></td>
                    <td className="right nowrap">
                      {canReview && r.status === 'REQUESTED' && <button className="btn btn-sm btn-primary" onClick={() => setReviewing(r)}>Review</button>}{' '}
                      {canAssign && r.status === 'APPROVED' && <button className="btn btn-sm btn-primary" onClick={() => setAssigning(r)}>Assign</button>}{' '}
                      {canCancel(r) && ['REQUESTED', 'APPROVED'].includes(r.status) && <button className="btn btn-sm" onClick={() => cancel(r)}>Cancel</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {error && data && <div className="inline-error"><Icon name="alertCircle" size={15} /> {error} <button className="link-btn" onClick={reload}>Retry</button></div>}
      </Card>

      {showNew && <NewRequestModal onClose={() => setShowNew(false)} onDone={(msg) => { setShowNew(false); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {reviewing && <ReviewModal req={reviewing} onClose={() => setReviewing(null)} onDone={(msg) => { setReviewing(null); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {assigning && <AssignModal req={assigning} onClose={() => setAssigning(null)} onDone={(msg) => { setAssigning(null); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

function NewRequestModal({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const { user } = useAuth();
  const isClinician = user?.role === 'hospital_clinician';
  const hospitalsApi = useApi<{ hospitals: HospitalBrief[] }>(isClinician ? null : '/hospitals');
  const [hospitalId, setHospitalId] = useState(isClinician ? user?.hospital_id ?? '' : '');
  const [product, setProduct] = useState('PRBC');
  const [units, setUnits] = useState(2);
  const [urgency, setUrgency] = useState('ROUTINE');
  const [neededHours, setNeededHours] = useState(12);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiPost<DeliveryRequest>('/delivery-requests', {
        hospital_id: isClinician ? undefined : hospitalId || undefined,
        product, units_requested: units, urgency, needed_hours: neededHours, notes,
      });
      onDone(`Request ${res.ref} created (DEMO data).`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="New delivery request" onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Hospital" hint={isClinician ? 'Clinicians can request only for their own hospital.' : undefined}>
          {isClinician ? (
            <input value={user?.hospital_name || 'Your hospital'} disabled />
          ) : (
            <select value={hospitalId} onChange={(e) => setHospitalId(e.target.value)} required>
              <option value="">Select hospital…</option>
              {(hospitalsApi.data?.hospitals ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Product">
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            {Object.entries(PRODUCT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Units requested">
          <input type="number" min={1} max={20} value={units} onChange={(e) => setUnits(Number(e.target.value))} required />
        </Field>
        <Field label="Urgency">
          <select value={urgency} onChange={(e) => setUrgency(e.target.value)}>
            <option value="ROUTINE">Routine</option>
            <option value="URGENT">Urgent</option>
            <option value="EMERGENCY">Emergency</option>
          </select>
        </Field>
        <Field label="Needed within (hours)">
          <input type="number" min={0.5} max={240} step={0.5} value={neededHours} onChange={(e) => setNeededHours(Number(e.target.value))} required />
        </Field>
        <Field label="Clinical notes">
          <textarea rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ward, indication, receiving clinician…" />
        </Field>
        <p className="hint">The request is reviewed by the blood bank / dispatcher. Compatibility and final issuing stay with the hospital transfusion service.</p>
        {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Submit request'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ReviewModal({ req, onClose, onDone }: { req: DeliveryRequest; onClose: () => void; onDone: (msg: string) => void }) {
  const [decision, setDecision] = useState('APPROVED');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiPost(`/delivery-requests/${req.ref}/review`, { decision, note });
      onDone(`${req.ref} ${decision.toLowerCase()} (DEMO).`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Review ${req.ref}`} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <p className="modal-lead">{req.hospital_name} requests <strong>{req.units_requested} × {PRODUCT_LABELS[req.product]}</strong> ({statusLabel(req.urgency)}). Requested by {req.requested_by}.</p>
        {req.notes && <p className="hint">Notes: {req.notes}</p>}
        <Field label="Decision">
          <div className="radio-row">
            <label><input type="radio" name="decision" checked={decision === 'APPROVED'} onChange={() => setDecision('APPROVED')} /> Approve</label>
            <label><input type="radio" name="decision" checked={decision === 'REJECTED'} onChange={() => setDecision('REJECTED')} /> Reject</label>
          </div>
        </Field>
        <Field label={`Review note${decision === 'REJECTED' ? ' (required for rejection)' : ''}`}>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} placeholder="Stock check, compatibility held by hospital blood bank…" />
        </Field>
        {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : `${decision === 'APPROVED' ? 'Approve' : 'Reject'} request`}</button>
        </div>
      </form>
    </Modal>
  );
}

function AssignModal({ req, onClose, onDone }: { req: DeliveryRequest; onClose: () => void; onDone: (msg: string) => void }) {
  const fleetApi = useApi<{ aircraft: AircraftBrief[] }>('/aircraft');
  const [aircraftId, setAircraftId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fleet = fleetApi.data?.aircraft ?? [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiPost<{ ref: string }>('/missions', { request_ref: req.ref, aircraft_id: aircraftId, notes });
      onDone(`Mission ${res.ref} planned for ${req.ref}. Approve it in Missions (DEMO).`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Assign aircraft to ${req.ref}`} onClose={onClose}>
      {fleetApi.loading && <Loading />}
      {fleetApi.error && <ErrorState message={fleetApi.error} onRetry={fleetApi.reload} />}
      {fleetApi.data && (
        <form className="form-grid" onSubmit={submit}>
          <p className="modal-lead">{req.units_requested} × {PRODUCT_LABELS[req.product]} → {req.hospital_name}</p>
          <Field label="Aircraft" hint="Aircraft must be on the ground (standby or charging) and at or above the 30% dispatch battery reserve.">
            <select value={aircraftId} onChange={(e) => setAircraftId(e.target.value)} required>
              <option value="">Select aircraft…</option>
              {fleet.map((a) => (
                <option key={a.id} value={a.id} disabled={!['STANDBY', 'CHARGING'].includes(a.status) || a.battery_pct < 30}>
                  {a.name} — {statusLabel(a.status)}, battery {a.battery_pct}%{a.battery_pct < 30 ? ' (below reserve)' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Mission notes (optional)">
            <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="Handling notes for the crew" />
          </Field>
          {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !aircraftId}>{busy ? 'Creating…' : 'Create mission (PLANNED)'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
