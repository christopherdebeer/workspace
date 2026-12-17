// Score held-vs-slow-move probe pairs (devtools/simcap-layoutbench-gen.mjs SPLIT=probe): does a "finger is still"
// state help control, or does it swallow small real movements?
// node devtools/simcap-probe-score.mjs OUT.json name=PROBE_LAYOUT_DIR:PRED.f32 [name=…]
// PRED.f32 is [S,T,44] (flexion mean 5, σ 5, joints 19 in degrees, tips 15 in mm) for the probe sessions in file order,
// as devtools/simcap-seqbench-train.py writes test predictions (the probe shards are linked in as test-*).
// Per episode (a neighbour bends ≥ 0.4 flexion; the target finger holds in one session and makes a slow 0.08–0.2 change
// in its twin):
//   hold   falseTravelMm  the largest drift of the target's drawn fingertip from its pre-episode position (nominal hand,
//                         as the One sensor view draws it) while the neighbour moves; falseFlex the settled change of
//                         its estimated flexion (end − pre)
//   move   recovered      paired: (estimated change in the move session − in the hold session) / true change, so the
//                         neighbour's shared pull cancels; recoveredTip the same along the true tip displacement
//          onsetLagS      paired: when (move − hold) estimate first passes half the true change, minus when the truth
//                         did (missed if never within 0.8 s of the move's end)
//   quiet  quietTravelMm  noise floor: the same drift measure in the hold session 1.8–3.4 s after the episode, when no
//                         finger moves (a 1.6 s window, shorter than most episode windows)
//   sigma  sigmaAUC       whether the model's own σ ranks badly drifting holds (> 20 mm) above the rest (0.5 = no)
//   detect AUC of |estimated change| move vs hold, and the share of moves above the hold sessions' 95th percentile
// Episodes whose true held fingertip moves more than 3 mm are dropped (the v2 thumb is pushed by a closing index
// finger through its contact model even with its joints held); the count is reported.
// Each split by what the view would show: visible (mean gate presence ≥ 0.625, σ < 0.22) or faded, by each session's
// own σ for the target finger over the episode. Gate: presence = 1 − 0.75·clamp((σ − 0.165)/0.11).
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {handPose} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';

const NOUT = 39, NP = 44, HZ = 25, F = ['thumb', 'index', 'middle', 'ring', 'little'];
const [OUT, ...specs] = process.argv.slice(2);
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const q = (a, p) => { if (!a.length) return null; const s = Float64Array.from(a).sort(); return +s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))].toFixed(3); };
const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
const presence = (sd) => 1 - .75 * Math.min(1, Math.max(0, (sd - .165) / .11));

function load(dir) {
  const metas = readdirSync(dir).filter((f) => /^(probe|test)-\d+\.json$/.test(f)).sort(), Y = [], sess = [];
  for (const m of metas) { const j = JSON.parse(readFileSync(`${dir}/${m}`, 'utf8')); if (j.split !== 'probe') continue;
    Y.push(f32(`${dir}/${m.slice(0, -5)}.Y.f32`)); sess.push(...j.sessions); }
  const o = new Float32Array(Y.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of Y) { o.set(x, p); p += x.length; }
  return {Y: o, sess, T: sess[0].T};
}
const tipOf = (joints, rig, f) => handPose(joints, rig)[f].pts.at(-1).map((v) => v * 1000);
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(...a);
function meanTip(rows, rig, f) { const t = rows.map((j) => tipOf(j, rig, f)); return [0, 1, 2].map((i) => avg(t.map((x) => x[i]))); }

