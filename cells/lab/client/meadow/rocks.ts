/**
 * Rocks in the meadow: boulders and the stones about them, half sunk in the ground, the plants growing round them.
 *
 * - Where: on a grid of 2 m cells, each seeded by where it is (so a rock is the same however it comes into view, and
 *   one across a tile's edge is whole). Most in the clearings, where the soil is thin; some in the grassland and the
 *   wildflowers; few in the damp hollows.
 * - What: a boulder is a lumpy ellipsoid cut by a few planes (its faces, their edges rounded), 30 to 90 cm across, sunk
 *   between a quarter and a half of its height; a few stones lie about it, broken from it. Stones on their own are 6 to
 *   30 cm. Each has its own lichen and moss: more moss where it is damp.
 * - The plants keep off it: a plant whose root is under a rock is not grown (meadow.ts), and none of the others moves.
 * - On a boulder's top, here and there, a cushion of mossy saxifrage: its surface is worked out here as on the GPU
 *   (shaders.ts rockR), so a cushion sits on the stone.
 */
import { hash, seeded } from '../kit/rng';
import { ecology } from './meadow';
import { hash11 } from './weather';

/** floats per rock instance: (x, y, z of its middle, turn), (half-axes a, b, c, seed), (lichen, moss, tint, height) */
export const ROCK = 12;
export const CELL = 2;
export interface Rock { x: number; y: number; a: number; b: number; c: number; sink: number; rot: number; seed: number; lichen: number; moss: number; tint: number }

// (the GPU's rock shape, shaders.ts ROCK_VS rockR, in single precision)
const f32 = Math.fround, fr = (x: number) => x - Math.floor(x);
function hash13(x: number, y: number, z: number) {
  x = f32(fr(f32(x * .1031))); y = f32(fr(f32(y * .1031))); z = f32(fr(f32(z * .1031)));
  const d = f32(f32(x * f32(z + 31.32)) + f32(y * f32(y + 31.32)) + f32(z * f32(x + 31.32)));
  x = f32(x + d); y = f32(y + d); z = f32(z + d);
  return fr(f32(f32(x + y) * z));
}
function vnoise3(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz), L = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = (a: number, b: number, c: number) => hash13(i + a, j + b, k + c);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), ux), L(h(0, 1, 0), h(1, 1, 0), ux), uy), L(L(h(0, 0, 1), h(1, 0, 1), ux), L(h(0, 1, 1), h(1, 1, 1), ux), uy), uz);
}
const smin = (a: number, b: number, k: number) => { const h = Math.min(1, Math.max(0, .5 + .5 * (b - a) / k)); return b + (a - b) * h - k * h * (1 - h); };
/** the rock's radius toward unit direction d (its own frame, before it is stretched to its half-axes) */
export function rockR(dx: number, dy: number, dz: number, s: number) {
  const ox = s * 17.3, oy = s * 31.7, oz = s * 7.1;
  let r = 1 + (vnoise3(dx * 1.5 + ox, dy * 1.5 + oy, dz * 1.5 + oz) - .5) * .5 + (vnoise3(dx * 3.7 + ox * 1.3, dy * 3.7 + oy * 1.3, dz * 3.7 + oz * 1.3) - .5) * .16
    + (vnoise3(dx * 9 + ox, dy * 9 + oy, dz * 9 + oz) - .5) * .04;
  for (let i = 0; i < 9; i++) {
    let nx = hash11(s * 13.1 + i * 1.7) - .5, ny = hash11(s * 7.7 + i * 3.1) - .5, nz = hash11(s * 5.3 + i * 2.3) - .3;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const c = dx * nx + dy * ny + dz * nz;
    if (c > .05) r = smin(r, (.66 + .22 * hash11(s * 3.9 + i * 5.7)) / c, .035);
  }
  return r;
}
/** the height of the rock's top over ground point (x, y), or null if it is not over the rock */
export function topAt(k: Rock, x: number, y: number): number | null {
  const cs = Math.cos(k.rot), sn = Math.sin(k.rot), dx = x - k.x, dy = y - k.y;
  const ux = (dx * cs + dy * sn) / k.a, uy = (-dx * sn + dy * cs) / k.b, z0 = -k.sink * k.c;
  const inside = (z: number) => { const uz = (z - z0) / k.c, l = Math.hypot(ux, uy, uz); return l < 1e-6 || l < rockR(ux / l, uy / l, uz / l, k.seed); };
  const top = z0 + k.c * 1.4;
  let lo = -1, hi = top;
  for (let n = 0; n <= 48; n++) { const z = top - (top - z0) * n / 48; if (inside(z)) { lo = z; hi = z + (top - z0) / 48; break; } }
  if (lo < 0) return null;
  for (let n = 0; n < 10; n++) { const m = (lo + hi) / 2; if (inside(m)) lo = m; else hi = m; }
  return lo;
}

/** how far a rock reaches along the ground from its middle, in direction (dx, dy) (unit), at the ground */
const reach = (k: Rock, dx: number, dy: number) => {
  const cs = Math.cos(k.rot), sn = Math.sin(k.rot), u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
  return Math.sqrt(Math.max(0, 1 - k.sink * k.sink)) / Math.hypot(u / k.a, v / k.b);
};
/** whether ground point (x, y) is under the rock (within `pad` metres of its foot) */
export function under(k: Rock, x: number, y: number, pad = 0) {
  const dx = x - k.x, dy = y - k.y, d = Math.hypot(dx, dy);
  if (d > Math.max(k.a, k.b) + pad) return false;
  return d < 1e-6 || d < reach(k, dx / d, dy / d) * .8 + pad;   // (its faces and hollows cut it in: the plants come right up to it)
}

