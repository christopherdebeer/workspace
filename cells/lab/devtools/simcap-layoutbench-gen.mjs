// SIMCAP layout benchmark: the same hands, wrist motion, rigs and noise draws rendered through three magnet layouts,
// for a paired comparison of learned estimators (devtools/simcap-seqbench-train.py, scored by
// devtools/simcap-seqbench-score.mjs). Sequence benchmark v1 (simcap-seqbench-gen.mjs) stays frozen; this differs:
//   - field plant: devtools/simcap-seat-plant.mjs (finite axial annuli, hand size and finger-length scaling); the package
//     sits at its neutral placement, or with SIMCAP_WEAR=strap moves on the seat plant's elastic strap under the
//     seat-replay study's load model (grip, a slow drive, wrist rate, tugs every ~8 s), one package path per session.
//     SIMCAP_WEAR_IMU: 'rotate' (default; the 2026-12-16 wear study) only turns the wrist's IMU readings into the moved
//     package's frame; 'full' (2026-12-17) also gives the IMU the package's own motion on the strap: the gyro reads the
//     package's attitude rate (wrist rate plus its rotation relative to the hand) and the accelerometer adds the
//     package's translational acceleration on the hand (second difference of its displacement)
//   - SPLIT=probe (2026-12-17): paired sessions, seeds 330000 + i/2, test prior and test hand sizes. Even i 'probe-hold',
//     odd i 'probe-move', identical except one finger: in each episode (every 6 s) a finger's neighbour bends ≥ 0.4
//     flexion in 0.5–0.9 s; the target finger holds, or (move) makes a slow independent change of 0.08–0.2 flexion over
//     1.0–1.6 s starting −0.3…+0.5 s from the neighbour's onset, then returns 1 s later. Episodes go in the meta.
//     SPLIT=probetrain / probeval: the same episodes on new rigs (seeds 340000 / 350000) with the training pose prior,
//     for detectors trained on hold/move labels. SIMCAP_LAYOUTS=dorsal,… renders only those layouts.
//     SIMCAP_FIXED_RIG=<seed> puts every session on that seed's rig (ring mounts, sensor gain/offset, hand size and
//     lengths, noise) while motion, wrist and episodes stay per session: a learner's "known geometry" condition.
//   - heading sources (2026-12-17), written beside each shard; neither changes X, Y or valid:
//     SIMCAP_REFMAG=20,40,60  a reference magnetometer on the package, that many mm proximal of the palm sensor
//       (toward the wrist, rigid with it, same orientation): Earth field plus the rings' field there, its own
//       residual offset (σ 1 µT, as after a rotation calibration) and gain (σ 1 %), 0.5 µT noise and the same
//       quantisation as the palm sensor → <shard>.ref<D>.f32 [S,T,3] (µT, sensor frame)
//     SIMCAP_GYRO_ANCHOR=2,5  the Earth field in the sensor frame as the IMU's attitude filter (imu.mjs
//       attitudeFilter, gyro integration with accelerometer tilt correction) computes it, started from a heading
//       anchor with that σ error (pitch and roll a fifth): heading then drifts with the gyro bias
//     SIMCAP_ROUTINE=18 (2026-12-18) a guided calibration routine (open, fist, each finger alone) replaces the first 18 s (the routine itself
//       takes 12–17 s, then the session's motion eases in by 18 s),
//       then the session's own motion (withRoutine). The rest of the session is unchanged.
//       → <shard>.earthgyro<σ>.f32 [S,T,3]; per session heading error at 10, 30 and 59 s in the meta. Unworn only.
//     SIMCAP_WEAR=saddle (2026-12-17) the seat plant's saddle design (sidewalls, heel stop, supports with a dead zone)
//       under the same load model as the strap.
//     SIMCAP_WEAR=anatomic (2026-12-18) the strap's grip coupling replaced by the palm finite-element study's pose map
//       (anatomicOffset), amplitude 0.6–1.4 per session; drive, wrist-rate load and tugs as for strap.
//     SIMCAP_SEAT_OUT=1  the package's placement per frame → <shard>.seat.f32 [S,T,6]: displacement (mm) and
//       rotation angles (°) on the hand, for "slip known" oracle inputs
//     SIMCAP_EARTH_PKG=1  the true Earth field in the package (sensor) frame, which under wear differs from the hand
//       frame by the package's rotation on the strap → <shard>.earthpkg.f32 [S,T,3] (µT, before gain and offset)
//     shared by every layout; its tilt turns the magnetometer and the co-mounted IMU alike
//   - layouts: 'dorsal'   five dorsal discs on the proximal segments (signs + + − + −)
//              'hybridL'  radial thumb disc + four axial annuli (+ + − − −), little annulus on the distal segment
//              'hybridRL' as hybridL, ring annulus distal as well
//   - start pose: train/val half open, half a random pose; test always a random pose (held 1 s)
//   - held-out behaviour: test 'structured' sessions use a grammar with four shapes not in training and different
//     transitions; 'sparse' keeps exactly stationary fingers while one or two neighbours move
// node devtools/simcap-layoutbench-gen.mjs <split: train|val|test> <first> <count> <out-dir> [seconds=60]
// Writes <out-dir>/<layout>/<split>-<first>.{X.f32,Y.f32,valid.u8,json}: inputs (10) and targets (39) as v1.
import {writeFileSync, readFileSync, mkdirSync} from 'node:fs';
import {rng, add, sub, mul, norm, dot} from '../client/simcap/model.js';
import {measure} from '../client/simcap/physics.mjs';
import {JOINTS, synergy, handPose} from '../client/simcap/pose.mjs';
import {COUPLING, setHandPrior, randomPose, fingerFlexion, singleSession} from '../client/simcap/single.mjs';
import {imuTrack, earthFrom, rotation, attitudeFilter, attitudeError} from '../client/simcap/imu.mjs';
import {boardField, placement, newSeat, advanceSeat, tips, cross, clamp, gauss} from './simcap-seat-plant.mjs';

