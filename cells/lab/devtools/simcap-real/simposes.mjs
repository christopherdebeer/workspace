// the simulator's magnet-only field at the palm sensor for the wizard's static poses, across rigs
import {writeFileSync} from 'node:fs';
import {synergy, fieldAt, LAYOUTS, clearance} from '../../client/simcap/pose.mjs';
import {session, rigOf, nominalRig} from '../../client/simcap/trajectory.mjs';
const POSES = {reference:[0,0,0,0,0], all_extended:[0,0,0,0,0], all_flexed:[1,1,1,1,1], thumb_flex:[1,0,0,0,0], index_flex:[0,1,0,0,0], middle_flex:[0,0,1,0,0],
  ring_flex:[0,0,0,1,0], pinky_flex:[0,0,0,0,1], thumb_index:[1,1,0,0,0], ring_pinky:[0,0,0,1,1], middle_ring_pinky:[0,0,1,1,1]};
const POL = process.argv[4] || 'current';
const out = {}, N = +(process.argv[3] || 300);
for (const side of ['dorsal', 'palmar']) for (const segment of [1, 2]) {
  const key = `${side}-${segment === 1 ? 'middle' : 'distal'}`, rows = [];
  for (let k = 0; k <= N; k++) {
    const s = session(5000 + k, {layout: 'A', side, polarity: POL});
    const c0 = k === 0 ? nominalRig(s) : rigOf(s, true), c = {...c0, mounts: c0.mounts.map(m => ({...m, segment}))};
    const row = {};
    for (const [p, q] of Object.entries(POSES)) { const pose = synergy(q); row[p] = {B: fieldAt(pose, LAYOUTS.A, c).magnets[0], clear: clearance(pose, LAYOUTS.A, c)}; }
    rows.push(row);
  }
  out[key] = rows;
}
writeFileSync(process.argv[2], JSON.stringify(out));
