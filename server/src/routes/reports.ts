/** Crowdsourcing: Störungen, Verspätungen, Auslastung und Barrierefreiheit. */
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { awardReputation, notify, publicUser, requireAuth } from '../auth/session.js';
import { ah, forbidden, notFound } from '../lib/http.js';
import { newId } from '../lib/ids.js';

export const reportsRouter = Router();

const reportSchema = z.object({
  type: z.enum(['delay', 'cancellation', 'disruption', 'crowding', 'accessibility', 'replacement', 'other']),
  severity: z.enum(['info', 'minor', 'major', 'severe']).default('info'),
  lineRef: z.string().max(20).optional(),
  stopId: z.string().max(120).optional(),
  stopName: z.string().max(120).optional(),
  region: z.string().max(40).optional(),
  direction: z.string().max(80).optional(),
  delayMinutes: z.number().int().min(0).max(600).optional(),
  crowding: z.enum(['low', 'medium', 'high', 'full']).optional(),
  body: z.string().max(800).default(''),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  ttlMinutes: z.number().int().min(10).max(1440).optional(),
});

function serialize(row: any, userId?: string) {
  const author = row.author_id ? (db.prepare('SELECT * FROM users WHERE id = ?').get(row.author_id) as any) : null;
  const myVote = userId
    ? (db.prepare('SELECT vote FROM report_votes WHERE report_id = ? AND user_id = ?').get(row.id, userId) as
        | { vote: number }
        | undefined)
    : undefined;
  return {
    id: row.id,
    type: row.type,
    severity: row.severity,
    lineRef: row.line_ref,
    stopId: row.stop_id,
    stopName: row.stop_name,
    region: row.region,
    direction: row.direction,
    delayMinutes: row.delay_minutes,
    crowding: row.crowding,
    body: row.body,
    lat: row.lat,
    lon: row.lon,
    confirmCount: row.confirm_count,
    disputeCount: row.dispute_count,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    author: publicUser(author),
    myVote: myVote?.vote ?? 0,
  };
}

reportsRouter.get(
  '/',
  ah(async (req, res) => {
    const { line, stopId, region, type, status } = req.query as Record<string, string | undefined>;
    const limit = Math.min(100, Number(req.query.limit ?? 40));
    const where: string[] = [];
    const params: unknown[] = [];
    if (status === 'all') {
      where.push("status != 'removed'");
    } else {
      where.push("status = 'active'");
      where.push('expires_at > ?');
      params.push(new Date().toISOString());
    }
    if (line) {
      where.push('line_ref = ?');
      params.push(line);
    }
    if (stopId) {
      where.push('stop_id = ?');
      params.push(stopId);
    }
    if (region) {
      where.push('region = ?');
      params.push(region);
    }
    if (type) {
      where.push('type = ?');
      params.push(type);
    }
    const rows = db
      .prepare(
        `SELECT * FROM reports WHERE ${where.join(' AND ')}
          ORDER BY (severity = 'severe') DESC, (severity = 'major') DESC, created_at DESC LIMIT ?`,
      )
      .all(...params, limit) as any[];
    res.json({ reports: rows.map((r) => serialize(r, req.user?.id)) });
  }),
);

reportsRouter.post(
  '/',
  requireAuth,
  ah(async (req, res) => {
    const input = reportSchema.parse(req.body);
    const now = Date.now();
    const ttl = input.ttlMinutes ?? config.community.reportTtlMinutes;
    const id = newId('rpt_');
    db.prepare(
      `INSERT INTO reports (id, author_id, type, severity, line_ref, stop_id, stop_name, region, direction,
                            delay_minutes, crowding, body, lat, lon, confirm_count, dispute_count,
                            status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'active', ?, ?)`,
    ).run(
      id,
      req.user!.id,
      input.type,
      input.severity,
      input.lineRef ?? null,
      input.stopId ?? null,
      input.stopName ?? null,
      input.region ?? req.user!.home_region ?? null,
      input.direction ?? null,
      input.delayMinutes ?? null,
      input.crowding ?? null,
      input.body,
      input.lat ?? null,
      input.lon ?? null,
      new Date(now).toISOString(),
      new Date(now + ttl * 60_000).toISOString(),
    );
    db.prepare('INSERT INTO report_votes (id, report_id, user_id, vote, created_at) VALUES (?, ?, ?, 1, ?)').run(
      newId('rvt_'),
      id,
      req.user!.id,
      new Date(now).toISOString(),
    );
    awardReputation(req.user!.id, 4, 'stoerungsmeldung', id);

    const subs = db
      .prepare(
        `SELECT DISTINCT user_id FROM subscriptions
          WHERE (target_type = 'line' AND target_id = ?) OR (target_type = 'stop' AND target_id = ?)
             OR (target_type = 'region' AND target_id = ?)`,
      )
      .all(input.lineRef ?? '', input.stopId ?? '', input.region ?? '') as { user_id: string }[];
    for (const s of subs) {
      if (s.user_id === req.user!.id) continue;
      notify(
        s.user_id,
        'report',
        `Meldung: ${input.lineRef ? `Linie ${input.lineRef}` : (input.stopName ?? 'Netz')}`,
        input.body || input.type,
        '/stoerungen',
      );
    }

    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as any;
    res.status(201).json({ report: serialize(row, req.user!.id) });
  }),
);

