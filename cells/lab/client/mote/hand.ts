/**
 * Mote: the hand. A touch takes hold of the skin under it; the skin there stretches toward the finger, but only so far
 * (HAND.local); whatever more the finger asks is spread over the whole body, weighted toward where it was touched, so
 * a pull becomes a force and a torque on all of it and the body follows through, rolling if it was taken by the top,
 * spinning if off its middle. Local deformation is limited; whole-body momentum is not.
 *
 * As it rolls the patch under the finger rolls away; when it has gone too far (HAND.slip) the hand takes hold again
 * of whatever skin is under the finger now, so a long swipe rolls it hand over hand, for as long as the finger works
 * it. No clock runs on a touch: what ends one is the body. If the finger runs off it, it pulls on the skin it holds
 * until it is HAND.far from it, then slips off. Let go while moving and the finger's motion
 * carries on a moment (HAND.follow), a throw. Held still, a finger catches it and stops it: a finger that stops
 * moving is read as still at once, not at its last speed.
 *
 * Everything is springs the solvers already take (stiffness a point, and stiffness times target), rebuilt each frame
 * from where the body is, so it reads as a force: the patch toward the finger by at most `local`, every point by the
 * excess, weighted, with a damping lead from the patch's velocity against the finger's.
 */
import type { Creature } from './creature';

export const HAND = {
  /** the patch: its reach (m), its whole stiffness (N/m), how far it may stretch from the body (m) */
  reach: 0.045, k: 400, local: 0.022,
  /** the body: stiffness of the follow-through (N/m), how wide its weight is spread (in body radii), the most excess (m) */
  broad: 100, width: 0.4, excess: 0.06,
  /** damping lead (s): the pull eases off as the body closes on the finger */
  lead: 0.07,
  /** re-take hold when the patch has rolled this far from the finger (m) */
  slip: 0.05, drop: 0.3,
  /** purchase lost: the finger this far from the skin it holds (m), with no skin under it to take instead */
  far: 0.15,
  /** a throw: the least speed (m/s), how long the finger's motion carries on (s), the most speed (m/s) */
  flick: 0.12, follow: 0.07, maxSpeed: 1.2, throw: 0.3,
  /** a finger whose last move is older than this (ms) is still */
  still: 40,
  /** the tow: a held finger also pulls the body's middle toward where the finger has it (m, at most `excess`), at
   *  this stiffness (N/m), so a slow drag moves it. Without it the patch only rocks it up off its flat underside, and
   *  let go it rocks back to where it was (0: off) */
  tow: 800,
  /** how low the tow takes hold: its weight goes as the depth below the middle to this power (0: evenly in the bottom half) */
  low: 6,
  /** the finger speed (m/s) by which the tow has faded out: faster is a swipe, which rolls it over its top */
  towTop: 0.5,
};

export interface Grip {
  id: number; pts: number[]; w: number[];
  /** where the finger is (on the plane it took hold on), and its recent path (ms, x, y, z) */
  want: [number, number, number]; plane: number; trail: [number, number, number, number][];
  /** a throw: when let go (the creature's time), from where, at what velocity */
  thrown: { at: number; from: [number, number, number]; v: [number, number, number] } | null;
  /** the screen point, to take hold again under it */
  sx: number; sy: number;
  /** the finger against the body's middle when it took hold (level): the tow keeps the middle there */
  off: [number, number];
}

export class Hand {
  /** the creature's size against its mesh (growth): the hand's lengths go with it, its stiffness with its square (so a bigger body is heavier in the hand) */
  scale = 1;
  /** how far the view is drawn back (pinched out) against its default: the finger's own limits (how far it may get
   *  ahead before it slips off, how fast it throws) go with it, so a swipe on the screen does the same at any zoom */
  zoom = 1;
  readonly grips = new Map<number, Grip>();
  private prev: Float64Array | null = null; private since = 0; private vel: Float64Array; private bw: Float64Array;
  /** re-takes of hold (for the page) */
  regrips = 0; slips = 0;
  constructor(readonly c: Creature) { this.vel = new Float64Array(3 * c.mesh.n); this.bw = new Float64Array(c.mesh.n); }

  get holding() { return this.grips.size > 0; }

  private patch(x: ArrayLike<number>, p: number[]) {
    const pts: number[] = [], ws: number[] = [], r = HAND.reach * this.scale;
    for (const i of this.c.mesh.surfPts) {
      const d = Math.hypot(x[3 * i] - p[0], x[3 * i + 1] - p[1], x[3 * i + 2] - p[2]);
      if (d < r) { pts.push(i); ws.push((1 - (d * d) / (r * r)) ** 2); }
    }
    if (!pts.length) { // (none in reach: the nearest)
      let best = 0, bd = Infinity;
      for (const i of this.c.mesh.surfPts) { const d = Math.hypot(x[3 * i] - p[0], x[3 * i + 1] - p[1], x[3 * i + 2] - p[2]); if (d < bd) { bd = d; best = i; } }
      pts.push(best); ws.push(1);
    }
    const s = ws.reduce((a, b) => a + b, 0);
    return { pts, w: ws.map((v) => v / s) };
  }

