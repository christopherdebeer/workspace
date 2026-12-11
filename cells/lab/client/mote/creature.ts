/**
 * Mote: the creature, a soft body from the seed: an ellipsoid with a few bulges (pseudopods, if it had them in it),
 * filled with tetrahedra, with a skin to draw and a nucleus and a scatter of organelles fixed in it, carried as it
 * squashes.
 *
 * What the solvers need of it is here too: each point's mass, each tetrahedron's rest volume and the inverse of its
 * rest shape, each point's tetrahedra (with its row of that inverse), and the graph NeDO's network averages over:
 * every edge of every tetrahedron, both ways, and each point to itself (as in nedo/solver/solver.py).
 */
import { seeded } from '../kit/rng';
import { blobMesh, inv3, skinOf, volume, type Shape, type Skin, type TetMesh } from './mesh';
import { blob, embed, placed, repeat, type Embedded } from './blobs';

export interface Creature {
  mesh: TetMesh; skin: Skin & { rest: Float64Array }; shape: Shape;
  mass: Float64Array; V: Float64Array; B: Float64Array;
  adjStart: Uint32Array; adjTet: Uint32Array; adjR: Float64Array;
  nbrStart: Uint32Array; nbr: Uint32Array;
  /** its organs, irregular blobs fixed point by point in its tetrahedra (so squashed and stretched with it): the
   * nucleus, and the rest (round vesicles and long mitochondria) all in one */
  inner: { nucleus: Embedded; bodies: Embedded; count: number };
  hue: number;
  /** its core: the radius of the round body under the feet, each way */
  core: Shape;
}

export interface Matter { E: number; nu: number; rho: number }
/** soft as jelly a little set: Young's modulus 5 kPa (it was 40) */
export const MATTER: Matter = { E: 5e3, nu: 0.4, rho: 1000 };

export function makeCreature(seed: number, h = 0.0165, smooth = false, macro = false): Creature {
  const r = seeded(seed * 40503 + 17);
  // nearly round, so that it rolls
  const a = 0.055 + 0.008 * r(), b = 0.048 + 0.006 * r(), c = 0.05 + 0.006 * r();
  // the feet: many short narrow spines, all round it (spread evenly, a golden-angle spiral, then jostled), so that
  // pulled over the floor it walks on them, or rolls; a little longer underneath (amp: length, in body radii; w: how
  // wide, as 1 − cos of the half-angle, about)
  const lumps: { d: number[]; amp: number; w: number }[] = [];
  // (smooth: none, the liquid body of flow.ts, after the films: a drop with no spines)
  const feet = smooth ? (r(), 0) : 26 + Math.floor(r() * 10);
  for (let k = 0; k < feet; k++) {
    const y = 1 - (2 * (k + 0.5)) / feet, s = Math.sqrt(1 - y * y), t = k * 2.39996 + (r() - 0.5) * 0.5;
    const d = [s * Math.cos(t) + (r() - 0.5) * 0.25, y + (r() - 0.5) * 0.25, s * Math.sin(t) + (r() - 0.5) * 0.25], m = Math.hypot(d[0], d[1], d[2]);
    lumps.push({ d: [d[0] / m, d[1] / m, d[2] / m], amp: 0.32 + 0.22 * r() + (d[1] < 0 ? 0.08 : 0), w: 0.009 + 0.004 * r() });
  }
  const shape: Shape = (x, y, z) => {
    const e = 1 / Math.sqrt((x * x) / (a * a) + (y * y) / (b * b) + (z * z) / (c * c));
    let m = 1;
    for (const l of lumps) m += l.amp * Math.exp(-(1 - (x * l.d[0] + y * l.d[1] + z * l.d[2])) / l.w);
    return e * m;
  };
  let R = 0;
  for (let i = 0; i < 400; i++) { const u = 2 * r() - 1, t = 6.283 * r(), s = Math.sqrt(1 - u * u); R = Math.max(R, shape(s * Math.cos(t), u, s * Math.sin(t))); }
  const mesh = blobMesh(shape, R * 1.05, h);
  const skin = skinOf(mesh, 4, shape);
  const core: Shape = (x, y, z) => 1 / Math.sqrt((x * x) / (a * a) + (y * y) / (b * b) + (z * z) / (c * c));
  return { ...topology(mesh, MATTER.rho), mesh, skin, shape, inner: macro ? macroOrganelles(mesh, r) : organelles(mesh, shape, r), hue: r(), core };
}

