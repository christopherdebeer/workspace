/**
 * Mote: irregular soft blobs, for the organs inside the creature and for the food.
 *
 * A blob is an icosphere pushed in and out by a few broad lobes (and stretched, for the long organelles). An organ's
 * blob is fixed in the creature's tetrahedra point by point, as the skin is (`embed`): so it is soft as the body is,
 * squashed, stretched and sheared with it, not carried as a ball. Food is soft by itself (`Jelly`): each point on a
 * spring to its place, pulled by its neighbours, dented where the creature presses on it and wobbling back. Eaten, a
 * piece of food is fixed inside the creature where it is, as an organ is, and dissolves.
 */
import { bary, icosphere } from './mesh';

export interface Blob { n: number; pos: Float64Array; tris: Uint32Array }

/** an irregular unit blob from `r` (0–1 random numbers): radius 1 give or take its lobes */
export function blob(r: () => number, level = 2, lobes = 4, amp = 0.3): Blob {
  const { pos, tris } = icosphere(1, level);
  const L = Array.from({ length: lobes }, () => {
    const u = 2 * r() - 1, t = 6.283 * r(), s = Math.sqrt(1 - u * u);
    return { d: [s * Math.cos(t), u, s * Math.sin(t)], a: (r() - 0.35) * amp, w: 0.25 + 0.4 * r() };
  });
  for (let i = 0; i < pos.length; i += 3) {
    let m = 1;
    for (const l of L) m += l.a * Math.exp(-(1 - (pos[i] * l.d[0] + pos[i + 1] * l.d[1] + pos[i + 2] * l.d[2])) / l.w);
    m = Math.max(0.45, m);
    pos[i] *= m; pos[i + 1] *= m; pos[i + 2] *= m;
  }
  return { n: pos.length / 3, pos, tris };
}

/** `b` scaled by `s` (per axis), turned by a random rotation from `r`, moved to `at` */
export function placed(b: Blob, at: number[], s: number[], r: () => number): Float64Array {
  // (a random rotation: a random unit quaternion)
  const u1 = r(), u2 = 6.283 * r(), u3 = 6.283 * r();
  const qx = Math.sqrt(1 - u1) * Math.sin(u2), qy = Math.sqrt(1 - u1) * Math.cos(u2), qz = Math.sqrt(u1) * Math.sin(u3), qw = Math.sqrt(u1) * Math.cos(u3);
  const R = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw), 2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw), 2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)];
  const out = new Float64Array(b.pos.length);
  for (let i = 0; i < b.n; i++) {
    const p = [b.pos[3 * i] * s[0], b.pos[3 * i + 1] * s[1], b.pos[3 * i + 2] * s[2]];
    for (let c = 0; c < 3; c++) out[3 * i + c] = at[c] + R[3 * c] * p[0] + R[3 * c + 1] * p[1] + R[3 * c + 2] * p[2];
  }
  return out;
}

/** points fixed in tetrahedra: each its tetrahedron and four weights */
export interface Embedded { n: number; tris: Uint32Array; tet: Uint32Array; w: Float32Array }

