import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { linkStatusMeta, relativeTime, timeWindowLabel, weekdaysLabel } from '../lib/format';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { LineLink } from '../lib/types';
import { Avatar, ErrorBanner, Loading, ModeBadge, Modal, Pill } from '../components/common';
import { IconSeat } from '../components/Icons';

interface Vote {
  vote: number;
  comment: string | null;
  observedAt: string | null;
  createdAt: string;
  user: { handle: string; displayName: string; avatarUrl: string | null };
}

interface Revision {
  action: string;
  patch: Record<string, unknown>;
  createdAt: string;
  user: { handle: string; displayName: string } | null;
}

export default function LinkDetail() {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const { me } = useAuth();
  const [link, setLink] = useState<LineLink | null>(null);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [history, setHistory] = useState<Revision[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voteModal, setVoteModal] = useState<1 | -1 | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ link: LineLink; votes: Vote[]; history: Revision[] }>(`/api/links/${id}`);
      setLink(res.link);
      setVotes(res.votes);
      setHistory(res.history);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitVote = async (value: 1 | -1 | 0, withComment?: string) => {
    if (!me) {
      toast('Zum Abstimmen bitte anmelden.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/api/links/${id}/vote`, { vote: value, comment: withComment || undefined });
      setVoteModal(null);
      setComment('');
      await load();
      toast(value === 1 ? 'Danke fürs Bestätigen!' : value === -1 ? 'Widerspruch gespeichert.' : 'Stimme zurückgezogen.', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: string) => {
    try {
      await api.post(`/api/links/${id}/status`, { status });
      await load();
      toast('Status geändert.', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  if (loading) return <Loading rows={4} />;
  if (error) return <ErrorBanner error={error} onRetry={load} />;
  if (!link) return null;

  const meta = linkStatusMeta[link.status] ?? linkStatusMeta.proposed!;
  const isMod = me && ['moderator', 'admin'].includes(me.role);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <Link to="/durchbindungen" className="small">
        ← Alle Durchbindungen
      </Link>

      <div className="card pad stack">
        <div className="row wrap" style={{ gap: 9 }}>
          <ModeBadge mode={link.mode} line={link.fromLine} large />
          <span className="bold" style={{ fontSize: '1.2rem' }}>→</span>
          <ModeBadge mode={link.mode} line={link.toLine} large />
          <Pill kind={meta.pill}>{meta.label}</Pill>
          {link.activeNow && <Pill kind="teal">gilt jetzt</Pill>}
        </div>

        <h1 style={{ marginTop: 4 }}>
          Linie {link.fromLine} wird zur Linie {link.toLine}
        </h1>
        <div className="muted">
          an <span className="bold">{link.stopName}</span>
          {link.toDirection && <> · weiter Richtung {link.toDirection}</>}
        </div>

        <div className={`banner ${link.staySeated ? 'ok' : 'warn'}`}>
          <IconSeat size={20} />
          <div>
            {link.staySeated ? (
              <>
                <strong>Sitzen bleiben möglich.</strong> Es ist dasselbe Fahrzeug – du musst am Halt nicht
                aussteigen.
              </>
            ) : (
              <>
                <strong>Fahrzeugwechsel nötig.</strong> Die Linien sind zwar verknüpft, aber du musst umsteigen.
              </>
            )}
            {!link.samePlatform && <div style={{ marginTop: 3 }}>Der Steig wechselt – achte auf die Anzeige.</div>}
          </div>
        </div>

        {link.ticketNote && (
          <div className="banner warn">
            <span aria-hidden="true">🎫</span>
            <div>{link.ticketNote}</div>
          </div>
        )}

        <div className="grid-2">
          <div className="card pad">
            <div className="tiny faint bold">GÜLTIGKEIT</div>
            <div style={{ marginTop: 4 }}>{weekdaysLabel(link.weekdays)}</div>
            <div className="muted small">{timeWindowLabel(link.validFromTime, link.validToTime)}</div>
            {(link.validFromDate || link.validToDate) && (
              <div className="tiny faint" style={{ marginTop: 4 }}>
                {link.validFromDate ? `ab ${link.validFromDate}` : ''} {link.validToDate ? `bis ${link.validToDate}` : ''}
              </div>
            )}
          </div>
          <div className="card pad">
            <div className="tiny faint bold">FAHRZEUG & HALT</div>
            <div style={{ marginTop: 4 }}>
              {link.layoverMinutes != null ? `${link.layoverMinutes} min Standzeit` : 'Standzeit unbekannt'}
            </div>
            <div className="muted small">
              {link.samePlatform ? 'gleicher Bahn-/Bussteig' : 'anderer Steig'}
              {link.operator ? ` · ${link.operator}` : ''}
            </div>
          </div>
        </div>

        {link.note && (
          <div>
            <div className="tiny faint bold">BESCHREIBUNG</div>
            <p className="post-body" style={{ marginTop: 5 }}>
              {link.note}
            </p>
          </div>
        )}

        <div className="row wrap between" style={{ gap: 10, paddingTop: 4 }}>
          <div className="row" style={{ gap: 9 }}>
            <Avatar user={link.author} size="sm" />
            <div className="tiny">
              <div className="bold">
                {link.author ? (
                  <Link to={`/nutzer/${link.author.handle}`}>@{link.author.handle}</Link>
                ) : (
                  'gelöschtes Konto'
                )}
              </div>
              <div className="faint">eingetragen {relativeTime(link.createdAt)}</div>
            </div>
          </div>
          <Link className="btn sm" to={`/abfahrten/${encodeURIComponent(link.stopId)}?name=${encodeURIComponent(link.stopName)}`}>
            Abfahrten am Halt
          </Link>
        </div>
      </div>

      <div className="card pad stack">
        <h2>Stimmt das noch?</h2>
        <p className="small muted">
          {meta.hint} Je mehr unabhängige Bestätigungen, desto verlässlicher ist der Eintrag. Wenn sich der
          Fahrplan geändert hat, widersprich bitte – dann verschwindet die Durchbindung aus dem Planer.
        </p>
        <div className="row" style={{ gap: 8 }}>
          <button
            className={`btn ${link.myVote === 1 ? 'primary' : ''}`}
            onClick={() => (link.myVote === 1 ? void submitVote(0) : setVoteModal(1))}
            disabled={busy}
          >
            ✓ Bestätigen ({link.confirmCount})
          </button>
          <button
            className={`btn ${link.myVote === -1 ? 'danger' : ''}`}
            onClick={() => (link.myVote === -1 ? void submitVote(0) : setVoteModal(-1))}
            disabled={busy}
          >
            ✕ Stimmt nicht ({link.disputeCount})
          </button>
        </div>
        {isMod && (
          <div className="row wrap" style={{ gap: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
            <span className="tiny faint" style={{ alignSelf: 'center' }}>Moderation:</span>
            {['verified', 'proposed', 'disputed', 'outdated', 'rejected'].map((s) => (
              <button key={s} className="chip" onClick={() => void setStatus(s)}>
                {linkStatusMeta[s]?.label ?? s}
              </button>
            ))}
          </div>
        )}
      </div>

      {votes.length > 0 && (
        <div className="card pad stack">
          <h2>Beobachtungen ({votes.length})</h2>
          {votes.map((v, i) => (
            <div key={i} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <Avatar user={{ handle: v.user.handle, displayName: v.user.displayName, avatarUrl: v.user.avatarUrl } as any} size="sm" />
              <div className="grow">
                <div className="row" style={{ gap: 7 }}>
                  <span className="small bold">@{v.user.handle}</span>
                  <Pill kind={v.vote > 0 ? 'ok' : 'danger'}>{v.vote > 0 ? 'bestätigt' : 'widerspricht'}</Pill>
                  <span className="tiny faint">{relativeTime(v.createdAt)}</span>
                </div>
                {v.comment && <div className="small" style={{ marginTop: 2 }}>{v.comment}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="card pad stack" style={{ gap: 7 }}>
          <h2>Verlauf</h2>
          {history.map((h, i) => (
            <div key={i} className="tiny faint">
              {relativeTime(h.createdAt)} · {h.action === 'created' ? 'angelegt' : h.action === 'edited' ? 'bearbeitet' : 'Status geändert'}
              {h.user ? ` von @${h.user.handle}` : ''}
            </div>
          ))}
        </div>
      )}

      {voteModal !== null && (
        <Modal
          title={voteModal === 1 ? 'Durchbindung bestätigen' : 'Durchbindung anzweifeln'}
          onClose={() => setVoteModal(null)}
        >
          <div className="stack">
            <p className="small muted">
              {voteModal === 1
                ? 'Du hast es selbst erlebt? Dann bestätige den Eintrag. Ein kurzer Kommentar hilft anderen.'
                : 'Wenn die Durchbindung nicht (mehr) stimmt, sag kurz warum – z. B. Fahrplanwechsel oder anderer Umlauf.'}
            </p>
            <div className="field">
              <label htmlFor="vote-comment">Kommentar (optional)</label>
              <textarea
                id="vote-comment"
                className="input"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={voteModal === 1 ? 'Gestern um 20:14 selbst mitgefahren.' : 'Seit dem Fahrplanwechsel endet die Fahrt dort.'}
              />
            </div>
            <button className="btn primary block" disabled={busy} onClick={() => void submitVote(voteModal, comment)}>
              {busy ? <span className="spinner" /> : voteModal === 1 ? 'Bestätigen' : 'Widersprechen'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
