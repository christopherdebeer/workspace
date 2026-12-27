// One set of test sessions for every model there has been, so that their scores can be compared (2026-12-26; read by simcap-history-score.py).
//   [HAND=1|own] [PLACE=strap] node --no-warnings devtools/simcap-history-data.mjs OUT_STEM named|random|hard|sealed FIRST_SEED END_SEED      (sealed: the second set, seeds from 7100)
// MOVE=.1 … 1.3: seconds the hand takes to reach each named or hard hand, of the 2 it gets (.7); FROM: scored from this many seconds in (.9). LOOSE=.33 or 0: the rings a third as loose as worn, or not at all, for a
// model that was trained on them as worn. With either, the session is put together here, the same way as wornSession does it.
// The sessions of simcap-whole-hand.mjs: rings as worn, fingers nudge the puck, no metal nearby, not walking. `hard`: the 22 hands of the sealed test (open since
// 26 December; own proportions, seeds from 7000; each use is added to its log). Writes STEM.json (per session: seed, which hand is asked for at each scored frame)
// and STEM.X.f32 [session, step, 10], STEM.Y.f32 [.., 5], STEM.C.f32 [session, 57: the exact set-up, for a model that is told it], STEM.score.u8 [.., step]: 25 steps a second.
import {tour} from '../client/simcap/gestures.mjs';
import {builtRig, wornSession} from '../client/simcap/built.mjs';
import {setupVector} from './simcap-setup-vector.mjs';
import {rng} from '../client/simcap/model.js';
import {singleMotion, fingerFlexion} from '../client/simcap/single.mjs';
import {imuTrack} from '../client/simcap/imu.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
import {writeFileSync} from 'node:fs';
const [,, stem, set, a, b] = process.argv, H = process.env.HAND || '1', sealed = set === 'sealed', hard = set === 'hard' || sealed, hand = hard || H === 'own' ? 'own' : null, place = process.env.PLACE || '';
const S = await import('./simcap-sealed.mjs'), {openSeal} = S, SEALED = sealed ? S.SEALED_2 : S.SEALED, FIRST_SEED = sealed ? S.FIRST_SEED_2 : S.FIRST_SEED;
if (sealed && !process.env.OPEN) { console.error('The second sealed set stays shut until the next model is chosen: OPEN="why"'); process.exit(3); }
if (hard) { if (+a < FIRST_SEED) throw Error(`seeds from ${FIRST_SEED}`); if (+a === FIRST_SEED) openSeal(process.env.MOVE || process.env.LOOSE ? 'other movement times or ring play' : process.env.WHAT || 'every model so far, for the history plot', sealed ? 2 : 1); }
const MOVE = +(process.env.MOVE || .7), LOOSE = +(process.env.LOOSE || 1), ease = (t) => t * t * t * (10 - 15 * t + 6 * t * t);
function varied(seed, script, seconds) {
  const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn', hand, place, seat: 'pose', seatMap: SEAT_MAPS}), s = rig.builtSession(seed); s.coupling = 'natural'; s.script = script;
  const f = s.rig.hand?.fingers ?? 1; s.mounts = s.mounts.map((m) => ({...m, clock: 180 + LOOSE * (m.clock - 180), tilt: LOOSE * m.tilt, slide: LOOSE * m.slide, radius: 9 * f + LOOSE * (m.radius - 9 * f)})); if (s.creep) s.creep = s.creep.map((v) => LOOSE * v);
  const {att, poses} = singleMotion(s, {seconds, hz: 25}), at = (j) => j < 0 ? poses[0] : script[j % script.length], P0 = !script ? poses : poses.map((p, k) => { const u = k / 25 - 1, n = Math.floor(u / 2); return u < 0 ? p : at(n - 1).map((v, i) => v + (at(n)[i] - v) * ease(Math.min(1, (u - 2 * n) / MOVE))); });
  const P = rig.stopAtPuck(P0, s), ins = imuTrack(att, 25, s.seed * 31 + 5), c = {...s.rig, mounts: s.mounts}, {X, valid} = rig.renderBuilt(s, P, c, att, ins, rng(s.seed * 104729 + 13));
  return {fr: P.flatMap((p, k) => { const x = Array.from(X.subarray(k * 10, k * 10 + 10)), f = {fingers: fingerFlexion(p), reading: x.slice(0, 3), gyro: x.slice(3, 6), accel: x.slice(6, 9), rail: !!x[9], clearance: valid[k] ? 1 : 0}; return [f, f]; })};
}
const X = [], Y = [], C = [], V = [], ses = [];
for (let seed = +a; seed < +b; seed++) {
  let T = set === 'named' ? tour(seed) : null;
  if (hard) { const r = rng(seed * 6700417 + 5); T = [...SEALED]; for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; } }
  const poses = T && T.map((g) => g[2]), seconds = T ? 2 * T.length + 2 : 40, {fr} = process.env.MOVE || process.env.LOOSE ? varied(seed, poses, seconds) : wornSession(seed, {script: poses, fit: 'worn', hand, place, seconds}), at = [];
  for (let k = 0; k < fr.length; k += 2) {                                              // (two frames a step)
    const f = fr[k], u = k / 50 - 1, n = Math.floor(u / 2), ok = k >= 52 && (k - 52) % 8 === 0 && f.clearance && !(T && (u % 2 < Math.max(+(process.env.FROM || .9), MOVE + .2) || n >= T.length));
    X.push(...f.reading, ...f.gyro, ...f.accel, +f.rail); Y.push(...f.fingers); V.push(ok ? 1 : 0); if (ok) at.push(T ? T[n][0] : '');
  }
  C.push(...setupVector(builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn', hand, place}).builtSession(seed))); ses.push({seed, at});
}
const w = (e, v) => writeFileSync(`${stem}.${e}`, new Uint8Array(v.buffer)); w('X.f32', Float32Array.from(X)); w('Y.f32', Float32Array.from(Y)); w('C.f32', Float32Array.from(C)); w('score.u8', Uint8Array.from(V));
writeFileSync(`${stem}.json`, JSON.stringify({set, hand: hand || 'usual', place: place || 'anywhere', sessions: ses}));
