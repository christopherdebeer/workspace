/**
 * Everything that isn't a house, read and planned: what each block of plain stone is, and what its stones and the ground
 * round them become. As with a house (house.ts) the plan is plain data, a list of parts for each `CH`-sided cube of the
 * world, so only what has really changed is drawn again.
 *
 * Stone is one of four things: a **house**'s (../blocks/town.ts); **rock**, in the thick of a mass; **broad**, one of
 * four in a square along its level (a house's among them, or not) (a terrace, a quay, a hall's roof); or **thin**. What's thin:
 *
 * - standing alone with nothing on it, a hut, or from three high a tower: a small house of its own (`lone`);
 * - standing alone and carrying something, a column or a pier;
 * - over nothing, between two that stand, part of an arch; held from one side only, a corbelled end;
 * - in a row, a wall: a garden's if it's one high, a curtain wall with teeth if higher, and under a broad roof the
 *   wall of a hall, with its windows.
 */
import { key } from '../blocks/world';
import { SIDES, type Look } from '../blocks/courts';
import { inSquare, rockAt } from '../blocks/tops';
import type { Reads } from '../blocks/rules';
import type { Building } from '../blocks/town';
import { chance, hash } from './kit';
import type { Rock } from './earth';
import type { Built, Ways } from './ways';

export const CH = 4;
export const chunkOf = (x: number, y: number, z: number) => `${Math.floor(x / CH)},${Math.floor(y / CH)},${Math.floor(z / CH)}`;
/** a part: what it is, and its numbers (stone.ts draws each kind) */
export type Part = [string, ...number[]];
export const EMPTY = 0, HOUSE = 1, ROCK = 2, BROAD = 3, THIN = 4;
/** how far the ground reaches past what's built on it, and how thick the slab of it is */
export const MARGIN = 2, DEEP = 1.1;
/** how wide a garden wall is, a curtain wall, and a hall's */
export const LOW = 0.34, HIGH = 0.62, FULL = 1;
/** how much of a pier's top lies between the two arches that spring from it */
export const PIER = 0.4;
/** how far an arch will reach, in blocks; and how thick it is at its crown */
const REACH = 6, CROWN = 0.3;
/** an arch: along x (0) or z (1), from where to where, over which level, the height it springs from, and how high it
 * rises from there */
export type Span = { axis: 0 | 1; from: number; to: number; first: number; spring: number; rise: number };
export type Bounds = { x0: number; x1: number; z0: number; z1: number };

export class Site {
  private kinds = new Map<number, number>();
  /** how you'd get about it (ways.ts), once that's known */
  ways: Ways | null = null;
  constructor(readonly has: Look, readonly reads: Reads) {}
  forget() { this.kinds.clear(); }

