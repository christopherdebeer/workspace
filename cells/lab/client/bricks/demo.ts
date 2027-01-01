/**
 * What's behind the menu before you've chosen a build: a lighthouse on its rock, with the keeper's cottage and a boat in.
 * It's described as what fills each cell (`Solid`), and then bricks are laid to fill it, by the rules you build by: so you
 * could build it, or anything else you can describe. Always the same.
 */
import { H, SIZES, World, type Brick } from './build';

/** so many cells each way; and where its corner is, so that it covers the base just as that's grown */
const SIZE = 32, CORNER = -4;
/** what a cell's filled with. What colour that is, is for each brick (`COLOUR`) */
const enum M { None, Sea, Foam, Rock, Sand, Grass, Path, White, Red, Stone, Dark, Glass, Lamp, Cream, Roof, Door, Plank, Board, Post, Hull, Sail, Pine, Needle, Leaf, Trunk, Flower, Cap }

class Solid {
  private cells = new Uint8Array(SIZE * SIZE * H);
  private i(x: number, y: number, z: number) { return (y * SIZE + z) * SIZE + x; }
  at(x: number, y: number, z: number): M { return x < 0 || z < 0 || y < 0 || x >= SIZE || z >= SIZE || y >= H ? M.None : this.cells[this.i(x, y, z)]; }
  put(x: number, y: number, z: number, m: M) { if (x >= 0 && z >= 0 && y >= 0 && x < SIZE && z < SIZE && y < H) this.cells[this.i(x, y, z)] = m; }
  box(x0: number, y0: number, z0: number, w: number, h: number, d: number, m: M) { for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) this.put(x, y, z, m); }
  /** a round slab, about a corner between cells (or a cell's middle) */
  disc(x: number, y: number, z: number, r: number, h: number, m: M, from = -1) { for (let b = Math.floor(z - r); b <= z + r; b++) for (let a = Math.floor(x - r); a <= x + r; a++) { const q = Math.hypot(a + 0.5 - x, b + 0.5 - z); if (q < r && q >= from) for (let k = 0; k < h; k++) this.put(a, y + k, b, m); } }
}

/** numbers that look like chance, the same each time */
const chance = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const near = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
/** how far out the shore is, by which way from the middle: no two bays alike */
const shore = (a: number) => 11.2 + 1.3 * Math.sin(a * 3 + 0.8) + 0.9 * Math.sin(a * 5 + 2.1) + 0.5 * Math.sin(a * 9);

/** the island: how high it stands at each cell, in plates (0: the sea) */
const beachy = (x: number, z: number) => near(3, 8, z - x - 0.25 * (x + z) + 9.5) * near(23, 15, x);
function island(): number[][] {
  const r = chance(77), bump = Array.from({ length: 81 }, r), rough = (x: number, z: number) => { const i = Math.floor(x / 4), j = Math.floor(z / 4), u = x / 4 - i, v = z / 4 - j, b = (p: number, q: number) => bump[q * 9 + p]; return (b(i, j) * (1 - u) + b(i + 1, j) * u) * (1 - v) + (b(i, j + 1) * (1 - u) + b(i + 1, j + 1) * u) * v; };
  return Array.from({ length: SIZE }, (_, x) => Array.from({ length: SIZE }, (_, z) => {
    const dx = x + 0.5 - 18, dz = z + 0.5 - 18, inland = shore(Math.atan2(dz, dx)) - Math.hypot(dx, dz); if (inland <= 0) return 0;
    // (it shelves to a beach on the side the jetty's on, and it's steep all round the rest)
    const beach = beachy(x, z), steep = Math.min(10, 3 + inland * 4.5 + rough(x, z) * 2.5), gentle = Math.min(8, 1 + inland * 0.95);
    const h = steep * (1 - beach) + gentle * beach; return Math.max(1, beach > 0.5 ? Math.round(h) : Math.round(h / 3) * 3 + (rough(z, x) > 0.62 ? 1 : 0));
  }));
}

