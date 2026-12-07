/**
 * Mote: tinyNeDO v2 (wrong-nebula/tinyNeDO, Apache-2.0; a distillation of NeDO: see static/mote/TINYNEDO-NOTICE.txt)
 * as a third solver, on the CPU here (the reference, which the GPU's is checked against) and in gpu.ts.
 *
 * The same step as NeDO's, the same nine features a point (gradient and last gradient over their root mean square,
 * last move over the step size, soft-clipped), and the same outputs (a unit-bounded direction a point, a step size
 * a body, per axis); but a network a tenth the size (11,272 weights against 113,574), 32 wide, and a coarse graph
 * beside the fine one: the points are gathered into clusters of about sixteen, and two hops over the clusters' own
 * graph carry a message across the body in one iteration that the fine graph's single hop would take many to.
 * It was trained (self-supervised, on the incremental potential) on cloth and on Neo-Hookean tetrahedra, which our
 * creature is.
 *
 *   encode    h0 = Linear 32→32 (SiLU (Linear 9→32 (features)));  v = LayerNorm(h0) (with its affine)
 *   coarse    per cluster the mean of v; two hops over the cluster graph (mean, Linear, SiLU; mean, Linear);
 *             added to h0 of each of the cluster's points
 *   update    r = h0 + Linear(mean of v over the point's neighbours);  h = r + MLP(LayerNorm(r)), 32→64→32, GELU
 *   out       direction tanh(Linear(SiLU(Linear(LayerNorm(h))))) ; step size log s += 2 tanh(z/2) − 1 from the mean
 *             of LayerNorm(h), clamped to [−11.5, 0.5]
 */
import { gelu, PHYS, silu } from './nedo';

export const TW = 32, TH = 64;
/** where each tensor starts in the weights (input-major: W[k·out + o]) */
export const TOFF = {
  w1: 0, b1: 384, w2: 416, b2: 1440, g1: 1472, be1: 1504, pw: 1536, pb: 2560, w3: 2592, b3: 4640, w4: 4704, b4: 6752,
  d1w: 6784, d1b: 7808, d2w: 7840, d2b: 7968, s1w: 7972, s1b: 8996, s2w: 9028, s2b: 9156, c1w: 9160, c1b: 10184, c2w: 10216, c2b: 11240,
} as const;
export const TINY = { floats: 11272, iterations: 8, minLog: -11.5, maxLog: 0.5, cluster: 16 };

export interface Tiny { kind: 'tiny'; all: Float32Array }
export function parseTiny(buf: ArrayBuffer): Tiny {
  if (buf.byteLength !== 4 * TINY.floats) throw new Error(`tinyNeDO weights: ${buf.byteLength} bytes, expected ${4 * TINY.floats}`);
  return { kind: 'tiny', all: new Float32Array(buf) };
}

/** the coarse graph: each point's cluster, each cluster's points (CSR) and 1/size, and the clusters' graph (CSR, each its own neighbour) */
export interface Coarse { C: number; id: Uint32Array; inv: Float32Array; memS: Uint32Array; mem: Uint32Array; cS: Uint32Array; cN: Uint32Array }

/** clusters grown breadth-first over the point graph from each unclaimed point in turn, up to `target` points (as tinyNeDO's mesh.js) */
export function coarsen(n: number, nbrStart: Uint32Array, nbr: Uint32Array, target = TINY.cluster): Coarse {
  const id = new Uint32Array(n).fill(0xffffffff), sizes: number[] = [], queue = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (id[s] !== 0xffffffff) continue;
    const cid = sizes.length;
    let qh = 0, qt = 0, sz = 1;
    id[s] = cid; queue[qt++] = s;
    while (qh < qt && sz < target) {
      const u = queue[qh++];
      for (let k = nbrStart[u]; k < nbrStart[u + 1] && sz < target; k++) {
        const v = nbr[k];
        if (id[v] === 0xffffffff) { id[v] = cid; queue[qt++] = v; sz++; }
      }
    }
    sizes.push(sz);
  }
  const C = sizes.length, inv = Float32Array.from(sizes, (z) => 1 / Math.max(z, 1));
  const memS = new Uint32Array(C + 1);
  for (let i = 0; i < n; i++) memS[id[i] + 1]++;
  for (let c = 0; c < C; c++) memS[c + 1] += memS[c];
  const mem = new Uint32Array(n), fill = memS.slice(0, C);
  for (let i = 0; i < n; i++) mem[fill[id[i]]++] = i;
  const sets = Array.from({ length: C }, (_, c) => new Set([c]));
  for (let u = 0; u < n; u++) for (let k = nbrStart[u]; k < nbrStart[u + 1]; k++) { const a = id[u], b = id[nbr[k]]; sets[a].add(b); sets[b].add(a); }
  const cS = new Uint32Array(C + 1), list: number[] = [];
  for (let c = 0; c < C; c++) { cS[c] = list.length; list.push(...[...sets[c]].sort((a, b) => a - b)); }
  cS[C] = list.length;
  return { C, id, inv, memS, mem, cS, cN: Uint32Array.from(list) };
}

