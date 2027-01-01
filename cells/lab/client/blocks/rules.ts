/**
 * What a block is, read from what's round it: the cells two each way (124 of them), and for a few things the whole mass
 * it's part of (tops.ts). Its shape (shape.ts) and its cubes (voxels.ts) are made from that:
 * - **joins**: which of its faces meet stone;
 * - **openness**, face by face: open, sheltered (stone two out), or closed;
 * - **load**: how much stone rests on it, straight up;
 * - **support**: whether it stands on something, and if it doesn't, which blocks round it at its level do (its
 *   underside springs from them);
 *
 * A column is what stone open all round and lightly loaded makes; an arch, what stone over nothing between stones
 * that stand makes. Where the quantities fall that way, those forms come; where they fall between, something between.
 *
 * An empty cell is read too, for what the stone round it makes of it: which of its faces meet stone (covered, walled),
 * and its **court**, how many of the four ways along its level meet stone within six. On the ground in a court, far
 * from the walls, it holds water; against a wall, a bed; in a corner of walls, a tree, which grows on up through the
 * cells over it.
 *
 * And some things are settled for a whole mass and not a block at a time (tops.ts): a **house**, its walls washed in one
 * colour from its foot to its roof, and its pitched roof; and the one **dome** over a hall. Each cell reads its own piece
 * of them. Stone with stone on it, in a solid square four or more across, is **rock**. And on the ground, a basin
 * walled three ways and wide between two facing walls is a **harbour**: open water right up to the walls, not a pool.
 *
 * And the neighbourhood itself, turned to a canonical orientation (the least of its eight turns and mirrors about the
 * vertical), as a code: blocks with the same surroundings, however turned, get the same code, and the carving that
 * comes of it, turned with them. Nothing is kept: a block is read again whenever what's round it changes.
 */
import { key, unkey } from './world';
import { Tops, domeAt, houseAt, roofAt, rockAt, cellsOf, DEEP, DOME_UP, type Look, type Top } from './tops';
export type { Look };

/** a block as read from what's round it */
export type Read = {
  solid: boolean;
  /** faces joined to stone: +x −x +y −y +z −z (bits 0..5) */
  joins: number;
  /** how little stone is round it: 0 (deep in a mass) … 7 (alone). Heard, not seen: a deeper click in a mass */
  soft: number;
  /** each face (as `joins`), in quarters: 0 closed (stone, or the ground), 3 sheltered (stone two out), 4 open */
  open: number[];
  /** stone resting on it, straight up: 0, 1, 2 (or more) */
  above: number;
  /** on stone or on the ground */
  standing: boolean;
  /** how high over the ground: 0 … 3 (or more) */
  level: number;
  /** nothing under it, held by stone beside it: bit 25, and which cells round it at its level stand (bit
   * (a + 2) * 5 + (c + 2) for the cell (x + a, z + c)); 0 otherwise */
  under: number;
  /** an empty cell: how many of the four ways along its level meet stone within six; and, on the ground, whether it
   * holds water (in a court, nothing within two), is a bed (in a court, against a wall), or bears a tree (a bed in a
   * corner of a court: 1, and the cells over it 2, 3) */
  court: number; pool: boolean; bed: boolean; tree: number;
  /** stone: rock (solid and thick along its level, loaded); a house (0 not, else 1 + its wash, 0…4) */
  rock: boolean; house: number;
  /** an empty cell over a house's top block: its piece of the roof (tops.ts roofAt); 0 otherwise */
  roof: number;
  /** an empty cell a dome stands in: where its middle is from here, its radius, and how many cells up from the roof */
  dome: { x: number; z: number; r: number; up: number } | null;
  /** an empty cell on the ground in a harbour: walled three ways within FAR, and HARBOUR_WIDE or more across between two
   * facing walls (a court is never so wide): open water, right up to the walls */
  harbour: boolean;
  /** its surroundings, turned to their canonical orientation: 12 bits from the 26 cells round it, 12 from all 124 */
  code: number;
  /** which of the eight turns and mirrors about the vertical brings it to that orientation */
  frame: number;
  /** the read in short, and two hashes of that (to name shapes by) */
  name: string;
  h1: number;
  h2: number;
};

export const FACES: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** the four sides: +x −x +z −z, as (dx, dz), and their faces */
export const SIDES: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const SIDE_FACE = [0, 1, 4, 5];

