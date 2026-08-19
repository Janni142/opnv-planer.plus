# ÖPNV Hub

Ein Nahverkehrs-Hub statt nur einer Fahrplanauskunft: Verbindungssuche mit
Echtzeitdaten, eine von der Community gepflegte Sammlung von **Durchbindungen**,
Störungsmeldungen, ein Community-Feed und ein paar nützliche Werkzeuge – als
installierbare Progressive Web App.

![Verbindung mit Durchbindung](docs/screenshots/01-planer-durchbindung.png)

---

## Die Idee: Durchbindungen

Fahrplanauskünfte kennen den offiziellen Fahrplan, aber nicht die Eigenheiten des
Betriebs. Ein typischer Fall:

> Der Bus fährt als **Linie 12** bis Farmsen. Ab 20 Uhr steht dort auf der Anzeige
> plötzlich **Linie 34**, und der Wagen fährt weiter Richtung Billstedt.
> Aussteigen muss niemand – man bleibt einfach sitzen.

Die offizielle Auskunft zeigt hier trotzdem einen Umstieg an. Der ÖPNV Hub
sammelt genau solche Fälle: Wer eine Durchbindung kennt, trägt sie ein, andere
bestätigen sie. Sobald genug unabhängige Bestätigungen vorliegen, gilt sie als
verifiziert und **fließt direkt in die Verbindungssuche ein**:

| ohne Community-Wissen | mit Durchbindung |
| --- | --- |
| 1 Umstieg in Farmsen | **ohne echten Umstieg** – 1 laut Fahrplan, 1× sitzen bleiben |

Der Hub kennt dabei die Feinheiten, die im Alltag wichtig sind: Gilt die
Durchbindung nur abends oder nur werktags? Bleibt der Wagen am selben Bussteig?
Braucht man für die Weiterfahrt einen neuen Fahrschein? Wechselt trotz
Durchbindung das Fahrzeug?

---

## Funktionen

**Fahren**
- Verbindungssuche mit Echtzeitdaten, Verspätungen, Zwischenhalten und Karte
- Sortierung nach Abfahrt, Reisezeit oder **echten** Umstiegen (Durchbindungen
  zählen nicht mit)
- Filter nach Verkehrsmittel, Mindestumsteigezeit, Barrierefreiheit,
  Fahrradmitnahme; Zwischenhalt („über“)
- Abfahrts- und Ankunftstafel mit Live-Aktualisierung, Linienfilter und
  Fahrtverlauf je Kurs
- Hinweis auf der Abfahrtstafel, wenn ein Kurs später die Liniennummer wechselt
- Teilbare Links: Start, Ziel und Zeit stehen in der URL

**Community**
- Durchbindungen eintragen, bearbeiten, bestätigen oder widerlegen –
  mit Wochentagen, Zeitfenster, Standzeit, Steig- und Tarifhinweisen
- Statusmodell: vorgeschlagen → verifiziert / umstritten / veraltet,
  automatisch aus den Stimmen berechnet
- Änderungshistorie und Beobachtungs-Kommentare je Eintrag
- Feed für Neuigkeiten, Tipps, Fragen und Fotos – mit Kommentaren, Likes,
  Schlagwörtern und Linien-/Haltestellenbezug
- Störungsmeldungen (Verspätung, Ausfall, Auslastung, Aufzug, Ersatzverkehr)
  mit Bestätigung durch andere und automatischem Ablauf
- Reputationspunkte, Abzeichen, Rangliste, öffentliche Profile
- Moderationswerkzeuge: Meldungen, Statusänderungen, Rollen

**Persönlich**
- Favoriten für Haltestellen, Linien und Verbindungen, inkl. Zuhause/Arbeit
- Abos für Linien, Haltestellen und Regionen mit Benachrichtigungen
- Suchverlauf, Benachrichtigungszentrum, Datenexport als JSON

**Werkzeuge**
- Tarifvergleich (Einzelfahrschein / Tageskarte / Monatskarte / Deutschlandticket)
- CO₂-Vergleich zum Auto
- Umstiegs-Check: Reicht der Puffer noch, wenn die ankommende Fahrt zu spät ist?
- Netzkarte mit Linien, Haltestellen, Meldungen und Durchbindungs-Halten

