import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import { Icon } from '../components/Icons';
import { MapView, type MapRoute } from '../components/MapView';
import { LineChart } from '../components/LineChart';
import { ErrorState, Loading } from '../components/ui';
import { PageLink, alertIcon } from '../components/Layout';

interface KpiInventory { value: number; delta: number; unit: string; note: string }
interface ColdCompartment {
  id: string; label: string; product: string; aircraft_code: string; sensor_id: string; sensor_connected: boolean;
  current_temp_c: number | null; min_c: number; max_c: number; status: string; within_range: boolean;
  readings: { at: string; temp_c: number | null; connected: boolean }[];
}
export interface DashboardData {
  generated_at: string;
  data_label: string;
  kpis: {
    inventory: KpiInventory;
    active_missions: { value: number; of: number; note: string };
    completed_today: { value: number; delta: number; note: string };
    partner_hospitals: { value: number; connected: number; note: string };
  };
  inventory_table: { product: string; label: string; available: number; status: string }[];
  recent_missions: { id: string; ref: string; origin: string; destination: string; origin_short: string; destination_short: string; status: string; completed_at: string; time_label: string }[];
  active_mission: {
    id: string; ref: string; status: string; progress: number; eta_min: number; distance_km: number; priority: string;
    aircraft_code: string; aircraft_name: string; battery_pct: number | null; route: MapRoute | null;
  } | null;
  cold_chain: { overall: string; all_normal: boolean; compartments: ColdCompartment[] };
  alerts: { id: string; at: string; severity: string; category: string; title: string; message: string; source_ref: string; read: boolean }[];
  flags: { demo_mode: boolean; flight_ops_enabled: boolean; real_blood_transport_enabled: boolean };
}

const PRODUCT_ICON: Record<string, { icon: string; cls: string }> = {
  PRBC: { icon: 'dropFilled', cls: 'prod-prbc' },
  PLATELETS: { icon: 'sunFilled', cls: 'prod-plt' },
  PLASMA: { icon: 'dropFilled', cls: 'prod-plasma' },
  WHOLE_BLOOD: { icon: 'dropFilled', cls: 'prod-wb' },
};

function coldDomain(c: ColdCompartment): { domain: [number, number]; ticks: number[] } {
  if (c.max_c <= 10) return { domain: [0, Math.max(10, c.max_c)], ticks: [Math.max(10, c.max_c), 5, 0] };
  const mid = Math.round((c.min_c + c.max_c) / 2);
  return { domain: [c.min_c - 0.001, c.max_c + 0.001], ticks: [c.max_c, mid, c.min_c] };
}

