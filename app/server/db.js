import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

// Each migration runs once, in order, inside a transaction. Never edit a shipped one; append.
const MIGRATIONS = [
  `
  CREATE TABLE people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    is_admin INTEGER NOT NULL DEFAULT 0,
    webauthn_user_id TEXT NOT NULL UNIQUE,
    photo TEXT,
    instagram TEXT,
    about TEXT,
    size_shirt TEXT, size_pants TEXT, size_shoe TEXT, size_ring TEXT,
    fav_colours TEXT, fav_snacks TEXT, fav_stores TEXT,
    please_no TEXT,
    created_at TEXT NOT NULL,
    joined_at TEXT,
    last_seen_at TEXT,
    removed_at TEXT
  );
  CREATE UNIQUE INDEX people_email ON people(lower(email)) WHERE email IS NOT NULL AND removed_at IS NULL;

  CREATE TABLE credentials (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    device_label TEXT,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    revoked_at TEXT
  );

  CREATE TABLE invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    token_enc TEXT NOT NULL,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'invite',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    opened_at TEXT,
    used_at TEXT,
    revoked_at TEXT
  );

  CREATE TABLE sessions (
    id_hash TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    budget INTEGER,
    year INTEGER NOT NULL,
    draw_at TEXT,
    exchange_date TEXT NOT NULL,
    theme TEXT,
    avoid_last_year INTEGER NOT NULL DEFAULT 0,
    drawn_at TEXT,
    reveal_forced INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    archived_at TEXT
  );

  CREATE TABLE memberships (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL,
    PRIMARY KEY (group_id, person_id)
  );

  CREATE TABLE exclusions (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    a TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    b TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, a, b)
  );

  -- Who gives to whom. The recipient is AES-GCM encrypted with the server key so the
  -- database (and the admin UI) never shows pairings in plain text.
  CREATE TABLE pairings (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    giver_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    recipient_enc TEXT NOT NULL,
    year INTEGER NOT NULL,
    unwrapped_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (group_id, giver_id)
  );

  -- Past matches kept for "avoid last year's match". Same encryption.
  CREATE TABLE past_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name TEXT NOT NULL,
    year INTEGER NOT NULL,
    giver_id TEXT NOT NULL,
    recipient_enc TEXT NOT NULL
  );

  CREATE TABLE ideas (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT,
    link_title TEXT,
    link_image TEXT,
    price TEXT,
    note TEXT,
    starred INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- Private to the giver: "I've got this one".
  CREATE TABLE bought (
    idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    giver_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    PRIMARY KEY (idea_id, giver_id)
  );

  CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pairing_id TEXT NOT NULL REFERENCES pairings(id) ON DELETE CASCADE,
    from_role TEXT NOT NULL CHECK (from_role IN ('santa','recipient')),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT
  );

  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    keys TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE sent_notices (
    key TEXT PRIMARY KEY,
    at TEXT NOT NULL
  );

  CREATE TABLE activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    person_id TEXT,
    kind TEXT NOT NULL,
    text TEXT NOT NULL
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 2: shipping address (seen by the person, their Santa and admins) and outside wishlist links.
  `
  ALTER TABLE people ADD COLUMN shipping_address TEXT;

  CREATE TABLE wishlist_links (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    label TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX wishlist_links_person ON wishlist_links(person_id, position);
  `,
];

export function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  MIGRATIONS.forEach((sql, i) => {
    const version = i + 1;
    if (done.has(version)) return;
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(version, new Date().toISOString());
    })();
  });
}

export function getSetting(db, key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}
