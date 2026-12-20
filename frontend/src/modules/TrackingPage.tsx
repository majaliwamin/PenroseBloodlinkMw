import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function TrackingPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const load = () => api<any>('/api/tracking/live').then(setData).catch(e=>setErr(e.message));
  useEffect(()=>{ load(); const t=setInterval(load, 10000); return ()=>clearInterval(t); }, []);
  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Live Tracking</h2><p className="page-desc">Map view of active missions and connected facilities. <span className="demo-banner">DEMO TRACKING - NOT REAL TELEMETRY</span></p></div>
        <button className="btn" onClick={load}>Refresh</button>
      </div>
      {err && <div className="notice danger">{err}</div>}
      <div className="grid-2">
        <div className="panel">
          <div className="panel-head"><div><h3 className="panel-title" style={{fontSize:16}}>Operational Map (Demo)</h3><p className="panel-sub">Schematic view; coordinates are demo anchors for Malawi facilities.</p></div></div>
          <div className="panel-body">
            <div className="map-wrap" style={{height:420}}>
              <svg className="map-svg" viewBox="0 0 1000 520" preserveAspectRatio="none">
                <rect width="1000" height="520" fill="#eef3f8" />
                <defs><pattern id="g2" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0L0 0 0 100" fill="none" stroke="#dfe6ee"/></pattern></defs>
                <rect width="1000" height="520" fill="url(#g2)"/>
                <path d="M0 420 C 140 390, 260 430, 420 360 S 700 240, 1000 300" fill="none" stroke="#d7dde7" strokeWidth="20"/>
                <path d="M180 0 L 300 180 L 520 220 L 620 520" fill="none" stroke="#dbe2ea" strokeWidth="10"/>
                <ellipse cx="760" cy="340" rx="140" ry="80" fill="#dfeade" opacity="0.8"/>
                {[
                  {name:'Blood Bank', x:260, y:360, color:'#2f3560'},
                  {name:'QECH', x:760, y:170, color:'#e34a57'},
                  {name:'MUST', x:560, y:300, color:'#5a86d8'},
                  {name:'Ndirande', x:360, y:420, color:'#5a86d8'},
                  {name:'Chiradzulu', x:620, y:420, color:'#5a86d8'},
                  {name:'Mzuzu', x:820, y:80, color:'#5a86d8'},
                ].map(p=> (
                  <g key={p.name} transform={`translate(${p.x},${p.y})`}>
                    <circle r="10" fill={p.color} opacity="0.9"/>
                    <circle r="3" fill="#fff"/>
                    <text x="14" y="4" fontSize="12" fill="#556" fontFamily="Manrope, sans-serif">{p.name}</text>
                  </g>
                ))}
                <path d="M260 360 C 380 330, 560 250, 640 220 S 720 180, 760 170" fill="none" stroke="#d86b76" strokeWidth="3" strokeDasharray="8 8"/>
                <g transform="translate(600,235)">
                  <circle r="18" fill="#fff" stroke="#d9dce6" strokeWidth="1.5"/>
                  <g fill="none" stroke="#5a6078" strokeWidth="1.6" strokeLinecap="round">
                    <circle cx="0" cy="0" r="2.5" fill="#5a6078" stroke="none" />
                    <path d="M0-2.5V-8M0 2.5V8M-2.5 0H-8M2.5 0H8" /><path d="M-6-6l2 2M6-6l-2 2M-6 6l2-2M6 6l-2-2" />
                  </g>
                </g>
              </svg>
              <div className="map-overlay">
                <div className="label">Active mission (demo)</div>
                <div className="dest">{data?.missions?.[0]?.aircraft_registration || 'PB-001'} → {data?.missions?.[0]?.destination?.name || 'QECH'}</div>
                <div className="meta"><span>ETA: <strong style={{color:'#3b4055'}}>{data?.missions?.[0]?.eta_minutes ?? 12} min</strong></span><span>↗ {data?.missions?.[0]?.distance_km ?? 8.6} km</span></div>
              </div>
            </div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><div><h3 className="panel-title" style={{fontSize:16}}>Active Missions</h3><p className="panel-sub">Live mission telemetry is simulated in demo mode.</p></div></div>
          <div className="panel-body">
            {(data?.missions || []).length === 0 && <div className="notice">No active missions.</div>}
            <div className="stack">
              {(data?.missions || []).map((m:any) => (
                <div key={m.mission_code} className="card" style={{padding:14, boxShadow:'none'}}>
                  <div style={{display:'flex', justifyContent:'space-between', gap:10, marginBottom:8}}>
                    <div style={{fontWeight:700}}>{m.mission_code} · {m.aircraft_registration}</div>
                    <span className="status-pill in_progress">In progress</span>
                  </div>
                  <div className="small muted" style={{marginBottom:6}}>{m.origin.name} → {m.destination.name}</div>
                  <div className="small">ETA <strong>{m.eta_minutes} min</strong> · Distance <strong>{m.distance_km} km</strong></div>
                  <div className="small muted" style={{marginTop:6}}>Position (demo): {m.position.lat.toFixed(4)}, {m.position.lng.toFixed(4)}</div>
                </div>
              ))}
            </div>
            <div style={{marginTop:16}}>
              <h4 style={{margin:'0 0 8px', fontSize:14, color:'#3f4560'}}>Connected Facilities</h4>
              <div className="stack" style={{gap:8}}>
                {(data?.hospitals || []).map((h:any)=>(
                  <div key={h.id} style={{display:'flex', justifyContent:'space-between', fontSize:13, padding:'8px 0', borderBottom:'1px solid #f0f1f5'}}>
                    <span>{h.name}</span><span className={`status-pill ${h.connected?'connected':'warning'}`}>{h.connected?'Connected':'Offline'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
