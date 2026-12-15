/**
 * Mote: NeDO, the Neural Deformable Optimizer (Zhou, Zhou, Cao, Macklin and Chen, 2026), as the creature's solver:
 * its pretrained network, and the step it drives, here on the CPU, as written in their released code
 * (github.com/zhojyu/nedo, Apache-2.0; the weights are its checkpoint 2026-12-05, see static/mote/NEDO-LICENSE.txt).
 * This copy is the reference: the tests run it, and the GPU's (gpu.ts) is checked against it.
 *
 * A step of backward Euler is the positions that make the incremental potential least (inertia, gravity, the
 * tetrahedra's elasticity, contact and friction). NeDO doesn't take a Newton step on it, or a block of one: it reads
 * the potential's gradient at every point, and its own last gradient and last move there, and a small graph network
 * says which way each point should go; one step size for the whole body (per axis), which the network also adjusts
 * every iteration, says how far. The move is clipped so no point passes into the floor or a grain, and that is one
 * iteration; the step is a fixed number of them. The network has never seen a tetrahedron (it was trained on cloth):
 * it sees only gradients, made scale-free by dividing by their root mean square.
 *
 *   features (9 a point)  gradient / rms, last gradient / rms, last move / step size   (each soft-clipped at ±10)
 *   encode                Linear 9→96, SiLU, Linear 96→96
 *   one graph block       x += Linear(mean over the point's neighbours of LayerNorm(x));  x += MLP(LayerNorm(x)), 96→384→96, GELU
 *   direction             tanh(Linear(SiLU(Linear(LayerNorm(x)))))           a unit-bounded move, 3 a point
 *   step size             log s += 2 tanh(z/2) − 1, z from the mean of LayerNorm(x) over the points (3, one per axis)
 *   move                  s · direction
 */
import type { Creature, Matter } from './creature';
import { contacts, type World } from './world';
import { coarsen, tinyNetwork, type Coarse, type Tiny } from './tiny';

/** the step: as nedo's config.yaml and the squishy ball's, but gravity lightened (in water) and a drag (the water) */
/** (NeDO ran at 1/300 s; at 1/120 s, the classical solver's step, it still cuts each step's residual 10–100× in fifteen iterations, and two steps a frame keep its time with ours. Friction 0.2, not their 0.6: in water a cell glides over the ground; what grips is its own glue, crawl.ts.) */
/** (maxLogScale: the most a point may move in one iteration is e^−5, 7 mm, about half a tetrahedron. Neither network
 * bounds it so for a body this size: tinyNeDO allows e^0.5, a metre and a half, for which it was seen to climb when
 * the body was in a state it hadn't learnt, and wreck it within a step) */
export const PHYS = { dt: 1 / 120, iterations: 15, gravity: 9.81 * 0.45, drag: 0.6, contactR: 0.002, contactK: 1000, friction: 0.6, frictionEps: 0.005, gamma: 0.85, query: 0.02, initialScale: 1e-4, minLogScale: -20, maxLogScale: -5 };

/** the network's tensors, in the order static/mote/nedo.bin has them (devtools/mote-weights.py) */
export const LAYOUT = [
  ['e0w', 96 * 9], ['e0b', 96], ['e2w', 96 * 96], ['e2b', 96],
  ['n1w', 96], ['n1b', 96], ['pw', 96 * 96], ['pb', 96], ['n2w', 96], ['n2b', 96],
  ['m0w', 384 * 96], ['m0b', 384], ['m2w', 96 * 384], ['m2b', 96],
  ['onw', 96], ['onb', 96], ['d0w', 96 * 96], ['d0b', 96], ['d2w', 3 * 96], ['d2b', 3],
  ['s0w', 96 * 96], ['s0b', 96], ['s2w', 3 * 96], ['s2b', 3],
] as const;
export type Weights = Record<(typeof LAYOUT)[number][0], Float32Array> & { all: Float32Array; offset: Record<string, number> };

