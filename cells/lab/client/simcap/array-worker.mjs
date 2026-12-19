// SIMCAP array (six palm sensors, every joint), off the page's thread. The session and the calibration routine take
// seconds; the per-frame solve takes about a sixth of a second, so the solved frames are streamed as they land and
// the page plays behind them. The page loads the lab's own bundle as a worker with `?worker=simcap-array`
// (client/main.ts). `steps` is the same work as a generator, for a page with no worker.
import {session, frames, rigOf, nominalRig, calibrationFrames} from './trajectory.mjs';
import {SETS, solve, calibrateRobust, calibrationPoses} from './estimate.mjs';

export const HZ = 25, SECONDS = 40, SET = 'F14', BATCH = 4;
const names = SETS[SET].names;

/** the rig and the correction the solver reads with, for a calibration choice. `learnt` is calibrateRobust's answer. */
function readingRig(s, cal, learnt) {
  if (learnt) return {c: {...nominalRig(s), mounts: learnt.mounts}, correct: (f) => f.reading.flat().map((x, k) => (x - learnt.offset[k]) / learnt.gain[k])};
  const c = rigOf(s, cal === 'exact');
  return {c, correct: (f) => f.reading.flatMap((v, k) => v.map((x, j) => cal === 'none' ? x : (x - s.sensors[k].offset[j]) / s.sensors[k].gain[j]))};
}

/** the session, then (unless `truthOnly`) the calibration and the solve of every frame, as messages:
 *  'frames' {s, fr} · 'calibrating' {} · 'tracking' {calibration, rig} · 'solved' {from, theta, rms} (a batch) · 'done' {} */
export function* steps({seed, layout, side, cal, truthOnly = false}) {
  const s = session(seed, {layout, side}), fr = frames(s, {seconds: SECONDS, hz: HZ});
  yield {stage: 'frames', s, fr};
  if (truthOnly) { yield {stage: 'done'}; return; }
  let learnt = null, calibration = null;
  if (cal === 'routine' || cal === 'routine4') {
    yield {stage: 'calibrating', turns: cal === 'routine4' ? 4 : 1};
    const t0 = performance.now();
    learnt = calibrateRobust(calibrationFrames(s, calibrationPoses(), {turns: cal === 'routine4' ? 4 : 1}), s.sites, nominalRig(s), {seed: s.seed});
    calibration = {seconds: (performance.now() - t0) / 1000, rms: learnt.rms};
  }
  const {c, correct} = readingRig(s, cal, learnt);
  yield {stage: 'tracking', calibration, rig: c};
  // (warm start from the last answer, extrapolated, with a ±6° prior; a fit far above the noise falls back to a full solve)
  let prev = null, prev2 = null, batch = {from: 0, theta: [], rms: []};
  for (let k = 0; k < fr.length; k++) {
    const f = fr[k], y = correct(f), opt = {c, ambient: f.ambient};
    let sol;
    if (prev) {
      const mean = prev2 ? prev.map((v, j) => v + (v - prev2[j])) : prev;
      sol = solve(SET, y, s.sites, {...opt, starts: [mean], prior: {mean, sigma: names.map(() => 6)}, iterations: 12});
      if (sol.rms > 3 * s.rig.noise) sol = solve(SET, y, s.sites, opt);
    } else sol = solve(SET, y, s.sites, opt);
    prev2 = prev; prev = sol.theta;
    batch.theta.push(sol.theta); batch.rms.push(sol.rms);
    if (batch.theta.length === BATCH || k === fr.length - 1) { yield {stage: 'solved', ...batch}; batch = {from: k + 1, theta: [], rms: []}; }
  }
  yield {stage: 'done'};
}

export function serve() {
  self.onmessage = (e) => {
    const {id, ...ask} = e.data;
    try { for (const m of steps(ask)) self.postMessage({id, ...m}); }
    catch (err) { self.postMessage({id, stage: 'error', message: String(err?.message ?? err)}); }
  };
}
