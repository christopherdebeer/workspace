// Where to put one magnetometer, or two? (free, CPU; 2026-12-25; rules in static/simcap/2026-12-23-general-model-plan.md)
//   node --no-warnings devtools/simcap-designs.mjs OUT.json FIRST_FIT END_FIT [HANDS]      (SIZES=1 for the usual hand only)
// Look-up with the set-up known, hand still. For each random ring fit (rings as in simcap-fit-search.mjs), the puck in one of two pockets with 2 mm and
// 10° of slop, and hands of three sizes, the same random deliberate hands are rendered; a hand is estimated from the 15 others with the nearest readings.
// The 19 named poses are estimated the same way and kept apart. `size`: how a library of usual-sized hands does on the other sizes (size not known).
// A hand a sensor cannot read (magnet under 7 mm away) counts as wrong. The second sensor away from the puck is a bare chip under the strap.
import {builtRig} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {PUCK_V21 as K, STEEL, inv3} from '../client/simcap/puck.mjs';
import {rng} from '../client/simcap/model.js';
import {writeFileSync, mkdtempSync, rmSync} from 'node:fs';
const [,, out, a, b, M = 6000] = process.argv.map((v, i) => i > 2 ? Number(v) : v), dir = mkdtempSync('/tmp/ds-'), argv = process.argv, log = console.log;
process.env.SIMCAP_RIG = 'built'; process.argv = [argv[0], argv[1], 'train', '0', '1', dir, '2']; console.log = () => {}; const {widePose} = await import('./simcap-seqbench-gen.mjs'); console.log = log; process.argv = argv; rmSync(dir, {recursive: true});
const N = 15, G = GESTURES.length, SIZES = (process.env.SIZES || '.88,1,1.12').split(',').map(Number), soft = (v) => Math.asinh(v / 30);
// puck middle (mm on the usual hand) and turn: the chip sits 12 mm off the middle. Index: the pocket the fit search found; centre: chip on the middle line.
const POCKET = {index: {x: -16, y: 40, turn: 163}, centre: {x: 0, y: 45, turn: 0}}; { const [cx, cy] = K.chip.at; POCKET.centre.turn = (Math.atan2(-cx, cy) * 180 / Math.PI + 360) % 360; }
const DESIGNS = {'one, centre': ['centre', ['chip']], 'one, index side': ['index', ['chip']], 'two close, centre': ['centre', ['chip', 'near']], 'two close, index side': ['index', ['chip', 'near']], 'one each side': ['index', ['chip', 'far']]};
const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls']}), base = rig.builtSession(1);
function worn(n, pocket, size) {
  const q = rng(n * 15485863 + 101), u = (c, w) => c + (2 * q() - 1) * w, five = (c, w) => Array.from({length: 5}, () => u(c, w)), slide = five(0, 8), clock = five(180, 15), radius = five(9, 2), slop = [u(0, 2), u(0, 2), u(0, 10), u(1, 1)], o = POCKET[pocket];
  const t = (o.turn + slop[2]) * Math.PI / 180, D = [[Math.cos(t), Math.sin(t), 0], [-Math.sin(t), Math.cos(t), 0], [0, 0, 1]], centre = [(o.x * size + slop[0]) / 1000, (o.y * size + slop[1]) / 1000, .0165 * size + K.height - K.chip.z + slop[3] / 1000];
  const l = Math.hypot(...K.chip.at), chip = centre.map((v, j) => v + D[0][j] * K.chip.at[0] - D[1][j] * K.chip.at[1]), near = chip.map((v, j) => v + .014 * (-K.chip.at[0] / l * D[0][j] + K.chip.at[1] / l * D[1][j]));
  const far = [(20 * size + slop[0]) / 1000, (36 * size + slop[1]) / 1000, .0165 * size + .0035];
  return {...base, creep: null, rig: {...base.rig, hand: {palm: size, fingers: size}}, mounts: base.mounts.map((m, i) => ({...m, clock: clock[i], tilt: 0, slide: slide[i], radius: radius[i] * size})), sensors: [0, 1].map(() => ({offset: [0, 0, 0], gain: [1, 1, 1]})), place: {chip, near, far},
    built: {...base.built, D, centre, sites: [chip, near], top: K.chip.z + .002, fix: inv3(STEEL), setup: {...base.built.setup, flip: true}}};          // upside down: the pocket the fit search found
}
const med = (v) => { const s = [...v].sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(4) : null; };
/** estimates of queries (rows of Z) from a library: median of the 15 nearest */
function lookup(Zq, okq, Zl, okl, Fl, self, dim) {
  const est = [], lib = []; for (let i = G; i < okl.length; i++) if (okl[i]) lib.push(i); lib.sort((x, y) => Zl[x * dim] - Zl[y * dim]); const xs = Float64Array.from(lib, (i) => Zl[i * dim]);
  for (let k = 0; k < okq.length; k++) { if (!okq[k]) { est.push(null); continue; } const x = Zq[k * dim]; let lo = 0, hi = xs.length; while (lo < hi) { const m = lo + hi >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
    const D = Array(N).fill(1e9), I = Array(N).fill(-1); let i = lo - 1, j = lo;
    while (i >= 0 || j < xs.length) { const di = i >= 0 ? x - xs[i] : 1e9, dj = j < xs.length ? xs[j] - x : 1e9, left = di < dj, dx = left ? di : dj; if (dx * dx > D[N - 1]) break; const c = lib[left ? i-- : j++]; if (self && c === k) continue;
      let d = 0; for (let m = 0; m < dim && d < D[N - 1]; m++) d += (Zl[c * dim + m] - Zq[k * dim + m]) ** 2; if (d < D[N - 1]) { let q = N - 1; while (q && D[q - 1] > d) { D[q] = D[q - 1]; I[q] = I[q - 1]; q--; } D[q] = d; I[q] = c; } }
    est.push([0, 1, 2, 3, 4].map((q) => I.map((c) => Fl[c][q]).sort((u, v) => u - v)[N >> 1])); }
  return est;
}
function score(est, F, from, to) { const e = []; let hidden = 0; for (let k = from; k < to; k++) if (est[k]) e.push(est[k].map((v, i) => Math.abs(v - F[k][i]))); else hidden++; const w = e.map((v) => Math.max(...v)), n = to - from; return {n, hidden: +(hidden / n).toFixed(4), all5: +(w.filter((v) => v < .2).length / n).toFixed(4), worst: med(w), any: med(e.flat()), fingers: [0, 1, 2, 3, 4].map((i) => med(e.map((v) => v[i])))}; }
const rows = [];
for (let n = a; n < b; n++) {
  const r = rng(n * 7919 + 77), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), hands = [...GESTURES.map((q) => q[2]), ...Array.from({length: M}, () => widePose(r, g, true))], T = hands.length, got = {};
  for (const size of SIZES) for (const pocket of ['centre', 'index']) {
    const s = worn(n, pocket, size), P = rig.stopAtPuck(hands, s), F = P.map(fingerFlexion), read = {};
    for (const second of pocket === 'index' ? ['near', 'far'] : ['near']) {
      s.built.sites = [s.place.chip, s.place[second]]; const R = rig.renderBuilt(s, P, {...s.rig, mounts: s.mounts}, Array(T).fill([0, 0, 0]), Array(T).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]}), rng(5));
      const c = {...s.rig, mounts: s.mounts}; read[second] = {X: Array.from({length: T}, (_, k) => [R.ref[k * 3], R.ref[k * 3 + 1], R.ref[k * 3 + 2]]), ok: R.valid}; read.chip ??= {X: Array.from({length: T}, (_, k) => [R.X[k * 10], R.X[k * 10 + 1], R.X[k * 10 + 2]]), ok: null, s};
    }
    got[size + pocket] = {F, read, s, P};
  }
  // whether each single sensor can read each hand: nearest magnet 7 mm or more
  const {clearance} = await import('../client/simcap/pose.mjs');
  for (const o of Object.values(got)) for (const k of Object.keys(o.read)) { const c = {...o.s.rig, mounts: o.s.mounts}; o.read[k].ok = Uint8Array.from(o.P, (p) => clearance(p, [o.s.place[k]], c) >= .007 ? 1 : 0); }
  for (const [name, [pocket, sensors]] of Object.entries(DESIGNS)) {
    const dim = sensors.length * 3, Z = {}, ok = {};
    for (const size of SIZES) { const o = got[size + pocket]; Z[size] = new Float64Array(T * dim); ok[size] = new Uint8Array(T).fill(1); sensors.forEach((k, q) => { for (let i = 0; i < T; i++) { ok[size][i] &= o.read[k].ok[i]; for (let j = 0; j < 3; j++) Z[size][i * dim + q * 3 + j] = soft(o.read[k].X[i][j]); } }); }
    for (const size of SIZES) { const F = got[size + pocket].F, e = lookup(Z[size], ok[size], Z[size], ok[size], F, true, dim), x = size === 1 ? null : lookup(Z[size], ok[size], Z[1], ok[1], got['1' + pocket].F, false, dim);
      rows.push({fit: n, design: name, size, hands: score(e, F, G, T), named: score(e, F, 0, G), poses: GESTURES.map((q, i) => [q[0], e[i] ? +Math.max(...e[i].map((v, j) => Math.abs(v - F[i][j]))).toFixed(3) : null]), ...(x ? {unknownSize: {hands: score(x, F, G, T), named: score(x, F, 0, G)}} : {}), chip: got[size + pocket].s.place.chip.map((v) => +(v * 1000).toFixed(1)), second: sensors[1] ? got[size + pocket].s.place[sensors[1]].map((v) => +(v * 1000).toFixed(1)) : null}); }
  }
}
writeFileSync(out, JSON.stringify(rows));
