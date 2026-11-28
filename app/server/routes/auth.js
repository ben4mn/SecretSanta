import { Router } from 'express';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { newId, newToken, sha256 } from '../lib/crypto.js';
import { getSetting, setSetting } from '../db.js';

export const SESSION_COOKIE = 'santa_sid';
const SESSION_DAYS = 60;
const CEREMONY_TTL = 5 * 60_000;

function deviceLabel(ua = '') {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  return 'Device';
}

export function authRoutes({ db, config, svc, limiters }) {
  const r = Router();
  // Challenges live in memory for 5 minutes, keyed by a random ceremony id the client echoes back.
  const ceremonies = new Map();
  const remember = (data) => {
    const id = newId(16);
    ceremonies.set(id, { ...data, at: Date.now() });
    for (const [k, v] of ceremonies) if (Date.now() - v.at > CEREMONY_TTL) ceremonies.delete(k);
    return id;
  };
  const recall = (id) => {
    const c = ceremonies.get(id);
    ceremonies.delete(id);
    return c && Date.now() - c.at < CEREMONY_TTL ? c : null;
  };

  function startSession(res, personId) {
    const sid = newToken();
    const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    db.prepare('INSERT INTO sessions (id_hash, person_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(sid), personId, new Date().toISOString(), expires.toISOString());
    res.cookie(SESSION_COOKIE, sid, { httpOnly: true, secure: config.production, sameSite: 'lax', expires, path: '/' });
  }

  async function registrationOptions(person) {
    const existing = db.prepare('SELECT id, transports FROM credentials WHERE person_id = ? AND revoked_at IS NULL').all(person.id);
    return generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpID,
      userID: Buffer.from(person.webauthn_user_id, 'base64url'),
      userName: person.email || person.name,
      userDisplayName: person.name,
      attestationType: 'none',
      excludeCredentials: existing.map((c) => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required', authenticatorAttachment: 'platform' },
    });
  }

  async function verifyRegistration(req, ceremony) {
    const v = await verifyRegistrationResponse({
      response: req.body.response,
      expectedChallenge: ceremony.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
    });
    if (!v.verified || !v.registrationInfo) throw Object.assign(new Error('Face ID didn’t go through. Try again.'), { status: 400 });
    const { credential } = v.registrationInfo;
    return credential;
  }

  const saveCredential = (personId, credential, ua) =>
    db.prepare('INSERT INTO credentials (id, person_id, public_key, counter, transports, device_label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(credential.id, personId, Buffer.from(credential.publicKey), credential.counter, JSON.stringify(credential.transports || []), deviceLabel(ua), new Date().toISOString());

  const bootstrapOpen = () =>
    !!config.adminBootstrapToken && !getSetting(db, 'bootstrap_done')
    && !db.prepare('SELECT 1 FROM credentials c JOIN people p ON p.id = c.person_id WHERE p.is_admin = 1 AND c.revoked_at IS NULL').get();
  const bootstrapTokenOk = (t) =>
    typeof t === 'string' && t.length === config.adminBootstrapToken.length && sha256(t) === sha256(config.adminBootstrapToken);

  // ---- invite links ---------------------------------------------------------
  r.get('/invite/:token', limiters.invite, (req, res) => {
    const { invite, person, problem } = svc.findInvite(req.params.token);
    if (problem === 'missing') return res.status(404).json({ problem });
    if (!problem && !invite.opened_at) {
      db.prepare('UPDATE invites SET opened_at = ? WHERE id = ?').run(new Date().toISOString(), invite.id);
      svc.log('invite-opened', `${person.name} opened their invite`, person.id);
    }
    const hasPasskey = !!db.prepare('SELECT 1 FROM credentials WHERE person_id = ? AND revoked_at IS NULL').get(person.id);
    res.json({ problem, name: person.name, firstName: person.name.split(' ')[0], personId: person.id, returning: hasPasskey, groups: svc.groupsFor(person.id).map((g) => g.name) });
  });

  r.post('/auth/invite/:token/options', limiters.auth, async (req, res) => {
    const { person, problem } = svc.findInvite(req.params.token);
    if (problem) return res.status(410).json({ error: 'This invite link has already been used or has expired. Ask Ben for a fresh one.' });
    const options = await registrationOptions(person);
    res.json({ ceremonyId: remember({ challenge: options.challenge, personId: person.id, token: req.params.token }), options });
  });

  r.post('/auth/invite/:token/verify', limiters.auth, async (req, res) => {
    const ceremony = recall(req.body?.ceremonyId);
    const { invite, person, problem } = svc.findInvite(req.params.token);
    if (!ceremony || ceremony.token !== req.params.token) return res.status(400).json({ error: 'That took a little too long. Try again.' });
    if (problem) return res.status(410).json({ error: 'This invite link has already been used or has expired.' });
    const credential = await verifyRegistration(req, ceremony);
    const first = !person.joined_at;
    db.transaction(() => {
      saveCredential(person.id, credential, req.get('user-agent'));
      db.prepare('UPDATE invites SET used_at = ? WHERE id = ?').run(new Date().toISOString(), invite.id);
      if (first) db.prepare('UPDATE people SET joined_at = ? WHERE id = ?').run(new Date().toISOString(), person.id);
    })();
    svc.log(first ? 'joined' : 'passkey-added', first ? `${person.name} joined` : `${person.name} added Face ID on a new device`, person.id);
    startSession(res, person.id);
    res.json({ ok: true, first });
  });

  // ---- admin bootstrap ------------------------------------------------------
  r.get('/setup/:token', limiters.auth, (req, res) => {
    res.json({ open: bootstrapOpen() && bootstrapTokenOk(req.params.token) });
  });

  r.post('/auth/setup/:token/options', limiters.auth, async (req, res) => {
    if (!bootstrapOpen() || !bootstrapTokenOk(req.params.token)) return res.status(404).json({ error: 'This setup link is no longer active.' });
    const name = String(req.body?.name || '').trim().slice(0, 60) || 'Ben';
    // Claim an existing seeded admin (Ben) if there is one with no passkey; otherwise make a new admin.
    let person = db.prepare("SELECT * FROM people WHERE is_admin = 1 AND removed_at IS NULL AND id NOT IN (SELECT person_id FROM credentials WHERE revoked_at IS NULL) ORDER BY created_at LIMIT 1").get();
    const draft = person || { id: newId(), name, email: null, webauthn_user_id: newId(16) };
    const options = await registrationOptions(draft);
    res.json({ ceremonyId: remember({ challenge: options.challenge, draft, isNew: !person }), options, name: draft.name });
  });

  r.post('/auth/setup/:token/verify', limiters.auth, async (req, res) => {
    const ceremony = recall(req.body?.ceremonyId);
    if (!bootstrapOpen() || !bootstrapTokenOk(req.params.token)) return res.status(404).json({ error: 'This setup link is no longer active.' });
    if (!ceremony) return res.status(400).json({ error: 'That took a little too long. Try again.' });
    const credential = await verifyRegistration(req, ceremony);
    const { draft, isNew } = ceremony;
    const at = new Date().toISOString();
    db.transaction(() => {
      if (isNew) db.prepare('INSERT INTO people (id, name, email, is_admin, webauthn_user_id, created_at, joined_at) VALUES (?, ?, ?, 1, ?, ?, ?)').run(draft.id, draft.name, draft.email, draft.webauthn_user_id, at, at);
      else db.prepare('UPDATE people SET joined_at = COALESCE(joined_at, ?) WHERE id = ?').run(at, draft.id);
      saveCredential(draft.id, credential, req.get('user-agent'));
      setSetting(db, 'bootstrap_done', at);
    })();
    svc.log('joined', `${draft.name} set up the workshop`, draft.id);
    startSession(res, draft.id);
    res.json({ ok: true });
  });

  // ---- returning sign in -----------------------------------------------------
  r.post('/auth/login/options', limiters.auth, async (req, res) => {
    const options = await generateAuthenticationOptions({ rpID: config.rpID, userVerification: 'required', allowCredentials: [] });
    res.json({ ceremonyId: remember({ challenge: options.challenge }), options });
  });

  r.post('/auth/login/verify', limiters.auth, async (req, res) => {
    const ceremony = recall(req.body?.ceremonyId);
    const response = req.body?.response;
    if (!ceremony || !response?.id) return res.status(400).json({ error: 'That took a little too long. Try again.' });
    const cred = db.prepare('SELECT c.*, p.removed_at FROM credentials c JOIN people p ON p.id = c.person_id WHERE c.id = ?').get(response.id);
    if (!cred || cred.revoked_at || cred.removed_at) return res.status(401).json({ error: 'We don’t recognise this Face ID. Ask Ben for a fresh invite link.' });
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: ceremony.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
      credential: { id: cred.id, publicKey: new Uint8Array(cred.public_key), counter: cred.counter, transports: cred.transports ? JSON.parse(cred.transports) : undefined },
    });
    if (!v.verified) return res.status(401).json({ error: 'Face ID didn’t go through. Try again.' });
    db.prepare('UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?').run(v.authenticationInfo.newCounter, new Date().toISOString(), cred.id);
    startSession(res, cred.person_id);
    res.json({ ok: true });
  });

  r.post('/auth/logout', (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE];
    if (sid) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(sid));
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // ---- emailed sign-in link (only when SMTP is configured) ---------------------
  r.post('/auth/email-link', limiters.auth, async (req, res) => {
    if (!svc.notifier.emailEnabled) return res.status(404).json({ error: 'Email sign-in isn’t switched on.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    const person = email && db.prepare('SELECT * FROM people WHERE lower(email) = ? AND removed_at IS NULL').get(email);
    // Same answer either way, so nobody can fish for addresses.
    res.json({ ok: true });
    if (!person) return;
    const { url } = svc.createInvite(person.id, 'email');
    await svc.sendInviteEmail(person, url).catch((e) => console.warn('email failed', e.message));
  });

  return r;
}
