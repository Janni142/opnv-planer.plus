/**
 * Generischer OAuth-2.0-Client (Authorization Code Flow, optional mit PKCE).
 * Damit funktionieren GitHub, Google, Discord, GitLab, Microsoft und Mastodon
 * ohne provider-spezifische Bibliotheken.
 */
import crypto from 'node:crypto';
import { config, oauthProviders, type OAuthProviderConfig } from '../config.js';
import { db } from '../db/index.js';
import { newId } from '../lib/ids.js';
import { badRequest } from '../lib/http.js';

export interface NormalizedProfile {
  providerUserId: string;
  handle: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
}

export function getProvider(id: string): OAuthProviderConfig {
  const p = oauthProviders.find((x) => x.id === id);
  if (!p) throw badRequest(`Login-Anbieter "${id}" ist nicht konfiguriert.`);
  return p;
}

export function callbackUrl(providerId: string): string {
  return `${config.publicUrl}/auth/${providerId}/callback`;
}

function base64url(buf: Buffer): string {
  return buf.toString('base64url');
}

export function beginAuth(
  providerId: string,
  redirectTo?: string,
  linkUserId?: string,
): { url: string; state: string } {
  const provider = getProvider(providerId);
  const state = base64url(crypto.randomBytes(24));
  const codeVerifier = provider.usePkce ? base64url(crypto.randomBytes(48)) : null;
  const now = Date.now();

  db.prepare(
    `INSERT INTO oauth_states (state, provider, code_verifier, redirect_to, link_user_id, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    state,
    providerId,
    codeVerifier,
    redirectTo ?? null,
    linkUserId ?? null,
    new Date(now).toISOString(),
    new Date(now + 10 * 60_000).toISOString(),
  );

  const params = new URLSearchParams({
    client_id: provider.clientId,
    redirect_uri: callbackUrl(providerId),
    response_type: 'code',
    scope: provider.scope,
    state,
    ...(provider.extraAuthParams ?? {}),
  });
  if (codeVerifier) {
    params.set('code_challenge', base64url(crypto.createHash('sha256').update(codeVerifier).digest()));
    params.set('code_challenge_method', 'S256');
  }
  return { url: `${provider.authorizeUrl}?${params.toString()}`, state };
}

export function consumeState(state: string) {
  const row = db.prepare('SELECT * FROM oauth_states WHERE state = ?').get(state) as
    | { state: string; provider: string; code_verifier: string | null; redirect_to: string | null; link_user_id: string | null; expires_at: string }
    | undefined;
  if (!row) throw badRequest('Ungültiger oder abgelaufener Login-Vorgang.');
  db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
  if (row.expires_at < new Date().toISOString()) throw badRequest('Login-Vorgang abgelaufen, bitte erneut versuchen.');
  return row;
}

async function exchangeCode(
  provider: OAuthProviderConfig,
  code: string,
  codeVerifier: string | null,
): Promise<string> {
  const body = new URLSearchParams({
    client_id: provider.clientId,
    client_secret: provider.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: callbackUrl(provider.id),
  });
  if (codeVerifier) body.set('code_verifier', codeVerifier);

  const res = await fetch(provider.tokenUrl, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': config.transit.userAgent,
    },
    body,
  });
  if (!res.ok) {
    throw badRequest(`Token-Anfrage bei ${provider.label} fehlgeschlagen (${res.status}).`);
  }
  const data = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!data.access_token) {
    throw badRequest(`${provider.label} hat kein Zugriffstoken geliefert: ${data.error_description ?? data.error ?? 'unbekannt'}`);
  }
  return data.access_token;
}

async function apiGet<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'user-agent': config.transit.userAgent,
    },
  });
  if (!res.ok) throw badRequest(`Profilabruf fehlgeschlagen (${res.status}).`);
  return (await res.json()) as T;
}

function normalize(providerId: string, raw: Record<string, any>): NormalizedProfile {
  switch (providerId) {
    case 'github':
      return {
        providerUserId: String(raw.id),
        handle: raw.login,
        displayName: raw.name || raw.login,
        email: raw.email ?? null,
        avatarUrl: raw.avatar_url ?? null,
      };
    case 'google':
      return {
        providerUserId: String(raw.sub),
        handle: (raw.email ?? '').split('@')[0] || `google${String(raw.sub).slice(-6)}`,
        displayName: raw.name || raw.given_name || 'Google-Nutzer',
        email: raw.email ?? null,
        avatarUrl: raw.picture ?? null,
      };
    case 'discord':
      return {
        providerUserId: String(raw.id),
        handle: raw.username,
        displayName: raw.global_name || raw.username,
        email: raw.email ?? null,
        avatarUrl: raw.avatar ? `https://cdn.discordapp.com/avatars/${raw.id}/${raw.avatar}.png` : null,
      };
    case 'gitlab':
      return {
        providerUserId: String(raw.id),
        handle: raw.username,
        displayName: raw.name || raw.username,
        email: raw.email ?? raw.public_email ?? null,
        avatarUrl: raw.avatar_url ?? null,
      };
    case 'microsoft':
      return {
        providerUserId: String(raw.sub ?? raw.oid),
        handle: (raw.email ?? raw.preferred_username ?? '').split('@')[0] || 'msuser',
        displayName: raw.name || 'Microsoft-Nutzer',
        email: raw.email ?? raw.preferred_username ?? null,
        avatarUrl: raw.picture ?? null,
      };
    case 'mastodon':
      return {
        providerUserId: String(raw.id),
        handle: raw.username,
        displayName: raw.display_name || raw.username,
        email: null,
        avatarUrl: raw.avatar ?? null,
      };
    default:
      return {
        providerUserId: String(raw.id ?? raw.sub ?? newId()),
        handle: raw.login ?? raw.username ?? 'nutzer',
        displayName: raw.name ?? raw.username ?? 'Nutzer',
        email: raw.email ?? null,
        avatarUrl: raw.avatar_url ?? raw.picture ?? null,
      };
  }
}

export async function completeAuth(providerId: string, code: string, codeVerifier: string | null) {
  const provider = getProvider(providerId);
  const accessToken = await exchangeCode(provider, code, codeVerifier);
  const raw = await apiGet<Record<string, any>>(provider.userInfoUrl, accessToken);
  const profile = normalize(providerId, raw);

  // GitHub liefert die E-Mail nur über einen separaten Endpunkt
  if (!profile.email && provider.emailUrl) {
    try {
      const emails = await apiGet<{ email: string; primary: boolean; verified: boolean }[]>(
        provider.emailUrl,
        accessToken,
      );
      profile.email = emails.find((e) => e.primary && e.verified)?.email ?? emails[0]?.email ?? null;
    } catch {
      /* E-Mail ist optional */
    }
  }
  return profile;
}
