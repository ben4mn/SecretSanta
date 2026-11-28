// Each person gets their own wrapping paper, generated from their id. Same id, same paper, forever.

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [paper, ink, accent]
export const COLORWAYS = [
  ['#9e2a2b', '#f4e6cc', '#e0b765'], // wax red
  ['#1f4a3a', '#f1e4c8', '#c8443a'], // evergreen
  ['#c49a6c', '#8f2426', '#24503f'], // kraft
  ['#f3e7d0', '#2d5a47', '#a8302e'], // cream
  ['#23364b', '#f0dfb8', '#d2a54f'], // midnight
  ['#c7952f', '#7d1f22', '#f5e9cf'], // mustard
  ['#5d7f61', '#f5ead2', '#a3282b'], // sage
  ['#7c2427', '#e9c98d', '#f4e6cc'], // cranberry
];

const MOTIFS = {
  dots: (i, a, s) => `<circle cx="${s / 4}" cy="${s / 4}" r="${s / 12}" fill="${i}"/><circle cx="${(3 * s) / 4}" cy="${(3 * s) / 4}" r="${s / 12}" fill="${i}"/><circle cx="${(3 * s) / 4}" cy="${s / 4}" r="${s / 28}" fill="${a}"/><circle cx="${s / 4}" cy="${(3 * s) / 4}" r="${s / 28}" fill="${a}"/>`,
  candy: (i, a, s) => `<path d="M${-s / 2} ${s} L${s} ${-s / 2} M0 ${s * 1.5} L${s * 1.5} 0 M${-s} ${s / 2} L${s / 2} ${-s}" stroke="${i}" stroke-width="${s / 5}"/><path d="M${-s / 4} ${s * 1.25} L${s * 1.25} ${-s / 4} M${s / 4} ${s * 1.75} L${s * 1.75} ${s / 4}" stroke="${a}" stroke-width="${s / 18}"/>`,
  stars: (i, a, s) => star(s / 4, s / 4, s / 7, i) + star((3 * s) / 4, (3 * s) / 4, s / 10, a) + `<circle cx="${(3 * s) / 4}" cy="${s / 4}" r="${s / 40}" fill="${i}"/><circle cx="${s / 4}" cy="${(3 * s) / 4}" r="${s / 40}" fill="${i}"/>`,
  trees: (i, a, s) => tree(s / 4, s * 0.42, s / 5, i) + tree((3 * s) / 4, s * 0.92, s / 5, i) + `<circle cx="${(3 * s) / 4}" cy="${s * 0.2}" r="${s / 36}" fill="${a}"/><circle cx="${s / 4}" cy="${s * 0.7}" r="${s / 36}" fill="${a}"/>`,
  snow: (i, a, s) => flake(s / 4, s / 4, s / 7, i) + flake((3 * s) / 4, (3 * s) / 4, s / 9, i) + `<circle cx="${(3 * s) / 4}" cy="${s / 4}" r="${s / 40}" fill="${a}"/>`,
  gingham: (i, a, s) => `<rect width="${s / 2}" height="${s}" fill="${i}" opacity=".35"/><rect width="${s}" height="${s / 2}" fill="${i}" opacity=".35"/><rect width="${s / 2}" height="${s / 2}" fill="${i}" opacity=".35"/>`,
  holly: (i, a, s) => holly(s / 4, s / 4, s / 6, i, a) + holly((3 * s) / 4, (3 * s) / 4, s / 6, i, a),
  zigzag: (i, a, s) => `<path d="M0 ${s / 3} l${s / 4} ${-s / 6} l${s / 4} ${s / 6} l${s / 4} ${-s / 6} l${s / 4} ${s / 6}" fill="none" stroke="${i}" stroke-width="${s / 16}" stroke-linejoin="round"/><path d="M0 ${(5 * s) / 6} l${s / 4} ${-s / 6} l${s / 4} ${s / 6} l${s / 4} ${-s / 6} l${s / 4} ${s / 6}" fill="none" stroke="${a}" stroke-width="${s / 30}"/>`,
};
const MOTIF_NAMES = Object.keys(MOTIFS);

function star(cx, cy, r, fill) {
  let d = '';
  for (let k = 0; k < 10; k++) {
    const rad = k % 2 ? r * 0.45 : r;
    const ang = (Math.PI / 5) * k - Math.PI / 2;
    d += `${k ? 'L' : 'M'}${(cx + rad * Math.cos(ang)).toFixed(1)} ${(cy + rad * Math.sin(ang)).toFixed(1)}`;
  }
  return `<path d="${d}Z" fill="${fill}"/>`;
}
function tree(cx, base, w, fill) {
  return `<path d="M${cx} ${base - w * 1.6} L${cx + w / 2} ${base - w * 0.2} L${cx + w * 0.12} ${base - w * 0.2} L${cx + w * 0.12} ${base} L${cx - w * 0.12} ${base} L${cx - w * 0.12} ${base - w * 0.2} L${cx - w / 2} ${base - w * 0.2} Z" fill="${fill}"/>`;
}
function flake(cx, cy, r, stroke) {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const ang = (Math.PI / 3) * k;
    const x = cx + r * Math.cos(ang); const y = cy + r * Math.sin(ang);
    d += `M${cx} ${cy}L${x.toFixed(1)} ${y.toFixed(1)}`;
    const bx = cx + r * 0.6 * Math.cos(ang); const by = cy + r * 0.6 * Math.sin(ang);
    for (const off of [-0.6, 0.6]) d += `M${bx.toFixed(1)} ${by.toFixed(1)}L${(bx + r * 0.3 * Math.cos(ang + off)).toFixed(1)} ${(by + r * 0.3 * Math.sin(ang + off)).toFixed(1)}`;
  }
  return `<path d="${d}" stroke="${stroke}" stroke-width="${(r / 7).toFixed(1)}" stroke-linecap="round" fill="none"/>`;
}
function holly(cx, cy, r, leaf, berry) {
  return `<path d="M${cx} ${cy} q${-r * 0.5} ${-r * 0.9} ${-r * 1.1} ${-r * 0.3} q${r * 0.3} ${r * 0.5} ${r * 1.1} ${r * 0.3}Z M${cx} ${cy} q${r * 0.5} ${-r * 0.9} ${r * 1.1} ${-r * 0.3} q${-r * 0.3} ${r * 0.5} ${-r * 1.1} ${r * 0.3}Z" fill="${leaf}"/><circle cx="${cx - r * 0.15}" cy="${cy + r * 0.15}" r="${r * 0.2}" fill="${berry}"/><circle cx="${cx + r * 0.18}" cy="${cy + r * 0.2}" r="${r * 0.2}" fill="${berry}"/>`;
}

const cache = new Map();

/** { paper, ink, accent, motif, css } where css is a background-image value. */
export function paperFor(id = 'x', size = 36) {
  const key = `${id}:${size}`;
  if (cache.has(key)) return cache.get(key);
  const r = rng(hash(String(id)));
  const [paper, ink, accent] = COLORWAYS[Math.floor(r() * COLORWAYS.length)];
  const motif = MOTIF_NAMES[Math.floor(r() * MOTIF_NAMES.length)];
  const s = size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><rect width="${s}" height="${s}" fill="${paper}"/>${MOTIFS[motif](ink, accent, s)}</svg>`;
  const out = { paper, ink, accent, motif, css: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` };
  cache.set(key, out);
  return out;
}