  grab(id: number, p: [number, number, number], x: ArrayLike<number>, now: number, clock: number, sx = 0, sy = 0) {
    const { pts, w } = this.patch(x, p);
    void clock;
    const C = this.middle(x);
    this.grips.set(id, { id, pts, w, want: [...p], plane: p[1], trail: [[now, ...p]], thrown: null, sx, sy, off: [p[0] - C[0], p[2] - C[2]] });
  }
  move(id: number, p: [number, number, number], now: number, sx = 0, sy = 0) {
    const g = this.grips.get(id);
    if (!g || g.thrown) return;
    g.want = p; g.sx = sx; g.sy = sy; g.trail.push([now, ...p]);
    while (g.trail.length > 2 && now - g.trail[0][0] > 100) g.trail.shift();
  }
  /** let go: if the finger was moving, its motion carries on a moment (`clock`: the creature's time; `now`: ms) */
  release(id: number, clock: number, now: number) {
    const g = this.grips.get(id);
    if (!g || g.thrown) return;
    this.grips.delete(id);
    const a = g.trail[0], b = g.trail[g.trail.length - 1], dt = (b[0] - a[0]) / 1000;
    if (dt < 0.01 || now - b[0] > 80) return;
    let v: [number, number, number] = [(b[1] - a[1]) / dt, 0, (b[3] - a[3]) / dt];
    const sp = Math.hypot(v[0], v[2]);
    const Z = this.zoom * this.scale, top = HAND.maxSpeed * Z;
    if (sp < HAND.flick * Z) return;
    if (sp > top) v = [(v[0] * top) / sp, 0, (v[2] * top) / sp];
    g.thrown = { at: clock, from: [...g.want], v };
    this.grips.set(-1000 - id, g);
  }
  /** catch everything: let go of every grip at once (no throw) */
  clear() { this.grips.clear(); }

  /**
   * each frame (dt, s): the grips' springs added to the hold; `repick` finds the skin under a screen point, to take hold
   * again when the patch has rolled away from the finger
   */
  springs(x: ArrayLike<number>, dt: number, clock: number, k: Float64Array, kt: Float64Array, repick?: (sx: number, sy: number) => [number, number, number] | null, nowMs?: number) {
    const n = this.c.mesh.n, vel = this.vel;
    // (velocities from the last positions that differ: on the GPU, positions come back only every frame or two)
    this.since += dt;
    const pv = this.prev;
    if (!pv) { this.prev = Float64Array.from(x as ArrayLike<number>); this.since = 0; }
    else if (pv[0] !== x[0] || pv[1] !== x[1] || pv[3 * n - 1] !== x[3 * n - 1]) {
      if (this.since > 0) for (let o = 0; o < 3 * n; o++) vel[o] = (x[o] - pv[o]) / this.since;
      pv.set(x as ArrayLike<number>); this.since = 0;
    }
    if (!this.grips.size) return;
    const R = this.c.mesh.R * this.scale, S = this.scale;
    for (const [id, g] of this.grips) {
      // where the finger is, or (thrown) where its motion carries it
      const W = g.want;
      let vW: number[] = [0, 0, 0];
      if (g.thrown) {
        // (a throw is a push, never a pull back: up to the finger's speed along its way, and no more)
        const t = clock - g.thrown.at;
        if (t > 2 * HAND.follow) { this.grips.delete(id); continue; }
        const v = g.thrown.v, sp = Math.hypot(v[0], v[2]), vP = [0, 0, 0];
        g.pts.forEach((i, q) => { for (let c = 0; c < 3; c++) vP[c] += g.w[q] * vel[3 * i + c]; });
        const short = Math.max(0, sp - (vP[0] * v[0] + vP[2] * v[2]) / sp);
        this.push(x, g, [0, 1, 2].map((c) => (v[c] / sp) * short * HAND.follow * HAND.throw), k, kt);
        continue;
      } else if (g.trail.length > 1) {
        const a = g.trail[0], b = g.trail[g.trail.length - 1], tt = (b[0] - a[0]) / 1000;
        // (a finger that has stopped moving is still: its last samples are not its speed now)
        if (tt > 0.01 && (nowMs === undefined || nowMs - b[0] < HAND.still)) vW = [(b[1] - a[1]) / tt, 0, (b[3] - a[3]) / tt];
      }
      // the patch: where it is, how fast
      const P = [0, 0, 0], vP = [0, 0, 0];
      g.pts.forEach((i, q) => { for (let c = 0; c < 3; c++) { P[c] += g.w[q] * x[3 * i + c]; vP[c] += g.w[q] * vel[3 * i + c]; } });
      // (rolled too far from the finger: take hold again under it)
      if (repick && (Math.hypot(W[0] - P[0], W[2] - P[2]) > HAND.slip * S || P[1] < g.plane - HAND.drop * R)) {
        const p = repick(g.sx, g.sy);
        if (p) { const np = this.patch(x, p); g.pts = np.pts; g.w = np.w; g.plane = p[1]; this.regrips++; continue; }
        // (nothing under the finger: it pulls on what it has, until it is too far from it to hold, and slips off)
        if (Math.hypot(W[0] - P[0], W[2] - P[2]) > HAND.far * S * this.zoom) { this.grips.delete(id); this.slips++; continue; }
      }
      // (level only: holding it by the top and pulling it down isn't asked of it, and would stop it rolling)
      const d = [W[0] - P[0] - HAND.lead * (vP[0] - vW[0]), 0, W[2] - P[2] - HAND.lead * (vP[2] - vW[2])];
      this.push(x, g, d, k, kt, P);
      if (HAND.tow > 0) {
        // (the middle toward where the finger has it: so a slow drag moves it, not just rocks it on its flat)
        // (and only for a slow finger, gone by the speed of a flick: a swipe rolls it, and throws it, as before)
        const fade = Math.max(0, 1 - Math.hypot(vW[0], vW[2]) / (HAND.towTop * this.zoom * S));
        const C = this.middle(x), vC = this.middle(vel);
        if (fade > 0) this.tow(x, fade, [W[0] - g.off[0] - C[0] - HAND.lead * (vC[0] - vW[0]), 0, W[2] - g.off[1] - C[2] - HAND.lead * (vC[2] - vW[2])], k, kt);
      }
    }
  }

