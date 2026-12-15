/**
 * Mote: the creature's body as tetrahedra, and the skin that is drawn over them.
 *
 * The tetrahedra are cut from a body-centred cubic lattice: two cubic lattices, one through the cubes' corners and one
 * through their centres, every tetrahedron two of each, joined across a face. It fills space with tetrahedra all the
 * same shape and none of them thin, which is what an elastic solver wants. The body is a shape seen from its middle,
 * its radius in each direction (`Shape`); the tetrahedra whose middles are inside it are kept, and the points on the
 * outside are pushed out along their direction onto the surface itself (unless that would flatten a tetrahedron), so
 * it is smooth and not stepped.
 *
 * The skin is a finer sphere of its own (an icosphere) pushed out the same way. Each of its points is fixed inside one tetrahedron, by four
 * weights, and is carried wherever that tetrahedron goes: smooth to look at, from a coarse body to solve.
 */

export interface TetMesh {
  /** points, and their places at rest (x, y, z each; m, about the ball's middle) */
  n: number; rest: Float64Array;
  /** tetrahedra (four points each, positively oriented), how many */
  tets: Uint32Array; nt: number;
  /** the outside: triangles (three points each, wound outward), and the points on it */
  surf: Uint32Array; surfPts: Uint32Array;
  /** each tetrahedron's neighbour across each face (the face opposite its k-th point), or -1 */
  across: Int32Array;
  R: number;
}

/** a body's radius in the direction (x, y, z), a unit vector */
export type Shape = (x: number, y: number, z: number) => number;

export interface Skin {
  n: number; tris: Uint32Array;
  /** for each skin point: the tetrahedron it is in, and its four weights */
  tet: Uint32Array; w: Float32Array;
}

/** a ball of radius `R` (m), `cells` lattice cells across its radius */
export function ballMesh(R: number, cells: number): TetMesh {
  return blobMesh(() => R, R, R / cells);
}

