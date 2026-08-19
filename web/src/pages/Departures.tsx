import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { countdown, hhmm, relativeTime } from '../lib/format';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { Departure, Report, SourceInfo, TripDetails } from '../lib/types';
import { StopInput, type StopValue } from '../components/StopInput';
import { DelayChip, Empty, ErrorBanner, Loading, ModeBadge, Modal, SourceNote } from '../components/common';
import { IconStar } from '../components/Icons';

export default function Departures() {
  const toast = useToast();
  const navigate = useNavigate();
  const { stopId } = useParams();
  const [params, setParams] = useSearchParams();
  const { me, favorites, refreshFavorites } = useAuth();

  const [stop, setStop] = useState<StopValue | null>(
    stopId ? { id: stopId, name: params.get('name') ?? stopId } : null,
  );
  const [board, setBoard] = useState<'departures' | 'arrivals'>('departures');
  const [rows, setRows] = useState<Departure[] | null>(null);
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('');
  const [trip, setTrip] = useState<TripDetails | null>(null);
  const [tripLoading, setTripLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(
    async (target: StopValue, kind: 'departures' | 'arrivals') => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<any>(
          `/api/transit/stops/${encodeURIComponent(target.id)}/${kind}${qs({ duration: 120 })}`,
        );
        setRows(kind === 'departures' ? res.departures : res.arrivals);
        setSource(res.source);
        setUpdatedAt(new Date());
        const rep = await api.get<{ reports: Report[] }>(`/api/reports${qs({ stopId: target.id })}`);
        setReports(rep.reports);
      } catch (err) {
        setError(errorMessage(err));
        setRows(null);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (stop) void load(stop, board);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop?.id, board]);

  // Automatisch aktualisieren, solange die Seite sichtbar ist
  useEffect(() => {
    if (!stop) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load(stop, board);
    }, 45_000);
    return () => clearInterval(t);
  }, [stop, board, load]);

  const pickStop = (v: StopValue | null) => {
    setStop(v);
    if (v) {
      navigate(`/abfahrten/${encodeURIComponent(v.id)}?name=${encodeURIComponent(v.name)}`, { replace: true });
    }
  };

  const isFav = favorites.some((f) => f.type === 'stop' && f.refId === stop?.id);
  const toggleFav = async () => {
    if (!me) {
      toast('Zum Merken bitte anmelden.', 'error');
      return;
    }
    if (!stop) return;
    try {
      if (isFav) {
        const fav = favorites.find((f) => f.type === 'stop' && f.refId === stop.id);
        if (fav) await api.del(`/api/me/favorites/${fav.id}`);
        toast('Aus Favoriten entfernt.');
      } else {
        await api.post('/api/me/favorites', { type: 'stop', refId: stop.id, label: stop.name });
        toast('Haltestelle gemerkt.', 'ok');
      }
      await refreshFavorites();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const openTrip = async (tripId: string | null) => {
    if (!tripId) return;
    setTripLoading(true);
    try {
      const res = await api.get<{ trip: TripDetails }>(`/api/transit/trips/${encodeURIComponent(tripId)}`);
      setTrip(res.trip);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setTripLoading(false);
    }
  };

  const lines = [...new Set((rows ?? []).map((r) => r.line).filter(Boolean))] as string[];
  const visible = (rows ?? []).filter((r) => !filter || r.line === filter);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Abfahrtstafel</h1>
        <div className="sub">Live-Abfahrten inklusive Hinweis, wenn ein Kurs später die Liniennummer wechselt.</div>
      </div>

      <div className="card pad stack">
        <StopInput
          label="Haltestelle"
          value={stop}
          onChange={pickStop}
          autoFocus={!stop}
          favorites={favorites.filter((f) => f.type === 'stop').map((f) => ({ id: f.refId, label: f.label }))}
        />
        {stop && (
          <div className="row between wrap" style={{ gap: 8 }}>
            <div className="segmented">
              <button className={board === 'departures' ? 'active' : ''} onClick={() => setBoard('departures')}>
                Abfahrten
              </button>
              <button className={board === 'arrivals' ? 'active' : ''} onClick={() => setBoard('arrivals')}>
                Ankünfte
              </button>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" onClick={() => void load(stop, board)} disabled={loading}>
                {loading ? <span className="spinner" /> : '↻'} Aktualisieren
              </button>
              <button className={`btn sm ${isFav ? 'active' : ''}`} onClick={toggleFav}>
                <IconStar size={15} filled={isFav} /> {isFav ? 'Gemerkt' : 'Merken'}
              </button>
            </div>
          </div>
        )}
      </div>

      {reports.length > 0 && (
        <div className="banner warn">
          <span aria-hidden="true">⚠</span>
          <div>
            <strong>{reports.length} aktuelle Meldung{reports.length === 1 ? '' : 'en'} an dieser Haltestelle</strong>
            {reports.slice(0, 3).map((r) => (
              <div key={r.id} className="small" style={{ marginTop: 3 }}>
                {r.lineRef ? `Linie ${r.lineRef}: ` : ''}
                {r.body || r.type} <span className="tiny faint">({relativeTime(r.createdAt)})</span>
              </div>
            ))}
            <Link className="tiny" to="/stoerungen" style={{ display: 'inline-block', marginTop: 5 }}>
              Alle Störungen ansehen →
            </Link>
          </div>
        </div>
      )}

      {error && <ErrorBanner error={error} onRetry={() => stop && void load(stop, board)} />}
      {loading && !rows && <Loading rows={4} />}

      {rows && (
        <>
          <SourceNote source={source} />
          {lines.length > 1 && (
            <div className="chips">
              <button className={`chip ${!filter ? 'active' : ''}`} onClick={() => setFilter('')}>
                Alle
              </button>
              {lines.map((l) => (
                <button key={l} className={`chip ${filter === l ? 'active' : ''}`} onClick={() => setFilter(l)}>
                  {l}
                </button>
              ))}
            </div>
          )}

          {visible.length === 0 ? (
            <Empty icon="🕐" title="Keine Abfahrten im gewählten Zeitraum." />
          ) : (
            <div className="card">
              {visible.map((d, i) => (
                <div key={`${d.tripId}-${i}`} className="dep-row">
                  <div>
                    <div className="when mono">
                      {d.delayMinutes && d.delayMinutes !== 0 ? (
                        <span className={d.delayMinutes > 0 ? 'delay-late' : 'delay-ok'}>
                          {hhmm(d.realTime ?? d.plannedTime)}
                        </span>
                      ) : (
                        hhmm(d.realTime ?? d.plannedTime)
                      )}
                    </div>
                    <div className="countdown">{countdown(d.realTime ?? d.plannedTime)}</div>
                  </div>
                  <ModeBadge mode={d.mode} line={d.line} />
                  <button
                    className="grow"
                    style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0, cursor: d.tripId ? 'pointer' : 'default' }}
                    onClick={() => void openTrip(d.tripId)}
                  >
                    <div className="truncate bold small">{d.direction ?? d.lineName ?? '—'}</div>
                    <div className="tiny faint row wrap" style={{ gap: 6 }}>
                      {d.platform && <span>Steig {d.platform}</span>}
                      {d.delayMinutes !== null && d.delayMinutes !== 0 && (
                        <span className="time-struck">{hhmm(d.plannedTime)}</span>
                      )}
                      {d.operator && <span className="truncate">{d.operator}</span>}
                    </div>
                    {d.continuesAs && (
                      <div className="pill teal" style={{ marginTop: 4 }}>
                        🪑 fährt weiter als Linie {d.continuesAs.line}
                        {d.continuesAs.direction ? ` → ${d.continuesAs.direction}` : ''}
                      </div>
                    )}
                    {(d.remarks ?? []).slice(0, 1).map((r, k) => (
                      <div key={k} className="tiny" style={{ color: 'var(--warn)', marginTop: 3 }}>
                        {r}
                      </div>
                    ))}
                  </button>
                  <div>
                    {d.cancelled ? <span className="pill danger">fällt aus</span> : <DelayChip delay={d.delayMinutes} />}
                  </div>
                </div>
              ))}
            </div>
          )}

          {updatedAt && (
            <div className="tiny faint center">
              Zuletzt aktualisiert {updatedAt.toLocaleTimeString('de-DE')} · aktualisiert sich automatisch
            </div>
          )}
        </>
      )}

      {!stop && !loading && (
        <Empty
          icon="🚏"
          title="Haltestelle wählen"
          hint="Suche eine Haltestelle oder nutze deinen Standort, um die nächsten Abfahrten zu sehen."
        />
      )}

      {(trip || tripLoading) && (
        <Modal title={trip ? `${trip.line ?? ''} → ${trip.direction ?? ''}` : 'Fahrt wird geladen'} onClose={() => setTrip(null)}>
          {tripLoading && !trip ? (
            <Loading rows={2} />
          ) : trip ? (
            <div className="stack">
              <div className="row wrap" style={{ gap: 8 }}>
                <ModeBadge mode={trip.mode} line={trip.line} large />
                <span className="small muted">{trip.operator}</span>
              </div>
              <div className="stop-chain">
                {trip.stops.map((s, i) => (
                  <div key={`${s.id}-${i}`} className={`stop ${i === 0 || i === trip.stops.length - 1 ? 'edge' : ''}`}>
                    <span className="mono small" style={{ minWidth: 46 }}>
                      {hhmm(s.realTime ?? s.plannedTime)}
                    </span>
                    <span className={i === 0 || i === trip.stops.length - 1 ? 'bold' : ''}>{s.name}</span>
                    {s.delayMinutes ? <span className="pill danger">+{s.delayMinutes}</span> : null}
                  </div>
                ))}
              </div>
              {(trip.remarks ?? []).map((r, i) => (
                <div key={i} className="banner neutral">
                  {r}
                </div>
              ))}
            </div>
          ) : null}
        </Modal>
      )}
    </div>
  );
}
