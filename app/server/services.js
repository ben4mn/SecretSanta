// Domain logic shared by routes, the scheduler and the seed script.
import { newId, newToken, sha256, seal, open } from './lib/crypto.js';
import { drawNames, DrawError } from './lib/draw.js';
import { localDate, daysBetween, utcToZoned } from './lib/time.js';
import { storeOf } from './lib/wishlist.js';

export const INVITE_DAYS = 14;
export const PROFILE_FIELDS = {
  name: 60, instagram: 31, about: 400,
  size_shirt: 30, size_pants: 30, size_shoe: 30, size_ring: 30,
  fav_colours: 200, fav_snacks: 200, fav_stores: 200, please_no: 300,
  shipping_address: 400,
};
export const INSTAGRAM_RE = /^(?!.*\.\.)(?!\.)[a-zA-Z0-9._]{1,30}(?<!\.)$/;

const now = () => new Date().toISOString();

export function createServices(db, config, notifier) {
  const log = (kind, text, personId = null) =>
    db.prepare('INSERT INTO activity (at, person_id, kind, text) VALUES (?, ?, ?, ?)').run(now(), personId, kind, text);

  const getPerson = (id) => db.prepare('SELECT * FROM people WHERE id = ? AND removed_at IS NULL').get(id);
  const photoUrl = (p) => (p.photo ? `/uploads/${p.photo}` : null);
  const brief = (p) => ({ id: p.id, name: p.name, photo: photoUrl(p) });

  const ideasOf = (personId) =>
    db.prepare('SELECT * FROM ideas WHERE person_id = ? ORDER BY position, created_at').all(personId).map((i) => ({
      id: i.id, title: i.title, url: i.url, linkTitle: i.link_title, linkImage: i.link_image,
      price: i.price, note: i.note, starred: !!i.starred,
    }));

  const wishlistsOf = (personId) =>
    db.prepare('SELECT * FROM wishlist_links WHERE person_id = ? ORDER BY position, created_at').all(personId)
      .map((w) => ({ id: w.id, url: w.url, label: w.label, store: storeOf(w.url) }));

  /**
   * The "gift tag" anyone in a shared exchange may see. Deliberately has NO shipping address:
   * add that only through shipTo/addressOf, for the person themselves, their Santa or an admin.
   */
  function tagOf(p) {
    return {
      ...brief(p),
      instagram: p.instagram, about: p.about,
      sizes: { shirt: p.size_shirt, pants: p.size_pants, shoe: p.size_shoe, ring: p.size_ring },
      favourites: { colours: p.fav_colours, snacks: p.fav_snacks, stores: p.fav_stores },
      pleaseNo: p.please_no,
      ideas: ideasOf(p.id),
      wishlists: wishlistsOf(p.id),
    };
  }
  /** The person's own view of their tag (adds the private address). */
  const ownTagOf = (p) => ({ ...tagOf(p), address: p.shipping_address || null });

  const countsOf = (personId) => ({
    ideas: db.prepare('SELECT COUNT(*) n FROM ideas WHERE person_id = ?').get(personId).n,
    wishlists: db.prepare('SELECT COUNT(*) n FROM wishlist_links WHERE person_id = ?').get(personId).n,
  });

  /** 0-100. Gift ideas OR an outside wishlist covers "something to buy"; a list and an address top it up. */
  function completeness(p, counts = countsOf(p.id)) {
    const parts = [
      [!!p.photo, 15], [!!p.about, 15],
      [!!(p.size_shirt || p.size_pants || p.size_shoe || p.size_ring), 10],
      [!!(p.fav_colours || p.fav_snacks || p.fav_stores), 10],
      [counts.ideas > 0 || counts.wishlists > 0, 30],
      [counts.wishlists > 0, 10],
      [!!p.shipping_address, 10],
    ];
    return parts.reduce((s, [ok, w]) => s + (ok ? w : 0), 0);
  }

  // ---- invites -------------------------------------------------------------
  function createInvite(personId, kind = 'invite') {
    const token = newToken();
    const created = new Date();
    const expires = new Date(created.getTime() + INVITE_DAYS * 86_400_000);
    // Earlier unused links stop working when a new one is made.
    db.prepare("UPDATE invites SET revoked_at = ? WHERE person_id = ? AND used_at IS NULL AND revoked_at IS NULL").run(now(), personId);
    db.prepare('INSERT INTO invites (token_hash, token_enc, person_id, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(sha256(token), seal(config.pairingKey, token, 'invite'), personId, kind, created.toISOString(), expires.toISOString());
    return { token, url: `${config.origin}/invite/${token}`, expiresAt: expires.toISOString() };
  }

  /** Look up an invite by its raw token. Returns { invite, person, problem }. */
  function findInvite(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return { problem: 'missing' };
    const invite = db.prepare('SELECT * FROM invites WHERE token_hash = ?').get(sha256(token));
    if (!invite) return { problem: 'missing' };
    const person = getPerson(invite.person_id);
    if (!person) return { problem: 'missing' };
    if (invite.revoked_at) return { invite, person, problem: 'replaced' };
    if (invite.used_at) return { invite, person, problem: 'used' };
    if (invite.expires_at < now()) return { invite, person, problem: 'expired' };
    return { invite, person, problem: null };
  }

  function currentInviteUrl(personId) {
    const inv = db.prepare("SELECT * FROM invites WHERE person_id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1").get(personId, now());
    if (!inv) return null;
    return { url: `${config.origin}/invite/${open(config.pairingKey, inv.token_enc, 'invite')}`, expiresAt: inv.expires_at, createdAt: inv.created_at, openedAt: inv.opened_at };
  }

  // ---- groups --------------------------------------------------------------
  const getGroup = (id) => db.prepare('SELECT * FROM groups WHERE id = ? AND archived_at IS NULL').get(id);
  const membersOf = (groupId) =>
    db.prepare('SELECT p.* FROM memberships m JOIN people p ON p.id = m.person_id WHERE m.group_id = ? AND p.removed_at IS NULL ORDER BY p.name').all(groupId);
  const isMember = (groupId, personId) => !!db.prepare('SELECT 1 FROM memberships WHERE group_id = ? AND person_id = ?').get(groupId, personId);
  const exclusionsOf = (groupId) => db.prepare('SELECT a, b FROM exclusions WHERE group_id = ?').all(groupId).map((r) => [r.a, r.b]);

  const isRevealed = (g) => !!g.reveal_forced || (!!g.drawn_at && localDate(config.tz) >= g.exchange_date);

  function milestone(g) {
    const today = localDate(config.tz);
    const ex = g.exchange_date;
    const exDays = daysBetween(today, ex);
    const exWhen = ex.endsWith('-12-25') ? 'Christmas morning' : formatDay(ex);
    if (isRevealed(g)) return { kind: 'revealed', text: 'The circle is revealed' };
    if (!g.drawn_at) {
      if (g.draw_at) {
        const { date, time } = utcToZoned(config.tz, g.draw_at);
        const d = daysBetween(today, date);
        return { kind: 'draw', text: d < 0 ? 'Names drawn any minute now' : d === 0 ? `Names drawn tonight at ${formatTime(time)}` : d === 1 ? 'Names drawn tomorrow' : `Names drawn ${formatDay(date)}`, days: d };
      }
      return { kind: 'waiting', text: 'Names not drawn yet' };
    }
    if (exDays === 0) return { kind: 'exchange', text: 'Exchange is today', days: 0 };
    return { kind: 'exchange', text: `Exchange ${exWhen}`, days: exDays };
  }

  function groupSummary(g, forPersonId) {
    const members = membersOf(g.id);
    const mine = db.prepare('SELECT id, unwrapped_at FROM pairings WHERE group_id = ? AND giver_id = ?').get(g.id, forPersonId);
    return {
      id: g.id, name: g.name, budget: g.budget, theme: g.theme, exchangeDate: g.exchange_date,
      drawAt: g.draw_at, drawn: !!g.drawn_at, revealed: isRevealed(g),
      milestone: milestone(g),
      members: members.map(brief),
      myGift: mine ? { unwrapped: !!mine.unwrapped_at } : null,
    };
  }

  function groupsFor(personId) {
    return db.prepare('SELECT g.* FROM memberships m JOIN groups g ON g.id = m.group_id WHERE m.person_id = ? AND g.archived_at IS NULL ORDER BY g.exchange_date, g.name').all(personId)
      .map((g) => groupSummary(g, personId));
  }

  // ---- pairings ------------------------------------------------------------
  const aad = (groupId, giverId) => `pairing:${groupId}:${giverId}`;
  function pairingsOf(groupId) {
    return db.prepare('SELECT * FROM pairings WHERE group_id = ?').all(groupId)
      .map((p) => ({ ...p, recipient_id: open(config.pairingKey, p.recipient_enc, aad(groupId, p.giver_id)) }));
  }
  function myPairing(groupId, giverId) {
    const p = db.prepare('SELECT * FROM pairings WHERE group_id = ? AND giver_id = ?').get(groupId, giverId);
    return p ? { ...p, recipient_id: open(config.pairingKey, p.recipient_enc, aad(groupId, giverId)) } : null;
  }
  /** The pairing in which `personId` is the recipient. Never exposes the giver to callers. */
  const santaPairing = (groupId, personId) => pairingsOf(groupId).find((p) => p.recipient_id === personId) || null;

  function lastYearForbidden(g, memberIds) {
    const rows = db.prepare('SELECT * FROM past_matches WHERE group_name = ? AND year = ?').all(g.name, g.year - 1);
    const ids = new Set(memberIds);
    return rows.map((r) => [r.giver_id, open(config.pairingKey, r.recipient_enc, `past:${r.id}`)]).filter(([a, b]) => ids.has(a) && ids.has(b));
  }

  /** Run the draw for a group. Throws DrawError with a human message if impossible. */
  function runDraw(groupId, { by = null, redraw = false } = {}) {
    const g = getGroup(groupId);
    if (!g) throw new DrawError('That group no longer exists.');
    if (g.drawn_at && !redraw) throw new DrawError('Names are already drawn for this group.');
    const members = membersOf(groupId);
    const ids = members.map((m) => m.id);
    const nameOf = (id) => members.find((m) => m.id === id)?.name || 'Someone';
    const exclusions = exclusionsOf(groupId).filter(([a, b]) => ids.includes(a) && ids.includes(b));
    let note = '';
    let result;
    if (g.avoid_last_year) {
      try { result = drawNames(ids, exclusions, lastYearForbidden(g, ids), { nameOf }); }
      catch (e) { if (!(e instanceof DrawError)) throw e; note = " (couldn't avoid every match from last year)"; }
    }
    result ||= drawNames(ids, exclusions, [], { nameOf });

    const drawnAt = now();
    db.transaction(() => {
      db.prepare('DELETE FROM pairings WHERE group_id = ?').run(groupId);
      const ins = db.prepare('INSERT INTO pairings (id, group_id, giver_id, recipient_enc, year, created_at) VALUES (?, ?, ?, ?, ?, ?)');
      for (const [giver, recipient] of result) ins.run(newId(), groupId, giver, seal(config.pairingKey, recipient, aad(groupId, giver)), g.year, drawnAt);
      db.prepare('UPDATE groups SET drawn_at = ?, reveal_forced = 0 WHERE id = ?').run(drawnAt, groupId);
    })();
    log('draw', `${redraw ? 'Names redrawn' : 'Names drawn'} for ${g.name}${note}`, by);
    for (const id of ids) {
      notifier.pushOnce(`drawn:${groupId}:${id}:${drawnAt}`, id, {
        title: `${g.name}: names are drawn`, body: 'Come unwrap yours.', url: `/gift/${groupId}`,
      }).catch(() => {});
    }
    return { drawnAt, note };
  }

  /** Copy this year's pairings into past_matches so next year can avoid them. Idempotent per group+year. */
  function archiveMatches(groupId) {
    const g = getGroup(groupId);
    if (!g || !g.drawn_at) return;
    db.transaction(() => {
      db.prepare('DELETE FROM past_matches WHERE group_name = ? AND year = ?').run(g.name, g.year);
      for (const p of pairingsOf(groupId)) {
        const r = db.prepare("INSERT INTO past_matches (group_name, year, giver_id, recipient_enc) VALUES (?, ?, ?, '')").run(g.name, g.year, p.giver_id);
        db.prepare('UPDATE past_matches SET recipient_enc = ? WHERE id = ?').run(seal(config.pairingKey, p.recipient_id, `past:${r.lastInsertRowid}`), r.lastInsertRowid);
      }
    })();
  }

  // ---- messages ------------------------------------------------------------
  const threadOf = (pairingId) =>
    db.prepare('SELECT id, from_role, body, created_at FROM messages WHERE pairing_id = ? ORDER BY id').all(pairingId)
      .map((m) => ({ id: m.id, from: m.from_role, body: m.body, at: m.created_at }));

  async function sendInviteEmail(person, url) {
    const first = person.name.split(' ')[0];
    const text = `Hi ${first}!\n\nHere's your link for Foreman Secret Santa:\n${url}\n\nOpen it on your phone and tap "Use Face ID". It works once and lasts ${INVITE_DAYS} days.\n\nMerry Christmas!`;
    const html = `<div style="font-family:Georgia,serif;font-size:17px;color:#2b2118;line-height:1.5"><p>Hi ${escapeHtml(first)}!</p><p>Here's your link for Foreman Secret Santa. Open it on your phone and tap <b>Use Face ID</b>.</p><p><a href="${escapeHtml(url)}" style="display:inline-block;background:#9e2a2b;color:#fff8ec;padding:12px 20px;border-radius:999px;text-decoration:none">Open my gift tag</a></p><p style="color:#6b5a48;font-size:14px">It works once and lasts ${INVITE_DAYS} days.</p></div>`;
    await notifier.email(person.email, 'Your Secret Santa link', text, html);
  }

  return {
    notifier, sendInviteEmail,
    log, getPerson, brief, tagOf, ownTagOf, ideasOf, wishlistsOf, countsOf, completeness, photoUrl,
    createInvite, findInvite, currentInviteUrl,
    getGroup, membersOf, isMember, exclusionsOf, isRevealed, groupSummary, groupsFor, milestone,
    pairingsOf, myPairing, santaPairing, runDraw, archiveMatches, threadOf,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDay(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}
export function formatTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

export function ago(iso, at = Date.now()) {
  const s = Math.max(0, (at - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'just now';
  const m = s / 60; if (m < 60) return `${Math.round(m)} minutes ago`;
  const h = m / 60; if (h < 24) return `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'} ago`;
  const d = h / 24; if (d < 2) return 'yesterday';
  if (d < 30) return `${Math.round(d)} days ago`;
  return `on ${new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
