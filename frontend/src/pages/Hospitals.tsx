import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPatch, apiPost, errorMessage } from '../lib/api';
import { dateOnly } from '../lib/format';
import { Icon } from '../components/Icons';
import { Card, EmptyState, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';
import './hospitals.css';

interface Hospital {
  id: string; code: string; name: string; district: string; level: string; contact_name: string; phone: string; email: string;
  lat: number; lng: number; has_cold_storage: boolean; cold_storage_note: string; services: string; connected: boolean;
  registered_at: string; open_requests: number; delivered_missions: number;
}
type Filter = 'all' | 'connected' | 'offline' | 'storage' | 'no-storage';
const PAGE_SIZE = 6;

export function HospitalsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = hasRole(user, ['control_director', 'dispatcher', 'admin']);
  const { data, loading, error, reload } = useApi<{ hospitals: Hospital[]; total: number; connected: number }>('/hospitals');
  const [showNew, setShowNew] = useState(false);
  const [editing, setEditing] = useState<Hospital | null>(null);
  const [details, setDetails] = useState<Hospital | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [query, setQuery] = useState('');
  const [district, setDistrict] = useState('');
  const [level, setLevel] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState('name');
  const [page, setPage] = useState(1);

  const hospitals = data?.hospitals ?? [];
  const districts = useMemo(() => [...new Set(hospitals.map(h => h.district).filter(Boolean))].sort(), [hospitals]);
  const levels = useMemo(() => [...new Set(hospitals.map(h => h.level).filter(Boolean))].sort(), [hospitals]);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return hospitals.filter(h => {
      const matchesQuery = !q || [h.name, h.code, h.district, h.level, h.contact_name, h.services].some(v => (v || '').toLocaleLowerCase().includes(q));
      const matchesDistrict = !district || h.district === district;
      const matchesLevel = !level || h.level === level;
      const matchesStatus = filter === 'all' || (filter === 'connected' && h.connected) || (filter === 'offline' && !h.connected) || (filter === 'storage' && h.has_cold_storage) || (filter === 'no-storage' && !h.has_cold_storage);
      return matchesQuery && matchesDistrict && matchesLevel && matchesStatus;
    }).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'district' ? a.district.localeCompare(b.district) || a.name.localeCompare(b.name) : sort === 'requests' ? b.open_requests - a.open_requests : b.delivered_missions - a.delivered_missions);
  }, [hospitals, query, district, level, filter, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const openRequests = hospitals.reduce((sum, h) => sum + h.open_requests, 0);
  const storageCount = hospitals.filter(h => h.has_cold_storage).length;

  const resetFilters = () => { setQuery(''); setDistrict(''); setLevel(''); setFilter('all'); setSort('name'); setPage(1); };

  return (
    <div className="page hospitals-page">
      <div className="hosp-intro">
        <div>
          <div className="hosp-eyebrow">NETWORK DIRECTORY</div>
          <h2>Hospital network</h2>
          <p>Manage registered destination facilities and review their DEMO logistics capabilities.</p>
        </div>
        <span className="hosp-demo-label">DEMO ENVIRONMENT · NOT LIVE PARTNERSHIPS</span>
      </div>

      <div className="hosp-stats" aria-label="Hospital network summary">
        <div className="hosp-stat"><span>Total hospitals</span><strong>{data ? data.total : '—'}</strong><small>Registered directory records</small></div>
        <div className="hosp-stat"><span>Demo link status</span><strong>{data ? data.connected : '—'}</strong><small>Marked connected in demo data</small></div>
        <div className="hosp-stat"><span>Open requests</span><strong>{data ? openRequests : '—'}</strong><small>Requested, approved or assigned</small></div>
        <div className="hosp-stat"><span>Cold storage</span><strong>{data ? storageCount : '—'}</strong><small>Facilities marked as equipped</small></div>
      </div>

      <Card
        title={<span className="hosp-section-title">Hospital directory <span>{data ? data.total : '—'} records</span></span>}
        actions={<>
          <button className="btn" onClick={reload} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
          {canManage && <button className="btn btn-primary" onClick={() => setShowNew(true)}><Icon name="plus" size={15} /> Register hospital</button>}
        </>}
        noPad
      >
        <div className="hosp-toolbar">
          <label className="hosp-search">
            <Icon name="search" size={17} />
            <input value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder="Search hospital, code, district or service…" aria-label="Search hospitals" />
            {query && <button type="button" onClick={() => { setQuery(''); setPage(1); }} aria-label="Clear search"><Icon name="x" size={15} /></button>}
          </label>
          <div className="hosp-filter-row">
            <select aria-label="Filter by district" value={district} onChange={e => { setDistrict(e.target.value); setPage(1); }}>
              <option value="">All districts</option>{districts.map(d => <option key={d}>{d}</option>)}
            </select>
            <select aria-label="Filter by hospital type" value={level} onChange={e => { setLevel(e.target.value); setPage(1); }}>
              <option value="">All facility types</option>{levels.map(v => <option key={v}>{v}</option>)}
            </select>
            <select aria-label="Sort hospitals" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="name">Sort: Name</option><option value="district">Sort: District</option><option value="requests">Sort: Open requests</option><option value="missions">Sort: Delivered missions</option>
            </select>
          </div>
          <div className="hosp-filter-tabs" role="group" aria-label="Hospital status filters">
            {([['all', 'All'], ['connected', 'Demo connected'], ['offline', 'Demo offline'], ['storage', 'Cold storage'], ['no-storage', 'No storage']] as [Filter, string][]).map(([key, label]) =>
              <button key={key} className={filter === key ? 'active' : ''} onClick={() => { setFilter(key); setPage(1); }} aria-pressed={filter === key}>{label}</button>
            )}
          </div>
        </div>

        {loading && !data && <Loading />}
        {error && !data && <ErrorState message={error} onRetry={reload} />}
        {data && visible.length === 0 && <div className="hosp-no-results"><EmptyState title={hospitals.length ? 'No matching hospitals' : 'No hospitals registered'} text={hospitals.length ? 'Try adjusting the search or filters.' : 'Register the first hospital to populate the directory.'} icon="hospital" />{hospitals.length > 0 && <button className="btn" onClick={resetFilters}>Clear filters</button>}</div>}
        {data && visible.length > 0 && <>
          <div className="hosp-grid">
            {visible.map(h => <HospitalCard key={h.id} hospital={h} canManage={canManage} onEdit={() => setEditing(h)} onDetails={() => setDetails(h)} onRequests={() => navigate('/requests')} onMissions={() => navigate('/missions')} />)}
          </div>
          <div className="hosp-pagination">
            <span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} hospitals</span>
            <div><button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="btn btn-sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</button></div>
          </div>
        </>}
        {error && data && <div className="inline-error"><Icon name="alertCircle" size={15} /> {error} <button className="link-btn" onClick={reload}>Retry</button></div>}
      </Card>

      {showNew && <HospitalFormModal onClose={() => setShowNew(false)} onDone={msg => { setShowNew(false); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {editing && <HospitalFormModal hospital={editing} onClose={() => setEditing(null)} onDone={msg => { setEditing(null); setToast({ msg, tone: 'ok' }); reload(); }} />}
      {details && <HospitalDetailsModal hospital={details} onClose={() => setDetails(null)} onRequests={() => { setDetails(null); navigate('/requests'); }} onMissions={() => { setDetails(null); navigate('/missions'); }} />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

function HospitalCard({ hospital: h, canManage, onEdit, onDetails, onRequests, onMissions }: {
  hospital: Hospital; canManage: boolean; onEdit: () => void; onDetails: () => void; onRequests: () => void; onMissions: () => void;
}) {
  return (
    <article className="hosp-card">
      <header className="hosp-head">
        <div className="hosp-title">
          <strong>{h.name}</strong>
          <span>{h.code} <span className="hosp-separator">·</span> {h.level}{h.district ? <><span className="hosp-separator">·</span> {h.district}</> : null}</span>
        </div>
        <StatusPill status={h.connected ? 'Demo connected' : 'Demo offline'} tone={h.connected ? 'ok' : 'neutral'} />
      </header>
      <div className="hosp-data-section">
        <div className="hosp-data-label">CONTACT</div>
        <div className="hosp-data-line"><span>Contact person</span><strong>{h.contact_name || 'Not recorded'}</strong></div>
        <div className="hosp-data-line"><span>Telephone</span>{h.phone ? <a href={`tel:${h.phone.replace(/[^+\\d]/g, '')}`}>{h.phone}</a> : <strong>Not recorded</strong>}</div>
        <div className="hosp-data-line"><span>Email</span>{h.email ? <a href={`mailto:${h.email}`}>{h.email}</a> : <strong>Not recorded</strong>}</div>
      </div>
      <div className="hosp-data-section">
        <div className="hosp-data-label">CLINICAL & STORAGE CAPABILITIES</div>
        <div className="hosp-data-line"><span>Services</span><strong>{h.services || 'Not recorded'}</strong></div>
        <div className="hosp-data-line"><span>Blood cold storage</span><strong>{h.has_cold_storage ? 'Recorded as available' : 'Not recorded as available'}</strong></div>
        {h.cold_storage_note && <p className="hosp-storage-note">{h.cold_storage_note}</p>}
      </div>
      <div className="hosp-operations">
        <button onClick={onRequests}><span>Open requests</span><strong>{h.open_requests}</strong></button>
        <button onClick={onMissions}><span>Delivered missions</span><strong>{h.delivered_missions}</strong></button>
      </div>
      <footer className="hosp-card-footer">
        <span>Registered {dateOnly(h.registered_at)} <b>· DEMO</b></span>
        <div><button className="btn btn-sm" onClick={onDetails}>View details</button>{canManage && <button className="btn btn-sm" onClick={onEdit}>Edit</button>}</div>
      </footer>
    </article>
  );
}

function HospitalDetailsModal({ hospital: h, onClose, onRequests, onMissions }: { hospital: Hospital; onClose: () => void; onRequests: () => void; onMissions: () => void }) {
  return <Modal title={h.name} onClose={onClose}>
    <div className="hosp-detail-modal">
      <span className="hosp-demo-label">DEMO RECORD · NOT A VERIFIED PARTNERSHIP</span>
      <p>{h.code} · {h.level}{h.district ? ` · ${h.district}` : ''}</p>
      <h4>Contact</h4>
      <dl><dt>Contact person</dt><dd>{h.contact_name || 'Not recorded'}</dd><dt>Telephone</dt><dd>{h.phone || 'Not recorded'}</dd><dt>Email</dt><dd>{h.email || 'Not recorded'}</dd></dl>
      <h4>Capabilities</h4>
      <dl><dt>Services</dt><dd>{h.services || 'Not recorded'}</dd><dt>Blood storage</dt><dd>{h.has_cold_storage ? 'Recorded as available' : 'Not recorded as available'}</dd><dt>Storage note</dt><dd>{h.cold_storage_note || 'No additional details recorded'}</dd></dl>
      <h4>Operations (DEMO)</h4>
      <dl><dt>Demo link status</dt><dd>{h.connected ? 'Connected flag' : 'Offline flag'} · not live telemetry</dd><dt>Open requests</dt><dd>{h.open_requests}</dd><dt>Delivered missions</dt><dd>{h.delivered_missions}</dd><dt>Registered</dt><dd>{dateOnly(h.registered_at)}</dd></dl>
      <div className="hosp-detail-actions"><button className="btn" onClick={onRequests}>View delivery requests</button><button className="btn" onClick={onMissions}>View mission history</button></div>
    </div>
  </Modal>;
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      if (editing && hospital) {
        await apiPatch(`/hospitals/${hospital.id}`, { name, district, level, contact_name: contact, phone, email, services, has_cold_storage: cold, cold_storage_note: coldNote });
        onDone(`${name} updated (DEMO record).`);
      } else {
        const res = await apiPost<Hospital>('/hospitals', { name, district, level, contact_name: contact, phone, email, services, has_cold_storage: cold, cold_storage_note: coldNote });
        onDone(`${res.name} registered as ${res.code} (DEMO record).`);
      }
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={editing ? `Edit ${hospital?.name}` : 'Register hospital'} onClose={onClose}>
      <form className="form-grid two" onSubmit={submit}>
        <Field label="Hospital name"><input value={name} onChange={e => setName(e.target.value)} required minLength={3} maxLength={120} /></Field>
        <Field label="District"><input value={district} onChange={e => setDistrict(e.target.value)} maxLength={80} /></Field>
        <Field label="Level"><select value={level} onChange={e => setLevel(e.target.value)}><option>Tertiary referral hospital</option><option>Central hospital</option><option>District hospital</option><option>Primary health centre</option><option>Private clinic</option></select></Field>
        <Field label="Contact person"><input value={contact} onChange={e => setContact(e.target.value)} maxLength={80} /></Field>
        <Field label="Phone"><input type="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={40} /></Field>
        <Field label="Email"><input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={120} /></Field>
        <div className="span-2"><Field label="Services"><input value={services} onChange={e => setServices(e.target.value)} maxLength={300} placeholder="Maternity, surgery, haematology…" /></Field></div>
        <div className="span-2 check-row"><label><input type="checkbox" checked={cold} onChange={e => setCold(e.target.checked)} /> Blood cold storage recorded</label></div>
        <div className="span-2"><Field label="Cold storage note"><input value={coldNote} onChange={e => setColdNote(e.target.value)} maxLength={300} /></Field></div>
        <p className="hosp-form-note span-2">This is a DEMO directory record. Registration does not establish a hospital partnership or verify equipment, services or connectivity.</p>
        {error && <div className="form-error span-2"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions span-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Register hospital'}</button></div>
      </form>
    </Modal>
  );
}
