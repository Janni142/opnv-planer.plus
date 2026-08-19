import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(here, '..');
export const repoRoot = path.resolve(rootDir, '..');

/** Minimalistischer .env-Loader (keine externe Abhängigkeit nötig). */
function loadDotEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv(path.join(repoRoot, '.env'));
loadDotEnv(path.join(rootDir, '.env'));

const env = process.env;
const bool = (v: string | undefined, fallback = false) =>
  v === undefined ? fallback : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());

export interface OAuthProviderConfig {
  id: string;
  label: string;
  color: string;
  icon: string;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  emailUrl?: string;
  scope: string;
  usePkce: boolean;
  extraAuthParams?: Record<string, string>;
}

/**
 * Login-Provider. Ein Provider wird nur aktiv, wenn Client-ID und Secret
 * gesetzt sind – so läuft die App auch ohne jegliche Konfiguration.
 */
const providerCatalog: Omit<OAuthProviderConfig, 'clientId' | 'clientSecret'>[] = [
  {
    id: 'github',
    label: 'GitHub',
    color: '#24292f',
    icon: 'github',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    userInfoUrl: 'https://api.github.com/user',
    emailUrl: 'https://api.github.com/user/emails',
    scope: 'read:user user:email',
    usePkce: false,
  },
  {
    id: 'google',
    label: 'Google',
    color: '#ea4335',
    icon: 'google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userInfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile',
    usePkce: true,
    extraAuthParams: { access_type: 'online', prompt: 'select_account' },
  },
  {
    id: 'discord',
    label: 'Discord',
    color: '#5865f2',
    icon: 'discord',
    authorizeUrl: 'https://discord.com/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    userInfoUrl: 'https://discord.com/api/users/@me',
    scope: 'identify email',
    usePkce: true,
  },
  {
    id: 'gitlab',
    label: 'GitLab',
    color: '#fc6d26',
    icon: 'gitlab',
    authorizeUrl: 'https://gitlab.com/oauth/authorize',
    tokenUrl: 'https://gitlab.com/oauth/token',
    userInfoUrl: 'https://gitlab.com/api/v4/user',
    scope: 'read_user',
    usePkce: true,
  },
  {
    id: 'microsoft',
    label: 'Microsoft',
    color: '#0078d4',
    icon: 'microsoft',
    authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    userInfoUrl: 'https://graph.microsoft.com/oidc/userinfo',
    scope: 'openid email profile',
    usePkce: true,
  },
  {
    id: 'mastodon',
    label: 'Mastodon',
    color: '#6364ff',
    icon: 'mastodon',
    authorizeUrl: `${env.MASTODON_INSTANCE || 'https://mastodon.social'}/oauth/authorize`,
    tokenUrl: `${env.MASTODON_INSTANCE || 'https://mastodon.social'}/oauth/token`,
    userInfoUrl: `${env.MASTODON_INSTANCE || 'https://mastodon.social'}/api/v1/accounts/verify_credentials`,
    scope: 'read:accounts',
    usePkce: false,
  },
];

export const oauthProviders: OAuthProviderConfig[] = providerCatalog
  .map((p) => ({
    ...p,
    clientId: env[`${p.id.toUpperCase()}_CLIENT_ID`] ?? '',
    clientSecret: env[`${p.id.toUpperCase()}_CLIENT_SECRET`] ?? '',
  }))
  .filter((p) => p.clientId && p.clientSecret);

const dataDir = env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(repoRoot, 'data');
fs.mkdirSync(dataDir, { recursive: true });

/**
 * Zeitzone des Verkehrsnetzes. Fahrplanzeiten und die Gültigkeitsfenster von
 * Durchbindungen ("gilt ab 20:00 Uhr") sind immer Ortszeit – deshalb darf hier
 * nicht die Serverzeit entscheiden. Wenn TZ nicht gesetzt ist, übernehmen wir
 * die konfigurierte Zeitzone auch für den Prozess, damit Datums-Rechnungen
 * ohne explizite Zeitzone dasselbe Ergebnis liefern.
 */
