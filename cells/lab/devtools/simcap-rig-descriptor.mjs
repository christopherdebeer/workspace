// SIMCAP rig descriptor (2026-12-18): the rig-knowledge ladder's "exact rig" condition. For every shard
// (<name>.json) in the given directories, writes <name>.rig.f32 [S,32] float32: what a perfect fitting or factory
// measurement would tell the estimator about this session's build, scaled to about unit spread —
//   per ring (thumb → little): clock/10°, tilt/10°, slide/3 mm, (radius − 7 mm)/1 mm        (20)
//   palm sensor: residual offset/5 µT (x, y, z), (gain − 1)/0.02 (x, y, z)                    (6)
//   hand: (size − 1)/0.12, (finger length − 1)/0.06 thumb → little                            (6)
// Recomputed from each session's seed (and fixedRig) exactly as simcap-layoutbench-gen.mjs draws them; ring polarity
// is not included (one polarity per model). Read by simcap-seqbench-train.py as SIMCAP_EXTRA=rig (static input).
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {singleSession} from '../client/simcap/single.mjs';
for (const dir of process.argv.slice(2)) for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
  const j = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')), S = j.sessions.length, out = new Float32Array(S * 32);
  j.sessions.forEach((m, i) => {
    const s = singleSession(m.fixedRig || m.seed, {side: 'dorsal'}), o = i * 32;
    s.mounts.forEach((q, r) => out.set([q.clock / 10, q.tilt / 10, q.slide / 3, q.radius - 7], o + 4 * r));
    out.set([...s.sensors[0].offset.map((v) => v / 5), ...s.sensors[0].gain.map((v) => (v - 1) / .02)], o + 20);
    out.set([(m.size - 1) / .12, ...m.length.map((v) => (v - 1) / .06)], o + 26);
  });
  writeFileSync(`${dir}/${f.slice(0, -5)}.rig.f32`, out); console.log(dir, f, S);
}
