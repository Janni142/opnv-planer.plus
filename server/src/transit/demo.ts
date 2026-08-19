/**
 * Demo-Provider: erfüllt dasselbe Interface wie die echten Fahrplan-APIs,
 * arbeitet aber vollständig offline auf dem synthetischen Demo-Netz.
 * Wird automatisch benutzt, wenn keine Upstream-API erreichbar ist.
 */
import {
  DEMO_REGION,
  demoLines,
  demoStops,
  stopById,
} from './demoNetwork.js';
import {
  generateTrips,
  haversineMeters,
  nearestStops,
  searchRoute,
  type DemoTrip,
  type RouteLegPlan,
} from './demoEngine.js';
import {
  type Departure,
  type Journey,
  type JourneyQuery,
  type Leg,
  type Place,
  type StopEvent,
  type TransitMode,
  type TransitProvider,
  type TripDetails,
} from './types.js';

const MIN = 60_000;
const WALK_SPEED_M_PER_MIN = 80;

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreMatch(name: string, query: string): number {
  const n = normalizeText(name);
  const q = normalizeText(query);
  if (!q) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  const words = n.split(' ');
  if (words.some((w) => w.startsWith(q))) return 65;
  if (n.includes(q)) return 50;
  // Teilwort-Treffer
  const qWords = q.split(' ').filter(Boolean);
  const hits = qWords.filter((w) => n.includes(w)).length;
  return hits > 0 ? 20 + hits * 5 : 0;
}

function stopEvent(stopId: string, planned: number | null, delayMinutes: number): StopEvent {
  const s = stopById.get(stopId);
  return {
    id: stopId,
    name: s?.name ?? stopId,
    lat: s?.lat,
    lon: s?.lon,
    platform: null,
    plannedTime: planned === null ? null : iso(planned),
    realTime: planned === null ? null : iso(planned + delayMinutes * MIN),
    delayMinutes,
    cancelled: false,
  };
}

function tripToLeg(plan: RouteLegPlan): Leg {
  if (plan.type === 'walk') {
    const from = stopById.get(plan.fromStop);
    const to = stopById.get(plan.toStop);
    return {
      mode: 'walk',
      line: null,
      lineName: null,
      direction: null,
      tripId: null,
      operator: null,
      from: {
        id: plan.fromStop,
        name: from?.name ?? plan.fromStop,
        lat: from?.lat,
        lon: from?.lon,
        platform: null,
        plannedTime: iso(plan.departure),
        realTime: iso(plan.departure),
        delayMinutes: 0,
      },
      to: {
        id: plan.toStop,
        name: to?.name ?? plan.toStop,
        lat: to?.lat,
        lon: to?.lon,
        platform: null,
        plannedTime: iso(plan.arrival),
        realTime: iso(plan.arrival),
        delayMinutes: 0,
      },
      intermediateStops: [],
      durationMinutes: plan.walkMinutes ?? Math.round((plan.arrival - plan.departure) / MIN),
      distanceMeters:
        from && to ? Math.round(haversineMeters([from.lat, from.lon], [to.lat, to.lon])) : null,
      polyline: from && to ? [[from.lat, from.lon], [to.lat, to.lon]] : null,
      remarks: [],
    };
  }

  const trip = plan.trip!;
  const board = trip.stopTimes[plan.boardIndex!]!;
  const alight = trip.stopTimes[plan.alightIndex!]!;
  const between = trip.stopTimes.slice(plan.boardIndex! + 1, plan.alightIndex!);
  return {
    mode: trip.mode,
    line: trip.line,
    lineName: trip.lineName,
    direction: trip.direction,
    tripId: trip.tripId,
    operator: trip.operator,
    from: stopEvent(board.stopId, board.departure, trip.delayMinutes),
    to: stopEvent(alight.stopId, alight.arrival, trip.delayMinutes),
    intermediateStops: between.map((st) => stopEvent(st.stopId, st.arrival, trip.delayMinutes)),
    durationMinutes: Math.round((alight.arrival - board.departure) / MIN),
    distanceMeters: null,
    polyline: [board, ...between, alight]
      .map((st) => stopById.get(st.stopId))
      .filter((s): s is NonNullable<typeof s> => !!s)
      .map((s) => [s.lat, s.lon] as [number, number]),
    remarks: [],
  };
}

