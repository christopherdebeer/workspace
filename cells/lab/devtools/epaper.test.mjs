/**
 * The e-paper board, headless: the port's real driver against the simulated wires.
 *
 *   node cells/lab/devtools/epaper.test.mjs
 */
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url)), out = join(tmpdir(), `epaper-test-${process.pid}.mjs`);
await build({ stdin: { contents: `export * from './board'; export { CORE } from './core.gen';`, resolveDir: join(here, '../client/epaper'), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'warning' });
const { Board, CORE, STATES, SIZE, cutOff } = await import(out);
const bytes = Buffer.from(CORE.wasm, 'base64');
const fresh = () => { const b = new Board(bytes); b.log = []; b.onLog = (l) => b.log.push(l); assert.ok(b.boot(), 'boots'); return b; };
const count = (g, ink) => g.reduce((n, v) => n + (v === ink), 0);

// 1. the first status card goes through the driver, the wires and both controllers without a fault
{
  const b = fresh(); b.state('SETUP_IDLE');
  const o = b.run();
  assert.deepEqual(o.faults, []); assert.ok(o.shown);
  assert.ok(o.refreshMs > 18000 && o.refreshMs < 19000, `one refresh: ${o.refreshMs} ms`);
  assert.ok(b.wireBytes > 80000 && b.wireBytes < 81000, `one frame on the wires: ${b.wireBytes} bytes`);
  console.log(`  card: ${o.refreshMs} ms, ${b.wireBytes} bytes over the wires, black ${count(b.glass(), 0)} px`);
  assert.equal(b.run().shown, false, 'nothing new, nothing drawn');
}

// 2. every pixel lands where it was drawn: a picture of pure inks, no two neighbours alike, comes back whole
{
  const b = fresh(), inks = [[0, 0, 0, 0], [1, 255, 255, 255], [2, 255, 255, 0], [3, 255, 0, 0], [5, 0, 0, 255], [6, 0, 255, 0]];
  const want = new Uint8Array(SIZE * SIZE), rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const k = inks[(x * 7 + y * 11 + ((x * y) >> 5)) % 6], i = y * SIZE + x; want[i] = k[0]; rgba.set([k[1], k[2], k[3], 255], i * 4); }
  const o = b.picture(rgba), got = b.glass();
  assert.deepEqual(o.faults, []);
  let wrong = 0; for (let i = 0; i < want.length; i++) wrong += want[i] !== got[i];
  assert.equal(wrong, 0, `${wrong} pixels out of place`);
  console.log('  split: 160,000 pixels in six inks, all in place');
}

// 3. the pairing prompt takes a press only once it is on the glass
{
  const b = fresh(); b.state('BLE_ADVERTISING'); b.run();
  b.state('BLE_CONNECTED'); assert.equal(b.run().shown, false, 'a slow panel does not spend a refresh on "Pairing"');
  b.state('PAIRING_CONFIRM_REQUIRED');
  const o = b.run(); assert.ok(o.shown && o.promptOn, 'prompt up');
  b.state('WIFI_CONNECTING'); assert.ok(b.run().promptOff, 'and gone with the next card');
}

// 4. no panel there: the driver says so, and the prompt is tried again
{
  const b = fresh(); b.unplug(true); b.state('PAIRING_CONFIRM_REQUIRED');
  const o = b.run();
  assert.ok(!o.shown && !o.promptOn && o.retryMs > 0, 'not shown, will retry');
  assert.ok(b.log.some((l) => /refresh failed/.test(l)), b.log.join('\n'));
  b.unplug(false); b.wake(); assert.ok(b.run().promptOn, 'plugged back in, it comes up');
}

// 5. what the round glass cuts off, card by card: a finding about the port, so reported and not required to be nothing
{
  const b = fresh(), cut = [];
  for (const s of STATES) { b.state(s); b.run(); const n = cutOff(b.glass()); if (n) cut.push(`${s} ${n} px`); }
  console.log(`  cut off by the round glass: ${cut.length ? cut.join(', ') : 'nothing'}`);
  console.log(`  tells Muse the screen is round: ${b.saysRound}`);
}
console.log('e-paper board: driver, split, prompt and fault checks passed');
