/**
 * A heap of loose bricks in a tray: boxes that fall, tumble, lean on one another and come to rest, and can be pushed about
 * and pulled out. On its own, without any drawing (so it can be tested).
 *
 * Each's a box (its studs counted in its height, so that one lying on another lies on its studs). Where two meet is found
 * from their faces and edges (`meet`), and what pushes them apart is worked out over a few rounds, each starting from what
 * it came to the last time: that's what lets a heap lie still. What's lain still a while sleeps, till something near it
 * moves. Steps are all the same length, so the same beginning comes to the same heap.
 */
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];
export interface Loose {
  /** its middle, how it's turned, and how it's moving */
  p: V3; q: Q4; v: V3; w: V3;
  /** half its size: across, up, along */
  h: V3;
  /** how hard it is to shift, and to turn about each of its own ways (as one over that) */
  m: number; i: V3;
  /** its own axes, in the tray */
  r: number[];
  /** how long it's been still; asleep */
  quiet: number; asleep: boolean;
  /** as far as its corners reach */
  reach: number;
  /** on its way up through the others, to lie on top of them */
  through: boolean;
  /** whatever it is to whoever put it there */
  tag: number;
}
type Point = { key: number; p: V3; gap: number; ra: V3; rb: V3; n: number; t: number; s: number; push: number };
/** a place where two are pushed apart, as numbers in a row: which way, how that turns each of them, how hard to shift they
 * are together, how hard it's pushing so far, and how fast they're to part (three rows to a place: apart, and two along) */
const ROW = 18;
type Touch = { a: Loose; b: Loose | null; id: number; n: V3; t: V3; s: V3; pts: Point[] };
export const STEP = 1 / 60;
const G = 34, ROUNDS = 10, ROUGH = 0.42, SLOP = 0.012, STILL = 0.16, NAP = 0.5;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** its axes from how it's turned: nine numbers, each axis three in a row */
function axes(q: Q4): number[] {
  const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
}
const axis = (b: Loose, k: number): V3 => [b.r[k * 3], b.r[k * 3 + 1], b.r[k * 3 + 2]];
/** a turning push, as how it changes its turning */
function spun(b: Loose, t: V3): V3 { const o: V3 = [0, 0, 0]; for (let k = 0; k < 3; k++) { const a = axis(b, k), s = dot(a, t) * b.i[k]; o[0] += a[0] * s; o[1] += a[1] * s; o[2] += a[2] * s; } return o; }

