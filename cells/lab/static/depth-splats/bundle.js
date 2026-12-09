// Robust bundle adjustment. Eliminate the independent 3D point blocks before solving the camera system.
// The first camera fixes the world frame. LM damping handles the remaining monocular scale freedom.
import { tr, mv, mm, add, scale, identity, inverse3 } from './pose.js';
function rotation(w) {
  const a = Math.hypot(...w);
  if (a < 1e-12) return identity;
  const [x, y, z] = scale(w, 1 / a),
    c = Math.cos(a),
    s = Math.sin(a),
    d = 1 - c;
  return [
    c + x * x * d,
    x * y * d - z * s,
    x * z * d + y * s,
    y * x * d + z * s,
    c + y * y * d,
    y * z * d - x * s,
    z * x * d - y * s,
    z * y * d + x * s,
    c + z * z * d,
  ];
}
function cost(points, model, f) {
  let value = 0;
  for (const point of points)
    for (const o of point.obs) {
      const c = model[o.i],
        q = add(mv(c.R, point.X), c.t);
      const r = q[2] > 0 ? Math.hypot(o.x - (f * q[0]) / q[2], o.y - (f * q[1]) / q[2]) : 100;
      value += r < 1.5 ? (r * r) / 2 : 1.5 * (r - 0.75);
    }
  return value;
}
export async function bundle(tracker, order) {
  const { cv, frames, w, h } = tracker,
    indices = new Map(order.map((i, j) => [i, j]));
  let model = order.map((i) => {
      let p = frames[i].pose,
        R = tr(p.R);
      return { R, t: scale(mv(R, p.C), -1), fixed: !!frames[i].imu };
    }),
    f = tracker.f;
  const eligible = tracker.points.filter((p) => p.obs.size >= 3).sort((a, b) => b.obs.size - a.obs.size);
  let points = eligible.slice(0, 3600).map((p) => ({
    X: p.X,
    obs: Array.from(p.obs, ([i, k]) => ({
      i: indices.get(i),
      x: frames[i].pixels[k][0] - w / 2,
      y: frames[i].pixels[k][1] - h / 2,
    })),
  }));
  if (points.length < 25) return;
  const F = (order.length - 1) * 6,
    N = F + 1;
  let lambda = 0.001,
    base = cost(points, model, f);
  for (let iter = 0; iter < 40; iter++) {
    const H = new Float64Array(N * N),
      rhs = new Float64Array(N),
      blocks = [];
    for (const p of points) {
      const P = new Float64Array(9),
        v = new Float64Array(3),
        cross = new Map();
      for (const o of p.obs) {
        const c = model[o.i],
          q = add(mv(c.R, p.X), c.t),
          z = q[2];
        if (z <= 0) continue;
        const x = q[0] / z,
          y = q[1] / z,
          dx = o.x - f * x,
          dy = o.y - f * y,
          weight = Math.min(1, 1.5 / (Math.hypot(dx, dy) || 1)),
          a = f / z;
        const Ju = [-f * x * y, f * (1 + x * x), -f * y, a, 0, -a * x],
          Jv = [-f * (1 + y * y), f * x * y, f * x, 0, a, -a * y];
        const u = [0, 1, 2].map((j) => a * (c.R[j] - x * c.R[6 + j])),
          t = [0, 1, 2].map((j) => a * (c.R[3 + j] - y * c.R[6 + j]));
        const cols = o.i
          ? Array.from({ length: c.fixed ? 3 : 6 }, (_, j) => {
              const k = j + (c.fixed ? 3 : 0);
              return [(o.i - 1) * 6 + k, Ju[k], Jv[k]];
            })
          : [];
        cols.push([F, f * x, f * y]);
        for (let i = 0; i < 3; i++) {
          v[i] += weight * (u[i] * dx + t[i] * dy);
          for (let j = 0; j < 3; j++) P[3 * i + j] += weight * (u[i] * u[j] + t[i] * t[j]);
        }
        for (const [i, ci, di] of cols) {
          rhs[i] += weight * (ci * dx + di * dy);
          for (const [j, cj, dj] of cols) H[i * N + j] += weight * (ci * cj + di * dj);
          if (!cross.has(i)) cross.set(i, new Float64Array(3));
          const block = cross.get(i);
          for (let k = 0; k < 3; k++) block[k] += weight * (ci * u[k] + di * t[k]);
        }
      }
      for (let j = 0; j < 3; j++) P[4 * j] += lambda * (P[4 * j] + 1);
      const inv = [0, 1, 2].flatMap((i) => inverse3(P, identity.slice(3 * i, 3 * i + 3)) || [0, 0, 0]),
        rows = Array.from(cross),
        pv = mv(inv, v);
      for (const [i, c] of rows) {
        const z = mv(inv, c);
        rhs[i] -= c[0] * pv[0] + c[1] * pv[1] + c[2] * pv[2];
        for (const [j, d] of rows) H[i * N + j] -= z[0] * d[0] + z[1] * d[1] + z[2] * d[2];
      }
      blocks.push({ inv, rows, v });
    }
    for (let i = 0; i < N; i++) H[i * N + i] += lambda * (Math.max(1, H[i * N + i]) + 1);
    const A = cv.matFromArray(N, N, cv.CV_64F, H),
      b = cv.matFromArray(N, 1, cv.CV_64F, rhs),
      delta = new cv.Mat();
    let d;
    try {
      if (cv.solve(A, b, delta, cv.DECOMP_CHOLESKY)) d = Array.from(delta.data64F);
    } finally {
      A.delete();
      b.delete();
      delta.delete();
    }
    if (!d) {
      lambda *= 4;
      continue;
    }
    const next = model.map((c, i) => {
      if (!i) return c;
      const k = (i - 1) * 6,
        r = rotation(d.slice(k, k + 3));
      return { ...c, R: mm(r, c.R), t: add(mv(r, c.t), d.slice(k + 3, k + 6)) };
    });
    const nextPoints = points.map((p, i) => {
      const { inv, rows, v } = blocks[i];
      for (const [j, c] of rows) for (let k = 0; k < 3; k++) v[k] -= c[k] * d[j];
      return { ...p, X: add(p.X, mv(inv, v)) };
    });
    const nf = f * Math.exp(d[F]),
      value = cost(nextPoints, next, nf);
    if (value < base && nf > 0.4 * w && nf < 4 * w) {
      const gain = (base - value) / base;
      model = next;
      points = nextPoints;
      f = nf;
      base = value;
      lambda = Math.max(1e-7, lambda * 0.4);
      if (gain < 1e-7) break;
    } else lambda *= 5;
    await new Promise((r) => setTimeout(r, 0));
  }
  tracker.f = f;
  order.forEach((id, k) => {
    const v = frames[id],
      c = model[k],
      R = tr(c.R);
    v.pose = { R, C: scale(mv(R, c.t), -1) };
    v.xy = v.pixels.map(([x, y]) => [(x - w / 2) / f, (y - h / 2) / f]);
  });
}
