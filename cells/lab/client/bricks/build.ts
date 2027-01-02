/**
 * Bricks: the rules, apart from the drawing (so they can be tested on their own).
 *
 * The world is a grid of cells one stud across and one plate high (a brick is three plates, as the real ones are: 9.6 mm to
 * 3.2 mm, on an 8 mm stud). It has no edge to speak of: the base under it is as big as what's built needs (`baseFor`). A
 * brick goes where it fits and connects as the real ones do: on the base, on the studs of something below it, or under
 * something above it. Nothing clears; you build.
 */
import { hash, seeded } from '../kit/rng';
import { COLOURS, EVERYDAY, type C3 } from './colours';
export type { C3 };

/** plates high */
export const H = 72;
/** a plate's height, in studs */
export const PLATE = 0.4;
/** a piece of ground: from a stud, up to but not with another */
export interface Rect { x0: number; z0: number; x1: number; z1: number }
/** the base there is to begin with, and how much more comes at a time */
export const START: Rect = { x0: 4, z0: 4, x1: 20, z1: 20 };
export const STEP = 8;
/** as far as it goes, each way: more studs than a phone could draw */
export const EDGE: Rect = { x0: -116, z0: -116, x1: 140, z1: 140 };
/** the field the little town is built on */
export const N = 24;
export const FIELD: Rect = { x0: 0, z0: 0, x1: N, z1: N };

/** The sizes in the bag: studs across and along. */
export const SIZES: Array<[number, number]> = [
  [1, 1], [1, 2], [1, 3], [1, 4], [1, 6], [2, 2], [2, 3], [2, 4], [2, 6],
];

export interface Brick {
  /** studs across (x) and along (z), after its turn */
  w: number;
  d: number;
  /** plates high: 3 a brick, 1 a plate */
  h: number;
  colour: number;
  /** its least corner, in cells */
  at: C3;
}

/** The base under some bricks: what there is to begin with, and as much more, a strip at a time, as they need. */
export function baseFor(bricks: Iterable<Brick | null>, more?: Brick | null): Rect {
  const r = { ...START }, take = (b: Brick) => {
    while (b.at[0] < r.x0) r.x0 -= STEP; while (b.at[2] < r.z0) r.z0 -= STEP;
    while (b.at[0] + b.w > r.x1) r.x1 += STEP; while (b.at[2] + b.d > r.z1) r.z1 += STEP;
  };
  for (const b of bricks) if (b) take(b);
  if (more) take(more);
  return r;
}
/** The ground you can build on from a base: itself, and a strip beyond it all round. */
export const reachOf = (r: Rect): Rect => ({ x0: Math.max(EDGE.x0, r.x0 - STEP), z0: Math.max(EDGE.z0, r.z0 - STEP), x1: Math.min(EDGE.x1, r.x1 + STEP), z1: Math.min(EDGE.z1, r.z1 + STEP) });