export const HZ = 25, NIN = 10, NOUT = 39, FAMILIES = ['random', 'sparse', 'structured'];
export const LAYOUTS3 = {dorsal: {family: 'dorsal', distal: []}, hybridL: {family: 'hybrid', distal: [4]}, hybridRL: {family: 'hybrid', distal: [3, 4]}};
export const SEEDS = {train: 300000, val: 310000, test: 320000, probe: 330000, probetrain: 340000, probeval: 350000, kinmus: 360000, kmtrain: 370000, kmval: 380000};
const [SPLIT = 'train', FIRSTs = '0', COUNTs = '3', OUT = '/tmp/layoutbench', SECs = '60'] = process.argv.slice(2);
const all = JSON.parse(readFileSync(new URL('./data/hand-prior-kinmus.json', import.meta.url), 'utf8')).poses;
const TESTLIKE = SPLIT === 'test' || SPLIT === 'probe' || SPLIT === 'kinmus';
// SPLIT=kinmus|kmtrain|kmval (2026-12-17): real hand motion. SIMCAP_POSES=<file> [R,T,19] float32 joint paths at 25 Hz
// (devtools/simcap-kinmus-convert.py); session i plays row i mod R on its own rig (seed SEEDS[SPLIT] + i), so indices
// beyond R replay the same motion on further rigs; attitude, IMU and wear stay synthetic.
const KM = ['kinmus', 'kmtrain', 'kmval'].includes(SPLIT) ? (() => { const b = readFileSync(process.env.SIMCAP_POSES); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); })() : null;
setHandPrior(all.filter((_, i) => i % 2 === (TESTLIKE ? 1 : 0)));
const ease = (t) => t * t * t * (10 - 15 * t + 6 * t * t), unit = (v) => mul(v, 1 / norm(v)), rad = Math.PI / 180;
const OPEN5 = [.05, .05, .05, .05, .05];

const VOCAB = {open: [.05, .05, .05, .05, .05], fist: [.8, .95, .95, .95, .95], point: [.7, .05, .9, .9, .9], pinch: [.6, .55, .1, .1, .1],
  peace: [.8, .05, .05, .9, .9], thumbsUp: [.05, .95, .95, .95, .95], grasp: [.45, .5, .5, .5, .5], hook: [.1, .7, .7, .7, .7],
  three: [.05, .05, .05, .9, .9], tripod: [.55, .5, .5, .1, .1], callMe: [.05, .95, .95, .95, .05], rest: [.25, .3, .35, .4, .45]};
// test-only shapes: each isolates fingers the training vocabulary always moves together
const HELD = {rock: [.7, .05, .9, .9, .05], pinkyUp: [.8, .9, .9, .9, .05], ringBend: [.1, .1, .1, .8, .1], middleBend: [.1, .1, .8, .1, .1]};
const grammar = (shapes, seed) => { const names = Object.keys(shapes), r = rng(seed);
  return {names, shapes, T: names.map((a, i) => { const w = names.map((b, j) => (i === j ? 0 : r() < .35 ? 1 + 4 * r() : .05)); const z = w.reduce((s, v) => s + v, 0); return w.map((v) => v / z); })}; };
