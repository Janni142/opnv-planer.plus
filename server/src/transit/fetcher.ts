import { config } from '../config.js';
import { db } from '../db/index.js';

export class UpstreamError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

interface FetchOptions {
  /** Cache-Lebensdauer in Sekunden; 0 deaktiviert den Cache. */
  ttl?: number;
  headers?: Record<string, string>;
}

const inflight = new Map<string, Promise<unknown>>();

function cacheGet<T>(key: string): T | null {
  const row = db
    .prepare('SELECT value_json FROM api_cache WHERE key = ? AND expires_at > ?')
    .get(key, new Date().toISOString()) as { value_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return null;
  }
}

function cacheSet(key: string, value: unknown, ttlSeconds: number) {
  const now = Date.now();
  db.prepare(
    `INSERT INTO api_cache (key, value_json, created_at, expires_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json,
       created_at = excluded.created_at, expires_at = excluded.expires_at`,
  ).run(
    key,
    JSON.stringify(value),
    new Date(now).toISOString(),
    new Date(now + ttlSeconds * 1000).toISOString(),
  );
}

/**
 * GET mit JSON-Antwort, Timeout, Deduplizierung gleichzeitiger Anfragen und
 * SQLite-Cache. Wirft UpstreamError, damit der Aufrufer auf einen anderen
 * Anbieter oder den Demo-Datensatz ausweichen kann.
 */
export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const ttl = opts.ttl ?? config.transit.cacheTtlSeconds;
  const cacheKey = `GET ${url}`;

  if (ttl > 0) {
    const hit = cacheGet<T>(cacheKey);
    if (hit !== null) return hit;
    const pending = inflight.get(cacheKey);
    if (pending) return pending as Promise<T>;
  }

  const run = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.transit.timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'user-agent': config.transit.userAgent,
          ...opts.headers,
        },
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new UpstreamError(
          `Fahrplan-API antwortete mit ${res.status}: ${body.slice(0, 200)}`,
          res.status,
        );
      }
      const data = (await res.json()) as T;
      if (ttl > 0) cacheSet(cacheKey, data, ttl);
      return data;
    } catch (err) {
      if (err instanceof UpstreamError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new UpstreamError(`Fahrplan-API nicht erreichbar: ${msg}`);
    } finally {
      clearTimeout(timer);
      inflight.delete(cacheKey);
    }
  })();

  if (ttl > 0) inflight.set(cacheKey, run);
  return run;
}

export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  return sp.toString();
}
