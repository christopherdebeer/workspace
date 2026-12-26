// What would tell hands apart that one reading cannot? Data for small networks that differ only in what they see (free, CPU; 2026-12-26; rules in the plan).
//   LOOSE=1|.33|0 node --no-warnings devtools/simcap-apart-data.mjs OUT.f32 train|hard|named|other FIRST_WEARING END_WEARING [HANDS_EACH=40]
// Each wearing: a hand of its own proportions, the puck at its place (4 mm, 20°, 5°), rings as worn, both scaled by LOOSE for the rings; LOOSE=0 also puts the puck exactly in
// place. The hand goes from one deliberate hand to the next every 2 s (.3 to 1 s of moving, then held). train, other: random deliberate hands (widePose); hard: the 22 sealed
// hands, open since 26 December; named: the 19. No Earth field change, sensor offset, or nudging. One row a hand, 57 numbers: readings [8 times, every .2 s, the last one first]
// [puck's sensor xyz, second sensor xyz] µT; flexion ×5; whether each sensor can read the hand (magnet 7 mm or more away) ×2; wearing; which hand.
import {builtRig, PLACES} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {clearance} from '../client/simcap/pose.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {rng} from '../client/simcap/model.js';
import {writeFileSync, mkdtempSync, rmSync} from 'node:fs';
const argv = process.argv, log = console.log, [,, out, set, a, b, M = 40] = argv.map((v, i) => i > 3 ? Number(v) : v), dir = mkdtempSync('/tmp/ap-'), LOOSE = +(process.env.LOOSE ?? 1), W = 8, STEP = .2;
process.env.SIMCAP_RIG = 'built'; process.argv = [argv[0], argv[1], 'train', '0', '1', dir, '2']; console.log = () => {}; const {widePose} = await import('./simcap-seqbench-gen.mjs'); console.log = log; process.argv = argv; rmSync(dir, {recursive: true});
if (LOOSE === 0) Object.assign(PLACES.strap, {mm: 0, turn: 0, tilt: 0, lift: 0});
const FIXED = set === 'hard' ? (await import('./simcap-sealed.mjs')).SEALED.map((g) => g[2]) : set === 'named' ? GESTURES.map((g) => g[2]) : null, OPEN = GESTURES[1][2], BASE = {train: 500000, other: 700000, hard: 800000, named: 800000}[set];
const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls', 'calibration'], fit: 'worn', hand: 'own', place: 'strap'}), ease = (t) => t * t * t * (10 - 15 * t + 6 * t * t), rows = [];
for (let n = a; n < b; n++) {
  const s = rig.builtSession(BASE + n), r = rng((BASE + n) * 7919 + 77), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), H = s.rig.hand, k = H.palm;
  s.creep = null; s.sensors = s.sensors.map(() => ({offset: [0, 0, 0], gain: [1, 1, 1]})); s.mounts = s.mounts.map((m) => ({...m, clock: 180 + LOOSE * (m.clock - 180), tilt: LOOSE * m.tilt, slide: LOOSE * m.slide, radius: 9 * H.fingers + LOOSE * (m.radius - 9 * H.fingers)}));
  s.built.sites = [s.built.sites[0], [.020 * k, .036 * k, .0165 * k * (H.thick ?? 1) + .0035]];
  const id = FIXED ? FIXED.map((_, i) => i) : Array.from({length: M}, () => -1); for (let i = id.length - 1; FIXED && i > 0; i--) { const j = Math.floor(r() * (i + 1)); [id[i], id[j]] = [id[j], id[i]]; }
  const T = id.map((i) => FIXED ? FIXED[i] : widePose(r, g, true)), P = [];
  T.forEach((to, i) => { const from = i ? T[i - 1] : OPEN, before = i > 1 ? T[i - 2] : OPEN, d = .3 + .7 * r(), d0 = .3 + .7 * r(), at = 1.1 + .8 * r();                        // seconds into this hand's 2 s
    for (let j = 0; j < W; j++) { const t = at - j * STEP, [A, B, x] = t >= 0 ? [from, to, t / d] : [before, from, (t + 2) / d0], e = ease(Math.min(1, x)); P.push(A.map((v, q) => v + (B[q] - v) * e)); } });
  const Q = rig.stopAtPuck(P, s), c = {...s.rig, mounts: s.mounts}, N = Q.length, R = rig.renderBuilt(s, Q, c, Array(N).fill([0, 0, 0]), Array(N).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]}), rng(n + 5));
  T.forEach((_, i) => { for (let j = 0; j < W; j++) { const f = i * W + j; rows.push(R.X[f * 10], R.X[f * 10 + 1], R.X[f * 10 + 2], R.ref[f * 3], R.ref[f * 3 + 1], R.ref[f * 3 + 2]); }
    rows.push(...fingerFlexion(Q[i * W]), ...s.built.sites.map((p) => +(clearance(Q[i * W], [p], c) >= .007)), n, id[i]); });
}
writeFileSync(out, new Uint8Array(Float32Array.from(rows).buffer));
