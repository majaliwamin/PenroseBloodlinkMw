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
  { to: '/mobile-simulator', label: 'Mobile Field Simulator', icon: 'pin' },
  { to: '/virtual-flight', label: 'Virtual Flight Control', icon: 'drone' },
  { to: '/cold-chain', label: 'Cold-Chain Monitor', icon: 'thermometer' },
  { to: '/hospitals', label: 'Hospitals', icon: 'hospital' },
  { to: '/aircraft', label: 'Aircraft', icon: 'plane' },
  { to: '/garage', label: 'Garage', icon: 'wrench' },
  { to: '/ai', label: 'AI Intelligence', icon: 'sparkles' },
  { to: '/reports', label: 'Reports', icon: 'bars', roles: ['control_director', 'dispatcher', 'blood_bank_officer', 'aviation_operator', 'auditor', 'admin'] },
  { to: '/evidence', label: 'Evidence & Readiness', icon: 'shield', roles: ['admin', 'aviation_operator', 'dispatcher', 'blood_bank_officer', 'hospital_clinician'] },
  { to: '/administration', label: 'Administration', icon: 'gear', roles: ['admin', 'auditor', 'control_director'] },
];

const PAGE_META: Record<string, { title: string; sub: string }> = {
  '/inventory': { title: 'Blood Inventory', sub: 'Unit-level blood stock and traceability' },
  '/requests': { title: 'Delivery Requests', sub: 'Hospital requests, review and mission assignment' },
  '/missions': { title: 'Missions', sub: 'Planning, payload manifest and approvals' },
  '/tracking': { title: 'Live Tracking', sub: 'Aircraft telemetry and route monitoring' },
  '/mobile-simulator': { title: 'Mobile Field Simulator', sub: 'Phone GPS, altitude and movement sensors · Experimental field measurements' },
  '/virtual-flight': { title: 'Virtual Flight Control', sub: 'Computer and paired-phone controls · Software simulation only' },
  '/cold-chain': { title: 'Cold-Chain Monitor', sub: 'Two independent carrier compartments per aircraft' },
  '/hospitals': { title: 'Hospitals', sub: 'Partner hospital directory and registration' },
  '/aircraft': { title: 'Aircraft', sub: 'Two-compartment medical carrier fleet and maintenance' },
  '/garage': { title: 'Garage', sub: 'Virtual engineering · 3D conceptual drone and component review' },
  '/ai': { title: 'AI Intelligence', sub: 'Advisory analytics only. The AI never releases blood, decides compatibility or commands flights.' },
  '/reports': { title: 'Reports', sub: 'Operational reports and CSV export' },
  '/administration': { title: 'Administration', sub: 'Users, roles, audit trail, settings and open expert-review questions' },
  '/evidence': { title: 'Evidence & Readiness', sub: 'Blood custody, hardware metadata and non-authorising mission readiness evidence' },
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
  const { user, logout, publicDemo, developmentMode } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return window.localStorage.getItem('bloodlink-theme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  const activeUser = user ?? {
    id: 'guest',
    username: 'guest',
    display_name: 'Guest',
    title: 'Dashboard Access',
    role: 'admin',
    role_label: 'Dashboard Access',
    hospital_id: null,
    hospital_name: '',
    initials: 'G',
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('bloodlink-theme', theme); } catch { /* storage may be unavailable */ }
  }, [theme]);
  const topRef = useRef<HTMLDivElement>(null);

  const alertsApi = useApi<{ alerts: AlertRow[]; unread: number }>('/alerts?limit=8');

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    // Selecting a tab/page opens content full-screen and hides menu.
    setDrawer(false);
    setBellOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    // Refresh alerts occasionally; avoid refetching on every tab switch.
    const t = window.setInterval(() => alertsApi.reload(), 60000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const isDashboard = location.pathname === '/';
  const flightFocus = location.pathname === '/virtual-flight';
  const compactSidebar = sidebarCollapsed && !flightFocus;
  const meta = PAGE_META[location.pathname] ?? { title: 'Penrose BloodlinkMw', sub: 'Intelligent Medical Aerial Logistics' };
  const visibleNav = NAV_ITEMS.filter((n) => hasRole(activeUser, n.roles));
  const navGroups = [
    { title: 'Overview', items: visibleNav.filter(n => n.to === '/') },
    { title: 'Blood operations', items: visibleNav.filter(n => ['/inventory', '/requests', '/hospitals'].includes(n.to)) },
    { title: 'Flight operations', items: visibleNav.filter(n => ['/missions', '/tracking', '/mobile-simulator', '/virtual-flight', '/cold-chain', '/aircraft', '/garage'].includes(n.to)) },
    { title: 'Intelligence & administration', items: visibleNav.filter(n => ['/ai', '/reports', '/evidence', '/administration'].includes(n.to)) },
  ].filter(group => group.items.length > 0);
  const activeNav = visibleNav.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)));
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

  return (
    <div className={`app-shell${drawer ? ' menu-open' : ''}${compactSidebar ? ' sidebar-collapsed' : ''}${flightFocus ? ' flight-focus' : ''}`}>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-label="Close menu" />}
      <aside className={`sidebar${drawer ? ' open' : ''}${compactSidebar ? ' collapsed' : ''}`} aria-label="Main navigation" aria-hidden={flightFocus&&!drawer} inert={flightFocus&&!drawer}>
        <div className="side-logo">
          <button className="icon-btn side-close" onClick={() => setDrawer(false)} aria-label="Close menu" title="Close menu">
            <Icon name="close" size={20} />
          </button>
          <Logo size={42} idPrefix="side" />
          <div className="side-brand-copy">
            <div className="logo-wordmark">Penrose <strong>Bloodlink<span>Mw</span></strong></div>
            <div className="logo-sub">Intelligent Medical Aerial Logistics</div>
          </div>
        </div>
        <div className="side-divider" />
        <nav className="nav" aria-label="Application modules">
          {navGroups.map(group => (
            <section className="nav-group" key={group.title} aria-label={group.title}>
              <div className="nav-group-title">{group.title}</div>
              {group.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} title={compactSidebar ? item.label : undefined} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={() => setDrawer(false)}>
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </section>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-status"><span className="dot-green" /> <span>System Online</span></div>
          <button className="sidebar-collapse" type="button" onClick={() => flightFocus?setDrawer(false):setSidebarCollapsed(v => !v)} aria-label={compactSidebar ? 'Expand sidebar' : 'Collapse sidebar'} title={compactSidebar ? 'Expand sidebar' : 'Collapse sidebar'}>
            <Icon name="chevronRight" size={16} /><span>{compactSidebar ? 'Expand menu' : 'Collapse menu'}</span>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn hamburger" onClick={() => { if (flightFocus || window.matchMedia('(max-width: 760px)').matches) setDrawer(v=>!v); else setSidebarCollapsed(v => !v); }} aria-label={drawer ? 'Close menu' : flightFocus || compactSidebar ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={flightFocus ? drawer : drawer || !compactSidebar} title="Toggle navigation"><Icon name="menu" size={20} /></button>
            <div>
              {!isDashboard && activeNav && <div className="page-context">{activeNav.label}</div>}
              <h1 className="page-title">{isDashboard ? `Welcome, ${activeUser.display_name}` : meta.title}</h1>
              <div className="page-sub">{isDashboard ? 'MUST Teaching Hospital – Blood Logistics Control Center' : meta.sub}</div>
            </div>
          </div>
          <div className="topbar-right" ref={topRef}>
            <button className="theme-toggle" type="button" onClick={() => setTheme((v) => v === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'night' : 'day'} mode`} title={`Switch to ${theme === 'light' ? 'Night' : 'Day'} mode`}>
              <Icon name={theme === 'light' ? 'moon' : 'sun'} size={19} />
              <span>{theme === 'light' ? 'Night' : 'Day'}</span>
            </button>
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
                <span className="avatar">{activeUser.initials}</span>
                <Icon name="chevronDown" size={15} />
              </button>
              {profileOpen && (
                <div className="popover profile-pop">
                  <div className="prof-name">{activeUser.display_name}</div>
                  <div className="prof-role">{activeUser.role_label}</div>
                  {activeUser.hospital_name && <div className="prof-hosp">{activeUser.hospital_name}</div>}
                  <div className="prof-sep" />
                  <button className="prof-item" onClick={() => { setProfileOpen(false); navigate('/administration'); }}>
                    <Icon name="gear" size={16} /> Administration
                  </button>
                  {user && !publicDemo && !developmentMode && <button className="prof-item danger" onClick={() => { logout(); navigate('/'); }}>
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