function lighthouse(): Solid {
  const s = new Solid(), r = chance(5), high = island(), level = (x0: number, z0: number, w: number, d: number, h: number) => { for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) high[x][z] = h; };
  const T = { x: 21, z: 18, y: 13 }, C = { x: 11, z: 21, y: 8 };
  for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) { const q = Math.hypot(x + 0.5 - T.x, z + 0.5 - T.z); if (q < 5.6) high[x][z] = Math.max(high[x][z], q < 4.8 ? T.y : 11); }
  level(C.x - 1, C.z - 1, 8, 8, C.y); level(C.x - 1, C.z + 7, 5, 4, 6);
  // the sea, and what stands out of it
  s.box(0, 0, 0, SIZE, 1, SIZE, M.Sea);
  for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) {
    const h = high[x][z]; if (h) {
      // (grass where it's nearly level; bare rock where it drops away; sand down to the jetty)
      const drop = h - Math.min(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => high[x + a]?.[z + b] ?? 0)), sand = beachy(x, z) > 0.5; s.box(x, 0, z, 1, h, 1, sand && h < 7 ? M.Sand : M.Rock); if (h >= (sand ? 6 : 5) && drop < 4) s.put(x, h - 1, z, M.Grass); continue;
    }
    const by = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => high[x + a]?.[z + b]).length; if (by && Math.sin(x * 1.3 + z * 0.9) + Math.sin(z * 1.7 - x * 0.6) > -0.5) s.put(x, 1, z, M.Foam);
  }
  for (const [x, z, h, w] of [[13, 2, 5, 2], [15, 3, 3, 2], [27, 3, 4, 3], [29, 5, 2, 2], [2, 28, 3, 2]]) { s.disc(x + w / 2, 1, z + w / 2, w * 0.5 + 0.95, 1, M.Foam); s.box(x, 1, z, w, h - 2, w, M.Rock); s.box(x, h - 1, z, w - 1, 2, w - 1, M.Rock); }
  // the tower: bands, each a little narrower, with windows up the two sides you see
  s.disc(T.x, T.y, T.z, 4.7, 1, M.Stone); let y = T.y + 1;
  for (const [wide, m] of [[3.9, M.White], [3.9, M.Red], [3.0, M.White], [3.0, M.Red], [3.0, M.White]] as Array<[number, M]>) {
    const out = Math.ceil(wide), high = wide > 3.5 ? 9 : 8; s.disc(T.x, y, T.z, wide, high, m); if (m === M.White) { s.box(T.x - out, y + 3, T.z - 1, 1, 3, 1, M.Glass); s.box(T.x, y + 3, T.z - out, 1, 3, 1, M.Glass); } y += high;
  }
  // (the gallery, its rail, the lamp behind its bars, and a cap)
  s.disc(T.x, y++, T.z, 3.9, 2, M.Dark); for (let a = -4; a < 4; a++) for (let b = -4; b < 4; b++) { const q = Math.hypot(a + 0.5, b + 0.5); if (q < 3.9 && q > 3.7) s.box(T.x + a, y + 1, T.z + b, 1, 2, 1, M.Dark); }
  y++; s.box(T.x - 2, y, T.z - 2, 4, 6, 4, M.Lamp); for (const a of [-2, 1]) for (const b of [-2, 1]) s.box(T.x + a, y, T.z + b, 1, 6, 1, M.Dark);
  y += 6; for (const [wide, h] of [[3.0, 2], [2.2, 2], [0.8, 2]]) { s.disc(T.x, y, T.z, wide, h, M.Cap); y += h; } s.box(T.x - 1, y, T.z - 1, 1, 1, 1, M.Dark);
  // its door, and the cottage: walls, a roof in steps, a chimney
  s.box(T.x - 4, T.y + 1, T.z - 1, 1, 6, 2, M.Door);
  s.box(C.x, C.y, C.z, 6, 9, 6, M.Cream); s.box(C.x, C.y, C.z + 2, 1, 6, 2, M.Door); for (const a of [1, 4]) s.box(C.x + a, C.y + 3, C.z, 1, 3, 1, M.Glass); s.box(C.x, C.y + 3, C.z + 5, 1, 3, 1, M.Glass);
  for (let k = 0; k < 4; k++) s.box(C.x - 1, C.y + 9 + k * 2, C.z - 1 + k, 8, 2, 8 - k * 2, M.Roof); s.box(C.x + 4, C.y + 13, C.z + 3, 1, 7, 2, M.Stone);
  // a path: up from the jetty to the one door, and on to the other
  const way = (x0: number, z0: number, x1: number, z1: number) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * 2; for (let i = 0; i <= n; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const x = Math.round(x0 + ((x1 - x0) * i) / n) + a, z = Math.round(z0 + ((z1 - z0) * i) / n) + b, h = high[x]?.[z] ?? 0; if (h && s.at(x, h, z) === M.None) s.put(x, h - 1, z, M.Path); } };
  way(8, 14, 9, 22); way(9, 18, 16, 17);
  // the jetty, with a lamp at its end
  for (const x of [1, 4, 7]) for (const z of [13, 16]) s.box(x, 1, z, 1, 2, 1, M.Post); for (const z of [13, 16]) s.box(1, 3, z, 7, 1, 1, M.Post); for (let x = 1; x < 11; x++) s.box(x, 4, 13, 1, 1, 4, x % 2 ? M.Plank : M.Board); for (let z = 13; z < 17; z++) for (let q = 3; q > 0; q--) for (const x of [8, 9]) if (!s.at(x, q, z) || s.at(x, q, z) === M.Foam) s.put(x, q, z, M.Sand); s.box(1, 5, 16, 1, 7, 1, M.Post); s.box(1, 12, 16, 1, 2, 1, M.Lamp);
  // a boat, tied up by it
  const at = { x: 1, z: 8 }; s.box(at.x, 1, at.z + 1, 8, 1, 2, M.Hull); s.box(at.x, 2, at.z + 1, 8, 2, 2, M.Hull); s.box(at.x + 1, 2, at.z, 6, 2, 4, M.Hull); s.box(at.x + 1, 4, at.z, 6, 1, 4, M.White); s.box(at.x, 4, at.z + 1, 8, 1, 2, M.White); s.box(at.x + 2, 4, at.z + 1, 4, 1, 2, M.Plank);
  const m = at.x + 3; s.box(m, 5, at.z + 1, 1, 2, 1, M.Post); s.box(m - 2, 7, at.z + 1, 6, 1, 1, M.Board); s.box(m, 8, at.z + 1, 1, 25, 1, M.Post); [3, 3, 2, 2, 1, 1].forEach((long, k) => s.box(m + 1, 8 + k * 3, at.z + 1, long, 3, 1, M.Sail)); [2, 2, 1, 1].forEach((long, k) => s.box(m - long, 8 + k * 3, at.z + 1, long, 3, 1, M.Sail)); s.box(m + 1, 31, at.z + 1, 1, 1, 1, M.Red); s.box(m, 31, at.z + 1, 1, 1, 1, M.Red);
  // trees, where there's grass for them; and flowers
    // (a pine's a stack of skirts, less and less, each of two layers laid crosswise, or nothing would hold its edges)
  for (const [x, z, skirts] of [[17, 10, [2.6, 2.2, 1.6]], [25, 9, [2.6, 2.6, 2.2, 1.6]], [28, 16, [2.6, 2.2, 1.6]], [26, 25, [3, 2.6, 2.2, 1.6]], [20, 28, [2.6, 1.6]]] as Array<[number, number, number[]]>) { let q = Math.max(...[0, -1].flatMap((a) => [0, -1].map((b) => high[x + a][z + b]))); for (const a of [0, -1]) for (const b of [0, -1]) s.box(x + a, high[x + a][z + b], z + b, 1, q + 2 - high[x + a][z + b], 1, M.Trunk); q += 2; for (const w of skirts) { s.disc(x, q, z, w, 2, M.Pine); s.disc(x, q + 2, z, 0.8, 1, M.Needle); q += 3; } s.box(x - 1, q, z - 1, 1, 2, 1, M.Needle); }
  { const x = 12, z = 30, q = high[x][z]; s.box(x - 1, q, z - 1, 2, 7, 2, M.Trunk); [2.2, 3, 3, 2.2].forEach((w, k) => s.disc(x, q + 7 + k * 2, z, w, 2, M.Leaf)); }
  for (let n = 0; n < 260; n++) { const x = Math.floor(r() * SIZE), z = Math.floor(r() * SIZE), h = high[x][z]; if (h >= 4 && s.at(x, h - 1, z) === M.Grass && !s.at(x, h, z) && Math.hypot(x - C.x - 2, z - C.z - 2) < 9) s.put(x, h, z, M.Flower); }
  return s;
}

