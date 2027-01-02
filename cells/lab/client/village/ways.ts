/**
 * The ways: how you'd get about the place on foot. Nobody builds these. They come of the blocks, as the windows do.
 *
 * - **A place** is all the floor at one height that you can walk over without a step: the ground, a quay, a terrace.
 * - **A flight** leads from one place down to another: steps, a cell for each cell of height, and a landing wherever it
 *   turns. It stands on the lower floor, on stonework of its own, in cells that are empty, and never where a door opens.
 *   Of all the flights there could be from a place down to each of those below it, the easiest is found (`down`).
 * - **Which are built**: the fewest that join every place, the easiest first, and then not those that lead nowhere (to a
 *   place with no door on it and hardly room to stand). None's built that would cut its own floor in two.
 * - **A lane** is the way from a door to the edge of the ground, by the flights. Lanes run together where they can.
 *
 * All of it comes from the blocks alone, so the same build always has the same ways.
 */
import { key, unkey } from '../blocks/world';
import { SIDES } from '../blocks/courts';
import type { Building } from '../blocks/town';
import { chance } from './kit';
import { BROAD, ROCK, HOUSE, type Bounds, type Site } from './site';

/** a cell of a flight: steps that climb to its side `up` from `y` to y + 1 (or, `up` < 0, a landing at `y`), on stonework
 * from the floor at `base`; `on`: which of a landing's sides lead on (bits), or whether steps have more steps under them */
export type Built = { x: number; y: number; z: number; up: number; base: number; on: number };
/** a flight, from the top: the cell it's reached from, by which of its sides; its cells; and the cell it comes down to */
export type Flight = { cost: number; from: number; side: number; cells: Built[]; to: number; into: number; a: number; b: number };
type State = { x: number; z: number; y: number; h: number; cost: number; up: State | null; cell: Built | null; n: number; turns: number; src: number; side: number };

/** how many cells of a flight, and how many landings, at most; and how much floor is worth a way to it, with no door on it */
const LONG = 14, TURNS = 4, ROOM = 9;

/** a heap of things by cost */
class Heap<T extends { cost: number }> {
  private a: T[] = [];
  get size() { return this.a.length; }
  push(v: T) { const a = this.a; let i = a.length; a.push(v); while (i) { const p = (i - 1) >> 1; if (a[p].cost <= v.cost) break; a[i] = a[p]; i = p; } a[i] = v; }
  pop(): T { const a = this.a, top = a[0], v = a.pop()!; if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].cost < a[c].cost) c++; if (a[c].cost >= v.cost) break; a[i] = a[c]; i = c; } a[i] = v; } return top; }
}

/** where people go: the cells they walk over; the places by an edge to stop and look from (a cell, to which side, and is it over
 * water); and the flights, each from the cell it leaves down to the one it reaches, by its own (the side steps climb to, or -1) */
export type Walk = { cells: Array<[number, number, number]>; looks: Array<[number, number, number, number, number]>; flights: Array<{ from: [number, number, number]; to: [number, number, number]; cells: Array<[number, number, number, number]> }> };

export class Ways {
  /** the flights' cells, by the cell walked through (the lower one, of steps) */
  readonly built = new Map<number, Built>();
  /** every cell a flight fills or has to leave clear */
  readonly taken = new Set<number>();
  /** the cells lanes run through: to which sides (bits 0..3), which of those by the middle of it (5..8), and whether a door opens on it (16) */
  readonly lanes = new Map<number, number>();
  /** the sides of a floor's edge that a flight leaves by, by the cell over the floor */
  readonly gaps = new Map<number, number>();
  /** doors with no way to them but through their own house; and how many there are in all */
  readonly shut: number[] = []; doors = 0;
  readonly flights: Flight[] = [];
  /** is there anything built at all */
  any = false;

  /** which place a standing cell is in (the number of its first cell), or none */
  private place = new Map<number, number>();
  private cellsOf = new Map<number, number[]>();
  /** the cells doors open on: to which sides the doors are */
  private steps = new Map<number, number>();
  /** columns no flight may stand in, at the heights between */
  private barred = new Map<string, number[]>();

