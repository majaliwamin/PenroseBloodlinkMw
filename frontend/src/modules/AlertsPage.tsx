import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function AlertsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const load = () => api<any[]>('/api/alerts').then(setItems).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const act = async (id: number, kind: 'ack' | 'resolve') => { await api(`/api/alerts/${id}/${kind}`, { method: 'PATCH' }); load(); };
  return <div className="stack">
    <div className="page-head"><div><h2 className="page-title">Alerts & Notifications</h2><p className="page-desc">Operational alerts across missions, cold chain, aircraft, and requests. <span className="demo-banner">DEMO</span></p></div><button className="btn" onClick={load}>Refresh</button></div>
    {err && <div className="notice danger">{err}</div>}
    <div className="panel"><div className="panel-body table-wrap"><table className="data-table"><thead><tr><th>Severity</th><th>Category</th><th>Title</th><th>Message</th><th>Status</th><th>Time</th><th>Actions</th></tr></thead><tbody>
      {items.map(a => (<tr key={a.id}>
        <td><span className={`status-pill ${a.severity === 'critical' ? 'critical' : a.severity === 'warning' ? 'warning' : 'info'}`}>{a.severity}</span></td>
        <td>{a.category}</td><td style={{ fontWeight: 600 }}>{a.title}</td><td className="small">{a.message}</td>
        <td><span className={`status-pill ${a.status === 'open' ? 'pending' : a.status}`}>{a.status}</span></td>
        <td className="small">{new Date(a.created_at).toLocaleString()}</td>
        <td style={{ whiteSpace: 'nowrap' }}>{a.status === 'open' && <button className="btn sm" onClick={() => act(a.id, 'ack')}>Acknowledge</button>}{' '}{a.status !== 'resolved' && <button className="btn sm" onClick={() => act(a.id, 'resolve')}>Resolve</button>}</td>
      </tr>))}
      {items.length === 0 && <tr><td colSpan={7} style={{ padding: 24, color: '#7b8195' }}>No alerts.</td></tr>}
    </tbody></table></div></div>
  </div>;
}
