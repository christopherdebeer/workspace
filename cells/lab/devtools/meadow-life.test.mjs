// Life in the meadow (client/meadow/life.ts): as many insects as the flowers in view will feed (many over a bed of
// wildflowers, few or none over grassland), they settle on flowers they like that are in their prime, a finger brushing
// near puts them up, the seeds go downwind, and the same meadow and moves give the same life.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './life'; export { growMeadow, ecology, HEAD } from './meadow';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { createLife, growMeadow, ecology } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

const T = .25, dt = 1 / 30;
/** a life over the ground round (x, y), half w by h, its tiles grown */
function world(x, y, w = .3, h = .55, seed = 1) {
  const life = createLife(seed), rect = [x - w, y - h, x + w, y + h];
  for (let i = Math.floor((rect[0] - .3) / T); i <= Math.floor((rect[2] + .3) / T); i++)
    for (let j = Math.floor((rect[1] - .3) / T); j <= Math.floor((rect[3] + .3) / T); j++) life.addTile(`${i},${j}`, growMeadow(seed, [i * T, j * T, (i + 1) * T, (j + 1) * T], 1, [i, j]));
  let time = 0;
  const step = (s, finger = [0, 0, 0, 0], lean = () => [0, 0]) => { let got; for (let t = 0; t < s; t += dt) { got = life.step({ time, dt, rect, camH: 1.2, finger, wind: 1, windDir: [1, 0], lean }); time += dt; } return got; };
  return { life, step, rect };
}
// (places: the strongest wildflower bed and grassland near seed 1's start)
const e = ecology(1), places = [];
for (let x = -12; x <= 12; x += .5) for (let y = -12; y <= 12; y += .5) places.push({ x, y, w: e.weights(x, y) });
const bed = places.reduce((a, b) => (b.w[2] > a.w[2] ? b : a)), grass = places.reduce((a, b) => (b.w[0] > a.w[0] ? b : a));

const B = world(bed.x, bed.y), G = world(grass.x, grass.y);
const gotB = B.step(8); G.step(8);
const insects = (c) => c.bee + c.bumblebee + c.hoverfly + c.white + c.blue + c.copper;
const cb = B.life.census(), cg = G.life.census();
assert.ok(insects(cb) >= 4, `a bed of wildflowers hums (${insects(cb)})`);
assert.ok(insects(cg) < insects(cb), `grassland has fewer (${insects(cg)} vs ${insects(cb)})`);
assert.ok(cb.perched >= 2, `they settle on flowers (${cb.perched} of ${insects(cb)})`);
assert.ok(gotB.count === cb.at.length && gotB.data.length >= gotB.count * 20, 'one instance each');
// (on a flower: blended fully to it; the perch's plant given, for its sway)
for (let i = 0; i < gotB.count; i++) {
  const o = i * 20, kind = gotB.data[o + 4], on = gotB.data[o + 6];
  assert.ok(on >= 0 && on <= 1, 'on a flower: 0 … 1');
  if (kind < 6 && on === 1) assert.ok(gotB.data[o + 15] < 100, 'riding a real plant');
}

// where they settle: none hidden under a higher flower (seen from above), its head toward the flower's middle; and the
// flower gives under a bee and swings back once it has gone
{
  const W = world(bed.x, bed.y), hs = [], R = W.rect; let on = 0, hidden = 0, off = 0, bent = 0, seen = 0;
  for (let i = Math.floor((R[0] - .3) / T); i <= Math.floor((R[2] + .3) / T); i++) for (let j = Math.floor((R[1] - .3) / T); j <= Math.floor((R[3] + .3) / T); j++) {
    const m = growMeadow(1, [i * T, j * T, (i + 1) * T, (j + 1) * T], 1, [i, j]); for (let k = 0; k < m.nHeads; k++) hs.push(m.heads.slice(k * 20, k * 20 + 20));
  }
  W.step(2);
  for (let k = 0; k < 40; k++) {
    const g = W.step(.5);
    for (let q = 0; q < g.nLoads; q++) bent = Math.max(bent, Math.hypot(g.loads[q * 4 + 2], g.loads[q * 4 + 3]));
    for (let q = 0; q < g.count; q++) {
      const d = g.data.subarray(q * 20, q * 20 + 20); if (d[4] > 5 || d[6] < 1) continue;
      on++;
      const h = hs.filter((o) => Math.abs(o[16] - d[12]) + Math.abs(o[17] - d[13]) < 1e-5).sort((a, b) => Math.hypot(a[0] - d[0], a[1] - d[1], a[2] - d[2]) - Math.hypot(b[0] - d[0], b[1] - d[1], b[2] - d[2]))[0];
      if (hs.some((o) => o !== h && o[2] > d[2] + .006 && Math.hypot(o[0] - d[0], o[1] - d[1]) < o[3] * .9)) hidden++;
      if (Math.hypot(h[0] - d[0], h[1] - d[1]) > .002) { seen++; if (Math.cos(Math.atan2(h[1] - d[1], h[0] - d[0]) - d[3]) < .5) off++; }
    }
  }
  assert.ok(on > 60, `they are on flowers (${on})`); assert.equal(hidden, 0, `none hidden under another (${hidden} of ${on})`);
  assert.ok(off < seen * .06, `heads to the disc (${off} of ${seen} away)`);
  assert.ok(bent > .008 && bent < .08, `flowers give under them (${bent.toFixed(3)} m)`);
}

