// The resolution's keeper (client/meadow/pace.ts), against machines of several kinds: how sharp it ends up, how soon.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export { createPace } from './pace';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm' });
const { createPace } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
/** runs a machine (its frame, ms, at a scale) for some seconds: [scale at the end, how many changes, when it last changed] */
const run = (pace, ms, secs, zoom, t0 = 0) => {
  let t = t0, n = 0, last = t0;
  while (t < t0 + secs) { const dt = Math.max(1000 / 60, ms(pace.scale) * (1 + .08 * Math.sin(t * 97))) / 1000, was = pace.scale; t += dt; if (pace.frame(dt, t, zoom) !== was) { n++; last = t; } }
  return [pace.scale, n, last - t0, t];
};
const quick = run(createPace(2), () => 9, 20, 1.6);
assert.deepEqual(quick.slice(0, 2), [2, 0], 'a quick machine is left alone');
// too many pixels from afar, plenty to spare close up: sharp again within a few seconds of coming closer
const p = createPace(2), far = run(p, (s) => 8 + 9 * s * s, 25, 1.6);
assert.ok(far[0] >= 1 && far[0] < 1.45, `far ${far[0]}`);
assert.ok(far[1] <= 5, `settles: ${far[1]} changes`);
const near = run(p, (s) => 3 + 3 * s * s, 10, .4, far[3]);
assert.ok(near[0] === 2 && near[2] < 4.5, `near ${near[0]} after ${near[2].toFixed(1)} s`);
// held to 30 a second by the system: sharp all the same
const saving = run(createPace(2), (s) => Math.max(33.4, 5 + 3 * s * s), 40, 1.6);
assert.ok(saving[0] === 2 && saving[1] <= 2, `saving power: ${saving}`);
// slow for its shapes, not its pixels: sharp too
const shapes = run(createPace(2), (s) => 34 + .4 * s * s, 40, 1.6);
assert.equal(shapes[0], 2);
console.log(`meadow pace ok: far ${far[0].toFixed(2)} in ${far[1]} changes; coming closer, 2 again in ${near[2].toFixed(1)} s; held to 30 a second, ${saving[0]}`);