export function parseWeights(buf: ArrayBuffer): Weights {
  const head = new DataView(buf);
  if (String.fromCharCode(head.getUint8(0), head.getUint8(1), head.getUint8(2), head.getUint8(3)) !== 'NEDO' || head.getUint32(4, true) !== 1) throw new Error('not a NeDO weights file');
  const n = head.getUint32(8, true), all = new Float32Array(buf.slice(12, 12 + 4 * n));
  const total = LAYOUT.reduce((s, [, k]) => s + k, 0);
  if (n !== total) throw new Error(`NeDO weights: ${n} floats, expected ${total}`);
  const w = { all, offset: {} } as unknown as Weights;
  let o = 0;
  for (const [name, k] of LAYOUT) { (w as Record<string, unknown>)[name] = all.subarray(o, o + k); w.offset[name] = o; o += k; }
  return w;
}

export const silu = (x: number) => x / (1 + Math.exp(-x));
export const softClip = (x: number) => 10 * Math.tanh(x / 10);
/** erf, Abramowitz and Stegun 7.1.26 (|error| < 1.5e-7): the GPU has none, so both use this */
export function erf(x: number): number {
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
}
export const gelu = (x: number) => 0.5 * x * (1 + erf(x * Math.SQRT1_2));

function linear(W: Float32Array, b: Float32Array, x: ArrayLike<number>, xo: number, nIn: number, out: Float32Array, oo: number, nOut: number, act?: (v: number) => number) {
  for (let o = 0; o < nOut; o++) {
    let s = b[o];
    const r = o * nIn;
    for (let i = 0; i < nIn; i++) s += W[r + i] * x[xo + i];
    out[oo + o] = act ? act(s) : s;
  }
}
function layerNorm(w: Float32Array, b: Float32Array, x: Float32Array, xo: number, out: Float32Array, oo: number) {
  let m = 0; for (let i = 0; i < 96; i++) m += x[xo + i];
  m /= 96;
  let v = 0; for (let i = 0; i < 96; i++) v += (x[xo + i] - m) ** 2;
  const k = 1 / Math.sqrt(v / 96 + 1e-5);
  for (let i = 0; i < 96; i++) out[oo + i] = (x[xo + i] - m) * k * w[i] + b[i];
}

/** the network over every point: features in (9 a point), directions out (3 a point); the step size's log updated in place */
export function network(w: Weights, n: number, nbrStart: Uint32Array, nbr: Uint32Array, feat: Float32Array, logScale: Float64Array, dir: Float32Array) {
  const h1 = new Float32Array(96), h = new Float32Array(96 * n), a = new Float32Array(96 * n), m = new Float32Array(96);
  const x = new Float32Array(96), y = new Float32Array(96), t = new Float32Array(384), N = new Float32Array(96), mean = new Float32Array(96), d1 = new Float32Array(96);
  for (let v = 0; v < n; v++) {
    linear(w.e0w, w.e0b, feat, 9 * v, 9, h1, 0, 96, silu);
    linear(w.e2w, w.e2b, h1, 0, 96, h, 96 * v, 96);
    layerNorm(w.n1w, w.n1b, h, 96 * v, a, 96 * v);
  }
  for (let v = 0; v < n; v++) {
    m.fill(0);
    const s0 = nbrStart[v], s1 = nbrStart[v + 1];
    for (let e = s0; e < s1; e++) { const o = 96 * nbr[e]; for (let i = 0; i < 96; i++) m[i] += a[o + i]; }
    for (let i = 0; i < 96; i++) m[i] /= s1 - s0;
    linear(w.pw, w.pb, m, 0, 96, x, 0, 96);
    for (let i = 0; i < 96; i++) x[i] += h[96 * v + i];
    layerNorm(w.n2w, w.n2b, x, 0, y, 0);
    linear(w.m0w, w.m0b, y, 0, 96, t, 0, 384, gelu);
    linear(w.m2w, w.m2b, t, 0, 384, y, 0, 96);
    for (let i = 0; i < 96; i++) x[i] += y[i];
    layerNorm(w.onw, w.onb, x, 0, N, 0);
    for (let i = 0; i < 96; i++) mean[i] += N[i] / n;
    linear(w.d0w, w.d0b, N, 0, 96, d1, 0, 96, silu);
    linear(w.d2w, w.d2b, d1, 0, 96, dir, 3 * v, 3, Math.tanh);
  }
  const s1 = new Float32Array(96), z = new Float32Array(3);
  linear(w.s0w, w.s0b, mean, 0, 96, s1, 0, 96, silu);
  linear(w.s2w, w.s2b, s1, 0, 96, z, 0, 3);
  for (let c = 0; c < 3; c++) logScale[c] = Math.min(PHYS.maxLogScale, Math.max(PHYS.minLogScale, logScale[c] + 2 * Math.tanh(z[c] / 2) - 1));
}