/**
 * Its rest shape with its feet only `k` grown (0–1): every point beyond most of the way to the core's surface drawn
 * in toward it, so at k small it is a round cell with a few soft nubs and at 1 the full creature. The same mesh: only
 * the rest shapes (each tetrahedron's inverse) change, as the crawl's do. Returns them (B, as Creature.B).
 */
export function grownShape(c: Creature, k: number): Float64Array {
  const { n, nt, tets: T, rest } = c.mesh, p = new Float64Array(3 * n), B = new Float64Array(9 * nt);
  for (let i = 0; i < n; i++) {
    const x = rest[3 * i], y = rest[3 * i + 1], z = rest[3 * i + 2], r = Math.hypot(x, y, z);
    if (r < 1e-9) continue;
    const e = c.core(x / r, y / r, z / r), t = r / e, knee = 0.85;
    const t2 = t <= knee ? t : knee + (t - knee) * k;
    for (let q = 0; q < 3; q++) p[3 * i + q] = rest[3 * i + q] * (t2 / t);
  }
  for (let t = 0; t < nt; t++) {
    const a = 3 * T[4 * t], b = 3 * T[4 * t + 1], cc = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
    B.set(inv3([p[b] - p[a], p[cc] - p[a], p[d] - p[a], p[b + 1] - p[a + 1], p[cc + 1] - p[a + 1], p[d + 1] - p[a + 1], p[b + 2] - p[a + 2], p[cc + 2] - p[a + 2], p[d + 2] - p[a + 2]]), 9 * t);
  }
  return B;
}

export function topology(mesh: TetMesh, rho: number) {
  const { n, nt, tets: T, rest } = mesh;
  const mass = new Float64Array(n), V = new Float64Array(nt), B = new Float64Array(9 * nt);
  const count = new Uint32Array(n + 1);
  for (let t = 0; t < nt; t++) {
    const a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
    B.set(inv3([rest[b] - rest[a], rest[c] - rest[a], rest[d] - rest[a], rest[b + 1] - rest[a + 1], rest[c + 1] - rest[a + 1], rest[d + 1] - rest[a + 1], rest[b + 2] - rest[a + 2], rest[c + 2] - rest[a + 2], rest[d + 2] - rest[a + 2]]), 9 * t);
    V[t] = volume(rest, T, t) / 6;
    for (let k = 0; k < 4; k++) { mass[T[4 * t + k]] += (rho * V[t]) / 4; count[T[4 * t + k] + 1]++; }
  }
  for (let i = 0; i < n; i++) count[i + 1] += count[i];
  const adjStart = count.slice(), adjTet = new Uint32Array(4 * nt), adjR = new Float64Array(12 * nt), fill = count.slice(0, n);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 4; k++) {
    const e = fill[T[4 * t + k]]++, o = 9 * t;
    adjTet[e] = t;
    adjR.set(k === 0 ? [-(B[o] + B[o + 3] + B[o + 6]), -(B[o + 1] + B[o + 4] + B[o + 7]), -(B[o + 2] + B[o + 5] + B[o + 8])] : [B[o + 3 * (k - 1)], B[o + 3 * (k - 1) + 1], B[o + 3 * (k - 1) + 2]], 3 * e);
  }
  // the network's graph: the tetrahedra's edges, both ways, and each point itself
  const sets: Set<number>[] = Array.from({ length: n }, (_, i) => new Set([i]));
  for (let t = 0; t < nt; t++) for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) if (p !== q) sets[T[4 * t + p]].add(T[4 * t + q]);
  const nbrStart = new Uint32Array(n + 1);
  sets.forEach((s, i) => (nbrStart[i + 1] = nbrStart[i] + s.size));
  const nbr = new Uint32Array(nbrStart[n]);
  sets.forEach((s, i) => nbr.set([...s].sort((x, y) => x - y), nbrStart[i]));
  return { mass, V, B, adjStart, adjTet, adjR, nbrStart, nbr };
}

