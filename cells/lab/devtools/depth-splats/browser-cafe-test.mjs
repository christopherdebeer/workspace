// CAFE_VIDEO supplies the original café MP4. Serve the cell's static directory at BASE.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const path = process.env.CAFE_VIDEO;
assert(path, 'Set CAFE_VIDEO to the café regression clip.');
const video = await readFile(path);
assert.equal(createHash('sha256').update(video).digest('hex'),
  '96fcc26e06a97ca8869a820969c75000ed7217af8156f6918d4adb483d78c4d6', 'Wrong café clip');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route('**/cafe-regression.mp4', (r) => r.fulfill({ contentType: 'video/mp4', body: video }));
  if (process.env.OPENCV_JS)
    await page.route('**/4.12.0/opencv.js', (r) =>
      r.fulfill({ contentType: 'text/javascript', path: process.env.OPENCV_JS }));
  const base = process.env.BASE || 'http://127.0.0.1:8327';
  await page.goto(base + '/depth-splats.html?preview&still&device=wasm');
  const result = await page.evaluate(async () => {
    const { sampleVideo, trackFrames } = await import('./depth-splats/capture.js');
    const { openMovie, releaseMovie, buildVideoSet } = await import('./depth-splats/pipeline.js');
    const { followVideo } = await import('./depth-splats/performance.js');
    const { NoBaselineError } = await import('./depth-splats/tracker.js');
    const { median } = await import('./depth-splats/pose.js');
    const movie = await openMovie('/cafe-regression.mp4');
    try {
      const playback = await followVideo(movie, async (batch) => ({
        frames: batch.length,
        decoded: batch.every(({ im }) => im.getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255),
      }), () => false, () => {});
      // One five-frame playback batch. Its two triangulable pairs both start between
      // the old every-third-frame anchors. Explicit frame numbers remove playback jitter.
      const ids = [6, 12, 18, 24, 30];
      const frames = await sampleVideo(movie, ids);
      const { views, poses } = await buildVideoSet({
        supplied: frames,
        fov: 50,
        status: () => {},
        segment: segmentOf,
        depth: (im) => depthOf({ c: im }, im.width / im.height),
      });
      let rejectedStill = false;
      try {
        await trackFrames([frames[0], { ...frames[0], id: -1 }], 50, null, () => {}, segmentOf);
      } catch (e) {
        if (!(e instanceof NoBaselineError)) throw e;
        rejectedStill = true;
      }
      return {
        playback,
        sampled: frames.length,
        registered: poses.filter(Boolean).length,
        surfaces: views.length,
        medianReprojectionPx: median(poses.flatMap((pose) => pose?.landmarks.map((p) => p[3]) || [])),
        confirmedSurfaces: views.filter((v) => v.support.some((n) => n > 0)).length,
        rejectedStill,
      };
    } finally {
      releaseMovie(movie);
    }
  });
  console.log(result);
  assert(result.playback.frames >= 2 && result.playback.decoded, 'Playback must supply decoded pictures');
  assert.equal(result.registered, result.sampled);
  assert.equal(result.surfaces, result.sampled);
  assert.equal(result.confirmedSurfaces, result.surfaces);
  assert(result.medianReprojectionPx < 1.5);
  assert(result.rejectedStill, 'Identical pictures cannot establish a camera baseline');

  await page.goto(base + '/depth-splats.html?studio&device=wasm');
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#openFiles').click()]);
  await picker.setFiles(path);
  const build = page.locator('#watch');
  await build.click();
  await build.waitFor({ state: 'hidden' });
  await build.waitFor({ state: 'visible', timeout: 900000 });
  const status = await page.locator('#msg').textContent();
  console.log(status);
  assert.match(status, /\d+ surfaces · \d+ placed \/ \d+ sampled frames/);
  assert(await page.locator('#rail [data-state=placed]').count() >= 3, status);
} finally {
  await browser.close();
}
