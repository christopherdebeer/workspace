/**
 * Mote: the classical solver, for where there is no WebGPU: the same backward Euler step, found by vertex block
 * descent.
 *
 * Backward Euler asks for the positions x that make the incremental potential least:
 *
 *   G(x) = Σ m/(2h²) |x − y|² + E(x) + (contact, the fingers)        y = xₜ + h vₜ + h² g
 *
 * the inertia's pull toward where the ball would coast to, against the elastic energy E of every tetrahedron. Its
 * gradient is the force each point is out of balance by; where it is zero, the step is solved. NeDO (Zhou et al.)
 * learns to drive that gradient down; this is the classical way they measure themselves against, vertex block
 * descent (Chen et al. 2024): visit each point in turn, hold every other point still, and move it by one Newton
 * step on G (a 3×3 solve: its own force and stiffness). One visit of every point is an iteration; a few iterations
 * a step leave some of the gradient behind, and that is the residual on the page.
 *
 * The material is stable Neo-Hookean (Smith et al. 2018, in Macklin and Müller's form): with F the deformation of a
 * tetrahedron, J = det F its change of volume,
 *
 *   Ψ = μ/2 (tr FᵀF − 3) + λ/2 (J − α)²,   α = 1 + μ/λ
 *
 * which is unstressed at rest and stays finite (and pushes back) however hard a tetrahedron is crushed, even turned
 * inside out. The 3×3 block that one tetrahedron adds to one point's stiffness is V (μ|r|² I + λ c cᵀ), r the point's
 * row of the rest shape's inverse and c = cof(F) r: the volume term's own second derivative cancels in a single
 * point's block, so the block is never indefinite and the Newton step needs no projection.
 */
import type { TetMesh } from './mesh';
import { volume } from './mesh';
import { contacts, type World } from './world';

export interface Material { E: number; nu: number; rho: number }
export interface Grab { id: number; pts: Uint32Array; k: Float64Array; off: Float64Array; target: [number, number, number] }

export const G = -9.81;
/** the floor: its stiffness (N/m a point), its friction, and the slip it allows before friction holds fully (m a step) */
export const FLOOR = { k: 3e4, mu: 0.6, slip: 1e-4 };
/** a finger's hold (N/m, the whole patch), and how far round its touch it holds (in ball radii) */
export const FINGER = { k: 300, reach: 0.42 };
/** the most one point may move in one visit (m): a guard against a wild Newton step, never reached in ordinary use */
const MAX_DX = 0.004;

export class Ball {
  readonly n: number; readonly nt: number;
  x: Float64Array; v: Float64Array;
  /** where each point was at the start of the step, and where inertia alone would take it */
  private xt: Float64Array; private y: Float64Array;
  readonly mass: Float64Array;
  /** each tetrahedron's rest volume, and the inverse of its rest shape (3×3, row-major) */
  private V: Float64Array; B: Float64Array;
  /** each point's tetrahedra: from adjStart[i], the tetrahedron, and the point's row r of its B (for the first point, minus the sum) */
  readonly adjStart: Uint32Array; private adjTet: Uint32Array; adjR: Float64Array;
  mu = 0; lambda = 0; alpha = 1;
  /** stiffness-proportional damping (s): 0 is none */
  damping = 0;
  grabs: Grab[] = [];
  private gk: Float64Array; private gt: Float64Array;
  t = 0;
  /** after each step: the residual (the gradient of G, N: root mean square over the points, and the largest) and how many tetrahedra are inside out */
  residual = 0; residualMax = 0; inverted = 0;

  /** the world it meets (else a flat floor at y = 0), and fingers given from outside (else its own grabs) */
  world: World | null = null;
  hold: { k: Float64Array; kt: Float64Array } | null = null;
  gravity = G; drag = 0;