/** fingers: for each point held, its spring's stiffness, and stiffness times where it is held to */
export interface Hold { k: Float64Array; kt: Float64Array }

/** the creature and its world, stepped on the CPU (the reference) */
export class CpuNedo {
  readonly n: number;
  x: Float64Array; v: Float64Array; prevV: Float64Array;
  /** the history the network carries from iteration to iteration and step to step */
  lastGrad: Float64Array; lastUpdate: Float64Array; logScale = new Float64Array(3).fill(Math.log(PHYS.initialScale));
  hold: Hold;
  mu: number; lambda: number; alpha: number;
  /** the gradient's root mean square at the start and the end of the last step (N) */
  residualStart = 0; residual = 0;
  private g: Float64Array; private inertial: Float64Array; private cand: Float64Array;

  /** (for tinyNeDO: the coarse graph) */
  private coarse: Coarse | null = null;
  constructor(readonly c: Creature, readonly world: World, readonly w: Weights | Tiny, matter: Matter) {
    if ('kind' in w) this.coarse = coarsen(c.mesh.n, c.nbrStart, c.nbr);
    const n = (this.n = c.mesh.n);
    this.x = new Float64Array(3 * n); this.v = new Float64Array(3 * n); this.prevV = new Float64Array(3 * n);
    this.lastGrad = new Float64Array(3 * n); this.lastUpdate = new Float64Array(3 * n);
    this.g = new Float64Array(3 * n); this.inertial = new Float64Array(3 * n); this.cand = new Float64Array(3 * n);
    this.hold = { k: new Float64Array(n), kt: new Float64Array(3 * n) };
    // (Lamé, with nedo's shift: λ + μ, so the stable Neo-Hookean's Poisson ratio is the one asked for)
    this.mu = matter.E / (2 * (1 + matter.nu));
    this.lambda = (matter.E * matter.nu) / ((1 + matter.nu) * (1 - 2 * matter.nu)) + this.mu;
    this.alpha = 1 + this.mu / this.lambda;
  }

  /** put it at `at`, still */
  place(at: [number, number, number]) {
    const r = this.c.mesh.rest;
    for (let i = 0; i < this.n; i++) for (let k = 0; k < 3; k++) this.x[3 * i + k] = r[3 * i + k] + at[k];
    this.v.fill(0); this.prevV.fill(0); this.lastGrad.fill(0); this.lastUpdate.fill(0); this.logScale.fill(Math.log(PHYS.initialScale));
  }