// ─── the neighbourhood, gathered once a read: 0 empty, 1 stone, 2 the ground ───
const G = new Uint8Array(125);
const gi = (a: number, b: number, c: number) => ((a + 2) * 5 + (b + 2)) * 5 + (c + 2);
const stone = (a: number, b: number, c: number) => G[gi(a, b, c)] === 1;
const occupied = (a: number, b: number, c: number) => G[gi(a, b, c)] !== 0;

// ─── turns and mirrors about the vertical ───
/** the 124 cells round a block, in a fixed order: the 26 next to it, then the 98 beyond */
const ROUND: Array<[number, number, number]> = [];
for (const ring of [1, 2]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) === ring) ROUND.push([a, b, c]);
/** the turn g (a mirror of x if g & 4, then a quarter turn, g & 3 times) of a horizontal offset */
export function turn(g: number, a: number, c: number): [number, number] {
  if (g & 4) a = -a;
  for (let k = 0; k < (g & 3); k++) [a, c] = [-c, a];
  return [a, c];
}
function unturn(g: number, a: number, c: number): [number, number] {
  for (let k = 0; k < (g & 3); k++) [a, c] = [c, -a];
  if (g & 4) a = -a;
  return [a, c];
}
/** for each turn, where each cell of the canonical order comes from */
const FROM = Array.from({ length: 8 }, (_, g) => Int16Array.from(ROUND.map(([a, b, c]) => { const [u, w] = unturn(g, a, c); return gi(u, b, w); })));

