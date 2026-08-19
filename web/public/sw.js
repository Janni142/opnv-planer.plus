/*
 * Service Worker des ÖPNV Hub.
 *
 * Strategie:
 *  - App-Shell (HTML/JS/CSS): stale-while-revalidate, damit die App auch
 *    offline startet.
 *  - Fahrplan-Anfragen: network-first mit kurzem Cache, damit man die
 *    zuletzt gesehenen Abfahrten auch im Funkloch noch lesen kann.
 *  - Schreibende Anfragen: nie cachen.
 */
const VERSION = 'v1';
const SHELL_CACHE = `oepnv-shell-${VERSION}`;
const DATA_CACHE = `oepnv-data-${VERSION}`;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('oepnv-') && ![SHELL_CACHE, DATA_CACHE].includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const CACHEABLE_API = [
  '/api/transit/journeys',
  '/api/transit/places',
  '/api/transit/stops',
  '/api/links',
  '/api/posts',
  '/api/reports',
  '/api/community',
  '/api/tools',
];

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation: App-Shell ausliefern (SPA)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html').then((r) => r ?? caches.match('/'))),
    );
    return;
  }

  // API: network-first, Fallback auf zuletzt gespeicherte Antwort
  if (url.pathname.startsWith('/api/')) {
    if (!CACHEABLE_API.some((p) => url.pathname.startsWith(p))) return;
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) {
            const body = await cached.json().catch(() => ({}));
            return new Response(JSON.stringify({ ...body, __offline: true }), {
              headers: { 'content-type': 'application/json', 'x-from-cache': '1' },
            });
          }
          return new Response(
            JSON.stringify({ error: 'Offline – keine gespeicherten Daten für diese Anfrage.', code: 'offline' }),
            { status: 503, headers: { 'content-type': 'application/json' } },
          );
        }),
    );
    return;
  }

  // Statische Dateien: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});