export class World {
  /** the cells kept: a box of them, which grows; 0 empty, else the index of the brick there + 1 */
  x0 = 0; z0 = 0; w = N; d = N;
  cells = new Int32Array(N * H * N);
  bricks: Array<Brick | null> = [];
  /** how many cells are filled on each level */
  private level = new Int32Array(H);
  /** how high it's built, in plates */
  top = 0;
  /** the cells that have changed since this was last asked (from, and up to) */
  private fresh: { lo: C3; hi: C3 } | null = null;
  changes() { const f = this.fresh; this.fresh = null; return f; }
  private idx(x: number, y: number, z: number) {
    return (y * this.d + z - this.z0) * this.w + x - this.x0;
  }
  inside(x: number, y: number, z: number) {
    return y >= 0 && y < H && x >= EDGE.x0 && x < EDGE.x1 && z >= EDGE.z0 && z < EDGE.z1;
  }
  at(x: number, y: number, z: number) {
    return x >= this.x0 && x < this.x0 + this.w && z >= this.z0 && z < this.z0 + this.d && y >= 0 && y < H ? this.cells[this.idx(x, y, z)] : 0;
  }
  /** room for a brick's cells, and for eight more all round (the light there's changed by it); kept in eights */
  private room(b: Brick) {
    const down = (v: number) => Math.floor(v / 8) * 8, x0 = Math.min(this.x0, down(b.at[0] - 8)), z0 = Math.min(this.z0, down(b.at[2] - 8)), x1 = Math.max(this.x0 + this.w, -down(-b.at[0] - b.w - 8)), z1 = Math.max(this.z0 + this.d, -down(-b.at[2] - b.d - 8));
    if (x1 - x0 === this.w && z1 - z0 === this.d) return;
    const was = { c: this.cells, x0: this.x0, z0: this.z0, w: this.w, d: this.d }; this.x0 = x0; this.z0 = z0; this.w = x1 - x0; this.d = z1 - z0; this.cells = new Int32Array(this.w * this.d * H);
    for (let y = 0; y < this.top; y++) for (let z = 0; z < was.d; z++) { const from = (y * was.d + z) * was.w; this.cells.set(was.c.subarray(from, from + was.w), this.idx(was.x0, y, was.z0 + z)); }
  }
  /** Whether a brick of this size fits with its corner at p. */
  fits(w: number, d: number, h: number, p: C3): boolean {
    if (!this.inside(...p) || !this.inside(p[0] + w - 1, p[1] + h - 1, p[2] + d - 1)) return false;
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) if (this.at(p[0] + x, p[1] + y, p[2] + z)) return false;
    return true;
  }
  /** Whether it connects: on the base, on the studs of something below, or under something. */
  connects(w: number, d: number, h: number, p: C3): boolean {
    if (p[1] === 0) return true;
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      if (this.at(p[0] + x, p[1] - 1, p[2] + z)) return true;
      if (this.at(p[0] + x, p[1] + h, p[2] + z)) return true;
    }
    return false;
  }
  /** Whether it can go there: it fits, and something holds it. */
  takes(w: number, d: number, h: number, p: C3) { return this.fits(w, d, h, p) && this.connects(w, d, h, p); }
  add(b: Brick): number {
    const id = this.bricks.length;
    this.bricks.push(b);
    this.mark(b, id + 1);
    return id;
  }
  remove(id: number): Brick | null {
    const b = this.bricks[id];
    if (!b) return null;
    this.mark(b, 0);
    this.bricks[id] = null;
    return b;
  }
  /** Put a removed brick back where it was (undo). */
  restore(id: number, b: Brick) {
    this.bricks[id] = b;
    this.mark(b, id + 1);
  }
  private mark(b: Brick, v: number) {
    this.room(b); const f = (this.fresh ??= { lo: [...b.at], hi: [...b.at] }), size = [b.w, b.h, b.d]; for (let a = 0; a < 3; a++) { f.lo[a] = Math.min(f.lo[a], b.at[a]); f.hi[a] = Math.max(f.hi[a], b.at[a] + size[a]); }
    for (let y = 0; y < b.h; y++) {
      for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) this.cells[this.idx(b.at[0] + x, b.at[1] + y, b.at[2] + z)] = v;
      this.level[b.at[1] + y] += (v ? 1 : -1) * b.w * b.d;
    }
    this.top = Math.max(this.top, b.at[1] + b.h); while (this.top && !this.level[this.top - 1]) this.top--;
  }
  count(): number {
    return this.bricks.filter(Boolean).length;
  }
  height(): number { return this.top; }
  /** Whether the top of the cell at (x, y, z) shows its stud (nothing sits on it). */
  studShows(x: number, y: number, z: number) {
    return !this.at(x, y + 1, z);
  }
  /** The live bricks, compacted (to keep). */
  list(): Brick[] {
    return this.bricks.filter((b): b is Brick => !!b);
  }
}

export interface Hit {
  /** the empty cell the ray reached, against a face */
  cell: C3;
  /** the face it came through */
  normal: C3;
  /** the brick it met (-1: the ground) */
  brick: number;
  /** how far along it that was, in studs */
  t: number;
}

