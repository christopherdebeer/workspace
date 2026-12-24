// Can a straight index hide? (free, CPU; 2026-12-24)     node --no-warnings devtools/simcap-disguise.mjs OUT.json FIRST_SEED END_SEED
// Set-up known, hand still, puck not nudged. One finger of a pose is changed (straight to .7, or bent to .1) and the other fingers are moved as little as
// possible until the sensor reads the same again: least squares over their flexion (steps of .1 count one), the split between the knuckle
// and middle joint (10° counts one, flexion unchanged) and the reading (2 µT counts one), from five starts. Rows: pose, finger changed, seed,
// field of each magnet at the sensor (µT) ×5, change of reading with nothing else moved (µT), change left (µT), flexion moved by each finger ×5, splits ×3.
import {builtRig} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {JOINTS, fieldAt, synergy, clearance} from '../client/simcap/pose.mjs';
import {rng} from '../client/simcap/model.js';
import {writeFileSync} from 'node:fs';
const [,, out, a, b] = process.argv, rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn'}), G = Object.fromEntries(GESTURES.map((g) => [g[0], g[2]])), rows = [];
const CASES = [['point', 1], ['ell', 1], ['horns', 1], ['horns', 4], ['two', 1], ['four', 1], ['flat', 1], ['point', 2], ['fist', 1], ['fist', 2]];
const clamp = (p) => p.map((v, i) => Math.max(JOINTS[i].min, Math.min(JOINTS[i].max, v))), len = (v) => Math.hypot(...v), sub = (x, y) => x.map((v, i) => v - y[i]);
for (let seed = +a; seed < +b; seed++) {
  const s = rig.builtSession(seed), c = {...s.rig, mounts: s.mounts}, site = [s.built.sites[0]], stop = (p) => rig.stopAtPuck([clamp(p)], s)[0], r = rng(seed * 13 + 1);
  const field = (p) => fieldAt(p, site, clearance(p, site, c) < .007 ? {...c, field: 'point'} : c, [0, 0, 0]).field[0];
  for (const [name, f] of CASES) {
    const P = stop(G[name]), F0 = fingerFlexion(P), B0 = field(P), o = 3 + 4 * (f - 1), to = synergy([0, 0, 0, 0, 0].map(() => F0[f] < .4 ? .7 : .1)), Q = P.map((v, i) => i >= o && i < o + 3 ? to[i] : v);
    const parts = [0, 1, 2, 3, 4].map((i) => len(sub(B0, field2(P, i)))); function field2(p, i) { return fieldAt(p, site, {...c, mounts: c.mounts.map((m, j) => j === i ? {...m, sign: 0} : m)}, [0, 0, 0]).field[0]; }
    const others = [0, 1, 2, 3, 4].filter((i) => i !== f), fingers = others.filter(Boolean);
    const build = (x) => { const p = Q.slice(); others.forEach((i, k) => { if (!i) { p[0] += 45 * x[k]; p[2] += 58 * x[k]; } else { const q = 3 + 4 * (i - 1); p[q] += 66 * x[k]; p[q + 1] += 76 * x[k]; p[q + 2] += 47 * x[k]; } });
      fingers.forEach((i, k) => { const q = 3 + 4 * (i - 1), d = x[4 + k] * 10; p[q] += d; p[q + 1] -= d * 76 / 66; }); return stop(p); };
    const res = (x) => { const p = build(x), F = fingerFlexion(p); return [...sub(field(p), B0).map((v) => v / 2), ...others.map((i) => (F[i] - F0[i]) / .1), ...x.slice(0, 4).map((v) => v / 1), ...x.slice(4)]; };
    let best = null;
    for (let t = 0; t < 5; t++) {
      let x = Array.from({length: 7}, (_, i) => t ? (2 * r() - 1) * (i < 4 ? .3 : 1.5) : 0), R = res(x), cost = R.reduce((q, v) => q + v * v, 0), mu = 1;
      for (let it = 0; it < 25 && mu < 1e6; it++) {
        const J = x.map((_, j) => { const h = j < 4 ? .02 : .1, y = x.slice(); y[j] += h; return sub(res(y), R).map((v) => v / h); }), n = 7;
        const A = J.map((u, i) => J.map((v, j) => u.reduce((q, z, k) => q + z * v[k], 0) * (i === j ? 1 + mu * .1 : 1) + (i === j ? 1e-6 : 0))), g = J.map((u) => -u.reduce((q, z, k) => q + z * R[k], 0));
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const m = A[j][i] / A[i][i]; for (let k = i; k < n; k++) A[j][k] -= m * A[i][k]; g[j] -= m * g[i]; }
        const d = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) d[i] = (g[i] - A[i].reduce((q, v, k) => k > i ? q + v * d[k] : q, 0)) / A[i][i];
        const y = x.map((v, i) => v + d[i]), S = res(y), cc = S.reduce((q, v) => q + v * v, 0); if (cc < cost) { const small = cost - cc < 1e-3 * cost; x = y; R = S; cost = cc; mu /= 3; if (small) break; } else mu *= 4;
      }
      if (!best || cost < best.cost) best = {cost, x};
    }
    const p = build(best.x), F = fingerFlexion(p);
    rows.push([name, f, seed, ...parts, len(sub(field(stop(Q)), B0)), len(sub(field(p), B0)), ...F.map((v, i) => v - F0[i]), ...best.x.slice(4).map((v) => v * 10)].map((v) => typeof v === 'number' ? +v.toFixed(3) : v));
  }
}
writeFileSync(out, JSON.stringify(rows));
