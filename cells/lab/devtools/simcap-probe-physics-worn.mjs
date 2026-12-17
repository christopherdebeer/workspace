// A physics observer for WORN sessions: package slip fitted jointly with the fingers (2026-12-17)
// node devtools/simcap-probe-physics-worn.mjs PROBE_LAYOUT_DIR OUT.json [conditions] [pairs=150] [refmm=40]
// PROBE_LAYOUT_DIR is a worn dorsal probe set from devtools/simcap-layoutbench-gen.mjs with SIMCAP_EARTH_PKG=1,
// SIMCAP_SEAT_OUT=1 and SIMCAP_REFMAG=<refmm> (files .earthpkg, .seat, .ref<refmm>).
// Same episodes, hypotheses (hold / free target / ramp) and scoring as devtools/simcap-probe-physics.mjs, with the same
// oracle knowledge of the rig (mounts, sizes, palm sensor gain and offset) and the other fingers' pre-episode pose.
// New: the package's placement on the hand z (6: displacement mm, rotation as mm at a 16 mm lever, the seat plant's
// generalised coordinates) is unknown and moves within the window. The ring field is linearised in z about a point
// z_lin: F(q, z) ≈ F(q, z_lin) + J(q)(z − z_lin), with F and the 3×6 Jacobian J (central differences of the analytic
// field model, step 0.25) tabulated over target change × neighbour flexion (J on every 3rd × 4th node, nearest). z_k − z_lin is a piecewise-linear path,
// knots every 0.75 s, with a Gaussian prior (first knot σ_abs, steps σ_step); a constant 3-axis offset is free.
// Fitting alternates: per frame, the best neighbour (and target, for 'free') given the slip path; then the slip path
// and offset by regularised least squares given the poses; 6 rounds. Score = (RSS + prior) under hold − under move.
// Conditions (what the observer is given):
//   oracle        true Earth field in the package frame; true placement (z_lin = placement at window start, path true)
//   earth-start   true Earth field; true placement at the window start only; slip path fitted (σ_abs ≈ 0)
//   earth         true Earth field; placement unknown (z_lin = 0, σ_abs 1.5); slip fitted
//   ref           no Earth field: palm − reference reading, against the palm − reference ring-field model (the Earth
//                 field cancels; reference gain/offset unknown); placement unknown; slip fitted
//   ref-static    as ref, package assumed fixed at z = 0 (no slip terms)
//   earth-static  as earth, package assumed fixed at z = 0
//   ref-gyro      palm and reference readings both fitted (6 numbers per frame), with the Earth field's change since
//                 the window start in the package frame given (what the package gyro tracks over a few seconds;
//                 here exact, no drift) and its starting value unknown (folded into a free offset per sensor);
//                 placement unknown; slip fitted
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {rng, add, sub, mul, norm, dot} from '../client/simcap/model.js';
import {handPose} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {earthFrom, rotation} from '../client/simcap/imu.mjs';
import {boardField, placement, newSeat, cross, clamp, gauss} from './simcap-seat-plant.mjs';
import {solveLinear} from '../client/simcap/estimate.mjs';

const HZ = 25, NOUT = 39, F = ['thumb', 'index', 'middle', 'ring', 'little'];
const [DIR, OUT, CONDs = 'oracle,earth-start,earth,ref,ref-static,earth-static', PAIRSs = '150', REFs = '40'] = process.argv.slice(2);
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const unit = (v) => mul(v, 1 / norm(v)), rad = Math.PI / 180;
const TD = Array.from({length: 25}, (_, i) => -.24 + .02 * i), NB = Array.from({length: 61}, (_, i) => i / 60);

