/**
 * The meadow's camera: over the point it looks at (`centre`, at height `pivot`), looking straight down; or, tilted, swung
 * down round that point toward the south, looking north across the flowers, as far from it as it was above it. Straight
 * down, all of this is the plain case: the eye at `camH` over the centre.
 */
export type V3 = [number, number, number];
export interface View {
  width: number; height: number; centre: [number, number];
  /** its height, looking straight down; its distance from the pivot is this less the pivot's height, however tilted */
  camH: number; fovy: number;
  /** from straight down (0) toward level (radians), and the height of the point it turns about */
  tilt: number; pivot: number;
  /** which way it looks, tilted: from north round toward east (radians) */
  yaw?: number;
  /** down among the plants: how far it is from what it turns about (m), whatever its height; it may then look level, or up */
  reach?: number;
  /** and what it goes with: its middle, and how far round it is kept in sight (m) */
  on?: [number, number, number, number];
}
export interface Camera { eye: V3; fwd: V3; up: V3; right: V3; dist: number; /** the half-width and half-height of the view, a metre away */ hx: number; hy: number }
export const cameraOf = (v: View): Camera => {
  const s = Math.sin(v.tilt), c = Math.cos(v.tilt), dist = v.reach ?? v.camH - v.pivot, hy = Math.tan(v.fovy / 2), a = v.tilt ? v.yaw ?? 0 : 0, sa = Math.sin(a), ca = Math.cos(a);
  return { eye: v.tilt ? [v.centre[0] - s * sa * dist, v.centre[1] - s * ca * dist, v.pivot + c * dist] : [v.centre[0], v.centre[1], v.camH], fwd: [s * sa, s * ca, -c], up: [c * sa, c * ca, s], right: [ca, -sa, 0], dist, hx: hy * v.width / v.height, hy };
};
export const dot3 = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** the direction through a point of the screen (-1 … 1 across and up), one metre deep */
const ray = (c: Camera, nx: number, ny: number): V3 => [0, 1, 2].map((i) => c.fwd[i] + c.right[i] * nx * c.hx + c.up[i] * ny * c.hy) as V3;
/** the farthest a screen point is taken to reach (m deep): near the horizon it would be anywhere */
const FAR = 6;
/** a point of the screen (-1 … 1 across and up) on the plane at height z */
export function onPlane(v: View, nx: number, ny: number, z: number): [number, number] {
  const c = cameraOf(v), d = ray(c, nx, ny), limit = v.tilt ? Math.max(FAR, farOf(v)) : Infinity;
  const t = d[2] < -1e-4 ? Math.min((c.eye[2] - z) / -d[2], limit) : limit;
  return [c.eye[0] + d[0] * t, c.eye[1] + d[1] * t];
}
/** where a point is on the screen (-1 … 1 across and up), and how deep (m; behind the eye below 0) */
export function onScreen(v: View, p: ArrayLike<number>): V3 {
  const c = cameraOf(v), q: V3 = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], d = dot3(q, c.fwd), k = 1 / Math.max(d, 1e-3);
  return [dot3(q, c.right) * k / c.hx, dot3(q, c.up) * k / c.hy, d];
}

/** the tallest plants (m), with a little over for the wind; how much ground is drawn at most, tilted (m²: a cost bound) */
const TOP = .75, AREA = 4.2;
/** how far off is drawn, tilted: until the top of the screen meets the ground, or so much ground is in view */
export function farOf(v: View): number {
  if (v.reach !== undefined && v.pivot < .2) return Math.max(2.2, v.reach * 5);   // (down among the plants there is not far to see)
  const c = cameraOf(v), hits = (ny: number) => { const d = ray(c, 0, ny); return d[2] < -1e-4 ? c.eye[2] / -d[2] : Infinity; };
  const n = Math.min(hits(-1), 2);
  return Math.max(c.dist * 1.6, Math.min(hits(1) + .1, Math.sqrt(n * n + AREA / Math.max(c.hx, .02)), FAR));
}
/** does the view run on past the meadow drawn (rather than ending on the ground)? */
export const runsOn = (v: View, far: number) => { const c = cameraOf(v), d = ray(c, 0, 1); return d[2] > -1e-4 || c.eye[2] / -d[2] > far; };
/** the box of ground the view takes in, tilted, between the ground and the tallest plants, out to `far` deep */
export function groundBox(v: View, far: number): [number, number, number, number] {
  const c = cameraOf(v), o: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number) => { o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], y); };
  // (rays down both sides of the screen, and those that meet the ground, or the plants' tops, just where it ends)
  const down = [-1, -.5, 0, .5, 1, ...[0, TOP].map((z) => ((z - c.eye[2]) / far - c.fwd[2]) / (c.up[2] * c.hy)).filter((y) => Math.abs(y) < 1)];
  for (const nx of [-1, 1]) for (const ny of down) {
    const d = ray(c, nx, ny), ts = [0, far];
    if (Math.abs(d[2]) > 1e-4) for (const z of [0, TOP]) ts.push((z - c.eye[2]) / d[2]);
    for (const t of ts) { const z = c.eye[2] + d[2] * t; if (t >= 0 && t <= far + 1e-9 && z > -1e-6 && z < TOP + 1e-6) add(c.eye[0] + d[0] * t, c.eye[1] + d[1] * t); }
  }
  return o;
}
/** Wide views still load the same individual plants. Bound the rectangle of tiles needed at this tilt and aspect. */
export function maxCameraHeight(v: View, wideStudy = false): number {
  const area = wideStudy ? 48 : 12, height = wideStudy ? 8 : 6;
  const overhead = Math.sqrt(area * v.height / v.width) / (2 * Math.tan(v.fovy / 2));
  let high = Math.min(height, overhead);
  if (!v.tilt) return high;
  const fits = (camH: number) => {
    const view = { ...v, camH }, b = groundBox(view, farOf(view));
    return (b[2] - b[0]) * (b[3] - b[1]) <= area;
  };
  if (fits(high)) return high;
  let low = Math.min(high, .74);
  while (high - low > .005) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid; else high = mid;
  }
  return low;
}
/** is any of a box (x0, y0 … x1, y1, from the ground to the tallest plants, with `pad` round it) in view? */
export function boxSeen(c: Camera, b: ArrayLike<number>, far: number, pad: number): boolean {
  const hi = (n: V3) => (n[0] > 0 ? b[2] + pad : b[0] - pad) * n[0] + (n[1] > 0 ? b[3] + pad : b[1] - pad) * n[1] + (n[2] > 0 ? TOP : 0) * n[2] - dot3(c.eye, n);
  const side = (a: V3, h: number, s: number): V3 => [0, 1, 2].map((i) => c.fwd[i] * h + a[i] * s) as V3;
  return hi(c.fwd) > 0 && -hi([-c.fwd[0], -c.fwd[1], -c.fwd[2]]) < far && hi(side(c.right, c.hx, 1)) > 0 && hi(side(c.right, c.hx, -1)) > 0 && hi(side(c.up, c.hy, 1)) > 0 && hi(side(c.up, c.hy, -1)) > 0;
}
/** how near the eye the nearest of such a box is (m deep) */
export const nearestOf = (c: Camera, b: ArrayLike<number>) =>
  (c.fwd[0] > 0 ? b[0] : b[2]) * c.fwd[0] + (c.fwd[1] > 0 ? b[1] : b[3]) * c.fwd[1] + (c.fwd[2] > 0 ? 0 : TOP) * c.fwd[2] - dot3(c.eye, c.fwd);
