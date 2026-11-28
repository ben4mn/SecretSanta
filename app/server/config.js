import path from 'node:path';
import crypto from 'node:crypto';

/**
 * All configuration comes from the environment. `loadConfig(overrides)` lets tests
 * build an isolated config without touching process.env.
 */
export function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const production = env.NODE_ENV === 'production';
  const dataDir = path.resolve(env.DATA_DIR || (production ? '/data' : 'data'));
  const origin = (env.ORIGIN || (production ? 'https://4manss.com' : 'http://localhost:3000')).replace(/\/$/, '');

  const config = {
    production,
    port: Number(env.PORT || 3000),
    origin,
    rpID: env.RP_ID || new URL(origin).hostname,
    rpName: env.RP_NAME || 'Foreman Secret Santa',
    tz: env.TZ || 'America/Chicago',
    dataDir,
    dbPath: env.DB_PATH ? path.resolve(env.DB_PATH) : path.join(dataDir, 'santa.db'),
    uploadsDir: env.UPLOADS_DIR ? path.resolve(env.UPLOADS_DIR) : path.join(dataDir, 'uploads'),
    // 32-byte key (hex or base64) used to encrypt pairings at rest.
    pairingKey: env.PAIRING_KEY || '',
    adminBootstrapToken: env.ADMIN_BOOTSTRAP_TOKEN || '',
    smtp: env.SMTP_USER && env.SMTP_PASS
      ? { host: env.SMTP_HOST || 'smtp.gmail.com', port: Number(env.SMTP_PORT || 465), user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM || `Foreman Secret Santa <${env.SMTP_USER}>` }
      : null,
    vapid: env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || 'mailto:ben4mn@gmail.com' }
      : null,
    devVirtualAuthenticator: env.DEV_VIRTUAL_AUTHENTICATOR === '1' || env.DEV_VIRTUAL_AUTHENTICATOR === 'true',
    trustProxy: env.TRUST_PROXY ?? (production ? '1' : ''),
    schedulerIntervalMs: Number(env.SCHEDULER_INTERVAL_MS || 30_000),
    disableScheduler: env.DISABLE_SCHEDULER === '1',
    clientDir: path.resolve(env.CLIENT_DIR || 'dist'),
    unfurlAllowPrivate: env.UNFURL_ALLOW_PRIVATE === '1' && !production,
  };

  if (config.production && config.devVirtualAuthenticator) {
    throw new Error('DEV_VIRTUAL_AUTHENTICATOR must never be enabled when NODE_ENV=production. Refusing to start.');
  }
  if (!config.pairingKey) {
    if (config.production) throw new Error('PAIRING_KEY is required in production (openssl rand -hex 32).');
    // Dev convenience only: a key derived from the db path, so dev pairings survive restarts.
    config.pairingKey = crypto.createHash('sha256').update('dev-only-pairing-key:' + config.dbPath).digest('hex');
  }
  return config;
}
