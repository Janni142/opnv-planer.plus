/**
 * Kleiner Fahrplan-Generator + RAPTOR-artige Verbindungssuche für das Demo-Netz.
 * Deterministisch: gleiche Anfrage -> gleiches Ergebnis.
 */
import {
  demoFootpaths,
  demoLines,
  demoStops,
  stopById,
  type DemoLine,
} from './demoNetwork.js';
import type { TransitMode } from './types.js';

export interface DemoStopTime {
  stopId: string;
  /** Ankunft am Halt (ms seit Epoche), am ersten Halt = Abfahrt */
  arrival: number;
  /** Abfahrt am Halt (ms seit Epoche), am letzten Halt = Ankunft */
  departure: number;
  sequence: number;
}

export interface DemoTrip {
  tripId: string;
  lineId: string;
  line: string;
  lineName: string;
  mode: TransitMode;
  operator: string;
  color: string;
  direction: string;
  /** 0 = Grundrichtung, 1 = Gegenrichtung */
  dir: 0 | 1;
  stopTimes: DemoStopTime[];
  /** simulierte Verspätung in Minuten */
  delayMinutes: number;
}

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministische, plausible "Echtzeit"-Verspätung. */
function simulatedDelay(tripId: string, mode: TransitMode): number {
  const h = hash32(tripId);
  const roll = h % 100;
  const busy = mode === 'bus' || mode === 'tram';
  if (roll < (busy ? 45 : 70)) return 0;
  if (roll < (busy ? 75 : 90)) return 1 + (h % 2);
  if (roll < (busy ? 92 : 97)) return 3 + (h % 3);
  return 6 + (h % 7);
}

function headwayAt(line: DemoLine, hour: number): number | null {
  for (const [from, to, headway] of line.headways) {
    if (from <= to ? hour >= from && hour < to : hour >= from || hour < to) return headway;
  }
  return null;
}

