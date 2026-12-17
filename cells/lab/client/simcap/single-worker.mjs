// SIMCAP single sensor, off the page's thread: the session, the 12-pose calibration (seconds) and the filter run
// here. The page loads the lab's own bundle as a worker with `?worker=simcap` (client/main.ts). `run` is the same
// work, for a page with no worker.
import {singleSession, singleFrames, trackSingle, singleCalibrationFrames, calibrateSingle, nominalRig} from './single.mjs';

export const HZ = 50, SECONDS = 40;

/** a session, then (unless `truthOnly`) the rig the estimator uses and the filter's estimate of every frame.
 *  `progress(stage, data)` is told as each part lands: 'frames' (the session plays from here), 'calibrating', 'tracking'. */
export function run({seed, side, coupling, rig, truthOnly=false}, progress=()=>{}) {
  const s = singleSession(seed, {side, coupling}), fr = singleFrames(s, {seconds: SECONDS, hz: HZ});
  progress('frames', {s, fr});
  if (truthOnly) return {};
  let c = {...s.rig, mounts: s.mounts}, offset = s.sensors[0].offset, gain = s.sensors[0].gain, calibration = null;
  if (rig === 'calibrated') {
    progress('calibrating', {});
    const t0 = performance.now(), C = calibrateSingle(singleCalibrationFrames(s), nominalRig(s));
    c = {...nominalRig(s), mounts: C.mounts}; offset = C.offset; gain = C.gain; calibration = {seconds: (performance.now() - t0) / 1000, rms: C.rms};
  }
  if (rig === 'nominal') { c = nominalRig(s); offset = [0, 0, 0]; gain = [1, 1, 1]; }
  progress('tracking', {calibration});
  const est = trackSingle(fr, c, {offset, gain, hz: HZ});
  return {est, estimatedRig: c, calibration};
}

export function serve() {
  self.onmessage = (e) => {
    const {id, ...ask} = e.data;
    try {
      const out = run(ask, (stage, data) => self.postMessage({id, stage, ...data}));
      self.postMessage({id, stage: 'done', ...out});
    } catch (err) { self.postMessage({id, stage: 'error', message: String(err?.message ?? err)}); }
  };
}