/** two boxes: which way they're pushed apart, and where they touch; or nothing */
export function meet(a: Loose, b: Loose): { n: V3; pts: Array<{ key: number; p: V3; gap: number }> } | null {
  const d = sub(b.p, a.p), A = [axis(a, 0), axis(a, 1), axis(a, 2)], B = [axis(b, 0), axis(b, 1), axis(b, 2)], R = A.map((u) => B.map((v) => dot(u, v))), M = R.map((u) => u.map((v) => Math.abs(v) + 1e-6)), da = A.map((u) => dot(d, u)), db = B.map((u) => dot(d, u));
  let best = -Infinity, which = -1, flip = 1;
  for (let k = 0; k < 3; k++) { const s = Math.abs(da[k]) - a.h[k] - b.h[0] * M[k][0] - b.h[1] * M[k][1] - b.h[2] * M[k][2]; if (s > 0) return null; if (s > best) { best = s; which = k; flip = da[k] > 0 ? 1 : -1; } }
  for (let k = 0; k < 3; k++) { const s = Math.abs(db[k]) - b.h[k] - a.h[0] * M[0][k] - a.h[1] * M[1][k] - a.h[2] * M[2][k]; if (s > 0) return null; if (s > best + 0.005) { best = s; which = 3 + k; flip = db[k] > 0 ? 1 : -1; } }
  let edge: V3 | null = null, eb = best;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const c = cross(A[i], B[j]), l = Math.hypot(...c); if (l < 0.12) continue; const i1 = (i + 1) % 3, i2 = (i + 2) % 3, j1 = (j + 1) % 3, j2 = (j + 2) % 3, t = dot(d, c), s = (Math.abs(t) - a.h[i1] * M[i2][j] - a.h[i2] * M[i1][j] - b.h[j1] * M[i][j2] - b.h[j2] * M[i][j1]) / l; if (s > 0) return null;
    // (a face, unless an edge is clearly the nearer way out: a face touches at several places, and lies still)
    if (s > eb + 0.012 - 0.1 * eb) { eb = s; best = s; which = 6 + i * 3 + j; const f = (t > 0 ? 1 : -1) / l; edge = [c[0] * f, c[1] * f, c[2] * f]; }
  }
  if (edge) {
    // edge across edge: where the two lines pass nearest
    const i = Math.floor((which - 6) / 3), j = (which - 6) % 3, pa: V3 = [...a.p], pb: V3 = [...b.p];
    for (let k = 0; k < 3; k++) { if (k !== i) { const s = (dot(edge, A[k]) > 0 ? 1 : -1) * a.h[k]; for (let c = 0; c < 3; c++) pa[c] += A[k][c] * s; } if (k !== j) { const s = (dot(edge, B[k]) > 0 ? -1 : 1) * b.h[k]; for (let c = 0; c < 3; c++) pb[c] += B[k][c] * s; } }
    const u = A[i], v = B[j], w = sub(pb, pa), uv = dot(u, v), den = 1 - uv * uv, s = (dot(u, w) - dot(v, w) * uv) / den, t = (dot(u, w) * uv - dot(v, w)) / den;
    return { n: edge, pts: [{ key: which * 64, gap: best, p: [0, 1, 2].map((c) => (pa[c] + u[c] * s + pb[c] + v[c] * t) / 2) as V3 }] };
  }
  // face to something: the other's face that looks most toward it, cut to the face's own edges
  const first = which < 3, f = first ? a : b, o = first ? b : a, F = first ? A : B, O = first ? B : A, k = which % 3, sg = first ? flip : -flip, n: V3 = [F[k][0] * sg, F[k][1] * sg, F[k][2] * sg];
  let m = 0, most = 0; for (let q = 0; q < 3; q++) { const v = dot(O[q], n); if (Math.abs(v) > Math.abs(most)) { most = v; m = q; } }
  const ms = most > 0 ? -1 : 1, m1 = (m + 1) % 3, m2 = (m + 2) % 3; type P = { p: V3; key: number };
  let poly: P[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t], key) => ({ key, p: [0, 1, 2].map((c) => o.p[c] + O[m][c] * ms * o.h[m] + O[m1][c] * s * o.h[m1] + O[m2][c] * t * o.h[m2]) as V3 }));
  for (const [e, q] of [[(k + 1) % 3, 0], [(k + 2) % 3, 1]]) for (const s of [1, -1]) {
    const out: P[] = [], off = (p: V3) => (dot(p, F[e]) - dot(f.p, F[e])) * s - f.h[e];
    for (let i = 0; i < poly.length; i++) { const g = poly[i], h = poly[(i + 1) % poly.length], x = off(g.p), y = off(h.p); if (x <= 0) out.push(g); if (x * y < 0) { const t = x / (x - y); out.push({ key: 4 + q * 2 + (s > 0 ? 1 : 0) + 8 * (x > 0 ? 1 : 2), p: g.p.map((v, c) => v + (h.p[c] - v) * t) as V3 }); } }
    poly = out; if (!poly.length) return null;
  }
  const face = dot(f.p, n) + f.h[k]; let pts = poly.map((g) => ({ key: which * 64 + g.key, p: g.p, gap: dot(g.p, n) - face })).filter((g) => g.gap <= 0); if (!pts.length) return null;
  if (pts.length > 4) {
    // (four will do: the deepest, the one farthest from it, and the two farthest off to either side)
    const p0 = pts.reduce((x, y) => (y.gap < x.gap ? y : x)), far = (g: V3, h: V3) => { const q = sub(g, h); return dot(q, q); }, p1 = pts.reduce((x, y) => (far(y.p, p0.p) > far(x.p, p0.p) ? y : x)), side = (g: V3) => dot(cross(sub(p1.p, p0.p), sub(g, p0.p)), n), p2 = pts.reduce((x, y) => (side(y.p) > side(x.p) ? y : x)), p3 = pts.reduce((x, y) => (side(y.p) < side(x.p) ? y : x)); pts = [...new Set([p0, p1, p2, p3])];
  }
  return { n: first ? n : [-n[0], -n[1], -n[2]], pts: pts.map((g) => ({ ...g, p: g.p.map((v, c) => v - n[c] * g.gap * 0.5) as V3 })) };
}

