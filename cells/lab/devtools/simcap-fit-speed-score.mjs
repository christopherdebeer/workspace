// What ring fit, slow drift along the finger and finger speed cost a learned model (free, CPU; 2026-12-23).
//   MODEL=exported.json node --no-warnings devtools/simcap-fit-speed-score.mjs OUT.json FIRST_SEED END_SEED
// The scene's worn session with one thing changed at a time. Rows: condition, seed, median error, mean absolute error, frames.
import {builtRig, HZ, NIN} from '../client/simcap/built.mjs';
import {singleMotion, fingerFlexion} from '../client/simcap/single.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
import {imuTrack} from '../client/simcap/imu.mjs';
import {rng} from '../client/simcap/model.js';
import {loadSeqModel} from '../client/simcap/seqmodel.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
const m = loadSeqModel(JSON.parse(readFileSync(process.env.MODEL || new URL('../static/simcap/2026-12-23-seqbench-gru-nudge.json', import.meta.url))));
const [,, out, a, b] = process.argv, rows = [], N = 40 * HZ, rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], seat: 'pose', seatMap: SEAT_MAPS});
// clock: how far the ring may be turned (45 in training). slide: scales the fit's position. drift: mm crept by the end. speed: finger speed
const base = {clock: 1, slide: 1, drift: 0, speed: 1}, C = {'as trained': {}, 'turned up to 10°': {clock: 10 / 45}, 'turned exactly 45°': {clock: 'edge'}, 'slid 8 mm': {slide: 'edge'}, 'creeps 4 mm': {drift: 4}, 'fingers 3x faster': {speed: 3}, 'fingers 3x slower': {speed: 1 / 3}};
for (let seed = +a; seed < +b; seed++) for (const [name, o] of Object.entries(C)) {
  const q = {...base, ...o}, s = rig.builtSession(seed); s.coupling = 'natural'; const sg = s.mounts.map((_, i) => ((seed + i) % 2 ? 1 : -1));
  s.mounts = s.mounts.map((x, i) => ({...x, clock: q.clock === 'edge' ? 180 + 45 * sg[i] : 180 + (x.clock - 180) * q.clock, slide: q.slide === 'edge' ? 8 * sg[i] : x.slide}));
  const {att} = singleMotion(s, {seconds: 40, hz: HZ}), P0 = singleMotion(s, {seconds: 40 * q.speed, hz: HZ / q.speed, openHold: q.speed}).poses.slice(0, N), P = rig.stopAtPuck(P0, s), ins = imuTrack(att, HZ, seed * 31 + 5), nr = rng(seed * 104729 + 13), X = [], V = [];
  const step = q.drift ? 50 : N;
  for (let k = 0; k < N; k += step) { const mounts = s.mounts.map((x, i) => ({...x, slide: x.slide + sg[i] * q.drift * k / N})), R = rig.renderBuilt(s, P.slice(k, k + step), {...s.rig, mounts}, att.slice(k, k + step), ins.slice(k, k + step), nr); X.push(...R.X); V.push(...R.valid); }
  const est = m.run(P.map((_, k) => X.slice(k * NIN, (k + 1) * NIN)), {every: 1}), e = [];
  for (let k = HZ; k < N; k++) if (V[k]) fingerFlexion(P[k]).forEach((v, j) => e.push(Math.abs(v - est[k].flexion[j])));
  rows.push([name, seed, e.sort((x, y) => x - y)[e.length >> 1], e.reduce((t, v) => t + v, 0) / e.length, e.length]);
}
writeFileSync(out, JSON.stringify(rows));
