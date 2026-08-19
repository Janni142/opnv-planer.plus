import { useEffect, type ReactNode } from 'react';
import { lineLabel, modeClass, modeLabels, modeShort, initials } from '../lib/format';
import type { SourceInfo, TransitMode, PublicUser } from '../lib/types';
import { IconX } from './Icons';

export function ModeBadge({
  mode,
  line,
  large,
  title,
}: {
  mode: TransitMode;
  line?: string | null;
  large?: boolean;
  title?: string;
}) {
  const text = mode === 'walk' ? 'Fuß' : lineLabel(line, mode);
  return (
    <span
      className={`mode-badge ${modeClass(mode)} ${large ? 'lg' : ''}`}
      title={title ?? `${modeLabels[mode]} ${line ?? ''}`.trim()}
    >
      {text}
    </span>
  );
}

export function Avatar({ user, size = 'md' }: { user?: PublicUser | null; size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'avatar lg' : size === 'sm' ? 'avatar sm' : 'avatar';
  if (user?.avatarUrl) {
    return (
      <span className={cls}>
        <img src={user.avatarUrl} alt="" loading="lazy" />
      </span>
    );
  }
  return <span className={cls}>{initials(user?.displayName ?? user?.handle)}</span>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className="spinner" /> {label && <span className="small muted">{label}</span>}
    </span>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Wird geladen">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 78 }} />
      ))}
    </div>
  );
}

export function Empty({ icon = '🚏', title, hint, action }: { icon?: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty card pad">
      <div className="big">{icon}</div>
      <div className="bold">{title}</div>
      {hint && <div className="small" style={{ marginTop: 5 }}>{hint}</div>}
      {action && <div style={{ marginTop: 13 }}>{action}</div>}
    </div>
  );
}

export function ErrorBanner({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="banner danger">
      <span aria-hidden="true">⚠</span>
      <div className="grow">
        {error}
        {onRetry && (
          <div style={{ marginTop: 7 }}>
            <button className="btn sm" onClick={onRetry}>
              Erneut versuchen
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Zeigt an, woher die Fahrplandaten stammen – wichtig für Transparenz. */
export function SourceNote({ source }: { source?: SourceInfo | null }) {
  if (!source) return null;
  if (source.demo) {
    return (
      <div className="banner warn" role="note">
        <span aria-hidden="true">🧪</span>
        <div>
          <strong>Demo-Fahrplan.</strong> Die echten Fahrplan-APIs sind nicht erreichbar – die Zeiten stammen
          aus einem synthetischen Netz.
          {source.message && <div className="tiny" style={{ marginTop: 4, opacity: 0.85 }}>{source.message}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="tiny faint" style={{ padding: '2px 2px 0' }}>
      Datenquelle: {source.label}
      {source.degraded && ' · eingeschränkt'}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between" style={{ marginBottom: 14 }}>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen">
            <IconX />
          </button>
        </div>
        {children}
        {footer && <div style={{ marginTop: 16 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Pill({ kind = 'neutral', children }: { kind?: string; children: ReactNode }) {
  return <span className={`pill ${kind}`}>{children}</span>;
}

/** Verspätungsangabe: geplante Zeit durchgestrichen + neue Zeit. */
export function TimeWithDelay({
  planned,
  real,
  delay,
}: {
  planned: string | null;
  real: string | null;
  delay: number | null;
}) {
  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '--:--';
  if (!delay || Math.abs(delay) < 1) return <span className="mono">{fmt(real ?? planned)}</span>;
  return (
    <span className="row" style={{ gap: 5, display: 'inline-flex' }}>
      <span className="mono time-struck">{fmt(planned)}</span>
      <span className={`mono bold ${delay > 0 ? 'delay-late' : 'delay-ok'}`}>{fmt(real)}</span>
    </span>
  );
}

export function DelayChip({ delay }: { delay: number | null }) {
  if (delay === null || delay === 0) return <span className="pill ok">pünktlich</span>;
  if (delay < 0) return <span className="pill ok">{delay} min</span>;
  if (delay <= 4) return <span className="pill warn">+{delay} min</span>;
  return <span className="pill danger">+{delay} min</span>;
}
