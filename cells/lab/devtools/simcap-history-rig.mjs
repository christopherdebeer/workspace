// The constants of each session the estimator otherwise has to infer from its stream, for the history-length
// experiment's "rig given" models (devtools/simcap-history.py): per session, 32 numbers —
//   five ring mounts × (clock °, tilt °, slide mm, radius mm), the sensor's offset (3, µT) and gain (3),
//   hand size and five finger-length factors
// and per frame the Earth field in the sensor's frame (µT, before gain and offset), as the generator computed it:
// with both, everything in the reading but the fingers' own fields is known
// node devtools/simcap-history-rig.mjs DATA_DIR      (a layout-benchmark layout folder, e.g. …/layoutbench/dorsal)
// Writes <shard>.rig.f32 [S, 32] and <shard>.earth.f32 [S, T, 3] beside each <shard>.json.
// SIMCAP_YAW_ERR=<σ°> (2026-12-17) writes <shard>.earth-yaw<σ>.f32 instead: the Earth field as an observer with a wrong
// attitude would compute it, a constant per-session yaw error of that σ with pitch and roll errors a fifth of it.
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {singleSession} from '../client/simcap/single.mjs';
import {earthFrom, rotation} from '../client/simcap/imu.mjs';
import {rng} from '../client/simcap/model.js';
const YAW = +(process.env.SIMCAP_YAW_ERR || 0);
const HZ = 25;

export const RIG_NAMES = [...[0, 1, 2, 3, 4].flatMap((i) => ['clock', 'tilt', 'slide', 'radius'].map((k) => `ring${i}.${k}`)),
  'offset.x', 'offset.y', 'offset.z', 'gain.x', 'gain.y', 'gain.z', 'size', ...[0, 1, 2, 3, 4].map((i) => `length${i}`)];
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((n) => /^(train|val|test|probe|probetrain|probeval)-\d+\.json$/.test(n)).sort()) {
  const j = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')), out = new Float32Array(j.sessions.length * RIG_NAMES.length), T = j.sessions[0].T, earth = new Float32Array(j.sessions.length * T * 3);
  j.sessions.forEach((m, i) => {
    const s = singleSession(m.seed, {side: 'dorsal'}), sn = s.sensors[0];
    if (m.size == null) throw Error(`${f}: session ${m.seed} has no hand size`);
    const v = [...s.mounts.flatMap((r) => [r.clock, r.tilt, r.slide, r.radius]), ...sn.offset, ...sn.gain, m.size, ...m.length];
    if (v.length !== RIG_NAMES.length) throw Error(`rig vector ${v.length} ≠ ${RIG_NAMES.length}`);
    out.set(v, i * RIG_NAMES.length);
    // (as simcap-layoutbench-gen.mjs: the wrist attitude at k / HZ, the ambient field the plant adds before the seat turns it)
    const r = rng(m.seed * 17 + 3), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()), err = [YAW * g(), YAW / 5 * g(), YAW / 5 * g()];
    for (let k = 0; k < T; k++) earth.set(earthFrom(rotation(...s.wrist.map((w, a) => w.bias + w.amp * Math.sin(2 * Math.PI * w.f * k / HZ + w.phase) + err[a]))), (i * T + k) * 3);
  });
  if (!YAW) writeFileSync(`${dir}/${f.slice(0, -5)}.rig.f32`, Buffer.from(out.buffer));
  writeFileSync(`${dir}/${f.slice(0, -5)}.earth${YAW ? '-yaw' + YAW : ''}.f32`, Buffer.from(earth.buffer));
}
console.log('rig vectors written for', dir);
