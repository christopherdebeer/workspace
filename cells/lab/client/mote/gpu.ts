/**
 * Mote: NeDO on the GPU (WebGPU compute): the same step as nedo.ts's CpuNedo, kernel by kernel, every point at once.
 *
 * A phone allows only 8 storage buffers to a shader, so everything is in three flat ones, each array at an offset
 * written into the shader as a constant: F (read-write: the state, the network's activations, the sums), C
 * (read-only: the weights, then the body's masses, rest shapes and the world's grains) and I (read-only: the
 * tetrahedra and the graph). Positions are kept relative to an origin near the creature (moved when it travels):
 * a late iteration moves a point by micrometres, which a float32 position a few metres from the world's origin
 * couldn't hold.
 *
 * A step: predict, then each iteration the gradient (one thread a point), its root mean square (one workgroup), the
 * network layer by layer (one thread a point and channel; layer norms one thread a point; the step size one
 * workgroup), and the clipped move. Dispatches in one compute pass see each other's writes, in order.
 */
import type { Creature, Matter } from './creature';
import { LAYOUT, PHYS, type Weights } from './nedo';
import { MAXG, WGSL_FLOOR, type World } from './world';
import { coarsen, TINY, TOFF, type Tiny } from './tiny';
import { FLOW, OOZE } from './flow';
const MAXLOG = Math.min(TINY.maxLog, PHYS.maxLogScale);

export class GpuNedo {
  readonly n: number;
  /** positions (world, after the last read back), and the last step's residuals (N) */
  x: Float32Array; residualStart = 0; residual = 0; logScale = [0, 0, 0];
  origin: [number, number, number] = [0, 0, 0];
  private F!: GPUBuffer; private C!: GPUBuffer; private I!: GPUBuffer; private U!: GPUBuffer;
  private staging: GPUBuffer[] = []; private busy: boolean[] = [];
  private pipes: Record<string, GPUComputePipeline> = {};
  private group!: GPUBindGroup;
  private off: Record<string, number> = {};
  private hold: Float32Array;
  private uni = new Float32Array(32);
  /** the liquid body's change of rest shape this frame (flow.ts's Flow.flow and Ooze's reshaping, on the GPU, a
   *  thread a tetrahedron, after the steps): the flow's share a = dt/τ, and the ooze's (null: still) */
  shapeStep: { a: number; ooze: { del: number; reaching: boolean; centre: number[]; d: [number, number]; R: number } | null } | null = null;
  private pendingShift: [number, number, number] | null = null;
  /** ms the last read back took to come back (a rough measure of the GPU's time for a frame) */
  gpuMs = 0;
  /** whether the last run is still on the GPU (run nothing more till it's done: a queue that only grows gets the device lost), and the GPU's time a step, smoothed (ms) */
  inFlight = false; stepMs = 0;