const testShapes = Object.fromEntries([...Object.entries(VOCAB).filter(([n]) => !['three', 'tripod', 'callMe', 'hook'].includes(n)), ...Object.entries(HELD)]);
const GRAMMAR = TESTLIKE ? grammar(testShapes, 9191) : grammar(VOCAB, 4242);

function poses(s, family, seconds) {
  const r = rng(s.seed * 7919 + 11), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
  const coupling = ['tight', 'natural', 'independent', 'real'][Math.floor(4 * r())], nat = COUPLING.natural;
  const jit = {d: [0, 0, 0, 0, 0], e: [0, 0, 0, 0, 0]};
  const shape = (f, cp, moving = [0, 1, 2, 3, 4]) => { for (const i of moving) { jit.d[i] = cp.joint * (i ? 1 : .5) * g(); jit.e[i] = (i ? cp.abd : cp.joint * .5) * g(); }
    const p = synergy(f); for (let k = 0; k < 4; k++) { const o = 3 + 4 * k; p[o] += jit.d[k + 1]; p[o + 1] -= jit.d[k + 1]; p[o + 3] = jit.e[k + 1]; } p[0] += jit.d[0]; p[1] += jit.e[0];
    return p.map((v, i) => clamp(v, JOINTS[i].min, JOINTS[i].max)); };
  const randomStart = SPLIT === 'test' || r() < .5;
  let flex = randomStart ? [0, 1, 2, 3, 4].map(() => .1 + .8 * r()) : [...OPEN5], word = Math.floor(r() * GRAMMAR.names.length);
  const start = shape(flex, randomStart ? nat : {joint: 0, abd: 0});
  const target = () => {
    if (family === 'random') return randomPose(COUPLING[coupling], r, g);
    if (family === 'sparse') { const k = r() < .7 ? 1 : 2, pick = []; while (pick.length < k) { const i = Math.floor(5 * r()); if (!pick.includes(i)) pick.push(i); }
      pick.forEach((i) => { let v; do v = r(); while (Math.abs(v - flex[i]) < .25); flex[i] = v; }); return shape(flex, nat, pick); }
    let u = r(), j = 0; while (j < GRAMMAR.names.length - 1 && (u -= GRAMMAR.T[word][j]) > 0) j++; word = j;
    return shape(GRAMMAR.shapes[GRAMMAR.names[j]].map((v) => clamp(v + .05 * g(), 0, 1)), nat);
  };
  const dur = () => (family === 'structured' ? .3 + .5 * r() : .4 + .8 * r()), hold = () => (family === 'structured' ? .2 + 1.3 * r() : r() < .3 ? .3 + .5 * r() : .15);
  const N = Math.round(seconds * HZ), out = [];
  let t0 = 1, from = start, to = target(), d = dur(), h = hold();
  for (let k = 0; k < N; k++) { const t = k / HZ; if (t < 1) { out.push(start); continue; }
    while (t > t0 + d + h) { t0 += d + h; from = to; to = target(); d = dur(); h = hold(); }
    const a = ease(Math.min(1, (t - t0) / d)); out.push(from.map((v, i) => v + (to[i] - v) * a)); }
  return {poses: out, coupling: family === 'random' ? coupling : null, randomStart};
}

/** seat-plant hand with a chosen set of distal annuli (simcap-seat-plant.mjs sampleHand always moves the little one) */
function handFor(q, rig, family, distal) {
  const half = [0, 8.5, 9.5, 9, 7.5];
  const mounts = rig.mounts.map((m, i) => { const sign = SIGNS ? SIGNS[i] : family === 'hybrid' ? [1, 1, -1, -1, -1][i] : [1, 1, -1, 1, -1][i];
    if (!distal.includes(i)) return {...m, sign}; const hl = half[i] * rig.size * rig.length[i];
    return {...m, sign, segment: 2, slide: clamp(m.slide + 2, -hl + 3, hl - 3)}; });
  return handPose(q, {...rig.config, mounts}).map((f, i) => {
    const base = f.pts[0], factor = rig.size * rig.length[i], pts = f.pts.map((p) => add(mul(base, rig.size), mul(sub(p, base), factor)));
    const j = f.ringSegment, m = mounts[i], t = unit(sub(pts[j + 1], pts[j]));
    const mid = mul(add(f.pts[j], f.pts[j + 1]), .5), newMid = mul(add(pts[j], pts[j + 1]), .5), centre = add(newMid, sub(f.marker.centre, mid));
    const transverse = unit(sub(f.marker.lateral, mul(t, dot(f.marker.lateral, t)))), a = m.tilt * rad;
    const axis = add(mul(t, Math.cos(a)), mul(cross(transverse, t), Math.sin(a)));
    return {pts, marker: {...f.marker, centre}, mid: add(newMid, mul(t, m.slide * .001)), axis, transverse, across: cross(axis, transverse), mount: m};
  });
}

