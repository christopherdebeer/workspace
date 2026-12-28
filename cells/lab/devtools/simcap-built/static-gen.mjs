// One reading → five flexions, for retraining a small estimator per geometry and polarity (static-train.py).
// Earth's field is left out (perfect heading) and every rig is new: 1 500 rigs × 40 poses, the last 300 rigs for test,
// on poses not used in training. node static-gen.mjs DIR <geometry> [turn=0]    turn: ring rotation, ± degrees, redrawn per reading
import {writeFileSync} from 'node:fs';
import {fieldAt} from '../../client/simcap/pose.mjs';
import {fingerFlexion} from '../../client/simcap/single.mjs';
import {rng} from '../../client/simcap/model.js';
import {measure} from '../../client/simcap/physics.mjs';
import {bank, GEO, rig, stopped} from './rigs.mjs';
const [DIR, geometry, TURN = '0'] = process.argv.slice(2), g = GEO[geometry], turn = +TURN, RIGS = 1500, PER = 40;
for (const polarity of ['aligned', 'current']) {
  const X = [], Y = [], T = [];
  for (let i = 0; i < RIGS; i++) {
    const {s, c} = rig(880000 + i, g, polarity), r = rng(i * 31 + 7), nr = rng(i + 99), test = i >= RIGS * .8;
    for (let k = 0; k < PER; k++) {
      let b; do b = Math.floor(r() * bank.length); while ((b % 5 === 0) !== test);
      const c2 = turn ? {...c, mounts: c.mounts.map((m) => ({...m, clock: m.clock + 2 * turn * (r() - .5)}))} : c, p = stopped(bank[b], g.site, c2);
      const f = fieldAt(p, [g.site], c2, [0, 0, 0]).magnets[0].map((v, j) => v * s.sensors[0].gain[j] + s.sensors[0].offset[j]);
      X.push(...measure([f], s.rig.noise, nr)[0].uT); Y.push(...fingerFlexion(p)); T.push(test ? 1 : 0);
    }
  }
  writeFileSync(`${DIR}/${geometry}-${turn}-${polarity}.json`, JSON.stringify({geometry, turn, polarity, X, Y, T}));
}
