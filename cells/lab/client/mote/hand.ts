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


/** the hand on the liquid body (flow.ts): what differs. A pull draws a strand out of it, far (local), and the body
 *  comes after only by its own flow and skin, not hauled (broad, tow small), and is never rolled hand over hand (slip
 *  far); a finger held still on it presses it down from the top, against the ground */
export const LIQUID: Partial<typeof HAND> & { press: number; pressAfter: number; pressSlop: number; pressIn: number; pressK: number; pressReach: number; arm: number; drag: number } = {
  local: 0.05, broad: 50, tow: 45, lead: 0.018, slip: 0.4, drop: 9, far: 0.3,
  /** how much longer a strand may draw the body out than it was, finger to rear (body radii); a finger past that drags the whole
   *  body after it (at `drag` N/m, as the tow), the rear's grip let go, rather than drawing the
   *  strand out further */
  arm: 0.7, drag: 600,
  /** a press: how deep (body radii), after how long still (s), still meaning moved less than this (m), how long it takes to go in (s) */
  press: 0.45, pressAfter: 0.22, pressSlop: 0.006, pressIn: 0.12,
  /** a press is a fingertip pushed in, not skin drawn out: this much stiffer, over this much wider a patch */
  pressK: 10, pressReach: 1.15,
};

export interface Grip {
  id: number; pts: number[]; w: number[];
  /** where the finger is (on the plane it took hold on), and its recent path (ms, x, y, z) */
  want: [number, number, number]; plane: number; trail: [number, number, number, number][];
  /** a throw: when let go (the creature's time), from where, at what velocity */
  thrown: { at: number; from: [number, number, number]; v: [number, number, number] } | null;
  /** the screen point, to take hold again under it */
  sx: number; sy: number;
  /** when it took hold (the creature's time), where, and whether the finger has since moved off it (a pull, not a press) */
  born: number; p0: [number, number, number]; moved: boolean; pressing?: boolean; top?: [number, number, number];
  /** the way a press goes: into the body along the line of sight (unit), else straight down */
  into: number[];
  /** the finger against the body's middle when it took hold (level): the tow keeps the middle there */
  off: [number, number];
}

export class Hand {
  /** the creature's size against its mesh (growth): the hand's lengths go with it, its stiffness with its square (so a bigger body is heavier in the hand) */
  scale = 1;
  /** how far the view is drawn back (pinched out) against its default: the finger's own limits (how far it may get
   *  ahead before it slips off, how fast it throws) go with it, so a swipe on the screen does the same at any zoom */
  zoom = 1;
  /** on the liquid body: HAND with LIQUID over it */
  liquid = false;
  /** what holds now (HAND, or HAND with LIQUID over it), made again at each grab and each frame's springs */
  private H: typeof HAND & Partial<typeof LIQUID> = HAND;
  private settle() { this.H = this.liquid ? { ...HAND, ...LIQUID } : HAND; }
  readonly grips = new Map<number, Grip>();
  private prev: Float64Array | null = null; private since = 0; private vel: Float64Array; private bw: Float64Array;
  /** re-takes of hold (for the page) */
  regrips = 0; slips = 0;
  constructor(readonly c: Creature) { this.vel = new Float64Array(3 * c.mesh.n); this.bw = new Float64Array(c.mesh.n); }

  get holding() { return this.grips.size > 0; }

  /** A single deliberate pull gives the liquid body's opposite contact patch purchase. */
  pullDirection(): [number, number] | null {
    if (!this.liquid || this.grips.size !== 1) return null;
    const grip = this.grips.values().next().value!;
    if (!grip.moved || grip.thrown || this.taut.has(grip.id)) return null;
    const x = grip.want[0]-grip.p0[0], z = grip.want[2]-grip.p0[2], length = Math.hypot(x,z);
    return length > LIQUID.pressSlop*this.scale ? [x/length,z/length] : null;
  }

  /** the strands at their full length: dragging the body, not drawing it out */
  private taut = new Set<number>();

