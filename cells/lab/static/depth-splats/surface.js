import { calibrate, median, mm, mv, sub, tr, scale } from './pose.js';
import { staticMask, movingClass, sampleGrid } from './segment.js';
import { lift, project } from './objects.js';
// earlier: frames already placed. A frame's depth is relative (inverse depth up to a scale and shift), fitted at first
// to the landmarks its camera tracked. Those often span a narrow range of depths, and then the fit is loose far away:
// the back wall swings by a factor of two from one frame to the next. Where earlier frames exist, their static pixels,
// carried into this frame through their own depth, give thousands of samples across the whole room, and the fit
// is taken from those instead, so every frame agrees with the ones before it.
export function calibratedFrame(frame, pose, depth, worldScale, earlier = []) {
  const aspect = frame.im.width / frame.im.height,
    w = Math.max(8, Math.round(320 * Math.min(1, aspect))),
    h = Math.max(8, Math.round(320 * Math.min(1, 1 / aspect)));
  const sample = (u, v) =>
    depth.d[
      Math.min(depth.h - 1, Math.floor(v * depth.h)) * depth.w +
        Math.min(depth.w - 1, Math.floor(u * depth.w))
    ];
  const valid = staticMask(frame.seg, w, h),
    view = {
      w,
      h,
      aspect,
      pose: { R: [pose.R.slice(0, 3), pose.R.slice(3, 6), pose.R.slice(6, 9)], t: scale(pose.C, worldScale), f: pose.fov, s: 1 },
    };
  const fit = alignedFit(view, valid, sample, worldScale, earlier) || calibrate(pose.landmarks.map(([u, v, z]) => [sample(u, v), 1 / z]));
  if (!fit) return null;
  const z = new Float32Array(w * h),
    classes = new Uint8Array(w * h),
    actorZ = new Float32Array(w * h),
    photoZ = new Float32Array(w * h);
  const maxZ = 10 * median(pose.landmarks.map((p) => p[2]));
  for (let i = 0; i < z.length; i++) {
    const u = ((i % w) + 0.5) / w,
      v = (Math.floor(i / w) + 0.5) / h,
      q = (fit.a * sample(u, v) + fit.b) * (fit.bend ? Math.exp(bendAt(fit.bend, u, v)) : 1);
    if (!(q > 1 / maxZ)) valid[i] = 0;
    z[i] = valid[i] ? worldScale / q : 1;
    classes[i] = frame.seg.ids[Math.floor(v * frame.seg.h) * frame.seg.w + Math.floor(u * frame.seg.w)];
    photoZ[i] = q > 1 / maxZ ? worldScale / q : worldScale * maxZ;
    if (q > 1 / maxZ && movingClass(frame.seg.names[classes[i]])) actorZ[i] = worldScale / q;
  }
  return {
    w,
    h,
    aspect,
    z,
    classes,
    // (which object each pixel belongs to: 0 none, k the frame's k-th, of class seg.objects[k - 1])
    objects: frame.seg.inst ? sampleGrid(frame.seg.inst, frame.seg, w, h) : null,
    actorZ,
    photoZ,
    valid,
    pose: view.pose,
    fit,
    sourceFrame: frame.id,
  };
}
function alignedFit(view, valid, sample, worldScale, earlier) {
  const pairs = [];
  for (const b of earlier.slice(-8)) {
    const step = Math.max(1, Math.round(Math.sqrt((b.w * b.h * Math.min(8, earlier.length)) / 6000)));
    for (let y = step >> 1; y < b.h; y += step)
      for (let x = step >> 1; x < b.w; x += step) {
        const j = y * b.w + x;
        if (!b.valid[j] || (b.violations && b.violations[j] >= 2 && b.violations[j] > (b.support?.[j] || 0))) continue;
        const q = project(view, lift(b, j));
        if (!q || !valid[q.i]) continue;
        const u = ((q.i % view.w) + 0.5) / view.w, v = (Math.floor(q.i / view.w) + 0.5) / view.h;
        pairs.push([sample(u, v), worldScale / q.z, u, v]);
      }
  }
  if (pairs.length < 200) return null;
  const fit = calibrate(pairs);
  if (!fit || fit.inliers < 0.3 * pairs.length) return null;
  return { ...fit, aligned: pairs.length, bend: fitBend(pairs, fit) };
}
// ─── bend. Relative depth models bend a frame's surfaces differently from one frame to the next (a wall bowed by
// ±10–25%), which a single scale and shift can't undo. A smooth multiplicative correction of inverse depth, a coarse
// grid across the frame, is fitted to the same samples, ignoring those another surface hides. Offline, on the café
// clip, it took the share of pixels on which frames agree within 5% from 86% to 94%, with the photographs agreeing
// better too (devtools/depth-splats/refine-offline.py).
const BW = 8, BH = 4;
function bendWeights(u, v) {
  const x = Math.min(BW - 1.0001, Math.max(0, u * (BW - 1))), y = Math.min(BH - 1.0001, Math.max(0, v * (BH - 1))),
    i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * BW + i;
  return [[k, (1 - fx) * (1 - fy)], [k + 1, fx * (1 - fy)], [k + BW, (1 - fx) * fy], [k + BW + 1, fx * fy]];
}
export function bendAt(bend, u, v) {
  let r = 0;
  for (const [k, w] of bendWeights(u, v)) r += bend[k] * w;
  return r;
}
function fitBend(pairs, fit) {
  const n = BW * BH;
  let bend = new Float64Array(n);
  for (const keep of [0.25, 0.08]) {
    const A = Array.from({ length: n }, () => new Float64Array(n)), b = new Float64Array(n);
    let used = 0;
    for (const [d, target, u, v] of pairs) {
      const q = fit.a * d + fit.b;
      if (!(q > 0 && target > 0)) continue;
      const r = Math.log(target / q);
      if (Math.abs(r - bendAt(bend, u, v)) > keep) continue;
      const W = bendWeights(u, v);
      for (const [k, w] of W) {
        b[k] += w * r;
        for (const [l, x] of W) A[k][l] += w * x;
      }
      used++;
    }
    if (used < 200) return null;
    // (pulled gently towards no bend, and firmly towards a smooth one)
    const ridge = (0.05 * used) / n, smooth = (0.5 * used) / n;
    for (let k = 0; k < n; k++) {
      A[k][k] += ridge;
      const x = k % BW, y = (k / BW) | 0;
      for (const l of [x + 1 < BW ? k + 1 : -1, y + 1 < BH ? k + BW : -1])
        if (l >= 0) { A[k][k] += smooth; A[l][l] += smooth; A[k][l] -= smooth; A[l][k] -= smooth; }
    }
    bend = solve(A, b);
    if (!bend) return null;
  }
  return Float32Array.from(bend, (x) => Math.max(-0.4, Math.min(0.4, x)));
}
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return Float64Array.from(M, (row, i) => row[n] / row[i]);
}
const sampledColors = new WeakMap();
function colors(o) {
  let rgb = sampledColors.get(o.im);
  if (!rgb) {
    const c = Object.assign(document.createElement('canvas'), { width: o.w, height: o.h });
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(o.im, 0, 0, o.w, o.h);
    rgb = g.getImageData(0, 0, o.w, o.h).data;
    sampledColors.set(o.im, rgb);
  }
  return rgb;
}
function vote(a, b, direction = 1) {
  const Br = tr(b.pose.R.flat()),
    R = mm(Br, a.pose.R.flat()),
    t = scale(mv(Br, sub(a.pose.t, b.pose.t)), 1 / b.pose.s),
    s = a.pose.s / b.pose.s;
  const ka = 2 * Math.tan((a.pose.f * Math.PI) / 360),
    kb = 2 * Math.tan((b.pose.f * Math.PI) / 360);
  const baseline = Math.hypot(...t);
  const compareColor = a.appearanceSupport && a.im && b.im && a.sourceClip === b.sourceClip && a.sourceFrame !== b.sourceFrame;
  const A = compareColor && colors(a),
    B = compareColor && colors(b);
  for (let i = 0; i < a.z.length; i++) {
    if (!a.valid[i]) continue;
    const z = a.z[i] * s,
      x = (((i % a.w) + 0.5) / a.w - 0.5) * ka * z,
      y = (((Math.floor(i / a.w) + 0.5) / a.h - 0.5) * ka * z) / a.aspect;
    const d = R[6] * x + R[7] * y + R[8] * z + t[2];
    if (d <= 0) continue;
    const u = Math.floor((0.5 + (R[0] * x + R[1] * y + R[2] * z + t[0]) / (kb * d)) * b.w),
      v = Math.floor((0.5 + (b.aspect * (R[3] * x + R[4] * y + R[5] * z + t[1])) / (kb * d)) * b.h);
    if (u < 0 || v < 0 || u >= b.w || v >= b.h) continue;
    const j = v * b.w + u;
    if (!b.valid[j]) continue;
    const err = d / b.z[j] - 1;
    if (Math.abs(err) < 0.03) {
      a.support[i] += direction;
      a.agreement[i] += direction * (1 - Math.abs(err) / 0.03);
      if (compareColor && baseline > 0.012 * d) {
        const x = 4 * i,
          y = 4 * j;
        if (
          Math.max(Math.abs(A[x] - B[y]), Math.abs(A[x + 1] - B[y + 1]), Math.abs(A[x + 2] - B[y + 2])) <= 14
        )
          a.appearanceSupport[i] += direction;
      }
    } else if (err < -0.05) a.violations[i] += direction;
  }
}
export function withdrawSurface(peers, o) {
  for (const v of peers) vote(v, o, -1);
}
export function addSurface(existing, o) {
  o.support = new Uint16Array(o.z.length);
  o.violations = new Uint16Array(o.z.length);
  o.agreement = new Float32Array(o.z.length);
  if (o.checkAppearance) o.appearanceSupport = new Uint16Array(o.z.length);
  for (const v of existing) {
    vote(o, v);
    vote(v, o);
  }
  existing.push(o);
}
export function evidenceTexture(o) {
  const data = new Uint8Array(o.w * o.h * 4);
  for (let i = 0; i < o.z.length; i++) {
    const n = o.support?.[i] || 0,
      v = o.violations?.[i] || 0;
    data[4 * i] = Math.min(255, n);
    data[4 * i + 1] = o.fillConfidence ? o.fillConfidence[i] : n ? Math.round((255 * o.agreement[i]) / n) : 0;
    data[4 * i + 2] = v >= 2 && v > n ? 255 : Math.min(127,o.appearanceSupport?.[i] || 0);
    data[4 * i + 3] = o.valid ? o.valid[i] : 255;
  }
  return data;
}
