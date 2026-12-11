/**
 * Mote: the body as a sack of liquid, not a jelly. Two speeds, after the reference films:
 *
 * - Skin tension. The outside pulls itself in, as a membrane does: every surface triangle wants less area, so each
 *   of its points is pulled by γ ∂A/∂x (the area's gradient). Quick to act: a squash springs back in a moment, and
 *   left alone the body rounds itself into a drop, flattened by its own weight as far as the tension allows.
 * - Flow. Each tetrahedron's rest shape gives way, slowly, to the shape it is held in (a Maxwell body): with F = R S
 *   its deformation, the rest shape takes on S^(dt/τ), volume kept. A quick poke is elastic and comes straight
 *   back; a pull held for longer than τ stays, as an arm, a strand, a slump, until the skin draws it in again.
 *   Rotation alone changes nothing: only stretch flows.
 *
 * Both act through what the solvers already take: the skin as finger springs (the hold arrays), the flow as rest
 * shapes (B, and each point's rows of it), as the crawl's do.
 */
import type { TetMesh } from './mesh';

export const FLOW = {
  /** skin tension (N/m, in the simulation's frame) */
  gamma: 35,
  /** the stiffness the skin's pull is given to the solver with (N/m a point): it steadies it (0: explicit) */
  skinK: 150,
  /** how long the rest shape takes to give way to a held shape (s); Infinity: a jelly */
  tau: 0.6,
  /** below this stretch (log, isochoric) it does not flow: a body at rest keeps its shape */
  yield: 0.02,
  /** the stuff itself: softer than the jelly (5 kPa), and nearly incompressible, as a liquid is */
  E: 2500, nu: 0.4925,
  /** its Poisson's ratio on the networks (tinyNeDO, NeDO): at 0.4925 its bulk stiffness is eight times any they were
   *  trained on, and an arm held drawn out diverges in a second; at 0.45 it holds (devtools/mote-flow.mjs SOLVER=tiny) */
  netNu: 0.45,
  /** the liquid's pressure against its skin: the tension's own (⅔ γ A / V, which balances it on a round drop, so the
   *  elastic body carries only the change of shape, not the squeeze), and this much more per part of volume lost
   *  (Pa), holding the volume the skin would squeeze out of a body only nearly incompressible. 0: no pressure */
  bulk: 20000,
  /** whether to press back at all */
  pressure: true,
};

export class Flow {
  private readonly area: Float64Array; private y: Float64Array | null = null;
  /** its rest volume (m³), and the pressure taken at the last skin() (Pa) */
  readonly V0: number; p = 0;
  constructor(readonly mesh: TetMesh) { this.area = new Float64Array(mesh.surf.length / 3); this.V0 = enclosed(mesh, mesh.rest); }

