/**
 * The top of a mass, read as a whole: all the blocks at one height that touch along their sides, with nothing on them
 * and at least two across. What a roof is, is settled once for all of it: whether it's a house's (and so its one
 * colour, and which way its ridge runs), and whether it bears a dome (and so where, and how wide). Each cell then reads
 * its own piece of that, so a house is one colour under one roof and a hall has one dome, whatever their plans.
 *
 * - **a house**: no part of it, nor of the stone it's part of, four across both ways; over the ground; and most of it
 *   carried by stone under it (a deck over nothing is a deck).
 * - **a dome**: a roof at least four across over a room. It stands where the roof is widest, and leaves the edge a way
 *   round. Not on solid rock: the top of rock is open ground.
 *
 * Tops are remembered, and forgotten when something near them changes (`near`, `drop`).
 */
import { key, unkey } from './world';

export type Look = (x: number, y: number, z: number) => boolean;
/** how far down from its top a house reaches; how high a dome stands over its roof, at most, in cells; and the most
 * blocks a top is followed over (a wider one is a plain: no house, no dome) */
export const DEEP = 6, DOME_UP = 4, MANY = 400;
const WASHES = 5, WIDEST = 2.5, EDGE = 0.9;

export type Dome = { x: number; z: number; r: number };
export type Top = { y: number; cells: Set<number>; house: number; gable: 0 | 1 | 2; dome: Dome | null; sig: string };

/** a dome's drum and its whole height, in cells, by its radius */
export const drumOf = (r: number) => (r >= 1.4 ? 0.5 : 0.25);
export const heightOf = (r: number) => drumOf(r) + r * 1.05 + 0.35;

/** is (x, y, z) in a square of stone four across along its level, every block of it `ok` */
export function square4(has: Look, x: number, y: number, z: number, ok: Look = has): boolean {
  // (most aren't: a run each way first)
  let a = 0, b = 0, c = 0, d = 0;
  while (a < 3 && has(x - a - 1, y, z)) a++;
  while (b < 3 && has(x + b + 1, y, z)) b++;
  if (a + b < 3) return false;
  while (c < 3 && has(x, y, z - c - 1)) c++;
  while (d < 3 && has(x, y, z + d + 1)) d++;
  if (c + d < 3) return false;
  for (let i = Math.max(0, 3 - b); i <= a; i++) for (let k = Math.max(0, 3 - d); k <= c; k++) {
    let all = true;
    for (let u = 0; u < 4 && all; u++) for (let v = 0; v < 4 && all; v++) all = has(x - i + u, y, z - k + v) && ok(x - i + u, y, z - k + v);
    if (all) return true;
  }
  return false;
}
/** rock: stone with stone on it, in a square four across that stands on stone or the ground all over */
export const rockAt = (has: Look, x: number, y: number, z: number) => has(x, y, z) && has(x, y + 1, z) && square4(has, x, y, z, (a, b, c) => b === 0 || has(a, b - 1, c));