/** paired probe episodes: everything drawn the same for hold and move; only the target finger's path differs */
function probePoses(s, seconds, mode) {
  const r = rng(s.seed * 7919 + 17), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), nat = COUPLING.natural;
  const jd = [0, 1, 2, 3, 4].map((i) => nat.joint * (i ? 1 : .5) * g()), je = [0, 1, 2, 3, 4].map((i) => (i ? nat.abd : nat.joint * .5) * g());
  const shapeF = (f) => { const p = synergy(f); for (let k = 0; k < 4; k++) { const o = 3 + 4 * k; p[o] += jd[k + 1]; p[o + 1] -= jd[k + 1]; p[o + 3] = je[k + 1]; }
    p[0] += jd[0]; p[1] += je[0]; return p.map((v, i) => clamp(v, JOINTS[i].min, JOINTS[i].max)); };
  const base = [0, 1, 2, 3, 4].map(() => .15 + .6 * r()), flex0 = base.slice(), N = Math.round(seconds * HZ), episodes = [], tracks = [];
  const seg = (a, b, t0, d) => (t) => a + (b - a) * ease(clamp((t - t0) / d, 0, 1));
  for (let t = 1.5; t + 5.5 < seconds; t += 6) {
    const target = Math.floor(5 * r()), neighbour = target === 0 ? 1 : target === 4 ? 3 : target + (r() < .5 ? -1 : 1);
    const from = base[neighbour]; let to; do to = .05 + .9 * r(); while (Math.abs(to - from) < .4);
    const nbDur = .5 + .4 * r(), moveOn = t - .3 + .8 * r(), moveDur = 1 + .6 * r(), size = .08 + .12 * r();
    const delta = (base[target] + size > .95 || (base[target] - size >= .05 && r() < .5)) ? -size : size, back = moveOn + moveDur + 1;
    episodes.push({target, neighbour, nbOn: t, nbDur: +nbDur.toFixed(3), nbFrom: +from.toFixed(3), nbTo: +to.toFixed(3), moveOn: +moveOn.toFixed(3), moveDur: +moveDur.toFixed(3), delta: +delta.toFixed(3)});
    const nb = seg(from, to, t, nbDur); tracks.push([neighbour, t, (u) => nb(u)]);
    if (mode === 'move') { const up = seg(base[target], base[target] + delta, moveOn, moveDur), down = seg(base[target] + delta, base[target], back, 1.2);
      tracks.push([target, moveOn, (u) => (u < back ? up(u) : down(u))]); }
    base[neighbour] = to;
  }
  const out = [];
  for (let k = 0; k < N; k++) { const t = k / HZ, f = flex0.slice();
    for (const [i, t0, fn] of tracks) if (t >= t0) f[i] = fn(t);   // later tracks of a finger start after earlier ones end
    out.push(shapeF(f)); }
  return {poses: out, coupling: null, randomStart: true, episodes};
}

/** SIMCAP_ROUTINE=<seconds> (2026-12-18): a guided calibration routine replaces the session's first seconds: open
 *  hold, a fist, then each finger bent alone in turn (thumb → little) as far as a person can isolate it, then open
 *  again; the session's own motion follows unchanged (eased in over the last second). Per person: timing (±20 %), depth
 *  (0.6–0.9 flexion), enslavement of the neighbours (Zatsiorsky-like pattern × 0.5–1.5) and joint jitter. */
