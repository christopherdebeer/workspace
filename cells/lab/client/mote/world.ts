/**
 * Mote: the world, the floor of a drop of water without edges, all of it from one seed.
 *
 * It is made a chunk at a time (a metre square), each from its own sub-seed, as it comes near: so it goes on as far
 * as the creature is taken, and the same seed is the same world wherever it is walked. The floor undulates a little
 * (four waves summed, the same everywhere). Over it a density field (a coarse noise, three chunks to its cell) sets
 * how crowded each chunk is: open clearings of silt, scattered grains, thickets of boulders. Here and there two big
 * grains stand with a gap narrower than the creature (a gate), food beyond it; more food lies about in the open.
 *
 * The solvers meet only the grains near the creature (`grains`, refreshed by `near`): a few dozen out of the many
 * thousands round it, so a step costs the same wherever it is. What the body meets is a distance function
 * (`contacts`): how far a point is above the floor or outside a grain, and which way is out. The floor is written
 * out in WGSL too (`WGSL_FLOOR`), for the solver on the GPU.
 */
import { hash, seeded } from '../kit/rng';

/** a piece of food: its id (stable: the chunk's and its own), where it lies, its size */
export interface Food { id: number; x: number; y: number; z: number }
export interface Chunk {
  i: number; j: number;
  /** grains: x, y, z, radius each */
  grains: Float32Array;
  food: Food[];
  /** filaments, as line segments: x, y, z, x, y, z each */
  fibres: Float32Array;
  /** its crowding, 0–1 */
  density: number;
}

export interface World {
  seed: number;
  /** the floor's waves: kx, kz, amplitude, phase each */
  waves: Float32Array;
  /** the grains near the creature, the ones the solvers meet: x, y, z, radius each (see `near`) */
  grains: Float32Array;
  /** where the creature starts */
  start: [number, number, number];
  /** chunk (i, j), made the first time it is asked for */
  chunk: (i: number, j: number) => Chunk;
  /** the chunks within `r` (m) of (x, z) */
  around: (x: number, z: number, r: number) => Chunk[];
  /** the grains near (x, z) gathered into `grains`, if it has moved far enough since they were: true if they changed */
  near: (x: number, z: number, force?: boolean, reach?: number) => boolean;
}

/** the creature's breadth the world is laid out for (m): the gates are narrower than this */
export const BODY = 0.15;
/** a chunk's side (m) */
export const CHUNK = 1;
/** the most grains the solvers meet at once, and how far round the creature they are gathered from (m) */
export const MAXG = 128;
export const REACH = 0.6;

