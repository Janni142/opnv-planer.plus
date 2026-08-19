/**
 * API für Durchbindungen: anlegen, suchen, bestätigen, widersprechen.
 * Der Status ergibt sich aus den Stimmen der Community.
 */
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { awardReputation, notify, publicUser, requireAuth, requireRole } from '../auth/session.js';
import { ah, badRequest, conflict, forbidden, notFound } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { invalidateLinkCache, linkAppliesAt, type LineLinkRow } from '../transit/throughLinks.js';

export const linksRouter = Router();

const weekdaysRe = /^[01]{7}$/;
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

const linkSchema = z.object({
  fromLine: z.string().min(1).max(12),
  fromLineName: z.string().max(60).optional(),
  fromDirection: z.string().max(80).optional(),
  toLine: z.string().min(1).max(12),
  toLineName: z.string().max(60).optional(),
  toDirection: z.string().max(80).optional(),
  stopId: z.string().min(1).max(120),
  stopName: z.string().min(1).max(120),
  operator: z.string().max(80).optional(),
  region: z.string().max(40).optional(),
  mode: z.enum(['bus', 'tram', 'subway', 'suburban', 'regional', 'express', 'ferry', 'other']).default('bus'),
  weekdays: z.string().regex(weekdaysRe, 'Wochentage als 7 Zeichen aus 0/1, z.B. 1111100').default('1111111'),
  validFromTime: z.string().regex(timeRe).optional().nullable(),
  validToTime: z.string().regex(timeRe).optional().nullable(),
  validFromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  validToDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  staySeated: z.boolean().default(true),
  vehicleChange: z.boolean().default(false),
  samePlatform: z.boolean().default(true),
  layoverMinutes: z.number().int().min(0).max(120).optional().nullable(),
  ticketNote: z.string().max(200).optional().nullable(),
  note: z.string().max(1000).default(''),
  source: z.enum(['community', 'operator', 'gtfs']).default('community'),
  sourceUrl: z.string().url().max(300).optional().nullable(),
});

function serialize(row: LineLinkRow & Record<string, any>, userId?: string) {
  const author = row.created_by
    ? (db.prepare('SELECT * FROM users WHERE id = ?').get(row.created_by) as any)
    : null;
  const myVote = userId
    ? (db.prepare('SELECT vote FROM line_link_votes WHERE link_id = ? AND user_id = ?').get(row.id, userId) as
        | { vote: number }
        | undefined)
    : undefined;
  return {
    id: row.id,
    fromLine: row.from_line,
    fromLineName: row.from_line_name,
    fromDirection: row.from_direction,
    toLine: row.to_line,
    toLineName: row.to_line_name,
    toDirection: row.to_direction,
    stopId: row.stop_id,
    stopName: row.stop_name,
    operator: row.operator,
    region: row.region,
    mode: row.mode,
    weekdays: row.weekdays,
    validFromTime: row.valid_from_time,
    validToTime: row.valid_to_time,
    validFromDate: row.valid_from_date,
    validToDate: row.valid_to_date,
    staySeated: row.stay_seated === 1,
    vehicleChange: row.vehicle_change === 1,
    samePlatform: row.same_platform === 1,
    layoverMinutes: row.layover_minutes,
    ticketNote: row.ticket_note,
    note: row.note,
    source: row.source,
    sourceUrl: row.source_url,
    status: row.status,
    score: row.score,
    confirmCount: row.confirm_count,
    disputeCount: row.dispute_count,
    activeNow: linkAppliesAt(row, new Date()),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastConfirmedAt: row.last_confirmed_at,
    author: publicUser(author),
    myVote: myVote?.vote ?? 0,
  };
}

