import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import { Icons } from './Icons';
import { useAuth } from '../auth/AuthContext';

const nav = [
  { to: '/', label: 'Dashboard', icon: Icons.dashboard, end: true },
  { to: '/inventory', label: 'Blood Inventory', icon: Icons.inventory },
  { to: '/requests', label: 'Delivery Requests', icon: Icons.requests },
  { to: '/missions', label: 'Missions', icon: Icons.missions },
  { to: '/tracking', label: 'Live Tracking', icon: Icons.tracking },
  { to: '/cold-chain', label: 'Cold-Chain Monitor', icon: Icons.coldchain },
  { to: '/hospitals', label: 'Hospitals', icon: Icons.hospitals },
  { to: '/aircraft', label: 'Aircraft', icon: Icons.aircraft },
  { to: '/ai', label: 'AI Intelligence', icon: Icons.ai },
  { to: '/reports', label: 'Reports', icon: Icons.reports },
  { to: '/admin', label: 'Administration', icon: Icons.admin },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Collapsed by default (hamburger-first). Selecting a tab opens full-screen content.
  const [menuOpen, setMenuOpen] = useState(false);

  const active = nav.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))) || nav[0];

  useEffect(() => {
    // Ensure route changes never leave the menu overlay stuck open.
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openMenu = () => setMenuOpen(true);
  const closeMenu = () => setMenuOpen(false);
  const goBackToMenu = () => {
    // Back affordance returns user to menu (collapsed-content -> menu overlay).
    setMenuOpen(true);
  };

  return (
    <div className={`app-shell ${menuOpen ? 'menu-open' : 'menu-collapsed'}`}>
      <div className={`sidebar-overlay ${menuOpen ? 'show' : ''}`} onClick={closeMenu} aria-hidden={!menuOpen} />

      <aside className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="Primary navigation" aria-hidden={!menuOpen}>
        <div className="brand">
          <div className="brand-mark"><Logo size={54} /></div>
          <div className="brand-text">
            <div className="brand-name">Penrose</div>
            <div className="brand-sub">Intelligent Medical Aerial Logistics</div>
          </div>
          <button className="icon-btn sidebar-close" onClick={closeMenu} aria-label="Close menu" title="Close menu">
            <Icons.close size={20} />
          </button>
        </div>

        <nav className="nav" aria-label="Modules">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                <span className="nav-icon"><Icon /></span>
                <span className="nav-label">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="online"><span className="dot-online" /> System Online</div>
          <div>v1.0.0</div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn hamburger-btn" onClick={openMenu} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="primary-nav" title="Open menu">
              <Icons.menu size={22} />
            </button>
            <button className="back-btn" onClick={goBackToMenu} aria-label="Back to menu" title="Back to menu">
              <Icons.back size={18} />
              <span>Menu</span>
            </button>
            <div className="welcome">
              <div className="page-context">{active.label}</div>
              <h1>Welcome, {user?.full_name || 'Dr. Majaliwa'}</h1>
              <p>{user?.hospital || 'MUST Teaching Hospital'} - Blood Logistics Control Center</p>
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-date">Mon, 1 Dec 2026</div>
            <button className="notif-btn" aria-label="Notifications" onClick={() => navigate('/alerts')} title="Open alerts">
              <Icons.bell size={22} />
              <span className="notif-badge">3</span>
            </button>
            <div className="user-chip">
              <div className="avatar">{(user?.full_name || 'D').split(' ').map((x) => x[0]).slice(0, 2).join('')}</div>
              <div className="user-meta">
                <div className="user-name">{user?.full_name || 'Dr. Majaliwa'}</div>
                <div className="user-org">{user?.hospital || 'MUST Teaching Hospital'}</div>
              </div>
            </div>
            <button className="btn sm" onClick={logout} title="Sign out" style={{ marginTop: 4 }}>
              <Icons.logout size={15} /> Sign out
            </button>
          </div>
        </header>

        <div className="content" id="primary-nav">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
