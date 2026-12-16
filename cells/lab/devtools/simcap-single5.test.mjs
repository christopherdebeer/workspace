// single5.mjs: on an exact synergy hand with the rig known, one finger closing from the open hand is followed by the
// switching tracker (imm5), attributed to that finger, and the cued anchor returns the estimate to the open hand.
import assert from 'node:assert/strict';
import {synergy, fieldAt, LAYOUTS} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {earthFrom, rotation} from '../client/simcap/imu.mjs';
import {trackFive, OPEN5, FINGERS} from '../client/simcap/single5.mjs';

const s = singleSession(116101, {side: 'dorsal'}), c = {...s.rig, mounts: s.mounts}, HZ = 25;
const prior = {mu: [.3, .3, .3, .3, .3], C: [0, 1, 2, 3, 4].map((i) => [0, 1, 2, 3, 4].map((j) => (i === j ? .06 : .045)))};
const ease = (t) => t * t * t * (10 - 15 * t + 6 * t * t);
const path = [];
for (let k = 0; k < 4 * HZ; k++) {
  const t = k / HZ, f = [...OPEN5];
  f[3] = t < 1 ? .05 : t < 2 ? .05 + .7 * ease(t - 1) : t < 3 ? .75 : .75 - .7 * ease(Math.min(1, (t - 3) / .6));
  path.push(f);
}
const R = rotation(20, 10, -5);
const frames = path.map((f, k) => {
  const field = fieldAt(synergy(f), [LAYOUTS.A[0]], c, earthFrom(R)).field[0].map((v, j) => v * s.sensors[0].gain[j] + s.sensors[0].offset[j]);
  return {t: k / HZ, R, reading: field, rail: false, cue: k === 4 * HZ - 1};
});
const o = {offset: s.sensors[0].offset, gain: s.sensors[0].gain, hz: HZ, heading: 0};
const est = trackFive(frames, c, prior, 'imm5', o);
const held = est[Math.round(2.8 * HZ)];
const err = held.f.map((v, i) => Math.abs(v - path[Math.round(2.8 * HZ)][i]));
assert.ok(Math.max(...err) < .08, `ring closed, held: max finger error ${Math.max(...err).toFixed(3)}`);
const mid = est[Math.round(1.5 * HZ)].modes, top = FINGERS.reduce((b, n) => (mid[n] > mid[b] ? n : b), FINGERS[0]);
assert.equal(top, 'ring');
const cued = trackFive(frames, c, prior, 'imm5c', o).at(-1);
assert.ok(cued.anchored && Math.max(...cued.f.map((v) => Math.abs(v - .05))) < 1e-9);
console.log(`simcap single5 ok: ring followed (max error ${Math.max(...err).toFixed(3)}), attributed to ${top}, cue anchors`);