  /** where its middle is (by mass), of positions or velocities */
  private middle(x: ArrayLike<number>): number[] {
    const n = this.c.mesh.n, m = this.c.mass, r = [0, 0, 0];
    let M = 0;
    for (let i = 0; i < n; i++) { M += m[i]; for (let c = 0; c < 3; c++) r[c] += m[i] * x[3 * i + c]; }
    return r.map((v) => v / M);
  }

  /** the whole body toward `d` (m, at most `excess`), by the low part of it: it slides, rather than rolls over its top */
  private tow(x: ArrayLike<number>, fade: number, d: number[], k: Float64Array, kt: Float64Array) {
    const n = this.c.mesh.n, S = this.scale, m = this.c.mass;
    let dl = Math.hypot(d[0], d[1], d[2]);
    if (dl < 1e-6) return;
    const t = dl > HAND.excess * S ? (HAND.excess * S) / dl : 1, dd = d.map((v) => v * t);
    // (by the bottom half, more the lower: pulled through its middle it would roll on the floor's friction, off its flat,
    //  and rock back when let go; pulled low, it slides, and stays where it is put)
    const C = this.middle(x), wt = this.bw;
    let M = 0; for (let i = 0; i < n; i++) M += (wt[i] = m[i] * Math.max(0, C[1] - x[3 * i + 1]) ** HAND.low);
    if (M <= 0) return;
    for (let i = 0; i < n; i++) {
      const ki = (fade * HAND.tow * S * S * wt[i]) / M;
      if (ki < 1e-9) continue;
      k[i] += ki;
      for (let c = 0; c < 3; c++) kt[3 * i + c] += ki * (x[3 * i + c] + dd[c]);
    }
  }

  /** the patch toward `d` (m) by at most `local`, and the excess over the whole body, weighted toward the patch */
  private push(x: ArrayLike<number>, g: Grip, d: number[], k: Float64Array, kt: Float64Array, P?: number[]) {
    const n = this.c.mesh.n, wid = HAND.width * this.c.mesh.R * this.scale, S = this.scale;
    if (!P) { P = [0, 0, 0]; g.pts.forEach((i, q) => { for (let c = 0; c < 3; c++) P![c] += g.w[q] * x[3 * i + c]; }); }
    {
      const dl = Math.hypot(d[0], d[1], d[2]), m = dl > HAND.local * S ? (HAND.local * S) / dl : 1;
      const loc = d.map((v) => v * m);
      // the patch, by at most `local`
      g.pts.forEach((i, q) => {
        const ki = HAND.k * S * S * g.w[q];
        k[i] += ki;
        for (let c = 0; c < 3; c++) kt[3 * i + c] += ki * (x[3 * i + c] + loc[c]);
      });
      // the excess, over the whole body, weighted toward the patch
      let ex = d.map((v, c) => v - loc[c]);
      const el = Math.hypot(ex[0], ex[1], ex[2]);
      if (el < 1e-6) return;
      if (el > HAND.excess * S) ex = ex.map((v) => (v * HAND.excess * S) / el);
      let s = 0;
      for (let i = 0; i < n; i++) {
        const q = Math.hypot(x[3 * i] - P[0], x[3 * i + 1] - P[1], x[3 * i + 2] - P[2]) / wid;
        s += (this.bw[i] = Math.exp(-0.5 * q * q) * this.c.mass[i]);
      }
      for (let i = 0; i < n; i++) {
        const ki = (HAND.broad * S * S * this.bw[i]) / s;
        if (ki < 1e-6) continue;
        k[i] += ki;
        for (let c = 0; c < 3; c++) kt[3 * i + c] += ki * (x[3 * i + c] + ex[c]);
      }
    }
  }
}
