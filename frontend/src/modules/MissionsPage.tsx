import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function MissionsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [aircraft, setAircraft] = useState<any[]>([]);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState<any>({aircraft_id:'', origin_name:'Blood Bank (Central)', destination_name:'', status:'planned', priority:'routine', distance_km:0, eta_minutes:30, payload_description:'', is_demo:true});
  const load = async () => {
    const [m,a] = await Promise.all([api<any[]>('/api/missions'), api<any[]>('/api/aircraft')]);
    setItems(m); setAircraft(a);
    if (a[0] && !form.aircraft_id) setForm((f:any)=>({...f, aircraft_id:a[0].id}));
  };
  useEffect(()=>{ load().catch(e=>setErr(e.message)); }, []);
  const save = async (e:any) => { e.preventDefault(); setErr('');
    try { await api('/api/missions',{method:'POST', body: JSON.stringify({...form, aircraft_id: form.aircraft_id?Number(form.aircraft_id):null, distance_km:Number(form.distance_km), eta_minutes:Number(form.eta_minutes)})}); setShow(false); await load(); }
    catch(e:any){ setErr(e.message); }
  };
  const setStatus = async (id:number, status:string) => { try { await api(`/api/missions/${id}/status?status=${encodeURIComponent(status)}`,{method:'PATCH'}); await load(); } catch(e:any){ setErr(e.message); } };
  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Missions</h2><p className="page-desc">Plan and track delivery missions. Real dispatch is disabled in demo mode. <span className="demo-banner">DEMO / GROUND-SIM ONLY</span></p></div>
        <button className="btn primary" onClick={()=>setShow(true)}>+ Plan Mission</button>
      </div>
      {err && <div className="notice danger">{err}</div>}
      <div className="notice warn">Safety: aircraft integration is supervisory only. This demo does not issue real flight commands or bypass flight-controller safety mechanisms.</div>
      <div className="panel"><div className="panel-body table-wrap">
        <table className="data-table">
          <thead><tr><th>Mission</th><th>Aircraft</th><th>Route</th><th>Priority</th><th>Distance</th><th>ETA</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {items.map(m => (
              <tr key={m.id}>
                <td className="mono" style={{fontWeight:600}}>{m.mission_code}</td>
                <td>{m.aircraft_registration || '-'}</td>
                <td>{m.origin_name} → {m.destination_name}</td>
                <td><span className={`status-pill ${m.priority}`}>{m.priority}</span></td>
                <td>{m.distance_km} km</td>
                <td>{m.eta_minutes != null ? `${m.eta_minutes} min` : '-'}</td>
                <td><span className={`status-pill ${m.status}`}>{m.status.replace(/_/g,' ')}</span></td>
                <td style={{whiteSpace:'nowrap'}}>
                  {m.status==='planned' && <button className="btn sm" onClick={()=>setStatus(m.id,'in_progress')}>Start (demo)</button>}{' '}
                  {m.status==='in_progress' && <button className="btn sm" onClick={()=>setStatus(m.id,'completed')}>Complete</button>}{' '}
                  {(m.status==='planned'||m.status==='in_progress') && <button className="btn sm" onClick={()=>setStatus(m.id,'aborted')}>Abort</button>}
                </td>
              </tr>
            ))}
            {items.length===0 && <tr><td colSpan={8} style={{padding:24,color:'#7b8195'}}>No missions.</td></tr>}
          </tbody>
        </table>
      </div></div>

      {show && <div className="modal-backdrop" onClick={()=>setShow(false)}><div className="modal" onClick={e=>e.stopPropagation()}>
        <h3>Plan Mission (DEMO)</h3>
        <form onSubmit={save}><div className="form-grid">
          <div className="field"><label>Aircraft</label><select className="input" value={form.aircraft_id} onChange={e=>setForm({...form,aircraft_id:e.target.value})}><option value="">Unassigned</option>{aircraft.map(a=><option key={a.id} value={a.id}>{a.registration} ({a.status})</option>)}</select></div>
          <div className="field"><label>Priority</label><select className="input" value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></div>
          <div className="field"><label>Origin</label><input className="input" value={form.origin_name} onChange={e=>setForm({...form,origin_name:e.target.value})} required/></div>
          <div className="field"><label>Destination</label><input className="input" value={form.destination_name} onChange={e=>setForm({...form,destination_name:e.target.value})} required/></div>
          <div className="field"><label>Distance (km)</label><input className="input" type="number" step="0.1" value={form.distance_km} onChange={e=>setForm({...form,distance_km:e.target.value})}/></div>
          <div className="field"><label>ETA (minutes)</label><input className="input" type="number" value={form.eta_minutes} onChange={e=>setForm({...form,eta_minutes:e.target.value})}/></div>
          <div className="field full"><label>Payload description</label><input className="input" value={form.payload_description} onChange={e=>setForm({...form,payload_description:e.target.value})} placeholder="e.g. 2x PRBC units (DEMO)"/></div>
        </div><div className="modal-actions"><button type="button" className="btn" onClick={()=>setShow(false)}>Cancel</button><button className="btn primary" type="submit">Create Mission</button></div></form>
      </div></div>}
    </div>
  );
}