  kind(x: number, y: number, z: number): number {
    if (!this.has(x, y, z)) return EMPTY;
    const k = key(x, y, z); let v = this.kinds.get(k);
    if (v === undefined) { v = this.reads.town.at(x, y, z) ? HOUSE : rockAt(this.has, x, y, z) ? ROCK : inSquare(this.has, x, y, z) ? BROAD : THIN; this.kinds.set(k, v); }
    return v;
  }
  /** is a block's underside over nothing */
  over(x: number, y: number, z: number) { return y > 0 && this.has(x, y, z) && !this.has(x, y - 1, z); }
  private beside(x: number, y: number, z: number) { return SIDES.some(([dx, dz]) => this.has(x + dx, y, z + dz)); }
  /** the top of the thin stone a thin block is in, and what that carries */
  private head(x: number, y: number, z: number): [number, number] { let t = y; while (this.kind(x, t + 1, z) === THIN) t++; return [t, this.kind(x, t + 1, z)]; }
  /** how wide the wall is that a thin block is part of */
  width(x: number, y: number, z: number): number {
    const [top, on] = this.head(x, y, z);
    if (on === BROAD || on === ROCK || on === HOUSE) return FULL;
    let foot = y; while (this.kind(x, foot - 1, z) === THIN) foot--;
    return top === foot && !this.over(x, foot, z) ? LOW : HIGH;
  }
  /** a hut or a tower: thin stone alone, with nothing on it, from this block up; or null. (It's made as a house is.) */
  lone(x: number, y: number, z: number): Building | null {
    if (this.kind(x, y, z) !== THIN || this.beside(x, y, z) || (this.kind(x, y - 1, z) === THIN && !this.beside(x, y - 1, z))) return null;
    let t = y; while (this.has(x, t + 1, z)) { if (this.beside(x, t + 1, z) || this.kind(x, t + 1, z) !== THIN) return null; t++; }
    const blocks = new Set<number>(), doors = new Map<number, number>(), steps = new Map<number, number>(), seed = hash(x, z, 5);
    for (let b = y; b <= t; b++) blocks.add(key(x, b, z));
    // (its door: on the side with the most room to walk out)
    let best = -1, most = 0;
    SIDES.forEach(([dx, dz], s) => { if (y > 0 && !this.has(x + dx, y - 1, z + dz)) return; let n = 1; while (n < 4 && !this.has(x + dx * n, y, z + dz * n) && (y === 0 || this.has(x + dx * n, y - 1, z + dz * n))) n++; const v = n + chance(x, z, s); if (v > most) { most = v; best = s; } });
    if (best >= 0 && !this.over(x, y, z)) { doors.set(key(x, y, z), 1 << best); steps.set(key(x + SIDES[best][0], y, z + SIDES[best][1]), 1 << best); }
    return { blocks, wash: 1, seed, doors, steps };
  }
  /** the arch a block over nothing is part of: a run of such blocks between two that stand, along x or along z (the
   * shorter, or the one asked for) */
  span(x: number, y: number, z: number, only?: 0 | 1): Span | null {
    if (!this.over(x, y, z)) return null;
    let best: Span | null = null;
    for (const axis of only === undefined ? ([0, 1] as const) : [only]) {
      const at = (a: number): [number, number, number] => (axis ? [x, y, a] : [a, y, z]), me = axis ? z : x;
      let a = me, b = me; while (me - a < REACH && this.over(...at(a - 1))) a--; while (b - me < REACH && this.over(...at(b + 1))) b++;
      if (!this.has(...at(a - 1)) || !this.has(...at(b + 1)) || this.over(...at(a - 1)) || this.over(...at(b + 1)) || b - a + 1 > REACH) continue;
      if (best && best.to - best.from <= b - a + 2) continue;
      // (it springs from the face of what stands at each end, which may be thinner than its block)
      const face = (q: number) => { const p = at(q), k = this.kind(...p); return k === THIN ? 0.5 - (this.standsOnPier(...p) ? PIER : this.width(...p)) / 2 : k === HOUSE ? 0.06 : 0; };
      let clear = REACH; for (let q = a; q <= b; q++) { const p = at(q); let n = 1; while (n < REACH && y - n > 0 && !this.has(p[0], y - n - 1, p[2])) n++; clear = Math.min(clear, n); }
      const from = a - face(a - 1), to = b + 1 + face(b + 1), rise = Math.min((to - from) / 2, 1 - CROWN + Math.max(0.1, clear * 0.55));
      best = { axis, from, to, first: a, spring: y + 1 - CROWN - rise, rise };
    }
    return best;
  }
  /** does an arch spring from the side s of a thin block */
  private springs(x: number, y: number, z: number, s: number): Span | null { const [dx, dz] = SIDES[s]; return this.over(x + dx, y, z + dz) && this.kind(x + dx, y, z + dz) === THIN ? this.span(x + dx, y, z + dz, s < 2 ? 0 : 1) : null; }
  /** how far it is down from the top of the cell before a wall to a floor, in cells (at most 4) */
  private fall(x: number, y: number, z: number): number { let n = 0; while (n < 4 && y - n >= 0 && !this.has(x, y - n, z)) n++; return n; }
  /** open water at the ground: a harbour's, or straight out from one to the slab's edge */
  sea(x: number, z: number): boolean {
    if (this.has(x, 0, z)) return false;
    if (this.reads.at(x, 0, z).harbour) return true;
    for (const [dx, dz] of SIDES) for (let d = 1; d <= 3; d++) { if (this.has(x + dx * d, 0, z + dz * d)) break; if (this.reads.at(x + dx * d, 0, z + dz * d).harbour) return true; }
    return false;
  }