  /** the shader's compile messages */
  compiled: Promise<string[]> = Promise.resolve([]);
  /** called when a read back holds a NaN or an infinity (the positions kept are the last good ones) */
  onBad: ((why: Record<string, unknown>) => void) | null = null;
  /** whether this is tinyNeDO's network (else NeDO's own), and (if so) its coarse graph's size */
  readonly tiny: boolean; clusters = 0;
  /** whether it has a skin (flow.ts's tension, taken each step where the skin coasts to, as Flow.skin does) */
  readonly skin: boolean;
  /** the liquid's pressure against the skin (Pa; flow.ts's Flow.pressure, from the positions last read back) */
  press = 0;
  constructor(readonly device: GPUDevice, readonly c: Creature, readonly world: World, readonly w: Weights | Tiny, matter: Matter, skin?: { gamma: number; k: number }) {
    this.skin = !!skin && skin.gamma > 0;
    const n = (this.n = c.mesh.n), nt = c.mesh.nt;
    this.tiny = 'kind' in w;
    const g = this.tiny ? coarsen(n, c.nbrStart, c.nbr) : null;
    if (g) this.clusters = g.C;
    this.x = new Float32Array(3 * n);
    this.hold = new Float32Array(4 * n);
    // F: the state and the scratch
    const fl: [string, number][] = [['x', 3 * n], ['v', 3 * n], ['pv', 3 * n], ['inert', 3 * n], ['cand', 3 * n], ['g', 3 * n], ['lg', 3 * n], ['lu', 3 * n], ['dir', 3 * n], ['hold', 4 * n], ['skin', 4 * n], ['B', 9 * nt], ['red', 112],
      ...((g ? [['th0', 32 * n], ['tv', 32 * n], ['thl', 32 * n], ['cm', 32 * g.C], ['ch', 32 * g.C], ['co', 32 * g.C]]
        : [['e1', 96 * n], ['h', 96 * n], ['a', 96 * n], ['m', 96 * n], ['xx', 96 * n], ['y', 96 * n], ['t', 384 * n], ['nn', 96 * n], ['d1', 96 * n]]) as [string, number][])];
    let o = 0;
    for (const [k, len] of fl) { this.off[k] = o; o += len; }
    const fSize = o;
    // C: the weights, then the body and the world
    const cl: [string, number][] = [['wts', w.all.length], ['mass', n], ['vol', nt], ['waves', 20], ['grains', 4 * MAXG]];
    o = 0;
    for (const [k, len] of cl) { this.off[k] = o; o += len; }
    const cdata = new Float32Array(o);
    cdata.set(w.all, this.off.wts); cdata.set(c.mass, this.off.mass); cdata.set(c.V, this.off.vol);
    cdata.set(world.waves, this.off.waves);
    // I: the tetrahedra and the graph; the skin's triangles, and each point's of them
    const sf = c.mesh.surf, sS = new Uint32Array(n + 1);
    for (const v of sf) sS[v + 1]++;
    for (let i = 0; i < n; i++) sS[i + 1] += sS[i];
    const sT = new Uint32Array(sf.length), sFill = sS.slice(0, n);
    for (let t = 0; t < sf.length / 3; t++) for (let k = 0; k < 3; k++) sT[sFill[sf[3 * t + k]]++] = t;
    const il: [string, Uint32Array][] = [['tets', c.mesh.tets], ['adjS', c.adjStart], ['adjT', c.adjTet], ['nbrS', c.nbrStart], ['nbr', c.nbr], ['sTri', sf], ['sS', sS], ['sT', sT],
      ...(g ? [['cid', g.id], ['memS', g.memS], ['mem', g.mem], ['cS', g.cS], ['cN', g.cN]] as [string, Uint32Array][] : [])];
    o = 0;
    for (const [k, a] of il) { this.off[k] = o; o += a.length; }
    const idata = new Uint32Array(o);
    for (const [k, a] of il) idata.set(a, this.off[k]);

    const d = device, S = GPUBufferUsage;
    this.F = d.createBuffer({ size: 4 * fSize, usage: S.STORAGE | S.COPY_SRC | S.COPY_DST });
    this.C = d.createBuffer({ size: 4 * cdata.length, usage: S.STORAGE | S.COPY_DST });
    this.I = d.createBuffer({ size: 4 * idata.length, usage: S.STORAGE | S.COPY_DST });
    this.U = d.createBuffer({ size: 4 * this.uni.length, usage: S.UNIFORM | S.COPY_DST });
    d.queue.writeBuffer(this.C, 0, cdata); d.queue.writeBuffer(this.I, 0, idata);
    d.queue.writeBuffer(this.F, 4 * this.off.B, Float32Array.from(c.B));
    for (let k = 0; k < 2; k++) { this.staging.push(d.createBuffer({ size: 4 * (3 * n + 112), usage: S.MAP_READ | S.COPY_DST })); this.busy.push(false); }

    const mu = matter.E / (2 * (1 + matter.nu)), lambda = (matter.E * matter.nu) / ((1 + matter.nu) * (1 - 2 * matter.nu)) + mu;
    const consts = { mu, lambda, alpha: 1 + mu / lambda, gamma: this.skin ? skin!.gamma : 0, skinK: this.skin ? skin!.k : 0, nt };
    const layout = d.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
    ] });
    const module = d.createShaderModule({ code: shader(this.off, n, w, consts, this.clusters) });
    // (the shader's compile messages, warnings and errors, for the page to log)
    this.compiled = module.getCompilationInfo().then((info: any) => info.messages.map((m: any) => `${m.type} ${m.lineNum}:${m.linePos} ${m.message}`)).catch(() => []);
    const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] });
    for (const k of ['predict', 'skin', 'shape', 'grad', 'rms', 'apply', 'finish', 'shift', ...(this.tiny ? TINY_KERNELS : NEDO_KERNELS)])
      this.pipes[k] = d.createComputePipeline({ layout: pl, compute: { module, entryPoint: k } });
    this.group = d.createBindGroup({ layout, entries: [0, 1, 2, 3].map((b) => ({ binding: b, resource: { buffer: [this.F, this.C, this.I, this.U][b] } })) });
    this.setGrains(world.grains);
  }

  /** the grains near it (world: x, y, z, radius each; at most MAXG), the ones it meets, kept about the origin */
  setGrains(g: Float32Array) {
    const k = Math.min(MAXG, g.length / 4), a = new Float32Array(4 * MAXG), O = this.origin;
    for (let q = 0; q < k; q++) { a[4 * q] = g[4 * q] - O[0]; a[4 * q + 1] = g[4 * q + 1] - O[1]; a[4 * q + 2] = g[4 * q + 2] - O[2]; a[4 * q + 3] = g[4 * q + 3]; }
    this.ng = k; this.grainsW = g;
    this.device.queue.writeBuffer(this.C, 4 * this.off.grains, a);
  }
  /** the floor's waves (in the frame: four, then the lift) */
  setWaves(w: Float32Array) { this.device.queue.writeBuffer(this.C, 4 * this.off.waves, w); }
  private ng = 0; private grainsW: Float32Array<ArrayBufferLike> = new Float32Array(0);

  /** the shader's compile messages (errors first), for the page to show if it failed */
  static async check(device: GPUDevice, code: string): Promise<string[]> {
    const info = await device.createShaderModule({ code }).getCompilationInfo();
    return info.messages.map((m: any) => `${m.type} ${m.lineNum}:${m.linePos} ${m.message}`);
  }

  /** put it at `at`, still, with a fresh history */
  place(at: [number, number, number]) {
    const n = this.n, r = this.c.mesh.rest, zero = new Float32Array(3 * n), x = new Float32Array(3 * n);
    this.origin = [at[0], at[1], at[2]];
    this.setGrains(this.grainsW);
    for (let i = 0; i < 3 * n; i++) x[i] = r[i];
    const q = this.device.queue, F = this.F, o = this.off;
    q.writeBuffer(F, 4 * o.x, x); q.writeBuffer(F, 4 * o.cand, x);
    for (const k of ['v', 'pv', 'lg', 'lu']) q.writeBuffer(F, 4 * o[k], zero);
    const red = new Float32Array(112); red.fill(Math.log(PHYS.initialScale), 100, 103);
    q.writeBuffer(F, 4 * o.red, red);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) this.x[3 * i + k] = r[3 * i + k] + at[k];
  }

  /** put it as `x` (world) is, still, about origin `at`, with a fresh history (as on a change of solver) */
  setState(xw: ArrayLike<number>, at: number[]) {
    this.place([at[0], at[1], at[2]]);
    const n = this.n, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { x[3 * i + k] = xw[3 * i + k] - at[k]; this.x[3 * i + k] = xw[3 * i + k]; }
    const q = this.device.queue;
    q.writeBuffer(this.F, 4 * this.off.x, x); q.writeBuffer(this.F, 4 * this.off.cand, x);
  }

  /** the rest shapes (each tetrahedron's B; each point's row of it is taken from it), as crawling changes them */
  setShape(B: ArrayLike<number>, _adjR?: ArrayLike<number>) {
    this.device.queue.writeBuffer(this.F, 4 * this.off.B, Float32Array.from(B));
  }
  /** the rest shapes as the GPU has them now (the liquid body's change them there) */
  async readShape(): Promise<Float32Array> {
    const len = 9 * this.c.mesh.nt, buf = this.device.createBuffer({ size: 4 * len, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.F, 4 * this.off.B, buf, 0, 4 * len);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(buf.getMappedRange()).slice();
    buf.unmap(); buf.destroy();
    return out;
  }

  /** the fingers: per point, stiffness and stiffness times the (world) point it is held to */
  setHold(k: Float64Array, kt: Float64Array) {
    const h = this.hold, O = this.origin;
    for (let i = 0; i < this.n; i++) { h[4 * i] = kt[3 * i] - k[i] * O[0]; h[4 * i + 1] = kt[3 * i + 1] - k[i] * O[1]; h[4 * i + 2] = kt[3 * i + 2] - k[i] * O[2]; h[4 * i + 3] = k[i]; }
    this.device.queue.writeBuffer(this.F, 4 * this.off.hold, h);
  }

  /** `steps` steps of `iterations` iterations, then (if a buffer is free) the positions read back */
  run(steps: number, iterations = PHYS.iterations) {
    const d = this.device, n = this.n;
    const u = this.uni;
    u.set([PHYS.dt, PHYS.gravity, PHYS.drag, PHYS.contactR, PHYS.contactK, PHYS.friction, PHYS.frictionEps * PHYS.dt, PHYS.gamma, PHYS.query, this.origin[0], this.origin[1], this.origin[2], 0, 0, 0, this.ng]);
    if (this.pendingShift) { u.set(this.pendingShift, 12); }
    u[16] = this.press;
    const sh = this.shapeStep, oz = sh?.ooze;
    u.set([sh ? sh.a : 0, oz ? oz.del : 0, oz?.reaching ? 1 : 0, oz ? oz.centre[0] - this.origin[0] : 0, oz ? oz.centre[1] - this.origin[1] : 0, oz ? oz.centre[2] - this.origin[2] : 0, oz ? oz.d[0] : 0, oz ? oz.d[1] : 0, oz ? oz.R : 1], 17);
    d.queue.writeBuffer(this.U, 0, u);
    const enc = d.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setBindGroup(0, this.group);
    const go = (k: string, threads: number) => { pass.setPipeline(this.pipes[k]); pass.dispatchWorkgroups(Math.ceil(threads / 64)); };
    if (this.pendingShift) { go('shift', n); }
    for (let s = 0; s < steps; s++) {
      go('predict', n);
      if (this.skin) go('skin', n);
      for (let it = 0; it < iterations; it++) {
        go('grad', n); pass.setPipeline(this.pipes.rms); pass.dispatchWorkgroups(1);
        if (this.tiny) {
          go('tEnc', n); go('tPool', this.clusters); go('tHop1', this.clusters); go('tHop2', this.clusters); go('tUpd', n);
          pass.setPipeline(this.pipes.tScale); pass.dispatchWorkgroups(1);
        } else {
          go('enc0', 96 * n); go('enc2', 96 * n); go('ln1', n); go('agg', 96 * n); go('proj', 96 * n); go('ln2', n);
          go('mlp0', 384 * n); go('mlp2', 96 * n); go('lnO', n); go('dir0', 96 * n); go('dir2', n);
          pass.setPipeline(this.pipes.scale); pass.dispatchWorkgroups(1);
        }
        go('apply', n);
        if (it === 0) { /* (the first iteration's residual is kept by rms, in red[1]) */ }
      }
      go('grad', n); pass.setPipeline(this.pipes.rms); pass.dispatchWorkgroups(1);
      go('finish', n);
    }
    if (this.shapeStep) { go('shape', this.c.mesh.nt); this.shapeStep = null; }
    pass.end();
    this.pendingShift = null;
    const k = this.busy.indexOf(false);
    if (k >= 0) {
      enc.copyBufferToBuffer(this.F, 4 * this.off.x, this.staging[k], 0, 12 * n);
      enc.copyBufferToBuffer(this.F, 4 * this.off.red, this.staging[k], 12 * n, 4 * 112);
    }
    d.queue.submit([enc.finish()]);
    this.inFlight = true;
    const t1 = performance.now();
    d.queue.onSubmittedWorkDone().then(() => {
      const ms = (performance.now() - t1) / steps;
      this.stepMs = this.stepMs ? this.stepMs * 0.8 + ms * 0.2 : ms;
      this.inFlight = false;
    }).catch(() => { this.inFlight = false; });
    if (k >= 0) {
      this.busy[k] = true;
      const t0 = performance.now(), O = [...this.origin], buf = this.staging[k];
      buf.mapAsync(GPUMapMode.READ).then(() => {
        const a = new Float32Array(buf.getMappedRange());
        const red = a.subarray(3 * n);
        // (not a number anywhere: keep the last good positions, and say so: the page puts it back from them)
        // (or diverged: a residual a thousand times any it settles from, even if every number is still finite)
        let bad = !Number.isFinite(red[0]) || !Number.isFinite(red[100]) || !Number.isFinite(red[101]) || !Number.isFinite(red[102]) || red[0] > 1e4 || red[2] > 1e4;
        for (let i = 0; i < 3 * n && !bad; i++) if (!Number.isFinite(a[i])) bad = true;
        if (bad) {
          const why = { residual: red[0], first: red[2], logScale: [red[100], red[101], red[102]], firstBadPoint: [...a.subarray(0, 3 * n)].findIndex((v) => !Number.isFinite(v)) };
          buf.unmap(); this.busy[k] = false;
          this.onBad?.(why);
          return;
        }
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) this.x[3 * i + c] = a[3 * i + c] + O[c];
        this.residual = red[0]; this.residualStart = red[2]; this.logScale = [red[100], red[101], red[102]];
        buf.unmap(); this.busy[k] = false; this.gpuMs = performance.now() - t0;
      }).catch(() => { this.busy[k] = false; });
    }
  }

  /** move the origin to `to` (world), the stored positions shifted to match, at the next run */
  recentre(to: [number, number, number]) {
    const s: [number, number, number] = [to[0] - this.origin[0], to[1] - this.origin[1], to[2] - this.origin[2]];
    this.pendingShift = s; this.origin = [to[0], to[1], to[2]];
    this.setGrains(this.grainsW);
  }
}