  constructor(readonly mesh: TetMesh, mat: Material) {
    const { n, nt, tets: T, rest } = mesh;
    this.n = n; this.nt = nt;
    this.x = rest.slice(); this.v = new Float64Array(3 * n); this.xt = rest.slice(); this.y = rest.slice();
    this.mass = new Float64Array(n); this.V = new Float64Array(nt); this.B = new Float64Array(9 * nt);
    this.gk = new Float64Array(n); this.gt = new Float64Array(3 * n);
    const count = new Uint32Array(n + 1);
    for (let t = 0; t < nt; t++) {
      const a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
      const Dm = [rest[b] - rest[a], rest[c] - rest[a], rest[d] - rest[a], rest[b + 1] - rest[a + 1], rest[c + 1] - rest[a + 1], rest[d + 1] - rest[a + 1], rest[b + 2] - rest[a + 2], rest[c + 2] - rest[a + 2], rest[d + 2] - rest[a + 2]];
      const inv = inv3(Dm);
      this.B.set(inv, 9 * t);
      this.V[t] = volume(rest, T, t) / 6;
      for (let k = 0; k < 4; k++) { this.mass[T[4 * t + k]] += (mat.rho * this.V[t]) / 4; count[T[4 * t + k] + 1]++; }
    }
    for (let i = 0; i < n; i++) count[i + 1] += count[i];
    this.adjStart = count.slice(); this.adjTet = new Uint32Array(4 * nt); this.adjR = new Float64Array(12 * nt);
    const fill = count.slice(0, n);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 4; k++) {
      const i = T[4 * t + k], e = fill[i]++, B = this.B, o = 9 * t;
      this.adjTet[e] = t;
      // (r: the point's row of B; the first point's is minus the sum of the rows)
      const r = k === 0 ? [-(B[o] + B[o + 3] + B[o + 6]), -(B[o + 1] + B[o + 4] + B[o + 7]), -(B[o + 2] + B[o + 5] + B[o + 8])] : [B[o + 3 * (k - 1)], B[o + 3 * (k - 1) + 1], B[o + 3 * (k - 1) + 2]];
      this.adjR.set(r, 3 * e);
    }
    this.material(mat);
    this.V0 = this.V.slice(); this.mass0 = this.mass.slice();
  }
  private V0: Float64Array; private mass0: Float64Array; private mu0 = 0; private lambda0 = 0;
  /** its size against the mesh it was built as (growth): rest volumes and masses go with its cube; the rest shapes
   *  themselves (B) are whoever sets them (the crawl, which scales them); its stiffness goes with it */
  scale = 1;
  setScale(s: number) {
    if (s === this.scale) return;
    const s3 = s * s * s;
    for (let t = 0; t < this.nt; t++) this.V[t] = this.V0[t] * s3;
    for (let i = 0; i < this.n; i++) this.mass[i] = this.mass0[i] * s3;
    // (its own weight stresses it in proportion to its size: stiffer as it grows, so it sags no more than it did)
    this.mu = this.mu0 * s; this.lambda = this.lambda0 * s;
    this.scale = s;
  }

  material(m: Material) {
    this.mu0 = m.E / (2 * (1 + m.nu));
    this.lambda0 = (m.E * m.nu) / ((1 + m.nu) * (1 - 2 * m.nu));
    this.mu = this.mu0 * this.scale; this.lambda = this.lambda0 * this.scale;
    this.alpha = 1 + this.mu / this.lambda;
  }
  /** a new density (dialled): masses again, at its size now */
  density(rho: number, was: number) { const k = rho / was; for (let i = 0; i < this.n; i++) { this.mass0[i] *= k; this.mass[i] *= k; } }

  get weight(): number { let m = 0; for (let i = 0; i < this.n; i++) m += this.mass[i]; return -m * G; }

  /** at rest, its middle `height` above the floor, turned by the rotation matrix `rot` (row-major), still */
  reset(height: number, rot: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1]) {
    const r = this.mesh.rest;
    for (let i = 0; i < this.n; i++) {
      const p = [r[3 * i], r[3 * i + 1], r[3 * i + 2]];
      for (let c = 0; c < 3; c++) this.x[3 * i + c] = rot[3 * c] * p[0] + rot[3 * c + 1] * p[1] + rot[3 * c + 2] * p[2] + (c === 1 ? height : 0);
    }
    this.v.fill(0); this.t = 0; this.grabs = [];
  }

  /** take hold at world point `p`: the outside points near it, each held at its offset from the finger */
  grab(id: number, p: [number, number, number]): Grab {
    const reach = FINGER.reach * this.mesh.R, pts: number[] = [], ws: number[] = [];
    for (const i of this.mesh.surfPts) {
      const d = Math.hypot(this.x[3 * i] - p[0], this.x[3 * i + 1] - p[1], this.x[3 * i + 2] - p[2]);
      if (d < reach) { pts.push(i); ws.push((1 - (d * d) / (reach * reach)) ** 2); }
    }
    const sum = ws.reduce((a, b) => a + b, 0) || 1;
    const off = new Float64Array(3 * pts.length);
    pts.forEach((i, q) => { for (let c = 0; c < 3; c++) off[3 * q + c] = this.x[3 * i + c] - p[c]; });
    const g: Grab = { id, pts: Uint32Array.from(pts), k: Float64Array.from(ws.map((w) => (FINGER.k * w) / sum)), off, target: [p[0], p[1], p[2]] };
    this.release(id); this.grabs.push(g);
    return g;
  }
  release(id: number) { this.grabs = this.grabs.filter((g) => g.id !== id); }

  /** one step of `h` seconds, `iters` iterations */
  step(h: number, iters: number) {
    const { n, x, v, xt, y } = this;
    for (let i = 0; i < 3 * n; i++) { xt[i] = x[i]; y[i] = x[i] + h * v[i] + (i % 3 === 1 ? h * h * this.gravity : 0); x[i] = y[i]; }
    // (the fingers, gathered per point: their stiffness, and stiffness times where they hold it)
    this.gk.fill(0); this.gt.fill(0);
    if (this.hold) { this.gk.set(this.hold.k); this.gt.set(this.hold.kt); }
    for (const g of this.grabs) g.pts.forEach((i, q) => {
      this.gk[i] += g.k[q];
      for (let c = 0; c < 3; c++) this.gt[3 * i + c] += g.k[q] * (g.target[c] + g.off[3 * q + c]);
    });
    for (let it = 0; it < iters; it++) for (let i = 0; i < n; i++) this.visit(i, h, true);
    for (let i = 0; i < 3 * n; i++) v[i] = (x[i] - xt[i]) / h;
    this.t += h;
    // (what's left: the force each point is still out of balance by)
    let s = 0, mx = 0;
    for (let i = 0; i < n; i++) { const f = this.visit(i, h, false); s += f * f; if (f > mx) mx = f; }
    this.residual = Math.sqrt(s / n); this.residualMax = mx;
    let inv = 0;
    for (let t = 0; t < this.nt; t++) if (volume(x, this.mesh.tets, t) <= 0) inv++;
    this.inverted = inv;
  }

  /** point i's force and stiffness on G; moved by its Newton step if `move`; its force's size returned */
  private visit(i: number, h: number, move: boolean): number {
    const { x, xt, y, mass, adjStart, adjTet, adjR, B, V, mu, lambda, alpha } = this, T = this.mesh.tets;
    const o = 3 * i, xi = x[o], yi = x[o + 1], zi = x[o + 2];
    const mh = mass[i] / (h * h) + (mass[i] * this.drag) / h;
    const mi = mass[i] / (h * h), md = (mass[i] * this.drag) / h;
    let fx = -mi * (xi - y[o]) - md * (xi - xt[o]), fy = -mi * (yi - y[o + 1]) - md * (yi - xt[o + 1]), fz = -mi * (zi - y[o + 2]) - md * (zi - xt[o + 2]);
    let h00 = mh, h01 = 0, h02 = 0, h11 = mh, h12 = 0, h22 = mh;
    const kd = this.damping / h, dvx = xi - xt[o], dvy = yi - xt[o + 1], dvz = zi - xt[o + 2];
    for (let e = adjStart[i], end = adjStart[i + 1]; e < end; e++) {
      const t = adjTet[e], q = 9 * t;
      const a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
      const d1x = x[b] - x[a], d1y = x[b + 1] - x[a + 1], d1z = x[b + 2] - x[a + 2];
      const d2x = x[c] - x[a], d2y = x[c + 1] - x[a + 1], d2z = x[c + 2] - x[a + 2];
      const d3x = x[d] - x[a], d3y = x[d + 1] - x[a + 1], d3z = x[d + 2] - x[a + 2];
      // F's columns: f_k = d1 B[0][k] + d2 B[1][k] + d3 B[2][k]
      const B0 = B[q], B1 = B[q + 1], B2 = B[q + 2], B3 = B[q + 3], B4 = B[q + 4], B5 = B[q + 5], B6 = B[q + 6], B7 = B[q + 7], B8 = B[q + 8];
      const f0x = d1x * B0 + d2x * B3 + d3x * B6, f0y = d1y * B0 + d2y * B3 + d3y * B6, f0z = d1z * B0 + d2z * B3 + d3z * B6;
      const f1x = d1x * B1 + d2x * B4 + d3x * B7, f1y = d1y * B1 + d2y * B4 + d3y * B7, f1z = d1z * B1 + d2z * B4 + d3z * B7;
      const f2x = d1x * B2 + d2x * B5 + d3x * B8, f2y = d1y * B2 + d2y * B5 + d3y * B8, f2z = d1z * B2 + d2z * B5 + d3z * B8;
      // cof(F)'s columns: f1×f2, f2×f0, f0×f1; J = f0·(f1×f2)
      const c0x = f1y * f2z - f1z * f2y, c0y = f1z * f2x - f1x * f2z, c0z = f1x * f2y - f1y * f2x;
      const c1x = f2y * f0z - f2z * f0y, c1y = f2z * f0x - f2x * f0z, c1z = f2x * f0y - f2y * f0x;
      const c2x = f0y * f1z - f0z * f1y, c2y = f0z * f1x - f0x * f1z, c2z = f0x * f1y - f0y * f1x;
      const J = f0x * c0x + f0y * c0y + f0z * c0z;
      const rx = adjR[3 * e], ry = adjR[3 * e + 1], rz = adjR[3 * e + 2];
      const Frx = f0x * rx + f1x * ry + f2x * rz, Fry = f0y * rx + f1y * ry + f2y * rz, Frz = f0z * rx + f1z * ry + f2z * rz;
      const cx = c0x * rx + c1x * ry + c2x * rz, cy = c0y * rx + c1y * ry + c2y * rz, cz = c0z * rx + c1z * ry + c2z * rz;
      const Vt = V[t], s = lambda * (J - alpha);
      fx -= Vt * (mu * Frx + s * cx); fy -= Vt * (mu * Fry + s * cy); fz -= Vt * (mu * Frz + s * cz);
      if (move || kd > 0) {
        const m2 = Vt * mu * (rx * rx + ry * ry + rz * rz), l = Vt * lambda;
        const k00 = m2 + l * cx * cx, k01 = l * cx * cy, k02 = l * cx * cz, k11 = m2 + l * cy * cy, k12 = l * cy * cz, k22 = m2 + l * cz * cz;
        if (kd > 0) {
          fx -= kd * (k00 * dvx + k01 * dvy + k02 * dvz); fy -= kd * (k01 * dvx + k11 * dvy + k12 * dvz); fz -= kd * (k02 * dvx + k12 * dvy + k22 * dvz);
        }
        const kk = 1 + kd;
        h00 += kk * k00; h01 += kk * k01; h02 += kk * k02; h11 += kk * k11; h12 += kk * k12; h22 += kk * k22;
      }
    }
    // the floor and the grains: each pushes back once a point is inside it, and holds it from sliding in proportion
    const touch = (gap: number, nx: number, ny: number, nz: number) => {
      if (gap >= 0) return;
      const fn = -FLOOR.k * gap;
      fx += fn * nx; fy += fn * ny; fz += fn * nz;
      h00 += FLOOR.k * nx * nx; h01 += FLOOR.k * nx * ny; h02 += FLOOR.k * nx * nz; h11 += FLOOR.k * ny * ny; h12 += FLOOR.k * ny * nz; h22 += FLOOR.k * nz * nz;
      const dn = dvx * nx + dvy * ny + dvz * nz, tx = dvx - dn * nx, ty = dvy - dn * ny, tz = dvz - dn * nz, u = Math.hypot(tx, ty, tz);
      if (u > 0) { const kt = (FLOOR.mu * fn) / Math.max(u, FLOOR.slip); fx -= kt * tx; fy -= kt * ty; fz -= kt * tz; h00 += kt; h11 += kt; h22 += kt; }
    };
    if (this.world) contacts(this.world, xi, yi, zi, 0, touch);
    else touch(yi, 0, 1, 0);
    // the fingers
    const gk = this.gk[i];
    if (gk > 0) { fx += this.gt[o] - gk * xi; fy += this.gt[o + 1] - gk * yi; fz += this.gt[o + 2] - gk * zi; h00 += gk; h11 += gk; h22 += gk; }
    if (move) {
      // (the 3×3 solve, H symmetric)
      const A = h11 * h22 - h12 * h12, Bc = h02 * h12 - h01 * h22, C = h01 * h12 - h02 * h11;
      const det = h00 * A + h01 * Bc + h02 * C;
      if (Math.abs(det) > 1e-30) {
        const k = 1 / det, D = h00 * h22 - h02 * h02, Ec = h01 * h02 - h00 * h12, F = h00 * h11 - h01 * h01;
        let dx = (A * fx + Bc * fy + C * fz) * k, dy = (Bc * fx + D * fy + Ec * fz) * k, dz = (C * fx + Ec * fy + F * fz) * k;
        const l = Math.hypot(dx, dy, dz);
        if (l > MAX_DX) { const sc = MAX_DX / l; dx *= sc; dy *= sc; dz *= sc; }
        x[o] = xi + dx; x[o + 1] = yi + dy; x[o + 2] = zi + dz;
      }
    }
    return Math.hypot(fx, fy, fz);
  }

  /** each tetrahedron's strain energy density over Young's modulus (dimensionless), for colouring it */
  strain(out: Float32Array, E: number) {
    const { x, B, mu, lambda, alpha } = this, T = this.mesh.tets;
    for (let t = 0; t < this.nt; t++) {
      const q = 9 * t, a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
      const D = [x[b] - x[a], x[c] - x[a], x[d] - x[a], x[b + 1] - x[a + 1], x[c + 1] - x[a + 1], x[d + 1] - x[a + 1], x[b + 2] - x[a + 2], x[c + 2] - x[a + 2], x[d + 2] - x[a + 2]];
      const F = mul3(D, B.subarray(q, q + 9));
      let ic = 0; for (let k = 0; k < 9; k++) ic += F[k] * F[k];
      const J = det3(F);
      out[t] = (0.5 * mu * (ic - 3) + 0.5 * lambda * ((J - alpha) ** 2 - (1 - alpha) ** 2)) / E;
    }
  }

  /** the middle of the ball (the mean of its points, by mass) */
  centre(): [number, number, number] {
    let m = 0, cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < this.n; i++) { const w = this.mass[i]; m += w; cx += w * this.x[3 * i]; cy += w * this.x[3 * i + 1]; cz += w * this.x[3 * i + 2]; }
    return [cx / m, cy / m, cz / m];
  }
}

function inv3(m: ArrayLike<number>): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as number[];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}
function mul3(a: ArrayLike<number>, b: ArrayLike<number>): number[] {
  const o: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c]);
  return o;
}
function det3(m: number[]): number {
  return m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
}
