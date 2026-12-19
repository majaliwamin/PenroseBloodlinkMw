import { useMemo, useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, apiPatch, errorMessage } from '../lib/api';
import { dateTime, dateOnly, statusLabel, PRODUCT_LABELS, PRODUCT_SHORT } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';

interface Unit {
  id: string; unit_code: string; product: string; product_label: string; blood_group: string; volume_ml: number;
  collected_at: string; expires_at: string; status: string; location_type: string; location_id: string; location_name: string;
  created_at: string; note: string; screening_status?: string; quality_control_status?: string;
  release_status?: string; released_by?: string; released_at?: string; donation_id?: string; component_id?: string;
}
interface InventoryResponse {
  units: Unit[];
  summary: {
    available_network: number; available_bank: number; in_transit: number; total: number;
    by_product: Record<string, number>; by_status: Record<string, number>;
  };
  filters: { products: string[]; statuses: string[] };
}
interface UnitDetail {
  unit: Unit;
  events: { id: string; at: string; event_type: string; actor: string; location: string; note: string }[];
  missions: { ref: string; status: string; compartment_code: string; completed_at: string }[];
}

const PRODUCT_ICON: Record<string, { icon: string; cls: string }> = {
  PRBC: { icon: 'dropFilled', cls: 'prod-prbc' },
  PLATELETS: { icon: 'sunFilled', cls: 'prod-plt' },
  PLASMA: { icon: 'dropFilled', cls: 'prod-plasma' },
  WHOLE_BLOOD: { icon: 'dropFilled', cls: 'prod-wb' },
};

const STATUS_TONE: Record<string, string> = {
  AVAILABLE: 'ok', RESERVED: 'info', IN_TRANSIT: 'info', QUARANTINE: 'warn', EXPIRED: 'crit',
  DELIVERED: 'ok', TRANSFUSED: 'neutral', DISCARDED: 'neutral',
};

const GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

export function dayLeft(iso: string): number {
  return (new Date(iso).getTime() - Date.now()) / 86400000;
}