reportsRouter.post(
  '/:id/vote',
  requireAuth,
  ah(async (req, res) => {
    const vote = z.union([z.literal(1), z.literal(-1), z.literal(0)]).parse(req.body?.vote);
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Meldung nicht gefunden.');
    const now = new Date().toISOString();
    if (vote === 0) {
      db.prepare('DELETE FROM report_votes WHERE report_id = ? AND user_id = ?').run(row.id, req.user!.id);
    } else {
      db.prepare(
        `INSERT INTO report_votes (id, report_id, user_id, vote, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(report_id, user_id) DO UPDATE SET vote = excluded.vote, created_at = excluded.created_at`,
      ).run(newId('rvt_'), row.id, req.user!.id, vote, now);
    }
    const agg = db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN vote > 0 THEN 1 ELSE 0 END), 0) up,
                COALESCE(SUM(CASE WHEN vote < 0 THEN 1 ELSE 0 END), 0) down
           FROM report_votes WHERE report_id = ?`,
      )
      .get(row.id) as { up: number; down: number };

    // Bestätigungen verlängern die Gültigkeit, Widersprüche beenden sie.
    let status = row.status;
    let expires = row.expires_at;
    if (agg.down >= 3 && agg.down > agg.up) {
      status = 'expired';
    } else if (vote > 0) {
      expires = new Date(Date.now() + config.community.reportTtlMinutes * 60_000).toISOString();
    }
    db.prepare('UPDATE reports SET confirm_count = ?, dispute_count = ?, status = ?, expires_at = ? WHERE id = ?').run(
      agg.up,
      agg.down,
      status,
      expires,
      row.id,
    );
    const fresh = db.prepare('SELECT * FROM reports WHERE id = ?').get(row.id) as any;
    res.json({ report: serialize(fresh, req.user!.id) });
  }),
);

reportsRouter.post(
  '/:id/resolve',
  requireAuth,
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Meldung nicht gefunden.');
    if (row.author_id !== req.user!.id && !['moderator', 'admin'].includes(req.user!.role)) throw forbidden();
    const now = new Date().toISOString();
    db.prepare("UPDATE reports SET status = 'resolved', resolved_at = ? WHERE id = ?").run(now, row.id);
    res.json({ report: serialize(db.prepare('SELECT * FROM reports WHERE id = ?').get(row.id), req.user!.id) });
  }),
);

/** Kompakte Live-Übersicht für die Startseite. */
reportsRouter.get(
  '/summary',
  ah(async (_req, res) => {
    const now = new Date().toISOString();
    const byType = db
      .prepare("SELECT type, COUNT(*) c FROM reports WHERE status = 'active' AND expires_at > ? GROUP BY type")
      .all(now) as { type: string; c: number }[];
    const topLines = db
      .prepare(
        `SELECT line_ref, COUNT(*) c FROM reports
          WHERE status = 'active' AND expires_at > ? AND line_ref IS NOT NULL
          GROUP BY line_ref ORDER BY c DESC LIMIT 6`,
      )
      .all(now) as { line_ref: string; c: number }[];
    const total = (
      db.prepare("SELECT COUNT(*) c FROM reports WHERE status = 'active' AND expires_at > ?").get(now) as { c: number }
    ).c;
    res.json({ total, byType, topLines });
  }),
);
