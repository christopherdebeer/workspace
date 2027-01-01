/**
 * The eye on the build: from the diagonal above, without perspective. It stays where the hand puts it: building never
 * moves it. Whatever the hand takes hold of stays under it (`grip`): the ground under two fingers, or under the mouse,
 * is the same ground after they've moved, spread or twisted. `fit` eases it out, or in, to all that's built.
 */
import { ortho, lookAt, mul, invert } from './render';

export type Span = { n: number; x0: number; x1: number; z0: number; z1: number; top: number };
export const NEAR = 3, WIDE = 40, FLAT = 0.3, STEEP = 1.3;
const GROUND = -0.5;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class View {
  yaw = (-3 * Math.PI) / 4;
  pitch = 0.6;
  /** half the height of what's seen, in cells */
  dist = 9;
  focus = [0, 1, 0];
  vp: Float32Array = new Float32Array(16);
  /** where it's easing to, unless a hand takes it */
  private to: { focus: number[]; dist: number } | null = null;
  constructor(private size: () => { left: number; top: number; width: number; height: number }) {}

  aim() {
    const s = this.size(), f = this.focus, cp = Math.cos(this.pitch), h = this.dist, w = (h * s.width) / Math.max(s.height, 1);
    this.vp = mul(ortho(-w, w, -h, h, 1, 260), lookAt([f[0] + Math.sin(this.yaw) * cp * 90, f[1] + Math.sin(this.pitch) * 90, f[2] + Math.cos(this.yaw) * cp * 90], f, [0, 1, 0]));
  }
  /** the ray from a point on the screen, from before all there is */
  ray(px: number, py: number): { o: number[]; d: number[] } {
    const s = this.size(), nx = ((px - s.left) / s.width) * 2 - 1, ny = 1 - ((py - s.top) / s.height) * 2, inv = invert(this.vp);
    const un = (z: number) => { const v = [nx, ny, z, 1], o = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i] += inv[j * 4 + i] * v[j]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
    const a = un(-1), b = un(1), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
    return { o: a, d: d.map((v) => v / l) };
  }
  /** the ground (its level, built on or not) under a point on the screen */
  ground(px: number, py: number): [number, number] {
    const { o, d } = this.ray(px, py), t = (GROUND - o[1]) / d[1];
    return [o[0] + d[0] * t, o[2] + d[2] * t];
  }
  /** a hand took hold of the ground at `from` and is now at `to`, having nearer'd or turned the view by `change` */
  grip(from: [number, number], to: [number, number], span: Span, change?: () => void) {
    this.to = null;
    this.aim();
    const a = this.ground(...from);
    change?.();
    this.dist = clamp(this.dist, NEAR, WIDE);
    this.aim();
    const b = this.ground(...to);
    this.focus[0] += a[0] - b[0]; this.focus[2] += a[1] - b[1];
    // (never so far that the build is lost: its tallest top can still come to the middle)
    if (span.n) { const m = 3 + span.top / Math.tan(this.pitch); this.focus[0] = clamp(this.focus[0], span.x0 - m, span.x1 + m); this.focus[2] = clamp(this.focus[2], span.z0 - m, span.z1 + m); }
    this.aim();
  }
  turn(dx: number, dy: number) {
    this.yaw -= dx * 0.008;
    this.pitch = clamp(this.pitch + dy * 0.006, FLAT, STEEP);
  }
  /** to where all that's built is seen; at once, or eased */
  fit(s: Span, at = false) {
    if (!s.n) { this.to = { focus: [0, 1, 0], dist: 9 }; }
    else {
      const { width, height } = this.size(), across = (s.x1 - s.x0 + 1 + s.z1 - s.z0 + 1) / Math.SQRT2 / 2, aspect = width / Math.max(height, 1);
      this.to = { focus: [(s.x0 + s.x1) / 2, Math.min(s.top * 0.35, 4), (s.z0 + s.z1) / 2], dist: clamp(Math.max(across / aspect, across * 0.75 + s.top * 0.4, 6), NEAR, WIDE) };
    }
    if (at) { this.focus = [...this.to.focus]; this.dist = this.to.dist; this.to = null; }
  }
  /** held on a place (the harness) */
  hold(yaw: number, pitch: number, dist: number, focus?: number[]) { this.to = null; this.yaw = yaw; this.pitch = pitch; this.dist = dist; if (focus) this.focus = [...focus]; this.aim(); }
  /** on its way somewhere by itself */
  get easing() { return this.to !== null; }
  step(dt: number) {
    if (this.to) {
      const g = 1 - Math.exp(-dt * 5);
      for (let i = 0; i < 3; i++) this.focus[i] += (this.to.focus[i] - this.focus[i]) * g;
      this.dist += (this.to.dist - this.dist) * g;
      if (Math.abs(this.to.dist - this.dist) < 0.01 && Math.hypot(...this.to.focus.map((v, i) => v - this.focus[i])) < 0.01) this.to = null;
    }
    this.aim();
  }
}
