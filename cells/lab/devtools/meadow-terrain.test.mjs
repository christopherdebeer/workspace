import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const bundle = await build({
  stdin: {
    contents: "export * from './rocks'; export * from './track'; export {ecology, growMeadow} from './meadow';",
    resolveDir: dir,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
});
const { createGeology, createRocks, rockDepth, topAt, trackBoulder, createTrack, trackTexture, ecology, growMeadow, ROCK } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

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
  const tex = trackTexture(rock, paths[1].sample, geology, eco);
  for (let j = 0; j < tex.ny; j += 3)
    for (let i = 0; i < tex.nx; i += 3) {
      const px = tex.rect[0] + ((i + 0.5) * tex.rect[2]) / tex.nx,
        py = tex.rect[1] + ((j + 0.5) * tex.rect[3]) / tex.ny;
      const p = paths[1].sample(px, py),
        o = 4 * (j * tex.nx + i);
      assert.ok(Math.abs(tex.data[o] / 255 - (p?.wear ?? 0)) <= 0.5 / 255 + 0.000001);
      if (p) assert.equal(tex.data[o + 1], 255);
    }
  const bounds = [line(0) - 0.075, y - 0.075, line(0) + 0.075, y + 0.075];
  const counts = paths.map((p) => growMeadow(1, bounds, 4, [3, 14], { track: p.sample }).nLeaves);
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2]);
  const far = [20, 20, 20.25, 20.25];
  assert.deepEqual(growMeadow(1, far, 1, [80, 80], { track: paths[1].sample }), growMeadow(1, far, 1, [80, 80]));
});