/** Status anhand der Stimmen neu berechnen. */
function recomputeStatus(linkId: string) {
  const row = db.prepare('SELECT * FROM line_links WHERE id = ?').get(linkId) as LineLinkRow | undefined;
  if (!row) return;
  const agg = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN vote > 0 THEN 1 ELSE 0 END), 0) AS up,
              COALESCE(SUM(CASE WHEN vote < 0 THEN 1 ELSE 0 END), 0) AS down
         FROM line_link_votes WHERE link_id = ?`,
    )
    .get(linkId) as { up: number; down: number };

  const score = agg.up - agg.down;
  let status = row.status;
  if (status !== 'rejected' && status !== 'outdated') {
    if (agg.down - agg.up >= config.community.disputeThreshold) status = 'disputed';
    else if (score >= config.community.verifyThreshold) status = 'verified';
    else status = 'proposed';
  }

  db.prepare(
    'UPDATE line_links SET score = ?, confirm_count = ?, dispute_count = ?, status = ?, updated_at = ? WHERE id = ?',
  ).run(score, agg.up, agg.down, status, new Date().toISOString(), linkId);
  invalidateLinkCache();
  return status;
}

// --- Lesen ----------------------------------------------------------------

linksRouter.get(
  '/',
  ah(async (req, res) => {
    const { stopId, stop, line, region, status, mode, q } = req.query as Record<string, string | undefined>;
    const limit = Math.min(100, Number(req.query.limit ?? 50));
    const offset = Math.max(0, Number(req.query.offset ?? 0));

    const where: string[] = [];
    const params: unknown[] = [];
    if (stopId) {
      where.push('stop_id = ?');
      params.push(stopId);
    }
    if (stop) {
      where.push('stop_name LIKE ?');
      params.push(`%${stop}%`);
    }
    if (line) {
      where.push('(from_line = ? OR to_line = ?)');
      params.push(line, line);
    }
    if (region) {
      where.push('region = ?');
      params.push(region);
    }
    if (mode) {
      where.push('mode = ?');
      params.push(mode);
    }
    if (status) {
      where.push('status = ?');
      params.push(status);
    } else {
      where.push("status != 'rejected'");
    }
    if (q) {
      where.push('(from_line LIKE ? OR to_line LIKE ? OR stop_name LIKE ? OR note LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }

    const sql = `SELECT * FROM line_links ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
                 ORDER BY (status = 'verified') DESC, score DESC, updated_at DESC
                 LIMIT ? OFFSET ?`;
    const rows = db.prepare(sql).all(...params, limit, offset) as LineLinkRow[];
    const total = (
      db
        .prepare(`SELECT COUNT(*) c FROM line_links ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`)
        .get(...params) as { c: number }
    ).c;

    res.json({ links: rows.map((r) => serialize(r, req.user?.id)), total, limit, offset });
  }),
);

linksRouter.get(
  '/stats',
  ah(async (_req, res) => {
    const byStatus = db.prepare('SELECT status, COUNT(*) c FROM line_links GROUP BY status').all() as {
      status: string;
      c: number;
    }[];
    const topStops = db
      .prepare(
        `SELECT stop_name, COUNT(*) c FROM line_links WHERE status != 'rejected'
          GROUP BY stop_name ORDER BY c DESC LIMIT 8`,
      )
      .all() as { stop_name: string; c: number }[];
    const regions = db
      .prepare(
        `SELECT COALESCE(region, 'ohne Angabe') region, COUNT(*) c FROM line_links
          WHERE status != 'rejected' GROUP BY region ORDER BY c DESC LIMIT 10`,
      )
      .all() as { region: string; c: number }[];
    res.json({ byStatus, topStops, regions });
  }),
);

linksRouter.get(
  '/:id',
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM line_links WHERE id = ?').get(req.params.id) as LineLinkRow | undefined;
    if (!row) throw notFound('Durchbindung nicht gefunden.');
    const votes = db
      .prepare(
        `SELECT v.*, u.handle, u.display_name, u.avatar_url FROM line_link_votes v
           LEFT JOIN users u ON u.id = v.user_id WHERE v.link_id = ? ORDER BY v.created_at DESC LIMIT 50`,
      )
      .all(req.params.id) as any[];
    const history = db
      .prepare(
        `SELECT r.*, u.handle, u.display_name FROM line_link_revisions r
           LEFT JOIN users u ON u.id = r.user_id WHERE r.link_id = ? ORDER BY r.created_at DESC LIMIT 30`,
      )
      .all(req.params.id) as any[];
    res.json({
      link: serialize(row, req.user?.id),
      votes: votes.map((v) => ({
        vote: v.vote,
        comment: v.comment,
        observedAt: v.observed_at,
        createdAt: v.created_at,
        user: { handle: v.handle, displayName: v.display_name, avatarUrl: v.avatar_url },
      })),
      history: history.map((h) => ({
        action: h.action,
        patch: JSON.parse(h.patch_json || '{}'),
        createdAt: h.created_at,
        user: h.handle ? { handle: h.handle, displayName: h.display_name } : null,
      })),
    });
  }),
);

// --- Schreiben ------------------------------------------------------------

linksRouter.post(
  '/',
  requireAuth,
  ah(async (req, res) => {
    const input = linkSchema.parse(req.body);
    if (
      input.fromLine.trim().toLowerCase() === input.toLine.trim().toLowerCase() &&
      !input.note
    ) {
      throw badRequest('Ein- und ausgehende Linie sind identisch – bitte eine Notiz ergänzen.');
    }
    const now = new Date().toISOString();
    const id = newId('lnk_');
    try {
      db.prepare(
        `INSERT INTO line_links (
           id, from_line, from_line_name, from_direction, to_line, to_line_name, to_direction,
           stop_id, stop_name, operator, region, mode, weekdays, valid_from_time, valid_to_time,
           valid_from_date, valid_to_date, stay_seated, vehicle_change, same_platform,
           layover_minutes, ticket_note, note, source, source_url, status, score,
           confirm_count, dispute_count, created_by, created_at, updated_at, last_confirmed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 'proposed', 1, 1, 0, ?, ?, ?, ?)`,
      ).run(
        id,
        input.fromLine.trim(),
        input.fromLineName ?? null,
        input.fromDirection ?? null,
        input.toLine.trim(),
        input.toLineName ?? null,
        input.toDirection ?? null,
        input.stopId,
        input.stopName,
        input.operator ?? null,
        input.region ?? null,
        input.mode,
        input.weekdays,
        input.validFromTime ?? null,
        input.validToTime ?? null,
        input.validFromDate ?? null,
        input.validToDate ?? null,
        input.staySeated ? 1 : 0,
        input.vehicleChange ? 1 : 0,
        input.samePlatform ? 1 : 0,
        input.layoverMinutes ?? null,
        input.ticketNote ?? null,
        input.note,
        input.source,
        input.sourceUrl ?? null,
        req.user!.id,
        now,
        now,
        now,
      );
    } catch (err) {
      if (String(err).includes('UNIQUE')) {
        throw conflict('Diese Durchbindung ist bereits eingetragen.');
      }
      throw err;
    }

    // Der Ersteller bestätigt seinen Eintrag automatisch.
    db.prepare(
      'INSERT INTO line_link_votes (id, link_id, user_id, vote, comment, observed_at, created_at) VALUES (?, ?, ?, 1, ?, ?, ?)',
    ).run(newId('vot_'), id, req.user!.id, 'Eintrag angelegt', now, now);
    db.prepare(
      'INSERT INTO line_link_revisions (id, link_id, user_id, action, patch_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(newId('rev_'), id, req.user!.id, 'created', JSON.stringify(input), now);

    recomputeStatus(id);
    awardReputation(req.user!.id, 10, 'durchbindung_angelegt', id);
    invalidateLinkCache();

    const row = db.prepare('SELECT * FROM line_links WHERE id = ?').get(id) as LineLinkRow;
    res.status(201).json({ link: serialize(row, req.user!.id) });
  }),
);

const voteSchema = z.object({
  vote: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  comment: z.string().max(500).optional(),
  observedAt: z.string().optional(),
});

linksRouter.post(
  '/:id/vote',
  requireAuth,
  ah(async (req, res) => {
    const input = voteSchema.parse(req.body);
    const link = db.prepare('SELECT * FROM line_links WHERE id = ?').get(req.params.id) as LineLinkRow | undefined;
    if (!link) throw notFound('Durchbindung nicht gefunden.');
    const now = new Date().toISOString();

    if (input.vote === 0) {
      db.prepare('DELETE FROM line_link_votes WHERE link_id = ? AND user_id = ?').run(link.id, req.user!.id);
    } else {
      db.prepare(
        `INSERT INTO line_link_votes (id, link_id, user_id, vote, comment, observed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(link_id, user_id) DO UPDATE SET vote = excluded.vote, comment = excluded.comment,
           observed_at = excluded.observed_at, created_at = excluded.created_at`,
      ).run(newId('vot_'), link.id, req.user!.id, input.vote, input.comment ?? null, input.observedAt ?? now, now);
      if (input.vote > 0) {
        db.prepare('UPDATE line_links SET last_confirmed_at = ? WHERE id = ?').run(now, link.id);
      }
    }

    const before = link.status;
    const after = recomputeStatus(link.id);
    if (before !== 'verified' && after === 'verified' && link.created_by) {
      awardReputation(link.created_by, 25, 'durchbindung_verifiziert', link.id);
      notify(
        link.created_by,
        'link_verified',
        'Deine Durchbindung wurde bestätigt',
        `Linie ${link.from_line} → ${link.to_line} an ${link.stop_name} gilt jetzt als verifiziert.`,
        `/durchbindungen/${link.id}`,
      );
    }
    if (input.vote !== 0) awardReputation(req.user!.id, 2, 'abstimmung', link.id);

    const row = db.prepare('SELECT * FROM line_links WHERE id = ?').get(link.id) as LineLinkRow;
    res.json({ link: serialize(row, req.user!.id) });
  }),
);

const patchSchema = linkSchema.partial();

linksRouter.patch(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const link = db.prepare('SELECT * FROM line_links WHERE id = ?').get(req.params.id) as LineLinkRow | undefined;
    if (!link) throw notFound('Durchbindung nicht gefunden.');
    const isOwner = link.created_by === req.user!.id;
    const isMod = ['moderator', 'admin'].includes(req.user!.role);
    if (!isOwner && !isMod && req.user!.reputation < 200) {
      throw forbidden('Bearbeiten ist ab 200 Reputationspunkten möglich.');
    }
    const input = patchSchema.parse(req.body);

    const columnMap: Record<string, string> = {
      fromLine: 'from_line',
      fromLineName: 'from_line_name',
      fromDirection: 'from_direction',
      toLine: 'to_line',
      toLineName: 'to_line_name',
      toDirection: 'to_direction',
      stopId: 'stop_id',
      stopName: 'stop_name',
      operator: 'operator',
      region: 'region',
      mode: 'mode',
      weekdays: 'weekdays',
      validFromTime: 'valid_from_time',
      validToTime: 'valid_to_time',
      validFromDate: 'valid_from_date',
      validToDate: 'valid_to_date',
      layoverMinutes: 'layover_minutes',
      ticketNote: 'ticket_note',
      note: 'note',
      source: 'source',
      sourceUrl: 'source_url',
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of Object.entries(columnMap)) {
      if (key in input) {
        sets.push(`${column} = ?`);
        params.push((input as Record<string, unknown>)[key] ?? null);
      }
    }
    for (const [key, column] of Object.entries({
      staySeated: 'stay_seated',
      vehicleChange: 'vehicle_change',
      samePlatform: 'same_platform',
    })) {
      if (key in input) {
        sets.push(`${column} = ?`);
        params.push((input as Record<string, unknown>)[key] ? 1 : 0);
      }
    }
    if (!sets.length) throw badRequest('Keine Änderungen übergeben.');

    sets.push('updated_at = ?');
    params.push(new Date().toISOString(), link.id);
    db.prepare(`UPDATE line_links SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    db.prepare(
      'INSERT INTO line_link_revisions (id, link_id, user_id, action, patch_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(newId('rev_'), link.id, req.user!.id, 'edited', JSON.stringify(input), new Date().toISOString());
    invalidateLinkCache();

    const row = db.prepare('SELECT * FROM line_links WHERE id = ?').get(link.id) as LineLinkRow;
    res.json({ link: serialize(row, req.user!.id) });
  }),
);

