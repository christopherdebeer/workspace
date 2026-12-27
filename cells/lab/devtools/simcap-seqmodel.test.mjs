// client/simcap/seqmodel.mjs reproduces the PyTorch models it was exported from (parity set in each asset): the first
// learned estimator, the 'still' model that replaced it (2026-12-16 layout-behaviour note), and the real-motion model
// that replaced that (2026-12-17 real-motion-training note), and the 2026-12-18 Mac-trained models for both ring polarities.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadSeqModel} from '../client/simcap/seqmodel.mjs';

const f32 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
for (const file of ['2026-12-16-seqbench-gru.json', '2026-12-16-seqbench-gru-still.json', '2026-12-17-seqbench-gru-real.json', '2026-12-17-seqbench-gru-wear.json', '2026-12-18-seqbench-gru-wear-mac.json', '2026-12-23-seqbench-gru-nudge.json', '2026-12-24-seqbench-gru-long.json', '2026-12-26-seqbench-gru-place.json', '2026-12-27-seqbench-gru-longer.json', '2026-12-18-seqbench-gru-aligned.json']) {
const asset = JSON.parse(readFileSync(new URL(`../static/simcap/${file}`, import.meta.url), 'utf8'));
const m = loadSeqModel(asset);
let worst = 0;
for (const p of asset.parity) {
  const x = f32(p.x), mu = f32(p.mu), lv = f32(p.logvar), jo = f32(p.joints), T = x.length / 10, h = m.init();
  for (let k = 0; k < T; k++) {
    const o = m.step(x.slice(10 * k, 10 * k + 10), h);
    for (let i = 0; i < 5; i++) worst = Math.max(worst, Math.abs(o.flexion[i] - mu[5 * k + i]), Math.abs(o.logvar[i] - lv[5 * k + i]));
    for (let i = 0; i < 19; i++) worst = Math.max(worst, Math.abs(o.raw[10 + i] - jo[19 * k + i]));
  }
}
assert.ok(worst < (Object.values(asset.tensors)[0].type === "f16" ? 1e-2 : 2e-4), `max difference from PyTorch ${worst}`);
console.log(`simcap seqmodel ok: ${file}, ${asset.parity.length} parity sessions, max difference from PyTorch ${worst.toExponential(1)}`);
}
// the lab answers with at most 6 MB: a larger model fails on the first visit after a deploy (2026-12-24)
import {MODEL_ASSETS} from '../client/simcap/single-worker.mjs';
import {statSync} from 'node:fs';
for (const f of Object.values(MODEL_ASSETS)) assert.ok(statSync(new URL(`../static/simcap/${f}`, import.meta.url)).size < 6e6, `${f} is over 6 MB`);

// from prediction to drawing: perfect predictions must draw the true hand, for the 19 named poses and 300 random deliberate hands on
// four fits. Until 2026-12-25 the thumb was cut off at 50° here, 43–69 mm out in six named poses, and nothing noticed.
{
  const {readOutput} = await import('../client/simcap/seqmodel.mjs'), {handPose} = await import('../client/simcap/pose.mjs'), {GESTURES} = await import('../client/simcap/gestures.mjs');
  const {builtRig} = await import('../client/simcap/built.mjs'), {fingerFlexion} = await import('../client/simcap/single.mjs'), {rng} = await import('../client/simcap/model.js');
  const {mkdtempSync, rmSync} = await import('node:fs'), dir = mkdtempSync('/tmp/st-'), argv = process.argv, log = console.log;
  process.env.SIMCAP_RIG = 'built'; process.argv = [argv[0], argv[1], 'train', '0', '1', dir, '2']; console.log = () => {};
  const {widePose} = await import('./simcap-seqbench-gen.mjs'); console.log = log; process.argv = argv; rmSync(dir, {recursive: true});
  const r = rng(5), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), hands = [...GESTURES.map((q) => q[2]), ...Array.from({length: 300}, () => widePose(r, g, true))];
  const os = JSON.parse(readFileSync(new URL(`../static/simcap/${MODEL_ASSETS[Object.keys(MODEL_ASSETS)[0]]}`, import.meta.url))).outputScale, rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn'});
  let off = 0, folded = 0;
  for (let seed = 900; seed < 904; seed++) { const s = rig.builtSession(seed), c = {...s.rig, mounts: s.mounts};
    for (const p of rig.stopAtPuck(hands, s)) { const true_ = handPose(p, c), tips = true_.flatMap((f) => f.pts.at(-1).map((v) => v * 1000));
      const o = Float32Array.from([...fingerFlexion(p), 0, 0, 0, 0, 0, ...p.map((v, i) => (v - os.jointMean[i]) / os.jointStd[i]), ...tips.map((v, i) => (v - os.tipMean[i]) / os.tipStd[i])]);
      const e = readOutput(o, os), drawn = handPose(e.joints, c); folded += p[1] > 50;
      true_.forEach((f, i) => f.pts.forEach((q, k) => { off = Math.max(off, Math.hypot(...q.map((v, j) => v - drawn[i].pts[k][j])) * 1000); })); e.tipsMm.forEach((v, i) => { off = Math.max(off, Math.abs(v - tips[i])); }); } }
  assert.ok(folded > 200, 'too few folded thumbs to test'); assert.ok(off < .05, `a perfect prediction is drawn ${off.toFixed(1)} mm out`);
  log(`simcap drawing ok: perfect predictions draw the true hand to ${off.toFixed(4)} mm (${folded} folded thumbs)`);
}
