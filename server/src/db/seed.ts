/**
 * Füllt die Datenbank mit Beispielinhalten: Nutzer, Durchbindungen,
 * Beiträge, Kommentare und Störungsmeldungen.
 *
 *   npm run seed             – nur ergänzen, wenn leer
 *   npm run seed -- --reset  – vorhandene Beispieldaten löschen und neu anlegen
 */
import { db, migrate } from './index.js';
import { newId } from '../lib/ids.js';
import { hashPassword } from '../auth/session.js';

migrate();

const reset = process.argv.includes('--reset');
const now = Date.now();
const iso = (offsetMinutes = 0) => new Date(now + offsetMinutes * 60_000).toISOString();

if (reset) {
  for (const table of [
    'line_link_votes', 'line_link_revisions', 'line_links', 'likes', 'comments', 'posts',
    'report_votes', 'reports', 'favorites', 'search_history', 'subscriptions', 'notifications',
    'badges', 'reputation_events', 'flags', 'identities', 'sessions', 'users',
  ]) {
    db.prepare(`DELETE FROM ${table}`).run();
  }
  console.log('Bestehende Beispieldaten entfernt.');
}

const existing = (db.prepare('SELECT COUNT(*) c FROM users').get() as { c: number }).c;
if (existing > 0 && !reset) {
  console.log(`Datenbank enthält bereits ${existing} Nutzer – Seed übersprungen (--reset erzwingt Neuaufbau).`);
  process.exit(0);
}

// --- Nutzer ---------------------------------------------------------------

interface SeedUser {
  handle: string;
  name: string;
  email: string;
  role?: string;
  region: string;
  bio: string;
  reputation: number;
}

const users: SeedUser[] = [
  { handle: 'demo', name: 'Demo-Fahrgast', email: 'demo@oepnv-hub.example', region: 'HVV', bio: 'Testkonto zum Ausprobieren.', reputation: 42 },
  { handle: 'linienfuchs', name: 'Marek Linienfuchs', email: 'marek@oepnv-hub.example', role: 'moderator', region: 'HVV', bio: 'Fährt seit 15 Jahren jeden Bus im Osten der Stadt. Sammelt Durchbindungen.', reputation: 486 },
  { handle: 'nachtschwaermer', name: 'Yuki Tanaka', email: 'yuki@oepnv-hub.example', region: 'HVV', bio: 'Nachtlinien-Spezialistin. Wenn der Bus um 1 Uhr die Nummer wechselt, weiß ich Bescheid.', reputation: 312 },
  { handle: 'pendlerin', name: 'Alex Brandt', email: 'alex@oepnv-hub.example', region: 'HVV', bio: 'Täglich Harburg → Innenstadt. Meldet jede Verspätung.', reputation: 208 },
  { handle: 'schienenkind', name: 'Sam Okonkwo', email: 'sam@oepnv-hub.example', region: 'HVV', bio: 'S-Bahn-Fan, Fotograf, Fahrplan-Nerd.', reputation: 154 },
  { handle: 'rollstuhlroute', name: 'Kim Hartmann', email: 'kim@oepnv-hub.example', region: 'HVV', bio: 'Prüft Aufzüge und Rampen. Barrierefreiheit ist kein Extra.', reputation: 176 },
  { handle: 'admin', name: 'Netzleitstelle', email: 'admin@oepnv-hub.example', role: 'admin', region: 'HVV', bio: 'Administration des Hubs.', reputation: 90 },
];

const userIds = new Map<string, string>();
const insertUser = db.prepare(
  `INSERT INTO users (id, handle, display_name, email, email_verified, password_hash, avatar_url, bio,
                      home_region, role, reputation, settings_json, created_at)
   VALUES (?, ?, ?, ?, 1, ?, NULL, ?, ?, ?, ?, '{}', ?)`,
);
const insertIdentity = db.prepare(
  'INSERT INTO identities (id, user_id, provider, provider_user_id, provider_handle, email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
);

