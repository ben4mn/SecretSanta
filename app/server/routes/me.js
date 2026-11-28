import { Router } from 'express';
import multer from 'multer';
import { newId } from '../lib/crypto.js';
import { saveProfilePhoto, deletePhoto, MAX_UPLOAD_BYTES } from '../lib/images.js';
import { unfurl, normaliseUrl } from '../lib/unfurl.js';
import { sleepsToChristmas } from '../lib/time.js';
import { PROFILE_FIELDS, INSTAGRAM_RE } from '../services.js';
import { parseWishlists } from '../lib/wishlist.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 } });
const clean = (v, max) => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  return s ? s.slice(0, max) : null;
};

export function meRoutes({ db, config, svc, limiters, requireUser }) {
  const r = Router();
  r.use(requireUser);

  r.get('/me', (req, res) => {
    const p = req.person;
    // Questions where I'm the recipient: the giver's identity never leaves the server.
    const groups = svc.groupsFor(p.id);
    const inbox = groups.filter((g) => g.drawn).map((g) => {
      const pairing = svc.santaPairing(g.id, p.id);
      return pairing ? { groupId: g.id, groupName: g.name, thread: svc.threadOf(pairing.id) } : null;
    }).filter((t) => t && t.thread.length);
    res.json({
      me: { ...svc.ownTagOf(p), email: p.email, isAdmin: !!p.is_admin, completeness: svc.completeness(p) },
      countdown: sleepsToChristmas(config.tz),
      groups,
      inbox,
      push: { publicKey: svc.notifier.publicKey, subscribed: !!db.prepare('SELECT 1 FROM push_subscriptions WHERE person_id = ?').get(p.id) },
    });
  });

  r.patch('/me/profile', (req, res) => {
    const body = req.body || {};
    const updates = {};
    for (const [field, max] of Object.entries(PROFILE_FIELDS)) {
      const key = field.replace(/_(\w)/g, (_, c) => c.toUpperCase());
      if (key in body || field in body) updates[field] = clean(body[key] ?? body[field], max);
    }
    if ('instagram' in updates && updates.instagram) {
      updates.instagram = updates.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
      if (!INSTAGRAM_RE.test(updates.instagram)) return res.status(400).json({ error: 'That doesn’t look like an Instagram handle. Letters, numbers, dots and underscores only.', field: 'instagram' });
    }
    if (updates.shipping_address) {
      // Keep the lines, lose the stray whitespace and blank runs.
      updates.shipping_address = updates.shipping_address.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[\t ]+/g, ' ').trim())
        .join('\n').replace(/\n{2,}/g, '\n').trim().split('\n').slice(0, 8).join('\n') || null;
    }
    if ('name' in updates && !updates.name) return res.status(400).json({ error: 'Your name can’t be blank.', field: 'name' });
    const keys = Object.keys(updates);
    if (keys.length) db.prepare(`UPDATE people SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...updates, id: req.person.id });
    res.json({ me: svc.ownTagOf(svc.getPerson(req.person.id)) });
  });

  // ---- wishlists elsewhere (Amazon, Target, Etsy...) -----------------------------
  // The whole list is sent each time; order is kept.
  r.put('/me/wishlists', limiters.write, (req, res) => {
    const parsed = parseWishlists(req.body?.links);
    if (parsed.error) return res.status(400).json({ error: parsed.error, field: 'wishlists', index: parsed.index });
    const at = new Date().toISOString();
    const had = svc.countsOf(req.person.id).wishlists;
    db.transaction(() => {
      db.prepare('DELETE FROM wishlist_links WHERE person_id = ?').run(req.person.id);
      const ins = db.prepare('INSERT INTO wishlist_links (id, person_id, url, label, position, created_at) VALUES (?, ?, ?, ?, ?, ?)');
      parsed.links.forEach((l, i) => ins.run(newId(), req.person.id, l.url, l.label, i, at));
    })();
    if (!had && parsed.links.length) svc.log('ideas', `${req.person.name} added a wishlist link`, req.person.id);
    res.json({ wishlists: svc.wishlistsOf(req.person.id) });
  });

  r.post('/me/photo', limiters.upload, upload.single('photo'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Pick a photo first.' });
    const name = await saveProfilePhoto(req.file.buffer, config.uploadsDir);
    const old = req.person.photo;
    db.prepare('UPDATE people SET photo = ? WHERE id = ?').run(name, req.person.id);
    deletePhoto(config.uploadsDir, old);
    if (!old) svc.log('photo', `${req.person.name} added a photo`, req.person.id);
    res.json({ photo: `/uploads/${name}` });
  });

  r.delete('/me/photo', (req, res) => {
    deletePhoto(config.uploadsDir, req.person.photo);
    db.prepare('UPDATE people SET photo = NULL WHERE id = ?').run(req.person.id);
    res.json({ photo: null });
  });

  // ---- gift ideas -------------------------------------------------------------
  function ideaInput(body, existing = {}) {
    const title = clean(body.title ?? existing.title, 120);
    if (!title) throw Object.assign(new Error('Give the idea a name, even a rough one.'), { status: 400 });
    let url = body.url === undefined ? existing.url : body.url ? normaliseUrl(body.url) : null;
    if (body.url && !url) throw Object.assign(new Error('That link doesn’t look right. Paste the whole web address.'), { status: 400 });
    return {
      title, url,
      price: body.price === undefined ? existing.price : clean(body.price, 20),
      note: body.note === undefined ? existing.note : clean(body.note, 300),
      starred: body.starred === undefined ? existing.starred ?? 0 : body.starred ? 1 : 0,
    };
  }

  async function withLinkPreview(id, url, previousUrl) {
    if (!url || url === previousUrl) return;
    const meta = await unfurl(url, { allowPrivate: config.unfurlAllowPrivate });
    db.prepare('UPDATE ideas SET link_title = ?, link_image = ? WHERE id = ?').run(meta.title, meta.image, id);
  }

  r.post('/me/ideas', limiters.write, async (req, res) => {
    const input = ideaInput(req.body || {});
    const count = db.prepare('SELECT COUNT(*) n FROM ideas WHERE person_id = ?').get(req.person.id).n;
    if (count >= 40) return res.status(400).json({ error: 'That’s a lot of ideas! Remove a few before adding more.' });
    const id = newId();
    const at = new Date().toISOString();
    db.prepare('INSERT INTO ideas (id, person_id, title, url, price, note, starred, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, req.person.id, input.title, input.url, input.price, input.note, input.starred, count, at, at);
    await withLinkPreview(id, input.url, null);
    if (count === 0) svc.log('ideas', `${req.person.name} added their first gift idea`, req.person.id);
    res.status(201).json({ ideas: svc.ideasOf(req.person.id) });
  });

  r.patch('/me/ideas/:id', async (req, res) => {
    const idea = db.prepare('SELECT * FROM ideas WHERE id = ? AND person_id = ?').get(req.params.id, req.person.id);
    if (!idea) return res.status(404).json({ error: 'That idea isn’t here any more.' });
    const input = ideaInput(req.body || {}, idea);
    db.prepare('UPDATE ideas SET title = ?, url = ?, price = ?, note = ?, starred = ?, updated_at = ? WHERE id = ?')
      .run(input.title, input.url, input.price, input.note, input.starred, new Date().toISOString(), idea.id);
    if (!input.url) db.prepare('UPDATE ideas SET link_title = NULL, link_image = NULL WHERE id = ?').run(idea.id);
    await withLinkPreview(idea.id, input.url, idea.url);
    res.json({ ideas: svc.ideasOf(req.person.id) });
  });

  r.delete('/me/ideas/:id', (req, res) => {
    db.prepare('DELETE FROM ideas WHERE id = ? AND person_id = ?').run(req.params.id, req.person.id);
    res.json({ ideas: svc.ideasOf(req.person.id) });
  });

  r.post('/me/ideas/order', (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const upd = db.prepare('UPDATE ideas SET position = ? WHERE id = ? AND person_id = ?');
    db.transaction(() => ids.forEach((id, i) => upd.run(i, String(id), req.person.id)))();
    res.json({ ideas: svc.ideasOf(req.person.id) });
  });

  r.post('/unfurl', limiters.unfurl, async (req, res) => {
    const url = normaliseUrl(req.body?.url);
    if (!url) return res.json({ url: null, title: null, image: null });
    res.json({ url, ...(await unfurl(url, { allowPrivate: config.unfurlAllowPrivate })) });
  });

  // ---- push ---------------------------------------------------------------------
  r.post('/push/subscribe', (req, res) => {
    const sub = req.body?.subscription;
    if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return res.status(400).json({ error: 'That subscription looks wrong.' });
    db.prepare('INSERT INTO push_subscriptions (endpoint, person_id, keys, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET person_id = excluded.person_id, keys = excluded.keys')
      .run(sub.endpoint, req.person.id, JSON.stringify({ p256dh: sub.keys.p256dh, auth: sub.keys.auth }), new Date().toISOString());
    res.json({ ok: true });
  });

  r.delete('/push/subscribe', (req, res) => {
    db.prepare('DELETE FROM push_subscriptions WHERE person_id = ?').run(req.person.id);
    res.json({ ok: true });
  });

  return r;
}
