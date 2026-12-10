// Place a new view in a scene without landmarks: match image features between it and a placed view, lift both
// sides to 3D through their depth maps, and find the level similarity (turn, translation, scale) that carries the
// new view's points onto the scene's. The scale absorbs the new view's arbitrary depth range; a generated view's
// depth is only roughly consistent, so the fit is robust (RANSAC over pairs, then a least-squares refit on the
// points that agree).
import { loadCV } from './tracker.js';

const rad = Math.PI / 180;
const sub = (a, b) => a.map((v, i) => v - b[i]),
  add = (a, b) => a.map((v, i) => v + b[i]),
  mul = (a, k) => a.map((v) => v * k),
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
  len = (a) => Math.hypot(...a),
  mv = (M, v) => M.map((r) => dot(r, v));
// (a view's camera-space point at image position u, v ∈ [0, 1], as studio's local())
const lift = (o, u, v) => {
  const x = Math.min(o.w - 1, Math.floor(u * o.w)),
    y = Math.min(o.h - 1, Math.floor(v * o.h)),
    i = y * o.w + x;
  if (o.valid && !o.valid[i]) return null;
  const z = o.z[i];
  if (!(z > 0)) return null;
  const k = 2 * Math.tan((o.pose.f * rad) / 2);
  return [(u - 0.5) * k * z, ((v - 0.5) * k * z) / o.aspect, z];
};

// The similarity (least squares) taking points a onto b, its rotation held to a turn about the vertical axis: generated views (and handheld video) stay
// level, and the constraint needs two agreeing details instead of three and can't invent a roll.
function levelSimilarity(a, b) {
  const n = a.length,
    A = mul(a.reduce(add), 1 / n),
    B = mul(b.reduce(add), 1 / n);
  let s1 = 0, s2 = 0, sy = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    const p = sub(a[i], A), q = sub(b[i], B);
    s1 += q[0] * p[0] + q[2] * p[2];
    s2 += q[0] * p[2] - q[2] * p[0];
    sy += q[1] * p[1];
    ss += dot(p, p);
  }
  const th = Math.atan2(s2, s1), c = Math.cos(th), sn = Math.sin(th);
  const R = [[c, 0, sn], [0, 1, 0], [-sn, 0, c]];
  const s = (c * s1 + sn * s2 + sy) / (ss || 1);
  return { R, s, t: sub(B, mul(mv(R, A), s)) };
}
function gray(cv, im, long = 1024) {
  const k = Math.min(1, long / Math.max(im.width, im.height)),
    c = Object.assign(document.createElement('canvas'), { width: Math.round(im.width * k), height: Math.round(im.height * k) }),
    x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0, c.width, c.height);
  const rgba = cv.matFromImageData(x.getImageData(0, 0, c.width, c.height)), g = new cv.Mat();
  cv.cvtColor(rgba, g, cv.COLOR_RGBA2GRAY);
  rgba.delete();
  return g;
}
// Feature matches between two pictures, as pairs of normalised positions (mutually distinctive by the ratio test;
// the 3D fit below rejects the rest).
function matches(cv, imA, imB) {
  const ga = gray(cv, imA), gb = gray(cv, imB);
  const make = () => (typeof cv.SIFT === 'function' ? new cv.SIFT(4000) : typeof cv.AKAZE === 'function' ? new cv.AKAZE() : new cv.ORB(4000));
  const det = make(), none = new cv.Mat();
  matches.kind = typeof cv.SIFT === 'function' ? 'SIFT' : typeof cv.AKAZE === 'function' ? 'AKAZE' : 'ORB';
  const ka = new cv.KeyPointVector(), kb = new cv.KeyPointVector(), da = new cv.Mat(), db = new cv.Mat();
  const knn = new cv.DMatchVectorVector();
  const out = [];
  try {
    det.detectAndCompute(ga, none, ka, da);
    det.detectAndCompute(gb, none, kb, db);
    if (ka.size() < 8 || kb.size() < 8) return out;
    const norm = da.type() === cv.CV_8U ? cv.NORM_HAMMING : cv.NORM_L2;
    const bf = new cv.BFMatcher(norm, false);
    bf.knnMatch(da, db, knn, 2);
    // (and back again: keep a pair only if each is the other's best)
    const back = new cv.DMatchVector();
    bf.match(db, da, back);
    const backOf = new Int32Array(kb.size()).fill(-1);
    for (let i = 0; i < back.size(); i++) { const m = back.get(i); backOf[m.queryIdx] = m.trainIdx; }
    back.delete();
    bf.delete();
    const pairs = [];
    for (let i = 0; i < knn.size(); i++) {
      const m = knn.get(i);
      if (m.size() < 2) continue;
      const p = m.get(0), q = m.get(1);
      if (p.distance < 0.85 * q.distance && backOf[p.trainIdx] === p.queryIdx) {
        const A = ka.get(p.queryIdx).pt, B = kb.get(p.trainIdx).pt;
        pairs.push([A.x, A.y, B.x, B.y]);
      }
    }
    for (const [ax, ay, bx, by] of pairs) out.push([ax / ga.cols, ay / ga.rows, bx / gb.cols, by / gb.rows]);
    return out;
  } finally {
    [ga, gb, none, ka, kb, da, db, knn, det].forEach((m) => m.delete());
  }
}

