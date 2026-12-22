import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const bundle = await build({
  stdin: {
    contents:
      "export * from './rocks'; export * from './track'; export * from './trails'; export {ecology, growMeadow} from './meadow';",
    resolveDir: dir,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
});
const {
  createGeology,
  createRocks,
  rockDepth,
  topAt,
  trackBoulder,
  createTrack,
  createWorldTrails,
  createTrackSurface,
  TRACK_RESOLUTION,
  ecology,
  growMeadow,
  ROCK,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('geology changes rock profiles and their planted surfaces at fixed seeded positions', () => {
  const window = [-10, -10, 10, 10];
  const fields = ['granite', 'slate'].map((type) => createRocks(1, createGeology(1, type)));
  const byPosition = (r) =>
    r
      .near(...window)
      .filter((k) => k.x >= -10 && k.x <= 10 && k.y >= -10 && k.y <= 10)
      .map((k) => [k.x, k.y, k.a, k.rot, k.seed]);
  assert.deepEqual(byPosition(fields[0]), byPosition(fields[1]));
  const [granite, slate] = fields.map(trackBoulder);
  assert.equal(granite.x, slate.x);
  assert.equal(granite.y, slate.y);
  assert.ok(topAt(granite, granite.x, granite.y) > topAt(slate, slate.x, slate.y) * 1.8);
  for (const [i, field] of fields.entries()) {
    const b = trackBoulder(field);
    assert.equal(field.pack([b]).length, ROCK);
    assert.equal(field.pack([b])[12], i + 1);
    for (const dx of [-0.1, 0, 0.1]) {
      const top = topAt(b, b.x + dx, b.y);
      assert.ok(Math.abs(1 - rockDepth(b, [b.x + dx, b.y, 1], [0, 0, -1]) - top) < 0.001);
    }
    for (const [x, y, z] of field.cushions(...window)) {
      assert.ok(
        field.near(x - 0.001, y - 0.001, x + 0.001, y + 0.001).some((k) => {
          const top = topAt(k, x, y);
          return top !== null && Math.abs(top - z) < 0.003;
        }),
      );
    }
  }
});

test('rock fragments inherit their parent even across a geology boundary', () => {
  const tagged = new Map();
  const geology = (x, y) => {
    const type = Math.floor((x + y) * 60) % 2 === 0 ? 'slate' : 'granite';
    tagged.set(x + ',' + y, type);
    return type;
  };
  const rocks = createRocks(7, geology).near(-16, -16, 16, 16);
  const fragments = rocks.filter((k) => !tagged.has(k.x + ',' + k.y));
  assert.ok(fragments.length > 15);
  for (const k of fragments)
    assert.ok(rocks.some((b) => b.stone === k.stone && b.a >= 0.15 && Math.hypot(k.x - b.x, k.y - b.y) < 1.76 * b.a));
});

test('all treatments share a centreline, tangent and continuous fine ground samples', () => {
  const rock = trackBoulder(createRocks(1)),
    { x, y, a } = rock;
  const line = (d) => x + a + 0.13 + 0.23 * d + 0.28 * Math.sin(2.1 * d - 0.5) + 0.028 * Math.sin(6 * d);
  const paths = ['faint', 'worn', 'heavy'].map((t) => createTrack(rock, t));
  for (const d of [-1.2, -0.3, 0, 0.7, 1.4]) {
    const [f, w, h] = paths.map((p) => p.sample(line(d), y + d));
    assert.ok(f.wear < w.wear && w.wear < h.wear);
    assert.ok(Math.abs(f.dx / f.dy - (line(d + 0.001) - line(d - 0.001)) / 0.002) < 0.00001);
    assert.equal(f.dx, h.dx);
    assert.equal(w.dy, h.dy);
  }
  const eco = ecology(1),
    geology = createGeology(1, 'slate');
  const surface = createTrackSurface((...b) => (paths[1].overlaps(...b) ? paths[1].sample : undefined), geology, eco);
  const n = TRACK_RESOLUTION;
  for (let ty = 2; ty <= 4; ty++)
    for (let tx = 0; tx <= 1; tx++) {
      const data = surface(tx, ty);
      for (let j = 0; j < n; j += 3)
        for (let i = 0; i < n; i += 3) {
          const px = tx + (i + 0.5) / n,
            py = ty + (j + 0.5) / n,
            p = paths[1].sample(px, py);
          const at = 4 * (j * n + i);
          assert.ok(Math.abs((data?.[at] ?? 0) / 255 - (p?.wear ?? 0)) <= 0.5 / 255 + 0.000001);
          if (data?.[at]) assert.equal(data[at + 1], 255);
        }
    }
  const bounds = [line(0) - 0.075, y - 0.075, line(0) + 0.075, y + 0.075];
  const counts = paths.map((p) => growMeadow(1, bounds, 4, [3, 14], { track: p.sample }).nLeaves);
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2]);
  const far = [20, 20, 20.25, 20.25];
  assert.deepEqual(growMeadow(1, far, 1, [80, 80], { track: paths[1].sample }), growMeadow(1, far, 1, [80, 80]));
});

test('world trails match across streamed tiles and reproduce the same walk after eviction', () => {
  const eco = ecology(1),
    rocks = createRocks(1),
    geology = createGeology(1);
  const trails = createWorldTrails(1, rocks, eco),
    surface = createTrackSurface(trails, geology, eco);
  const whole = trails(0, -16, 16, 0);
  assert.ok(whole);
  const firstPage = surface(3, -6);
  assert.ok(firstPage);
  const walk = [];
  // Follow the same curve across planting (25 cm) and ground texture (1 m) boundaries.
  for (let x = 2.5; x <= 11; x += 0.125) {
    let centre = null;
    for (let y = -9.5; y <= -5; y += 0.025) {
      const hit = whole(x, y);
      if (hit && hit.wear > (centre?.wear ?? 0)) centre = { x, y, ...hit };
    }
    assert.ok(centre);
    const { y, wear, dx, dy } = centre,
      tx = Math.floor(4 * x) / 4,
      ty = Math.floor(4 * y) / 4;
    assert.deepEqual(trails(tx, ty, tx + 0.25, ty + 0.25)(x, y), { wear, dx, dy });
    assert.ok(Math.abs(Math.hypot(dx, dy) - 1) < 1e-9);
    assert.ok(rocks.near(x - 0.7, y - 0.7, x + 0.7, y + 0.7).every((k) => k.a < 0.15 || Math.hypot(x - k.x, y - k.y) > k.a));
    walk.push(centre);
  }
  assert.ok(Math.max(...walk.map((p) => p.wear)) > 0.95 && Math.min(...walk.map((p) => p.wear)) < 0.55);
  // Push both independent caches beyond their limits. The ordinary opening region also contains untouched ground.
  assert.equal(trails(0, 0, 16, 16), undefined);
  for (let i = 1; i <= 205; i++) surface(i * 16, 16);
  assert.deepEqual(surface(3, -6), firstPage);
  for (const { x, y, wear, dx, dy } of walk.reverse()) {
    const query = trails(x - 0.05, y - 0.05, x + 0.05, y + 0.05);
    assert.deepEqual(query(x, y), { wear, dx, dy });
  }
});
