// The batch simulator against the reference one (28 December 2026): same wearings and movements, same readings. Skipped where Python has no torch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), env = {...process.env, OMP_NUM_THREADS: '1', PYTHONDONTWRITEBYTECODE: '1'}, py = (...a) => spawnSync('python3', a, {env, encoding: 'utf8'});
const skip = py('-c', 'import torch, numpy').status !== 0 && 'no torch';
test('hands made on the fly: the reference simulator’s readings, and the same again from a seed', {skip}, () => {
  const dir = mkdtempSync('/tmp/live-'), code = `import sys; sys.path.insert(0, ${JSON.stringify(here)}); import torch, simcap_live as L
a, b = [L.movements(6, 1500, torch.Generator().manual_seed(s)) for s in (4, 4)]; assert torch.equal(a, b); assert a.isfinite().all() and not torch.equal(a, L.movements(6, 1500, torch.Generator().manual_seed(5)))
a.numpy().astype('<f4').tofile(${JSON.stringify(join(dir, 'm.f32'))})`;
  try {
    const made = py('-c', code); assert.equal(made.status, 0, made.stderr);
    const ref = spawnSync('node', ['--no-warnings', join(here, 'simcap-live-check.mjs'), join(dir, 'm.f32'), join(dir, 'x'), '6', '4'], {encoding: 'utf8'}); assert.equal(ref.status, 0, ref.stderr);
    const got = py(join(here, 'simcap-live-check.py'), join(dir, 'x')); assert.equal(got.status, 0, got.stderr); const r = JSON.parse(got.stdout);
    assert.equal(r.scored_alike, 1); assert.equal(r.rail_alike, 1); assert.equal(r.bend_differs, 0); assert.ok(r.field_uT_99 < .1 && r.field_uT_max < .5, `field ${r.field_uT_99} ${r.field_uT_max}`); assert.ok(r.gyro_max < .05 && r.accel_max < .001 && r.tips_mm_max < .01);
  } finally { rmSync(dir, {recursive: true}); }
});