/** The first filled cell along a ray (in the world: studs across, studs up), no further than `most`; and the face it's met by. */
function march(world: World, o: C3, d: C3, most: number): { cell: C3; axis: number; t: number } | null {
  // into cell space: a cell is one stud across, one plate high
  const O = [o[0], o[1] / PLATE, o[2]], D = [d[0], d[1] / PLATE, d[2]], lo = [world.x0, 0, world.z0], hi = [world.x0 + world.w, world.top, world.z0 + world.d];
  let t = 0, end = most, axis = -1;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(D[a]) < 1e-9) { if (O[a] < lo[a] || O[a] >= hi[a]) return null; continue; }
    const from = ((D[a] > 0 ? lo[a] : hi[a]) - O[a]) / D[a], to = ((D[a] > 0 ? hi[a] : lo[a]) - O[a]) / D[a];
    if (from > t) { t = from; axis = a; }
    end = Math.min(end, to);
  }
  if (t >= end) return null;
  const cell = [0, 1, 2].map((a) => (a === axis ? (D[a] > 0 ? lo[a] : hi[a] - 1) : Math.min(hi[a] - 1, Math.max(lo[a], Math.floor(O[a] + D[a] * t))))) as C3;
  const step = D.map((v) => (v > 0 ? 1 : -1)), next = [0, 1, 2].map((a) => (Math.abs(D[a]) < 1e-9 ? Infinity : (cell[a] + (D[a] > 0 ? 1 : 0) - O[a]) / D[a])), each = D.map((v) => (Math.abs(v) < 1e-9 ? Infinity : Math.abs(1 / v)));
  for (;;) {
    if (world.at(...cell)) return { cell, axis, t };
    axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    t = next[axis]; if (t >= end) return null;
    cell[axis] += step[axis]; next[axis] += each[axis];
  }
}

/** Where a ray meets what's built: the empty cell in front of the first brick it hits, or on the ground (a piece of it). */
export function raycast(world: World, o: C3, d: C3, ground: Rect): Hit | null {
  const m = march(world, o, d, 1e6);
  if (m) {
    const normal: C3 = [0, 0, 0]; if (m.axis < 0) normal[1] = 1; else normal[m.axis] = d[m.axis] > 0 ? -1 : 1;
    return { cell: m.cell.map((v, a) => v + normal[a]) as C3, normal, brick: world.at(...m.cell) - 1, t: m.t };
  }
  if (d[1] > -1e-6) return null;
  const t = -o[1] / d[1], x = Math.floor(o[0] + d[0] * t), z = Math.floor(o[2] + d[2] * t);
  return t > 0 && x >= ground.x0 && x < ground.x1 && z >= ground.z0 && z < ground.z1 ? { cell: [x, 0, z], normal: [0, 1, 0], brick: -1, t } : null;
}

/** the places near one, nearest first: on top of things, sideways counts for little; against a wall, up and down do */
const near = (() => {
  const kept: Record<string, C3[]> = {};
  return (wall: boolean) => (kept[String(wall)] ??= (() => {
    const all: Array<[number, C3]> = [], R = 6;
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) for (let y = -H; y <= H; y++) { const flat = Math.hypot(x, z), up = Math.abs(y) * PLATE; all.push([wall ? flat + up * 0.8 : flat * 0.5 + up + (y ? 0.4 : 0), [x, y, z]]); }
    return all.sort((a, b) => a[0] - b[0]).map((v) => v[1]);
  })());
})();

/**
 * Where a w×d brick, h plates high, goes for a hit: on top of what it met, under it, or beside it at the same level, with
 * the cell under the finger at its `anchor` stud (by default, its middle). If that doesn't fit, or nothing would hold it,
 * the nearest place that does, as long as it's `seen`: halfway up a bare wall, that's along its top or at its foot.
 */
export function placeFor(world: World, w: number, d: number, h: number, hit: Hit, anchor?: [number, number], seen: (p: C3) => boolean = () => true): C3 | null {
  const n = hit.normal, c = hit.cell;
  // which of its studs is under the finger: the one it was taken by, or its middle — or (beside
  // a brick) its near edge
  let ox = anchor ? Math.min(w - 1, Math.max(0, anchor[0])) : Math.floor((w - 1) / 2);
  let oz = anchor ? Math.min(d - 1, Math.max(0, anchor[1])) : Math.floor((d - 1) / 2);
  if (n[0] > 0) ox = 0;
  if (n[0] < 0) ox = w - 1;
  if (n[2] > 0) oz = 0;
  if (n[2] < 0) oz = d - 1;
  let y = c[1];
  if (n[1] < 0) y = c[1] - h + 1;
  else if (n[1] === 0 && hit.brick >= 0) y = world.bricks[hit.brick]?.at[1] ?? c[1];
  const base: C3 = [c[0] - ox, y, c[2] - oz];
  if (world.takes(w, d, h, base)) return base;
  for (const o of near(n[1] === 0)) {
    const p: C3 = [base[0] + o[0], base[1] + o[1], base[2] + o[2]];
    if (p[1] >= 0 && p[1] <= world.top && world.takes(w, d, h, p) && seen(p)) return p;
  }
  return null;
}

