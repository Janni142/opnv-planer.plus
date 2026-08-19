import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { tooMany } from './http.js';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (bucket.resetAt < now) buckets.delete(key);
}, 60_000).unref?.();

/** Einfaches Fenster-Limit pro IP (bzw. Nutzer, wenn angemeldet). */
export function rateLimit(max = config.rateLimit.max, windowMs = config.rateLimit.windowMs, tag = 'all') {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${tag}:${req.user?.id ?? req.ip ?? 'anon'}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader('x-ratelimit-limit', String(max));
    res.setHeader('x-ratelimit-remaining', String(Math.max(0, max - bucket.count)));
    res.setHeader('x-ratelimit-reset', String(Math.ceil(bucket.resetAt / 1000)));
    if (bucket.count > max) {
      return next(tooMany(`Zu viele Anfragen. Bitte in ${Math.ceil((bucket.resetAt - now) / 1000)} s erneut versuchen.`));
    }
    next();
  };
}
