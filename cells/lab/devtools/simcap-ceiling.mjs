// The most one reading can say, or two: the wearing known exactly and the hand still (free, CPU; 2026-12-26).
//   [SECOND=1] node --no-warnings devtools/simcap-ceiling.mjs OUT.json FIRST_WEARING END_WEARING [LIBRARY=150000]
// For each wearing (own proportions, rings as worn, puck at its place) a large library of deliberate hands is rendered in that very wearing. For a reading, the 60 hands
// with the nearest readings are what it could have been. `best`: the estimate that has the most of them within .2 on all five fingers, so the best that can be done for that
// score; `middle`: their median. Tested on the 22 sealed hands (open since 26 December), the 19 named ones, and 200 random deliberate hands. `sure`: the share of the 60 that agree.
import {builtRig} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {clearance} from '../client/simcap/pose.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {SEALED} from './simcap-sealed.mjs';
import {rng} from '../client/simcap/model.js';
import {writeFileSync, mkdtempSync, rmSync} from 'node:fs';
const argv = process.argv, log = console.log, [,, out, a, b, M = 150000] = argv.map((v, i) => i > 2 ? Number(v) : v), dir = mkdtempSync('/tmp/ce-'), K = 60;
process.env.SIMCAP_RIG = 'built'; process.argv = [argv[0], argv[1], 'train', '0', '1', dir, '2']; console.log = () => {}; const {widePose} = await import('./simcap-seqbench-gen.mjs'); console.log = log; process.argv = argv; rmSync(dir, {recursive: true});
const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls', 'calibration'], fit: 'worn', hand: 'own', place: 'strap'}), rows = [], sets = [['hard', SEALED.map((g) => g[2])], ['named', GESTURES.map((g) => g[2])]], med = (v) => v.sort((x, y) => x - y)[v.length >> 1];
for (let n = a; n < b; n++) {
  const s = rig.builtSession(800000 + n), r = rng(n * 7919 + 77), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), H = s.rig.hand;
  s.creep = null; s.sensors = s.sensors.map(() => ({offset: [0, 0, 0], gain: [1, 1, 1]})); s.built.sites = [s.built.sites[0], [.020 * H.palm, .036 * H.palm, .0165 * H.palm * (H.thick ?? 1) + .0035]];
  const c = {...s.rig, mounts: s.mounts}, see = (P) => { const Q = rig.stopAtPuck(P, s), N = Q.length, R = rig.renderBuilt(s, Q, c, Array(N).fill([0, 0, 0]), Array(N).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]}), rng(n + 5)), Z = new Float64Array(N * 6), F = new Float64Array(N * 5);
    Q.forEach((q, k) => { for (let j = 0; j < 3; j++) { Z[k * 6 + j] = Math.asinh(R.X[k * 10 + j] / 30); Z[k * 6 + 3 + j] = Math.asinh(R.ref[k * 3 + j] / 30); } F.set(fingerFlexion(q), k * 5); }); return {Z, F, N, ok: Q.map((q) => s.built.sites.map((p) => clearance(q, [p], c) >= .007))}; };
  const tests = [...sets, ['other', Array.from({length: 200}, () => widePose(r, g, true))]].map(([k, P]) => [k, see(P)]), parts = []; for (let i = 0; i < M; i += 5000) parts.push(see(Array.from({length: 5000}, () => widePose(r, g, true))));
  for (const [set, q] of tests) for (const dim of process.env.SECOND ? [3, 6] : [3]) { let best = 0, middle = 0, sure = 0;
    for (let k = 0; k < q.N; k++) { if (!q.ok[k][0] || (dim === 6 && !q.ok[k][1])) continue; const D = new Float64Array(K).fill(1e9), I = Array(K).fill(null);
      for (const L of parts) for (let m = 0; m < L.N; m++) { let d = 0; for (let j = 0; j < dim && d < D[K - 1]; j++) d += (L.Z[m * 6 + j] - q.Z[k * 6 + j]) ** 2; if (d < D[K - 1] && L.ok[m][0] && (dim === 3 || L.ok[m][1])) { let w = K - 1; while (w && D[w - 1] > d) { D[w] = D[w - 1]; I[w] = I[w - 1]; w--; } D[w] = d; I[w] = L.F.subarray(m * 5, m * 5 + 5); } }
      const near = (e, f) => { for (let j = 0; j < 5; j++) if (Math.abs(e[j] - f[j]) >= .2) return 0; return 1; }, t = q.F.subarray(k * 5, k * 5 + 5); let top = -1, e = null; for (const x of I) { const v = I.reduce((z, y) => z + near(x, y), 0); if (v > top) { top = v; e = x; } }
      e = [0, 1, 2, 3, 4].map((j) => { const u = I.filter((y) => near(e, y)).map((y) => y[j]); return u.reduce((x, y) => x + y, 0) / u.length; });
      best += near(e, t); sure += top / K; middle += near([0, 1, 2, 3, 4].map((j) => med(I.map((y) => y[j]))), t); }
    rows.push({n, set, sensors: dim / 3, best: best / q.N, middle: middle / q.N, sure: sure / q.N, hands: q.N}); }
}
writeFileSync(out, JSON.stringify(rows));
