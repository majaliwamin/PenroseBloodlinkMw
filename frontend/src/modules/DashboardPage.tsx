import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Icons } from '../components/Icons';

function timeAgo(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  const mins = Math.max(1, Math.round((Date.now() - d) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins/60); if (hrs < 24) return `${hrs} hr ago`;
  return `${Math.round(hrs/24)} d ago`;
}

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<any>('/api/dashboard/summary').then(setData).catch(e=>setErr(e.message)).finally(()=>setLoading(false));
  }, []);

  if (loading) return <div className="card" style={{padding:24}}>Loading dashboard…</div>;
  if (err) return <div className="card" style={{padding:24}}><div className="notice danger">Failed to load dashboard: {err}</div></div>;
  if (!data) return null;

  const k = data.kpis;
  const inv = data.inventory || [];
  const missions = data.recent_missions || [];
  const alerts = data.alerts || [];
  const cold = data.cold_chain || [];
  const tracking = data.tracking;
  const rbc = cold.find((c:any)=>c.product_type==='PRBC') || cold[0];
  const plt = cold.find((c:any)=>c.product_type==='PLATELETS') || cold[1];

  return (
    <div style={{display:'flex', flexDirection:'column', gap:18}}>
      <div className="kpi-row">
        <div className="card kpi-card">
          <div className="kpi-head">
            <div className="kpi-label">Blood Inventory</div>
            <div className="kpi-icon red"><Icons.drop size={20} /></div>
          </div>
          <div>
            <div className="kpi-value">{k.blood_inventory_units} Units</div>
            <div className="kpi-sub"><span className="up">↗ +{k.blood_inventory_delta_since_yesterday}</span> <span className="muted">since yesterday</span></div>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-head">
            <div className="kpi-label">Live Tracking</div>
            <div className="kpi-icon blue"><Icons.tracking size={20} /></div>
          </div>
          <div>
            <div className="kpi-value">{k.active_missions} Active Missions</div>
            <div className="kpi-sub"><span className="muted">of {k.total_drones} drones</span></div>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-head">
            <div className="kpi-label">Missions Completed Today</div>
            <div className="kpi-icon amber"><Icons.clock size={20} /></div>
          </div>
          <div>
            <div className="kpi-value">{k.completed_today}</div>
            <div className="kpi-sub"><span className="up">↗ +{k.completed_today_delta_vs_yesterday}</span> <span className="muted">vs yesterday</span></div>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-head">
            <div className="kpi-label">Partner Hospitals</div>
            <div className="kpi-icon green"><Icons.hospitals size={20} /></div>
          </div>
          <div>
            <div className="kpi-value">{k.partner_hospitals}</div>
            <div className="kpi-sub"><span className="muted">All connected</span></div>
          </div>
        </div>
      </div>

      <div className="mid-row">
        <div className="panel map-card">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Live Tracking</h2>
              <p className="panel-sub">Blood Bank</p>
            </div>
            <div className="panel-link" style={{gap:10}}>
              <span style={{fontWeight:600, color:'#5f667c'}}>10:24</span>
              <span style={{color:'#8a90a3'}}>Active Missions</span>
            </div>
          </div>
          <div className="panel-body">
            <div className="map-wrap">
              <svg className="map-svg" viewBox="0 0 1000 420" preserveAspectRatio="none">
                <defs>
                  <pattern id="grid" width="120" height="120" patternUnits="userSpaceOnUse">
                    <path d="M 120 0 L 0 0 0 120" fill="none" stroke="#dfe6ee" strokeWidth="1"/>
                  </pattern>
                </defs>
                <rect width="1000" height="420" fill="#eef3f8" />
                <rect width="1000" height="420" fill="url(#grid)" />
                {/* roads / terrain hints */}
                <path d="M0 340 C 120 320, 220 360, 360 300 S 620 210, 760 250 S 920 310, 1000 280" fill="none" stroke="#d7dde7" strokeWidth="18" />
                <path d="M180 0 L 260 120 L 420 160 L 520 420" fill="none" stroke="#dbe2ea" strokeWidth="10" />
                <path d="M520 0 L 560 120 L 760 180 L 860 420" fill="none" stroke="#dbe2ea" strokeWidth="10" />
                <path d="M0 180 C 160 170, 280 120, 420 160 S 700 260, 1000 200" fill="none" stroke="#e3e8ef" strokeWidth="8" />
                {/* park/areas */}
                <ellipse cx="760" cy="280" rx="120" ry="70" fill="#dfeade" opacity="0.8" />
                <ellipse cx="300" cy="130" rx="90" ry="55" fill="#e4ebe2" opacity="0.8" />
                <path d="M650 360 C 720 330, 820 340, 900 390 L 760 420 Z" fill="#dce7d8" opacity="0.7" />

                {/* route */}
                <path d="M250 290 C 350 270, 470 240, 560 200 S 700 150, 770 145" fill="none" stroke="#d86b76" strokeWidth="3" strokeDasharray="8 8" />
                {/* origin */}
                <g transform="translate(250,290)">
                  <circle r="16" fill="#2f3560" />
                  <path d="M-5 0 l3 3 7-8" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <text x="20" y="5" fontSize="13" fill="#5a6075" fontFamily="Manrope, sans-serif">Blood Bank</text>
                </g>
                {/* destination */}
                <g transform="translate(770,145)">
                  <path d="M0-18c-8 0-14 6-14 14 0 10 14 24 14 24s14-14 14-24c0-8-6-14-14-14z" fill="#e34a57" />
                  <circle cy="-4" r="5" fill="#fff" />
                </g>
                {/* drone */}
                <g transform="translate(560,200)">
                  <circle r="18" fill="#fff" stroke="#d9dce6" strokeWidth="1.5" />
                  <g fill="none" stroke="#5a6078" strokeWidth="1.6" strokeLinecap="round">
                    <circle cx="0" cy="0" r="2.5" fill="#5a6078" stroke="none" />
                    <path d="M0-2.5V-8M0 2.5V8M-2.5 0H-8M2.5 0H8" />
                    <path d="M-6-6l2 2M6-6l-2 2M-6 6l2-2M6 6l-2-2" />
                  </g>
                </g>
              </svg>
              <div className="map-overlay">
                <div className="label">Queen Elizabeth Central Hospital</div>
                <div className="dest">Drone #{tracking?.aircraft_registration || 'PB-001'}</div>
                <div className="meta">
                  <span>ETA: <strong style={{color:'#3b4055'}}>{tracking?.eta_minutes ?? 12} min</strong></span>
                  <span>↗ {tracking?.distance_km ?? 8.6} km</span>
                </div>
              </div>
              <div className="map-legend">
                <div className="legend-row"><span className="legend-line" /> Active route</div>
                <div className="legend-row"><span className="legend-dot" style={{background:'#2f3560'}} /> Origin</div>
                <div className="legend-row"><span className="legend-dot" style={{background:'#e34a57'}} /> Destination</div>
              </div>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Cold-Chain Status</h2>
              <p className="panel-sub">Real-time payload temperatures</p>
            </div>
          </div>
          <div className="panel-body">
            <div className="cc-rows" style={{gap:20}}>
              <div style={{paddingBottom:16, borderBottom:'1px solid #eff0f4'}}>
                <div className="cc-row">
                  <div>
                    <div className="cc-name">{rbc?.name || 'RBC Compartment'}</div>
                    <div className="cc-range">Within range ({rbc?.target_min_c ?? 2}-{rbc?.target_max_c ?? 10}°C)</div>
                  </div>
                  <div className={`cc-val ${rbc?.status==='warning'?'warn': rbc?.status==='breach'||rbc?.status==='sensor_disconnected'?'breach':''}`}>
                    {(rbc?.current_temp_c ?? 4.1).toFixed(1)} °C
                  </div>
                </div>
              </div>
              <div style={{paddingBottom:8}}>
                <div className="cc-row">
                  <div>
                    <div className="cc-name">{plt?.name || 'Platelet Compartment'}</div>
                    <div className="cc-range">Within range ({plt?.target_min_c ?? 20}-{plt?.target_max_c ?? 24}°C)</div>
                  </div>
                  <div className={`cc-val ${plt?.status==='warning'?'warn': plt?.status==='breach'||plt?.status==='sensor_disconnected'?'breach':''}`}>
                    {(plt?.current_temp_c ?? 22.8).toFixed(1)} °C
                  </div>
                </div>
              </div>
              <div style={{marginTop:10, padding:'12px 0 0', borderTop:'1px solid #eff0f4', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
                <div style={{fontSize:12, color:'#7d8397'}}>Sensors reporting normally <span className="demo-banner" style={{marginLeft:8}}>DEMO</span></div>
                <Link className="panel-link" to="/cold-chain">View Details →</Link>
              </div>
              <div style={{marginTop:8}}>
                <div style={{height:170, background:'#fafafd', border:'1px solid #eff0f4', borderRadius:8, padding:'10px 10px 0 10px'}}>
                  <svg viewBox="0 0 400 140" width="100%" height="150" preserveAspectRatio="none">
                    <line x1="30" y1="10" x2="390" y2="10" stroke="#ececf1" />
                    <line x1="30" y1="45" x2="390" y2="45" stroke="#ececf1" />
                    <line x1="30" y1="80" x2="390" y2="80" stroke="#ececf1" />
                    <line x1="30" y1="115" x2="390" y2="115" stroke="#ececf1" />
                    <text x="6" y="14" fontSize="9" fill="#9aa0b2">24</text>
                    <text x="6" y="49" fontSize="9" fill="#9aa0b2">22</text>
                    <text x="6" y="84" fontSize="9" fill="#9aa0b2">10</text>
                    <text x="10" y="119" fontSize="9" fill="#9aa0b2">5</text>
                    <polyline points="40,82 90,78 140,80 190,76 240,79 290,74 340,78 380,76" fill="none" stroke="#5a86d8" strokeWidth="2" />
                    <polyline points="40,48 90,44 140,46 190,50 240,45 290,42 340,46 380,44" fill="none" stroke="#d9a043" strokeWidth="2" />
                    {['08:00','08:30','09:00','09:30','10:00','10:30'].map((t,i)=>(
                      <text key={t} x={45 + i*62} y="135" fontSize="8" fill="#9aa0b2">{t}</text>
                    ))}
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bottom-row">
        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Blood Inventory</h2>
            <Link className="panel-link" to="/inventory">View All →</Link>
          </div>
          <div className="panel-body" style={{paddingTop:10}}>
            <table className="inv-table">
              <thead><tr><th>Product</th><th>Available</th><th style={{textAlign:'right'}}>Status</th></tr></thead>
              <tbody>
                {inv.map((item:any) => (
                  <tr key={item.product_type}>
                    <td className="inv-name">{item.label}</td>
                    <td className="inv-avail">{item.available_units} units</td>
                    <td style={{textAlign:'right'}}><span className={`pill ${(item.status||'Good').toLowerCase()}`}>{item.status || 'Good'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Recent Missions</h2>
            <Link className="panel-link" to="/missions">View All →</Link>
          </div>
          <div className="panel-body" style={{paddingTop:6}}>
            <div className="mission-list">
              {missions.slice(0,4).map((m:any) => (
                <div className="mission-item" key={m.id}>
                  <div className="mission-icon"><Icons.missions size={16}/></div>
                  <div className="mission-main">
                    <div className="mission-id">{m.mission_code}</div>
                    <div className="mission-route">{m.from} → {m.to}</div>
                  </div>
                  <div className={`mission-status ${String(m.status).toLowerCase()==='completed'?'completed':''}`}>{m.status}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Alerts &amp; Notifications</h2>
            <Link className="panel-link" to="/alerts">View All →</Link>
          </div>
          <div className="panel-body" style={{paddingTop:6}}>
            <div className="alert-list">
              {alerts.slice(0,4).map((a:any) => (
                <div className="alert-item" key={a.id}>
                  <div className={`alert-icon ${a.severity === 'critical' ? 'critical' : a.severity === 'warning' ? 'warning' : a.category === 'mission' && a.title.toLowerCase().includes('completed') ? 'success' : 'info'}`}>
                    {a.severity === 'warning' || a.severity === 'critical' ? <Icons.warning size={14}/> : a.title.toLowerCase().includes('completed') ? <Icons.check size={14}/> : <Icons.info size={14}/>}
                  </div>
                  <div className="alert-main">
                    <div className="alert-title">{a.title}</div>
                    <div className="alert-time">{timeAgo(a.created_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
