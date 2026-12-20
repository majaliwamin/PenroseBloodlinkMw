import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts';

export default function ColdChainPage() {
  const [comps, setComps] = useState<any[]>([]);
  const [readings, setReadings] = useState<Record<number, any[]>>({});
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const c = await api<any[]>('/api/cold-chain/compartments');
    setComps(c);
    const entries = await Promise.all(c.map(async (x:any) => [x.id, await api<any[]>(`/api/cold-chain/compartments/${x.id}/readings?limit=20`)] as const));
    const map: Record<number, any[]> = {};
    entries.forEach(([id, rs]) => { map[id] = [...rs].reverse().map((r:any)=>({ ...r, time: new Date(r.recorded_at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) })); });
    setReadings(map);
  };
  useEffect(()=>{ load().catch(e=>setErr(e.message)); }, []);

  const simulate = async (id:number, mode:string) => {
    setErr(''); setMsg('');
    try { const r:any = await api(`/api/cold-chain/compartments/${id}/simulate?mode=${mode}`, {method:'POST'}); setMsg(`Simulation applied (${mode}). Status: ${r.status}.`); await load(); }
    catch(e:any){ setErr(e.message); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Cold-Chain Monitor</h2><p className="page-desc">Independent compartment monitoring, temperature history, and breach/sensor alerts. <span className="demo-banner">DEMO SENSORS</span></p></div>
        <button className="btn" onClick={()=>load()}>Refresh</button>
      </div>
      <div className="notice warn">Safety note: temperature profiles shown are demo defaults. Clinical transport profiles (ranges, hold times, handling) must be approved by transfusion medicine experts before real use.</div>
      {err && <div className="notice danger">{err}</div>}
      {msg && <div className="notice">{msg}</div>}
      <div className="grid-2">
        {comps.map(c => (
          <div className="panel" key={c.id}>
            <div className="panel-head">
              <div>
                <h3 className="panel-title" style={{fontSize:16}}>{c.aircraft_registration} — {c.name}</h3>
                <p className="panel-sub">Product: {c.product_type} · Sensor: <span className="mono">{c.sensor_id}</span></p>
              </div>
              <span className={`status-pill ${c.status}`}>{c.status.replace('_',' ')}</span>
            </div>
            <div className="panel-body">
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'end', marginBottom:12}}>
                <div>
                  <div style={{fontSize:12,color:'#7b8195'}}>Current temperature</div>
                  <div style={{fontSize:30, fontWeight:700, color: c.status==='normal'?'#2f9a6a': c.status==='warning'?'#d9a043':'#df4d5c'}}>{c.current_temp_c != null ? `${Number(c.current_temp_c).toFixed(1)} °C` : 'No reading'}</div>
                  <div className="small muted">Target range: {c.target_min_c}–{c.target_max_c} °C</div>
                </div>
                <div className="small muted">Last reading: {c.last_reading_at ? new Date(c.last_reading_at).toLocaleString() : '-'}</div>
              </div>
              <div style={{height:220, background:'#fafafd', border:'1px solid #eff0f4', borderRadius:8, padding:'8px 6px 0 0'}}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={readings[c.id] || []} margin={{top:10,right:10,left:-10,bottom:0}}>
                    <CartesianGrid stroke="#ececf1" vertical={false} />
                    <XAxis dataKey="time" tick={{fontSize:10, fill:'#99a0b2'}} />
                    <YAxis tick={{fontSize:10, fill:'#99a0b2'}} domain={['dataMin - 2','dataMax + 2']} />
                    <Tooltip />
                    <ReferenceLine y={c.target_min_c} stroke="#d9a043" strokeDasharray="4 4" />
                    <ReferenceLine y={c.target_max_c} stroke="#d9a043" strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="temperature_c" stroke="#5a86d8" strokeWidth={2} dot={false} name="Temp (°C)" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="toolbar" style={{marginTop:12}}>
                <button className="btn sm" onClick={()=>simulate(c.id,'normal')}>Simulate Normal</button>
                <button className="btn sm" onClick={()=>simulate(c.id,'breach_high')}>Simulate High Breach</button>
                <button className="btn sm" onClick={()=>simulate(c.id,'breach_low')}>Simulate Low Breach</button>
                <button className="btn sm danger" onClick={()=>simulate(c.id,'sensor_disconnect')}>Simulate Sensor Disconnect</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