/** a body of the shape `shape` (no radius beyond `R`), from a lattice of cell `h` (m) */
export function blobMesh(shape: Shape, R: number, h: number): TetMesh {
  const m = Math.ceil(R / h) + 2;
  const inside = (x: number, y: number, z: number) => { const r = Math.hypot(x, y, z); return r < 1e-12 || r < shape(x / r, y / r, z / r); };
  const index = new Map<string, number>(), pts: number[] = [];
  const node = (x: number, y: number, z: number) => {
    const k = `${x},${y},${z}`;
    let i = index.get(k);
    if (i === undefined) { i = pts.length / 3; index.set(k, i); pts.push(x * h, y * h, z * h); }
    return i;
  };
  // (coordinates in half cells: corners even, centres odd)
  const tets: number[] = [];
  for (let i = -m; i < m; i++) for (let j = -m; j < m; j++) for (let k = -m; k < m; k++) {
    const b = [2 * i + 1, 2 * j + 1, 2 * k + 1];
    for (let ax = 0; ax < 3; ax++) {
      const b2 = b.slice(); b2[ax] += 2;
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      // (the four corners of the face between the two centres, in order round it)
      const corner = (du: number, dv: number) => { const c = b.slice(); c[ax] += 1; c[u] += du; c[v] += dv; return c; };
      const ring = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      for (let q = 0; q < 4; q++) {
        const a1 = ring[q], a2 = ring[(q + 1) % 4];
        const cx = (b[0] + b2[0] + a1[0] + a2[0]) / 8, cy = (b[1] + b2[1] + a1[1] + a2[1]) / 8, cz = (b[2] + b2[2] + a1[2] + a2[2]) / 8;
        if (!inside(cx * h, cy * h, cz * h)) continue;
        tets.push(node(b[0] / 2, b[1] / 2, b[2] / 2), node(b2[0] / 2, b2[1] / 2, b2[2] / 2), node(a1[0] / 2, a1[1] / 2, a1[2] / 2), node(a2[0] / 2, a2[1] / 2, a2[2] / 2));
      }
    }
  }
  const rest = Float64Array.from(pts), T = Uint32Array.from(tets), nt = T.length / 4;
  for (let t = 0; t < nt; t++) if (volume(rest, T, t) < 0) { const s = T[4 * t + 2]; T[4 * t + 2] = T[4 * t + 3]; T[4 * t + 3] = s; }

  // the faces: which tetrahedra share each, and so which are outside
  const faces = new Map<string, number>();
  const across = new Int32Array(4 * nt).fill(-1);
  const surfFaces: number[] = [];
  for (let t = 0; t < nt; t++) for (let k = 0; k < 4; k++) {
    const f = faceOf(T, t, k), key = [...f].sort((a, b) => a - b).join(',');
    const other = faces.get(key);
    if (other === undefined) faces.set(key, 4 * t + k);
    else { across[4 * t + k] = other >> 2; across[other] = t; faces.delete(key); }
  }
  for (const tk of faces.values()) {
    const t = tk >> 2, k = tk & 3, f = faceOf(T, t, k);
    // (wound outward: away from the point opposite)
    if (orient(rest, f, T[4 * t + k]) < 0) { const s = f[1]; f[1] = f[2]; f[2] = s; }
    surfFaces.push(...f);
  }
  const surf = Uint32Array.from(surfFaces), surfPts = Uint32Array.from(new Set(surfFaces));

  // round it: the outside points onto the sphere, each kept back where it would flatten a tetrahedron
  const min0 = (h * h * h) / 12 * 0.25;
  const original = rest.slice();
  for (const i of surfPts) {
    const x = rest[3 * i], y = rest[3 * i + 1], z = rest[3 * i + 2], r = Math.hypot(x, y, z);
    if (r > 1e-9) { const s = shape(x / r, y / r, z / r) / r; rest[3 * i] = x * s; rest[3 * i + 1] = y * s; rest[3 * i + 2] = z * s; }
  }
  for (let pass = 0; pass < 4; pass++) {
    let bad = 0;
    for (let t = 0; t < nt; t++) if (volume(rest, T, t) < min0) {
      bad++;
      for (let k = 0; k < 4; k++) { const i = T[4 * t + k]; for (let c = 0; c < 3; c++) rest[3 * i + c] = original[3 * i + c]; }
    }
    if (!bad) break;
  }
  // (points no tetrahedron kept are dropped, and the rest renumbered)
  const used = new Int32Array(rest.length / 3).fill(-1);
  let n = 0;
  for (const i of T) if (used[i] < 0) used[i] = n++;
  const packed = new Float64Array(3 * n);
  used.forEach((j, i) => { if (j >= 0) packed.set(rest.subarray(3 * i, 3 * i + 3), 3 * j); });
  const re = (a: Uint32Array) => a.map((i) => used[i]);
  return { n, rest: packed, tets: re(T), nt, surf: re(surf), surfPts: re(surfPts), across, R };
}

/** the face of tetrahedron `t` opposite its `k`-th point */
export function faceOf(T: Uint32Array, t: number, k: number): number[] {
  const o = 4 * t, a = T[o], b = T[o + 1], c = T[o + 2], d = T[o + 3];
  return k === 0 ? [b, c, d] : k === 1 ? [a, c, d] : k === 2 ? [a, b, d] : [a, b, c];
}

/** six times the signed volume of tetrahedron `t` */
export function volume(x: ArrayLike<number>, T: Uint32Array, t: number): number {
  const a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
  const e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2];
  const e2x = x[c] - x[a], e2y = x[c + 1] - x[a + 1], e2z = x[c + 2] - x[a + 2];
  const e3x = x[d] - x[a], e3y = x[d + 1] - x[a + 1], e3z = x[d + 2] - x[a + 2];
  return e1x * (e2y * e3z - e2z * e3y) - e1y * (e2x * e3z - e2z * e3x) + e1z * (e2x * e3y - e2y * e3x);
}

/** which side of triangle `f` the point `p` is (positive: in front of its winding) */
function orient(x: ArrayLike<number>, f: number[], p: number): number {
  const a = 3 * f[0], b = 3 * f[1], c = 3 * f[2], q = 3 * p;
  const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
  const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return -(nx * (x[q] - x[a]) + ny * (x[q + 1] - x[a + 1]) + nz * (x[q + 2] - x[a + 2]));
}

