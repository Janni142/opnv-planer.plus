/**
 * Wählt den Fahrplan-Anbieter aus und kümmert sich um Fallbacks.
 *
 * Reihenfolge im Modus "auto":
 *   1. MOTIS / Transitous (offene GTFS-Daten, weltweit, ohne Key)
 *   2. transport.rest (HAFAS-Echtzeitdaten der DB / Verbünde)
 *   3. Demo-Netz (offline, synthetischer Fahrplan)
 */
import { config } from '../config.js';
import { db } from '../db/index.js';
import { DemoProvider } from './demo.js';
import { HafasProvider } from './hafas.js';
import { MotisProvider } from './motis.js';
import { annotateDepartures, annotateJourneys } from './throughLinks.js';
import type {
  Departure,
  Journey,
  JourneyQuery,
  Place,
  TransitProvider,
  TripDetails,
} from './types.js';

const motis = new MotisProvider();
const hafas = new HafasProvider();
const demo = new DemoProvider();

export interface SourceInfo {
  provider: string;
  label: string;
  demo: boolean;
  degraded: boolean;
  message?: string;
}

export interface Result<T> {
  data: T;
  source: SourceInfo;
}

const upstreamHealth = new Map<string, { failures: number; until: number }>();
const COOLDOWN_MS = 60_000;

function isCoolingDown(id: string): boolean {
  const h = upstreamHealth.get(id);
  return !!h && h.until > Date.now();
}

function noteFailure(id: string) {
  const h = upstreamHealth.get(id) ?? { failures: 0, until: 0 };
  h.failures += 1;
  h.until = Date.now() + Math.min(COOLDOWN_MS * h.failures, 10 * 60_000);
  upstreamHealth.set(id, h);
}

function noteSuccess(id: string) {
  upstreamHealth.delete(id);
}

function chain(): TransitProvider[] {
  switch (config.transit.provider) {
    case 'demo':
      return [demo];
    case 'motis':
      return config.transit.fallbackToDemo ? [motis, demo] : [motis];
    case 'hafas':
      return config.transit.fallbackToDemo ? [hafas, demo] : [hafas];
    default:
      return config.transit.fallbackToDemo ? [motis, hafas, demo] : [motis, hafas];
  }
}

function sourceOf(p: TransitProvider, degraded: boolean, message?: string): SourceInfo {
  return {
    provider: p.id,
    label: p.label,
    demo: p.id === 'demo',
    degraded,
    message,
  };
}

/** Ruft `fn` der Reihe nach bei den Anbietern auf, bis einer liefert. */
async function withFallback<T>(
  fn: (p: TransitProvider) => Promise<T>,
  isEmpty: (v: T) => boolean = () => false,
): Promise<Result<T>> {
  const providers = chain();
  const errors: string[] = [];
  let lastEmpty: { provider: TransitProvider; value: T } | null = null;

  for (const p of providers) {
    if (p.id !== 'demo' && isCoolingDown(p.id)) {
      errors.push(`${p.id}: übersprungen (Cooldown nach Fehlern)`);
      continue;
    }
    try {
      const value = await fn(p);
      if (isEmpty(value)) {
        lastEmpty = { provider: p, value };
        errors.push(`${p.id}: keine Ergebnisse`);
        continue;
      }
      noteSuccess(p.id);
      return {
        data: value,
        source: sourceOf(p, errors.length > 0, errors.length ? errors.join(' · ') : undefined),
      };
    } catch (err) {
      noteFailure(p.id);
      errors.push(`${p.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (lastEmpty) {
    return { data: lastEmpty.value, source: sourceOf(lastEmpty.provider, true, errors.join(' · ')) };
  }
  throw new Error(`Keine Fahrplandaten verfügbar. ${errors.join(' · ')}`);
}

/** Merkt sich gefundene Haltestellen für Offline-Autocomplete. */
function rememberStops(places: Place[]) {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO known_stops (id, name, lat, lon, region, modes_json, hit_count, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(id) DO UPDATE SET hit_count = hit_count + 1, updated_at = excluded.updated_at,
       name = excluded.name, lat = excluded.lat, lon = excluded.lon`,
  );
  const run = db.transaction((list: Place[]) => {
    for (const p of list) {
      if (p.type !== 'stop') continue;
      stmt.run(p.id, p.name, p.lat ?? null, p.lon ?? null, p.region ?? null, JSON.stringify(p.modes ?? []), now);
    }
  });
  try {
    run(places);
  } catch {
    /* Autocomplete-Lernen ist optional */
  }
}

export async function searchPlaces(query: string, limit = 10): Promise<Result<Place[]>> {
  const res = await withFallback(
    (p) => p.searchPlaces(query, limit),
    (v) => v.length === 0,
  );
  rememberStops(res.data);
  return res;
}

export async function nearbyStops(lat: number, lon: number, radius?: number): Promise<Result<Place[]>> {
  return withFallback(
    (p) => p.nearbyStops(lat, lon, radius),
    (v) => v.length === 0,
  );
}

export async function planJourneys(query: JourneyQuery): Promise<Result<Journey[]>> {
  const res = await withFallback(
    (p) => p.journeys(query),
    (v) => v.length === 0,
  );
  return { ...res, data: annotateJourneys(res.data) };
}

export async function stopDepartures(
  stopId: string,
  when?: string,
  duration?: number,
): Promise<Result<Departure[]>> {
  const res = await withFallback(
    (p) => p.departures(stopId, when, duration),
    (v) => v.length === 0,
  );
  return { ...res, data: annotateDepartures(res.data) };
}

export async function stopArrivals(
  stopId: string,
  when?: string,
  duration?: number,
): Promise<Result<Departure[]>> {
  return withFallback(
    (p) => p.arrivals(stopId, when, duration),
    (v) => v.length === 0,
  );
}

export async function tripDetails(tripId: string): Promise<Result<TripDetails | null>> {
  return withFallback(
    (p) => p.trip(tripId),
    (v) => v === null,
  );
}

export function providerStatus() {
  return {
    configured: config.transit.provider,
    chain: chain().map((p) => ({
      id: p.id,
      label: p.label,
      coolingDown: isCoolingDown(p.id),
      failures: upstreamHealth.get(p.id)?.failures ?? 0,
    })),
    motisBaseUrl: config.transit.motisBaseUrl,
    hafasBaseUrl: config.transit.hafasBaseUrl,
    fallbackToDemo: config.transit.fallbackToDemo,
  };
}

export { demo as demoProvider };
export * from './types.js';