/** fix each of the points `p` in the tetrahedron (of `T` over positions `x`) that holds it best */
export function embed(x: ArrayLike<number>, T: Uint32Array, nt: number, p: ArrayLike<number>, tris: Uint32Array): Embedded {
  const n = p.length / 3, tet = new Uint32Array(n), w = new Float32Array(4 * n), bw = new Float64Array(4);
  // (a grid of the tetrahedra by their bounding boxes, to look in only the near ones)
  let span = 0;
  for (let t = 0; t < nt; t++) for (let k = 1; k < 4; k++) span = Math.max(span, Math.abs(x[3 * T[4 * t + k]] - x[3 * T[4 * t]]));
  const cell = Math.max(span, 1e-3) * 1.5, g = new Map<number, number[]>();
  const key = (a: number, b: number, c: number) => ((a + 512) * 1024 + (b + 512)) * 1024 + (c + 512);
  for (let t = 0; t < nt; t++) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) { const v = x[3 * T[4 * t + k] + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
    for (let a = Math.floor(lo[0] / cell); a <= Math.floor(hi[0] / cell); a++) for (let b = Math.floor(lo[1] / cell); b <= Math.floor(hi[1] / cell); b++) for (let c = Math.floor(lo[2] / cell); c <= Math.floor(hi[2] / cell); c++) {
      const k = key(a, b, c); let l = g.get(k); if (!l) g.set(k, (l = [])); l.push(t);
    }
  }
  for (let i = 0; i < n; i++) {
    const q = [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
    let best = -1, bm = -Infinity;
    const cx = Math.floor(q[0] / cell), cy = Math.floor(q[1] / cell), cz = Math.floor(q[2] / cell);
    for (let ring = 1; ring <= 3 && best < 0; ring++) {
      for (let a = cx - ring; a <= cx + ring; a++) for (let b = cy - ring; b <= cy + ring; b++) for (let c = cz - ring; c <= cz + ring; c++) {
        for (const t of g.get(key(a, b, c)) ?? []) { bary(x, T, t, q, bw); const m = Math.min(bw[0], bw[1], bw[2], bw[3]); if (m > bm) { bm = m; best = t; } }
      }
    }
    if (best < 0) best = 0;
    tet[i] = best; bary(x, T, best, q, bw);
    for (let k = 0; k < 4; k++) w[4 * i + k] = bw[k];
  }
  return { n, tris, tet, w };
}

/** an embedded blob's points, where the tetrahedra now are (`x`), into `out` at `at` (points) */
export function carry(e: Embedded, x: ArrayLike<number>, T: Uint32Array, out: Float32Array, at = 0) {
  for (let i = 0; i < e.n; i++) {
    const t = e.tet[i], o = 3 * (at + i);
    let px = 0, py = 0, pz = 0;
    for (let k = 0; k < 4; k++) { const v = 3 * T[4 * t + k], w = e.w[4 * i + k]; px += w * x[v]; py += w * x[v + 1]; pz += w * x[v + 2]; }
    out[o] = px; out[o + 1] = py; out[o + 2] = pz;
  }
}

/** per-point normals of a triangle mesh (unnormalised: the shader normalises) */
export function normals(pos: Float32Array, tris: ArrayLike<number>, out: Float32Array) {
  out.fill(0);
  for (let q = 0; q < tris.length; q += 3) {
    const a = 3 * tris[q], b = 3 * tris[q + 1], c = 3 * tris[q + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { out[v] += nx; out[v + 1] += ny; out[v + 2] += nz; }
  }
}

/** the triangles of `count` copies of a mesh of `n` points, one after another */
export function repeat(tris: Uint32Array, n: number, count: number): Uint32Array {
  const out = new Uint32Array(tris.length * count);
  for (let k = 0; k < count; k++) for (let i = 0; i < tris.length; i++) out[k * tris.length + i] = tris[i] + k * n;
  return out;
}

/**
 * A piece of food, soft by itself: each point on a spring back to its place on the blob, pulled towards its
 * neighbours' mean (so a dent spreads and rounds), damped; pressed out of the way of nearby points of the creature.
 */
export class Jelly {
  readonly n: number; readonly rest: Float64Array;
  /** each point's offset from its place, and its velocity */
  readonly u: Float64Array; readonly v: Float64Array;
  private nbr: number[][];
  constructor(b: Blob, readonly centre: number[], readonly size: number) {
    this.n = b.n; this.rest = Float64Array.from(b.pos, (p) => p * size);
    this.u = new Float64Array(3 * b.n); this.v = new Float64Array(3 * b.n);
    const s: Set<number>[] = Array.from({ length: b.n }, () => new Set());
    for (let q = 0; q < b.tris.length; q += 3) for (let k = 0; k < 3; k++) { const a = b.tris[q + k], c = b.tris[q + ((k + 1) % 3)]; s[a].add(c); s[c].add(a); }
    this.nbr = s.map((x) => [...x]);
  }
  /** step `dt` (s); `press` are points (world, flat xyz) that push it, each with reach `reach` (m) */
  step(dt: number, t: number, press: ArrayLike<number> | null, reach: number) {
    const { n, u, v, rest, centre: c } = this, K = 900, KL = 1400, D = 14;
    // (it breathes a little, all by itself)
    const breathe = 0.06 * Math.sin(t * 2.3);
    const f = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) {
      const nb = this.nbr[i];
      for (let k = 0; k < 3; k++) {
        let m = 0; for (const j of nb) m += u[3 * j + k]; m /= nb.length;
        f[3 * i + k] = -K * (u[3 * i + k] - breathe * rest[3 * i + k]) + KL * (m - u[3 * i + k]) - D * v[3 * i + k];
      }
    }
    if (press) {
      for (let i = 0; i < n; i++) {
        const px = c[0] + rest[3 * i] + u[3 * i], py = c[1] + rest[3 * i + 1] + u[3 * i + 1], pz = c[2] + rest[3 * i + 2] + u[3 * i + 2];
        for (let q = 0; q < press.length; q += 3) {
          const dx = px - press[q], dy = py - press[q + 1], dz = pz - press[q + 2], d = Math.hypot(dx, dy, dz);
          if (d < reach && d > 1e-6) { const s = (6000 * (reach - d)) / d; f[3 * i] += s * dx; f[3 * i + 1] += s * dy; f[3 * i + 2] += s * dz; }
        }
      }
    }
    for (let i = 0; i < 3 * n; i++) { v[i] += dt * f[i]; u[i] += dt * v[i]; }
    // (no point dented through more than three quarters of the way to the middle)
    for (let i = 0; i < n; i++) {
      const rx = rest[3 * i], ry = rest[3 * i + 1], rz = rest[3 * i + 2], r2 = rx * rx + ry * ry + rz * rz;
      const along = (u[3 * i] * rx + u[3 * i + 1] * ry + u[3 * i + 2] * rz) / r2;
      if (along < -0.75) { const k = -0.75 - along; u[3 * i] += k * rx; u[3 * i + 1] += k * ry; u[3 * i + 2] += k * rz; }
    }
  }
  /** its points (world) into `out` at `at` (points) */
  write(out: Float32Array | Float64Array, at = 0) {
    for (let i = 0; i < 3 * this.n; i++) out[3 * at + i] = this.centre[i % 3] + this.rest[i] + this.u[i];
  }
}