function scoreRun(name, dir, predPath) {
  const {Y, sess, T} = load(dir), P = f32(predPath), S = sess.length;
  if (P.length !== S * T * NP) throw Error(`${name}: predictions ${P.length} ≠ ${S}×${T}×${NP}`);
  const pr = (s, k, c) => P[(s * T + k) * NP + c], joints = (s, k) => Array.from({length: 19}, (_, i) => pr(s, k, 10 + i));
  const truthJ = (s, k) => Array.from({length: 19}, (_, i) => Y[(s * T + k) * NOUT + 5 + i]);
  const eps = []; let dropped = 0;
  for (let s = 0; s + 1 < S; s += 2) {
    const H = s, M = s + 1, meta = sess[H]; if (sess[M].seed !== meta.seed || sess[H].family !== 'probe-hold') throw Error('pairs out of order');
    const base = singleSession(meta.seed, {side: 'dorsal'}), rig = {...base.rig, mounts: base.mounts};
    for (const e of meta.episodes) {
      const f = e.target, tOn = Math.min(e.nbOn, e.moveOn), end = e.moveOn + e.moveDur;
      const K = (t) => Math.max(0, Math.min(T - 1, Math.round(t * HZ))), range = (a, b) => { const r = []; for (let k = K(a); k < K(b); k++) r.push(k); return r; };
      const pre = range(tOn - .5, tOn), win = range(tOn, end + .8), fin = range(end + .3, end + .8);
      const one = (ss) => {
        const flexPre = avg(pre.map((k) => pr(ss, k, f))), flexEnd = avg(fin.map((k) => pr(ss, k, f)));
        const tipPre = meanTip(pre.map((k) => joints(ss, k)), rig, f), tipEnd = meanTip(fin.map((k) => joints(ss, k)), rig, f);
        const drift = Math.max(...win.map((k) => len(sub3(tipOf(joints(ss, k), rig, f), tipPre))));
        const sd = avg(win.map((k) => pr(ss, k, 5 + f)));
        return {flexPre, change: flexEnd - flexPre, tipChange: sub3(tipEnd, tipPre), drift, sd, visible: presence(sd) >= .625};
      };
      const h = one(H), m = one(M);
      const qPre = range(end + 1.3, end + 1.8), qWin = range(end + 1.8, end + 3.4), qTip = meanTip(qPre.map((k) => joints(H, k)), rig, f);
      const quiet = Math.max(...qWin.map((k) => len(sub3(tipOf(joints(H, k), rig, f), qTip))));
      const trueTip = sub3(meanTip(fin.map((k) => truthJ(M, k)), rig, f), meanTip(pre.map((k) => truthJ(M, k)), rig, f));
      const trueHoldTravel = Math.max(...win.map((k) => len(sub3(tipOf(truthJ(H, k), rig, f), tipOf(truthJ(H, pre[0]), rig, f)))));
      const u = trueTip.map((v) => v / Math.max(1e-6, len(trueTip))), dTip = sub3(m.tipChange, h.tipChange);
      const t50 = e.moveOn + e.moveDur / 2, sign = Math.sign(e.delta); let lag = null;
      for (let k = K(e.moveOn - .3); k < K(end + .8); k++) if (sign * ((pr(M, k, f) - m.flexPre) - (pr(H, k, f) - h.flexPre)) >= .5 * Math.abs(e.delta)) { lag = k / HZ - t50; break; }
      if (trueHoldTravel > 3) { dropped++; continue; }
      eps.push({finger: f, quiet, delta: e.delta, trueTipMm: len(trueTip), trueHoldTravel, hold: h, move: m,
        recovered: (m.change - h.change) / e.delta, recoveredTip: (dTip[0] * u[0] + dTip[1] * u[1] + dTip[2] * u[2]) / Math.max(1e-6, len(trueTip)),
        selfRecovered: m.change / e.delta, lag});
    }
  }
  const thr = q(eps.map((e) => Math.abs(e.hold.change)), .95);
  const auc = (E) => { let w = 0, n = 0; for (const a of E) for (const b of E) { const x = Math.abs(a.move.change), y = Math.abs(b.hold.change); w += x > y ? 1 : x === y ? .5 : 0; n++; } return n ? +(w / n).toFixed(3) : null; };
  const summ = (E, which) => {
    const H = E.filter((e) => which === 'all' || e.hold.visible === (which === 'visible')), M = E.filter((e) => which === 'all' || e.move.visible === (which === 'visible'));
    return {holdEpisodes: H.length, falseTravelMm: {median: q(H.map((e) => e.hold.drift), .5), p90: q(H.map((e) => e.hold.drift), .9)},
      falseFlex: {median: q(H.map((e) => Math.abs(e.hold.change)), .5), p90: q(H.map((e) => Math.abs(e.hold.change)), .9)},
      moveEpisodes: M.length, recovered: {median: q(M.map((e) => e.recovered), .5), p25: q(M.map((e) => e.recovered), .25), p75: q(M.map((e) => e.recovered), .75)},
      recoveredTip: {median: q(M.map((e) => e.recoveredTip), .5)}, selfRecovered: {median: q(M.map((e) => e.selfRecovered), .5)},
      onsetLagS: {median: q(M.filter((e) => e.lag !== null).map((e) => e.lag), .5), p90: q(M.filter((e) => e.lag !== null).map((e) => e.lag), .9)},
      missed: M.length ? +(M.filter((e) => e.lag === null).length / M.length).toFixed(3) : null,
      detected95: M.length ? +(M.filter((e) => Math.abs(e.move.change) > thr).length / M.length).toFixed(3) : null};
  };
  const bad = eps.filter((e) => e.hold.drift > 20), ok = eps.filter((e) => e.hold.drift <= 20);
  let sw = 0; for (const a of bad) for (const b of ok) sw += a.hold.sd > b.hold.sd ? 1 : a.hold.sd === b.hold.sd ? .5 : 0;
  const out = {name, episodes: eps.length, dropped, quietTravelMm: {median: q(eps.map((e) => e.quiet), .5), p90: q(eps.map((e) => e.quiet), .9)},
    sigmaAUC: bad.length && ok.length ? +(sw / bad.length / ok.length).toFixed(3) : null, badHoldShare: +(bad.length / eps.length).toFixed(3), truth: {holdTravelMaxMm: +Math.max(...eps.map((e) => e.trueHoldTravel)).toFixed(3), moveTipMm: {median: q(eps.map((e) => e.trueTipMm), .5)}},
    holdThreshold95: thr, auc: auc(eps), all: summ(eps, 'all'), visible: summ(eps, 'visible'), faded: summ(eps, 'faded'),
    visibleShare: {hold: +(eps.filter((e) => e.hold.visible).length / eps.length).toFixed(3), move: +(eps.filter((e) => e.move.visible).length / eps.length).toFixed(3)},
    perFinger: Object.fromEntries(F.map((n, f) => { const E = eps.filter((e) => e.finger === f); return [n, {n: E.length, auc: auc(E), ...(E.length ? summ(E, 'all') : {})}]; }))};
  return out;
}

const runs = specs.map((sp) => { const [name, rest] = sp.split('='), [dir, pred] = rest.split(':'); return scoreRun(name, dir, pred); });
writeFileSync(OUT, JSON.stringify({date: '2026-12-17', runs}, null, 1));
for (const r of runs) { const a = r.all, v = r.visible, f = r.faded;
  console.log(r.name.padEnd(14), 'eps', r.episodes, 'dropped', r.dropped, '| hold travel', a.falseTravelMm.median, a.falseTravelMm.p90, '| recovered', a.recovered.median, '| lag', a.onsetLagS.median, 'missed', a.missed,
    '| quiet', r.quietTravelMm.median, r.quietTravelMm.p90, 'σAUC', r.sigmaAUC, '| AUC', r.auc, 'det95', a.detected95, '| vis', r.visibleShare.hold, 'vis travel', v.falseTravelMm.median, v.falseTravelMm.p90, 'rec', v.recovered.median, '| faded travel', f.falseTravelMm.median, 'rec', f.recovered.median); }
