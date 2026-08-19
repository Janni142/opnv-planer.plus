import { useEffect, useState } from 'react';
import { api, qs } from '../lib/api';

interface FareResult {
  tripsPerMonth: number;
  options: { id: string; label: string; monthlyEur: number; detail: string }[];
  recommendation: { id: string; label: string; monthlyEur: number };
  savingsVsSingle: number;
  note: string;
}

interface Co2Result {
  km: number;
  transitGrams: number;
  carGrams: number;
  savedGrams: number;
  savedPercent: number;
}

export default function Tools() {
  const [tripsPerWeek, setTripsPerWeek] = useState(10);
  const [singleTicket, setSingleTicket] = useState(3.8);
  const [monthlyTicket, setMonthlyTicket] = useState(72);
  const [fare, setFare] = useState<FareResult | null>(null);

  const [km, setKm] = useState(12);
  const [mode, setMode] = useState('bus');
  const [co2, setCo2] = useState<Co2Result | null>(null);

  const [buffer, setBuffer] = useState(6);
  const [incomingDelay, setIncomingDelay] = useState(4);
  const [walk, setWalk] = useState(2);
  const [staySeated, setStaySeated] = useState(false);
  const [risk, setRisk] = useState<{ level: string; remainingMinutes: number | null; advice: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .get<FareResult>(`/api/tools/fare${qs({ tripsPerWeek, singleTicketEur: singleTicket, monthlyTicketEur: monthlyTicket })}`)
        .then(setFare)
        .catch(() => setFare(null));
    }, 200);
    return () => clearTimeout(t);
  }, [tripsPerWeek, singleTicket, monthlyTicket]);

  useEffect(() => {
    api.get<Co2Result>(`/api/tools/co2${qs({ km, mode })}`).then(setCo2).catch(() => setCo2(null));
  }, [km, mode]);

  useEffect(() => {
    api
      .get<any>(`/api/tools/transfer-risk${qs({ bufferMinutes: buffer, incomingDelay, walkMinutes: walk, staySeated })}`)
      .then(setRisk)
      .catch(() => setRisk(null));
  }, [buffer, incomingDelay, walk, staySeated]);

  const riskColor =
    risk?.level === 'safe' || risk?.level === 'none' ? 'ok' : risk?.level === 'tight' ? 'warn' : 'danger';

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Werkzeuge</h1>
        <div className="sub">Kleine Helfer rund ums Fahren: Tarifvergleich, CO₂-Bilanz und Umstiegs-Check.</div>
      </div>

      <div className="card pad stack">
        <h2>🎫 Lohnt sich welches Ticket?</h2>
        <div className="field">
          <label htmlFor="tpw">Fahrten pro Woche: {tripsPerWeek}</label>
          <input id="tpw" type="range" min={0} max={40} value={tripsPerWeek} onChange={(e) => setTripsPerWeek(Number(e.target.value))} />
          <span className="hint">Hin- und Rückweg zählen als zwei Fahrten.</span>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="single">Einzelfahrschein (€)</label>
            <input id="single" className="input" type="number" step="0.1" min="0" value={singleTicket} onChange={(e) => setSingleTicket(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="monthly">Verbund-Monatskarte (€)</label>
            <input id="monthly" className="input" type="number" step="1" min="0" value={monthlyTicket} onChange={(e) => setMonthlyTicket(Number(e.target.value))} />
          </div>
        </div>

        {fare && (
          <>
            <div className="stack" style={{ gap: 7 }}>
              {fare.options.map((o, i) => (
                <div
                  key={o.id}
                  className="row between"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: i === 0 ? 'var(--ok-soft)' : 'var(--surface-2)',
                    border: i === 0 ? '1px solid var(--ok)' : '1px solid var(--border)',
                  }}
                >
                  <div>
                    <div className="bold small">
                      {i === 0 && '👑 '}
                      {o.label}
                    </div>
                    <div className="tiny faint">{o.detail}</div>
                  </div>
                  <div className="bold mono">{o.monthlyEur.toFixed(2)} €</div>
                </div>
              ))}
            </div>
            {fare.savingsVsSingle > 0 && (
              <div className="banner ok">
                <span aria-hidden="true">💶</span>
                <div>
                  Mit <strong>{fare.recommendation.label}</strong> sparst du gegenüber Einzelfahrscheinen etwa{' '}
                  <strong>{fare.savingsVsSingle.toFixed(2)} € im Monat</strong>.
                </div>
              </div>
            )}
            <p className="tiny faint">{fare.note}</p>
          </>
        )}
      </div>

      <div className="card pad stack">
        <h2>🌱 CO₂ im Vergleich zum Auto</h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="km">Strecke (km)</label>
            <input id="km" className="input" type="number" min="0" value={km} onChange={(e) => setKm(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="co2mode">Verkehrsmittel</label>
            <select id="co2mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="bus">Bus</option>
              <option value="tram">Straßenbahn</option>
              <option value="subway">U-Bahn</option>
              <option value="suburban">S-Bahn</option>
              <option value="regional">Regionalzug</option>
              <option value="express">Fernverkehr</option>
            </select>
          </div>
        </div>
        {co2 && (
          <div className="grid-3">
            <div className="stat">
              <div className="value">{(co2.transitGrams / 1000).toFixed(1)} kg</div>
              <div className="label">mit dem ÖPNV</div>
            </div>
            <div className="stat">
              <div className="value">{(co2.carGrams / 1000).toFixed(1)} kg</div>
              <div className="label">mit dem Auto</div>
            </div>
            <div className="stat">
              <div className="value" style={{ color: 'var(--ok)' }}>−{co2.savedPercent}%</div>
              <div className="label">gespart</div>
            </div>
          </div>
        )}
        <p className="tiny faint">Richtwerte in g CO₂-Äquivalent pro Personenkilometer.</p>
      </div>

      <div className="card pad stack">
        <h2>⇄ Schaffe ich den Anschluss?</h2>
        <label className="checkbox">
          <input type="checkbox" checked={staySeated} onChange={(e) => setStaySeated(e.target.checked)} />
          <span>
            <span className="bold">Durchbindung – ich bleibe sitzen</span>
            <span className="small muted" style={{ display: 'block' }}>
              Wenn das Fahrzeug nur die Liniennummer wechselt, gibt es kein Anschlussrisiko.
            </span>
          </span>
        </label>
        {!staySeated && (
          <>
            <div className="field">
              <label htmlFor="buf">Geplante Umsteigezeit: {buffer} min</label>
              <input id="buf" type="range" min={0} max={30} value={buffer} onChange={(e) => setBuffer(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="del">Verspätung der ankommenden Fahrt: {incomingDelay} min</label>
              <input id="del" type="range" min={0} max={30} value={incomingDelay} onChange={(e) => setIncomingDelay(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="wal">Fußweg am Halt: {walk} min</label>
              <input id="wal" type="range" min={0} max={15} value={walk} onChange={(e) => setWalk(Number(e.target.value))} />
            </div>
          </>
        )}
        {risk && (
          <div className={`banner ${riskColor}`}>
            <span aria-hidden="true">{riskColor === 'ok' ? '✓' : riskColor === 'warn' ? '⚠' : '✕'}</span>
            <div>
              <strong>
                {risk.remainingMinutes !== null ? `${risk.remainingMinutes} min Puffer` : 'Kein Umstieg nötig'}
              </strong>
              <div style={{ marginTop: 2 }}>{risk.advice}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