/** Where a brick goes for a ray from the eye: never somewhere hidden from it. Nowhere, if the ray meets nothing. */
export function aim(world: World, o: C3, d: C3, size: [number, number, number], ground: Rect, anchor?: [number, number]): C3 | null {
  const hit = raycast(world, o, d, ground), [w, dd, h] = size; if (!hit) return null;
  const clear = (q: C3) => { const v = q.map((x, i) => x - o[i]) as C3, l = Math.hypot(...v); return !march(world, o, v.map((x) => x / l) as C3, l - 0.02); };
  return placeFor(world, w, dd, h, hit, anchor, (p) => { const y = (p[1] + h) * PLATE - 0.05; return [[w / 2, dd / 2], [0.3, 0.3], [w - 0.3, 0.3], [0.3, dd - 0.3], [w - 0.3, dd - 0.3]].some(([x, z]) => clear([p[0] + x, y, p[2] + z])); });
}

/** A placed brick turned a quarter, about its middle as near as it can be; or nothing, if there's no room for it. */
export function turnOf(world: World, id: number): Brick | null {
  const b = world.bricks[id]; if (!b) return null;
  const w = b.d, d = b.w, mx = b.at[0] + b.w / 2, mz = b.at[2] + b.d / 2, tries: Array<[number, C3]> = [];
  for (let x = b.at[0] - 6; x <= b.at[0] + 6; x++) for (let z = b.at[2] - 6; z <= b.at[2] + 6; z++) { const off = Math.hypot(x + w / 2 - mx, z + d / 2 - mz); if (off < 3.2) tries.push([off, [x, b.at[1], z]]); }
  world.remove(id); const at = tries.sort((a, q) => a[0] - q[0]).find(([, p]) => world.takes(w, d, b.h, p)); world.restore(id, b);
  return at ? { ...b, w, d, at: at[1] } : null;
}

/** Drop a brick in a column: the lowest place it rests on what's below (the quiet builder). */
export function restIn(world: World, w: number, d: number, h: number, x: number, z: number): C3 | null {
  let top = 0;
  for (let zz = 0; zz < d; zz++) for (let xx = 0; xx < w; xx++) {
    for (let y = H - 1; y >= 0; y--) {
      if (world.at(x + xx, y, z + zz)) {
        top = Math.max(top, y + 1);
        break;
      }
    }
  }
  const p: C3 = [x, top, z];
  return world.fits(w, d, h, p) ? p : null;
}

/**
 * The quiet builder (the lab's preview): a little town from a seed — a few buildings on the
 * baseplate, each a stack of courses with its joints staggered as a builder would, in a colour
 * or two, with a roof plate and now and then a tree.
 */