export function makeWorld(seed: number): World {
  const r0 = seeded(seed * 2654435761);
  const waves = new Float32Array(16);
  for (let k = 0; k < 4; k++) {
    const dir = 6.283 * r0(), f = (2 + 5 * r0()) * (k + 1) * 0.6;
    waves.set([f * Math.cos(dir), f * Math.sin(dir), 0.012 / (k + 1), 6.283 * r0()], 4 * k);
  }
  const floorAt = (x: number, z: number) => floorHeight(waves, x, z);
  // the density field: value noise, a cell three chunks across, smoothed; a second finer octave
  const lattice = (a: number, b: number, o: number) => (hash(seed, a, b, o) >>> 0) / 4294967296;
  const vn = (x: number, z: number, o: number) => {
    const a = Math.floor(x), b = Math.floor(z), fx = x - a, fz = z - b, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const l = (p: number, q: number) => lattice(a + p, b + q, o);
    return (l(0, 0) * (1 - sx) + l(1, 0) * sx) * (1 - sz) + (l(0, 1) * (1 - sx) + l(1, 1) * sx) * sz;
  };
  const density = (x: number, z: number) => {
    const d = 0.7 * vn(x / 3, z / 3, 1) + 0.3 * vn(x / 1.1, z / 1.1, 2);
    // (round where it starts, a clearing with a thicket not far off)
    const s = Math.hypot(x, z);
    return Math.min(1, Math.max(0, (d - 0.2) * 1.5)) * Math.min(1, s / 1.2);
  };

  const cache = new Map<string, Chunk>();
  function make(i: number, j: number): Chunk {
    const r = seeded(hash(seed, i, j, 77)), x0 = i * CHUNK, z0 = j * CHUNK;
    const d = density(x0 + CHUNK / 2, z0 + CHUNK / 2);
    const g: number[] = [], food: Food[] = [], fib: number[] = [];
    const clear = (x: number, z: number, R: number, pad: number) => {
      if (Math.hypot(x, z) < 0.32 + R) return false; // the start
      for (let q = 0; q < g.length; q += 4) if (Math.hypot(x - g[q], z - g[q + 2]) < g[q + 3] + R + pad) return false;
      return true;
    };
    const put = (x: number, z: number, R: number, sink: number) => g.push(x, floorAt(x, z) + R * sink, z, R);
    // a gate: two big grains, a gap narrower than the body; food just beyond it
    if (r() < 0.16 + 0.12 * d && Math.hypot(x0 + 0.5, z0 + 0.5) > 1.2) {
      const cx = x0 + 0.3 + 0.4 * r(), cz = z0 + 0.3 + 0.4 * r(), a = 6.283 * r(), gap = BODY * (0.42 + 0.12 * r()), R = 0.15 + 0.05 * r();
      const nx = Math.cos(a), nz = Math.sin(a);
      for (const side of [-1, 1]) put(cx + nx * side * (gap / 2 + R), cz + nz * side * (gap / 2 + R), R, 0.35);
      const s = r() < 0.5 ? -1 : 1, fx = cx - nz * s * 0.3, fz = cz + nx * s * 0.3;
      food.push({ id: 0, x: fx, y: 0, z: fz });
    }
    // a thicket: boulders crowded together
    if (d > 0.5) {
      const k = 2 + Math.floor(r() * 5 * d), cx = x0 + r() * CHUNK, cz = z0 + r() * CHUNK;
      for (let q = 0, tries = 0; q < k && tries < 40; tries++) {
        const R = 0.08 + 0.14 * r(), a = 6.283 * r(), l = 0.05 + 0.3 * r(), x = cx + Math.cos(a) * l, z = cz + Math.sin(a) * l;
        if (clear(x, z, R, -0.25 * R)) { put(x, z, R, 0.15 + 0.35 * r()); q++; }
      }
    }
    // middling grains, then a scatter of small ones
    for (let q = 0, m = Math.floor(r() * (1 + 8 * d)); q < m; q++) {
      const R = 0.04 + 0.08 * r() ** 1.5, x = x0 + r() * CHUNK, z = z0 + r() * CHUNK;
      if (clear(x, z, R, 0.01)) put(x, z, R, 0.15 + 0.4 * r());
    }
    for (let q = 0, m = Math.floor(3 + 26 * d * d + 4 * r()); q < m; q++) {
      const R = 0.01 + 0.03 * r() ** 2, x = x0 + r() * CHUNK, z = z0 + r() * CHUNK;
      if (clear(x, z, R, 0.005)) put(x, z, R, 0.3 + 0.3 * r());
    }
    // food in the open: more where it is open
    for (let q = 0, m = (r() < 0.55 - 0.3 * d ? 1 : 0) + (r() < 0.2 ? 1 : 0); q < m; q++) {
      for (let tries = 0; tries < 12; tries++) {
        const x = x0 + 0.1 + 0.8 * r(), z = z0 + 0.1 + 0.8 * r();
        if (clear(x, z, 0.02, 0.05)) { food.push({ id: 0, x, y: 0, z }); break; }
      }
    }
    food.forEach((f, k) => { f.id = (hash(seed, i, j, k, 5) >>> 0) || 1; f.y = floorAt(f.x, f.z) + 0.03; });
    // a filament, sometimes: lying on and drifting over the floor
    if (r() < 0.55) {
      let x = x0 + r() * CHUNK, z = z0 + r() * CHUNK, y = floorAt(x, z) + 0.004 + r() * 0.06, a = r() * 6.283, prev: number[] | null = null;
      const len = 0.3 + r() * 0.9, step = 0.012;
      for (let s = 0; s < len / step; s++) {
        a += (r() - 0.5) * 0.35; x += Math.cos(a) * step; z += Math.sin(a) * step; y = Math.max(floorAt(x, z) + 0.002, y + (r() - 0.52) * 0.004);
        if (prev) fib.push(...prev, x, y, z);
        prev = [x, y, z];
      }
    }
    return { i, j, grains: Float32Array.from(g), food, fibres: Float32Array.from(fib), density: d };
  }
  const chunk = (i: number, j: number) => {
    const k = `${i},${j}`;
    let c = cache.get(k);
    if (!c) {
      c = make(i, j); cache.set(k, c);
      // (a long walk makes many: forget the oldest, which are remade the same if it comes back)
      if (cache.size > 2500) cache.delete(cache.keys().next().value as string);
    }
    return c;
  };
  const around = (x: number, z: number, rad: number) => {
    const out: Chunk[] = [];
    for (let i = Math.floor((x - rad) / CHUNK); i <= Math.floor((x + rad) / CHUNK); i++) for (let j = Math.floor((z - rad) / CHUNK); j <= Math.floor((z + rad) / CHUNK); j++) {
      const dx = Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), dz = Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK);
      if (dx * dx + dz * dz <= rad * rad) out.push(chunk(i, j));
    }
    return out;
  };
  let at: [number, number] | null = null;
  const world: World = {
    seed, waves, grains: new Float32Array(0), start: [0, floorAt(0, 0) + 0.09, 0], chunk, around,
    near(x, z, force = false, reach = REACH) {
      if (!force && at && Math.hypot(x - at[0], z - at[1]) < 0.2 * reach) return false;
      const REACH = reach;
      at = [x, z];
      const got: [number, number][] = [];
      const cs = around(x, z, REACH + 0.25);
      for (const c of cs) for (let q = 0; q < c.grains.length; q += 4) {
        const gap = Math.hypot(c.grains[q] - x, c.grains[q + 2] - z) - c.grains[q + 3];
        if (gap < REACH) got.push([gap, q + 0.5 + cs.indexOf(c) * 1e6]);
      }
      got.sort((a, b) => a[0] - b[0]);
      const k = Math.min(MAXG, got.length), out = new Float32Array(4 * k);
      for (let m = 0; m < k; m++) { const t = got[m][1], c = cs[Math.floor(t / 1e6)], q = Math.floor(t % 1e6); out.set(c.grains.subarray(q, q + 4), 4 * m); }
      world.grains = out;
      return true;
    },
  };
  world.near(0, 0, true);
  return world;
}