const ENSLAVE = [[0, .08, 0, 0, 0], [.05, 0, .3, .1, .05], [0, .25, 0, .35, .15], [0, .1, .3, 0, .45], [0, .05, .15, .4, 0]];
function withRoutine(s, P, seconds) {
  const r = rng(s.seed * 7919 + 23), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), nat = COUPLING.natural;
  const jd = [0, 1, 2, 3, 4].map((i) => nat.joint * (i ? 1 : .5) * g()), je = [0, 1, 2, 3, 4].map((i) => (i ? nat.abd : nat.joint * .5) * g());
  const shapeF = (f) => { const p = synergy(f); for (let k = 0; k < 4; k++) { const o = 3 + 4 * k; p[o] += jd[k + 1]; p[o + 1] -= jd[k + 1]; p[o + 3] = je[k + 1]; }
    p[0] += jd[0]; p[1] += je[0]; return p.map((v, i) => clamp(v, JOINTS[i].min, JOINTS[i].max)); };
  const ens = .5 + r(), sp = .85 + .3 * r(), keys = [];   // [time, flex5]
  const open = () => [0, 1, 2, 3, 4].map(() => .05 + .04 * r());
  let t = 0; const at = (dt, f) => { t += dt * sp * (.85 + .3 * r()); keys.push([t, f]); };
  keys.push([0, open()]); at(1, open());
  const fist = [0, 1, 2, 3, 4].map(() => .8 + .15 * r()); at(.8, fist); at(.6, fist); at(.8, open()); at(.3, open());
  for (let i = 0; i < 5; i++) { const depth = .6 + .3 * r(), f = open(); f[i] = depth;
    for (let j = 0; j < 5; j++) if (j !== i) f[j] = clamp(f[j] + ens * ENSLAVE[i][j] * depth * (.7 + .6 * r()), 0, 1);
    at(.8, f); at(.4, f); at(.8, open()); at(.2, open()); }
  const N = Math.min(P.length, Math.round(seconds * HZ)), end = keys[keys.length - 1][0], out = P.slice();
  for (let k = 0; k < N; k++) { const tt = k / HZ; let f;
    if (tt >= end) f = keys[keys.length - 1][1];
    else { let j = 0; while (keys[j + 1][0] <= tt) j++; const [a, fa] = keys[j], [b, fb] = keys[j + 1], u = ease((tt - a) / (b - a)); f = fa.map((v, i) => v + (fb[i] - v) * u); }
    const q = shapeF(f), w = ease(clamp((tt - (seconds - 1)) / 1, 0, 1)); out[k] = q.map((v, i) => v + (P[k][i] - v) * w); }
  return {poses: out, routineEnd: +Math.min(end, seconds).toFixed(2)};
}

const WEAR = process.env.SIMCAP_WEAR || 'none', WEAR_IMU = process.env.SIMCAP_WEAR_IMU || 'rotate';
const mm3 = (A, B) => A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
/** attitude rate (°/s, body frame) between two body-from-world rotations, as imu.mjs's imuTrack computes it */
function rateOf(R0, R1) {
  const D = mm3(R1, R0.map((_, i) => [R0[0][i], R0[1][i], R0[2][i]])), dt = 1 / HZ;
  const th = Math.acos(clamp((D[0][0] + D[1][1] + D[2][2] - 1) / 2, -1, 1)), f = th < 1e-9 ? 1 / (2 * dt) : th / (2 * Math.sin(th) * dt);
  return [(D[1][2] - D[2][1]) * f, (D[2][0] - D[0][2]) * f, (D[0][1] - D[1][0]) * f].map((v) => v * 180 / Math.PI);
}
/** the IMU as the worn package reads it (see SIMCAP_WEAR_IMU above); seat.relative is package-from-hand */
function wornImu(att, ins, at) {
  if (WEAR === 'none') return ins;
  if (WEAR_IMU === 'rotate') return ins.map((m, k) => ({gyro: apply3(at[k].relative, m.gyro), accel: apply3(at[k].relative, m.accel)}));
  if (WEAR_IMU !== 'full') throw Error('SIMCAP_WEAR_IMU: rotate | full');
  const N = ins.length, Rp = att.map((a, k) => mm3(at[k].relative, rotation(...a)));
  return ins.map((m, k) => {
    const w = rateOf(Rp[k === 0 ? 0 : k - 1], Rp[k === 0 ? 1 : k]), c = clamp(k, 1, N - 2);
    const acc = [0, 1, 2].map((i) => (at[c + 1].d[i] - 2 * at[c].d[i] + at[c - 1].d[i]) * HZ * HZ * .001);   // mm → m/s²
    return {gyro: w.map((v, i) => v + m.gyro[i] - m.rate[i]), accel: add(apply3(at[k].relative, m.accel), apply3(at[k].relative, acc))};
  });
}
const apply3 = (M, v) => M.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
/** the package's placement frame by frame: neutral, or worn on the elastic strap (seat-replay load model, primary panel) */
/** SIMCAP_WEAR=anatomic (2026-12-18): the strap's pose coupling refitted from the palm finite-element study
 *  (devtools/simcap-strap-fem.mjs, KIN-MUS paths): the package's placement relative to the open hand as one linear map
 *  of ten joint angles (thumb CMC and opposition, each finger's MCP and PIP), the same for everyone up to an amplitude
 *  per session (0.6–1.4: anatomy and fit). Rows: dx, dy, dz (mm), tilt about x, y, z (deg) per degree of joint angle.
 *  The seat plant's strap dynamics stay for what pose does not set (slow drive, wrist rate, tugs, the skin's stick–slip);
 *  only its grip term, a random direction per session, is replaced. */
