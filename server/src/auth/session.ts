import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { newId, sha256, token } from '../lib/ids.js';
import { forbidden, unauthorized } from '../lib/http.js';

export const SESSION_COOKIE = 'oepnv_sid';

export interface UserRow {
  id: string;
  handle: string;
  display_name: string;
  email: string | null;
  avatar_url: string | null;
  bio: string;
  home_region: string | null;
  role: string;
  reputation: number;
  banned_until: string | null;
  settings_json: string;
  created_at: string;
  password_hash?: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow;
      sessionId?: string;
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored?: string | null): boolean {
  if (!stored) return false;
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export function createSession(res: Response, userId: string, req?: Request): string {
  const raw = token(32);
  const id = sha256(raw);
  const now = Date.now();
  db.prepare(
    `INSERT INTO sessions (id, user_id, user_agent, ip_hash, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    userId,
    req?.headers['user-agent']?.slice(0, 200) ?? null,
    req?.ip ? sha256(req.ip + config.sessionSecret).slice(0, 32) : null,
    new Date(now).toISOString(),
    new Date(now + config.sessionTtlDays * 86400_000).toISOString(),
  );
  res.cookie(SESSION_COOKIE, raw, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: config.sessionTtlDays * 86400_000,
    path: '/',
  });
  return raw;
}

export function destroySession(req: Request, res: Response) {
  const raw = req.cookies?.[SESSION_COOKIE];
  if (raw) db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256(raw));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Hängt req.user an, wenn ein gültiges Session-Cookie vorliegt. */
export function attachUser(req: Request, _res: Response, next: NextFunction) {
  const raw = req.cookies?.[SESSION_COOKIE];
  if (!raw) return next();
  const id = sha256(raw);
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND s.expires_at > ?`,
    )
    .get(id, new Date().toISOString()) as UserRow | undefined;
  if (row) {
    req.user = row;
    req.sessionId = id;
    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  if (req.user.banned_until && req.user.banned_until > new Date().toISOString()) {
    return next(forbidden(`Konto gesperrt bis ${req.user.banned_until}`));
  }
  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

export function publicUser(u: UserRow | undefined | null) {
  if (!u) return null;
  const badges = db.prepare('SELECT badge FROM badges WHERE user_id = ?').all(u.id) as { badge: string }[];
  return {
    id: u.id,
    handle: u.handle,
    displayName: u.display_name,
    avatarUrl: u.avatar_url,
    bio: u.bio,
    homeRegion: u.home_region,
    role: u.role,
    reputation: u.reputation,
    badges: badges.map((b) => b.badge),
    createdAt: u.created_at,
  };
}

export function privateUser(u: UserRow) {
  const identities = db
    .prepare('SELECT provider, provider_handle, created_at FROM identities WHERE user_id = ?')
    .all(u.id) as { provider: string; provider_handle: string | null; created_at: string }[];
  let settings: Record<string, unknown> = {};
  try {
    settings = JSON.parse(u.settings_json);
  } catch {
    settings = {};
  }
  return {
    ...publicUser(u)!,
    email: u.email,
    settings,
    identities,
    hasPassword: Boolean(u.password_hash),
  };
}

/** Vergibt Reputationspunkte und schaltet ggf. Abzeichen frei. */
export function awardReputation(userId: string, delta: number, reason: string, refId?: string) {
  db.prepare('UPDATE users SET reputation = MAX(0, reputation + ?) WHERE id = ?').run(delta, userId);
  db.prepare(
    'INSERT INTO reputation_events (id, user_id, delta, reason, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(newId('rep_'), userId, delta, reason, refId ?? null, new Date().toISOString());
  checkBadges(userId);
}

const BADGE_RULES: { badge: string; label: string; check: (userId: string) => boolean }[] = [
  {
    badge: 'erste-durchbindung',
    label: 'Erste Durchbindung',
    check: (id) =>
      (db.prepare('SELECT COUNT(*) c FROM line_links WHERE created_by = ?').get(id) as { c: number }).c >= 1,
  },
  {
    badge: 'linien-detektiv',
    label: 'Linien-Detektiv',
    check: (id) =>
      (db.prepare("SELECT COUNT(*) c FROM line_links WHERE created_by = ? AND status = 'verified'").get(id) as {
        c: number;
      }).c >= 5,
  },
  {
    badge: 'melder',
    label: 'Störungsmelder',
    check: (id) => (db.prepare('SELECT COUNT(*) c FROM reports WHERE author_id = ?').get(id) as { c: number }).c >= 10,
  },
  {
    badge: 'chronist',
    label: 'Chronist',
    check: (id) => (db.prepare('SELECT COUNT(*) c FROM posts WHERE author_id = ?').get(id) as { c: number }).c >= 10,
  },
  {
    badge: 'vertrauens-level-2',
    label: 'Vertrauensstufe 2',
    check: (id) => (db.prepare('SELECT reputation r FROM users WHERE id = ?').get(id) as { r: number }).r >= 100,
  },
];

export function checkBadges(userId: string) {
  for (const rule of BADGE_RULES) {
    try {
      if (!rule.check(userId)) continue;
      db.prepare('INSERT OR IGNORE INTO badges (id, user_id, badge, awarded_at) VALUES (?, ?, ?, ?)').run(
        newId('bdg_'),
        userId,
        rule.badge,
        new Date().toISOString(),
      );
    } catch {
      /* Abzeichen sind optional */
    }
  }
}

export function notify(userId: string, type: string, title: string, body = '', link?: string) {
  db.prepare(
    'INSERT INTO notifications (id, user_id, type, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(newId('ntf_'), userId, type, title, body, link ?? null, new Date().toISOString());
}
