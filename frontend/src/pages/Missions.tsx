import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { clockTime, dateOnly, dateTime, statusLabel, PRODUCT_SHORT, pct } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Loading, Modal, StatusPill, Toast } from '../components/ui';

interface MissionBrief {
  id: string; ref: string; request_ref: string | null; aircraft_id: string; aircraft_code: string;
  origin: string; destination: string; status: string; priority: string; distance_km: number; eta_min: number;
  progress: number; created_at: string; completed_at: string; payload_count: number; is_demo: boolean;
}
interface MissionDetail extends MissionBrief {
  request: { ref: string; product: string; units_requested: number; urgency: string; status: string; notes: string } | null;
  payload: { unit_id: string; unit_code: string; product: string; blood_group: string; volume_ml: number; expires_at: string; status: string; compartment_code: string }[];
  events: { id: string; at: string; event_type: string; note: string; actor: string }[];
  compartments: { id: string; code: string; label: string; product: string; sensor_id: string }[];
  approved_by: string; dispatched_at: string; launched_at: string; notes: string;
}

const STATUSES = ['', 'PLANNED', 'APPROVED', 'DISPATCHED', 'IN_FLIGHT', 'COMPLETED', 'CANCELLED'];
const STATUS_TONE: Record<string, string> = {
  PLANNED: 'neutral', APPROVED: 'info', DISPATCHED: 'info', IN_FLIGHT: 'ok', COMPLETED: 'ok', CANCELLED: 'neutral',
};
const PRIORITY_TONE: Record<string, string> = { ROUTINE: 'neutral', URGENT: 'warn', EMERGENCY: 'crit' };
const EVENT_LABEL: Record<string, string> = {
  CREATED: 'Mission created', APPROVED: 'Approved', MANIFEST_SET: 'Payload manifest set', DISPATCHED: 'Dispatched',
  DEMO_LAUNCHED: 'DEMO launch', DEMO_PROGRESS: 'DEMO progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled', ADVISORY: 'Pilot advisory',
};

