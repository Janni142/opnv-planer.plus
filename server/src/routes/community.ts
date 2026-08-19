/** Öffentliche Community-Endpunkte: Profile, Rangliste, Meldungen an Moderation. */
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { publicUser, requireAuth, requireRole } from '../auth/session.js';
import { ah, notFound } from '../lib/http.js';
import { newId } from '../lib/ids.js';

export const communityRouter = Router();

communityRouter.get(
  '/leaderboard',
  ah(async (req, res) => {
    const limit = Math.min(50, Number(req.query.limit ?? 20));
    const rows = db
      .prepare('SELECT * FROM users WHERE reputation > 0 ORDER BY reputation DESC LIMIT ?')
      .all(limit) as any[];
    res.json({
      users: rows.map((u, i) => ({
        rank: i + 1,
        ...publicUser(u)!,
        links: (db.prepare('SELECT COUNT(*) c FROM line_links WHERE created_by = ?').get(u.id) as { c: number }).c,
        posts: (db.prepare('SELECT COUNT(*) c FROM posts WHERE author_id = ?').get(u.id) as { c: number }).c,
      })),
    });
  }),
);

communityRouter.get(
  '/users/:handle',
  ah(async (req, res) => {
    const user = db.prepare('SELECT * FROM users WHERE handle = ? COLLATE NOCASE').get(req.params.handle) as any;
    if (!user) throw notFound('Profil nicht gefunden.');
    const posts = db
      .prepare("SELECT id, kind, title, body, created_at, like_count FROM posts WHERE author_id = ? AND status = 'published' ORDER BY created_at DESC LIMIT 10")
      .all(user.id) as any[];
    const links = db
      .prepare('SELECT id, from_line, to_line, stop_name, status FROM line_links WHERE created_by = ? ORDER BY created_at DESC LIMIT 10')
      .all(user.id) as any[];
    res.json({
      user: publicUser(user),
      stats: {
        links: (db.prepare('SELECT COUNT(*) c FROM line_links WHERE created_by = ?').get(user.id) as { c: number }).c,
        posts: (db.prepare('SELECT COUNT(*) c FROM posts WHERE author_id = ?').get(user.id) as { c: number }).c,
        reports: (db.prepare('SELECT COUNT(*) c FROM reports WHERE author_id = ?').get(user.id) as { c: number }).c,
      },
      recentPosts: posts.map((p) => ({
        id: p.id,
        kind: p.kind,
        title: p.title,
        excerpt: String(p.body).slice(0, 160),
        createdAt: p.created_at,
        likeCount: p.like_count,
      })),
      recentLinks: links.map((l) => ({
        id: l.id,
        fromLine: l.from_line,
        toLine: l.to_line,
        stopName: l.stop_name,
        status: l.status,
      })),
    });
  }),
);

communityRouter.post(
  '/flags',
  requireAuth,
  ah(async (req, res) => {
    const input = z
      .object({
        targetType: z.enum(['post', 'comment', 'report', 'link', 'user']),
        targetId: z.string().min(1),
        reason: z.enum(['spam', 'falsch', 'beleidigend', 'veraltet', 'sonstiges']),
        detail: z.string().max(500).default(''),
      })
      .parse(req.body);
    db.prepare(
      'INSERT INTO flags (id, reporter_id, target_type, target_id, reason, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(newId('flg_'), req.user!.id, input.targetType, input.targetId, input.reason, input.detail, new Date().toISOString());
    res.status(201).json({ ok: true });
  }),
);

communityRouter.get(
  '/flags',
  requireRole('moderator', 'admin'),
  ah(async (_req, res) => {
    const rows = db.prepare("SELECT * FROM flags WHERE status = 'open' ORDER BY created_at DESC LIMIT 100").all();
    res.json({ flags: rows });
  }),
);

communityRouter.post(
  '/flags/:id/resolve',
  requireRole('moderator', 'admin'),
  ah(async (req, res) => {
    const status = z.enum(['resolved', 'dismissed']).parse(req.body?.status ?? 'resolved');
    db.prepare('UPDATE flags SET status = ?, handled_by = ?, handled_at = ? WHERE id = ?').run(
      status,
      req.user!.id,
      new Date().toISOString(),
      req.params.id,
    );
    res.json({ ok: true });
  }),
);

/** Kennzahlen für die Startseite. */
communityRouter.get(
  '/stats',
  ah(async (_req, res) => {
    const now = new Date().toISOString();
    const one = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { c: number }).c;
    res.json({
      users: one('SELECT COUNT(*) c FROM users'),
      links: one("SELECT COUNT(*) c FROM line_links WHERE status != 'rejected'"),
      verifiedLinks: one("SELECT COUNT(*) c FROM line_links WHERE status = 'verified'"),
      posts: one("SELECT COUNT(*) c FROM posts WHERE status = 'published'"),
      comments: one("SELECT COUNT(*) c FROM comments WHERE status = 'published'"),
      activeReports: one("SELECT COUNT(*) c FROM reports WHERE status = 'active' AND expires_at > ?", now),
      knownStops: one('SELECT COUNT(*) c FROM known_stops'),
    });
  }),
);
