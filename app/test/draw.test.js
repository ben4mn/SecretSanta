import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawNames, isValidDraw, loopCount, DrawError } from '../server/lib/draw.js';

const people = (n) => Array.from({ length: n }, (_, i) => `p${i}`);

test('nobody draws themselves, everyone gives and receives once (many random runs)', () => {
  for (let n = 2; n <= 12; n++) {
    for (let run = 0; run < 200; run++) {
      const ids = people(n);
      const r = drawNames(ids);
      assert.ok(isValidDraw(ids, r), `invalid draw for n=${n}`);
    }
  }
});

test('prefers a single loop when one exists', () => {
  for (let run = 0; run < 300; run++) {
    const ids = people(7);
    const r = drawNames(ids, [['p0', 'p1'], ['p2', 'p3'], ['p4', 'p5']]);
    assert.equal(loopCount(r), 1);
  }
});

test('respects exclusions both ways (Foreman family couples)', () => {
  const ids = ['ben', 'marissa', 'eryn', 'dad', 'mom', 'luke', 'tat'];
  const ex = [['ben', 'marissa'], ['mom', 'dad'], ['luke', 'tat']];
  for (let run = 0; run < 1000; run++) {
    const r = drawNames(ids, ex);
    assert.ok(isValidDraw(ids, r, ex));
    for (const [a, b] of ex) {
      assert.notEqual(r.get(a), b);
      assert.notEqual(r.get(b), a);
    }
  }
});

test('respects directed "last year" pairs', () => {
  const ids = people(5);
  const forbidden = [['p0', 'p1'], ['p1', 'p2'], ['p2', 'p3']];
  for (let run = 0; run < 500; run++) assert.ok(isValidDraw(ids, drawNames(ids, [], forbidden), [], forbidden));
});

test('falls back to smaller loops when a single loop is impossible', () => {
  // 4 people; a can only give to b and b only to a forces a 2-loop plus c<->d.
  const ids = ['a', 'b', 'c', 'd'];
  const ex = [['a', 'c'], ['a', 'd'], ['b', 'c'], ['b', 'd']];
  const r = drawNames(ids, ex);
  assert.ok(isValidDraw(ids, r, ex));
  assert.equal(loopCount(r), 2);
});

test('clear errors when the draw is impossible', () => {
  assert.throws(() => drawNames(['solo']), DrawError);
  assert.throws(() => drawNames(['a', 'b'], [['a', 'b']]), DrawError);
  // c is excluded from everyone.
  assert.throws(() => drawNames(['a', 'b', 'c'], [['a', 'c'], ['b', 'c']], [], { nameOf: (id) => id.toUpperCase() }), /C has nobody/);
  // Hall's condition fails: a, b, c can only give to d.
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const ex = [['a', 'b'], ['a', 'c'], ['b', 'c'], ['a', 'e'], ['b', 'e'], ['c', 'e']];
  assert.throws(() => drawNames(ids, ex), /impossible/);
});

test('distribution is not stuck on one answer', () => {
  const seen = new Set();
  for (let run = 0; run < 200; run++) seen.add(JSON.stringify([...drawNames(people(5))]));
  assert.ok(seen.size > 10);
});