// a: the view to place (its own pose's f and aspect are used; its R, t, s are ignored). b: a placed view.
// Returns { pose, inliers, matched, error } or throws with a reason a person can act on.
export async function placeView(a, b, status = () => {}) {
  status('Loading feature matcher…');
  await loadCV();
  const cv = window.cv;
  status('Matching features…');
  const pairs = matches(cv, a.im, b.im);
  // (both sides in their own camera space: the fit is the new camera relative to the placed one)
  const P = [], Q = [], range = [];
  for (const [ua, va, ub, vb] of pairs) {
    const p = lift(a, ua, va), q = lift(b, ub, vb);
    if (!p || !q) continue;
    P.push(p);
    Q.push(q);
    range.push(len(q));
  }
  if (P.length < 8)
    throw Error(`Only ${P.length} shared details found. Align it by hand (3 points) in advanced tools.`);
  // (agreement within 8% of each point's distance from the camera: generated depth is only roughly right)
  const apply = (T, v) => add(T.t, mul(mv(T.R, v), T.s));
  const ok = (T, i) => len(sub(apply(T, P[i]), Q[i])) < 0.08 * range[i];
  let best = null, bestIn = [];
  let seed = 12345;
  const rand = (n) => ((seed = (seed * 1103515245 + 12345) >>> 0) % n);
  for (let it = 0; it < 1500; it++) {
    const i = rand(P.length), j = rand(P.length);
    if (i === j || len(sub(Q[i], Q[j])) < 0.05 * Math.min(range[i], range[j])) continue;
    const T = levelSimilarity([P[i], P[j]], [Q[i], Q[j]]);
    if (!(T.s > 1e-3) || !Number.isFinite(T.s)) continue;
    const inl = [];
    for (let n = 0; n < P.length; n++) if (ok(T, n)) inl.push(n);
    if (inl.length > bestIn.length) {
      best = T;
      bestIn = inl;
    }
  }
  if (!best || bestIn.length < Math.max(8, 0.2 * P.length))
    throw Error(`Its details don't agree with the scene (${bestIn.length} of ${P.length} consistent): the image model redrew the room rather than moving the camera. To fill gaps, orbit to them, export there, and have the model fill only the empty areas.`);
  for (let pass = 0; pass < 3; pass++) {
    best = levelSimilarity(bestIn.map((n) => P[n]), bestIn.map((n) => Q[n]));
    const next = [];
    for (let n = 0; n < P.length; n++) if (ok(best, n)) next.push(n);
    if (next.length < 8) break;
    bestIn = next;
  }
  const err = Math.sqrt(bestIn.reduce((s, n) => s + (len(sub(apply(best, P[n]), Q[n])) / range[n]) ** 2, 0) / bestIn.length);
  // (a generated "new angle" is often a different room that looks alike: its details agree only by chance. Place
  // it only when most of what matched agrees, tightly)
  if (bestIn.length < 20 || bestIn.length < 0.3 * P.length || err > 0.035)
    throw Error(`Its details don't agree with the scene (${bestIn.length} of ${P.length} consistent): the image model redrew the room rather than moving the camera. To fill gaps, orbit to them, export there, and have the model fill only the empty areas.`);
  // (into the scene: b's camera, then the fit)
  const B = b.pose,
    R = B.R.map((row) => [0, 1, 2].map((c) => dot(row, best.R.map((r) => r[c])))),
    pose = { R, s: B.s * best.s, t: add(B.t, mul(mv(B.R, best.t), B.s)), f: a.pose.f };
  return { pose, inliers: bestIn.length, matched: P.length, error: err, detector: matches.kind };
}
