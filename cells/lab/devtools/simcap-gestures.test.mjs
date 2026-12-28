// The named poses: within the joints' ranges, distinct, each visited once and held by a scripted session, the pinches touching.
import assert from 'node:assert/strict';
import {GESTURES, tour} from '../client/simcap/gestures.mjs';
import {JOINTS, THUMB, handPose} from '../client/simcap/pose.mjs';
import {singleSession, singleMotion, VISIT} from '../client/simcap/single.mjs';
import {wornSession} from '../client/simcap/built.mjs';
for (const [k,, p] of GESTURES) { assert.equal(p.length, 19, k); p.forEach((v, i) => assert.ok(v >= JOINTS[i].min && v <= (i === 1 ? THUMB.wrap.max : JOINTS[i].max), `${k} ${JOINTS[i].name} ${v}`)); }
assert.equal(new Set(GESTURES.map((g) => g[0])).size, GESTURES.length);
const T = tour(101); assert.deepEqual(T.map((g) => g[0]).sort(), GESTURES.map((g) => g[0]).sort()); assert.notDeepEqual(T, tour(102)); assert.ok(1 + VISIT * T.length <= 40);
const {poses} = singleMotion({...singleSession(101), script: T.map((g) => g[2])}, {seconds: 40, hz: 25});
T.forEach((g, n) => { const p = poses[Math.round((1 + VISIT * (n + .85)) * 25)]; p.forEach((v, i) => assert.ok(Math.abs(v - g[2][i]) < 1e-9, g[0])); });
const gap = (key, f) => { const h = handPose(GESTURES.find((g) => g[0] === key)[2]), a = h[0].pts.at(-1), b = h[f].pts.at(-1); return 1000 * Math.hypot(...a.map((v, j) => v - b[j])); };
assert.ok(gap('ok', 1) < 20 && gap('pinch', 1) < 20 && gap('pinch', 2) < 20);
// the thumb of a fist lies in front of the index and middle fingers, touching neither
{ const h = handPose(GESTURES.find((g) => g[0] === 'fist')[2]), tip = h[0].pts.at(-1), m = h[2].pts; assert.ok(tip[0] > h[1].pts[2][0] && tip[2] > m[2][2] + .008 && tip[1] < m[1][1] && h[0].contact < .05, 'thumb across the fist ' + tip); }
const a = wornSession(101, {seconds: 4}), b = wornSession(101, {seconds: 4, nudge: false});
assert.ok(a.fr.some((f) => Math.hypot(...f.seat.shift) > .0005)); assert.ok(b.fr.every((f) => !f.seat)); assert.deepEqual(a.fr.map((f) => f.pose), b.fr.map((f) => f.pose));
console.log(`simcap gestures ok: ${GESTURES.length} poses in range, each held in a session; the puck moves only when nudged`);