**App-Modus (PWA)**
- Zum Home-Bildschirm hinzufügen, Vollbild, eigener App-Eintrag
- Service Worker: App startet offline, zuletzt geladene Daten bleiben lesbar
- App-Shortcuts (Planer, Abfahrten, Durchbindungen, Melden)
- Helles und dunkles Design, große Tap-Ziele, sichere Bereiche für Notch-Geräte

---

## Screenshots

| Verbindungssuche | Abfahrtstafel | Durchbindungen |
| --- | --- | --- |
| ![](docs/screenshots/00-planer-suche.png) | ![](docs/screenshots/02-abfahrten.png) | ![](docs/screenshots/03-durchbindungen.png) |

| Durchbindung im Detail | Eintragen | Feed |
| --- | --- | --- |
| ![](docs/screenshots/04-durchbindung-detail.png) | ![](docs/screenshots/06-durchbindung-eintragen.png) | ![](docs/screenshots/07-feed.png) |

| Störungen | Netzkarte | Werkzeuge |
| --- | --- | --- |
| ![](docs/screenshots/08-stoerungen.png) | ![](docs/screenshots/09-karte.png) | ![](docs/screenshots/10-werkzeuge.png) |

| Anmeldung | Konto (hell) | Community (hell) |
| --- | --- | --- |
| ![](docs/screenshots/05-login.png) | ![](docs/screenshots/11-konto-hell.png) | ![](docs/screenshots/12-community-hell.png) |

Desktop:

![Desktop](docs/screenshots/13-desktop-planer.png)

---

## Schnellstart

```bash
git clone https://github.com/Janni142/opnv-planer.plus.git
cd opnv-planer.plus

npm install
cp .env.example .env        # optional – ohne .env laufen Standardwerte
npm run seed                # Beispieldaten (Nutzer, Durchbindungen, Beiträge)
npm run build               # Frontend bauen
npm start                   # http://localhost:4000
```

Für die Entwicklung mit Hot Reload:

```bash
npm run dev                 # API auf :4000, Vite auf :5173
```

Zum Ausprobieren gibt es auf der Anmeldeseite den Knopf
**„Ohne Registrierung ausprobieren“**. Die Beispieldaten enthalten außerdem
Konten wie `demo@oepnv-hub.example` mit dem Passwort `passwort123`.

Weitere Befehle:

```bash
npm run typecheck           # TypeScript prüfen (Server + Web)
npm test                    # Tests für Routing und Durchbindungslogik
npm run seed -- --reset     # Beispieldaten neu aufbauen
node scripts/screenshots.mjs  # Screenshots neu erzeugen (Server muss laufen)
```

---

## Echte Fahrplandaten

Der Hub bringt keine eigenen Fahrpläne mit, sondern spricht offene Quellen an.
Alle Anbieter hängen hinter derselben internen Schnittstelle, sind über
`TRANSIT_PROVIDER` umschaltbar und fallen der Reihe nach aufeinander zurück:

