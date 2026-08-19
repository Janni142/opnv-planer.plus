/**
 * Adapter für MOTIS (https://motis-project.de) – genutzt u.a. von
 * Transitous (https://transitous.org), einer freien, community-betriebenen
 * Fahrplan-Instanz mit weltweiten GTFS- und GTFS-RT-Daten.
 * Kein API-Key nötig. Basis-URL über MOTIS_BASE_URL konfigurierbar.
 */
import { config } from '../config.js';
import { fetchJson, qs } from './fetcher.js';
import {
  delayOf,
  minutesBetween,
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

interface MotisPlace {
  name: string;
  stopId?: string;
  lat: number;
  lon: number;
  level?: number;
  arrival?: string;
  departure?: string;
  scheduledArrival?: string;
  scheduledDeparture?: string;
  scheduledTrack?: string;
  track?: string;
  cancelled?: boolean;
  vertexType?: string;
}

interface MotisLeg {
  mode: string;
  from: MotisPlace;
  to: MotisPlace;
  duration: number; // Sekunden
  startTime: string;
  endTime: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  realTime?: boolean;
  distance?: number;
  headsign?: string;
  routeShortName?: string;
  routeLongName?: string;
  agencyName?: string;
  tripId?: string;
  cancelled?: boolean;
  intermediateStops?: MotisPlace[];
  legGeometry?: { points: string; length: number; precision?: number };
}

interface MotisItinerary {
  duration: number;
  startTime: string;
  endTime: string;
  transfers: number;
  legs: MotisLeg[];
}

interface MotisGeocodeItem {
  type: string;
  name: string;
  id?: string;
  lat: number;
  lon: number;
  level?: number;
  street?: string;
  houseNumber?: string;
  zip?: string;
  areas?: { name: string; adminLevel?: number; matched?: boolean; default?: boolean }[];
}

interface MotisStopTime {
  place: MotisPlace;
  mode: string;
  realTime: boolean;
  headsign: string;
  agencyName?: string;
  routeShortName?: string;
  routeLongName?: string;
  tripId?: string;
  tripCancelled?: boolean;
  pickupDropoffType?: string;
  source?: string;
}

/** Google-Encoded-Polyline dekodieren (MOTIS liefert Präzision 7). */
export function decodePolyline(str: string, precision = 7): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0,
    lat = 0,
    lng = 0;
  const factor = Math.pow(10, precision);
  while (index < str.length) {
    let result = 1,
      shift = 0,
      b: number;
    do {
      b = str.charCodeAt(index++) - 63 - 1;
      result += b << shift;
      shift += 5;
    } while (b >= 0x1f);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 1;
    shift = 0;
    do {
      b = str.charCodeAt(index++) - 63 - 1;
      result += b << shift;
      shift += 5;
    } while (b >= 0x1f);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    coords.push([lat / factor, lng / factor]);
  }
  return coords;
}

function placeRef(input: string): string {
  // "lat,lon" bleibt Koordinate, alles andere ist eine Stop-ID
  if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(input)) return input;
  return input;
}

function toStopEvent(p: MotisPlace, side: 'arr' | 'dep'): StopEvent {
  const planned = side === 'dep' ? (p.scheduledDeparture ?? p.departure) : (p.scheduledArrival ?? p.arrival);
  const real = side === 'dep' ? (p.departure ?? null) : (p.arrival ?? null);
  return {
    id: p.stopId ?? `${p.lat},${p.lon}`,
    name: p.name,
    lat: p.lat,
    lon: p.lon,
    platform: p.track ?? p.scheduledTrack ?? null,
    plannedTime: planned ?? null,
    realTime: real,
    delayMinutes: delayOf(planned, real),
    cancelled: p.cancelled ?? false,
  };
}

