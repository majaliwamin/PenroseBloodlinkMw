import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function ReportsPage() {
  const [summary, setSummary] = useState<any>(null);
  const [audit, setAudit] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { Promise.all([api<any>('/api/reports/summary'), api<any[]>('/api/reports/audit?limit=50')]).then(([s, a]) => { setSummary(s); setAudit(a); }).catch(e => setErr(e.message)); }, []);
  return <div className="stack">
    <div className="page-head"><div><h2 className="page-title">Reports</h2><p className="page-desc">Operational reports and audit trail. <span className="demo-banner">DEMO DATA</span></p></div></div>
    {err && <div className="notice danger">{err}</div>}
    {summary && <div className="grid-3">
      <div className="panel"><div className="panel-head"><h3 className="panel-title" style={{ fontSize: 16 }}>Missions</h3></div><div className="panel-body">{Object.entries(summary.missions_by_status).map(([k, v]: any) => (<div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f1f5' }}><span style={{ textTransform: 'capitalize' }}>{k.replace(/_/g, ' ')}</span><strong>{v}</strong></div>))}</div></div>
      <div className="panel"><div className="panel-head"><h3 className="panel-title" style={{ fontSize: 16 }}>Inventory</h3></div><div className="panel-body">{Object.entries(summary.inventory_by_status).map(([k, v]: any) => (<div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f1f5' }}><span style={{ textTransform: 'capitalize' }}>{k.replace(/_/g, ' ')}</span><strong>{v}</strong></div>))}</div></div>
      <div className="panel"><div className="panel-head"><h3 className="panel-title" style={{ fontSize: 16 }}>Requests & Alerts</h3></div><div className="panel-body">
        {Object.entries(summary.requests_by_status).map(([k, v]: any) => (<div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f1f5' }}><span>Request: {k}</span><strong>{v}</strong></div>))}
        <div style={{ height: 8 }} />
        {Object.entries(summary.open_alerts_by_severity).map(([k, v]: any) => (<div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f1f5' }}><span>Open alert: {k}</span><strong>{v}</strong></div>))}
      </div></div>
    </div>}
    <div className="panel"><div className="panel-head"><div><h3 className="panel-title" style={{ fontSize: 16 }}>Audit Trail</h3><p className="panel-sub">Recent system and user actions.</p></div></div>
      <div className="panel-body table-wrap"><table className="data-table"><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>
        {audit.map(a => (<tr key={a.id}><td className="small">{new Date(a.timestamp).toLocaleString()}</td><td>{a.username}</td><td className="mono small">{a.action}</td><td className="small">{a.entity_type} {a.entity_id}</td><td className="small">{a.details}</td></tr>))}
        {audit.length === 0 && <tr><td colSpan={5} style={{ padding: 24, color: '#7b8195' }}>No audit events.</td></tr>}
      </tbody></table></div>
    </div>
  </div>;
}
