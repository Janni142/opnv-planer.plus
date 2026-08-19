import { db } from '../db/index.js';
import { newId } from '../lib/ids.js';
import { conflict } from '../lib/http.js';
import type { UserRow } from './session.js';

function slugHandle(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9_]+/g, '')
    .slice(0, 20);
  return base || 'fahrgast';
}

export function uniqueHandle(desired: string): string {
  const base = slugHandle(desired);
  let candidate = base;
  let i = 1;
  while (db.prepare('SELECT 1 FROM users WHERE handle = ?').get(candidate)) {
    candidate = `${base}${++i}`;
  }
  return candidate;
}

export function findUserById(id: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export function findUserByEmail(email: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email) as UserRow | undefined;
}

export function findUserByHandle(handle: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE handle = ? COLLATE NOCASE').get(handle) as UserRow | undefined;
}

export interface CreateUserInput {
  displayName: string;
  handle?: string;
  email?: string | null;
  passwordHash?: string | null;
  avatarUrl?: string | null;
  homeRegion?: string | null;
  role?: string;
}

export function createUser(input: CreateUserInput): UserRow {
  const id = newId('usr_');
  const handle = uniqueHandle(input.handle ?? input.displayName ?? 'fahrgast');
  if (input.email && findUserByEmail(input.email)) {
    throw conflict('Für diese E-Mail-Adresse existiert bereits ein Konto.');
  }
  db.prepare(
    `INSERT INTO users (id, handle, display_name, email, email_verified, password_hash, avatar_url,
                        bio, home_region, role, reputation, settings_json, created_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, '', ?, ?, 0, '{}', ?)`,
  ).run(
    id,
    handle,
    input.displayName.slice(0, 60),
    input.email ?? null,
    input.passwordHash ?? null,
    input.avatarUrl ?? null,
    input.homeRegion ?? null,
    input.role ?? 'user',
    new Date().toISOString(),
  );
  return findUserById(id)!;
}

/**
 * Findet oder erstellt den Nutzer zu einem OAuth-Profil.
 * Wenn `linkUserId` gesetzt ist, wird die Identität an ein bestehendes Konto gehängt.
 */
export function upsertIdentity(
  provider: string,
  profile: { providerUserId: string; handle: string; displayName: string; email: string | null; avatarUrl: string | null },
  linkUserId?: string | null,
): { user: UserRow; created: boolean } {
  const existing = db
    .prepare('SELECT * FROM identities WHERE provider = ? AND provider_user_id = ?')
    .get(provider, profile.providerUserId) as { user_id: string } | undefined;

  if (existing) {
    const user = findUserById(existing.user_id);
    if (user) {
      if (linkUserId && linkUserId !== user.id) {
        throw conflict('Dieses Konto ist bereits mit einem anderen Profil verknüpft.');
      }
      db.prepare(
        'UPDATE identities SET provider_handle = ?, email = ?, avatar_url = ? WHERE provider = ? AND provider_user_id = ?',
      ).run(profile.handle, profile.email, profile.avatarUrl, provider, profile.providerUserId);
      return { user, created: false };
    }
  }

  let user: UserRow | undefined;
  let created = false;

  if (linkUserId) {
    user = findUserById(linkUserId);
  }
  if (!user && profile.email) {
    user = findUserByEmail(profile.email);
  }
  if (!user) {
    user = createUser({
      displayName: profile.displayName,
      handle: profile.handle,
      email: profile.email,
      avatarUrl: profile.avatarUrl,
    });
    created = true;
  } else if (!user.avatar_url && profile.avatarUrl) {
    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(profile.avatarUrl, user.id);
    user = findUserById(user.id)!;
  }

  db.prepare(
    `INSERT INTO identities (id, user_id, provider, provider_user_id, provider_handle, email, avatar_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(provider, provider_user_id) DO UPDATE SET user_id = excluded.user_id`,
  ).run(
    newId('idn_'),
    user.id,
    provider,
    profile.providerUserId,
    profile.handle,
    profile.email,
    profile.avatarUrl,
    new Date().toISOString(),
  );

  return { user, created };
}
