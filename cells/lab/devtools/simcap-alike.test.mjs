// The One sensor scene's Alike button (client/simcap/alike.mjs): node --test devtools/simcap-alike.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wornStill, wornSession, RAIL} from '../client/simcap/built.mjs';
import {alikes, anyHand, CLOSE} from '../client/simcap/alike.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {REACH} from '../client/simcap/pose.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {rng} from '../client/simcap/model.js';

const worn = {fit: 'worn', place: 'strap'}, still = wornStill(101, worn);

test('a still hand reads as it does in the session: only the Earth, the offset, the calibration and the noise differ', () => {
  const o = {...worn, nudge: false}, {fr} = wornSession(103, {...o, per: 1, seconds: 16}), one = wornStill(103, o);
  // the session's reading is a fixed mixture of the still one and the Earth's field: found by least squares, which should leave about the noise
  const rows = fr.filter((f) => f.clearance && !f.rail).map((f) => [one.read(f.pose), f]).filter(([v]) => Math.max(...v.map(Math.abs)) < 600).map(([v, f]) => [[...v, ...f.ambient, 1], f.reading]);
  assert.ok(rows.length > 100, `${rows.length} frames`);
  for (let axis = 0; axis < 3; axis++) {
    const n = 7, A = Array.from({length: n}, (_, a) => [...Array.from({length: n}, (_, b) => rows.reduce((t, [x]) => t + x[a] * x[b], 0)), rows.reduce((t, [x, y]) => t + x[a] * y[axis], 0)]);
    for (let c = 0; c < n; c++) { let p = c; for (let k = c; k < n; k++) if (Math.abs(A[k][c]) > Math.abs(A[p][c])) p = k; [A[c], A[p]] = [A[p], A[c]]; for (let k = 0; k < n; k++) if (k !== c) { const f = A[k][c] / A[c][c]; for (let j = c; j <= n; j++) A[k][j] -= f * A[c][j]; } }
    const w = A.map((row, k) => row[n] / row[k]), off = rows.map(([x, y]) => Math.abs(y[axis] - x.reduce((t, v, j) => t + v * w[j], 0))).sort((a, b) => a - b);
    assert.ok(off[off.length >> 1] < 3, `axis ${axis}: ${off[off.length >> 1].toFixed(2)} uT off`);
  }
});
test('hands drawn for the search can be made, and are of every kind', () => {
  const r = rng(4), H = Array.from({length: 600}, () => anyHand(r));
  for (const p of H) p.forEach((v, i) => assert.ok(v >= REACH[i].min && v <= REACH[i].max));
  for (let f = 0; f < 5; f++) { const b = H.map((p) => fingerFlexion(p)[f]); assert.ok(b.filter((v) => v < .25).length > 100 && b.filter((v) => v > .7).length > 100, `finger ${f}`); }
});
for (const name of ['flat', 'three', 'point', 'fist']) test(`${name}: other hands that read the same, and can be made`, () => {
  const [pose] = still.reach([GESTURES.find((g) => g[0] === name)[2]]), {reading, twins} = alikes(pose, still), here = fingerFlexion(pose);
  assert.ok(twins.length >= 3, `${twins.length} found`);
  for (const t of twins) {
    still.read(t.pose).forEach((v, j) => { assert.ok(Math.abs(v - reading[j]) < CLOSE + 1e-9); assert.ok(Math.abs(v) <= RAIL); });
    assert.ok(Math.max(...t.fingers.map((v, j) => Math.abs(v - here[j]))) > .2);
    assert.ok(Math.hypot(...still.reach([t.pose])[0].map((v, j) => v - t.pose[j])) < .5, 'the puck is in the way');
    t.pose.forEach((v, i) => assert.ok(v >= REACH[i].min && v <= REACH[i].max));
  }
});
test('a hand that brings a magnet too close to simulate is left out, not the end of the search', () => {
  const three = GESTURES.find((g) => g[0] === 'three')[2], w = wornStill(207), {twins} = alikes(w.reach([three])[0], w, {seed: 207}); assert.ok(twins.length > 0); twins.forEach((q) => assert.ok(q.reading.every(Number.isFinite)));
  const close = {read: () => { throw new RangeError('too close'); }, reach: (p) => p}; assert.deepEqual(alikes(three, close, {tries: 30}), {reading: null, twins: []});
  assert.throws(() => alikes(three, {read: () => { throw new TypeError('a real mistake'); }, reach: (p) => p}, {tries: 30}), TypeError);
});
