import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';

const dir = new URL('../client/meadow/', import.meta.url).pathname;
const bundle = await build({
  stdin: {
    contents: "export * from './deadwood'; export * from './rocks'; export { growMeadow } from './meadow';",
    resolveDir: dir,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
});
const { createDeadwood, createRocks, woodDepth, topAt, growMeadow } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);

test('the same fork touches stone and soil with daylight between, including in other meadows', () => {
  for (const seed of [1, 7, 19]) {
    const { support, mesh, views } = createDeadwood(createRocks(seed));
    const { x, y } = support;
    assert.ok(mesh.vertices.every(Number.isFinite));
    assert.ok(mesh.indices.every((i) => i < mesh.vertices.length / 9));
    const underside = (dx, dy) => {
      const depth = woodDepth(mesh, [x + dx, y + dy, -0.1], [0, 0, 1]);
      return depth === null ? Infinity : depth - 0.1;
    };
    let leastGap = Infinity;
    for (let i = -10; i <= 40; i += 2)
      for (let j = -17; j <= 9; j += 2) {
        const dx = i / 100,
          dy = j / 100,
          z = topAt(support, x + dx, y + dy);
        if (z !== null) leastGap = Math.min(leastGap, underside(dx, dy) - z);
      }
    assert.ok(Math.abs(leastGap) < 0.009, `wood meets the generated surface (${leastGap} m)`);
    assert.ok(underside(0.56, 0.06) > 0.055 && underside(0.56, 0.06) < 0.2);
    assert.ok(Math.abs(underside(1.153, 0.257)) < 0.003);
    const [cx, cy, cz] = views.detail.at,
      angle = (views.detail.tilt * Math.PI) / 180,
      distance = 0.74 - cz;
    const direction = [0, Math.sin(angle), -Math.cos(angle)];
    const depth = woodDepth(mesh, [cx, cy - direction[1] * distance, cz - direction[2] * distance], direction);
    assert.ok(depth > distance - 0.1 && depth < distance + 0.04, 'macro autofocus hits the actual wood');
  }
});

test('wear follows the seeded track and leaves distant tile data intact', () => {
  const site = createDeadwood(createRocks(1)),
    again = createDeadwood(createRocks(1));
  assert.deepEqual(site.support, again.support);
  assert.deepEqual(site.mesh.vertices, again.mesh.vertices);
  const { x, y, a } = site.support;
  const trackX = x + a + 0.13 + 0.28 * Math.sin(-0.5);
  assert.equal(site.wear(trackX, y), 1);
  assert.equal(site.wear(trackX + 0.6, y), 0);
  const bounds = [trackX - 0.045, y - 0.045, trackX + 0.045, y + 0.045],
    tile = [3, 14];
  const full = growMeadow(1, bounds, 4, tile),
    worn = growMeadow(1, bounds, 4, tile, { wear: site.wear });
  assert.ok(worn.nBlades > 0 && worn.nBlades < full.nBlades);
  assert.ok(worn.nLeaves > 0 && worn.nLeaves < full.nLeaves);
  assert.equal(worn.nHeads, 0);
  const far = [20, 20, 20.25, 20.25];
  assert.deepEqual(growMeadow(1, far, 1, [80, 80], { wear: site.wear }), growMeadow(1, far, 1, [80, 80]));
});