  /** what's in each cell about the place, looked up once: 1 a block, 2 part of a house, 4 somewhere to stand */
  private map: Uint8Array; private high = 1; private wide: number; private deep: number;
  constructor(private site: Site, private B: Bounds, houses: Iterable<Building>, private world: Iterable<number>) {
    for (const k of world) { this.high = Math.max(this.high, unkey(k)[1] + 3); this.any = true; }
    this.wide = B.x1 - B.x0 + 5; this.deep = B.z1 - B.z0 + 5; this.map = new Uint8Array(this.wide * this.deep * this.high);
    for (const k of world) { const [x, y, z] = unkey(k), i = this.spot(x, y, z); if (i >= 0) this.map[i] = site.kind(x, y, z) === HOUSE ? 3 : 1; }
    for (const t of houses) for (const [k, s] of t.steps) { const [x, y, z] = unkey(k); if (this.stand(x, y, z)) this.steps.set(k, (this.steps.get(k) ?? 0) | swap(s)); }
    for (const k of this.steps.keys()) { const [x, y, z] = unkey(k), c = `${x},${z}`; (this.barred.get(c) ?? this.barred.set(c, []).get(c)!).push(y); }
    this.doors = this.steps.size;
    this.survey(); this.join(); this.tread();
  }

  /** can you stand here: on the ground (not in water, nor off its edge), or on broad stone that isn't a roof */
  stand(x: number, y: number, z: number): boolean {
    const { site: s, B } = this; if (y < 0 || s.has(x, y, z)) return false;
    if (y === 0) return x >= B.x0 && x <= B.x1 && z >= B.z0 && z <= B.z1 && !s.sea(x, z) && !s.reads.at(x, 0, z).pool;
    const k = s.kind(x, y - 1, z); return (k === BROAD || k === ROCK) && !(k === BROAD && s.hall(x, y - 1, z));
  }
  /** a cell's number in the map, or -1 off it */
  private spot(x: number, y: number, z: number): number { const a = x - this.B.x0 + 2, c = z - this.B.z0 + 2; return a < 0 || c < 0 || y < 0 || a >= this.wide || c >= this.deep || y >= this.high ? -1 : (a * this.deep + c) * this.high + y; }
  private is(x: number, y: number, z: number, what: number): boolean { const i = this.spot(x, y, z); return i >= 0 && (this.map[i] & what) > 0; }
  /** the places there are */
  private survey() {
    const all: number[] = [], { B } = this;
    for (let x = B.x0; x <= B.x1; x++) for (let z = B.z0; z <= B.z1; z++) if (this.stand(x, 0, z)) all.push(key(x, 0, z));
    for (const k of this.world) { const [x, y, z] = unkey(k); if (this.stand(x, y + 1, z)) all.push(key(x, y + 1, z)); }
    const free = new Set(all); all.sort((a, b) => a - b);
    for (const k of all) { const i = this.spot(...unkey(k)); if (i >= 0) this.map[i] |= 4; }
    for (const k0 of all) {
      if (this.place.has(k0)) continue;
      const list = [k0]; this.place.set(k0, k0);
      for (let n = 0; n < list.length; n++) { const [x, y, z] = unkey(list[n]); for (const [dx, dz] of SIDES) { const k = key(x + dx, y, z + dz); if (free.has(k) && !this.place.has(k)) { this.place.set(k, k0); list.push(k); } } }
      this.cellsOf.set(k0, list);
    }
  }
  /** the floor under an empty cell, if stonework may stand on it up to there: how high it is, or -1 */
  private footing(x: number, y: number, z: number): number {
    let b = y; while (b > 0 && !this.is(x, b - 1, z, 1)) b--;
    return this.is(x, b, z, 4) ? b : -1;
  }
  /** the easiest flight from a place down to each place it can reach */
  private down(from: number): Map<number, Flight> {
    const { site: s } = this, out = new Map<number, Flight>(), heap = new Heap<State>(), best = new Map<number, number>();
    const y0 = unkey(from)[1];
    for (const k of this.cellsOf.get(from)!) {
      const [x, , z] = unkey(k); if (this.taken.has(k)) continue;
      SIDES.forEach(([dx, dz], h) => { if (!this.is(x + dx, y0, z + dz, 5) && !this.is(x + dx, y0 - 1, z + dz, 1)) heap.push({ x: x + dx, z: z + dz, y: y0, h, cost: 0.4 * chance(x, y0, z, h), up: null, cell: null, n: 0, turns: 0, src: k, side: h }); });
    }
    while (heap.size) {
      const a = heap.pop(), { x, z, y, h } = a, i = this.spot(x, y, z), id = i * 8 + h * 2 + (a.cell && a.cell.up < 0 ? 1 : 0); if (i < 0) continue; if ((best.get(id) ?? Infinity) <= a.cost) continue; best.set(id, a.cost);
      if (this.map[i] & 4) {
        const here = key(x, y, z), at = this.place.get(here)!;
        // (down: a place to step off onto)
        if (at !== from && a.cell && a.cell.up >= 0 && !this.taken.has(here) && !out.has(at)) { const cells: Built[] = []; for (let q: State | null = a; q?.cell; q = q.up) cells.push(q.cell); out.set(at, { cost: a.cost, from: a.src, side: a.side, cells: cells.reverse(), to: here, into: h, a: from, b: at }); }
        continue;
      }
      if (a.n >= LONG || this.map[i] & 1 || a.cost > 40) continue;
      const base = this.footing(x, y, z); if (base < 0 || base === y) continue;
      // (not through itself, another, or where a door opens)
      let crossed = false; for (let q: State | null = a; q?.cell && !crossed; q = q.up) crossed = q.cell.x === x && q.cell.z === z;
      for (let b = base; b <= y && !crossed; b++) crossed = this.taken.has(key(x, b, z));
      if (crossed || this.barred.get(`${x},${z}`)?.some((b) => b >= base && b <= y)) continue;
      // (along a house's front it's in the way of its windows; between two it's an alley; it's best with something behind it)
      let homes = 0, backs = 0; for (const [dx, dz] of SIDES) { if (this.is(x + dx, y, z + dz, 2)) homes++; if (this.is(x + dx, y - 1, z + dz, 1)) backs++; }
      const open = (d: number) => this.is(x + SIDES[d][0], base, z + SIDES[d][1], 4), narrow = !(open(0) || open(1)) !== !(open(2) || open(3)), bed = base === 0 && s.reads.at(x, 0, z).bed;
      const dear = 1 + 0.5 * chance(x, y, z, 77) + (homes === 1 ? 0.8 : 0) + (backs ? 0 : 0.9) + (narrow && homes < 2 ? 0.8 : 0) + (bed ? 1.5 : 0);
      heap.push({ x: x + SIDES[h][0], z: z + SIDES[h][1], y: y - 1, h, cost: a.cost + dear + 0.3 * (y - 1 - base), up: a, cell: { x, y: y - 1, z, up: h ^ 1, base, on: 0 }, n: a.n + 1, turns: a.turns, src: a.src, side: a.side });
      if (a.turns < TURNS) for (const t of h < 2 ? [2, 3] : [0, 1]) heap.push({ x: x + SIDES[t][0], z: z + SIDES[t][1], y, h: t, cost: a.cost + dear + 0.5 + 0.3 * (y - base), up: a, cell: { x, y, z, up: -1, base, on: 0 }, n: a.n + 1, turns: a.turns + 1, src: a.src, side: a.side });
    }
    return out;
  }
  /** would the floors a flight stands on still hold together: every door, and every end of a flight, on each of them */
  private holds(f: Flight, ends: Map<number, number[]>): boolean {
    const gone = new Map<number, Set<number>>();
    for (const c of f.cells) { const k = key(c.x, c.base, c.z), p = this.place.get(k); if (p !== undefined) (gone.get(p) ?? gone.set(p, new Set()).get(p)!).add(k); }
    for (const [p, lost] of gone) {
      const want = new Set(ends.get(p) ?? []); if (p === f.b) want.add(f.to); if (p === f.a) want.add(f.from);
      for (const k of want) if (lost.has(k)) return false;
      if (want.size < 2) continue;
      const [first] = want, seen = new Set([first]), list = [first]; want.delete(first);
      for (let n = 0; n < list.length && want.size; n++) { const [x, y, z] = unkey(list[n]); for (const [dx, dz] of SIDES) { const k = key(x + dx, y, z + dz); if (this.place.get(k) === p && !lost.has(k) && !this.taken.has(k) && !seen.has(k)) { seen.add(k); list.push(k); want.delete(k); } } }
      if (want.size) return false;
    }
    return true;
  }
  /** the flights to build */
  private join() {
    const all = new Heap<Flight & { tries: number }>(), group = new Map<number, number>(), find = (p: number): number => { let g = p; while (group.has(g)) g = group.get(g)!; return g; };
    const ends = new Map<number, number[]>(), put = (p: number, k: number) => (ends.get(p) ?? ends.set(p, []).get(p)!).push(k);
    for (const k of this.steps.keys()) put(this.place.get(k)!, k);
    for (const p of this.cellsOf.keys()) if (unkey(p)[1] > 0) for (const f of this.down(p).values()) all.push({ ...f, tries: 0 });
    const on = (f: Flight, d: (k: number) => void) => { for (const c of f.cells) for (let b = c.base; b <= c.y + 1; b++) d(key(c.x, b, c.z)); };
    let got: Flight[] = [];
    while (all.size) {
      const f = all.pop(); if (find(f.a) === find(f.b)) continue;
      let clash = this.taken.has(f.from) || this.taken.has(f.to); on(f, (k) => { clash ||= this.taken.has(k); });
      if (clash || !this.holds(f, ends)) {
        // (something's in its way now, or it's in the way: the next easiest, without the cells that were the trouble)
        if (f.tries > 5) continue;
        const bars: Array<[string, number]> = []; if (!clash) for (const c of f.cells) { const id = `${c.x},${c.z}`; (this.barred.get(id) ?? this.barred.set(id, []).get(id)!).push(c.base); bars.push([id, c.base]); }
        const g = this.down(f.a).get(f.b); for (const [id] of bars) this.barred.get(id)!.pop();
        if (g) all.push({ ...g, cost: Math.max(g.cost, f.cost), tries: f.tries + 1 }); continue;
      }
      on(f, (k) => this.taken.add(k)); got.push(f); group.set(find(f.a), find(f.b)); put(f.a, f.from); put(f.b, f.to);
    }
    // (not those that lead nowhere)
    const worth = (p: number) => unkey(p)[1] === 0 || this.cellsOf.get(p)!.length >= ROOM || this.cellsOf.get(p)!.some((k) => this.steps.has(k));
    for (let again = true; again;) { again = false; for (const f of got) for (const p of [f.a, f.b]) if (!worth(p) && got.filter((g) => g.a === p || g.b === p).length === 1) { got = got.filter((g) => g !== f); again = true; break; } }
    this.taken.clear();
    const to = (a: { x: number; z: number }, b: { x: number; z: number }) => 1 << SIDES.findIndex(([dx, dz]) => b.x - a.x === dx && b.z - a.z === dz), spot = (k: number) => { const [x, , z] = unkey(k); return { x, z }; };
    for (const f of got) f.cells = f.cells.map((c, i) => ({ ...c, on: c.up < 0 ? to(c, f.cells[i - 1] ?? spot(f.from)) | to(c, f.cells[i + 1] ?? spot(f.to)) : i < f.cells.length - 1 ? 1 : 0 }));
    for (const f of got) { this.flights.push(f); on(f, (k) => this.taken.add(k)); for (const c of f.cells) this.built.set(key(c.x, c.y, c.z), c); this.gaps.set(f.from, (this.gaps.get(f.from) ?? 0) | (1 << f.side)); }
  }
  /** the lanes: from every door to where the ground's left */
  private tread() {
    if (!this.steps.size) return;
    const { B } = this; let mx = 0, mz = 0; for (const k of this.steps.keys()) { const [x, , z] = unkey(k); mx += x; mz += z; } mx /= this.steps.size; mz /= this.steps.size;
    // (left by the middle of whichever edge is nearest to most)
    const cx = Math.round((B.x0 + B.x1) / 2), cz = Math.round((B.z0 + B.z1) / 2); let out = NaN, near = Infinity;
    SIDES.forEach(([dx, dz]) => { for (let q = 0; q < 99; q = q <= 0 ? 1 - q : -q) { const x = dx ? (dx > 0 ? B.x1 : B.x0) : cx + q, z = dz ? (dz > 0 ? B.z1 : B.z0) : cz + q; if (Math.abs(q) > Math.max(B.x1 - B.x0, B.z1 - B.z0)) break; const k = key(x, 0, z); if (!this.place.has(k) || this.taken.has(k)) continue; const d = Math.abs(x - mx) + Math.abs(z - mz); if (d < near) { near = d; out = k; } break; } });
    if (Number.isNaN(out)) return;
    const by = new Map<number, { k: number; f: Flight | null }>(), links = new Map<number, Array<[number, Flight]>>(), link = (a: number, b: number, f: Flight) => (links.get(a) ?? links.set(a, []).get(a)!).push([b, f]);
    for (const f of this.flights) { link(f.from, f.to, f); link(f.to, f.from, f); }
    const heap = new Heap<{ cost: number; k: number; by: number; f: Flight | null }>(); heap.push({ cost: 0, k: out, by: out, f: null });
    while (heap.size) {
      const a = heap.pop(); if (by.has(a.k)) continue; by.set(a.k, { k: a.by, f: a.f }); const [x, y, z] = unkey(a.k);
      for (const [dx, dz] of SIDES) { const k = key(x + dx, y, z + dz); if (!this.place.has(k) || this.taken.has(k) || by.has(k)) continue; let hug = 0; for (const [ex, ez] of SIDES) if (!this.place.has(key(x + dx + ex, y, z + dz + ez))) hug = 0.35; heap.push({ cost: a.cost + 1 + hug + 0.5 * chance(x + dx, y, z + dz, 5) + (y === 0 && this.site.reads.at(x + dx, 0, z + dz).bed ? 3 : 0), k, by: a.k, f: null }); }
      for (const [k, f] of links.get(a.k) ?? []) if (!by.has(k)) heap.push({ cost: a.cost + 2 * f.cells.length, k, by: a.k, f });
    }
    const mark = (k: number, bits: number) => this.lanes.set(k, (this.lanes.get(k) ?? 0) | bits);
    const [ox, , oz] = unkey(out); SIDES.forEach(([dx, dz], s) => { const x = ox + dx, z = oz + dz; if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) mark(out, 1 << s); });
    for (const [k0, sides] of this.steps) {
      if (!by.has(k0)) { this.shut.push(k0); continue; }
      mark(k0, sides | 16 | (sides << 5));
      for (let k = k0; k !== out;) {
        const { k: n, f } = by.get(k)!, a = unkey(k), b = unkey(n);
        if (f) { mark(f.from, 33 << f.side); mark(f.to, 33 << (f.into ^ 1)); } else SIDES.forEach(([dx, dz], s) => { if (b[0] - a[0] === dx && b[2] - a[2] === dz) { mark(k, 1 << s); mark(n, 1 << (s ^ 1)); } });
        k = n;
      }
    }
    this.shut.sort((a, b) => a - b);
  }
  /** where people go: along the lanes, and to an edge beside one with something to see */
  walk(): Walk {
    const cells = new Map<number, [number, number, number]>(), looks: Walk['looks'] = [], { B, site } = this; for (const k of this.lanes.keys()) if (!this.taken.has(k)) cells.set(k, unkey(k));
    for (const [x, y, z] of [...cells.values()]) for (const [a, c] of [[0, 0], ...SIDES]) {
      const p = x + a, q = z + c, k = key(p, y, q); if (!this.place.has(k) || this.taken.has(k) || ((a || c) && this.lanes.has(k)) || (y === 0 && (site.reads.at(p, 0, q).bed || site.reads.at(p, 0, q).court >= 3))) continue;
      SIDES.forEach(([dx, dz], s) => {
        const u = p + dx, v = q + dz; if (u < B.x0 || u > B.x1 || v < B.z0 || v > B.z1 || this.is(u, y, v, 1) || this.place.has(key(u, y, v)) || this.taken.has(key(u, y, v)) || ((this.gaps.get(k) ?? 0) & (1 << s)) || (this.steps.get(k) ?? 0)) return;
        let low = y; while (low > 0 && !this.is(u, low - 1, v, 1)) low--; const sea = low === 0 && site.sea(u, v); if (!sea && (y < 1 || this.is(u, low, v, 2))) return;
        cells.set(k, [p, y, q]); looks.push([p, y, q, s, sea ? 1 : 0]);
      });
    }
    return { cells: [...cells.values()], looks, flights: this.flights.map((f) => ({ from: unkey(f.from), to: unkey(f.to), cells: f.cells.map((c) => [c.x, c.y, c.z, c.up]) })) };
  }
  /** is there a lane in a cell, or in any of the eight about it */
  busy(x: number, y: number, z: number): boolean { for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) if (this.lanes.has(key(x + a, y, z + c))) return true; return false; }
}
/** a door's side, seen from the cell it opens on */
const swap = (s: number) => ((s & 5) << 1) | ((s & 10) >> 1);
