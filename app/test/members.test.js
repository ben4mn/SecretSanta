import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, makeClient, family, joinViaInvite } from './helpers.js';
import { normaliseWishlistUrl, storeOf, parseWishlists } from '../server/lib/wishlist.js';

const ctx = makeApp();
let fam;
let everyone; // [{ client, id, name }] including the admin
const addressOf = (name) => `${name} Foreman\n12 Holly Lane\nSpringfield, IL 62704`;

before(async () => {
  fam = await family(ctx.app, ['Marissa', 'Eryn', 'Luke', 'Tat']);
  everyone = [{ client: fam.admin, id: fam.adminId, name: 'Ben' }, ...fam.members];
  for (const m of everyone) {
    const r = await m.client.patch('/api/me/profile', { shippingAddress: addressOf(m.name), about: `I am ${m.name}` });
    assert.equal(r.status, 200);
    await m.client.post('/api/me/ideas', { title: `${m.name}'s socks` });
  }
});
after(() => ctx.cleanup());

const members = async (c) => (await c.get(`/api/groups/${fam.groupId}/members`)).body;
const byName = (name) => everyone.find((m) => m.name === name);

// ---------------------------------------------------------------------------- wishlist links
test('wishlist URLs: https only, no tricks', () => {
  assert.equal(normaliseWishlistUrl('https://www.amazon.com/hz/wishlist/ls/ABC123'), 'https://www.amazon.com/hz/wishlist/ls/ABC123');
  assert.equal(normaliseWishlistUrl('  amazon.com/hz/wishlist/ls/ABC  '), 'https://amazon.com/hz/wishlist/ls/ABC');
  for (const bad of [
    'http://www.amazon.com/hz/wishlist/ls/ABC', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://etsy.com/x',
    'https://user:pw@etsy.com/x', 'https://etsy.com:8443/x', 'https://127.0.0.1/list', 'https://[::1]/x',
    'https://localhost/x', 'https://printer.local/x', 'https://nodot/x', 'https://exa mple.com/x', '',
    `https://etsy.com/${'a'.repeat(700)}`, 42, null,
  ]) assert.equal(normaliseWishlistUrl(bad), null, String(bad));
});

test('known stores are recognised by real domain only', () => {
  assert.equal(storeOf('https://www.amazon.com/hz/wishlist/ls/X'), 'amazon');
  assert.equal(storeOf('https://amazon.co.uk/registry/X'), 'amazon');
  assert.equal(storeOf('https://a.co/d/abc'), 'amazon');
  assert.equal(storeOf('https://www.target.com/gift-registry/gift/x'), 'target');
  assert.equal(storeOf('https://www.etsy.com/people/x/favorites'), 'etsy');
  assert.equal(storeOf('https://www.walmart.com/lists/x'), 'walmart');
  assert.equal(storeOf('https://amazon.com.evil.example/x'), null);
  assert.equal(storeOf('https://notamazon.com/x'), null);
  assert.equal(storeOf('https://www.bookshop.org/lists/x'), null);
});

test('wishlist list parsing: blanks dropped, duplicates dropped, max five', () => {
  const ok = parseWishlists([{ url: 'https://etsy.com/a', label: '  Etsy   faves ' }, { url: '', label: '' }, { url: 'https://etsy.com/a' }]);
  assert.deepEqual(ok, { links: [{ url: 'https://etsy.com/a', label: 'Etsy faves' }] });
  assert.ok(parseWishlists(Array.from({ length: 6 }, (_, i) => ({ url: `https://etsy.com/${i}` }))).error);
  assert.equal(parseWishlists([{ url: 'https://etsy.com/a' }, { url: 'http://etsy.com/b' }]).index, 1);
  assert.ok(parseWishlists([{ url: '', label: 'My list' }]).error, 'a label with no link is an error');
  assert.ok(parseWishlists('nope').error);
});

