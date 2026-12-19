// palmar rings on the middle bone; how the single-finger field change grows as the sensor sits further out from the palm
// (the puck's thickness), and how close the flexed magnet comes. Nominal rig, + + − + −.
import {synergy, fieldAt, clearance} from '../../client/simcap/pose.mjs';
import {session, nominalRig} from '../../client/simcap/trajectory.mjs';
const s = session(5000, {layout: 'A', side: 'palmar', polarity: 'current'}), c = nominalRig(s);
const names = ['thumb', 'index', 'middle', 'ring', 'little'], norm = (v) => Math.hypot(...v);
for (const [x, y, z] of [[0,43,25],[8,43,25],[-8,43,25],[8,48,25],[8,43,30]]) {
  const site = [[x / 1000, y / 1000, z / 1000]], open = fieldAt(synergy([0, 0, 0, 0, 0]), site, c).magnets[0];
  const row = names.map((_, i) => {
    let best = null;
    for (let q = .1; q <= 1.0001; q += .05) {          // flex until the magnet would come within 12 mm of the sensor (finger stopped by the puck)
      const qq = [0, 0, 0, 0, 0]; qq[i] = q; const p = synergy(qq), cl = clearance(p, site, c) * 1000;
      if (cl < 12) break;
      best = {q, d: norm(fieldAt(p, site, c).magnets[0].map((v, k) => v - open[k])), cl};
    }
    return best ? `${names[i]} ${best.d.toFixed(0)}µT@q${best.q.toFixed(2)},${best.cl.toFixed(0)}mm` : `${names[i]} blocked`;
  });
  console.log(`sensor x ${x} y ${y} z ${z} mm:`, row.join(' | '));
}
