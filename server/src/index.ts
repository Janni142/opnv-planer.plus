import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { cleanupExpired, db, migrate } from './db/index.js';
import { attachUser } from './auth/session.js';
import { authRouter } from './auth/routes.js';
import { errorHandler } from './lib/http.js';
import { rateLimit } from './lib/rateLimit.js';
import { communityRouter } from './routes/community.js';
import { linksRouter } from './routes/links.js';
import { meRouter } from './routes/me.js';
import { postsRouter } from './routes/posts.js';
import { reportsRouter } from './routes/reports.js';
import { toolsRouter } from './routes/tools.js';
import { transitRouter } from './routes/transit.js';

migrate();
cleanupExpired();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());
app.use(attachUser);

// Sicherheitsheader ohne zusätzliche Abhängigkeit
app.use((_req, res, next) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  res.setHeader('permissions-policy', 'geolocation=(self)');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    version: '1.0.0',
    env: config.env,
    time: new Date().toISOString(),
    transitProvider: config.transit.provider,
  });
});

app.use('/auth', rateLimit(60, 60_000, 'auth'), authRouter);

app.use('/api', rateLimit());
app.use('/api/transit', transitRouter);
app.use('/api/links', linksRouter);
app.use('/api/posts', postsRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/community', communityRouter);
app.use('/api/tools', toolsRouter);
app.use('/api/me', meRouter);

// Statische Auslieferung des gebauten Frontends (Single-Page-App)
if (fs.existsSync(config.webDist)) {
  app.use(
    express.static(config.webDist, {
      maxAge: '1h',
      setHeaders(res, filePath) {
        if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
          res.setHeader('cache-control', 'no-cache');
        } else if (/\.(js|css|woff2?|png|svg)$/.test(filePath)) {
          res.setHeader('cache-control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/auth')) return next();
    res.sendFile(path.join(config.webDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.type('html').send(
      `<h1>ÖPNV Hub API</h1><p>Das Frontend ist noch nicht gebaut. <code>npm run build</code> ausführen
       oder im Entwicklungsmodus <code>npm run dev</code> nutzen (Vite auf Port 5173).</p>`,
    );
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Endpunkt nicht gefunden', code: 'not_found' });
});
app.use(errorHandler);

const interval = setInterval(cleanupExpired, 5 * 60_000);
interval.unref?.();

const server = app.listen(config.port, config.host, () => {
  const links = db.prepare('SELECT COUNT(*) c FROM line_links').get() as { c: number };
  console.log(`ÖPNV Hub läuft auf http://localhost:${config.port} (${config.env})`);
  console.log(`  Fahrplan-Anbieter: ${config.transit.provider}`);
  console.log(`  Durchbindungen in der Datenbank: ${links.c}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}

export { app };
