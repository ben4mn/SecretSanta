import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, makeClient, bootstrapAdmin, joinViaInvite, tokenFrom, BOOT } from './helpers.js';
import { loadConfig } from '../server/config.js';

const ctx = makeApp();
after(() => ctx.cleanup());

test('refuses to start with the dev authenticator in production', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production', DEV_VIRTUAL_AUTHENTICATOR: '1', PAIRING_KEY: 'a'.repeat(64) }), /Refusing to start/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', PAIRING_KEY: '' }), /PAIRING_KEY/);
});

test('happy path: bootstrap admin, invite, join with passkey, sign out, sign back in', async () => {
  const fresh = makeClient(ctx.app);
  assert.equal((await fresh.get(`/api/setup/${BOOT}`)).body.open, true);
  assert.equal((await fresh.get('/api/setup/wrong-token-0000000000000000')).body.open, false);

  const admin = await bootstrapAdmin(ctx.app);
  const me = await admin.get('/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.me.isAdmin, true);
  assert.ok(me.body.countdown.sleeps >= 0);

  // The setup link dies after first use.
  assert.equal((await fresh.get(`/api/setup/${BOOT}`)).body.open, false);
  assert.equal((await fresh.post(`/api/auth/setup/${BOOT}/options`, { name: 'Mallory' })).status, 404);

  // Admin adds Marissa; she gets a personal invite link.
  const added = await admin.post('/api/admin/people', { name: 'Marissa', email: 'm@example.com' });
  assert.equal(added.status, 201);
  const url = added.body.invite.url;
  assert.match(url, /^http:\/\/localhost:3000\/invite\//);

  const preview = await fresh.get(`/api/invite/${tokenFrom(url)}`);
  assert.equal(preview.body.name, 'Marissa');
  assert.equal(preview.body.problem, null);

  const marissa = await joinViaInvite(ctx.app, url);
  const mine = await marissa.get('/api/me');
  assert.equal(mine.body.me.name, 'Marissa');
  assert.equal(mine.body.me.isAdmin, false);

  // Single use.
  const again = await fresh.post(`/api/auth/invite/${tokenFrom(url)}/options`);
  assert.equal(again.status, 410);
  assert.equal((await fresh.get(`/api/invite/${tokenFrom(url)}`)).body.problem, 'used');

  // Session cookie is httpOnly, SameSite=Lax, ~60 days.
  const cookie = (await (async () => {
    const c = makeClient(ctx.app);
    const o = await c.post('/api/auth/login/options');
    const response = await marissa.auth.get(o.body.options);
    return c.post('/api/auth/login/verify', { ceremonyId: o.body.ceremonyId, response });
  })()).headers['set-cookie'][0];
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  const exp = new Date(cookie.match(/Expires=([^;]+)/i)[1]);
  assert.ok(exp - Date.now() > 59 * 86_400_000);

  // Sign out, then sign back in with the same passkey (discoverable credential).
  await marissa.post('/api/auth/logout');
  assert.equal((await marissa.get('/api/me')).status, 401);
  const o = await marissa.post('/api/auth/login/options');
  assert.deepEqual(o.body.options.allowCredentials, []);
  assert.equal(o.body.options.userVerification, 'required');
  const response = await marissa.auth.get(o.body.options);
  const v = await marissa.post('/api/auth/login/verify', { ceremonyId: o.body.ceremonyId, response });
  assert.equal(v.status, 200);
  assert.equal((await marissa.get('/api/me')).body.me.name, 'Marissa');

  // Re-issue: a new link adds a second passkey; old passkey still listed and revocable.
  const re = await admin.post(`/api/admin/people/${added.body.person.id}/invite`);
  const newPhone = await joinViaInvite(ctx.app, re.body.invite.url);
  assert.equal((await newPhone.get('/api/me')).body.me.name, 'Marissa');
  const person = (await admin.get(`/api/admin/people/${added.body.person.id}`)).body.person;
  assert.equal(person.status.passkeys.length, 2);
  await admin.del(`/api/admin/people/${person.id}/passkeys/${person.status.passkeys[0].id}`);
  const o2 = await marissa.post('/api/auth/login/options');
  const stale = await marissa.auth.get(o2.body.options);
  assert.equal((await marissa.post('/api/auth/login/verify', { ceremonyId: o2.body.ceremonyId, response: stale })).status, 401);
});

test('a challenge cannot be replayed', async () => {
  const c = makeClient(ctx.app);
  const o = await c.post('/api/auth/login/options');
  const bogus = { id: 'nope', rawId: 'nope', type: 'public-key', response: {} };
  assert.equal((await c.post('/api/auth/login/verify', { ceremonyId: o.body.ceremonyId, response: bogus })).status, 401);
  assert.equal((await c.post('/api/auth/login/verify', { ceremonyId: o.body.ceremonyId, response: bogus })).status, 400);
});

test('mutations from another origin are rejected (CSRF)', async () => {
  const c = makeClient(ctx.app);
  const res = await c.agent.post('/api/auth/login/options').set('Origin', 'https://evil.example').send({});
  assert.equal(res.status, 403);
  const none = await c.agent.post('/api/auth/login/options').send({});
  assert.equal(none.status, 403);
});

test('security headers are set', async () => {
  const res = await makeClient(ctx.app).get('/api/health');
  assert.match(res.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});
