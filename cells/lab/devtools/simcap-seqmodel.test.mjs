// client/simcap/seqmodel.mjs reproduces the PyTorch models it was exported from (parity set in each asset): the first
// learned estimator, the 'still' model that replaced it (2026-12-16 layout-behaviour note), and the real-motion model
// that replaced that (2026-12-17 real-motion-training note), and the 2026-12-18 Mac-trained models for both ring polarities.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadSeqModel} from '../client/simcap/seqmodel.mjs';

const f32 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
for (const file of ['2026-12-16-seqbench-gru.json', '2026-12-16-seqbench-gru-still.json', '2026-12-17-seqbench-gru-real.json', '2026-12-17-seqbench-gru-wear.json', '2026-12-18-seqbench-gru-wear-mac.json', '2026-12-23-seqbench-gru-nudge.json', '2026-12-24-seqbench-gru-hands.json', '2026-12-18-seqbench-gru-aligned.json']) {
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