  /** the liquid's pressure (Pa) for the skin at x: the tension's own, and the volume's, at a size `scale` (lengths) */
  pressure(x: ArrayLike<number>, scale = 1): number {
    if (!FLOW.pressure) return 0;
    const S = this.mesh.surf; let A = 0;
    for (let t = 0; t < S.length / 3; t++) {
      const a = 3 * S[3 * t], b = 3 * S[3 * t + 1], c = 3 * S[3 * t + 2];
      const e1 = [x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]], e2 = [x[c] - x[a], x[c + 1] - x[a + 1], x[c + 2] - x[a + 2]];
      A += 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
    }
    const V = Math.max(enclosed(this.mesh, x), 1e-12), V0 = this.V0 * scale * scale * scale;
    return (2 / 3) * FLOW.gamma * scale * A / V + FLOW.bulk * (V0 / V - 1);
  }

  /** the skin's pull, added to finger springs k, kt (as hand.springs does): at the positions x */
  skin(x: ArrayLike<number>, k: Float64Array, kt: Float64Array, scale = 1, v?: ArrayLike<number>, dt = 0) {
    // (the pull taken where the skin is coasting to, if its velocity is given, and held there: a step of the solver
    //  starts from that guess too, so the two agree, and neither drags the body's motion nor feeds a quiver)
    if (v && dt > 0) { const y = this.y ?? (this.y = new Float64Array(x.length)); for (let o = 0; o < x.length; o++) y[o] = x[o] + v[o] * dt; x = y; }
    const S = this.mesh.surf, g = FLOW.gamma * scale, ks = FLOW.skinK * scale, f = new Float64Array(x.length);
    const P = (this.p = this.pressure(x, scale));
    for (let t = 0; t < S.length / 3; t++) {
      const a = 3 * S[3 * t], b = 3 * S[3 * t + 1], c = 3 * S[3 * t + 2];
      const e1 = [x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]], e2 = [x[c] - x[a], x[c + 1] - x[a + 1], x[c + 2] - x[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      this.area[t] = 0.5 * l;
      if (l < 1e-14) continue;
      const u = [n[0] / l, n[1] / l, n[2] / l];
      // (the pressure's push: P ∂V/∂p, a sixth of the triangle's doubled-area normal at each of its points)
      for (const p of [a, b, c]) { f[p] += (P * n[0]) / 6; f[p + 1] += (P * n[1]) / 6; f[p + 2] += (P * n[2]) / 6; }
      // ∂A/∂p = ½ n̂ × (the edge opposite p, in winding order)
      for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
        const e = [x[r] - x[q], x[r + 1] - x[q + 1], x[r + 2] - x[q + 2]];
        f[p] -= 0.5 * g * (u[1] * e[2] - u[2] * e[1]);
        f[p + 1] -= 0.5 * g * (u[2] * e[0] - u[0] * e[2]);
        f[p + 2] -= 0.5 * g * (u[0] * e[1] - u[1] * e[0]);
      }
    }
    for (const i of this.mesh.surfPts) {
      k[i] += ks;
      for (let c = 0; c < 3; c++) kt[3 * i + c] += ks * x[3 * i + c] + f[3 * i + c];
    }
  }

  /** let the rest shapes B give way toward the shapes held now, over dt (s); and each point's rows of them (adjR,
   *  from adjStart, as the solvers keep them). Returns how many flowed. */
  flow(x: ArrayLike<number>, B: Float64Array, adjR: Float64Array, adjStart: ArrayLike<number>, dt: number): number {
    if (!(FLOW.tau < Infinity)) return 0;
    const T = this.mesh.tets, nt = this.mesh.nt, a = Math.min(1, dt / FLOW.tau);
    let moved = 0;
    const F = new Float64Array(9), C = new Float64Array(9), V = new Float64Array(9), w = new Float64Array(3), M = new Float64Array(9);
    for (let t = 0; t < nt; t++) {
      const p = T.subarray(4 * t, 4 * t + 4), o = 9 * t;
      const D = [0, 1, 2].map((q) => [x[3 * p[q + 1]] - x[3 * p[0]], x[3 * p[q + 1] + 1] - x[3 * p[0] + 1], x[3 * p[q + 1] + 2] - x[3 * p[0] + 2]]);
      // F = Ds B (Ds: the edges now, as columns)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) F[3 * r + c] = D[0][r] * B[o + c] + D[1][r] * B[o + 3 + c] + D[2][r] * B[o + 6 + c];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] = F[r] * F[c] + F[3 + r] * F[3 + c] + F[6 + r] * F[6 + c];
      eig3(C, V, w);
      // S's stretches σ = √w, their isochoric logs; flow only past the yield
      const ls = [0, 1, 2].map((q) => 0.5 * Math.log(Math.max(w[q], 1e-12)));
      const mean = (ls[0] + ls[1] + ls[2]) / 3;
      const dev = ls.map((v) => v - mean);
      const big = Math.max(Math.abs(dev[0]), Math.abs(dev[1]), Math.abs(dev[2]));
      if (big < FLOW.yield) continue;
      const k = (a * (big - FLOW.yield)) / big;
      // B ← B · S^(−k) (isochoric): M = V diag(e^(−k dev)) Vᵀ
      const s = dev.map((v) => Math.exp(-k * v));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[3 * r + c] = V[3 * r] * s[0] * V[3 * c] + V[3 * r + 1] * s[1] * V[3 * c + 1] + V[3 * r + 2] * s[2] * V[3 * c + 2];
      const b = B.slice(o, o + 9);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) B[o + 3 * r + c] = b[3 * r] * M[c] + b[3 * r + 1] * M[3 + c] + b[3 * r + 2] * M[6 + c];
      moved++;
    }
    if (moved) rows(this.mesh, B, adjR, adjStart);
    return moved;
  }

  /** the skin's area now (from the last skin()) */
  get skinArea(): number { let s = 0; for (const v of this.area) s += v; return s; }
}

