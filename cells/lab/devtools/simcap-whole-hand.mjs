// The whole hand, not one finger at a time: what a trained model gets right all at once (2026-12-25).
//   MODEL=exported.json node --no-warnings devtools/simcap-whole-hand.mjs OUT.json named|random|sealed FIRST_SEED END_SEED      (about 5–8 s a seed)
//   HAND=1 the usual hand (default) | any (a size each session) | own (proportions too) | .88 | 1.12,1.06 (palm, fingers). PLACE=strap: the puck at that fixed place (PLACES in built.mjs),
//   or varied, PLACE=strap:mm=8,turn=45 (± mm and ±°; x, y, chip, tilt and lift too). BLANK=field|motion: those inputs set to nothing, to see what a model lives on.
//   sealed: seeds from 7000, hand own (any, until 2026-12-26; never opened before that), and it asks for OPEN="why" (simcap-sealed.mjs)
// One row per scored frame, every 4th of 25 a second, rings as worn, fingers nudge the puck: [pose, seed, palm size, true flexion ×5, estimated ×5, stated sd ×5,
// flexion of the drawn hand ×5, drawn fingertips' error in mm ×5, error of the tips the network gives directly ×5, mean joint error in degrees,
// true distances thumb tip to index … little tip in mm ×4, the same in the drawn hand ×4]. `node … score FILES…` prints the summary.
import {tour} from '../client/simcap/gestures.mjs';
import {builtRig, wornSession, PLACES} from '../client/simcap/built.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {handPose} from '../client/simcap/pose.mjs';
import {loadSeqModel} from '../client/simcap/seqmodel.mjs';
import {setupVector} from './simcap-setup-vector.mjs';
import {rng} from '../client/simcap/model.js';
import {readFileSync, writeFileSync} from 'node:fs';
const med = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; }, mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
/** the scores, from rows */
export function score(rows) {
  const F = [0, 1, 2, 3, 4], e = rows.map((r) => F.map((i) => Math.abs(r[3 + i] - r[8 + i]))), w = e.map((v) => Math.max(...v)), sd = rows.map((r) => r.slice(13, 18)), ok = w.map((v) => v < .2);
  const big = sd.map((v) => Math.max(...v)), cut = [...big].sort((a, b) => a - b)[big.length >> 2];                                   // the quarter of readings it is surest of
  const t = rows.flatMap((r) => F.slice(0, 4).map((i) => [r[34 + i] < 20, r[38 + i] < 20]));                                            // a touch: tips' bones within 20 mm
  return {n: rows.length, any: med(e.flat()), worst: med(w), all5: mean(ok.map(Number)), all5loose: mean(w.map((v) => +(v < .3))), fingers: F.map((i) => med(e.map((v) => v[i]))), drawnWorst: med(rows.map((r) => Math.max(...F.map((i) => Math.abs(r[3 + i] - r[18 + i]))))),
    tips: F.map((i) => med(rows.map((r) => r[23 + i]))), tipAny: med(rows.flatMap((r) => r.slice(23, 28))), tipWorst: med(rows.map((r) => Math.max(...r.slice(23, 28)))), tipDirect: med(rows.flatMap((r) => r.slice(28, 33))), joint: med(rows.map((r) => r[33])),
    touchSeen: t.filter((v) => v[0] && v[1]).length / t.filter((v) => v[0]).length, touchTrue: t.filter((v) => v[0] && v[1]).length / t.filter((v) => v[1]).length,
    surest: mean(ok.filter((_, i) => big[i] <= cut).map(Number)), leastSure: mean(ok.filter((_, i) => big[i] >= [...big].sort((a, b) => a - b)[Math.floor(big.length * .75)]).map(Number)), pointsAtWorst: mean(e.map((v, i) => +(v.indexOf(w[i]) === sd[i].indexOf(big[i])))),
    in95: mean(e.flatMap((v, i) => v.map((x, j) => +(x < 1.96 * sd[i][j]))))};
}
const [,, out, set, a, b] = process.argv;
if (out === 'score') { const r = score(process.argv.slice(3).flatMap((f) => JSON.parse(readFileSync(f)))); console.log(JSON.stringify(r, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v)); }
else if (out) {
  const m = loadSeqModel(JSON.parse(readFileSync(process.env.MODEL || new URL('../static/simcap/2026-12-24-seqbench-gru-long.json', import.meta.url)))), rows = [], H = process.env.HAND || '1', [at, more] = (process.env.PLACE || '').split(':'), place = more ? 'varied' : at, blank = process.env.BLANK || '';
  if (more) { if (!PLACES[at]) throw Error('no such place: ' + at); PLACES.varied = {...PLACES[at], ...Object.fromEntries(more.split(',').map((v) => v.split('=')).map(([k, v]) => [k, +v]))}; }
  if (set === 'sealed') { const {openSeal, FIRST_SEED} = await import('./simcap-sealed.mjs'); if (+a < FIRST_SEED) throw Error(`sealed seeds start at ${FIRST_SEED}`); openSeal(`${process.env.MODEL} seeds ${a}–${b}`); }
  const hand = set === 'sealed' || H === 'own' ? 'own' : H === 'any' ? 'any' : H === '1' ? null : (([p, f = p]) => ({palm: p, fingers: f}))(H.split(',').map(Number));
  for (let seed = +a; seed < +b; seed++) {
    let T = null; if (set === 'named') T = tour(seed); if (set === 'sealed') { const {SEALED} = await import('./simcap-sealed.mjs'), r = rng(seed * 6700417 + 5); T = [...SEALED]; for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; } }
    const {s, fr} = wornSession(seed, {script: T && T.map((g) => g[2]), fit: 'worn', hand, place, seconds: T ? 2 * T.length + 2 : 40}), c = {...s.rig, mounts: s.mounts};
    const told = m.nin > 10 ? setupVector(builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn', hand, place}).builtSession(seed)) : [], est = m.run(fr.map((f) => [...(blank === 'field' ? [0, 0, 0] : f.reading), ...(blank === 'motion' ? [0, 0, 0, ...fr[0].accel] : [...f.gyro, ...f.accel]), +f.rail, ...told]), {every: 2});
    const tips = (p) => handPose(p, c).map((f) => f.pts.at(-1).map((v) => v * 1000)), d = (p, q) => Math.hypot(...p.map((v, i) => v - q[i]));
    for (let k = 52; k < fr.length; k += 8) {
      const f = fr[k], u = k / 50 - 1, n = Math.floor(u / 2); if (!f.clearance || (T && (u % 2 < .9 || n >= T.length))) continue;
      const e = est[k], t = tips(f.pose), q = tips(e.joints), x = t.map((_, i) => e.tipsMm.slice(3 * i, 3 * i + 3)), r = (v) => +v.toFixed(3);
      rows.push([T ? T[n][0] : '', seed, s.rig.hand?.palm ?? 1, ...f.fingers.map(r), ...e.flexion.map(r), ...e.sd.map(r), ...fingerFlexion(e.joints).map(r), ...t.map((v, i) => +d(v, q[i]).toFixed(1)), ...t.map((v, i) => +d(v, x[i]).toFixed(1)),
        +mean(f.pose.map((v, i) => Math.abs(v - e.joints[i]))).toFixed(2), ...[1, 2, 3, 4].map((i) => +d(t[0], t[i]).toFixed(1)), ...[1, 2, 3, 4].map((i) => +d(q[0], q[i]).toFixed(1))]);
    }
  }
  writeFileSync(out, JSON.stringify(rows));
}
