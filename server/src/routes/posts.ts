/** Community-Feed: Neuigkeiten, Tipps, Fragen und Fotos rund um den ÖPNV. */
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { awardReputation, notify, publicUser, requireAuth } from '../auth/session.js';
import { ah, badRequest, forbidden, notFound } from '../lib/http.js';
import { newId } from '../lib/ids.js';

export const postsRouter = Router();

const postSchema = z.object({
  kind: z.enum(['post', 'news', 'question', 'tip', 'photo']).default('post'),
  title: z.string().max(140).optional(),
  body: z.string().min(1, 'Der Beitrag darf nicht leer sein.').max(5000),
  region: z.string().max(40).optional(),
  lineRef: z.string().max(20).optional(),
  stopRef: z.string().max(120).optional(),
  stopName: z.string().max(120).optional(),
  imageUrl: z.string().url().max(500).optional(),
  tags: z.array(z.string().max(24)).max(6).default([]),
});

function serializePost(row: any, userId?: string) {
  const author = row.author_id ? (db.prepare('SELECT * FROM users WHERE id = ?').get(row.author_id) as any) : null;
  const liked = userId
    ? Boolean(
        db
          .prepare("SELECT 1 FROM likes WHERE user_id = ? AND target_type = 'post' AND target_id = ?")
          .get(userId, row.id),
      )
    : false;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    region: row.region,
    lineRef: row.line_ref,
    stopRef: row.stop_ref,
    stopName: row.stop_name,
    imageUrl: row.image_url,
    tags: JSON.parse(row.tags_json || '[]'),
    pinned: row.pinned === 1,
    likeCount: row.like_count,
    commentCount: row.comment_count,
    viewCount: row.view_count,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: publicUser(author),
    likedByMe: liked,
  };
}

postsRouter.get(
  '/',
  ah(async (req, res) => {
    const { kind, region, line, tag, author, q } = req.query as Record<string, string | undefined>;
    const limit = Math.min(50, Number(req.query.limit ?? 20));
    const offset = Math.max(0, Number(req.query.offset ?? 0));
    const sort = req.query.sort === 'top' ? 'top' : 'new';

    const where = ["status = 'published'"];
    const params: unknown[] = [];
    if (kind) {
      where.push('kind = ?');
      params.push(kind);
    }
    if (region) {
      where.push('region = ?');
      params.push(region);
    }
    if (line) {
      where.push('line_ref = ?');
      params.push(line);
    }
    if (tag) {
      where.push('tags_json LIKE ?');
      params.push(`%"${tag}"%`);
    }
    if (author) {
      where.push('author_id = (SELECT id FROM users WHERE handle = ? COLLATE NOCASE)');
      params.push(author);
    }
    if (q) {
      where.push('(title LIKE ? OR body LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const order =
      sort === 'top'
        ? 'pinned DESC, (like_count * 3 + comment_count * 2) DESC, created_at DESC'
        : 'pinned DESC, created_at DESC';
    const rows = db
      .prepare(`SELECT * FROM posts WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as any[];
    const total = (
      db.prepare(`SELECT COUNT(*) c FROM posts WHERE ${where.join(' AND ')}`).get(...params) as { c: number }
    ).c;

    res.json({ posts: rows.map((r) => serializePost(r, req.user?.id)), total, limit, offset });
  }),
);

postsRouter.get(
  '/trending-tags',
  ah(async (_req, res) => {
    const rows = db
      .prepare("SELECT tags_json FROM posts WHERE status = 'published' ORDER BY created_at DESC LIMIT 300")
      .all() as { tags_json: string }[];
    const counts = new Map<string, number>();
    for (const r of rows) {
      for (const tag of JSON.parse(r.tags_json || '[]') as string[]) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    res.json({
      tags: [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([tag, count]) => ({ tag, count })),
    });
  }),
);

postsRouter.get(
  '/:id',
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!row || row.status === 'removed') throw notFound('Beitrag nicht gefunden.');
    db.prepare('UPDATE posts SET view_count = view_count + 1 WHERE id = ?').run(row.id);
    const comments = db
      .prepare("SELECT * FROM comments WHERE post_id = ? AND status = 'published' ORDER BY created_at ASC")
      .all(row.id) as any[];
    res.json({
      post: serializePost(row, req.user?.id),
      comments: comments.map((c) => ({
        id: c.id,
        parentId: c.parent_id,
        body: c.body,
        likeCount: c.like_count,
        createdAt: c.created_at,
        author: publicUser(c.author_id ? (db.prepare('SELECT * FROM users WHERE id = ?').get(c.author_id) as any) : null),
        likedByMe: req.user
          ? Boolean(
              db
                .prepare("SELECT 1 FROM likes WHERE user_id = ? AND target_type = 'comment' AND target_id = ?")
                .get(req.user.id, c.id),
            )
          : false,
      })),
    });
  }),
);

postsRouter.post(
  '/',
  requireAuth,
  ah(async (req, res) => {
    const input = postSchema.parse(req.body);
    const now = new Date().toISOString();
    const id = newId('pst_');
    db.prepare(
      `INSERT INTO posts (id, author_id, kind, title, body, region, line_ref, stop_ref, stop_name,
                          image_url, tags_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.user!.id,
      input.kind,
      input.title ?? null,
      input.body,
      input.region ?? req.user!.home_region ?? null,
      input.lineRef ?? null,
      input.stopRef ?? null,
      input.stopName ?? null,
      input.imageUrl ?? null,
      JSON.stringify(input.tags.map((t) => t.replace(/^#/, '').toLowerCase())),
      now,
      now,
    );
    awardReputation(req.user!.id, 3, 'beitrag', id);

    // Abonnenten der Linie/Haltestelle benachrichtigen
    if (input.lineRef || input.stopRef) {
      const subs = db
        .prepare(
          `SELECT DISTINCT user_id FROM subscriptions
            WHERE (target_type = 'line' AND target_id = ?) OR (target_type = 'stop' AND target_id = ?)`,
        )
        .all(input.lineRef ?? '', input.stopRef ?? '') as { user_id: string }[];
      for (const s of subs) {
        if (s.user_id === req.user!.id) continue;
        notify(s.user_id, 'post', 'Neuer Beitrag zu deinem Abo', input.title ?? input.body.slice(0, 80), `/feed/${id}`);
      }
    }

    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as any;
    res.status(201).json({ post: serializePost(row, req.user!.id) });
  }),
);

postsRouter.patch(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Beitrag nicht gefunden.');
    if (row.author_id !== req.user!.id && !['moderator', 'admin'].includes(req.user!.role)) throw forbidden();
    const input = postSchema.partial().parse(req.body);
    db.prepare(
      'UPDATE posts SET title = COALESCE(?, title), body = COALESCE(?, body), tags_json = COALESCE(?, tags_json), updated_at = ? WHERE id = ?',
    ).run(
      input.title ?? null,
      input.body ?? null,
      input.tags ? JSON.stringify(input.tags) : null,
      new Date().toISOString(),
      row.id,
    );
    res.json({ post: serializePost(db.prepare('SELECT * FROM posts WHERE id = ?').get(row.id), req.user!.id) });
  }),
);

postsRouter.delete(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Beitrag nicht gefunden.');
    if (row.author_id !== req.user!.id && !['moderator', 'admin'].includes(req.user!.role)) throw forbidden();
    db.prepare("UPDATE posts SET status = 'removed' WHERE id = ?").run(row.id);
    res.json({ ok: true });
  }),
);

// --- Likes ----------------------------------------------------------------

function toggleLike(userId: string, targetType: 'post' | 'comment', targetId: string) {
  const table = targetType === 'post' ? 'posts' : 'comments';
  const existing = db
    .prepare('SELECT id FROM likes WHERE user_id = ? AND target_type = ? AND target_id = ?')
    .get(userId, targetType, targetId) as { id: string } | undefined;
  if (existing) {
    db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id);
    db.prepare(`UPDATE ${table} SET like_count = MAX(0, like_count - 1) WHERE id = ?`).run(targetId);
    return false;
  }
  db.prepare('INSERT INTO likes (id, user_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)').run(
    newId('lik_'),
    userId,
    targetType,
    targetId,
    new Date().toISOString(),
  );
  db.prepare(`UPDATE ${table} SET like_count = like_count + 1 WHERE id = ?`).run(targetId);
  return true;
}

postsRouter.post(
  '/:id/like',
  requireAuth,
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Beitrag nicht gefunden.');
    const liked = toggleLike(req.user!.id, 'post', row.id);
    if (liked && row.author_id && row.author_id !== req.user!.id) awardReputation(row.author_id, 1, 'like', row.id);
    const fresh = db.prepare('SELECT like_count FROM posts WHERE id = ?').get(row.id) as { like_count: number };
    res.json({ liked, likeCount: fresh.like_count });
  }),
);

