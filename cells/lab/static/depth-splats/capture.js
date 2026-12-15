import { staticMask } from './segment.js';
import { Tracker, loadCV } from './tracker.js';
import { mm } from './pose.js';
export function canvas(w, h) {
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}
export function pixels(source, w, h) {
  const c = canvas(w, h),
    x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(source, 0, 0, w, h);
  return x.getImageData(0, 0, w, h);
}
export function seekVideo(video, t) {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 1e-5 && video.readyState >= 2 && !video.seeking) {
      resolve();
      return;
    }
    const finish = (e) => {
      clearTimeout(timer);
      video.removeEventListener('seeked', ok);
      video.removeEventListener('error', bad);
      e ? reject(e) : resolve();
    };
    const ok = () => finish(),
      bad = () => finish(Error('Could not decode video frame'));
    const timer = setTimeout(bad, 12000);
    video.addEventListener('seeked', ok);
    video.addEventListener('error', bad);
    video.currentTime = t;
  });
}
export function motionOrientation(log, t) {
  if (!log?.frames?.length || log.video?.facingMode === 'user') return null;
  const media = log.frames[0][1] + t,
    nearest = log.frames.reduce((a, b) => (Math.abs(b[1] - media) < Math.abs(a[1] - media) ? b : a)),
    time = nearest[0];
  if (!Number.isFinite(time) || Math.abs(nearest[1] - media) > 0.15) return null;
  const rows = log.orientation || [],
    s = rows.length && rows.reduce((a, b) => (Math.abs(b[0] - time) < Math.abs(a[0] - time) ? b : a));
  if (!s || Math.abs(s[0] - time) > 120 || s.slice(1, 4).some((v) => !Number.isFinite(v))) {
    const rows = log.motion;
    if (!rows?.length || rows[0][0] > 150) return null;
    let R = [1, 0, 0, 0, 1, 0, 0, 0, 1],
      last = rows[0][0];
    for (const r of rows) {
      const end = Math.min(time, r[0]),
        dt = ((end - last) * Math.PI) / 180000;
      if (end - last > 150 || r.slice(1, 4).some((v) => !Number.isFinite(v))) return null;
      const w = [r[2] * dt, r[3] * dt, r[1] * dt],
        angle = Math.hypot(...w);
      if (angle) {
        const [x, y, z] = w.map((v) => v / angle),
          c = Math.cos(angle),
          s = Math.sin(angle),
          d = 1 - c;
        R = mm(R, [
          c + x * x * d,
          x * y * d - z * s,
          x * z * d + y * s,
          y * x * d + z * s,
          c + y * y * d,
          y * z * d - x * s,
          z * x * d - y * s,
          z * y * d + x * s,
          c + z * z * d,
        ]);
      }
      last = end;
      if (end === time) break;
    }
    if (time - last > 120) return null;
    const theta = (-(log.screen_angle_deg || 0) * Math.PI) / 180,
      c = Math.cos(theta),
      d = Math.sin(theta);
    return mm(R, [c, d, 0, d, -c, 0, 0, 0, -1]);
  }
  const [a, b, g, d] = [...s.slice(1, 4), -(log.screen_angle_deg || 0)].map((x) => (x * Math.PI) / 180);
  const rz = (t) => [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1];
  return mm(
    mm(
      mm(mm(rz(a), [1, 0, 0, 0, Math.cos(b), -Math.sin(b), 0, Math.sin(b), Math.cos(b)]), [
        Math.cos(g),
        0,
        Math.sin(g),
        0,
        1,
        0,
        -Math.sin(g),
        0,
        Math.cos(g),
      ]),
      rz(d),
    ),
    [1, 0, 0, 0, -1, 0, 0, 0, -1],
  );
}
export async function sampleVideo(video, frames, fps = 24, sampleTime = (t) => t, startTime = 0, requiredTimes = []) {
  if (!Number.isFinite(video.duration) || video.duration <= 0)
    throw Error('Record a take before tracking a live camera.');
  const copy = () => {
    const w = Math.max(
        2,
        Math.round(video.videoWidth * Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))),
      ),
      c = canvas(w, Math.round((w * video.videoHeight) / video.videoWidth));
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return c;
  };
  const out = [];
  if (frames) {
    for (const id of frames) {
      await seekVideo(video, (id + 0.5) / fps);
      out.push({ id, t: id / fps, im: copy() });
    }
    return out;
  }
  const end = video.duration,
    duration = end - startTime,
    step = Math.max(0.125, duration / 220),
    spacing = Math.max(0.25, duration / 45);
  const thumb = canvas(64, 36),
    context = thumb.getContext('2d', { willReadFrequently: true });
  let last = null,
    best = null,
    windowIndex = -1;
  function commit() {
    if (best) {
      out.push({ id: best.t, t: best.t, im: best.im });
      last = best;
      best = null;
    }
  }
  for (let requested = startTime; requested < end; requested += step) {
    const t = sampleTime(requested);
    if (t < startTime) continue;
    const index = Math.floor((t - startTime) / spacing);
    if (index !== windowIndex) {
      commit();
      windowIndex = index;
    }
    if (last && t - last.t < spacing) continue;
    await seekVideo(video, t);
    context.drawImage(video, 0, 0, 64, 36);
    const a = context.getImageData(0, 0, 64, 36).data,
      g = new Float32Array(64 * 36);
    if (!last && !a.some((value, i) => i % 4 === 3 && value)) continue;
    let sharp = 0,
      diff = 0;
    for (let i = 0; i < g.length; i++) {
      g[i] = (a[4 * i] + 2 * a[4 * i + 1] + a[4 * i + 2]) / 4;
      if (i >= 64 && i % 64) sharp += Math.abs(2 * g[i] - g[i - 1] - g[i - 64]);
      if (last) diff += Math.abs(last.g[i] - g[i]);
    }
    const change = diff / g.length;
    if (last && (change < 0.8 || (change < 4 && t - last.t < Math.max(1.3, spacing * 2)))) continue;
    if (!best || sharp > best.sharp) best = { t, sharp, g, im: copy() };
  }
  commit();
  for (const t of requiredTimes) {
    if (t < startTime || t >= end || out.some(frame => frame.t === t)) continue;
    await seekVideo(video, t);
    out.push({ id: t, t, im: copy() });
  }
  return out.sort((a, b) => a.t - b.t);
}
export async function trackFrames(frames, fov, log, status, segmentFrame, acceptSeed, allPairs = false) {
  if (frames.length < 2) throw Error('At least two distinct frames are needed.');
  await loadCV();
  const im = frames[0].im,
    w = Math.max(2, Math.round(im.width * Math.min(1, 1024 / Math.max(im.width, im.height)))),
    h = Math.round((w * frames[0].im.height) / frames[0].im.width),
    tracker = new Tracker(window.cv, w, h, fov);
  try {
    for (const [i, frame] of frames.entries()) {
      status(`Masking and tracking frame ${i + 1} / ${frames.length}`);
      const image = pixels(frame.im, w, h);
      frame.seg ??= await segmentFrame(image, frame.id);
      tracker.add(image, staticMask(frame.seg, w, h), frame.id, motionOrientation(log, frame.t));
    }
    return await tracker.solve(status, acceptSeed, allPairs);
  } finally {
    tracker.close();
  }
}
