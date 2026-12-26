// The sealed test (2026-12-25): hands no design or model choice has been made on, for one look at the end. The 19 named poses have steered
// too many choices to count as unseen; they stay as the everyday benchmark.
//   node --no-warnings devtools/simcap-sealed.mjs            what is in it, and that the simulator can make each hand (no estimate is made)
// To score a model on it: OPEN="why" … devtools/simcap-whole-hand.mjs OUT.json sealed FIRST END. That adds a line to
// devtools/data/simcap-sealed-log.json, which is committed: after the first look the set is no longer unseen, and a note must say how often it was opened.
// Hands: (1) the BSL handshapes written on 13 December for another study, less those close to a named pose; (2) twelve hands with each finger's
// bend drawn by itself from four levels, by a fixed rule and seed. Close: no finger's flexion differs by .3 or more. Sessions: seeds from 7000,
// each with a hand size of its own and proportions of its own (built.mjs, hand 'own'; size only until 26 December, before it was ever opened).
import {GESTURES} from '../client/simcap/gestures.mjs';
import {HANDSHAPES, handshapePose} from './simcap-bsl.mjs';
import {fingerFlexion} from '../client/simcap/single.mjs';
import {rng} from '../client/simcap/model.js';
import {limitPose} from '../client/simcap/pose.mjs';
import {readFileSync, writeFileSync, existsSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export const FIRST_SEED = 7000;
const LOG = new URL('./data/simcap-sealed-log.json', import.meta.url), gap = (a, b) => Math.max(...fingerFlexion(a).map((v, i) => Math.abs(v - fingerFlexion(b)[i])));
export const SEALED = (() => {
  const near = GESTURES.map((g) => g[2]), out = [], add = (key, p) => { if ([...near, ...out.map((o) => o[2])].every((q) => gap(p, q) >= .3)) out.push([key, key, p]); };
  for (const [k, h] of Object.entries(HANDSHAPES)) add('bsl-' + k.toLowerCase(), limitPose(handshapePose(h)));
  const r = rng(20261225), n = out.length;
  for (let t = 0; out.length < n + 12 && t < 10000; t++) {
    const lv = () => [0, .33, .67, 1][Math.floor(4 * r())], f = [lv(), lv(), lv(), lv()], s = 2 * r() - 1, T = [[4, 4, 6], [20, 18, 16], [45, 45, 40], [17, 75, 60]][Math.floor(4 * r())];
    add('mixed-' + (out.length - n + 1), limitPose([...T, ...f.flatMap((v, k) => { const pip = 4 + 92 * v; return [2 + 80 * v, pip, .64 * pip, (1 - .8 * v) * s * [-9, -3, 5, 12][k]]; })]));
  }
  return out;
})();
export function openSeal(what) {
  if (!process.env.OPEN) { console.error('The sealed test stays shut. To open it: OPEN="why" (it is logged).'); process.exit(3); }
  const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG)) : []; log.push({when: new Date().toISOString(), why: process.env.OPEN, what}); writeFileSync(LOG, JSON.stringify(log, null, 1) + '\n');
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {builtRig} = await import('../client/simcap/built.mjs'), rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn', hand: 'own'});
  const cut = SEALED.map(() => []); for (let seed = FIRST_SEED; seed < FIRST_SEED + 12; seed++) { const P = rig.stopAtPuck(SEALED.map((g) => g[2]), rig.builtSession(seed)); P.forEach((p, i) => cut[i].push(gap(p, SEALED[i][2]))); }
  SEALED.forEach(([k,, p], i) => console.log(k.padEnd(16), fingerFlexion(p).map((v) => v.toFixed(2)).join(' '), ' stopped short by the puck, median', cut[i].sort((a, b) => a - b)[6].toFixed(2)));
  const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG)) : []; console.log(SEALED.length, 'hands; opened on', new Set(log.map((l) => l.why)).size, 'occasion(s),', log.length, 'models scored');
}