// --- Kommentare -----------------------------------------------------------

postsRouter.post(
  '/:id/comments',
  requireAuth,
  ah(async (req, res) => {
    const body = z.string().min(1).max(2000).parse(req.body?.body);
    const parentId = req.body?.parentId ? String(req.body.parentId) : null;
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!post) throw notFound('Beitrag nicht gefunden.');
    if (parentId && !db.prepare('SELECT 1 FROM comments WHERE id = ? AND post_id = ?').get(parentId, post.id)) {
      throw badRequest('Antwort bezieht sich auf einen unbekannten Kommentar.');
    }
    const id = newId('cmt_');
    db.prepare(
      'INSERT INTO comments (id, post_id, author_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, post.id, req.user!.id, parentId, body, new Date().toISOString());
    db.prepare('UPDATE posts SET comment_count = comment_count + 1 WHERE id = ?').run(post.id);
    awardReputation(req.user!.id, 1, 'kommentar', id);
    if (post.author_id && post.author_id !== req.user!.id) {
      notify(post.author_id, 'comment', 'Neuer Kommentar', body.slice(0, 100), `/feed/${post.id}`);
    }
    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id) as any;
    res.status(201).json({
      comment: {
        id: row.id,
        parentId: row.parent_id,
        body: row.body,
        likeCount: 0,
        createdAt: row.created_at,
        author: publicUser(req.user!),
        likedByMe: false,
      },
    });
  }),
);

postsRouter.post(
  '/comments/:id/like',
  requireAuth,
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Kommentar nicht gefunden.');
    const liked = toggleLike(req.user!.id, 'comment', row.id);
    const fresh = db.prepare('SELECT like_count FROM comments WHERE id = ?').get(row.id) as { like_count: number };
    res.json({ liked, likeCount: fresh.like_count });
  }),
);

postsRouter.delete(
  '/comments/:id',
  requireAuth,
  ah(async (req, res) => {
    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id) as any;
    if (!row) throw notFound('Kommentar nicht gefunden.');
    if (row.author_id !== req.user!.id && !['moderator', 'admin'].includes(req.user!.role)) throw forbidden();
    db.prepare("UPDATE comments SET status = 'removed' WHERE id = ?").run(row.id);
    db.prepare('UPDATE posts SET comment_count = MAX(0, comment_count - 1) WHERE id = ?').run(row.post_id);
    res.json({ ok: true });
  }),
);
