import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import {
  nearbyStops,
  planJourneys,
  providerStatus,
  searchPlaces,
  stopArrivals,
  stopDepartures,
  tripDetails,
} from '../transit/index.js';
import type { TransitMode } from '../transit/types.js';

export const transitRouter = Router();

const MODES: TransitMode[] = [
  'bus', 'tram', 'subway', 'suburban', 'regional', 'express', 'ferry', 'cablecar', 'taxi',
];

transitRouter.get(
  '/places',
  ah(async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
      res.json({ places: [], source: null });
      return;
    }
    const limit = Math.min(20, Number(req.query.limit ?? 8));
    const result = await searchPlaces(q, limit);
    res.json({ places: result.data, source: result.source });
  }),
);

transitRouter.get(
  '/nearby',
  ah(async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw badRequest('lat und lon sind erforderlich.');
    const radius = Number(req.query.radius ?? 1000);
    const result = await nearbyStops(lat, lon, radius);
    res.json({ places: result.data, source: result.source });
  }),
);

const journeySchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  via: z.string().optional(),
  departure: z.string().optional(),
  arrival: z.string().optional(),
  results: z.coerce.number().min(1).max(12).optional(),
  modes: z.string().optional(),
  maxTransfers: z.coerce.number().min(0).max(6).optional(),
  minTransferTime: z.coerce.number().min(0).max(60).optional(),
  accessibility: z.enum(['none', 'partial', 'full']).optional(),
  bike: z.coerce.boolean().optional(),
  /** Sortierung: schnellste | wenigste Umstiege | früheste Abfahrt */
  sort: z.enum(['fastest', 'transfers', 'departure']).optional(),
  fromName: z.string().optional(),
  toName: z.string().optional(),
});

transitRouter.get(
  '/journeys',
  ah(async (req, res) => {
    const input = journeySchema.parse(req.query);
    const modes = input.modes
      ? (input.modes.split(',').map((m) => m.trim()).filter((m) => MODES.includes(m as TransitMode)) as TransitMode[])
      : undefined;

    const result = await planJourneys({
      from: input.from,
      to: input.to,
      via: input.via,
      departure: input.departure,
      arrival: input.arrival,
      results: input.results ?? 6,
      modes,
      maxTransfers: input.maxTransfers,
      minTransferTime: input.minTransferTime,
      accessibility: input.accessibility,
      bike: input.bike,
    });

    const journeys = [...result.data];
    if (input.sort === 'transfers') {
      journeys.sort(
        (a, b) => a.effectiveTransfers - b.effectiveTransfers || a.durationMinutes - b.durationMinutes,
      );
    } else if (input.sort === 'fastest') {
      journeys.sort((a, b) => a.durationMinutes - b.durationMinutes);
    }

    if (req.user && input.fromName && input.toName) {
      db.prepare(
        'INSERT INTO search_history (id, user_id, from_name, from_id, to_name, to_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(newId('sh_'), req.user.id, input.fromName, input.from, input.toName, input.to, new Date().toISOString());
      db.prepare(
        `DELETE FROM search_history WHERE user_id = ? AND id NOT IN
           (SELECT id FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30)`,
      ).run(req.user.id, req.user.id);
    }

    res.json({ journeys, source: result.source });
  }),
);

transitRouter.get(
  '/stops/:id/departures',
  ah(async (req, res) => {
    const when = typeof req.query.when === 'string' ? req.query.when : undefined;
    const duration = Math.min(360, Number(req.query.duration ?? 90));
    const result = await stopDepartures(String(req.params.id), when, duration);
    res.json({ departures: result.data, source: result.source });
  }),
);

transitRouter.get(
  '/stops/:id/arrivals',
  ah(async (req, res) => {
    const when = typeof req.query.when === 'string' ? req.query.when : undefined;
    const duration = Math.min(360, Number(req.query.duration ?? 90));
    const result = await stopArrivals(String(req.params.id), when, duration);
    res.json({ arrivals: result.data, source: result.source });
  }),
);

transitRouter.get(
  '/trips/:id',
  ah(async (req, res) => {
    const result = await tripDetails(String(req.params.id));
    if (!result.data) throw notFound('Fahrt nicht gefunden.');
    res.json({ trip: result.data, source: result.source });
  }),
);

transitRouter.get('/status', (_req, res) => {
  res.json(providerStatus());
});
