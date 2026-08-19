export type TransitMode =
  | 'walk' | 'bike' | 'car' | 'bus' | 'tram' | 'subway' | 'suburban'
  | 'regional' | 'express' | 'ferry' | 'cablecar' | 'taxi' | 'other';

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

export interface Leg {
  mode: TransitMode;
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
  throughLink?: ThroughLinkHint | null;
}

export interface Journey {
  id: string;
  legs: Leg[];
  departure: string | null;
  arrival: string | null;
  durationMinutes: number;
  transfers: number;
  staySeatedTransfers: number;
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

export interface SourceInfo {
  provider: string;
  label: string;
  demo: boolean;
  degraded: boolean;
  message?: string;
}

export interface PublicUser {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  homeRegion: string | null;
  role: string;
  reputation: number;
  badges: string[];
  createdAt: string;
}

export interface Me extends PublicUser {
  email: string | null;
  settings: Record<string, unknown>;
  identities: { provider: string; providerHandle: string | null; createdAt: string }[];
  hasPassword: boolean;
}

export interface LineLink {
  id: string;
  fromLine: string;
  fromLineName: string | null;
  fromDirection: string | null;
  toLine: string;
  toLineName: string | null;
  toDirection: string | null;
  stopId: string;
  stopName: string;
  operator: string | null;
  region: string | null;
  mode: TransitMode;
  weekdays: string;
  validFromTime: string | null;
  validToTime: string | null;
  validFromDate: string | null;
  validToDate: string | null;
  staySeated: boolean;
  vehicleChange: boolean;
  samePlatform: boolean;
  layoverMinutes: number | null;
  ticketNote: string | null;
  note: string;
  source: string;
  sourceUrl: string | null;
  status: 'proposed' | 'verified' | 'disputed' | 'rejected' | 'outdated';
  score: number;
  confirmCount: number;
  disputeCount: number;
  activeNow: boolean;
  createdAt: string;
  updatedAt: string;
  lastConfirmedAt: string | null;
  author: PublicUser | null;
  myVote: number;
}

export interface Post {
  id: string;
  kind: 'post' | 'news' | 'question' | 'tip' | 'photo';
  title: string | null;
  body: string;
  region: string | null;
  lineRef: string | null;
  stopRef: string | null;
  stopName: string | null;
  imageUrl: string | null;
  tags: string[];
  pinned: boolean;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  createdAt: string;
  updatedAt: string;
  author: PublicUser | null;
  likedByMe: boolean;
}

export interface Comment {
  id: string;
  parentId: string | null;
  body: string;
  likeCount: number;
  createdAt: string;
  author: PublicUser | null;
  likedByMe: boolean;
}

export interface Report {
  id: string;
  type: 'delay' | 'cancellation' | 'disruption' | 'crowding' | 'accessibility' | 'replacement' | 'other';
  severity: 'info' | 'minor' | 'major' | 'severe';
  lineRef: string | null;
  stopId: string | null;
  stopName: string | null;
  region: string | null;
  direction: string | null;
  delayMinutes: number | null;
  crowding: string | null;
  body: string;
  confirmCount: number;
  disputeCount: number;
  status: string;
  createdAt: string;
  expiresAt: string;
  author: PublicUser | null;
  myVote: number;
}

export interface Favorite {
  id: string;
  type: 'stop' | 'line' | 'journey' | 'place';
  refId: string;
  label: string;
  slot: 'home' | 'work' | 'school' | null;
  data: Record<string, any>;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