export function MissionsPage() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);

  const { data, loading, error, reload } = useApi<{ missions: MissionBrief[] }>(`/missions${statusFilter ? `?status=${statusFilter}` : ''}`);
  const detailApi = useApi<MissionDetail>(selected ? `/missions/${selected}?v=${version}` : null);

  const refresh = () => {
    reload();
    setVersion((v) => v + 1);
  };
  const notify = (msg: string, tone: 'info' | 'error' | 'ok' = 'ok') => setToast({ msg, tone });

  return (
    <div className="page">
      <Banner tone="danger">
        <strong>Real flights are disabled.</strong> Missions move only through the labelled <strong>DEMO simulation</strong> controls, which change records in this database. The system is supervisory and never sends commands to an aircraft.
      </Banner>

      <Card
        title="Missions"
        actions={<button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Refresh</button>}
        noPad
      >
        <div className="toolbar">
          <div className="chip-tabs" role="tablist">
            {STATUSES.map((s) => (
              <button key={s || 'all'} className={`chip${statusFilter === s ? ' active' : ''}`} onClick={() => setStatusFilter(s)}>
                {s ? statusLabel(s) : 'All'}
              </button>
            ))}
          </div>
        </div>
        {loading && !data && <Loading />}
        {error && !data && <ErrorState message={error} onRetry={reload} />}
        {data && data.missions.length === 0 && <EmptyState title="No missions in this status" text="Create a mission from an APPROVED delivery request." icon="drone" />}
        {data && data.missions.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Ref</th><th>Aircraft</th><th>Route</th><th>Priority</th><th>Payload</th><th>Status</th><th>Progress</th><th>Created</th><th /></tr>
              </thead>
              <tbody>
                {data.missions.map((m) => (
                  <tr key={m.id}>
                    <td className="mono">{m.ref}</td>
                    <td>{m.aircraft_code || '—'}</td>
                    <td>{m.origin} → {m.destination}</td>
                    <td><StatusPill status={statusLabel(m.priority)} tone={PRIORITY_TONE[m.priority] ?? 'neutral'} /></td>
                    <td>{m.payload_count} unit(s)</td>
                    <td><StatusPill status={statusLabel(m.status)} tone={STATUS_TONE[m.status] ?? 'neutral'} /></td>
                    <td>{m.status === 'IN_FLIGHT' || m.status === 'COMPLETED' ? pct(m.progress * 100) : '—'}</td>
                    <td>{dateOnly(m.created_at)} {clockTime(m.created_at)}</td>
                    <td className="right nowrap"><button className="btn btn-sm" onClick={() => setSelected(m.ref)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {error && data && <div className="inline-error"><Icon name="alertCircle" size={15} /> {error} <button className="link-btn" onClick={reload}>Retry</button></div>}
      </Card>

      {selected && (
        <MissionModal
          detail={detailApi.data}
          loading={detailApi.loading}
          error={detailApi.error}
          onClose={() => setSelected(null)}
          onChanged={refresh}
          notify={notify}
        />
      )}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
      {void user}
    </div>
  );
}

function MissionModal({ detail, loading, error, onClose, onChanged, notify }: {
  detail: MissionDetail | null; loading: boolean; error: string; onClose: () => void;
  onChanged: () => void; notify: (msg: string, tone?: 'info' | 'error' | 'ok') => void;
}) {
  const { user, publicDemo } = useAuth();
  const [busy, setBusy] = useState(false);
  const [advisory, setAdvisory] = useState('');
  const [manifestOpen, setManifestOpen] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});

  const canApprove = hasRole(user, ['control_director', 'admin']);
  const canDispatch = hasRole(user, ['aviation_operator', 'admin']);
  const canManifest = hasRole(user, ['blood_bank_officer', 'admin']);
  const canCancel = hasRole(user, ['dispatcher', 'control_director', 'admin']);

  useEffect(() => {
    setManifestOpen(false);
    setPicked({});
    setAdvisory('');
  }, [detail?.ref]);

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      notify(okMsg);
      onChanged();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !detail) return <Modal title="Mission" onClose={onClose} wide><Loading /></Modal>;
  if (error && !detail) return <Modal title="Mission" onClose={onClose} wide><ErrorState message={error} onRetry={onChanged} /></Modal>;
  if (!detail) return null;

  const ref = detail.ref;
  const editable = ['PLANNED', 'APPROVED'].includes(detail.status);

  return (
    <Modal title={`Mission ${ref}`} onClose={onClose} wide>
      <div className="mission-head">
        <div>
          <div className="mission-route">{detail.origin} <Icon name="arrowRight" size={16} /> {detail.destination}</div>
          <div className="sub-text">Request {detail.request_ref ?? '—'} · Aircraft {detail.aircraft_code || '—'} · {detail.distance_km} km · ETA {detail.eta_min} min</div>
        </div>
        <div className="mission-pills">
          <StatusPill status={statusLabel(detail.priority)} tone={PRIORITY_TONE[detail.priority] ?? 'neutral'} />
          <StatusPill status={statusLabel(detail.status)} tone={STATUS_TONE[detail.status] ?? 'neutral'} />
        </div>
      </div>

      {detail.status === 'IN_FLIGHT' && (
        <div className="progress-bar"><div className="progress-fill" style={{ width: pct(detail.progress * 100) }} /><span>{pct(detail.progress * 100)} (DEMO)</span></div>
      )}

      <div className="detail-grid">
        <div>
          <div className="action-title">{publicDemo ? "Read-only mission details" : "Actions"}</div>
          <div className="btn-row">
            {detail.status === 'PLANNED' && canApprove && (
              <button className="btn btn-primary" disabled={busy} onClick={() => act(() => apiPost(`/missions/${ref}/approve`), `${ref} approved.`)}>Approve mission</button>
            )}
            {detail.status === 'APPROVED' && canManifest && (
              <button className="btn" disabled={busy} onClick={() => setManifestOpen((v) => !v)}><Icon name="clipboard" size={15} /> {manifestOpen ? 'Close manifest editor' : 'Build payload manifest'}</button>
            )}
            {detail.status === 'APPROVED' && canDispatch && (
              <button className="btn btn-primary" disabled={busy || detail.payload_count === 0} title={detail.payload_count === 0 ? 'The transfusion officer must issue units first' : 'Dispatch checks'}
                onClick={() => act(() => apiPost(`/missions/${ref}/dispatch`), `${ref} dispatched. Ready for DEMO launch.`)}>Dispatch mission</button>
            )}
            {detail.status === 'DISPATCHED' && canDispatch && (
              <button className="btn btn-primary" disabled={busy} onClick={() => act(() => apiPost(`/missions/${ref}/simulate`, { step: 'launch' }), `DEMO flight started for ${ref}.`)}><Icon name="play" size={14} /> DEMO launch</button>
            )}
            {detail.status === 'IN_FLIGHT' && canDispatch && (
              <>
                <button className="btn" disabled={busy} onClick={() => act(() => apiPost(`/missions/${ref}/simulate`, { step: 'in_flight' }), 'DEMO progress advanced.')}>DEMO advance</button>
                <button className="btn btn-primary" disabled={busy} onClick={() => act(() => apiPost(`/missions/${ref}/simulate`, { step: 'delivered' }), `DEMO delivery confirmed for ${ref}.`)}>DEMO confirm delivery</button>
              </>
            )}
            {canCancel && ['PLANNED', 'APPROVED', 'DISPATCHED'].includes(detail.status) && (
              <button className="btn btn-danger" disabled={busy} onClick={() => act(() => apiPost(`/missions/${ref}/cancel`), `${ref} cancelled. Reserved units returned to stock.`)}>Cancel mission</button>
            )}
          </div>

          {!publicDemo && <div className="btn-row real-launch-row">
            <button className="btn btn-locked" disabled={busy} title="Real flight commands are disabled"
              onClick={() => act(() => apiPost(`/missions/${ref}/launch`), '')}>
              <Icon name="lock" size={14} /> Real launch (blocked)
            </button>
            <span className="hint">Always refused with REAL_FLIGHT_OPS_DISABLED.</span>
          </div>}

          {manifestOpen && editable && (
            <ManifestEditor detail={detail} onSaved={() => { setManifestOpen(false); notify('Payload manifest saved. Units reserved.'); onChanged(); }} notify={notify} />
          )}

          {!publicDemo && <div className="action-box">
            <div className="action-title">Pilot advisory <span className="tag-demo">recorded only · not sent</span></div>
            <div className="inline-form">
              <input className="input" value={advisory} onChange={(e) => setAdvisory(e.target.value)} maxLength={300} placeholder="Message for the human pilot…" />
              <button className="btn btn-sm" disabled={busy || advisory.trim().length < 3}
                onClick={() => act(async () => { await apiPost(`/missions/${ref}/advisory`, { message: advisory }); setAdvisory(''); }, 'Advisory recorded. It was not sent to any aircraft.')}>Record</button>
            </div>
          </div>}

          <dl className="kv">
            <dt>Created</dt><dd>{dateTime(detail.created_at)}</dd>
            <dt>Approved by</dt><dd>{detail.approved_by || '—'}</dd>
            <dt>Dispatched</dt><dd>{detail.dispatched_at ? dateTime(detail.dispatched_at) : '—'}</dd>
            <dt>Launched (demo)</dt><dd>{detail.launched_at ? dateTime(detail.launched_at) : '—'}</dd>
            <dt>Completed</dt><dd>{detail.completed_at ? dateTime(detail.completed_at) : '—'}</dd>
            {detail.notes && (<><dt>Notes</dt><dd>{detail.notes}</dd></>)}
          </dl>
        </div>

        <div>
          <div className="action-title">Payload manifest ({detail.payload.length})</div>
          {detail.payload.length === 0 && <p className="hint">No units issued yet. The transfusion officer builds the manifest from available stock.</p>}
          {detail.payload.length > 0 && (
            <table className="data-table compact">
              <thead><tr><th>Unit</th><th>Product</th><th>Group</th><th>Comp.</th><th>Status</th></tr></thead>
              <tbody>
                {detail.payload.map((p) => (
                  <tr key={p.unit_id}>
                    <td className="mono">{p.unit_code}</td>
                    <td>{PRODUCT_SHORT[p.product]}</td>
                    <td>{p.blood_group}</td>
                    <td>{p.compartment_code}</td>
                    <td><StatusPill status={statusLabel(p.status)} tone={p.status === 'DELIVERED' ? 'ok' : p.status === 'IN_TRANSIT' ? 'info' : 'warn'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="action-title" style={{ marginTop: 14 }}>Mission timeline</div>
          <ol className="timeline">
            {detail.events.slice().reverse().map((e) => (
              <li key={e.id}>
                <div className="tl-dot" />
                <div>
                  <strong>{EVENT_LABEL[e.event_type] ?? statusLabel(e.event_type)}</strong>
                  <span className="tl-time">{dateTime(e.at)} · {e.actor}</span>
                  <p>{e.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  );
}

interface AvailableUnit { unit_code: string; product: string; blood_group: string; expires_at: string; location_name: string; status: string }

export function ManifestEditor({ detail, onSaved, notify }: { detail: MissionDetail; onSaved: () => void; notify: (msg: string, tone?: 'info' | 'error' | 'ok') => void }) {
  const inv = useApi<{ units: AvailableUnit[] }>('/inventory?status=AVAILABLE');
  const [picked, setPicked] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    return init;
  });
  const [busy, setBusy] = useState(false);
  const comps = detail.compartments;
  const productComp = (product: string) => comps.find((c) => c.product === product)?.code ?? '';
  const units = useMemo(() => (inv.data?.units ?? []).filter((u) => comps.some((c) => c.product === u.product)), [inv.data, comps]);

  const toggle = (u: AvailableUnit) => {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[u.unit_code]) delete next[u.unit_code];
      else next[u.unit_code] = productComp(u.product);
      return next;
    });
  };

  const save = async () => {
    const items = Object.entries(picked).map(([unit_ref, compartment_code]) => ({ unit_ref, compartment_code }));
    if (items.length === 0) {
      notify('Select at least one unit for the manifest.', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiPost(`/missions/${detail.ref}/manifest`, { units: items });
      onSaved();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="manifest-box">
      <div className="action-title">Select available units <span className="tag-demo">DEMO stock</span></div>
      {comps.length === 0 && <p className="hint">Assign an aircraft first.</p>}
      {inv.loading && <Loading />}
      {inv.error && <ErrorState message={inv.error} onRetry={inv.reload} />}
      {inv.data && (
        <div className="manifest-list">
          {units.length === 0 && <p className="hint">No available units match the aircraft compartments.</p>}
          {units.map((u) => {
            const on = !!picked[u.unit_code];
            return (
              <label key={u.unit_code} className={`manifest-item${on ? ' on' : ''}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(u)} />
                <span className="mono">{u.unit_code}</span>
                <span>{PRODUCT_SHORT[u.product]} {u.blood_group}</span>
                <span className="sub-text">{u.location_name}</span>
                {on && comps.length > 1 && (
                  <select value={picked[u.unit_code]} onChange={(e) => setPicked((p) => ({ ...p, [u.unit_code]: e.target.value }))} aria-label="Compartment">
                    {comps.filter((c) => c.product === u.product).map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}
                  </select>
                )}
                {on && comps.length === 1 && <span className="comp-tag">{picked[u.unit_code]}</span>}
              </label>
            );
          })}
        </div>
      )}
      <div className="btn-row">
        <button className="btn btn-primary btn-sm" disabled={busy || Object.keys(picked).length === 0} onClick={save}>{busy ? 'Saving…' : `Save manifest (${Object.keys(picked).length})`}</button>
        <span className="hint">Saving replaces the current manifest. Selected units become RESERVED.</span>
      </div>
    </div>
  );
}