/** what colour a brick is, by what it's for: a few that go together, by chance; the sea by how deep it is there */
const SOME: Partial<Record<M, number[]>> = {
  [M.Foam]: [0], [M.Rock]: [2, 2, 39, 1, 2], [M.Sand]: [7, 7, 14], [M.Grass]: [10, 28, 28, 10, 9], [M.Path]: [7, 14, 15], [M.White]: [0], [M.Red]: [4], [M.Stone]: [1], [M.Dark]: [3], [M.Glass]: [13], [M.Lamp]: [24, 6], [M.Cream]: [14], [M.Roof]: [22, 22, 22, 8], [M.Door]: [31],
  [M.Plank]: [17], [M.Board]: [8], [M.Post]: [16], [M.Hull]: [12], [M.Sail]: [14, 0], [M.Pine]: [27, 27, 10], [M.Needle]: [27, 10], [M.Leaf]: [20, 38, 20], [M.Trunk]: [8], [M.Flower]: [20, 6, 0, 21, 4], [M.Cap]: [4, 18],
};

/** Bricks, to fill it: from the ground up, the big ones first, across the joints below. Each goes where something holds it:
 * on a stud, or, when that comes to be there, under something that reaches over it. */
export function lay(s: Solid, sea: (x: number, z: number, small: boolean, r: () => number) => number, seed: number): { bricks: Brick[]; missed: number[][] } {
  const w = new World(), r = chance(seed), turns = SIZES.flatMap(([a, b]) => (a === b ? [[a, b]] : [[a, b], [b, a]])), done = new Uint8Array(SIZE * SIZE * H), i = (x: number, y: number, z: number) => (y * SIZE + z) * SIZE + x;
  /** there's no brick under it, yet */
  const open = (x: number, y: number, z: number) => y > 0 && !w.at(x + CORNER, y - 1, z + CORNER);
  const one = (x: number, y: number, z: number, cross = false): boolean => {
    if (done[i(x, y, z)]) return true; const m = s.at(x, y, z), free = (a: number, b: number, c: number) => s.at(a, b, c) === m && !done[i(a, b, c)]; let best: Brick | null = null, top = -1;
    for (const h of free(x, y + 1, z) && free(x, y + 2, z) ? [3, 1] : [1]) for (const [a, b] of turns) if (!cross || (a !== b && a > b === (y % 2 === 0))) for (let p = x - a + 1; p <= x; p++) for (let q = z - b + 1; q <= z; q++) {
      let fits = true, over = 0, held = y === 0; const under = new Set<number>();
      for (let u = p; u < p + a && fits; u++) for (let v = q; v < q + b && fits; v++) { for (let t = y; t < y + h && fits; t++) fits = free(u, t, v); const below = y ? w.at(u + CORNER, y - 1, v + CORNER) : 0; if (below) under.add(below); if (below || w.at(u + CORNER, y + h, v + CORNER)) held = true; if (open(u, y, v)) over++; }
      if (!fits || !held) continue; const score = a * b * (h === 3 ? 2 : 1) + over * 2.5 + Math.min(3, under.size) * 1.5 + (a > b === ((h === 3 ? Math.floor(y / 3) : y) % 2 === 0) ? 1.5 : 0) + r() * 2; if (score > top) { top = score; best = { w: a, d: b, h, colour: 0, at: [p + CORNER, y, q + CORNER] }; }
    }
    if (!best) return false; const p = best.at[0] - CORNER, q = best.at[2] - CORNER, some = SOME[m]; best.colour = m === M.Sea ? sea(p + best.w / 2, q + best.d / 2, best.w * best.d < 5, r) : some![Math.floor(r() * some!.length)]; w.add(best);
    for (let t = y; t < y + best.h; t++) for (let u = 0; u < best.w; u++) for (let v = 0; v < best.d; v++) done[i(p + u, t, q + v)] = 1; return true;
  };
  let late: number[][] = [];
  for (let y = 0; y < H; y++) {
    const todo: number[][] = []; for (let a = 0; a < SIZE; a++) for (let b = 0; b < SIZE; b++) { const [x, z] = y % 2 ? [a, b] : [b, a]; if (s.at(x, y, z) && !done[i(x, y, z)]) todo.push([x, y, z]); }
    // (what has nothing under it goes first, so that what's beside it can hold it: laid across the way the last layer was, if
    // it can be. And what nothing held is tried again, now there's more above)
    todo.sort((a, b) => Number(open(b[0], y, b[2])) - Number(open(a[0], y, a[2]))); for (const [a, b, c] of todo) if (open(a, b, c)) one(a, b, c, true); for (let n = 0; n < 2; n++) late = [...(n ? [] : todo), ...late].filter(([a, b, c]) => !one(a, b, c));
  }
  return { bricks: w.list(), missed: late.map(([x, y, z]) => [x, y, z, s.at(x, y, z)]) };
}

/** The lighthouse, in bricks; and the cells no brick would go in (none, or there's something wrong with it). */
export function demo(seed = 20) {
  return lay(lighthouse(), (x, z, small, r) => { const out = Math.hypot(x - 18, z - 18) - shore(Math.atan2(z - 18, x - 18)) + (r() - 0.5) * 1.6; return out < 1.6 ? (r() < 0.5 ? 30 : 31) : out < 3.4 || (small && r() < 0.5) ? 11 : out < 8 || r() < 0.7 ? 12 : 13; }, seed);
}
