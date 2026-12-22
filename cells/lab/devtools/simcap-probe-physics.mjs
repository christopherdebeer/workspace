// Can the magnetic histories themselves tell a held finger from a small slow movement? (2026-12-17)
// node devtools/simcap-probe-physics.mjs PROBE_LAYOUT_DIR OUT.json [conditions=exact,mounts,attitude,both] [pairs=150]
// For each probe episode (index to little finger targets; dorsal layout, unworn), two hypotheses are fitted to the one
// observed 3-axis history, hold twin and move twin separately:
//   hold  the target finger stays at its pre-episode flexion; the neighbour may take ANY path (a free flexion per frame)
//   move  the same, plus the target makes a smooth ramp (size −0.24…+0.24 flexion, onset anywhere in the window,
//         duration 1.0, 1.3 or 1.6 s): 'ramp'; or a free target flexion per frame: 'free'
// Score = residual sum of squares under hold − under move (µT²): a generalized likelihood ratio with Gaussian noise.
// The other three fingers stay at their (known) pre-episode pose. Each finger's joints move along the synergy
// (MCP 66°, PIP 76°, DIP 47° per unit flexion) from their true pre-episode values; fields come from a grid over target
// change (25 values, step 0.02) × neighbour flexion (61 values) through the seat plant's hand and field, so contacts
// (the thumb against the index) are modelled. The reading is re-zeroed on the first 0.5 s of the window (a tare at
// the episode start under the known pre pose), which absorbs any constant offset.
// Conditions: exact (true mounts, sensor gain/offset, hand size, Earth field per frame); mounts (the observer's
// ring mounts wrong: clock and tilt σ 8°, slide σ 1.5 mm, per ring); attitude (its Earth vector wrong: a constant
// per-session yaw error σ 10°, pitch and roll σ 2°); both. A number after mounts or attitude sets the clock/tilt σ
// (slide scaled with it: mounts2 is 2°, 2°, 0.375 mm) or the yaw σ (pitch and roll a fifth of it).
// Reported per condition: AUC (move twin's score above hold twin's, over all pairs of episodes), detection at the
// hold scores' own 95th percentile (an oracle threshold: this is a ceiling, not a deployable rule), by finger and size.
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {rng, add, sub, mul, norm, dot} from '../client/simcap/model.js';
import {handPose} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {earthFrom, rotation} from '../client/simcap/imu.mjs';
import {boardField, placement, newSeat, cross, clamp, gauss} from './simcap-seat-plant.mjs';

const HZ = 25, NOUT = 39, F = ['thumb', 'index', 'middle', 'ring', 'little'];
const [DIR, OUT, CONDs = 'exact,mounts,attitude,both', PAIRSs = '150'] = process.argv.slice(2);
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
  const metas = readdirSync(dir).filter((f) => /^probe-\d+\.json$/.test(f)).sort(), X = [], Y = [], sess = [];
  for (const m of metas) { const j = JSON.parse(readFileSync(`${dir}/${m}`, 'utf8')); X.push(f32(`${dir}/${m.slice(0, -5)}.X.f32`)); Y.push(f32(`${dir}/${m.slice(0, -5)}.Y.f32`)); sess.push(...j.sessions); }
  const cat = (a) => { const o = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  return {X: cat(X), Y: cat(Y), sess, T: sess[0].T};
}

