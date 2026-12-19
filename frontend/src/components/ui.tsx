import { useEffect, type ReactNode } from 'react';
import { Icon } from './Icons';

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state-box state-error" role="alert">
      <Icon name="alertCircle" size={22} />
      <div>
        <strong>Could not load this page</strong>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          <Icon name="refresh" size={15} /> Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, text, icon = 'info' }: { title: string; text?: string; icon?: string }) {
  return (
    <div className="state-box state-empty">
      <Icon name={icon} size={22} />
      <div>
        <strong>{title}</strong>
        {text && <p>{text}</p>}
      </div>
    </div>
  );
}

export function Banner({ tone = 'demo', children }: { tone?: 'demo' | 'danger' | 'info' | 'warn' | 'ok'; children: ReactNode }) {
  const icon = tone === 'danger' ? 'lock' : tone === 'info' ? 'info' : tone === 'ok' ? 'checkCircle' : 'shield';
  return (
    <div className={`banner banner-${tone}`}>
      <Icon name={icon} size={16} />
      <div>{children}</div>
    </div>
  );
}

export function StatusPill({ status, tone }: { status: string; tone?: string }) {
  return <span className={`pill pill-${tone ?? status.toLowerCase()}`}>{status}</span>;
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Card({ title, actions, children, className = '', noPad }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; noPad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-top">
          {title && <h2 className="card-title">{title}</h2>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={noPad ? '' : 'card-pad'}>{children}</div>
    </section>
  );
}

export function Toast({ message, tone = 'info', onDone }: { message: string; tone?: 'info' | 'error' | 'ok'; onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 4200);
    return () => window.clearTimeout(t);
  }, [message, onDone]);
  return (
    <div className={`toast toast-${tone}`} role="status">
      {message}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