const NEDO_KERNELS = ['enc0', 'enc2', 'ln1', 'agg', 'proj', 'ln2', 'mlp0', 'mlp2', 'lnO', 'dir0', 'dir2', 'scale'];
const TINY_KERNELS = ['tEnc', 'tPool', 'tHop1', 'tHop2', 'tUpd', 'tScale'];

/** the WGSL: every kernel, with the buffers' offsets and the network's shape written in */
export function shader(off: Record<string, number>, n: number, w: Weights | Tiny, m: { mu: number; lambda: number; alpha: number; gamma?: number; skinK?: number; nt?: number }, clusters = 0): string {
  const sk = m.gamma ?? 0, skK = m.skinK ?? 0;
  const c = (k: string) => `${off[k]}u`;
  const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : v.toExponential(9));
  void LAYOUT;
  return /* wgsl */ `
struct Params { dt: f32, gravity: f32, drag: f32, cr: f32, ck: f32, friction: f32, feps: f32, gamma: f32, query: f32, ox: f32, oy: f32, oz: f32, sx: f32, sy: f32, sz: f32, ng: f32, press: f32,
  fa: f32, odel: f32, oreach: f32, ocx: f32, ocy: f32, ocz: f32, odx: f32, odz: f32, oR: f32 }
@group(0) @binding(0) var<storage, read_write> F: array<f32>;
@group(0) @binding(1) var<storage, read> C: array<f32>;
@group(0) @binding(2) var<storage, read> I: array<u32>;
@group(0) @binding(3) var<uniform> P: Params;
const N = ${n}u;
const MU = ${f(m.mu)}; const LAMBDA = ${f(m.lambda)}; const ALPHA = ${f(m.alpha)};
const SKIN_G = ${f(sk)}; const SKIN_K = ${f(skK)};
const NT = ${m.nt ?? 0}u;
const YIELD = ${f(FLOW.yield)}; const O_FRONT = ${f(OOZE.front)}; const O_REAR = ${f(OOZE.rear)}; const O_NARROW = ${f(OOZE.narrow)};
var<workgroup> wsum: array<f32, 256>;
var<workgroup> wvec: array<f32, 96>;

fn ld3(base: u32, i: u32) -> vec3f { return vec3f(F[base + 3u * i], F[base + 3u * i + 1u], F[base + 3u * i + 2u]); }
fn st3(base: u32, i: u32, v: vec3f) { F[base + 3u * i] = v.x; F[base + 3u * i + 1u] = v.y; F[base + 3u * i + 2u] = v.z; }
fn org() -> vec3f { return vec3f(P.ox, P.oy, P.oz); }
fn waveAt(k: u32) -> vec4f { let b = ${c('waves')} + 4u * k; return vec4f(C[b], C[b + 1u], C[b + 2u], C[b + 3u]); }
${WGSL_FLOOR.replace('let w = waves[k];', 'let w = waveAt(k);')}
fn grain(q: u32) -> vec4f { let b = ${c('grains')} + 4u * q; return vec4f(C[b], C[b + 1u], C[b + 2u], C[b + 3u]); }

/** the most a move from p (local) by d may be taken before the floor or a grain: a fraction of it */
fn clipMove(p: vec3f, d: vec3f) -> f32 {
  let wp = p + org();
  var t = 1.0;
  let fl = floorPlane(wp);
  let dn = dot(d, fl.xyz);
  if (fl.w > 0.0 && dn < 0.0) { t = min(t, P.gamma * fl.w / -dn); }
  for (var q = 0u; q < u32(P.ng); q++) {
    let g = grain(q); let r = p - g.xyz; let dd = length(r); let gap = dd - g.w;
    if (gap < P.query && gap > 0.0 && dd > 1e-9) {
      let nn = r / dd; let dq = dot(d, nn);
      if (dq < 0.0) { t = min(t, P.gamma * gap / -dq); }
    }
  }
  return t;
}

fn contact(gap: f32, nrm: vec3f, slip: vec3f) -> vec3f {
  let pen = max(P.cr - gap, 0.0);
  if (pen <= 0.0) { return vec3f(0.0); }
  let load = P.ck * (pen / P.cr) * pen;
  var g = -load * nrm;
  let tg = slip - dot(slip, nrm) * nrm; let dist = length(tg);
  if (dist > 0.0) {
    let ratio = min(dist / P.feps, 1.0);
    var der = P.friction * load;
    if (dist < P.feps) { der = P.friction * load * ratio * (2.0 - ratio); }
    g += der * tg / dist;
  }
  return g;
}

@compute @workgroup_size(64) fn shift(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let s = vec3f(P.sx, P.sy, P.sz);
  st3(${c('x')}, i, ld3(${c('x')}, i) - s); st3(${c('cand')}, i, ld3(${c('cand')}, i) - s);
}

@compute @workgroup_size(64) fn predict(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let x = ld3(${c('x')}, i); let v = ld3(${c('v')}, i); let pv = ld3(${c('pv')}, i);
  let inert = x + P.dt * v;
  st3(${c('inert')}, i, inert);
  let dy = clamp((pv.y - v.y) * P.dt, 0.0, P.gravity * P.dt * P.dt);
  let tgt = inert - vec3f(0.0, dy, 0.0);
  let d = tgt - x;
  st3(${c('cand')}, i, x + clipMove(x, d) * d);
}

/** the skin's pull on a point (flow.ts's Flow.skin): −γ ∂A/∂p over its triangles, all taken where they coast to
 *  (x + v dt), and held there with stiffness SKIN_K: into skin (k·y + f, k), as a finger's hold is; and the
 *  liquid's pressure against it, P ∂V/∂p (a sixth of each triangle's doubled-area normal) */
fn coast(i: u32) -> vec3f { return ld3(${c('x')}, i) + P.dt * ld3(${c('v')}, i); }
@compute @workgroup_size(64) fn skin(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let s0 = I[${c('sS')} + i]; let s1 = I[${c('sS')} + i + 1u];
  let hb = ${c('skin')} + 4u * i;
  if (s0 == s1) { F[hb] = 0.0; F[hb + 1u] = 0.0; F[hb + 2u] = 0.0; F[hb + 3u] = 0.0; return; }
  var f = vec3f(0.0);
  for (var e = s0; e < s1; e++) {
    let t = I[${c('sT')} + e];
    let a = I[${c('sTri')} + 3u * t]; let b = I[${c('sTri')} + 3u * t + 1u]; let cc = I[${c('sTri')} + 3u * t + 2u];
    let xa = coast(a); let xb = coast(b); let xc = coast(cc);
    let nr = cross(xb - xa, xc - xa); let l = length(nr);
    if (l < 1e-14) { continue; }
    // (∂A/∂p = ½ n̂ × the edge opposite p, in winding order)
    var ed = xb - xa;
    if (i == a) { ed = xc - xb; } else if (i == b) { ed = xa - xc; }
    f -= 0.5 * SKIN_G * cross(nr / l, ed);
    f += P.press * nr / 6.0;
  }
  let y = coast(i);
  F[hb] = SKIN_K * y.x + f.x; F[hb + 1u] = SKIN_K * y.y + f.y; F[hb + 2u] = SKIN_K * y.z + f.z; F[hb + 3u] = SKIN_K;
}

/** a symmetric 3×3's eigenvectors (V's columns) and values (A's diagonal, after), by Jacobi rotations (flow.ts's eig3) */
fn jacobi(A: ptr<function, array<f32, 9>>, V: ptr<function, array<f32, 9>>) {
  *V = array<f32, 9>(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0);
  var PP = array<u32, 3>(0u, 0u, 1u); var QQ = array<u32, 3>(1u, 2u, 2u);
  for (var sw = 0; sw < 8; sw++) {
    let od = (*A)[1] * (*A)[1] + (*A)[2] * (*A)[2] + (*A)[5] * (*A)[5];
    let dg = (*A)[0] * (*A)[0] + (*A)[4] * (*A)[4] + (*A)[8] * (*A)[8];
    if (od <= 1e-14 * dg) { break; }
    for (var j = 0u; j < 3u; j++) {
      let p = PP[j]; let q = QQ[j];
      let apq = (*A)[3u * p + q];
      if (abs(apq) < 1e-20) { continue; }
      let th = ((*A)[3u * q + q] - (*A)[3u * p + p]) / (2.0 * apq);
      var sg = 1.0; if (th < 0.0) { sg = -1.0; }
      let t = sg / (abs(th) + sqrt(th * th + 1.0)); let c = 1.0 / sqrt(t * t + 1.0); let s = t * c;
      for (var k = 0u; k < 3u; k++) { let akp = (*A)[3u * k + p]; let akq = (*A)[3u * k + q]; (*A)[3u * k + p] = c * akp - s * akq; (*A)[3u * k + q] = s * akp + c * akq; }
      for (var k = 0u; k < 3u; k++) { let apk = (*A)[3u * p + k]; let aqk = (*A)[3u * q + k]; (*A)[3u * p + k] = c * apk - s * aqk; (*A)[3u * q + k] = s * apk + c * aqk; }
      for (var k = 0u; k < 3u; k++) { let vkp = (*V)[3u * k + p]; let vkq = (*V)[3u * k + q]; (*V)[3u * k + p] = c * vkp - s * vkq; (*V)[3u * k + q] = s * vkp + c * vkq; }
    }
  }
}
fn alongO(p: vec3f) -> f32 { return ((p.x - P.ocx) * P.odx + (p.z - P.ocz) * P.odz) / P.oR; }
/** a tetrahedron's rest shape, once a frame: the flow (B ← B S^(−k), isochoric, past the yield: flow.ts's
 *  Flow.flow), then the ooze's reshaping (B ← B (I − δ E): Ooze.step's) */
@compute @workgroup_size(64) fn shape(@builtin(global_invocation_id) id: vec3u) {
  let t = id.x; if (t >= NT) { return; }
  let ia = I[${c('tets')} + 4u * t]; let ib = I[${c('tets')} + 4u * t + 1u]; let ic = I[${c('tets')} + 4u * t + 2u]; let id4 = I[${c('tets')} + 4u * t + 3u];
  let xa = ld3(${c('x')}, ia); let xb = ld3(${c('x')}, ib); let xc = ld3(${c('x')}, ic); let xd = ld3(${c('x')}, id4);
  var e = array<vec3f, 3>(xb - xa, xc - xa, xd - xa);
  let q = ${c('B')} + 9u * t;
  var b: array<f32, 9>;
  for (var k = 0u; k < 9u; k++) { b[k] = F[q + k]; }
  // F = Ds B (Ds: the edges as columns): F[r][c] = Σ_k e_k[r] B[k][c]
  var Fm: array<f32, 9>;
  for (var r = 0u; r < 3u; r++) { for (var cc = 0u; cc < 3u; cc++) { Fm[3u * r + cc] = e[0][r] * b[cc] + e[1][r] * b[3u + cc] + e[2][r] * b[6u + cc]; } }
  if (P.fa > 0.0) {
    var A: array<f32, 9>; var V: array<f32, 9>;
    for (var r = 0u; r < 3u; r++) { for (var cc = 0u; cc < 3u; cc++) { A[3u * r + cc] = Fm[r] * Fm[cc] + Fm[3u + r] * Fm[3u + cc] + Fm[6u + r] * Fm[6u + cc]; } }
    jacobi(&A, &V);
    let ls = vec3f(0.5 * log(max(A[0], 1e-12)), 0.5 * log(max(A[4], 1e-12)), 0.5 * log(max(A[8], 1e-12)));
    let dev = ls - vec3f((ls.x + ls.y + ls.z) / 3.0);
    let big = max(abs(dev.x), max(abs(dev.y), abs(dev.z)));
    if (big >= YIELD) {
      let s = exp(-(P.fa * (big - YIELD) / big) * dev);
      var M: array<f32, 9>;
      for (var r = 0u; r < 3u; r++) { for (var cc = 0u; cc < 3u; cc++) { M[3u * r + cc] = V[3u * r] * s.x * V[3u * cc] + V[3u * r + 1u] * s.y * V[3u * cc + 1u] + V[3u * r + 2u] * s.z * V[3u * cc + 2u]; } }
      var nb: array<f32, 9>;
      for (var r = 0u; r < 3u; r++) { for (var cc = 0u; cc < 3u; cc++) { nb[3u * r + cc] = b[3u * r] * M[cc] + b[3u * r + 1u] * M[3u + cc] + b[3u * r + 2u] * M[6u + cc]; } }
      b = nb;
      // (the ooze reads the way through the shape as the flow has left it)
      for (var r = 0u; r < 3u; r++) { for (var cc = 0u; cc < 3u; cc++) { Fm[3u * r + cc] = e[0][r] * b[cc] + e[1][r] * b[3u + cc] + e[2][r] * b[6u + cc]; } }
    }
  }
  if (P.odel != 0.0) {
    let a = (alongO(xa) + alongO(xb) + alongO(xc) + alongO(xd)) / 4.0;
    var w = 0.0;
    if (P.oreach > 0.5) {
      w = clamp((a - O_FRONT) / 0.6, 0.0, 1.0);
      if (w > 0.0) {
        let sc = (xa + xb + xc + xd) / 4.0;
        let lat = ((sc.x - P.ocx) * -P.odz + (sc.z - P.ocz) * P.odx) / P.oR / O_NARROW;
        w *= exp(-lat * lat);
      }
    } else { w = clamp((O_REAR - a) / 0.6, 0.0, 1.0); }
    if (w > 0.0) {
      // the way in the rest frame, Fᵀ d (d = (dx, 0, dz))
      var m = vec3f(Fm[0] * P.odx + Fm[6] * P.odz, Fm[1] * P.odx + Fm[7] * P.odz, Fm[2] * P.odx + Fm[8] * P.odz);
      let ml = length(m);
      if (ml > 1e-9) {
        m /= ml;
        let del = P.odel * w;
        var nb: array<f32, 9>;
        for (var r = 0u; r < 3u; r++) { for (var cc = 0u; cc < 3u; cc++) {
          var sum = 0.0;
          for (var qq = 0u; qq < 3u; qq++) { var E = 1.5 * m[qq] * m[cc]; if (qq == cc) { E -= 0.5; } var I3 = 0.0; if (qq == cc) { I3 = 1.0; } sum += b[3u * r + qq] * (I3 - del * E); }
          nb[3u * r + cc] = sum;
        } }
        b = nb;
      }
    }
  }
  for (var k = 0u; k < 9u; k++) { F[q + k] = b[k]; }
}

@compute @workgroup_size(64) fn grad(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let p = ld3(${c('cand')}, i); let x = ld3(${c('x')}, i); let inert = ld3(${c('inert')}, i);
  let m = C[${c('mass')} + i];
  var g = m / (P.dt * P.dt) * (p - inert) + m * P.drag / P.dt * (p - x) + vec3f(0.0, P.gravity * m, 0.0);
  for (var e = I[${c('adjS')} + i]; e < I[${c('adjS')} + i + 1u]; e++) {
    let t = I[${c('adjT')} + e];
    let ta = I[${c('tets')} + 4u * t]; let tb = I[${c('tets')} + 4u * t + 1u]; let tc = I[${c('tets')} + 4u * t + 2u]; let td = I[${c('tets')} + 4u * t + 3u];
    let xa = ld3(${c('cand')}, ta);
    let d1 = ld3(${c('cand')}, tb) - xa; let d2 = ld3(${c('cand')}, tc) - xa; let d3 = ld3(${c('cand')}, td) - xa;
    let q = ${c('B')} + 9u * t;
    let b0 = vec3f(F[q], F[q + 1u], F[q + 2u]); let b1 = vec3f(F[q + 3u], F[q + 4u], F[q + 5u]); let b2 = vec3f(F[q + 6u], F[q + 7u], F[q + 8u]);
    let f0 = d1 * b0.x + d2 * b1.x + d3 * b2.x;
    let f1 = d1 * b0.y + d2 * b1.y + d3 * b2.y;
    let f2 = d1 * b0.z + d2 * b1.z + d3 * b2.z;
    let c0 = cross(f1, f2); let c1 = cross(f2, f0); let c2 = cross(f0, f1);
    let pr = LAMBDA * (dot(f0, c0) - ALPHA);
    // (the point's row of B: the first point's is minus the sum of the rows)
    var r = -(b0 + b1 + b2);
    if (tb == i) { r = b0; } else if (tc == i) { r = b1; } else if (td == i) { r = b2; }
    g += C[${c('vol')} + t] * (MU * (f0 * r.x + f1 * r.y + f2 * r.z) + pr * (c0 * r.x + c1 * r.y + c2 * r.z));
  }
  let wp = p + org(); let slip = p - x;
  let fl = floorPlane(wp);
  g += contact(fl.w, fl.xyz, slip);
  for (var qg = 0u; qg < u32(P.ng); qg++) {
    let gr = grain(qg); let r = p - gr.xyz; let dd = length(r); let gap = dd - gr.w;
    if (gap < P.cr && dd > 1e-9) { g += contact(gap, r / dd, slip); }
  }
  let hb = ${c('hold')} + 4u * i; let hk = F[hb + 3u];
  if (hk > 0.0) { g += hk * p - vec3f(F[hb], F[hb + 1u], F[hb + 2u]); }
  if (SKIN_K > 0.0) { let sb = ${c('skin')} + 4u * i; let sk = F[sb + 3u]; if (sk > 0.0) { g += sk * p - vec3f(F[sb], F[sb + 1u], F[sb + 2u]); } }
  st3(${c('g')}, i, g);
}

/** red[0]: the gradient's rms; red[1]: how many times it has been taken this step; red[2]: the step's first */
@compute @workgroup_size(256) fn rms(@builtin(local_invocation_id) lid: vec3u) {
  var s = 0.0;
  for (var k = lid.x; k < 3u * N; k += 256u) { let v = F[${c('g')} + k]; s += v * v; }
  wsum[lid.x] = s;
  workgroupBarrier();
  for (var w = 128u; w > 0u; w >>= 1u) { if (lid.x < w) { wsum[lid.x] += wsum[lid.x + w]; } workgroupBarrier(); }
  if (lid.x == 0u) {
    let r = sqrt(wsum[0] / f32(3u * N));
    F[${c('red')}] = r;
    F[${c('red')} + 1u] = F[${c('red')} + 1u] + 1.0;
  }
}

// (tanh and exp clamped: Metal's tanh of a large argument is NaN, not ±1, and one NaN spreads through the body in a step)
fn tanhS(x: f32) -> f32 { return tanh(clamp(x, -15.0, 15.0)); }
fn softClip(v: f32) -> f32 { return 10.0 * tanhS(v / 10.0); }
fn silu(v: f32) -> f32 { return v / (1.0 + exp(-clamp(v, -20.0, 20.0))); }
fn erf_(x: f32) -> f32 {
  let s = sign(x); let a = abs(x); let t = 1.0 / (1.0 + 0.3275911 * a);
  return s * (1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a));
}
fn gelu(v: f32) -> f32 { return 0.5 * v * (1.0 + erf_(v * 0.70710678)); }

fn feature(i: u32, k: u32) -> f32 {
  let r = max(F[${c('red')}], 1e-30);
  if (k < 3u) { return softClip(F[${c('g')} + 3u * i + k] / r); }
  if (k < 6u) { return softClip(F[${c('lg')} + 3u * i + k - 3u] / r); }
  return softClip(F[${c('lu')} + 3u * i + k - 6u] / max(exp(F[${c('red')} + 100u + k - 6u]), 1e-30));
}

${'kind' in w ? tinyKernels(c, off.wts, clusters) : nedoKernels(c, w, f, off.wts)}
@compute @workgroup_size(64) fn apply(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let s = exp(vec3f(F[${c('red')} + 100u], F[${c('red')} + 101u], F[${c('red')} + 102u]));
  let p = ld3(${c('cand')}, i);
  let d = s * ld3(${c('dir')}, i);
  let moved = clipMove(p, d) * d;
  st3(${c('lu')}, i, moved); st3(${c('lg')}, i, ld3(${c('g')}, i)); st3(${c('cand')}, i, p + moved);
}
@compute @workgroup_size(64) fn finish(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let p = ld3(${c('cand')}, i); let x = ld3(${c('x')}, i);
  st3(${c('pv')}, i, ld3(${c('v')}, i)); st3(${c('v')}, i, (p - x) / P.dt); st3(${c('x')}, i, p);
  if (i == 0u) { F[${c('red')} + 1u] = 0.0; }
}
`;
}