/** y[o] = b[o] + Σ_k x[k] W[k·nOut + o] (input-major, as tinyNeDO stores them) */
function lin(w: Float32Array, wo: number, bo: number, x: ArrayLike<number>, xo: number, nIn: number, out: Float32Array, oo: number, nOut: number, act?: (v: number) => number) {
  for (let o = 0; o < nOut; o++) {
    let s = w[bo + o];
    for (let k = 0; k < nIn; k++) s += x[xo + k] * w[wo + k * nOut + o];
    out[oo + o] = act ? act(s) : s;
  }
}
function ln(x: Float32Array, xo: number, out: Float32Array, oo: number, w?: Float32Array, go = 0, bo = 0) {
  let m = 0; for (let i = 0; i < TW; i++) m += x[xo + i];
  m /= TW;
  let v = 0; for (let i = 0; i < TW; i++) v += (x[xo + i] - m) ** 2;
  const k = 1 / Math.sqrt(v / TW + 1e-5);
  for (let i = 0; i < TW; i++) out[oo + i] = w ? (x[xo + i] - m) * k * w[go + i] + w[bo + i] : (x[xo + i] - m) * k;
}

/** the network over every point: features in (9 a point), directions out (3 a point); the step size's log updated in place */
export function tinyNetwork(t: Tiny, g: Coarse, n: number, nbrStart: Uint32Array, nbr: Uint32Array, feat: Float32Array, logScale: Float64Array, dir: Float32Array) {
  const w = t.all, O = TOFF, W = TW;
  const h0 = new Float32Array(W * n), v = new Float32Array(W * n), h1 = new Float32Array(W);
  for (let i = 0; i < n; i++) {
    lin(w, O.w1, O.b1, feat, 9 * i, 9, h1, 0, W, silu);
    lin(w, O.w2, O.b2, h1, 0, W, h0, W * i, W);
    ln(h0, W * i, v, W * i, w, O.g1, O.be1);
  }
  // the coarse graph: pool, two hops, back to the points
  const cm = new Float32Array(W * g.C), ch = new Float32Array(W * g.C), co = new Float32Array(W * g.C), m = new Float32Array(W);
  for (let c = 0; c < g.C; c++) {
    for (let e = g.memS[c]; e < g.memS[c + 1]; e++) for (let o = 0; o < W; o++) cm[W * c + o] += v[W * g.mem[e] + o];
    for (let o = 0; o < W; o++) cm[W * c + o] *= g.inv[c];
  }
  const hop = (src: Float32Array, dst: Float32Array, wo: number, bo: number, act?: (x: number) => number) => {
    for (let c = 0; c < g.C; c++) {
      m.fill(0);
      const s0 = g.cS[c], s1 = g.cS[c + 1];
      for (let e = s0; e < s1; e++) for (let o = 0; o < W; o++) m[o] += src[W * g.cN[e] + o];
      for (let o = 0; o < W; o++) m[o] /= Math.max(s1 - s0, 1);
      lin(w, wo, bo, m, 0, W, dst, W * c, W, act);
    }
  };
  hop(cm, ch, O.c1w, O.c1b, silu);
  hop(ch, co, O.c2w, O.c2b);
  for (let i = 0; i < n; i++) for (let o = 0; o < W; o++) h0[W * i + o] += co[W * g.id[i] + o];
  // each point: its neighbours' message, the MLP, the heads
  const r = new Float32Array(W), rl = new Float32Array(W), mid = new Float32Array(TH), h = new Float32Array(W), hl = new Float32Array(W), dh = new Float32Array(W), d3 = new Float32Array(3);
  const pooled = new Float64Array(W);
  for (let i = 0; i < n; i++) {
    m.fill(0);
    const s0 = nbrStart[i], s1 = nbrStart[i + 1];
    for (let e = s0; e < s1; e++) for (let o = 0; o < W; o++) m[o] += v[W * nbr[e] + o];
    for (let o = 0; o < W; o++) m[o] /= Math.max(s1 - s0, 1);
    lin(w, O.pw, O.pb, m, 0, W, r, 0, W);
    for (let o = 0; o < W; o++) r[o] += h0[W * i + o];
    ln(r, 0, rl, 0);
    lin(w, O.w3, O.b3, rl, 0, W, mid, 0, TH, gelu);
    lin(w, O.w4, O.b4, mid, 0, TH, h, 0, W);
    for (let o = 0; o < W; o++) h[o] += r[o];
    ln(h, 0, hl, 0);
    for (let o = 0; o < W; o++) pooled[o] += hl[o] / n;
    lin(w, O.d1w, O.d1b, hl, 0, W, dh, 0, W, silu);
    // (the direction head is 32→4, the fourth unused)
    for (let o = 0; o < 3; o++) { let s = w[O.d2b + o]; for (let k = 0; k < W; k++) s += dh[k] * w[O.d2w + 4 * k + o]; d3[o] = Math.tanh(s); }
    dir.set(d3, 3 * i);
  }
  const sh = new Float32Array(W);
  lin(w, O.s1w, O.s1b, pooled, 0, W, sh, 0, W, silu);
  for (let o = 0; o < 3; o++) {
    let z = w[O.s2b + o]; for (let k = 0; k < W; k++) z += sh[k] * w[O.s2w + 4 * k + o];
    logScale[o] = Math.min(Math.min(TINY.maxLog, PHYS.maxLogScale), Math.max(TINY.minLog, logScale[o] + 2 * Math.tanh(z / 2) - 1));
  }
}
