import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

/** Legt das Schema an (idempotent) und räumt Abgelaufenes auf. */
export function migrate() {
  const schemaPath = fs.existsSync(path.join(here, 'schema.sql'))
    ? path.join(here, 'schema.sql')
    : path.join(here, '..', '..', 'src', 'db', 'schema.sql');
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
}

export function cleanupExpired() {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare('DELETE FROM oauth_states WHERE expires_at < ?').run(now);
  db.prepare('DELETE FROM api_cache WHERE expires_at < ?').run(now);
  db.prepare(
    "UPDATE reports SET status = 'expired' WHERE status = 'active' AND expires_at < ?",
  ).run(now);
}

/** Führt fn in einer Transaktion aus. */
export function tx<T>(fn: () => T): T {
  return db.transaction(fn)();
}
