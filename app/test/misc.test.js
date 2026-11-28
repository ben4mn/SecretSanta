import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import { isPrivateIp, normaliseUrl, parseMeta, unfurl } from '../server/lib/unfurl.js';
import { sniffImage } from '../server/lib/images.js';
import { zonedToUtc, sleepsToChristmas, localDate } from '../server/lib/time.js';
import { seal, open } from '../server/lib/crypto.js';
import { seed } from '../server/seed.js';
import { createScheduler } from '../server/scheduler.js';
import { makeApp, family } from './helpers.js';

const ctx = makeApp();
after(() => ctx.cleanup());

test('SSRF guard blocks private and odd addresses', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.68.69', '172.16.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '151.101.1.1', '2606:4700::1111']) assert.ok(!isPrivateIp(ip), ip);
  assert.equal(normaliseUrl('ftp://x.com/a'), null);
  assert.equal(normaliseUrl('http://user:pw@x.com'), null);
  assert.equal(normaliseUrl('https://x.com:8080/'), null);
  assert.equal(normaliseUrl('amazon.com/dp/123'), 'https://amazon.com/dp/123');

  // A real local server is never fetched, directly or by name.
  let hits = 0;
  const srv = http.createServer((req, res) => { hits++; res.setHeader('content-type', 'text/html'); res.end('<meta property="og:title" content="secret">'); });
  await new Promise((r) => srv.listen(80, '127.0.0.1', r).on('error', () => r()));
  assert.deepEqual(await unfurl('http://127.0.0.1/'), { title: null, image: null });
  assert.deepEqual(await unfurl('http://localhost.localdomain/'), { title: null, image: null });
  srv.close();
  assert.equal(hits, 0);
});

test('og tags are parsed and images must be https', () => {
  const html = '<head><title>Fallback</title><meta property="og:title" content="Wool &amp; Socks"><meta property="og:image" content="/img.jpg"></head>';
  assert.deepEqual(parseMeta(html, 'https://shop.example/p/1'), { title: 'Wool & Socks', image: 'https://shop.example/img.jpg' });
  assert.equal(parseMeta('<meta property="og:image" content="http://x.com/a.jpg">', 'https://x.com').image, null);
});

test('image sniffing and EXIF stripping', async () => {
  assert.equal(sniffImage(Buffer.from('not an image at all')), null);
  const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#a33' } })
    .withExif({ IFD0: { Make: 'TestCam', Artist: 'Secret' } }).jpeg().toBuffer();
  assert.equal(sniffImage(jpeg), 'jpeg');
  const { saveProfilePhoto } = await import('../server/lib/images.js');
  const name = await saveProfilePhoto(jpeg, ctx.config.uploadsDir);
  const meta = await sharp(`${ctx.config.uploadsDir}/${name}`).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, 640);
  assert.equal(meta.height, 640);
  assert.equal(meta.exif, undefined);
});

test('time zone helpers', () => {
  assert.equal(zonedToUtc('America/Chicago', '2026-12-01', '19:00').toISOString(), '2026-12-02T01:00:00.000Z');
  assert.equal(zonedToUtc('America/Chicago', '2026-07-01', '19:00').toISOString(), '2026-07-02T00:00:00.000Z');
  assert.equal(localDate('America/Chicago', new Date('2026-12-25T05:30:00Z')), '2026-12-24');
  assert.equal(sleepsToChristmas('America/Chicago', new Date('2026-11-28T18:00:00Z')).sleeps, 27);
  assert.equal(sleepsToChristmas('America/Chicago', new Date('2026-12-25T18:00:00Z')).sleeps, 0);
  assert.equal(sleepsToChristmas('America/Chicago', new Date('2026-12-26T18:00:00Z')).sleeps, 364);
});

test('pairing encryption is authenticated and bound to its row', () => {
  const k = 'b'.repeat(64);
  const s = seal(k, 'person-1', 'pairing:g:a');
  assert.equal(open(k, s, 'pairing:g:a'), 'person-1');
  assert.throws(() => open(k, s, 'pairing:g:b'));
});

test('seed is idempotent and puts Ben in both groups', () => {
  const quiet = () => {};
  const db = makeApp().db;
  seed(db, { log: quiet });
  seed(db, { log: quiet });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM people').get().n, 10);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM groups').get().n, 2);
  const ben = db.prepare("SELECT * FROM people WHERE name = 'Ben'").get();
  assert.equal(ben.is_admin, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memberships WHERE person_id = ?').get(ben.id).n, 2);
  assert.equal(db.prepare("SELECT budget FROM groups WHERE name = 'The Boys'").get().budget, 50);
});

test('scheduled draw runs when its time comes', async () => {
  const app2 = makeApp();
  const fam = await family(app2.app, ['A', 'B']);
  await fam.admin.patch(`/api/admin/groups/${fam.groupId}`, { drawDate: '2020-01-01', drawTime: '09:00' });
  const sched = createScheduler({ db: app2.db, config: app2.config, svc: app2.svc, notifier: app2.notifier, log: { warn() {}, error() {} } });
  await sched.tick();
  const g = (await fam.admin.get(`/api/admin/groups/${fam.groupId}`)).body.group;
  assert.ok(g.drawnAt);
  assert.ok(app2.notifier.sent.some((s) => s.payload.title.includes('names are drawn')));
  app2.cleanup();
});
