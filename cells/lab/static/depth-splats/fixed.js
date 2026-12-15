import { pixels } from './capture.js';
import { staticMask, movingClass, sampleGrid } from './segment.js';
import { calibrate } from './pose.js';

// A locked shot can reveal background through motion but cannot triangulate it.
// Keep a common image plane and align relative inverse depth on unchanged areas.
// Do not award multi-camera support for repeated pixels.
export async function fixedSet(frames, { depth, segment, fov, status, progress, maps, stopped }) {
  const views = [],
    poses = [],
    first = frames[0]?.im;
  if (!first) throw Error('No usable frames');
  const aspect = first.width / first.height,
    w = Math.max(8, Math.round(320 * Math.min(1, aspect))),
    h = Math.max(8, Math.round(w / aspect));
  let anchor;
  for (const frame of frames) {
    if (views.length >= 2 && stopped?.()) break;
    status('Checking fixed camera · ' + (poses.length + 1) + ' / ' + frames.length);
    frame.seg ??= await segment(pixels(frame.im, frame.im.width, frame.im.height), frame.id);
    const seg = frame.seg,
      valid = staticMask(seg, w, h),
      rgba = pixels(frame.im, w, h).data;
    const gray = Float32Array.from(
      valid,
      (_, i) => (rgba[4 * i] + 2 * rgba[4 * i + 1] + rgba[4 * i + 2]) / 4,
    );
    const pairs = [];
    if (anchor) {
      let aa = 0,
        bb = 0,
        ab = 0,
        n = 0;
      for (let i = w + 1; i < gray.length; i++) {
        if (i % w === 0 || !valid[i] || !anchor.valid[i]) continue;
        for (const j of [i - 1, i - w]) {
          if (!valid[j] || !anchor.valid[j]) continue;
          let a = gray[i] - gray[j],
            b = anchor.gray[i] - anchor.gray[j];
          aa += a * a;
          bb += b * b;
          ab += a * b;
          n++;
        }
        if (i % 11 === 0 && Math.abs(gray[i] - anchor.gray[i]) < 18) pairs.push(i);
      }
      if (n < 0.15 * w * h || ab / Math.sqrt(aa * bb || 1) < 0.6) {
        poses.push(null);
        continue;
      }
    }
    if (!maps.has(frame.id)) maps.set(frame.id, await depth(frame.im, frame.id));
    const d = maps.get(frame.id),
      raw = gray.map(
        (_, i) =>
          d.d[
            Math.floor(((Math.floor(i / w) + 0.5) * d.h) / h) * d.w + Math.floor((((i % w) + 0.5) * d.w) / w)
          ],
      );
    const sorted = raw.slice().sort(),
      lo = sorted[Math.floor(0.01 * raw.length)],
      hi = sorted[Math.floor(0.99 * raw.length)];
    const inv = raw.map((v) => (1 + 5 * Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)))) / 6);
    let fit = anchor ? calibrate(pairs.map((i) => [inv[i], 1 / anchor.z[i]])) : null;
    if (anchor && !fit) {
      if (!pairs.length) {
        poses.push(null);
        continue;
      }
      const ratios = pairs.map((i) => 1 / (anchor.z[i] * inv[i])).sort((a, b) => a - b);
      fit = { a: ratios[ratios.length >> 1], b: 0 };
    }
    const z = inv.map((v) => 1 / Math.max(0.08, fit ? fit.a * v + fit.b : v)),
      photoZ = z.slice();
    const classes = Uint8Array.from(
      valid,
      (_, i) =>
        seg.ids[
          Math.floor(((Math.floor(i / w) + 0.5) * seg.h) / h) * seg.w +
            Math.floor((((i % w) + 0.5) * seg.w) / w)
        ],
    );
    const actorZ = z.map((v, i) => (movingClass(seg.names[classes[i]]) ? v : 0));
    if (!anchor) anchor = { gray, valid, z };
    else for (const i of pairs) z[i] = anchor.z[i];
    const pose = {
      R: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      t: [0, 0, 0],
      s: 1,
      f: fov,
    };
    views.push({
      w,
      h,
      aspect,
      z,
      photoZ,
      actorZ,
      valid,
      classes,
      classNames: seg.names,
      objects: seg.inst ? sampleGrid(seg.inst, seg, w, h) : null,
      objectClasses: seg.objects || [],
      pose,
      im: frame.im,
      kind: 'observed',
      fixed: true,
      sourceTime: frame.t,
      sourceFrame: frame.id,
      depthSource: d.origin || 'estimated',
    });
    poses.push(pose);
    if (progress && (views.length === 2 || views.length % 5 === 0)) await progress(views);
  }
  if (views.length < 2)
    throw Error('No consistent fixed background. Use moving-camera tracking or a longer locked shot.');
  return {
    views,
    poses,
    frames: poses.length,
    warning:
      'Fixed camera · relative depth only. ' +
      (poses.length - views.length) +
      ' inconsistent frames skipped.',
  };
}