export function DashboardPage() {
  const { data, loading, error, reload } = useApi<DashboardData>('/dashboard');
  const navigate = useNavigate();
  const { user } = useAuth();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);

  if (loading && !data) return <Loading label="Loading dashboard…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const k = data.kpis;
  const active = data.active_mission;
  const canReports = ['control_director', 'dispatcher', 'blood_bank_officer', 'aviation_operator', 'auditor', 'admin'].includes(user?.role ?? '');

  return (
    <div className="dash">
      {/* ---------------- KPI row ---------------- */}
      <div className="kpi-row">
        <button className="kpi kpi-red" onClick={() => navigate('/inventory')} title="Blood Inventory">
          <span className="kpi-icon"><Icon name="dropFilled" size={26} /></span>
          <span className="kpi-text">
            <span className="kpi-title">Blood Inventory</span>
            <span className="kpi-value">{k.inventory.value} <small>{k.inventory.unit}</small></span>
            <span className="kpi-sub good"><span className="up">↑</span> +{k.inventory.delta} since yesterday</span>
          </span>
          <Icon name="chevronRight" size={20} className="kpi-arrow" />
        </button>
        <button className="kpi kpi-blue" onClick={() => navigate('/missions')} title="Active Missions">
          <span className="kpi-icon"><Icon name="droneFilled" size={26} /></span>
          <span className="kpi-text">
            <span className="kpi-title">Active Missions</span>
            <span className="kpi-value">{k.active_missions.value}</span>
            <span className="kpi-sub">{k.active_missions.note}</span>
          </span>
          <Icon name="chevronRight" size={20} className="kpi-arrow" />
        </button>
        <button className="kpi kpi-green" onClick={() => navigate('/missions')} title="Completed Today">
          <span className="kpi-icon"><Icon name="checkCircle" size={27} strokeWidth={2.2} /></span>
          <span className="kpi-text">
            <span className="kpi-title">Completed Today</span>
            <span className="kpi-value">{k.completed_today.value}</span>
            <span className="kpi-sub good"><span className="up">↑</span> {k.completed_today.delta >= 0 ? '+' : ''}{k.completed_today.delta} vs yesterday</span>
          </span>
          <Icon name="chevronRight" size={20} className="kpi-arrow" />
        </button>
        <button className="kpi kpi-purple" onClick={() => navigate('/hospitals')} title="Partner Hospitals">
          <span className="kpi-icon"><Icon name="hospital" size={26} strokeWidth={2} /></span>
          <span className="kpi-text">
            <span className="kpi-title">Partner Hospitals</span>
            <span className="kpi-value">{k.partner_hospitals.value}</span>
            <span className="kpi-sub purple">{k.partner_hospitals.note}</span>
          </span>
          <Icon name="chevronRight" size={20} className="kpi-arrow" />
        </button>
      </div>

      {/* ---------------- Middle row: map + cold chain ---------------- */}
      <div className="dash-mid">
        <section className="panel-card map-card">
          <header className="card-head dark">
            <span className="head-title"><span className="dot-green" /> Live Tracking</span>
            <PageLink to="/tracking">View All</PageLink>
          </header>
          <div className="map-body">
            <MapView
              route={active?.route ?? null}
              aircraftName={active?.aircraft_name}
              aircraftCode={active?.aircraft_code}
              status={active?.status}
              etaMin={active?.eta_min}
              distanceKm={active?.distance_km}
            />
          </div>
        </section>

        <section className="panel-card cold-card">
          <header className="card-head dark">
            <span className="head-title"><Icon name="thermometer" size={18} /> Cold-Chain Status</span>
            <span className="head-right">
              <span className={`pill ${data.cold_chain.all_normal ? 'pill-ok' : 'pill-crit'}`}>{data.cold_chain.overall}</span>
              <PageLink to="/cold-chain">View Details</PageLink>
            </span>
          </header>
          <div className="cold-body">
            {data.cold_chain.compartments.map((c) => {
              const dom = coldDomain(c);
              const color = c.product === 'PRBC' ? '#2f6fe0' : '#8b3ddf';
              return (
                <div key={c.id} className="cold-col">
                  <div className="cold-head">
                    <span className={`cold-ic ${c.product === 'PRBC' ? 'cold-ic-rbc' : 'cold-ic-plt'}`}>
                      <Icon name={c.product === 'PRBC' ? 'dropFilled' : 'sunFilled'} size={22} />
                    </span>
                    <span className="cold-name">{c.label.replace(' Compartment', ' Compartment')}</span>
                  </div>
                  <div className="cold-value">
                    {c.current_temp_c === null || !c.sensor_connected ? '—' : c.current_temp_c.toFixed(1)} <span>°C</span>
                  </div>
                  <div className={`cold-range ${c.within_range ? 'ok' : 'bad'}`}>
                    <span className="check-dot"><Icon name={c.within_range ? 'checkCircle' : 'alertCircle'} size={16} /></span>
                    {c.within_range ? `Within range (${c.min_c % 1 === 0 ? c.min_c.toFixed(0) : c.min_c}–${c.max_c % 1 === 0 ? c.max_c.toFixed(0) : c.max_c}°C)` : `Out of range (${c.min_c}–${c.max_c}°C)`}
                  </div>
                  <LineChart points={c.readings} domain={dom.domain} ticks={dom.ticks} color={color} height={104} />
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* ---------------- Lower row: inventory, missions, alerts ---------------- */}
      <div className="dash-low">
        <section className="panel-card list-card">
          <header className="card-head dark">
            <span className="head-title"><Icon name="drop" size={18} /> Blood Inventory</span>
            <PageLink to="/inventory">View Details</PageLink>
          </header>
          <div className="list-body">
            <div className="inv-head-row">
              <span>Product</span><span>Available</span><span className="center">Status</span>
            </div>
            {data.inventory_table.map((row) => {
              const ic = PRODUCT_ICON[row.product] ?? PRODUCT_ICON.PRBC;
              return (
                <div className="inv-row" key={row.product}>
                  <span className="inv-prod"><span className={`prod-ic ${ic.cls}`}><Icon name={ic.icon} size={17} /></span>{row.label}</span>
                  <span className="inv-qty">{row.available} units</span>
                  <span className="center"><span className={`pill ${row.status === 'Good' ? 'pill-ok' : row.status === 'Watch' ? 'pill-warn' : 'pill-crit'}`}>{row.status}</span></span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel-card list-card">
          <header className="card-head dark">
            <span className="head-title"><Icon name="drone" size={18} /> Recent Missions</span>
            <PageLink to="/missions">View All</PageLink>
          </header>
          <div className="list-body">
            <div className="mis-head-row">
              <span>ID</span><span>From → To</span><span className="center">Status</span><span className="right">Time</span>
            </div>
            {data.recent_missions.map((m) => (
              <div className="mis-row" key={m.id} onClick={() => navigate('/missions')} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') navigate('/missions'); }}>
                <span className="mis-id">{m.ref}</span>
                <span className="mis-route" title={`${m.origin} → ${m.destination}`}>{m.origin_short} → {m.destination_short}</span>
                <span className="center"><span className="pill pill-ok">Completed</span></span>
                <span className="right mis-time">{m.time_label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel-card list-card">
          <header className="card-head dark">
            <span className="head-title"><Icon name="bell" size={18} /> Alerts &amp; Notifications</span>
            <PageLink to="/tracking">View All</PageLink>
          </header>
          <div className="list-body alerts-body">
            {data.alerts.map((a) => {
              const ic = alertIcon(a.severity);
              const target = a.category === 'mission' ? '/missions' : a.category === 'coldchain' ? '/cold-chain' : a.category === 'request' ? '/requests' : a.category === 'aircraft' ? '/aircraft' : '/inventory';
              return (
                <div className={`alert-row${a.read ? '' : ' unread'}`} key={a.id} role="button" tabIndex={0} onClick={() => navigate(target)}
                  onKeyDown={(e) => { if (e.key === 'Enter') navigate(target); }}>
                  <span className={`alert-ic ${ic.cls}`}><Icon name={ic.icon} size={18} /></span>
                  <span className="alert-title">{a.title}</span>
                  <span className="alert-time">{timeAgo(a.at, now)}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {canReports && (
        <div className="dash-foot">
          <span>All figures are DEMO data · Real flights and real blood transport are disabled</span>
          <PageLink to="/reports">Open reports</PageLink>
        </div>
      )}
      {data.flags.flight_ops_enabled && <div className="sr-only">Flight ops flag unexpectedly enabled</div>}
    </div>
  );
}