/** how a push along `u`, at `r` from its middle, turns one (and what that comes to, for its weight); nothing, if it's fixed */
function turnsOf(R: Float64Array, o: number, r: V3, u: V3, b: Loose | null) {
  const x = r[1] * u[2] - r[2] * u[1], y = r[2] * u[0] - r[0] * u[2], z = r[0] * u[1] - r[1] * u[0]; R[o] = x; R[o + 1] = y; R[o + 2] = z; if (!b) { R[o + 3] = R[o + 4] = R[o + 5] = 0; return; }
  const m = b.r, i = b.i, s0 = (m[0] * x + m[1] * y + m[2] * z) * i[0], s1 = (m[3] * x + m[4] * y + m[5] * z) * i[1], s2 = (m[6] * x + m[7] * y + m[8] * z) * i[2]; R[o + 3] = m[0] * s0 + m[3] * s1 + m[6] * s2; R[o + 4] = m[1] * s0 + m[4] * s1 + m[7] * s2; R[o + 5] = m[2] * s0 + m[5] * s1 + m[8] * s2;
}
/** how fast they're parting, by a row */
function parting(R: Float64Array, o: number, a: Loose, b: Loose | null): number {
  const v = a.v, w = a.w; let s = -(v[0] * R[o] + v[1] * R[o + 1] + v[2] * R[o + 2] + w[0] * R[o + 3] + w[1] * R[o + 4] + w[2] * R[o + 5]); if (b) { const p = b.v, q = b.w; s += p[0] * R[o] + p[1] * R[o + 1] + p[2] * R[o + 2] + q[0] * R[o + 9] + q[1] * R[o + 10] + q[2] * R[o + 11]; } return s;
}
/** push them apart so much more, by a row */
function give(R: Float64Array, o: number, a: Loose, b: Loose | null, ma: number, mb: number, j: number) {
  if (ma) { const v = a.v, w = a.w, k = j * ma; v[0] -= R[o] * k; v[1] -= R[o + 1] * k; v[2] -= R[o + 2] * k; w[0] -= R[o + 6] * j; w[1] -= R[o + 7] * j; w[2] -= R[o + 8] * j; }
  if (mb) { const v = b!.v, w = b!.w, k = j * mb; v[0] += R[o] * k; v[1] += R[o + 1] * k; v[2] += R[o + 2] * k; w[0] += R[o + 12] * j; w[1] += R[o + 13] * j; w[2] += R[o + 14] * j; }
}

export interface Hold { b: Loose; /** where on it, by its own axes */ at: V3; /** and where that's wanted */ to: V3 }
export class Heap {
  bricks: Loose[] = [];
  /** the one that's taken hold of */
  hold: Hold | null = null;
  /** a fingertip among them: a ball that pushes them aside, and how fast it's going */
  finger: { p: V3; r: number; v: V3 } | null = null;
  /** how hard things have knocked since this was last asked, each (for the sound of it) */
  knocks: number[] = [];
  /** how long since anyone touched it, in seconds: the longer, the less it takes to lie still (or some small one, wedged, would fidget on) */
  private left = 0;
  private rows = new Float64Array(0);
  private old = new Map<number, Touch>(); private ids = new Map<Loose, number>(); private nextId = 1;
  /** the tray: half its width, half its depth (its floor's at 0, and its sides go up for ever, as far as a brick can tell) */
  constructor(public wide: number, public deep: number) {}

