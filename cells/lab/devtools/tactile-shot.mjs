/**
 * Look at Tactile in a phone-sized browser: a turn in progress, the text held upright on a tilted
 * hold, the v0.7.0 mount (text a quarter turn off), the operator stopping on words, and the quiet
 * preview. Shots go to devtools/out/tactile-*.png.
 *
 *   EXPERIMENT=tactile READY=__tactile node cells/lab/devtools/tactile-shot.mjs
 */
import { withWood } from './harness.mjs';

process.env.EXPERIMENT ??= 'tactile';
process.env.READY ??= '__tactile';

await withWood(async (lab) => {
  const until = async (page, test, ms = 60000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await page.evaluate(test)) return true; await page.waitForTimeout(250); }
    return false;
  };
  const drag = async (page, dx, hold) => {
    const box = await page.locator('#stage').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(cx + (i * dx) / 12, cy); await page.waitForTimeout(30); }
    await page.waitForTimeout(hold);
  };

  // hand: settle, then turn clockwise and keep it there
  const page = await lab.open('', { dpr: 2 });
  await until(page, () => window.__tactile.state?.ready);
  await drag(page, 60, 900);
  await lab.shot(page, 'tactile-turning');
  const turned = await lab.state(page);
  await page.mouse.up();
  console.log(`turning: rate ${turned.state.rate.toFixed(2)}, dial ${(turned.state.roll * 57.3).toFixed(1)}°, text ${turned.state.textDegrees}°, word "${turned.frame.word}"`);
  if (page.errors.length) console.log('errors:', page.errors);
  await page.close();

  // the firmware as v0.7.0 shipped it: no mount, so the text sits a quarter turn counter-clockwise
  const bug = await lab.open('mount=0', { dpr: 2 });
  await until(bug, () => window.__tactile.state?.ready);
  await bug.waitForTimeout(400);
  await lab.shot(bug, 'tactile-mount0');
  const b = await lab.state(bug);
  console.log(`mount 0: text ${b.state.textDegrees}° (the device showed −90°)`);
  if (bug.errors.length) console.log('errors:', bug.errors);
  await bug.close();

  // watched: the operator stops on chosen words
  const auto = await lab.open('auto', { dpr: 2 });
  const found = await until(auto, () => window.__tactile.found >= 2, 60000);
  await lab.shot(auto, 'tactile-auto');
  await auto.click('#tabs button[data-tab=measure]');
  await auto.waitForTimeout(400);
  await lab.shot(auto, 'tactile-measure');
  const s = await lab.state(auto);
  console.log(`auto: found ${s.found} (${found}) word "${s.frame.word}" events ${s.events} at t=${s.t.toFixed(1)}s`);
  if (auto.errors.length) console.log('errors:', auto.errors);
  await auto.close();

  const pv = await lab.open('preview', { width: 360, height: 280, dpr: 1 });
  await pv.waitForTimeout(3000);
  await lab.shot(pv, 'tactile-preview');
  await pv.close();
});
