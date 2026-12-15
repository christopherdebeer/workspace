// Run on the original survey with the per-frame model cache from browser-confidence.mjs.
// No saved poses or scene geometry are loaded. The UI builds the set progressively.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const work = process.env.GOLDBERG_WORK || '/tmp/goldberg',
  out = process.env.STUDY_OUT || work;
const base = process.env.BASE || 'http://127.0.0.1:8327';
const manifest = JSON.parse(await readFile(new URL('../../static/depth-splats/set.json', import.meta.url)));
const video = await readFile(process.env.GOLDBERG_VIDEO || resolve(work, 'A.mp4'));
assert.equal(createHash('sha256').update(video).digest('hex'), manifest.videos.A.sha256);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 820 } }),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().startsWith('study:')) console.log(m.text());
  });
  await page.route(manifest.videos.A.url, (r) =>
    r.fulfill({ body: video, contentType: 'video/mp4', headers: { 'access-control-allow-origin': '*' } }),
  );
  if (process.env.OPENCV_JS)
    await page.route('**/4.12.0/opencv.js', (r) =>
      r.fulfill({ path: process.env.OPENCV_JS, contentType: 'text/javascript' }),
    );
  await page.exposeFunction('studyMap', async (name, id) =>
    JSON.parse(await readFile(resolve(work, `${name}-${Number(id.split('/')[1])}.json`))),
  );
  await page.goto(base + '/depth-splats.html?preview&still&device=wasm');
  await page.evaluate(async () => {
    const { openStudio } = await import('./depth-splats/studio.js'),
      { buildVideoSet } = await import('./depth-splats/pipeline.js');
    await openStudio({
      preset: 'A',
      stage: 'set',
      video: document.createElement('video'),
      sources: document.createElement('select'),
      loadSources() {},
      build: (preset, status, options) =>
        buildVideoSet({
          ...options,
          preset,
          base: new URL('depth-splats/', location.href),
          fov: 50,
          status: (s) => {
            status(s);
            if (s.startsWith('Calibrating')) console.log('study: ' + s);
          },
          segment: async (_, id) => {
            const m = await window.studyMap('segformer-tiled-sam2-wasm-v1', id);
            return { ...m, ids: Uint8Array.from(m.ids), inst: Uint8Array.from(m.inst) };
          },
          depth: (_, id) => window.studyMap('depth-anything-v2-small-q8-392-v1', id),
        }),
    });
  });
  console.log(await page.locator('#msg').innerText());
  await page.getByText('Observation layers', { exact: true }).click({ timeout: 15000 });
  assert.equal(await page.locator('#layerActors input').count(), 5);
  const fit = await page.locator('#layerFit').innerText();
  const calibration = await page.locator('#layerFit').getAttribute('title');
  const result = await page.evaluate(async () => {
    const root = [...document.querySelectorAll('div')].find((e) =>
      e.shadowRoot?.getElementById('layerPanel'),
    ).shadowRoot;
    const el = (id) => root.getElementById(id),
      checks = [...el('layerActors').querySelectorAll('input')];
    const main = el('gl'),
      tileWidth = 512,
      tileHeight = Math.round((tileWidth * main.height) / main.width),
      gap = 5,
      labelWidth = 96;
    const sheet = Object.assign(document.createElement('canvas'), {
      width: labelWidth + 5 * (tileWidth + gap),
      height: 2 * (tileHeight + gap) + 40,
    });
    const ctx = sheet.getContext('2d');
    ctx.fillStyle = '#20211f';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    // Preserve transparent gaps against a checkerboard at the same pitch in every view.
    const checker = document.createElement('canvas');
    checker.width = checker.height = 16;
    const bg = checker.getContext('2d');
    bg.fillStyle = '#40413f';
    bg.fillRect(0, 0, 16, 16);
    bg.fillStyle = '#5a5b58';
    bg.fillRect(0, 0, 8, 8);
    bg.fillRect(8, 8, 8, 8);
    ctx.fillStyle = ctx.createPattern(checker, 'repeat');
    for (let row = 0; row < 2; row++)
      for (let col = 0; col < 5; col++)
        ctx.fillRect(
          labelWidth + col * (tileWidth + gap),
          40 + row * (tileHeight + gap),
          tileWidth,
          tileHeight,
        );
    ctx.fillStyle = '#fff';
    ctx.font = '18px system-ui';
    ctx.fillText('Reg on', 8, 40 + tileHeight / 2);
    ctx.fillText('Reg off', 8, 45 + 1.5 * tileHeight);
    const setMode = (id, value) => {
      el(id).value = value;
      el(id).dispatchEvent(new Event('change'));
    };
    const setDisplay = (index) => {
      el('mode').selectedIndex = index;
      el('mode').dispatchEvent(new Event('change'));
    };
    const gl = main.getContext('webgl2');
    function data() {
      const a = new Uint8Array(main.width * main.height * 4);
      gl.readPixels(0, 0, main.width, main.height, gl.RGBA, gl.UNSIGNED_BYTE, a);
      return a;
    }
    function counts() {
      const a = data(),
        out = { source: 0, observations: 0, prediction: 0, unknown: 0 };
      for (let i = 0; i < a.length; i += 4) {
        if (!a[i + 3]) out.unknown++;
        else if (a[i] > a[i + 1]) out.prediction++;
        else if (a[i + 1] > a[i + 2]) out.observations++;
        else out.source++;
      }
      return out;
    }
    const angles = [-6, -3, 0, 3, 6],
      rows = [];
    for (const [i, angle] of angles.entries()) {
      el('layerAngles').children[i].click();
      ctx.fillText(
        `${angle > 0 ? '+' : ''}${angle}°`,
        labelWidth + i * (tileWidth + gap) + tileWidth / 2 - 12,
        26,
      );
      for (const present of [true, false]) {
        if (checks[0].checked !== present) checks[0].click();
        setDisplay(0);
        ctx.drawImage(
          main,
          labelWidth + i * (tileWidth + gap),
          40 + (present ? 0 : tileHeight + gap),
          tileWidth,
          tileHeight,
        );
        setDisplay(2);
        const combined = counts();
        el('single').click();
        const openingOnly = counts();
        el('single').click();
        rows.push({ angle, present, combined, openingOnly });
      }
    }
    el('layerAngles').children[2].click();
    setDisplay(2);
    const masks = [];
    for (const check of checks) if (!check.checked) check.click();
    const baseline = counts();
    for (const check of checks) {
      check.click();
      masks.push(baseline.source - counts().source);
      check.click();
    }
    checks[0].click();
    setMode('layerView', 'observed');
    const observed = counts();
    setMode('layerView', 'predicted');
    const predicted = counts();
    setMode('layerView', 'combined');
    setDisplay(0);
    return {
      rows,
      masks,
      observed,
      predicted,
      width: main.width,
      height: main.height,
      glError: gl.getError(),
      image: sheet.toDataURL('image/jpeg', 0.95),
    };
  });
  const { image, ...report } = result;
  await writeFile(resolve(out, 'opening-orbits.jpg'), Buffer.from(image.split(',')[1], 'base64'));
  await page.screenshot({ path: resolve(out, 'opening-controls.jpg'), type: 'jpeg', quality: 82 });
  await writeFile(
    resolve(out, 'opening-study.json'),
    JSON.stringify({ fit, calibration, ...report }, null, 2),
  );
  assert.deepEqual(errors, []);
  assert.equal(report.glError, 0);
  assert(report.masks.every((n) => n > 0));
  assert.equal(report.observed.prediction, 0);
  assert.equal(report.predicted.source + report.predicted.observations, 0);
  assert(
    report.rows.every((r) => r.openingOnly.observations === 0 && r.combined.unknown <= r.openingOnly.unknown),
  );
  assert(
    report.rows.some((r) => r.combined.prediction < r.openingOnly.prediction && r.combined.observations > 0),
  );
  // Reopen through the standard Studio entry and compare the actual WebGL buffer.
  await page.getByRole('button', { name: '+3°', exact: true }).click();
  await page.locator('#layerView').selectOption('observed');
  const before = await page.locator('#gl').evaluate((c) => c.toDataURL());
  await page.locator('#saved').getByText('Saved locally').waitFor();
  await page.goto(base + '/depth-splats.html?studio&device=wasm');
  await page.getByText('Observation layers', { exact: true }).click();
  assert.equal(await page.locator('#layerView').inputValue(), 'observed');
  assert.equal(await page.getByLabel('Reg', { exact: true }).isChecked(), false);
  const after = await page.locator('#gl').evaluate(c => c.toDataURL());
  if (before !== after) {
    for (const [name,url] of [['before',before],['after',after]])
      await writeFile(resolve(out,`reload-${name}.png`),Buffer.from(url.split(',')[1],'base64'));
    console.log('Reload calibration',await page.locator('#layerFit').innerText(),await page.locator('#layerFit').getAttribute('title'));
    throw Error('Reload changed the rendered inspection view');
  }
  assert.deepEqual(errors, []);
  console.log(
    fit,
    report.masks,
    report.rows.map((r) => [r.angle, r.present, r.combined]),
  );
} finally {
  await browser.close();
}
