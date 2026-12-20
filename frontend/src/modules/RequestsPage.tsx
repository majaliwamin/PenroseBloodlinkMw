import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function RequestsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState<any>({requesting_hospital_id:'', product_type:'PRBC', blood_group:'O+', quantity_units:1, priority:'routine', status:'pending', requested_by:'', notes:'', is_demo:true});
  const load = async () => {
    const [r,h] = await Promise.all([api<any[]>('/api/requests'), api<any[]>('/api/hospitals')]);
    setItems(r); setHospitals(h);
    if (h[0] && !form.requesting_hospital_id) setForm((f:any)=>({...f, requesting_hospital_id:h[0].id}));
  };
  useEffect(()=>{ load().catch(e=>setErr(e.message)); }, []);
  const save = async (e:any) => { e.preventDefault(); setErr('');
    try { await api('/api/requests', {method:'POST', body: JSON.stringify({...form, requesting_hospital_id:Number(form.requesting_hospital_id), quantity_units:Number(form.quantity_units)})}); setShow(false); await load(); }
    catch(e:any){ setErr(e.message); }
  };
  const setStatus = async (id:number, status:string) => { await api(`/api/requests/${id}/status?status=${encodeURIComponent(status)}`, {method:'PATCH'}); await load(); };
  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Delivery Requests</h2><p className="page-desc">Hospital blood delivery requests and triage. <span className="demo-banner">DEMO DATA</span></p></div>
        <button className="btn primary" onClick={()=>setShow(true)}>+ New Request</button>
      </div>
      {err && <div className="notice danger">{err}</div>}
      <div className="panel"><div className="panel-body table-wrap">
        <table className="data-table">
          <thead><tr><th>Request</th><th>Hospital</th><th>Product</th><th>Qty</th><th>Priority</th><th>Status</th><th>Requested By</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody>
            {items.map(r => (
              <tr key={r.id}>
                <td className="mono" style={{fontWeight:600}}>{r.request_code}</td>
                <td>{r.requesting_hospital_name || r.requesting_hospital_id}</td>
                <td>{r.product_type} {r.blood_group !== 'Any' ? `(${r.blood_group})` : ''}</td>
                <td>{r.quantity_units}</td>
                <td><span className={`status-pill ${r.priority}`}>{r.priority}</span></td>
                <td><span className={`status-pill ${r.status}`}>{r.status}</span></td>
                <td>{r.requested_by || '-'}</td>
                <td>{new Date(r.created_at).toLocaleString()}</td>
                <td style={{whiteSpace:'nowrap'}}>
                  {r.status==='pending' && <button className="btn sm" onClick={()=>setStatus(r.id,'approved')}>Approve</button>}{' '}
                  {r.status==='approved' && <button className="btn sm" onClick={()=>setStatus(r.id,'assigned')}>Assign</button>}{' '}
                  {r.status!=='fulfilled' && r.status!=='cancelled' && <button className="btn sm" onClick={()=>setStatus(r.id,'cancelled')}>Cancel</button>}
                </td>
              </tr>
            ))}
            {items.length===0 && <tr><td colSpan={9} style={{padding:24,color:'#7b8195'}}>No requests.</td></tr>}
          </tbody>
        </table>
      </div></div>

      {show && <div className="modal-backdrop" onClick={()=>setShow(false)}><div className="modal" onClick={e=>e.stopPropagation()}>
        <h3>New Delivery Request (DEMO)</h3>
        <form onSubmit={save}><div className="form-grid">
          <div className="field"><label>Requesting hospital</label><select className="input" value={form.requesting_hospital_id} onChange={e=>setForm({...form,requesting_hospital_id:e.target.value})}>{hospitals.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
          <div className="field"><label>Product</label><select className="input" value={form.product_type} onChange={e=>setForm({...form,product_type:e.target.value})}><option>PRBC</option><option>PLATELETS</option><option>PLASMA</option><option>WHOLE_BLOOD</option></select></div>
          <div className="field"><label>Blood group</label><input className="input" value={form.blood_group} onChange={e=>setForm({...form,blood_group:e.target.value})}/></div>
          <div className="field"><label>Quantity (units)</label><input className="input" type="number" min={1} value={form.quantity_units} onChange={e=>setForm({...form,quantity_units:e.target.value})}/></div>
          <div className="field"><label>Priority</label><select className="input" value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></div>
          <div className="field"><label>Requested by</label><input className="input" value={form.requested_by} onChange={e=>setForm({...form,requested_by:e.target.value})}/></div>
          <div className="field full"><label>Notes</label><textarea className="input" rows={3} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
        </div><div className="modal-actions"><button type="button" className="btn" onClick={()=>setShow(false)}>Cancel</button><button className="btn primary" type="submit">Create Request</button></div></form>
      </div></div>}
    </div>
  );
}
