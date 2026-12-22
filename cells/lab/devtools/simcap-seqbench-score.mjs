// Score sequence-model predictions (devtools/simcap-seqbench-train.py writes <out>-<variant>.pred.f32) on the hand
// the stage actually draws, and compare runs paired by rig.
// node devtools/simcap-seqbench-score.mjs OUT.json name=DATA_DIR:PRED.f32 [name=DATA_DIR:PRED.f32 …]
// Per run (test split; valid frames after the first second):
//   flexion      absolute error, pooled and per finger
//   tipDirect    the network's own fingertip output (mm)
//   tipRendered  fingertips of the skeleton drawn from its predicted joints: nominal hand geometry, as the One sensor
//                view renders it (mm); tipRenderedSized: the same with the session's true hand size and finger lengths
//   held         false movement of a held fingertip: runs ≥ 0.6 s where a finger's true tip stays within 3 mm while
//                another finger's tip moves ≥ 15 mm; the largest drift of its rendered estimate from the run's start
//   selective    error when only the most confident predictions are kept (by the model's own σ per finger and frame)
//   confident    of finger-frames shown with σ < 0.1: how many, and how many are actually within 0.1 flexion / 15 mm
// With several runs on the same seeds: paired differences of per-rig rendered-tip p90 (95% rig-bootstrap intervals).
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {handPose} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {add, sub, mul, rng} from '../client/simcap/model.js';

