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
import { bary, blobMesh, inv3, skinOf, volume, type Shape, type Skin, type TetMesh } from './mesh';

export interface Creature {
  mesh: TetMesh; skin: Skin & { rest: Float64Array }; shape: Shape;
  mass: Float64Array; V: Float64Array; B: Float64Array;
  adjStart: Uint32Array; adjTet: Uint32Array; adjR: Float64Array;
  nbrStart: Uint32Array; nbr: Uint32Array;
  /** fixed points inside it (the nucleus first): tetrahedron, four weights, and the size drawn */
  inner: { tet: number; w: number[]; size: number }[];
  hue: number;
}

export interface Matter { E: number; nu: number; rho: number }
/** soft as jelly a little set: Young's modulus 5 kPa (it was 40) */
export const MATTER: Matter = { E: 5e3, nu: 0.4, rho: 1000 };

export function makeCreature(seed: number, h = 0.0165): Creature {
  const r = seeded(seed * 40503 + 17);
  const a = 0.06 + 0.012 * r(), b = 0.042 + 0.008 * r(), c = 0.05 + 0.008 * r();
  const dir = (x: number, y: number, z: number) => { const k = Math.hypot(x, y, z); return [x / k, y / k, z / k]; };
  const jit = () => (r() - 0.5) * 0.35;
  // the limbs, each a narrow bulge of the surface out along a direction (amp: its length, in body radii; w: how
  // wide, as 1 − cos of its half-angle, about): legs below, round the sides; two feelers forward and up; tentacles
  // trailing behind
  const lumps: { d: number[]; amp: number; w: number }[] = [];
  const legs = 5 + Math.floor(r() * 3);
  for (let k = 0; k < legs; k++) {
    const t = (6.283 * (k + 0.5)) / legs + jit();
    lumps.push({ d: dir(Math.cos(t), -0.55 - 0.3 * r(), Math.sin(t)), amp: 0.9 + 0.4 * r(), w: 0.022 + 0.008 * r() });
  }
  for (const side of [-1, 1]) lumps.push({ d: dir(1, 0.35 + 0.3 * r(), side * (0.35 + 0.2 * r())), amp: 1.7 + 0.6 * r(), w: 0.014 + 0.004 * r() });
  const tails = 2 + Math.floor(r() * 2);
  for (let k = 0; k < tails; k++) lumps.push({ d: dir(-1, 0.1 + 0.3 * (r() - 0.5), ((k + 0.5) / tails - 0.5) * 1.4 + jit()), amp: 1.4 + 0.6 * r(), w: 0.016 + 0.006 * r() });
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
  return { ...topology(mesh, MATTER.rho), mesh, skin, shape, inner: organelles(mesh, r), hue: r() };
}

function topology(mesh: TetMesh, rho: number) {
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

/** the nucleus, near the middle, and organelles scattered inside: each fixed in the tetrahedron it falls in */
function organelles(mesh: TetMesh, r: () => number) {
  const out: Creature['inner'] = [], w = new Float64Array(4);
  const place = (p: number[], size: number) => {
    let best = -1, bm = -Infinity;
    for (let t = 0; t < mesh.nt; t++) { bary(mesh.rest, mesh.tets, t, p, w); const m = Math.min(w[0], w[1], w[2], w[3]); if (m > bm) { bm = m; best = t; } }
    if (bm < -0.05) return;
    bary(mesh.rest, mesh.tets, best, p, w);
    out.push({ tet: best, w: [...w], size });
  };
  place([0.01 * (r() - 0.5), 0.003, 0.01 * (r() - 0.5)], 0.018);
  for (let k = 0; k < 16; k++) place([(r() - 0.5) * 0.08, (r() - 0.5) * 0.04, (r() - 0.5) * 0.06], 0.003 + 0.005 * r());
  return out;
}