const ANATOMIC = {joints: [0, 1, 3, 4, 7, 8, 11, 12, 15, 16], open: [14.25, 1.75, 7.3, 8.8, 7.3, 8.8, 7.3, 8.8, 7.3, 8.8], perDegree: [[0.019833, -0.034972, -0.007018, -0.004675, -0.000892, 0.00859, 0.001508, -0.011735, -0.009677, -0.006674], [-0.006529, 0.000334, 0.000779, 0.000794, 0.000338, 0.001791, 0.000206, -0.003567, -0.002072, 0.000795], [0.017574, 0.021944, 0.001092, 0.00032, -0.001518, -0.00089, 0.014839, 0.001557, 0.005694, 0.00078], [-0.015316, -0.010025, 0.003538, 0.002332, 0.000898, 0.002079, 0.025989, -0.008069, -0.011253, -0.000739], [0.084341, 0.093692, -0.000661, -0.00053, -0.006618, -0.002617, -0.050131, -0.009327, -0.036078, 0.002528], [0.00623, -0.001361, 0.003223, -6e-06, -0.002069, -0.004558, 0.003103, 0.004028, -0.002659, -0.005792]]};
const anatomicOffset = (q, amp) => ANATOMIC.perDegree.map((row) => amp * row.reduce((sum, c, j) => sum + c * (q[ANATOMIC.joints[j]] - ANATOMIC.open[j]), 0));
function packagePath(s, rig, P, ins) {
  const N = P.length, neutral = placement(newSeat(), Array(6).fill(0), rig.size);
  if (WEAR === 'none') return {at: Array(N).fill(neutral), stats: null};
  if (WEAR !== 'strap' && WEAR !== 'saddle' && WEAR !== 'anatomic') throw Error('SIMCAP_WEAR: none | strap | saddle | anatomic');
  const design = WEAR === 'anatomic' ? 'strap' : WEAR, amp = WEAR === 'anatomic' ? .6 + .8 * rng(s.seed + 61211)() : 0;
  const r = rng(s.seed + 55511), vec = (n) => Array.from({length: n}, () => gauss(r));
  const fit = {stiff: .72 + .57 * r(), friction: .65 + .7 * r(), preload: .75 + .5 * r(), gap: .25 + .55 * r(), damping: .8 + .4 * r()};
  const home = vec(6).map((x) => .35 * x), state = newSeat(); state.x = vec(6).map((x) => .75 * x); state.skin = state.x.slice();
  for (let i = 0; i < 35; i++) advanceSeat(state, design, fit, [0, 0, 0, 0, 0, 0], 1 / HZ);
  const loadDir = vec(6), drive = vec(6), phase = Array.from({length: 4}, () => 2 * Math.PI * r()), forceScale = .8 + .5 * r();
  const tugs = []; for (let t = 1 + 8 * r(); t < N / HZ; t += 4 + 8 * r()) tugs.push([t, vec(6)]);
  const at = [], first = placement(state, home, rig.size); let dMax = 0, aMax = 0;
  for (let k = 0; k < N; k++) {
    const q = P[k], t = k / HZ, grip = (q[3] + q[7] + q[11] + q[15]) / 264;
    const load = Array.from({length: 6}, (_, j) => forceScale * ((amp ? 0 : .39) * loadDir[j] * grip + .13 * drive[j] * Math.sin(1.4 * t + phase[j % 4]) + .14 * ins[k].gyro[j % 3] / 90
      + tugs.reduce((sum, [tc, d]) => sum + 1.35 * d[j] * Math.exp(-((t - tc) ** 2) / .038), 0)));
    advanceSeat(state, design, fit, load, 1 / HZ);
    const off = amp ? anatomicOffset(q, amp).map((v, j) => (j < 3 ? v : v * 16 * Math.PI / 180)) : null;   // to the plant's generalized units (lever 16 mm)
    const p = placement(off ? {x: state.x.map((v, j) => v + off[j])} : state, home, rig.size); at.push(p);
    dMax = Math.max(dMax, Math.hypot(...sub(p.d, first.d))); aMax = Math.max(aMax, Math.hypot(...sub(p.angles, first.angles)));
  }
  return {at, stats: {tugs: tugs.length, maxShiftMm: +dMax.toFixed(2), maxTiltDeg: +aMax.toFixed(2)}};
}

