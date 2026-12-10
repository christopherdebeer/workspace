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
  const fit = alignedFit(view, valid, sample, worldScale, earlier, frame.im) || calibrate(pose.landmarks.map(([u, v, z]) => [sample(u, v), 1 / z]));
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
function alignedFit(view, valid, sample, worldScale, earlier, im) {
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
  // (the photographic term, photoSamples, is off: fitted frame by frame against earlier frames only, it bought
  // photographic agreement at the cost of depth agreement, 91% -> 85% on the café clip; it waits for a joint fit)
  return { ...fit, aligned: pairs.length, bend: fitBend(pairs, fit, PHOTO ? photoSamples(view, valid, sample, fit, im, earlier, worldScale) : null) };
}
// ─── bend. Relative depth models bend a frame's surfaces differently from one frame to the next (a wall bowed by
// ±10–25%), which a single scale and shift can't undo. A smooth multiplicative correction of inverse depth, a coarse
// grid across the frame, is fitted to the same samples, ignoring those another surface hides. Offline, on the café
// clip, it took the share of pixels on which frames agree within 5% from 86% to 94%, with the photographs agreeing
// better too (devtools/depth-splats/refine-offline.py).
const BW = 8, BH = 4, PHOTO = false;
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
// The photographs steer the bend too: a pixel carried through its depth into an earlier frame should land on the same
// grey level there. Fitted to depth agreement alone, frames came to agree with each other but not with the pictures
// (offline the joint fit gained on both, devtools/depth-splats/refine-offline.py). Each sample keeps how its grey
// mismatch changes as its depth moves (a finite difference in log depth), for a few Gauss-Newton steps.
const greys = new WeakMap();
function grey(im, w, h) {
  const key = im, hit = greys.get(key);
  if (hit && hit.w === w && hit.h === h) return hit;
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, v = new Float32Array(w * h);
  for (let i = 0; i < v.length; i++) v[i] = (px[4 * i] + px[4 * i + 1] + px[4 * i + 2]) / 765;
  const out = { w, h, v };
  greys.set(key, out);
  return out;
}
function bilinear(G, u, v) {
  const x = Math.min(G.w - 1.001, Math.max(0, u * G.w - 0.5)), y = Math.min(G.h - 1.001, Math.max(0, v * G.h - 0.5)),
    i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * G.w + i;
  return (G.v[k] * (1 - fx) + G.v[k + 1] * fx) * (1 - fy) + (G.v[k + G.w] * (1 - fx) + G.v[k + G.w + 1] * fx) * fy;
}
function projectUV(o, p) {
  const R = o.pose.R, s = o.pose.s ?? 1, d = [p[0] - o.pose.t[0], p[1] - o.pose.t[1], p[2] - o.pose.t[2]];
  const x = (R[0][0] * d[0] + R[1][0] * d[1] + R[2][0] * d[2]) / s,
    y = (R[0][1] * d[0] + R[1][1] * d[1] + R[2][1] * d[2]) / s,
    z = (R[0][2] * d[0] + R[1][2] * d[1] + R[2][2] * d[2]) / s;
  if (z <= 0) return null;
  const k = 2 * Math.tan((o.pose.f * Math.PI) / 360), u = 0.5 + x / (z * k), v = 0.5 + (y * o.aspect) / (z * k);
  return u > 0.01 && v > 0.01 && u < 0.99 && v < 0.99 ? { u, v, z } : null;
}
function photoSamples(view, valid, sample, fit, im, earlier, worldScale) {
  if (!im || typeof OffscreenCanvas === 'undefined') return null;
  const refs = earlier.filter((b) => b.im).slice(-4);
  if (!refs.length) return null;
  const own = grey(im, 2 * view.w, 2 * view.h), out = [];
  for (let y = 1; y < view.h; y += 3)
    for (let x = 1; x < view.w; x += 3) {
      const i = y * view.w + x;
      if (!valid[i]) continue;
      const u = (x + 0.5) / view.w, v = (y + 0.5) / view.h, q0 = fit.a * sample(u, v) + fit.b;
      if (!(q0 > 0)) continue;
      out.push({ i, u, v, q0, g: bilinear(own, u, v) });
    }
  return { view, worldScale, refs, greys: refs.map((b) => grey(b.im, 2 * b.w, 2 * b.h)), samples: out };
}
// (each sample, at its current depth: its grey mismatch in each earlier frame that sees it unhidden, and the
// mismatch's change per unit of log depth)
function photoTerms(P, bend) {
  const terms = [], e = 0.02;
  for (const s of P.samples) {
    const z = P.worldScale / (s.q0 * Math.exp(bendAt(bend, s.u, s.v))); // (a fit's q is worldScale / depth)
    const p = lift(P.view, s.i, z), pa = lift(P.view, s.i, z * Math.exp(e)), pb = lift(P.view, s.i, z * Math.exp(-e));
    for (const [n, b] of P.refs.entries()) {
      const G = P.greys[n], c = projectUV(b, p), ca = projectUV(b, pa), cb = projectUV(b, pb);
      if (!c || !ca || !cb) continue;
      const j = Math.floor(c.v * b.h) * b.w + Math.floor(c.u * b.w);
      if (!b.valid[j] || c.z > 1.1 * b.z[j]) continue; // (hidden there, or a moving thing)
      const r = bilinear(G, c.u, c.v) - s.g,
        dr = (bilinear(G, ca.u, ca.v) - bilinear(G, cb.u, cb.v)) / (2 * e);
      terms.push([s.u, s.v, r, -dr]); // (bend raises inverse depth: log depth moves by −bend)
    }
  }
  return terms;
}
function fitBend(pairs, fit, P) {
  const n = BW * BH, GEO = 0.25, dGeo = 0.02, dPhoto = 0.05;
  let bend = new Float64Array(n);
  const steps = P ? [0.25, 0.08, 0.08, 0.08] : [0.25, 0.08];
  for (const keep of steps) {
    const A = Array.from({ length: n }, () => new Float64Array(n)), b = new Float64Array(n);
    let used = 0, weight = 0;
    const add = (u, v, r, J, w) => {
      const W = bendWeights(u, v);
      for (const [k, wk] of W) {
        b[k] += w * J * J * wk * r;
        for (const [l, wl] of W) A[k][l] += w * J * J * wk * wl;
      }
      weight += w;
    };
    // depth agreement: residual log(target / q) − bend, so the step solves for the bend directly
    for (const [d, target, u, v] of pairs) {
      const q = fit.a * d + fit.b;
      if (!(q > 0 && target > 0)) continue;
      const r = Math.log(target / q), res = r - bendAt(bend, u, v);
      if (Math.abs(res) > keep) continue;
      const w = (P ? GEO : 1) * Math.min(1, dGeo / Math.max(Math.abs(res), 1e-9));
      // (Gauss-Newton on the bend itself: target r, Jacobian 1, about the current bend)
      add(u, v, r, 1, w);
      used++;
    }
    if (used < 200) return null;
    if (P) {
      // photometric: r(bend + δ) ≈ r + J δ; solve for the new bend B = bend + δ: J·B = J·bend − r
      for (const [u, v, r, J] of photoTerms(P, bend)) {
        if (Math.abs(J) < 1e-6) continue;
        const w = Math.min(1, dPhoto / Math.max(Math.abs(r), 1e-9));
        add(u, v, bendAt(bend, u, v) - r / J, J, w);
      }
    }
    // (pulled gently towards no bend, and firmly towards a smooth one)
    const ridge = (0.05 * weight) / n, smooth = (0.5 * weight) / n;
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
