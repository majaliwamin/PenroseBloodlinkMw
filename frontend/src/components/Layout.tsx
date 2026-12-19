import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { headerDate, headerTime, timeAgo } from '../lib/format';
import { Logo } from './Logo';
import { Icon } from './Icons';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  roles?: string[];
  end?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: 'home', end: true },
  { to: '/inventory', label: 'Blood Inventory', icon: 'drop' },
  { to: '/requests', label: 'Delivery Requests', icon: 'clipboard' },
  { to: '/missions', label: 'Missions', icon: 'drone' },
  { to: '/tracking', label: 'Live Tracking', icon: 'pin' },
  { to: '/cold-chain', label: 'Cold-Chain Monitor', icon: 'thermometer' },
  { to: '/hospitals', label: 'Hospitals', icon: 'hospital' },
  { to: '/aircraft', label: 'Aircraft', icon: 'plane' },
  { to: '/garage', label: 'Garage', icon: 'wrench' },
  { to: '/ai', label: 'AI Intelligence', icon: 'sparkles' },
  { to: '/reports', label: 'Reports', icon: 'bars', roles: ['control_director', 'dispatcher', 'blood_bank_officer', 'aviation_operator', 'auditor', 'admin'] },
  { to: '/administration', label: 'Administration', icon: 'gear', roles: ['admin', 'auditor', 'control_director'] },
];

const PAGE_META: Record<string, { title: string; sub: string }> = {
  '/inventory': { title: 'Blood Inventory', sub: 'Unit-level blood stock and traceability · DEMO data' },
  '/requests': { title: 'Delivery Requests', sub: 'Hospital requests, review and mission assignment · DEMO data' },
  '/missions': { title: 'Missions', sub: 'Planning, payload manifest, approvals and DEMO flight simulation' },
  '/tracking': { title: 'Live Tracking', sub: 'DEMO telemetry from the demo aircraft adapters · No real aircraft connected' },
  '/cold-chain': { title: 'Cold-Chain Monitor', sub: 'Two independent carrier compartments per aircraft · DEMO sensor readings' },
  '/hospitals': { title: 'Hospitals', sub: 'Partner hospital directory and registration · All records are DEMO data' },
  '/aircraft': { title: 'Aircraft', sub: 'Two-compartment medical carrier fleet and maintenance · All records are DEMO data' },
  '/garage': { title: 'Garage', sub: 'Virtual engineering · 3D conceptual drone and component review' },
  '/ai': { title: 'AI Intelligence', sub: 'Advisory analytics only. The AI never releases blood, decides compatibility or commands flights.' },
  '/reports': { title: 'Reports', sub: 'Operational reports and CSV export · DEMO data' },
  '/administration': { title: 'Administration', sub: 'Users, roles, audit trail, settings and open expert-review questions' },
};

interface AlertRow {
  id: string;
  at: string;
  severity: string;
  category: string;
  title: string;
  message: string;
  source_ref: string;
  read: boolean;
}

const ALERT_ROUTE: Record<string, string> = {
  mission: '/missions', coldchain: '/cold-chain', request: '/requests', aircraft: '/aircraft', inventory: '/inventory', system: '/',
};

const ALERT_ICON: Record<string, { icon: string; cls: string }> = {
  warning: { icon: 'warning', cls: 'ic-warn' },
  critical: { icon: 'alertCircle', cls: 'ic-crit' },
  success: { icon: 'checkCircle', cls: 'ic-ok' },
  info: { icon: 'info', cls: 'ic-info' },
};

export function alertIcon(severity: string) {
  return ALERT_ICON[severity] ?? ALERT_ICON.info;
}

