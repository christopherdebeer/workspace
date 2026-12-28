// SIMCAP on the built device's geometry (2026-12-22 critique note): rigs shared by deployed.mjs and static-gen.mjs.
// Puck positions are the 19 December real-setup sweep's (estimated from photos, not measured).
import {readFileSync} from 'node:fs';
import {synergy, handPose} from '../../client/simcap/pose.mjs';
import {singleSession} from '../../client/simcap/single.mjs';

export const bank = JSON.parse(readFileSync(new URL('../data/hand-prior-kinmus.json', import.meta.url), 'utf8')).poses;   // KIN-MUS subjects 1–16
export const GEO = {
  dorsal: {side: 'dorsal', site: [0, .033, .010]},                    // what the live models were trained on
  palmar: {side: 'palmar', site: [0, .033, .010]},                    // only the ring side changed
  built: {side: 'palmar', site: [0, .043, .025], thumbSeg: 1},        // palm-side rings, thumb's on its tip bone, raised puck
  builtUlnar: {side: 'palmar', site: [.008, .043, .025], thumbSeg: 1},
  builtRadial: {side: 'palmar', site: [-.008, .043, .025], thumbSeg: 1},
};
/** a random rig on a geometry. flip −1 reverses every ring: which face the simulator's + means on real rings is not known */
export function rig(seed, g, polarity, flip = 1) {
  const s = singleSession(seed, {side: g.side, coupling: 'real', polarity});
  const mounts = s.mounts.map((m, i) => ({...m, sign: m.sign * flip, ...(i === 0 && g.thumbSeg != null ? {segment: g.thumbSeg} : {})}));
  return {s, c: {...s.rig, mounts}};
}
const open = synergy([0, 0, 0, 0, 0]);
/** the achieved pose: a finger whose magnet would come within 12 mm of the sensor is relaxed until it does not (the
 *  stopping rule of simcap-real/depth.mjs, not a contact model). Labels are read from this pose. */
export function stopped(pose, site, c) {
  const p = pose.slice();
  for (let k = 0; k < 20; k++) {
    let hit = false;
    handPose(p, c).forEach((f, i) => {
      if (Math.hypot(...f.marker.centre.map((v, j) => v - site[j])) >= .012) return;
      hit = true; const a = i ? 3 + 4 * (i - 1) : 0;
      for (let j = a; j < a + 3; j++) p[j] = open[j] + (p[j] - open[j]) * .93;
    });
    if (!hit) break;
  }
  return p;
}
