import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';

export default function About() {
  const [status, setStatus] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);

  useEffect(() => {
    api.get('/api/transit/status').then(setStatus).catch(() => setStatus(null));
    api.get('/api/health').then(setHealth).catch(() => setHealth(null));
  }, []);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Über den ÖPNV Hub</h1>
        <div className="sub">Ein offener Nahverkehrs-Hub: Auskunft, Community-Wissen und Werkzeuge an einem Ort.</div>
      </div>

      <div className="card pad stack">
        <h2>Was der Hub anders macht</h2>
        <p>
          Fahrplanauskünfte kennen den offiziellen Fahrplan – aber nicht die Eigenheiten des Betriebs. Dass ein
          Bus abends am Endhalt einfach die Liniennummer wechselt und weiterfährt, steht in keinem Datensatz.
          Fahrgäste wissen das trotzdem.
        </p>
        <p>
          Deshalb sammelt der Hub diese <Link to="/durchbindungen">Durchbindungen</Link>: Wer eine kennt, trägt
          sie ein, andere bestätigen sie. Verifizierte Durchbindungen fließen direkt in die Verbindungssuche ein –
          aus „1 Umstieg“ wird dann „0 echte Umstiege, du kannst sitzen bleiben“.
        </p>
      </div>

      <div className="card pad stack">
        <h2>Datenquellen</h2>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>
            <strong>Transitous / MOTIS</strong> – freie, community-betriebene Fahrplaninstanz mit weltweiten
            GTFS- und Echtzeitdaten, ohne API-Schlüssel.
          </li>
          <li>
            <strong>transport.rest</strong> – öffentliche HAFAS-Schnittstellen der Deutschen Bahn und einzelner
            Verkehrsverbünde.
          </li>
          <li>
            <strong>OpenStreetMap</strong> – Kartenhintergrund und Geokodierung.
          </li>
          <li>
            <strong>Community</strong> – Durchbindungen, Störungsmeldungen und Beiträge stammen von den
            Nutzerinnen und Nutzern.
          </li>
        </ul>
        {status && (
          <div className="card pad" style={{ background: 'var(--surface-2)' }}>
            <div className="tiny faint bold">AKTUELLER STATUS</div>
            <div className="small" style={{ marginTop: 5 }}>
              Konfiguriert: <code>{status.configured}</code>
            </div>
            {status.chain?.map((c: any) => (
              <div key={c.id} className="small row" style={{ gap: 7, marginTop: 3 }}>
                <span className={`pill ${c.coolingDown ? 'danger' : 'ok'}`}>{c.coolingDown ? 'offline' : 'bereit'}</span>
                <span className="truncate">{c.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card pad stack">
        <h2>Als App installieren</h2>
        <p className="small">
          Der Hub ist eine Progressive Web App. Auf dem Handy lässt er sich zum Home-Bildschirm hinzufügen und
          startet dann im Vollbild wie eine native App – inklusive Offline-Zugriff auf zuletzt geladene Daten.
        </p>
        <ul className="small" style={{ margin: 0, paddingLeft: 20 }}>
          <li>
            <strong>Android / Chrome:</strong> Menü ⋮ → „App installieren“
          </li>
          <li>
            <strong>iPhone / Safari:</strong> Teilen-Symbol → „Zum Home-Bildschirm“
          </li>
          <li>
            <strong>Desktop:</strong> Symbol in der Adressleiste oder Menü → „Installieren“
          </li>
        </ul>
      </div>

      <div className="card pad stack">
        <h2>Mitmachen &amp; Regeln</h2>
        <p className="small">
          Trag nur ein, was du selbst beobachtet hast oder was belegbar ist. Wenn sich etwas geändert hat,
          widersprich – das ist genauso wertvoll wie ein neuer Eintrag. Keine personenbezogenen Daten in
          Beiträgen, kein Fahrpersonal an den Pranger stellen.
        </p>
        <p className="small">
          Wichtig: Die Angaben hier sind Fahrgastwissen, keine offizielle Auskunft des Verkehrsunternehmens.
          Im Zweifel gilt der Aushang vor Ort.
        </p>
      </div>

      <div className="card pad">
        <div className="tiny faint">
          ÖPNV Hub {health?.version ? `v${health.version}` : ''} · MIT-Lizenz ·{' '}
          <a href="https://github.com/Janni142/opnv-planer.plus" target="_blank" rel="noreferrer">
            Quellcode auf GitHub
          </a>
        </div>
      </div>
    </div>
  );
}
