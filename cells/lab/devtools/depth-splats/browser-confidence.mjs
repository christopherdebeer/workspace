// Run browser-bench.mjs first. This pass freezes its cameras and never trains on target images.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
const work = process.env.GOLDBERG_WORK || resolve(tmpdir(), 'goldberg'),
  base = process.env.BASE || 'http://127.0.0.1:8327';
const json = async (file) => JSON.parse(await readFile(file)),
  poses = await json(resolve(work, 'browser-poses.json')),
  report = await json(resolve(work, 'browser-trajectory.json'));
const man = await json(new URL('../../static/depth-splats/set.json', import.meta.url)),
  video = await readFile(process.env.GOLDBERG_VIDEO || resolve(work, 'A.mp4'));
if (createHash('sha256').update(video).digest('hex') !== man.videos.A.sha256)
  throw Error('Wrong survey A video');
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
  await page.exposeFunction('cacheMap', async (name, id, value) => {
    const path = resolve(work, `${name}-${id}.json`);
    if (value) {
      await writeFile(path, JSON.stringify(value));
      return;
    }
    try {
      return await json(path);
    } catch {
      return null;
    }
  });
  await page.goto(base + '/depth-splats.html?preview&still&device=wasm');
  const result = await page.evaluate(
    async ({ poses, alignment, cameras, calibrating }) => {
      const { openMovie, reconstruct } = await import('./depth-splats/pipeline.js'),
        { sampleVideo, seekVideo, pixels, canvas } = await import('./depth-splats/capture.js'),
        { staticMask } = await import('./depth-splats/segment.js'),
        { renderer } = await import('./depth-splats/studio.js'),
        { addSurface } = await import('./depth-splats/surface.js'),
        { referenceCamera } = await import('./depth-splats/trajectory.js'),
        { rankSources } = await import('./depth-splats/confidence.js');
      const movie = await openMovie(URL.createObjectURL(await (await fetch('/survey-A.mp4')).blob())),
        train = cameras.filter((c) => c.kind === 'train'),
        frames = await sampleVideo(
          movie,
          train.map((c) => c.frame),
        );
      async function mask(im, id) {
        const k = 'segformer-tiled-sam2-wasm-v1',
          cache = await window.cacheMap(k, id);
        if (cache) return { ...cache, ids: Uint8Array.from(cache.ids), inst: cache.inst && Uint8Array.from(cache.inst) };
        const seg = await segmentOf(pixels(im, im.width || im.videoWidth, im.height || im.videoHeight));
        await window.cacheMap(k, id, { ...seg, ids: Array.from(seg.ids), inst: seg.inst && Array.from(seg.inst) });
        return seg;
      }
      for (const f of frames) f.seg = await mask(f.im, f.id);
      const { views, size } = await reconstruct(
        frames,
        poses,
        async (im, id) => {
          const k = 'depth-anything-v2-small-q8-392-v1',
            cache = await window.cacheMap(k, id);
          if (cache) return cache;
          const raw = await depthOf({ c: im }, im.width / im.height);
          await window.cacheMap(k, id, { w: raw.w, h: raw.h, d: Array.from(raw.d) });
          return raw;
        },
        (s) => console.log('bench: ' + s),
      );
      const W = 1018,
        H = 508,
        c = canvas(W, H),
        rr = renderer(c),
        palette = new Uint8Array(1024).fill(255);
      for (const o of views) o.m = o.classes;
      const perFrame = [],
        lum = (a, i) => 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
      const targets = calibrating
        ? train.filter((_, i) => i % 3 === 1)
        : cameras.filter((c) => c.kind === 'held-out');
      for (const target of targets) {
        const active = calibrating ? [] : views;
        if (calibrating)
          for (const o of views)
            if (Math.abs(o.sourceFrame - target.frame) > 18) addSurface(active, { ...o, g: null });
        const p = referenceCamera(target, alignment, size, movie.videoWidth),
          obs = rankSources(active, p);
        await seekVideo(movie, (target.frame + 0.5) / 24);
        const good = staticMask(await mask(movie, target.frame), W, H),
          photo = pixels(movie, W, H).data;
        rr.draw(obs, p, 0, -1, palette);
        const predicted = pixels(c, W, H).data;
        rr.draw(obs, p, 6, -1, palette);
        const conf = pixels(c, W, H).data,
          bins = Array.from({ length: 4 }, () => ({ count: 0, sum: 0, within10: 0 }));
        let eligible = 0;
        for (let y = Math.ceil(0.03 * H); y < H * 0.97; y++)
          for (let x = Math.ceil(0.03 * W); x < W * 0.97; x++) {
            const j = y * W + x,
              i = 4 * j;
            if (!good[j]) continue;
            eligible++;
            if (!conf[i + 3]) continue;
            const err = Math.abs(lum(photo, i) - lum(predicted, i));
            const b = bins[conf[i] >> 6];
            b.count++;
            b.sum += err;
            b.within10 += +(err <= 10);
          }
        if (calibrating) active.forEach(rr.free);
        perFrame.push({ frame: target.frame, eligible, bins });
        console.log('bench: scored ' + target.frame);
      }
      return { W, H, surfaces: views.length, perFrame };
    },
    {
      poses,
      alignment: report.alignment,
      cameras: man.sets.A.cameras,
      calibrating: process.argv.includes('--calibrate'),
    },
  );
  const bins = [0, 1, 2, 3].map((i) => {
    const b = result.perFrame.reduce(
      (a, f) => {
        for (const k in a) a[k] += f.bins[i][k];
        return a;
      },
      { count: 0, sum: 0, within10: 0 },
    );
    return {
      range: [i / 4, (i + 1) / 4],
      pixels: b.count,
      meanAbsLuma: b.count ? b.sum / b.count : null,
      within10: b.count ? b.within10 / b.count : null,
    };
  });
  const covered = bins.reduce((n, b) => n + b.pixels, 0),
    eligible = result.perFrame.reduce((n, f) => n + f.eligible, 0),
    summary = {
      sourceSHA256: report.sourceSHA256,
      trajectoryPassed: report.passed,
      frames: result.perFrame.length,
      width: result.W,
      height: result.H,
      surfaces: result.surfaces,
      eligible,
      coverage: covered / eligible,
      bins,
    };
  console.log(JSON.stringify(summary, null, 2));
  await writeFile(
    resolve(
      work,
      process.argv.includes('--calibrate') ? 'browser-calibration.json' : 'browser-confidence.json',
    ),
    JSON.stringify({ ...summary, perFrame: result.perFrame }, null, 2),
  );
} finally {
  await browser.close();
}
