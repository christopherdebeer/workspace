/**
 * The eye on the build. A drag turns it about what it's looking at; two fingers pinch, twist and slide it, along the ground
 * and up the face of what's tall. It stays where the hand puts it: building never moves it. `fit` takes in all there is.
 */
import type { C3, Rect } from './build';
import { PLATE } from './build';

export const sub = (a: C3, b: C3): C3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: C3, b: C3): C3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: C3, b: C3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: C3): C3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const along = (a: C3, d: C3, t: number): C3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
const FOV = 0.62;
/** half how much an eye takes in, up and down */
export const TAN = Math.tan(FOV / 2);
const NEAR = 5;

export interface Cam { eye: C3; fwd: C3; right: C3; up: C3; vp: Float32Array; dist: number }
/** the page, and what of it is kept for buttons above and below, in its own pixels */
export interface Frame { width: number; height: number; above: number; below: number }

export function camera(eye: C3, fwd: C3, aspect: number, shift = 0, dist = 1): Cam {
  const right = unit(cross(fwd, [0, 1, 0])), up = cross(right, fwd), t = 1 / TAN, n = 0.3, f = 900;
  const view = [right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, -dot(right, eye), -dot(up, eye), dot(fwd, eye), 1];
  const proj = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, -shift, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0], vp = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) vp[c * 4 + r] = proj[r] * view[c * 4] + proj[4 + r] * view[c * 4 + 1] + proj[8 + r] * view[c * 4 + 2] + proj[12 + r] * view[c * 4 + 3];
  return { eye, fwd, right, up, vp, dist };
}

export class View {
  yaw = -2.25;
  pitch = 0.7;
  /** how far off what it looks at is, and where that is */
  dist = 40;
  look: C3 = [12, 0, 12];
  /** what there is to look at */
  private base: Rect = { x0: 0, z0: 0, x1: 24, z1: 24 };
  private top = 0;
  constructor(private frame: () => Frame) {}
  /** how big it all is now */
  all(base: Rect, plates: number) { this.base = base; this.top = plates * PLATE; }

  private get away(): C3 { const c = Math.cos(this.pitch); return [c * Math.cos(this.yaw), Math.sin(this.pitch), c * Math.sin(this.yaw)]; }
  /** (the picture's middle is the middle of what the buttons leave free) */
  private get shift() { const f = this.frame(); return (f.below - f.above) / f.height; }
  get cam(): Cam { const f = this.frame(), a = this.away; return camera(along(this.look, a, this.dist), [-a[0], -a[1], -a[2]], f.width / f.height, this.shift, this.dist); }
  ray(px: number, py: number): { o: C3; d: C3 } {
    const f = this.frame(), c = this.cam, x = ((px / f.width) * 2 - 1) * TAN * (f.width / f.height), y = (1 - (py / f.height) * 2 - this.shift) * TAN;
    return { o: c.eye, d: unit(along(along(c.fwd, c.right, x), c.up, y)) };
  }
  /** where a place shows on the page */
  at(p: C3): [number, number] {
    const f = this.frame(), m = this.cam.vp, k = (r: number) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r], w = k(3);
    return [((k(0) / w + 1) / 2) * f.width, ((1 - k(1) / w) / 2) * f.height];
  }
  /** how many of the page's pixels a stud is across, at what it looks at */
  get stud() { return this.frame().height / (2 * TAN * this.dist); }

  turn(dx: number, dy: number) { this.yaw += dx * 0.008; this.pitch = clamp(this.pitch + dy * 0.006, 0.08, 1.45); }
  /** look at whatever's in the middle now, from where it is (`t`: how far off that is) */
  settle(t: number | null) {
    const c = this.cam, middle: C3 = [(this.base.x0 + this.base.x1) / 2, 0, (this.base.z0 + this.base.z1) / 2], d = clamp(t ?? dot(sub(middle, c.eye), c.fwd), NEAR, this.most);
    this.look = along(c.eye, c.fwd, d); this.dist = d;
  }
  /** slide by so many pixels: what's under the fingers goes with them, along the ground or up a wall */
  slide(dx: number, dy: number) {
    const k = 1 / this.stud, c = this.cam, was = this.look, off = (p: C3) => {
      // (how far what it would look at is from all there is: never so far that it's lost)
      const g = p[1] < 0 || p[1] > this.top ? along(p, c.fwd, (clamp(p[1], 0, this.top) - p[1]) / Math.min(-0.15, c.fwd[1])) : p, b = this.base, m = 3;
      return Math.hypot(Math.max(b.x0 - m - g[0], 0, g[0] - b.x1 - m), Math.max(b.z0 - m - g[2], 0, g[2] - b.z1 - m));
    };
    const to = along(along(was, c.right, -dx * k), c.up, dy * k); if (off(to) <= Math.max(1e-6, off(was))) this.look = to;
  }
  /** nearer by so much (or further), about a place on the page */
  closer(by: number, px: number, py: number) {
    const f = this.frame(), was = this.dist, x = px - f.width / 2, y = py - (f.height / 2) * (1 - this.shift);
    this.dist = clamp(this.dist / by, NEAR, this.most); const k = was / this.dist;
    this.slide(-x * (k - 1), -y * (k - 1));
  }
  private get most() { const b = this.base; return 60 + 3.2 * Math.hypot(b.x1 - b.x0, b.z1 - b.z0, this.top); }
  /** all of it, as near as it goes between the buttons: the base, and as high as it goes all over it; or, given them, only
   * the places that stand highest */
  fit(tops?: C3[]) {
    const f = this.frame(), b = this.base, half = 1 - (f.above + f.below) / f.height, a = f.width / f.height, hs = [-0.3, this.top], all: C3[] = [];
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) for (const y of tops ? [hs[0]] : hs) all.push([x, y, z]); if (tops) all.push(...tops);
    this.look = [(b.x0 + b.x1) / 2, this.top / 2, (b.z0 + b.z1) / 2];
    for (let n = 0; n < 4; n++) {
      // (each corner says how far off the eye must be for it to be in the picture; then the picture's put in the middle)
      const c = this.cam, rel = all.map((p) => { const q = sub(p, this.look); return [dot(q, c.right), dot(q, c.up), dot(q, c.fwd)]; });
      this.dist = Math.max(NEAR, ...rel.map(([x, y, z]) => Math.max(Math.abs(x) / (TAN * a * 0.96), Math.abs(y) / (TAN * half * 0.96)) - z));
      const ys = rel.map(([, y, z]) => y / (this.dist + z)), xs = rel.map(([x, , z]) => x / (this.dist + z)); this.look = along(along(this.look, c.up, ((Math.min(...ys) + Math.max(...ys)) / 2) * this.dist), c.right, ((Math.min(...xs) + Math.max(...xs)) / 2) * this.dist);
    }
  }
  /** where it is, to go back to */
  get held() { return { yaw: this.yaw, pitch: this.pitch, dist: this.dist, look: [...this.look] as C3 }; }
  hold(yaw: number, pitch: number, dist: number, look?: C3) { this.yaw = yaw; this.pitch = pitch; this.dist = dist; if (look) this.look = [...look]; }
}
