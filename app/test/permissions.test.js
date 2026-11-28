import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, makeClient, family } from './helpers.js';

const ctx = makeApp();
let fam;
before(async () => { fam = await family(ctx.app, ['Marissa', 'Eryn', 'Luke', 'Tat']); });
after(() => ctx.cleanup());

test('admin routes need a signed-in admin', async () => {
  const anon = makeClient(ctx.app);
  assert.equal((await anon.get('/api/admin/people')).status, 401);
  assert.equal((await anon.get('/api/me')).status, 401);
  const marissa = fam.members[0].client;
  for (const [method, url] of [['get', '/api/admin/people'], ['get', '/api/admin/groups'], ['get', '/api/admin/activity'], ['get', '/api/admin/nudges'], ['post', `/api/admin/groups/${fam.groupId}/draw`], ['post', `/api/admin/groups/${fam.groupId}/pairings`], ['post', '/api/admin/people']]) {
    assert.equal((await marissa[method](url, {})).status, 403, `${method} ${url}`);
  }
});

test('uploads are only served to signed-in people', async () => {
  assert.equal((await makeClient(ctx.app).get('/uploads/abc.webp')).status, 401);
});

test('draw, then giver-only data stays private', async () => {
  const { admin, groupId, members } = fam;
  // Exclusion: Luke and Tat can't draw each other.
  const luke = members.find((m) => m.name === 'Luke');
  const tat = members.find((m) => m.name === 'Tat');
  await admin.put(`/api/admin/groups/${groupId}/exclusions`, { pairs: [{ a: luke.id, b: tat.id }] });
  const drawn = await admin.post(`/api/admin/groups/${groupId}/draw`);
  assert.equal(drawn.status, 200);
  assert.ok(drawn.body.group.drawnAt);

  // The admin's normal views never include pairings.
  const groupJson = JSON.stringify((await admin.get(`/api/admin/groups/${groupId}`)).body);
  assert.ok(!/givesTo|recipient/i.test(groupJson));
  const actJson = JSON.stringify((await admin.get('/api/admin/activity')).body);
  for (const m of members) assert.ok(!actJson.includes(`${m.name} has`), 'activity must not show pairings');

  // Raw DB never holds recipient ids in plain text.
  const rows = ctx.db.prepare('SELECT * FROM pairings').all();
  const ids = [fam.adminId, ...members.map((m) => m.id)];
  for (const r of rows) for (const id of ids) assert.ok(!r.recipient_enc.includes(id));

  // Each giver sees exactly one recipient, never themselves, never an excluded partner.
  const giftOf = async (c) => (await c.get(`/api/groups/${groupId}/gift`)).body.gift;
  const assignments = new Map();
  for (const m of [...members, { client: admin, id: fam.adminId }]) {
    const gift = await giftOf(m.client);
    assert.ok(gift.recipient);
    assert.notEqual(gift.recipient.id, m.id);
    assignments.set(m.id, gift.recipient.id);
  }
  assert.notEqual(assignments.get(luke.id), tat.id);
  assert.notEqual(assignments.get(tat.id), luke.id);
  assert.equal(new Set(assignments.values()).size, assignments.size);

  // Santa asks a question; recipient sees it without learning who asked.
  const santa = members[0];
  const recipientId = assignments.get(santa.id);
  const recipient = [...members, { client: admin, id: fam.adminId }].find((m) => m.id === recipientId);
  const ask = await santa.client.post(`/api/groups/${groupId}/ask`, { body: "What's your coffee order?" });
  assert.equal(ask.status, 201);
  const inbox = (await recipient.client.get('/api/me')).body.inbox;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].thread[0].body, "What's your coffee order?");
  assert.ok(!JSON.stringify(inbox).includes(santa.id), 'recipient must not see santa id');
  const theirGift = (await recipient.client.get(`/api/groups/${groupId}/gift`)).body;
  assert.ok(!JSON.stringify(theirGift.fromMySanta).includes(santa.id));
  const answer = await recipient.client.post(`/api/groups/${groupId}/answer`, { body: 'Oat flat white' });
  assert.equal(answer.status, 201);
  const thread = (await giftOf(santa.client)).thread;
  assert.deepEqual(thread.map((t) => t.from), ['santa', 'recipient']);

  // "Got it" marks: only the giver sees them.
  const idea = await recipient.client.post('/api/me/ideas', { title: 'Wool socks' });
  const ideaId = idea.body.ideas[0].id;
  const mark = await santa.client.put(`/api/groups/${groupId}/ideas/${ideaId}/got-it`, { gotIt: true });
  assert.equal(mark.status, 200);
  assert.equal((await giftOf(santa.client)).recipient.ideas[0].gotIt, true);
  const ownView = (await recipient.client.get('/api/me')).body.me.ideas[0];
  assert.equal(ownView.gotIt, undefined);
  // Someone who isn't this person's santa can't mark their ideas.
  const other = members.find((m) => assignments.get(m.id) !== recipientId && m.id !== recipientId);
  assert.equal((await other.client.put(`/api/groups/${groupId}/ideas/${ideaId}/got-it`, { gotIt: true })).status, 404);

  // The circle stays shut until reveal.
  assert.equal((await santa.client.get(`/api/groups/${groupId}/circle`)).status, 403);
  await admin.post(`/api/admin/groups/${groupId}/reveal`, { on: true });
  const circle = await santa.client.get(`/api/groups/${groupId}/circle`);
  assert.equal(circle.status, 200);
  assert.equal(circle.body.loops.flat().length, 5);

  // Break glass needs the exact group name, and it's logged.
  assert.equal((await admin.post(`/api/admin/groups/${groupId}/pairings`, { confirmName: 'wrong' })).status, 400);
  const glass = await admin.post(`/api/admin/groups/${groupId}/pairings`, { confirmName: 'Test Exchange' });
  assert.equal(glass.body.pairings.length, 5);
  assert.ok((await admin.get('/api/admin/activity')).body.activity.some((a) => a.kind === 'break-glass'));
});

test('non-members cannot see a group', async () => {
  const { admin } = fam;
  const p = await admin.post('/api/admin/people', { name: 'Outsider' });
  const { joinViaInvite } = await import('./helpers.js');
  const outsider = await joinViaInvite(ctx.app, p.body.invite.url);
  assert.equal((await outsider.get(`/api/groups/${fam.groupId}/gift`)).status, 404);
  assert.equal((await outsider.get(`/api/groups/${fam.groupId}/circle`)).status, 404);
});