/** NeDO's own network, a kernel a layer (one thread a point and channel) */
function nedoKernels(c: (k: string) => string, w: Weights, f: (v: number) => string, wts: number): string {
  const W = (k: string) => `${wts + w.offset[k]}u`;
  return /* wgsl */ `
@compute @workgroup_size(64) fn enc0(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 96u; let o = id.x % 96u; if (v >= N) { return; }
  if (o == 0u && v == 0u && F[${c('red')} + 1u] == 1.0) { F[${c('red')} + 2u] = F[${c('red')}]; }
  var s = C[${W('e0b')} + o];
  for (var k = 0u; k < 9u; k++) { s += C[${W('e0w')} + o * 9u + k] * feature(v, k); }
  F[${c('e1')} + 96u * v + o] = silu(s);
}
@compute @workgroup_size(64) fn enc2(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 96u; let o = id.x % 96u; if (v >= N) { return; }
  var s = C[${W('e2b')} + o];
  for (var k = 0u; k < 96u; k++) { s += C[${W('e2w')} + o * 96u + k] * F[${c('e1')} + 96u * v + k]; }
  F[${c('h')} + 96u * v + o] = s;
}
fn layerNorm(src: u32, dst: u32, wo: u32, bo: u32, v: u32) {
  var mean = 0.0;
  for (var k = 0u; k < 96u; k++) { mean += F[src + 96u * v + k]; }
  mean /= 96.0;
  var vr = 0.0;
  for (var k = 0u; k < 96u; k++) { let d = F[src + 96u * v + k] - mean; vr += d * d; }
  let inv = 1.0 / sqrt(vr / 96.0 + 1e-5);
  for (var k = 0u; k < 96u; k++) { F[dst + 96u * v + k] = (F[src + 96u * v + k] - mean) * inv * C[wo + k] + C[bo + k]; }
}
@compute @workgroup_size(64) fn ln1(@builtin(global_invocation_id) id: vec3u) { if (id.x < N) { layerNorm(${c('h')}, ${c('a')}, ${W('n1w')}, ${W('n1b')}, id.x); } }
@compute @workgroup_size(64) fn agg(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 96u; let o = id.x % 96u; if (v >= N) { return; }
  let s0 = I[${c('nbrS')} + v]; let s1 = I[${c('nbrS')} + v + 1u];
  var s = 0.0;
  for (var e = s0; e < s1; e++) { s += F[${c('a')} + 96u * I[${c('nbr')} + e] + o]; }
  F[${c('m')} + 96u * v + o] = s / f32(s1 - s0);
}
@compute @workgroup_size(64) fn proj(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 96u; let o = id.x % 96u; if (v >= N) { return; }
  var s = C[${W('pb')} + o] + F[${c('h')} + 96u * v + o];
  for (var k = 0u; k < 96u; k++) { s += C[${W('pw')} + o * 96u + k] * F[${c('m')} + 96u * v + k]; }
  F[${c('xx')} + 96u * v + o] = s;
}
@compute @workgroup_size(64) fn ln2(@builtin(global_invocation_id) id: vec3u) { if (id.x < N) { layerNorm(${c('xx')}, ${c('y')}, ${W('n2w')}, ${W('n2b')}, id.x); } }
@compute @workgroup_size(64) fn mlp0(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 384u; let o = id.x % 384u; if (v >= N) { return; }
  var s = C[${W('m0b')} + o];
  for (var k = 0u; k < 96u; k++) { s += C[${W('m0w')} + o * 96u + k] * F[${c('y')} + 96u * v + k]; }
  F[${c('t')} + 384u * v + o] = gelu(s);
}
@compute @workgroup_size(64) fn mlp2(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 96u; let o = id.x % 96u; if (v >= N) { return; }
  var s = C[${W('m2b')} + o];
  for (var k = 0u; k < 384u; k++) { s += C[${W('m2w')} + o * 384u + k] * F[${c('t')} + 384u * v + k]; }
  F[${c('xx')} + 96u * v + o] += s;
}
@compute @workgroup_size(64) fn lnO(@builtin(global_invocation_id) id: vec3u) { if (id.x < N) { layerNorm(${c('xx')}, ${c('nn')}, ${W('onw')}, ${W('onb')}, id.x); } }
@compute @workgroup_size(64) fn dir0(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x / 96u; let o = id.x % 96u; if (v >= N) { return; }
  var s = C[${W('d0b')} + o];
  for (var k = 0u; k < 96u; k++) { s += C[${W('d0w')} + o * 96u + k] * F[${c('nn')} + 96u * v + k]; }
  F[${c('d1')} + 96u * v + o] = silu(s);
}
@compute @workgroup_size(64) fn dir2(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x; if (v >= N) { return; }
  for (var o = 0u; o < 3u; o++) {
    var s = C[${W('d2b')} + o];
    for (var k = 0u; k < 96u; k++) { s += C[${W('d2w')} + o * 96u + k] * F[${c('d1')} + 96u * v + k]; }
    F[${c('dir')} + 3u * v + o] = tanhS(s);
  }
}
/** the step size: the mean over the points of the output norm, through the scale head; red[100..102] its log */
@compute @workgroup_size(96) fn scale(@builtin(local_invocation_id) lid: vec3u) {
  let o = lid.x;
  var s = 0.0;
  for (var v = 0u; v < N; v++) { s += F[${c('nn')} + 96u * v + o]; }
  wvec[o] = s / f32(N);
  workgroupBarrier();
  var h = C[${W('s0b')} + o];
  for (var k = 0u; k < 96u; k++) { h += C[${W('s0w')} + o * 96u + k] * wvec[k]; }
  workgroupBarrier();
  wvec[o] = silu(h);
  workgroupBarrier();
  if (o < 3u) {
    var z = C[${W('s2b')} + o];
    for (var k = 0u; k < 96u; k++) { z += C[${W('s2w')} + o * 96u + k] * wvec[k]; }
    let l = F[${c('red')} + 100u + o] + 2.0 * tanhS(z * 0.5) - 1.0;
    // (and kept below e^maxLogScale: unbounded, it was seen to climb till the body was wrecked)
    F[${c('red')} + 100u + o] = clamp(l, ${f(PHYS.minLogScale)}, ${f(PHYS.maxLogScale)});
  }
}
`;
}

