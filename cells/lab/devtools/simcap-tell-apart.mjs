// Can the reading tell deliberate hands apart at all? (free, CPU; 2026-12-23)
//   node --no-warnings devtools/simcap-tell-apart.mjs OUT.json FIRST_SEED END_SEED [LIBRARY]
// Best case for the device: rings, puck, heading and tilt all known and the hand still. A library of random deliberate hands
// (widePose; no named pose is in it) is rendered in the same session; the estimate for a pose is the median hand of the 15 library
// readings nearest to its own. Error left over comes from different hands giving similar readings, plus the library's coarseness
// (compare library sizes). FIT=45,4 or FIT=15,8 (most degrees round the finger, most mm along it) instead leaves the ring fit
// unknown: the session's rings are drawn from that range, and every 100 library hands wear them another way from it. Rows: kind, pose, seed, sensors, library size, true flexion ×5, estimate ×5.
// WORN=rings|nails (2026-12-24) puts every magnet palm side on its ring, or on the fingernail (back of the end segment, 4 mm past its
// middle, glued: FIT=10,2 suits it), and stops the fingers at the puck by their skin as well, the same way for both. LINKED=1: the
// library's tip joints follow the middle joints. Rows then end with the four true tip joints and their estimates (degrees).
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
const WORN = process.env.WORN, LINKED = !!process.env.LINKED, NAIL = WORN === 'nails';
const seatNail = (m, i, u, f) => ({...m, clock: u(f[0]), tilt: u(10), slide: 4 + u(f[1]), radius: 8 + u(1), segment: i ? 2 : 1});
const skin = (s, segment, slide) => ({...s, mounts: s.mounts.map((m, i) => ({...m, clock: 180, tilt: 0, slide, radius: 7, segment: i ? segment : Math.min(1, segment)}))});
const soft = (v) => Math.asinh(v / 30);                                  // even steps for small and large fields
for (let seed = +a; seed < +b; seed++) {
  const s = rig.builtSession(seed), r = rng(seed * 7 + 1), w = rng(seed * 11 + 3), u = (a) => (2 * w() - 1) * a, wear = () => s.mounts.map((m, i) => NAIL ? seatNail(m, i, u, FIT || [10, 2]) : ({...m, clock: 180 + u(FIT[0]), tilt: u(15), slide: u(FIT[1]), radius: 9 + u(2)}));
  if (FIT || NAIL) s.mounts = wear();
  const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
  const named = GESTURES.map((q) => q[2]), T = named.length + FRESH, all = [...named, ...Array.from({length: FRESH + M}, () => widePose(r, g, LINKED))];
  // blocks: [first, end, how the rings sit]
  const blocks = FIT ? [[0, T, s.mounts], ...Array.from({length: M / 100}, (_, i) => [T + i * 100, T + (i + 1) * 100, wear()])] : [[0, T + M, s.mounts]], P = [], X = [], ref = [], valid = [];
  for (const [i, j, mounts] of blocks) {
    const q = {...s, mounts}, p0 = rig.stopAtPuck(all.slice(i, j), WORN ? {...q, mounts: skin(s, 1, 0).mounts} : q), p = WORN ? rig.stopAtPuck(p0, skin(s, 2, 4)) : p0, n = j - i, R = rig.renderBuilt(q, p, {...s.rig, mounts}, Array(n).fill([0, 0, 0]), Array(n).fill({gyro: [0, 0, 0], accel: [0, 0, 9.81]}), rng(seed + 5 + i));
    P.push(...p); for (const v of R.X) X.push(v); for (const v of R.ref) ref.push(v); valid.push(...R.valid);
  }
  const F = P.map((p) => fingerFlexion(p));
  const Z = P.map((_, k) => [...X.slice(k * 10, k * 10 + 3), ...ref.slice(k * 3, k * 3 + 3)].map(soft));
  for (let k = 0; k < T; k++) if (valid[k]) for (const n of [1, 2]) for (const L of [M / 4, M]) {
    const near = []; for (let i = T; i < T + L; i++) if (valid[i]) { let d = 0; for (let j = 0; j < 3 * n; j++) d += (Z[i][j] - Z[k][j]) ** 2; near.push([d, i]); }
    near.sort((x, y) => x[0] - y[0]); const est = [0, 1, 2, 3, 4].map((f) => near.slice(0, K).map((q) => F[q[1]][f]).sort((x, y) => x - y)[K >> 1]);
    rows.push([k < named.length ? 'named' : 'fresh', GESTURES[k]?.[0] ?? '', seed, n, L, ...F[k], ...est, ...(WORN ? [...[5, 9, 13, 17].map((j) => P[k][j]), ...[5, 9, 13, 17].map((j) => near.slice(0, K).map((q) => P[q[1]][j]).sort((x, y) => x - y)[K >> 1])] : [])]);
  }
}
writeFileSync(out, JSON.stringify(rows));
