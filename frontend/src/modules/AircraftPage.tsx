import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function AircraftPage() {
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const load = () => api<any[]>('/api/aircraft').then(setItems).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const setStatus = async (id: number, status: string) => { try { await api(`/api/aircraft/${id}/status?status=${encodeURIComponent(status)}`, { method: 'PATCH' }); load(); } catch (e: any) { setErr(e.message); } };
  return <div className="stack">
    <div className="page-head"><div><h2 className="page-title">Aircraft</h2><p className="page-desc">Drone fleet, status, battery, and maintenance. Integration is supervisory only. <span className="demo-banner">DEMO FLEET</span></p></div></div>
    <div className="notice warn">Safety: no flight-controller bypass. No unauthorised flight commands. Real flights remain disabled until aviation/clinical/engineering/institutional approvals and validations are obtained.</div>
    {err && <div className="notice danger">{err}</div>}
    <div className="panel"><div className="panel-body table-wrap"><table className="data-table">
      <thead><tr><th>Registration</th><th>Model</th><th>Manufacturer</th><th>Status</th><th>Battery</th><th>Payload</th><th>Home Base</th><th>Actions</th></tr></thead>
      <tbody>{items.map(a => (<tr key={a.id}>
        <td className="mono" style={{ fontWeight: 700 }}>{a.registration}</td><td>{a.model}</td><td>{a.manufacturer}</td>
        <td><span className={`status-pill ${a.status}`}>{a.status.replace('_', ' ')}</span></td>
        <td><span style={{ fontWeight: 700, color: a.battery_percent < 30 ? '#df4d5c' : a.battery_percent < 60 ? '#d9a043' : '#2f9a6a' }}>{a.battery_percent}%</span></td>
        <td>{a.max_payload_kg} kg</td><td>{a.home_base}</td>
        <td style={{ whiteSpace: 'nowrap' }}>
          <button className="btn sm" onClick={() => setStatus(a.id, 'available')}>Available</button>{' '}
          <button className="btn sm" onClick={() => setStatus(a.id, 'charging')}>Charging</button>{' '}
          <button className="btn sm" onClick={() => setStatus(a.id, 'maintenance')}>Maintenance</button>
        </td>
      </tr>))}
        {items.length === 0 && <tr><td colSpan={8} style={{ padding: 24, color: '#7b8195' }}>No aircraft.</td></tr>}</tbody>
    </table></div></div>
    <div className="panel"><div className="panel-head"><div><h3 className="panel-title" style={{ fontSize: 16 }}>Carrier Configuration (Initial)</h3><p className="panel-sub">Two independent enclosed compartments per aircraft.</p></div></div>
      <div className="panel-body grid-2">
        <div className="card" style={{ padding: 16, boxShadow: 'none' }}><div style={{ fontWeight: 700, marginBottom: 6 }}>Compartment 1 — Packed Red Blood Cells</div><div className="small muted">Independent sensor, independent temperature range/status/history/alerts, payload traceability. Default demo range 2–10°C (subject to expert approval).</div></div>
        <div className="card" style={{ padding: 16, boxShadow: 'none' }}><div style={{ fontWeight: 700, marginBottom: 6 }}>Compartment 2 — Platelets</div><div className="small muted">Independent sensor, independent temperature range/status/history/alerts, payload traceability. Default demo range 20–24°C (subject to expert approval). No assumption of identical storage/transport to PRBC.</div></div>
      </div>
    </div>
  </div>;
}