const fnv = (seq: ArrayLike<number>, n: number, seed: number) => {
  let h = seed >>> 0;
  for (let i = 0; i < n; i++) { h ^= seq[i]; h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  return h >>> 0;
};
const textHash = (s: string, seed: number) => {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  return h >>> 0;
};

/** the surroundings in canonical orientation: the least of the eight turns of them, cell by cell; which turn that is */
const SEQ = new Uint8Array(124);
function canonical(): [number, number] {
  let best = 0;
  for (let g = 1; g < 8; g++) {
    const A = FROM[g], B = FROM[best];
    for (let i = 0; i < 124; i++) { const u = G[A[i]], w = G[B[i]]; if (u !== w) { if (u < w) best = g; break; } }
  }
  const F = FROM[best];
  for (let i = 0; i < 124; i++) SEQ[i] = G[F[i]];
  return [((fnv(SEQ, 26, 2166136261) & 0xfff) | ((fnv(SEQ, 124, 0x9e3779b9) & 0xfff) << 12)) >>> 0, best];
}

/** how much a block's open sides are drawn in along x and along z (0 … 1): by how open both sides are, and by the
 * run it's part of across them (a block in a run is drawn in less than one alone, and the end of a run least: it
 * stands as a pier); a block held by nothing at all, hardly */
const RUN = [1, 0.35, 0.5];
export function thinning(r: Read): [number, number] {
  if (!r.solid) return [0, 0];
  const held = r.standing || (r.joins & 0b110011) !== 0 ? 1 : 0.3;
  const zj = ((r.joins >> 4) & 1) + ((r.joins >> 5) & 1), xj = (r.joins & 1) + ((r.joins >> 1) & 1);
  return [(r.open[0] / 4) * (r.open[1] / 4) * RUN[zj] * held, (r.open[4] / 4) * (r.open[5] / 4) * RUN[xj] * held];
}
/** how exposed a block is: its faces' openness, averaged (0 … 1) */
export const exposure = (r: Read) => r.open.reduce((s, o) => s + o, 0) / 24;

const EMPTY_OPEN = [0, 0, 0, 0, 0, 0];
/** how far an empty cell's court reaches, each way along its level */
export const COURT = 6;
/** how far along the ground a cell looks for the walls of a harbour, and how wide a basin between two facing walls
 * has to be to be one */
export const FAR = 10, HARBOUR_WIDE = 9;
/** how many of the four ways along its level, from a cell, meet stone within COURT */
function courtAt(has: Look, x: number, y: number, z: number): number {
  let n = 0;
  for (const [dx, dz] of SIDES) for (let d = 1; d <= COURT; d++) if (has(x + dx * d, y, z + dz * d)) { n++; break; }
  return n;
}
/** an empty cell on the ground against walls, in a court (G gathered round the cell b over it): a bed; in a corner of
 * walls, a tree's foot */
function bedAt(has: Look, x: number, z: number, b: number): [boolean, boolean] {
  // (open to the sky, as far up as the cell sees)
  for (let k = -b; k <= 2; k++) if (stone(0, k, 0)) return [false, false];
  const px = stone(1, -b, 0), nx = stone(-1, -b, 0), pz = stone(0, -b, 1), nz = stone(0, -b, -1);
  if (!(px || nx || pz || nz)) return [false, false];
  const court = courtAt(has, x, 0, z);
  if (court < 2) return [false, false];
  return [true, (px || nx) && (pz || nz) && court >= 3];
}

/** a cell, read. `tops`: the tops round it, remembered (made afresh if they aren't given) */
export function read(has: Look, x: number, y: number, z: number, tops: Tops = new Tops(has)): Read {
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) G[gi(a, b, c)] = y + b < 0 ? 2 : has(x + a, y + b, z + c) ? 1 : 0;
  let n = 0;
  for (let i = 0; i < 125; i++) if (G[i] === 1) n++;
  if (G[gi(0, 0, 0)] === 1) n--;
  const soft = Math.round(7 * Math.min(1, Math.max(0, 1 - n / 36)));
  const level = Math.min(Math.max(y, 0), 3);
  if (!stone(0, 0, 0)) {
    // (an empty cell: what stone touches it, its court, and on the ground what the court makes of it)
    let joins = 0;
    FACES.forEach(([a, b, c], f) => { if (stone(a, b, c)) joins |= 1 << f; });
    const court = y === 0 || (y > 0 && n) ? courtAt(has, x, y, z) : 0;
    let pool = false, bed = false, tree = 0;
    if (y === 0 && court >= 3) {
      pool = true;
      for (let a = -2; a <= 2 && pool; a++) for (let c = -2; c <= 2 && pool; c++) pool = !stone(a, 0, c) && !stone(a, 1, c);
    }
    // (a harbour: walled three ways, wide between two facing walls: open water right up to them)
    let harbour = false;
    if (y === 0 && !has(x, 1, z)) {
      const d = SIDES.map(([dx, dz]) => { let k = 1; while (k <= FAR && !has(x + dx * k, 0, z + dz * k)) k++; return k; });
      const walled = d.filter((k) => k <= FAR).length, wide = (d[0] <= FAR && d[1] <= FAR && d[0] + d[1] - 1 >= HARBOUR_WIDE) || (d[2] <= FAR && d[3] <= FAR && d[2] + d[3] - 1 >= HARBOUR_WIDE);
      if (walled >= 3 && wide) { harbour = true; pool = true; }
    }
    if (y === 0 && !pool) { const [b, corner] = bedAt(has, x, z, 0); bed = b; if (corner) tree = 1; }
    // (over a tree's foot, with nothing between: the tree goes on up)
    if (y === 1 || y === 2) {
      let clear = true;
      for (let b = 1; b <= y && clear; b++) clear = !stone(0, -b, 0);
      if (clear && bedAt(has, x, z, y)[1]) tree = y + 1;
    }
    const roof = y > 1 && has(x, y - 1, z) ? roofAt(has, tops, x, y - 1, z) : 0, dome = y > 1 ? domeAt(has, tops, x, y, z) : null;
    const [code, frame] = n || pool || bed ? canonical() : [0, 0];
    const name = `.${joins}.${level}.${court}${pool ? 1 : 0}${bed ? 1 : 0}${tree}.${roof}.${dome ? [dome.x, dome.z, dome.r, dome.up].join('_') : ''}.${harbour ? 1 : 0}.${code.toString(36)}`;
    return { solid: false, joins, soft, open: EMPTY_OPEN, above: 0, standing: false, level, under: 0, court, pool, bed, tree, rock: false, house: 0, roof, dome, harbour, code, frame, name, h1: textHash(name, 1), h2: textHash(name, 7) };
  }
  let joins = 0;
  const open = FACES.map(([a, b, c], f) => {
    if (stone(a, b, c)) joins |= 1 << f;
    return occupied(a, b, c) ? 0 : occupied(2 * a, 2 * b, 2 * c) ? 3 : 4;
  });
  const above = stone(0, 1, 0) ? (stone(0, 2, 0) ? 2 : 1) : 0;
  const standing = occupied(0, -1, 0);
  // (nothing under it, but held beside: which blocks round it at its level stand)
  let under = 0;
  if (!standing && joins & 0b110011) {
    for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if ((a || c) && stone(a, 0, c) && occupied(a, -1, c)) under |= 1 << ((a + 2) * 5 + (c + 2));
    if (under) under |= 1 << 25;
  }
  const rock = rockAt(has, x, y, z), house = rock ? 0 : houseAt(has, tops, x, y, z);
  const [code, frame] = canonical();
  const name = `${joins}.${open.join('')}.${above}${standing ? 1 : 0}${level}.${under.toString(36)}.${rock ? 1 : 0}${house}.${code.toString(36)}`;
  return { solid: true, joins, soft, open, above, standing, level, under, court: 0, pool: false, bed: false, tree: 0, rock, house, roof: 0, dome: null, harbour: false, code, frame, name, h1: textHash(name, 1), h2: textHash(name, 7) };
}

