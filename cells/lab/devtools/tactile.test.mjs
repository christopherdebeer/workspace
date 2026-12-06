/**
 * Tactile, end to end and headless: the firmware core (wasm, behind board.h's mount), the virtual
 * hand and IMU, and the scripted operator. Checks that the simulated sensors speak the firmware's
 * axes, that the virtual BMI270 sits as the real one does (and that the firmware's v0.7.0
 * assumption reproduces the tilted text seen on the device), that a person can stop on chosen
 * words, and what tremor, noise and walking do to an untouched dial.
 *
 *   node cells/lab/devtools/tactile.test.mjs
 */
import { build } from 'esbuild';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(tmpdir(), `tactile-test-${Date.now()}.mjs`);
await build({ stdin: { contents: `
  export { Core } from './core'; export { CORE } from './core.gen';
  export * from './imu'; export { Operator } from './operator'; export { Session, run } from './session';`,
  resolveDir: join(here, '../client/tactile'), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'warning' });
const T = await import(out);

const bytes = Buffer.from(T.CORE.wasm, 'base64');
const DEG = Math.PI / 180;

// 1. axes: a clockwise turn read by the firmware is +roll; the BMI270 is mounted as board.h says
{
  const h = new T.Hand(T.STILL);
  h.place(0.3, 0);
  const a = T.anglesOf(h.step(0.02).accel);
  assert.ok(Math.abs(a.roll - 0.3) < 1e-6 && Math.abs(a.pitch) < 1e-6, 'clockwise is +roll in screen axes');
  h.place(0, 0);
  const up = T.sensorFromScreen(h.step(0.02).accel, T.CORE.boardMount);
  assert.equal(T.CORE.boardMount, 1, 'board.h: one quarter turn');
  assert.ok(up[0] < -9.7 && Math.abs(up[1]) < 1e-6, `upright reads gravity on sensor -X (${up.map((v) => v.toFixed(2))})`);
  for (let q = 0; q < 4; q++) {
    const v = [1.5, -2, 3], back = T.screenFromSensor(T.sensorFromScreen(v, q), q);
    assert.ok(v.every((x, i) => Math.abs(x - back[i]) < 1e-12), `mount ${q} round-trips`);
  }
}

// 2. upright text: with the board mount the text stands upright at any held angle; the v0.7.0
//    firmware (no mount) draws it a quarter turn counter-clockwise, as seen on pebble-01
{
  const core = await T.Core.load(bytes);
  for (const [mount, roll, expected] of [[1, 0, 0], [1, 25 * DEG, -25], [1, -40 * DEG, 40], [0, 0, -90], [0, 25 * DEG, -115]]) {
    const s = new T.Session(core, { realism: T.STILL, mount });
    s.hand.place(roll, 0);
    s.advance(1);
    assert.ok(s.state.ready, `centre captured (mount ${mount})`);
    assert.ok(Math.abs(s.state.textDegrees - expected) < 0.5, `mount ${mount}, held ${(roll / DEG).toFixed(0)}°: text ${s.state.textDegrees}° (want ${expected}°)`);
  }
  console.log('  mount: board mount keeps text upright; v0.7.0 mapping reproduces the −90° tilt');
}

// 3. clockwise reads forward, anticlockwise backward, centre stops (through the mount)
{
  const core = await T.Core.load(bytes);
  const s = new T.Session(core, { realism: T.NATURAL, seed: 2 });
  s.advance(1);
  s.hand.targetRoll = 20 * DEG; s.advance(1.5);
  assert.ok(s.state.rate > 0.5 && s.state.rate < 0.9, `clockwise reads forward (${s.state.rate})`);
  s.hand.targetRoll = -20 * DEG; s.advance(1.5);
  assert.ok(s.state.rate < -0.5, `anticlockwise reads backward (${s.state.rate})`);
  s.hand.targetRoll = 0; s.advance(1);
  assert.equal(s.state.rate, 0, 'centre stops');
}

// 4. a person can stop on each chosen word, recovering from overshoots by turning back
{
  const r = await T.run(bytes, { seconds: 120, realism: T.NATURAL, seed: 7 });
  assert.ok(r.found.length >= 4, `found ${r.found.length} words`);
  const mean = r.found.reduce((n, f) => n + f.seconds, 0) / r.found.length;
  console.log(`  operator: ${r.found.length} stops on target in 120 s (${r.found.slice(0, 4).map((f) => `${f.word} ${f.seconds.toFixed(1)} s`).join(', ')}…; mean ${mean.toFixed(1)} s), ${r.overshoots} overshoots`);
}

// 5. holding still, with tremor and noise, reads nothing and stays centred
{
  const r = await T.run(bytes, { seconds: 120, realism: T.NATURAL, seed: 3, idle: true });
  assert.equal(r.finalRate, 0, 'paused');
  assert.equal(r.moved, false, 'no words passed while held still');
  assert.equal(r.metrics.losses, 0, 'centre held');
  console.log('  still hand, 120 s: no words, centre held');
}

// 6. walking while holding: count what the gait does to an untouched dial
{
  const r = await T.run(bytes, { seconds: 120, realism: { ...T.NATURAL, walk: 1 }, seed: 5, idle: true });
  console.log(`  walking, 120 s, no intent: ${r.metrics.words} words, ${r.metrics.stops} stops, ${r.metrics.losses} losses, rate ${r.metrics.minRate.toFixed(2)}…${r.metrics.maxRate.toFixed(2)}`);
}
console.log('tactile simulator: firmware core, mount, axes, operator and realism checks passed');
