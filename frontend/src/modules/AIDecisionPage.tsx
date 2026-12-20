import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function AIDecisionPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<any>('/api/ai/insights').then(setData).catch(e => setErr(e.message)); }, []);
  return <div className="stack">
    <div className="page-head"><div><h2 className="page-title">AI Intelligence</h2><p className="page-desc">Advisory decision support for operations. <span className="demo-banner">ADVISORY ONLY</span></p></div></div>
    <div className="notice warn"><strong>Advisory only.</strong> AI outputs must never independently authorise blood release, determine compatibility, or override aviation safety controls. Human review and SOP/clinical approval are required.</div>
    {err && <div className="notice danger">{err}</div>}
    {!data && !err && <div className="card" style={{ padding: 20 }}>Loading AI insights…</div>}
    {data && <>
      <div className="grid-2">
        <div className="panel"><div className="panel-head"><div><h3 className="panel-title" style={{ fontSize: 16 }}>Demand / Shortage Prediction</h3><p className="panel-sub">Heuristic demo forecast from available stock vs pending demand.</p></div></div>
          <div className="panel-body table-wrap"><table className="data-table"><thead><tr><th>Product</th><th>Available</th><th>Pending demand</th><th>Risk</th><th>Recommendation</th></tr></thead><tbody>
            {data.demand_forecast.map((r: any) => (<tr key={r.product_type}><td style={{ fontWeight: 600 }}>{r.product_type}</td><td>{r.available_units}</td><td>{r.pending_demand_units}</td><td><span className={`status-pill ${r.risk === 'high' ? 'critical' : r.risk === 'medium' ? 'warning' : 'normal'}`}>{r.risk}</span></td><td className="small">{r.recommendation}</td></tr>))}
          </tbody></table></div>
        </div>
        <div className="panel"><div className="panel-head"><div><h3 className="panel-title" style={{ fontSize: 16 }}>Cold-Chain Anomalies</h3><p className="panel-sub">Compartments needing attention.</p></div></div>
          <div className="panel-body">
            {data.cold_chain_anomalies.length === 0 ? <div className="notice">No cold-chain anomalies detected by demo heuristic.</div> :
              <div className="stack">{data.cold_chain_anomalies.map((a: any, i: number) => (<div className="card" key={i} style={{ padding: 14, boxShadow: 'none' }}><div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><strong>{a.compartment} ({a.aircraft_registration})</strong><span className={`status-pill ${a.status}`}>{a.status}</span></div><div className="small muted">Sensor {a.sensor_id} · Temp {a.current_temp_c ?? 'N/A'}°C</div><div className="small" style={{ marginTop: 6 }}>{a.recommendation}</div></div>))}</div>}
          </div>
        </div>
      </div>
      <div className="grid-2">
        <div className="panel"><div className="panel-head"><div><h3 className="panel-title" style={{ fontSize: 16 }}>Expiry Risk</h3><p className="panel-sub">Units expiring within 7 days (demo rule).</p></div></div>
          <div className="panel-body">{data.expiry_risk.length === 0 ? <div className="notice">No near-expiry units flagged.</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Unit</th><th>Product</th><th>Expires</th><th>Recommendation</th></tr></thead><tbody>{data.expiry_risk.map((e: any, i: number) => (<tr key={i}><td className="mono">{e.unit_code}</td><td>{e.product_type}</td><td>{e.expires_at ? new Date(e.expires_at).toLocaleString() : '-'}</td><td className="small">{e.recommendation}</td></tr>))}</tbody></table></div>}</div>
        </div>
        <div className="panel"><div className="panel-head"><div><h3 className="panel-title" style={{ fontSize: 16 }}>Delivery Optimization & Maintenance</h3><p className="panel-sub">Advisory operational suggestions.</p></div></div>
          <div className="panel-body stack">
            {data.delivery_optimization.map((o: any, i: number) => (<div className="card" key={i} style={{ padding: 14, boxShadow: 'none' }}><div style={{ fontWeight: 700, marginBottom: 4 }}>{o.title}</div><div className="small">{o.detail}</div><div className="small muted" style={{ marginTop: 6 }}>Confidence: {o.confidence}</div></div>))}
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Aircraft</th><th>Battery</th><th>Status</th><th>Maint. risk</th></tr></thead><tbody>{data.maintenance_prediction.map((m: any) => (<tr key={m.aircraft_registration}><td className="mono">{m.aircraft_registration}</td><td>{m.battery_percent}%</td><td><span className={`status-pill ${m.status}`}>{m.status}</span></td><td><span className={`status-pill ${m.maintenance_risk === 'high' ? 'critical' : m.maintenance_risk === 'medium' ? 'warning' : 'normal'}`}>{m.maintenance_risk}</span></td></tr>))}</tbody></table></div>
          </div>
        </div>
      </div>
    </>}
  </div>;
}
