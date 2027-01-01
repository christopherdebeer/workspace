/**
 * A house, whatever its plan. Blocks' own reading says which blocks are one building, its colour and its doors
 * (../blocks/town.ts); here that's worked out as a house would be built, in two steps:
 *
 * - **the plan** (`planHouse`): the whole of it as a short list: each stretch of wall with its openings, each roof, each
 *   arcade. Nothing's drawn; it's plain data, so it's quick, it can be tested, and a house whose plan hasn't changed
 *   isn't made again.
 * - **the house** (`drawHouse`): that list, drawn with the kit.
 *
 * Walls are the sides of the mass that stand open. Roofs come of its tops: each level part of the top is covered by the
 * longest rectangles that fit in it, and each rectangle has its own pitched roof. Where two cross, whichever is higher is
 * what's seen, so an L has a valley at its corner and a T a cross-gable, and no plan has to be thought of beforehand.
 * Whatever is chosen (which window is shut, where a climber grows) is chosen by where it is, so adding a block leaves
 * the rest of the house alone.
 */
import { key, unkey } from '../blocks/world';
import { SIDES, type Look } from '../blocks/courts';
import { inSquare } from '../blocks/tops';
import type { Building } from '../blocks/town';
import { moving, at, dir, mul, add, sub, cross, norm, rng, hash, chance, quad, tri, box, rod, lamp, lathe, wall, windowIn, doorIn, balcony, balustrade, tiles, caps, column, arch, merlons, climber, clump, pot, finely, tint, upright, MAT, UP, TRIM, PAVE, WOOD, GREEN, BOUG, GERAN, type V3, type Frame, type Hole, type Col, type Dress } from './kit';

type Cell = [number, number, number];
export type Rect = { x0: number; x1: number; z0: number; z1: number };
/** a stretch of wall, one storey high: on its side s (0…3: +x −x +z −z), its plane p, from a0 to a1 along it, y0 to y1;
 * its openings (x along it, as a0 and a1); how high its foot is over the ground outside; its eave, if a roof comes down
 * to it; a balcony's ends; a climber's foot, and how much wall it has over it; where pots stand */
export type Wall = { s: number; p: number; a0: number; a1: number; y0: number; y1: number; holes: Hole[]; foot: number; eave: boolean; balcony: Array<[number, number]>; climber: [number, number] | null; pots: number[] };
/** a roof over a rectangle: its edges, the height of its eaves, and its kind: a ridge along x or z, a lean-to (falling
 * to side `to`), hipped, flat (a terrace), or battlements; what else there is that may hide some of it */
export type Roof = Rect & { y: number; kind: 'x' | 'z' | 'lean' | 'hip' | 'flat' | 'teeth'; to: number; over: number[]; chimney: [number, number] | null; rails: Array<[number, number, number, number]>; vine: boolean; others: number[]; walls: Array<[number, number]> };
/** an opening under the mass: a side of it, from a0 to a1, over a floor; or too high over one for columns (`deep` 0) */
export type Arcade = { s: number; p: number; a0: number; a1: number; y: number; deep: number };
export type HousePlan = { x: number; z: number; turn: number; seed: number; tower: boolean; pitch: number; walls: Wall[]; roofs: Roof[]; arcades: Arcade[]; soffits: Array<[number, number, number]> };

const WASH: Col[] = [[206, 172, 120], [200, 154, 130], [182, 124, 100], [158, 162, 178], [212, 190, 152], [202, 166, 142], [204, 174, 112], [190, 136, 112]], STONE: Col = [196, 180, 152];
const SHUT: Col[] = [[82, 104, 78], [94, 118, 94], [70, 92, 74], [108, 130, 118]], DOOR: Col[] = [[92, 58, 40], [58, 88, 68], [110, 66, 44], [50, 84, 88]], HUE: Col[] = [[164, 104, 78], [154, 95, 70], [172, 114, 86]];
/** how far walls stand in from the edge of the blocks; how far eaves and verges stand out over them */
const IN = 0.06, EAVE = 0.1, VERGE = 0.06;

/** the fewest, largest rectangles that cover these cells (they may overlap) */
export function cover(cells: Array<[number, number]>): Rect[] {
  const inside = new Set(cells.map(([x, z]) => `${x},${z}`)), is = (x: number, z: number) => inside.has(`${x},${z}`), all: Rect[] = [];
  for (const [x, z] of cells) {
    // (every rectangle with its first corner here that can't be any larger)
    let wide = Infinity;
    for (let d = 1; is(x, z + d - 1); d++) {
      let w = 0; while (w < wide && is(x + w, z + d - 1)) w++;
      wide = w;
      const r = { x0: x, x1: x + w, z0: z, z1: z + d }, grows = (a: number, c: number, u: number, v: number, n: number) => { for (let k = 0; k < n; k++) if (!is(a + u * k, c + v * k)) return false; return true; };
      if (!grows(x - 1, z, 0, 1, d) && !grows(x, z - 1, 1, 0, w) && !grows(x, z + d, 1, 0, w)) all.push(r);
    }
  }
  const left = new Set(inside), out: Rect[] = [];
  while (left.size) {
    let best = all[0], most = -1;
    for (const r of all) { let n = 0; for (let x = r.x0; x < r.x1; x++) for (let z = r.z0; z < r.z1; z++) if (left.has(`${x},${z}`)) n++; const v = n ? n + ((r.x1 - r.x0) * (r.z1 - r.z0)) / 1000 : 0; if (v > most) { most = v; best = r; } }
    for (let x = best.x0; x < best.x1; x++) for (let z = best.z0; z < best.z1; z++) left.delete(`${x},${z}`);
    out.push(best);
  }
  return out;
}

