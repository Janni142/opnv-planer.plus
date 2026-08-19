import type { Request, Response, NextFunction } from 'express';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'error',
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (m: string, d?: unknown) => new HttpError(400, m, 'bad_request', d);
export const unauthorized = (m = 'Anmeldung erforderlich') => new HttpError(401, m, 'unauthorized');
export const forbidden = (m = 'Keine Berechtigung') => new HttpError(403, m, 'forbidden');
export const notFound = (m = 'Nicht gefunden') => new HttpError(404, m, 'not_found');
export const conflict = (m: string) => new HttpError(409, m, 'conflict');
export const tooMany = (m = 'Zu viele Anfragen') => new HttpError(429, m, 'rate_limited');

/** Wrapper, damit async-Handler Fehler an Express weiterreichen. */
export function ah<T extends Request>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    return;
  }
  const anyErr = err as { name?: string; issues?: unknown; message?: string };
  if (anyErr?.name === 'ZodError') {
    res.status(400).json({ error: 'Ungültige Eingabe', code: 'validation', details: anyErr.issues });
    return;
  }
  console.error('[error]', err);
  res.status(500).json({ error: 'Interner Serverfehler', code: 'internal' });
}