/**
 * tinyNeDO's network: a thread a point (or a cluster) for each stage, its 32 channels in registers. The encoder's
 * weights (the first 1,536) are read once a workgroup into its shared memory.
 */
function tinyKernels(c: (k: string) => string, wts: number, clusters: number): string {
  const T = (k: keyof typeof TOFF) => `${wts + TOFF[k]}u`;
  return /* wgsl */ `
const NC = ${clusters}u;
var<workgroup> ws1: array<f32, 1536>;
fn siluS(x: f32) -> f32 { return x / (1.0 + exp(-clamp(x, -20.0, 20.0))); }

@compute @workgroup_size(64) fn tEnc(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  for (var k = lid.x; k < 1536u; k += 64u) { ws1[k] = C[${wts}u + k]; }
  workgroupBarrier();
  let i = id.x; if (i >= N) { return; }
  if (i == 0u && F[${c('red')} + 1u] == 1.0) { F[${c('red')} + 2u] = F[${c('red')}]; }
  var fe: array<f32, 9>;
  for (var k = 0u; k < 9u; k++) { fe[k] = feature(i, k); }
  var h1: array<f32, 32>;
  for (var o = 0u; o < 32u; o++) {
    var s = ws1[${TOFF.b1}u + o];
    for (var k = 0u; k < 9u; k++) { s += fe[k] * ws1[k * 32u + o]; }
    h1[o] = siluS(s);
  }
  var h0: array<f32, 32>; var mean = 0.0;
  for (var o = 0u; o < 32u; o++) {
    var s = ws1[${TOFF.b2}u + o];
    for (var k = 0u; k < 32u; k++) { s += h1[k] * ws1[${TOFF.w2}u + k * 32u + o]; }
    h0[o] = s; mean += s;
  }
  mean /= 32.0;
  var vr = 0.0;
  for (var o = 0u; o < 32u; o++) { let d = h0[o] - mean; vr += d * d; }
  let inv = inverseSqrt(vr / 32.0 + 1e-5);
  for (var o = 0u; o < 32u; o++) {
    F[${c('th0')} + 32u * i + o] = h0[o];
    F[${c('tv')} + 32u * i + o] = (h0[o] - mean) * inv * ws1[${TOFF.g1}u + o] + ws1[${TOFF.be1}u + o];
  }
}

/** each cluster: the mean of its points' encodings */
@compute @workgroup_size(64) fn tPool(@builtin(global_invocation_id) id: vec3u) {
  let q = id.x; if (q >= NC) { return; }
  let s0 = I[${c('memS')} + q]; let s1 = I[${c('memS')} + q + 1u];
  var acc: array<f32, 32>;
  for (var e = s0; e < s1; e++) { let b = ${c('tv')} + 32u * I[${c('mem')} + e]; for (var o = 0u; o < 32u; o++) { acc[o] += F[b + o]; } }
  let k = 1.0 / f32(max(s1 - s0, 1u));
  for (var o = 0u; o < 32u; o++) { F[${c('cm')} + 32u * q + o] = acc[o] * k; }
}

/** a hop over the cluster graph: the mean over a cluster's neighbours (itself among them), then a linear layer */
fn hop(q: u32, src: u32, dst: u32, wo: u32, bo: u32, act: bool) {
  let s0 = I[${c('cS')} + q]; let s1 = I[${c('cS')} + q + 1u];
  var mm: array<f32, 32>;
  for (var e = s0; e < s1; e++) { let b = src + 32u * I[${c('cN')} + e]; for (var o = 0u; o < 32u; o++) { mm[o] += F[b + o]; } }
  let k = 1.0 / f32(max(s1 - s0, 1u));
  for (var o = 0u; o < 32u; o++) {
    var s = C[bo + o];
    for (var j = 0u; j < 32u; j++) { s += mm[j] * k * C[wo + j * 32u + o]; }
    F[dst + 32u * q + o] = select(s, siluS(s), act);
  }
}
@compute @workgroup_size(64) fn tHop1(@builtin(global_invocation_id) id: vec3u) { if (id.x < NC) { hop(id.x, ${c('cm')}, ${c('ch')}, ${T('c1w')}, ${T('c1b')}, true); } }
@compute @workgroup_size(64) fn tHop2(@builtin(global_invocation_id) id: vec3u) { if (id.x < NC) { hop(id.x, ${c('ch')}, ${c('co')}, ${T('c2w')}, ${T('c2b')}, false); } }

/** each point: its neighbours' message and its cluster's, the MLP, the direction head */
@compute @workgroup_size(64) fn tUpd(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= N) { return; }
  let s0 = I[${c('nbrS')} + i]; let s1 = I[${c('nbrS')} + i + 1u];
  var mm: array<f32, 32>;
  for (var e = s0; e < s1; e++) { let b = ${c('tv')} + 32u * I[${c('nbr')} + e]; for (var o = 0u; o < 32u; o++) { mm[o] += F[b + o]; } }
  let k = 1.0 / f32(max(s1 - s0, 1u));
  let cb = ${c('co')} + 32u * I[${c('cid')} + i];
  var r: array<f32, 32>; var mean = 0.0;
  for (var o = 0u; o < 32u; o++) {
    var s = F[${c('th0')} + 32u * i + o] + F[cb + o] + C[${T('pb')} + o];
    for (var j = 0u; j < 32u; j++) { s += mm[j] * k * C[${T('pw')} + j * 32u + o]; }
    r[o] = s; mean += s;
  }
  mean /= 32.0;
  var vr = 0.0;
  for (var o = 0u; o < 32u; o++) { let d = r[o] - mean; vr += d * d; }
  var inv = inverseSqrt(vr / 32.0 + 1e-5);
  var rl: array<f32, 32>;
  for (var o = 0u; o < 32u; o++) { rl[o] = (r[o] - mean) * inv; }
  var mid: array<f32, 64>;
  for (var o = 0u; o < 64u; o++) {
    var s = C[${T('b3')} + o];
    for (var j = 0u; j < 32u; j++) { s += rl[j] * C[${T('w3')} + j * 64u + o]; }
    mid[o] = gelu(s);
  }
  var h: array<f32, 32>; mean = 0.0;
  for (var o = 0u; o < 32u; o++) {
    var s = r[o] + C[${T('b4')} + o];
    for (var j = 0u; j < 64u; j++) { s += mid[j] * C[${T('w4')} + j * 32u + o]; }
    h[o] = s; mean += s;
  }
  mean /= 32.0;
  vr = 0.0;
  for (var o = 0u; o < 32u; o++) { let d = h[o] - mean; vr += d * d; }
  inv = inverseSqrt(vr / 32.0 + 1e-5);
  for (var o = 0u; o < 32u; o++) { h[o] = (h[o] - mean) * inv; F[${c('thl')} + 32u * i + o] = h[o]; }
  var dh: array<f32, 32>;
  for (var o = 0u; o < 32u; o++) {
    var s = C[${T('d1b')} + o];
    for (var j = 0u; j < 32u; j++) { s += h[j] * C[${T('d1w')} + j * 32u + o]; }
    dh[o] = siluS(s);
  }
  for (var o = 0u; o < 3u; o++) {
    var s = C[${T('d2b')} + o];
    for (var j = 0u; j < 32u; j++) { s += dh[j] * C[${T('d2w')} + j * 4u + o]; }
    F[${c('dir')} + 3u * i + o] = tanhS(s);
  }
}

/** the step size: from the mean over the points of the last layer norm; red[100..102] its log, kept in [${TINY.minLog}, ${MAXLOG}] */
@compute @workgroup_size(32) fn tScale(@builtin(local_invocation_id) lid: vec3u) {
  let o = lid.x;
  var s = 0.0;
  for (var v = 0u; v < N; v++) { s += F[${c('thl')} + 32u * v + o]; }
  wvec[o] = s / f32(N);
  workgroupBarrier();
  var h = C[${T('s1b')} + o];
  for (var k = 0u; k < 32u; k++) { h += wvec[k] * C[${T('s1w')} + k * 32u + o]; }
  workgroupBarrier();
  wvec[o] = siluS(h);
  workgroupBarrier();
  if (o < 3u) {
    var z = C[${T('s2b')} + o];
    for (var k = 0u; k < 32u; k++) { z += wvec[k] * C[${T('s2w')} + k * 4u + o]; }
    F[${c('red')} + 100u + o] = clamp(F[${c('red')} + 100u + o] + 2.0 * tanhS(z * 0.5) - 1.0, ${TINY.minLog.toFixed(1)}, ${MAXLOG.toFixed(1)});
  }
}
`;
}
