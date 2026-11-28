// DEV/TEST ONLY: a software passkey authenticator.
//
// It produces real WebAuthn responses (P-256 keys, "none" attestation, user-verified flags)
// so the server's normal verification code runs unchanged. Used by the test suite, and by the
// browser in development when DEV_VIRTUAL_AUTHENTICATOR=1 (the server refuses to start with
// that flag in production and only serves this file when it's on).
//
// Works in Node 22 (globalThis.crypto) and browsers.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

const b64u = {
  encode(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = '';
    for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(str) {
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const u32 = (n) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const sha256 = async (bytes) => new Uint8Array(await subtle.digest('SHA-256', bytes));

// Minimal CBOR encoder: unsigned/negative ints, byte strings, text strings, maps.
function cborHead(major, n) {
  if (n < 24) return new Uint8Array([(major << 5) | n]);
  if (n < 256) return new Uint8Array([(major << 5) | 24, n]);
  if (n < 65536) return new Uint8Array([(major << 5) | 25, n >> 8, n & 255]);
  return concat(new Uint8Array([(major << 5) | 26]), u32(n));
}
function cbor(v) {
  if (typeof v === 'number') return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v);
  if (v instanceof Uint8Array) return concat(cborHead(2, v.length), v);
  if (typeof v === 'string') { const b = enc.encode(v); return concat(cborHead(3, b.length), b); }
  const entries = v instanceof Map ? [...v.entries()] : Object.entries(v);
  return concat(cborHead(5, entries.length), ...entries.flatMap(([k, val]) => [cbor(k), cbor(val)]));
}

// WebCrypto ECDSA signatures are raw r||s; WebAuthn wants ASN.1 DER.
function rawToDer(raw) {
  const int = (b) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    let v = b.slice(i);
    if (v[0] & 0x80) v = concat(new Uint8Array([0]), v);
    return concat(new Uint8Array([0x02, v.length]), v);
  };
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

export function memoryStore() {
  let list = [];
  return { load: () => list, save: (l) => { list = l; } };
}

export function localStorageStore(key = 'santa:dev-passkeys') {
  return {
    load: () => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } },
    save: (l) => localStorage.setItem(key, JSON.stringify(l)),
  };
}

export function createSoftAuthenticator({ store = memoryStore(), origin } = {}) {
  const originOf = () => origin || globalThis.location?.origin;

  async function create(options) {
    const rpId = options.rp?.id || new URL(originOf()).hostname;
    const keys = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await subtle.exportKey('jwk', keys.privateKey);
    const credId = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const clientDataJSON = enc.encode(JSON.stringify({ type: 'webauthn.create', challenge: options.challenge, origin: originOf(), crossOrigin: false }));
    const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, b64u.decode(jwk.x)], [-3, b64u.decode(jwk.y)]]));
    const authData = concat(
      await sha256(enc.encode(rpId)),
      new Uint8Array([0x45]), // UP | UV | AT
      u32(0),
      new Uint8Array(16), // AAGUID
      new Uint8Array([0, credId.length]), credId,
      cose,
    );
    const attestationObject = cbor({ fmt: 'none', attStmt: {}, authData });
    const id = b64u.encode(credId);
    const list = store.load().filter((c) => c.id !== id);
    list.push({ id, rpId, userHandle: options.user?.id, userName: options.user?.name, displayName: options.user?.displayName, jwk, counter: 0, createdAt: Date.now() });
    store.save(list);
    return {
      id, rawId: id, type: 'public-key',
      response: { clientDataJSON: b64u.encode(clientDataJSON), attestationObject: b64u.encode(attestationObject), transports: ['internal'] },
      clientExtensionResults: {}, authenticatorAttachment: 'platform',
    };
  }

  /** `prefer` (optional): userName or displayName to pick when several passkeys exist. */
  async function get(options, { prefer } = {}) {
    const rpId = options.rpId || new URL(originOf()).hostname;
    let candidates = store.load().filter((c) => c.rpId === rpId);
    if (options.allowCredentials?.length) {
      const allowed = new Set(options.allowCredentials.map((c) => c.id));
      candidates = candidates.filter((c) => allowed.has(c.id));
    }
    if (!candidates.length) throw Object.assign(new Error('No dev passkey stored for this site.'), { name: 'NotAllowedError' });
    const pick = (prefer && candidates.find((c) => c.userName === prefer || c.displayName === prefer)) || candidates.sort((a, b) => b.createdAt - a.createdAt)[0];
    pick.counter += 1;
    store.save(store.load().map((c) => (c.id === pick.id ? pick : c)));
    const clientDataJSON = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge: options.challenge, origin: originOf(), crossOrigin: false }));
    const authenticatorData = concat(await sha256(enc.encode(rpId)), new Uint8Array([0x05]), u32(pick.counter));
    const key = await subtle.importKey('jwk', pick.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const raw = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, concat(authenticatorData, await sha256(clientDataJSON))));
    return {
      id: pick.id, rawId: pick.id, type: 'public-key',
      response: {
        clientDataJSON: b64u.encode(clientDataJSON), authenticatorData: b64u.encode(authenticatorData),
        signature: b64u.encode(rawToDer(raw)), userHandle: pick.userHandle,
      },
      clientExtensionResults: {}, authenticatorAttachment: 'platform',
    };
  }

  return { create, get, list: () => store.load() };
}

// In the browser, expose it for the app's passkey helper to pick up.
if (typeof window !== 'undefined') {
  window.__santaSoftAuthenticator = createSoftAuthenticator({ store: localStorageStore() });
}