  put(size: V3, p: V3, q: Q4, tag: number): Loose {
    const h = size.map((v) => v / 2) as V3, mass = Math.max(0.6, size[0] * size[1] * size[2] * 0.5), b: Loose = { p: [...p], q: [...q], v: [0, 0, 0], w: [0, 0, 0], h, m: 1 / mass, i: [0, 1, 2].map((k) => 3 / (mass * (h[(k + 1) % 3] ** 2 + h[(k + 2) % 3] ** 2))) as V3, r: axes(q), quiet: 0, asleep: false, reach: Math.hypot(...h), through: false, tag };
    this.bricks.push(b); this.ids.set(b, this.nextId++); this.left = 0; return b;
  }
  take(b: Loose) { this.bricks = this.bricks.filter((o) => o !== b); this.ids.delete(b); if (this.hold?.b === b) this.hold = null; this.wake(b.p, b.reach + 1.5); }
  /** rouse whatever's within so far of a place */
  wake(p: V3, r: number) { this.left = 0; for (const b of this.bricks) if (Math.hypot(...sub(b.p, p)) < r + b.reach) { b.asleep = false; b.quiet = 0; } }
  /** a knock to one (a tap) */
  knock(b: Loose, v: V3, w: V3) { this.wake(b.p, b.reach + 0.5); for (let k = 0; k < 3; k++) { b.v[k] += v[k]; b.w[k] += w[k]; } }
  /** up it comes, past whatever's on it, turning over, and down on top */
  pop(b: Loose, w: V3) {
    let top = b.p[1]; for (const o of this.bricks) if (o !== b && Math.hypot(o.p[0] - b.p[0], o.p[2] - b.p[2]) < (o.reach + b.reach) * 0.8) top = Math.max(top, o.p[1] + Math.min(o.reach, 1.6)); this.wake(b.p, b.reach + 0.5); b.through = true; b.v = [b.v[0] * 0.2, Math.sqrt(2 * G * (Math.min(top, 11) + b.reach * 0.7 + 0.5 - b.p[1])), b.v[2] * 0.2]; b.w = [...w];
  }
  get still() { return !this.hold && !this.finger && this.bricks.every((b) => b.asleep); }
  /** take hold of one, by a place on it */
  grab(b: Loose, p: V3) { const d = sub(p, b.p); this.hold = { b, at: [0, 1, 2].map((k) => dot(d, axis(b, k))) as V3, to: [...p] }; this.wake(b.p, b.reach + 0.5); }

