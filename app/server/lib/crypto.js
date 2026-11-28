import crypto from 'node:crypto';

export const newId = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');
export const newToken = () => crypto.randomBytes(32).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function keyBuf(key) {
  const buf = /^[0-9a-f]{64}$/i.test(key) ? Buffer.from(key, 'hex') : Buffer.from(key, 'base64');
  if (buf.length !== 32) throw new Error('PAIRING_KEY must be 32 bytes (64 hex chars or base64).');
  return buf;
}

/** AES-256-GCM. Output: base64url(iv | tag | ciphertext). `aad` binds the ciphertext to its row. */
export function seal(key, plaintext, aad = '') {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyBuf(key), iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(String(plaintext), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}

export function open(key, sealed, aad = '') {
  const raw = Buffer.from(sealed, 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', keyBuf(key), raw.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}
