// SIMCAP single sensor, off the page's thread: the session, the 12-pose calibration (seconds) and the filter run
// here. The page loads the lab's own bundle as a worker with `?worker=simcap` (client/main.ts). `run` is the same
// work, for a page with no worker. rig 'learned' runs the sequence benchmark's GRU (seqmodel.mjs) on the raw streams
// instead of the filter: no rig, calibration or Earth model; its weights are fetched once from the assets.
import {singleSession, singleFrames, trackSingle, singleCalibrationFrames, calibrateSingle, nominalRig} from './single.mjs';
import {loadSeqModel} from './seqmodel.mjs';
import {wornSession, wornStill} from './built.mjs';
import {alikes} from './alike.mjs';
import {tour} from './gestures.mjs';

export const HZ = 50, SECONDS = 40;
// one learned estimator per ring polarity (each trained on its own polarity; the rings' pattern is fixed by the hardware)
export const MODEL_ASSETS = {
  current: '2026-12-18-seqbench-gru-wear-mac.json', // + + − + −: the 2026-12-17 strap recipe (scripted + real motion, half on the strap), trained longer with σ calibrated (2026-12-18 Mac training note)
  aligned: '2026-12-18-seqbench-gru-aligned.json',  // + + + + +: the same recipe and training with every ring's north axis the same way
  worn: '2026-12-27-seqbench-gru-longer.json',      // the device as built (built.mjs), rings as worn, palm side, all aligned, the puck always at PLACE: bet 15, the longer run, seed 2, chosen on validation (2026-12-27 from-14-longer note)
};
export const MODEL_ASSET = MODEL_ASSETS.current;
export const PLACE = 'strap';                        // where the worn puck sits (PLACES in built.mjs): the worn model knows only this place
const models = {}, loading = {};
/** which learned estimator reads a session */
export const modelName = (side, polarity) => side === 'worn' ? 'worn' : polarity;
/** the learned estimator for a polarity, loaded once per thread from the cell's assets (concurrent asks share one fetch) */
export function ensureModel(assets, polarity = 'current') {
  const name = MODEL_ASSETS[polarity] ?? MODEL_ASSET;
  if (models[name]) return Promise.resolve(models[name]);
  loading[name] ??= (async () => { const r = await fetch(assets + name); if (!r.ok) throw Error(`${name}: HTTP ${r.status}`); return (models[name] = loadSeqModel(await r.json())); })()
    .catch((e) => { loading[name] = null; throw e; });
  return loading[name];
}
const modelFor = (polarity = 'current') => models[MODEL_ASSETS[polarity] ?? MODEL_ASSET] ?? null;

/** a session, then (unless `truthOnly`) the rig the estimator uses and the filter's estimate of every frame.
 *  `progress(stage, data)` is told as each part lands: 'frames' (the session plays from here), 'calibrating', 'tracking'. */
export function run({seed, side, coupling, polarity='current', motion='random', puck='nudged', rig, truthOnly=false, awaitModel=false}, progress=()=>{}) {
  // side 'worn': the device as built, which only the learned estimator can read (the filter needs a known mount)
  const script = motion === 'tour' ? tour(seed).map((g) => g[2]) : null, worn = side === 'worn', {s, fr} = worn ? wornSession(seed, {coupling, polarity, seconds: SECONDS, per: HZ / 25, nudge: puck === 'nudged', script, fit: 'worn', place: PLACE}) : (() => { const s = {...singleSession(seed, {side, coupling, polarity}), script}; return {s, fr: singleFrames(s, {seconds: SECONDS, hz: HZ})}; })();
  const model = modelName(side, polarity); if (worn) rig = 'learned';
  progress('frames', {s, fr});
  if (truthOnly) return {};
  // (awaitModel: the weights are still on their way; the caller finishes with `pending()` once they land)
  if (rig === 'learned' && awaitModel && !modelFor(model)) return {pending: () => learn(fr, progress, model)};
  if (rig === 'learned') return learn(fr, progress, model);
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

/** other hands that read as this one does, for the worn device: the same session's device, held still (alike.mjs) */
export const lookAlikes = ({seed, polarity, puck, pose}) => alikes(pose, wornStill(seed, {polarity, nudge: puck === 'nudged', fit: 'worn', place: PLACE}));

export function serve() {
  self.onmessage = async (e) => {
    const {id, ...ask} = e.data;
    try {
      if (ask.alike) return self.postMessage({id, stage: 'alike', frame: ask.frame, ...lookAlikes(ask)});
      // the model's weights (2.6 MB; the worn model's 4.3) download while the session is simulated, and the session plays before they land
      const name = modelName(ask.side, ask.polarity), learned = (ask.rig === 'learned' || ask.side === 'worn') && !ask.truthOnly, weights = learned && !modelFor(name) ? ensureModel(ask.assets, name) : null;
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

function learn(fr, progress, polarity = 'current') {
  const model = modelFor(polarity);
  if (!model) throw Error('learned estimator not loaded');
  progress('tracking', {calibration: null});
  const out = model.run(fr.map((f) => [...f.reading, ...f.gyro, ...f.accel, f.rail ? 1 : 0]), {every: Math.round(HZ / model.hz)});
  const est = out.map((o) => ({q: [o.flexion[0], o.flexion[1], (o.flexion[2] + o.flexion[3] + o.flexion[4]) / 3], f: o.flexion, sd: o.sd, joints: o.joints}));
  return {est, estimatedRig: null, calibration: null, model: {sha256: model.sha256}};
}
