// Meadow's growth, on its own: the same seed grows the same meadow; every number is finite; each kind of part has its
// stride; every flower kind grows; plants stand on the patch and nothing is below the ground; heads face up; and the
// counts scale with the patch's area. (node cells/lab/devtools/meadow.test.mjs)
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './meadow';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { growMeadow, ecology, COMMUNITIES, BLADE, LEAF, HEAD, SPECIES_NAMES } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

const B = [-.4, -.7, .4, .7], a = growMeadow(1, B), b = growMeadow(1, B), c = growMeadow(2, B);
assert.deepEqual([...a.heads], [...b.heads], 'same seed, same meadow');
assert.notDeepEqual([...a.heads.slice(0, 40)], [...c.heads.slice(0, 40)], 'another seed, another meadow');
for (const [name, data, n, stride] of [['blades', a.blades, a.nBlades, BLADE], ['leaves', a.leaves, a.nLeaves, LEAF], ['heads', a.heads, a.nHeads, HEAD]]) {
  assert.equal(data.length, n * stride, `${name}: stride`);
  assert.ok(data.every(Number.isFinite), `${name}: finite`);
  assert.ok(n > 100, `${name}: some (${n})`);
}
// every flower grows somewhere over 6 m × 6 m (not everywhere: see below)
const wide = growMeadow(1, [-3, -3, 3, 3], .1);
for (const s of SPECIES_NAMES) assert.ok(wide.census[s] > 0, `${s} grows`);
let tilted = 0, nodding = 0;
for (let i = 0; i < a.nHeads; i++) {
  const h = a.heads.subarray(i * HEAD, (i + 1) * HEAD);
  assert.ok(h[2] > 0 && h[2] < .8, 'a head between the ground and 0.8 m');
  assert.ok(h[6] > .25, 'a head faces the sky, if only half');
  if (h[6] < Math.cos(.5)) tilted++;
  if (h[6] < Math.cos(.85)) nodding++;
  assert.ok(h[16] >= B[0] && h[16] <= B[2] && h[17] >= B[1] && h[17] <= B[3], 'its plant stands on the patch');
}
// (not all looking straight up: some tilted well over, a few nodding)
assert.ok(tilted > a.nHeads * .08 && tilted < a.nHeads * .6, `some heads tilted over (${tilted} of ${a.nHeads})`);
assert.ok(nodding > 0 && nodding < a.nHeads * .2, `a few nodding (${nodding})`);
for (let i = 0; i < a.nBlades; i++) for (const k of [2, 6, 10]) assert.ok(a.blades[i * BLADE + k] >= -1e-9, 'no blade below the ground');
// tiles (the endless meadow): a tile grows the same whenever it is grown, its neighbour differently, its plants on it;
// and sixteen 25 cm tiles hold about the flowers of the metre square they make
const T = .25, tile = (i, j) => growMeadow(1, [i * T, j * T, (i + 1) * T, (j + 1) * T], 1, [i, j]);
const t1 = tile(3, -2), t2 = tile(3, -2), t3 = tile(3, -1);
assert.deepEqual([...t1.blades], [...t2.blades], 'a tile grows the same each time');
assert.notDeepEqual([...t1.blades.slice(0, 40)], [...t3.blades.slice(0, 40)], 'its neighbour grows differently');
for (let i = 0; i < t1.nHeads; i++) { const x = t1.heads[i * HEAD + 16], y = t1.heads[i * HEAD + 17]; assert.ok(x >= .75 && x <= 1 && y >= -.5 && y <= -.25, 'a tile\'s flower stands on it'); }
let tiled = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) tiled += tile(i, j).nHeads;
const whole = growMeadow(1, [0, 0, 1, 1]).nHeads;
assert.ok(Math.abs(tiled / whole - 1) < .15, `tiles hold about the flowers of the whole (${tiled} / ${whole})`);
// no two flower heads of a tile overlap at about the same height (they would cut through each other)
for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
  const m = tile(i, j), hs = [];
  for (let k = 0; k < m.nHeads; k++) { const h = m.heads.slice(k * HEAD, k * HEAD + HEAD); if (h[11] !== 3 && h[11] !== 4) hs.push(h); }
  for (let a = 0; a < hs.length; a++) for (let b = a + 1; b < hs.length; b++)
    assert.ok(!(Math.hypot(hs[a][0] - hs[b][0], hs[a][1] - hs[b][1]) < (hs[a][3] + hs[b][3]) * .9 && Math.abs(hs[a][2] - hs[b][2]) < .03), 'two heads clash');
}
// nor two heads of different tiles; and a tile is the same whichever of its neighbours is grown before it
{
  const N = 16, hs = [], first = tile(3, 3);
  for (let i = N - 1; i >= 0; i--) for (let j = 0; j < N; j++) { const m = tile(i, j); for (let k = 0; k < m.nHeads; k++) { const h = m.heads.slice(k * HEAD, k * HEAD + HEAD); if (h[11] !== 3 && h[11] !== 4) hs.push(h); } }
  hs.sort((p, q) => p[0] - q[0]);
  for (let a = 0; a < hs.length; a++) for (let b = a + 1; b < hs.length && hs[b][0] - hs[a][0] < .1; b++)
    assert.ok(!(Math.hypot(hs[a][0] - hs[b][0], hs[a][1] - hs[b][1]) < (hs[a][3] + hs[b][3]) * .9 && Math.abs(hs[a][2] - hs[b][2]) < .03), 'two heads clash across a tile\'s edge');
  assert.deepEqual(tile(3, 3), first);
}
// the meadow is not one pattern: over 5 m × 5 m in half-metre patches, many lack some flower; every community rules
// somewhere in 40 m × 40 m
let full = 0, patches = 0;
for (let I = 0; I < 20; I += 2) for (let J = 0; J < 20; J += 2) {
  const c = Object.fromEntries(SPECIES_NAMES.map((x) => [x, 0]));
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const t = tile(I + i, J + j); for (const x of SPECIES_NAMES) c[x] += t.census[x]; }
  patches++; if (SPECIES_NAMES.every((x) => c[x] > 0)) full++;
}
assert.ok(full / patches < .7, `patches with all seven flowers: ${full} of ${patches}`);
const eco = ecology(1), ruled = COMMUNITIES.map(() => 0);
for (let x = -20; x < 20; x += .5) for (let y = -20; y < 20; y += .5) { const w = eco.weights(x, y); ruled[w.indexOf(Math.max(...w))]++; }
COMMUNITIES.forEach((c, k) => assert.ok(ruled[k] / 6400 > .03, `${c} rules somewhere (${ruled[k]})`));
console.log(`meadow ok (${full} of ${patches} half-metre patches hold all seven; ruling: ${COMMUNITIES.map((c, k) => `${c} ${(ruled[k] / 64).toFixed(0)}%`).join(', ')}):`);
console.log(`meadow ok: ${a.nBlades} blades, ${a.nLeaves} leaves, ${a.nHeads} heads; ${SPECIES_NAMES.map((s) => `${s} ${a.census[s]}`).join(', ')}`);
