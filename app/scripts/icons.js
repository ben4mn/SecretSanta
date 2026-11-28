// Renders the app icons from client/public/icons/favicon.svg. Run: node scripts/icons.js
import fs from 'node:fs';
import sharp from 'sharp';

const dir = 'client/public/icons';
const svg = fs.readFileSync(`${dir}/favicon.svg`);
// Square (no rounded corners) for iOS and maskable: platforms apply their own mask.
const square = Buffer.from(svg.toString().replace('rx="112"', 'rx="0"'));
const maskable = Buffer.from(square.toString().replace('<g transform="rotate(-9 256 300)">', '<g transform="translate(51 40) scale(0.8) rotate(-9 256 300)">'));

await sharp(svg, { density: 300 }).resize(192, 192).png().toFile(`${dir}/icon-192.png`);
await sharp(svg, { density: 300 }).resize(512, 512).png().toFile(`${dir}/icon-512.png`);
await sharp(maskable, { density: 300 }).resize(512, 512).png().toFile(`${dir}/icon-maskable-512.png`);
await sharp(square, { density: 300 }).resize(180, 180).png().toFile(`${dir}/apple-touch-icon.png`);
await sharp(square, { density: 300 }).resize(96, 96).png().toFile(`${dir}/badge-96.png`);
console.log('icons written');
