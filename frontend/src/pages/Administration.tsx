import { useState, type FormEvent } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { api, apiPatch, apiPost, apiPut, errorMessage, type User } from '../lib/api';
import { dateTime, timeAgo } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Field, Loading, Modal, StatusPill, Toast } from '../components/ui';

type Tab = 'users' | 'audit' | 'settings' | 'questions';

interface AuditEntry { id: string; at: string; actor_name: string; role: string; action: string; entity: string; entity_id: string; detail: string }
interface RoleInfo { id: string; label: string; description: string }
interface OpenQuestion { id: string; area: string; question: string; why: string; owner: string; status: string }

export function AdministrationPage() {
  const { user } = useAuth();
  const isAdmin = hasRole(user, ['admin']);
  const [tab, setTab] = useState<Tab>(isAdmin ? 'users' : 'audit');
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const notify = (msg: string, tone: 'info' | 'error' | 'ok' = 'ok') => setToast({ msg, tone });
  const tabs: { id: Tab; label: string }[] = [
    ...(isAdmin ? [{ id: 'users' as Tab, label: 'Users & Roles' }] : []),
    { id: 'audit', label: 'Audit Trail' },
    { id: 'settings', label: 'Settings & Safety Flags' },
    { id: 'questions', label: 'Open Questions' },
  ];

  return (
    <div className="page">
      <Banner tone="demo">Administration changes are recorded in the audit trail. All records are <strong>DEMO data</strong>.</Banner>
      <div className="chip-tabs page-tabs" role="tablist">
        {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={`chip${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>
      {tab === 'users' && isAdmin && <UsersTab notify={notify} />}
      {tab === 'audit' && <AuditTab />}
      {tab === 'settings' && <SettingsTab />}
      {tab === 'questions' && <QuestionsTab />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

function UsersTab({ notify }: { notify: (msg: string, tone?: 'info' | 'error' | 'ok') => void }) {
  const usersApi = useApi<{ users: User[] }>('/admin/users');
  const rolesApi = useApi<{ roles: RoleInfo[]; matrix: { action: string; roles: string[] }[] }>('/admin/roles');
  const hospitalsApi = useApi<{ hospitals: { id: string; name: string }[] }>('/hospitals');
  const authOptionsApi = useApi<{ oidc_configured: boolean }>('/auth/options');
  const [showNew, setShowNew] = useState(false);
  const [linkingUser, setLinkingUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleActive = async (u: User) => {
    setBusy(true);
    try {
      await apiPatch(`/admin/users/${u.id}`, { active: !u.active });
      notify(`${u.display_name} ${u.active ? 'deactivated' : 'activated'}.`);
      usersApi.reload();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleOidcIdentity = async (u: User) => {
    if (u.oidc_linked && !window.confirm(`Unlink the OIDC identity for ${u.display_name}? This revokes their active sessions.`)) return;
    setBusy(true);
    try {
      if (u.oidc_linked) {
        await api(`/admin/users/${u.id}/oidc-identity`, { method: 'DELETE' });
        notify(`OIDC identity unlinked for ${u.display_name}.`);
        usersApi.reload();
      } else {
        setLinkingUser(u);
      }
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card
        title="Users"
        actions={<><button className="btn" onClick={usersApi.reload}><Icon name="refresh" size={15} /> Refresh</button><button className="btn btn-primary" onClick={() => setShowNew(true)}><Icon name="plus" size={15} /> Add user</button></>}
        noPad
      >
        {usersApi.loading && !usersApi.data && <Loading />}
        {usersApi.error && !usersApi.data && <ErrorState message={usersApi.error} onRetry={usersApi.reload} />}
        {usersApi.data && (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>User</th><th>Username</th><th>Role</th><th>Hospital</th><th>State</th><th>OIDC</th><th /></tr></thead>
              <tbody>
                {usersApi.data.users.map((u) => (
                  <tr key={u.id}>
                    <td><span className="avatar small">{u.initials}</span> <strong>{u.display_name}</strong><div className="sub-text">{u.title}</div></td>
                    <td className="mono">{u.username}</td>
                    <td>{u.role_label}</td>
                    <td>{u.hospital_name || '—'}</td>
                    <td><StatusPill status={u.active ? 'Active' : 'Inactive'} tone={u.active ? 'ok' : 'crit'} /></td>
                    <td><StatusPill status={u.oidc_linked ? 'Linked' : 'Not linked'} tone={u.oidc_linked ? 'ok' : 'neutral'} /></td>
                    <td className="right">
                      {(authOptionsApi.data?.oidc_configured || u.oidc_linked) && <button className="btn btn-sm" disabled={busy} onClick={() => void toggleOidcIdentity(u)}>{u.oidc_linked ? 'Unlink OIDC' : 'Link OIDC'}</button>}
                      {' '}
                      <button className="btn btn-sm" disabled={busy} onClick={() => toggleActive(u)}>{u.active ? 'Deactivate' : 'Activate'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Role permission matrix">
        {rolesApi.loading && <Loading />}
        {rolesApi.data && (
          <>
            <div className="roles-grid">
              {rolesApi.data.roles.map((r) => (
                <div key={r.id} className="role-card"><strong>{r.label}</strong><p>{r.description}</p></div>
              ))}
            </div>
            <div className="table-wrap">
              <table className="data-table compact">
                <thead><tr><th>Action</th><th>Allowed roles</th></tr></thead>
                <tbody>
                  {rolesApi.data.matrix.map((row) => (
                    <tr key={row.action}><td>{row.action}</td><td>{row.roles.length === 0 ? <span className="pill pill-crit">No role</span> : row.roles.join(', ')}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {showNew && <NewUserModal roles={rolesApi.data?.roles ?? []} hospitals={hospitalsApi.data?.hospitals ?? []} onClose={() => setShowNew(false)} onDone={(msg) => { setShowNew(false); notify(msg); usersApi.reload(); }} />}
      {linkingUser && <LinkOidcModal user={linkingUser} onClose={() => setLinkingUser(null)} onDone={() => { const name = linkingUser.display_name; setLinkingUser(null); notify(`OIDC identity linked for ${name}.`); usersApi.reload(); }} />}
    </>
  );
}

function LinkOidcModal({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const [subject, setSubject] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiPut(`/admin/users/${user.id}/oidc-identity`, { subject });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Link OIDC identity: ${user.display_name}`} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Provider subject (sub)" hint="Copy the stable sub claim from the trusted identity provider. Email addresses are not used for account matching.">
          <input value={subject} onChange={(e) => setSubject(e.target.value)} required minLength={1} maxLength={512} />
        </Field>
        {error && <div className="form-error"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Linking…' : 'Link identity'}</button>
        </div>
      </form>
    </Modal>
  );
}

function NewUserModal({ roles, hospitals, onClose, onDone }: { roles: RoleInfo[]; hospitals: { id: string; name: string }[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState('dispatcher');
  const [hospitalId, setHospitalId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiPost<User>('/admin/users', { username, display_name: name, title, role, hospital_id: role === 'hospital_clinician' ? hospitalId || null : null, password });
      onDone(`User ${res.username} created (${res.role_label}).`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Add user (DEMO account)" onClose={onClose}>
      <form className="form-grid two" onSubmit={submit}>
        <Field label="Username"><input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required minLength={3} maxLength={32} pattern="[a-z0-9._-]{3,32}" placeholder="e.g. qech.nurse" /></Field>
        <Field label="Display name"><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} /></Field>
        <Field label="Job title"><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} /></Field>
        <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>
        {role === 'hospital_clinician' && (
          <div className="span-2"><Field label="Linked hospital"><select value={hospitalId} onChange={(e) => setHospitalId(e.target.value)} required><option value="">Select hospital…</option>{hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field></div>
        )}
        <div className="span-2"><Field label="Temporary password" hint="At least 8 characters. Demo accounts use demo1234."><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={72} /></Field></div>
        {error && <div className="form-error span-2"><Icon name="alertCircle" size={15} /> {error}</div>}
        <div className="modal-actions span-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create user'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AuditTab() {
  const [action, setAction] = useState('');
  const { data, loading, error, reload } = useApi<{ entries: AuditEntry[]; actions: string[] }>(`/admin/audit?limit=150${action ? `&action=${action}` : ''}`);
  return (
    <Card
      title="Audit trail"
      actions={
        <>
          <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filter by action">
            <option value="">All actions</option>
            {(data?.actions ?? []).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Refresh</button>
        </>
      }
      noPad
    >
      {loading && !data && <Loading />}
      {error && !data && <ErrorState message={error} onRetry={reload} />}
      {data && data.entries.length === 0 && <EmptyState title="No audit entries" icon="shield" />}
      {data && data.entries.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Time</th><th>Actor</th><th>Role</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead>
            <tbody>
              {data.entries.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{dateTime(e.at)}</td>
                  <td>{e.actor_name}</td>
                  <td>{e.role}</td>
                  <td><span className="mono">{e.action}</span></td>
                  <td>{e.entity}{e.entity_id ? <span className="sub-text"> {e.entity_id}</span> : null}</td>
                  <td>{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function SettingsTab() {
  const { data, loading, error, reload } = useApi<{ settings: { key: string; value: string; description: string }[]; flags: Record<string, unknown>; note: string }>('/admin/settings');
  const isAdmin = hasRole(useAuth().user, ['admin']);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);

  const reset = async () => {
    setBusy(true);
    try {
      await apiPost('/admin/demo-reset');
      setToast({ msg: 'DEMO dataset reset. Sign in again if your session expired.', tone: 'ok' });
      setConfirming(false);
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <>
      <Card title="Settings and safety flags">
        <p className="hint">{data.note}</p>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Key</th><th>Value</th><th>Description</th></tr></thead>
            <tbody>
              {data.settings.map((s) => (
                <tr key={s.key}><td className="mono">{s.key}</td><td><StatusPill status={s.value} tone={s.value === 'false' || s.value === 'true' ? (s.value === 'false' ? 'neutral' : 'ok') : 'info'} /></td><td>{s.description}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {isAdmin && (
        <Card title="Demo data reset">
          <p className="hint">Reloads the DEMO dataset (users, hospitals, units, requests, missions, readings, alerts). Use this to restore the reference dashboard values after testing. Existing sessions must sign in again.</p>
          <div className="btn-row">
            {!confirming ? (
              <button className="btn btn-danger" onClick={() => setConfirming(true)}>Reset DEMO data…</button>
            ) : (
              <>
                <button className="btn btn-danger" disabled={busy} onClick={reset}>{busy ? 'Resetting…' : 'Yes, reset DEMO data'}</button>
                <button className="btn" onClick={() => setConfirming(false)}>Cancel</button>
              </>
            )}
          </div>
        </Card>
      )}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </>
  );
}

function QuestionsTab() {
  const { data, loading, error, reload } = useApi<{ open_questions: OpenQuestion[]; note: string }>('/admin/open-questions');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <Card title={`Open questions for expert review (${data.open_questions.length})`}>
      <p className="hint">{data.note}</p>
      <div className="oq-list">
        {data.open_questions.map((q) => (
          <div key={q.id} className="oq-item">
            <div className="oq-head"><span className="mono">{q.id}</span><strong>{q.area}</strong><StatusPill status={q.status} tone="warn" /></div>
            <p className="oq-q">{q.question}</p>
            <p className="hint">Why it matters: {q.why}</p>
            <p className="hint">Owner: {q.owner}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

export const _adminHelpers = { timeAgo };
