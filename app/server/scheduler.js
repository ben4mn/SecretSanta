import { localDate, daysBetween } from './lib/time.js';

/**
 * Runs scheduled draws when their time arrives, and sends exchange reminders 7 days and
 * 1 day before. Every notice is de-duplicated in sent_notices, so restarts are safe.
 */
export function createScheduler({ db, config, svc, notifier, log = console }) {
  async function tick(at = new Date()) {
    const nowIso = at.toISOString();
    const due = db.prepare('SELECT id, name FROM groups WHERE archived_at IS NULL AND drawn_at IS NULL AND draw_at IS NOT NULL AND draw_at <= ?').all(nowIso);
    for (const g of due) {
      try { svc.runDraw(g.id); }
      catch (e) {
        // Don't retry every 30s forever: log once, clear the schedule, let the admin fix it.
        svc.log('draw-failed', `Scheduled draw for ${g.name} couldn't run: ${e.message}`);
        db.prepare('UPDATE groups SET draw_at = NULL WHERE id = ?').run(g.id);
        log.warn?.('scheduled draw failed', g.name, e.message);
      }
    }

    const today = localDate(config.tz, at);
    const drawn = db.prepare('SELECT * FROM groups WHERE archived_at IS NULL AND drawn_at IS NOT NULL').all();
    for (const g of drawn) {
      const days = daysBetween(today, g.exchange_date);
      if (days !== 7 && days !== 1) continue;
      for (const m of svc.membersOf(g.id)) {
        const body = days === 7 ? `One week until ${g.name}. Got your gift yet?` : `${g.name} is tomorrow. Wrap it up!`;
        await notifier.pushOnce(`remind:${g.id}:${g.year}:${days}:${m.id}`, m.id, { title: days === 7 ? 'One week to go' : 'Tomorrow’s the day', body, url: `/gift/${g.id}` }).catch(() => {});
      }
    }
  }

  let timer = null;
  return {
    tick,
    start() {
      if (timer) return;
      timer = setInterval(() => tick().catch((e) => log.error?.('scheduler', e)), config.schedulerIntervalMs);
      timer.unref?.();
      tick().catch((e) => log.error?.('scheduler', e));
    },
    stop() { clearInterval(timer); timer = null; },
  };
}