for (const [i, u] of users.entries()) {
  const id = newId('usr_');
  userIds.set(u.handle, id);
  insertUser.run(
    id, u.handle, u.name, u.email, hashPassword('passwort123'), u.bio, u.region,
    u.role ?? 'user', u.reputation, iso(-60 * 24 * (30 + i * 12)),
  );
  insertIdentity.run(newId('idn_'), id, 'local', id, u.handle, u.email, iso(-60 * 24 * 30));
}
// Ein paar verknüpfte Fremdkonten zur Veranschaulichung
insertIdentity.run(newId('idn_'), userIds.get('linienfuchs')!, 'github', 'gh-10241', 'linienfuchs', null, iso(-60 * 24 * 20));
insertIdentity.run(newId('idn_'), userIds.get('nachtschwaermer')!, 'mastodon', 'mstdn-88213', 'nachtschwaermer', null, iso(-60 * 24 * 14));

// --- Durchbindungen -------------------------------------------------------

interface SeedLink {
  fromLine: string;
  fromDirection: string;
  toLine: string;
  toDirection: string;
  stopId: string;
  stopName: string;
  mode: string;
  weekdays: string;
  fromTime: string | null;
  toTime: string | null;
  staySeated: boolean;
  samePlatform: boolean;
  layover: number | null;
  note: string;
  ticketNote: string | null;
  author: string;
  status: 'proposed' | 'verified' | 'disputed';
  confirmers: string[];
  disputers?: string[];
  operator: string;
}