export function AppLayout() {
  const { user, logout, publicDemo } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);
  const opener=useRef<HTMLButtonElement>(null);
  const close=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!drawer)return;
    close.current?.focus();
    function escape(e:KeyboardEvent){if(e.key==='Escape')setDrawer(false)}
    window.addEventListener('keydown',escape);
    return ()=>{window.removeEventListener('keydown',escape);opener.current?.focus()};
  },[drawer]);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const topRef = useRef<HTMLDivElement>(null);

  const alertsApi = useApi<{ alerts: AlertRow[]; unread: number }>('/alerts?limit=8');

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    setDrawer(false);
    setBellOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    alertsApi.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (topRef.current && !topRef.current.contains(e.target as Node)) {
        setBellOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (!user) return null;
  const isDashboard = location.pathname === '/';
  const meta = PAGE_META[location.pathname] ?? { title: 'Penrose BloodlinkMw', sub: 'Intelligent Medical Aerial Logistics' };
  const alerts = alertsApi.data?.alerts ?? [];
  const unread = alertsApi.data?.unread ?? 0;

  const openAlert = async (a: AlertRow) => {
    setBellOpen(false);
    if (!publicDemo && !a.read) {
      try {
        await apiPost(`/alerts/${a.id}/read`);
        alertsApi.reload();
      } catch (e) {
        console.error(errorMessage(e));
      }
    }
    navigate(ALERT_ROUTE[a.category] ?? '/');
  };

  const readAll = async () => {
    try {
      await apiPost('/alerts/read-all');
      alertsApi.reload();
    } catch (e) {
      console.error(errorMessage(e));
    }
  };

  const visibleNav = NAV_ITEMS.filter((n) => hasRole(user, n.roles));

  return (
    <div className="app-shell">
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
      <aside id="navigation" className={`sidebar${drawer ? ' open' : ''}`} aria-label="Main navigation">
        <button className="drawer-close" ref={close} aria-label="Close navigation" onClick={()=>setDrawer(false)}>×</button>
        <div className="side-logo">
          <Logo size={92} idPrefix="side" />
          <div className="logo-line1">Penrose</div>
          <div className="logo-line2">Bloodlink<span>Mw</span></div>
          <div className="logo-sub">Intelligent Medical<br />Aerial Logistics</div>
        </div>
        <div className="side-divider" />
        <nav className="nav">
          {visibleNav.map((item) => (
            <NavLink key={item.to} onClick={()=>setDrawer(false)} to={item.to} end={item.end} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-status"><span className="dot-green" /> System Online</div>
          <div className="side-ver">v1.0.0 · DEMO</div>
        </div>
      </aside>

      <div className="main" inert={drawer}>
        <header className="topbar">
          <div className="topbar-left">
            <button ref={opener} aria-expanded={drawer} aria-controls="navigation" className="icon-btn hamburger" onClick={() => setDrawer(true)} aria-label="Open navigation"><Icon name="menu" size={20} /></button>
            <button className="btn" aria-label="Back" onClick={()=>{if(window.history.state?.idx>0)navigate(-1);else if(isDashboard)setDrawer(true);else navigate('/',{replace:true})}}>←<span className="back-label"> Back</span></button>
            <div>
              <h1 className="page-title">{isDashboard ? `Welcome, ${user.display_name}` : meta.title}</h1>
              <div className="page-sub">{isDashboard ? 'MUST Teaching Hospital – Blood Logistics Control Center' : meta.sub}</div>
            </div>
          </div>
          <div className="topbar-right" ref={topRef}>
            <span className="demo-chip" title="All records in this application are DEMO data.">{publicDemo ? "PUBLIC DEMO · READ ONLY" : "DEMO DATA"}</span>
            <div className="topbar-date">
              <Icon name="calendar" size={19} />
              <span>{headerDate(now)}</span>
              <span className="topbar-time">{headerTime(now)}</span>
            </div>
            <div className="pop-wrap">
              <button className="bell-btn" onClick={() => { setBellOpen((v) => !v); setProfileOpen(false); if (!bellOpen) alertsApi.reload(); }} aria-label={`Notifications, ${unread} unread`}>
                <Icon name="bell" size={21} />
                {unread > 0 && <span className="bell-badge">{unread}</span>}
              </button>
              {bellOpen && (
                <div className="popover bell-pop" role="menu">
                  <div className="pop-head">
                    <strong>Alerts &amp; Notifications</strong>
                    {!publicDemo && <button className="link-btn" onClick={readAll} disabled={unread === 0}>Mark all read</button>}
                  </div>
                  <div className="pop-list">
                    {alertsApi.loading && <div className="pop-empty">Loading…</div>}
                    {alertsApi.error && <div className="pop-empty pop-error">{alertsApi.error}</div>}
                    {!alertsApi.loading && !alertsApi.error && alerts.length === 0 && <div className="pop-empty">No alerts.</div>}
                    {alerts.map((a) => {
                      const ic = alertIcon(a.severity);
                      return (
                        <button key={a.id} className={`pop-alert${a.read ? '' : ' unread'}`} onClick={() => openAlert(a)}>
                          <span className={`alert-ic ${ic.cls}`}><Icon name={ic.icon} size={17} /></span>
                          <span className="pop-alert-text">
                            <strong>{a.title}</strong>
                            <em>{a.message}</em>
                          </span>
                          <span className="pop-time">{timeAgo(a.at, now.getTime())}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="pop-wrap">
              <button className="profile-btn" onClick={() => { setProfileOpen((v) => !v); setBellOpen(false); }} aria-label="Account menu">
                <span className="avatar">{user.initials}</span>
                <Icon name="chevronDown" size={15} />
              </button>
              {profileOpen && (
                <div className="popover profile-pop">
                  <div className="prof-name">{user.display_name}</div>
                  <div className="prof-role">{user.role_label}</div>
                  {user.hospital_name && <div className="prof-hosp">{user.hospital_name}</div>}
                  <div className="prof-sep" />
                  <button className="prof-item" onClick={() => { setProfileOpen(false); navigate('/administration'); }}>
                    <Icon name="gear" size={16} /> Administration
                  </button>
                  {!publicDemo && <button className="prof-item danger" onClick={() => { logout(); navigate('/login'); }}>
                    <Icon name="logout" size={16} /> Sign out
                  </button>}
                </div>
              )}
            </div>
          </div>
        </header>
        <Outlet />
      </div>
    </div>
  );
}

export function PageLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link className="view-link" to={to}>{children} <Icon name="arrowRight" size={14} /></Link>;
}