const timezone = env.APP_TIMEZONE ?? env.TZ ?? 'Europe/Berlin';
if (!env.TZ) process.env.TZ = timezone;

export const config = {
  env: env.NODE_ENV ?? 'development',
  timezone,
  isProd: env.NODE_ENV === 'production',
  port: Number(env.PORT ?? 4000),
  host: env.HOST ?? '0.0.0.0',
  publicUrl: (env.PUBLIC_URL ?? `http://localhost:${env.PORT ?? 4000}`).replace(/\/$/, ''),
  dataDir,
  dbFile: env.DB_FILE ? path.resolve(env.DB_FILE) : path.join(dataDir, 'oepnv-hub.sqlite'),
  sessionSecret: env.SESSION_SECRET ?? crypto.randomBytes(32).toString('hex'),
  sessionTtlDays: Number(env.SESSION_TTL_DAYS ?? 30),
  webDist: path.join(repoRoot, 'web', 'dist'),

  /** Erlaubt Login per E-Mail/Passwort. */
  allowLocalAuth: bool(env.ALLOW_LOCAL_AUTH, true),
  /** Ein-Klick-Demo-Login (nur für Entwicklung/Showcase). */
  allowDemoAuth: bool(env.ALLOW_DEMO_AUTH, env.NODE_ENV !== 'production'),

  transit: {
    /** motis | hafas | auto | demo */
    provider: (env.TRANSIT_PROVIDER ?? 'auto') as 'motis' | 'hafas' | 'auto' | 'demo',
    /** MOTIS/Transitous – weltweite, freie GTFS-Instanz der Transitous-Community. */
    motisBaseUrl: (env.MOTIS_BASE_URL ?? 'https://api.transitous.org').replace(/\/$/, ''),
    /** HAFAS-REST (transport.rest) – Deutsche Bahn / Verbünde. */
    hafasBaseUrl: (env.HAFAS_BASE_URL ?? 'https://v6.db.transport.rest').replace(/\/$/, ''),
    /** Geocoder für Adressen (Photon/Komoot, OSM-basiert). */
    geocoderUrl: (env.GEOCODER_URL ?? 'https://photon.komoot.io').replace(/\/$/, ''),
    userAgent:
      env.TRANSIT_USER_AGENT ??
      'oepnv-hub/1.0 (+https://github.com/Janni142/opnv-planer.plus)',
    timeoutMs: Number(env.TRANSIT_TIMEOUT_MS ?? 12_000),
    cacheTtlSeconds: Number(env.TRANSIT_CACHE_TTL ?? 45),
    /** Bei Netzwerkfehlern auf den mitgelieferten Demo-Datensatz zurückfallen. */
    fallbackToDemo: bool(env.TRANSIT_FALLBACK_DEMO, true),
  },

  community: {
    /** Ab so vielen Netto-Bestätigungen gilt eine Durchbindung als verifiziert. */
    verifyThreshold: Number(env.LINK_VERIFY_THRESHOLD ?? 3),
    /** Ab so vielen Netto-Widersprüchen gilt sie als umstritten. */
    disputeThreshold: Number(env.LINK_DISPUTE_THRESHOLD ?? 2),
    /** Nach so vielen Tagen ohne Bestätigung gilt sie als veraltet. */
    staleDays: Number(env.LINK_STALE_DAYS ?? 240),
    reportTtlMinutes: Number(env.REPORT_TTL_MINUTES ?? 120),
  },

  rateLimit: {
    windowMs: Number(env.RATE_WINDOW_MS ?? 60_000),
    max: Number(env.RATE_MAX ?? 300),
    writeMax: Number(env.RATE_WRITE_MAX ?? 40),
  },
} as const;

export function providerPublicList() {
  return oauthProviders.map((p) => ({ id: p.id, label: p.label, color: p.color, icon: p.icon }));
}