export class Tops {
  private memo = new Map<number, Top>();
  constructor(private has: Look) {}
  private isTop = (x: number, y: number, z: number) => this.has(x, y, z) && !this.has(x, y + 1, z);
  /** two across both ways: in some square of four top blocks */
  private broad(x: number, y: number, z: number): boolean {
    if (!this.isTop(x, y, z)) return false;
    for (const a of [-1, 1]) for (const c of [-1, 1]) if (this.isTop(x + a, y, z) && this.isTop(x, y, z + c) && this.isTop(x + a, y, z + c)) return true;
    return false;
  }
  /** the top that the block (x, y, z) is part of, or null */
  at(x: number, y: number, z: number): Top | null {
    const had = this.memo.get(key(x, y, z));
    if (had) return had;
    if (y < 1 || !this.broad(x, y, z)) return null;
    const t = this.make(x, y, z);
    for (const k of t.cells) this.memo.set(k, t);
    return t;
  }
  private make(x: number, y: number, z: number): Top {
    const cells = new Set([key(x, y, z)]), list: Array<[number, number]> = [[x, z]];
    for (let n = 0; n < list.length && list.length <= MANY; n++) {
      const [a, c] = list[n];
      for (const [p, q] of [[a + 1, c], [a - 1, c], [a, c + 1], [a, c - 1]]) { const k = key(p, y, q); if (!cells.has(k) && this.broad(p, y, q)) { cells.add(k); list.push([p, q]); } }
    }
    const t: Top = { y, cells, house: 0, gable: 0, dome: null, sig: 'plain' };
    if (list.length > MANY) return t;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, carried = 0, wide = false, sum = 0;
    for (const [a, c] of list) {
      x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, c); z1 = Math.max(z1, c);
      if (this.has(a, y - 1, c)) carried++;
      wide ||= square4(this.has, a, y, c);
      sum = (sum + Math.imul(a * 31 + 7, 0x27d4eb2d) + Math.imul(c * 17 + 3, 0x165667b1)) >>> 0;
    }
    if (!wide && carried * 2 >= list.length) {
      // (its wash: one of five, by its corner)
      let h = Math.imul(x0 + 1013, 0x27d4eb2d) ^ Math.imul(z0 + 7919, 0x165667b1);
      h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
      t.house = 1 + ((h >>> 0) % WASHES);
      const w = x1 - x0 + 1, d = z1 - z0 + 1;
      if (list.length === w * d && w !== d) t.gable = w > d ? 1 : 2;
    } else if (wide) t.dome = this.domeOn(t, list);
    t.sig = `${y}.${t.house}.${t.gable}.${list.length}.${sum}.${t.dome ? [t.dome.x, t.dome.z, t.dome.r].join('_') : ''}`;
    return t;
  }
  /** where a roof is widest, and how wide a dome goes there */
  private domeOn(t: Top, list: Array<[number, number]>): Dome | null {
    const inside = (a: number, c: number) => t.cells.has(key(a, t.y, c));
    let mx = 0, mz = 0;
    for (const [a, c] of list) { mx += a / list.length; mz += c / list.length; }
    let best: Dome | null = null, room = 0, off = Infinity;
    for (const [a, c] of list) for (const [u, v] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) {
      const x = a + u, z = c + v;
      let d = WIDEST + EDGE;
      for (let p = Math.ceil(x - 4); p <= x + 4; p++) for (let q = Math.ceil(z - 4); q <= z + 4; q++) if (!inside(p, q)) d = Math.min(d, Math.hypot(Math.max(Math.abs(p - x) - 0.5, 0), Math.max(Math.abs(q - z) - 0.5, 0)));
      const o = Math.hypot(x - mx, z - mz);
      // (the widest place; of several as wide, the nearest the middle)
      if (d > room + 1e-6 || (d > room - 1e-6 && o < off - 1e-6)) { room = d; off = o; best = { x, z, r: Math.round((d - EDGE) * 10) / 10 }; }
    }
    if (!best || room < 2) return null;
    for (const a of [Math.floor(best.x), Math.ceil(best.x)]) for (const c of [Math.floor(best.z), Math.ceil(best.z)]) if (rockAt(this.has, a, t.y - 1, c)) return null;
    // (and room over it)
    for (const [a, c] of list) if (reaches(best, a, c)) for (let up = 2; up <= Math.ceil(heightOf(best.r)); up++) if (this.has(a, t.y + up, c)) return null;
    return best;
  }
  /** the tops remembered that a change at (x, y, z) may change */
  near(x: number, y: number, z: number, into: Set<Top>) {
    for (let b = -DOME_UP - 1; b <= 2; b++) for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) { const t = y + b > 0 ? this.memo.get(key(x + a, y + b, z + c)) : undefined; if (t) into.add(t); }
  }
  drop(t: Top) { for (const k of t.cells) if (this.memo.get(k) === t) this.memo.delete(k); }
  clear() { this.memo.clear(); }
}
/** does a dome's foot reach into the cell (a, c) of its roof */
export const reaches = (d: Dome, a: number, c: number) => Math.hypot(Math.max(Math.abs(a - d.x) - 0.5, 0), Math.max(Math.abs(c - d.z) - 0.5, 0)) < d.r + 0.1;

/** the dome over an empty cell (x, y, z), if any: its middle from the cell's own, its radius, and how many cells up
 * from the roof the cell is */
export function domeAt(has: Look, tops: Tops, x: number, y: number, z: number): { x: number; z: number; r: number; up: number } | null {
  for (let up = 0; up < DOME_UP && y - up - 1 > 0; up++) {
    if (!has(x, y - up - 1, z)) continue;
    const d = tops.at(x, y - up - 1, z)?.dome;
    return d && reaches(d, x, z) && up < heightOf(d.r) ? { x: d.x - x, z: d.z - z, r: d.r, up } : null;
  }
  return null;
}
/** the house the stone (x, y, z) is part of: 0, else 1 + its wash. Its column's top is a house's, and nowhere from there
 * down to it is the stone so broad that it's something else the house stands on */
export function houseAt(has: Look, tops: Tops, x: number, y: number, z: number): number {
  let t = y;
  while (t < y + DEEP && has(x, t + 1, z)) t++;
  if (has(x, t + 1, z)) return 0;
  const h = tops.at(x, t, z)?.house ?? 0;
  for (let b = y; h && b < t; b++) if (square4(has, x, b, z)) return 0;
  return h;
}
/** over a house's top block (x, y, z): which of the cells two each way round it the roof runs on over, or up to (the
 * same roof's, or stone standing higher: 25 bits), and which way the ridge runs; 0 where there's no roof */
export function roofAt(has: Look, tops: Tops, x: number, y: number, z: number): number {
  const t = tops.at(x, y, z);
  if (!t?.house) return 0;
  let m = 0;
  for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (t.cells.has(key(x + a, y, z + c)) || has(x + a, y + 1, z + c)) m |= 1 << ((a + 2) * 5 + (c + 2));
  return m + t.gable * (1 << 25) + (1 << 27);
}
export const cellsOf = (t: Top) => [...t.cells].map(unkey);
