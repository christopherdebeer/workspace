/**
 * Mote: the world, a channel along the floor of a drop of water, all of it from one seed.
 *
 * The floor undulates a little (four waves summed). Grains (spheres, partly sunk into it) line both banks of a
 * winding channel, close enough that a creature pulled at them is turned back. Every so often two big grains stand
 * across it with a gap narrower than the creature: a gate, which it has to be squeezed through. Food lies along the
 * way, one before each gate and one at the end; a few loose grains lie in the channel.
 *
 * What the body meets is the world's distance function (`distance`): how far a point is above the floor or outside
 * the nearest grain, and which way is out. The same sum is written out in WGSL (`WGSL`), for the solver on the GPU.
 */
import { seeded } from '../kit/rng';

export interface World {
  seed: number;
  /** the floor's waves: kx, kz, amplitude, phase each */
  waves: Float32Array;
  /** grains: x, y, z, radius each */
  grains: Float32Array;
  /** food: x, y, z each */
  food: Float32Array;
  /** where the creature starts, and the channel's centre line (x to z), its half-width and its length */
  start: [number, number, number];
  centre: (x: number) => number;
  half: (x: number) => number;
  length: number;
  /** the gates' x positions */
  gates: number[];
}

/** the creature's breadth the world is laid out for (m): the gates are narrower than this */
export const BODY = 0.15;

export function makeWorld(seed: number): World {
  const r = seeded(seed * 2654435761);
  const L = 5.2;
  const a1 = 0.28 + 0.12 * r(), w1 = 1.1 + 0.5 * r(), p1 = 6.283 * r();
  const a2 = 0.12 + 0.06 * r(), w2 = 2.3 + 0.8 * r(), p2 = 6.283 * r();
  const centre = (x: number) => a1 * Math.sin(w1 * x + p1) + a2 * Math.sin(w2 * x + p2) - (a1 * Math.sin(p1) + a2 * Math.sin(p2));
  const hp = 6.283 * r();
  const half = (x: number) => 0.23 + 0.07 * Math.sin(1.7 * x + hp) + 0.03 * Math.sin(4.1 * x + 2 * hp);
  const slope = (x: number) => (centre(x + 1e-3) - centre(x - 1e-3)) / 2e-3;

  const waves = new Float32Array(16);
  for (let k = 0; k < 4; k++) {
    const dir = 6.283 * r(), f = (2 + 5 * r()) * (k + 1) * 0.6;
    waves.set([f * Math.cos(dir), f * Math.sin(dir), 0.012 / (k + 1), 6.283 * r()], 4 * k);
  }
  const floorAt = (x: number, z: number) => floorHeight(waves, x, z);

  const grains: number[] = [];
  const gates: number[] = [];
  const food: number[] = [];
  // the gates, spaced along the channel, each two big grains with a gap narrower than the body
  const ng = 4;
  for (let g = 0; g < ng; g++) {
    const x = 0.9 + ((L - 1.4) * (g + 0.5 + 0.3 * (r() - 0.5))) / ng;
    gates.push(x);
    const gap = BODY * (0.42 + 0.12 * r()), R = 0.15 + 0.05 * r();
    const t = slope(x), nx = -t / Math.hypot(1, t), nz = 1 / Math.hypot(1, t);
    for (const side of [-1, 1]) {
      const o = side * (gap / 2 + R), cx = x + nx * o, cz = centre(x) + nz * o;
      grains.push(cx, floorAt(cx, cz) + R * 0.35, cz, R);
    }
    food.push(x - 0.32, 0, centre(x - 0.32));
  }
  food.push(L - 0.25, 0, centre(L - 0.25));
  const nearGate = (x: number, z: number, pad: number) => {
    for (let q = 0; q < grains.length; q += 4) if (Math.hypot(x - grains[q], z - grains[q + 2]) < grains[q + 3] + pad) return true;
    return false;
  };
  // the banks: grains along each side, their inner edges on the channel's edge
  for (const side of [-1, 1]) {
    let x = -0.4;
    while (x < L + 0.4) {
      const R = 0.06 + 0.1 * r() ** 1.5, t = slope(x), k = Math.hypot(1, t);
      const o = side * (half(x) + R * 0.85), cx = x - (t / k) * o, cz = centre(x) + o / k;
      if (!nearGate(cx, cz, R * 0.6)) grains.push(cx, floorAt(cx, cz) + R * (0.15 + 0.4 * r()), cz, R);
      x += R * (1.1 + 0.5 * r());
    }
  }
  // the ends closed
  for (const [x0, dir] of [[-0.42, -1], [L + 0.42, 1]] as const) {
    for (let k = -4; k <= 4; k++) {
      const R = 0.1 + 0.06 * r(), z = centre(x0) + k * 0.12;
      grains.push(x0 + dir * 0.05 * r(), floorAt(x0, z) + R * 0.3, z, R);
    }
  }
  // loose grains in the channel, clear of the gates and the food
  for (let k = 0; k < 14; k++) {
    const x = 0.5 + (L - 0.8) * r(), R = 0.018 + 0.03 * r(), z = centre(x) + (r() - 0.5) * 1.4 * half(x);
    let clear = !nearGate(x, z, 0.12);
    for (let q = 0; q < food.length; q += 3) if (Math.hypot(x - food[q], z - food[q + 2]) < 0.14) clear = false;
    if (clear) grains.push(x, floorAt(x, z) + R * 0.4, z, R);
  }
  for (let q = 0; q < food.length; q += 3) food[q + 1] = floorAt(food[q], food[q + 2]) + 0.03;
  const sx = 0.05;
  return { seed, waves, grains: Float32Array.from(grains), food: Float32Array.from(food), start: [sx, floorAt(sx, centre(sx)) + 0.09, centre(sx)], centre, half, length: L, gates };
}

export function floorHeight(w: ArrayLike<number>, x: number, z: number): number {
  let y = 0;
  for (let k = 0; k < 16; k += 4) y += w[k + 2] * Math.sin(w[k] * x + w[k + 1] * z + w[k + 3]);
  return y;
}

/**
 * The world's contacts with point (x, y, z), each a distance out and the way out: the floor, then every grain within
 * `reach` (m). Calls `hit(gap, nx, ny, nz)` for each; the floor always.
 */
export function contacts(w: World, x: number, y: number, z: number, reach: number, hit: (gap: number, nx: number, ny: number, nz: number) => void) {
  let fy = 0, fx = 0, fz = 0;
  const W = w.waves;
  for (let k = 0; k < 16; k += 4) {
    const a = W[k + 2], ph = W[k] * x + W[k + 1] * z + W[k + 3];
    fy += a * Math.sin(ph); const c = a * Math.cos(ph); fx += c * W[k]; fz += c * W[k + 1];
  }
  const l = Math.hypot(fx, 1, fz);
  hit((y - fy) / l, -fx / l, 1 / l, -fz / l);
  const G = w.grains;
  for (let q = 0; q < G.length; q += 4) {
    const dx = x - G[q], dy = y - G[q + 1], dz = z - G[q + 2], d = Math.hypot(dx, dy, dz), gap = d - G[q + 3];
    if (gap < reach && d > 1e-9) hit(gap, dx / d, dy / d, dz / d);
  }
}

/** the same, in WGSL: `fn contacts_<n>` is written by the solver around this, with `waves` and `grains` bound */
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
  let l = length(vec3f(fx, 1.0, fz));
  return vec4f(vec3f(-fx, 1.0, -fz) / l, (p.y - fy) / l);
}`;
