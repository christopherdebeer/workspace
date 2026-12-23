// Can the reading tell deliberate hands apart at all? (free, CPU; 2026-12-23)
//   node --no-warnings devtools/simcap-tell-apart.mjs OUT.json FIRST_SEED END_SEED [LIBRARY]
// Best case for the device: rings, puck, heading and tilt all known and the hand still. A library of random deliberate hands
// (widePose; no named pose is in it) is rendered in the same session; the estimate for a pose is the median hand of the 15 library
// readings nearest to its own. Error left over comes from different hands giving similar readings, plus the library's coarseness
// (compare library sizes). FIT=45,4 or FIT=15,8 (most degrees round the finger, most mm along it) instead leaves the ring fit
// unknown: the session's rings are drawn from that range, and every 100 library hands wear them another way from it. Rows: kind, pose, seed, sensors, library size, true flexion ×5, estimate ×5.
import {builtRig} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
import {rng} from '../client/simcap/model.js';
import {writeFileSync, mkdtempSync, rmSync} from 'node:fs';
const [,, out, a, b, size = '6000'] = process.argv, dir = mkdtempSync('/tmp/ta-');
process.env.SIMCAP_RIG = 'built'; process.argv.splice(2, 9, 'train', '0', '1', dir, '2'); const {widePose} = await import('./simcap-seqbench-gen.mjs'); rmSync(dir, {recursive: true});
const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], seat: 'pose', seatMap: SEAT_MAPS}), rows = [], M = +size, K = 15, FRESH = 60;
const FIT = process.env.FIT?.split(',').map(Number);
const soft = (v) => Math.asinh(v / 30);                                  // even steps for small and large fields
for (let seed = +a; seed < +b; seed++) {
  const s = rig.builtSession(seed), r = rng(seed * 7 + 1), w = rng(seed * 11 + 3), u = (a) => (2 * w() - 1) * a, wear = () => s.mounts.map((m) => ({...m, clock: 180 + u(FIT[0]), tilt: u(15), slide: u(FIT[1]), radius: 9 + u(2)}));
  if (FIT) s.mounts = wear();
  const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
  const named = GESTURES.map((q) => q[2]), T = named.length + FRESH, all = [...named, ...Array.from({length: FRESH + M}, () => widePose(r, g))];
  // blocks: [first, end, how the rings sit]
  const blocks = FIT ? [[0, T, s.mounts], ...Array.from({length: M / 100}, (_, i) => [T + i * 100, T + (i + 1) * 100, wear()])] : [[0, T + M, s.mounts]], P = [], X = [], ref = [], valid = [];
  for (const [i, j, mounts] of blocks) {
    const q = {...s, mounts}, p = rig.stopAtPuck(all.slice(i, j), q), n = j - i, R = rig.renderBuilt(q, p, {...s.rig, mounts}, Array(n).fill([0, 0, 0]), Array(n).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]}), rng(seed + 5 + i));
    P.push(...p); for (const v of R.X) X.push(v); for (const v of R.ref) ref.push(v); valid.push(...R.valid);
  }
  const F = P.map((p) => fingerFlexion(p));
  const Z = P.map((_, k) => [...X.slice(k * 10, k * 10 + 3), ...ref.slice(k * 3, k * 3 + 3)].map(soft));
  for (let k = 0; k < T; k++) if (valid[k]) for (const n of [1, 2]) for (const L of [M / 4, M]) {
    const near = []; for (let i = T; i < T + L; i++) if (valid[i]) { let d = 0; for (let j = 0; j < 3 * n; j++) d += (Z[i][j] - Z[k][j]) ** 2; near.push([d, i]); }
    near.sort((x, y) => x[0] - y[0]); const est = [0, 1, 2, 3, 4].map((f) => near.slice(0, K).map((q) => F[q[1]][f]).sort((x, y) => x - y)[K >> 1]);
    rows.push([k < named.length ? 'named' : 'fresh', GESTURES[k]?.[0] ?? '', seed, n, L, ...F[k], ...est]);
  }
}
writeFileSync(out, JSON.stringify(rows));
