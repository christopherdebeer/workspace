// What a model that is told the exact set-up is told: 57 numbers a session, scaled to about one (2026-12-24, bet 13; a measurement,
// not a product: no wearer knows these). Ring fit and creep, where the sensor sits and how it is turned, its offsets and calibration
// error, Earth's field at the place, metal on the body, whether the puck is upside down, how far the fingers nudge it.
// Not told: the hand's heading and tilt from moment to moment, gait, gains, noise.
//   echo '{"options": {...}, "seeds": [...]}' | node simcap-setup-vector.mjs      -> little-endian float32 [seeds, 57] on stdout
import {builtRig} from '../client/simcap/built.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
import {earthFrom} from '../client/simcap/imu.mjs';
import {rng} from '../client/simcap/model.js';
import {readFileSync, writeSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export const SIZE = 57;
const LEVEL = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export function setupVector(s) {
  const b = s.built, u = b.setup, earth = u.earth ?? earthFrom(LEVEL), site = b.centre ?? b.sites[0], fix = b.fix ?? LEVEL, m = u.metal ?? {fixed: [0, 0, 0], wander: 0};
  const v = [...s.mounts.flatMap((q) => [(q.clock - 180) / 15, q.tilt / 15, q.slide / 8, (q.radius - 9) / 2]), ...(s.creep ?? [0, 0, 0, 0, 0]).map((c) => c / 2),
    site[0] / .01, (site[1] - .045) / .01, (site[2] - .03) / .01, ...b.D.flat(), ...s.sensors[0].offset.map((x) => x / 60), Math.hypot(earth[0], earth[1]) / 50, earth[2] / 50,
    ...m.fixed.map((x) => x / 25), m.wander / 10, u.flip ? 1 : 0, ...fix.flatMap((r, i) => r.map((x, j) => (x - (i === j)) / .1)), .5 + rng(s.seed * 141650963 + 11)()];   // the last as in built.mjs's seatPath
  if (v.length !== SIZE || v.some((x) => !Number.isFinite(x))) throw Error(`set-up vector: ${v.length} numbers`);
  return v;
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {options: o, seeds} = JSON.parse(readFileSync(0, 'utf8')), rig = builtRig({...o, seatMap: SEAT_MAPS}), out = new Float32Array(seeds.length * SIZE);
  seeds.forEach((q, i) => out.set(setupVector(rig.builtSession(q)), i * SIZE));
  const buf = Buffer.from(out.buffer); let at = 0; while (at < buf.length) at += writeSync(1, buf, at);
}