// a finger brushing through puts them up
const perched = B.life.census().at.filter((a) => a[4] === 'perch');
const [, fx, fy] = perched[0];
B.step(.3, [fx, fy, .04, 1]);
const after = B.life.census().at.filter((a) => a[4] === 'perch' && Math.hypot(a[1] - fx, a[2] - fy) < .05);
assert.equal(after.length, 0, 'none stays on a flower under the finger');
assert.ok(B.life.census().at.some((a) => a[4] === 'flee'), 'they scatter');

// seeds go downwind (+x)
const S = world(bed.x, bed.y);
S.step(1);
const s0 = S.life.census().at.filter((a) => a[0] === 'seed');
S.step(1);
const s1 = S.life.census().at.filter((a) => a[0] === 'seed');
const moved = s0.filter((a, i) => s1[i]).map((a, i) => s1[i][1] - a[1]);
assert.ok(s0.length > 0 && moved.reduce((s, v) => s + v, 0) / Math.max(1, moved.length) > .05, `seeds drift downwind (${moved.map((v) => v.toFixed(2)).join(' ')})`);

// same meadow, same moves, same life
const A1 = world(bed.x, bed.y), A2 = world(bed.x, bed.y);
assert.deepEqual([...A1.step(3).data], [...A2.step(3).data], 'deterministic');
// followed (the screen going with it): it stays, going from flower to flower
let followed = '';
{
  const life = createLife(1), have = new Set(), cam = [bed.x, bed.y];
  const grow = (rect) => { for (let i = Math.floor((rect[0] - .3) / T); i <= Math.floor((rect[2] + .3) / T); i++) for (let j = Math.floor((rect[1] - .3) / T); j <= Math.floor((rect[3] + .3) / T); j++) if (!have.has(`${i},${j}`)) { have.add(`${i},${j}`); life.addTile(`${i},${j}`, growMeadow(1, [i * T, j * T, (i + 1) * T, (j + 1) * T], 1, [i, j])); } };
  let time = 0, rect = [cam[0] - .3, cam[1] - .55, cam[0] + .3, cam[1] + .55];
  const go = (s) => { for (let t = 0; t < s; t += dt) { rect = [cam[0] - .3, cam[1] - .55, cam[0] + .3, cam[1] + .55]; grow(rect); life.step({ time, dt, rect, camH: 1, finger: [0, 0, 0, 0], wind: 1, windDir: [1, 0], lean: () => [0, 0] }); time += dt; if (id >= 0) { const w = life.where(id); if (w) { const k = 1 - Math.exp(-dt * 2.2); cam[0] += (w.p[0] - cam[0]) * k; cam[1] += (w.p[1] - cam[1]) * k; } } } };
  let id = -1; go(3);
  const bee = life.list().filter((b) => b.kind < 3).sort((a, b) => Math.hypot(a.p[0] - cam[0], a.p[1] - cam[1]) - Math.hypot(b.p[0] - cam[0], b.p[1] - cam[1]))[0];
  id = bee.id; life.hold(id);
  const from = [...cam]; let landed = 0, was = '';
  for (let k = 0; k < 120; k++) {
    go(.5);
    const w = life.where(id); assert.ok(w, `still there after ${(k + 1) * .5} s`);
    const st = life.census().at.find((a, i) => life.list()[i].id === id);
    if (st[4] === 'perch' && was !== 'perch') landed++;
    was = st[4];
  }
  const went = Math.hypot(cam[0] - from[0], cam[1] - from[1]);
  assert.ok(landed >= 3, `followed, it goes from flower to flower (${landed})`);
  followed = `followed for 60 s: landed ${landed} times, ${went.toFixed(2)} m`;
}
// time held, one can be put on a flower for a picture
{
  const W2 = world(bed.x, bed.y); W2.step(3);
  const up = W2.life.list().find((b) => !b.on && b.kind !== 6);
  if (up) { assert.ok(W2.life.settle(up.id), 'put on a flower'); W2.step(0.001); const l = W2.life.list().find((b) => b.id === up.id); assert.ok(l && l.on, 'and on it'); }
}
// one brought as the page opens: on a flower near the middle, off within a few seconds, and kept while followed
{
  const W3 = world(bed.x, bed.y); W3.step(3);
  const id = W3.life.welcome(bed.x, bed.y), at = W3.life.where(id);
  assert.ok(at && at.kind >= 3 && at.kind <= 5 && at.pl, 'a butterfly, on a flower');
  assert.ok(Math.hypot(at.p[0] - bed.x, at.p[1] - bed.y) < .4, 'near the middle');
  W3.life.hold(id); W3.step(4);
  assert.ok(W3.life.where(id), 'still there'); assert.ok(!W3.life.list().find((b) => b.id === id).on, 'and in the air');
  assert.equal(W3.life.where(W3.life.welcome(bed.x, bed.y, 1)).kind, 1, 'or the kind asked for');
}
console.log(`meadow life ok: a wildflower bed ${insects(cb)} insects (${cb.perched} on flowers), grassland ${insects(cg)}; seeds ${s0.length}; ${followed}`);