/** devtools/simcap-layoutbench-gen.mjs handFor, dorsal layout (no distal rings) */
function handFor(q, rig) {
  const mounts = rig.mounts.map((m, i) => ({...m, sign: [1, 1, -1, 1, -1][i]}));
  return handPose(q, {...rig.config, mounts}).map((f, i) => {
    const base = f.pts[0], factor = rig.size * rig.length[i], pts = f.pts.map((p) => add(mul(base, rig.size), mul(sub(p, base), factor)));
    const j = f.ringSegment, m = mounts[i], t = unit(sub(pts[j + 1], pts[j]));
    const mid = mul(add(f.pts[j], f.pts[j + 1]), .5), newMid = mul(add(pts[j], pts[j + 1]), .5), centre = add(newMid, sub(f.marker.centre, mid));
    const transverse = unit(sub(f.marker.lateral, mul(t, dot(f.marker.lateral, t)))), a = m.tilt * rad;
    const axis = add(mul(t, Math.cos(a)), mul(cross(transverse, t), Math.sin(a)));
    return {pts, marker: {...f.marker, centre}, mid: add(newMid, mul(t, m.slide * .001)), axis, transverse, across: cross(axis, transverse), mount: m};
  });
}
const slope = (f) => (f === 0 ? [[0, 45], [1, 35], [2, 58]] : [[3 + 4 * (f - 1), 66], [4 + 4 * (f - 1), 76], [5 + 4 * (f - 1), 47]]);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (10 - 15 * t + 6 * t * t); };


