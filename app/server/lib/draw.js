import crypto from 'node:crypto';

export class DrawError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DrawError';
  }
}

const rand = (n) => crypto.randomInt(n);
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Draw names.
 * @param {string[]} people  ids
 * @param {Array<[string,string]>} exclusions  undirected pairs that must not draw each other
 * @param {Array<[string,string]>} forbidden  directed giver->recipient pairs to avoid (e.g. last year)
 * @returns {Map<string,string>} giver -> recipient
 *
 * Strategy: prefer a single loop (A->B->C->...->A) so nobody's exchange is a closed pair.
 * Randomised depth-first search, which is exhaustive for family-sized groups, so a failure is
 * a proof that no single loop exists. Then fall back to any derangement. Then give a clear error.
 */
export function drawNames(people, exclusions = [], forbidden = [], { stepBudget = 2_000_000, nameOf = (id) => id } = {}) {
  const ids = [...new Set(people)];
  if (ids.length < 2) throw new DrawError('A draw needs at least two people.');
  if (ids.length === 2 && exclusions.length) throw new DrawError('These two people are excluded from each other, so there is no one left to draw.');

  const blocked = new Set();
  for (const [a, b] of exclusions) { blocked.add(`${a}>${b}`); blocked.add(`${b}>${a}`); }
  for (const [g, r] of forbidden) blocked.add(`${g}>${r}`);
  const ok = (g, r) => g !== r && !blocked.has(`${g}>${r}`);

  // Fast impossibility checks with names the admin understands.
  for (const g of ids) {
    if (!ids.some((r) => ok(g, r))) throw new DrawError(`${nameOf(g)} has nobody they're allowed to draw.`);
    if (!ids.some((x) => ok(x, g))) throw new DrawError(`Nobody is allowed to draw ${nameOf(g)}.`);
  }

  let steps = 0;
  const order = shuffle(ids);

  // 1. Single loop (Hamiltonian cycle), randomised DFS.
  const start = order[0];
  const path = [start];
  const used = new Set([start]);
  const cycle = () => {
    if (++steps > stepBudget) return false;
    const last = path[path.length - 1];
    if (path.length === ids.length) return ok(last, start);
    for (const next of shuffle(ids)) {
      if (used.has(next) || !ok(last, next)) continue;
      used.add(next); path.push(next);
      if (cycle()) return true;
      used.delete(next); path.pop();
    }
    return false;
  };
  if (cycle()) {
    const m = new Map();
    path.forEach((g, i) => m.set(g, path[(i + 1) % path.length]));
    return m;
  }

  // 2. Any derangement (several smaller loops), randomised DFS.
  steps = 0;
  const assign = new Map();
  const taken = new Set();
  const givers = shuffle(ids);
  const derange = (i) => {
    if (++steps > stepBudget) return false;
    if (i === givers.length) return true;
    const g = givers[i];
    for (const r of shuffle(ids)) {
      if (taken.has(r) || !ok(g, r)) continue;
      assign.set(g, r); taken.add(r);
      if (derange(i + 1)) return true;
      assign.delete(g); taken.delete(r);
    }
    return false;
  };
  if (derange(0)) return assign;

  throw new DrawError('These exclusions make a fair draw impossible. Remove an exclusion or add someone to the group.');
}

/** Check a result: everyone gives once, receives once, never to themselves or a blocked person. */
export function isValidDraw(people, result, exclusions = [], forbidden = []) {
  if (result.size !== people.length) return false;
  const recipients = new Set(result.values());
  if (recipients.size !== people.length) return false;
  const bad = new Set([...exclusions.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]), ...forbidden.map(([g, r]) => `${g}>${r}`)]);
  for (const p of people) {
    const r = result.get(p);
    if (!r || r === p || !recipients.has(r) || bad.has(`${p}>${r}`)) return false;
  }
  return true;
}

/** Number of separate loops in a result (1 = everyone in one big circle). */
export function loopCount(result) {
  const seen = new Set();
  let loops = 0;
  for (const start of result.keys()) {
    if (seen.has(start)) continue;
    loops++;
    let cur = start;
    while (!seen.has(cur)) { seen.add(cur); cur = result.get(cur); }
  }
  return loops;
}
