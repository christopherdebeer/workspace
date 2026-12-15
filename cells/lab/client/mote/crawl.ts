/**
 * Mote: crawling, the creature's own way of moving. Nothing here moves its middle: what the controller changes is
 * the body's shape at rest and its grip on the ground, and the solver does the rest. Three things:
 *
 * - Active deformation. Each tetrahedron's rest shape is stretched along a direction and narrowed across it, by a
 *   bounded amount, its volume kept: a log strain e(m mᵀ − (I − m mᵀ)/2), summed over what asks for it, through
 *   exp (to second order). The solvers read a tetrahedron's rest shape through B, the inverse of its edges at rest;
 *   a rest shape A·Dm has B·A⁻¹. So a stretched rest shape is a tetrahedron that wants to be longer: it pushes out
 *   until the floor's friction or its neighbours stop it.
 * - Adhesion. Surface points touching the floor or a grain can be glued where they are: a spring to an anchor, of
 *   finite strength; pulled harder than that, the anchor slips after the point (as the skin is dragged over the
 *   ground); released, it lets go.
 * - Polarity. A preferred direction, horizontal, turning slowly toward where it is asked to go.
 *
 * The cycle, for each of two lobes half a cycle apart (so one is reaching while the other pulls):
 *
 *   extend    the front, about the lobe's direction (the polarity, give or take), stretches forward and a little
 *             up, so it lifts and reaches; the rear holds by its glue
 *   purchase  front points now touching the ground are glued; if none touch (it reached over nothing, or into a
 *             grain it can't grip), it explores: the lobe turns and reaches again
 *   contract  the rear's glue lets go; the front relaxes and the middle and rear shorten along the way it is going,
 *             drawn toward the front's grip
 *   regrip    rear points touching the ground are glued, then the front's let go, and the rear relaxes (pushing
 *             the front on) as the next reach begins; each change of shape made with the right end held
 *
 * Asked to stop, each lobe finishes its cycle and rests. Its failures are the physics', not scripted: a front that
 * slips (its glue overloaded), a rear caught on a grain, a lobe reaching over a gap.
 */
import type { Creature } from './creature';
import { contacts, type World } from './world';

/** the cycle's length (s), the most a lobe stretches and the rear shortens (log strain), the glue (N/m a point, N a point before it slips) */
/** rolling (the gait): how hard the leading top reaches over (log strain), where the reach is centred (radians up from
 *  the front), how far ahead of the middle a landing foot is glued and how far behind it it is let go (body radii),
 *  how long the leading edge may go without finding ground before it turns */
export const ROLL = { radial: 2, speed: 0.05, gain: 3, ki: 3, lean0: 0.2, brake: 0.3, reach: 0.4, at: 0.785, glueAhead: 0.0, letGoBehind: -0.15, flat: 0.1, lost: 1.2 };

export const CRAWL = { gait: 'roll' as 'roll' | 'inch', period: 1.0, extend: 0.7, contract: 0.5, glueK: 500, glueF: 2.5, lift: 0, turn: 1.4, touch: 0.004, lobes: 1, gripSpan: 99, flat: 0.4 };

/** probing at rest: how far a probe reaches (log strain), how narrow (body radii), its lift, the pull that tests a grip */
export const PROBE = { extend: 0.8, narrow: 0.5, lift: 0.05, test: 0.12, rest: [1.2, 3.5], reach: [1.0, 1.8], hold: [2, 5] };

interface Lobe { off: number; t: number; idle: boolean; front: number[]; rear: number[]; explored: number }

