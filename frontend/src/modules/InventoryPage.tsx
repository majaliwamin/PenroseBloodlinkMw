import { useEffect, useState } from 'react';
import { api } from '../api/client';

type Unit = { id:number; unit_code:string; product_type:string; blood_group:string; rh:string; volume_ml:number; status:string; hospital_id?:number; expires_at?:string; is_demo:boolean; notes:string };

const empty = { unit_code:'', product_type:'PRBC', blood_group:'O+', rh:'+', volume_ml:450, status:'available', is_demo:true, notes:'' };

export default function InventoryPage() {
  const [items, setItems] = useState<Unit[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [show, setShow] = useState(false);
  const [form, setForm] = useState<any>(empty);
  const [err, setErr] = useState('');
  const load = async () => {
    const [u,s] = await Promise.all([api<Unit[]>('/api/inventory/units'), api<any>('/api/inventory/summary')]);
    setItems(u); setSummary(s);
  };
  useEffect(()=>{ load().catch(e=>setErr(e.message)); }, []);
  const filtered = items.filter(i => (!filter || i.product_type===filter) && (!q || (i.unit_code+ ' '+i.blood_group+' '+i.status).toLowerCase().includes(q.toLowerCase())));
  const save = async (e:any) => {
    e.preventDefault(); setErr('');
    try { await api('/api/inventory/units', {method:'POST', body: JSON.stringify(form)}); setShow(false); setForm({...empty, unit_code:`DEMO-NEW-${Date.now().toString().slice(-4)}`}); await load(); }
    catch(e:any){ setErr(e.message); }
  };
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h2 className="page-title">Blood Inventory</h2>
          <p className="page-desc">Track blood units, product types, availability, and traceability. <span className="demo-banner">DEMO DATA</span></p>
        </div>
        <div className="toolbar">
          <input className="input" placeholder="Search unit code / group..." value={q} onChange={e=>setQ(e.target.value)} />
          <select className="input" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="">All products</option>
            <option value="PRBC">PRBC</option><option value="PLATELETS">Platelets</option><option value="PLASMA">Plasma</option><option value="WHOLE_BLOOD">Whole Blood</option>
          </select>
          <button className="btn primary" onClick={()=>{ setForm({...empty, unit_code:`DEMO-PRBC-${Math.floor(Math.random()*900+100)}`}); setShow(true); }}>+ Add Unit</button>
        </div>
      </div>

      {summary && <div className="kpi-row">
        {summary.items.map((s:any)=>(
          <div className="card kpi-card" key={s.product_type} style={{minHeight:100}}>
            <div className="kpi-head"><div className="kpi-label">{s.label}</div><span className={`status-pill ${s.status.toLowerCase()}`}>{s.status}</span></div>
            <div><div className="kpi-value" style={{fontSize:24}}>{s.available} <span style={{fontSize:14,fontWeight:600,color:'#7c8296'}}>available</span></div>
            <div className="kpi-sub"><span className="muted">Reserved {s.reserved} · In transit {s.in_transit} · Total {s.total}</span></div></div>
          </div>
        ))}
      </div>}

      {err && <div className="notice danger">{err}</div>}
      <div className="panel">
        <div className="panel-head"><div><h3 className="panel-title" style={{fontSize:16}}>Blood Units</h3><p className="panel-sub">All units are labelled DEMO. No real blood inventory.</p></div></div>
        <div className="panel-body table-wrap">
          <table className="data-table">
            <thead><tr><th>Unit Code</th><th>Product</th><th>Group</th><th>Volume</th><th>Status</th><th>Expires</th><th>Demo</th></tr></thead>
            <tbody>
              {filtered.map(u => (
                <tr key={u.id}>
                  <td className="mono" style={{fontWeight:600}}>{u.unit_code}</td>
                  <td>{u.product_type}</td>
                  <td>{u.blood_group}</td>
                  <td>{u.volume_ml} ml</td>
                  <td><span className={`status-pill ${u.status}`}>{u.status.replace('_',' ')}</span></td>
                  <td>{u.expires_at ? new Date(u.expires_at).toLocaleDateString() : '-'}</td>
                  <td>{u.is_demo ? <span className="demo-banner">DEMO</span> : ''}</td>
                </tr>
              ))}
              {filtered.length===0 && <tr><td colSpan={7} style={{padding:24,color:'#7b8195'}}>No units found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {show && <div className="modal-backdrop" onClick={()=>setShow(false)}>
        <div className="modal" onClick={e=>e.stopPropagation()}>
          <h3>Add Blood Unit (DEMO)</h3>
          <form onSubmit={save}>
            <div className="form-grid">
              <div className="field"><label>Unit code</label><input className="input" value={form.unit_code} onChange={e=>setForm({...form,unit_code:e.target.value})} required/></div>
              <div className="field"><label>Product type</label><select className="input" value={form.product_type} onChange={e=>setForm({...form,product_type:e.target.value})}><option>PRBC</option><option>PLATELETS</option><option>PLASMA</option><option>WHOLE_BLOOD</option></select></div>
              <div className="field"><label>Blood group</label><input className="input" value={form.blood_group} onChange={e=>setForm({...form,blood_group:e.target.value})}/></div>
              <div className="field"><label>Volume (ml)</label><input className="input" type="number" value={form.volume_ml} onChange={e=>setForm({...form,volume_ml:Number(e.target.value)})}/></div>
              <div className="field"><label>Status</label><select className="input" value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option>available</option><option>reserved</option><option>in_transit</option><option>quarantined</option><option>expired</option></select></div>
              <div className="field"><label>Notes</label><input className="input" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
            </div>
            <div className="modal-actions"><button type="button" className="btn" onClick={()=>setShow(false)}>Cancel</button><button className="btn primary" type="submit">Save Unit</button></div>
          </form>
        </div>
      </div>}
    </div>
  );
}