/** an icosphere of radius `R`, `level` times subdivided */
export function icosphere(R: number, level: number): { pos: Float64Array; tris: Uint32Array } {
  const t = (1 + Math.sqrt(5)) / 2;
  const v: number[][] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = (p: number[]) => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; };
  const pts = v.map(unit);
  for (let s = 0; s < level; s++) {
    const mid = new Map<string, number>();
    const m = (a: number, b: number) => {
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      let i = mid.get(k);
      if (i === undefined) { i = pts.length; pts.push(unit([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2, (pts[a][2] + pts[b][2]) / 2])); mid.set(k, i); }
      return i;
    };
    const next: number[][] = [];
    for (const [a, b, c] of f) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    f = next;
  }
  return { pos: Float64Array.from(pts.flat().map((c) => c * R)), tris: Uint32Array.from(f.flat()) };
}

/** the skin: an icosphere pushed out to just inside the body's surface, each point fixed in the tetrahedron that holds it best */
export function skinOf(mesh: TetMesh, level: number, shape: Shape = () => mesh.R): Skin & { rest: Float64Array } {
  const { pos, tris } = icosphere(1, level);
  for (let i = 0; i < pos.length; i += 3) { const s = 0.995 * shape(pos[i], pos[i + 1], pos[i + 2]); pos[i] *= s; pos[i + 1] *= s; pos[i + 2] *= s; }
  const n = pos.length / 3, tet = new Uint32Array(n), w = new Float32Array(4 * n);
  const x = mesh.rest, T = mesh.tets, bw = new Float64Array(4);
  // (a coarse grid of the tetrahedra by their bounding boxes, to look in only the near ones)
  const cell = (mesh.R * 2) / 8, g = new Map<string, number[]>();
  const key = (a: number, b: number, c: number) => `${a},${b},${c}`;
  for (let t = 0; t < mesh.nt; t++) {
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) { const v = x[3 * T[4 * t + k] + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
    lo = lo.map((v) => Math.floor(v / cell)); hi = hi.map((v) => Math.floor(v / cell));
    for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) { const k = key(a, b, c); (g.get(k) ?? g.set(k, []).get(k)!).push(t); }
  }
  for (let i = 0; i < n; i++) {
    const p = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
    let best = -1, bestMin = -Infinity;
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (let c = cz - 1; c <= cz + 1; c++) {
      for (const t of g.get(key(a, b, c)) ?? []) {
        bary(x, T, t, p, bw);
        const mn = Math.min(bw[0], bw[1], bw[2], bw[3]);
        if (mn > bestMin) { bestMin = mn; best = t; }
      }
    }
    tet[i] = best; bary(x, T, best, p, bw);
    for (let k = 0; k < 4; k++) w[4 * i + k] = bw[k];
  }
  return { n, tris, tet, w, rest: pos };
}

/** the barycentric weights of `p` in tetrahedron `t` (negative outside it) */
export function bary(x: ArrayLike<number>, T: Uint32Array, t: number, p: number[], out: Float64Array) {
  const a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
  const m = [x[b] - x[a], x[c] - x[a], x[d] - x[a], x[b + 1] - x[a + 1], x[c + 1] - x[a + 1], x[d + 1] - x[a + 1], x[b + 2] - x[a + 2], x[c + 2] - x[a + 2], x[d + 2] - x[a + 2]];
  const inv = inv3(m), r = [p[0] - x[a], p[1] - x[a + 1], p[2] - x[a + 2]];
  const l1 = inv[0] * r[0] + inv[1] * r[1] + inv[2] * r[2], l2 = inv[3] * r[0] + inv[4] * r[1] + inv[5] * r[2], l3 = inv[6] * r[0] + inv[7] * r[1] + inv[8] * r[2];
  out[0] = 1 - l1 - l2 - l3; out[1] = l1; out[2] = l2; out[3] = l3;
}

/** the inverse of a 3×3 matrix, row-major */
export function inv3(m: ArrayLike<number>): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as number[];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C, k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}