1. **[Transitous](https://transitous.org) / [MOTIS](https://motis-project.de)** –
   freie, community-betriebene Instanz mit weltweiten GTFS- und
   GTFS-Realtime-Daten. Kein API-Schlüssel nötig.
   Konfiguration: `MOTIS_BASE_URL`
2. **[transport.rest](https://transport.rest)** – öffentliche HAFAS-Endpunkte der
   Deutschen Bahn und einzelner Verbünde (`v6.db.transport.rest`,
   `v6.vbb.transport.rest`, `v6.bvg.transport.rest` …).
   Konfiguration: `HAFAS_BASE_URL`
3. **Demo-Netz** – ein mitgeliefertes, synthetisches Netz mit eigener
   RAPTOR-artiger Verbindungssuche. Springt ein, wenn keine externe API
   erreichbar ist, damit die App auch offline vollständig bedienbar bleibt.

> **Hinweis zu den Screenshots:** Sie sind in einer Umgebung ohne Zugang zu
> externen APIs entstanden. Deshalb greift dort der Demo-Datensatz, und die
> Oberfläche weist das mit einem gelben Hinweis („Demo-Fahrplan“) aus. Sobald
> die Instanz ins Netz darf, liefern Transitous bzw. transport.rest echte
> Fahrplan- und Echtzeitdaten – die Adapter dafür sind in
> `server/src/transit/motis.ts` und `server/src/transit/hafas.ts` implementiert.

Antworten enthalten immer ein `source`-Objekt, das angibt, welcher Anbieter
geantwortet hat und ob es sich um Demo-Daten handelt. Die Oberfläche zeigt das
transparent an.

Kartenhintergrund und Geokodierung kommen von OpenStreetMap
(Tiles: `tile.openstreetmap.org`, Geocoder: Photon).

---

## Anmeldung mit verschiedenen Anbietern

Unterstützt werden **GitHub, Google, Discord, GitLab, Microsoft und Mastodon**
(OAuth 2.0 mit PKCE, wo der Anbieter es unterstützt) sowie klassische
E-Mail/Passwort-Konten. Ein Anbieter erscheint automatisch auf der Login-Seite,
sobald `<ANBIETER>_CLIENT_ID` und `<ANBIETER>_CLIENT_SECRET` gesetzt sind:

```env
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
```

Als Callback-URL beim jeweiligen Anbieter `PUBLIC_URL + /auth/<anbieter>/callback`
eintragen, z. B. `http://localhost:4000/auth/github/callback`.

Mehrere Anmeldewege lassen sich mit demselben Konto verknüpfen; Sitzungen laufen
über signierte, httpOnly-Cookies mit serverseitiger Sitzungstabelle.

---

## Aufbau

```
server/                 Node.js + TypeScript + Express + SQLite
  src/config.ts         Konfiguration, Anbieterkatalog, Zeitzone
  src/db/               Schema, Migration, Beispieldaten
  src/auth/             Sitzungen, OAuth-Client, Nutzerverwaltung
  src/transit/
    types.ts            gemeinsame Datentypen aller Anbieter
    motis.ts            Adapter für Transitous / MOTIS
    hafas.ts            Adapter für transport.rest (HAFAS)
    demo.ts             Offline-Anbieter auf Basis des Demo-Netzes
    demoNetwork.ts      Haltestellen, Linien, Takte des Demo-Netzes
    demoEngine.ts       Fahrplangenerator + RAPTOR-artige Suche
    throughLinks.ts     Durchbindungen: Gültigkeit, Zuordnung, Anreicherung
    index.ts            Anbieterauswahl, Fallback-Kette, Cache
  src/routes/           REST-API
web/                    React + TypeScript + Vite (PWA)
  public/sw.js          Service Worker (App-Shell + Datencache)
  src/pages/            Planer, Abfahrten, Durchbindungen, Feed, Karte …
  src/components/       Verbindungskarte, Haltestellensuche, UI-Bausteine
docs/screenshots/       Screenshots
scripts/screenshots.mjs Screenshot-Erzeugung mit Playwright
```

### Wie Durchbindungen in die Suche kommen

1. `planJourneys()` holt Verbindungen vom aktiven Anbieter.
2. `annotateJourney()` geht jedes Paar aufeinanderfolgender Fahrten durch und
   sucht eine passende Durchbindung: gleiche Linien, gleicher Halt (Vergleich
   über Haltestellen-ID **oder** normalisierten Namen) und gültig zum
   Ankunftszeitpunkt.
3. Passt eine, bekommt die Fahrt einen `throughLink`-Hinweis, und
   `effectiveTransfers` sinkt um eins.
4. Die Oberfläche zeigt statt „1 Umstieg“ dann „ohne echten Umstieg“ samt
   Erklärung, Standzeit und Link zum Community-Eintrag.

Gültigkeitsfenster werden in der Ortszeit des Netzes ausgewertet
(`APP_TIMEZONE`), nicht in der Serverzeit – „ab 20:00 Uhr“ meint 20:00 Uhr vor
Ort, egal wo der Server steht.

---

## API

Alle Antworten sind JSON. Schreibende Endpunkte brauchen eine Sitzung.

**Fahrplan**

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/api/transit/places?q=` | Haltestellen- und Adresssuche |
| GET | `/api/transit/nearby?lat=&lon=` | Haltestellen in der Nähe |
| GET | `/api/transit/journeys?from=&to=` | Verbindungssuche (inkl. Durchbindungen) |
| GET | `/api/transit/stops/:id/departures` | Abfahrtstafel |
| GET | `/api/transit/stops/:id/arrivals` | Ankunftstafel |
| GET | `/api/transit/trips/:id` | Fahrtverlauf |
| GET | `/api/transit/status` | aktive Anbieter und Zustand |

**Durchbindungen**

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/api/links` | Liste mit Filtern (`status`, `line`, `stopId`, `q`) |
| GET | `/api/links/:id` | Detail inkl. Stimmen und Verlauf |
| GET | `/api/links/stats` | Kennzahlen |
| POST | `/api/links` | eintragen |
| PATCH | `/api/links/:id` | bearbeiten |
| POST | `/api/links/:id/vote` | bestätigen (`1`), widersprechen (`-1`), zurückziehen (`0`) |
| POST | `/api/links/:id/status` | Status setzen (Moderation) |

**Community**

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET/POST | `/api/posts` | Feed lesen und schreiben |
| GET | `/api/posts/:id` | Beitrag mit Kommentaren |
| POST | `/api/posts/:id/like` | Like umschalten |
| POST | `/api/posts/:id/comments` | kommentieren |
| GET/POST | `/api/reports` | Störungsmeldungen |
| POST | `/api/reports/:id/vote` | Meldung bestätigen/widerlegen |
| GET | `/api/community/leaderboard` | Rangliste |
| GET | `/api/community/users/:handle` | öffentliches Profil |

**Persönlich** – `/api/me`, `/api/me/favorites`, `/api/me/subscriptions`,
`/api/me/notifications`, `/api/me/history`, `/api/me/export`

**Werkzeuge** – `/api/tools/fare`, `/api/tools/co2`,
`/api/tools/transfer-risk`, `/api/tools/network`, `/api/tools/known-stops`

**Anmeldung** – `/auth/providers`, `/auth/:provider/start`,
`/auth/:provider/callback`, `/auth/login`, `/auth/register`, `/auth/demo`,
`/auth/logout`, `/auth/me`

---

## Betrieb

Der Server liefert die gebaute Single-Page-App gleich mit aus – ein zusätzlicher
Webserver ist nicht nötig, hinter einem Reverse Proxy mit TLS fühlt er sich aber
wohler.

```bash
NODE_ENV=production \
PUBLIC_URL=https://oepnv.example \
SESSION_SECRET="$(openssl rand -hex 32)" \
npm start
```

Zu beachten:

- Die Daten liegen in einer SQLite-Datei unter `DATA_DIR` (Standard `./data`) –
  dieses Verzeichnis sichern.
- `SESSION_SECRET` in Produktion fest setzen, sonst sind nach jedem Neustart alle
  Sitzungen ungültig.
- `ALLOW_DEMO_AUTH=false` setzen, damit es keinen Login ohne Konto gibt.
- `TRANSIT_USER_AGENT` auf einen eigenen Kontakt ändern – die freien APIs bitten
  darum.

---

## Mitmachen

Fehlerberichte und Pull Requests sind willkommen. Vor dem Absenden bitte
`npm run typecheck` und `npm test` laufen lassen.

Inhaltlich gilt: Nur eintragen, was selbst beobachtet oder belegbar ist. Wenn
sich etwas geändert hat, ist ein Widerspruch genauso wertvoll wie ein neuer
Eintrag. Die Angaben im Hub sind Fahrgastwissen und keine offizielle Auskunft
des Verkehrsunternehmens – im Zweifel gilt der Aushang vor Ort.

## Lizenz

MIT – siehe [LICENSE](LICENSE).

Fahrplandaten stammen von den oben genannten Anbietern und stehen unter deren
jeweiligen Bedingungen. Kartendaten © OpenStreetMap-Mitwirkende (ODbL).
