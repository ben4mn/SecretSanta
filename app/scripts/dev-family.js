// DEV ONLY: fills a local dev server with family members who have joined via real passkey
// ceremonies (software authenticator), with profiles, photos and ideas. Prints the dev passkeys
// as JSON so they can be loaded into a browser's localStorage for walkthroughs.
// Usage: node --env-file=.env scripts/dev-family.js > /tmp/passkeys.json
import sharp from 'sharp';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { createServices } from '../server/services.js';
import { createSoftAuthenticator, memoryStore } from '../shared/soft-authenticator.js';

const config = loadConfig();
if (config.production) throw new Error('dev only');
const db = openDb(config.dbPath);
const svc = createServices(db, config, { pushOnce: async () => {}, push: async () => {} });
const store = memoryStore();
const auth = createSoftAuthenticator({ store, origin: config.origin });
const base = config.origin;

async function call(cookie, method, path, body, isForm) {
  const res = await fetch(base + '/api' + path, {
    method, headers: { origin: base, ...(cookie ? { cookie } : {}), ...(isForm ? {} : { 'content-type': 'application/json' }) },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
  return { json, setCookie: res.headers.get('set-cookie') };
}

async function portrait(skin, hair, shirt, bg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${bg}"/>
  <ellipse cx="300" cy="300" rx="150" ry="175" fill="${hair}"/><ellipse cx="300" cy="320" rx="112" ry="138" fill="${skin}"/>
  <path d="M190 260 Q300 140 410 260 Q300 200 190 260Z" fill="${hair}"/><circle cx="262" cy="315" r="9" fill="#2b2118"/><circle cx="338" cy="315" r="9" fill="#2b2118"/>
  <path d="M265 375 Q300 405 335 375" stroke="#9e4a3a" stroke-width="7" fill="none" stroke-linecap="round"/><ellipse cx="300" cy="640" rx="230" ry="200" fill="${shirt}"/></svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

const FAMILY = {
  Eryn: { about: 'Teaches third grade, runs on iced coffee and true crime podcasts.', instagram: 'eryn.reads', sizeShirt: 'M', sizeShoe: '8', favColours: 'Sage, cream', favSnacks: 'Sour gummies', favStores: 'Target, Anthropologie', pleaseNo: 'Scented candles (allergic!)', shippingAddress: 'Eryn Foreman\n418 Maple Ave, Apt 3\nMadison, WI 53703',
    wishlists: [{ url: 'https://www.amazon.com/hz/wishlist/ls/2EXAMPLE0ERYN', label: 'Books to read' }, { url: 'https://www.target.com/gift-registry/gift/eryn-example' }], photo: ['#e8b996', '#3b2417', '#a3282b', '#c9d6c4'],
    ideas: [{ title: 'Fair Isle wool hat', url: 'https://en.wikipedia.org/wiki/Fair_Isle', price: '$40', starred: true }, { title: 'A good audiobook credit', price: '$15' }, { title: 'Hand cream that isn’t scented', note: 'Unscented only please' }] },
  Bruce: { shippingAddress: 'Bruce Foreman\n77 Cedar Ridge Rd\nAnn Arbor, MI 48104', wishlists: [{ url: 'https://www.walmart.com/lists/shared/dad-example' }], about: 'Grill master. Will explain the history of any tool you hand him.', sizeShirt: 'XL', sizePants: '36×32', sizeShoe: '11', favSnacks: 'Beef jerky, black licorice', favStores: 'Home Depot, Cabela’s', photo: ['#d9a07c', '#8a8a8a', '#1f4a3a', '#e9d8b4'],
    ideas: [{ title: 'Meat thermometer, the instant kind', price: '$35', starred: true }, { title: 'The Hobbit (illustrated)', url: 'https://bookshop.org/p/books/the-hobbit-j-r-r-tolkien/7085585', price: '$30' }] },
  Alora: { wishlists: [{ url: 'https://www.etsy.com/people/mom-example/favorites', label: 'Garden things' }, { url: 'https://bookshop.org/lists/mom-example' }], about: 'Gardener, baker, keeper of the family recipes.', favColours: 'Cardinal red', favSnacks: 'Dark chocolate almonds', pleaseNo: 'More kitchen gadgets, the drawer is full', photo: ['#f0c8a8', '#b06a3a', '#7c2427', '#f3e7d0'],
    ideas: [{ title: 'Heirloom seed collection', price: '$25' }, { title: 'Linen apron', price: '$45', starred: true }] },
  Luke: { about: 'Climbs things. Brews beer. Owns too many hats.', instagram: 'luke4mn', sizeShirt: 'L', sizeShoe: '10.5', photo: ['#c98d6a', '#2b2118', '#23364b', '#d9c08b'], ideas: [{ title: 'Chalk bag', price: '$20' }] },
  Tat: { about: 'Yoga in the morning, horror movies at night.', sizeRing: '6', favColours: 'Black, gold', photo: ['#e2b08e', '#5a3a26', '#5d7f61', '#ecd9ad'], ideas: [] },
  Storm: { about: '', photo: null, ideas: [] },
};

const out = [];
for (const [name, p] of Object.entries(FAMILY)) {
  const person = db.prepare('SELECT * FROM people WHERE name = ? AND removed_at IS NULL').get(name);
  if (!person) continue;
  if (db.prepare('SELECT 1 FROM credentials WHERE person_id = ?').get(person.id)) { console.error(`${name} already joined, skipping`); continue; }
  const { token } = svc.createInvite(person.id);
  const o = await call(null, 'POST', `/auth/invite/${token}/options`);
  const response = await auth.create(o.json.options);
  const v = await call(null, 'POST', `/auth/invite/${token}/verify`, { ceremonyId: o.json.ceremonyId, response });
  const cookie = v.setCookie.split(';')[0];
  const { photo, ideas, wishlists, ...profile } = p;
  await call(cookie, 'PATCH', '/me/profile', profile);
  if (photo) {
    const fd = new FormData();
    fd.append('photo', new Blob([await portrait(...photo)], { type: 'image/jpeg' }), 'p.jpg');
    await call(cookie, 'POST', '/me/photo', fd, true);
  }
  for (const idea of ideas) await call(cookie, 'POST', '/me/ideas', idea);
  if (wishlists) await call(cookie, 'PUT', '/me/wishlists', { links: wishlists });
  console.error(`${name} joined`);
}
// Nick: invited, not opened.
const nick = db.prepare("SELECT id FROM people WHERE name = 'Nick'").get();
if (nick && !db.prepare('SELECT 1 FROM invites WHERE person_id = ?').get(nick.id)) svc.createInvite(nick.id);
out.push(...store.load());
console.log(JSON.stringify(out));
