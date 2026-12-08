/**
 * Mote: the wild things. Not the player's creature, nor solved like it: small bodies of a few linked spheres each,
 * moving by simple wants over the same floor and grains, and meeting the creature's skin point by point.
 *
 * - **Prey** (ciliates, about 2 cm): graze and wander; flee when the creature comes close, fast but not for long.
 *   The creature crawls far slower than they swim: to catch one, roll into it. Touched hard (or held against the
 *   skin), one is engulfed: drawn inside, and dissolved.
 * - **Predators** (about 4.5 cm, dense and amber): notice the creature from afar, stalk it faster than it crawls, and
 *   lunge when close; a bite costs it vigour and shoves it. Rolled into hard, a predator is stunned, and then flees.
 * - **Phages** (specks, in swarms): drift toward the skin and latch on, each draining a little vigour while it holds;
 *   a fast roll or a tumble shakes them off.
 *
 * Vigour: the creature's store, 1 at the start; food and prey fill it, time, bites and phages drain it. Spent, it is
 * exhausted: it no longer goes about on its own (the hand still moves it) until it eats.
 *
 * The creature feels them as forces: each contact pushes the critter out of the skin and the skin back by a little,
 * added to the solvers' springs (stiffness a point, and stiffness times a target just past where the point is).
 */
import type { Creature } from './creature';
import { contacts, floorHeight, type World } from './world';
import { seeded } from '../kit/rng';

export type Kind = 'prey' | 'predator' | 'phage';
const KIND_ID: Record<Kind, number> = { prey: 0, predator: 1, phage: 2 };

export const CRITTERS = {
  /** how many of each about the creature, within `range` (m); predators only after `predatorAfter` (s) */
  prey: 6, predators: 1, phages: 16, range: 1.3, spawnNear: 0.7, spawnFar: 1.2, forget: 2.4, predatorAfter: 12,
  /** prey: radii, speeds (m/s), how near the creature frightens it (m), its burst (s) */
  preyR: [0.0075, 0.0055], preyGraze: 0.022, preyFlee: 0.11, preyFear: 0.14, preyBurst: 2.2,
  /** predators: radii, speeds, how far it notices the creature, how near it lunges, lunge (s), rest between (s) */
  predR: [0.015, 0.012, 0.009], predStalk: 0.045, predLunge: 0.24, predSee: 0.8, predStrike: 0.05, predLungeT: 0.35, predRest: 2.5,
  /** a bite, a stun (relative speed it takes, m/s; how long, s) */
  bite: 0.15, biteForce: 2.5, stunSpeed: 0.22, stunT: 3,
  /** phages: radius, drift speed, how far they sense the skin, drain a phage (vigour/s), surface speed that shakes one off */
  phageR: 0.0028, phageDrift: 0.04, phageSee: 1.4, phageDrain: 0.003, shake: 0.16, maxLatched: 14,
  /** vigour: drain a second; food and prey's worth */
  hunger: 0.003, food: 0.25, preyWorth: 0.3,
  /** contact: how hard a critter and the skin push apart (N/m of overlap), and how much of it the skin feels */
  push: 60,
};

interface Critter {
  id: number; kind: Kind; seg: number[][]; r: number[]; spacing: number;
  heading: number; vel: number[]; state: string; t: number; stamina: number; phase: number;
  /** contact time against the skin (s), stuns so far */
  touch: number; stuns: number;
  /** latched (phage): the skin point and the offset from it; eaten (prey): the skin point it went in by, since when */
  latch: { pt: number; off: number[] } | null; eaten: { pt: number; at: number } | null;
  alpha: number;
}

export type CritterEvent = { kind: 'ate' | 'bitten' | 'stunned' | 'latched' | 'shaken' | 'exhausted'; what: Kind };

export class Critters {
  readonly list: Critter[] = [];
  vigour = 1; caught = 0; bites = 0;
  /** the force on each creature point this frame (N), from contacts and bites */
  readonly force: Float64Array;
  /** for the renderer: per sphere (x, y, z, r), and (kind, phase, glow, alpha) */
  readonly inst: Float32Array; readonly look: Float32Array; count = 0;
  private prev: Float64Array | null = null; private vel: Float64Array; private rnd: () => number; private nextId = 1; private time = 0;
  static readonly MAX = 96;

