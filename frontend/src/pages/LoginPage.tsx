import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Logo from '../components/Logo';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState('dr.majaliwa');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(username, password); nav('/'); }
    catch (err: any) { setError(err.message || 'Login failed'); }
    finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-brand">
          <Logo size={64} />
          <div>
            <div className="brand-name">Penrose BloodlinkMw</div>
            <div className="brand-sub">Intelligent Medical Aerial Logistics</div>
          </div>
        </div>
        <h2 className="login-title">Sign in</h2>
        <p className="login-desc">Secure access to the BloodlinkMw control center. Demo environment — data shown is not real.</p>
        {error && <div className="login-error">{error}</div>}
        <form onSubmit={onSubmit}>
          <div className="field">
            <label>Username</label>
            <input className="input" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" />
          </div>
          <div className="field">
            <label>Password</label>
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
          </div>
          <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <div className="login-meta">
          <div><strong>Demo accounts:</strong></div>
          <div>dr.majaliwa / demo1234 (Hospital Operations)</div>
          <div>admin / admin1234 (Administration)</div>
          <div>dispatcher / demo1234 (Dispatcher)</div>
          <div style={{ marginTop: 8 }}><span className="demo-banner">DEMO MODE</span> No real aircraft, blood inventory, or hospital partnerships.</div>
        </div>
      </div>
    </div>
  );
}
