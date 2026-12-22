import assert from 'node:assert/strict';
import { build } from 'esbuild';

const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({
  stdin: { contents: "export * from './insect-study/lod'; export { BEE, BLUE, WHITE, LIFE } from './life';", resolveDir: dir, loader: 'ts' },
  bundle: true, write: false, format: 'esm',
});
const { selectInsects, BEE, BLUE, WHITE, LIFE } =
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

// Projection with the camera at the origin facing -Z. Check the shared card/geometry budget.
const vp = new Float32Array([2,0,0,0, 0,2,0,0, 0,0,-1,-1, 0,0,-.1,0]);
const insects = [
  [BEE, .020, 0, -1], [BLUE, .024, 0, -1], [BEE, .034, 0, -1], [BLUE, .040, 0, -1],
  [BEE, .050, 0, -1], [WHITE, .08, 0, -1], [BLUE, .09, 6, -1], [BEE, .09, 0, 1],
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
