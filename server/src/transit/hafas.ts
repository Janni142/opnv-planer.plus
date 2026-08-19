/**
 * Adapter für die öffentlichen HAFAS-REST-APIs von transport.rest
 * (v6.db.transport.rest, v6.vbb.transport.rest, v6.bvg.transport.rest …).
 * Liefert Echtzeitdaten der Deutschen Bahn bzw. einzelner Verbünde.
 * Basis-URL über HAFAS_BASE_URL konfigurierbar.
 */
import { config } from '../config.js';
import { fetchJson, qs } from './fetcher.js';
import {
  delayOf,
  normalizeMode,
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

interface HafasLocation {
  type: string;
  id?: string;
  name?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  location?: { latitude: number; longitude: number };
  products?: Record<string, boolean>;
  station?: HafasLocation;
}

interface HafasStopover {
  stop?: HafasLocation;
  arrival?: string;
  plannedArrival?: string;
  arrivalDelay?: number;
  arrivalPlatform?: string;
  plannedArrivalPlatform?: string;
  departure?: string;
  plannedDeparture?: string;
  departureDelay?: number;
  departurePlatform?: string;
  plannedDeparturePlatform?: string;
  cancelled?: boolean;
}

interface HafasLine {
  name?: string;
  fahrtNr?: string;
  product?: string;
  productName?: string;
  mode?: string;
  operator?: { name?: string };
}

interface HafasLeg {
  origin?: HafasLocation;
  destination?: HafasLocation;
  departure?: string;
  plannedDeparture?: string;
  departureDelay?: number;
  departurePlatform?: string;
  plannedDeparturePlatform?: string;
  arrival?: string;
  plannedArrival?: string;
  arrivalDelay?: number;
  arrivalPlatform?: string;
  plannedArrivalPlatform?: string;
  line?: HafasLine;
  direction?: string;
  tripId?: string;
  walking?: boolean;
  distance?: number;
  cancelled?: boolean;
  stopovers?: HafasStopover[];
  remarks?: { type?: string; text?: string; summary?: string }[];
  polyline?: { features?: { geometry?: { coordinates?: [number, number] } }[] };
}

interface HafasJourney {
  type: string;
  legs: HafasLeg[];
  refreshToken?: string;
  price?: { amount?: number; currency?: string; hint?: string };
}

interface HafasDeparture {
  tripId?: string;
  stop?: HafasLocation;
  when?: string;
  plannedWhen?: string;
  delay?: number;
  platform?: string;
  plannedPlatform?: string;
  direction?: string;
  provenance?: string;
  line?: HafasLine;
  cancelled?: boolean;
  remarks?: { text?: string; summary?: string }[];
}

function loc(l?: HafasLocation): { id: string; name: string; lat?: number; lon?: number } {
  const st = l?.station ?? l;
  return {
    id: st?.id ?? `${st?.latitude ?? l?.location?.latitude},${st?.longitude ?? l?.location?.longitude}`,
    name: st?.name ?? st?.address ?? 'Unbekannt',
    lat: st?.latitude ?? st?.location?.latitude,
    lon: st?.longitude ?? st?.location?.longitude,
  };
}

function legMode(l: HafasLeg): TransitMode {
  if (l.walking) return 'walk';
  return normalizeMode(l.line?.product ?? l.line?.mode ?? l.line?.productName);
}

function toLeg(l: HafasLeg): Leg {
  const o = loc(l.origin);
  const d = loc(l.destination);
  const from: StopEvent = {
    ...o,
    platform: l.departurePlatform ?? l.plannedDeparturePlatform ?? null,
    plannedTime: l.plannedDeparture ?? null,
    realTime: l.departure ?? null,
    delayMinutes:
      l.departureDelay != null ? Math.round(l.departureDelay / 60) : delayOf(l.plannedDeparture, l.departure),
    cancelled: l.cancelled ?? false,
  };
  const to: StopEvent = {
    ...d,
    platform: l.arrivalPlatform ?? l.plannedArrivalPlatform ?? null,
    plannedTime: l.plannedArrival ?? null,
    realTime: l.arrival ?? null,
    delayMinutes:
      l.arrivalDelay != null ? Math.round(l.arrivalDelay / 60) : delayOf(l.plannedArrival, l.arrival),
    cancelled: l.cancelled ?? false,
  };
  const startMs = new Date(l.departure ?? l.plannedDeparture ?? 0).getTime();
  const endMs = new Date(l.arrival ?? l.plannedArrival ?? 0).getTime();
  return {
    mode: legMode(l),
    line: l.line?.name ?? null,
    lineName: l.line?.productName ? `${l.line.productName} ${l.line.name ?? ''}`.trim() : (l.line?.name ?? null),
    direction: l.direction ?? null,
    tripId: l.tripId ?? null,
    operator: l.line?.operator?.name ?? null,
    from,
    to,
    intermediateStops: (l.stopovers ?? []).slice(1, -1).map((s) => {
      const sl = loc(s.stop);
      return {
        ...sl,
        platform: s.departurePlatform ?? s.plannedDeparturePlatform ?? null,
        plannedTime: s.plannedDeparture ?? s.plannedArrival ?? null,
        realTime: s.departure ?? s.arrival ?? null,
        delayMinutes:
          s.departureDelay != null ? Math.round(s.departureDelay / 60) : delayOf(s.plannedDeparture, s.departure),
        cancelled: s.cancelled ?? false,
      } satisfies StopEvent;
    }),
    durationMinutes: startMs && endMs ? Math.max(0, Math.round((endMs - startMs) / 60000)) : 0,
    distanceMeters: l.distance ?? null,
    polyline:
      l.polyline?.features
        ?.map((f) => f.geometry?.coordinates)
        .filter((c): c is [number, number] => Array.isArray(c))
        .map(([lon, lat]) => [lat, lon] as [number, number]) ?? null,
    cancelled: l.cancelled ?? false,
    remarks: (l.remarks ?? []).map((r) => r.summary ?? r.text ?? '').filter(Boolean),
  };
}

function toJourney(j: HafasJourney, idx: number): Journey {
  const legs = (j.legs ?? []).map(toLeg);
  const transitLegs = legs.filter((l) => !['walk', 'bike', 'car'].includes(l.mode));
  const dep = legs[0]?.from.realTime ?? legs[0]?.from.plannedTime ?? null;
  const arr = legs.at(-1)?.to.realTime ?? legs.at(-1)?.to.plannedTime ?? null;
  return {
    id: j.refreshToken ? `hafas-${idx}-${j.refreshToken.slice(0, 24)}` : `hafas-${idx}-${dep}`,
    legs,
    departure: dep,
    arrival: arr,
    durationMinutes:
      dep && arr ? Math.max(0, Math.round((new Date(arr).getTime() - new Date(dep).getTime()) / 60000)) : 0,
    transfers: Math.max(0, transitLegs.length - 1),
    staySeatedTransfers: 0,
    effectiveTransfers: Math.max(0, transitLegs.length - 1),
    walkingMinutes: legs.filter((l) => l.mode === 'walk').reduce((s, l) => s + l.durationMinutes, 0),
    maxDelayMinutes: legs.reduce((m, l) => Math.max(m, l.from.delayMinutes ?? 0, l.to.delayMinutes ?? 0), 0),
    cancelled: legs.some((l) => l.cancelled),
    warnings: [...new Set(legs.flatMap((l) => l.remarks ?? []))].slice(0, 5),
    price: j.price?.amount ? { amount: j.price.amount, currency: j.price.currency ?? 'EUR', hint: j.price.hint } : null,
  };
}

const modeToProduct: Partial<Record<TransitMode, string>> = {
  express: 'nationalExpress',
  regional: 'regional',
  suburban: 'suburban',
  subway: 'subway',
  tram: 'tram',
  bus: 'bus',
  ferry: 'ferry',
  taxi: 'taxi',
};

export class HafasProvider implements TransitProvider {
  readonly id = 'hafas';
  readonly label = 'transport.rest (HAFAS-Echtzeitdaten)';

  constructor(private base = config.transit.hafasBaseUrl) {}

  async searchPlaces(query: string, limit = 10): Promise<Place[]> {
    const url = `${this.base}/locations?${qs({
      query,
      results: limit,
      stops: true,
      addresses: true,
      poi: true,
      language: 'de',
    })}`;
    const items = await fetchJson<HafasLocation[]>(url, { ttl: 600 });
    return items.map((i) => {
      const l = loc(i);
      const modes = Object.entries(i.products ?? {})
        .filter(([, on]) => on)
        .map(([p]) => normalizeMode(p));
      return {
        id: l.id,
        name: l.name,
        type: i.type === 'stop' || i.type === 'station' ? 'stop' : i.type === 'location' ? 'address' : 'poi',
        lat: l.lat,
        lon: l.lon,
        modes: [...new Set(modes)],
      } satisfies Place;
    });
  }

  async nearbyStops(lat: number, lon: number, radius = 800): Promise<Place[]> {
    const url = `${this.base}/locations/nearby?${qs({ latitude: lat, longitude: lon, distance: radius, results: 25 })}`;
    const items = await fetchJson<HafasLocation[]>(url, { ttl: 300 });
    return items.map((i) => {
      const l = loc(i);
      return { id: l.id, name: l.name, type: 'stop' as const, lat: l.lat, lon: l.lon };
    });
  }

  async journeys(q: JourneyQuery): Promise<Journey[]> {
    const products: Record<string, boolean> = {};
    if (q.modes?.length) {
      for (const [, product] of Object.entries(modeToProduct)) products[product] = false;
      for (const m of q.modes) {
        const p = modeToProduct[m];
        if (p) products[p] = true;
      }
    }
    const url = `${this.base}/journeys?${qs({
      from: q.from,
      to: q.to,
      via: q.via,
      departure: q.arrival ? undefined : q.departure,
      arrival: q.arrival,
      results: q.results ?? 6,
      transfers: q.maxTransfers,
      transferTime: q.minTransferTime,
      bike: q.bike || undefined,
      accessibility: q.accessibility && q.accessibility !== 'none' ? q.accessibility : undefined,
      stopovers: true,
      remarks: true,
      polylines: false,
      language: 'de',
      ...products,
    })}`;
    const data = await fetchJson<{ journeys: HafasJourney[] }>(url, { ttl: 30 });
    return (data.journeys ?? []).map(toJourney);
  }

  private mapDepartures(items: HafasDeparture[], fallbackStop: string, isArrival: boolean): Departure[] {
    return items.map((d): Departure => {
      const l = loc(d.stop);
      return {
        tripId: d.tripId ?? null,
        line: d.line?.name ?? null,
        lineName: d.line?.productName ? `${d.line.productName} ${d.line.name ?? ''}`.trim() : (d.line?.name ?? null),
        mode: normalizeMode(d.line?.product ?? d.line?.mode),
        direction: isArrival ? (d.provenance ?? null) : (d.direction ?? null),
        operator: d.line?.operator?.name ?? null,
        plannedTime: d.plannedWhen ?? null,
        realTime: d.when ?? null,
        delayMinutes: d.delay != null ? Math.round(d.delay / 60) : delayOf(d.plannedWhen, d.when),
        platform: d.platform ?? d.plannedPlatform ?? null,
        stopId: l.id || fallbackStop,
        stopName: l.name,
        cancelled: d.cancelled ?? false,
        remarks: (d.remarks ?? []).map((r) => r.summary ?? r.text ?? '').filter(Boolean),
      };
    });
  }

  async departures(stopId: string, when?: string, duration = 90): Promise<Departure[]> {
    const url = `${this.base}/stops/${encodeURIComponent(stopId)}/departures?${qs({
      when,
      duration,
      results: 40,
      remarks: true,
      language: 'de',
    })}`;
    const data = await fetchJson<{ departures: HafasDeparture[] } | HafasDeparture[]>(url, { ttl: 20 });
    const list = Array.isArray(data) ? data : (data.departures ?? []);
    return this.mapDepartures(list, stopId, false);
  }

  async arrivals(stopId: string, when?: string, duration = 90): Promise<Departure[]> {
    const url = `${this.base}/stops/${encodeURIComponent(stopId)}/arrivals?${qs({
      when,
      duration,
      results: 40,
      remarks: true,
      language: 'de',
    })}`;
    const data = await fetchJson<{ arrivals: HafasDeparture[] } | HafasDeparture[]>(url, { ttl: 20 });
    const list = Array.isArray(data) ? data : (data.arrivals ?? []);
    return this.mapDepartures(list, stopId, true);
  }

  async trip(tripId: string): Promise<TripDetails | null> {
    const url = `${this.base}/trips/${encodeURIComponent(tripId)}?${qs({
      stopovers: true,
      remarks: true,
      language: 'de',
    })}`;
    const data = await fetchJson<{ trip: HafasLeg }>(url, { ttl: 60 });
    const t = data.trip;
    if (!t) return null;
    const leg = toLeg(t);
    return {
      tripId,
      line: leg.line ?? null,
      lineName: leg.lineName ?? null,
      mode: leg.mode,
      direction: leg.direction ?? null,
      operator: leg.operator ?? null,
      stops: [leg.from, ...leg.intermediateStops, leg.to],
      polyline: leg.polyline,
      remarks: leg.remarks,
    };
  }
}
