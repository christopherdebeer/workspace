// The deployed One sensor models, unchanged, on other geometries and with the real puck's gyro bias and timing gaps.
// node deployed.mjs OUT.json <part> <parts>     24 sessions of 60 s per row; rows are independent, so run parts side by side
import {readFileSync, writeFileSync} from 'node:fs';
import {synergy, fieldAt} from '../../client/simcap/pose.mjs';
import {fingerFlexion} from '../../client/simcap/single.mjs';
import {rng} from '../../client/simcap/model.js';
import {measure} from '../../client/simcap/physics.mjs';
import {imuTrack, earthFrom, rotation} from '../../client/simcap/imu.mjs';
import {loadSeqModel} from '../../client/simcap/seqmodel.mjs';
import {MODEL_ASSETS} from '../../client/simcap/single-worker.mjs';
import {bank, GEO, rig, stopped} from './rigs.mjs';

const [OUT, PART = '0', PARTS = '1'] = process.argv.slice(2), HZ = 25, N = 60 * HZ, SESSIONS = 24, BIAS = [.28, -3.43, .17];
const model = Object.fromEntries(Object.entries(MODEL_ASSETS).map(([k, f]) => [k, loadSeqModel(JSON.parse(readFileSync(new URL(`../../static/simcap/${f}`, import.meta.url))))]));
const quantile = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(p * (b.length - 1))]; }, round = (v) => +v.toFixed(4);
const ease = (t) => t * t * t * (10 - 15 * t + 6 * t * t);

/** 1 s open, then minimum-jerk moves between random real poses (real poses, authored timing) */
function path(seed) {
  const r = rng(seed * 7919 + 11), next = () => bank[Math.floor(r() * bank.length)], dur = () => .4 + .8 * r(), hold = () => r() < .3 ? .3 + .5 * r() : .15, out = [];
  let t0 = 1, from = synergy([.05, .05, .05, .05, .05]), to = next(), d = dur(), h = hold(); const start = from;
  for (let k = 0; k < N; k++) {
    const t = k / HZ; if (t < 1) { out.push(start); continue; }
    while (t > t0 + d + h) { t0 += d + h; from = to; to = next(); d = dur(); h = hold(); }
    const a = ease(Math.min(1, (t - t0) / d)); out.push(from.map((v, i) => v + (to[i] - v) * a));
  }
  return out;
}

function score({geometry, polarity, flip = 1, bias = false, gaps = false}) {
  const g = GEO[geometry], errs = [[], [], [], [], []], truth = [[], [], [], [], []], B = []; let covered = 0, rail = 0;
  for (let i = 0; i < SESSIONS; i++) {
    const seed = 770000 + i, {s, c} = rig(seed, g, polarity, flip), nr = rng(seed * 104729 + 13), gr = rng(seed + 5), h = model[polarity].init();
    const poses = path(seed), att = poses.map((_, k) => s.wrist.map((w) => w.bias + w.amp * Math.sin(2 * Math.PI * w.f * k / HZ + w.phase))), ins = imuTrack(att, HZ, s.seed * 31 + 5);
    let last = null, until = -1;
    poses.forEach((asked, k) => {
      const p = stopped(asked, g.site, c), f = fieldAt(p, [g.site], c, earthFrom(rotation(...att[k])));
      const m = measure([f.field[0].map((v, j) => v * s.sensors[0].gain[j] + s.sensors[0].offset[j])], s.rig.noise, nr)[0];
      let x = [...m.uT, ...ins[k].gyro.map((v, j) => v + (bias ? BIAS[j] : 0)), ...ins[k].accel, m.rail ? 1 : 0];
      if (gaps) { if (k < until && last) x = last; else { last = x; if (gr() < .18) until = k + 3; } }   // held readings: a crude ~100 ms gap
      const o = model[polarity].step(x, h); if (k < HZ) return;
      B.push(Math.hypot(...f.magnets[0])); if (m.rail) rail++;
      fingerFlexion(p).forEach((v, j) => { const e = Math.abs(v - o.flexion[j]); errs[j].push(e); truth[j].push(v); if (e < 2 * o.sd[j]) covered++; });
    });
  }
  const all = errs.flat(), constant = truth.flatMap((v) => { const m = quantile(v, .5); return v.map((x) => Math.abs(x - m)); });
  const r2 = truth.map((v, j) => { const m = v.reduce((a, b) => a + b) / v.length; return round(1 - errs[j].reduce((a, e) => a + e * e, 0) / v.reduce((a, x) => a + (x - m) ** 2, 0)); });
  return {geometry, polarity, flip, gyroBias: bias, gaps, median: round(quantile(all, .5)), p90: round(quantile(all, .9)), constantMedian: round(quantile(constant, .5)), constantP90: round(quantile(constant, .9)),
    r2, coverage2sd: round(covered / all.length), magnetFieldUT: {median: Math.round(quantile(B, .5)), p95: Math.round(quantile(B, .95))}, railShare: round(rail / B.length)};
}

const rows = [];
for (const geometry of Object.keys(GEO)) for (const polarity of ['aligned', 'current']) for (const flip of geometry === 'dorsal' ? [1] : [1, -1]) rows.push({geometry, polarity, flip});
for (const polarity of ['aligned', 'current']) for (const [bias, gaps] of [[true, false], [false, true], [true, true]]) rows.push({geometry: 'dorsal', polarity, bias, gaps});
const out = rows.filter((_, i) => i % +PARTS === +PART).map((row) => { const r = score(row); console.log(JSON.stringify(r)); return r; });
writeFileSync(OUT, JSON.stringify(out));
