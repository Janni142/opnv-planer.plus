import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { relativeTime, reportTypeMeta, severityPill } from '../lib/format';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { Report } from '../lib/types';
import { Avatar, Empty, ErrorBanner, Loading, Modal, Pill } from '../components/common';
import { IconPlus } from '../components/Icons';

const TYPES = ['delay', 'cancellation', 'disruption', 'crowding', 'accessibility', 'replacement', 'other'] as const;

function ReportComposer({ onClose, onCreated }: { onClose: () => void; onCreated: (r: Report) => void }) {
  const toast = useToast();
  const [type, setType] = useState<Report['type']>('delay');
  const [severity, setSeverity] = useState<Report['severity']>('minor');
  const [lineRef, setLineRef] = useState('');
  const [stopName, setStopName] = useState('');
  const [direction, setDirection] = useState('');
  const [delayMinutes, setDelayMinutes] = useState('');
  const [crowding, setCrowding] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post<{ report: Report }>('/api/reports', {
        type,
        severity,
        lineRef: lineRef.trim() || undefined,
        stopName: stopName.trim() || undefined,
        direction: direction.trim() || undefined,
        delayMinutes: delayMinutes ? Number(delayMinutes) : undefined,
        crowding: type === 'crowding' && crowding ? crowding : undefined,
        body: body.trim(),
      });
      onCreated(res.report);
      toast('Danke – Meldung ist online.', 'ok');
      onClose();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Störung melden" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label>Art der Meldung</label>
          <div className="chips">
            {TYPES.map((t) => (
              <button key={t} type="button" className={`chip ${type === t ? 'active' : ''}`} onClick={() => setType(t)}>
                {reportTypeMeta[t]!.icon} {reportTypeMeta[t]!.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Wie stark?</label>
          <div className="segmented">
            {(
              [
                ['info', 'Info'],
                ['minor', 'Leicht'],
                ['major', 'Stark'],
                ['severe', 'Kritisch'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" className={severity === k ? 'active' : ''} onClick={() => setSeverity(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="r-line">Linie</label>
            <input id="r-line" className="input" value={lineRef} onChange={(e) => setLineRef(e.target.value)} placeholder="z. B. S3" />
          </div>
          <div className="field">
            <label htmlFor="r-stop">Haltestelle</label>
            <input id="r-stop" className="input" value={stopName} onChange={(e) => setStopName(e.target.value)} placeholder="z. B. Berliner Tor" />
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="r-dir">Richtung</label>
            <input id="r-dir" className="input" value={direction} onChange={(e) => setDirection(e.target.value)} placeholder="z. B. Richtung Harburg" />
          </div>
          {type === 'delay' ? (
            <div className="field">
              <label htmlFor="r-delay">Verspätung (min)</label>
              <input id="r-delay" className="input" type="number" min={0} max={600} value={delayMinutes} onChange={(e) => setDelayMinutes(e.target.value)} />
            </div>
          ) : type === 'crowding' ? (
            <div className="field">
              <label htmlFor="r-crowd">Auslastung</label>
              <select id="r-crowd" className="input" value={crowding} onChange={(e) => setCrowding(e.target.value)}>
                <option value="">bitte wählen</option>
                <option value="low">wenig los</option>
                <option value="medium">gut gefüllt</option>
                <option value="high">sehr voll</option>
                <option value="full">überfüllt</option>
              </select>
            </div>
          ) : (
            <div />
          )}
        </div>

        <div className="field">
          <label htmlFor="r-body">Was ist los?</label>
          <textarea id="r-body" className="input" value={body} onChange={(e) => setBody(e.target.value)} maxLength={800} placeholder="Kurz beschreiben, was du siehst." />
        </div>

        <button className="btn primary block" type="submit" disabled={busy}>
          {busy ? <span className="spinner" /> : null} Melden
        </button>
        <p className="tiny faint center" style={{ margin: 0 }}>
          Meldungen laufen nach zwei Stunden automatisch aus. Bestätigungen anderer verlängern sie.
        </p>
      </form>
    </Modal>
  );
}

export default function Reports() {
  const { me } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [type, setType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(params.get('melden') === '1');
  const [summary, setSummary] = useState<{ total: number; topLines: { line_ref: string; c: number }[] } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ reports: Report[] }>(`/api/reports${qs({ type: type || undefined })}`);
      setReports(res.reports);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    api.get<any>('/api/reports/summary').then(setSummary).catch(() => setSummary(null));
  }, [reports]);

  const vote = async (report: Report, value: 1 | -1 | 0) => {
    if (!me) {
      toast('Zum Bestätigen bitte anmelden.', 'error');
      return;
    }
    try {
      const res = await api.post<{ report: Report }>(`/api/reports/${report.id}/vote`, { vote: value });
      setReports((cur) => cur?.map((r) => (r.id === report.id ? res.report : r)) ?? null);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Störungen &amp; Meldungen</h1>
        <div className="sub">Was gerade im Netz los ist – gemeldet von Fahrgästen, bestätigt von Fahrgästen.</div>
      </div>

      {summary && summary.total > 0 && (
        <div className="grid-3">
          <div className="stat">
            <div className="value">{summary.total}</div>
            <div className="label">aktive Meldungen</div>
          </div>
          {summary.topLines.slice(0, 2).map((l) => (
            <div key={l.line_ref} className="stat">
              <div className="value">{l.line_ref}</div>
              <div className="label">{l.c} Meldung{l.c === 1 ? '' : 'en'}</div>
            </div>
          ))}
        </div>
      )}

      <div className="chips">
        <button className={`chip ${!type ? 'active' : ''}`} onClick={() => setType('')}>
          Alle
        </button>
        {TYPES.map((t) => (
          <button key={t} className={`chip ${type === t ? 'active' : ''}`} onClick={() => setType(t)}>
            {reportTypeMeta[t]!.icon} {reportTypeMeta[t]!.label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner error={error} onRetry={load} />}
      {loading && !reports && <Loading rows={3} />}

      {reports && (
        reports.length === 0 ? (
          <Empty icon="✅" title="Gerade keine Störungen gemeldet" hint="Läuft alles rund – oder es hat noch niemand gemeldet." />
        ) : (
          <div className="stack">
            {reports.map((r) => {
              const meta = reportTypeMeta[r.type] ?? reportTypeMeta.other!;
              return (
                <article key={r.id} className="card pad">
                  <div className="row between" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row wrap" style={{ gap: 7 }}>
                        <Pill kind={severityPill[r.severity] ?? 'neutral'}>
                          {meta.icon} {meta.label}
                        </Pill>
                        {r.lineRef && <Pill kind="info">Linie {r.lineRef}</Pill>}
                        {r.delayMinutes != null && <Pill kind="danger">+{r.delayMinutes} min</Pill>}
                        {r.crowding && <Pill kind="warn">{r.crowding === 'full' ? 'überfüllt' : r.crowding === 'high' ? 'sehr voll' : r.crowding === 'medium' ? 'gut gefüllt' : 'wenig los'}</Pill>}
                      </div>
                      {r.stopName && (
                        <div className="small muted" style={{ marginTop: 6 }}>
                          🚏 {r.stopName}
                          {r.direction && ` · ${r.direction}`}
                        </div>
                      )}
                      {r.body && <p className="small" style={{ marginTop: 6, marginBottom: 0 }}>{r.body}</p>}
                      <div className="row wrap tiny faint" style={{ gap: 8, marginTop: 8 }}>
                        <Avatar user={r.author} size="sm" />
                        <span>
                          {r.author ? (
                            <Link to={`/nutzer/${r.author.handle}`}>@{r.author.handle}</Link>
                          ) : (
                            'anonym'
                          )}
                        </span>
                        <span>· {relativeTime(r.createdAt)}</span>
                      </div>
                    </div>
                    <div className="stack" style={{ gap: 5, flexShrink: 0 }}>
                      <button className={`btn sm ${r.myVote === 1 ? 'active' : ''}`} onClick={() => void vote(r, r.myVote === 1 ? 0 : 1)} title="Sehe ich auch so">
                        ✓ {r.confirmCount}
                      </button>
                      <button className={`btn sm ${r.myVote === -1 ? 'active' : ''}`} onClick={() => void vote(r, r.myVote === -1 ? 0 : -1)} title="Erledigt / stimmt nicht">
                        ✕ {r.disputeCount}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {me ? (
        <button className="fab" onClick={() => setComposing(true)} aria-label="Störung melden">
          <IconPlus size={26} />
        </button>
      ) : (
        <Link className="fab" to="/login?redirect=/stoerungen" aria-label="Anmelden zum Melden">
          <IconPlus size={26} />
        </Link>
      )}

      {composing && (
        <ReportComposer onClose={() => setComposing(false)} onCreated={(r) => setReports((cur) => [r, ...(cur ?? [])])} />
      )}
    </div>
  );
}
