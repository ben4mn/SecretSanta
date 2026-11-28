import { Router } from 'express';
import { newId } from '../lib/crypto.js';
import { DrawError } from '../lib/draw.js';
import { zonedToUtc, utcToZoned, localDate } from '../lib/time.js';
import { ago } from '../services.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const bad = (res, error, field) => res.status(400).json({ error, field });

export function adminRoutes({ db, config, svc, requireAdmin }) {
  const r = Router();
  r.use(requireAdmin);

  // ---- people -----------------------------------------------------------------
  function statusOf(p) {
    const creds = db.prepare('SELECT id, device_label, created_at, last_used_at FROM credentials WHERE person_id = ? AND revoked_at IS NULL ORDER BY created_at').all(p.id);
    const counts = svc.countsOf(p.id);
    const ideas = counts.ideas;
    const pct = svc.completeness(p, counts);
    const invite = db.prepare('SELECT * FROM invites WHERE person_id = ? ORDER BY id DESC LIMIT 1').get(p.id);
    let text; let tone;
    if (creds.length) {
      if (pct === 100) { text = `All set, ${ideas} gift idea${ideas === 1 ? '' : 's'}`; tone = 'done'; }
      else {
        const missing = !ideas && !counts.wishlists ? 'no gift ideas yet' : !p.photo ? 'no photo yet' : !p.about ? 'nothing about them yet'
          : !p.shipping_address ? 'no shipping address yet' : !counts.wishlists ? 'no wishlist links yet' : 'a few blanks left';
        text = `Signed in, tag ${pct}% done, ${missing}`; tone = 'partway';
      }
    } else if (!invite) { text = 'Not invited yet'; tone = 'todo'; }
    else if (invite.revoked_at && !invite.used_at) { text = 'Invite replaced, send the newest link'; tone = 'todo'; }
    else if (invite.expires_at < new Date().toISOString()) { text = `Invite expired ${ago(invite.expires_at)}, send a new one`; tone = 'todo'; }
    else if (invite.opened_at) { text = `Opened their invite ${ago(invite.opened_at)}, hasn’t finished`; tone = 'partway'; }
    else { text = `Invited ${ago(invite.created_at)}, hasn’t opened`; tone = 'waiting'; }
    return { text, tone, completeness: pct, ideas, wishlists: counts.wishlists, passkeys: creds.map((c) => ({ id: c.id, device: c.device_label, addedAt: c.created_at, lastUsed: c.last_used_at })) };
  }

  const personOut = (p) => ({
    id: p.id, name: p.name, email: p.email, isAdmin: !!p.is_admin, photo: svc.photoUrl(p),
    joinedAt: p.joined_at, lastSeenAt: p.last_seen_at,
    // Admins may see the address and outside lists (never anyone's pairing).
    address: p.shipping_address || null, wishlists: svc.wishlistsOf(p.id),
    groups: db.prepare('SELECT g.id, g.name FROM memberships m JOIN groups g ON g.id = m.group_id WHERE m.person_id = ? AND g.archived_at IS NULL ORDER BY g.name').all(p.id),
    status: statusOf(p),
    invite: svc.currentInviteUrl(p.id),
  });

  r.get('/people', (req, res) => {
    const people = db.prepare('SELECT * FROM people WHERE removed_at IS NULL ORDER BY name').all();
    res.json({ people: people.map(personOut), emailEnabled: svc.notifier.emailEnabled });
  });

  r.get('/people/:id', (req, res) => {
    const p = svc.getPerson(req.params.id);
    if (!p) return res.status(404).json({ error: 'That person isn’t here.' });
    res.json({ person: personOut(p), emailEnabled: svc.notifier.emailEnabled });
  });

  r.post('/people', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const email = String(req.body?.email || '').trim().toLowerCase() || null;
    if (!name) return bad(res, 'Add a name.', 'name');
    if (email && !EMAIL_RE.test(email)) return bad(res, 'That email looks off.', 'email');
    if (email && db.prepare('SELECT 1 FROM people WHERE lower(email) = ? AND removed_at IS NULL').get(email)) return bad(res, 'Someone already has that email.', 'email');
    const id = newId();
    db.prepare('INSERT INTO people (id, name, email, webauthn_user_id, created_at) VALUES (?, ?, ?, ?, ?)').run(id, name, email, newId(16), new Date().toISOString());
    const groupIds = Array.isArray(req.body?.groupIds) ? req.body.groupIds : [];
    for (const gid of groupIds) if (svc.getGroup(gid)) db.prepare('INSERT OR IGNORE INTO memberships (group_id, person_id, added_at) VALUES (?, ?, ?)').run(gid, id, new Date().toISOString());
    const invite = svc.createInvite(id);
    svc.log('added', `${req.person.name} added ${name}`, req.person.id);
    res.status(201).json({ person: personOut(svc.getPerson(id)), invite });
  });

  r.patch('/people/:id', (req, res) => {
    const p = svc.getPerson(req.params.id);
    if (!p) return res.status(404).json({ error: 'That person isn’t here.' });
    const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 60) : p.name;
    let email = req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() || null : p.email;
    if (!name) return bad(res, 'Add a name.', 'name');
    if (email && !EMAIL_RE.test(email)) return bad(res, 'That email looks off.', 'email');
    if (email && db.prepare('SELECT 1 FROM people WHERE lower(email) = ? AND id != ? AND removed_at IS NULL').get(email, p.id)) return bad(res, 'Someone already has that email.', 'email');
    db.prepare('UPDATE people SET name = ?, email = ? WHERE id = ?').run(name, email, p.id);
    if (Array.isArray(req.body?.groupIds)) {
      const want = new Set(req.body.groupIds.filter((g) => svc.getGroup(g)));
      const have = db.prepare('SELECT group_id FROM memberships WHERE person_id = ?').all(p.id).map((m) => m.group_id);
      for (const g of have) if (!want.has(g) && !svc.getGroup(g)?.drawn_at) db.prepare('DELETE FROM memberships WHERE group_id = ? AND person_id = ?').run(g, p.id);
      for (const g of want) db.prepare('INSERT OR IGNORE INTO memberships (group_id, person_id, added_at) VALUES (?, ?, ?)').run(g, p.id, new Date().toISOString());
    }
    res.json({ person: personOut(svc.getPerson(p.id)) });
  });

  r.delete('/people/:id', (req, res) => {
    const p = svc.getPerson(req.params.id);
    if (!p) return res.status(404).json({ error: 'That person isn’t here.' });
    if (p.id === req.person.id) return bad(res, 'You can’t remove yourself.');
    db.transaction(() => {
      db.prepare('UPDATE people SET removed_at = ?, email = NULL WHERE id = ?').run(new Date().toISOString(), p.id);
      db.prepare('DELETE FROM sessions WHERE person_id = ?').run(p.id);
      db.prepare('UPDATE credentials SET revoked_at = ? WHERE person_id = ? AND revoked_at IS NULL').run(new Date().toISOString(), p.id);
      db.prepare('UPDATE invites SET revoked_at = ? WHERE person_id = ? AND revoked_at IS NULL').run(new Date().toISOString(), p.id);
      db.prepare('DELETE FROM memberships WHERE person_id = ? AND group_id IN (SELECT id FROM groups WHERE drawn_at IS NULL)').run(p.id);
      db.prepare('DELETE FROM push_subscriptions WHERE person_id = ?').run(p.id);
    })();
    svc.log('removed', `${req.person.name} removed ${p.name}`, req.person.id);
    res.json({ ok: true });
  });

  r.post('/people/:id/invite', (req, res) => {
    const p = svc.getPerson(req.params.id);
    if (!p) return res.status(404).json({ error: 'That person isn’t here.' });
    const invite = svc.createInvite(p.id);
    svc.log('invite', `New invite link made for ${p.name}`, req.person.id);
    res.json({ invite, person: personOut(svc.getPerson(p.id)) });
  });

  r.post('/people/:id/email-invite', async (req, res) => {
    const p = svc.getPerson(req.params.id);
    if (!p) return res.status(404).json({ error: 'That person isn’t here.' });
    if (!svc.notifier.emailEnabled) return bad(res, 'Email isn’t set up on the server. Share the link instead.');
    if (!p.email) return bad(res, `Add an email for ${p.name} first.`);
    const invite = svc.currentInviteUrl(p.id) || svc.createInvite(p.id);
    await svc.sendInviteEmail(p, invite.url);
    svc.log('invite', `Invite emailed to ${p.name}`, req.person.id);
    res.json({ ok: true });
  });

  r.delete('/people/:id/passkeys/:credId', (req, res) => {
    const out = db.prepare('UPDATE credentials SET revoked_at = ? WHERE id = ? AND person_id = ? AND revoked_at IS NULL').run(new Date().toISOString(), req.params.credId, req.params.id);
    if (!out.changes) return res.status(404).json({ error: 'That Face ID is already gone.' });
    const left = db.prepare('SELECT COUNT(*) n FROM credentials WHERE person_id = ? AND revoked_at IS NULL').get(req.params.id).n;
    if (!left) db.prepare('DELETE FROM sessions WHERE person_id = ?').run(req.params.id);
    res.json({ person: personOut(svc.getPerson(req.params.id)) });
  });

  // ---- groups -----------------------------------------------------------------
  function groupOut(g) {
    const members = svc.membersOf(g.id);
    const local = g.draw_at ? utcToZoned(config.tz, g.draw_at) : null;
    const unwrapped = g.drawn_at ? db.prepare('SELECT COUNT(*) n FROM pairings WHERE group_id = ? AND unwrapped_at IS NOT NULL').get(g.id).n : 0;
    return {
      id: g.id, name: g.name, budget: g.budget, year: g.year, theme: g.theme,
      exchangeDate: g.exchange_date, drawDate: local?.date || null, drawTime: local?.time || null, drawAt: g.draw_at,
      avoidLastYear: !!g.avoid_last_year, drawnAt: g.drawn_at, revealForced: !!g.reveal_forced, revealed: svc.isRevealed(g),
      milestone: svc.milestone(g), unwrapped,
      members: members.map((m) => ({ ...svc.brief(m), ready: !!db.prepare('SELECT 1 FROM credentials WHERE person_id = ? AND revoked_at IS NULL').get(m.id) })),
      exclusions: svc.exclusionsOf(g.id).map(([a, b]) => ({ a, b })),
    };
  }

  r.get('/groups', (req, res) => {
    res.json({ groups: db.prepare('SELECT * FROM groups WHERE archived_at IS NULL ORDER BY exchange_date, name').all().map(groupOut), tz: config.tz, today: localDate(config.tz) });
  });

  r.get('/groups/:id', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    res.json({ group: groupOut(g), tz: config.tz });
  });

  function groupFields(body, existing = {}) {
    const name = String(body.name ?? existing.name ?? '').trim().slice(0, 60);
    if (!name) throw Object.assign(new Error('Give the group a name.'), { status: 400 });
    const budget = body.budget === undefined ? existing.budget : body.budget === '' || body.budget === null ? null : Math.round(Number(body.budget));
    if (budget !== null && budget !== undefined && (!Number.isFinite(budget) || budget < 0 || budget > 100000)) throw Object.assign(new Error('Budget should be a number of dollars.'), { status: 400 });
    const year = Number(localDate(config.tz).slice(0, 4));
    const exchange = body.exchangeDate ?? existing.exchange_date ?? `${year}-12-25`;
    if (!DATE_RE.test(exchange)) throw Object.assign(new Error('Pick an exchange date.'), { status: 400 });
    let drawAt = existing.draw_at ?? null;
    if (body.drawDate !== undefined) {
      if (!body.drawDate) drawAt = null;
      else {
        const time = body.drawTime || '19:00';
        if (!DATE_RE.test(body.drawDate) || !TIME_RE.test(time)) throw Object.assign(new Error('Pick a draw date and time.'), { status: 400 });
        drawAt = zonedToUtc(config.tz, body.drawDate, time).toISOString();
      }
    }
    return {
      name, budget: budget ?? null, exchange_date: exchange, draw_at: drawAt,
      theme: body.theme === undefined ? existing.theme ?? null : String(body.theme || '').trim().slice(0, 300) || null,
      avoid_last_year: body.avoidLastYear === undefined ? existing.avoid_last_year ?? 0 : body.avoidLastYear ? 1 : 0,
      year: Number(exchange.slice(0, 4)),
    };
  }

  r.post('/groups', (req, res) => {
    const f = groupFields(req.body || {});
    const id = newId();
    db.prepare('INSERT INTO groups (id, name, budget, year, draw_at, exchange_date, theme, avoid_last_year, created_at) VALUES (@id, @name, @budget, @year, @draw_at, @exchange_date, @theme, @avoid_last_year, @created_at)')
      .run({ ...f, id, created_at: new Date().toISOString() });
    svc.log('group', `${req.person.name} started ${f.name}`, req.person.id);
    res.status(201).json({ group: groupOut(svc.getGroup(id)) });
  });

  r.patch('/groups/:id', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    const f = groupFields(req.body || {}, g);
    db.prepare('UPDATE groups SET name = @name, budget = @budget, year = @year, draw_at = @draw_at, exchange_date = @exchange_date, theme = @theme, avoid_last_year = @avoid_last_year WHERE id = @id').run({ ...f, id: g.id });
    res.json({ group: groupOut(svc.getGroup(g.id)) });
  });

  r.delete('/groups/:id', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    svc.archiveMatches(g.id);
    db.prepare('UPDATE groups SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), g.id);
    svc.log('group', `${req.person.name} archived ${g.name}`, req.person.id);
    res.json({ ok: true });
  });

  r.put('/groups/:id/members', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    if (g.drawn_at) return bad(res, 'Names are already drawn. Redraw first if you need to change who’s in.');
    const ids = (Array.isArray(req.body?.personIds) ? req.body.personIds : []).filter((id) => svc.getPerson(id));
    db.transaction(() => {
      db.prepare('DELETE FROM memberships WHERE group_id = ?').run(g.id);
      for (const id of ids) db.prepare('INSERT INTO memberships (group_id, person_id, added_at) VALUES (?, ?, ?)').run(g.id, id, new Date().toISOString());
      db.prepare(`DELETE FROM exclusions WHERE group_id = ? AND (a NOT IN (SELECT person_id FROM memberships WHERE group_id = ?) OR b NOT IN (SELECT person_id FROM memberships WHERE group_id = ?))`).run(g.id, g.id, g.id);
    })();
    res.json({ group: groupOut(g) });
  });

  r.put('/groups/:id/exclusions', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    const members = new Set(svc.membersOf(g.id).map((m) => m.id));
    const pairs = (Array.isArray(req.body?.pairs) ? req.body.pairs : [])
      .map((p) => [String(p.a), String(p.b)].sort())
      .filter(([a, b]) => a !== b && members.has(a) && members.has(b));
    db.transaction(() => {
      db.prepare('DELETE FROM exclusions WHERE group_id = ?').run(g.id);
      for (const [a, b] of pairs) db.prepare('INSERT OR IGNORE INTO exclusions (group_id, a, b) VALUES (?, ?, ?)').run(g.id, a, b);
    })();
    res.json({ group: groupOut(g) });
  });

  r.post('/groups/:id/draw', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    try {
      svc.runDraw(g.id, { by: req.person.id, redraw: !!req.body?.redraw });
    } catch (e) {
      if (e instanceof DrawError) return bad(res, e.message);
      throw e;
    }
    res.json({ group: groupOut(svc.getGroup(g.id)) });
  });

  r.post('/groups/:id/reveal', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    if (!g.drawn_at) return bad(res, 'Draw names before revealing the circle.');
    db.prepare('UPDATE groups SET reveal_forced = ? WHERE id = ?').run(req.body?.on ? 1 : 0, g.id);
    svc.log('reveal', `${req.person.name} ${req.body?.on ? 'revealed' : 'hid'} the circle for ${g.name}`, req.person.id);
    res.json({ group: groupOut(svc.getGroup(g.id)) });
  });

  // Break glass: shows who has whom. Needs the group name typed exactly and is logged.
  r.post('/groups/:id/pairings', (req, res) => {
    const g = svc.getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'That group isn’t here.' });
    if (!g.drawn_at) return bad(res, 'Names aren’t drawn yet.');
    if (String(req.body?.confirmName || '').trim() !== g.name) return bad(res, `Type the group name exactly (“${g.name}”) to confirm.`, 'confirmName');
    svc.log('break-glass', `${req.person.name} opened the sealed pairings for ${g.name}`, req.person.id);
    const name = (id) => svc.getPerson(id)?.name || 'Someone';
    res.json({ pairings: svc.pairingsOf(g.id).map((p) => ({ giver: name(p.giver_id), recipient: name(p.recipient_id) })) });
  });

  // ---- activity + nudges ----------------------------------------------------------
  r.get('/activity', (req, res) => {
    const rows = db.prepare('SELECT * FROM activity ORDER BY id DESC LIMIT 100').all();
    res.json({ activity: rows.map((a) => ({ id: a.id, at: a.at, ago: ago(a.at), kind: a.kind, text: a.text })) });
  });

  r.get('/nudges', (req, res) => {
    const people = db.prepare('SELECT * FROM people WHERE removed_at IS NULL ORDER BY name').all();
    const nudges = [];
    for (const p of people) {
      const first = p.name.split(' ')[0];
      const hasPasskey = !!db.prepare('SELECT 1 FROM credentials WHERE person_id = ? AND revoked_at IS NULL').get(p.id);
      const { ideas, wishlists } = svc.countsOf(p.id);
      let reason; let message;
      if (!hasPasskey) {
        const invite = svc.currentInviteUrl(p.id);
        reason = 'Hasn’t joined yet';
        message = invite
          ? `Hi ${first}! The Secret Santa elves are waiting on you. Tap this to make your gift tag (it takes a minute): ${invite.url}`
          : null;
      } else if (!ideas && !wishlists) {
        reason = 'No gift ideas or wishlists yet';
        message = `Hi ${first}! Your Secret Santa is staring at a blank list. Add a couple of gift ideas, or paste a link to your Amazon or Target wishlist, when you get a sec: ${config.origin}/me`;
      } else if (!p.photo) {
        reason = 'No photo yet';
        message = `Hi ${first}! Your gift tag is missing a face. Pop a photo on it: ${config.origin}/me`;
      } else continue;
      nudges.push({ id: p.id, name: p.name, photo: svc.photoUrl(p), reason, message, needsInvite: !message });
    }
    res.json({ nudges });
  });

  return r;
}
