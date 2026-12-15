/**
 * Mote: a small soft body for the wild things (not solved like the creature: no tetrahedra, no network). An irregular
 * icosphere whose points are each on a spring to a target shape that the critter's own logic moves and reshapes every
 * frame (stretched along its heading, undulating, putting out lobes), pulled toward their neighbours (so a dent
 * spreads and rounds), damped against the target's own motion, kept above the floor, and pushed out of the way by the
 * creature's skin. So it lags when it turns, squashes when it is pressed, wobbles when it stops.
 */
import { blob } from './blobs';
import { floorHeight, type World } from './world';

export const SOFT_LEVEL = 2;

export class Soft {
  readonly n: number; readonly tris: Uint32Array;
  /** the unit shape (irregular), each point's place on it */
  readonly unit: Float64Array;
  /** the points (world), their velocities, and last frame's target (for the damping) */
  readonly x: Float64Array; readonly v: Float64Array; readonly target: Float64Array; private last: Float64Array;
  private nbr: number[][]; private ready = false;
  /** how hard a pressing point pushes it away (per metre inside its reach) */
  pressK = 5000;

  constructor(r: () => number, lobes = 5, amp = 0.18) {
    const b = blob(r, SOFT_LEVEL, lobes, amp);
    this.n = b.n; this.tris = b.tris; this.unit = b.pos;
    this.x = new Float64Array(3 * b.n); this.v = new Float64Array(3 * b.n); this.target = new Float64Array(3 * b.n); this.last = new Float64Array(3 * b.n);
    const s: Set<number>[] = Array.from({ length: b.n }, () => new Set());
    for (let q = 0; q < b.tris.length; q += 3) for (let k = 0; k < 3; k++) { const a = b.tris[q + k], c = b.tris[q + ((k + 1) % 3)]; s[a].add(c); s[c].add(a); }
    this.nbr = s.map((x) => [...x]);
  }

  /** follow `target` (set it first) for `dt` s (world null: no floor, as the menu's buttons float); `press`: points (world, flat xyz) that push it, each with reach `reach` */
  step(dt: number, world: World | null, press: ArrayLike<number> | null, reach: number, stiff = 1, lift = 0.0004) {
    const { n, x, v, target, last } = this;
    if (!this.ready) { x.set(target); last.set(target); v.fill(0); this.ready = true; return; }
    const m = Math.min(8, Math.max(1, Math.ceil(dt * 240))), h = dt / m, K = 700 * stiff, KL = 900, D = 16, PK = this.pressK;
    const u = new Float64Array(3 * n), f = new Float64Array(3 * n), vt = new Float64Array(3 * n);
    for (let o = 0; o < 3 * n; o++) vt[o] = (target[o] - last[o]) / Math.max(dt, 1e-4);
    last.set(target);
    for (let s = 0; s < m; s++) {
      for (let o = 0; o < 3 * n; o++) u[o] = x[o] - target[o];
      for (let i = 0; i < n; i++) {
        const nb = this.nbr[i];
        for (let k = 0; k < 3; k++) {
          let mm = 0; for (const j of nb) mm += u[3 * j + k]; mm /= nb.length;
          const o = 3 * i + k;
          f[o] = -K * u[o] + KL * (mm - u[o]) - D * (v[o] - vt[o]);
        }
      }
      if (press) for (let i = 0; i < n; i++) {
        const px = x[3 * i], py = x[3 * i + 1], pz = x[3 * i + 2];
        for (let q = 0; q < press.length; q += 3) {
          const dx = px - press[q], dy = py - press[q + 1], dz = pz - press[q + 2];
          if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
          const d = Math.hypot(dx, dy, dz);
          if (d < reach && d > 1e-6) { const k = (PK * (reach - d)) / d; f[3 * i] += k * dx; f[3 * i + 1] += k * dy; f[3 * i + 2] += k * dz; }
        }
      }
      for (let o = 0; o < 3 * n; o++) { v[o] += h * f[o]; x[o] += h * v[o]; }
    }
    // (never through the floor)
    if (world) for (let i = 0; i < n; i++) {
      const fl = floorHeight(world.waves, x[3 * i], x[3 * i + 2]) + lift;
      if (x[3 * i + 1] < fl) { x[3 * i + 1] = fl; if (v[3 * i + 1] < 0) v[3 * i + 1] = 0; }
    }
  }
  /** start again where the target is */
  snap() { this.ready = false; }
}
