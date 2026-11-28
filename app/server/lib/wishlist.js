import net from 'node:net';

export const MAX_WISHLISTS = 5;
export const MAX_WISHLIST_URL = 600;
export const MAX_WISHLIST_LABEL = 40;

// Stores we recognise, by registrable domain. A host matches when it IS the domain or ends in
// ".domain", so "amazon.com.evil.net" never passes as Amazon.
const STORES = [
  ['amazon', ['amazon.com', 'amazon.ca', 'amazon.co.uk', 'amazon.com.au', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.co.jp', 'amazon.in', 'amazon.com.mx', 'amzn.to', 'amzn.com', 'a.co']],
  ['target', ['target.com', 'tgt.gifts']],
  ['etsy', ['etsy.com', 'etsy.me']],
  ['walmart', ['walmart.com', 'walmart.ca']],
];

export function storeOf(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  for (const [store, domains] of STORES) if (domains.some((d) => host === d || host.endsWith(`.${d}`))) return store;
  return null;
}

/** A wishlist link must be a plain https URL to a public-looking host. Returns the cleaned URL or null. */
export function normaliseWishlistUrl(input) {
  if (typeof input !== 'string') return null;
  let s = input.trim();
  if (!s || s.length > MAX_WISHLIST_URL) return null;
  if (/\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`; // "amazon.com/hz/wishlist/..." pasted without a scheme
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '443') return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return null;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || /^\.|\.$/.test(host)) return null;
  if (/(^|\.)(localhost|local|internal|lan|home)$/i.test(host)) return null;
  const out = u.toString();
  return out.length > MAX_WISHLIST_URL ? null : out;
}

const cleanLabel = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, MAX_WISHLIST_LABEL) : null;
};

/**
 * Validate a whole list from the client. Returns { links } or { error, index }.
 * Blank rows are dropped; duplicates are dropped; more than MAX_WISHLISTS is an error.
 */
export function parseWishlists(input) {
  if (!Array.isArray(input)) return { error: 'Send the list of links.' };
  const links = [];
  const seen = new Set();
  for (let i = 0; i < input.length; i++) {
    const row = input[i];
    if (!row || typeof row !== 'object') return { error: 'That link looks wrong.', index: i };
    const raw = typeof row.url === 'string' ? row.url.trim() : row.url;
    if (!raw) { if (!cleanLabel(row.label)) continue; return { error: 'Paste the link for this list.', index: i }; }
    const url = normaliseWishlistUrl(raw);
    if (!url) return { error: 'That link doesn’t look right. It needs to be a whole https:// web address.', index: i };
    if (seen.has(url)) continue;
    seen.add(url);
    links.push({ url, label: cleanLabel(row.label) });
  }
  if (links.length > MAX_WISHLISTS) return { error: `Up to ${MAX_WISHLISTS} lists, please. Pick your favourites.` };
  return { links };
}