export function* town(seed: number): Generator<Brick> {
  const r = seeded(hash(seed, 0xb1c));
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const walls = [0, 4, 6, 7, 11, 12, 1, 5];
  const roofs = [3, 2, 8, 13, 4];
  const lots: Array<[number, number, number, number]> = [];
  for (let tries = 0; tries < 60 && lots.length < 7; tries++) {
    const w = 4 + Math.floor(r() * 4);
    const d = 4 + Math.floor(r() * 4);
    const x = 1 + Math.floor(r() * (N - w - 2));
    const z = 1 + Math.floor(r() * (N - d - 2));
    if (lots.some(([a, b, c, e]) => x < a + c + 1 && a < x + w + 1 && z < b + e + 1 && b < z + d + 1)) continue;
    lots.push([x, z, w, d]);
  }
  for (const [x0, z0, w, d] of lots) {
    const wall = pick(walls);
    const trim = r() < 0.4 ? pick(walls) : wall;
    const courses = 2 + Math.floor(r() * 5);
    for (let k = 0; k < courses; k++) {
      // a ring of bricks round the lot, its joints offset course to course
      const y = k * 3;
      const colour = k === courses - 1 ? trim : wall;
      const ring: Array<[number, number, number, number]> = [];
      const run = (x: number, z: number, len: number, alongX: boolean) => {
        // (odd courses start with a short brick, so no joint sits over the one below)
        const pieces: number[] = k % 2 && len > 1 ? [1] : [];
        let left = len - pieces.length;
        while (left > 0) {
          const s = Math.min(left, pick([2, 3, 4]));
          pieces.push(s);
          left -= s;
        }
        let o = 0;
        for (const s of pieces) {
          ring.push(alongX ? [x + o, z, s, 1] : [x, z + o, 1, s]);
          o += s;
        }
      };
      run(x0, z0, w, true);
      run(x0, z0 + d - 1, w, true);
      run(x0, z0 + 1, d - 2, false);
      run(x0 + w - 1, z0 + 1, d - 2, false);
      for (const [x, z, bw, bd] of ring) yield { w: bw, d: bd, h: 3, colour, at: [x, y, z] };
    }
    // a roof: plates across the top
    const roof = pick(roofs);
    for (let z = z0; z < z0 + d; z += 2) {
      for (let x = x0; x < x0 + w; x += 4) {
        yield { w: Math.min(4, x0 + w - x), d: Math.min(2, z0 + d - z), h: 1, colour: roof, at: [x, courses * 3, z] };
      }
    }
  }
  // trees: a brown trunk, a green crown
  for (let t = 0; t < 6; t++) {
    const x = 1 + Math.floor(r() * (N - 3));
    const z = 1 + Math.floor(r() * (N - 3));
    yield { w: 1, d: 1, h: 3, colour: 8, at: [x, 0, z] };
    yield { w: 1, d: 1, h: 3, colour: 8, at: [x, 3, z] };
    yield { w: 2, d: 2, h: 3, colour: r() < 0.5 ? 10 : 9, at: [x - (r() < 0.5 ? 1 : 0), 6, z - (r() < 0.5 ? 1 : 0)] };
  }
}

/** A brick before it's set: its size and colour, not yet anywhere (and the colour it came out of the bag in, if you've changed it). */
export interface Spec {
  w: number;
  d: number;
  h: number;
  colour: number;
  own?: number;
}

/** What the base is made in, by the bag. */
const BASES: C3[] = [[0.8, 0.79, 0.74], [0.25, 0.52, 0.27], [0.82, 0.74, 0.58], [0.25, 0.52, 0.27], [0.62, 0.64, 0.64]];

/** How often each size comes (by SIZES index): the everyday bricks most. */
const SIZE_WEIGHT = [0.6, 1.3, 0.8, 1.1, 0.5, 1.2, 0.8, 1.4, 0.5];

/**
 * The bag: bricks one at a time from a seed. A plate now and then; any of the colours, the everyday ones twice as often,
 * never the same twice running.
 */
export class Bag {
  private r: () => number;
  private last = -1;
  readonly base: C3;
  constructor(public seed: number, public drawn = 0) {
    this.r = seeded(hash(seed, 0xba9));
    this.base = BASES[hash(seed, 0x5c4) % BASES.length];
    const n = drawn;
    this.drawn = 0;
    for (let i = 0; i < n; i++) this.next();
  }
  next(): Spec {
    this.drawn++;
    const total = SIZE_WEIGHT.reduce((s, x) => s + x, 0);
    let t = this.r() * total;
    let i = 0;
    while (i < SIZES.length - 1 && (t -= SIZE_WEIGHT[i]) > 0) i++;
    const [a, b] = SIZES[i], plate = this.r() < 0.22, n = COLOURS.length, k = Math.floor(this.r() * (n + EVERYDAY));
    let c = k < n ? k : k - n;
    if (c === this.last) c = (c + 1) % n;
    this.last = c;
    const turned = this.r() < 0.5;
    return { w: turned ? b : a, d: turned ? a : b, h: plate ? 1 : 3, colour: c };
  }
}
