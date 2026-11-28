import dns from 'node:dns';
import net from 'node:net';
import { Agent, fetch } from 'undici';

/** True for loopback, private, link-local, CGNAT, multicast, unspecified and similar ranges. */
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0)
      || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === '::' || v === '::1') return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (v.startsWith('::ffff:')) return true;
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v) || v.startsWith('64:ff9b:') || v.startsWith('2001:db8');
  }
  return true;
}

// The check runs at connect time (inside the socket lookup), so redirects and DNS rebinding
// can't sneak a request onto the LAN.
function guardedLookup(allowPrivate) {
  return (hostname, options, cb) => {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return cb(err);
      const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: options.family }];
      const bad = !allowPrivate && list.find((a) => isPrivateIp(a.address));
      if (bad) return cb(Object.assign(new Error(`Blocked private address for ${hostname}`), { code: 'EBLOCKED' }));
      if (options.all) return cb(null, list);
      cb(null, list[0].address, list[0].family);
    });
  };
}

const agents = new Map();
function agentFor(allowPrivate) {
  if (!agents.has(allowPrivate)) agents.set(allowPrivate, new Agent({ connect: { lookup: guardedLookup(allowPrivate), timeout: 4000 } }));
  return agents.get(allowPrivate);
}

export function normaliseUrl(input) {
  if (!input) return null;
  let s = String(input).trim();
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol)) return null;
  if (u.username || u.password) return null;
  if (u.port && !['80', '443'].includes(u.port)) return null;
  if (!u.hostname.includes('.') && !net.isIP(u.hostname)) return null;
  return u.toString();
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim();

export function parseMeta(html, baseUrl) {
  const meta = (prop) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i');
    const tag = html.match(re)?.[0];
    return tag?.match(/content=["']([^"']*)["']/i)?.[1];
  };
  let title = meta('og:title') || meta('twitter:title') || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  let image = meta('og:image') || meta('og:image:url') || meta('twitter:image');
  title = title ? decode(title).slice(0, 200) : null;
  if (image) {
    try {
      const u = new URL(decode(image), baseUrl);
      image = u.protocol === 'https:' ? u.toString() : null;
    } catch { image = null; }
  }
  return { title, image: image || null };
}

/** Fetch og:title / og:image for a URL. Never throws; returns {title:null,image:null} on any problem. */
export async function unfurl(url, { allowPrivate = false, timeoutMs = 4000 } = {}) {
  const empty = { title: null, image: null };
  const target = normaliseUrl(url);
  if (!target) return empty;
  const host = new URL(target).hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate && net.isIP(host) && isPrivateIp(host)) return empty;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    let current = target;
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(current, {
        dispatcher: agentFor(allowPrivate),
        redirect: 'manual',
        signal: ac.signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; GiftTagBot/1.0)', accept: 'text/html,application/xhtml+xml' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = normaliseUrl(new URL(res.headers.get('location'), current).toString());
        await res.body?.cancel();
        if (!next) return empty;
        current = next;
        continue;
      }
      if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) { await res.body?.cancel(); return empty; }
      // Read at most 512 KB: <head> is all we need.
      const reader = res.body.getReader();
      let html = '';
      const dec = new TextDecoder();
      while (html.length < 512_000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += dec.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      await reader.cancel().catch(() => {});
      return parseMeta(html, current);
    }
    return empty;
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
}
