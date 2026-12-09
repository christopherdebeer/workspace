// Exercise the visible capture, generic PNG editor, saved layout, and project reload paths.
import { chromium } from 'playwright';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dir = await mkdtemp(join(tmpdir(), 'depth-sheet-')),
  base = process.env.BASE || 'http://127.0.0.1:8327';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const p = await browser.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base + '/depth-splats.html?studio');
  const $ = (s) => p.locator(s);
  const download = async (button, name) => {
    const [d] = await Promise.all([p.waitForEvent('download'), $(button).click()]);
    const path = join(dir, name);
    await d.saveAs(path);
    return path;
  };
  const upload = async (file) => {
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), $('#add').click()]);
    await fc.setFiles(file);
  };
  await $('#openFiles').waitFor();
  assert.equal(await $('#inspector').isVisible(), false);
  assert.equal(await $('#channels').isVisible(), false);
  assert.equal(await $('#transport').isVisible(), false);
  await p.getByRole('button', {name: 'Play Goldberg A', exact: true}).click();
  await p.waitForFunction(() => !video.paused && video.currentTime > 0.1);
  const sample = await p.evaluate(async () => {
    const manifest = await (await fetch('depth-splats/set.json')).json();
    return video.currentSrc === manifest.videos.A.url;
  });
  assert(sample, 'sample playback must use the survey A video');
  await $('#playSource').click();
  assert(await p.evaluate(() => video.paused));
  assert.equal(await $('#channels').isVisible(), false);
  await $('#tools').click();
  await $('#importOptions summary').click();
  await $('#auto').uncheck();
  await $('#still').click();
  await $('#channels').waitFor();
  assert.equal(await $('#rail').isVisible(), false);
  await $('#sheetOptions summary').click();
  await $('#width').selectOption('512');
  await p.keyboard.press('Escape');
  assert.equal(await $('#inspector').isVisible(), false);
  const sheet = await download('#channels', 'sheet.png');
  await upload(sheet);
  await $('#rail button').nth(1).waitFor();
  const edited = await p.evaluate(
    async (data) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + data;
      await im.decode();
      const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }),
        g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      g.fillStyle = '#ee6633';
      g.fillRect(32, 32, 20, 20);
      g.fillStyle = '#888';
      g.fillRect(32 + im.width / 2, 32, 20, 20);
      g.fillStyle = '#ff0000';
      g.fillRect(80 + im.width / 2, 80, 20, 20);
      g.fillStyle = 'rgb(191,128,238)';
      g.fillRect(144, im.height / 2 + 48, 28, 28);
      const labelColour = [0, 2, 4].map((k) => Math.round(147 + 93 * Math.cos(2.4 + k)));
      g.fillStyle = `rgb(${labelColour.join(',')})`;
      g.fillRect(im.width / 2 + 180, im.height / 2 + 50, 25, 25);
      return c.toDataURL().split(',')[1];
    },
    (await readFile(sheet)).toString('base64'),
  );
  await $('#tools').click();
  await $('#importOptions summary').click();
  await $('#layout').selectOption({ index: 2 });
  await $('#tools').click();
  await upload({ name: 'generic-editor.png', mimeType: 'image/png', buffer: Buffer.from(edited, 'base64') });
  await $('#rail button').nth(2).waitFor();
  await $('#tools').click();
  await $('#projectOptions summary').click();
  const backup = JSON.parse(await readFile(await download('#backup', 'project.json')));
  const [source, plain, edit] = backup.items;
  assert.equal(source.source.label, 'Goldberg A');
  assert.equal(backup.sheets[0].format, 'ds-sheet-2');
  assert(backup.sheets[0].confidence);
  assert.equal(plain.kind, 'refined');
  assert.deepEqual(edit.parents, [source.id]);
  assert.equal(edit.sheet, plain.sheet);
  assert(edit.enabled && plain.placed);
  assert.deepEqual(edit.pose, plain.pose);
  const unpack = (o) => {
      const a = Buffer.from(o.z, 'base64');
      return new Float32Array(a.buffer, a.byteOffset, a.byteLength / 4);
    },
    a = unpack(plain),
    b = unpack(edit);
  assert(
    a.some((v, i) => v !== b[i]),
    'edited grayscale depth should change geometry',
  );
  assert.equal(a[0], b[0]);
  const idx = (x, y) =>
    Math.floor((y * plain.h) / backup.sheets[0].H) * plain.w + Math.floor((x * plain.w) / 512);
  assert.equal(a[idx(88, 88)], b[idx(88, 88)], 'colour-damaged depth must fall back to exact depth');
  assert.notEqual(a[idx(145, 58)], b[idx(145, 58)], 'edited normals must change local slopes');
  assert.equal(
    Buffer.from(edit.m, 'base64')[idx(190, 60)],
    1,
    'edited palette colour must recover the label',
  );
  assert.equal(edit.sourceKeyframes[0].id, source.id);
  const exact = await p.evaluate(
    async ({ url, w, h, z }) => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h }),
        g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(im, 0, 0, w, h);
      const a = g.getImageData(0, 0, w, h).data,
        restored = new Float32Array(Uint8Array.from(atob(z), (ch) => ch.charCodeAt(0)).buffer);
      let bad = 0;
      for (let j = 0; j < restored.length; j++) {
        const i = j * 4,
          q = a[i] * 256 + a[i + 1];
        if (a[i + 3] && Math.fround((2 * q) / (65534 - q)) !== restored[j]) bad++;
      }
      return bad;
    },
    { url: backup.sheets[0].guide, w: plain.w, h: plain.h, z: plain.z },
  );
  assert.equal(exact, 0, 'every unchanged valid sample must match its 16-bit guide');
  await p.waitForFunction(() =>
    [...document.querySelectorAll('div')].some(
      (d) => d.shadowRoot?.getElementById('saved')?.textContent === 'Saved locally',
    ),
  );
  await p.reload();
  await $('#rail button').nth(2).waitFor();
  assert.equal(await $('#inspector').isVisible(), false);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(400);
  assert((await $('#gl').boundingBox()).width <= 390);
  await p.screenshot({ path: join(dir, 'mobile.png') });
  await $('#tools').click();
  await $('#videoOptions summary').click();
  await $('#sampleSource').click();
  await $('#feed').waitFor();
  await p.waitForFunction(() => !video.paused);
  await $('#playSource').click();
  await $('#seekSource').press('End');
  await p.waitForFunction(() => !video.seeking && video.currentTime > 9);
  assert.equal(await $('#watch').isEnabled(), true);
  assert.equal(await $('#rail button').count(), 3);
  assert.deepEqual(errors, []);
  console.log(
    'PNG round trip, saved layout, depth edit, lineage and reload passed. Screenshot ' +
      join(dir, 'mobile.png'),
  );
} finally {
  await browser.close();
}