  private patch(x: ArrayLike<number>, p: number[], reach = this.H.reach) {
    const pts: number[] = [], ws: number[] = [], r = reach * this.scale;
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

  grab(id: number, p: [number, number, number], x: ArrayLike<number>, now: number, clock: number, sx = 0, sy = 0, into?: number[]) {
    this.settle();
    const { pts, w } = this.patch(x, p, this.H.reach*(this.liquid ? 0.64 : 1));
    const C = this.middle(x);
    this.grips.set(id, { id, pts, w, want: [...p], plane: p[1], trail: [[now, ...p]], thrown: null, sx, sy, off: [p[0] - C[0], p[2] - C[2]], born: clock, p0: [...p], moved: false, into: into ? [into[0], into[1], into[2]] : [0, -1, 0] });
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
    this.grips.delete(id); this.taut.delete(id);
    const a = g.trail[0], b = g.trail[g.trail.length - 1], dt = (b[0] - a[0]) / 1000;
    if (dt < 0.01 || now - b[0] > 80) return;
    let v: [number, number, number] = [(b[1] - a[1]) / dt, 0, (b[3] - a[3]) / dt];
    const sp = Math.hypot(v[0], v[2]);
    const Z = this.zoom * this.scale, top = this.H.maxSpeed * Z;
    if (sp < this.H.flick * Z) return;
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
    this.settle();
    const R = this.c.mesh.R * this.scale, S = this.scale;
    for (const [id, g] of this.grips) {
      // where the finger is, or (thrown) where its motion carries it
      const W = g.want;
      let vW: number[] = [0, 0, 0];
      if (g.thrown) {
        // (a throw is a push, never a pull back: up to the finger's speed along its way, and no more)
        const t = clock - g.thrown.at;
        if (t > 2 * this.H.follow) { this.grips.delete(id); continue; }
        const v = g.thrown.v, sp = Math.hypot(v[0], v[2]), vP = [0, 0, 0];
        g.pts.forEach((i, q) => { for (let c = 0; c < 3; c++) vP[c] += g.w[q] * vel[3 * i + c]; });
        const short = Math.max(0, sp - (vP[0] * v[0] + vP[2] * v[2]) / sp);
        this.push(x, g, [0, 1, 2].map((c) => (v[c] / sp) * short * this.H.follow * this.H.throw), k, kt);
        continue;
      } else if (g.trail.length > 1) {
        const a = g.trail[0], b = g.trail[g.trail.length - 1], tt = (b[0] - a[0]) / 1000;
        // (a finger that has stopped moving is still: its last samples are not its speed now)
        if (tt > 0.01 && (nowMs === undefined || nowMs - b[0] < this.H.still)) vW = [(b[1] - a[1]) / tt, 0, (b[3] - a[3]) / tt];
      }
      // the patch: where it is, how fast
      const P = [0, 0, 0], vP = [0, 0, 0];
      g.pts.forEach((i, q) => { for (let c = 0; c < 3; c++) { P[c] += g.w[q] * x[3 * i + c]; vP[c] += g.w[q] * vel[3 * i + c]; } });
      // (rolled too far from the finger: take hold again under it)
      if (repick && (Math.hypot(W[0] - P[0], W[2] - P[2]) > this.H.slip * S || P[1] < g.plane - this.H.drop * R)) {
        const p = repick(g.sx, g.sy);
        if (p) { const np = this.patch(x, p); g.pts = np.pts; g.w = np.w; g.plane = p[1]; this.regrips++; continue; }
        // (nothing under the finger: it pulls on what it has, until it is too far from it to hold, and slips off)
        if (Math.hypot(W[0] - P[0], W[2] - P[2]) > this.H.far * S * this.zoom) { this.grips.delete(id); this.slips++; continue; }
      }
      // (level only: holding it by the top and pulling it down isn't asked of it, and would stop it rolling)
      const d = [W[0] - P[0] - this.H.lead * (vP[0] - vW[0]), 0, W[2] - P[2] - this.H.lead * (vP[2] - vW[2])];
      // (on the liquid body, a finger kept still where it took hold presses it down, slowly in; once it has moved, it pulls)
      if (this.liquid) {
        const L = LIQUID;
        if (!g.moved && Math.hypot(W[0] - g.p0[0], W[2] - g.p0[2]) > L.pressSlop * S * this.zoom) g.moved = true;
        const t = clock - g.born - L.pressAfter;
        if (!g.moved && t > 0) {
          // (pressing: a wider, stiffer patch, taken afresh about where it took hold, once)
          if (!g.pressing) {
            // (from its top, over where it was touched: down against the ground, as the films squash it; pressed
            //  along the line of sight from a low view it would only be shoved away)
            g.pressing = true;
            let top = -1; for (const i of this.c.mesh.surfPts) if (Math.hypot(x[3 * i] - P[0], x[3 * i + 2] - P[2]) < 0.5 * R && (top < 0 || x[3 * i + 1] > x[3 * top + 1])) top = i;
            const q: [number, number, number] = top < 0 ? [P[0], P[1], P[2]] : [x[3 * top], x[3 * top + 1], x[3 * top + 2]];
            const r0 = this.H.reach; this.H = { ...this.H, reach: r0 * L.pressReach }; const np = this.patch(x, q); g.pts = np.pts; g.w = np.w; this.settle();
            g.top = q; g.into = [0, -1, 0];
            // (the patch has moved: where it is now)
            P[0] = 0; P[1] = 0; P[2] = 0; g.pts.forEach((i, j) => { for (let c = 0; c < 3; c++) P[c] += g.w[j] * x[3 * i + c]; });
          }
          const depth = L.press * R * Math.min(1, t / L.pressIn);
          const from = g.top ?? g.p0;
          for (let c = 0; c < 3; c++) d[c] = from[c] + g.into[c] * depth - P[c];
          const H0 = this.H; this.H = { ...H0, k: H0.k * L.pressK, local: Math.max(H0.local, L.press * R) };
          this.push(x, g, d, k, kt, P); this.H = H0;
          continue;
        }
        // (a strand drawn out to its full length: the finger past that drags the whole body, and the strand no further.
        //  Its length is from the body's rear, not its middle: the liquid flows into a strand, and its middle with it)
        const C = this.middle(x), wx = W[0] - C[0], wz = W[2] - C[2], wl = Math.hypot(wx, wz);
        let len = 0;
        if (wl > 1e-6) for (let i = 0; i < n; i++) len = Math.max(len, ((W[0] - x[3 * i]) * wx + (W[2] - x[3 * i + 2]) * wz) / wl);
        const lim = Math.hypot(g.off[0], g.off[1]) + (1 + L.arm) * R;
        if (g.moved && len > lim) {
          this.taut.add(id);
          const over = len - lim, ux = wx / wl, uz = wz / wl;
          d[0] -= ux * over; d[2] -= uz * over;
          this.push(x, g, d, k, kt, P);
          const H0 = this.H; this.H = { ...H0, tow: L.drag };
          this.tow(x, 1, [ux * over, 0, uz * over], k, kt); this.H = H0;
          continue;
        }
        this.taut.delete(id);
      }
      this.push(x, g, d, k, kt, P);
      if (this.H.tow > 0) {
        // (the middle toward where the finger has it: so a slow drag moves it, not just rocks it on its flat)
        // (and only for a slow finger, gone by the speed of a flick: a swipe rolls it, and throws it, as before)
        const fade = Math.max(0, 1 - Math.hypot(vW[0], vW[2]) / (this.H.towTop * this.zoom * S));
        const C = this.middle(x), vC = this.middle(vel);
        if (fade > 0) this.tow(x, fade, [W[0] - g.off[0] - C[0] - this.H.lead * (vC[0] - vW[0]), 0, W[2] - g.off[1] - C[2] - this.H.lead * (vC[2] - vW[2])], k, kt);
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
    const t = dl > this.H.excess * S ? (this.H.excess * S) / dl : 1, dd = d.map((v) => v * t);
    // (by the bottom half, more the lower: pulled through its middle it would roll on the floor's friction, off its flat,
    //  and rock back when let go; pulled low, it slides, and stays where it is put)
    const C = this.middle(x), wt = this.bw;
    let M = 0; for (let i = 0; i < n; i++) M += (wt[i] = m[i] * Math.max(0, C[1] - x[3 * i + 1]) ** this.H.low);
    if (M <= 0) return;
    for (let i = 0; i < n; i++) {
      const ki = (fade * this.H.tow * S * S * wt[i]) / M;
      if (ki < 1e-9) continue;
      k[i] += ki;
      for (let c = 0; c < 3; c++) kt[3 * i + c] += ki * (x[3 * i + c] + dd[c]);
    }
  }

  /** the patch toward `d` (m) by at most `local`, and the excess over the whole body, weighted toward the patch */
  private push(x: ArrayLike<number>, g: Grip, d: number[], k: Float64Array, kt: Float64Array, P?: number[]) {
    const n = this.c.mesh.n, wid = this.H.width * this.c.mesh.R * this.scale, S = this.scale;
    if (!P) { P = [0, 0, 0]; g.pts.forEach((i, q) => { for (let c = 0; c < 3; c++) P![c] += g.w[q] * x[3 * i + c]; }); }
    {
      const dl = Math.hypot(d[0], d[1], d[2]), m = dl > this.H.local * S ? (this.H.local * S) / dl : 1;
      const loc = d.map((v) => v * m);
      const stiffness = this.H.k * (this.liquid && g.moved && !g.thrown ? 2.5 : 1) * S * S;
      // the patch, by at most `local`
      g.pts.forEach((i, q) => {
        const ki = stiffness * g.w[q];
        k[i] += ki;
        for (let c = 0; c < 3; c++) kt[3 * i + c] += ki * (x[3 * i + c] + loc[c]);
      });
      // the excess, over the whole body, weighted toward the patch
      let ex = d.map((v, c) => v - loc[c]);
      const el = Math.hypot(ex[0], ex[1], ex[2]);
      if (el < 1e-6) return;
      if (el > this.H.excess * S) ex = ex.map((v) => (v * this.H.excess * S) / el);
      let s = 0;
      for (let i = 0; i < n; i++) {
        const q = Math.hypot(x[3 * i] - P[0], x[3 * i + 1] - P[1], x[3 * i + 2] - P[2]) / wid;
        s += (this.bw[i] = Math.exp(-0.5 * q * q) * this.c.mass[i]);
      }
      for (let i = 0; i < n; i++) {
        const ki = (this.H.broad * S * S * this.bw[i]) / s;
        if (ki < 1e-6) continue;
        k[i] += ki;
        for (let c = 0; c < 3; c++) kt[3 * i + c] += ki * (x[3 * i + c] + ex[c]);
      }
    }
  }
}
