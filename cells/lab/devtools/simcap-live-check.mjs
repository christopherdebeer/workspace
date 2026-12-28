// The reference side of simcap-live-check.py (27 December 2026): the same wearings and movements through client/simcap/built.mjs, with every random reading error off.
//   node --no-warnings devtools/simcap-live-check.mjs MOTION.f32 OUT_PREFIX SESSIONS SECONDS
import {readFileSync, writeFileSync} from 'node:fs';
import {builtRig, HZ} from '../client/simcap/built.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
import {imuTrack} from '../client/simcap/imu.mjs';
import {rng} from '../client/simcap/model.js';
const [,, motion, out, N, SEC] = process.argv, T = SEC * HZ, b = readFileSync(motion), M = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4), full = 1500;
const rig = builtRig({polarity: 'aligned', puck: 'real', setup: ['earth', 'metal', 'motion'], without: ['stalls'], seat: 'pose', seatMap: SEAT_MAPS, fit: 'worn', hand: 'own', place: 'strap'}), W = [], F = {P0: [], P: [], X: [], Y: [], valid: []};
for (let i = 0; i < N; i++) {
  const s = rig.builtSession(910000 + i), g = s.built.setup.gait, P0 = Array.from({length: T}, (_, k) => Array.from(M.subarray((i * full + k + 300) * 19, (i * full + k + 301) * 19))); s.built.setup.metal.wander = 0; s.rig.noise = 0;
  const att = P0.map((_, k) => { const t = k / HZ, a = s.wrist.map((w) => w.bias + w.amp * Math.sin(2 * Math.PI * w.f * t + w.phase)); if (g) { const w = Math.sin(2 * Math.PI * g.f * t + g.phase); a[0] += g.yaw * w + g.turn * Math.sin(2 * Math.PI * g.turnF * t + g.phase); a[1] += g.pitch * w; a[2] += g.roll * w; } return a; });
  const P = rig.stopAtPuck(P0, s), ins = imuTrack(att, HZ, 1, {gyroNoise: 0, gyroBias: 0, gyroWalk: 0, accelNoise: 0, linear: 0}), R = rig.renderBuilt(s, P, {...s.rig, mounts: s.mounts}, att, ins, rng(1)), H = s.rig.hand;
  for (const [k, v] of Object.entries({P0: P0.flat(), P: P.flat(), X: R.X, Y: R.Y, valid: R.valid})) F[k].push(...v);
  W.push({palm: H.palm, fingers: H.fingers, wide: H.wide, thick: H.thick, digits: H.digits, fan: H.fan, clock: s.mounts.map((m) => m.clock), tilt: s.mounts.map((m) => m.tilt), slide: s.mounts.map((m) => m.slide), radius: s.mounts.map((m) => m.radius), sign: s.mounts.map((m) => m.sign),
    creep: s.creep, D: s.built.D, centre: s.built.centre, fix: s.built.fix, offset: s.sensors[0].offset, gain: s.sensors[0].gain, nudge: .5 + rng(s.seed * 141650963 + 11)(), earth: s.built.setup.earth, metal: s.built.setup.metal.fixed, wander: 0, wrist_amp: s.wrist.map((w) => w.amp), wrist_f: s.wrist.map((w) => w.f), wrist_phase: s.wrist.map((w) => w.phase),
    wrist_bias: s.wrist.map((w) => w.bias), gait_f: g?.f ?? 1, gait_phase: g?.phase ?? 0, turn_f: g?.turnF ?? .1, gait_amp: g ? [g.yaw, g.pitch, g.roll] : [0, 0, 0], turn_amp: g?.turn ?? 0, shake: 0, stalls: 0, noise: 0});
}
for (const [k, v] of Object.entries(F)) writeFileSync(`${out}.${k}`, Buffer.from(Float32Array.from(v).buffer)); writeFileSync(`${out}.json`, JSON.stringify({wearings: W, T}));