/** the nucleus, near the middle, and organelles scattered inside, each an irregular blob fixed in the tetrahedra */
function macroOrganelles(mesh: TetMesh, r: () => number): Creature['inner'] {
  // Large inclusions occupy different depths. The smaller bodies leave clear fluid at the poles.
  const { rest, tets, nt } = mesh;
  const turn = (r() - 0.5) * 1.1, cs = Math.cos(turn), sn = Math.sin(turn);
  const centre = (x: number, y: number, z: number) => [cs*x-sn*z, y, sn*x+cs*z];
  const core = blob(r, 3, 4, 0.12);
  const nucleus = embed(rest, tets, nt, placed(core, centre(-0.008, -0.009, -0.010), [0.018, 0.017, 0.017], r), core.tris);
  const lobes = [
    [0.003, 0.014, 0.017, 0.0105], [0.005, 0.020, -0.012, 0.0083],
    [-0.005, -0.015, 0.026, 0.0081], [0.013, -0.008, 0.006, 0.0075],
    [0.018, 0.003, -0.025, 0.0062], [-0.022, 0.016, 0.001, 0.0037],
    [-0.020, -0.006, -0.029, 0.0033], [0.024, 0.016, 0.005, 0.0044],
    [0.010, -0.026, -0.011, 0.0036], [-0.024, 0.005, 0.021, 0.0042],
  ];
  const points: number[] = [], grain = blob(r, 2, 3, 0.12);
  for (const [x, y, z, radius] of lobes) {
    const jitter = () => (r() - 0.5) * 0.004;
    points.push(...placed(blob(r, 2, 4, 0.16), centre(x+jitter(), y+jitter(), z+jitter()), [radius, radius*0.93, radius*1.03], r));
  }
  const bodies = embed(rest, tets, nt, Float64Array.from(points), repeat(grain.tris, grain.n, lobes.length));
  return { nucleus, bodies, count: lobes.length };
}

function organelles(mesh: TetMesh, shape: Shape, r: () => number): Creature['inner'] {
  const { rest, tets, nt } = mesh;
  const nb = blob(r, 3, 5, 0.35), at = [0.01 * (r() - 0.5), 0.003, 0.01 * (r() - 0.5)];
  const nucleus = embed(rest, tets, nt, placed(nb, at, [0.019, 0.016, 0.017], r), nb.tris);
  // (the rest: each a blob of the same mesh, so one draw: round vesicles and long mitochondria, kept well inside)
  const pts: number[] = [], count = 15;
  let tris: Uint32Array | null = null, n = 0;
  for (let k = 0; k < count; k++) {
    const b = blob(r, 2, 4, 0.4);
    tris ??= b.tris; n = b.n;
    let p: number[];
    for (;;) {
      p = [(r() - 0.5) * 0.08, (r() - 0.5) * 0.05, (r() - 0.5) * 0.07];
      const d = Math.hypot(p[0], p[1], p[2]);
      if (d < 0.6 * shape(p[0] / d, p[1] / d, p[2] / d) && Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) > 0.024) break;
    }
    const long = r() < 0.4, s = 0.0035 + 0.003 * r();
    pts.push(...placed(b, p, long ? [s * 2.6, s * 0.8, s * 0.8] : [s, s, s], r));
  }
  const bodies = embed(rest, tets, nt, Float64Array.from(pts), repeat(tris!, n, count));
  return { nucleus, bodies, count };
}
