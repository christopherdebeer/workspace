// Bricks' rules, on their own: fitting, connecting, the base that grows, the ray, where a brick goes (always somewhere it
// can be seen), turning, the bag and its colours, the quiet builder's town. (node cells/lab/devtools/bricks.test.mjs)
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const load = async (f) => { const out = await build({ entryPoints: [new URL(`../client/bricks/${f}.ts`, import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node' }); return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')); };
const g = await load('build'), c = await load('colours');
const { World, raycast, placeFor, aim, turnOf, baseFor, reachOf, town, Bag, N, H, PLATE, START, STEP, EDGE, FIELD } = g;

const w = new World();
// on the baseplate it connects; in mid-air it doesn't; on studs or under a brick it does
assert.ok(w.fits(2, 4, 3, [0, 0, 0]) && w.connects(2, 4, 3, [0, 0, 0]));
assert.ok(!w.connects(2, 4, 3, [0, 5, 0]));
const a = w.add({ w: 2, d: 4, h: 3, colour: 4, at: [3, 0, 3] });
assert.ok(w.connects(1, 1, 1, [4, 3, 6]), 'on its studs');
assert.ok(!w.connects(1, 1, 1, [5, 3, 6]), 'beside its studs, not on them');
assert.ok(!w.fits(1, 1, 3, [4, 2, 4]), 'into it');
w.add({ w: 2, d: 2, h: 3, colour: 1, at: [3, 6, 3] }); // hung on nothing — rules don't stop add()
assert.ok(w.connects(1, 1, 3, [3, 3, 3]), 'between two: under one, on the other');

// the ray: straight down onto the plate, then onto the brick's top
const r1 = raycast(w, [10.5, 50, 10.5], [0, -1, 0], FIELD);
const { t: far, ...r1a } = r1; assert.equal(far, 50);
assert.deepEqual(r1a, { cell: [10, 0, 10], normal: [0, 1, 0], brick: -1 });
const r2 = raycast(w, [4.5, 50, 5.5], [0, -1, 0], FIELD);
assert.deepEqual(r2.cell, [4, 3, 5]);
assert.equal(r2.brick, a);
// from the side, against its face, a plate's height up
const r3 = raycast(w, [-5, 0.5 * PLATE, 4.5], [1, 0, 0], FIELD);
assert.ok(Math.abs(r3.t - 8) < 1e-9); delete r3.t;
assert.deepEqual(r3, { cell: [2, 0, 4], normal: [-1, 0, 0], brick: a });

// where a brick goes: on top, centred under the finger
assert.deepEqual(placeFor(w, 2, 2, 3, r2), [4, 3, 5]);
// beside it (level with its bottom), its near edge against the face, never into it
const side = placeFor(w, 2, 2, 3, r3);
assert.ok(side && side[0] + 2 <= 3 && side[1] === 0, JSON.stringify(side));
// mid-air hits find the nearest that connects
const hi = placeFor(w, 1, 4, 1, { cell: [12, 10, 12], normal: [0, 1, 0], brick: 0 });
assert.equal(hi[1], 0, 'nothing near to hold on to: on the ground, under it');

// remove and restore (undo)
const gone = w.remove(a);
assert.equal(w.at(3, 0, 3), 0);
w.restore(a, gone);
assert.equal(w.at(3, 0, 3), a + 1);

// the town: builds, almost all of it fits and connects
const t = new World();
let set = 0, skipped = 0;
for (const b of town(21)) {
  if (t.fits(b.w, b.d, b.h, b.at) && t.connects(b.w, b.d, b.h, b.at)) { t.add(b); set++; } else skipped++;
}
console.log(`town 21: ${set} bricks set, ${skipped} skipped, ${t.height()} plates high`);
assert.ok(set > 60 && skipped < set / 5);
console.log('ok');

// the bag: same seed, same bricks; resuming partway gives the same next; every colour turns up, the everyday ones more
{
  const a = new Bag(5); for (let i = 0; i < 7; i++) a.next();
  const b = new Bag(5, 7);
  assert.deepEqual(a.next(), b.next());
  const bag = new Bag(9), { COLOURS, SHEET, EVERYDAY, anyColour, isAny, hexOf, nameOf, rgbOf } = c, seen = COLOURS.map(() => 0);
  let plates = 0;
  for (let i = 0; i < 4000; i++) { const s = bag.next(); seen[s.colour]++; if (s.h === 1) plates++; }
  assert.ok(plates > 400 && plates < 1400, `plates ${plates}`);
  assert.ok(COLOURS.length >= 40 && seen.every((n) => n > 10), `every colour's offered: ${seen}`);
  const mean = (v) => v.reduce((p, q) => p + q, 0) / v.length; assert.ok(mean(seen.slice(0, EVERYDAY)) > 1.4 * mean(seen.slice(EVERYDAY)));
  assert.deepEqual([...SHEET].sort((p, q) => p - q), COLOURS.map((_, i) => i), 'each colour is on the sheet, once');
  assert.equal(new Set(COLOURS.map((_, i) => hexOf(i))).size, COLOURS.length, 'no two the same'); assert.equal(new Set(COLOURS.map((_, i) => nameOf(i))).size, COLOURS.length);
  for (const h of ['#000000', '#ffffff', '#3a9a8f']) { const k = anyColour(h); assert.ok(isAny(k) && hexOf(k) === h); assert.equal(JSON.parse(JSON.stringify(k)), k); }
  assert.ok(!isAny(39)); assert.ok(rgbOf(4).every((v) => v >= 0 && v <= 1));
  console.log('bag and colours ok');
}

// the base: what there is to begin with; a strip more, that way only, for a brick that needs it; less again without it
{
  const b = (x, z, w = 2, d = 2, y = 0) => ({ w, d, h: 3, colour: 1, at: [x, y, z] });
  assert.deepEqual(baseFor([]), START); assert.deepEqual(baseFor([b(4, 4), b(18, 18), null]), START);
  assert.deepEqual(baseFor([b(19, 10)]), { ...START, x1: START.x1 + STEP }); assert.deepEqual(baseFor([b(3, 10)]), { ...START, x0: START.x0 - STEP });
  assert.deepEqual(baseFor([b(10, -13)]), { ...START, z0: START.z0 - 3 * STEP }); assert.deepEqual(baseFor([b(10, 10)], b(10, 19)), { ...START, z1: START.z1 + STEP });
  const w = new World(), id = w.add(b(27, 10)); assert.equal(baseFor(w.bricks).x1, START.x1 + 2 * STEP); w.remove(id); assert.deepEqual(baseFor(w.bricks), START);
  // (far out, each way, and back: every brick's where it was put)
  const all = [b(-100, 3), b(130, 130, 2, 6), b(5, -116), b(5, 5, 4, 1, 60)], ids = all.map((q) => w.add(q)); all.forEach((q, i) => { assert.equal(w.at(q.at[0], q.at[1], q.at[2]), ids[i] + 1); assert.equal(w.at(q.at[0] + q.w - 1, q.at[1] + 2, q.at[2] + q.d - 1), ids[i] + 1); assert.equal(w.at(q.at[0] + q.w, q.at[1], q.at[2]), 0); });
  assert.equal(w.height(), 63); w.remove(ids[3]); assert.equal(w.height(), 3); assert.ok(!w.fits(2, 2, 3, [EDGE.x1 - 1, 0, 0])); assert.ok(!w.fits(2, 2, 3, [0, H - 2, 0]));
  // (pointing a little beyond the base: that's where the next strip comes; well beyond: nowhere)
  const e = new World(), down = (x, z) => aim(e, [x, 40, z], [0, -1, 0], [2, 2, 3], reachOf(baseFor(e.bricks)));
  assert.deepEqual(down(22.5, 10.5), [22, 0, 10]); assert.ok(down(-3.5, 10.5)); assert.equal(down(START.x1 + STEP + 1, 10), null);
  // (a brick flush with the edge is met from outside it)
  const f = new World(), k = f.add(b(0, 4)); assert.equal(raycast(f, [-9, 0.3, 5], [1, 0, 0], FIELD).brick, k);
  console.log('base ok');
}

// aiming: over a town, from all round, there's always somewhere where the brick can be seen
{
  let tries = 0, none = 0, off = 0, hid = 0;
  for (const seed of [21, 22, 23]) {
    const w = new World(); for (const b of town(seed)) if (w.takes(b.w, b.d, b.h, b.at)) w.add(b);
    for (let i = 0; i < 260; i++) {
      const r = (k) => { const v = Math.sin(i * 91.7 + k * 37.3 + seed) * 43758.5453; return v - Math.floor(v); }, yaw = r(1) * 6.283, pitch = 0.3 + r(2) * 0.8, to = [3 + r(3) * 18, r(4) * w.height() * PLATE, 3 + r(5) * 18], o = [to[0] + Math.cos(pitch) * Math.cos(yaw) * 40, to[1] + Math.sin(pitch) * 40, to[2] + Math.cos(pitch) * Math.sin(yaw) * 40], d = to.map((v, a) => (v - o[a]) / 40);
      const size = [[2, 4, 3], [1, 1, 1], [2, 6, 1], [2, 2, 3]][i % 4], hit = raycast(w, o, d, FIELD); if (!hit) continue; tries++;
      const p = aim(w, o, d, size, reachOf(baseFor(w.bricks))); if (!p) { none++; continue; }
      assert.ok(w.takes(...size, p), 'it fits there, and holds');
      const mid = [p[0] + size[0] / 2, (p[1] + size[2] / 2) * PLATE, p[2] + size[1] / 2], q = o.map((v, a) => v + d[a] * hit.t), far = Math.hypot(...mid.map((v, a) => v - q[a])); if (far > 4.5) off++;
      const id = w.add({ w: size[0], d: size[1], h: size[2], colour: 1, at: p }); let seen = false;
      for (let a = 0.1; a < 1 && !seen; a += 0.2) for (let b = 0.1; b < 1 && !seen; b += 0.2) for (let c = 0.1; c < 1 && !seen; c += 0.4) { const at = [p[0] + size[0] * a, (p[1] + size[2] * c) * PLATE, p[2] + size[1] * b], v = at.map((x, k) => x - o[k]), l = Math.hypot(...v); seen = raycast(w, o, v.map((x) => x / l), FIELD)?.brick === id; }
      w.remove(id); if (!seen) hid++;
    }
  }
  console.log(`aiming: ${tries} tries; nowhere to go ${none}, more than 4½ studs off ${off}, hidden ${hid}`);
  assert.ok(none < tries * 0.01 && off < tries * 0.08 && hid < tries * 0.01);
}

// a brick turns about its middle; into the nearest room there is; or says there's none
{
  const w = new World(), id = w.add({ w: 2, d: 4, h: 3, colour: 1, at: [10, 0, 10] }), t = turnOf(w, id);
  assert.deepEqual([t.w, t.d, t.at], [4, 2, [9, 0, 11]]); assert.equal(w.at(10, 0, 10), id + 1, 'and is where it was, meanwhile');
  for (let z = 4; z < 20; z++) for (const x of [9, 12]) w.add({ w: 1, d: 1, h: 3, colour: 1, at: [x, 0, z] }); assert.equal(turnOf(w, id), null);
  console.log('turning ok');
}

// an anchor: the stud taken hold of lands under the finger
{
  const w2 = new World();
  const at = placeFor(w2, 2, 4, 3, { cell: [10, 0, 10], normal: [0, 1, 0], brick: -1 }, [1, 3]);
  assert.deepEqual(at, [9, 0, 7]);
  console.log('anchor ok');
}
