// Which way of wearing the rings and puck tells hands apart best? (free, CPU; 2026-12-24)
//   node --no-warnings devtools/simcap-fit-search.mjs OUT.json random FIRST END [HANDS] [HAND_SEED]     random fits, numbered
//   node --no-warnings devtools/simcap-fit-search.mjs OUT.json list FITS.json FIRST END [HANDS] [HAND_SEED]
// Set-up known, hand still, one sensor. The same random deliberate hands (widePose, tips linked; no named pose) are rendered in every fit. Each
// hand is estimated from the 15 others with the nearest readings; the 19 named poses are estimated the same way and kept apart (`named`),
// for the final check only. A fit: puck x, y (mm, hand frame), turn (degrees), lift (mm), flip, and for each ring slide (mm), clock, radius (mm).
// The chip is 12 mm off the puck's middle, so turning the puck moves the sensor.
import {builtRig} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
import {PUCK_V21 as K, STEEL, inv3} from '../client/simcap/puck.mjs';
import {rng} from '../client/simcap/model.js';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
const [,, out, mode, ...rest] = process.argv, list = mode === 'list' ? JSON.parse(readFileSync(rest.shift())) : null, [a, b, M = 5000, hs = 1] = rest.map(Number), dir = mkdtempSync('/tmp/fs-');
process.env.SIMCAP_RIG = 'built'; process.argv.splice(2, 9, 'train', '0', '1', dir, '2'); const log = console.log; console.log = () => {}; const {widePose} = await import('./simcap-seqbench-gen.mjs'); console.log = log; rmSync(dir, {recursive: true});
const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], seat: 'pose', seatMap: SEAT_MAPS}), base = rig.builtSession(1), N = 15, soft = (v) => Math.asinh(v / 30);
const r = rng(hs * 7919 + 1), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), hands = [...GESTURES.map((q) => q[2]), ...Array.from({length: M}, () => widePose(r, g, true))], G = GESTURES.length;
export const randomFit = (n) => { const q = rng(n * 15485863 + 3), u = (c, w) => +(c + (2 * q() - 1) * w).toFixed(2); return {x: u(0, 14), y: u(46, 13), turn: u(180, 180), lift: u(2, 2), flip: q() < .5, slide: [0, 0, 0, 0, 0].map(() => u(0, 8)), clock: [0, 0, 0, 0, 0].map(() => u(180, 15)), radius: [0, 0, 0, 0, 0].map(() => u(9, 2))}; };
function worn(f) {
  const t = f.turn * Math.PI / 180, D = [[Math.cos(t), Math.sin(t), 0], [-Math.sin(t), Math.cos(t), 0], [0, 0, 1]], z = f.flip ? .0165 + K.height - K.chip.z : .0185 + K.chip.z, centre = [f.x / 1000, f.y / 1000, z + f.lift / 1000];
  const site = centre.map((v, j) => v + D[0][j] * K.chip.at[0] + (f.flip ? -1 : 1) * D[1][j] * K.chip.at[1]);
  return {...base, creep: null, mounts: base.mounts.map((m, i) => ({...m, clock: f.clock[i], tilt: 0, slide: f.slide[i], radius: f.radius[i]})), sensors: [0, 1].map(() => ({offset: [0, 0, 0], gain: [1, 1, 1]})),
    built: {...base.built, D, centre, sites: [site, site], top: f.flip ? K.chip.z + .002 : K.height - K.chip.z, fix: inv3(STEEL), setup: {...base.built.setup, flip: f.flip}}, site};
}
const med = (v) => { const s = Array.from(v).sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(4) : null; };
function score(rows) {                                                  // [truth ×5, estimate ×5]
  const e = rows.map((q) => [0, 1, 2, 3, 4].map((i) => Math.abs(q[i] - q[i + 5]))), w = e.map((v) => Math.max(...v)), p = rows.map((q) => q[1] < .25 && q[2] > .7 && q[3] > .7);
  return {n: rows.length, any: med(e.flat()), worst: med(w), all5: +(w.filter((v) => v < .2).length / w.length).toFixed(4), fingers: [0, 1, 2, 3, 4].map((i) => med(e.map((v) => v[i]))), pointing: med(e.filter((_, k) => p[k]).map((v) => v[1]))};
}
const rows = [];
for (let n = a; n < b; n++) {
  const f = list ? list[n] : randomFit(n), s = worn(f), P = rig.stopAtPuck(hands, s), T = P.length, R = rig.renderBuilt(s, P, {...s.rig, mounts: s.mounts}, Array(T).fill([0, 0, 0]), Array(T).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]}), rng(5));
  const F = P.map(fingerFlexion), Z = new Float64Array(T * 3), ok = R.valid; for (let k = 0; k < T; k++) for (let j = 0; j < 3; j++) Z[k * 3 + j] = soft(R.X[k * 10 + j]);
  const est = [], order = Array.from({length: T - G}, (_, i) => i + G).filter((i) => ok[i]).sort((x, y) => Z[x * 3] - Z[y * 3]), xs = Float64Array.from(order, (i) => Z[i * 3]);
  for (let k = 0; k < T; k++) { if (!ok[k]) continue; const x = Z[k * 3], y = Z[k * 3 + 1], z = Z[k * 3 + 2]; let lo = 0, hi = xs.length; while (lo < hi) { const m = lo + hi >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
    const D = Array(N).fill(1e9), I = Array(N).fill(-1); let i = lo - 1, j = lo;
    while (i >= 0 || j < xs.length) { const di = i >= 0 ? x - xs[i] : 1e9, dj = j < xs.length ? xs[j] - x : 1e9, left = di < dj, dx = left ? di : dj; if (dx * dx > D[N - 1]) break; const c = order[left ? i-- : j++]; if (c === k) continue;
      const d = dx * dx + (Z[c * 3 + 1] - y) ** 2 + (Z[c * 3 + 2] - z) ** 2; if (d < D[N - 1]) { let q = N - 1; while (q && D[q - 1] > d) { D[q] = D[q - 1]; I[q] = I[q - 1]; q--; } D[q] = d; I[q] = c; } }
    est.push([k, ...F[k], ...[0, 1, 2, 3, 4].map((q) => I.map((c) => F[c][q]).sort((u, v) => u - v)[N >> 1])]); }
  const nm = est.filter((q) => q[0] < G); rows.push({n, fit: f, sensor: s.site.map((v) => +(v * 1000).toFixed(1)), unseen: +(1 - est.length / T).toFixed(3), hands: score(est.filter((q) => q[0] >= G).map((q) => q.slice(1))), named: nm.map((q) => [GESTURES[q[0]][0], ...q.slice(1).map((v) => +v.toFixed(3))])});
}
writeFileSync(out, JSON.stringify(rows));