  /** what's in the way of a line, and where */
  hit(o: V3, d: V3): { b: Loose; p: V3; t: number } | null {
    let best: { b: Loose; t: number } | null = null;
    for (const b of this.bricks) {
      const e = sub(o, b.p); let t0 = 0, t1 = 1e9;
      for (let k = 0; k < 3 && t0 <= t1; k++) { const a = axis(b, k), x = dot(e, a), v = dot(d, a); if (Math.abs(v) < 1e-9) { if (Math.abs(x) > b.h[k]) t1 = -1; continue; } const p = (-b.h[k] - x) / v, q = (b.h[k] - x) / v; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
      if (t0 <= t1 && (!best || t0 < best.t)) best = { b, t: t0 };
    }
    return best && { ...best, p: o.map((v, k) => v + d[k] * best!.t) as V3 };
  }

  /** the sides and the floor: each corner that's past one */
  private sides(b: Loose): Array<{ n: V3; pts: Array<{ key: number; p: V3; gap: number }> }> {
    const out: Array<{ n: V3; pts: Array<{ key: number; p: V3; gap: number }> }> = [];
    for (const [n, off] of [[[0, 1, 0], 0], [[1, 0, 0], -this.wide], [[-1, 0, 0], -this.wide], [[0, 0, 1], -this.deep], [[0, 0, -1], -this.deep]] as Array<[V3, number]>) {
      if (dot(b.p, n) - off > b.reach) continue; const pts: Array<{ key: number; p: V3; gap: number }> = [];
      for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], p = [0, 1, 2].map((c) => b.p[c] + b.r[c] * s[0] * b.h[0] + b.r[3 + c] * s[1] * b.h[1] + b.r[6 + c] * s[2] * b.h[2]) as V3, gap = dot(p, n) - off; if (gap <= 0) pts.push({ key: k, p, gap }); }
      pts.sort((x, y) => x.gap - y.gap); if (pts.length) out.push({ n, pts: pts.slice(0, 4) });
    }
    return out;
  }

  step() {
    if (this.hold || this.finger) this.left = 0; else this.left += STEP; const calm = Math.min(6, Math.max(1, this.left * 2 - 1));
    const h = STEP, { bricks } = this, touches: Touch[] = [], now = new Map<number, Touch>();
    for (const b of bricks) if (!b.asleep) b.v[1] -= G * h;
    // the one that's held: drawn to where it's wanted, not too hard, and not left to spin
    if (this.hold) {
      const { b, at, to } = this.hold; b.asleep = false; b.quiet = 0; const r = [0, 1, 2].map((c) => b.r[c] * at[0] + b.r[3 + c] * at[1] + b.r[6 + c] * at[2]) as V3, e = [0, 1, 2].map((c) => to[c] - b.p[c] - r[c]) as V3, l = Math.hypot(...e), k = Math.min(1, 2.2 / Math.max(l, 1e-6));
      for (let c = 0; c < 3; c++) { b.v[c] += (e[c] * k * 15 - b.v[c]) * 0.45; b.w[c] *= 0.8; } b.v[1] += G * h;
      const s = spun(b, cross(r, e.map((v) => (v * k * 2.2) / b.m) as V3)); for (let c = 0; c < 3; c++) b.w[c] += Math.max(-1.2, Math.min(1.2, s[c]));
    }
    // what touches what
    const met = (a: Loose, b: Loose | null, id: number, f: { n: V3; pts: Array<{ key: number; p: V3; gap: number }> }) => {
      const { n } = f, t: V3 = Math.abs(n[0]) > 0.6 ? [n[1], -n[0], 0] : [0, n[2], -n[1]], l = Math.hypot(...t); for (let c = 0; c < 3; c++) t[c] /= l; const s = cross(n, t), was = this.old.get(id);
      const c: Touch = { a, b, id, n, t, s, pts: f.pts.map(({ key, p, gap }) => {
        const ra = sub(p, a.p), rb = b ? sub(p, b.p) : ([0, 0, 0] as V3), o = was?.pts.find((q) => q.key === key) ?? was?.pts.find((q) => Math.abs(q.p[0] - p[0]) + Math.abs(q.p[1] - p[1]) + Math.abs(q.p[2] - p[2]) < 0.15), same = o && dot(was!.n, n) > 0.9, closing = this.speed(a, b, ra, rb, n);
        if (closing < -2.2 && !same) this.knocks.push(-closing * Math.min(3, 1 / (a.m + (b?.m ?? 0))));
        return { key, p, gap, ra, rb, n: same ? o.n * 0.9 : 0, t: same ? o.t * 0.8 : 0, s: same ? o.s * 0.8 : 0, push: Math.min(3.2, (0.16 / h) * Math.max(0, -gap - SLOP)) + (closing < -3 ? -closing * 0.12 : 0) };
      }) }; touches.push(c); now.set(id, c);
    };
    const order = [...bricks].sort((a, b) => a.p[0] - a.reach - b.p[0] + b.reach);
    for (let i = 0; i < order.length; i++) {
      const a = order[i]; if (!a.asleep) this.sides(a).forEach((f) => met(a, null, this.ids.get(a)! * 8192 + 8000 + (f.n[0] * 1 + f.n[1] * 3 + f.n[2] * 9 + 13), { n: [-f.n[0], -f.n[1], -f.n[2]], pts: f.pts }));
      for (let j = i + 1; j < order.length; j++) {
        const b = order[j]; if (b.p[0] - b.reach > a.p[0] + a.reach) break; if ((a.asleep && b.asleep) || a.through || b.through) continue; const r = a.reach + b.reach; if (Math.abs(a.p[1] - b.p[1]) > r || Math.abs(a.p[2] - b.p[2]) > r) continue; const d = sub(a.p, b.p); if (dot(d, d) > r * r) continue;
        const ia = this.ids.get(a)!, ib = this.ids.get(b)!, [x, y] = ia < ib ? [a, b] : [b, a], f = meet(x, y); if (!f) continue;
        // (something moving against one that sleeps wakes it)
        const live = a.asleep ? b : b.asleep ? a : null; if (live && (f.pts.some((p) => p.gap < -0.15) || Math.hypot(...live.v) > 0.5 * calm || Math.hypot(...live.w) > 0.8 * calm)) { a.asleep = b.asleep = false; a.quiet = b.quiet = 0; }
        met(x, y, Math.min(ia, ib) * 8192 + (Math.max(ia, ib) % 8000), f);
      }
    }
    // (the fingertip: whatever's in it is pushed out of it)
    const fg = this.finger; if (fg) for (const b of bricks) {
      if (b === this.hold?.b) continue; const d = sub(fg.p, b.p); if (Math.hypot(...d) > fg.r + b.reach) continue; const l = [0, 1, 2].map((k) => dot(d, axis(b, k))), c = l.map((v, k) => Math.max(-b.h[k], Math.min(b.h[k], v))), at = [0, 1, 2].map((q) => b.p[q] + b.r[q] * c[0] + b.r[3 + q] * c[1] + b.r[6 + q] * c[2]) as V3; let n = sub(at, fg.p), g = Math.hypot(...n); if (g > fg.r) continue; if (g < 1e-3) { n = sub(b.p, fg.p); n[1] *= 0.2; g = Math.hypot(...n) || 1; }
      b.asleep = false; b.quiet = 0; n = n.map((v) => v / g) as V3; const r = sub(at, b.p), want = Math.min(7, (fg.r - Math.min(g, fg.r)) * 14) + Math.max(0, dot(fg.v, n)), has = dot(b.v, n) + dot(cross(b.w, r), n); if (has < want) { const x = cross(r, n), j = ((want - has) * 0.6) / (b.m + dot(x, spun(b, x))), s = spun(b, [x[0] * j, x[1] * j, x[2] * j]); for (let q = 0; q < 3; q++) { b.v[q] += n[q] * j * b.m; b.w[q] += s[q]; } }
    }
    touches.sort((a, b) => a.id - b.id);
    // those, as rows of numbers; each begun from what it came to last time
    let places = 0; for (const c of touches) places += c.pts.length; if (this.rows.length < places * 3 * ROW) this.rows = new Float64Array(places * 3 * ROW * 1.5); const R = this.rows, who: Array<Loose | null> = []; let o = 0;
    for (const c of touches) {
      const { a, b } = c, ma = a.asleep ? 0 : a.m, mb = !b || b.asleep ? 0 : b.m; who.push(a, b);
      for (const p of c.pts) for (let k = 0; k < 3; k++, o += ROW) {
        const u = k === 0 ? c.n : k === 1 ? c.t : c.s, has = k === 0 ? p.n : k === 1 ? p.t : p.s; let m = ma + mb; R[o] = u[0]; R[o + 1] = u[1]; R[o + 2] = u[2];
        turnsOf(R, o + 3, p.ra, u, ma ? a : null); m += R[o + 3] * R[o + 6] + R[o + 4] * R[o + 7] + R[o + 5] * R[o + 8]; turnsOf(R, o + 9, p.rb, u, mb ? b : null); m += R[o + 9] * R[o + 12] + R[o + 10] * R[o + 13] + R[o + 11] * R[o + 14];
        R[o + 15] = m > 0 ? 1 / m : 0; R[o + 16] = has; R[o + 17] = k ? 0 : p.push; if (has) give(R, o, a, b, ma, mb, has);
      }
    }
    for (let k = 0; k < ROUNDS; k++) { o = 0; for (let i = 0; i < touches.length; i++) {
      const a = who[i * 2]!, b = who[i * 2 + 1], ma = a.asleep ? 0 : a.m, mb = !b || b.asleep ? 0 : b.m;
      for (let n = touches[i].pts.length; n > 0; n--, o += ROW * 3) {
        // (along: no harder than so much of what's pressing them together)
        const f = ROUGH * R[o + 16]; for (let q = o + ROW; q <= o + ROW * 2; q += ROW) { const was = R[q + 16], to = Math.max(-f, Math.min(f, was - parting(R, q, a, b) * R[q + 15])); if (to !== was) { R[q + 16] = to; give(R, q, a, b, ma, mb, to - was); } }
        const was = R[o + 16], to = Math.max(0, was + (R[o + 17] - parting(R, o, a, b)) * R[o + 15]); if (to !== was) { R[o + 16] = to; give(R, o, a, b, ma, mb, to - was); }
      }
    } }
    o = 0; for (const c of touches) for (const p of c.pts) { p.n = R[o + 16]; p.t = R[o + 16 + ROW]; p.s = R[o + 16 + ROW * 2]; o += ROW * 3; }
    this.old = now;
    // on they go; and what's hardly moving, for a while, sleeps
    for (const b of bricks) {
      if (b.asleep) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; continue; } if (b.v[1] < 1) b.through = false;
      const sp = Math.hypot(...b.v), sw = Math.hypot(...b.w); if (sp > 30) b.v = b.v.map((v) => (v * 30) / sp) as V3; if (sw > 14) b.w = b.w.map((v) => (v * 14) / sw) as V3;
      const slow = sp < STILL * 3 * calm && sw < STILL * 4 * calm, damp = slow ? 0.94 - calm * 0.02 : 0.995; for (let c = 0; c < 3; c++) { b.v[c] *= damp; b.w[c] *= slow ? 0.92 - calm * 0.03 : 0.985; b.p[c] += b.v[c] * h; }
      const [x, y, z, w] = b.q, [a, e, i] = b.w, t = h / 2, q = [x + t * (a * w + e * z - i * y), y + t * (e * w + i * x - a * z), z + t * (i * w + a * y - e * x), w - t * (a * x + e * y + i * z)], l = Math.hypot(...q); b.q = q.map((v) => v / l) as Q4; b.r = axes(b.q);
      b.quiet = sp < STILL * 2 * calm && sw < STILL * 2.5 * calm ? b.quiet + h : 0; if (b.quiet > NAP && b !== this.hold?.b) { b.asleep = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; }
      // (out of the tray, somehow: back in, from above)
      if (!(Math.abs(b.p[0]) < this.wide + 1 && Math.abs(b.p[2]) < this.deep + 1 && b.p[1] > -1 && b.p[1] < 60)) { b.p = [0, 9, 0]; b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.q = [0, 0, 0, 1]; b.r = axes(b.q); }
    }
  }
  private speed(a: Loose, b: Loose | null, ra: V3, rb: V3, u: V3) {
    // (how fast they part, that way: `u` is from a to b)
    const x = cross(a.w, ra); let s = -(a.v[0] + x[0]) * u[0] - (a.v[1] + x[1]) * u[1] - (a.v[2] + x[2]) * u[2]; if (b) { const y = cross(b.w, rb); s += (b.v[0] + y[0]) * u[0] + (b.v[1] + y[1]) * u[1] + (b.v[2] + y[2]) * u[2]; } return s;
  }
}
