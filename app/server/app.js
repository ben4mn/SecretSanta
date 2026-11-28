import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { openDb } from './db.js';
import { sha256 } from './lib/crypto.js';
import { createNotifier } from './lib/notify.js';
import { createServices } from './services.js';
import { authRoutes, SESSION_COOKIE } from './routes/auth.js';
import { meRoutes } from './routes/me.js';
import { giftRoutes } from './routes/gift.js';
import { adminRoutes } from './routes/admin.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore bad cookie */ }
  }
  return out;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

export function createApp(config, { db = openDb(config.dbPath), log = console } = {}) {
  const notifier = createNotifier(db, config, log);
  const svc = createServices(db, config, notifier);
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

  // www -> apex
  app.use((req, res, next) => {
    const host = req.hostname || '';
    if (host.startsWith('www.')) return res.redirect(301, `${config.origin}${req.originalUrl}`);
    next();
  });

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)',
      'Cross-Origin-Opener-Policy': 'same-origin',
    });
    if (config.production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  app.use((req, res, next) => { req.cookies = parseCookies(req.headers.cookie); next(); });
  app.use(express.json({ limit: '64kb' }));

  // CSRF: every mutation must come from our own origin (SameSite=Lax cookies do the rest).
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin') || (req.get('referer') ? new URL(req.get('referer')).origin : null);
    if (origin !== config.origin) return res.status(403).json({ error: 'Request blocked: wrong origin.' });
    next();
  });

  // Session lookup.
  const touch = db.prepare('UPDATE people SET last_seen_at = ? WHERE id = ?');
  app.use((req, res, next) => {
    const sid = req.cookies[SESSION_COOKIE];
    if (!sid) return next();
    const row = db.prepare(`SELECT p.* FROM sessions s JOIN people p ON p.id = s.person_id
      WHERE s.id_hash = ? AND s.expires_at > ? AND p.removed_at IS NULL`).get(sha256(sid), new Date().toISOString());
    if (row) {
      req.person = row;
      if (!row.last_seen_at || Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60_000) touch.run(new Date().toISOString(), row.id);
    }
    next();
  });

  const requireUser = (req, res, next) => (req.person ? next() : res.status(401).json({ error: 'Please sign in.' }));
  const requireAdmin = (req, res, next) => {
    if (!req.person) return res.status(401).json({ error: 'Please sign in.' });
    if (!req.person.is_admin) return res.status(403).json({ error: 'That’s for the head elf only.' });
    next();
  };

  const limiter = (windowMs, limit) => rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Slow down a little, then try again.' } });
  const limiters = {
    auth: limiter(10 * 60_000, config.production ? 40 : 400),
    invite: limiter(10 * 60_000, config.production ? 60 : 600),
    unfurl: limiter(60_000, 20),
    upload: limiter(10 * 60_000, 20),
    write: limiter(60_000, 60),
  };

  const ctx = { db, config, svc, limiters, requireUser, requireAdmin };

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/config', (req, res) => res.json({
    emailEnabled: notifier.emailEnabled,
    devVirtualAuthenticator: config.devVirtualAuthenticator,
    signedIn: !!req.person,
  }));
  app.use('/api', authRoutes(ctx));
  app.use('/api', meRoutes(ctx));
  app.use('/api', giftRoutes(ctx));
  app.use('/api/admin', adminRoutes(ctx));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // Photos are family-only: signed-in people only.
  app.get('/uploads/:name', requireUser, (req, res) => {
    if (!/^[\w-]+\.webp$/.test(req.params.name)) return res.status(404).end();
    res.sendFile(path.join(config.uploadsDir, req.params.name), { headers: { 'Cache-Control': 'private, max-age=31536000, immutable' } }, (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });

  // Dev-only software passkey so flows can be exercised without real Face ID. Never in production.
  if (config.devVirtualAuthenticator && !config.production) {
    app.get('/dev/soft-authenticator.js', (req, res) => {
      res.type('application/javascript').sendFile(path.join(here, '..', 'shared', 'soft-authenticator.js'));
    });
  }

  // The built client.
  if (fs.existsSync(config.clientDir)) {
    app.use(express.static(config.clientDir, {
      index: false,
      setHeaders(res, file) {
        if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
        else res.set('Cache-Control', 'no-cache');
      },
    }));
    app.get(/^\/(?!api\/|uploads\/|dev\/).*/, (req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(config.clientDir, 'index.html'));
    });
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'That photo is over 8 MB. Try a smaller one.' });
    const status = err.status || err.statusCode || 500;
    if (status >= 500) log.error?.(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on our end. Try again in a moment.' : err.message });
  });

  return { app, db, svc, notifier };
}
