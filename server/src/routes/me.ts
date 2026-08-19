/** Persönlicher Bereich: Favoriten, Verlauf, Abos, Benachrichtigungen, Profil. */
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { hashPassword, privateUser, publicUser, requireAuth, verifyPassword } from '../auth/session.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { newId } from '../lib/ids.js';

export const meRouter = Router();

meRouter.use(requireAuth);

// --- Profil ---------------------------------------------------------------

const profileSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  bio: z.string().max(500).optional(),
  homeRegion: z.string().max(40).optional().nullable(),
  avatarUrl: z.string().url().max(500).optional().nullable(),
  settings: z.record(z.unknown()).optional(),
});

meRouter.get('/', (req, res) => {
  res.json({ user: privateUser(req.user!) });
});

meRouter.patch(
  '/',
  ah(async (req, res) => {
    const input = profileSchema.parse(req.body);
    const current = req.user!;
    let settings: Record<string, unknown> = {};
    try {
      settings = JSON.parse(current.settings_json);
    } catch {
      settings = {};
    }
    if (input.settings) settings = { ...settings, ...input.settings };
    db.prepare(
      `UPDATE users SET display_name = COALESCE(?, display_name), bio = COALESCE(?, bio),
         home_region = COALESCE(?, home_region), avatar_url = COALESCE(?, avatar_url), settings_json = ?
       WHERE id = ?`,
    ).run(
      input.displayName ?? null,
      input.bio ?? null,
      input.homeRegion ?? null,
      input.avatarUrl ?? null,
      JSON.stringify(settings),
      current.id,
    );
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id) as any;
    res.json({ user: privateUser(fresh) });
  }),
);

meRouter.post(
  '/password',
  ah(async (req, res) => {
    const input = z
      .object({ currentPassword: z.string().optional(), newPassword: z.string().min(8) })
      .parse(req.body);
    if (req.user!.password_hash && !verifyPassword(input.currentPassword ?? '', req.user!.password_hash)) {
      throw badRequest('Das aktuelle Passwort stimmt nicht.');
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(input.newPassword), req.user!.id);
    res.json({ ok: true });
  }),
);

// --- Favoriten ------------------------------------------------------------

const favoriteSchema = z.object({
  type: z.enum(['stop', 'line', 'journey', 'place']),
  refId: z.string().min(1).max(200),
  label: z.string().min(1).max(120),
  slot: z.enum(['home', 'work', 'school']).optional().nullable(),
  data: z.record(z.unknown()).default({}),
});

meRouter.get(
  '/favorites',
  ah(async (req, res) => {
    const rows = db
      .prepare('SELECT * FROM favorites WHERE user_id = ? ORDER BY sort_order, created_at DESC')
      .all(req.user!.id) as any[];
    res.json({
      favorites: rows.map((r) => ({
        id: r.id,
        type: r.type,
        refId: r.ref_id,
        label: r.label,
        slot: r.slot,
        data: JSON.parse(r.data_json || '{}'),
        createdAt: r.created_at,
      })),
    });
  }),
);

meRouter.post(
  '/favorites',
  ah(async (req, res) => {
    const input = favoriteSchema.parse(req.body);
    const id = newId('fav_');
    if (input.slot) {
      db.prepare('UPDATE favorites SET slot = NULL WHERE user_id = ? AND slot = ?').run(req.user!.id, input.slot);
    }
    db.prepare(
      `INSERT INTO favorites (id, user_id, type, ref_id, label, slot, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, type, ref_id) DO UPDATE SET label = excluded.label, slot = excluded.slot,
         data_json = excluded.data_json`,
    ).run(
      id,
      req.user!.id,
      input.type,
      input.refId,
      input.label,
      input.slot ?? null,
      JSON.stringify(input.data),
      new Date().toISOString(),
    );
    res.status(201).json({ ok: true });
  }),
);

