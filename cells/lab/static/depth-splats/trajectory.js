import { add, sub, tr, mm, mv, scale, dot, median } from './pose.js';
export function trajectory(rows, train) {
  const pairs = rows.flatMap((r, i) => (r ? [[r, train[i]]] : []));
  if (pairs.length < 3) throw Error('Too few registered cameras to align');
  const X = pairs.map(([p]) => p.C),
    Y = pairs.map(([, c]) => scale(mv(tr(c.R), c.t), -1)),
    mean = (pts) => scale(pts.reduce(add), 1 / pts.length),
    a = mean(X),
    b = mean(Y),
    H = Array(9).fill(0);
  X.forEach((x, k) => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) H[3 * i + j] += (x[i] - a[i]) * (Y[k][j] - b[j]);
  });
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = H;
  const A = [
    xx + yy + zz,
    yz - zy,
    zx - xz,
    xy - yx,
    yz - zy,
    xx - yy - zz,
    xy + yx,
    zx + xz,
    zx - xz,
    xy + yx,
    -xx + yy - zz,
    yz + zy,
    xy - yx,
    zx + xz,
    yz + zy,
    -xx - yy + zz,
  ];
  // Jacobi diagonalization of Horn's symmetric quaternion matrix.
  const V = Array.from({ length: 16 }, (_, i) => +(i % 5 === 0));
  for (let iter = 0; iter < 80; iter++) {
    let p = 0,
      q = 1;
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++)
        if (Math.abs(A[4 * i + j]) > Math.abs(A[4 * p + q])) {
          p = i;
          q = j;
        }
    if (Math.abs(A[4 * p + q]) < 1e-13) break;
    const theta = 0.5 * Math.atan2(2 * A[p * 4 + q], A[q * 4 + q] - A[p * 4 + p]),
      c = Math.cos(theta),
      s = Math.sin(theta);
    for (const mat of [A, V])
      for (let i = 0; i < 4; i++) {
        const u = mat[i * 4 + p],
          v = mat[i * 4 + q];
        mat[i * 4 + p] = c * u - s * v;
        mat[i * 4 + q] = s * u + c * v;
      }
    for (let i = 0; i < 4; i++) {
      const u = A[p * 4 + i],
        v = A[q * 4 + i];
      A[p * 4 + i] = c * u - s * v;
      A[q * 4 + i] = s * u + c * v;
    }
  }
  const col = [0, 1, 2, 3].sort((i, j) => A[5 * j] - A[5 * i])[0],
    [w, x, y, z] = [0, 1, 2, 3].map((i) => V[4 * i + col]);
  const R = [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
  const s =
      X.reduce((sum, v, i) => sum + dot(sub(Y[i], b), mv(R, sub(v, a))), 0) /
      X.reduce((sum, v) => sum + dot(sub(v, a), sub(v, a)), 0),
    t = sub(b, scale(mv(R, a), s));
  const residuals = pairs.map(([p, c], i) => {
    const r = mm(c.R, mm(R, p.R));
    return {
      frame: c.frame,
      centre: Math.hypot(...sub(add(scale(mv(R, p.C), s), t), Y[i])),
      rotation: (Math.acos(Math.min(1, Math.max(-1, (r[0] + r[4] + r[8] - 1) / 2))) * 180) / Math.PI,
    };
  });
  const rms = Math.sqrt(residuals.reduce((s, p) => s + p.centre ** 2, 0) / residuals.length),
    degrees = median(residuals.map((p) => p.rotation));
  return {
    registered: pairs.length,
    total: train.length,
    rmsBaseline: rms,
    medianRotationDeg: degrees,
    passed: rms <= 0.05 && degrees <= 2 && pairs.length / train.length >= 0.9,
    alignment: { R, s, t },
    residuals,
  };
}
export function referenceCamera(camera, alignment, worldScale, nativeWidth) {
  const inv = tr(alignment.R),
    C = scale(mv(tr(camera.R), camera.t), -1),
    R = mm(inv, tr(camera.R));
  return {
    t: scale(mv(inv, sub(C, alignment.t)), worldScale / alignment.s),
    R: [R.slice(0, 3), R.slice(3, 6), R.slice(6)],
    s: 1,
    f: (2 * Math.atan(nativeWidth / (2 * camera.f)) * 180) / Math.PI,
  };
}
