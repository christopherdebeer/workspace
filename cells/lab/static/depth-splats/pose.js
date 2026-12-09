// Camera-to-world rotations (row-major) and camera centres. Image axes are right, down, forward.
export const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const scale = (a, k) => a.map((x) => x * k);
export const unit = (a) => scale(a, 1 / (Math.hypot(...a) || 1));
export const tr = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const mv = (m, v) => [0, 3, 6].map((i) => m[i] * v[0] + m[i + 1] * v[1] + m[i + 2] * v[2]);
export const mm = (a, b) => tr([0, 3, 6].flatMap((i) => mv(a, tr(b).slice(i, i + 3))));
export const median = (v) => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : NaN);
export function inverse3(m, b) {
  const [a, d, c] = [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9)];
  const u = cross(d, c),
    v = cross(c, a),
    w = cross(a, d),
    det = dot(a, u);
  if (Math.abs(det) < 1e-12) return null;
  return scale(mv(tr([...u, ...v, ...w]), b), 1 / det);
}
export function project(p, X) {
  const q = mv(tr(p.R), sub(X, p.C));
  return [q[0] / q[2], q[1] / q[2], q[2]];
}
export function triangulate(obs) {
  // Closest point to all world-space observation rays.
  const A = Array(9).fill(0),
    b = [0, 0, 0];
  for (const [p, xy] of obs) {
    const d = unit(mv(p.R, [...xy, 1]));
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const k = identity[i * 3 + j] - d[i] * d[j];
        A[i * 3 + j] += k;
        b[i] += k * p.C[j];
      }
  }
  return inverse3(A, b);
}
export function eigen(cv, A, n) {
  const a = cv.matFromArray(n, n, cv.CV_64F, A),
    values = new cv.Mat(),
    vectors = new cv.Mat();
  try {
    cv.eigen(a, values, vectors);
    return Array.from(vectors.data64F);
  } finally {
    a.delete();
    values.delete();
    vectors.delete();
  }
}
function epipolar(cv, pairs) {
  const M = Array(81).fill(0);
  for (const [[x, y], [u, v]] of pairs) {
    const r = [u * x, u * y, u, v * x, v * y, v, x, y, 1];
    for (let i = 0; i < 9; i++) for (let j = 0; j <= i; j++) M[9 * i + j] += r[i] * r[j];
  }
  for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) M[9 * j + i] = M[9 * i + j];
  return eigen(cv, M, 9).slice(-9);
}
export function seedPose(cv, pairs, f) {
  if (pairs.length < 40) return null;
  // Symmetric epipolar error in normalized image space. Fixed seed makes repeats comparable.
  let state = 1871,
    best = [],
    limit = 750;
  const tol = (1.6 / f) ** 2;
  const random = (n) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  };
  for (let k = 0; k < limit; k++) {
    const sample = new Set();
    while (sample.size < 8) sample.add(random(pairs.length));
    const E = epipolar(
        cv,
        Array.from(sample, (i) => pairs[i]),
      ),
      Et = tr(E),
      inliers = [];
    for (let i = 0; i < pairs.length; i++) {
      const [a, b] = pairs[i],
        l = mv(E, [...a, 1]),
        r = mv(Et, [...b, 1]);
      if ((l[0] * b[0] + l[1] * b[1] + l[2]) ** 2 < tol * (l[0] ** 2 + l[1] ** 2 + r[0] ** 2 + r[1] ** 2))
        inliers.push(i);
    }
    if (inliers.length > best.length) {
      best = inliers;
      limit = Math.min(
        limit,
        Math.max(40, Math.ceil(Math.log(0.001) / Math.log(1 - (best.length / pairs.length) ** 8))),
      );
    }
  }
  if (best.length < 35) return null;
  const E = epipolar(
      cv,
      best.map((i) => pairs[i]),
    ),
    vt = eigen(cv, mm(tr(E), E), 3);
  const v1 = vt.slice(0, 3),
    v2 = vt.slice(3, 6),
    u1 = unit(mv(E, v1)),
    u2 = unit(mv(E, v2)),
    u3 = cross(u1, u2);
  const U = tr([...u1, ...u2, ...u3]),
    Vt = [...v1, ...v2, ...cross(v1, v2)],
    W = [0, -1, 0, 1, 0, 0, 0, 0, 1];
  const anchor = { R: identity, C: [0, 0, 0] };
  let winner = null;
  for (const turn of [W, tr(W)])
    for (const sign of [-1, 1]) {
      const R = tr(mm(mm(U, turn), Vt)),
        p = { R, C: mv(R, scale(u3, sign)) },
        angles = [],
        valid = [];
      let usable = 0;
      for (const i of best) {
        const [a, b] = pairs[i],
          d1 = unit([...a, 1]),
          d2 = unit(mv(R, [...b, 1]));
        const X = triangulate([
          [anchor, a],
          [p, b],
        ]);
        if (!X) continue;
        const qa = project(anchor, X),
          qb = project(p, X);
        if (
          qa[2] <= 0 ||
          qb[2] <= 0 ||
          Math.hypot(qa[0] - a[0], qa[1] - a[1], qb[0] - b[0], qb[1] - b[1]) * f > 4
        )
          continue;
        if (
          dot(d1, d2) <= 0.99992 &&
          Math.max(Math.hypot(qa[0] - a[0], qa[1] - a[1]), Math.hypot(qb[0] - b[0], qb[1] - b[1])) * f <= 2
        )
          usable++;
        angles.push((Math.acos(Math.min(1, dot(d1, d2))) * 180) / Math.PI);
        valid.push(i);
      }
      if (!winner || valid.length > winner.valid.length) winner = { p, valid, usable, angle: median(angles) };
    }
  return winner.usable >= 24 &&
    winner.valid.length >= 35 &&
    winner.angle > 1.6 &&
    winner.valid.length > best.length * 0.45
    ? winner
    : null;
}
export function calibrate(samples) {
  // A positive inverse-depth slope and a robust residual measured on the landmark depths.
  if (samples.length < 12) return null;
  const tol = 0.035 * median(samples.map((p) => p[1]));
  let best = [];
  for (let k = 0; k < 300; k++) {
    const [x, y] = samples[(k * 1777 + 3) % samples.length],
      [u, v] = samples[(k * k * 101 + 17) % samples.length];
    const a = (v - y) / (u - x),
      b = y - a * x;
    if (!(a > 0 && Number.isFinite(b))) continue;
    const inliers = samples.filter(([d, q]) => Math.abs(a * d + b - q) < tol);
    if (inliers.length > best.length) best = inliers;
  }
  if (best.length < 10 || best.length < samples.length * 0.2) return null;
  const mx = best.reduce((s, p) => s + p[0], 0) / best.length,
    my = best.reduce((s, p) => s + p[1], 0) / best.length;
  const a =
    best.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / best.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  return a > 0 && Number.isFinite(a) ? { a, b: my - a * mx, inliers: best.length } : null;
}
