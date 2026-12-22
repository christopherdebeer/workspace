import assert from 'node:assert/strict';
import { build } from 'esbuild';

const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({
  stdin: { contents: "export * from './insect-study/lod'; export { specimen } from './insect-study/model'; export { bakeWings } from './wings'; export { holdOf } from './follow'; export { onScreen } from './camera'; export { BEE, BLUE, BUMBLE, LIFE } from './life';", resolveDir: dir, loader: 'ts' },
  bundle: true, write: false, format: 'esm',
});
const { selectInsects, createInsectLod, crossing, specimen, bakeWings, holdOf, onScreen, BEE, BLUE, BUMBLE, LIFE } =
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

// Projection with the camera at the origin facing -Z. Check the shared card/geometry budget.
const vp = new Float32Array([2,0,0,0, 0,2,0,0, 0,0,-1,-1, 0,0,-.1,0]);
const insects = [
  [BEE, .020, 0, -1], [BLUE, .024, 0, -1], [BEE, .034, 0, -1], [BLUE, .040, 0, -1],
  [BEE, .050, 0, -1], [BUMBLE, .08, 0, -1], [BLUE, .09, 6, -1], [BEE, .09, 0, 1],
  [BLUE, .001, 0, -1],
];
const data = new Float32Array(insects.length * LIFE);
insects.forEach(([kind, size, x, z], i) => {
  const o = i * LIFE;
  data[o] = x; data[o + 2] = z; data[o + 4] = kind; data[o + 7] = size;
});
assert.deepEqual(selectInsects(data, insects.length, vp, 800, .18), [4, 3, 2, 1]);
assert.deepEqual(selectInsects(data, insects.length, vp, 800, .18, 0), [0, 4, 3, 2]);
assert.deepEqual(selectInsects(data, insects.length, vp, 220, 1.0), []);
assert.deepEqual(selectInsects(data, 0, vp, 800, .18), []);

// Solid from 44 pixels, and until 36: between the two, an insect stays as it was.
const one = new Float32Array(LIFE); one.set([0, 0, -1, 0, BLUE, 0, 0, 0, 0, 0, 0, .5]);
const tan = Math.tan(.18 / 2), sized = (px) => { one[7] = px * tan / 800; return one; };
const pick = (px) => (held) => selectInsects(sized(px), 1, vp, 800, .18, -1, held);
{
  const step = createInsectLod(), at = (dt, px) => step(dt, sized(px), 1, pick(px))[0]?.turned ?? 0;
  assert.equal(at(1 / 60, 40), 0);
  assert.ok(at(.1, 45) > 0 && at(.1, 45) < 1, 'it comes in over a while');
  assert.equal(at(1, 45), 1);
  for (let i = 0; i < 50; i++) assert.equal(at(1 / 60, i % 2 ? 37 : 43), 1, 'steady between the two sizes');
  assert.ok(at(.1, 35) < 1); assert.equal(at(1, 35), 0);
  for (let i = 0; i < 50; i++) assert.equal(at(1 / 60, i % 2 ? 37 : 43), 0);
  for (let i = 0; i < 4; i++) assert.equal(at(Infinity, 60), 1, 'time held, at once and for good');
}
for (let k = 0; k <= 1.001; k += .05) { const c = crossing(k); assert.ok(Math.max(c.card, c.model) >= 1 - 1e-9, 'one of the two is always whole'); }

// The coat: any first part of it is an even thinning (as many hairs on each part of the body as in the whole).
for (const species of [0, 1, 2, 3]) {
  const { hairs } = specimen(species, bakeWings(), false, .6), n = hairs.length / 99, share = (m) => { let k = 0; for (let i = 0; i < m; i++) k += hairs[i * 99] < -.1; return k / m; };
  assert.ok(hairs.every(Number.isFinite) && Math.abs(share(n) - share(Math.round(n * .2))) < .06, 'an even coat');
}

// Followed at any zoom, an insect in flight stays on the screen, from a standing start, at 30 frames a second or 60.
let worst = 0;
for (const f of [.0873, .15, .3, .6632]) for (const speed of [.2, .42, .8]) for (const fps of [30, 60]) {
  const view = { width: 390, height: 844, centre: [0, 0], camH: .92, fovy: f, tilt: 0, pivot: .3 }, dt = 1 / fps; let x = 0, chase = 0;
  for (let i = 0; i < 3 * fps; i++) {
    x += speed * dt;
    const w = holdOf({ v: [speed, 0, 0] }, [x, 0, .3], view), k = Math.exp(-w * dt), off = view.centre[0] - x, v = (chase + w * off) * dt;
    view.centre[0] = x + (off + v) * k; chase = (chase - w * v) * k;
    worst = Math.max(worst, Math.abs(onScreen(view, [x, 0, .3])[0]));
  }
}
assert.ok(worst < .9, `followed, at most ${worst.toFixed(2)} of the way to the edge`);
console.log(`meadow insects ok: followed, at most ${worst.toFixed(2)} of the way to the screen's edge`);
