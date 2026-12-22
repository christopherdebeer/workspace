// The array stage's worker (client/simcap/array-worker.mjs): its messages in order, solved frames streamed in
// batches from the first frame on, and the oracle rig solving the first frames to within a few degrees.
import assert from 'node:assert/strict';
import {steps, BATCH, SET} from '../client/simcap/array-worker.mjs';
import {project} from '../client/simcap/estimate.mjs';

const truthOnly = [...steps({seed: 101, layout: 'hex', side: 'palmar', cal: 'exact', truthOnly: true})].map((m) => m.stage);
assert.deepEqual(truthOnly, ['frames', 'done']);

const it = steps({seed: 101, layout: 'hex', side: 'palmar', cal: 'exact'}), seen = [];
let fr = null, solved = [];
for (const m of it) {
  seen.push(m.stage);
  if (m.stage === 'frames') fr = m.fr;
  if (m.stage === 'solved') { assert.equal(m.from, solved.length); assert.equal(m.theta.length, BATCH); solved.push(...m.theta); }
  if (solved.length >= 3 * BATCH) break;
}
assert.deepEqual(seen.slice(0, 2), ['frames', 'tracking']);
assert.equal(fr.length, 1000);
const errs = solved.flatMap((th, k) => { const t = project(SET, fr[k].pose); return th.map((v, j) => Math.abs(v - t[j])); }).sort((a, b) => a - b);
const median = errs[errs.length >> 1];
assert.ok(median < 5, `oracle rig, first frames: median joint error ${median.toFixed(2)}°`);
console.log(`simcap array worker ok: ${solved.length} frames streamed, median joint error ${median.toFixed(2)}°`);