linksRouter.post(
  '/:id/status',
  requireRole('moderator', 'admin'),
  ah(async (req, res) => {
    const status = z.enum(['proposed', 'verified', 'disputed', 'rejected', 'outdated']).parse(req.body?.status);
    const link = db.prepare('SELECT * FROM line_links WHERE id = ?').get(req.params.id) as LineLinkRow | undefined;
    if (!link) throw notFound('Durchbindung nicht gefunden.');
    db.prepare('UPDATE line_links SET status = ?, updated_at = ? WHERE id = ?').run(
      status,
      new Date().toISOString(),
      link.id,
    );
    db.prepare(
      'INSERT INTO line_link_revisions (id, link_id, user_id, action, patch_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(newId('rev_'), link.id, req.user!.id, 'status_changed', JSON.stringify({ status }), new Date().toISOString());
    invalidateLinkCache();
    const row = db.prepare('SELECT * FROM line_links WHERE id = ?').get(link.id) as LineLinkRow;
    res.json({ link: serialize(row, req.user!.id) });
  }),
);

linksRouter.delete(
  '/:id',
  requireRole('moderator', 'admin'),
  ah(async (req, res) => {
    db.prepare('DELETE FROM line_links WHERE id = ?').run(req.params.id);
    invalidateLinkCache();
    res.json({ ok: true });
  }),
);
