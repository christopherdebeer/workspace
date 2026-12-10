// Exercise the original Goldberg A video, browser inference, and the visible frame list.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [], sceneDownloads = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (req) => {
    if (/\/depth-splats\/(?:sample|set-[\w-]+)\.bin\b/.test(req.url())) sceneDownloads.push(req.url());
  });
  if (process.env.OPENCV_JS)
    await page.route('**/4.12.0/opencv.js', (r) =>
      r.fulfill({ contentType: 'text/javascript', path: process.env.OPENCV_JS }));
  const base = process.env.BASE || 'http://127.0.0.1:8327';
  await page.goto(base + '/depth-splats.html?studio&device=wasm');
  const frames = page.locator('#rail button'), selected = page.locator('#rail [aria-pressed=true]');
  await page.locator('#sample').click();
  await page.waitForFunction(() => video.readyState >= 2);
  await page.locator('#watch').click();
  await page.locator('#sampledPhoto').waitFor();
  console.log(`Sampled ${await frames.count()} photographs from the video.`);
  await frames.nth(1).click();
  const deleted = await selected.getAttribute('data-id');
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#remove').click();
  assert.equal(await page.locator(`#rail [data-id="${deleted}"]`).count(), 0);
  await Promise.race([
    page.locator('#finishLive').waitFor({ timeout: 900000 }),
    page.locator('#watch').waitFor({ timeout: 900000 }).then(async () => {
      throw Error(await page.locator('#msg').innerText());
    }),
  ]);
  const placed = page.locator('#rail [data-state=placed]');
  const count = await placed.count();
  assert(count > 0, 'Finish should be available once a calibrated scene is visible');
  console.log(`Inspecting the first ${count} calibrated frames.`);
  await placed.first().click();
  const retained = await selected.getAttribute('data-id');
  await page.locator('#layerPanel summary').click();
  assert.equal(await page.locator('#layerActors input').count(), 5);
  await page.getByLabel('Reg', { exact: true }).uncheck();
  await page.getByRole('button', { name: '+3°', exact: true }).click();
  await page.locator('#finishLive').click();
  await page.locator('#frameTools:enabled').waitFor({ timeout: 300000 });
  await page.locator('#watch').waitFor();
  await page.locator('#saved').getByText('Saved locally').waitFor();
  await page.reload();
  await frames.first().waitFor();
  assert(await frames.count() >= count);
  assert.equal(await selected.getAttribute('data-id'), retained);
  assert.equal(await page.locator(`#rail [data-id="${deleted}"]`).count(), 0);
  await page.locator('#layerPanel summary').click();
  assert.equal(await page.getByLabel('Reg', { exact: true }).isChecked(), false);
  await page.locator('#frameTools').click();
  assert(await page.locator('#estimate').isVisible());
  assert.deepEqual(sceneDownloads, []);
  assert.deepEqual(errors, []);
  console.log(`Goldberg A published ${count} frames. Selection and deletion survived Finish and reload.`);
} finally {
  await browser.close();
}
