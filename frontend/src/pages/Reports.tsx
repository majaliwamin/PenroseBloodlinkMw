import { useState } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { getToken, errorMessage } from '../lib/api';
import { dateTime, statusLabel, PRODUCT_SHORT } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Loading, Toast } from '../components/ui';

interface ReportSummary {
  generated_at: string; data_label: string;
  inventory: { total_units: number; by_product: Record<string, number>; available_by_product: Record<string, number>; by_status: Record<string, number>; expiring_within_7_days: number };
  requests: { total: number; by_status: Record<string, number> };
  missions: { total: number; by_status: Record<string, number>; completed: number; avg_delivery_min: number; on_time_pct: number; last_14_days: { date: string; completed: number }[] };
  cold_chain: { readings_total: number; readings_connected: number; readings_in_range: number; readings_without_signal: number; compliance_pct: number; excursions: number };
  fleet: { code: string; status: string; battery_pct: number; cycles: number; total_flight_minutes: number; next_maintenance_due: string; missions_completed: number }[];
}

export function ReportsPage() {
  const { data, loading, error, reload } = useApi<ReportSummary>('/reports/summary');
  const { user } = useAuth();
  const canAudit = hasRole(user, ['admin', 'auditor', 'control_director']);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [busy, setBusy] = useState('');

  const download = async (type: string, filename: string) => {
    setBusy(type);
    try {
      const res = await fetch(`/api/reports/export?type=${type}`, { headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {} });
      if (!res.ok) throw new Error(`Export failed (${res.status}).`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setToast({ msg: `Exported ${filename} (DEMO data).`, tone: 'ok' });
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <Loading label="Building reports…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const maxDay = Math.max(1, ...data.missions.last_14_days.map((d) => d.completed));

  return (
    <div className="page">
      <Banner tone="demo">All report values are <strong>DEMO data</strong>. They do not measure real operational performance. Generated {dateTime(data.generated_at)}.</Banner>

      <div className="stat-row">
        <div className="stat"><span>Available units (network)</span><strong>{Object.values(data.inventory.available_by_product).reduce((a, b) => a + b, 0)}</strong><em>of {data.inventory.total_units} on record</em></div>
        <div className="stat"><span>Expiring within 7 days</span><strong>{data.inventory.expiring_within_7_days}</strong><em>available units</em></div>
        <div className="stat"><span>Missions completed</span><strong>{data.missions.completed}</strong><em>of {data.missions.total} missions</em></div>
        <div className="stat"><span>Average delivery</span><strong>{data.missions.avg_delivery_min}</strong><em>min (demo)</em></div>
        <div className="stat"><span>On-time rate</span><strong>{data.missions.on_time_pct}%</strong><em>within ETA + 1 min</em></div>
        <div className="stat"><span>Cold-chain compliance</span><strong>{data.cold_chain.compliance_pct}%</strong><em>{data.cold_chain.readings_in_range} of {data.cold_chain.readings_connected} readings in range</em></div>
      </div>

      <div className="reports-grid">
        <Card title="Inventory by product">
          <table className="data-table compact">
            <thead><tr><th>Product</th><th>Available</th><th>All units</th></tr></thead>
            <tbody>
              {Object.keys(data.inventory.by_product).map((p) => (
                <tr key={p}><td>{PRODUCT_SHORT[p] ?? p}</td><td>{data.inventory.available_by_product[p] ?? 0}</td><td>{data.inventory.by_product[p]}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="chips-lite">
            {Object.entries(data.inventory.by_status).map(([s, n]) => <span key={s} className="mini-tag neutral">{statusLabel(s)}: {n}</span>)}
          </div>
        </Card>

        <Card title="Requests and missions by status">
          <div className="two-col-lists">
            <div>
              <div className="action-title">Requests ({data.requests.total})</div>
              {Object.entries(data.requests.by_status).length === 0 && <p className="hint">No requests.</p>}
              {Object.entries(data.requests.by_status).map(([s, n]) => <div key={s} className="count-row"><span>{statusLabel(s)}</span><strong>{n}</strong></div>)}
            </div>
            <div>
              <div className="action-title">Missions ({data.missions.total})</div>
              {Object.entries(data.missions.by_status).map(([s, n]) => <div key={s} className="count-row"><span>{statusLabel(s)}</span><strong>{n}</strong></div>)}
            </div>
          </div>
        </Card>

        <Card title="Completed missions · last 14 days (DEMO)">
          <div className="bar-chart" role="img" aria-label="Completed missions per day">
            {data.missions.last_14_days.map((d) => (
              <div key={d.date} className="bar-col" title={`${d.date}: ${d.completed} completed`}>
                <div className="bar-track"><div className="bar-fill" style={{ height: `${(d.completed / maxDay) * 100}%` }} /></div>
                <span>{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Cold-chain readings">
          <div className="count-row"><span>Readings total</span><strong>{data.cold_chain.readings_total}</strong></div>
          <div className="count-row"><span>Connected readings</span><strong>{data.cold_chain.readings_connected}</strong></div>
          <div className="count-row"><span>Readings in range</span><strong>{data.cold_chain.readings_in_range}</strong></div>
          <div className="count-row"><span>Readings without signal</span><strong>{data.cold_chain.readings_without_signal}</strong></div>
          <div className="count-row"><span>Excursions</span><strong>{data.cold_chain.excursions}</strong></div>
          <p className="hint">Compliance = connected readings inside the compartment range ÷ connected readings. DEMO sensor data.</p>
        </Card>

        <Card title="Fleet utilisation">
          <table className="data-table compact">
            <thead><tr><th>Aircraft</th><th>Status</th><th>Battery</th><th>Cycles</th><th>Flight min</th><th>Missions</th><th>Next due</th></tr></thead>
            <tbody>
              {data.fleet.map((f) => (
                <tr key={f.code}><td className="mono">{f.code}</td><td>{statusLabel(f.status)}</td><td>{f.battery_pct}%</td><td>{f.cycles}</td><td>{f.total_flight_minutes}</td><td>{f.missions_completed}</td><td>{f.next_maintenance_due.slice(0, 10)}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Export CSV (DEMO data)">
          <div className="btn-row">
            <button className="btn" disabled={busy !== ''} onClick={() => download('inventory', 'bloodlinkmw-inventory-demo.csv')}><Icon name="download" size={15} /> Inventory</button>
            <button className="btn" disabled={busy !== ''} onClick={() => download('missions', 'bloodlinkmw-missions-demo.csv')}><Icon name="download" size={15} /> Missions</button>
            <button className="btn" disabled={busy !== ''} onClick={() => download('alerts', 'bloodlinkmw-alerts-demo.csv')}><Icon name="download" size={15} /> Alerts</button>
            {canAudit && <button className="btn" disabled={busy !== ''} onClick={() => download('audit', 'bloodlinkmw-audit.csv')}><Icon name="download" size={15} /> Audit trail</button>}
          </div>
          <p className="hint">Exports contain DEMO data only. Operational performance, drying and clinical outcomes are not validated.</p>
        </Card>
      </div>
      {data.missions.total === 0 && <EmptyState title="No missions yet" text="Mission metrics will appear after the first DEMO mission completes." icon="bars" />}
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