function planToJourney(plan: { legs: RouteLegPlan[]; departure: number; arrival: number }, idx: number): Journey {
  const legs = plan.legs.map(tripToLeg);
  const transitLegs = legs.filter((l) => l.mode !== 'walk');
  return {
    id: `demo-${idx}-${plan.departure}`,
    legs,
    departure: legs[0]?.from.realTime ?? iso(plan.departure),
    arrival: legs.at(-1)?.to.realTime ?? iso(plan.arrival),
    durationMinutes: Math.round((plan.arrival - plan.departure) / MIN),
    transfers: Math.max(0, transitLegs.length - 1),
    staySeatedTransfers: 0,
    effectiveTransfers: Math.max(0, transitLegs.length - 1),
    walkingMinutes: legs.filter((l) => l.mode === 'walk').reduce((s, l) => s + l.durationMinutes, 0),
    maxDelayMinutes: legs.reduce((m, l) => Math.max(m, l.from.delayMinutes ?? 0), 0),
    cancelled: false,
    warnings: [],
    price: null,
  };
}

function parseCoord(s: string): [number, number] | null {
  const m = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(s.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

export class DemoProvider implements TransitProvider {
  readonly id = 'demo';
  readonly label = `${DEMO_REGION} (synthetischer Fahrplan)`;

  async searchPlaces(query: string, limit = 10): Promise<Place[]> {
    const coord = parseCoord(query);
    if (coord) return this.nearbyStops(coord[0], coord[1]);
    return demoStops
      .map((s) => ({ s, score: scoreMatch(s.name, query) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.s.name.localeCompare(b.s.name))
      .slice(0, limit)
      .map(({ s }) => ({
        id: s.id,
        name: s.name,
        type: 'stop' as const,
        lat: s.lat,
        lon: s.lon,
        region: DEMO_REGION,
        modes: [
          ...new Set(demoLines.filter((l) => l.stops.includes(s.id)).map((l) => l.mode)),
        ] as TransitMode[],
      }));
  }

  async nearbyStops(lat: number, lon: number, radius = 2500): Promise<Place[]> {
    return nearestStops(lat, lon, 12, radius).map(({ stop, distance }) => ({
      id: stop.id,
      name: stop.name,
      type: 'stop' as const,
      lat: stop.lat,
      lon: stop.lon,
      region: DEMO_REGION,
      locality: `${Math.round(distance)} m entfernt`,
      modes: [
        ...new Set(demoLines.filter((l) => l.stops.includes(stop.id)).map((l) => l.mode)),
      ] as TransitMode[],
    }));
  }

  private resolveEndpoint(
    ref: string,
  ): { stops: { stopId: string; walkMinutes: number }[]; label: string } | null {
    const coord = parseCoord(ref);
    if (coord) {
      const near = nearestStops(coord[0], coord[1], 4, 2500);
      if (!near.length) return null;
      return {
        stops: near.map((n) => ({
          stopId: n.stop.id,
          walkMinutes: Math.max(1, Math.round(n.distance / WALK_SPEED_M_PER_MIN)),
        })),
        label: `${coord[0].toFixed(4)}, ${coord[1].toFixed(4)}`,
      };
    }
    if (stopById.has(ref)) return { stops: [{ stopId: ref, walkMinutes: 0 }], label: stopById.get(ref)!.name };
    const match = demoStops
      .map((s) => ({ s, score: scoreMatch(s.name, ref) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)[0];
    if (!match) return null;
    return { stops: [{ stopId: match.s.id, walkMinutes: 0 }], label: match.s.name };
  }

  async journeys(q: JourneyQuery): Promise<Journey[]> {
    const from = this.resolveEndpoint(q.from);
    const to = this.resolveEndpoint(q.to);
    if (!from || !to) return [];

    const arriveBy = Boolean(q.arrival);
    const anchor = new Date(q.arrival ?? q.departure ?? Date.now()).getTime();
    // Bei "Ankunft bis" suchen wir rückwärts über ein Fenster vor der Zielzeit.
    let searchStart = arriveBy ? anchor - 4 * 60 * MIN : anchor;
    const trips = generateTrips(searchStart - 20 * MIN, searchStart + 6 * 60 * MIN);
    const destinations = new Set(to.stops.map((s) => s.stopId));
    const allowedModes = q.modes?.length ? new Set(q.modes) : undefined;
    const minTransfer = q.minTransferTime ?? 3;
    const maxRounds = Math.min(4, (q.maxTransfers ?? 3) + 1);

    const results: Journey[] = [];
    const seen = new Set<string>();
    let cursor = searchStart;
    const wanted = q.results ?? 5;

    for (let attempt = 0; attempt < wanted * 3 && results.length < wanted; attempt++) {
      const plan = searchRoute(
        trips,
        from.stops.map((s) => ({
          stopId: s.stopId,
          time: cursor + s.walkMinutes * MIN,
          walkMinutes: s.walkMinutes || undefined,
          fromLabel: from.label,
        })),
        destinations,
        { minTransferMinutes: minTransfer, maxRounds, allowedModes },
      );
      if (!plan) break;

      // Ziel-Fußweg ergänzen
      const arrivalStop = plan.legs[plan.legs.length - 1]!.toStop;
      const destWalk = to.stops.find((s) => s.stopId === arrivalStop)?.walkMinutes ?? 0;
      if (destWalk > 0) {
        plan.legs.push({
          type: 'walk',
          fromStop: arrivalStop,
          toStop: arrivalStop,
          departure: plan.arrival,
          arrival: plan.arrival + destWalk * MIN,
          walkMinutes: destWalk,
        });
        plan.arrival += destWalk * MIN;
      }

      const key = `${plan.departure}-${plan.arrival}-${plan.legs
        .map((l) => l.trip?.lineId ?? 'w')
        .join('>')}`;
      const firstTransit = plan.legs.find((l) => l.type === 'transit');
      if (!seen.has(key)) {
        seen.add(key);
        if (!arriveBy || plan.arrival <= anchor) {
          results.push(planToJourney(plan, results.length));
        }
      }
      if (!firstTransit) break;
      cursor = firstTransit.departure + MIN - (from.stops[0]?.walkMinutes ?? 0) * MIN;
      if (arriveBy && plan.arrival > anchor) break;
    }

    results.sort((a, b) => new Date(a.arrival ?? 0).getTime() - new Date(b.arrival ?? 0).getTime());
    return results.slice(0, wanted);
  }

  private board(stopId: string, when: string | undefined, duration: number, arrivals: boolean): Departure[] {
    const stop = stopById.get(stopId) ?? demoStops.find((s) => scoreMatch(s.name, stopId) >= 65);
    if (!stop) return [];
    const start = when ? new Date(when).getTime() : Date.now();
    const end = start + duration * MIN;
    const trips = generateTrips(start - 30 * MIN, end + 30 * MIN);
    const out: Departure[] = [];
    for (const trip of trips) {
      trip.stopTimes.forEach((st, idx) => {
        if (st.stopId !== stop.id) return;
        if (arrivals ? idx === 0 : idx === trip.stopTimes.length - 1) return;
        const planned = arrivals ? st.arrival : st.departure;
        const real = planned + trip.delayMinutes * MIN;
        if (real < start - MIN || real > end) return;
        const originName = stopById.get(trip.stopTimes[0]!.stopId)?.name ?? '';
        out.push({
          tripId: trip.tripId,
          line: trip.line,
          lineName: trip.lineName,
          mode: trip.mode,
          direction: arrivals ? originName : trip.direction,
          operator: trip.operator,
          plannedTime: iso(planned),
          realTime: iso(real),
          delayMinutes: trip.delayMinutes,
          platform: null,
          stopId: stop.id,
          stopName: stop.name,
          cancelled: false,
          remarks: [],
        });
      });
    }
    out.sort(
      (a, b) => new Date(a.realTime ?? 0).getTime() - new Date(b.realTime ?? 0).getTime(),
    );
    return out.slice(0, 40);
  }

  async departures(stopId: string, when?: string, duration = 90): Promise<Departure[]> {
    return this.board(stopId, when, duration, false);
  }

  async arrivals(stopId: string, when?: string, duration = 90): Promise<Departure[]> {
    return this.board(stopId, when, duration, true);
  }

  async trip(tripId: string): Promise<TripDetails | null> {
    const m = /^demo:([^:]+):(\d):(\d+)$/.exec(tripId);
    if (!m) return null;
    const startMs = Number(m[3]);
    const trips = generateTrips(startMs - MIN, startMs + MIN);
    const trip: DemoTrip | undefined = trips.find((t) => t.tripId === tripId);
    if (!trip) return null;
    return {
      tripId,
      line: trip.line,
      lineName: trip.lineName,
      mode: trip.mode,
      direction: trip.direction,
      operator: trip.operator,
      stops: trip.stopTimes.map((st) => stopEvent(st.stopId, st.arrival, trip.delayMinutes)),
      polyline: trip.stopTimes
        .map((st) => stopById.get(st.stopId))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => [s.lat, s.lon] as [number, number]),
      remarks: ['Synthetischer Demo-Fahrplan – keine echten Abfahrtszeiten.'],
    };
  }
}
