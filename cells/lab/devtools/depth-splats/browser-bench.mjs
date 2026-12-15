// Run from a checkout with Playwright installed. SERVE the cell's static directory at BASE.
// GOLDBERG_VIDEO points to the original A.mp4. Optional OPENCV_JS supplies the pinned build offline.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { trajectory } from '../../static/depth-splats/trajectory.js';
const base = process.env.BASE || 'http://127.0.0.1:8327',
  work = process.env.GOLDBERG_WORK || resolve(tmpdir(), 'goldberg');
const man = JSON.parse(await readFile(new URL('../../static/depth-splats/set.json', import.meta.url))),
  video = await readFile(process.env.GOLDBERG_VIDEO || resolve(work, 'A.mp4'));
const hash = (b) => createHash('sha256').update(b).digest('hex');
if (hash(video) !== man.videos.A.sha256) throw Error('Wrong survey A video');
const train = man.sets.A.cameras.filter((c) => c.kind === 'train');
await mkdir(work, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.text().startsWith('bench:')) console.log(m.text());
  });
  page.on('pageerror', console.error);
  await page.route('**/survey-A.mp4', (r) => r.fulfill({ contentType: 'video/mp4', body: video }));
  if (process.env.OPENCV_JS)
    await page.route('https://docs.opencv.org/4.12.0/opencv.js', (r) =>
      r.fulfill({ contentType: 'text/javascript', path: process.env.OPENCV_JS }),
    );
  const version = 'segformer-tiled-sam2-wasm-v1';
  await page.exposeFunction('maskCache', async (id, value) => {
    const p = resolve(work, `${version}-${id}.json`);
    if (value) {
      await writeFile(p, JSON.stringify(value));
      return;
    }
    try {
      return JSON.parse(await readFile(p));
    } catch {
      return null;
    }
  });
  await page.goto(base + '/depth-splats.html?preview&still&device=wasm');
  const rows = await page.evaluate(
    async (ids) => {
      const { sampleVideo, trackFrames } = await import('./depth-splats/capture.js');
      const vid = document.createElement('video');
      vid.muted = true;
      vid.src = URL.createObjectURL(await (await fetch('/survey-A.mp4')).blob());
      await new Promise((res, rej) => {
        vid.onloadeddata = res;
        vid.onerror = rej;
      });
      const frames = await sampleVideo(vid, ids);
      const rows = await trackFrames(
        frames,
        50,
        null,
        (s) => console.log('bench: ' + s),
        async (img, id) => {
          const old = await window.maskCache(id);
          if (old) return { ...old, ids: Uint8Array.from(old.ids), inst: old.inst && Uint8Array.from(old.inst) };
          const seg = await segmentOf(img);
          await window.maskCache(id, { ...seg, ids: Array.from(seg.ids), inst: seg.inst && Array.from(seg.inst) });
          return seg;
        },
      );
      return rows;
    },
    train.map((c) => c.frame),
  );
  await writeFile(resolve(work, 'browser-poses.json'), JSON.stringify(rows));
  const report = {
    sourceSHA256: hash(video),
    fov: 50,
    alignmentMethod: 'one global Sim(3) fit to training camera centres',
    ...trajectory(rows, train),
    estimatedFov: rows.find(Boolean)?.fov,
  };
  await writeFile(resolve(work, 'browser-trajectory.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, residuals: undefined }, null, 2));
  if (!report.passed) process.exitCode = 1;
} finally {
  await browser.close();
}