function toLeg(l: MotisLeg): Leg {
  const mode = normalizeMode(l.mode) as TransitMode;
  return {
    mode,
    line: l.routeShortName ?? null,
    lineName: l.routeLongName ?? l.routeShortName ?? null,
    direction: l.headsign ?? null,
    tripId: l.tripId ?? null,
    operator: l.agencyName ?? null,
    from: toStopEvent(l.from, 'dep'),
    to: toStopEvent(l.to, 'arr'),
    intermediateStops: (l.intermediateStops ?? []).map((s) => toStopEvent(s, 'dep')),
    durationMinutes: Math.round((l.duration ?? 0) / 60),
    distanceMeters: l.distance ?? null,
    polyline: l.legGeometry?.points
      ? decodePolyline(l.legGeometry.points, l.legGeometry.precision ?? 7)
      : null,
    cancelled: l.cancelled ?? false,
    remarks: [],
  };
}

function toJourney(it: MotisItinerary, idx: number): Journey {
  const legs = (it.legs ?? []).map(toLeg);
  const transitLegs = legs.filter((l) => !['walk', 'bike', 'car'].includes(l.mode));
  const walking = legs
    .filter((l) => l.mode === 'walk')
    .reduce((sum, l) => sum + l.durationMinutes, 0);
  const maxDelay = legs.reduce(
    (m, l) => Math.max(m, l.from.delayMinutes ?? 0, l.to.delayMinutes ?? 0),
    0,
  );
  return {
    id: `motis-${idx}-${it.startTime}`,
    legs,
    departure: legs[0]?.from.realTime ?? legs[0]?.from.plannedTime ?? it.startTime,
    arrival: legs.at(-1)?.to.realTime ?? legs.at(-1)?.to.plannedTime ?? it.endTime,
    durationMinutes: Math.round((it.duration ?? 0) / 60),
    transfers: Math.max(0, transitLegs.length - 1),
    staySeatedTransfers: 0,
    effectiveTransfers: Math.max(0, transitLegs.length - 1),
    walkingMinutes: walking,
    maxDelayMinutes: maxDelay,
    cancelled: legs.some((l) => l.cancelled),
    warnings: [],
  };
}

const modeToMotis: Partial<Record<TransitMode, string>> = {
  bus: 'BUS',
  tram: 'TRAM',
  subway: 'SUBWAY',
  suburban: 'RAIL',
  regional: 'RAIL',
  express: 'RAIL',
  ferry: 'FERRY',
  cablecar: 'AERIAL_LIFT',
  taxi: 'OTHER',
};

export class MotisProvider implements TransitProvider {
  readonly id = 'motis';
  readonly label = 'Transitous / MOTIS (offene GTFS-Daten)';

  constructor(private base = config.transit.motisBaseUrl) {}

  async searchPlaces(query: string, limit = 10): Promise<Place[]> {
    const url = `${this.base}/api/v1/geocode?${qs({ text: query, language: 'de' })}`;
    const items = await fetchJson<MotisGeocodeItem[]>(url, { ttl: 600 });
    return items.slice(0, limit).map((it) => {
      const area = it.areas?.find((a) => a.matched) ?? it.areas?.find((a) => a.default);
      return {
        id: it.id ?? `${it.lat},${it.lon}`,
        name: it.name,
        type: it.type === 'STOP' ? 'stop' : it.type === 'ADDRESS' ? 'address' : 'poi',
        lat: it.lat,
        lon: it.lon,
        locality: area?.name,
        region: area?.name,
      } satisfies Place;
    });
  }

  async nearbyStops(lat: number, lon: number, radius = 800): Promise<Place[]> {
    const url = `${this.base}/api/v1/reverse-geocode?${qs({ place: `${lat},${lon}` })}`;
    const items = await fetchJson<MotisGeocodeItem[]>(url, { ttl: 300 });
    return items
      .filter((i) => i.type === 'STOP')
      .map((i) => ({
        id: i.id ?? `${i.lat},${i.lon}`,
        name: i.name,
        type: 'stop' as const,
        lat: i.lat,
        lon: i.lon,
      }))
      .slice(0, 25);
  }