const links: SeedLink[] = [
  {
    fromLine: '12', fromDirection: 'Farmsen', toLine: '34', toDirection: 'Billstedt',
    stopId: 'de:demo:farmsen', stopName: 'Farmsen', mode: 'bus',
    weekdays: '1111111', fromTime: '20:00', toTime: '23:59',
    staySeated: true, samePlatform: true, layover: 4,
    note: 'Abends fährt der Wagen der Linie 12 in Farmsen weiter als Linie 34 Richtung Billstedt. Fahrer:in wechselt nicht, Türen bleiben offen, man kann einfach sitzen bleiben. Die Auskunft zeigt trotzdem einen Umstieg an.',
    ticketNote: null, author: 'linienfuchs', status: 'verified',
    confirmers: ['nachtschwaermer', 'pendlerin', 'schienenkind', 'demo'], operator: 'Hochbahn (Demo)',
  },
  {
    fromLine: '34', fromDirection: 'Farmsen', toLine: '12', toDirection: 'Wandsbek Markt',
    stopId: 'de:demo:farmsen', stopName: 'Farmsen', mode: 'bus',
    weekdays: '1111111', fromTime: '20:00', toTime: '23:59',
    staySeated: true, samePlatform: true, layover: 5,
    note: 'Gegenrichtung der abendlichen Durchbindung 12/34. Bestätigt an mehreren Abenden.',
    ticketNote: null, author: 'nachtschwaermer', status: 'verified',
    confirmers: ['linienfuchs', 'pendlerin', 'demo'], operator: 'Hochbahn (Demo)',
  },
  {
    fromLine: '109', fromDirection: 'Barmbek', toLine: '6', toDirection: 'Bahnhof Altona',
    stopId: 'de:demo:barmbek', stopName: 'Barmbek', mode: 'bus',
    weekdays: '1111100', fromTime: '05:00', toTime: '09:00',
    staySeated: true, samePlatform: true, layover: 6,
    note: 'In der Frühspitze werktags werden die Umläufe der 109 in Barmbek auf die MetroBus-Linie 6 durchgebunden. Nur Mo–Fr beobachtet.',
    ticketNote: null, author: 'pendlerin', status: 'verified',
    confirmers: ['linienfuchs', 'schienenkind', 'rollstuhlroute'], operator: 'Hochbahn (Demo)',
  },
  {
    fromLine: '609', fromDirection: 'Billstedt', toLine: '5', toDirection: 'Niendorf Markt',
    stopId: 'de:demo:hbf', stopName: 'Hamburg Hauptbahnhof', mode: 'bus',
    weekdays: '0000011', fromTime: '01:00', toTime: '04:30',
    staySeated: true, samePlatform: false, layover: 12,
    note: 'Am Wochenende in der Nacht: Der Nachtbus 609 wird am Hauptbahnhof zur Linie 5. Achtung – Abfahrt an einem anderen Bussteig, sitzen bleiben klappt trotzdem, der Wagen fährt nur ein Stück vor.',
    ticketNote: null, author: 'nachtschwaermer', status: 'proposed',
    confirmers: ['demo'], operator: 'Hochbahn (Demo)',
  },
  {
    fromLine: 'S1', fromDirection: 'Hamburg Airport', toLine: 'S1', toDirection: 'Poppenbüttel',
    stopId: 'de:demo:ohlsdorf', stopName: 'Ohlsdorf', mode: 'suburban',
    weekdays: '1111111', fromTime: null, toTime: null,
    staySeated: false, samePlatform: true, layover: 2,
    note: 'Klassische Flügelung: Der Zug wird in Ohlsdorf geteilt. Vordere Einheit fährt zum Flughafen, hintere nach Poppenbüttel. Sitzen bleiben nur im richtigen Zugteil!',
    ticketNote: null, author: 'schienenkind', status: 'verified',
    confirmers: ['linienfuchs', 'nachtschwaermer', 'pendlerin'], operator: 'S-Bahn Hamburg (Demo)',
  },
  {
    fromLine: '234', fromDirection: 'Bergedorf', toLine: '234', toDirection: 'Harburg Rathaus',
    stopId: 'de:demo:bergedorf', stopName: 'Bergedorf', mode: 'bus',
    weekdays: '1111111', fromTime: '09:00', toTime: '15:00',
    staySeated: true, samePlatform: true, layover: 18,
    note: 'Wendefahrt mit langer Standzeit. Man darf sitzen bleiben, muss aber laut Fahrpersonal manchmal kurz aussteigen, wenn gereinigt wird.',
    ticketNote: 'Für die Weiterfahrt ist ein neuer Fahrschein nötig – die Fahrt endet tariflich in Bergedorf.',
    author: 'pendlerin', status: 'disputed',
    confirmers: ['demo'], disputers: ['linienfuchs', 'schienenkind', 'rollstuhlroute'], operator: 'VHH (Demo)',
  },
  {
    fromLine: '5', fromDirection: 'Niendorf Markt', toLine: '109', toDirection: 'Barmbek',
    stopId: 'de:demo:hbf', stopName: 'Hamburg Hauptbahnhof', mode: 'bus',
    weekdays: '1111111', fromTime: '19:00', toTime: '23:00',
    staySeated: true, samePlatform: true, layover: 7,
    note: 'Abendliche Umlaufbindung am Hauptbahnhof/ZOB. Zwei von drei Abenden bestätigt.',
    ticketNote: null, author: 'demo', status: 'proposed',
    confirmers: ['pendlerin'], operator: 'Hochbahn (Demo)',
  },
];