function localMidnight(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function isoWeekday(ms: number): number {
  // 0 = Montag … 6 = Sonntag
  return (new Date(ms).getDay() + 6) % 7;
}

function buildTrip(line: DemoLine, dir: 0 | 1, startMs: number): DemoTrip {
  const stops = dir === 0 ? line.stops : [...line.stops].reverse();
  const hops = dir === 0 ? line.hops : [...line.hops].reverse();
  const tripId = `demo:${line.id}:${dir}:${startMs}`;
  const mode = line.mode;
  const delay = simulatedDelay(tripId, mode);
  const stopTimes: DemoStopTime[] = [];
  let t = startMs;
  for (let i = 0; i < stops.length; i++) {
    if (i > 0) t += (hops[i - 1] ?? 3) * MIN;
    const dwell = i === 0 || i === stops.length - 1 ? 0 : (mode === 'bus' ? 0 : 0);
    stopTimes.push({
      stopId: stops[i]!,
      arrival: t,
      departure: t + dwell,
      sequence: i,
    });
  }
  const lastStop = stopById.get(stops[stops.length - 1]!);
  return {
    tripId,
    lineId: line.id,
    line: line.line,
    lineName: line.name,
    mode,
    operator: line.operator,
    color: line.color,
    direction: lastStop?.name ?? '',
    dir,
    stopTimes,
    delayMinutes: delay,
  };
}

/** Alle Fahrten, die im Zeitfenster [fromMs, toMs] unterwegs sind. */
export function generateTrips(fromMs: number, toMs: number): DemoTrip[] {
  const trips: DemoTrip[] = [];
  const firstDay = localMidnight(fromMs - 6 * 60 * MIN);
  const lastDay = localMidnight(toMs) + DAY;
  for (let day = firstDay; day <= lastDay; day += DAY) {
    const weekday = isoWeekday(day + 12 * 60 * MIN);
    for (const line of demoLines) {
      if (line.weekdays && !line.weekdays.includes(weekday)) continue;
      const totalRun = line.hops.reduce((a, b) => a + b, 0) * MIN;
      const overlaps = (start: number) => start + totalRun >= fromMs - 5 * MIN && start <= toMs;
      for (let minute = 0; minute < 1440; minute++) {
        const hw = headwayAt(line, Math.floor(minute / 60));
        if (!hw) continue;
        if (((minute - line.offset) % hw + hw) % hw !== 0) continue;
        const start = day + minute * MIN;
        // Gegenrichtung fährt um den halben Takt versetzt – beide Startzeiten
        // werden einzeln gegen das Zeitfenster geprüft.
        const reverseStart = start + Math.floor(hw / 2) * MIN;
        if (overlaps(start)) trips.push(buildTrip(line, 0, start));
        if (overlaps(reverseStart)) trips.push(buildTrip(line, 1, reverseStart));
      }
    }
  }
  return trips;
}

// ---------------------------------------------------------------------------
// Verbindungssuche
// ---------------------------------------------------------------------------

export interface RouteLegPlan {
  type: 'transit' | 'walk';
  trip?: DemoTrip;
  boardIndex?: number;
  alightIndex?: number;
  fromStop: string;
  toStop: string;
  departure: number;
  arrival: number;
  walkMinutes?: number;
}

export interface RoutePlan {
  legs: RouteLegPlan[];
  departure: number;
  arrival: number;
}

const footpathIndex = new Map<string, { to: string; minutes: number }[]>();
for (const fp of demoFootpaths) {
  if (!footpathIndex.has(fp.from)) footpathIndex.set(fp.from, []);
  if (!footpathIndex.has(fp.to)) footpathIndex.set(fp.to, []);
  footpathIndex.get(fp.from)!.push({ to: fp.to, minutes: fp.minutes });
  footpathIndex.get(fp.to)!.push({ to: fp.from, minutes: fp.minutes });
}

export function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const la1 = (a[0] * Math.PI) / 180;
  const la2 = (b[0] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

interface Label {
  time: number;
  round: number;
  /** Verspätung der Fahrt, mit der dieser Halt erreicht wurde */
  delayMinutes: number;
  via?: RouteLegPlan;
  prev?: string;
}

interface SearchOptions {
  minTransferMinutes: number;
  maxRounds: number;
  /** Fahrten, die nicht benutzt werden dürfen (für alternative Verbindungen) */
  bannedTrips?: Set<string>;
  allowedModes?: Set<TransitMode>;
}

/**
 * RAPTOR-artige Suche: Runde für Runde eine Fahrt mehr.
 * Liefert die früheste Ankunft und den Weg dorthin.
 */
export function searchRoute(
  trips: DemoTrip[],
  origins: { stopId: string; time: number; walkMinutes?: number; fromLabel?: string }[],
  destinations: Set<string>,
  opts: SearchOptions,
): RoutePlan | null {
  const byStop = new Map<string, { trip: DemoTrip; index: number }[]>();
  for (const trip of trips) {
    if (opts.bannedTrips?.has(trip.tripId)) continue;
    if (opts.allowedModes && !opts.allowedModes.has(trip.mode)) continue;
    trip.stopTimes.forEach((st, index) => {
      if (index === trip.stopTimes.length - 1) return;
      let arr = byStop.get(st.stopId);
      if (!arr) byStop.set(st.stopId, (arr = []));
      arr.push({ trip, index });
    });
  }
  for (const list of byStop.values()) list.sort((a, b) => a.trip.stopTimes[a.index]!.departure - b.trip.stopTimes[b.index]!.departure);

  const best = new Map<string, Label>();
  let marked = new Set<string>();

  for (const o of origins) {
    const existing = best.get(o.stopId);
    if (!existing || o.time < existing.time) {
      best.set(o.stopId, {
        time: o.time,
        round: 0,
        delayMinutes: 0,
        via: o.walkMinutes
          ? {
              type: 'walk',
              fromStop: o.fromLabel ?? o.stopId,
              toStop: o.stopId,
              departure: o.time - o.walkMinutes * MIN,
              arrival: o.time,
              walkMinutes: o.walkMinutes,
            }
          : undefined,
      });
      marked.add(o.stopId);
    }
  }

  const relaxFootpaths = (stops: Set<string>) => {
    const added = new Set<string>();
    for (const s of stops) {
      const label = best.get(s);
      if (!label) continue;
      for (const fp of footpathIndex.get(s) ?? []) {
        const t = label.time + fp.minutes * MIN;
        const cur = best.get(fp.to);
        if (!cur || t < cur.time) {
          best.set(fp.to, {
            time: t,
            round: label.round,
            delayMinutes: label.delayMinutes,
            prev: s,
            via: {
              type: 'walk',
              fromStop: s,
              toStop: fp.to,
              departure: label.time,
              arrival: t,
              walkMinutes: fp.minutes,
            },
          });
          added.add(fp.to);
        }
      }
    }
    for (const a of added) stops.add(a);
  };

  relaxFootpaths(marked);

  for (let round = 1; round <= opts.maxRounds; round++) {
    const nextMarked = new Set<string>();
    const usedRoutes = new Set<string>();
    for (const stopId of marked) {
      const label = best.get(stopId);
      if (!label) continue;
      // Umstiege brauchen Puffer – und die tatsächliche Verspätung der
      // ankommenden Fahrt zählt mit, sonst plant die Suche unerreichbare Anschlüsse.
      const readyAt =
        label.round === 0
          ? label.time
          : label.time + (label.delayMinutes + opts.minTransferMinutes) * MIN;
      for (const { trip, index } of byStop.get(stopId) ?? []) {
        const routeKey = `${trip.lineId}:${trip.dir}:${stopId}`;
        if (usedRoutes.has(routeKey)) continue;
        const st = trip.stopTimes[index]!;
        if (st.departure < readyAt) continue;
        usedRoutes.add(routeKey);
        for (let j = index + 1; j < trip.stopTimes.length; j++) {
          const target = trip.stopTimes[j]!;
          const cur = best.get(target.stopId);
          if (cur && cur.time <= target.arrival) continue;
          best.set(target.stopId, {
            time: target.arrival,
            round,
            delayMinutes: trip.delayMinutes,
            prev: stopId,
            via: {
              type: 'transit',
              trip,
              boardIndex: index,
              alightIndex: j,
              fromStop: stopId,
              toStop: target.stopId,
              departure: st.departure,
              arrival: target.arrival,
            },
          });
          nextMarked.add(target.stopId);
        }
      }
    }
    if (nextMarked.size === 0) break;
    relaxFootpaths(nextMarked);
    marked = nextMarked;
  }

  let bestDest: { stopId: string; label: Label } | null = null;
  for (const d of destinations) {
    const label = best.get(d);
    if (!label) continue;
    if (!bestDest || label.time < bestDest.label.time) bestDest = { stopId: d, label };
  }
  if (!bestDest) return null;

  // Weg rekonstruieren
  const legs: RouteLegPlan[] = [];
  let cursor: string | undefined = bestDest.stopId;
  const guard = new Set<string>();
  while (cursor) {
    const label: Label | undefined = best.get(cursor);
    if (!label?.via) break;
    legs.push(label.via);
    if (guard.has(cursor)) break;
    guard.add(cursor);
    cursor = label.via.type === 'walk' && !label.prev ? undefined : label.prev;
  }
  legs.reverse();
  if (legs.length === 0) return null;
  return {
    legs,
    departure: legs[0]!.departure,
    arrival: legs[legs.length - 1]!.arrival,
  };
}

export function nearestStops(lat: number, lon: number, limit = 4, maxMeters = 2500) {
  return demoStops
    .map((s) => ({ stop: s, distance: haversineMeters([lat, lon], [s.lat, s.lon]) }))
    .filter((x) => x.distance <= maxMeters)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}
