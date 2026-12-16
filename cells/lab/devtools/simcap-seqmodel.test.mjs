// client/simcap/seqmodel.mjs reproduces the PyTorch model it was exported from (parity set in the asset).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadSeqModel} from '../client/simcap/seqmodel.mjs';

const asset = JSON.parse(readFileSync(new URL('../static/simcap/2026-12-16-seqbench-gru.json', import.meta.url), 'utf8'));
const f32 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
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
assert.ok(worst < 2e-4, `max difference from PyTorch ${worst}`);
console.log(`simcap seqmodel ok: ${asset.parity.length} parity sessions, max difference from PyTorch ${worst.toExponential(1)}`);