const insertLink = db.prepare(
  `INSERT INTO line_links (
     id, from_line, from_line_name, from_direction, to_line, to_line_name, to_direction,
     stop_id, stop_name, operator, region, mode, weekdays, valid_from_time, valid_to_time,
     valid_from_date, valid_to_date, stay_seated, vehicle_change, same_platform,
     layover_minutes, ticket_note, note, source, source_url, status, score,
     confirm_count, dispute_count, created_by, created_at, updated_at, last_confirmed_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HVV', ?, ?, ?, ?, NULL, NULL, ?, 0, ?, ?, ?, ?, 'community', NULL,
           ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const insertVote = db.prepare(
  'INSERT INTO line_link_votes (id, link_id, user_id, vote, comment, observed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
);
const insertRevision = db.prepare(
  'INSERT INTO line_link_revisions (id, link_id, user_id, action, patch_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
);

const linkIds: string[] = [];
for (const [i, l] of links.entries()) {
  const id = newId('lnk_');
  linkIds.push(id);
  const confirms = l.confirmers.length + 1;
  const disputes = l.disputers?.length ?? 0;
  const createdAt = iso(-60 * 24 * (20 - i * 2));
  insertLink.run(
    id, l.fromLine, null, l.fromDirection, l.toLine, null, l.toDirection,
    l.stopId, l.stopName, l.operator, l.mode, l.weekdays, l.fromTime, l.toTime,
    l.staySeated ? 1 : 0, l.samePlatform ? 1 : 0, l.layover, l.ticketNote, l.note,
    l.status, confirms - disputes, confirms, disputes,
    userIds.get(l.author)!, createdAt, iso(-60 * 24 * 2), iso(-60 * 8),
  );
  insertVote.run(newId('vot_'), id, userIds.get(l.author)!, 1, 'Eintrag angelegt', createdAt, createdAt);
  for (const [j, c] of l.confirmers.entries()) {
    insertVote.run(
      newId('vot_'), id, userIds.get(c)!, 1,
      ['Gestern selbst mitgefahren, stimmt.', 'Kann ich bestätigen.', 'Fahrer hat es auch durchgesagt.', 'Passt, zweimal geprüft.'][j % 4],
      iso(-60 * 24 * (j + 1)), iso(-60 * 24 * (j + 1)),
    );
  }
  for (const [j, d] of (l.disputers ?? []).entries()) {
    insertVote.run(
      newId('vot_'), id, userIds.get(d)!, -1,
      ['Musste letzte Woche aussteigen, Wagen ging in die Pause.', 'Bei mir kam ein anderer Wagen.', 'Stimmt seit dem Fahrplanwechsel nicht mehr.'][j % 3],
      iso(-60 * 24 * (j + 2)), iso(-60 * 24 * (j + 2)),
    );
  }
  insertRevision.run(newId('rev_'), id, userIds.get(l.author)!, 'created', '{}', createdAt);
}

// --- Beiträge -------------------------------------------------------------

interface SeedPost {
  author: string;
  kind: string;
  title: string;
  body: string;
  tags: string[];
  line?: string;
  stopName?: string;
  minutesAgo: number;
  likes: number;
  pinned?: boolean;
  comments: { author: string; body: string; minutesAgo: number; likes?: number }[];
}

const posts: SeedPost[] = [
  {
    author: 'admin', kind: 'news', pinned: true,
    title: 'Willkommen im ÖPNV Hub',
    body: 'Hier läuft alles zusammen: Fahrplanauskunft mit Echtzeitdaten, Störungsmeldungen aus der Community und – das Besondere – die Sammlung von Durchbindungen.\n\nDurchbindungen sind Fahrten, bei denen ein Fahrzeug am Endhalt einfach die Liniennummer wechselt und weiterfährt. Die offizielle Auskunft zeigt dann einen Umstieg an, obwohl man schlicht sitzen bleiben kann. Wenn du so etwas kennst: eintragen, andere bestätigen es.',
    tags: ['willkommen', 'durchbindung'], minutesAgo: 60 * 26, likes: 34,
    comments: [
      { author: 'linienfuchs', body: 'Endlich. Ich führe seit Jahren eine Liste in einem Notizbuch – die trage ich jetzt nach und nach ein.', minutesAgo: 60 * 25, likes: 12 },
      { author: 'pendlerin', body: 'Die Sortierung nach „echten“ Umstiegen ist Gold wert. Meine Verbindung hat plötzlich null statt zwei.', minutesAgo: 60 * 20, likes: 8 },
    ],
  },
  {
    author: 'linienfuchs', kind: 'tip',
    title: 'Linie 12 → 34 in Farmsen: abends einfach sitzen bleiben',
    body: 'Ab 20 Uhr wird der Wagen der 12 in Farmsen zur 34 Richtung Billstedt. Die Auskunft zeigt einen Umstieg mit 4 Minuten – tatsächlich bleibt das Fahrzeug stehen, die Anzeige wechselt und es geht weiter.\n\nIch habe das an sieben Abenden geprüft. Eingetragen ist es unter Durchbindungen, dort gerne bestätigen, wenn ihr es auch erlebt habt.',
    tags: ['durchbindung', 'bus', 'farmsen'], line: '12', stopName: 'Farmsen',
    minutesAgo: 60 * 18, likes: 51,
    comments: [
      { author: 'nachtschwaermer', body: 'Bestätigt. Gegenrichtung übrigens genauso, habe ich als eigenen Eintrag angelegt.', minutesAgo: 60 * 17, likes: 9 },
      { author: 'demo', body: 'Habe es gestern ausprobiert, hat geklappt. Spart mir 4 Minuten Stehen im Regen.', minutesAgo: 60 * 9, likes: 6 },
      { author: 'schienenkind', body: 'Kleiner Hinweis: An Feiertagen fährt teilweise ein anderer Umlauf, dann klappt es nicht.', minutesAgo: 60 * 4, likes: 4 },
    ],
  },
  {
    author: 'pendlerin', kind: 'question',
    title: 'Kennt jemand Durchbindungen rund um Harburg?',
    body: 'Ich pendle täglich von Harburg Rathaus in die Innenstadt. Bei der 234 habe ich schon einen Eintrag angelegt, der ist aber umstritten. Gibt es dort noch andere Umläufe, bei denen man sitzen bleiben kann?',
    tags: ['harburg', 'frage'], stopName: 'Harburg Rathaus',
    minutesAgo: 60 * 11, likes: 12,
    comments: [
      { author: 'linienfuchs', body: 'Die 234 war früher tatsächlich durchgebunden, seit dem letzten Fahrplanwechsel ist es eine echte Wendepause. Deshalb mein Widerspruch – nicht persönlich gemeint.', minutesAgo: 60 * 10, likes: 7 },
      { author: 'pendlerin', body: 'Alles gut, genau dafür ist das System ja da. Ich setze den Eintrag auf veraltet.', minutesAgo: 60 * 9, likes: 5 },
    ],
  },
  {
    author: 'rollstuhlroute', kind: 'post',
    title: 'Aufzug Berliner Tor wieder in Betrieb',
    body: 'Seit heute Morgen läuft der Aufzug zum Bahnsteig wieder. Damit ist die Umsteigebeziehung S-Bahn ↔ U-Bahn dort wieder stufenfrei möglich.',
    tags: ['barrierefrei', 'aufzug'], stopName: 'Berliner Tor',
    minutesAgo: 60 * 6, likes: 28,
    comments: [{ author: 'demo', body: 'Sehr gute Nachricht, danke fürs Melden!', minutesAgo: 60 * 5, likes: 3 }],
  },
  {
    author: 'schienenkind', kind: 'photo',
    title: 'Flügelung in Ohlsdorf',
    body: 'Immer wieder schön anzusehen: Der Zug teilt sich, vorne geht es zum Flughafen, hinten nach Poppenbüttel. Wer im falschen Teil sitzt, landet unfreiwillig woanders – deshalb ist das jetzt auch als Durchbindung mit Warnhinweis eingetragen.',
    tags: ['sbahn', 'ohlsdorf'], line: 'S1', stopName: 'Ohlsdorf',
    minutesAgo: 60 * 3, likes: 19,
    comments: [],
  },
  {
    author: 'nachtschwaermer', kind: 'tip',
    title: 'Nachtnetz: Der 609 wird am Hauptbahnhof zur 5',
    body: 'Am Wochenende zwischen 1 und 4:30 Uhr: Der 609 aus Billstedt fährt am Hauptbahnhof als Linie 5 weiter Richtung Niendorf. Der Bussteig wechselt, der Wagen rollt aber nur ein Stück vor – aussteigen muss man nicht.\n\nNoch nicht verifiziert, ich brauche Bestätigungen. Wer am Wochenende unterwegs ist: schaut mal drauf.',
    tags: ['nachtbus', 'durchbindung'], line: '609', stopName: 'Hamburg Hauptbahnhof',
    minutesAgo: 60 * 2, likes: 15,
    comments: [{ author: 'linienfuchs', body: 'Stehe Samstag sowieso am ZOB, ich schaue es mir an.', minutesAgo: 55, likes: 2 }],
  },
];

const insertPost = db.prepare(
  `INSERT INTO posts (id, author_id, kind, title, body, region, line_ref, stop_ref, stop_name,
                      image_url, tags_json, pinned, like_count, comment_count, view_count, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, 'HVV', ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
);
const insertComment = db.prepare(
  'INSERT INTO comments (id, post_id, author_id, parent_id, body, like_count, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?)',
);

for (const p of posts) {
  const id = newId('pst_');
  insertPost.run(
    id, userIds.get(p.author)!, p.kind, p.title, p.body, p.line ?? null, p.stopName ?? null,
    JSON.stringify(p.tags), p.pinned ? 1 : 0, p.likes, p.comments.length,
    p.likes * 7 + 13, iso(-p.minutesAgo), iso(-p.minutesAgo),
  );
  for (const c of p.comments) {
    insertComment.run(newId('cmt_'), id, userIds.get(c.author)!, c.body, c.likes ?? 0, iso(-c.minutesAgo));
  }
}

// --- Störungsmeldungen ----------------------------------------------------

const insertReport = db.prepare(
  `INSERT INTO reports (id, author_id, type, severity, line_ref, stop_id, stop_name, region, direction,
                        delay_minutes, crowding, body, lat, lon, confirm_count, dispute_count,
                        status, created_at, expires_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'HVV', ?, ?, ?, ?, NULL, NULL, ?, 0, 'active', ?, ?)`,
);

const reports = [
  { author: 'pendlerin', type: 'delay', severity: 'minor', line: 'S3', stopId: 'de:demo:harburg', stop: 'Hamburg-Harburg', dir: 'Richtung Hauptbahnhof', delay: 8, body: 'Signalstörung, Züge stauen sich vor Wilhelmsburg.', confirms: 6, ago: 24 },
  { author: 'schienenkind', type: 'disruption', severity: 'major', line: 'U3', stopId: 'de:demo:barmbek', stop: 'Barmbek', dir: null, delay: null, body: 'Notarzteinsatz am Gleis, Ring wird derzeit unterbrochen befahren.', confirms: 11, ago: 40 },
  { author: 'demo', type: 'crowding', severity: 'info', line: '5', stopId: 'de:demo:hbf', stop: 'Hamburg Hauptbahnhof', dir: 'Niendorf Markt', delay: null, crowding: 'high', body: 'Sehr voll, zwei Wagen ausgefallen.', confirms: 3, ago: 12 },
  { author: 'rollstuhlroute', type: 'accessibility', severity: 'minor', line: null, stopId: 'de:demo:wandsbek', stop: 'Wandsbek Markt', dir: null, delay: null, body: 'Aufzug zum Nordausgang außer Betrieb, Umweg über den Südausgang.', confirms: 4, ago: 90 },
  { author: 'nachtschwaermer', type: 'replacement', severity: 'major', line: 'S1', stopId: 'de:demo:ohlsdorf', stop: 'Ohlsdorf', dir: 'Richtung Airport', delay: null, body: 'Ersatzverkehr mit Bussen ab 22 Uhr wegen Bauarbeiten.', confirms: 8, ago: 150 },
];

for (const r of reports) {
  insertReport.run(
    newId('rpt_'), userIds.get(r.author)!, r.type, r.severity, r.line, r.stopId, r.stop, r.dir,
    r.delay ?? null, (r as any).crowding ?? null, r.body, r.confirms, iso(-r.ago), iso(120 - r.ago),
  );
}

// --- Favoriten, Abos, Benachrichtigungen ---------------------------------

const demoId = userIds.get('demo')!;
const insertFav = db.prepare(
  'INSERT INTO favorites (id, user_id, type, ref_id, label, slot, data_json, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
);
insertFav.run(newId('fav_'), demoId, 'stop', 'de:demo:hbf', 'Hamburg Hauptbahnhof', 'home', '{}', 0, iso(-1000));
insertFav.run(newId('fav_'), demoId, 'stop', 'de:demo:barmbek', 'Barmbek', 'work', '{}', 1, iso(-1000));
insertFav.run(newId('fav_'), demoId, 'line', '12', 'Bus 12', null, '{}', 2, iso(-900));
insertFav.run(
  newId('fav_'), demoId, 'journey', 'de:demo:wandsbek>de:demo:billstedt', 'Wandsbek Markt → Billstedt', null,
  JSON.stringify({ fromId: 'de:demo:wandsbek', fromName: 'Wandsbek Markt', toId: 'de:demo:billstedt', toName: 'Billstedt' }),
  3, iso(-800),
);

db.prepare('INSERT INTO subscriptions (id, user_id, target_type, target_id, label, created_at) VALUES (?, ?, ?, ?, ?, ?)')
  .run(newId('sub_'), demoId, 'line', '12', 'Bus 12', iso(-800));
db.prepare('INSERT INTO subscriptions (id, user_id, target_type, target_id, label, created_at) VALUES (?, ?, ?, ?, ?, ?)')
  .run(newId('sub_'), demoId, 'stop', 'de:demo:hbf', 'Hamburg Hauptbahnhof', iso(-800));

const insertNotif = db.prepare(
  'INSERT INTO notifications (id, user_id, type, title, body, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)',
);
insertNotif.run(newId('ntf_'), demoId, 'link_verified', 'Durchbindung bestätigt', 'Linie 12 → 34 an Farmsen gilt jetzt als verifiziert.', '/durchbindungen', iso(-70));
insertNotif.run(newId('ntf_'), demoId, 'report', 'Meldung zu Bus 12', 'Neue Störungsmeldung auf deiner abonnierten Linie.', '/stoerungen', iso(-30));
insertNotif.run(newId('ntf_'), demoId, 'comment', 'Neuer Kommentar', 'schienenkind hat auf deinen Beitrag geantwortet.', '/feed', iso(-15));

const insertHistory = db.prepare(
  'INSERT INTO search_history (id, user_id, from_name, from_id, to_name, to_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
);
insertHistory.run(newId('sh_'), demoId, 'Wandsbek Markt', 'de:demo:wandsbek', 'Billstedt', 'de:demo:billstedt', iso(-45));
insertHistory.run(newId('sh_'), demoId, 'Hamburg Hauptbahnhof', 'de:demo:hbf', 'Bahnhof Altona', 'de:demo:altona', iso(-200));

// --- Abzeichen ------------------------------------------------------------

const insertBadge = db.prepare('INSERT OR IGNORE INTO badges (id, user_id, badge, awarded_at) VALUES (?, ?, ?, ?)');
insertBadge.run(newId('bdg_'), userIds.get('linienfuchs')!, 'linien-detektiv', iso(-5000));
insertBadge.run(newId('bdg_'), userIds.get('linienfuchs')!, 'erste-durchbindung', iso(-9000));
insertBadge.run(newId('bdg_'), userIds.get('nachtschwaermer')!, 'erste-durchbindung', iso(-7000));
insertBadge.run(newId('bdg_'), userIds.get('pendlerin')!, 'melder', iso(-4000));
insertBadge.run(newId('bdg_'), demoId, 'erste-durchbindung', iso(-3000));

console.log('Beispieldaten angelegt:');
console.log(`  ${users.length} Nutzer (Login: demo@oepnv-hub.example / passwort123)`);
console.log(`  ${links.length} Durchbindungen`);
console.log(`  ${posts.length} Beiträge mit ${posts.reduce((s, p) => s + p.comments.length, 0)} Kommentaren`);
console.log(`  ${reports.length} Störungsmeldungen`);