  constructor(readonly world: World, readonly c: Creature, seed: number) {
    const n = c.mesh.n;
    this.force = new Float64Array(3 * n); this.vel = new Float64Array(3 * n);
    this.inst = new Float32Array(4 * Critters.MAX); this.look = new Float32Array(4 * Critters.MAX);
    this.rnd = seeded(seed * 7919 + 3);
  }

  reset() { this.list.length = 0; this.vigour = 1; this.caught = 0; this.bites = 0; this.prev = null; this.time = 0; }
  get exhausted() { return this.vigour <= 0; }
  get latched() { return this.list.filter((q) => q.latch).length; }
  /** the nearest awake predator's position (for the creature's own crawling to keep away from), within `r` */
  predatorNear(c: number[], r: number): number[] | null {
    let best: number[] | null = null, bd = r;
    for (const q of this.list) if (q.kind === 'predator' && q.state !== 'stunned' && q.state !== 'flee') { const d = Math.hypot(q.seg[0][0] - c[0], q.seg[0][2] - c[2]); if (d < bd) { bd = d; best = q.seg[0]; } }
    return best;
  }
  /** food the creature ate (its worth to vigour) */
  fed(worth = CRITTERS.food) { this.vigour = Math.min(1, this.vigour + worth); }

  /** advance `dt` seconds (the creature's time); x: the creature's points; events reported through `on` */
  tick(dt: number, x: ArrayLike<number>, on: (e: CritterEvent) => void) {
    if (dt <= 0) return;
    this.time += dt;
    const c = this.c, n = c.mesh.n, R = c.mesh.R, K = CRITTERS;
    // the creature's points' velocities, its middle
    if (this.prev) for (let o = 0; o < 3 * n; o++) this.vel[o] = (x[o] - this.prev[o]) / dt;
    this.prev = Float64Array.from(x as ArrayLike<number>);
    const cen = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) cen[k] += x[3 * i + k] / n;
    this.force.fill(0);
    const was = this.vigour;
    this.vigour = Math.max(0, this.vigour - K.hunger * dt);

