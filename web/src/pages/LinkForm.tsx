import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { LineLink, TransitMode } from '../lib/types';
import { StopInput, type StopValue } from '../components/StopInput';
import { IconSeat } from '../components/Icons';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MODES: { value: TransitMode; label: string }[] = [
  { value: 'bus', label: 'Bus' },
  { value: 'tram', label: 'Straßenbahn' },
  { value: 'subway', label: 'U-Bahn' },
  { value: 'suburban', label: 'S-Bahn' },
  { value: 'regional', label: 'Regionalzug' },
  { value: 'ferry', label: 'Fähre' },
  { value: 'other', label: 'Sonstiges' },
];

const PRESETS: { label: string; mask: string }[] = [
  { label: 'täglich', mask: '1111111' },
  { label: 'Mo–Fr', mask: '1111100' },
  { label: 'Sa+So', mask: '0000011' },
];

export default function LinkForm() {
  const navigate = useNavigate();
  const toast = useToast();
  const { me } = useAuth();

  const [fromLine, setFromLine] = useState('');
  const [fromDirection, setFromDirection] = useState('');
  const [toLine, setToLine] = useState('');
  const [toDirection, setToDirection] = useState('');
  const [stop, setStop] = useState<StopValue | null>(null);
  const [mode, setMode] = useState<TransitMode>('bus');
  const [operator, setOperator] = useState('');
  const [region, setRegion] = useState(me?.homeRegion ?? '');
  const [weekdays, setWeekdays] = useState('1111111');
  const [allDay, setAllDay] = useState(false);
  const [fromTime, setFromTime] = useState('20:00');
  const [toTime, setToTime] = useState('23:59');
  const [staySeated, setStaySeated] = useState(true);
  const [samePlatform, setSamePlatform] = useState(true);
  const [layover, setLayover] = useState('');
  const [ticketNote, setTicketNote] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!me) {
    return (
      <div className="card pad stack center">
        <h1>Anmeldung nötig</h1>
        <p className="muted">
          Durchbindungen leben davon, dass man weiß, wer sie gemeldet hat. Melde dich an – das geht auch mit
          GitHub, Google oder Discord.
        </p>
        <Link className="btn primary" to="/login?redirect=/durchbindungen/neu">
          Anmelden
        </Link>
      </div>
    );
  }

  const toggleDay = (i: number) => {
    const arr = weekdays.split('');
    arr[i] = arr[i] === '1' ? '0' : '1';
    setWeekdays(arr.join(''));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fromLine.trim() || !toLine.trim()) {
      setError('Bitte beide Liniennummern angeben.');
      return;
    }
    if (!stop) {
      setError('Bitte die Haltestelle wählen, an der die Linien wechseln.');
      return;
    }
    if (!/[01]{7}/.test(weekdays) || !weekdays.includes('1')) {
      setError('Bitte mindestens einen Wochentag auswählen.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ link: LineLink }>('/api/links', {
        fromLine: fromLine.trim(),
        fromDirection: fromDirection.trim() || undefined,
        toLine: toLine.trim(),
        toDirection: toDirection.trim() || undefined,
        stopId: stop.id,
        stopName: stop.name,
        operator: operator.trim() || undefined,
        region: region.trim() || undefined,
        mode,
        weekdays,
        validFromTime: allDay ? null : fromTime,
        validToTime: allDay ? null : toTime,
        staySeated,
        samePlatform,
        vehicleChange: !staySeated,
        layoverMinutes: layover ? Number(layover) : null,
        ticketNote: ticketNote.trim() || null,
        note: note.trim(),
      });
      toast('Danke! Deine Durchbindung ist eingetragen.', 'ok');
      navigate(`/durchbindungen/${res.link.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <Link to="/durchbindungen" className="small">
        ← Zurück
      </Link>

      <div className="page-head">
        <h1>Durchbindung eintragen</h1>
        <div className="sub">
          Kennst du eine Fahrt, die unterwegs die Liniennummer wechselt? Trag sie hier ein – der Planer
          berücksichtigt sie dann für alle.
        </div>
      </div>

      <div className="banner info">
        <IconSeat size={20} />
        <div>
          <strong>Beispiel:</strong> Der Bus fährt als <b>Linie 12</b> bis <b>Farmsen</b>. Ab 20 Uhr steht dort
          dieselbe Fahrt auf der Anzeige als <b>Linie 34</b> und fährt weiter Richtung Billstedt – ohne dass man
          aussteigen muss.
        </div>
      </div>

      <form className="card pad stack" onSubmit={submit} style={{ gap: 16 }}>
        <div>
          <div className="bold" style={{ marginBottom: 8 }}>1. Ankommende Fahrt</div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="from-line">Liniennummer *</label>
              <input
                id="from-line"
                className="input"
                value={fromLine}
                onChange={(e) => setFromLine(e.target.value)}
                placeholder="z. B. 12"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="from-dir">Fahrtziel der ankommenden Fahrt</label>
              <input
                id="from-dir"
                className="input"
                value={fromDirection}
                onChange={(e) => setFromDirection(e.target.value)}
                placeholder="z. B. Farmsen"
              />
            </div>
          </div>
        </div>

        <div>
          <div className="bold" style={{ marginBottom: 8 }}>2. Wo wechselt die Nummer?</div>
          <StopInput label="Haltestelle *" value={stop} onChange={setStop} placeholder="Haltestelle suchen" />
        </div>

        <div>
          <div className="bold" style={{ marginBottom: 8 }}>3. Weiterfahrt</div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="to-line">Neue Liniennummer *</label>
              <input
                id="to-line"
                className="input"
                value={toLine}
                onChange={(e) => setToLine(e.target.value)}
                placeholder="z. B. 34"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="to-dir">Neues Fahrtziel</label>
              <input
                id="to-dir"
                className="input"
                value={toDirection}
                onChange={(e) => setToDirection(e.target.value)}
                placeholder="z. B. Billstedt"
              />
            </div>
          </div>
        </div>

        <div>
          <div className="bold" style={{ marginBottom: 8 }}>4. Wann gilt das?</div>
          <div className="field">
            <label>Wochentage</label>
            <div className="chips" style={{ marginBottom: 6 }}>
              {PRESETS.map((p) => (
                <button
                  key={p.mask}
                  type="button"
                  className={`chip ${weekdays === p.mask ? 'active' : ''}`}
                  onClick={() => setWeekdays(p.mask)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="chips">
              {WEEKDAYS.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  className={`chip ${weekdays[i] === '1' ? 'active' : ''}`}
                  onClick={() => toggleDay(i)}
                  aria-pressed={weekdays[i] === '1'}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <label className="checkbox" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            <span>Gilt den ganzen Tag</span>
          </label>

          {!allDay && (
            <div className="grid-2" style={{ marginTop: 6 }}>
              <div className="field">
                <label htmlFor="from-time">ab Uhrzeit</label>
                <input id="from-time" className="input" type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="to-time">bis Uhrzeit</label>
                <input id="to-time" className="input" type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} />
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="bold" style={{ marginBottom: 8 }}>5. Details</div>
          <label className="checkbox">
            <input type="checkbox" checked={staySeated} onChange={(e) => setStaySeated(e.target.checked)} />
            <span>
              <span className="bold">Sitzen bleiben ist möglich</span>
              <span className="small muted" style={{ display: 'block' }}>
                Es ist dasselbe Fahrzeug und man muss nicht aussteigen.
              </span>
            </span>
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={samePlatform} onChange={(e) => setSamePlatform(e.target.checked)} />
            <span>
              <span className="bold">Gleicher Bahn-/Bussteig</span>
              <span className="small muted" style={{ display: 'block' }}>
                Abhaken, wenn der Wagen für die Weiterfahrt an einen anderen Steig fährt.
              </span>
            </span>
          </label>

          <div className="grid-2" style={{ marginTop: 10 }}>
            <div className="field">
              <label htmlFor="layover">Standzeit (Minuten)</label>
              <input
                id="layover"
                className="input"
                type="number"
                min={0}
                max={120}
                value={layover}
                onChange={(e) => setLayover(e.target.value)}
                placeholder="z. B. 4"
              />
            </div>
            <div className="field">
              <label htmlFor="mode">Verkehrsmittel</label>
              <select id="mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as TransitMode)}>
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-2" style={{ marginTop: 4 }}>
            <div className="field">
              <label htmlFor="operator">Verkehrsunternehmen</label>
              <input id="operator" className="input" value={operator} onChange={(e) => setOperator(e.target.value)} placeholder="z. B. Hochbahn" />
            </div>
            <div className="field">
              <label htmlFor="region">Verbund / Region</label>
              <input id="region" className="input" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="z. B. HVV" />
            </div>
          </div>

          <div className="field" style={{ marginTop: 4 }}>
            <label htmlFor="ticket">Tarifhinweis</label>
            <input
              id="ticket"
              className="input"
              value={ticketNote}
              onChange={(e) => setTicketNote(e.target.value)}
              placeholder="z. B. neues Ticket nötig, weil die Fahrt tariflich endet"
            />
            <span className="hint">Nur ausfüllen, wenn für die Weiterfahrt ein neuer Fahrschein gebraucht wird.</span>
          </div>

          <div className="field" style={{ marginTop: 4 }}>
            <label htmlFor="note">Beschreibung</label>
            <textarea
              id="note"
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Wie hast du das beobachtet? Was sollten andere wissen?"
              maxLength={1000}
            />
            <span className="hint">{note.length}/1000 Zeichen</span>
          </div>
        </div>

        {error && <div className="banner danger">{error}</div>}

        <button className="btn primary block" type="submit" disabled={busy}>
          {busy ? <span className="spinner" /> : null} Durchbindung eintragen
        </button>
        <p className="tiny faint center" style={{ margin: 0 }}>
          Dein Eintrag startet als „Vorgeschlagen“. Sobald ihn genug Leute bestätigt haben, gilt er als
          verifiziert und fließt in die Umstiegszählung des Planers ein.
        </p>
      </form>
    </div>
  );
}
