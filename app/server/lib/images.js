import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { newId } from './crypto.js';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Identify an image by its magic bytes. Returns 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | null. */
export function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') return 'gif';
  if (buf.toString('ascii', 4, 8) === 'ftyp' && /^(heic|heix|mif1|msf1|avif)/.test(buf.toString('ascii', 8, 12))) return 'heic';
  return null;
}

/** Square-crop, resize to 640px webp, apply orientation, drop all metadata (EXIF/GPS). */
export async function saveProfilePhoto(buf, uploadsDir) {
  const kind = sniffImage(buf);
  if (!kind) throw Object.assign(new Error('That file is not a photo we can read. Try a JPEG or PNG.'), { status: 415 });
  fs.mkdirSync(uploadsDir, { recursive: true });
  const name = `${newId(12)}.webp`;
  await sharp(buf, { failOn: 'error', limitInputPixels: 50_000_000 })
    .rotate()
    .resize(640, 640, { fit: 'cover', position: 'attention' })
    .webp({ quality: 82 })
    .toFile(path.join(uploadsDir, name));
  return name;
}

export function deletePhoto(uploadsDir, name) {
  if (!name || !/^[\w-]+\.webp$/.test(name)) return;
  fs.rm(path.join(uploadsDir, name), { force: true }, () => {});
}
