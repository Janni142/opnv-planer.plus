import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { errorMessage, useAuth, useInstallPrompt, useLocalState, useToast } from '../lib/store';
import { toLocalInput } from '../lib/format';
import type { Journey, SourceInfo, TransitMode } from '../lib/types';
import { JourneyCard } from '../components/JourneyCard';
import { StopInput, type StopValue } from '../components/StopInput';
import { Empty, ErrorBanner, Loading, SourceNote } from '../components/common';
import { IconDownload, IconSearch, IconSwap } from '../components/Icons';

const MODE_FILTERS: { mode: TransitMode; label: string }[] = [
  { mode: 'suburban', label: 'S-Bahn' },
  { mode: 'subway', label: 'U-Bahn' },
  { mode: 'tram', label: 'Tram' },
  { mode: 'bus', label: 'Bus' },
  { mode: 'regional', label: 'Regional' },
  { mode: 'express', label: 'Fernverkehr' },
  { mode: 'ferry', label: 'Fähre' },
];

type SortKey = 'departure' | 'fastest' | 'transfers';

export default function Planner() {
  const toast = useToast();
  const { me, favorites, refreshFavorites } = useAuth();
  const [params, setParams] = useSearchParams();
  const { canInstall, installed, install } = useInstallPrompt();
  const [installDismissed, setInstallDismissed] = useLocalState('oepnv-install-dismissed', false);

  const [from, setFrom] = useState<StopValue | null>(null);
  const [to, setTo] = useState<StopValue | null>(null);
  const [via, setVia] = useState<StopValue | null>(null);
  const [showVia, setShowVia] = useState(false);
  const [timeMode, setTimeMode] = useState<'now' | 'departure' | 'arrival'>('now');
  const [when, setWhen] = useState(() => toLocalInput(new Date()));
  const [modes, setModes] = useState<TransitMode[]>([]);
  const [sort, setSort] = useLocalState<SortKey>('oepnv-sort', 'departure');
  const [minTransfer, setMinTransfer] = useLocalState('oepnv-min-transfer', 3);
  const [accessible, setAccessible] = useLocalState('oepnv-accessible', false);
  const [bike, setBike] = useState(false);
  const [showOptions, setShowOptions] = useState(false);

  const [journeys, setJourneys] = useState<Journey[] | null>(null);
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ fromName: string; fromId: string; toName: string; toId: string }[]>([]);

  const favStops = favorites
    .filter((f) => f.type === 'stop')
    .map((f) => ({ id: f.refId, label: f.label }));
  const savedJourneys = favorites.filter((f) => f.type === 'journey');

  useEffect(() => {
    if (!me) {
      setHistory([]);
      return;
    }
    api
      .get<{ history: any[] }>('/api/me/history')
      .then((r) => setHistory(r.history.slice(0, 5)))
      .catch(() => setHistory([]));
  }, [me]);

  const search = useCallback(
    async (
      f: StopValue,
      t: StopValue,
      opts?: { via?: StopValue | null; at?: string; mode?: 'now' | 'departure' | 'arrival' },
    ) => {
      setLoading(true);
      setError(null);
      try {
        const effectiveMode = opts?.mode ?? timeMode;
        const iso =
          opts?.at ?? (effectiveMode === 'now' ? undefined : new Date(when).toISOString());
        const res = await api.get<{ journeys: Journey[]; source: SourceInfo }>(
          `/api/transit/journeys${qs({
            from: f.id,
            to: t.id,
            via: opts?.via?.id ?? via?.id,
            departure: effectiveMode === 'arrival' ? undefined : iso,
            arrival: effectiveMode === 'arrival' ? iso : undefined,
            results: 6,
            modes: modes.length ? modes.join(',') : undefined,
            minTransferTime: minTransfer,
            accessibility: accessible ? 'full' : undefined,
            bike: bike || undefined,
            sort,
            fromName: f.name,
            toName: t.name,
          })}`,
        );
        setJourneys(res.journeys);
        setSource(res.source);
        if (res.journeys.length === 0) setError('Für diese Anfrage wurde keine Verbindung gefunden.');
      } catch (err) {
        setError(errorMessage(err));
        setJourneys(null);
      } finally {
        setLoading(false);
      }
    },
    [timeMode, when, via, modes, minTransfer, accessible, bike, sort],
  );

  // Verbindung aus der URL wiederherstellen (teilbare Links)
  useEffect(() => {
    const fromId = params.get('from');
    const toId = params.get('to');
    const fromName = params.get('fromName');
    const toName = params.get('toName');
    const dep = params.get('departure');
    const arr = params.get('arrival');
    if (fromId && toId && fromName && toName && !journeys && !loading) {
      const f = { id: fromId, name: fromName };
      const t = { id: toId, name: toName };
      setFrom(f);
      setTo(t);
      const iso = arr ?? dep;
      if (iso && !Number.isNaN(new Date(iso).getTime())) {
        const mode = arr ? 'arrival' : 'departure';
        setTimeMode(mode);
        setWhen(toLocalInput(new Date(iso)));
        void search(f, t, { at: iso, mode });
      } else {
        void search(f, t);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!from || !to) {
      toast('Bitte Start und Ziel auswählen.', 'error');
      return;
    }
    const next: Record<string, string> = {
      from: from.id,
      to: to.id,
      fromName: from.name,
      toName: to.name,
    };
    if (timeMode !== 'now') {
      next[timeMode === 'arrival' ? 'arrival' : 'departure'] = new Date(when).toISOString();
    }
    setParams(next, { replace: true });
    void search(from, to);
  };

  const swap = () => {
    setFrom(to);
    setTo(from);
    if (from && to) void search(to, from);
  };

  const saveJourney = async () => {
    if (!me) {
      toast('Zum Speichern bitte anmelden.', 'error');
      return;
    }
    if (!from || !to) return;
    try {
      await api.post('/api/me/favorites', {
        type: 'journey',
        refId: `${from.id}>${to.id}`,
        label: `${from.name} → ${to.name}`,
        data: { fromId: from.id, fromName: from.name, toId: to.id, toName: to.name },
      });
      await refreshFavorites();
      toast('Verbindung gemerkt.', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const quickRoute = (fromId: string, fromName: string, toId: string, toName: string) => {
    const f = { id: fromId, name: fromName };
    const t = { id: toId, name: toName };
    setFrom(f);
    setTo(t);
    setParams({ from: fromId, to: toId, fromName, toName }, { replace: true });
    void search(f, t);
  };

  const homeFav = favorites.find((f) => f.slot === 'home');
  const workFav = favorites.find((f) => f.slot === 'work');

  return (
    <div className="stack" style={{ gap: 14 }}>
      {!installed && canInstall && !installDismissed && (
        <div className="card pad install-card">
          <div className="row between" style={{ gap: 12 }}>
            <div>
              <div className="bold" style={{ fontSize: '1rem' }}>
                ÖPNV Hub aufs Handy legen
              </div>
              <div className="small" style={{ opacity: 0.94, marginTop: 3 }}>
                Als App zum Home-Bildschirm hinzufügen: Vollbild, Offline-Zugriff auf Favoriten und schnellere Starts.
              </div>
            </div>
            <IconDownload size={28} />
          </div>
          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            <button className="btn" onClick={() => void install()}>
              Installieren
            </button>
            <button className="btn ghost" style={{ color: '#fff' }} onClick={() => setInstallDismissed(true)}>
              Später
            </button>
          </div>
        </div>
      )}

      <form className="card pad stack" onSubmit={submit}>
        <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
          <div className="grow">
            <StopInput label="Von" value={from} onChange={setFrom} favorites={favStops} placeholder="Start" />
          </div>
          <button type="button" className="icon-btn" onClick={swap} aria-label="Start und Ziel tauschen" title="Tauschen">
            <IconSwap />
          </button>
        </div>

        {showVia && (
          <StopInput label="Über (optional)" value={via} onChange={setVia} favorites={favStops} placeholder="Zwischenhalt" />
        )}

        <StopInput label="Nach" value={to} onChange={setTo} favorites={favStops} placeholder="Ziel" />

        <div className="row wrap" style={{ gap: 8 }}>
          <div className="segmented">
            {(
              [
                ['now', 'Jetzt'],
                ['departure', 'Abfahrt'],
                ['arrival', 'Ankunft'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={timeMode === key ? 'active' : ''}
                onClick={() => setTimeMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {timeMode !== 'now' && (
            <input
              className="input grow"
              style={{ minWidth: 190 }}
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              aria-label={timeMode === 'arrival' ? 'Ankunftszeit' : 'Abfahrtszeit'}
            />
          )}
        </div>

        <div className="row wrap between">
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setShowOptions((s) => !s)}
            aria-expanded={showOptions}
          >
            {showOptions ? 'Optionen ausblenden' : 'Mehr Optionen'}
            {(modes.length > 0 || accessible || bike || via) && <span className="pill info">aktiv</span>}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => setShowVia((v) => !v)}>
            {showVia ? 'Ohne Zwischenhalt' : '+ Über'}
          </button>
        </div>

        {showOptions && (
          <div className="stack" style={{ gap: 12, paddingTop: 4 }}>
            <div className="field">
              <label>Verkehrsmittel</label>
              <div className="chips">
                {MODE_FILTERS.map((m) => (
                  <button
                    key={m.mode}
                    type="button"
                    className={`chip ${modes.includes(m.mode) ? 'active' : ''}`}
                    onClick={() =>
                      setModes((cur) =>
                        cur.includes(m.mode) ? cur.filter((x) => x !== m.mode) : [...cur, m.mode],
                      )
                    }
                  >
                    {m.label}
                  </button>
                ))}
                {modes.length > 0 && (
                  <button type="button" className="chip" onClick={() => setModes([])}>
                    zurücksetzen
                  </button>
                )}
              </div>
              <span className="hint">Ohne Auswahl werden alle Verkehrsmittel berücksichtigt.</span>
            </div>

            <div className="field">
              <label htmlFor="min-transfer">Mindestumsteigezeit: {minTransfer} min</label>
              <input
                id="min-transfer"
                type="range"
                min={0}
                max={20}
                step={1}
                value={minTransfer}
                onChange={(e) => setMinTransfer(Number(e.target.value))}
              />
              <span className="hint">Mehr Zeit einplanen, wenn du nicht rennen möchtest.</span>
            </div>

            <label className="checkbox">
              <input type="checkbox" checked={accessible} onChange={(e) => setAccessible(e.target.checked)} />
              <span>
                <span className="bold">Barrierefrei</span>
                <span className="small muted" style={{ display: 'block' }}>
                  Nur stufenfreie Umstiege und Fahrzeuge suchen.
                </span>
              </span>
            </label>

            <label className="checkbox">
              <input type="checkbox" checked={bike} onChange={(e) => setBike(e.target.checked)} />
              <span>
                <span className="bold">Fahrradmitnahme</span>
                <span className="small muted" style={{ display: 'block' }}>
                  Nur Fahrten, in denen Räder erlaubt sind.
                </span>
              </span>
            </label>
          </div>
        )}

        <button className="btn primary block" type="submit" disabled={loading}>
          {loading ? <span className="spinner" /> : <IconSearch size={18} />}
          {loading ? 'Suche läuft …' : 'Verbindung suchen'}
        </button>
      </form>

      {(homeFav || workFav || savedJourneys.length > 0 || history.length > 0) && !journeys && (
        <div className="card pad stack" style={{ gap: 10 }}>
          <div className="bold small">Schnellzugriff</div>
          {(homeFav || workFav) && (
            <div className="chips">
              {homeFav && to && (
                <button className="chip" onClick={() => quickRoute(homeFav.refId, homeFav.label, to.id, to.name)}>
                  🏠 von zu Hause
                </button>
              )}
              {homeFav && workFav && (
                <button
                  className="chip active"
                  onClick={() => quickRoute(homeFav.refId, homeFav.label, workFav.refId, workFav.label)}
                >
                  🏠 → 💼 Arbeitsweg
                </button>
              )}
              {workFav && homeFav && (
                <button
                  className="chip"
                  onClick={() => quickRoute(workFav.refId, workFav.label, homeFav.refId, homeFav.label)}
                >
                  💼 → 🏠 Heimweg
                </button>
              )}
            </div>
          )}
          {savedJourneys.length > 0 && (
            <div className="chips">
              {savedJourneys.map((f) => (
                <button
                  key={f.id}
                  className="chip"
                  onClick={() => quickRoute(f.data.fromId, f.data.fromName, f.data.toId, f.data.toName)}
                >
                  ★ {f.label}
                </button>
              ))}
            </div>
          )}
          {history.length > 0 && (
            <>
              <div className="tiny faint">Zuletzt gesucht</div>
              <div className="chips">
                {history.map((h, i) => (
                  <button key={i} className="chip" onClick={() => quickRoute(h.fromId, h.fromName, h.toId, h.toName)}>
                    {h.fromName} → {h.toName}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {error && !loading && <ErrorBanner error={error} onRetry={() => from && to && void search(from, to)} />}

      {loading && <Loading rows={3} />}

      {journeys && journeys.length > 0 && !loading && (
        <>
          <SourceNote source={source} />

          <div className="row between wrap" style={{ gap: 8 }}>
            <div className="segmented">
              {(
                [
                  ['departure', 'Abfahrt'],
                  ['fastest', 'Schnellste'],
                  ['transfers', 'Wenig Umsteigen'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={sort === key ? 'active' : ''}
                  onClick={() => {
                    setSort(key);
                    if (from && to) void search(from, to);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button className="btn ghost sm" onClick={saveJourney}>
              ☆ Merken
            </button>
          </div>

          {journeys.some((j) => j.staySeatedTransfers > 0) && (
            <div className="banner ok">
              <span aria-hidden="true">🪑</span>
              <div>
                <strong>Durchbindung gefunden.</strong> Bei mindestens einer Verbindung wechselt das Fahrzeug nur
                die Liniennummer – du kannst sitzen bleiben. Der Hub zählt solche Übergänge nicht als Umstieg.
              </div>
            </div>
          )}

          <div className="stack">
            {journeys.map((j, i) => (
              // Verbindungen mit Durchbindung sind aufgeklappt – der Hinweis
              // "sitzen bleiben" ist der Grund, warum sie interessant sind.
              <JourneyCard key={j.id} journey={j} defaultExpanded={i === 0 || j.staySeatedTransfers > 0} />
            ))}
          </div>

          <div className="row" style={{ justifyContent: 'center', marginTop: 4 }}>
            <button
              className="btn"
              onClick={() => {
                const last = journeys.at(-1);
                if (!last?.departure || !from || !to) return;
                setTimeMode('departure');
                setWhen(toLocalInput(new Date(new Date(last.departure).getTime() + 60_000)));
                setTimeout(() => void search(from, to), 0);
              }}
            >
              Spätere Verbindungen
            </button>
          </div>
        </>
      )}

      {!journeys && !loading && !error && (
        <Empty
          icon="🧭"
          title="Wohin soll es gehen?"
          hint="Start und Ziel eingeben – der Hub berücksichtigt dabei auch die von der Community gemeldeten Durchbindungen und zählt sie nicht als Umstieg."
          action={
            <Link className="btn" to="/durchbindungen">
              Durchbindungen ansehen
            </Link>
          }
        />
      )}
    </div>
  );
}