const NOUT = 39, NP = 44, F = ['thumb', 'index', 'middle', 'ring', 'little'], HZ = 25;
const [OUT, ...specs] = process.argv.slice(2);
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const pct = (a, p) => { if (!a.length) return null; const s = Float64Array.from(a).sort(); return +s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))].toFixed(3); };
const mean = (a) => a.length ? +(a.reduce((s, v) => s + v, 0) / a.length).toFixed(3) : null;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function loadTest(dir) {
  const metas = readdirSync(dir).filter((f) => /^test-\d+\.json$/.test(f)).sort(); const Y = [], V = [], sess = [];
  for (const m of metas) { const j = JSON.parse(readFileSync(`${dir}/${m}`, 'utf8')), base = `${dir}/${m.slice(0, -5)}`;
    Y.push(f32(base + '.Y.f32')); V.push(new Uint8Array(readFileSync(base + '.valid.u8'))); sess.push(...j.sessions); }
  const T = sess[0].T, cat = (a, C) => { const o = new C(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  return {Y: cat(Y, Float32Array), V: cat(V, Uint8Array), sess, T};
}
/** fingertips (mm) of the skeleton drawn from 19 joints, with nominal or the session's own hand scaling */
function renderTips(joints, s, sized) {
  const rig = {...s.rig, mounts: s.mounts};
  return handPose(joints, rig).map((f, i) => {
    let tip = f.pts.at(-1);
    if (sized) { const base = f.pts[0], k = sized.size * sized.length[i]; tip = add(mul(base, sized.size), mul(sub(tip, base), k)); }
    return tip.map((v) => v * 1000);
  });
}

function scoreRun(name, dir, predPath) {
  const {Y, V, sess, T} = loadTest(dir), P = f32(predPath), S = sess.length;
  if (P.length !== S * T * NP) throw Error(`${name}: predictions ${P.length} ≠ ${S}×${T}×${NP}`);
  const fl = F.map(() => []), td = F.map(() => []), tr = F.map(() => []), ts = F.map(() => []), held = F.map(() => []), sel = [], byFam = {}, perRig = [];
  const conf = {n: 0, flexOk: 0, tipOk: 0}; let frames = 0;
  for (let si = 0; si < S; si++) {
    const meta = sess[si], s = singleSession(meta.seed, {side: 'dorsal'}), sized = meta.size ? {size: meta.size, length: meta.length} : null;
    const rigTip = F.map(() => []), truthTips = [], predTips = [], ok = [];
    for (let k = 0; k < T; k++) {
      const y = Y.subarray((si * T + k) * NOUT, (si * T + k + 1) * NOUT), p = P.subarray((si * T + k) * NP, (si * T + k + 1) * NP);
      const tt = [0, 1, 2, 3, 4].map((i) => Array.from(y.subarray(24 + 3 * i, 27 + 3 * i)));
      const rt = renderTips(Array.from(p.subarray(10, 29)), s, null);
      truthTips.push(tt); predTips.push(rt); ok.push(k >= HZ && V[si * T + k] === 1);
      if (!ok[k]) continue; frames++;
      const rs = sized ? renderTips(Array.from(p.subarray(10, 29)), s, sized) : rt, fam = (byFam[meta.family] ??= {flex: [], tip: []});
      for (let i = 0; i < 5; i++) {
        const ef = Math.abs(p[i] - y[i]), sd = p[5 + i], er = dist(rt[i], tt[i]);
        fl[i].push(ef); td[i].push(dist(Array.from(p.subarray(29 + 3 * i, 32 + 3 * i)), tt[i])); tr[i].push(er); ts[i].push(dist(rs[i], tt[i]));
        rigTip[i].push(er); sel.push([sd, ef, er]); fam.flex.push(ef); fam.tip.push(er);
        if (sd < .1) { conf.n++; if (ef < .1) conf.flexOk++; if (er < 15) conf.tipOk++; }
      }
    }
    perRig.push({seed: meta.seed, family: meta.family, tipP90: rigTip.map((a) => pct(a, .9)), pooledTipP90: pct(rigTip.flat(), .9)});
    // held fingertips
    for (let i = 0; i < 5; i++) {
      let k = HZ;
      while (k < T) {
        let e = k + 1; while (e < T && ok[e] && dist(truthTips[e][i], truthTips[k][i]) < 3) e++;
        if (e - k >= .6 * HZ) {
          let others = 0; for (let j = 0; j < 5; j++) if (j !== i) for (let a = k; a < e; a++) others = Math.max(others, dist(truthTips[a][j], truthTips[k][j]));
          if (others >= 15) { let drift = 0; for (let a = k; a < e; a++) drift = Math.max(drift, dist(predTips[a][i], predTips[k][i])); held[i].push(drift); }
        }
        k = Math.max(e, k + 1);
      }
    }
  }
  sel.sort((a, b) => a[0] - b[0]);
  const selective = Object.fromEntries([.25, .5, .8, 1].map((q) => { const part = sel.slice(0, Math.max(1, Math.round(q * sel.length)));
    return [`${q * 100}%`, {flexMedian: pct(part.map((x) => x[1]), .5), flexP90: pct(part.map((x) => x[1]), .9), tipP90: pct(part.map((x) => x[2]), .9), sigmaBelow: +part.at(-1)[0].toFixed(3)}]; }));
  const block = (A) => ({median: pct(A.flat(), .5), p90: pct(A.flat(), .9), mean: mean(A.flat()), perFinger: Object.fromEntries(F.map((n, i) => [n, [pct(A[i], .5), pct(A[i], .9)]]))});
  return {name, data: dir, predictions: predPath, sessions: S, frames, flexion: block(fl), tipDirect: block(td), tipRendered: block(tr), tipRenderedSized: sess[0].size ? block(ts) : null,
    held: {runs: held.flat().length, ...block(held)}, selective,
    confident: {share: +(conf.n / (5 * frames)).toFixed(3), flexWithin0_1: +(conf.flexOk / Math.max(1, conf.n)).toFixed(3), tipWithin15mm: +(conf.tipOk / Math.max(1, conf.n)).toFixed(3)},
    byFamily: Object.fromEntries(Object.entries(byFam).map(([k, v]) => [k, {flexMedian: pct(v.flex, .5), flexP90: pct(v.flex, .9), tipRenderedMean: mean(v.tip), tipRenderedP90: pct(v.tip, .9)}])), perRig};
}

const runs = specs.map((sp) => { const [name, rest] = sp.split('='), [dir, pred] = rest.split(':'); return scoreRun(name, dir, pred); });
// paired comparisons: per-rig rendered-tip p90, b − a, bootstrap over rigs
const paired = [];
for (let a = 0; a < runs.length; a++) for (let b = a + 1; b < runs.length; b++) {
  const A = runs[a].perRig, B = runs[b].perRig; if (A.length !== B.length || A.some((x, i) => x.seed !== B[i].seed)) continue;
  const diffOf = (sel) => A.map((x, i) => sel(B[i]) - sel(x)), r = rng(7);
  const boot = (d) => { const m = []; for (let n = 0; n < 2000; n++) { let s = 0; for (let k = 0; k < d.length; k++) s += d[Math.floor(r() * d.length)]; m.push(s / d.length); } m.sort((x, y) => x - y); return [+(d.reduce((s, v) => s + v, 0) / d.length).toFixed(2), +m[50].toFixed(2), +m[1949].toFixed(2)]; };
  paired.push({a: runs[a].name, b: runs[b].name, meaning: 'mean over rigs of (b − a) per-rig rendered-tip p90, mm, with 95% bootstrap interval; negative favours b',
    pooled: boot(diffOf((x) => x.pooledTipP90)), perFinger: Object.fromEntries(F.map((n, i) => [n, boot(diffOf((x) => x.tipP90[i]))]))});
}
writeFileSync(OUT, JSON.stringify({date: '2026-12-16', runs: runs.map(({perRig, ...r}) => r), perRig: Object.fromEntries(runs.map((r) => [r.name, r.perRig])), paired}, null, 1));
for (const r of runs) console.log(r.name.padEnd(10), 'flex', r.flexion.median, r.flexion.p90, '| tip direct', r.tipDirect.mean, r.tipDirect.p90, '| rendered', r.tipRendered.mean, r.tipRendered.p90,
  r.tipRenderedSized ? `| sized ${r.tipRenderedSized.mean} ${r.tipRenderedSized.p90}` : '', '| held p90', r.held.p90, `(${r.held.runs})`, '| 50% kept flex p90', r.selective['50%'].flexP90, 'tip p90', r.selective['50%'].tipP90, '| σ<.1', r.confident.share, r.confident.flexWithin0_1, r.confident.tipWithin15mm);
for (const p of paired) console.log(`${p.b} − ${p.a}: pooled ${p.pooled.join(' ')} |`, Object.entries(p.perFinger).map(([n, v]) => `${n} ${v[0]} [${v[1]}, ${v[2]}]`).join(' · '));