export function BloodInventoryPage() {
  const { user } = useAuth();
  const canManage = hasRole(user, ['blood_bank_officer', 'admin']);
  const [product, setProduct] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detailVersion, setDetailVersion] = useState(0);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [showRegister, setShowRegister] = useState(false);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (product) p.set('product', product);
    if (status) p.set('status', status);
    if (search.trim()) p.set('search', search.trim());
    const s = p.toString();
    return `/inventory${s ? `?${s}` : ''}`;
  }, [product, status, search]);
  const { data, loading, error, reload } = useApi<InventoryResponse>(query);
  const detailApi = useApi<UnitDetail>(selected ? `/inventory/${selected}?v=${detailVersion}` : null);

  const refreshAll = () => {
    reload();
    setDetailVersion((v) => v + 1);
  };

  return (
    <div className="page">
      <Banner tone="demo">Blood unit records are <strong>DEMO data</strong>. The application never determines blood compatibility or patient matching.</Banner>

      {data && (
        <div className="stat-row">
          <div className="stat"><span>Available (network)</span><strong>{data.summary.available_network}</strong><em>units</em></div>
          <div className="stat"><span>At central blood bank</span><strong>{data.summary.available_bank}</strong><em>released bank stock</em></div>
          <div className="stat"><span>In transit</span><strong>{data.summary.in_transit}</strong><em>on a demo mission</em></div>
          <div className="stat"><span>Quarantine / expired</span><strong>{(data.summary.by_status.QUARANTINE ?? 0) + (data.summary.by_status.EXPIRED ?? 0)}</strong><em>needs decision</em></div>
          <div className="stat"><span>Total units on record</span><strong>{data.summary.total}</strong><em>all statuses</em></div>
        </div>
      )}

      <Card
        title="Blood units"
        actions={
          <>
            <button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Refresh</button>
            {canManage && <button className="btn btn-primary" onClick={() => setShowRegister(true)}><Icon name="plus" size={15} /> Register unit</button>}
          </>
        }
        noPad
      >
        <div className="toolbar">
          <div className="search-box"><Icon name="search" size={16} /><input placeholder="Search unit code, group, location…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search units" /></div>
          <select value={product} onChange={(e) => setProduct(e.target.value)} aria-label="Filter by product">
            <option value="">All products</option>
            {data?.filters.products.map((p) => <option key={p} value={p}>{PRODUCT_LABELS[p]}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {(data?.filters.statuses ?? []).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
        </div>

        {loading && !data && <Loading />}
        {error && !data && <ErrorState message={error} onRetry={reload} />}
        {data && data.units.length === 0 && <EmptyState title="No units match these filters" text="Clear the search or choose another product or status." icon="drop" />}
        {data && data.units.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Unit</th><th>Product</th><th>Group</th><th>Expires</th><th>Status</th><th>Location</th><th /></tr>
              </thead>
              <tbody>
                {data.units.map((u) => {
                  const ic = PRODUCT_ICON[u.product] ?? PRODUCT_ICON.PRBC;
                  const dl = dayLeft(u.expires_at);
                  return (
                    <tr key={u.id}>
                      <td className="mono">{u.unit_code}</td>
                      <td><span className={`prod-ic small ${ic.cls}`}><Icon name={ic.icon} size={14} /></span> {PRODUCT_SHORT[u.product]}</td>
                      <td>{u.blood_group}</td>
                      <td>
                        {dateOnly(u.expires_at)}
                        {u.status === 'AVAILABLE' && dl <= 5 && (
                          <span className={`mini-tag ${dl < 1 ? 'crit' : 'warn'}`}>{dl < 0 ? 'expired' : `${dl.toFixed(1)} d left`}</span>
                        )}
                      </td>
                      <td><StatusPill status={statusLabel(u.status)} tone={STATUS_TONE[u.status] ?? 'neutral'} /></td>
                      <td>{u.location_name}</td>
                      <td className="right"><button className="btn btn-sm" onClick={() => setSelected(u.unit_code)}>Trace</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {error && data && <div className="inline-error"><Icon name="alertCircle" size={15} /> Could not refresh: {error} <button className="link-btn" onClick={reload}>Retry</button></div>}
      </Card>

      {selected && (
        <UnitModal
          code={selected}
          detail={detailApi.data}
          loading={detailApi.loading}
          error={detailApi.error}
          canManage={canManage}
          onClose={() => setSelected(null)}
          onChanged={(msg) => { refreshAll(); setToast({ msg, tone: 'ok' }); }}
          onError={(msg) => setToast({ msg, tone: 'error' })}
        />
      )}

      {showRegister && (
        <RegisterUnitModal
          onClose={() => setShowRegister(false)}
          onDone={(msg) => { setShowRegister(false); reload(); setToast({ msg, tone: 'ok' }); }}
        />
      )}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

function UnitModal({ code, detail, loading, error, canManage, onClose, onChanged, onError }: {
  code: string; detail: UnitDetail | null; loading: boolean; error: string; canManage: boolean;
  onClose: () => void; onChanged: (msg: string) => void; onError: (msg: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [screening, setScreening] = useState('PENDING');
  const [qualityControl, setQualityControl] = useState('PENDING');
  const [donationId, setDonationId] = useState('');
  const [componentId, setComponentId] = useState('');

  const saveQuality = async () => {
    setBusy(true);
    try {
      await apiPatch('/inventory/' + code + '/quality', {
        screening_status: screening, quality_control_status: qualityControl,
        donation_id: donationId, component_id: componentId,
      });
      onChanged(code + ': quality metadata saved. Release remains a separate authorised action.');
    } catch (e) { onError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const releaseUnit = async () => {
    setBusy(true);
    try {
      await apiPost('/inventory/' + code + '/release');
      onChanged(code + ': blood-bank release recorded. Compatibility testing remains separate.');
    } catch (e) { onError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const change = async (target: string) => {
    setBusy(true);
    try {
      await apiPost(`/inventory/${code}/status`, { status: target, reason });
      setReason('');
      onChanged(`${code}: status changed to ${statusLabel(target)} (DEMO).`);
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Unit ${code}`} onClose={onClose} wide>
      {loading && !detail && <Loading />}
      {error && !detail && <ErrorState message={error} />}
      {detail && (
        <div className="detail-grid">
          <div>
            <dl className="kv">
              <dt>Product</dt><dd>{PRODUCT_LABELS[detail.unit.product] ?? detail.unit.product}</dd>
              <dt>Blood group</dt><dd>{detail.unit.blood_group}</dd>
              <dt>Volume</dt><dd>{detail.unit.volume_ml} ml</dd>
              <dt>Status</dt><dd><StatusPill status={statusLabel(detail.unit.status)} tone={STATUS_TONE[detail.unit.status] ?? 'neutral'} /></dd>
              <dt>Blood-bank release</dt><dd><StatusPill status={detail.unit.release_status ?? 'NOT_RECORDED'} tone={detail.unit.release_status === 'RELEASED' ? 'ok' : 'warn'} /></dd>
              <dt>Screening / QC</dt><dd>{detail.unit.screening_status ?? 'NOT_RECORDED'} / {detail.unit.quality_control_status ?? 'NOT_RECORDED'}</dd>
              <dt>Location</dt><dd>{detail.unit.location_name}</dd>
              <dt>Collected</dt><dd>{dateOnly(detail.unit.collected_at)}</dd>
              <dt>Expires</dt><dd>{dateOnly(detail.unit.expires_at)} ({dayLeft(detail.unit.expires_at).toFixed(1)} days)</dd>
              <dt>Registered</dt><dd>{dateTime(detail.unit.created_at)}</dd>
              {detail.unit.note && (<><dt>Note</dt><dd>{detail.unit.note}</dd></>)}
              {detail.missions.length > 0 && (<><dt>Missions</dt><dd>{detail.missions.map((m) => `${m.ref} (${statusLabel(m.status)}, ${m.compartment_code})`).join(', ')}</dd></>)}
            </dl>

            {canManage && (
              <div className="action-box">
                <div className="action-title">Blood bank actions <span className="tag-demo">DEMO records</span></div>
                {detail.unit.status === 'AVAILABLE' && detail.unit.release_status !== 'RELEASED' && (
                  <div className="form-grid">
                    <strong>Quality review before release</strong>
                    <label className="field"><span>Screening result</span>
                      <select value={screening} onChange={(e) => setScreening(e.target.value)}>
                        <option value="PENDING">Pending</option><option value="PASS">Pass</option><option value="FAIL">Fail</option><option value="NOT_APPLICABLE">Not applicable</option>
                      </select>
                    </label>
                    <label className="field"><span>Quality-control result</span>
                      <select value={qualityControl} onChange={(e) => setQualityControl(e.target.value)}>
                        <option value="PENDING">Pending</option><option value="PASS">Pass</option><option value="FAIL">Fail</option><option value="NOT_APPLICABLE">Not applicable</option>
                      </select>
                    </label>
                    <label className="field"><span>Donation ID</span><input value={donationId} onChange={(e) => setDonationId(e.target.value)} /></label>
                    <label className="field"><span>Component ID</span><input value={componentId} onChange={(e) => setComponentId(e.target.value)} /></label>
                    <div className="btn-row">
                      <button className="btn btn-sm" disabled={busy} onClick={saveQuality}>Save quality review</button>
                      <button className="btn btn-sm btn-primary" disabled={busy || detail.unit.screening_status !== 'PASS' || !['PASS','NOT_APPLICABLE'].includes(detail.unit.quality_control_status ?? '')} onClick={releaseUnit}>Authorise blood-bank release</button>
                    </div>
                    <p className="hint">Enter only results supported by actual laboratory records. This release does not perform patient compatibility testing or authorise bedside transfusion.</p>
                  </div>
                )}
                <input className="input" placeholder="Reason (recorded in trace and audit)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="btn-row">
                  {detail.unit.status === 'AVAILABLE' && <button className="btn btn-sm btn-warn" disabled={busy} onClick={() => change('QUARANTINE')}>Quarantine</button>}
                  {detail.unit.status === 'QUARANTINE' && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => change('AVAILABLE')}>Release to available</button>}
                  {['AVAILABLE', 'QUARANTINE', 'EXPIRED', 'DELIVERED'].includes(detail.unit.status) && (
                    <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => change('DISCARDED')}>Discard</button>
                  )}
                  {detail.unit.status === 'AVAILABLE' && dayLeft(detail.unit.expires_at) <= 0 && (
                    <button className="btn btn-sm" disabled={busy} onClick={() => change('EXPIRED')}>Mark expired</button>
                  )}
                  {detail.unit.status === 'DELIVERED' && <button className="btn btn-sm" disabled={busy} onClick={() => change('TRANSFUSED')}>Record transfusion</button>}
                </div>
                <p className="hint">Release, quarantine and discard are decisions of the transfusion officer. The AI cannot do this.</p>
              </div>
            )}
          </div>
          <div>
            <div className="action-title">Traceability ({detail.events.length})</div>
            <ol className="timeline">
              {detail.events.slice().reverse().map((e) => (
                <li key={e.id}>
                  <div className="tl-dot" />
                  <div>
                    <strong>{statusLabel(e.event_type.replace('STATUS_', ''))}</strong>
                    <span className="tl-time">{dateTime(e.at)} · {e.actor || 'System'} · {e.location}</span>
                    <p>{e.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
}

function RegisterUnitModal({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const [product, setProduct] = useState('PRBC');
  const [group, setGroup] = useState('O+');
  const [volume, setVolume] = useState('');
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hospitalsApi = useApi<{ hospitals: { id: string; name: string }[] }>(null);
  void hospitalsApi;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body: Record<string, unknown> = { product, blood_group: group, note: note || 'Registered in DEMO inventory.' };
      if (volume) body.volume_ml = Number(volume);
      if (days) body.days_to_expiry = Number(days);
      const res = await apiPost<Unit>('/inventory', body);
      onDone(`Unit ${res.unit_code} registered at the Blood Bank (Blantyre). DEMO data.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Register blood unit" onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <Field label="Product">
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            {Object.entries(PRODUCT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Blood group">
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            {GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </Field>
        <Field label="Volume (ml, optional)">
          <input type="number" min={50} max={1000} value={volume} onChange={(e) => setVolume(e.target.value)} placeholder="Default by product" />
        </Field>
        <Field label="Days to expiry (optional)">
          <input type="number" min={0.5} max={400} step={0.5} value={days} onChange={(e) => setDays(e.target.value)} placeholder="Default by product" />
        </Field>
        <Field label="Note">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" maxLength={200} />
        </Field>
        <p className="hint">New units are registered at the Blood Bank (Blantyre). All records are DEMO data.</p>
        {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Register unit'}</button>
        </div>
      </form>
    </Modal>
  );
}
