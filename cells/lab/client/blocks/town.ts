/**
 * Buildings, each read as a whole: all the house stone that touches along a side or stands on one another. House stone
 * is what's under a house's roof (tops.ts), and what's built on or against that: a storey half laid on it, a turret one
 * block wide, the ledge left where the top storey is set back. Never a thin wall that only runs up to it, nor broad stone
 * it stands on. A building has one colour, which it keeps as it grows, and doors where you'd look for them. On each level
 * there's floor outside to step out on (the ground, a quay, a terrace, the ledge of its own top storey), one door:
 *
 * - at the back of a porch, before anywhere else;
 * - else in the middle of its longest clear wall, with a way on from there, and never onto water;
 * - and a second, well apart, if it has both a court and a side to the street: one onto each.
 *
 * Where a door opens, nothing's planted.
 */
import { key, unkey } from './world';
import { SIDES, COURT, FAR, courtAt, waterAt, type Look } from './courts';
import { square4, inSquare, DEEP, type Tops } from './tops';

/** how many washes; how high a porch may be, in cells over its floor; how far apart a building's two doors on a level are,
 * at least */
const WASHES = 5, HIGH = 4, APART = 5;
export type Building = {
  /** its blocks, its wash (1 … 5), and the number that came from (its own, and kept as it grows) */
  blocks: Set<number>; wash: number; seed: number;
  /** its doors, by block: which sides (bits 0..3: +x −x +z −z); and by the empty cell each opens on: which side the
   * door is on */
  doors: Map<number, number>; steps: Map<number, number>;
};
const mix = (x: number, z: number) => {
  let h = Math.imul(x + 1013, 0x27d4eb2d) ^ Math.imul(z + 7919, 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return h >>> 0;
};

export class Town {
  private memo = new Map<number, Building>();
  /** stone known to be no house's, until anything changes */
  private not = new Set<number>();
  /** buildings another ran into as it was made, and took in */
  private taken: Building[] = [];
  constructor(private has: Look, private tops: Tops) {}

  /** the top of the stone straight up from a block, if it's within a house's reach */
  private topOf(x: number, y: number, z: number): number {
    let t = y;
    while (t < y + DEEP && this.has(x, t + 1, z)) t++;
    return this.has(x, t + 1, z) ? -1 : t;
  }
  /** under a house's roof, and nowhere up to it so broad that it's something else the house stands on */
  private roofed(x: number, y: number, z: number): boolean {
    const t = this.topOf(x, y, z);
    if (t < 0 || !this.tops.at(x, t, z)?.house) return false;
    for (let b = y; b < t; b++) if (square4(this.has, x, b, z)) return false;
    return true;
  }
  private isHouse(x: number, y: number, z: number): boolean {
    if (!this.has(x, y, z)) return false;
    if (this.roofed(x, y, z)) return true;
    const t = this.topOf(x, y, z);
    if (t < 1 || this.tops.at(x, t, z)) return false;
    for (let b = y; b <= t; b++) if (square4(this.has, x, b, z)) return false;
    // (or built against it, or on it: at some height of its column, up to its top or down under it, one of four in a
    // square with stone that is)
    const against = (b: number) => {
      for (const a of [-1, 1]) if (this.has(x + a, b, z)) for (const c of [-1, 1]) {
        if (this.has(x, b, z + c) && this.has(x + a, b, z + c) && (this.roofed(x + a, b, z) || this.roofed(x, b, z + c) || this.roofed(x + a, b, z + c))) return true;
      }
      return false;
    };
    for (let b = Math.max(y, 1); b <= t; b++) if (against(b)) return true;
    for (let b = y - 1; b >= Math.max(1, t - DEEP) && this.has(x, b, z) && !square4(this.has, x, b, z); b--) if (against(b)) return true;
    return false;
  }
  /** the building a block is part of, or null */
  at(x: number, y: number, z: number): Building | null {
    const k = key(x, y, z), had = this.memo.get(k);
    if (had) return had;
    if (this.not.has(k)) return null;
    if (!this.isHouse(x, y, z)) { this.not.add(k); return null; }
    return this.make(k);
  }
  private make(k0: number): Building {
    const blocks = new Set([k0]), list = [k0];
    let wash = Infinity;
    for (let n = 0; n < list.length; n++) {
      const [x, y, z] = unkey(list[n]);
      // (its colour goes by one of its columns, the one whose number's least: so a block more seldom changes it)
      wash = Math.min(wash, mix(x, z));
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const k = key(x + a, y + b, z + c);
        if (!blocks.has(k) && y + b >= 0 && !this.not.has(k) && this.isHouse(x + a, y + b, z + c)) { blocks.add(k); list.push(k); }
      }
    }
    const t: Building = { blocks, wash: 1 + (mix(wash % 65521, 7) % WASHES), seed: wash, doors: new Map(), steps: new Map() };
    for (const k of blocks) { const o = this.memo.get(k); if (o && o !== t) { this.drop(o); this.taken.push(o); } this.memo.set(k, t); }
    this.hang(t);
    return t;
  }
  /** under cover: something over a cell, as high as a porch might be */
  private covered(x: number, y: number, z: number) { for (let b = 1; b <= HIGH; b++) if (this.has(x, y + b, z)) return true; return false; }
  /** its doors, chosen */
  private hang(t: Building) {
    const has = this.has, faces: Array<{ k: number; s: number; x: number; y: number; z: number; court: number; score: number }> = [];
    /** flat to step out on: the ground, or stone without a pitched roof on it (and not the top of a low thin wall) */
    const floor = (x: number, y: number, z: number) => y === 0 || (has(x, y - 1, z) && (y > 1 || inSquare(has, x, 0, z)) && !this.tops.at(x, y - 1, z)?.house && !(t.blocks.has(key(x, y - 1, z)) && !inSquare(has, x, y - 1, z)));
    for (const k of t.blocks) {
      const [x, y, z] = unkey(k);
      if (y > 0 && !has(x, y - 1, z)) continue;
      SIDES.forEach(([dx, dz], s) => {
        const fx = x + dx, fz = z + dz;
        if (has(fx, y, fz) || !floor(fx, y, fz)) return;
        // (the way out from it, straight on; under cover it has to come out from under, or it's a room and not a porch)
        let clear = 1; while (clear < COURT && !has(fx + dx * clear, y, fz + dz * clear)) clear++;
        const porch = this.covered(fx, y, fz);
        if (porch) { let out = false; for (let q = 1; q < clear && !out; q++) out = !this.covered(fx + dx * q, y, fz + dz * q); if (!out) return; }
        // (how far the wall runs on either side of it, as open)
        const run = [1, -1].map((g) => { let q = 1; while (q < 12 && t.blocks.has(key(x + dz * g * q, y, z + dx * g * q)) && !has(fx + dz * g * q, y, fz + dx * g * q) && this.covered(fx + dz * g * q, y, fz + dx * g * q) === porch) q++; return q - 1; });
        const corner = has(fx + dz, y, fz + dx) || has(fx - dz, y, fz - dx);
        // (a porch gives on a court if its way out comes up against a wall, or the gate in one)
        let court = -1;
        if (porch) { court = 0; let out = false; for (let q = 1; q <= FAR && !court; q++) if (has(fx + dx * q, y, fz + dz * q)) court = 1; else if (!this.covered(fx + dx * q, y, fz + dz * q)) out = true; else if (out) court = 1; }
        faces.push({ k, s, x: fx, y, z: fz, court, score: (porch ? 60 : 0) + 4 * Math.min(run[0] + run[1] + 1, 9) - 3 * Math.abs(run[0] - run[1]) + 2 * clear - (corner && !porch ? 8 : 0) + (mix(x * 4 + s, z) % 997) / 997 });
      });
    }
    faces.sort((a, b) => b.score - a.score);
    /** the doors hung, by level */
    const hung = new Map<number, Array<{ x: number; z: number; court: number }>>();
    for (const f of faces) {
      const had = hung.get(f.y) ?? [];
      if (had.length > 1 || had.some((d) => Math.abs(d.x - f.x) + Math.abs(d.z - f.z) < APART)) continue;
      const court = f.court >= 0 ? f.court : courtAt(has, f.x, f.y, f.z) >= 3 ? 1 : 0;
      if (had.some((d) => d.court === court) || (f.y === 0 && waterAt(has, f.x, f.z))) continue;
      hung.set(f.y, [...had, { x: f.x, z: f.z, court }]);
      t.doors.set(f.k, (t.doors.get(f.k) ?? 0) | (1 << f.s));
      const q = key(f.x, f.y, f.z);
      t.steps.set(q, (t.steps.get(q) ?? 0) | (1 << f.s));
    }
  }
  /** an empty cell a door opens on: which of its sides the door is on (bits 0..3, as SIDES) */
  step(x: number, y: number, z: number): number {
    if (y > 0 && !this.has(x, y - 1, z)) return 0;
    let n = 0;
    // (a door in its side s, seen from the other side of it)
    SIDES.forEach(([dx, dz], s) => { if (this.has(x + dx, y, z + dz) && (this.at(x + dx, y, z + dz)?.steps.get(key(x, y, z)) ?? 0) & (1 << (s ^ 1))) n |= 1 << s; });
    return n;
  }

  /** the buildings remembered that a change at these cells, and to what stands under these tops, may change */
  near(cells: Array<[number, number, number]>, under: Iterable<number>, into: Set<Building>) {
    const look = (x: number, y: number, z: number) => { const t = this.memo.get(key(x, y, z)); if (t) into.add(t); };
    for (const [x, y, z] of cells) {
      for (let a = -4; a <= 4; a++) for (let b = -DEEP - 1; b <= 2; b++) for (let c = -4; c <= 4; c++) look(x + a, y + b, z + c);
      // (and those with a wall whose way out, or whose court, this may close or open)
      for (const [dx, dz] of SIDES) for (let d = 1; d <= FAR; d++) for (let b = -HIGH; b <= 0; b++) for (const [ex, ez] of SIDES) look(x + dx * d + ex, y + b, z + dz * d + ez);
    }
    for (const k of under) { const [x, y, z] = unkey(k); for (let b = -DEEP; b <= 1; b++) look(x, y + b, z); }
  }
  drop(t: Building) { for (const k of t.blocks) if (this.memo.get(k) === t) this.memo.delete(k); }
  /** the buildings there are now where those were, and round a change, and under these tops; and any they took in are
   * added to `old` */
  again(cells: Array<[number, number, number]>, under: Iterable<number>, old: Set<Building>): Set<Building> {
    this.not.clear(); this.taken = [];
    const now = new Set<Building>(), look = (x: number, y: number, z: number) => { if (y < 0 || !this.has(x, y, z)) return; const t = this.at(x, y, z); if (t) now.add(t); };
    for (const t of [...old]) for (const k of t.blocks) look(...unkey(k));
    for (const [x, y, z] of cells) for (let a = -4; a <= 4; a++) for (let b = -DEEP - 1; b <= 2; b++) for (let c = -4; c <= 4; c++) look(x + a, y + b, z + c);
    for (const k of under) { const [x, y, z] = unkey(k); for (let b = -DEEP; b <= 0; b++) look(x, y + b, z); }
    for (const t of this.taken) { old.add(t); now.delete(t); }
    return now;
  }
  clear() { this.memo.clear(); this.not.clear(); }
}

/** the cells that read differently for these buildings having been those: blocks of another colour, or with another door,
 * the cells over them, and the cells a door opens on, or did */
export function differs(old: Iterable<Building>, now: Iterable<Building>): Set<number> {
  const facts = (list: Iterable<Building>) => {
    const m = new Map<number, number>();
    for (const t of list) { for (const k of t.blocks) m.set(k, t.wash + 8 * (t.doors.get(k) ?? 0)); for (const [k, s] of t.steps) m.set(k, (m.get(k) ?? 0) + 1000 * s); }
    return m;
  };
  const a = facts(old), b = facts(now), out = new Set<number>();
  const put = (k: number, step: boolean) => { const [x, y, z] = unkey(k); out.add(k); out.add(key(x, y + 1, z)); if (step) out.add(key(x, y + 2, z)); };
  for (const [k, v] of a) if (b.get(k) !== v) put(k, v >= 1000);
  for (const [k, v] of b) if (!a.has(k)) put(k, v >= 1000);
  return out;
}