export function createRocks(seed: number) {
  const eco = ecology(seed), cells = new Map<string, Rock[]>();
  const cell = (i: number, j: number): Rock[] => {
    const key = `${i},${j}`, got = cells.get(key); if (got) return got;
    const r = seeded(hash(seed, 0x726f636b, i, j)), out: Rock[] = [];
    const w = eco.weights((i + .5) * CELL, (j + .5) * CELL);
    // (a count with mean m: whole part, and the rest by chance)
    const count = (m: number) => Math.floor(m) + (r() < m - Math.floor(m) ? 1 : 0);
    const free = (x: number, y: number, rad: number) => out.every((o) => Math.hypot(o.x - x, o.y - y) > Math.max(o.a, o.b) * .8 + rad);
    const rock = (x: number, y: number, a: number, sink: number): Rock => ({
      x, y, a, b: a * (.6 + .35 * r()), c: a * (.45 + .45 * r()), sink, rot: r() * Math.PI * 2, seed: r(),
      lichen: .25 + .75 * r(), moss: Math.min(1, .15 + .9 * w[3] + .25 * w[1] + .3 * r()), tint: r(),
    });
    const boulders = count(.035 + .5 * w[4] + .08 * w[0] + .08 * w[2] + .01 * w[3]);
    for (let n = 0; n < Math.min(2, boulders); n++) {
      const x = (i + .15 + .7 * r()) * CELL, y = (j + .15 + .7 * r()) * CELL, a = .15 + .3 * Math.pow(r(), 1.4);
      if (!free(x, y, a)) continue;
      const b = rock(x, y, a, .15 + .3 * r()); out.push(b);
      // (stones broken from it, about its foot)
      for (let s = Math.floor(r() * 4); s > 0; s--) {
        const t = r() * Math.PI * 2, d = a * (1.05 + .7 * r()), sa = .025 + a * .25 * r();
        const sx = x + Math.cos(t) * d, sy = y + Math.sin(t) * d;
        if (free(sx, sy, sa)) out.push(rock(sx, sy, sa, .2 + .25 * r()));
      }
    }
    for (let n = count(.3 + 4.5 * w[4] + .5 * w[0] + .2 * w[2]); n > 0; n--) {
      const x = (i + r()) * CELL, y = (j + r()) * CELL, a = .03 + .12 * Math.pow(r(), 1.6);
      if (free(x, y, a)) out.push(rock(x, y, a, .15 + .3 * r()));
    }
    cells.set(key, out);
    return out;
  };
  return {
    /** the rocks reaching into [x0, y0, x1, y1] */
    near(x0: number, y0: number, x1: number, y1: number): Rock[] {
      const out: Rock[] = [];
      for (let i = Math.floor((x0 - .5) / CELL); i <= Math.floor((x1 + .5) / CELL); i++)
        for (let j = Math.floor((y0 - .5) / CELL); j <= Math.floor((y1 + .5) / CELL); j++)
          for (const k of cell(i, j)) { const m = Math.max(k.a, k.b); if (k.x + m > x0 && k.x - m < x1 && k.y + m > y0 && k.y - m < y1) out.push(k); }
      return out;
    },
    /** where saxifrage cushions sit on the boulders reaching into [x0, y0, x1, y1]: [x, y, z (on the stone), size] */
    cushions(x0: number, y0: number, x1: number, y1: number): [number, number, number, number][] {
      const out: [number, number, number, number][] = [];
      for (const k of this.near(x0, y0, x1, y1)) {
        if (k.a < .17) continue;
        const r = seeded(hash(seed, 0x73617869, Math.round(k.x * 1000), Math.round(k.y * 1000)));
        for (let n = Math.floor(r() * 5.5) - 1; n > 0; n--) {
          const t = r() * Math.PI * 2, d = Math.sqrt(r()) * .6, cs = Math.cos(k.rot), sn = Math.sin(k.rot);
          const u = Math.cos(t) * d * k.a, v = Math.sin(t) * d * k.b, x = k.x + u * cs - v * sn, y = k.y + u * sn + v * cs;
          const z = topAt(k, x, y), size = .025 + .045 * r();
          if (z === null || z < .03) continue;
          // (only where the stone is not too steep: a cushion holds in a hollow or on a ledge)
          const e = .015, zx = topAt(k, x + e, y), zy = topAt(k, x, y + e);
          if (zx === null || zy === null || Math.hypot(zx - z, zy - z) / e > .7) continue;
          if (x >= x0 && x < x1 && y >= y0 && y < y1) out.push([x, y, z - .002, size]);
        }
      }
      return out;
    },
    /** instance data for the renderer */
    pack(rocks: Rock[]): Float32Array {
      const d = new Float32Array(rocks.length * ROCK);
      rocks.forEach((k, n) => d.set([k.x, k.y, -k.sink * k.c, k.rot, k.a, k.b, k.c, k.seed, k.lichen, k.moss, k.tint, k.c * (1 - k.sink)], n * ROCK));
      return d;
    },
  };
}
export type Rocks = ReturnType<typeof createRocks>;
