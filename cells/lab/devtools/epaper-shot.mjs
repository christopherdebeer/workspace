/**
 * The e-paper board in a phone-sized browser, used as on a desk: set up, paired, a picture sent.
 * Checks what it does and takes pictures to devtools/out/epaper-*.png.
 *
 *   node cells/lab/devtools/epaper-shot.mjs
 */
import assert from 'node:assert/strict';
import { withWood } from './harness.mjs';

process.env.EXPERIMENT = 'epaper'; process.env.READY = '__epaper';
await withWood(async (lab) => {
  const idle = (p) => p.waitForFunction(() => !window.__epaper.busy, null, { timeout: 15000 });
  const is = (p, s) => p.waitForFunction((s) => window.__epaper.state === s, s, { timeout: 15000 });
  const good = (p) => assert.deepEqual(p.errors, []);
  const use = async () => {
    const p = await lab.open('fast', { dpr: 2 });
    await lab.shot(p, 'epaper-start');
    await p.click('#key'); await idle(p); await lab.shot(p, 'epaper-pairing');
    assert.ok(await p.evaluate(() => window.__epaper.cut) > 0, 'the pairing card is cut');
    await p.click('#phone'); await is(p, 'PAIRING_CONFIRM_REQUIRED');
    await p.click('#key'); assert.equal(await p.evaluate(() => window.__epaper.state), 'PAIRING_CONFIRM_REQUIRED', 'too early: ignored');
    await p.waitForFunction(() => window.__epaper.promptOn, null, { timeout: 15000 });
    await p.click('#key'); await is(p, 'WS_CONNECTED'); await idle(p); await lab.shot(p, 'epaper-connected');
    await p.click('#sample'); await p.waitForTimeout(900); await lab.shot(p, 'epaper-refreshing'); await idle(p); await lab.shot(p, 'epaper-picture');
    await p.click('#back'); await idle(p);
    await p.click('[data-tab=t-log]'); await lab.shot(p, 'epaper-log');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    good(p); await p.close();
  };
  const corners = async () => { const p = await lab.open('still=BLE_ADVERTISING&square', { dpr: 2 }); await p.click('[data-tab=t-screens]'); await lab.shot(p, 'epaper-corners'); good(p); await p.close(); };
  const small = async () => { const p = await lab.open('still=picture', { width: 320, height: 568, dpr: 1 }); await lab.shot(p, 'epaper-small'); good(p); await p.close(); };
  const wide = async () => { const p = await lab.open('still=picture', { width: 1280, height: 760, dpr: 1 }); await lab.shot(p, 'epaper-wide'); good(p); await p.close(); };
  const quiet = async () => { const p = await lab.open('preview', { width: 360, height: 450, dpr: 1 }); await p.waitForTimeout(4000); await lab.shot(p, 'epaper-preview'); good(p); await p.close(); };
  await Promise.all([use(), corners(), small(), wide(), quiet()]);
  console.log('e-paper page: set up, too-early KEY, pairing, picture and log passed; no page errors');
});