/** `stone`: it's a tower whatever its height (a lookout on a wall). `hid`: where a flight of steps stands, so a window there would
 * look out on nothing */
export function planHouse(has: Look, t: Building, stone = false, hid: Look = () => false): HousePlan {
  // (in the same order however it was built, so what's chosen in passing is chosen the same)
  const list = [...t.blocks].sort((a, b) => a - b).map(unkey) as Cell[], seed = t.seed;
  const lo = [0, 1, 2].map((i) => list.reduce((m, c) => Math.min(m, c[i]), Infinity)), hi = [0, 1, 2].map((i) => list.reduce((m, c) => Math.max(m, c[i] + 1), -Infinity));
  const tower = stone || hi[0] - lo[0] <= 2 && hi[2] - lo[2] <= 2 && hi[1] - lo[1] >= 4;
  /** blocks given up to a roof terrace: open air over the storey below, though you set one there */
  const open = new Set<number>();
  const mine = (x: number, y: number, z: number) => { const k = key(x, y, z); return t.blocks.has(k) && !open.has(k); }, solid = (x: number, y: number, z: number) => has(x, y, z) && !open.has(key(x, y, z));
  /** the level parts of its top: open sky over them (or only something thin, which the roof goes on round) */
  const regions = () => {
    const tops = new Map<number, { c: Cell; flat: boolean }>(), out: Array<{ y: number; flat: boolean; cells: Array<[number, number]> }> = [];
    for (const [x, y, z] of list) {
      if (!mine(x, y, z)) continue;
      const up = solid(x, y + 1, z), bare = !up || (!inSquare(solid, x, y + 1, z) && inSquare(mine, x, y, z));
      if (bare) tops.set(key(x, y, z), { c: [x, y, z], flat: tower || open.has(key(x, y + 1, z)) || t.steps.has(key(x, y + 1, z)) });
    }
    const seen = new Set<number>();
    for (const [k, { c, flat }] of tops) {
      if (seen.has(k)) continue;
      const r = { y: c[1], flat, cells: [[c[0], c[2]]] as Array<[number, number]> }; seen.add(k);
      for (let n = 0; n < r.cells.length; n++) for (const [dx, dz] of SIDES) { const a = r.cells[n][0] + dx, b = r.cells[n][1] + dz, q = key(a, c[1], b), o = tops.get(q); if (o && o.flat === flat && !seen.has(q)) { seen.add(q); r.cells.push([a, b]); } }
      out.push(r);
    }
    return out;
  };
  // (a big house three storeys high or more gives up an end of its top one to a terrace with a pergola)
  if (!tower) for (const r of regions()) for (const q of cover(r.cells)) {
    const w = q.x1 - q.x0, d = q.z1 - q.z0, alongX = w > d;
    if (r.flat || Math.max(w, d) < 3 || Math.min(w, d) < 2 || chance(seed, r.y, 3) > 0.75) continue;
    for (const end of chance(seed, 5) < 0.5 ? [0, 1] : [1, 0]) {
      const strip: Cell[] = [], at0 = alongX ? (end ? q.x1 - 1 : q.x0) : end ? q.z1 - 1 : q.z0;
      for (let k = alongX ? q.z0 : q.x0; k < (alongX ? q.z1 : q.x1); k++) strip.push(alongX ? [at0, r.y, k] : [k, r.y, at0]);
      // (it must be the free end of the mass, with two storeys under it)
      const inStrip = (a: number, c: number) => strip.some((s) => s[0] === a && s[2] === c), step = end ? -1 : 1;
      if (!strip.every(([x, y, z]) => mine(x, y - 1, z) && mine(x, y - 2, z) && !has(x, y + 1, z) && !t.doors.has(key(x, y, z)) && SIDES.every(([dx, dz]) => inStrip(x + dx, z + dz) || (alongX ? dx === step : dz === step) || !has(x + dx, y, z + dz)))) continue;
      for (const [x, y, z] of strip) open.add(key(x, y, z));
      break;
    }
  }

  // ─── the roofs ───
  const roofs: Roof[] = [], topOf = new Map<number, { y: number; flat: boolean; out: Set<number> }>();
  for (const r of regions()) {
    const drop = r.flat ? 0 : 0.05 + 0.13 * chance(seed, r.y, 11), y = r.y + 1 - drop, rects = cover(r.cells), made: Roof[] = [], higher = (x: number, z: number) => mine(x, r.y + 1, z);
    const info = { y, flat: r.flat, out: new Set<number>() };
    for (const [x, z] of r.cells) if (!topOf.has(key(x, r.y, z))) topOf.set(key(x, r.y, z), { ...info, out: new Set() });
    for (const q of rects) {
      const w = q.x1 - q.x0, d = q.z1 - q.z0, edge = (s: number): Array<[number, number]> => (s < 2 ? Array.from({ length: d }, (_, k) => [s ? q.x0 - 1 : q.x1, q.z0 + k] as [number, number]) : Array.from({ length: w }, (_, k) => [q.x0 + k, s === 3 ? q.z0 - 1 : q.z1] as [number, number]));
      const against = [0, 1, 2, 3].map((s) => { const e = edge(s); return e.filter(([x, z]) => higher(x, z)).length * 2 > e.length; });
      let kind: Roof['kind'] = w > d ? 'x' : d > w ? 'z' : chance(seed, q.x0, q.z0, 2) < 0.5 ? 'x' : 'z', to = 0;
      const wallSide = (Math.min(w, d) === 1 ? [0, 1, 2, 3] : []).filter((s) => against[s] && (w === d || (s < 2 ? d > w : w > d)));
      if (r.flat) kind = tower && (chance(seed, 9) < 0.4 || list.some(([x, yy, z]) => SIDES.some(([dx, dz]) => has(x + dx, yy, z + dz) && !t.blocks.has(key(x + dx, yy, z + dz))))) ? 'teeth' : tower ? 'hip' : 'flat';
      else if (wallSide.length) { kind = 'lean'; to = wallSide[0] ^ 1; }
      else if ((w === 1 && d === 1) || (rects.length === 1 && !against.some(Boolean) && w * d > 2 && chance(seed, 4) < 0.22)) kind = 'hip';
      const e = against.map((a) => (a ? IN : -IN)), roof: Roof = { x0: q.x0 - e[1], x1: q.x1 + e[0], z0: q.z0 - e[3], z1: q.z1 + e[2], y, kind, to, over: against.map((a) => (a ? 0 : 1)), chimney: null, rails: [], vine: false, others: [], walls: [] };
      if (kind === 'flat') {
        // (a rail wherever it ends over a drop)
        for (const s of [0, 1, 2, 3]) { let from = NaN; const cells = [...edge(s), null]; for (const c of cells) { const a = c ? c[s < 2 ? 1 : 0] : NaN, free = c && !solid(c[0], r.y + 1, c[1]) && !(mine(c[0], r.y, c[1]) && !solid(c[0], r.y + 1, c[1])); if (free && Number.isNaN(from)) from = a; if (!free && !Number.isNaN(from)) { const end = c ? a : cells.length - 1 + (s < 2 ? q.z0 : q.x0); roof.rails.push([s, s === 0 ? roof.x1 : s === 1 ? roof.x0 : s === 2 ? roof.z1 : roof.z0, from, end]); from = NaN; } } }
        roof.vine = w * d >= 2 && chance(seed, q.x0, q.z0, r.y) < 0.8 && against.some(Boolean);
      } else if (kind !== 'teeth') {
        if (w * d >= 4 && !tower && chance(seed, q.x0, r.y, 6) < 0.75) roof.chimney = [q.x0 + 0.4 + (w - 0.8) * chance(seed, q.x0, 7), q.z0 + 0.4 + (d - 0.8) * chance(seed, q.z0, 8)];
        // (which ways it falls: there the walls under it have eaves)
        const falls = kind === 'x' ? [2, 3] : kind === 'z' ? [0, 1] : kind === 'lean' ? [to] : [0, 1, 2, 3];
        for (let x = q.x0; x < q.x1; x++) for (let z = q.z0; z < q.z1; z++) { const o = topOf.get(key(x, r.y, z)); for (const s of falls) if (s === 0 ? x === q.x1 - 1 : s === 1 ? x === q.x0 : s === 2 ? z === q.z1 - 1 : z === q.z0) o?.out.add(s); }
      }
      made.push(roof);
    }
    // (what may hide some of each: the other roofs over the same part, and its higher walls)
    const walls: Array<[number, number]> = []; for (const [x, z] of r.cells) for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) if (higher(x + a, z + c) && !walls.some((v) => v[0] === x + a && v[1] === z + c)) walls.push([x + a, z + c]);
    for (const m of made) { m.others = made.filter((o) => o !== m).map((o) => roofs.length + made.indexOf(o)); m.walls = walls; }
    roofs.push(...made);
  }

  // ─── the walls: the sides that stand open, in stretches ───
  const faces = new Map<string, number[]>(), arcades: Arcade[] = [], soffits: Array<[number, number, number]> = [];
  for (const [x, y, z] of list) {
    if (!mine(x, y, z)) continue;
    if (y > 0 && !solid(x, y - 1, z)) soffits.push([x, y, z]);
    SIDES.forEach(([dx, dz], s) => { if (!solid(x + dx, y, z + dz)) { const id = [s, s === 0 ? x + 1 : s === 1 ? x : s === 2 ? z + 1 : z, y].join(), l = faces.get(id); if (l) l.push(s < 2 ? z : x); else faces.set(id, [s < 2 ? z : x]); } });
  }
  const walls: Wall[] = [];
  for (const [id, along] of faces) {
    const [s, p, y] = id.split(',').map(Number), [dx, dz] = SIDES[s], inward = s & 1 ? 0 : -1;
    /** the block behind the wall at a, and the cell before it */
    const cell = (a: number): Cell => (s < 2 ? [p + inward, y, a] : [a, y, p + inward]), front = (a: number, far = 1, up = 0): Cell => { const c = cell(a); return [c[0] + dx * far, y + up, c[2] + dz * far]; };
    /** what's over it: more wall, or which roof comes down on it */
    const over = (a: number) => { const c = cell(a); if (solid(c[0], y + 1, c[2])) return 'wall'; const r = topOf.get(key(...c)); return r ? `${r.y}${r.flat ? 'f' : r.out.has(s) ? 'e' : 'g'}` : 'wall'; };
    const under = (a: number) => { const c = cell(a); return y === 0 || solid(c[0], y - 1, c[2]); };
    const footed = (a: number, up = 0) => { const f = front(a, 1, up - 1); return y + up === 0 || (solid(...f) && !solid(f[0], f[1] + 1, f[2])); };
    along.sort((a, b) => a - b);
    for (let i = 0; i < along.length;) {
      const from = along[i], kind = over(from), stands = under(from); let j = i;
      while (j + 1 < along.length && along[j + 1] === along[j] + 1 && over(along[j + 1]) === kind && under(along[j + 1]) === stands) j++;
      const to = along[j] + 1, n = to - from; i = j + 1;
      // (its ends: in from the corner, or on into the corner, as the wall it meets there stands)
      const end = (a: number, out: number) => { const c = cell(a), f = front(a); return mine(...f) ? IN : mine(...c) ? 0 : out ? -IN : 0; };
      const a0 = from - end(from - 1, 1), a1 = to + end(to, 1), top = topOf.get(key(...cell(from))), y1 = kind === 'wall' || !top ? y + 1 : top.y, eave = kind.endsWith('e');
      const w: Wall = { s, p: p + (inward ? -IN : IN), a0, a1, y0: y, y1, holes: [], foot: footed(from) ? 0 : 1, eave, balcony: [], climber: null, pots: [] };
      walls.push(w);
      if (!stands) { // (nothing under it: an opening, or a side held out over a drop)
        let deep = 1; const c = cell(from); while (deep <= 4 && y - deep > 0 && !solid(c[0], y - deep - 1, c[2])) deep++;
        if (!solid(...front(from, 1, -1))) arcades.push({ s, p: w.p, a0, a1, y, deep: deep > 3 ? 0 : deep });
      }
      // ─── its openings ───
      const cols = Math.max(1, Math.round((a1 - a0) / 0.78)), doors: number[] = [], grand: number[] = [];
      for (let a = from; a < to; a++) if ((t.doors.get(key(...cell(a))) ?? 0) & (1 << s)) doors.push(a + 0.5 + 0.06 * (chance(a, y, p, s) - 0.5));
      const room = (a: number) => (solid(...front(a, 2)) ? 1 : 2), put = (x: number, q: Omit<Hole, 'x'>) => w.holes.push({ x: x - q.w / 2, ...q });
      for (const x of doors) put(x, { y: y + 0.05, w: 0.26, h: 0.74, arch: chance(x, p, s, y) < 0.7, kind: 'door' });
      // (a way out onto its own terrace)
      const out = !doors.length && footed(from) && n <= 2 && open.has(key(...front(from)));
      for (let k = 0; k < cols; k++) {
        const x = a0 + ((a1 - a0) * (k + 0.5)) / cols + (chance(k, from, p, s) - 0.5) * 0.05, a = Math.max(from, Math.min(to - 1, Math.floor(x))), luck = chance(x, p, s, 1), foot = footed(a), low = y1 < y + 1;
        if (doors.some((d) => Math.abs(d - x) < 0.4) || hid(...front(a))) continue;
        if (tower) { if (k === cols >> 1 && (!foot || doors.length === 0) && luck < 0.7 && (y - lo[1]) % 2) put(a0 + (a1 - a0) / 2, { y: y + 0.3, w: 0.15, h: 0.42, arch: true, kind: 'small' }); continue; }
        if (out) { if (k === 0) put(x, { y: y + 0.03, w: 0.3, h: 0.7, kind: 'tall' }); continue; }
        const quiet = room(a) < 2 || (!doors.length && n < 3 && chance(seed, s, p) < 0.5);
        if (quiet && luck < 0.4) continue;
        if (foot) { if (luck > 0.25) put(x, { y: y + 0.34, w: 0.22, h: 0.34, kind: 'small' }); continue; }
        if (!quiet && footed(a, -1) && y - 1 >= lo[1] && y1 - y > 0.8) { put(x, { y: y + 0.03, w: 0.3, h: 0.68, kind: 'tall' }); grand.push(x); continue; }
        const small = quiet && luck < 0.7;
        put(x, { y: y + (small ? 0.34 : low ? 0.24 : 0.26), w: small ? 0.22 : 0.28, h: small ? 0.34 : low ? 0.42 : 0.46, kind: small ? 'small' : 'window' });
      }
      if (grand.length) {
        const l = (v: number) => Math.max(a0 + 0.03, Math.min(a1 - 0.03, v));
        if (grand.length > 2 || chance(seed, p, s, y) < 0.6) w.balcony.push([l(grand[0] - 0.24), l(grand[grand.length - 1] + 0.24)]); else for (const g of grand) w.balcony.push([l(g - 0.21), l(g + 0.21)]);
      }
      // ─── at its foot ───
      if (footed(from) && stands && !tower) {
        const clear = (x: number) => x > a0 + 0.07 && x < a1 - 0.07 && doors.every((d) => Math.abs(d - x) > 0.3) && footed(Math.floor(x)) && !hid(...front(Math.floor(x))), c = chance(seed, s, p, 21) < 0.5 ? a0 + 0.1 : a1 - 0.1;
        if (room(from) > 1 && chance(seed, s, p, y, 20) < 0.42 && clear(c)) { const b = cell(Math.floor(c)); let up = 1; while (mine(b[0], y + up, b[2])) up++; w.climber = [c, up]; }
        for (let q = a0 + 0.12; q < a1; q += 0.16 + 0.34 * chance(q, p, s)) if (chance(q, p, 4, s) < 0.42 && clear(q)) w.pots.push(Math.round(q * 100) / 100);
      }
    }
  }
  // (a house on its own stands a hair askew, as built by eye; one that's joined to anything is square to it)
  const joined = list.some(([x, y, z]) => SIDES.some(([dx, dz]) => has(x + dx, y, z + dz) && !t.blocks.has(key(x + dx, y, z + dz)))), half = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2;
  return { x: (lo[0] + hi[0]) / 2, z: (lo[2] + hi[2]) / 2, turn: joined ? 0 : (chance(seed, 1) - 0.5) * 2 * Math.min(0.05, 0.1 / half), seed, tower, pitch: Math.tan(((17 + 5 * chance(seed, 2)) * Math.PI) / 180) * (tower ? 2 : 1), walls, roofs, arcades, soffits };
}