export class Crawl {
  /** the rest shapes it wants now: each tetrahedron's B (3×3 row-major), and each point's row of it (as the solvers keep them) */
  readonly B: Float64Array; readonly adjR: Float64Array;
  /** the preferred direction (x, z), and where it is asked to go (null: settle) */
  polarity: [number, number] = [1, 0];
  drive: [number, number] | null = null;
  /** its size against the mesh (growth): rest shapes, lengths and the glue go with it */
  scale = 1; private shapedAt = 1;
  /** its rest shape as it has grown so far (see creature.ts grownShape), if not the creature's own */
  private base: Float64Array | null = null;
  setBase(B: Float64Array) { this.base = B; this.B0s = null; }
  /** how much of its own way of moving it has yet (0–1: the smallest only oozes) */
  able = 1;
  /** how hard it works (0–1): its metabolism's say; a depleted body reaches less and pulls less, and still goes */
  power = 1;
  /** probing at rest: whether it may now (main.ts says: left alone, not crawling), and a way that interests it (x, z) */
  probe = false; interest: [number, number] | null = null;
  /** probes put out, and how many found something to hold */
  probes = 0; holds = 0;
  private pr: { phase: 'rest' | 'reach' | 'hold' | 'back'; t: number; len: number; dir: number; glued: number[]; onGrain: boolean } = { phase: 'rest', t: 0, len: 2, dir: 0, glued: [], onGrain: false };
  /** glued points: their anchors (world) */
  readonly glue = new Map<number, [number, number, number]>();
  /** what it's doing, for the page: still, crawling, settling; and how many times a lobe found no purchase, and how many slips */
  state: 'still' | 'crawling' | 'settling' = 'still'; explores = 0; slips = 0;
  private lobes: Lobe[] = []; private spread = 0;
  private e: Float64Array; private m: Float64Array;
  private rc: number[]; private R0: number;
  private get R() { return this.R0 * this.scale; }
  private rnd = 1;

