// What does a fixed place for the puck buy, if the rings still sit a little differently each time? (free, CPU; 2026-12-26)
//   node --no-warnings devtools/simcap-fixed-place.mjs lib  OUT.json KIND FIRST_FIT END_FIT       other wearings, to look a reading up in
//   node --no-warnings devtools/simcap-fixed-place.mjs test OUT.json KIND FIRST_FIT END_FIT LIB_FILES…
// KIND: loose = the puck as trained so far (any turn, either way up, up to 15 mm off centre, tilted up to 20°); or one of PLACES in built.mjs: the owner's puck on its strap,
// cover out, middle at (x, 45) mm, its chip always on the same side, within 2 mm, 10° of turn and 5° of tilt. Rings as worn in both (bet 11's ranges). Usual hand, held still.
// For each test wearing, random deliberate hands and the 19 named poses are looked up (median of the 25 nearest readings) in
//   other:      other wearings of the same kind. Nothing is known about this one. (What a model told nothing has to go on, for a single reading.)
//   calibrated: this wearing as worked out from eight simple poses held once (CAL), each joint 8° off what was asked.      known: this very wearing.
// PREDICTION, written before the run: with nothing told, a fixed place gets at least half of what knowing everything about a loose puck adds, on the named poses and on
// random hands; a calibration adds 5 points or more to a fixed place on the named poses, and gets within 5 of `known`.
// WHO=any|own|.88 (with a fixed place; 2026-12-26): hands of any size, hands with their own proportions as well, or one size; without it the usual hand. A library of one WHO can
// be tried on wearings of another. PREDICTION, before that run: on hands with their own proportions, examples of one hand only lose a fifth or more of the named poses that
// examples of such hands get right; scaled copies of one hand come within 2 points of them (rings that slide ±8 mm hide most of the rest); on the usual hand, examples of
// other people's hands cost 3 points at most.
// SET=sealed: the 22 sealed hands (open since 26 December) in place of the 19 named ones. LIB_POSES=even: examples in which every finger bends by itself, all bends equally
// often, in place of the deliberate hands that half of training is made of. PREDICTION, before that run: with such examples the 22 hands gain half again or more. WRONG: 3.4 % → .4 %,
// and the named poses 20.3 % → 4.2 %: with neutral examples one reading says very little, and the 22 hands stay about ten times harder.
import {builtRig, PLACES, PLACE_SLOP} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {SEALED} from './simcap-sealed.mjs';
import {fieldAt, clearance, JOINTS, limitPose} from '../client/simcap/pose.mjs';
import {PUCK_V21 as K, STEEL, inv3} from '../client/simcap/puck.mjs';
import {rng} from '../client/simcap/model.js';
import {writeFileSync, readFileSync, mkdtempSync, rmSync} from 'node:fs';
const argv = process.argv, [,, mode, out, kind, A, B, ...libs] = argv, a = +A, b = +B, dir = mkdtempSync('/tmp/fp-'), log = console.log, rad = Math.PI / 180, TARGETS = process.env.SET === 'sealed' ? SEALED : GESTURES, G = TARGETS.length, NEAR = 25, soft = (v) => Math.asinh(v / 30);
process.env.SIMCAP_RIG = 'built'; process.argv = [argv[0], argv[1], 'train', '0', '1', dir, '2']; console.log = () => {}; const {widePose} = await import('./simcap-seqbench-gen.mjs'); console.log = log; process.argv = argv; rmSync(dir, {recursive: true});
const LIB_HANDS = +(process.env.LIB_HANDS || 300), HANDS = +(process.env.HANDS || 1000), OWN = +(process.env.OWN || 6000);
// PLACE or PLACE:x=-4,mm=4,turn=20,tilt=5 : another middle, or looser than PLACE_SLOP (± mm along the palm, ± ° of turn, up to ° of tilt)
const spot = (kind) => { const [name, more] = kind.split(':'), o = {...PLACE_SLOP, ...PLACES[name], ...Object.fromEntries((more || '').split(',').filter(Boolean).map((v) => v.split('=')).map(([k, v]) => [k, +v]))}; if (!PLACES[name]) throw Error('no such place: ' + name); return o; };
const WHO = process.env.WHO || '', people = WHO === 'any' || WHO === 'own' ? builtRig({polarity: 'aligned', puck: 'real', fit: 'worn', hand: WHO}) : null, handFor = (n) => people ? people.builtSession(n).rig.hand : WHO ? {palm: +WHO, fingers: +WHO} : null;
const ONLY = process.env.ONLY === 'other';                    // leave out `calibrated` and `known`
const loose = builtRig({polarity: 'aligned', puck: 'real', setup: ['place', 'flip'], fit: 'worn', without: ['stalls', 'calibration']}), still = {att: (n) => Array(n).fill([0, 0, 0]), ins: (n) => Array(n).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]})};
const T3 = (tx, ty) => { const [X, Y] = [tx, ty].map((d) => d * rad), Rx = [[1, 0, 0], [0, Math.cos(X), -Math.sin(X)], [0, Math.sin(X), Math.cos(X)]], Ry = [[Math.cos(Y), 0, Math.sin(Y)], [0, 1, 0], [-Math.sin(Y), 0, Math.cos(Y)]]; return Rx.map((r) => [0, 1, 2].map((j) => r[0] * Ry[0][j] + r[1] * Ry[1][j] + r[2] * Ry[2][j])); };
/** a wearing from numbers: rings [clock°, tilt°, slide mm, radius mm] × 5, puck {x, y, z mm, turn°, tx°, ty°, flip} */
function wear(base, rings, p) {
  const c = Math.cos(p.turn * rad), s = Math.sin(p.turn * rad), S = [[c, s, 0], [-s, c, 0], [0, 0, 1]], T = T3(p.tx, p.ty), D = S.map((r) => [0, 1, 2].map((j) => r[0] * T[0][j] + r[1] * T[1][j] + r[2] * T[2][j])), centre = [p.x, p.y, p.z].map((v) => v / 1000), f = p.flip ? -1 : 1;
  const chip = centre.map((v, j) => v + D[0][j] * K.chip.at[0] + f * D[1][j] * K.chip.at[1]);
  return {...base, creep: null, mounts: base.mounts.map((m, i) => ({...m, clock: rings[i][0], tilt: rings[i][1], slide: rings[i][2], radius: rings[i][3]})), sensors: [0, 1].map(() => ({offset: [0, 0, 0], gain: [1, 1, 1]})), rings, p,
    built: {...base.built, D, centre, sites: [chip, chip], top: p.flip ? K.chip.z + .002 : K.height - K.chip.z, fix: inv3(STEEL), setup: {...base.built.setup, flip: !!p.flip}}};
}
const base = loose.builtSession(1), CHIP = Math.atan2(K.chip.at[1], K.chip.at[0]) / rad, OUTZ = 18.5 + K.chip.z * 1000, UNDERZ = 16.5 + (K.height - K.chip.z) * 1000;
function draw(n, kind) {
  const q = rng(n * 15485863 + 211), u = (c, w) => c + (2 * q() - 1) * w, rings = [0, 1, 2, 3, 4].map(() => [u(180, 15), u(0, 15), u(0, 8), u(9, 2)]), v = Array.from({length: 7}, () => u(0, 1)), way = q() < .5, az = 2 * Math.PI * q(), til = Math.sqrt(q());
  if (kind === 'loose') return wear(base, rings, {x: 8 * v[0] + 8 * v[4], y: 45 + 7 * v[1] + 8 * v[5], z: (way ? UNDERZ : OUTZ) + 2 + 2 * v[2], turn: 180 + 180 * v[3], tx: 20 * til * Math.cos(az), ty: 20 * til * Math.sin(az), flip: way});
  const o = spot(kind), H = handFor(n), k = H?.palm ?? 1; if (H) rings.forEach((r) => (r[3] *= H.fingers));
  return wear(H ? {...base, rig: {...base.rig, hand: H}} : base, rings, {x: (o.x + o.mm * v[0]) * k, y: (o.y + o.mm * v[1]) * k, z: OUTZ + 18.5 * (k * (H?.thick ?? 1) - 1) + 1 + v[2], turn: o.chip - CHIP + o.turn * v[3], tx: o.tilt * til * Math.cos(az), ty: o.tilt * til * Math.sin(az), flip: false});
}
const evenPose = (r) => { const u = (x, y) => x + (y - x) * r(), sp = u(-1, 1); return limitPose([u(0, 60), u(0, 90), u(0, 80), ...[0, 1, 2, 3].flatMap((k) => { const v = Math.max(0, Math.min(1, u(-.15, 1.15))), pip = 4 + 92 * v + u(-12, 12); return [2 + 80 * v + u(-12, 12), pip, .64 * pip, (1 - .8 * v) * sp * [-9, -3, 5, 12][k] + u(-3, 3)]; })]); };
function hands(seed, n, even = false) { if (even) { const r = rng(seed * 7919 + 177); return Array.from({length: n}, () => evenPose(r)); } const r = rng(seed * 7919 + 77), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()); return Array.from({length: n}, () => widePose(r, g, true)); }
function render(s, H, stop = true) { const P = stop ? loose.stopAtPuck(H, s) : H, c = {...s.rig, mounts: s.mounts}, R = loose.renderBuilt(s, P, c, still.att(P.length), still.ins(P.length), rng(5)); return {Z: P.map((_, k) => [0, 1, 2].map((j) => soft(R.X[k * 10 + j]))), F: P.map((p) => fingerFlexion(p)), ok: P.map((p) => clearance(p, [s.built.sites[0]], c) >= .007), P}; }
const med = (v) => { const s = [...v].sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(4) : null; };
function index(Z, F, ok) { const I = []; ok.forEach((o, i) => o && I.push(i)); I.sort((x, y) => Z[x][0] - Z[y][0]); return {Z: Float64Array.from(I.flatMap((i) => Z[i])), F: I.map((i) => F[i])}; }
function look(L, z, N = NEAR) { const n = L.F.length; let lo = 0, hi = n; while (lo < hi) { const m = lo + hi >> 1; if (L.Z[m * 3] < z[0]) lo = m + 1; else hi = m; } const D = Array(N).fill(1e9), I = Array(N).fill(0); let i = lo - 1, j = lo;
  while (i >= 0 || j < n) { const di = i >= 0 ? z[0] - L.Z[i * 3] : 1e9, dj = j < n ? L.Z[j * 3] - z[0] : 1e9, left = di < dj, dx = left ? di : dj; if (dx * dx > D[N - 1]) break; const c = left ? i-- : j++, d = dx * dx + (L.Z[c * 3 + 1] - z[1]) ** 2 + (L.Z[c * 3 + 2] - z[2]) ** 2; if (d < 1e-18) continue; if (d < D[N - 1]) { let q = N - 1; while (q && D[q - 1] > d) { D[q] = D[q - 1]; I[q] = I[q - 1]; q--; } D[q] = d; I[q] = c; } }
  return [0, 1, 2, 3, 4].map((f) => I.map((c) => L.F[c][f]).sort((x, y) => x - y)[N >> 1]); }