function render(s, rig, P, layout, path) {
  const {family, distal} = LAYOUTS3[layout], nr = rng(s.seed * 104729 + 13), N = P.length;
  const {att, imu: IMU} = path;
  const X = new Float32Array(N * NIN), Y = new Float32Array(N * NOUT), valid = new Uint8Array(N); let last = null, clash = 0;
  const rr = rng(s.seed * 7333 + 29), rg = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rr()))) * Math.cos(2 * Math.PI * rr());
  const refSensor = {offset: [0, 1, 2].map(() => rg()), gain: [0, 1, 2].map(() => 1 + .01 * rg())}, REF = REFS.map(() => new Float32Array(N * 3)), EP = new Float32Array(EPKG ? N * 3 : 0), SO = new Float32Array(SEATOUT ? N * 6 : 0), refLast = REFS.map(() => [0, 0, 0]);
  P.forEach((pose, k) => {
    const f = handFor(pose, rig, family, distal); let B;
    const seat = path.at[k], imu = IMU[k];
    try { B = boardField(f, family, seat, earthFrom(rotation(...att[k])), s.sensors[0]); } catch { B = null; clash++; }
    const m = B ? measure([B], s.rig.noise, nr)[0] : null;
    if (SEATOUT) SO.set([...seat.d, ...seat.angles], k * 6);
    if (EPKG) EP.set(apply3(seat.relative, earthFrom(rotation(...att[k]))), k * 3);
    REFS.forEach((D, j) => { const R = seat.relative, off = [0, -D / 1000, 0], back = [0, 1, 2].map((a) => R[0][a] * off[0] + R[1][a] * off[1] + R[2][a] * off[2]);
      let v = refLast[j]; try { v = measure([boardField(f, family, {...seat, site: add(seat.site, back)}, earthFrom(rotation(...att[k])), refSensor)], .5, rr)[0].uT; } catch {}
      refLast[j] = v; REF[j].set(v, k * 3); });
    const reading = m ? m.uT : last ?? [0, 0, 0]; last = reading;
    X.set([...reading, ...imu.gyro, ...imu.accel, m?.rail ? 1 : 0], k * NIN);
    Y.set([...fingerFlexion(pose), ...pose, ...tips(f)], k * NOUT);
    valid[k] = m && !m.rail ? 1 : 0;
  });
  return {X, Y, valid, clash, REF, EP, SO};
}

