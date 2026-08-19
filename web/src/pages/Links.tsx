import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { linkStatusMeta, relativeTime, timeWindowLabel, weekdaysLabel } from '../lib/format';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { LineLink } from '../lib/types';
import { Empty, ErrorBanner, Loading, ModeBadge, Pill } from '../components/common';
import { IconPlus, IconSearch, IconSeat } from '../components/Icons';

const STATUS_FILTERS = [
  { key: '', label: 'Alle' },
  { key: 'verified', label: 'Verifiziert' },
  { key: 'proposed', label: 'Vorgeschlagen' },
  { key: 'disputed', label: 'Umstritten' },
  { key: 'outdated', label: 'Veraltet' },
];

export function LinkCard({ link, onVote }: { link: LineLink; onVote?: (v: 1 | -1 | 0) => void }) {
  const meta = linkStatusMeta[link.status] ?? linkStatusMeta.proposed!;
  return (
    <article className="card pad">
      <div className="row between" style={{ alignItems: 'flex-start', gap: 10 }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row wrap" style={{ gap: 7 }}>
            <ModeBadge mode={link.mode} line={link.fromLine} large />
            <span className="bold" style={{ fontSize: '1.05rem' }} aria-label="wird zu">
              →
            </span>
            <ModeBadge mode={link.mode} line={link.toLine} large />
            <Pill kind={meta.pill}>{meta.label}</Pill>
            {link.activeNow && <Pill kind="teal">gilt jetzt</Pill>}
          </div>

          <div style={{ marginTop: 8 }}>
            <Link to={`/durchbindungen/${link.id}`} className="bold" style={{ color: 'var(--text)' }}>
              an {link.stopName}
            </Link>
            {link.toDirection && <span className="muted small"> → {link.toDirection}</span>}
          </div>

          <div className="row wrap small muted" style={{ gap: 9, marginTop: 5 }}>
            <span>{weekdaysLabel(link.weekdays)}</span>
            <span>·</span>
            <span>{timeWindowLabel(link.validFromTime, link.validToTime)}</span>
            {link.layoverMinutes != null && (
              <>
                <span>·</span>
                <span>{link.layoverMinutes} min Standzeit</span>
              </>
            )}
            {link.operator && (
              <>
                <span>·</span>
                <span className="truncate">{link.operator}</span>
              </>
            )}
          </div>

          <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
            {link.staySeated ? (
              <Pill kind="ok">
                <IconSeat size={13} /> sitzen bleiben
              </Pill>
            ) : (
              <Pill kind="warn">Fahrzeugwechsel</Pill>
            )}
            {!link.samePlatform && <Pill kind="warn">anderer Steig</Pill>}
            {link.ticketNote && <Pill kind="warn">🎫 Tarifgrenze</Pill>}
          </div>

          {link.note && (
            <p className="small muted" style={{ marginTop: 9, marginBottom: 0 }}>
              {link.note.length > 190 ? `${link.note.slice(0, 190)}…` : link.note}
            </p>
          )}

          <div className="row wrap tiny faint" style={{ gap: 8, marginTop: 9 }}>
            {link.author && <span>von @{link.author.handle}</span>}
            <span>· {relativeTime(link.createdAt)}</span>
            <span>· {link.confirmCount} ✓</span>
            {link.disputeCount > 0 && <span>· {link.disputeCount} ✕</span>}
          </div>
        </div>

        {onVote && (
          <div className="stack" style={{ gap: 5, flexShrink: 0 }}>
            <button
              className={`btn sm ${link.myVote === 1 ? 'active' : ''}`}
              onClick={() => onVote(link.myVote === 1 ? 0 : 1)}
              title="Ich habe das auch erlebt"
              aria-label="Bestätigen"
            >
              ✓ {link.confirmCount}
            </button>
            <button
              className={`btn sm ${link.myVote === -1 ? 'active' : ''}`}
              onClick={() => onVote(link.myVote === -1 ? 0 : -1)}
              title="Stimmt so nicht (mehr)"
              aria-label="Widersprechen"
            >
              ✕ {link.disputeCount}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export default function Links() {
  const toast = useToast();
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const [links, setLinks] = useState<LineLink[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [stats, setStats] = useState<{ byStatus: { status: string; c: number }[]; topStops: { stop_name: string; c: number }[] } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ links: LineLink[]; total: number }>(
        `/api/links${qs({ status: status || undefined, q: query || undefined, limit: 50 })}`,
      );
      setLinks(res.links);
      setTotal(res.total);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, query]);

  useEffect(() => {
    const t = setTimeout(() => void load(), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  useEffect(() => {
    api.get<any>('/api/links/stats').then(setStats).catch(() => setStats(null));
  }, []);

  const vote = async (link: LineLink, value: 1 | -1 | 0) => {
    if (!me) {
      toast('Zum Abstimmen bitte anmelden.', 'error');
      return;
    }
    try {
      const res = await api.post<{ link: LineLink }>(`/api/links/${link.id}/vote`, { vote: value });
      setLinks((cur) => cur?.map((l) => (l.id === link.id ? res.link : l)) ?? null);
      toast(value === 1 ? 'Danke – bestätigt!' : value === -1 ? 'Widerspruch gespeichert.' : 'Stimme zurückgezogen.', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const verified = stats?.byStatus.find((s) => s.status === 'verified')?.c ?? 0;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Durchbindungen</h1>
        <div className="sub">
          Fahrten, bei denen ein Fahrzeug am Halt nur die Liniennummer wechselt und weiterfährt – gesammelt und
          geprüft von der Community. Der Planer rechnet sie automatisch mit ein.
        </div>
      </div>

      <div className="banner info">
        <IconSeat size={20} />
        <div>
          <strong>Was ist eine Durchbindung?</strong> Der Bus fährt als Linie 12 bis zur Endhaltestelle und
          fährt dort als Linie 34 weiter. Die offizielle Auskunft zeigt einen Umstieg an – tatsächlich kannst du
          einfach sitzen bleiben. Genau diese Fälle sammeln wir hier.
        </div>
      </div>

      {stats && (
        <div className="grid-3">
          <div className="stat">
            <div className="value">{total}</div>
            <div className="label">Einträge insgesamt</div>
          </div>
          <div className="stat">
            <div className="value" style={{ color: 'var(--ok)' }}>{verified}</div>
            <div className="label">verifiziert</div>
          </div>
          <div className="stat">
            <div className="value text">{stats.topStops[0]?.stop_name ?? '—'}</div>
            <div className="label">Halt mit den meisten Einträgen</div>
          </div>
        </div>
      )}

      <div className="card pad stack" style={{ gap: 10 }}>
        <div className="field">
          <div style={{ position: 'relative' }}>
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              placeholder="Linie, Haltestelle oder Stichwort suchen"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setParams(e.target.value ? { q: e.target.value } : {}, { replace: true });
              }}
            />
            <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }}>
              <IconSearch size={17} />
            </span>
          </div>
        </div>
        <div className="chips">
          {STATUS_FILTERS.map((f) => (
            <button key={f.key} className={`chip ${status === f.key ? 'active' : ''}`} onClick={() => setStatus(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner error={error} onRetry={load} />}
      {loading && <Loading rows={3} />}

      {links && !loading && (
        links.length === 0 ? (
          <Empty
            icon="🔗"
            title="Noch keine Durchbindung gefunden"
            hint="Kennst du eine Linie, die unterwegs die Nummer wechselt? Trag sie ein – andere bestätigen sie dann."
            action={
              <Link className="btn primary" to="/durchbindungen/neu">
                Durchbindung eintragen
              </Link>
            }
          />
        ) : (
          <div className="stack">
            {links.map((l) => (
              <LinkCard key={l.id} link={l} onVote={(v) => void vote(l, v)} />
            ))}
          </div>
        )
      )}

      <Link className="fab" to="/durchbindungen/neu" aria-label="Durchbindung eintragen" title="Durchbindung eintragen">
        <IconPlus size={26} />
      </Link>
    </div>
  );
}