  async journeys(q: JourneyQuery): Promise<Journey[]> {
    const transitModes = q.modes?.length
      ? [...new Set(q.modes.map((m) => modeToMotis[m]).filter(Boolean))].join(',')
      : undefined;
    const url = `${this.base}/api/v1/plan?${qs({
      fromPlace: placeRef(q.from),
      toPlace: placeRef(q.to),
      via: q.via ? placeRef(q.via) : undefined,
      time: q.arrival ?? q.departure,
      arriveBy: q.arrival ? true : false,
      numItineraries: q.results ?? 6,
      transitModes,
      maxTransfers: q.maxTransfers,
      minTransferTime: q.minTransferTime,
      wheelchair: q.accessibility === 'full' ? true : undefined,
      requireBikeTransport: q.bike ? true : undefined,
      language: 'de',
    })}`;
    const data = await fetchJson<{ itineraries: MotisItinerary[] }>(url, { ttl: 30 });
    return (data.itineraries ?? []).map(toJourney);
  }

  private async stopTimes(
    stopId: string,
    when: string | undefined,
    duration: number,
    arriveBy: boolean,
  ): Promise<Departure[]> {
    const url = `${this.base}/api/v1/stoptimes?${qs({
      stopId,
      time: when,
      arriveBy,
      n: 40,
      language: 'de',
    })}`;
    const data = await fetchJson<{ stopTimes: MotisStopTime[] }>(url, { ttl: 20 });
    const horizon = when ? new Date(when).getTime() : Date.now();
    return (data.stopTimes ?? [])
      .map((st): Departure => {
        const planned = arriveBy
          ? (st.place.scheduledArrival ?? st.place.arrival ?? null)
          : (st.place.scheduledDeparture ?? st.place.departure ?? null);
        const real = arriveBy ? (st.place.arrival ?? null) : (st.place.departure ?? null);
        return {
          tripId: st.tripId ?? null,
          line: st.routeShortName ?? null,
          lineName: st.routeLongName ?? st.routeShortName ?? null,
          mode: normalizeMode(st.mode),
          direction: st.headsign ?? null,
          operator: st.agencyName ?? null,
          plannedTime: planned,
          realTime: real,
          delayMinutes: delayOf(planned, real),
          platform: st.place.track ?? st.place.scheduledTrack ?? null,
          stopId: st.place.stopId ?? stopId,
          stopName: st.place.name,
          cancelled: st.tripCancelled ?? false,
          remarks: [],
        };
      })
      .filter((d) => {
        const t = new Date(d.realTime ?? d.plannedTime ?? 0).getTime();
        return t >= horizon - 60_000 && t <= horizon + duration * 60_000;
      });
  }

  departures(stopId: string, when?: string, duration = 90) {
    return this.stopTimes(stopId, when, duration, false);
  }

  arrivals(stopId: string, when?: string, duration = 90) {
    return this.stopTimes(stopId, when, duration, true);
  }

  async trip(tripId: string): Promise<TripDetails | null> {
    const url = `${this.base}/api/v1/trip?${qs({ tripId, language: 'de' })}`;
    const it = await fetchJson<MotisItinerary>(url, { ttl: 60 });
    const leg = it.legs?.[0];
    if (!leg) return null;
    const stops = [
      toStopEvent(leg.from, 'dep'),
      ...(leg.intermediateStops ?? []).map((s) => toStopEvent(s, 'dep')),
      toStopEvent(leg.to, 'arr'),
    ];
    return {
      tripId,
      line: leg.routeShortName ?? null,
      lineName: leg.routeLongName ?? null,
      mode: normalizeMode(leg.mode),
      direction: leg.headsign ?? null,
      operator: leg.agencyName ?? null,
      stops,
      polyline: leg.legGeometry?.points
        ? decodePolyline(leg.legGeometry.points, leg.legGeometry.precision ?? 7)
        : null,
    };
  }
}

export const _internals = { toJourney, minutesBetween };