  step(iterations = PHYS.iterations) {
    const { n, x, v, prevV, inertial, cand } = this, dt = PHYS.dt, gs = PHYS.gravity * dt * dt;
    // the prediction: where it coasts to, and (nedo's 'adaptive' start) as much of gravity's pull as it is now feeling
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const o = 3 * i + k;
      inertial[o] = x[o] + dt * v[o];
      cand[o] = inertial[o] - (k === 1 ? Math.min(gs, Math.max(0, (prevV[o] - v[o]) * dt)) : 0);
    }
    this.truncate(x, cand, cand);
    for (let it = 0; it < iterations; it++) {
      const rms = this.gradient(cand);
      if (it === 0) this.residualStart = rms;
      const feat = this.features(rms), dir = new Float32Array(3 * n);
      if ('kind' in this.w) tinyNetwork(this.w, this.coarse!, n, this.c.nbrStart, this.c.nbr, feat, this.logScale, dir);
      else network(this.w, n, this.c.nbrStart, this.c.nbr, feat, this.logScale, dir);
      const s = this.logScale.map(Math.exp), prop = new Float64Array(3 * n);
      for (let o = 0; o < 3 * n; o++) prop[o] = cand[o] + s[o % 3] * dir[o];
      this.truncate(cand, prop, prop);
      for (let o = 0; o < 3 * n; o++) { this.lastUpdate[o] = prop[o] - cand[o]; this.lastGrad[o] = this.g[o]; cand[o] = prop[o]; }
    }
    this.residual = this.gradient(cand);
    for (let o = 0; o < 3 * n; o++) { prevV[o] = v[o]; v[o] = (cand[o] - x[o]) / dt; x[o] = cand[o]; }
  }

  features(rms: number): Float32Array {
    const f = new Float32Array(9 * this.n), r = Math.max(rms, 1e-30), s = this.logScale.map(Math.exp);
    for (let i = 0; i < this.n; i++) for (let k = 0; k < 3; k++) {
      f[9 * i + k] = softClip(this.g[3 * i + k] / r);
      f[9 * i + 3 + k] = softClip(this.lastGrad[3 * i + k] / r);
      f[9 * i + 6 + k] = softClip(this.lastUpdate[3 * i + k] / Math.max(s[k], 1e-30));
    }
    return f;
  }

  /** the incremental potential's gradient at `p` (into this.g); its root mean square returned */
  gradient(p: Float64Array): number {
    const { n, c, x, inertial, g, mu, lambda, alpha, hold } = this, T = c.mesh.tets, dt = PHYS.dt;
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const o = 3 * i, m = c.mass[i], k1 = m / (dt * dt), kd = (m * PHYS.drag) / dt;
      let gx = k1 * (p[o] - inertial[o]) + kd * (p[o] - x[o]);
      let gy = k1 * (p[o + 1] - inertial[o + 1]) + kd * (p[o + 1] - x[o + 1]) + PHYS.gravity * m;
      let gz = k1 * (p[o + 2] - inertial[o + 2]) + kd * (p[o + 2] - x[o + 2]);
      for (let e = c.adjStart[i]; e < c.adjStart[i + 1]; e++) {
        const t = c.adjTet[e], [ex, ey, ez] = tetForce(p, T, c.B, t, c.adjR[3 * e], c.adjR[3 * e + 1], c.adjR[3 * e + 2], mu, lambda, alpha);
        gx += c.V[t] * ex; gy += c.V[t] * ey; gz += c.V[t] * ez;
      }
      // contact and friction (nedo/energy/contact.py), against the floor and each grain near
      contacts(this.world, p[o], p[o + 1], p[o + 2], PHYS.contactR, (gap, nx, ny, nz) => {
        const pen = Math.max(PHYS.contactR - gap, 0);
        if (pen <= 0) return;
        const load = PHYS.contactK * (pen / PHYS.contactR) * pen;
        gx -= load * nx; gy -= load * ny; gz -= load * nz;
        const [fx, fy, fz] = frictionGrad(p[o] - x[o], p[o + 1] - x[o + 1], p[o + 2] - x[o + 2], nx, ny, nz, PHYS.friction * load, PHYS.frictionEps * dt);
        gx += fx; gy += fy; gz += fz;
      });
      if (hold.k[i] > 0) { gx += hold.k[i] * p[o] - hold.kt[o]; gy += hold.k[i] * p[o + 1] - hold.kt[o + 1]; gz += hold.k[i] * p[o + 2] - hold.kt[o + 2]; }
      g[o] = gx; g[o + 1] = gy; g[o + 2] = gz;
      ss += gx * gx + gy * gy + gz * gz;
    }
    return Math.sqrt(ss / (3 * n));
  }

  /** each point's move from `from` toward `to`, cut short of the floor and the grains (into `out`) */
  truncate(from: Float64Array, to: Float64Array, out: Float64Array) {
    for (let i = 0; i < this.n; i++) {
      const o = 3 * i, dx = to[o] - from[o], dy = to[o + 1] - from[o + 1], dz = to[o + 2] - from[o + 2];
      let t = 1;
      contacts(this.world, from[o], from[o + 1], from[o + 2], PHYS.query, (gap, nx, ny, nz) => {
        const dn = dx * nx + dy * ny + dz * nz;
        if (gap > 0 && dn < 0) t = Math.min(t, (PHYS.gamma * gap) / -dn);
      });
      out[o] = from[o] + t * dx; out[o + 1] = from[o + 1] + t * dy; out[o + 2] = from[o + 2] + t * dz;
    }
  }
}

