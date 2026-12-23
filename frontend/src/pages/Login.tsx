import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { errorMessage, apiGet, type AuthOptions } from '../lib/api';
import { Logo } from '../components/Logo';
import { Icon } from '../components/Icons';

interface DemoAccount {
  username: string;
  display_name: string;
  role: string;
  role_label: string;
  hospital_name: string;
  initials: string;
  demo_password: string;
}

export function LoginPage() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };
  const [username, setUsername] = useState('dr.majaliwa');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<DemoAccount[] | null>(null);
  const [acctError, setAcctError] = useState('');
  const [authOptions, setAuthOptions] = useState<AuthOptions | null>(null);
  const [optionsError, setOptionsError] = useState('');

  useEffect(() => {
    apiGet<AuthOptions>('/auth/options')
      .then(setAuthOptions)
      .catch((err: unknown) => setOptionsError(errorMessage(err)));
  }, []);

  if (!loading && user) return <Navigate to={location.state?.from ?? '/'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate(location.state?.from ?? '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const loadAccounts = async () => {
    setAcctError('');
    try {
      const list = await apiGet<DemoAccount[]>('/auth/demo-accounts');
      setAccounts(list);
    } catch (err) {
      setAcctError(errorMessage(err));
    }
  };

  return (
    <div className="login-page">
      <div className="login-brand">
        <Logo size={128} idPrefix="login" />
        <h1>Penrose <span>BloodlinkMw</span></h1>
        <p className="login-tag">Intelligent Medical Aerial Logistics</p>
        <p className="login-sub">MUST Teaching Hospital – Blood Logistics Control Center</p>
        <ul className="login-points">
          <li><Icon name="shield" size={16} /> DEMO data only. No real aircraft, temperatures, blood or hospital partnership.</li>
          <li><Icon name="lock" size={16} /> Real flights and real blood transport are disabled.</li>
          <li><Icon name="sparkles" size={16} /> AI is advisory only and never releases blood or commands flights.</li>
        </ul>
      </div>
      <div className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <h2>Sign in</h2>
          {optionsError && <div className="form-error" role="alert"><Icon name="alertCircle" size={16} /> Sign-in configuration unavailable: {optionsError}</div>}
          {!authOptions && !optionsError && <p className="login-hint">Loading sign-in options…</p>}
          {authOptions?.auth_mode === 'oidc' && authOptions.oidc_login_enabled && (
            <>
              <p className="login-hint">Sign in with your organization's identity provider.</p>
              <a className="btn btn-primary btn-block" href="/api/auth/oidc/login">Continue with organization SSO</a>
            </>
          )}
          {authOptions?.auth_mode === 'oidc' && !authOptions.oidc_login_enabled && (
            <div className="form-error" role="alert">Organization sign-in is not configured. Contact the system administrator.</div>
          )}
          {authOptions?.auth_mode === 'local' && <>
          <p className="login-hint">Use a DEMO account to explore the control centre.</p>
          <label className="field">
            <span className="field-label">Username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <div className="form-error" role="alert"><Icon name="alertCircle" size={16} /> {error}</div>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>

          <div className="login-demo">
            <button type="button" className="link-btn" onClick={loadAccounts} disabled={accounts !== null}>
              {accounts ? 'DEMO accounts (password: demo1234)' : 'Show DEMO accounts'}
            </button>
            {acctError && <div className="form-error"><Icon name="alertCircle" size={16} /> Cannot load demo accounts. Is the backend running? {acctError}</div>}
            {accounts && (
              <div className="demo-accounts">
                {accounts.map((a) => (
                  <button key={a.username} type="button" className="demo-account" onClick={() => { setUsername(a.username); setPassword(a.demo_password); }}>
                    <span className="avatar small">{a.initials}</span>
                    <span>
                      <strong>{a.display_name}</strong>
                      <em>{a.role_label}{a.hospital_name ? ` · ${a.hospital_name}` : ''}</em>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          </>}
        </form>
        <p className="login-foot">Penrose BloodlinkMw v1.0.0 · Engineering foundation with DEMO data</p>
      </div>
    </div>
  );
}