function load(dir) {
  const metas = readdirSync(dir).filter((f) => /^probe-\d+\.json$/.test(f)).sort(), A = {X: [], Y: [], E: [], Z: [], R: []}, sess = [];
  for (const m of metas) { const j = JSON.parse(readFileSync(`${dir}/${m}`, 'utf8')), b = `${dir}/${m.slice(0, -5)}`;
    A.X.push(f32(`${b}.X.f32`)); A.Y.push(f32(`${b}.Y.f32`)); A.E.push(f32(`${b}.earthpkg.f32`)); A.Z.push(f32(`${b}.seat.f32`)); A.R.push(f32(`${b}.ref${REFs}.f32`)); sess.push(...j.sessions); }
  const cat = (a) => { const o = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  return {X: cat(A.X), Y: cat(A.Y), E: cat(A.E), Z: cat(A.Z), R: cat(A.R), sess, T: sess[0].T};
}
const LEV = 16 * rad, unitSensor = {gain: [1, 1, 1], offset: [0, 0, 0]}, H6 = .25, KNOT = .75 * HZ, SIG_N = .5;
// slip prior (generalised units): the strap plant's spread by default; SLIP_PRIOR=abs,step (saddle: .8,.3)
const [SIG_ABS, SIG_STEP] = (process.env.SLIP_PRIOR || '2.5,.6').split(',').map(Number);
const seatAt = (z, size) => placement(newSeat(), z, size);
/** ring field in the sensor frame: at the palm sensor (mode ''), palm − reference ('diff'; the reference sits ref mm
 * proximal, rigid on the package) or both stacked ('stack', 6 values) */
function field(fingers, z, size, mode) {
  const seat = seatAt(z, size), B = boardField(fingers, 'dorsal', seat, [0, 0, 0], unitSensor);
  if (!mode) return B;
  const R = seat.relative, off = [0, -(+REFs) / 1000, 0], back = [0, 1, 2].map((a) => R[0][a] * off[0] + R[1][a] * off[1] + R[2][a] * off[2]);
  const Br = boardField(fingers, 'dorsal', {...seat, site: add(seat.site, back)}, [0, 0, 0], unitSensor);
  return mode === 'stack' ? [...B, ...Br] : sub(B, Br);
}
function fieldJ(fingers, z, size, diff) {   // value and 3×6 Jacobian (column j = ∂F/∂z_j)
  const F = field(fingers, z, size, diff), J = [];
  for (let j = 0; j < 6; j++) { const a = z.slice(), b = z.slice(); a[j] += H6; b[j] -= H6; J.push(mul(sub(field(fingers, a, size, diff), field(fingers, b, size, diff)), 1 / (2 * H6))); }
  return {F, J};
}

const {X, Y, E, Z, R, sess, T} = load(DIR), conds = CONDs.split(','), PAIRS = +PAIRSs, rows = Object.fromEntries(conds.map((c) => [c, []]));
const zOf = (S, k) => { const o = (S * T + k) * 6; return [Z[o], Z[o + 1], Z[o + 2], Z[o + 3] * LEV, Z[o + 4] * LEV, Z[o + 5] * LEV]; };
const t0 = Date.now(), FROM = +(process.env.PAIR_FROM || 0);   // PAIR_FROM: first pair (to split a run over processes)
for (let p = FROM; p < Math.min(sess.length / 2, FROM + PAIRS); p++) {
  const H = 2 * p, M = 2 * p + 1, meta = sess[H], s = singleSession(meta.seed, {side: 'dorsal'}), sensor = s.sensors[0];
  const rig = {config: s.rig, size: meta.size, length: meta.length, mounts: s.mounts};
  for (const e of meta.episodes) {
    const f = e.target, nb = e.neighbour; if (f === 0) continue;
    const tOn = Math.min(e.nbOn, e.moveOn), end = e.moveOn + e.moveDur, K = (t) => clamp(Math.round(t * HZ), 0, T - 1);
    const k0 = K(tOn - .5), kp = K(tOn), k1 = K(end + .8), q0 = Array.from({length: 19}, (_, i) => Y[(H * T + k0) * NOUT + 5 + i]);
    const nb0 = Y[(H * T + k0) * NOUT + nb], ni0 = nb0 * 60, N = k1 - k0;
    const nK = Math.ceil((N - 1) / KNOT) + 1, phi = (k) => { const x = (k - k0) / KNOT, a = Math.min(nK - 2, Math.floor(x)), u = x - a; return [a, 1 - u, u]; };
    const grids = {};
    const handAt = (d, n) => { const q = q0.slice(); for (const [i, g] of slope(f)) q[i] += g * d; for (const [i, g] of slope(nb)) q[i] += g * (n - nb0); return handFor(q, rig); };
    const grid = (zl, diff) => { const key = zl.join(',') + diff; if (grids[key]) return grids[key];
      // F on the full grid; J on a coarse one (every 3rd target value, every 4th neighbour value), nearest node
      const Jc = new Map(), jAt = (ti, ni) => { const a = Math.min(24, 3 * Math.round(ti / 3)), b = Math.min(60, 4 * Math.round(ni / 4)), k = a * 100 + b;
        if (!Jc.has(k)) Jc.set(k, fieldJ(handAt(TD[a], NB[b]), zl, meta.size, diff).J); return Jc.get(k); };
      return grids[key] = TD.map((d, ti) => NB.map((n, ni) => ({F: field(handAt(d, n), zl, meta.size, diff), J: jAt(ti, ni)}))); };
    for (const cond of conds) {
      const diff = cond === 'ref-gyro' ? 'stack' : cond.startsWith('ref') ? 'diff' : '', D = diff === 'stack' ? 6 : 3, stat = cond.endsWith('static'), oracle = cond === 'oracle', start = cond === 'earth-start' || oracle;
      const score = (S) => {
        let zl = start ? zOf(S, k0) : [0, 0, 0, 0, 0, 0], G = grid(zl, diff), mu = [0, 0, 0, 0, 0, 0];
        const u = []; for (let k = k0; k < k1; k++) {   // measurement in the model's terms
          const y = [0, 1, 2].map((j) => (X[(S * T + k) * 10 + j] - sensor.offset[j]) / sensor.gain[j]);
          const e = [0, 1, 2].map((j) => E[(S * T + k) * 3 + j]), r = [0, 1, 2].map((j) => R[(S * T + k) * 3 + j]);
          if (diff === 'stack') { const de = sub(e, [0, 1, 2].map((j) => E[(S * T + k0) * 3 + j])); u.push([...sub(y, de), ...sub(r, de)]); }
          else u.push(diff ? sub(y, r) : sub(y, e)); }
        const nP = stat || oracle ? 0 : 6 * nK, sAbs = start ? .05 : SIG_ABS, sStep = SIG_STEP;
        let th = new Float64Array(nP), off = Array(D).fill(0);
        const sq = (r) => r.reduce((a, v) => a + v * v, 0);
        const dz = (k) => { if (oracle) return sub(zOf(S, k), zl); if (!nP) return [0, 0, 0, 0, 0, 0]; const [a, w0, w1] = phi(k); return [0, 1, 2, 3, 4, 5].map((j) => w0 * th[6 * a + j] + w1 * th[6 * (a + 1) + j]); };
        const pred = (c, d) => c.F.map((F, i) => F + c.J.reduce((sum, col, j) => sum + col[i] * d[j], 0));
        const prior = () => { let r = 0; for (let j = 0; j < 6 && nP; j++) { r += ((th[j] - mu[j]) / sAbs) ** 2; for (let a = 1; a < nK; a++) r += ((th[6 * a + j] - th[6 * (a - 1) + j]) / sStep) ** 2; } return r * SIG_N * SIG_N; };
        const best = (k, tis) => { const d = dz(k), y = sub(u[k - k0], off); let bv = Infinity, bt = 12, bn = 0;
          for (const ti of tis) for (let ni = 0; ni < NB.length; ni++) { const v = sq(sub(y, pred(G[ti][ni], d))); if (v < bv) { bv = v; bt = ti; bn = ni; } } return [bv, bt, bn]; };
        const fit = (tis) => {   // alternate poses ↔ slip path + offset
          th = new Float64Array(nP); off = Array(D).fill(0);
          { const c = G[12][clamp(Math.round(ni0), 0, 60)]; for (let j = 0; j < D; j++) { let a = 0; for (let k = k0; k < kp; k++) a += u[k - k0][j] - c.F[j]; off[j] = a / (kp - k0); } }
          let picks, rss;
          for (let it = 0; it < 6; it++) {
            picks = []; rss = 0; for (let k = k0; k < k1; k++) { const b = best(k, tis); picks.push(b); rss += b[0]; }
            const n = D + nP, A = Array.from({length: n}, () => new Float64Array(n)), g = new Float64Array(n);
            for (let k = k0; k < k1; k++) { const c = G[picks[k - k0][1]][picks[k - k0][2]], [a, w0, w1] = nP ? phi(k) : [0, 0, 0], y = u[k - k0];
              for (let i = 0; i < D; i++) {   // row: y_i − F_i (− J dz for oracle) = off_i + Σ J_ij φ θ
                const row = new Float64Array(n); row[i] = 1; let r = y[i] - c.F[i];
                if (oracle) { const d = dz(k); r -= c.J.reduce((sum, col, j) => sum + col[i] * d[j], 0); }
                if (nP) for (let j = 0; j < 6; j++) { row[D + 6 * a + j] = c.J[j][i] * w0; row[D + 6 * (a + 1) + j] = c.J[j][i] * w1; }
                for (let x = 0; x < n; x++) { if (!row[x]) continue; g[x] += row[x] * r; for (let z = 0; z < n; z++) A[x][z] += row[x] * row[z]; } } }
            for (let j = 0; j < 6 && nP; j++) { A[D + j][D + j] += (SIG_N / sAbs) ** 2; g[D + j] += (SIG_N / sAbs) ** 2 * mu[j];
              for (let a = 1; a < nK; a++) { const x = D + 6 * a + j, y = D + 6 * (a - 1) + j, w = (SIG_N / sStep) ** 2; A[x][x] += w; A[y][y] += w; A[x][y] -= w; A[y][x] -= w; } }
            for (let x = 0; x < n; x++) A[x][x] += 1e-9;
            const sol = solveLinear(A.map((r) => Array.from(r)), Array.from(g)); if (!sol) break;
            off = sol.slice(0, D); th = Float64Array.from(sol.slice(D));
          }
          picks = []; rss = 0; for (let k = k0; k < k1; k++) { const b = best(k, tis); picks.push(b); rss += b[0]; }
          return rss + prior();
        };
        const all = TD.map((_, i) => i);
        if (nP && !start) {   // one Gauss-Newton relinearisation: move z_lin to the hold fit's mean placement
          fit([12]); const shift = [0, 1, 2, 3, 4, 5].map((j) => { let a = 0; for (let b = 0; b < nK; b++) a += th[6 * b + j]; return a / nK; });
          zl = add(zl, shift); mu = mul(shift, -1); G = grid(zl.map((v) => +v.toFixed(2)), diff); }
        const h0 = fit([12]), free = fit(all);
        // ramp: under the free fit's slip path and offset, the per-frame best over neighbour for each target value
        const Mk = []; for (let k = k0; k < k1; k++) { const d = dz(k), y = sub(u[k - k0], off);
          Mk.push(TD.map((_, ti) => { let bv = Infinity; for (let ni = 0; ni < NB.length; ni++) bv = Math.min(bv, sq(sub(y, pred(G[ti][ni], d)))); return bv; })); }
        const pr = prior(); let ramp = Infinity;
        for (let di = 0; di < TD.length; di++) { if (di === 12) continue;
          for (let on = tOn - .5 + .4; on < end + .8 - .9; on += .12) for (const dur of [1, 1.3, 1.6]) {
            let rss = 0; for (let k = k0; k < k1; k++) { const x = clamp(12 + (di - 12) * ease((k / HZ - on) / dur), 0, 24), a = Math.min(23, Math.floor(x)), w = x - a, row = Mk[k - k0]; rss += row[a] * (1 - w) + row[a + 1] * w; }
            ramp = Math.min(ramp, rss + pr); } }
        return {h0, ramp: h0 - ramp, free: h0 - free, frames: N * D / 3};   // frames: so h0 / frames / 3 is per-channel
      };
      rows[cond].push({finger: f, size: Math.abs(e.delta), hold: score(H), move: score(M)});
    }
  }
  if (p % 5 === 4) console.log('pairs', p + 1, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
const q = (a, x) => { const s = Float64Array.from(a).sort(); return s.length ? +s[Math.min(s.length - 1, Math.floor(x * (s.length - 1)))].toFixed(3) : null; };
const summ = (R, key) => { const h = R.map((r) => r.hold[key]), m = R.map((r) => r.move[key]); let w = 0; for (const a of m) for (const b of h) w += a > b ? 1 : a === b ? .5 : 0;
  const thr = q(h, .95); return {n: R.length, auc: +(w / m.length / h.length).toFixed(3), detectedAtHold95: +(m.filter((v) => v > thr).length / m.length).toFixed(3), holdMedian: q(h, .5), moveMedian: q(m, .5)}; };
const res = {};
for (const c of conds) { const R = rows[c]; res[c] = {};
  for (const key of ['ramp', 'free']) res[c][key] = {all: summ(R, key), byFinger: Object.fromEntries([1, 2, 3, 4].map((f) => [F[f], summ(R.filter((r) => r.finger === f), key)])),
    bySize: Object.fromEntries([[.08, .12], [.12, .16], [.16, .201]].map(([lo, hi]) => [`${lo}-${hi}`, summ(R.filter((r) => r.size >= lo && r.size < hi), key)]))};
  res[c].holdFitRmsUT = q(R.map((r) => Math.sqrt(r.hold.h0 / r.hold.frames / 3)), .5);
  console.log(c.padEnd(9), 'ramp AUC', res[c].ramp.all.auc, 'det', res[c].ramp.all.detectedAtHold95, '| free AUC', res[c].free.all.auc, 'det', res[c].free.all.detectedAtHold95,
    '| hold-fit rms µT', res[c].holdFitRmsUT, '| by finger ramp', Object.entries(res[c].ramp.byFinger).map(([k, v]) => `${k} ${v.auc}`).join(' '), '| by size', Object.values(res[c].ramp.bySize).map((v) => v.detectedAtHold95).join(' ')); }
writeFileSync(OUT, JSON.stringify({date: '2026-12-17', dir: DIR, pairFrom: FROM, pairs: PAIRS, refMm: +REFs, slipPrior: [SIG_ABS, SIG_STEP], conditions: conds, results: res, rows}, null, 1));