meRouter.delete(
  '/favorites/:id',
  ah(async (req, res) => {
    db.prepare('DELETE FROM favorites WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    res.json({ ok: true });
  }),
);

// --- Suchverlauf ----------------------------------------------------------

meRouter.get(
  '/history',
  ah(async (req, res) => {
    const rows = db
      .prepare('SELECT * FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(req.user!.id) as any[];
    res.json({
      history: rows.map((r) => ({
        id: r.id,
        fromName: r.from_name,
        fromId: r.from_id,
        toName: r.to_name,
        toId: r.to_id,
        createdAt: r.created_at,
      })),
    });
  }),
);

meRouter.delete(
  '/history',
  ah(async (req, res) => {
    db.prepare('DELETE FROM search_history WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  }),
);

// --- Abos -----------------------------------------------------------------

meRouter.get(
  '/subscriptions',
  ah(async (req, res) => {
    const rows = db
      .prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.id) as any[];
    res.json({
      subscriptions: rows.map((r) => ({
        id: r.id,
        targetType: r.target_type,
        targetId: r.target_id,
        label: r.label,
        createdAt: r.created_at,
      })),
    });
  }),
);

meRouter.post(
  '/subscriptions',
  ah(async (req, res) => {
    const input = z
      .object({
        targetType: z.enum(['line', 'stop', 'region', 'link']),
        targetId: z.string().min(1).max(200),
        label: z.string().min(1).max(120),
      })
      .parse(req.body);
    db.prepare(
      `INSERT INTO subscriptions (id, user_id, target_type, target_id, label, created_at)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, target_type, target_id) DO UPDATE SET label = excluded.label`,
    ).run(newId('sub_'), req.user!.id, input.targetType, input.targetId, input.label, new Date().toISOString());
    res.status(201).json({ ok: true });
  }),
);

meRouter.delete(
  '/subscriptions/:id',
  ah(async (req, res) => {
    db.prepare('DELETE FROM subscriptions WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    res.json({ ok: true });
  }),
);

// --- Benachrichtigungen ---------------------------------------------------

meRouter.get(
  '/notifications',
  ah(async (req, res) => {
    const rows = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(req.user!.id) as any[];
    const unread = (
      db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(req.user!.id) as {
        c: number;
      }
    ).c;
    res.json({
      unread,
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        link: r.link,
        readAt: r.read_at,
        createdAt: r.created_at,
      })),
    });
  }),
);

meRouter.post(
  '/notifications/read',
  ah(async (req, res) => {
    const id = req.body?.id ? String(req.body.id) : null;
    const now = new Date().toISOString();
    if (id) db.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?').run(now, id, req.user!.id);
    else db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now, req.user!.id);
    res.json({ ok: true });
  }),
);

// --- Beiträge & Statistik -------------------------------------------------

meRouter.get(
  '/contributions',
  ah(async (req, res) => {
    const id = req.user!.id;
    const counts = {
      links: (db.prepare('SELECT COUNT(*) c FROM line_links WHERE created_by = ?').get(id) as { c: number }).c,
      verifiedLinks: (
        db.prepare("SELECT COUNT(*) c FROM line_links WHERE created_by = ? AND status = 'verified'").get(id) as {
          c: number;
        }
      ).c,
      posts: (db.prepare('SELECT COUNT(*) c FROM posts WHERE author_id = ?').get(id) as { c: number }).c,
      comments: (db.prepare('SELECT COUNT(*) c FROM comments WHERE author_id = ?').get(id) as { c: number }).c,
      reports: (db.prepare('SELECT COUNT(*) c FROM reports WHERE author_id = ?').get(id) as { c: number }).c,
      votes: (db.prepare('SELECT COUNT(*) c FROM line_link_votes WHERE user_id = ?').get(id) as { c: number }).c,
    };
    const recentReputation = db
      .prepare('SELECT delta, reason, created_at FROM reputation_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(id) as any[];
    res.json({ counts, recentReputation });
  }),
);

// --- Datenexport (DSGVO-freundlich) --------------------------------------

meRouter.get(
  '/export',
  ah(async (req, res) => {
    const id = req.user!.id;
    const dump = {
      user: privateUser(req.user!),
      favorites: db.prepare('SELECT * FROM favorites WHERE user_id = ?').all(id),
      subscriptions: db.prepare('SELECT * FROM subscriptions WHERE user_id = ?').all(id),
      searchHistory: db.prepare('SELECT * FROM search_history WHERE user_id = ?').all(id),
      posts: db.prepare('SELECT * FROM posts WHERE author_id = ?').all(id),
      comments: db.prepare('SELECT * FROM comments WHERE author_id = ?').all(id),
      lineLinks: db.prepare('SELECT * FROM line_links WHERE created_by = ?').all(id),
      reports: db.prepare('SELECT * FROM reports WHERE author_id = ?').all(id),
    };
    res.setHeader('content-disposition', 'attachment; filename="oepnv-hub-export.json"');
    res.json(dump);
  }),
);
