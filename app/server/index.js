import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createScheduler } from './scheduler.js';

let config;
try {
  config = loadConfig();
} catch (e) {
  console.error(`\n  ${e.message}\n`);
  process.exit(1);
}

const { app, db, svc, notifier } = createApp(config);
const scheduler = createScheduler({ db, config, svc, notifier });
if (!config.disableScheduler) scheduler.start();

const server = app.listen(config.port, () => {
  console.log(`Foreman Secret Santa on :${config.port} (${config.origin}, rpID ${config.rpID}, TZ ${config.tz})`);
  if (config.devVirtualAuthenticator) console.log('  DEV virtual authenticator is ON (never use in production)');
  if (config.adminBootstrapToken) console.log(`  Admin setup link: ${config.origin}/setup/<ADMIN_BOOTSTRAP_TOKEN>`);
});

const shutdown = () => {
  scheduler.stop();
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
