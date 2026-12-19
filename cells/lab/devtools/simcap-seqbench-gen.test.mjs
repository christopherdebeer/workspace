// simcap-seqbench-gen.mjs: array shapes, determinism by seed, and the null paths' identical inputs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
const gen = new URL('./simcap-seqbench-gen.mjs', import.meta.url).pathname;
const run = (dir, split, first, count, seconds = '60') => execFileSync('node', [gen, split, first, count, dir, seconds], {stdio: 'pipe'});
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const a = mkdtempSync(tmpdir() + '/sb-'), b = mkdtempSync(tmpdir() + '/sb-');
try {
  run(a, 'train', '0', '3', '10'); run(b, 'train', '0', '3', '10'); run(a, 'null', '0', '1');
  const meta = JSON.parse(readFileSync(a + '/train-0000.json', 'utf8'));
  assert.deepEqual(meta.sessions.map((s) => s.family), ['random', 'sparse', 'structured']);
  const X = f32(a + '/train-0000.X.f32'), Y = f32(a + '/train-0000.Y.f32'), T = 250;
  assert.equal(X.length, 3 * T * 10); assert.equal(Y.length, 3 * T * 39);
  assert.deepEqual(X, f32(b + '/train-0000.X.f32'));                       // same seeds, same streams
  for (let k = 0; k < 3 * T; k++) for (let i = 0; i < 5; i++) { const v = Y[k * 39 + i]; assert.ok(v > -.2 && v < 1.2); }
  const N = f32(a + '/null-0000.X.f32'), NY = f32(a + '/null-0000.Y.f32'), TN = 200;
  let dIn = 0, dRing = 0;
  for (let k = 0; k < TN; k++) { for (let j = 0; j < 3; j++) dIn = Math.max(dIn, Math.abs(N[k * 10 + j] - N[(TN + k) * 10 + j])); dRing = Math.max(dRing, Math.abs(NY[k * 39 + 3] - NY[(TN + k) * 39 + 3])); }
  assert.ok(dIn < .2, `null inputs differ by ${dIn} µT`); assert.ok(dRing > .3, `null ring gap ${dRing}`);
  console.log(`simcap seqbench gen ok: 3 families, deterministic, null inputs within ${dIn.toFixed(3)} µT while ring differs ${dRing.toFixed(2)}`);
} finally { rmSync(a, {recursive: true}); rmSync(b, {recursive: true}); }
