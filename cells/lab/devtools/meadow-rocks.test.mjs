// Rocks in the meadow (client/meadow/rocks.ts): most in the clearings, the same however they come into view, the
// plants keeping off them without any other plant moving, saxifrage cushions sitting on the boulders' tops, and the
// page's rock shape the GPU's.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './rocks'; export { growMeadow, ecology, BLADE, LEAF, HEAD } from './meadow'; export { ROCK_VS } from './shaders';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { createRocks, under, topAt, rockR, growMeadow, ecology, BLADE, LEAF, HEAD, ROCK_VS } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

const R = createRocks(1), e = ecology(1);
// where: rocks per square metre by the community ruling there
const per = [0, 0, 0, 0, 0], area = [0, 0, 0, 0, 0];
for (let x = -30; x < 30; x += 1) for (let y = -30; y < 30; y += 1) {
  const w = e.weights(x + .5, y + .5), k = w.indexOf(Math.max(...w));
  area[k]++; per[k] += R.near(x, y, x + 1, y + 1).filter((r) => r.x >= x && r.x < x + 1 && r.y >= y && r.y < y + 1).length;
}
const dens = per.map((p, k) => p / Math.max(1, area[k]));
assert.ok(dens[4] > 2 * dens[3] && dens[4] > dens[0], `most in the clearings (${dens.map((d) => d.toFixed(2)).join(' ')} per m²)`);
const all = R.near(-30, -30, 30, 30), boulders = all.filter((k) => k.a > .15);
assert.ok(boulders.length > 20, `boulders here and there (${boulders.length} in 3600 m²)`);
assert.ok(Math.max(...all.map((k) => k.a)) < .5, 'none over a metre across');

// the same however asked: a small window gives the same rocks as a big one
const small = R.near(1, 1, 3, 3).map((k) => k.seed).sort(), again = createRocks(1).near(-5, -5, 9, 9).filter((k) => small.includes(k.seed)).map((k) => k.seed).sort();
assert.deepEqual(small, again, 'the same rocks however they come into view');

// the plants keep off them, and nothing else moves: a tile grown round a boulder, with and without it
const b = boulders[0], T = .25, ti = Math.floor(b.x / T), tj = Math.floor(b.y / T), bounds = [ti * T, tj * T, (ti + 1) * T, (tj + 1) * T];
const avoid = (x, y) => under(b, x, y, .004), plain = growMeadow(1, bounds, 1, [ti, tj]), rocky = growMeadow(1, bounds, 1, [ti, tj], { avoid });
const roots = (m, s, n, i = 16) => Array.from({ length: n }, (_, k) => [m[k * s + i], m[k * s + i + 1]]);
const bladeRoots = (m) => Array.from({ length: m.nBlades }, (_, k) => [m.blades[k * BLADE + 16], m.blades[k * BLADE + 17]]);
const leafRoots = (m) => Array.from({ length: m.nLeaves }, (_, k) => [m.leaves[k * LEAF + 12], m.leaves[k * LEAF + 13]]);
assert.ok(rocky.nBlades < plain.nBlades, `fewer plants where the rock is (${rocky.nBlades} vs ${plain.nBlades} blades)`);
assert.ok(bladeRoots(rocky).every(([x, y]) => !avoid(x, y)) && leafRoots(rocky).every(([x, y]) => !avoid(x, y)), 'no plant rooted under the rock');
const keep = new Set(bladeRoots(plain).filter(([x, y]) => !avoid(x, y)).map((p) => p.join()));
assert.equal(new Set(bladeRoots(rocky).map((p) => p.join())).size, keep.size, 'every other plant just where it was');
assert.ok(bladeRoots(rocky).every((p) => keep.has(p.join())), 'and no plant new');

// saxifrage cushions on the boulders' tops: on the stone, high on it
const cs = R.cushions(-30, -30, 30, 30);
assert.ok(cs.length > 5, `cushions on some boulders (${cs.length})`);
for (const [x, y, z] of cs) {
  const tops = all.filter((r) => r.a >= .17).map((r) => topAt(r, x, y)).filter((t) => t !== null);
  assert.ok(tops.length, 'a cushion sits on a boulder');
  assert.ok(tops.some((t) => Math.abs(t - z) < .004) && z > .025, `on its surface, off the ground (${z.toFixed(3)} vs ${tops.map((t) => t.toFixed(3))})`);
}
const withCushion = growMeadow(1, [cs[0][0] - .1, cs[0][1] - .1, cs[0][0] + .1, cs[0][1] + .1], 1, null, { cushions: [cs[0]] });
assert.ok(withCushion.census.floret > growMeadow(1, [cs[0][0] - .1, cs[0][1] - .1, cs[0][0] + .1, cs[0][1] + .1]).census.floret, 'a cushion flowers');

// the shape: a rock is lumpy but whole (no direction with no stone), and the GPU's is the same function
let lo = 9, hi = 0;
for (let i = 0; i < 400; i++) { const z = Math.random() * 2 - 1, t = Math.random() * 6.283, s = Math.sqrt(1 - z * z), r = rockR(Math.cos(t) * s, Math.sin(t) * s, z, .37); lo = Math.min(lo, r); hi = Math.max(hi, r); }
assert.ok(lo > .4 && hi < 1.4 && hi - lo > .2, `lumpy and faceted, never hollow (radius ${lo.toFixed(2)} … ${hi.toFixed(2)})`);
for (const k of ['d * 1.5 + o', 'd * 3.7 + o * 1.3', 'd * 9. + o', 'i < 9', 'hash11(s * 13.1 + fi * 1.7) - .5', 'hash11(s * 5.3 + fi * 2.3) - .3', '(.66 + .22 * hash11(s * 3.9 + fi * 5.7)) / c, .035'])
  assert.ok(ROCK_VS.includes(k), `the GPU's rock has ${k}`);
console.log(`meadow rocks ok (per m²: ${dens.map((d) => d.toFixed(2)).join(' ')} by community; ${boulders.length} boulders, ${cs.length} cushions in 3600 m²; a tile round a boulder ${rocky.nBlades} of ${plain.nBlades} blades)`);
