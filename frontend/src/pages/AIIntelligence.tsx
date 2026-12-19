import { useState } from 'react';
import { useApi } from '../lib/useApi';
import { useAuth, hasRole } from '../lib/auth';
import { apiPost, errorMessage } from '../lib/api';
import { dateTime } from '../lib/format';
import { Icon } from '../components/Icons';
import { Banner, Card, EmptyState, ErrorState, Loading, Toast } from '../components/ui';

interface Insight {
  key: string; category: string; severity: 'critical' | 'warning' | 'watch' | 'info'; title: string; summary: string; detail: string;
  recommendation: string; confidence: string; data_basis: string; advisory: boolean;
  acknowledged?: { at: string; actor: string; note: string } | null;
}
interface AiResponse {
  generated_at: string; advisory_only: boolean; data_basis: string; disclaimer: string; insights: Insight[];
  capabilities: string[]; limits: string[];
}

const SEV_LABEL: Record<string, string> = { critical: 'Critical', warning: 'Warning', watch: 'Watch', info: 'Info' };
const SEV_ICON: Record<string, string> = { critical: 'alertCircle', warning: 'warning', watch: 'eye', info: 'info' };

export function AIIntelligencePage() {
  const { user } = useAuth();
  const canAck = hasRole(user, ['control_director', 'dispatcher', 'admin']);
  const { data, loading, error, reload } = useApi<AiResponse>('/ai/insights');
  const [filter, setFilter] = useState('all');
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'ok' } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (loading && !data) return <Loading label="Running advisory analytics…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const cats = Array.from(new Set(data.insights.map((i) => i.category)));
  const shown = filter === 'all' ? data.insights : data.insights.filter((i) => i.category === filter);
  const counts = data.insights.reduce<Record<string, number>>((acc, i) => { acc[i.severity] = (acc[i.severity] ?? 0) + 1; return acc; }, {});

  const ack = async (i: Insight) => {
    setBusyKey(i.key);
    try {
      await apiPost('/ai/acknowledge', { insight_key: i.key, note: 'Reviewed by ' + (user?.display_name ?? 'user') + ' (advisory only)' });
      setToast({ msg: 'Advisory acknowledged. The AI took no action.', tone: 'ok' });
      reload();
    } catch (e) {
      setToast({ msg: errorMessage(e), tone: 'error' });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="page">
      <Banner tone="warn"><strong>Advisory only — {data.data_basis}.</strong> {data.disclaimer}</Banner>

      <div className="ai-top">
        <Card title="What the AI module supports" className="ai-card">
          <div className="cap-grid">
            {data.capabilities.map((c) => <span key={c} className="cap-chip"><Icon name="sparkles" size={14} /> {c}</span>)}
          </div>
        </Card>
        <Card title="Hard limits (enforced by architecture)" className="ai-card">
          <ul className="limit-list">
            {data.limits.map((l) => <li key={l}><Icon name="lock" size={14} /> {l}</li>)}
          </ul>
        </Card>
      </div>

      <Card
        title={<>Insights ({data.insights.length}) <span className="tag-demo">generated {dateTime(data.generated_at)}</span></>}
        actions={<button className="btn" onClick={reload}><Icon name="refresh" size={15} /> Re-run analytics</button>}
        noPad
      >
        <div className="toolbar">
          <div className="chip-tabs">
            <button className={`chip${filter === 'all' ? ' active' : ''}`} onClick={() => setFilter('all')}>All ({data.insights.length})</button>
            {cats.map((c) => <button key={c} className={`chip${filter === c ? ' active' : ''}`} onClick={() => setFilter(c)}>{c}</button>)}
          </div>
          <div className="sev-summary">
            {Object.entries(counts).map(([s, n]) => <span key={s} className={`pill pill-${s === 'info' ? 'info' : s === 'watch' ? 'warn' : 'crit'}`}>{SEV_LABEL[s]}: {n}</span>)}
          </div>
        </div>

        {shown.length === 0 && <EmptyState title="No insights in this category" icon="sparkles" />}
        <div className="insight-list">
          {shown.map((i) => (
            <article key={i.key} className={`insight sev-${i.severity}`}>
              <div className="insight-head">
                <span className={`insight-ic ic-${i.severity}`}><Icon name={SEV_ICON[i.severity]} size={18} /></span>
                <div className="insight-title">
                  <span className="insight-cat">{i.category} · <span className="sev-text">{SEV_LABEL[i.severity]}</span></span>
                  <strong>{i.title}</strong>
                </div>
                <span className="advisory-tag"><Icon name="lock" size={12} /> Advisory</span>
              </div>
              <p className="insight-summary">{i.summary}</p>
              <dl className="kv compact">
                <dt>Basis</dt><dd>{i.detail}</dd>
                <dt>Suggested next step</dt><dd>{i.recommendation}</dd>
                <dt>Confidence</dt><dd>{i.confidence} · {i.data_basis}</dd>
              </dl>
              <div className="insight-foot">
                {i.acknowledged ? (
                  <span className="acked"><Icon name="checkCircle" size={14} /> Acknowledged by {i.acknowledged.actor} · {dateTime(i.acknowledged.at)}</span>
                ) : canAck ? (
                  <button className="btn btn-sm" disabled={busyKey === i.key} onClick={() => ack(i)}>Acknowledge (no action taken)</button>
                ) : (
                  <span className="hint">Acknowledge is limited to the control director, dispatcher and administrator.</span>
                )}
              </div>
            </article>
          ))}
        </div>
      </Card>

      <p className="page-note"><Icon name="info" size={14} /> The AI module only reads DEMO data. It has no endpoint that changes stock, releases units, decides compatibility or touches missions.</p>
      {toast && <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