  constructor(readonly c: Creature) {
    const nt = c.mesh.nt, n = c.mesh.n, r = c.mesh.rest;
    this.B = Float64Array.from(c.B); this.adjR = Float64Array.from(c.adjR);
    this.e = new Float64Array(9 * nt); this.m = new Float64Array(9);
    this.rc = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) this.rc[k] += r[3 * i + k] / n;
    this.R0 = c.mesh.R;
    for (let k = 0; k < CRAWL.lobes; k++) this.lobes.push({ off: 0, t: k * 0.5 * CRAWL.period, idle: true, front: [], rear: [], explored: 0 });
  }

  private rand() { this.rnd = (this.rnd * 16807) % 2147483647; return this.rnd / 2147483647; }

  /** advance `dt` seconds of the creature's time with it at `x`: its rest shapes (B, adjR) and glue updated; true if the shapes changed */
  step(dt: number, x: ArrayLike<number>, world: World): boolean {
    const c = this.c, n = c.mesh.n, T = c.mesh.tets, nt = c.mesh.nt;
    const cen = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) cen[k] += x[3 * i + k] / n;
    // polarity turns toward the drive
    if (this.drive) {
      const want = Math.atan2(this.drive[1], this.drive[0]), have = Math.atan2(this.polarity[1], this.polarity[0]);
      let d = want - have; d = Math.atan2(Math.sin(d), Math.cos(d));
      const a = have + Math.max(-CRAWL.turn * dt, Math.min(CRAWL.turn * dt, d));
      this.polarity = [Math.cos(a), Math.sin(a)];
      for (const l of this.lobes) if (l.idle) { l.idle = false; l.off = (this.rand() - 0.5) * 0.5; }
      if (this.state !== 'crawling') { this.state = 'crawling'; if (CRAWL.gait === 'inch') this.gripRear(this.lobes[0], x, cen, world); }
    } else if (this.state === 'crawling') this.state = 'settling';

    // the body's turn from its rest shape (polar decomposition of the points' spread against their rest spread)
    const Rot = this.rotation(x, cen);

    // each lobe through its cycle
    const P = CRAWL.period;
    this.e.fill(0);
    // (crawling, it spreads itself on the ground: lower and wider, its volume kept, eased in and out)
    this.spread += ((this.state === 'crawling' ? 1 : 0) - this.spread) * Math.min(1, dt * 2.5);
    if (this.spread > 0.01) { const mUp = this.toRest(Rot, [0, 1, 0]); for (let t = 0; t < nt; t++) this.addStrain(t, mUp, -(CRAWL.gait === 'roll' ? ROLL.flat : CRAWL.flat) * this.spread * (0.5 + 0.5 * this.power)); }
    let active = false;
    if (CRAWL.gait === 'roll') active = this.rolling(dt, x, cen, world, Rot);
    else for (const l of this.lobes) {
      if (l.idle) continue;
      active = true;
      const u0 = l.t / P;
      l.t += dt;
      let u = l.t / P;
      const q = this.dir(l), crossed = (k: number) => u0 < k && u >= k;
      if (crossed(0.45)) {
        if (!this.gripFront(l, x, cen, world, q)) {
          // no purchase: reach again, another way
          l.off += (this.rand() < 0.5 ? -1 : 1) * (0.5 + 0.5 * this.rand()); l.explored++; this.explores++;
          l.t = 0.1 * P; u = 0.1;
          if (l.explored > 4) { l.off = (this.rand() - 0.5) * 0.4; l.explored = 0; }
        } else l.explored = 0;
      }
      if (crossed(0.48)) this.letGo(l.rear), (l.rear = []);
      if (crossed(0.74)) this.gripRear(l, x, cen, world);
      if (crossed(0.78)) this.letGo(l.front), (l.front = []);
      if (u >= 1) {
        l.t -= P; u -= 1;
        if (!this.drive) { l.idle = true; this.letGo(l.rear); l.rear = []; continue; }
        l.off = Math.max(-0.6, Math.min(0.6, l.off * 0.5 + (this.rand() - 0.5) * 0.5));
      }
      // how much it reaches, and how much it pulls, now
      const ss = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
      const ext = u < 0.45 ? ss(0, 0.35, u) : 1 - ss(0.45, 0.68, u);
      const con = ss(0.45, 0.68, u) * (1 - ss(0.8, 1, u));
      const up = [q[0], CRAWL.lift, q[1]], ul = Math.hypot(up[0], up[1], up[2]);
      const mExt = this.toRest(Rot, [up[0] / ul, up[1] / ul, up[2] / ul]), mCon = this.toRest(Rot, [q[0], 0, q[1]]);
      for (let t = 0; t < nt; t++) {
        let s = 0;
        for (let k = 0; k < 4; k++) { const v = 3 * T[4 * t + k]; s += ((x[v] - cen[0]) * q[0] + (x[v + 2] - cen[2]) * q[1]) / 4; }
        s /= this.R;
        const wf = ss(-0.1, 0.9, s), wr = ss(0.5, -0.5, s);
        if (ext > 0 && wf > 0) this.addStrain(t, mExt, CRAWL.extend * ext * wf * this.power);
        if (con > 0 && wr > 0) this.addStrain(t, mCon, -CRAWL.contract * con * wr * this.power);
      }
    }
    if (!active && this.state === 'settling' && this.spread < 0.02) { this.state = 'still'; this.glue.clear(); this.pr.glued = []; }
    // (at rest, left alone: it feels about)
    if (this.state === 'still' && this.probe) this.probing(dt, x, cen, world, Rot);
    else { this.endProbe(); if (this.state === 'crawling') this.pr.phase = 'rest'; }

    // the glue: an anchor pulled too far slips after its point
    const dmax = (CRAWL.glueF / CRAWL.glueK) * this.scale;
    for (const [i, a] of this.glue) {
      const dx = x[3 * i] - a[0], dy = x[3 * i + 1] - a[1], dz = x[3 * i + 2] - a[2], d = Math.hypot(dx, dy, dz);
      if (d > dmax) { const k = 1 - dmax / d; a[0] += dx * k; a[1] += dy * k; a[2] += dz * k; this.slips++; }
    }
    return this.shape();
  }

  /** a probe: a narrow pseudopod put out a little lifted, toward what interests it or anywhere; if its tip finds a grain
   *  it grips and holds a while (testing the grip with a little pull), the floor only sometimes; then draws back and rests */
  private probing(dt: number, x: ArrayLike<number>, cen: number[], world: World, Rot: number[]) {
    const P = this.pr, rr = (a: number[]) => a[0] + (a[1] - a[0]) * this.rand();
    const ss = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    P.t += dt;
    let amt = 0, pull = 0;
    if (P.phase === 'rest') {
      if (P.t > P.len) {
        P.dir = this.interest ? Math.atan2(this.interest[1], this.interest[0]) + (this.rand() - 0.5) * 0.5 : this.rand() * 6.283;
        P.phase = 'reach'; P.t = 0; P.len = rr(PROBE.reach); this.probes++;
      }
    } else if (P.phase === 'reach') {
      amt = ss(0, P.len, P.t);
      // (a grain grips the moment the tip touches it, while it reaches and a little after: the body lags its shape)
      const late = P.t >= P.len + 0.6;
      if (P.t > 0.4 * P.len) {
        const q: [number, number] = [Math.cos(P.dir), Math.sin(P.dir)], grain: number[] = [], floor: number[] = [];
        for (const i of this.c.mesh.surfPts) {
          const s = ((x[3 * i] - cen[0]) * q[0] + (x[3 * i + 2] - cen[2]) * q[1]) / this.R;
          if (s < 0.55) continue;
          contacts(world, x[3 * i], x[3 * i + 1], x[3 * i + 2], CRAWL.touch * this.scale, (gap, _nx, ny) => { if (gap < CRAWL.touch * this.scale) (ny < 0.7 ? grain : floor).push(i); });
        }
        const hold = grain.length ? grain : late && floor.length && this.rand() < 0.5 ? floor : [];
        if (hold.length) {
          for (const i of new Set(hold)) { this.glue.set(i, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]); P.glued.push(i); }
          P.onGrain = grain.length > 0; P.phase = 'hold'; P.t = 0; P.len = rr(PROBE.hold) * (P.onGrain ? 1 : 0.35); this.holds++;
        } else if (late) { P.phase = 'back'; P.t = 0; P.len = 0.9; }
      }
    } else if (P.phase === 'hold') {
      amt = 1; pull = ss(0, 0.6, P.t) * (1 - ss(P.len - 0.5, P.len, P.t));
      if (P.t >= P.len) { this.endProbe(); P.phase = 'back'; P.t = 0; P.len = 0.9; }
    } else {
      amt = 1 - ss(0, P.len, P.t);
      if (P.t >= P.len) { P.phase = 'rest'; P.t = 0; P.len = rr(PROBE.rest); }
    }
    if (amt <= 0.001 && pull <= 0.001) return;
    const q: [number, number] = [Math.cos(P.dir), Math.sin(P.dir)], up = [q[0], PROBE.lift, q[1]], ul = Math.hypot(up[0], up[1], up[2]);
    const mExt = this.toRest(Rot, [up[0] / ul, up[1] / ul, up[2] / ul]), mCon = this.toRest(Rot, [q[0], 0, q[1]]);
    const T = this.c.mesh.tets, nt = this.c.mesh.nt;
    for (let t = 0; t < nt; t++) {
      let s = 0, lat = 0;
      for (let k = 0; k < 4; k++) {
        const v = 3 * T[4 * t + k], dx = x[v] - cen[0], dz = x[v + 2] - cen[2], a = dx * q[0] + dz * q[1];
        s += a / 4; lat += Math.abs(-dx * q[1] + dz * q[0]) / 4;
      }
      s /= this.R; lat /= this.R;
      const w = ss(0.1, 0.95, s) * ss(PROBE.narrow, PROBE.narrow * 0.3, lat);
      if (w > 0) this.addStrain(t, mExt, PROBE.extend * amt * w * this.power);
      // (holding: the base draws a little toward the tip, testing the grip)
      const wb = ss(0.6, -0.2, s) * ss(0.2, 0.6, s + 0.6);
      if (pull > 0 && wb > 0) this.addStrain(t, mCon, -PROBE.test * pull * wb);
    }
  }
  /** the rolling gait. In the vertical plane through the way it is going, each tetrahedron is at an angle φ about the
   *  middle (0 the front, π/2 the top). Its rest shape is stretched along the way a forward roll would carry it there
   *  (forward on top, down at the front, back underneath, up behind) by reach·cos(φ − at): the leading top reaches
   *  forward and over, the trailing underside draws in. The field stays with the world while the body turns through it,
   *  so whatever comes over the top reaches in its turn. Feet are glued as they land ahead of the middle and let go as
   *  they pass behind it, so it pivots over its front grip and the weight it has put forward tips it on: it rolls.
   *  The leading edge, reaching ahead and down, is also its probing: what it lands on (floor or grain) it grips. */
  private rolling(dt: number, x: ArrayLike<number>, cen: number[], world: World, Rot: number[]): boolean {
    const L = this.lobes[0];
    const go = this.drive ? 1 : 0;
    this.amp += (go - this.amp) * Math.min(1, dt * (go ? 1.5 : 3));
    if (this.amp < 0.01 && !go) { this.li = ROLL.lean0; this.vel = 0; this.lastCen = null; if (L.front.length) { this.letGo(L.front); L.front = []; } return false; }
    if (go && L.idle) L.idle = false;
    // (the way it leads wanders a little, and turns if the leading edge finds nothing)
    L.off += (this.rand() - 0.5) * dt * 0.6; L.off *= 1 - dt * 0.3;
    const q = this.dir(L);
    // (how fast it is going its way, smoothed; the lean follows it: further when slow, back when too fast)
    if (this.lastCen) {
      const id = 1 / Math.max(dt, 1e-4), dx = (cen[0] - this.lastCen[0]) * id, dz = (cen[2] - this.lastCen[2]) * id, k = Math.min(1, dt * 4);
      this.vel += (dx * q[0] + dz * q[1] - this.vel) * k; this.side += (-dx * q[1] + dz * q[0] - this.side) * k;
      // (going aslant of where it means to: it leans the other way a little)
      L.off -= Math.max(-0.5, Math.min(0.5, (this.side / Math.max(0.02, Math.abs(this.vel))) * 0.8)) * dt;
      L.off = Math.max(-0.8, Math.min(0.8, L.off));
    }
    this.lastCen = cen.slice();
    const target = ROLL.speed * Math.sqrt(this.scale) * (0.5 + 0.5 * this.power) * this.able;
    this.li = Math.max(-ROLL.brake, Math.min(ROLL.reach, this.li + ROLL.ki * (target - this.vel) * dt * this.amp));
    const lean = Math.max(-ROLL.brake, Math.min(ROLL.reach, this.li + ROLL.gain * (target - this.vel)));
    const T = this.c.mesh.tets, nt = this.c.mesh.nt, A = lean * this.amp;
    for (let t = 0; t < nt; t++) {
      let s = 0, y = 0;
      for (let k = 0; k < 4; k++) { const v = 3 * T[4 * t + k], dx = x[v] - cen[0], dz = x[v + 2] - cen[2]; s += (dx * q[0] + dz * q[1]) / 4; y += (x[v + 1] - cen[1]) / 4; }
      const r = Math.hypot(s, y) / this.R;
      if (r < 0.05) continue;
      const phi = Math.atan2(y, s), w = Math.min(1, r / 0.6);
      const tw = ROLL.radial === 2 ? [Math.cos(ROLL.at) * q[0], Math.sin(ROLL.at), Math.cos(ROLL.at) * q[1]] : ROLL.radial ? [Math.cos(phi) * q[0], Math.sin(phi), Math.cos(phi) * q[1]] : [Math.sin(phi) * q[0], -Math.cos(phi), Math.sin(phi) * q[1]];
      this.addStrain(t, this.toRest(Rot, tw), ROLL.radial === 2 ? A : A * w * Math.cos(phi - ROLL.at));
    }
    // feet: glue what lands ahead, let go what has passed behind
    const sOf = (i: number) => ((x[3 * i] - cen[0]) * q[0] + (x[3 * i + 2] - cen[2]) * q[1]) / this.R;
    if (go) for (const i of this.touching(x, cen, world, q, ROLL.glueAhead, 99)) if (!this.glue.has(i)) { this.glue.set(i, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]); L.front.push(i); }
    const keep: number[] = [];
    for (const i of L.front) { if (!go || sOf(i) < ROLL.letGoBehind) this.glue.delete(i); else keep.push(i); }
    L.front = keep;
    // (nothing held ahead for a while: it turns, feeling for another way)
    if (go) {
      this.lostT = keep.length ? 0 : this.lostT + dt;
      if (this.lostT > ROLL.lost) { L.off += (this.rand() < 0.5 ? -1 : 1) * (0.6 + 0.4 * this.rand()); this.lostT = 0; this.explores++; }
    }
    return true;
  }
  private B0s: Float64Array | null = null;
  private amp = 0; private lostT = 0; private vel = 0; private side = 0; private li = ROLL.lean0; private lastCen: number[] | null = null;
  /** its speed its way (m/s, smoothed), for the page */
  get speed() { return this.vel; }

  private endProbe() {
    const P = this.pr;
    if (P.glued.length) { for (const i of P.glued) this.glue.delete(i); P.glued = []; }
    if (P.phase === 'reach' || P.phase === 'hold') { P.phase = 'back'; P.t = 0; P.len = 0.9; }
  }
  /** what it's doing at rest, for the page */
  get probeState() { return this.pr.phase === 'hold' ? (this.pr.onGrain ? 'gripping a grain' : 'holding the floor') : this.pr.phase === 'reach' ? 'probing' : this.pr.phase === 'back' ? 'drawing back' : 'resting'; }

  /** touched: it lets go of the ground at once and gives up the stride it was in (its shape eases back) */
  interrupt() {
    this.glue.clear(); this.drive = null; this.pr.glued = []; if (this.pr.phase !== 'rest') { this.pr.phase = 'back'; this.pr.t = 0; this.pr.len = 0.6; }
    for (const l of this.lobes) { l.idle = true; l.front = []; l.rear = []; l.t = 0; }
    if (this.state !== 'still') this.state = 'settling';
  }

  /** the glue's springs added to the hold (per point stiffness, and stiffness times anchor) */
  springs(k: Float64Array, kt: Float64Array) {
    const g = CRAWL.glueK * this.scale; // (adhesion goes with area, s², its reach with s: stiffness with s)
    for (const [i, a] of this.glue) { k[i] += g; kt[3 * i] += g * a[0]; kt[3 * i + 1] += g * a[1]; kt[3 * i + 2] += g * a[2]; }
  }

  private dir(l: Lobe): [number, number] {
    const a = Math.atan2(this.polarity[1], this.polarity[0]) + l.off;
    return [Math.cos(a), Math.sin(a)];
  }

  /** surface points on the side `q` (s above `lo`, below `hi`, in body radii), touching the floor or a grain */
  private touching(x: ArrayLike<number>, cen: number[], world: World, q: [number, number], lo: number, hi: number): number[] {
    const out: number[] = [];
    for (const i of this.c.mesh.surfPts) {
      const s = ((x[3 * i] - cen[0]) * q[0] + (x[3 * i + 2] - cen[2]) * q[1]) / this.R;
      if (s < lo || s > hi) continue;
      let near = false;
      contacts(world, x[3 * i], x[3 * i + 1], x[3 * i + 2], CRAWL.touch * this.scale, (gap) => { if (gap < CRAWL.touch * this.scale) near = true; });
      if (near) out.push(i);
    }
    return out;
  }
  private gripFront(l: Lobe, x: ArrayLike<number>, cen: number[], world: World, q: [number, number]): boolean {
    // (only the furthest forward of what touches: the grip at the reach's end, so that what relaxes behind it comes on)
    const all = this.touching(x, cen, world, q, 0.15, 99);
    const sOf = (i: number) => (x[3 * i] - cen[0]) * q[0] + (x[3 * i + 2] - cen[2]) * q[1];
    const top = all.length ? Math.max(...all.map(sOf)) : 0;
    const pts = all.filter((i) => sOf(i) > top - CRAWL.gripSpan);
    for (const i of pts) if (!this.glue.has(i)) { this.glue.set(i, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]); l.front.push(i); }
    return pts.length > 0;
  }
  private gripRear(l: Lobe, x: ArrayLike<number>, cen: number[], world: World) {
    for (const i of this.touching(x, cen, world, this.dir(l), -99, -0.25)) if (!this.glue.has(i)) { this.glue.set(i, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]); l.rear.push(i); }
  }
  private letGo(pts: number[]) { for (const i of pts) this.glue.delete(i); }

  /** add log strain e along material direction m to tetrahedron t: e (m mᵀ − (I − m mᵀ)/2), traceless (volume kept) */
  private addStrain(t: number, m: number[], e: number) {
    const E = this.e, o = 9 * t;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) E[o + 3 * a + b] += e * (1.5 * m[a] * m[b] - (a === b ? 0.5 : 0));
  }

  /** B = B₀ A⁻¹, A⁻¹ = exp(−E) ≈ I − E + E²/2 (|E| is kept small); the points' rows from it */
  private shape(): boolean {
    const c = this.c, nt = c.mesh.nt, B = this.B, E = this.e, Ai = this.m;
    let changed = false;
    if (this.scale !== this.shapedAt || !this.B0s) { this.B0s = (this.base ?? c.B).map((v) => v / this.scale); this.shapedAt = this.scale; }
    const B0 = this.B0s;
    for (let t = 0; t < nt; t++) {
      const o = 9 * t;
      let zero = true;
      for (let k = 0; k < 9; k++) if (E[o + k] !== 0) { zero = false; break; }
      if (zero) {
        let same = true; for (let k = 0; k < 9; k++) if (B[o + k] !== B0[o + k]) { same = false; break; }
        if (same) continue;
        for (let k = 0; k < 9; k++) B[o + k] = B0[o + k];
        changed = true; continue;
      }
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        let e2 = 0; for (let k = 0; k < 3; k++) e2 += E[o + 3 * a + k] * E[o + 3 * k + b];
        Ai[3 * a + b] = (a === b ? 1 : 0) - E[o + 3 * a + b] + 0.5 * e2;
      }
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        let s = 0; for (let k = 0; k < 3; k++) s += B0[o + 3 * a + k] * Ai[3 * k + b];
        B[o + 3 * a + b] = s;
      }
      changed = true;
    }
    if (!changed) return false;
    // (each point's row: the same order as the creature's topology)
    const T = c.mesh.tets, fill = c.adjStart.slice(0, c.mesh.n);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 4; k++) {
      const e = fill[T[4 * t + k]]++, o = 9 * t, R = this.adjR;
      if (k === 0) { R[3 * e] = -(B[o] + B[o + 3] + B[o + 6]); R[3 * e + 1] = -(B[o + 1] + B[o + 4] + B[o + 7]); R[3 * e + 2] = -(B[o + 2] + B[o + 5] + B[o + 8]); }
      else { R[3 * e] = B[o + 3 * (k - 1)]; R[3 * e + 1] = B[o + 3 * (k - 1) + 1]; R[3 * e + 2] = B[o + 3 * (k - 1) + 2]; }
    }
    return true;
  }

  /** the rotation taking the body's rest shape to its shape now (shape matching's polar decomposition, by iteration) */
  private rotation(x: ArrayLike<number>, cen: number[]): number[] {
    const r = this.c.mesh.rest, n = this.c.mesh.n, A = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i += 3) {
      const p = [x[3 * i] - cen[0], x[3 * i + 1] - cen[1], x[3 * i + 2] - cen[2]], q = [r[3 * i] - this.rc[0], r[3 * i + 1] - this.rc[1], r[3 * i + 2] - this.rc[2]];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) A[3 * a + b] += p[a] * q[b];
    }
    let R = A.slice();
    for (let it = 0; it < 12; it++) {
      const iT = inv3T(R);
      if (!iT) break;
      R = R.map((v, k) => 0.5 * (v + iT[k]));
    }
    return R;
  }
  /** world direction w into the rest frame: Rᵀ w */
  private toRest(R: number[], w: number[]): number[] {
    const m = [R[0] * w[0] + R[3] * w[1] + R[6] * w[2], R[1] * w[0] + R[4] * w[1] + R[7] * w[2], R[2] * w[0] + R[5] * w[1] + R[8] * w[2]];
    const l = Math.hypot(m[0], m[1], m[2]) || 1;
    return [m[0] / l, m[1] / l, m[2] / l];
  }
}

/** the inverse transpose of a 3×3 (row-major), or null if singular */
function inv3T(M: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = M;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-30) return null;
  const k = 1 / det;
  // inverse = adj/det; its transpose is the cofactor matrix / det
  return [A * k, B * k, C * k, -(b * i - c * h) * k, (a * i - c * g) * k, -(a * h - b * g) * k, (b * f - c * e) * k, -(a * f - c * d) * k, (a * e - b * d) * k];
}
