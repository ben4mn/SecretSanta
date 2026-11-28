// Seeds the two 2025 exchanges for 2026. Idempotent: run it as often as you like.
// People are matched by email (case-insensitive), then Ben by name among admins, so it never duplicates.
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { newId } from './lib/crypto.js';
import { localDate } from './lib/time.js';

const PEOPLE = [
  { key: 'ben', name: 'Ben', email: 'ben4mn@gmail.com', admin: true },
  { key: 'marissa', name: 'Marissa', email: 'm.lentz22@gmail.com' },
  { key: 'eryn', name: 'Eryn', email: 'eryn.foreman@gmail.com' },
  { key: 'dad', name: 'Bruce', email: 'the4man5@gmail.com' },
  { key: 'mom', name: 'Alora', email: 'alora4man@gmail.com' },
  { key: 'luke', name: 'Luke', email: 'luke4mn@gmail.com' },
  { key: 'tat', name: 'Tat', email: 'tat.gannon@gmail.com' },
  { key: 'gabe', name: 'Gabe', email: 'gabeschuler@gmail.com' },
  { key: 'nick', name: 'Nick', email: 'fleming_nick15@yahoo.com' },
  { key: 'storm', name: 'Storm', email: 'stormwilliams@gmail.com' },
];

// Ben uses ben4mn@icloud.com with The Boys; it's the same person, so one account sits in both groups.
const GROUPS = [
  { name: 'The Foreman Exchange', budget: 100, members: ['ben', 'marissa', 'eryn', 'dad', 'mom', 'luke', 'tat'] },
  { name: 'The Boys', budget: 50, members: ['ben', 'gabe', 'nick', 'storm'] },
];

export function seed(db, { tz = 'America/Chicago', log = console.log } = {}) {
  const now = new Date().toISOString();
  const year = Number(localDate(tz).slice(0, 4));
  const ids = {};
  db.transaction(() => {
    for (const p of PEOPLE) {
      let row = db.prepare('SELECT id FROM people WHERE lower(email) = lower(?) AND removed_at IS NULL').get(p.email);
      if (!row && p.admin) row = db.prepare("SELECT id FROM people WHERE is_admin = 1 AND lower(name) = lower(?) AND removed_at IS NULL").get(p.name);
      if (row) {
        if (p.admin) db.prepare('UPDATE people SET is_admin = 1, email = COALESCE(email, ?) WHERE id = ?').run(p.email, row.id);
        ids[p.key] = row.id;
        continue;
      }
      const id = newId();
      db.prepare('INSERT INTO people (id, name, email, is_admin, webauthn_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, p.name, p.email, p.admin ? 1 : 0, newId(16), now);
      ids[p.key] = id;
      log(`  added ${p.name}`);
    }
    for (const g of GROUPS) {
      let row = db.prepare('SELECT id FROM groups WHERE name = ? AND year = ? AND archived_at IS NULL').get(g.name, year);
      if (!row) {
        const id = newId();
        db.prepare('INSERT INTO groups (id, name, budget, year, exchange_date, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, g.name, g.budget, year, `${year}-12-25`, now);
        row = { id };
        log(`  added group ${g.name}`);
      }
      for (const m of g.members) db.prepare('INSERT OR IGNORE INTO memberships (group_id, person_id, added_at) VALUES (?, ?, ?)').run(row.id, ids[m], now);
    }
  })();
  return ids;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  console.log(`Seeding ${config.dbPath}`);
  seed(db, { tz: config.tz });
  console.log('Done.');
  db.close();
}