/** one tetrahedron's force on one of its points, over its volume: μ F r + λ (J − α) cof(F) r */
export function tetForce(x: ArrayLike<number>, T: Uint32Array, B: ArrayLike<number>, t: number, rx: number, ry: number, rz: number, mu: number, lambda: number, alpha: number): [number, number, number] {
  const q = 9 * t, a = 3 * T[4 * t], b = 3 * T[4 * t + 1], c = 3 * T[4 * t + 2], d = 3 * T[4 * t + 3];
  const d1x = x[b] - x[a], d1y = x[b + 1] - x[a + 1], d1z = x[b + 2] - x[a + 2];
  const d2x = x[c] - x[a], d2y = x[c + 1] - x[a + 1], d2z = x[c + 2] - x[a + 2];
  const d3x = x[d] - x[a], d3y = x[d + 1] - x[a + 1], d3z = x[d + 2] - x[a + 2];
  const f0x = d1x * B[q] + d2x * B[q + 3] + d3x * B[q + 6], f0y = d1y * B[q] + d2y * B[q + 3] + d3y * B[q + 6], f0z = d1z * B[q] + d2z * B[q + 3] + d3z * B[q + 6];
  const f1x = d1x * B[q + 1] + d2x * B[q + 4] + d3x * B[q + 7], f1y = d1y * B[q + 1] + d2y * B[q + 4] + d3y * B[q + 7], f1z = d1z * B[q + 1] + d2z * B[q + 4] + d3z * B[q + 7];
  const f2x = d1x * B[q + 2] + d2x * B[q + 5] + d3x * B[q + 8], f2y = d1y * B[q + 2] + d2y * B[q + 5] + d3y * B[q + 8], f2z = d1z * B[q + 2] + d2z * B[q + 5] + d3z * B[q + 8];
  const c0x = f1y * f2z - f1z * f2y, c0y = f1z * f2x - f1x * f2z, c0z = f1x * f2y - f1y * f2x;
  const c1x = f2y * f0z - f2z * f0y, c1y = f2z * f0x - f2x * f0z, c1z = f2x * f0y - f2y * f0x;
  const c2x = f0y * f1z - f0z * f1y, c2y = f0z * f1x - f0x * f1z, c2z = f0x * f1y - f0y * f1x;
  const p = lambda * (f0x * c0x + f0y * c0y + f0z * c0z - alpha);
  return [
    mu * (f0x * rx + f1x * ry + f2x * rz) + p * (c0x * rx + c1x * ry + c2x * rz),
    mu * (f0y * rx + f1y * ry + f2y * rz) + p * (c0y * rx + c1y * ry + c2y * rz),
    mu * (f0z * rx + f1z * ry + f2z * rz) + p * (c0z * rx + c1z * ry + c2z * rz),
  ];
}

/** nedo's smoothed Coulomb friction: the gradient of its work for slip (rx, ry, rz) under `load` */
export function frictionGrad(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number, load: number, eps: number): [number, number, number] {
  const rn = rx * nx + ry * ny + rz * nz, tx = rx - rn * nx, ty = ry - rn * ny, tz = rz - rn * nz;
  const d = Math.hypot(tx, ty, tz);
  if (d <= 0) return [0, 0, 0];
  const ratio = Math.min(d / eps, 1), der = d < eps ? load * ratio * (2 - ratio) : load;
  return [(der * tx) / d, (der * ty) / d, (der * tz) / d];
}