/** each point's row of its tetrahedra's B, in the order the solvers keep them (the first point's: minus the sum) */
export function rows(mesh: TetMesh, B: Float64Array, adjR: Float64Array, adjStart: ArrayLike<number>) {
  const T = mesh.tets, fill = Array.from(adjStart).slice(0, mesh.n);
  for (let t = 0; t < mesh.nt; t++) for (let q = 0; q < 4; q++) {
    const e = fill[T[4 * t + q]]++, o = 9 * t;
    if (q === 0) for (let c = 0; c < 3; c++) adjR[3 * e + c] = -(B[o + c] + B[o + 3 + c] + B[o + 6 + c]);
    else for (let c = 0; c < 3; c++) adjR[3 * e + c] = B[o + 3 * (q - 1) + c];
  }
}

/** the volume a closed skin holds (m³), at positions x */
export function enclosed(mesh: TetMesh, x: ArrayLike<number>): number {
  const S = mesh.surf; let v = 0;
  for (let t = 0; t < S.length / 3; t++) {
    const a = 3 * S[3 * t], b = 3 * S[3 * t + 1], c = 3 * S[3 * t + 2];
    v += x[a] * (x[b + 1] * x[c + 2] - x[b + 2] * x[c + 1]) - x[a + 1] * (x[b] * x[c + 2] - x[b + 2] * x[c]) + x[a + 2] * (x[b] * x[c + 1] - x[b + 1] * x[c]);
  }
  return v / 6;
}

/** a symmetric 3×3's eigenvectors (V's columns) and values (w), by Jacobi rotations */
function eig3(A: Float64Array, V: Float64Array, w: Float64Array) {
  const a = Array.from(A);
  V.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  for (let sweep = 0; sweep < 12; sweep++) {
    const off = a[1] * a[1] + a[2] * a[2] + a[5] * a[5];
    if (off < 1e-22) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const apq = a[3 * p + q];
      if (Math.abs(apq) < 1e-300) continue;
      const th = (a[3 * q + q] - a[3 * p + p]) / (2 * apq);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[3 * k + p], akq = a[3 * k + q]; a[3 * k + p] = c * akp - s * akq; a[3 * k + q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[3 * p + k], aqk = a[3 * q + k]; a[3 * p + k] = c * apk - s * aqk; a[3 * q + k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = V[3 * k + p], vkq = V[3 * k + q]; V[3 * k + p] = c * vkp - s * vkq; V[3 * k + q] = s * vkp + c * vkq; }
    }
  }
  w[0] = a[0]; w[1] = a[4]; w[2] = a[8];
}

/**
 * Oozing: its own way of moving, as the films show it: an arm grows out ahead, its tip takes hold of the ground,
 * the rear lets go, and the body flows into the arm. Nothing moves its middle: the arm grows by its rest shapes
 * stretching along the way (volume kept), the rear by its shortening, and the ground's grip, held at one end then
 * the other, turns those changes of shape into going. The flow then keeps what the arm has made, and the skin rounds
 * it again behind.
 */
export const OOZE = {
  /** a cycle (s); the share of it spent reaching (the rest pulling) */
  period: 1.6, reach: 0.55,
  /** how fast the front stretches and the rear shortens while they work (log strain a second) */
  stretch: 4, shorten: 1.8,
  /** the grip: stiffness (N/m a point), the pull it holds before slipping (N a point), how near the ground counts */
  glueK: 400, glueF: 0.5, touch: 0.004,
  /** where the front and rear begin (body radii from the middle, along the way) */
  front: 0.1, rear: -0.1,
  /** how narrow the arm is (body radii across the way: the stretch falls off as a bell of this width) */
  narrow: 0.45,
};

export class Ooze {
  /** the way it is going (x, z, unit), or null: still */
  dir: [number, number] | null = [1, 0];
  t = 0;
  readonly glue = new Map<number, [number, number, number]>();
  slips = 0;
  /** the last step's middle (m, as x), whether it was reaching, and its rate of reshaping (log strain, signed) */
  last = { centre: [0, 0, 0], reaching: true, rate: 0 };
  constructor(readonly mesh: TetMesh, readonly R: number) {}