// ─── drawn ───
/** how high a roof is over its eaves at a place, or under nothing at all */
function rise(r: Roof, pitch: number, x: number, z: number): number {
  const e = 0.12, a = [r.x1 - x, x - r.x0, r.z1 - z, z - r.z0];
  if (a.some((v) => v < -e)) return -9;
  if (r.kind === 'x') return Math.min(a[2], a[3]) * pitch;
  if (r.kind === 'z') return Math.min(a[0], a[1]) * pitch;
  if (r.kind === 'lean') return a[r.to] * pitch * 0.8;
  if (r.kind === 'hip') return Math.min(...a) * pitch;
  return 0;
}
export function drawHouse(h: HousePlan) {
  const B: Frame = { o: [h.x, 0, h.z], r: [Math.cos(h.turn), 0, Math.sin(h.turn)], u: UP, n: [-Math.sin(h.turn), 0, Math.cos(h.turn)] };
  const P = (x: number, y: number, z: number): V3 => at(B, x - h.x, y, z - h.z), D = (x: number, z: number): V3 => dir(B, x, 0, z), OUT = SIDES.map(([x, z]) => D(x, z));
  const R0 = rng(h.seed), wash = tint(h.tower ? STONE : WASH[hash(h.seed, 77) % WASH.length], 0.05, R0), skin = h.tower ? MAT.rubble : MAT.plaster, dress: Dress = { shutter: SHUT[hash(h.seed, 78) % SHUT.length], door: DOOR[hash(h.seed, 79) % DOOR.length], lit: 0.17, shut: 0.16 }, hue = HUE[hash(h.seed, 80) % HUE.length];
  /** the frame of a side: along it from its left as you face it, up, and out */
  const face = (s: number, p: number, a0: number, a1: number, y: number): Frame => ({ o: s === 0 ? P(p, y, a1) : s === 1 ? P(p, y, a0) : s === 2 ? P(a0, y, p) : P(a1, y, p), r: cross(UP, OUT[s]), u: UP, n: OUT[s] });
  /** and how far along it a place is */
  const on = (s: number, a0: number, a1: number, a: number) => (s === 0 || s === 3 ? a1 - a : a - a0);
  for (const w of h.walls) {
    const F = face(w.s, w.p, w.a0, w.a1, 0), L = w.a1 - w.a0, R = rng(hash(w.s, w.p, w.a0, w.y0)), x = (a: number) => on(w.s, w.a0, w.a1, a);
    const holes = w.holes.map((o) => ({ ...o, x: w.s === 0 || w.s === 3 ? x(o.x + o.w) : x(o.x) }));
    wall(F, 0, L, w.y0 - (w.foot ? 0 : 0.03), w.y1, holes, wash, skin, w.foot);
    for (const o of holes) if (o.kind === 'door') doorIn(F, o, R, dress); else if (h.tower) { quad(F, [o.x, o.y, -0.055], [o.x + o.w, o.y, -0.055], [o.x + o.w, o.y + o.h, -0.055], [o.x, o.y + o.h, -0.055], [0, 0, 1], [30, 30, 30], MAT.glass, 250); arch(F, o.x + o.w / 2, o.y + o.h - o.w / 2, o.w / 2, o.w / 2 + 0.04, 0, Math.PI, 0.012, 0, TRIM, 8); } else windowIn(F, o, R, dress);
    for (const [a, b] of w.balcony) { const u = x(a), v = x(b); balcony(F, Math.min(u, v), Math.max(u, v), w.y0 + 0.03, R); }
    if (!w.foot && !h.tower) box(F, 0, L, w.y0, w.y0 + 0.09, 0, 0.014, [178, 164, 142], MAT.rubble, 20, 8 | 32);
    if (w.eave) {
      box(F, -0.02, L + 0.02, w.y1 - 0.07, w.y1, 0, 0.035, TRIM, MAT.trim, 255, 4 | 32); box(F, -0.01, L + 0.01, w.y1 - 0.1, w.y1 - 0.07, 0, 0.018, TRIM, MAT.trim, 255, 4 | 32);
      if (chance(w.s, w.p, w.a0) < 0.6) { const C: Col = [122, 92, 72]; rod(at(F, 0.06, w.y0 + 0.02, 0.022), at(F, 0.06, w.y1 - 0.04, 0.022), 0.013, 0.013, C, MAT.iron, 6); rod(at(F, 0.06, w.y1 - 0.04, 0.022), at(F, 0.06, w.y1, 0.09), 0.013, 0.013, C, MAT.iron, 6); }
    }
    const G: Frame = { ...F, o: at(F, 0, w.y0, 0) };
    if (w.climber !== null) climber(G, x(w.climber[0]), Math.min(w.climber[1] * 0.72, 1.3 + 0.9 * R()), R, R() < 0.8 ? BOUG : GREEN);
    for (const q of w.pots) pot(at(G, x(q), 0, 0.1 + R() * 0.04), 0.08 + R() * 0.05, R, R() < 0.35 ? GERAN : GREEN);
  }
  // ─── under it ───
  for (const [x, y, z] of h.soffits) { const o = upright(0, 0, 0); void o; const q = [P(x, y, z), P(x + 1, y, z), P(x + 1, y, z + 1), P(x, y, z + 1)], I: Frame = { o: [0, 0, 0], r: [1, 0, 0], u: UP, n: [0, 0, 1] }; quad(I, q[0], q[1], q[2], q[3], [0, -1, 0], [196, 176, 146], MAT.trim); for (const k of [0.2, 0.5, 0.8]) { const a = P(x, y - 0.03, z + k), b = P(x + 1, y - 0.03, z + k); rod(a, b, 0.032, 0.032, WOOD, MAT.paint, 4); } }
  for (const q of h.arcades) {
    const L = q.a1 - q.a0, F = face(q.s, q.p, q.a0, q.a1, q.y);
    if (!q.deep) { const n = Math.max(1, Math.round(L / 0.5)); for (let k = 0; k <= n; k++) { const x = 0.08 + ((L - 0.16) * k) / n; for (const [d, y] of [[0.0, 0.1], [0.1, 0.2]]) box(F, x - 0.04, x + 0.04, -y, 0, -0.34 + d, 0, TRIM, MAT.trim); } continue; }
    // (arches on columns, each about a block wide; one alone, if it's narrow)
    const n = Math.max(1, Math.round(L / (L > 2.4 ? 1 : 2))), w = L / n, r = Math.min(w / 2 - 0.09, q.deep * 0.45), t = 0.16, top = r + 0.12;
    for (const z of [0, -t]) { const G: Frame = { ...F, o: at(F, 0, 0, z) }; for (let k = 0; k < n; k++) { const c = w * (k + 0.5), K = 12; let px = c - w / 2, py = -top; const p = (i: number): [number, number] => { const a = Math.PI * (1 - i / K); return [c + Math.cos(a) * r, -top + Math.sin(a) * r]; }; quad(G, [px, py, 0], [c - r, py, 0], [c - r, 0, 0], [px, 0, 0], [0, 0, z ? -1 : 1], wash, skin); quad(G, [c + r, py, 0], [c + w / 2, py, 0], [c + w / 2, 0, 0], [c + r, 0, 0], [0, 0, z ? -1 : 1], wash, skin); for (let i = 0; i < K; i++) { const a = p(i), b = p(i + 1); quad(G, [...a, 0], [...b, 0], [b[0], 0, 0], [a[0], 0, 0], [0, 0, z ? -1 : 1], wash, skin); if (!z) quad(G, [...a, -t], [...b, -t], [...b, 0], [...a, 0], [-(a[0] + b[0] - 2 * c) / 2 / r, -((a[1] + b[1]) / 2 + top) / r, 0], TRIM, MAT.trim); } if (!z) arch(G, c, -top, r, r + 0.06, 0, Math.PI, 0.014, 0, TRIM, 12); void px; void py; } }
    for (let k = 0; k <= n; k++) { const x = Math.max(0.09, Math.min(L - 0.09, w * k)), y = q.deep - top; if (y > 0.3) column(at(F, x, -q.deep, -t / 2), y, 0.062); }
  }
  // ─── roofs ───
  for (const r of h.roofs) drawRoof(r);
  function drawRoof(r: Roof) {
    const R = rng(hash(r.x0, r.z0, r.y, h.seed)), w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    if (r.kind === 'flat') { terrace(r, R); return; }
    if (r.kind === 'teeth') {
      const T: Frame = { o: P(r.x0, r.y, r.z0), r: B.r, u: UP, n: B.n }, o = 0.09; quad(T, [0, 0.02, 0], [w, 0.02, 0], [w, 0.02, d], [0, 0.02, d], [0, 1, 0], PAVE, MAT.paving);
      for (const s of [0, 1, 2, 3]) { const L = s < 2 ? d : w, F = face(s, s === 0 ? r.x1 : s === 1 ? r.x0 : s === 2 ? r.z1 : r.z0, s < 2 ? r.z0 : r.x0, s < 2 ? r.z1 : r.x1, r.y); for (let k = 0; k * 0.24 < L; k++) box(F, 0.04 + k * 0.24, 0.13 + k * 0.24, -0.2, -0.06, 0, o, STONE, MAT.rubble, 255, 4 | 32); box(F, -o, L + o, -0.07, 0.04, -0.04, o, STONE, MAT.rubble); merlons(F, -o, L + o, 0.04, o - 0.13, o, STONE); }
      return;
    }
    /** is a place on this roof to be seen: nothing higher over it, no wall round it */
    const seen = (p: V3) => { const q = sub(p, B.o), x = h.x + q[0] * B.r[0] + q[2] * B.r[2], z = h.z + q[0] * B.n[0] + q[2] * B.n[2], mineY = rise(r, h.pitch, x, z); return !r.others.some((i) => rise(h.roofs[i], h.pitch, x, z) > mineY + 0.03) && !r.walls.some(([a, c]) => x > a + 0.12 && x < a + 0.88 && z > c + 0.12 && z < c + 0.88); };
    /** one slope, falling to side s: its ridge `half` in from that side; `cut`: drawn in at the top, for a hip */
    const slope = (s: number, half: number, pitch: number, hip: boolean) => {
      const out = OUT[s], al = cross(UP, out), c = 1 / Math.hypot(1, pitch), u = add(mul(out, -c), [0, c * pitch, 0]), n = add(mul(out, c * pitch), [0, c, 0]), over = r.over[s] * EAVE, side = s < 2 ? [2, 3] : [0, 1], end = (q: number) => (hip ? over : r.over[q] * VERGE);
      // (which end is the left one, along `al`)
      const left = s === 0 || s === 3 ? side[0] : side[1], right = left === side[0] ? side[1] : side[0], L = s < 2 ? d : w, full = L + end(left) + end(right), len = (half + over) / c;
      const edge: V3 = s === 0 ? P(r.x1 - half, 0, cz) : s === 1 ? P(r.x0 + half, 0, cz) : s === 2 ? P(cx, 0, r.z1 - half) : P(cx, 0, r.z0 + half), o = add(add(edge, [0, r.y + half * pitch + 0.03, 0]), mul(al, -(L / 2 + end(left)))), G: Frame = { o, r: al, u, n };
      const wide = half + over, mid = Math.min(wide, full / 2);
      tiles(G, full, len, R, hue, (x, down) => (!hip || (x > wide - down * c - 0.01 && full - x > wide - down * c - 0.01)) && seen(at(G, x, -down, 0)), hip ? mid : 0);
      if (!hip) for (const [e, q] of [[0.01, left], [full - 0.01, right]]) if (r.over[q]) caps(at(G, e, -len, 0.018), at(G, e, 0, 0.018), R, 0.03, seen);
      if (hip) for (const e of [0, full]) caps(at(G, e, -len, 0.022), at(G, e ? full - mid : mid, -len + mid / c, 0.022), R, 0.034, seen);
      if (r.over[s]) { const C: Col = [122, 92, 72]; rod(at(G, 0, -len - 0.012, -0.02), at(G, full, -len - 0.012, -0.02), 0.02, 0.02, C, MAT.iron, 6); }
      return { o, al, full };
    };
    const gable = (s: number, half: number, pitch: number) => { const L = s < 2 ? d : w, F = face(s, s === 0 ? r.x1 : s === 1 ? r.x0 : s === 2 ? r.z1 : r.z0, s < 2 ? r.z0 : r.x0, s < 2 ? r.z1 : r.x1, r.y); tri(F, [0, 0, 0], [L, 0, 0], [L / 2, half * pitch, 0], [0, 0, 1], wash, skin); if (half > 0.8 && !h.tower) { lathe(add(at(F, L / 2, half * pitch * 0.5, 0), [0, 0, 0]), [[0.001, 0]], TRIM, MAT.trim, 4); arch(F, L / 2, half * pitch * 0.46, 0, 0.055, 0, Math.PI * 2, 0.006, 0, TRIM, 12); arch(F, L / 2, half * pitch * 0.46, 0, 0.038, 0, Math.PI * 2, 0.008, 0, [40, 44, 44], 12); } };
    if (r.kind === 'x' || r.kind === 'z') {
      const falls = r.kind === 'x' ? [2, 3] : [0, 1], half = (r.kind === 'x' ? d : w) / 2; let ridge = null as null | { o: V3; al: V3; full: number };
      for (const s of falls) ridge = slope(s, half, h.pitch, false);
      for (const s of r.kind === 'x' ? [0, 1] : [2, 3]) gable(s, half, h.pitch);
      if (ridge) caps(add(ridge.o, [0, 0.022, 0]), add(add(ridge.o, [0, 0.022, 0]), mul(ridge.al, ridge.full)), R, 0.042, seen);
    } else if (r.kind === 'lean') {
      const deep = r.to < 2 ? w : d, pitch = h.pitch * 0.8, e = slope(r.to, deep, pitch, false); void e;
      // (its ends, each a wedge of wall)
      for (const s of r.to < 2 ? [2, 3] : [0, 1]) { const L = s < 2 ? d : w, F = face(s, s === 0 ? r.x1 : s === 1 ? r.x0 : s === 2 ? r.z1 : r.z0, s < 2 ? r.z0 : r.x0, s < 2 ? r.z1 : r.x1, r.y), low = on(s, 0, L, r.to === 0 || r.to === 2 ? L : 0), high = L - low; tri(F, [low, 0, 0], [high, 0, 0], [high, deep * pitch, 0], [0, 0, 1], wash, skin); }
    } else {
      const half = Math.min(w, d) / 2; for (const s of [0, 1, 2, 3]) slope(s, half, h.pitch, true);
      const e = Math.max(w, d) / 2 - half, top = r.y + half * h.pitch + 0.05, a = w > d ? P(cx - e, top, cz) : P(cx, top, cz - e), b = w > d ? P(cx + e, top, cz) : P(cx, top, cz + e);
      if (e > 0.05) caps(a, b, R, 0.042); else { lathe(add(a, [0, -0.03, 0]), [[0.05, 0], [0.05, 0.04], [0.022, 0.06], [0.04, 0.1], [0.03, 0.14], [0.006, 0.2]], POT, MAT.tile, 9); if (h.tower) rod(add(a, [0, 0.16, 0]), add(a, [0, 0.42, 0]), 0.006, 0.004, [60, 56, 52], MAT.iron, 5); }
    }
    if (r.chimney) {
      const [x, z] = r.chimney, y = rise(r, h.pitch, x, z), C: Frame = { o: P(x, r.y + Math.max(0, y - 0.12), z), r: B.r, u: UP, n: B.n }, t = 0.42;
      box(C, -0.06, 0.06, 0, t, -0.06, 0.06, wash.map((v) => v * 0.95), MAT.plaster, 255, 8); box(C, -0.08, 0.08, t, t + 0.025, -0.08, 0.08, TRIM, MAT.trim);
      if (!h.tower && chance(h.seed, x, z, 9) < 0.6) moving('chimney', at(C, 0, t + 0.15, 0), UP);
      for (const a of [-0.05, 0.05]) for (const c of [-0.05, 0.05]) box(C, a - 0.014, a + 0.014, t + 0.025, t + 0.1, c - 0.014, c + 0.014, TRIM, MAT.trim, 255, 12);
      for (const s of [-1, 1]) box({ o: at(C, 0, t + 0.17, 0), r: [0, 0, s], u: norm([-s, 0.55, 0]), n: norm([s * 0.55, 1, 0]) }, -0.1, 0.1, -0.125, 0, 0, 0.016, hue, MAT.tile);
    }
  }
  /** a terrace on the roof: paved, a balustrade where it ends, pots, and a vine over poles against the wall */
  function terrace(r: Roof, R: () => number) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, T: Frame = { o: P(r.x0, r.y, r.z0), r: B.r, u: UP, n: B.n };
    quad(T, [0, 0.01, 0], [w, 0.01, 0], [w, 0.01, d], [0, 0.01, d], [0, 1, 0], [196, 168, 138], MAT.paving);
    for (const [s, p, a0, a1] of r.rails) {
      const b0 = Math.max(a0, s < 2 ? r.z0 : r.x0) + 0.03, b1 = Math.min(a1, s < 2 ? r.z1 : r.x1) - 0.03, F = face(s, p, b0, b1, r.y), L = b1 - b0;
      box(F, -0.06, L + 0.06, -0.05, 0.02, -0.02, 0.04, TRIM, MAT.trim); const n = Math.max(1, Math.round(L / 1.1)); for (let k = 0; k < n; k++) balustrade(F, (L * k) / n, (L * (k + 1)) / n, 0.02, -0.02, wash);
      for (let q = 0.2; q < L - 0.1; q += 0.25 + R() * 0.3) if (R() < 0.55) pot(at(F, q, 0.01, -0.16 - R() * 0.08), 0.09 + R() * 0.04, R, R() < 0.4 ? GERAN : GREEN);
    }
    if (!r.vine) return;
    const a0 = 0.14, a1 = w - 0.14, c0 = 0.14, c1 = d - 0.14, y = 0.68;
    for (const a of [a0, a1]) for (const c of [c0, c1]) rod(at(T, a, 0, c), at(T, a, y, c), 0.014, 0.012, WOOD, MAT.paint, 5);
    for (const a of [a0, a1]) rod(at(T, a, y, c0 - 0.06), at(T, a, y, c1 + 0.06), 0.012, 0.012, WOOD, MAT.paint, 5);
    for (let c = c0; c <= c1 + 0.01; c += (c1 - c0) / Math.max(2, Math.round((c1 - c0) / 0.13))) rod(at(T, a0 - 0.07, y + 0.015, c), at(T, a1 + 0.07, y + 0.015, c), 0.009, 0.009, WOOD, MAT.paint, 4);
    const n = Math.round(w * d * 7); for (let k = 0; k < n; k++) clump(at(T, a0 + R() * (a1 - a0), y + 0.03 + R() * 0.03, c0 + R() * (c1 - c0)), 0.14, 44, 0.032, GREEN, R, 0.4);
  }
  void finely; void lamp;
}
const POT: Col = [186, 110, 76];
