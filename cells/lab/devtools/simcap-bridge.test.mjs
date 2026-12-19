// The Device view's two converters: the GAMBIT packet decoder (gambit-ble.mjs) and the camera landmarks → simulator
// joints (handcam.mjs). Run: node devtools/simcap-bridge.test.mjs
import assert from 'node:assert/strict';
import {decode, packetParser, PACKET} from '../client/simcap/gambit-ble.mjs';
import {jointsFromLandmarks} from '../client/simcap/handcam.mjs';
import {JOINTS} from '../client/simcap/pose.mjs';

// ── packets: build them the way the firmware's emitBinary() does ──
function packet(raw, t, {batt = 87, temp = 21} = {}) {
  const b = new Uint8Array(PACKET), v = new DataView(b.buffer);
  b[0] = 0xAB; b[1] = 0xCD; raw.forEach((x, i) => v.setInt16(2 + 2 * i, x, true)); v.setUint32(20, t, true);
  b[24] = (1 << 6) | 1; b[25] = 0; b[26] = batt; b[27] = temp + 40; return b;
}
const raw = [-242, -207, 8366, 51, -441, 0, 477, 431, 744];            // first sample of the 2025-12-31 12:34 capture
const p = decode(packet(raw, 490));
assert.deepEqual(p.raw, raw); assert.equal(p.t, 490); assert.equal(p.battery, 87); assert.equal(p.temp, 21);
// the collector stored this sample as mx_ut 42.08984375, my_ut −46.58203125, mz_ut 72.65625; ax_g −0.029541015625; gy_dps −3.8589…
assert.deepEqual(p.mag, [42.08984375, -46.58203125, 72.65625]);
assert.equal(p.accel[0], -0.029541015625); assert.ok(Math.abs(p.gyro[1] - -3.8589429471473573) < .01);
assert.equal(p.rail, false); assert.equal(decode(packet([0, 0, 8192, 0, 0, 0, 0, 32767, 0], 1)).rail, true);

// a stream with a text frame in front, split across notifications at awkward places, one corrupt packet in the middle
const text = new TextEncoder().encode('\x02STREAM_START:12:{"hz":26}\x03');
const good = [0, 1, 2, 3].map((k) => packet([0, 0, 8192, k, 0, 0, 100 * k, 0, 0], 1000 + 40 * k));
const corrupt = packet([0, 0, 100, 0, 0, 0, 0, 0, 0], 1100);         // accelerometer magnitude far below 0.5 g
const all = new Uint8Array([...text, ...good[0], ...good[1], ...corrupt, ...good[2], ...good[3]]);
const got = [], parser = packetParser((q) => got.push(q));
for (const cut of [5, 17, 30, 31, 70, 99, all.length]) parser.push(all.slice(got.cut ?? 0, cut)), got.cut = cut;
assert.deepEqual(got.map((q) => q.t), [1000, 1040, 1080, 1120]);
assert.deepEqual(got.map((q) => q.raw[3]), [0, 1, 2, 3]);
assert.ok(parser.rejected >= 1);

