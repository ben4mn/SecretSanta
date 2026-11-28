import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { createSoftAuthenticator } from '../shared/soft-authenticator.js';

export const ORIGIN = 'http://localhost:3000';
export const BOOT = 'test-bootstrap-token-0123456789';

export function makeApp(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'santa-test-'));
  const config = loadConfig({
    NODE_ENV: 'test', DATA_DIR: dir, ORIGIN, RP_ID: 'localhost', ADMIN_BOOTSTRAP_TOKEN: BOOT,
    PAIRING_KEY: 'a'.repeat(64), SMTP_USER: '', SMTP_PASS: '', VAPID_PUBLIC_KEY: '', DEV_VIRTUAL_AUTHENTICATOR: '',
    CLIENT_DIR: path.join(dir, 'no-client'), ...overrides,
  });
  const quiet = { warn() {}, error() {}, log() {} };
  const built = createApp(config, { log: quiet });
  return { ...built, config, dir, cleanup: () => { built.db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

/** A browser-ish client: cookie jar + its own software passkey + correct Origin header. */
export function makeClient(app) {
  const agent = request.agent(app);
  const auth = createSoftAuthenticator({ origin: ORIGIN });
  const withOrigin = (req) => req.set('Origin', ORIGIN);
  return {
    agent, auth,
    get: (url) => agent.get(url),
    post: (url, body) => withOrigin(agent.post(url)).send(body ?? {}),
    patch: (url, body) => withOrigin(agent.patch(url)).send(body ?? {}),
    put: (url, body) => withOrigin(agent.put(url)).send(body ?? {}),
    del: (url) => withOrigin(agent.delete(url)),
  };
}

export async function bootstrapAdmin(app, name = 'Ben') {
  const c = makeClient(app);
  const o = await c.post(`/api/auth/setup/${BOOT}/options`, { name });
  if (o.status !== 200) throw new Error('setup options failed ' + o.status + JSON.stringify(o.body));
  const response = await c.auth.create(o.body.options);
  const v = await c.post(`/api/auth/setup/${BOOT}/verify`, { ceremonyId: o.body.ceremonyId, response });
  if (v.status !== 200) throw new Error('setup verify failed ' + JSON.stringify(v.body));
  return c;
}

export const tokenFrom = (url) => url.split('/invite/')[1];

export async function joinViaInvite(app, inviteUrl) {
  const c = makeClient(app);
  const token = tokenFrom(inviteUrl);
  const o = await c.post(`/api/auth/invite/${token}/options`);
  if (o.status !== 200) throw new Error('invite options failed ' + JSON.stringify(o.body));
  const response = await c.auth.create(o.body.options);
  const v = await c.post(`/api/auth/invite/${token}/verify`, { ceremonyId: o.body.ceremonyId, response });
  if (v.status !== 200) throw new Error('invite verify failed ' + JSON.stringify(v.body));
  return c;
}

/** Admin + n members in one group, all joined. Returns { admin, members: [{client, id, name}], groupId }. */
export async function family(app, names = ['Marissa', 'Eryn', 'Luke']) {
  const admin = await bootstrapAdmin(app);
  const me = (await admin.get('/api/me')).body.me;
  const g = await admin.post('/api/admin/groups', { name: 'Test Exchange', budget: 50, exchangeDate: '2099-12-25' });
  const groupId = g.body.group.id;
  const members = [];
  for (const name of names) {
    const p = await admin.post('/api/admin/people', { name, email: `${name.toLowerCase()}@example.com`, groupIds: [groupId] });
    const client = await joinViaInvite(app, p.body.invite.url);
    members.push({ client, id: p.body.person.id, name });
  }
  await admin.put(`/api/admin/groups/${groupId}/members`, { personIds: [me.id, ...members.map((m) => m.id)] });
  return { admin, adminId: me.id, members, groupId };
}