    this.spawn(cen);
    for (let qi = this.list.length - 1; qi >= 0; qi--) {
      const q = this.list[qi], h = q.seg[0];
      // (left far behind: gone)
      if (!q.latch && !q.eaten && Math.hypot(h[0] - cen[0], h[2] - cen[2]) > K.forget) { this.list.splice(qi, 1); continue; }
      q.t += dt; q.phase += dt;
      if (q.eaten) {
        // inside: carried by the skin point it went in by, drawn toward the middle, dissolving
        const k = (this.time - q.eaten.at), p = q.eaten.pt, s = Math.min(1, k / 0.6) * 0.5;
        for (const sg of q.seg) for (let d = 0; d < 3; d++) sg[d] = x[3 * p + d] + (cen[d] - x[3 * p + d]) * s;
        q.alpha = Math.max(0, 1 - k / 8);
        if (q.alpha <= 0) this.list.splice(qi, 1);
        continue;
      }
      if (q.latch) {
        const p = q.latch.pt, sp = Math.hypot(this.vel[3 * p], this.vel[3 * p + 1], this.vel[3 * p + 2]);
        for (let d = 0; d < 3; d++) h[d] = x[3 * p + d] + q.latch.off[d];
        this.vigour = Math.max(0, this.vigour - K.phageDrain * dt);
        // (shaken off by a fast roll)
        if (sp > K.shake && this.rnd() < dt * 8 * (sp / K.shake)) {
          q.latch = null; q.state = 'tumble'; q.t = 0;
          q.vel = [this.vel[3 * p] * 1.3, Math.abs(this.vel[3 * p + 1]) + 0.05, this.vel[3 * p + 2] * 1.3];
          on({ kind: 'shaken', what: 'phage' });
        }
        continue;
      }
      // the creature: how far its skin is (roughly, from its middle), and which way
      const dx = cen[0] - h[0], dz = cen[2] - h[2], dc = Math.hypot(dx, dz) || 1, gap = dc - R, toward = Math.atan2(dz, dx);
      let want = q.heading, speed = 0;
      const wanderTurn = (rate: number) => { q.heading += (this.rnd() - 0.5) * rate * dt; want = q.heading; };
      if (q.kind === 'prey') {
        q.stamina = Math.min(K.preyBurst, q.stamina + dt * 0.4);
        if (gap < K.preyFear && q.stamina > 0) { q.state = 'flee'; }
        else if (q.state === 'flee' && (gap > K.preyFear * 1.8 || q.stamina <= 0)) q.state = 'graze';
        if (q.state === 'flee') { want = toward + Math.PI + Math.sin(q.phase * 3) * 0.5; speed = K.preyFlee * (0.4 + 0.6 * Math.min(1, q.stamina)); q.stamina -= dt * 1.4; }
        else { wanderTurn(4); speed = K.preyGraze * (0.6 + 0.4 * Math.sin(q.phase * 0.7 + q.id)); }
      } else if (q.kind === 'predator') {
        if (q.state === 'stunned') { speed = 0; if (q.t > K.stunT) { q.state = 'flee'; q.t = 0; } }
        else if (q.state === 'flee') { want = toward + Math.PI; speed = K.predStalk * 1.4; if (q.t > (q.stuns > 1 ? 99 : 4)) { q.state = 'stalk'; q.t = 0; } }
        else if (q.state === 'lunge') { want = toward; speed = K.predLunge; if (q.t > K.predLungeT) { q.state = 'rest'; q.t = 0; } }
        else if (q.state === 'rest') { want = toward + Math.PI * 0.6; speed = K.predStalk * 0.5; if (q.t > K.predRest) { q.state = 'stalk'; q.t = 0; } }
        else if (gap < K.predSee) {
          q.state = 'stalk'; want = toward + Math.sin(q.phase * 0.8) * 0.4; speed = K.predStalk;
          if (gap < K.predStrike + q.r[0]) { q.state = 'lunge'; q.t = 0; }
        } else { q.state = 'roam'; wanderTurn(2); speed = K.predStalk * 0.5; }
      } else {
        if (q.state === 'tumble') { if (q.t > 2.5) { this.list.splice(qi, 1); continue; } }
        else if (gap < K.phageSee) { want = toward + (this.rnd() - 0.5) * 1.2; speed = K.phageDrift * (0.6 + 0.8 * this.rnd()); }
        else { wanderTurn(6); speed = K.phageDrift * 0.4; }
      }
      // turn toward what it wants, swim (a little side to side), meet the floor and the grains
      let d = want - q.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      q.heading += Math.max(-6 * dt, Math.min(6 * dt, d));
      if (q.kind === 'phage' && q.state === 'tumble') { q.vel[1] -= 0.4 * dt; for (const k of [0, 2]) q.vel[k] *= Math.exp(-2 * dt); }
      else {
        const sway = q.kind === 'phage' ? 0 : Math.sin(q.phase * (q.kind === 'prey' ? 9 : 4)) * 0.35;
        const a = q.heading + sway, k = Math.min(1, dt * 6);
        q.vel[0] += (Math.cos(a) * speed - q.vel[0]) * k; q.vel[2] += (Math.sin(a) * speed - q.vel[2]) * k; q.vel[1] = 0;
      }
      for (let k = 0; k < 3; k++) h[k] += q.vel[k] * dt;
      const floor = floorHeight(this.world.waves, h[0], h[2]);
      if (q.kind === 'phage') {
        const hover = q.state === 'tumble' ? q.r[0] : q.r[0] + 0.01 + 0.03 * (0.5 + 0.5 * Math.sin(q.phase * 0.9 + q.id));
        if (q.state === 'tumble') { if (h[1] < floor + hover) { h[1] = floor + hover; q.vel[1] = 0; } } else h[1] += (floor + hover - h[1]) * Math.min(1, dt * 2);
      } else h[1] = floor + q.r[0] * 0.95;
      contacts(this.world, h[0], h[1], h[2], q.r[0], (g, nx, ny, nz) => { if (g < q.r[0] && ny < 0.7) { const m = q.r[0] - g; h[0] += nx * m; h[2] += nz * m; q.heading += (this.rnd() - 0.5) * 0.5; } });
      // the body follows its head
      for (let s = 1; s < q.seg.length; s++) {
        const a = q.seg[s - 1], b = q.seg[s], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
        for (let k = 0; k < 3; k++) b[k] = a[k] + ((b[k] - a[k]) / l) * q.spacing;
        b[1] = floorHeight(this.world.waves, b[0], b[2]) + q.r[s] * 0.95;
        if (q.kind === 'phage') b[1] = a[1];
      }
      // the skin
      if (gap < 0.05) this.meet(q, x, cen, on);
    }
    if (was > 0 && this.vigour <= 0) on({ kind: 'exhausted', what: 'prey' });
    this.pack();
  }

  /** a critter against the skin: pushed out, the skin pushed back; and what comes of it (eaten, a bite, a stun, a latch) */
  private meet(q: Critter, x: ArrayLike<number>, cen: number[], on: (e: CritterEvent) => void) {
    const K = CRITTERS, sp = this.c.mesh.surfPts, weight = q.kind === 'predator' ? 1 : q.kind === 'prey' ? 0.4 : 0.05;
    let touched = false, hardest = 0, at = -1;
    for (let s = 0; s < q.seg.length; s++) {
      const g = q.seg[s], r = q.r[s] + 0.002;
      for (const i of sp) {
        const dx = g[0] - x[3 * i], dy = g[1] - x[3 * i + 1], dz = g[2] - x[3 * i + 2], d = Math.hypot(dx, dy, dz);
        if (d >= r || d < 1e-9) continue;
        // (out along the way from the skin point to the sphere, or from the middle if that is degenerate)
        let nx = dx / d, ny = dy / d, nz = dz / d;
        const ox = g[0] - cen[0], oz = g[2] - cen[2];
        if (nx * ox + nz * oz < 0) { const l = Math.hypot(ox, oz) || 1; nx = ox / l; ny = 0; nz = oz / l; }
        const m = r - d;
        if (s === 0 || q.kind !== 'phage') { g[0] += nx * m * (1 - weight * 0.5); g[2] += nz * m * (1 - weight * 0.5); }
        const f = K.push * m * weight;
        this.force[3 * i] -= nx * f; this.force[3 * i + 1] -= ny * f * 0.3; this.force[3 * i + 2] -= nz * f;
        // (how hard the skin met it: the skin point's speed toward it, less its own)
        const rel = (this.vel[3 * i] - q.vel[0]) * nx + (this.vel[3 * i + 2] - q.vel[2]) * nz;
        if (rel > hardest) hardest = rel;
        touched = true; at = i;
      }
    }
    if (!touched) { q.touch = Math.max(0, q.touch - 0.05); return; }
    q.touch += 1 / 60;
    if (q.kind === 'prey' && (hardest > 0.08 || q.touch > 0.5)) {
      q.eaten = { pt: at, at: this.time }; q.state = 'eaten'; this.caught++; this.fed(K.preyWorth);
      on({ kind: 'ate', what: 'prey' });
    } else if (q.kind === 'predator') {
      if (q.state !== 'stunned' && hardest > K.stunSpeed) {
        q.state = 'stunned'; q.t = 0; q.stuns++;
        const k = 1.2; q.vel = [this.vel[3 * at] * k, 0, this.vel[3 * at + 2] * k];
        for (let s = 0; s < 3; s++) for (const sg of q.seg) sg[s] += q.vel[s] * 0.02;
        on({ kind: 'stunned', what: 'predator' });
      } else if (q.state === 'lunge') {
        this.vigour = Math.max(0, this.vigour - K.bite); this.bites++;
        // (the bite shoves the skin in where it struck)
        const h = q.seg[0], l = Math.hypot(cen[0] - h[0], cen[2] - h[2]) || 1;
        for (const i of sp) {
          const d = Math.hypot(x[3 * i] - h[0], x[3 * i + 1] - h[1], x[3 * i + 2] - h[2]);
          if (d < 0.03) { const w = (1 - d / 0.03) * K.biteForce / 8; this.force[3 * i] += ((cen[0] - h[0]) / l) * w; this.force[3 * i + 2] += ((cen[2] - h[2]) / l) * w; }
        }
        q.state = 'rest'; q.t = 0;
        on({ kind: 'bitten', what: 'predator' });
      }
    } else if (q.kind === 'phage' && q.state !== 'tumble' && this.latched < K.maxLatched) {
      q.latch = { pt: at, off: [q.seg[0][0] - x[3 * at], q.seg[0][1] - x[3 * at + 1], q.seg[0][2] - x[3 * at + 2]] };
      on({ kind: 'latched', what: 'phage' });
    }
  }

  /** keep enough of each kind about the creature */
  private spawn(cen: number[]) {
    const K = CRITTERS, count = (k: Kind) => this.list.filter((q) => q.kind === k && !q.eaten && !q.latch && Math.hypot(q.seg[0][0] - cen[0], q.seg[0][2] - cen[2]) < K.range).length;
    if (count('prey') < K.prey && this.rnd() < 0.05) this.make('prey', cen);
    if (this.time > K.predatorAfter && count('predator') < K.predators && this.rnd() < 0.004) this.make('predator', cen);
    // (phages come in swarms: a cloud of them at once)
    if (count('phage') + this.latched < K.phages / 3 && this.rnd() < 0.004) {
      const a = this.rnd() * 6.283, d = K.spawnNear + (K.spawnFar - K.spawnNear) * this.rnd(), at = [cen[0] + Math.cos(a) * d, cen[2] + Math.sin(a) * d];
      for (let k = 0; k < K.phages; k++) this.make('phage', cen, [at[0] + (this.rnd() - 0.5) * 0.12, at[1] + (this.rnd() - 0.5) * 0.12]);
    }
  }
  private make(kind: Kind, cen: number[], at?: number[]) {
    const K = CRITTERS;
    let px = 0, pz = 0;
    for (let tries = 0; tries < 8; tries++) {
      if (at) { px = at[0]; pz = at[1]; } else { const a = this.rnd() * 6.283, d = K.spawnNear + (K.spawnFar - K.spawnNear) * this.rnd(); px = cen[0] + Math.cos(a) * d; pz = cen[2] + Math.sin(a) * d; }
      let clear = true;
      contacts(this.world, px, floorHeight(this.world.waves, px, pz) + 0.01, pz, 0.01, (g, _x, ny) => { if (g < 0.005 && ny < 0.7) clear = false; });
      if (clear) break;
    }
    const r = kind === 'prey' ? K.preyR.map((v) => v * (0.85 + 0.3 * this.rnd())) : kind === 'predator' ? K.predR.slice() : [K.phageR * (0.8 + 0.4 * this.rnd())];
    const spacing = kind === 'prey' ? 0.0065 : kind === 'predator' ? 0.012 : 0;
    const heading = this.rnd() * 6.283, y = floorHeight(this.world.waves, px, pz) + r[0];
    const seg = r.map((_, s) => [px - Math.cos(heading) * spacing * s, y, pz - Math.sin(heading) * spacing * s]);
    this.list.push({ id: this.nextId++, kind, seg, r, spacing, heading, vel: [0, 0, 0], state: kind === 'prey' ? 'graze' : 'roam', t: 0, stamina: K.preyBurst, phase: this.rnd() * 10, touch: 0, stuns: 0, latch: null, eaten: null, alpha: 1 });
  }

  /** the spheres for the renderer */
  private pack() {
    let m = 0;
    for (const q of this.list) {
      const glow = q.state === 'lunge' ? 1 : q.state === 'stunned' ? -1 : q.latch ? 0.6 : q.state === 'flee' ? 0.4 : 0;
      for (let s = 0; s < q.seg.length && m < Critters.MAX; s++, m++) {
        const shrink = q.eaten ? 0.55 + 0.45 * q.alpha : 1;
        this.inst.set([q.seg[s][0], q.seg[s][1], q.seg[s][2], q.r[s] * shrink], 4 * m);
        this.look.set([KIND_ID[q.kind], q.phase + s * 0.7 + q.id, glow, q.alpha * (q.eaten ? 0.7 : 1)], 4 * m);
      }
    }
    this.count = m;
  }

  /** the contact forces as springs (stiffness a point, and stiffness times a target just past where it is) */
  springs(x: ArrayLike<number>, k: Float64Array, kt: Float64Array) {
    const n = this.c.mesh.n, K = 200;
    for (let i = 0; i < n; i++) {
      const fx = this.force[3 * i], fy = this.force[3 * i + 1], fz = this.force[3 * i + 2];
      if (fx === 0 && fy === 0 && fz === 0) continue;
      k[i] += K; kt[3 * i] += K * x[3 * i] + fx; kt[3 * i + 1] += K * x[3 * i + 1] + fy; kt[3 * i + 2] += K * x[3 * i + 2] + fz;
    }
  }
}