  /** what one cell gives */
  private cell(x: number, y: number, z: number, B: Bounds, out: Part[]) {
    const k = this.kind(x, y, z);
    if (k === HOUSE) return;
    if (k === EMPTY) { this.air(x, y, z, B, out); return; }
    const up = this.kind(x, y + 1, z), covered = up === BROAD || up === ROCK;
    if (k === THIN) { this.thin(x, y, z, out); return; }
    if (this.rocky(x, y, z)) { if (!covered && up === EMPTY) this.wild(x, y + 1, z, out); return; }
    if (!covered) { if (this.kind(x, y - 1, z) === ROCK && !this.hall(x, y, z)) { out.push(['turf', x, y + 1, z, 0, SIDES.reduce((b, [dx, dz], s) => b | (this.has(x + dx, y + 1, z + dz) ? 1 << s : 0), 0), ...this.lanesBy(x, y + 1, z)]); if (up === EMPTY && !this.ways?.lanes.has(key(x, y + 1, z))) this.wild(x, y + 1, z, out); } else out.push(['floor', x, y, z]); this.edge(x, y, z, out); }
    // (broad stone: a hall's if it's over a room, else a terrace's or a quay's)
    const hall = this.hall(x, y, z);
    const a = this.span(x, y, z), bare = SIDES.map(([dx, dz]) => { const f = this.kind(x + dx, y, z + dz); return !(f === BROAD || f === ROCK || (f === THIN && this.width(x + dx, y, z + dz) === FULL)); });
    bare.forEach((b, s) => { if (b && !(a && s < 2 === (a.axis === 1))) out.push(['face', x, y, z, s, hall ? 1 : 0]); });
    if (a) out.push(['vault', x, y, z, a.axis, a.from, a.to, a.spring, a.rise, a.first === (a.axis ? z : x) ? 1 : 0, bare[a.axis ? 0 : 2] ? 1 : 0, bare[a.axis ? 1 : 3] ? 1 : 0, hall ? 1 : 0]);
    else if (this.over(x, y, z)) out.push(['soffit', x, y, z]);
  }
  /** is a block part of the rock as it's drawn: rock, and the broad stone over it where nobody walks and nothing's built up to
   * hold a path (there it's a terrace wall) */
  rocky(x: number, y: number, z: number): boolean {
    const k = this.kind(x, y, z); if (k === ROCK) return true;
    return k === BROAD && this.kind(x, y - 1, z) === ROCK && !this.ways?.busy(x, y + 1, z);
  }
  /** the rock of one cube of the world, and what's about it (earth.ts) */
  rock(id: string): Rock {
    const [x0, y0, z0] = id.split(',').map((v) => Number(v) * CH), crest: number[] = [], { ways } = this; let what = '';
    for (let x = x0 - 1; x <= x0 + CH; x++) for (let h = y0 - 1; h <= y0 + CH; h++) for (let z = z0 - 1; z <= z0 + CH; z++) {
      // (under the ground it's as it is at the foot)
      const y = Math.max(0, h), rock = this.rocky(x, y, z); let c = 0;
      if (rock) { c = 1; let t = y; while (this.rocky(x, t + 1, z)) t++; crest.push(t + 1); } else crest.push(0);
      if (!rock) {
        const k = this.kind(x, y, z), at = key(x, y, z);
        if (k !== EMPTY) c = k === HOUSE ? 3 : 2; else if (ways?.taken.has(at) && !ways.built.has(at) && !ways.built.has(key(x, y - 1, z))) c = 2; else if (ways && (ways.taken.has(at) || ways.lanes.has(at) || (y > 0 && ways.lanes.has(key(x, y - 1, z))))) c = 4; else if (y > 0 && this.has(x, y - 1, z) && !this.rocky(x, y - 1, z)) c = 5; else if (y === 0 && this.sea(x, z)) c = 6;
        if (!c && ways) for (let d = 2; d <= 4 && d <= y && !this.has(x, y - d + 1, z); d++) if (ways.lanes.has(key(x, y - d, z))) c = 7;
      }
      what += c;
    }
    return { x: x0, y: y0, z: z0, what, crest };
  }
  /** the lanes through a cell and the eight about it */
  private lanesBy(x: number, y: number, z: number): number[] { const o: number[] = []; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) o.push(this.ways?.lanes.get(key(x + a, y, z + c)) ?? 0); return o; }
  /** what's on open ground where nobody walks: a tree with room round it, and stones fallen from the rock beside it */
  private wild(x: number, y: number, z: number, out: Part[]) {
    // (a tree needs the cells at its sides clear, and leans away from whatever's at its corners; no two stand together)
    const luck = (a: number, c: number) => chance(a, y, c, 31), tall = (a: number, c: number) => { for (let b = 0; b <= 2; b++) if (this.has(a, y + b, c) || this.ways?.taken.has(key(a, y + b, c))) return true; return false; };
    if (y > 1 && luck(x, z) < 0.3 && !SIDES.some(([dx, dz]) => tall(x + dx, z + dz) || (luck(x + dx, z + dz) < luck(x, z) && this.rocky(x + dx, y - 1, z + dz)))) {
      let lx = 0, lz = 0; for (const a of [-1, 1]) for (const c of [-1, 1]) if (tall(x + a, z + c)) { lx -= a * 0.16; lz -= c * 0.16; }
      out.push(['tree', x + 0.4 + 0.2 * chance(x, z, 1) + lx, y - 0.03, z + 0.4 + 0.2 * chance(x, z, 2) + lz, 2 + 0.9 * chance(x, z, 3), 0]);
    }
    const wet = y === 0 && this.sea(x, z);
    SIDES.forEach(([dx, dz], s) => { if (!this.rocky(x + dx, y, z + dz)) return; for (let n = 0; n < 3; n++) { const c = chance(x, y, z, s, n, 61); if (c > 0.3) continue; const u = (chance(x, y, z, s, n, 62) - 0.5) * 0.9, o = 0.02 + 0.3 * chance(x, y, z, s, n, 63); out.push(['boulder', x + 0.5 + dx * (0.5 - o) + dz * u, y - (wet ? 0.16 : 0.01), z + 0.5 + dz * (0.5 - o) + dx * u, 0.07 + 0.16 * (c / 0.3) ** 2]); } });
  }
  /** a cell of a flight */
  private flight(c: Built, out: Part[]) {
    const { x, y, z, up, base } = c, { ways } = this, by = (s: number) => { const [dx, dz] = SIDES[s]; return this.has(x + dx, y, z + dz) ? 1 : 0; };
    if (up < 0) { out.push(['landing', x, y, z, base, ...SIDES.map(([dx, dz], s) => (c.on & (1 << s) ? 2 : by(s) ? 1 : 0))]); return; }
    // (at a side: something to lean on, or the floor it stands on, or a drop)
    const l = [3, 2, 0, 1][up], r = l ^ 1, side = (s: number) => by(s) || (base === y && ways!.stand(x + SIDES[s][0], y, z + SIDES[s][1]) ? 2 : 0);
    out.push(['steps', x, y, z, up, base, side(l), side(r), c.on ? 0 : 1]);
  }
  /** is broad stone the roof of a room: over nothing, or on walls; or beside some that is */
  hall(x: number, y: number, z: number): boolean {
    const under = (a: number, c: number) => this.kind(a, y, c) === BROAD && y > 0 && (!this.has(a, y - 1, c) || this.kind(a, y - 1, c) === THIN);
    if (under(x, z)) return true;
    for (const [dx, dz] of SIDES) if (under(x + dx, z + dz)) return true;
    return false;
  }
  /** what runs round the top of broad stone: a parapet over a drop, a kerb over a step, a balustrade round a hall's roof */
  private edge(x: number, y: number, z: number, out: Part[]) {
    const hall = this.kind(x, y, z) === BROAD && this.hall(x, y, z);
    SIDES.forEach(([dx, dz], s) => {
      if (this.has(x + dx, y, z + dz) || this.has(x, y + 1, z)) return;
      const gap = (a: number, c: number) => ((this.ways?.gaps.get(key(a, y + 1, c)) ?? 0) & (1 << s)) > 0;
      const fall = this.fall(x + dx, y, z + dz), sea = y - fall < 0 && fall === 1 && this.sea(x + dx, z + dz), ends = [1, -1].map((g) => { const a = x + Math.abs(dz) * g, c = z + Math.abs(dx) * g; return this.has(a, y, c) && !this.has(a + dx, y, c + dz) ? (gap(a, c) || this.rocky(a, y, c) ? 1 : 0) : this.has(a + dx, y, c + dz) ? 2 : 1; });
      if (gap(x, z)) { if (fall > 1) out.push(['posts', x, y + 1, z, s]); return; }
      out.push(['edge', x, y, z, s, hall ? 2 : fall > 1 ? 1 : sea ? 3 : 0, ends[0], ends[1]]);
    });
    if (hall) { const d = this.reads.tops.at(x, y, z)?.dome; if (d && Math.floor(d.x) === x && Math.floor(d.z) === z) out.push(['dome', d.x + 0.5, y + 1, d.z + 0.5, d.r]); return; }
  }
  private thin(x: number, y: number, z: number, out: Part[]) {
    const top = !this.has(x, y + 1, z), joins = SIDES.map(([dx, dz]) => this.has(x + dx, y, z + dz));
    if (!joins.some(Boolean)) {
      // (alone: a hut's or a tower's (made apart), or a column: drawn from its foot)
      if (this.has(x, y - 1, z) && this.kind(x, y - 1, z) === THIN && !this.beside(x, y - 1, z)) return;
      let t = y; while (this.kind(x, t + 1, z) === THIN && !this.beside(x, t + 1, z)) t++;
      if (!this.has(x, t + 1, z)) return;
      const springs = [0, 1, 2, 3].map((s) => this.springs(x, t + 1, z, s)?.spring ?? t + 1), low = Math.max(y + 0.4, Math.min(...springs)), heavy = this.has(x, t + 2, z) || t - y > 2;
      out.push(['pier', x, y, z, low, t + 1, heavy ? 0 : 1, this.kind(x, t + 1, z) === THIN ? this.width(x, t + 1, z) : HIGH]);
      return;
    }
    const w = this.width(x, y, z), over = this.over(x, y, z);
    if (over) {
      const a = this.span(x, y, z);
      if (a) { if (a.first === (a.axis ? z : x)) out.push(['arch', x, y, z, a.axis, a.from, a.to, a.spring, a.rise, w]); }
      else out.push(['corbel', x, y, z, w, ...joins.map((j, s) => (j ? (this.over(x + SIDES[s][0], y, z + SIDES[s][1]) ? 1 : 2) : 0))]);
      if (top) { const ax = a ? a.axis : joins[0] || joins[1] ? 0 : 1, me = ax ? z : x; if (!a || a.first === me) out.push([a && w === HIGH && !this.light(a, x, y, z) ? 'teeth' : 'coping', x, y, z, ax, w, a ? a.from : me, a ? a.to : me + 1]); }
      return;
    }
    if (w === FULL) { this.room(x, y, z, out); return; }
    /** each side: 0 nothing there, 1 wall goes on that way, 2 up to something broader, 3 an arch springs from there */
    const to = joins.map((j, s) => (!j ? 0 : this.springs(x, y, z, s) ? 3 : this.kind(x + SIDES[s][0], y, z + SIDES[s][1]) === THIN ? 1 : 2));
    // (teeth on a wall that stands all the way down; a plain coping on one that arches spring from)
    const teeth = w === HIGH && !this.standsOnPier(x, y, z) && !to.some((t, s) => t === 3 && this.light(this.springs(x, y, z, s)!, x + SIDES[s][0], y, z + SIDES[s][1]));
    out.push(['wall', x, y, z, w, ...to, top ? (w === LOW ? 1 : teeth ? 2 : 3) : 0]);
  }
  /** is an arch (over this cell, among others) one of an arcade's: does either end of it stand on a pier */
  private light(a: Span, x: number, y: number, z: number): boolean { let b = a.first; const at = (q: number): [number, number, number] => (a.axis ? [x, y, q] : [q, y, z]); while (this.over(...at(b))) b++; return this.standsOnPier(...at(a.first - 1)) || this.standsOnPier(...at(b)); }
  private standsOnPier(x: number, y: number, z: number) { return this.kind(x, y - 1, z) === THIN && !this.beside(x, y - 1, z); }
  /** the wall of a hall: on its outer side, one bay from foot to roof with a tall window; within, plain */
  private room(x: number, y: number, z: number, out: Part[]) {
    const [top] = this.head(x, y, z); let foot = y; while (this.kind(x, foot - 1, z) === THIN && !this.over(x, foot, z)) foot--;
    SIDES.forEach(([dx, dz], s) => {
      const f = this.kind(x + dx, y, z + dz); if (f !== EMPTY && f !== HOUSE && !(f === THIN && this.width(x + dx, y, z + dz) < FULL)) return;
      const clear = (b: number) => !this.has(x + dx, b, z + dz); let whole = true; for (let b = foot; b <= top; b++) whole &&= clear(b);
      let roofed = false; for (let b = y + 1; b <= top + 1 && !roofed; b++) roofed = this.has(x + dx, b, z + dz);
      if (!whole || roofed) { out.push(['face', x, y, z, s, roofed ? 2 : 1]); return; }
      if (y === foot) out.push(['bay', x, y, z, s, top - foot + 1, !this.has(x - dx, y, z - dz) && !this.has(x + 2 * dx, y, z + 2 * dz) ? 1 : 0]);
    });
  }
  private air(x: number, y: number, z: number, B: Bounds, out: Part[]) {
    const { ways } = this, f = ways?.built.get(key(x, y, z)); if (f) this.flight(f, out);
    if (y > 0) {
      if (ways?.taken.has(key(x, y, z)) || ways?.taken.has(key(x, y - 1, z))) return;
      // (washing, hung across a gap between two houses, over where people walk)
      for (const ax of [0, 1]) { const [dx, dz] = SIDES[ax * 2]; if (this.kind(x + dx, y, z + dz) === HOUSE && this.kind(x - dx, y, z - dz) === HOUSE && !this.has(x, y - 1, z) && this.reads.town.at(x + dx, y, z + dz) !== this.reads.town.at(x - dx, y, z - dz) && chance(x, y, z, 41) < 0.62) { out.push(['washing', x, y, z, ax]); return; } }
      return;
    }
    if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) return;
    const trod = ways?.lanes.get(key(x, 0, z)) ?? 0, filled = ways?.taken.has(key(x, 0, z));
    const r = this.reads.at(x, 0, z), near = (is: (a: number, c: number) => boolean) => SIDES.reduce((n, [dx, dz], s) => n | (is(x + dx, z + dz) ? 1 << s : 0), 0);
    if (this.sea(x, z)) {
      const inside = (a: number, c: number) => a >= B.x0 && a <= B.x1 && c >= B.z0 && c <= B.z1;
      out.push(['water', x, z, near((a, c) => inside(a, c) && !this.has(a, 0, c) && !this.sea(a, c)), near((a, c) => !inside(a, c))]);
      this.wild(x, 0, z, out);
      if (r.boat) { const side = SIDES.findIndex(([dx, dz]) => this.has(x + dx, 0, z + dz)); out.push(['boat', x, z, side, r.boat]); }
      return;
    }
    const wet = (a: number, c: number) => !this.has(a, 0, c) && this.reads.at(a, 0, c).pool && !this.sea(a, c), bedded = (a: number, c: number) => !this.has(a, 0, c) && this.reads.at(a, 0, c).bed;
    if (r.pool) out.push(['pool', x, z, near((a, c) => !wet(a, c))]);
    else if (r.bed && !trod && !filled) { out.push(['bed', x, z, near((a, c) => !bedded(a, c)), near((a, c) => this.has(a, 0, c))]); if (r.tree === 1) out.push(['tree', x + 0.5, 0.06, z + 0.5, 2.3 + 0.5 * chance(x, z), chance(x, z, 9) < 0.6 ? 1 : 2]); }
    else if (r.court >= 3 && !(r.bed && !trod)) out.push(['court', x, z]);
    else if (ways?.busy(x, 0, z)) out.push(['turf', x, 0, z, 0.008, 0, ...this.lanesBy(x, 0, z)]);
    else if (!filled) { this.wild(x, 0, z, out); if (ways?.any && chance(x, z, 51) < 0.1) out.push(['shrub', x + 0.2 + 0.6 * chance(x, z, 52), 0, z + 0.2 + 0.6 * chance(x, z, 53), 0.09 + 0.12 * chance(x, z, 54)]); }
    // (a gate between the ends of two garden walls)
    for (const ax of [0, 1]) { const [dx, dz] = SIDES[ax * 2]; if ([1, -1].every((g) => this.kind(x + dx * g, 0, z + dz * g) === THIN && this.width(x + dx * g, 0, z + dz * g) === LOW && !this.has(x + dx * g + dz, 0, z + dz * g + dx) && !this.has(x + dx * g - dz, 0, z + dz * g - dx))) out.push(['gate', x, z, ax]); }
  }

  /** the ground round what's built: its edges, and where it's water */
  slab(B: Bounds): Part[] {
    const wet: number[] = [];
    for (let x = B.x0; x <= B.x1; x++) for (let z = B.z0; z <= B.z1; z++) if (this.sea(x, z)) wet.push(x, z);
    return [['slab', B.x0, B.x1 + 1, B.z0, B.z1 + 1, ...wet]];
  }
  /** everything a cube of the world gives */
  plan(id: string, B: Bounds): Part[] {
    const [a, b, c] = id.split(',').map((v) => Number(v) * CH), out: Part[] = [];
    for (let y = Math.max(0, b); y < b + CH; y++) for (let x = a; x < a + CH; x++) for (let z = c; z < c + CH; z++) this.cell(x, y, z, B, out);
    return out;
  }
}
