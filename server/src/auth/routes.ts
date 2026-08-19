import { Router } from 'express';
import { z } from 'zod';
import { config, providerPublicList } from '../config.js';
import { db } from '../db/index.js';
import { ah, badRequest, unauthorized } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { beginAuth, completeAuth, consumeState } from './oauth.js';
import {
  awardReputation,
  createSession,
  destroySession,
  hashPassword,
  privateUser,
  requireAuth,
  verifyPassword,
} from './session.js';
import { createUser, findUserByEmail, findUserByHandle, upsertIdentity } from './users.js';

export const authRouter = Router();

const safeRedirect = (value: unknown): string => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/';
  return value;
};

authRouter.get('/providers', (_req, res) => {
  res.json({
    oauth: providerPublicList(),
    local: config.allowLocalAuth,
    demo: config.allowDemoAuth,
  });
});

// --- OAuth ----------------------------------------------------------------

authRouter.get(
  '/:provider/start',
  ah(async (req, res) => {
    const providerId = String(req.params.provider);
    const redirectTo = safeRedirect(req.query.redirect);
    const linkUserId = req.query.link === '1' && req.user ? req.user.id : undefined;
    const { url } = beginAuth(providerId, redirectTo, linkUserId);
    res.redirect(url);
  }),
);

authRouter.get(
  '/:provider/callback',
  ah(async (req, res) => {
    const providerId = String(req.params.provider);
    const code = typeof req.query.code === 'string' ? req.query.code : null;
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    if (req.query.error) {
      res.redirect(`/login?error=${encodeURIComponent(String(req.query.error))}`);
      return;
    }
    if (!code || !state) throw badRequest('Antwort des Login-Anbieters unvollständig.');

    const stored = consumeState(state);
    if (stored.provider !== providerId) throw badRequest('Anbieter passt nicht zum Login-Vorgang.');

    const profile = await completeAuth(providerId, code, stored.code_verifier);
    const { user, created } = upsertIdentity(providerId, profile, stored.link_user_id);
    if (created) awardReputation(user.id, 5, 'willkommen');
    createSession(res, user.id, req);
    res.redirect(safeRedirect(stored.redirect_to ?? '/'));
  }),
);

// --- Lokales Konto --------------------------------------------------------

const registerSchema = z.object({
  email: z.string().email('Bitte eine gültige E-Mail-Adresse angeben.'),
  password: z.string().min(8, 'Das Passwort braucht mindestens 8 Zeichen.'),
  displayName: z.string().min(2).max(60),
  handle: z.string().min(2).max(20).optional(),
  homeRegion: z.string().max(40).optional(),
});

authRouter.post(
  '/register',
  ah(async (req, res) => {
    if (!config.allowLocalAuth) throw badRequest('Registrierung per E-Mail ist deaktiviert.');
    const input = registerSchema.parse(req.body);
    if (input.handle && findUserByHandle(input.handle)) throw badRequest('Dieser Nutzername ist vergeben.');
    const user = createUser({
      displayName: input.displayName,
      handle: input.handle ?? input.displayName,
      email: input.email,
      passwordHash: hashPassword(input.password),
      homeRegion: input.homeRegion ?? null,
    });
    db.prepare(
      'INSERT INTO identities (id, user_id, provider, provider_user_id, provider_handle, email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(newId('idn_'), user.id, 'local', user.id, user.handle, input.email, new Date().toISOString());
    awardReputation(user.id, 5, 'willkommen');
    createSession(res, user.id, req);
    res.status(201).json({ user: privateUser(user) });
  }),
);

const loginSchema = z.object({
  email: z.string().min(3),
  password: z.string().min(1),
});

authRouter.post(
  '/login',
  ah(async (req, res) => {
    if (!config.allowLocalAuth) throw badRequest('Login per E-Mail ist deaktiviert.');
    const input = loginSchema.parse(req.body);
    const user = findUserByEmail(input.email) ?? findUserByHandle(input.email);
    if (!user || !verifyPassword(input.password, user.password_hash)) {
      throw unauthorized('E-Mail/Nutzername oder Passwort ist falsch.');
    }
    createSession(res, user.id, req);
    res.json({ user: privateUser(user) });
  }),
);

/** Ein-Klick-Login zum Ausprobieren (nur außerhalb der Produktion). */
authRouter.post(
  '/demo',
  ah(async (req, res) => {
    if (!config.allowDemoAuth) throw badRequest('Demo-Login ist deaktiviert.');
    const handle = typeof req.body?.handle === 'string' ? req.body.handle : 'demo';
    let user = findUserByHandle(handle);
    if (!user) {
      user = createUser({ displayName: 'Demo-Fahrgast', handle: 'demo', homeRegion: 'HVV' });
      db.prepare(
        'INSERT INTO identities (id, user_id, provider, provider_user_id, provider_handle, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(newId('idn_'), user.id, 'demo', user.id, user.handle, new Date().toISOString());
    }
    createSession(res, user.id, req);
    res.json({ user: privateUser(user) });
  }),
);

authRouter.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  res.json({ user: req.user ? privateUser(req.user) : null });
});

authRouter.delete(
  '/identities/:provider',
  requireAuth,
  ah(async (req, res) => {
    const provider = String(req.params.provider);
    const count = db.prepare('SELECT COUNT(*) c FROM identities WHERE user_id = ?').get(req.user!.id) as { c: number };
    if (count.c <= 1 && !req.user!.password_hash) {
      throw badRequest('Das ist die einzige Anmeldemöglichkeit – zuerst eine andere hinzufügen.');
    }
    db.prepare('DELETE FROM identities WHERE user_id = ? AND provider = ?').run(req.user!.id, provider);
    res.json({ ok: true });
  }),
);
