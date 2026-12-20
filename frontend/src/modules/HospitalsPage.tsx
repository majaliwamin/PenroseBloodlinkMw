import { useEffect, useState } from 'react';
import { api } from '../api/client';

const empty = { name: '', district: '', region: 'Southern', latitude: -15.8, longitude: 35.0, contact_person: '', contact_phone: '', connected: true, status: 'active', is_demo: true };
export default function HospitalsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [form, setForm] = useState<any>(empty);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const load = () => api<any[]>('/api/hospitals').then(setItems).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const save = async (e: any) => { e.preventDefault(); try { await api('/api/hospitals', { method: 'POST', body: JSON.stringify({ ...form, latitude: Number(form.latitude), longitude: Number(form.longitude) }) }); setShow(false); setForm(empty); load(); } catch (e: any) { setErr(e.message); } };
  return <div className="stack">
    <div className="page-head"><div><h2 className="page-title">Hospitals</h2><p className="page-desc">Registered partner facilities and connectivity. <span className="demo-banner">DEMO PARTNERSHIPS</span></p></div><button className="btn primary" onClick={() => setShow(true)}>+ Register Hospital</button></div>
    {err && <div className="notice danger">{err}</div>}
    <div className="panel"><div className="panel-body table-wrap"><table className="data-table">
      <thead><tr><th>Name</th><th>District</th><th>Region</th><th>Coordinates</th><th>Contact</th><th>Connection</th><th>Status</th></tr></thead>
      <tbody>{items.map(h => (<tr key={h.id}><td style={{ fontWeight: 600 }}>{h.name}</td><td>{h.district}</td><td>{h.region}</td><td className="mono small">{Number(h.latitude).toFixed(4)}, {Number(h.longitude).toFixed(4)}</td><td>{h.contact_person}<div className="small muted">{h.contact_phone}</div></td><td><span className={`status-pill ${h.connected ? 'connected' : 'warning'}`}>{h.connected ? 'Connected' : 'Offline'}</span></td><td><span className={`status-pill ${h.status}`}>{h.status}</span></td></tr>))}
        {items.length === 0 && <tr><td colSpan={7} style={{ padding: 24, color: '#7b8195' }}>No hospitals registered.</td></tr>}</tbody>
    </table></div></div>
    {show && <div className="modal-backdrop" onClick={() => setShow(false)}><div className="modal" onClick={e => e.stopPropagation()}><h3>Register Hospital (DEMO)</h3>
      <form onSubmit={save}><div className="form-grid">
        <div className="field full"><label>Name</label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
        <div className="field"><label>District</label><input className="input" value={form.district} onChange={e => setForm({ ...form, district: e.target.value })} /></div>
        <div className="field"><label>Region</label><input className="input" value={form.region} onChange={e => setForm({ ...form, region: e.target.value })} /></div>
        <div className="field"><label>Latitude</label><input className="input" type="number" step="0.0001" value={form.latitude} onChange={e => setForm({ ...form, latitude: e.target.value })} /></div>
        <div className="field"><label>Longitude</label><input className="input" type="number" step="0.0001" value={form.longitude} onChange={e => setForm({ ...form, longitude: e.target.value })} /></div>
        <div className="field"><label>Contact person</label><input className="input" value={form.contact_person} onChange={e => setForm({ ...form, contact_person: e.target.value })} /></div>
        <div className="field"><label>Contact phone</label><input className="input" value={form.contact_phone} onChange={e => setForm({ ...form, contact_phone: e.target.value })} /></div>
      </div><div className="modal-actions"><button type="button" className="btn" onClick={() => setShow(false)}>Cancel</button><button className="btn primary" type="submit">Save</button></div></form>
    </div></div>}
  </div>;
}
