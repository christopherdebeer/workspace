import { sampleVideo, trackFrames } from './capture.js';
import { calibratedFrame, addSurface } from './surface.js';
import { median, calibrate } from './pose.js';
import { NoBaselineError } from './tracker.js';
class DepthCalibrationError extends Error {}
export async function reconstruct(frames, poses, depthOf, status, progress) {
  const anchor = poses.find(Boolean),
    size = anchor ? 2 / median(anchor.landmarks.map((p) => p[2])) : 0;
  if (!size) throw new DepthCalibrationError('No calibrated camera scale');
  const views = [];
  const checkAppearance = frames.some(frame => frame.layered);
  for (const [i, frame] of frames.entries()) {
    const p = poses[i];
    if (!p) continue;
    status(`Calibrating depth ${i + 1} / ${frames.length}`);
    const depth = await depthOf(frame.im, frame.id),
      o = calibratedFrame(frame, p, depth, size, views);
    if (!o) continue;
    o.im = frame.im;
    if (checkAppearance) o.checkAppearance = true;
    o.classNames = frame.seg.names;
    o.objectClasses = frame.seg.objects || [];
    o.kind = 'observed';
    o.sourceFrame = frame.id;
    o.sourceTime = frame.t;
    o.sourceClip = frame.clip;
    if (frame.layered) o.layerLandmarks = p.landmarks.filter(point => point[3] <= 1.5)
      .map(([u, v, z]) => [u, v, z * size]);
    o.depthSource = depth.origin || 'estimated';
    addSurface(views, o);
    if (progress && views.length >= 2 && (views.length === 2 || views.length % 5 === 0))
      await progress(views, size);
  }
  if (views.length < 2)
    throw new DepthCalibrationError('Fewer than two keyframes have a reliable depth calibration');
  return { views, size };
}
export async function matchesVideo(blob, expected) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') === expected;
}
export async function openMovie(url, expectedHash) {
  // The preset clips are short. One download avoids a remote range request on every keyframe seek.
  let local = url;
  if (!url.startsWith('blob:')) {
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw Error(`Could not fetch the survey video (${response.status})`);
    const blob = await response.blob();
    if (expectedHash && !(await matchesVideo(blob, expectedHash)))
      throw Error('Survey video does not match the registered source');
    local = URL.createObjectURL(blob);
  }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error('Timed out decoding the survey video')), 30000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        ok();
      };
      video.onerror = () => {
        clearTimeout(timer);
        fail(Error('Could not decode the survey video'));
      };
      video.src = local;
    });
    return video;
  } catch (e) {
    if (local !== url) URL.revokeObjectURL(local);
    throw e;
  }
}
export function releaseMovie(video) {
  if (!video) return;
  const src = video.src;
  video.removeAttribute('src');
  video.load();
  if (src.startsWith('blob:')) URL.revokeObjectURL(src);
}
export async function buildVideoSet({
  video,
  log,
  preset,
  base,
  depth,
  fov,
  status,
  segment,
  supplied,
  maps = new Map(),
  sampleTime,
  startTime,
  requiredTimes = [],
  layerKeys = [],
  prepareSeg,
  sampled,
  progress,
  fixed,
  stopped,
}) {
  let frames = [],
    manifest;
  const movies = {};
  try {
    if (supplied) frames = supplied;
    else if (preset) {
      manifest = await (await fetch(new URL('set.json', base))).json();
      for (const clip of preset) {
        status(`Loading Goldberg ${clip}`);
        const source = manifest.videos[clip];
        const movie = await openMovie(source.url, source.layers?.length ? source.sha256 : undefined);
        movies[clip] = movie;
        const ids = manifest.sets[clip].cameras.filter((c) => c.kind === 'train').map((c) => c.frame);
        const chosen = await sampleVideo(movie, ids);
        for (const v of chosen) {
          v.clip = clip;
          v.id = `${clip}/${v.id}`;
        }
        frames.push(...chosen);
      }
    } else {
      video.pause();
      status('Selecting sharp, changing keyframes');
      frames = await sampleVideo(video, undefined, 24, sampleTime, startTime, requiredTimes);
    }
    for (const frame of frames) frame.layered = layerKeys.includes(frame.id);
    sampled?.(frames);
    const segmentFrame = async (im, key) => {
      const seg = await segment(im,key);
      return prepareSeg?.(seg,key) || seg;
    };
    if (fixed && !preset) {
      const { fixedSet } = await import('./fixed.js');
      return fixedSet(frames, {
        depth,
        segment: segmentFrame,
        fov,
        status,
        progress,
        maps,
        stopped,
      });
    }
    const loadDepth = async (im, id) => {
      if (!maps.has(id)) maps.set(id, await depth(im, id));
      return maps.get(id);
    };
    let partial;
    function keepPreview(warning = '') {
      const views = [];
      for (const view of partial.views) addSurface(views, { ...view });
      return { ...partial, views, warning };
    }
    if (progress && !supplied) {
      // Keep each solve in its own coordinate system. Reuse masks and depth for the final solve.
      const previewCount = Math.min(12, frames.length);
      const previewFrames = Array.from({ length: previewCount }, (_, i) =>
        frames[Math.round(i * (frames.length - 1) / Math.max(1, previewCount - 1))]);
      for (const count of [6, 12]) {
        if (count >= frames.length) break;
        // A clip can open on a near-static pan. Give the preview a chance to see the later baseline.
        const batch = Array.from({ length: count }, (_, i) =>
          previewFrames[Math.round(i * (previewCount - 1) / (count - 1))]);
        try {
          const poses = await trackFrames(batch, fov, log, status, segmentFrame, undefined, true);
          const result = await reconstruct(batch, poses, loadDepth, status);
          partial = { ...result, poses, frames: count, manifest };
          await progress(result.views);
        } catch (e) {
          if (!(e instanceof NoBaselineError || e instanceof DepthCalibrationError)) throw e;
        }
        if (partial) break;
      }
    }
    // Finish at a calibrated preview, including while the full batch is being masked.
    const finished = Symbol('finished');
    const report = (message) => {
      if (partial && stopped?.()) throw finished;
      status(message);
    };
    const publish = progress && (async (views, size) => {
      if (partial && views.length <= partial.views.length) return;
      if (await progress(views) !== false)
        partial = { views: views.slice(), size, poses, frames: frames.length, manifest };
    });
    let poses, result;
    try {
      poses = await trackFrames(frames, fov, log, report, segmentFrame);
      result = await reconstruct(frames, poses, loadDepth, report, publish);
    } catch (e) {
      if (e === finished) return keepPreview();
      if (e instanceof NoBaselineError && partial) return keepPreview(e.message);
      if (!(e instanceof DepthCalibrationError)) throw e;
      status('Checking alternative starting pairs against their image depth');
      const accept = async (i, j, pairs) => {
        for (const [side, index] of [i, j].entries()) {
          const frame = frames[index],
            d = await loadDepth(frame.im, frame.id),
            k = side * 3;
          const samples = pairs.map((p) => [
            d.d[
              Math.min(d.h - 1, Math.floor(p[k + 1] * d.h)) * d.w + Math.min(d.w - 1, Math.floor(p[k] * d.w))
            ],
            p[k + 2],
          ]);
          if (!calibrate(samples)) return false;
        }
        return true;
      };
      try {
        poses = await trackFrames(frames, fov, log, report, segmentFrame, accept);
        result = await reconstruct(frames, poses, loadDepth, report, publish);
      } catch (retry) {
        if (retry === finished) return keepPreview();
        if (partial && (retry instanceof NoBaselineError || retry instanceof DepthCalibrationError))
          return keepPreview(retry.message);
        throw retry;
      }
    }
    let reliability;
    if (preset === 'A') {
      const r = await fetch(new URL('browser-benchmark.json', base)).catch(() => null);
      if (r?.ok) reliability = (await r.json()).reliability;
    }
    return { ...result, poses, frames: frames.length, manifest, reliability };
  } finally {
    for (const v of Object.values(movies)) releaseMovie(v);
  }
}