// ── landmarks: a hand built with known bends; MediaPipe's order (wrist; thumb 1–4; index 5–8 … little 17–20) ──
const deg = Math.PI / 180;
// each finger runs out from the wrist along its own ray d (in the palm plane); bends turn it towards +z, so the angle at
// each landmark is exactly the bend given (segment i is turned by the sum of the bends up to and including i)
function chain(start, d, bends, lengths) {
  const pts = []; let a = 0, p = start;
  lengths.forEach((len, i) => { a += bends[i] * deg; p = {x: p.x + d[0] * Math.cos(a) * len, y: p.y + d[1] * Math.cos(a) * len, z: p.z + Math.sin(a) * len}; pts.push(p); });
  return pts;
}
const ray = (x, y) => { const n = Math.hypot(x, y); return [x / n, y / n]; };
function hand(b) {   // b: [thumb bend, [mcp, pip, dip] × 4]
  const W = {x: 0, y: 0, z: 0}, L = [W], dt = ray(-.6, 1), cmc = {x: dt[0] * .03, y: dt[1] * .03, z: 0};
  L.push(cmc, ...chain(cmc, dt, [0, b[0] / 2, b[0] / 2], [.03, .025, .02]));
  [-.02, 0, .02, .035].forEach((x, f) => {
    const d = ray(x, .08), m = {x: d[0] * .082, y: d[1] * .082, z: 0};
    L.push(m, ...chain(m, d, b[1 + f], [.04, .025, .02]));
  });
  return L;
}
const open = jointsFromLandmarks(hand([0, [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]));
assert.equal(open.joints.length, JOINTS.length);
assert.ok(open.q.every((v) => v < .02), `open hand q ${open.q}`);
const bent = jointsFromLandmarks(hand([80, [60, 80, 40], [0, 0, 0], [30, 90, 60], [70, 100, 70]]));
const near = (a, b, tol = .5) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
near(bent.joints[3], 60); near(bent.joints[4], 80); near(bent.joints[5], 40);    // index mcp, pip, dip
near(bent.joints[7], 0); near(bent.joints[8], 0);                                // middle straight
near(bent.joints[11], 30); near(bent.joints[12], 90); near(bent.joints[13], 60); // ring
near(bent.joints[15], 70); near(bent.joints[16], 100); near(bent.joints[17], 70); // little
near(bent.q[1], (60 + 80 + 40 - 14) / 189, .01); near(bent.q[2], 0, .01);
const over = jointsFromLandmarks(hand([0, [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 130, 0]]));
near(over.joints[16], JOINTS[16].max);                                           // little pip 130° clamps to its range
near(over.measured[16], 130);                                                    // …while measured keeps the reading

// round trip through the simulator's own hand: landmarks placed where handPose puts the joints (v2 thumb, a wrist on
// the middle finger's line; the thumb without the simulator's contact push) give back the pose, thumb and spread included
{
  const {handPose, thumbV2} = await import('../client/simcap/pose.mjs');
  const {rigDefaults} = await import('../client/simcap/physics.mjs');
  const P = (v) => ({x: v[0], y: v[1], z: v[2]});
  const marks = (pose) => { const h = handPose(pose, rigDefaults); return [P([-.006, -.01, 0]), ...thumbV2(pose, rigDefaults, 0).pts.map(P), ...h.slice(1).flatMap((f) => f.pts.map(P))]; };
  const poses = [
    [20, 10, 30, 30, 40, 20, -5, 10, 20, 10, 0, 50, 60, 30, 8, 60, 70, 40, 12],
    [12, 0, 5, 4, 5, 5, 0, 4, 5, 5, 0, 4, 5, 5, 0, 4, 5, 5, 0],
    [40, 30, 50, 60, 90, 50, 10, 70, 100, 60, -10, 20, 30, 20, 0, 0, 10, 0, 15],
  ];
  for (const pose of poses) {
    const {joints, q} = jointsFromLandmarks(marks(pose));
    joints.forEach((v, i) => { if (i > 2 && (i - 3) % 4 === 3 && pose[i - 3] > 60) return; near(v, pose[i], .1); });   // spread fades past ~60° flexion
    assert.equal(q.length, 5);
  }
  const rest = jointsFromLandmarks(marks(poses[1]));
  assert.ok(rest.q.every((v) => v < .03), `rest q ${rest.q}`);
}
console.log('simcap bridge ok: packet decoding (collector convention, split and corrupt streams), landmarks → joints, round trip through the simulated hand');

// open-hand zero: an offset hand zeroed on itself reads rest; a bend added on top survives
{
  const {applyZero} = await import('../client/simcap/handcam.mjs');
  const {synergy} = await import('../client/simcap/pose.mjs');
  const rest = synergy([0, 0, 0, 0, 0]);
  const open = rest.map((v, i) => (i >= 3 && (i - 3) % 4 !== 3 ? v + 15 : v));
  const z = {joints: open, q: [0.2, 0.2, 0.2, 0.2, 0.2]};
  const a = applyZero({joints: open, q: z.q}, z);
  assert.ok(a.q.every((v) => v < 1e-9), `zeroed open hand q=${a.q}`);
  const bent = [...open]; bent[4] += 60;                       // index pip +60
  const b = applyZero({joints: bent, q: [0.6, 0, 0, 0, 0]}, z);
  assert.ok(Math.abs(b.joints[4] - (rest[4] + 60)) < 1e-9 && Math.abs(b.q[1] - 60 / 189) < 1e-9, `index ${b.joints[4]} q ${b.q[1]}`);
  assert.deepEqual(applyZero({joints: bent, q: [1, 2]}, null).q, [1, 2]);
  // a resting spread past the ±15° limit (little finger at +27°): zeroing the unclamped reading frees the joint
  const wide = [...rest]; wide[18] = 27; const clipped = [...rest]; clipped[18] = 15;
  const zw = {joints: clipped, measured: wide, q: z.q};
  const spread = [...wide]; spread[18] = 22;                   // little finger drawn in 5° from its rest
  near(applyZero({joints: clipped, measured: spread, q: z.q}, zw).joints[18], -5);
  near(applyZero({joints: clipped, measured: wide, q: z.q}, zw).joints[18], 0);
  console.log('ok open-hand zero');
}
