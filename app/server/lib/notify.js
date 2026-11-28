import webpush from 'web-push';
import nodemailer from 'nodemailer';
import { getSetting, setSetting } from '../db.js';

/** Web Push + optional email. Every send is best-effort: failures are logged, never thrown. */
export function createNotifier(db, config, log = console) {
  let vapid = config.vapid;
  if (!vapid) {
    // No keys in env: generate once and keep them in the db so subscriptions stay valid.
    const stored = getSetting(db, 'vapid');
    if (stored) vapid = JSON.parse(stored);
    else {
      const keys = webpush.generateVAPIDKeys();
      vapid = { ...keys, subject: 'mailto:ben4mn@gmail.com' };
      setSetting(db, 'vapid', JSON.stringify(vapid));
    }
  }
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const mailer = config.smtp
    ? nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465, auth: { user: config.smtp.user, pass: config.smtp.pass } })
    : null;

  const sent = [];

  async function push(personId, payload) {
    const subs = db.prepare('SELECT endpoint, keys FROM push_subscriptions WHERE person_id = ?').all(personId);
    sent.push({ personId, payload });
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(s.endpoint);
        else log.warn?.('push failed', err.statusCode || err.message);
      }
    }));
  }

  /** Send a push at most once per `key` (for reminders and draw notices). */
  async function pushOnce(key, personId, payload) {
    const r = db.prepare('INSERT OR IGNORE INTO sent_notices (key, at) VALUES (?, ?)').run(key, new Date().toISOString());
    if (r.changes) await push(personId, payload);
  }

  async function email(to, subject, text, html) {
    if (!mailer) throw new Error('Email is not set up on this server.');
    await mailer.sendMail({ from: config.smtp.from, to, subject, text, html });
  }

  return { publicKey: vapid.publicKey, push, pushOnce, email, emailEnabled: !!mailer, sent };
}