// SIMCAP_SIGNS=1,1,1,1,1 (2026-12-18): ring polarities, thumb to little (default: the layout's own pattern)
const SIGNS = process.env.SIMCAP_SIGNS ? process.env.SIMCAP_SIGNS.split(',').map(Number) : null;
const REFS = process.env.SIMCAP_REFMAG ? process.env.SIMCAP_REFMAG.split(',').map(Number) : [];
const EPKG = !!process.env.SIMCAP_EARTH_PKG, SEATOUT = !!process.env.SIMCAP_SEAT_OUT;
const ANCHORS = process.env.SIMCAP_GYRO_ANCHOR ? process.env.SIMCAP_GYRO_ANCHOR.split(',').map(Number) : [];
const ROUTINE = +(process.env.SIMCAP_ROUTINE || 0);   // seconds of calibration routine at the start (withRoutine)
const FIXED = +(process.env.SIMCAP_FIXED_RIG || 0);   // every session on this seed's rig (mounts, sensor, hand), own motion
const ONLY = process.env.SIMCAP_LAYOUTS ? process.env.SIMCAP_LAYOUTS.split(',') : Object.keys(LAYOUTS3);
const first = +FIRSTs, count = +COUNTs, SEC = +SECs, t0 = Date.now(), acc = Object.fromEntries(ONLY.map((l) => [l, {X: [], Y: [], V: [], meta: []}]));
for (let i = first; i < first + count; i++) {
  const probe = SPLIT.startsWith('probe'), family = KM ? 'kinmus' : probe ? (i % 2 ? 'probe-move' : 'probe-hold') : FAMILIES[i % 3];
  const s = singleSession(SEEDS[SPLIT] + (probe ? Math.floor(i / 2) : i), {side: 'dorsal'});
  if (FIXED) { const fx = singleSession(FIXED, {side: 'dorsal'}); s.rig = fx.rig; s.mounts = fx.mounts; s.sensors = fx.sensors; }   // one rig, own motion
  const r = rng((FIXED || s.seed) + 27031);
  const rig = {config: s.rig, size: .88 + .24 * r(), length: Array.from({length: 5}, () => .94 + .12 * r()), mounts: s.mounts};
  const {poses: P, coupling, randomStart, episodes} = KM ? {poses: Array.from({length: SEC * HZ}, (_, k) => { const row = i % (KM.length / (SEC * HZ * 19)); return Array.from(KM.subarray((row * SEC * HZ + k) * 19, (row * SEC * HZ + k + 1) * 19)); }), coupling: null, randomStart: null}
    : probe ? probePoses(s, SEC, family.slice(6)) : poses(s, family, SEC);
  const RT = ROUTINE ? withRoutine(s, P, ROUTINE) : null; if (RT) P.splice(0, P.length, ...RT.poses);
  const att = Array.from({length: P.length}, (_, k) => s.wrist.map((w) => w.bias + w.amp * Math.sin(2 * Math.PI * w.f * k / HZ + w.phase)));
  const ins = imuTrack(att, HZ, s.seed * 31 + 5), {at, stats: wear} = packagePath(s, rig, P, ins), imu = wornImu(att, ins, at);
  if (ANCHORS.length && WEAR !== 'none') throw Error('SIMCAP_GYRO_ANCHOR: unworn only');
  const ra = rng(s.seed * 4111 + 7), ga = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, ra()))) * Math.cos(2 * Math.PI * ra()), headErr = {};
  const GY = ANCHORS.map((sd) => { const start = att[0].map((v, a) => v + (a ? sd / 5 : sd) * ga()), est = attitudeFilter(ins, HZ, start), o = new Float32Array(P.length * 3);
    est.forEach((R, k) => o.set(earthFrom(R), k * 3)); headErr[sd] = [10, 30, 59].map((t) => +Math.abs(attitudeError(est[t * HZ], att[t * HZ]).heading).toFixed(2)); return o; });
  for (const layout of ONLY) {
    const R = render(s, rig, P, layout, {att, imu, at}), A = acc[layout];
    A.X.push(R.X); A.Y.push(R.Y); A.V.push(R.valid); (A.REF ||= REFS.map(() => [])).forEach((a, j) => a.push(R.REF[j])); (A.GY ||= ANCHORS.map(() => [])).forEach((a, j) => a.push(GY[j])); if (EPKG) (A.EP ||= []).push(R.EP); if (SEATOUT) (A.SO ||= []).push(R.SO); A.meta.push({seed: s.seed, family, coupling, randomStart, T: P.length, size: rig.size, length: rig.length, clash: R.clash, ...(ANCHORS.length ? {gyroHeadingErrDeg: headErr} : {}), ...(FIXED ? {fixedRig: FIXED} : {}), ...(RT ? {routineEnd: RT.routineEnd} : {}), ...(wear ? {wear} : {}), ...(episodes ? {episodes} : {})});
  }
}
const cat = (arrs) => { const n = arrs.reduce((s, a) => s + a.length, 0), o = new (arrs[0].constructor)(n); let p = 0; for (const a of arrs) { o.set(a, p); p += a.length; } return Buffer.from(o.buffer); };
for (const [layout, A] of Object.entries(acc)) {
  const dir = `${OUT}/${layout}`, tag = `${SPLIT}-${String(first).padStart(4, '0')}`; mkdirSync(dir, {recursive: true});
  REFS.forEach((D, j) => writeFileSync(`${dir}/${tag}.ref${D}.f32`, cat(A.REF[j]))); if (EPKG) writeFileSync(`${dir}/${tag}.earthpkg.f32`, cat(A.EP)); if (SEATOUT) writeFileSync(`${dir}/${tag}.seat.f32`, cat(A.SO)); ANCHORS.forEach((sd, j) => writeFileSync(`${dir}/${tag}.earthgyro${sd}.f32`, cat(A.GY[j])));
  writeFileSync(`${dir}/${tag}.X.f32`, cat(A.X)); writeFileSync(`${dir}/${tag}.Y.f32`, cat(A.Y)); writeFileSync(`${dir}/${tag}.valid.u8`, cat(A.V));
  writeFileSync(`${dir}/${tag}.json`, JSON.stringify({split: SPLIT, layout, ...LAYOUTS3[layout], first, count, hz: HZ, nin: NIN, nout: NOUT, seconds: SEC, wear: WEAR, ...(WEAR !== 'none' ? {wearImu: WEAR_IMU} : {}), grammar: GRAMMAR.names, sessions: A.meta}));
}
console.log(SPLIT, first, count, 'sessions × 3 layouts', ((Date.now() - t0) / 1000).toFixed(1) + 's');
