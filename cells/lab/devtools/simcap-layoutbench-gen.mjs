// SIMCAP layout benchmark: the same hands, wrist motion, rigs and noise draws rendered through three magnet layouts,
// for a paired comparison of learned estimators (devtools/simcap-seqbench-train.py, scored by
// devtools/simcap-seqbench-score.mjs). Sequence benchmark v1 (simcap-seqbench-gen.mjs) stays frozen; this differs:
//   - field plant: devtools/simcap-seat-plant.mjs (finite axial annuli, hand size and finger-length scaling); the package
//     sits at its neutral placement, or with SIMCAP_WEAR=strap moves on the seat plant's elastic strap under the
//     seat-replay study's load model (grip, a slow drive, wrist rate, tugs every ~8 s), one package path per session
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
import {imuTrack, earthFrom, rotation} from '../client/simcap/imu.mjs';
import {boardField, placement, newSeat, advanceSeat, tips, cross, clamp, gauss} from './simcap-seat-plant.mjs';

export const HZ = 25, NIN = 10, NOUT = 39, FAMILIES = ['random', 'sparse', 'structured'];
export const LAYOUTS3 = {dorsal: {family: 'dorsal', distal: []}, hybridL: {family: 'hybrid', distal: [4]}, hybridRL: {family: 'hybrid', distal: [3, 4]}};
export const SEEDS = {train: 300000, val: 310000, test: 320000};
const [SPLIT = 'train', FIRSTs = '0', COUNTs = '3', OUT = '/tmp/layoutbench', SECs = '60'] = process.argv.slice(2);
const all = JSON.parse(readFileSync(new URL('./data/hand-prior-kinmus.json', import.meta.url), 'utf8')).poses;
setHandPrior(all.filter((_, i) => i % 2 === (SPLIT === 'test' ? 1 : 0)));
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
const GRAMMAR = SPLIT === 'test' ? grammar(testShapes, 9191) : grammar(VOCAB, 4242);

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
  const mounts = rig.mounts.map((m, i) => { const sign = family === 'hybrid' ? [1, 1, -1, -1, -1][i] : [1, 1, -1, 1, -1][i];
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

const WEAR = process.env.SIMCAP_WEAR || 'none';
const apply3 = (M, v) => M.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
/** the package's placement frame by frame: neutral, or worn on the elastic strap (seat-replay load model, primary panel) */
function packagePath(s, rig, P, ins) {
  const N = P.length, neutral = placement(newSeat(), Array(6).fill(0), rig.size);
  if (WEAR === 'none') return {at: Array(N).fill(neutral), stats: null};
  if (WEAR !== 'strap') throw Error('SIMCAP_WEAR: none | strap');
  const r = rng(s.seed + 55511), vec = (n) => Array.from({length: n}, () => gauss(r));
  const fit = {stiff: .72 + .57 * r(), friction: .65 + .7 * r(), preload: .75 + .5 * r(), gap: .25 + .55 * r(), damping: .8 + .4 * r()};
  const home = vec(6).map((x) => .35 * x), state = newSeat(); state.x = vec(6).map((x) => .75 * x); state.skin = state.x.slice();
  for (let i = 0; i < 35; i++) advanceSeat(state, 'strap', fit, [0, 0, 0, 0, 0, 0], 1 / HZ);
  const loadDir = vec(6), drive = vec(6), phase = Array.from({length: 4}, () => 2 * Math.PI * r()), forceScale = .8 + .5 * r();
  const tugs = []; for (let t = 1 + 8 * r(); t < N / HZ; t += 4 + 8 * r()) tugs.push([t, vec(6)]);
  const at = [], first = placement(state, home, rig.size); let dMax = 0, aMax = 0;
  for (let k = 0; k < N; k++) {
    const q = P[k], t = k / HZ, grip = (q[3] + q[7] + q[11] + q[15]) / 264;
    const load = Array.from({length: 6}, (_, j) => forceScale * (.39 * loadDir[j] * grip + .13 * drive[j] * Math.sin(1.4 * t + phase[j % 4]) + .14 * ins[k].gyro[j % 3] / 90
      + tugs.reduce((sum, [tc, d]) => sum + 1.35 * d[j] * Math.exp(-((t - tc) ** 2) / .038), 0)));
    advanceSeat(state, 'strap', fit, load, 1 / HZ);
    const p = placement(state, home, rig.size); at.push(p);
    dMax = Math.max(dMax, Math.hypot(...sub(p.d, first.d))); aMax = Math.max(aMax, Math.hypot(...sub(p.angles, first.angles)));
  }
  return {at, stats: {tugs: tugs.length, maxShiftMm: +dMax.toFixed(2), maxTiltDeg: +aMax.toFixed(2)}};
}

function render(s, rig, P, layout, path) {
  const {family, distal} = LAYOUTS3[layout], nr = rng(s.seed * 104729 + 13), N = P.length;
  const {att, ins} = path;
  const X = new Float32Array(N * NIN), Y = new Float32Array(N * NOUT), valid = new Uint8Array(N); let last = null, clash = 0;
  P.forEach((pose, k) => {
    const f = handFor(pose, rig, family, distal); let B;
    const seat = path.at[k], imu = WEAR === 'none' ? ins[k] : {gyro: apply3(seat.relative, ins[k].gyro), accel: apply3(seat.relative, ins[k].accel)};
    try { B = boardField(f, family, seat, earthFrom(rotation(...att[k])), s.sensors[0]); } catch { B = null; clash++; }
    const m = B ? measure([B], s.rig.noise, nr)[0] : null;
    const reading = m ? m.uT : last ?? [0, 0, 0]; last = reading;
    X.set([...reading, ...imu.gyro, ...imu.accel, m?.rail ? 1 : 0], k * NIN);
    Y.set([...fingerFlexion(pose), ...pose, ...tips(f)], k * NOUT);
    valid[k] = m && !m.rail ? 1 : 0;
  });
  return {X, Y, valid, clash};
}

const first = +FIRSTs, count = +COUNTs, SEC = +SECs, t0 = Date.now(), acc = Object.fromEntries(Object.keys(LAYOUTS3).map((l) => [l, {X: [], Y: [], V: [], meta: []}]));
for (let i = first; i < first + count; i++) {
  const family = FAMILIES[i % 3], s = singleSession(SEEDS[SPLIT] + i, {side: 'dorsal'}), r = rng(s.seed + 27031);
  const rig = {config: s.rig, size: .88 + .24 * r(), length: Array.from({length: 5}, () => .94 + .12 * r()), mounts: s.mounts};
  const {poses: P, coupling, randomStart} = poses(s, family, SEC);
  const att = Array.from({length: P.length}, (_, k) => s.wrist.map((w) => w.bias + w.amp * Math.sin(2 * Math.PI * w.f * k / HZ + w.phase)));
  const ins = imuTrack(att, HZ, s.seed * 31 + 5), {at, stats: wear} = packagePath(s, rig, P, ins);
  for (const layout of Object.keys(LAYOUTS3)) {
    const R = render(s, rig, P, layout, {att, ins, at}), A = acc[layout];
    A.X.push(R.X); A.Y.push(R.Y); A.V.push(R.valid); A.meta.push({seed: s.seed, family, coupling, randomStart, T: P.length, size: rig.size, length: rig.length, clash: R.clash, ...(wear ? {wear} : {})});
  }
}
const cat = (arrs) => { const n = arrs.reduce((s, a) => s + a.length, 0), o = new (arrs[0].constructor)(n); let p = 0; for (const a of arrs) { o.set(a, p); p += a.length; } return Buffer.from(o.buffer); };
for (const [layout, A] of Object.entries(acc)) {
  const dir = `${OUT}/${layout}`, tag = `${SPLIT}-${String(first).padStart(4, '0')}`; mkdirSync(dir, {recursive: true});
  writeFileSync(`${dir}/${tag}.X.f32`, cat(A.X)); writeFileSync(`${dir}/${tag}.Y.f32`, cat(A.Y)); writeFileSync(`${dir}/${tag}.valid.u8`, cat(A.V));
  writeFileSync(`${dir}/${tag}.json`, JSON.stringify({split: SPLIT, layout, ...LAYOUTS3[layout], first, count, hz: HZ, nin: NIN, nout: NOUT, seconds: SEC, wear: WEAR, grammar: GRAMMAR.names, sessions: A.meta}));
}
console.log(SPLIT, first, count, 'sessions × 3 layouts', ((Date.now() - t0) / 1000).toFixed(1) + 's');