  /** one step: rest shapes (B, adjR) changed, the grip added to finger springs (k, kt); gap(x, y, z) how far a point
   *  is from the ground or a grain (m). reshape false: the grip only (the GPU reshapes, from `last`) */
  step(dt: number, x: ArrayLike<number>, B: Float64Array, adjR: Float64Array, adjStart: ArrayLike<number>, k: Float64Array, kt: Float64Array, gap: (x: number, y: number, z: number) => number, reshape = true, pull: [number, number] | null = null) {
    const { mesh } = this, n = mesh.n, T = mesh.tets;
    const dir = pull ?? this.dir;
    if (!dir) { this.glue.clear(); return; }
    if (!pull) this.t += dt;
    const ph = (this.t % OOZE.period) / OOZE.period, reaching = !!pull || ph < OOZE.reach;
    const C = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) C[c] += x[3 * i + c] / n;
    const d = [dir[0], 0, dir[1]];
    const along = (i: number) => ((x[3 * i] - C[0]) * d[0] + (x[3 * i + 2] - C[2]) * d[2]) / this.R;
    // the grip: reaching, the rear holds; pulling, the front
    const want = new Set<number>();
    for (const i of mesh.surfPts) {
      const a = along(i);
      if (!(reaching ? a < OOZE.rear : a > OOZE.front)) continue;
      const low = gap(x[3 * i], x[3 * i + 1], x[3 * i + 2]) < OOZE.touch;
      if (low) want.add(i);
    }
    for (const i of [...this.glue.keys()]) if (!want.has(i)) this.glue.delete(i);
    for (const i of want) if (!this.glue.has(i)) this.glue.set(i, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]);
    for (const [i, A] of this.glue) {
      const dx = [x[3 * i] - A[0], 0, x[3 * i + 2] - A[2]], l = Math.hypot(dx[0], dx[2]), lim = (pull ? 5 : 1)*OOZE.glueF / OOZE.glueK;
      // (pulled past what it holds: the anchor slips after the point, as skin dragged over the ground)
      if (l > lim) { A[0] = x[3 * i] - (dx[0] * lim) / l; A[2] = x[3 * i + 2] - (dx[2] * lim) / l; this.slips++; }
      k[i] += OOZE.glueK; kt[3 * i] += OOZE.glueK * A[0]; kt[3 * i + 1] += OOZE.glueK * x[3 * i + 1]; kt[3 * i + 2] += OOZE.glueK * A[2];
    }
    // While held, the finger supplies the strain. The rear contacts can still slip or lift.
    if (pull) return;
    // the shape: reaching, the front stretches along the way; pulling, the rear shortens along it
    const rate = reaching ? OOZE.stretch : -OOZE.shorten;
    this.last = { centre: C, reaching, rate };
    if (!reshape) return;
    const F = new Float64Array(9), b = new Float64Array(9);
    for (let t = 0; t < mesh.nt; t++) {
      let a = 0, sx = 0, sz = 0; for (let q = 0; q < 4; q++) { const i = T[4 * t + q]; a += along(i) / 4; sx += x[3 * i] / 4; sz += x[3 * i + 2] / 4; }
      let w = reaching ? Math.max(0, Math.min(1, (a - OOZE.front) / 0.6)) : Math.max(0, Math.min(1, (OOZE.rear - a) / 0.6));
      // (the arm: narrow across the way; the rear shortens across all of it)
      if (reaching && w > 0) { const lat = ((sx - C[0]) * -d[2] + (sz - C[2]) * d[0]) / this.R; w *= Math.exp(-((lat / OOZE.narrow) ** 2)); }
      if (w <= 0) continue;
      const o = 9 * t, p = T.subarray(4 * t, 4 * t + 4);
      const D = [0, 1, 2].map((q) => [x[3 * p[q + 1]] - x[3 * p[0]], x[3 * p[q + 1] + 1] - x[3 * p[0] + 1], x[3 * p[q + 1] + 2] - x[3 * p[0] + 2]]);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) F[3 * r + c] = D[0][r] * B[o + c] + D[1][r] * B[o + 3 + c] + D[2][r] * B[o + 6 + c];
      // the way, in the tetrahedron's rest frame (Fᵀ d, near enough its rotation's inverse)
      const m = [F[0] * d[0] + F[3] * d[1] + F[6] * d[2], F[1] * d[0] + F[4] * d[1] + F[7] * d[2], F[2] * d[0] + F[5] * d[1] + F[8] * d[2]];
      const ml = Math.hypot(m[0], m[1], m[2]); if (ml < 1e-9) continue;
      for (let c = 0; c < 3; c++) m[c] /= ml;
      // B ← B (I − δ E), E = m mᵀ − (I − m mᵀ)/2: longer along m, narrower across, volume kept (to first order)
      const del = rate * dt * w;
      b.set(B.subarray(o, o + 9));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let q = 0; q < 3; q++) { const E = 1.5 * m[q] * m[c] - (q === c ? 0.5 : 0); s += b[3 * r + q] * ((q === c ? 1 : 0) - del * E); }
        B[o + 3 * r + c] = s;
      }
    }
    rows(mesh, B, adjR, adjStart);
  }
}