export function floorHeight(w: ArrayLike<number>, x: number, z: number): number {
  let y = 0;
  for (let k = 0; k < 16; k += 4) y += w[k + 2] * Math.sin(w[k] * x + w[k + 1] * z + w[k + 3]);
  return y;
}

/** the nearest uneaten food within `r` of (x, z), nearest first */
export function foodNear(w: World, x: number, z: number, r: number, skip: (id: number) => boolean): Food[] {
  const out: Food[] = [];
  for (const c of w.around(x, z, r)) for (const f of c.food) if (!skip(f.id) && Math.hypot(f.x - x, f.z - z) < r) out.push(f);
  return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
}

/**
 * The world's contacts with point (x, y, z), each a distance out and the way out: the floor, then every grain (of
 * those near the creature) within `reach` (m). Calls `hit(gap, nx, ny, nz)` for each; the floor always.
 */
export function contacts(w: World, x: number, y: number, z: number, reach: number, hit: (gap: number, nx: number, ny: number, nz: number) => void) {
  let fy = 0, fx = 0, fz = 0;
  const W = w.waves;
  for (let k = 0; k < 16; k += 4) {
    const a = W[k + 2], ph = W[k] * x + W[k + 1] * z + W[k + 3];
    fy += a * Math.sin(ph); const c = a * Math.cos(ph); fx += c * W[k]; fz += c * W[k + 1];
  }
  if (W.length > 16) fy += W[16];
  const l = Math.hypot(fx, 1, fz);
  hit((y - fy) / l, -fx / l, 1 / l, -fz / l);
  const G = w.grains;
  for (let q = 0; q < G.length; q += 4) {
    const dx = x - G[q], dy = y - G[q + 1], dz = z - G[q + 2], d = Math.hypot(dx, dy, dz), gap = d - G[q + 3];
    if (gap < reach && d > 1e-9) hit(gap, dx / d, dy / d, dz / d);
  }
}

/** the same, in WGSL: `fn contacts_<n>` is written by the solver around this, with `waves` and `grains` bound (and
 * `waveAt(4u).x` the lift: the frame's, see frame.ts) */
export const WGSL_FLOOR = /* wgsl */ `
fn floorPlane(p: vec3f) -> vec4f {
  var fy = 0.0; var fx = 0.0; var fz = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let w = waves[k];
    let ph = w.x * p.x + w.y * p.z + w.w;
    fy += w.z * sin(ph);
    let c = w.z * cos(ph);
    fx += c * w.x; fz += c * w.y;
  }
  fy += waveAt(4u).x;
  let l = length(vec3f(fx, 1.0, fz));
  return vec4f(vec3f(-fx, 1.0, -fz) / l, (p.y - fy) / l);
}`;
