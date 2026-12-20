import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export default function AdminPage() {
  const { user } = useAuth();
  const [config, setConfig] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      try {
        if (user?.role === 'admin') {
          const [c, u] = await Promise.all([api<any>('/api/admin/config'), api<any[]>('/api/admin/users')]);
          setConfig(c); setUsers(u);
        } else {
          setErr('Administration details are available to admin users only. You are signed in as a non-admin role (RBAC enforced).');
        }
      } catch (e: any) { setErr(e.message); }
    })();
  }, [user]);
  return <div className="stack">
    <div className="page-head"><div><h2 className="page-title">Administration</h2><p className="page-desc">Users, roles, system configuration, and safety controls.</p></div></div>
    {err && <div className="notice warn">{err}</div>}
    {config && <div className="grid-2">
      <div className="panel"><div className="panel-head"><h3 className="panel-title" style={{ fontSize: 16 }}>System Configuration</h3></div><div className="panel-body">
        {Object.entries(config).map(([k, v]: any) => (<div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid #f0f1f5' }}><span className="small muted">{k}</span><strong className="small" style={{ textAlign: 'right' }}>{String(v)}</strong></div>))}
      </div></div>
      <div className="panel"><div className="panel-head"><h3 className="panel-title" style={{ fontSize: 16 }}>Safety Controls (Enforced)</h3></div><div className="panel-body stack" style={{ gap: 10 }}>
        <div className="notice">Real dispatch enabled: <strong>false</strong></div>
        <div className="notice">Real blood transport enabled: <strong>false</strong></div>
        <div className="notice">Aircraft integration mode: <strong>supervisory_only</strong></div>
        <div className="notice">AI mode: <strong>advisory_only</strong> (no autonomous release/compatibility/safety override)</div>
        <div className="notice warn">Clinical transport profiles must be approved by transfusion medicine experts before real use.</div>
      </div></div>
    </div>}
    {users.length > 0 && <div className="panel"><div className="panel-head"><h3 className="panel-title" style={{ fontSize: 16 }}>Users & Roles (RBAC)</h3></div><div className="panel-body table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Hospital</th><th>Active</th></tr></thead><tbody>
      {users.map(u => (<tr key={u.id}><td style={{ fontWeight: 600 }}>{u.full_name}</td><td className="mono">{u.username}</td><td><span className="status-pill info">{u.role}</span></td><td>{u.hospital}</td><td>{u.is_active ? 'Yes' : 'No'}</td></tr>))}
    </tbody></table></div></div>}
  </div>;
}