function score(L, q, from, to) { const e = []; for (let k = from; k < to; k++) e.push(q.ok[k] ? look(L, q.Z[k]).map((v, i) => Math.abs(v - q.F[k][i])) : null); const w = e.map((v) => v ? Math.max(...v) : 9); return {all5: +(w.filter((v) => v < .2).length / (to - from)).toFixed(4), worst: med(w), any: med(e.filter(Boolean).flat()), fingers: [0, 1, 2, 3, 4].map((i) => med(e.filter(Boolean).map((v) => v[i]))), hit: w.map((v) => +(v < .2)).slice(0, to === G ? G : 0)}; }
// ---- calibration: open, each finger curled in turn, all half way, all curled but the thumb out
const OPEN = GESTURES[1][2], FIST = GESTURES[11][2], bend = (l) => OPEN.map((v, i) => { const t = i < 3 ? l[0] : l[1 + ((i - 3) >> 2)]; return v + t * (FIST[i] - v); }), CAL = [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1], [.5, .5, .5, .5, .5], [0, 1, 1, 1, 1]].map(bend);
const jitter = (P, q, sd) => P.map((p) => p.map((v, i) => Math.max(JOINTS[i].min, Math.min(i === 1 ? 90 : JOINTS[i].max, v + (i > 2 && (i - 3) % 4 === 3 ? sd / 3 : sd) * Math.sqrt(-2 * Math.log(Math.max(1e-12, q()))) * Math.cos(2 * Math.PI * q())))));
function solve(M, y) { const n = y.length, W = M.map((r, i) => [...r, y[i]]); for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(W[k][i]) > Math.abs(W[p][i])) p = k; [W[i], W[p]] = [W[p], W[i]]; for (let k = i + 1; k < n; k++) { const f = W[k][i] / W[i][i]; for (let j = i; j <= n; j++) W[k][j] -= f * W[i][j]; } } const x = Array(n); for (let i = n - 1; i >= 0; i--) { let t = W[i][n]; for (let j = i + 1; j < n; j++) t -= W[i][j] * x[j]; x[i] = t / W[i][i]; } return x; }
function calibrate(s, kind, n) {
  const seen = render(s, jitter(CAL, rng(n * 9176 + 5), 8)).Z, uni = (w) => w / Math.sqrt(3), o = kind === 'loose' ? null : spot(kind);
  const starts = kind === 'loose' ? [false, true].flatMap((flip) => Array.from({length: 8}, (_, k) => ({m: [0, 45, (flip ? UNDERZ : OUTZ) + 2, k * 45, 0, 0], sd: [6.5, 6.1, 1.2, 40, 10, 10], flip}))) : [{m: [o.x, o.y, OUTZ + 1, o.chip - CHIP, 0, 0], sd: [uni(o.mm), uni(o.mm), uni(1), uni(o.turn), o.tilt / 2, o.tilt / 2], flip: false}];
  const R0 = [180, 0, 0, 9], RS = [uni(15), uni(15), uni(8), uni(2)], make = (x, st) => wear(base, [0, 1, 2, 3, 4].map((i) => R0.map((v, j) => v + RS[j] * x[i * 4 + j])), Object.assign(Object.fromEntries(['x', 'y', 'z', 'turn', 'tx', 'ty'].map((k, j) => [k, st.m[j] + st.sd[j] * x[20 + j]])), {flip: st.flip}));
  let best = null;
  for (const st of starts) { let x = Array(26).fill(0); const f = (x) => render(make(x, st), CAL).Z.flat();
    // how far a reading strays when each joint is 8° off, at the starting guess
    const w0 = make(x, st), sd = Array(24).fill(0), c0 = f(x), J = 12; for (let k = 0; k < J; k++) render(w0, jitter(CAL, rng(k * 31 + 7), 8)).Z.flat().forEach((v, i) => { sd[i] += (v - c0[i]) ** 2 / J; }); const w = sd.map((v) => 1 / (v + .02 ** 2)), y = seen.flat(), cost = (r, x) => r.reduce((t, v, i) => t + w[i] * (y[i] - v) ** 2, 0) + x.reduce((t, v) => t + v * v, 0);
    let r = c0, C = cost(r, x), lam = .1; for (let it = 0; it < 7; it++) { const Jm = x.map((_, k) => { const z = [...x]; z[k] += .05; return f(z).map((v, i) => (v - r[i]) / .05); }); const H = Jm.map((p, i) => Jm.map((q, j) => p.reduce((t, v, k) => t + w[k] * v * q[k], 0) + (i === j ? 1 + lam : 0))), g = Jm.map((p, i) => p.reduce((t, v, k) => t + w[k] * v * (y[k] - r[k]), 0) - x[i]), d = solve(H, g), z = x.map((v, i) => Math.max(-2.5, Math.min(2.5, v + d[i]))), rz = f(z), Cz = cost(rz, z); if (Cz < C) { const gain = C - Cz; x = z; r = rz; C = Cz; lam /= 3; if (gain < .05) break; } else lam *= 6; }
    if (!best || C < best.C) best = {C, x, st}; }
  return make(best.x, best.st);
}
if (mode === 'lib') { const Z = [], F = []; for (let n = a; n < b; n++) { const r = render(draw(n, kind), hands(n, LIB_HANDS, process.env.LIB_POSES === 'even')); r.ok.forEach((o, i) => { if (o) { Z.push(r.Z[i].map((v) => +v.toFixed(5))); F.push(r.F[i].map((v) => +v.toFixed(4))); } }); } writeFileSync(out, JSON.stringify({kind, Z, F})); }
else { const Z = [], F = []; for (const f of libs) { const l = JSON.parse(readFileSync(f)); if (l.kind !== kind) throw Error('library of another kind'); for (const z of l.Z) Z.push(z); for (const v of l.F) F.push(v); } const other = index(Z, F, Z.map(() => true)), rows = [];
  for (let n = a; n < b; n++) { const s = draw(n, kind), q = render(s, [...TARGETS.map((g) => g[2]), ...hands(n, HANDS)]), own = hands(n + 5e5, OWN), get = (w) => { const r = render(w, own); return index(r.Z, r.F, r.ok); }, cal = ONLY ? null : calibrate(s, kind, n);
    for (const [name, L] of ONLY ? [['other', other]] : [['other', other], ['calibrated', get(cal)], ['known', get(s)]]) rows.push({fit: n, kind, told: name, named: score(L, q, 0, G), hands: score(L, q, G, q.Z.length), hidden: +(1 - q.ok.filter(Boolean).length / q.ok.length).toFixed(4), ...(name === 'calibrated' ? {off: {turn: +(((cal.p.turn - s.p.turn + 540) % 360 + 360) % 360 - 180).toFixed(1), way: cal.p.flip === s.p.flip, chip: +(1000 * Math.hypot(...cal.built.sites[0].map((v, j) => v - s.built.sites[0][j]))).toFixed(1), slide: med(cal.rings.map((r, i) => Math.abs(r[2] - s.rings[i][2])))}} : {})}); }
  writeFileSync(out, JSON.stringify(rows)); }
