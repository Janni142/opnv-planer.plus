/** Vereinheitlichte Datentypen – unabhängig davon, welche Fahrplan-API dahinter steckt. */

export type TransitMode =
  | 'walk'
  | 'bike'
  | 'car'
  | 'bus'
  | 'tram'
  | 'subway'
  | 'suburban'
  | 'regional'
  | 'express'
  | 'ferry'
  | 'cablecar'
  | 'taxi'
  | 'other';

export interface Place {
  id: string;
  name: string;
  type: 'stop' | 'address' | 'poi' | 'coordinate';
  lat?: number;
  lon?: number;
  region?: string;
  locality?: string;
  modes?: TransitMode[];
}

export interface StopEvent {
  id: string;
  name: string;
  lat?: number;
  lon?: number;
  platform?: string | null;
  plannedTime: string | null;
  realTime: string | null;
  delayMinutes: number | null;
  cancelled?: boolean;
}

export interface Leg {
  mode: TransitMode;
  /** Kurzname der Linie, z.B. "12", "S3", "RE 7" */
  line?: string | null;
  lineName?: string | null;
  direction?: string | null;
  tripId?: string | null;
  operator?: string | null;
  from: StopEvent;
  to: StopEvent;
  intermediateStops: StopEvent[];
  durationMinutes: number;
  distanceMeters?: number | null;
  polyline?: [number, number][] | null;
  cancelled?: boolean;
  remarks?: string[];
  /** Von der Community ergänzt: diese und die nächste Fahrt sind durchgebunden. */
  throughLink?: ThroughLinkHint | null;
}

export interface ThroughLinkHint {
  linkId: string;
  status: string;
  staySeated: boolean;
  vehicleChange: boolean;
  samePlatform: boolean;
  confirmCount: number;
  note?: string;
  ticketNote?: string | null;
  layoverMinutes?: number | null;
}

export interface Journey {
  id: string;
  legs: Leg[];
  departure: string | null;
  arrival: string | null;
  durationMinutes: number;
  /** Umstiege, wie die API sie zählt */
  transfers: number;
  /** Umstiege, bei denen man dank Durchbindung sitzen bleiben kann */
  staySeatedTransfers: number;
  /** effektive Umstiege = transfers - staySeatedTransfers */
  effectiveTransfers: number;
  walkingMinutes: number;
  maxDelayMinutes: number;
  cancelled: boolean;
  warnings: string[];
  price?: { amount: number; currency: string; hint?: string } | null;
}

export interface Departure {
  tripId: string | null;
  line: string | null;
  lineName: string | null;
  mode: TransitMode;
  direction: string | null;
  operator?: string | null;
  plannedTime: string | null;
  realTime: string | null;
  delayMinutes: number | null;
  platform?: string | null;
  stopId: string;
  stopName: string;
  cancelled?: boolean;
  remarks?: string[];
  /** Community-Hinweis: dieser Kurs wird zur Linie X durchgebunden. */
  continuesAs?: {
    linkId: string;
    line: string;
    direction?: string | null;
    staySeated: boolean;
    status: string;
  } | null;
}

export interface TripDetails {
  tripId: string;
  line: string | null;
  lineName: string | null;
  mode: TransitMode;
  direction: string | null;
  operator?: string | null;
  stops: StopEvent[];
  polyline?: [number, number][] | null;
  remarks?: string[];
}

export interface JourneyQuery {
  from: string;
  to: string;
  via?: string;
  departure?: string;
  arrival?: string;
  results?: number;
  modes?: TransitMode[];
  maxTransfers?: number;
  /** Umstiegszeit in Minuten, die der Nutzer mindestens braucht */
  minTransferTime?: number;
  accessibility?: 'none' | 'partial' | 'full';
  bike?: boolean;
}

export interface TransitProvider {
  readonly id: string;
  readonly label: string;
  searchPlaces(query: string, limit?: number): Promise<Place[]>;
  nearbyStops(lat: number, lon: number, radius?: number): Promise<Place[]>;
  journeys(query: JourneyQuery): Promise<Journey[]>;
  departures(stopId: string, when?: string, duration?: number): Promise<Departure[]>;
  arrivals(stopId: string, when?: string, duration?: number): Promise<Departure[]>;
  trip(tripId: string): Promise<TripDetails | null>;
}

/** Grobe Zuordnung beliebiger Produktnamen auf unsere Modi. */
export function normalizeMode(input?: string | null): TransitMode {
  const v = (input ?? '').toLowerCase();
  if (!v) return 'other';
  if (/(^|_)walk|foot|pedestrian/.test(v)) return 'walk';
  if (/bike|bicycle|rad/.test(v)) return 'bike';
  if (/car|auto|kfz/.test(v)) return 'car';
  if (/taxi|ondemand|on_demand|rufbus|ast/.test(v)) return 'taxi';
  if (/bus|coach/.test(v)) return 'bus';
  if (/tram|streetcar|strassenbahn|straßenbahn|light_rail|lightrail/.test(v)) return 'tram';
  if (/subway|metro|u-?bahn|ubahn/.test(v)) return 'subway';
  if (/suburban|s-?bahn|sbahn|commuter/.test(v)) return 'suburban';
  if (/highspeed|long_distance|longdistance|national|ice|intercity|express_rail/.test(v))
    return 'express';
  if (/regional|rail|train|zug|re\b|rb\b/.test(v)) return 'regional';
  if (/ferry|boat|schiff|fähre|faehre/.test(v)) return 'ferry';
  if (/cable|gondola|funicular|seilbahn/.test(v)) return 'cablecar';
  return 'other';
}

export function minutesBetween(a?: string | null, b?: string | null): number {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
}

export function delayOf(planned?: string | null, real?: string | null): number | null {
  if (!planned || !real) return null;
  return Math.round((new Date(real).getTime() - new Date(planned).getTime()) / 60000);
}