const {X, Y, sess, T} = load(DIR), conds = CONDs.split(','), PAIRS = Math.min(+PAIRSs, sess.length / 2), rows = Object.fromEntries(conds.map((c) => [c, []]));
const t0 = Date.now();
for (let p = 0; p < PAIRS; p++) {
  const H = 2 * p, M = 2 * p + 1, meta = sess[H], s = singleSession(meta.seed, {side: 'dorsal'});
  const att = Array.from({length: T}, (_, k) => s.wrist.map((w) => w.bias + w.amp * Math.sin(2 * Math.PI * w.f * k / HZ + w.phase)));
  const seat = placement(newSeat(), Array(6).fill(0), meta.size), sensor = s.sensors[0], unitSensor = {gain: [1, 1, 1], offset: [0, 0, 0]};
  for (const cond of conds) {
    const r = rng(meta.seed * 13 + conds.indexOf(cond) * 7 + 1);
    const num = +(cond.match(/\d+$/)?.[0] ?? NaN), kind = cond.replace(/\d+$/, '');
    const ms = kind === 'mounts' ? (num || 8) / 8 : kind === 'both' ? 1 : 0, as = kind === 'attitude' ? (num || 10) / 10 : kind === 'both' ? 1 : 0;
    const mounts = ms ? s.mounts.map((m) => ({...m, clock: m.clock + 8 * ms * gauss(r), tilt: m.tilt + 8 * ms * gauss(r), slide: m.slide + 1.5 * ms * gauss(r)})) : s.mounts;
    const attErr = as ? [10 * as * gauss(r), 2 * as * gauss(r), 2 * as * gauss(r)] : [0, 0, 0];
    const rig = {config: s.rig, size: meta.size, length: meta.length, mounts};
    const earth = att.map((a) => earthFrom(rotation(a[0] + attErr[0], a[1] + attErr[1], a[2] + attErr[2])));
    for (const e of meta.episodes) {
      const f = e.target, nb = e.neighbour; if (f === 0) continue;
      const tOn = Math.min(e.nbOn, e.moveOn), end = e.moveOn + e.moveDur, K = (t) => clamp(Math.round(t * HZ), 0, T - 1);
      const k0 = K(tOn - .5), kp = K(tOn), k1 = K(end + .8), q0 = Array.from({length: 19}, (_, i) => Y[(H * T + k0) * NOUT + 5 + i]);
      const nb0 = Y[(H * T + k0) * NOUT + nb];
      // grid of the hand's field (no Earth field, unit sensor) over target change × neighbour flexion
      const G = TD.map((d) => NB.map((n) => { const q = q0.slice(); for (const [i, g] of slope(f)) q[i] += g * d; for (const [i, g] of slope(nb)) q[i] += g * (n - nb0);
        return boardField(handFor(q, rig), 'dorsal', seat, [0, 0, 0], unitSensor); }));
      const model = (k, B) => B.map((v, j) => (v + earth[k][j]) * sensor.gain[j] + sensor.offset[j]);
      const ni0 = nb0 * 60, lerpNB = (ti, x) => { const a = Math.floor(clamp(x, 0, 59.999)), u = x - a; return G[ti][a].map((v, j) => v * (1 - u) + G[ti][a + 1][j] * u); };
      const score = (S) => {
        const m = (k) => [0, 1, 2].map((j) => X[(S * T + k) * 10 + j]);
        const bias = [0, 0, 0]; for (let k = k0; k < kp; k++) { const d = sub(m(k), model(k, lerpNB(12, ni0))); for (let j = 0; j < 3; j++) bias[j] += d[j] / (kp - k0); }
        const Mk = [];   // per frame, per target value: best fit over neighbour flexion
        for (let k = k0; k < k1; k++) { const y = sub(m(k), bias);
          Mk.push(TD.map((_, ti) => { let best = Infinity; for (let ni = 0; ni < NB.length; ni++) { const d = sub(y, model(k, G[ti][ni])); best = Math.min(best, d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); } return best; })); }
        const h0 = Mk.reduce((a, row) => a + row[12], 0), free = Mk.reduce((a, row) => a + Math.min(...row), 0);
        let ramp = Infinity;
        for (let di = 0; di < TD.length; di++) { if (di === 12) continue;
          for (let on = tOn - .5 + .4; on < end + .8 - .9; on += .12) for (const dur of [1, 1.3, 1.6]) {
            let rss = 0; for (let k = k0; k < k1; k++) { const x = clamp(12 + (di - 12) * ease((k / HZ - on) / dur), 0, 24), a = Math.min(23, Math.floor(x)), u = x - a, row = Mk[k - k0]; rss += row[a] * (1 - u) + row[a + 1] * u; }
            ramp = Math.min(ramp, rss); } }
        return {h0, ramp: h0 - ramp, free: h0 - free, frames: k1 - k0};
      };
      rows[cond].push({finger: f, size: Math.abs(e.delta), hold: score(H), move: score(M)});
    }
  }
  if (p % 10 === 9) console.log('pairs', p + 1, ((Date.now() - t0) / 1000).toFixed(0) + 's');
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
writeFileSync(OUT, JSON.stringify({date: '2026-12-17', dir: DIR, pairs: PAIRS, conditions: conds, results: res}, null, 1));