/** the cells whose court a change at a cell can change: along its level within COURT each way (and on the ground, the
 * two cells over each, where a tree may grow) */
export function courtsOf(x: number, y: number, z: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (const [dx, dz] of SIDES) for (let d = 1; d <= (y === 0 ? FAR : COURT); d++) for (let b = 0; b <= (y === 0 ? 2 : 0); b++) out.push([x + dx * d, y + b, z + dz * d]);
  return out;
}

/** reads, remembered until what's round them changes */
export class Reads {
  private memo = new Map<number, Read>();
  readonly tops: Tops;
  constructor(private has: Look) { this.tops = new Tops(has); }
  at(x: number, y: number, z: number): Read {
    const k = key(x, y, z);
    let r = this.memo.get(k);
    if (!r) { r = read(this.has, x, y, z, this.tops); this.memo.set(k, r); }
    return r;
  }
  /** these cells were filled or emptied: forget every read that may have come of them, and say which those are. What's
   * near a cell reads it (three across, for rock and how broad a mass is; up and down its column, for a house and a
   * dome), and so do the courts it bounds; and where it changes the top of a mass, all that stands under that top and
   * over it */
  changed(cells: Iterable<number>): Set<number> {
    const out = new Set<number>(), add = (x: number, y: number, z: number) => { if (y >= 0) out.add(key(x, y, z)); };
    const column = (x: number, y: number, z: number) => { for (let b = -DEEP - 1; b <= DOME_UP + 1; b++) add(x, y + b, z); };
    const list = [...cells].map(unkey), old = new Set<Top>(), fresh = new Set<Top>();
    for (const [x, y, z] of list) {
      for (let a = -3; a <= 3; a++) for (let b = -DEEP; b <= 2; b++) for (let c = -3; c <= 3; c++) {
        // (further than two off, only stone is read differently)
        if ((Math.abs(a) < 3 && b > -3 && Math.abs(c) < 3) || this.has(x + a, y + b, z + c)) add(x + a, y + b, z + c);
      }
      column(x, y, z);
      for (const c of courtsOf(x, y, z)) add(...c);
      this.tops.near(x, y, z, old);
    }
    for (const t of old) this.tops.drop(t);
    for (const t of old) {
      // (the same top as before, when all's said: nothing under it or over it has changed)
      const now = cellsOf(t).map(([x, y, z]) => this.tops.at(x, y, z));
      if (now.every((n) => n && n === now[0] && n.sig === t.sig)) continue;
      for (const c of cellsOf(t)) column(...c);
      for (const n of now) if (n) fresh.add(n);
    }
    for (const [x, y, z] of list) for (let b = -DOME_UP - 1; b <= 2; b++) for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) {
      const k = this.has(x + a, y + b, z + c) ? this.tops.at(x + a, y + b, z + c) : null;
      if (k && !seenIn(old, k)) fresh.add(k);
    }
    for (const t of fresh) for (const c of cellsOf(t)) column(...c);
    for (const k of out) this.memo.delete(k);
    return out;
  }
  clear() { this.memo.clear(); this.tops.clear(); }
}
const seenIn = (old: Set<Top>, t: Top) => { for (const o of old) if (o.sig === t.sig) return true; return false; };
