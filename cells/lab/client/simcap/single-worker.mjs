// SIMCAP single sensor, off the page's thread: the session, the 12-pose calibration (seconds) and the filter run
// here. The page loads the lab's own bundle as a worker with `?worker=simcap` (client/main.ts). `run` is the same
// work, for a page with no worker. rig 'learned' runs the sequence benchmark's GRU (seqmodel.mjs) on the raw streams
// instead of the filter: no rig, calibration or Earth model; its weights are fetched once from the assets.
import {singleSession, singleFrames, trackSingle, singleCalibrationFrames, calibrateSingle, nominalRig} from './single.mjs';
import {loadSeqModel} from './seqmodel.mjs';

export const HZ = 50, SECONDS = 40, MODEL_ASSET = '2026-12-17-seqbench-gru-wear.json';   // scripted + real motion, half of it on the strap mount (2026-12-17 real-motion-controls note); before: 2026-12-17-seqbench-gru-real.json
let model = null, loading = null;
/** the learned estimator, loaded once per thread from the cell's assets (concurrent asks share one fetch) */
export function ensureModel(assets) {
  if (model) return Promise.resolve(model);
  loading ??= (async () => { const r = await fetch(assets + MODEL_ASSET); if (!r.ok) throw Error(`${MODEL_ASSET}: HTTP ${r.status}`); return (model = loadSeqModel(await r.json())); })()
    .catch((e) => { loading = null; throw e; });
  return loading;
}

/** a session, then (unless `truthOnly`) the rig the estimator uses and the filter's estimate of every frame.
 *  `progress(stage, data)` is told as each part lands: 'frames' (the session plays from here), 'calibrating', 'tracking'. */
export function run({seed, side, coupling, rig, truthOnly=false, awaitModel=false}, progress=()=>{}) {
  const s = singleSession(seed, {side, coupling}), fr = singleFrames(s, {seconds: SECONDS, hz: HZ});
  progress('frames', {s, fr});
  if (truthOnly) return {};
  // (awaitModel: the weights are still on their way; the caller finishes with `pending()` once they land)
  if (rig === 'learned' && awaitModel && !model) return {pending: () => learn(fr, progress)};
  if (rig === 'learned') return learn(fr, progress);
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
  self.onmessage = async (e) => {
    const {id, ...ask} = e.data;
    try {
      // the model's weights (2.6 MB) download while the session is simulated, and the session plays before they land
      const learned = ask.rig === 'learned' && !ask.truthOnly, weights = learned && !model ? ensureModel(ask.assets) : null;
      weights?.catch(() => {});
      const out = run({...ask, awaitModel: !!weights}, (stage, data) => self.postMessage({id, stage, ...data}));
      if (out.pending) {
        self.postMessage({id, stage: 'model'});
        await weights;
        self.postMessage({id, stage: 'done', ...out.pending()});
      } else self.postMessage({id, stage: 'done', ...out});
    } catch (err) { self.postMessage({id, stage: 'error', message: String(err?.message ?? err)}); }
  };
}

function learn(fr, progress) {
  if (!model) throw Error('learned estimator not loaded');
  progress('tracking', {calibration: null});
  const out = model.run(fr.map((f) => [...f.reading, ...f.gyro, ...f.accel, f.rail ? 1 : 0]), {every: Math.round(HZ / model.hz)});
  const est = out.map((o) => ({q: [o.flexion[0], o.flexion[1], (o.flexion[2] + o.flexion[3] + o.flexion[4]) / 3], f: o.flexion, sd: o.sd, joints: o.joints}));
  return {est, estimatedRig: null, calibration: null, model: {sha256: model.sha256}};
}