test('PUT /me/wishlists validates and saves in order', async () => {
  const eryn = byName('Eryn').client;
  for (const links of [
    [{ url: 'http://amazon.com/hz/wishlist/ls/X' }],
    [{ url: 'javascript:alert(document.cookie)' }],
    Array.from({ length: 6 }, (_, i) => ({ url: `https://www.etsy.com/l/${i}` })),
  ]) {
    const r = await eryn.put('/api/me/wishlists', { links });
    assert.equal(r.status, 400, JSON.stringify(links));
    assert.equal(r.body.field, 'wishlists');
  }
  assert.equal((await eryn.put('/api/me/wishlists', {})).status, 400);
  const r = await eryn.put('/api/me/wishlists', { links: [
    { url: 'https://www.amazon.com/hz/wishlist/ls/ERYN', label: 'Books' },
    { url: 'https://www.target.com/gift-registry/gift/eryn' },
    { url: 'https://bookshop.org/lists/eryn', label: 'x'.repeat(80) },
  ] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.wishlists.map((w) => w.store), ['amazon', 'target', null]);
  assert.equal(r.body.wishlists[0].label, 'Books');
  assert.equal(r.body.wishlists[2].label.length, 40);
  const me = (await eryn.get('/api/me')).body.me;
  assert.equal(me.wishlists.length, 3);
  // Anonymous and cross-origin requests can't write.
  assert.equal((await makeClient(ctx.app).put('/api/me/wishlists', { links: [] })).status, 401);
  assert.equal((await eryn.agent.put('/api/me/wishlists').set('Origin', 'https://evil.example').send({ links: [] })).status, 403);
});

test('shipping address and wishlists count toward completeness', async () => {
  const tat = byName('Tat').client;
  const before = (await tat.get('/api/me')).body.me.completeness;
  await tat.put('/api/me/wishlists', { links: [{ url: 'https://www.walmart.com/lists/tat' }] });
  const withList = (await tat.get('/api/me')).body.me.completeness;
  assert.equal(withList, before + 10);
  await tat.patch('/api/me/profile', { shippingAddress: '' });
  assert.equal((await tat.get('/api/me')).body.me.completeness, withList - 10);
  await tat.patch('/api/me/profile', { shippingAddress: addressOf('Tat') });
  const person = (await fam.admin.get(`/api/admin/people/${byName('Tat').id}`)).body.person;
  assert.equal(person.status.wishlists, 1);
});

// ---------------------------------------------------------------------------- browsing permissions
test('only people who share a group can read each other’s tags', async () => {
  const anon = makeClient(ctx.app);
  assert.equal((await anon.get(`/api/groups/${fam.groupId}/members`)).status, 401);
  assert.equal((await anon.get(`/api/groups/${fam.groupId}/members/${byName('Eryn').id}`)).status, 401);

  // An outsider in a different group.
  const other = await fam.admin.post('/api/admin/groups', { name: 'Other Exchange', exchangeDate: '2099-12-25' });
  const p = await fam.admin.post('/api/admin/people', { name: 'Outsider', groupIds: [other.body.group.id] });
  const outsider = await joinViaInvite(ctx.app, p.body.invite.url);
  await outsider.patch('/api/me/profile', { shippingAddress: 'Outsider house' });
  assert.equal((await outsider.get(`/api/groups/${fam.groupId}/members`)).status, 404);
  assert.equal((await outsider.get(`/api/groups/${fam.groupId}/members/${byName('Eryn').id}`)).status, 404);
  // A member can't read the outsider's tag through their own group, or through the outsider's group.
  const marissa = byName('Marissa').client;
  assert.equal((await marissa.get(`/api/groups/${fam.groupId}/members/${p.body.person.id}`)).status, 404);
  assert.equal((await marissa.get(`/api/groups/${other.body.group.id}/members/${p.body.person.id}`)).status, 404);
  assert.equal((await marissa.get(`/api/groups/${fam.groupId}/members/not-a-real-id`)).status, 404);

  // A member sees every other member, never themselves, never outsiders.
  const list = await members(marissa);
  assert.deepEqual(list.members.map((m) => m.name).sort(), ['Ben', 'Eryn', 'Luke', 'Tat']);
  assert.equal(list.standing, 'open');
  const one = (await marissa.get(`/api/groups/${fam.groupId}/members/${byName('Eryn').id}`)).body.member;
  assert.equal(one.about, 'I am Eryn');
  assert.equal(one.wishlists.length, 3);
  assert.equal(one.ideas[0].title, "Eryn's socks");
});

test('before the draw nobody is marked and no address is shown', async () => {
  for (const viewer of everyone) {
    const list = await members(viewer.client);
    assert.equal(list.standing, 'open');
    assert.ok(list.members.every((m) => m.isMyPerson === false));
    const json = JSON.stringify(list);
    for (const m of everyone) assert.ok(!json.includes('Holly Lane'), `${viewer.name} must not see ${m.name}'s address`);
    assert.ok(!/shipTo|address|gotIt|santa|giver|recipient|thread/i.test(json));
  }
});

// ---------------------------------------------------------------------------- after the draw
test('after the draw: only your own person is marked, and only once you’ve unwrapped', async () => {
  const drawn = await fam.admin.post(`/api/admin/groups/${fam.groupId}/draw`);
  assert.equal(drawn.status, 200);

  // Who has whom, as each giver sees it on their gift page.
  const recipientOf = new Map();
  for (const m of everyone) recipientOf.set(m.id, (await m.client.get(`/api/groups/${fam.groupId}/gift`)).body.gift.recipient.id);
  const santaOf = new Map([...recipientOf].map(([g, r]) => [r, g]));

  // Not unwrapped yet: the members view doesn't spoil it.
  for (const m of everyone) {
    const list = await members(m.client);
    assert.equal(list.standing, 'wrapped');
    assert.ok(list.members.every((x) => x.isMyPerson === false));
    assert.ok(!JSON.stringify(list).includes('Holly Lane'));
  }

  for (const m of everyone) assert.equal((await m.client.post(`/api/groups/${fam.groupId}/unwrap`)).status, 200);

  // A santa ticks an idea; it must only show up for that santa.
  const marissa = byName('Marissa');
  const herPerson = everyone.find((m) => m.id === recipientOf.get(marissa.id));
  const ideaId = (await herPerson.client.get('/api/me')).body.me.ideas[0].id;
  assert.equal((await marissa.client.put(`/api/groups/${fam.groupId}/ideas/${ideaId}/got-it`, { gotIt: true })).status, 200);
  // And asks an anonymous question.
  assert.equal((await marissa.client.post(`/api/groups/${fam.groupId}/ask`, { body: 'Favourite tea?' })).status, 201);

  const viewsOf = new Map(); // target id -> [{ viewer, tag }]
  for (const viewer of everyone) {
    const list = await members(viewer.client);
    assert.equal(list.standing, 'unwrapped');
    const marked = list.members.filter((x) => x.isMyPerson);
    assert.equal(marked.length, 1, `${viewer.name} has exactly one person`);
    assert.equal(marked[0].id, recipientOf.get(viewer.id));
    assert.equal(list.members[0].id, marked[0].id, 'your person is pinned first');
    // Their address, as "Ship to", for their santa only.
    const target = everyone.find((x) => x.id === marked[0].id);
    assert.equal(marked[0].shipTo, addressOf(target.name));
    for (const x of list.members) {
      if (x.isMyPerson) continue;
      assert.equal(x.shipTo, undefined);
      assert.ok(!JSON.stringify(x).includes('Holly Lane'));
      assert.ok(x.ideas.every((i) => i.gotIt === undefined), 'no ticks on anyone else');
    }
    // The detail endpoint agrees with the list.
    for (const x of list.members) {
      const one = (await viewer.client.get(`/api/groups/${fam.groupId}/members/${x.id}`)).body.member;
      assert.deepEqual(one, x);
      if (!viewsOf.has(x.id)) viewsOf.set(x.id, []);
      viewsOf.get(x.id).push({ viewer: viewer.id, tag: x });
    }
    // Nothing about messages or anyone else's santa appears anywhere.
    assert.ok(!/santa|giver|recipient|thread|Favourite tea/i.test(JSON.stringify(list)));
  }

  // No pairing leaks: everyone who isn't X's santa gets a byte-identical copy of X's tag.
  for (const [targetId, views] of viewsOf) {
    const outsiders = views.filter((v) => v.viewer !== santaOf.get(targetId)).map((v) => JSON.stringify(v.tag));
    assert.equal(outsiders.length, everyone.length - 2);
    assert.equal(new Set(outsiders).size, 1, 'non-santas see the same tag');
  }

  // The tick stays with Marissa: her person doesn't see it on their own tag.
  const own = (await herPerson.client.get(`/api/groups/${fam.groupId}/members/${herPerson.id}`)).body.member;
  assert.equal(own.isMe, true);
  assert.ok(own.ideas.every((i) => i.gotIt === undefined));
  assert.equal(own.shipTo, undefined);
  assert.equal((await herPerson.client.get('/api/me')).body.me.ideas[0].gotIt, undefined);
  const mine = (await members(marissa.client)).members[0];
  assert.equal(mine.ideas.find((i) => i.id === ideaId).gotIt, true);

  // Anonymous question still arrives without a name.
  const inbox = (await herPerson.client.get('/api/me')).body.inbox;
  assert.equal(inbox[0].thread[0].body, 'Favourite tea?');
  assert.ok(!JSON.stringify(inbox).includes(marissa.id));
});

// ---------------------------------------------------------------------------- the address
test('address: the person, their santa and admins only', async () => {
  const recipientOf = new Map();
  for (const m of everyone) recipientOf.set(m.id, (await m.client.get(`/api/groups/${fam.groupId}/gift`)).body.gift.recipient.id);

  for (const target of everyone) {
    const addr = addressOf(target.name);
    // The person themselves.
    assert.equal((await target.client.get('/api/me')).body.me.address, addr);
    for (const viewer of everyone) {
      if (viewer.id === target.id) continue;
      const isSanta = recipientOf.get(viewer.id) === target.id;
      const gift = (await viewer.client.get(`/api/groups/${fam.groupId}/gift`)).body;
      const list = await members(viewer.client);
      const one = (await viewer.client.get(`/api/groups/${fam.groupId}/members/${target.id}`)).body;
      const meJson = JSON.stringify((await viewer.client.get('/api/me')).body);
      const seen = [JSON.stringify(gift), JSON.stringify(list), JSON.stringify(one), meJson].some((j) => j.includes(JSON.stringify(addr).slice(1, -1)));
      assert.equal(seen, isSanta, `${viewer.name} ${isSanta ? 'should' : 'must not'} see ${target.name}'s address`);
      if (isSanta) assert.equal(gift.gift.recipient.shipTo, addr);
    }
  }

  // Admins see it in the Workshop.
  const marissa = byName('Marissa');
  const adminView = (await fam.admin.get(`/api/admin/people/${marissa.id}`)).body.person;
  assert.equal(adminView.address, addressOf('Marissa'));
  assert.ok(Array.isArray(adminView.wishlists));
  // Non-admins can't use the admin route to get it.
  assert.equal((await byName('Luke').client.get(`/api/admin/people/${marissa.id}`)).status, 403);
  // The admin's pairing views still never carry it, nor pairings.
  assert.ok(!JSON.stringify((await fam.admin.get(`/api/admin/groups/${fam.groupId}`)).body).includes('Holly Lane'));
});

test('address is tidied and optional', async () => {
  const luke = byName('Luke').client;
  const r = await luke.patch('/api/me/profile', { shippingAddress: '  Luke Foreman  \r\n\r\n  4  Elm   St\n\nApt 2  ' });
  assert.equal(r.body.me.address, 'Luke Foreman\n4 Elm St\nApt 2');
  const cleared = await luke.patch('/api/me/profile', { shippingAddress: '   ' });
  assert.equal(cleared.body.me.address, null);
  await luke.patch('/api/me/profile', { shippingAddress: addressOf('Luke') });
});
