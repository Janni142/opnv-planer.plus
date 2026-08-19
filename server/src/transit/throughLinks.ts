/**
 * Durchbindungen ("stay seated" / Linienverknüpfungen).
 *
 * Beispiel: Der Bus fährt als Linie 12 bis Farmsen, wechselt dort ab 20:00 Uhr
 * die Liniennummer auf 34 und fährt weiter Richtung Billstedt – man kann
 * einfach sitzen bleiben. Klassische Auskunftssysteme zeigen hier einen
 * Umstieg. Diese Datei reichert Verbindungen und Abfahrten mit dem Wissen
 * der Community an.
 */
import { config } from '../config.js';
import { db } from '../db/index.js';
import type { Departure, Journey, Leg, ThroughLinkHint } from './types.js';

/**
 * Zerlegt einen Zeitpunkt in die Ortszeit des Verkehrsnetzes.
 * Wichtig, weil "gilt ab 20:00 Uhr" immer Ortszeit meint – unabhängig davon,
 * in welcher Zeitzone der Server läuft.
 */
const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: config.timezone,
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6,
};

export function localParts(at: Date): { weekday: number; minutes: number; date: string } {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(at).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  return {
    weekday: WEEKDAY_INDEX[parts.weekday] ?? 0,
    minutes: hour * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export interface LineLinkRow {
  id: string;
  from_line: string;
  from_direction: string | null;
  to_line: string;
  to_line_name: string | null;
  to_direction: string | null;
  stop_id: string;
  stop_name: string;
  region: string | null;
  mode: string;
  weekdays: string;
  valid_from_time: string | null;
  valid_to_time: string | null;
  valid_from_date: string | null;
  valid_to_date: string | null;
  stay_seated: number;
  vehicle_change: number;
  same_platform: number;
  layover_minutes: number | null;
  ticket_note: string | null;
  note: string;
  status: string;
  score: number;
  confirm_count: number;
  dispute_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  last_confirmed_at: string | null;
  from_line_name: string | null;
  operator: string | null;
  source: string;
  source_url: string | null;
}

export function normalizeStopName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/\b(bahnhof|bhf|hauptbahnhof|hbf|station|haltestelle|bstg\.?)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/** Linienbezeichner vergleichen: "Bus 12", "12", "STR 12" -> "12" */
export function normalizeLine(line?: string | null): string {
  if (!line) return '';
  return line
    .toLowerCase()
    .replace(/\b(bus|metrobus|schnellbus|nachtbus|str|tram|stadtbahn|linie)\b/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function parseHm(v?: string | null): number | null {
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Gilt die Durchbindung zum Zeitpunkt `at`? */
export function linkAppliesAt(link: LineLinkRow, at: Date): boolean {
  const { weekday, minutes: now, date } = localParts(at);
  if (link.weekdays && link.weekdays.length === 7 && link.weekdays[weekday] !== '1') return false;

  if (link.valid_from_date && date < link.valid_from_date) return false;
  if (link.valid_to_date && date > link.valid_to_date) return false;

  const from = parseHm(link.valid_from_time);
  const to = parseHm(link.valid_to_time);
  if (from === null && to === null) return true;
  if (from !== null && to !== null) {
    return from <= to ? now >= from && now <= to : now >= from || now <= to;
  }
  if (from !== null) return now >= from;
  return now <= (to as number);
}

let cache: { at: number; rows: LineLinkRow[] } | null = null;

/** Alle aktiven Durchbindungen (kurz gecacht, die Tabelle ist klein). */
export function activeLinks(): LineLinkRow[] {
  if (cache && Date.now() - cache.at < 15_000) return cache.rows;
  const rows = db
    .prepare(
      `SELECT * FROM line_links
        WHERE status IN ('verified', 'proposed', 'disputed')
        ORDER BY (status = 'verified') DESC, score DESC`,
    )
    .all() as LineLinkRow[];
  cache = { at: Date.now(), rows };
  return rows;
}

export function invalidateLinkCache() {
  cache = null;
}

function stopMatches(link: LineLinkRow, stopId: string, stopName: string): boolean {
  if (link.stop_id && link.stop_id === stopId) return true;
  const a = normalizeStopName(link.stop_name);
  const b = normalizeStopName(stopName);
  return a.length > 2 && a === b;
}

/**
 * Findet die Durchbindung, die den Übergang von `arriving` auf `departing`
 * am Halt beschreibt.
 */
export function findLink(
  fromLine: string | null | undefined,
  toLine: string | null | undefined,
  stopId: string,
  stopName: string,
  at: Date,
): LineLinkRow | null {
  const a = normalizeLine(fromLine);
  const b = normalizeLine(toLine);
  if (!a || !b) return null;
  for (const link of activeLinks()) {
    if (normalizeLine(link.from_line) !== a) continue;
    if (normalizeLine(link.to_line) !== b) continue;
    if (!stopMatches(link, stopId, stopName)) continue;
    if (!linkAppliesAt(link, at)) continue;
    return link;
  }
  return null;
}

export function toHint(link: LineLinkRow): ThroughLinkHint {
  return {
    linkId: link.id,
    status: link.status,
    staySeated: link.stay_seated === 1,
    vehicleChange: link.vehicle_change === 1,
    samePlatform: link.same_platform === 1,
    confirmCount: link.confirm_count,
    note: link.note || undefined,
    ticketNote: link.ticket_note,
    layoverMinutes: link.layover_minutes,
  };
}

const RIDE_MODES = new Set(['bus', 'tram', 'subway', 'suburban', 'regional', 'express', 'ferry', 'cablecar', 'taxi']);

/**
 * Reichert eine Verbindung an: markiert Umstiege, bei denen man laut
 * Community sitzen bleiben kann, und korrigiert die Umstiegszählung.
 */
export function annotateJourney(journey: Journey): Journey {
  const legs = journey.legs;
  let staySeated = 0;

  for (let i = 0; i < legs.length - 1; i++) {
    const a = legs[i]!;
    if (!RIDE_MODES.has(a.mode)) continue;
    // nächste Fahrt finden (Fußwege überspringen wir nicht – dann ist es ein echter Umstieg)
    const b = legs[i + 1];
    if (!b || !RIDE_MODES.has(b.mode)) continue;
    const at = new Date(a.to.realTime ?? a.to.plannedTime ?? Date.now());
    const link = findLink(a.line, b.line, a.to.id, a.to.name, at);
    if (!link) continue;
    a.throughLink = toHint(link);
    if (link.stay_seated === 1) staySeated++;
    const remark = `Durchbindung: Linie ${link.from_line} fährt hier als Linie ${link.to_line} weiter${
      link.stay_seated ? ' – sitzen bleiben möglich' : ''
    }.`;
    a.remarks = [...new Set([...(a.remarks ?? []), remark])];
  }

  journey.staySeatedTransfers = staySeated;
  journey.effectiveTransfers = Math.max(0, journey.transfers - staySeated);
  return journey;
}

export function annotateJourneys(journeys: Journey[]): Journey[] {
  return journeys.map(annotateJourney);
}

/**
 * Ergänzt Abfahrten um den Hinweis, dass der Kurs später die Liniennummer
 * wechselt ("fährt weiter als Linie 34").
 */
export function annotateDepartures(departures: Departure[]): Departure[] {
  const links = activeLinks();
  return departures.map((d) => {
    const at = new Date(d.realTime ?? d.plannedTime ?? Date.now());
    const line = normalizeLine(d.line);
    if (!line) return d;
    const match = links.find(
      (l) =>
        normalizeLine(l.from_line) === line &&
        normalizeStopName(l.stop_name) !== normalizeStopName(d.stopName) &&
        linkAppliesAt(l, at),
    );
    if (!match) return d;
    return {
      ...d,
      continuesAs: {
        linkId: match.id,
        line: match.to_line,
        direction: match.to_direction,
        staySeated: match.stay_seated === 1,
        status: match.status,
      },
    };
  });
}
