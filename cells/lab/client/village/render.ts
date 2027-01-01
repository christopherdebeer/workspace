/**
 * Drawing the place (WebGL2), the way a photograph gathers light.
 *
 * - **While anything moves**, one picture a frame: the sun with its shadows, and a plain sky. The shadows are drawn once
 *   and kept until the build or the sun changes.
 * - **When all's still**, the same picture is drawn again and again (`STILL` times), each time with the sun moved a hair
 *   within its disc, another part of the sky, another small light standing for what some sunlit place throws back (or,
 *   after dark, for a lamp), and the eye moved a little over its lens. Their average has soft shadows, light from every
 *   side and a depth of field. Then it stops, and nothing more is drawn.
 *
 * Nothing's ever read back from the graphics card: where light's thrown back from is worked out here, from places the
 * meshes give (`spots`) and a ray through the blocks to the sun.
 *
 * If frames come slowly while the view moves, it draws less: first without the fine work, then fewer pixels.
 */
import { ortho, lookAt, mul } from '../blocks/mat';
import { HEAD, DEPTH_V, DEPTH_F, LIT_V, LIT_F, FULL_V, BACK_F, MIX_F, BRIGHT_F, BLUR_F, SHOW_F, GHOST_V, GHOST_F } from './glsl';
import { SPOT, cross, norm, add, mul as times, dot, type Meshed, type V3 } from './kit';

/** how many pictures make a still one */
export const STILL = 96;
/** half the height of the view over how far off it's seen from: a long lens */
export const LENS = 0.157;
const SUN_MAP = 2048, SKY_MAP = 1024, NEAR_MAP = 768;
type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Piece = { vao: WebGLVertexArrayObject; vb: WebGLBuffer; ib: WebGLBuffer; n: number; coarse: number; o: V3; s: number; foot: number; born: number; spots: Float32Array; lamps: Float32Array; bytes: number };
type Shot = { eye: V3; at: V3; tan: number };
export type Day = { sun: V3; c: V3; sky: number; tint: V3; lamp: number; ex: number; dark: number; back: V3 };
const smooth = (a: number, b: number, x: number) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
/** the sun and the sky at an hour. It rises at the right of where the view begins from, and sets at its left; after dark,
 * the moon stands high where it stood */
export function dayAt(hour: number): Day {
  const el = Math.sin(((hour - 6) / 12) * Math.PI) * 36, night = el < -3, e = ((night ? 46 : Math.max(el, 1.5)) * Math.PI) / 180, th = (((12 - (night ? 10.5 : hour)) * 15 + 28) * Math.PI) / 180, k = smooth(-1, 6, el), high = smooth(3, 26, el), d = smooth(-14, 14, el), q = Math.SQRT1_2, m = 0.22 * smooth(3, 12, -el), cool: V3 = [0.62 + 0.38 * d, 0.78 + 0.22 * d, 1.25 - 0.25 * d];
  return {
    sun: norm([(-q * Math.cos(th) + q * Math.sin(th)) * Math.cos(e), Math.sin(e), (-q * Math.cos(th) - q * Math.sin(th)) * Math.cos(e)]), c: night ? [0.62 * m, 0.8 * m, 1.3 * m] : [3.9 * k, (1.75 + 1.2 * high) * k, (0.7 + 1.35 * high) * k],
    sky: 0.24 + 0.76 * d, tint: cool, lamp: 1 + 1.6 * (1 - smooth(-4, 10, el)), ex: 1 + 1.5 * (1 - smooth(-10, 12, el)), dark: 1 - smooth(-4, 8, el), back: cool.map((v) => v * (0.16 + 0.84 * d)) as V3,
  };
}
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const persp = (t: number, a: number, n: number, f: number) => new Float32Array([1 / (t * a), 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, -(f + n) / (f - n), -1, 0, 0, (-2 * f * n) / (f - n), 0]);
const look = (e: V3, t: V3) => { const d = norm([t[0] - e[0], t[1] - e[1], t[2] - e[2]]); return lookAt(e, t, Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]); };
/** the eye's matrix for a shot; `jx`, `jy`: a part of a pixel aside */
export function eyeOf(s: Shot, aspect: number, jx = 0, jy = 0) { const d = Math.hypot(s.eye[0] - s.at[0], s.eye[1] - s.at[1], s.eye[2] - s.at[2]), P = persp(s.tan, aspect, Math.max(0.5, d * 0.25), d * 2 + 70); P[8] += jx; P[9] += jy; return mul(P, look(s.eye, s.at)); }

export class Renderer {
  private gl: WebGL2RenderingContext;
  private depth: Prog; private lit: Prog; private back: Prog; private mix: Prog; private show: Prog; private bright: Prog; private blur: Prog; private ghostP: Prog;
  private pieces = new Map<string, Piece>();
  private empty: WebGLVertexArrayObject; private ghostV: WebGLVertexArrayObject;
  private sunD: WebGLTexture; private skyD: WebGLTexture; private nearD: WebGLTexture; private sunF: WebGLFramebuffer; private skyF: WebGLFramebuffer; private nearF: WebGLFramebuffer;
  private wide: number; private w = 0; private h = 0;
  private cM!: WebGLTexture; private dM!: WebGLTexture; private cL!: WebGLTexture; private fM!: WebGLFramebuffer; private fL!: WebGLFramebuffer; private cA: WebGLTexture[] = []; private fA: WebGLFramebuffer[] = []; private cB: WebGLTexture[] = []; private fB: WebGLFramebuffer[] = [];
  /** the shadows kept while it moves are of this build and this sun */
  private fresh = false; private sunM: Float32Array = new Float32Array(16); private skyM: Float32Array = new Float32Array(16);
  private bounces: Array<{ p: V3; n: V3; c: V3 }> | null = null; private lamps: Array<{ p: V3; n: V3; k: number }> = [];
  /** the middle of all there is, and how far it reaches from there */
  private mid: V3 = [0, 1, 0]; private far = 8;
  day = dayAt(10.1);
  /** the boxes drawn over it */
  ghosts: Array<{ at: V3; c: [number, number, number, number]; grow: number }> = [];
  /** can light go straight from a place to the sun, past the blocks */
  clear: (p: V3, d: V3) => boolean = () => true;
  /** how many pictures are in the average, and how many make it done; how little it draws while it moves (0 all, then less) */
  gathered = 0; less = 0; passes = STILL;
  time = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('this browser has no WebGL 2');
    this.gl = gl; gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
    this.depth = this.prog(DEPTH_V, DEPTH_F); this.lit = this.prog(LIT_V, LIT_F); this.back = this.prog(FULL_V, BACK_F); this.mix = this.prog(FULL_V, MIX_F); this.show = this.prog(FULL_V, SHOW_F); this.bright = this.prog(FULL_V, BRIGHT_F); this.blur = this.prog(FULL_V, BLUR_F); this.ghostP = this.prog(GHOST_V, GHOST_F);
    this.empty = gl.createVertexArray()!; this.ghostV = this.boxes();
    const map = (s: number) => { const d = this.tex(s, s, gl.DEPTH_COMPONENT24, true); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); return d; };
    this.sunD = map(SUN_MAP); this.skyD = map(SKY_MAP); this.nearD = map(NEAR_MAP); this.sunF = this.target([], this.sunD); this.skyF = this.target([], this.skyD); this.nearF = this.target([], this.nearD);
    // (a phone may not draw to 32-bit colour: then 16)
    const c = this.tex(4, 4, gl.RGBA32F), f = this.target([c]); this.wide = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? gl.RGBA32F : gl.RGBA16F; gl.deleteFramebuffer(f); gl.deleteTexture(c);
  }
  private prog(v: string, f: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as Array<[number, string]>) { const q = gl.createShader(t)!; gl.shaderSource(q, HEAD + s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q) ?? 'shader'); gl.attachShader(p, q); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
    const u: Prog['u'] = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i)!.name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  private tex(w: number, h: number, f: number, soft = false) { const gl = this.gl, x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); const q = soft ? gl.LINEAR : gl.NEAREST; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, q], [gl.TEXTURE_MAG_FILTER, q], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; }
  private target(cols: WebGLTexture[], dep?: WebGLTexture) { const gl = this.gl, f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0)); if (dep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0); gl.drawBuffers(cols.length ? cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); return f; }
  private boxes() {
    const gl = this.gl, v: number[] = [];
    for (const ax of [0, 1, 2]) for (const s of [-1, 1]) { const u = (ax + 1) % 3, w = (ax + 2) % 3, p = (a: number, b: number) => { const q = [0, 0, 0]; q[ax] = s; q[u] = a * s; q[w] = b; return q; }, n = [0, 0, 0]; n[ax] = s; for (const q of [p(-1, -1), p(1, -1), p(1, 1), p(-1, -1), p(1, 1), p(-1, 1)]) v.push(...q, ...n); }
    const a = gl.createVertexArray()!; gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); } gl.bindVertexArray(null);
    return a;
  }
  /** fit the canvas to its place on the page; true if that changed it */
  size(): boolean {
    const gl = this.gl, b = this.canvas.getBoundingClientRect(), r = Math.min(devicePixelRatio || 1, 2), W = Math.max(8, Math.round(b.width * r)), H = Math.max(8, Math.round(b.height * r)), s = Math.min(1, Math.sqrt(1.5e6 / (W * H))), w = Math.round(W * s), h = Math.round(H * s);
    if (w === this.w && h === this.h) return false;
    for (const x of [this.cM, this.dM, this.cL, ...this.cA, ...this.cB]) if (x) gl.deleteTexture(x); for (const x of [this.fM, this.fL, ...this.fA, ...this.fB]) if (x) gl.deleteFramebuffer(x);
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    this.dM = this.tex(w, h, gl.DEPTH_COMPONENT24); this.cM = this.tex(w, h, gl.RGBA16F); this.fM = this.target([this.cM], this.dM); this.cL = this.tex(w, h, gl.RGBA16F, true); this.fL = this.target([this.cL], this.dM); this.cA = [0, 1].map(() => this.tex(w, h, this.wide)); this.fA = this.cA.map((c) => this.target([c])); this.cB = [0, 1].map(() => this.tex(w >> 2, h >> 2, gl.RGBA16F, true)); this.fB = this.cB.map((c) => this.target([c]));
    this.gathered = 0;
    return true;
  }
  get aspect() { return this.w / Math.max(1, this.h); }
  /** a piece of the place, new or made again; or gone */
  put(id: string, m: Meshed | null, settle = false) {
    const gl = this.gl, had = this.pieces.get(id);
    if (had) { gl.deleteVertexArray(had.vao); gl.deleteBuffer(had.vb); gl.deleteBuffer(had.ib); this.pieces.delete(id); }
    if (m) {
      const vao = gl.createVertexArray()!, vb = gl.createBuffer()!, ib = gl.createBuffer()!;
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 8); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12); gl.bindVertexArray(null);
      // (parts are laid out from a cell's corner; cells are centred on whole numbers)
      const o: V3 = [m.o[0] - 0.5, m.o[1] - 0.5, m.o[2] - 0.5]; let foot = Infinity; const q = new Int16Array(m.v.buffer, m.v.byteOffset, m.v.byteLength >> 1); for (let i = 1; i < q.length; i += 8) if (q[i] < foot) foot = q[i];
      this.pieces.set(id, { vao, vb, ib, n: m.i.length, coarse: m.coarse, o, s: m.s, foot: o[1] + (foot / 32767) * m.s, born: settle ? this.time : -9, spots: m.spots, lamps: m.lamps, bytes: m.v.byteLength + m.i.byteLength });
    } else if (!had) return;
    this.stale();
  }
  has(id: string) { return this.pieces.has(id); }
  /** the build, or the sun, has changed: its light is worked out again */
  stale() { this.fresh = false; this.bounces = null; this.gathered = 0; }
  bounds(mid: V3, far: number) { if (mid.every((v, i) => Math.abs(v - this.mid[i]) < 1e-3) && Math.abs(far - this.far) < 1e-3) return; this.mid = mid; this.far = far; this.stale(); }
  get triangles() { let n = 0; for (const p of this.pieces.values()) n += p.n / 3; return n; }
  get bytes() { let n = 0; for (const p of this.pieces.values()) n += p.bytes; return n; }
  /** is anything still settling */
  get settling() { for (const p of this.pieces.values()) if (this.time - p.born < 0.7) return true; return false; }

  private geometry(g: Prog, M: Float32Array, coarse: boolean, cull: boolean, skip = '') {
    const gl = this.gl; gl.useProgram(g.p); gl.uniformMatrix4fv(g.u.uM, false, M);
    // (nearest first, so what's hidden isn't painted)
    const list = [...this.pieces]; if (cull) { const far = (p: Piece) => M[3] * p.o[0] + M[7] * p.o[1] + M[11] * p.o[2] - p.s * 0.5; list.sort((a, b) => far(a[1]) - far(b[1])); }
    for (const [id, p] of list) {
      if (id === skip) continue;
      if (cull) { const [x, y, z] = p.o, w = M[3] * x + M[7] * y + M[11] * z + M[15], r = p.s * 1.733, off = (i: number) => { const v = M[i] * x + M[i + 4] * y + M[i + 8] * z + M[i + 12], n = Math.hypot(M[i], M[i + 4], M[i + 8]) + Math.hypot(M[3], M[7], M[11]); return Math.abs(v) > w + r * n; }; if (off(0) || off(1)) continue; }
      const t = this.time - p.born, blocks = id.startsWith('set'), grow = t > 0.7 || t < 0 ? 1 : blocks ? Math.min(1.2, 1 - Math.exp(-t * 13) * Math.cos(t * 19)) : 1 + 0.035 * Math.exp(-t * 9) * Math.sin(t * 34);
      gl.uniform3fv(g.u.uO, p.o); gl.uniform1f(g.u.uS, p.s); gl.uniform1f(g.u.uGrow, grow); gl.uniform1f(g.u.uFoot, p.foot);
      gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, coarse ? p.coarse : p.n, gl.UNSIGNED_INT, 0);
    }
  }
  private shadow(f: WebGLFramebuffer, s: number, M: Float32Array, coarse: boolean) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, s, s); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); this.geometry(this.depth, M, coarse, false, 'table'); gl.disable(gl.POLYGON_OFFSET_FILL); }
  /** everything, as seen from far off in a direction */
  private from(d: V3) { return mul(ortho(-this.far, this.far, -this.far, this.far, 1, 2 * this.far + 30), look(add(this.mid, times(d, this.far + 12)), this.mid)); }

  /** where the sunlit places throw light back from, each with its strength; and the lamps */
  private findLight() {
    const list: Float32Array[] = []; let n = 0; this.lamps = [];
    for (const p of this.pieces.values()) { if (p.spots.length) { list.push(p.spots); n += p.spots.length / 9; } for (let i = 0; i < p.lamps.length; i += 7) this.lamps.push({ p: [p.lamps[i] - 0.5, p.lamps[i + 1] - 0.5, p.lamps[i + 2] - 0.5], n: [p.lamps[i + 3], p.lamps[i + 4], p.lamps[i + 5]], k: p.lamps[i + 6] }); }
    const out: Array<{ p: V3; n: V3; c: V3 }> = [], { sun, c } = this.day; let tries = 0;
    if (n && c[0] > 0.05) while (out.length < STILL && tries < 2500) {
      let j = Math.floor(((tries++ * 0.618034) % 1) * n), a = 0; while (j >= list[a].length / 9) j -= list[a++].length / 9;
      const s = list[a], q = j * 9, N: V3 = [s[q + 3], s[q + 4], s[q + 5]], k = dot(N, sun), p: V3 = [s[q] - 0.5, s[q + 1] - 0.5, s[q + 2] - 0.5];
      if (k > 0.04 && this.clear(add(p, times(N, 0.2)), sun)) out.push({ p, n: N, c: [s[q + 6], s[q + 7], s[q + 8]].map((v) => Math.pow(v / 255, 2.2) * k) as V3 });
    }
    // (each stands for its share of all of them)
    const share = out.length ? (n * SPOT * out.length) / tries / Math.PI : 0;
    for (const b of out) b.c = b.c.map((v, i) => v * c[i] * share) as V3;
    this.bounces = out;
  }

  /** one picture: while it moves (plain light, the shadows kept), or the next of a still one */
  draw(s: Shot, moving: boolean) {
    const gl = this.gl, u = this.lit.u, { day } = this, i = moving ? 0 : this.gathered, coarse = moving && this.less > 0;
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL);
    const around = (d: V3, r: number, a: number): V3 => { const p = norm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), t = cross(d, p), q = Math.sqrt(r); return add(times(p, q * Math.cos(a * 6.28318)), times(t, q * Math.sin(a * 6.28318))); };
    const sun = moving ? day.sun : norm(add(day.sun, times(around(day.sun, halton(i + 1, 2), halton(i + 1, 3)), 0.022)));
    const uz = -0.22 + (1.22 * ((i + halton(i + 1, 7)) % STILL)) / STILL, ua = halton(i + 1, 5) * 6.28318, ur = Math.sqrt(Math.max(0, 1 - uz * uz)), skyD: V3 = moving ? norm([-0.5, 1, -0.35]) : [Math.cos(ua) * ur, uz, Math.sin(ua) * ur];
    if (!moving || !this.fresh || this.settling) {
      this.sunM = this.from(sun); this.skyM = this.from(skyD);
      this.shadow(this.sunF, SUN_MAP, this.sunM, coarse); this.shadow(this.skyF, SKY_MAP, this.skyM, true);
      this.fresh = moving;
    }
    let vp: V3 = [0, -99, 0], vn: V3 = [0, 1, 0], vc: V3 = [0, 0, 0], near = 1.6, vm: Float32Array = new Float32Array(16);
    if (!moving) {
      if (!this.bounces) this.findLight();
      const B = this.bounces!, lit = B.length > 0, dark = day.dark > 0 && this.lamps.length > 0 && (!lit || i % 2 === 1), both = day.dark > 0 && this.lamps.length > 0 && lit ? 2 : 1;
      if (dark) { const L = this.lamps[Math.floor(((i * 0.618034) % 1) * this.lamps.length)]; vp = L.p; vn = L.n; near = 0.12; vc = [1.5, 0.82, 0.36].map((v) => (v * L.k * day.dark * this.lamps.length * both) / 17) as V3; }
      else if (lit) { const b = B[(i * 37) % B.length]; vp = b.p; vn = b.n; vc = times(b.c, both); }
      if (dark || lit) { const e = add(vp, times(vn, 0.06)); vm = mul(persp(1.9, 1, 0.05, Math.max(30, this.far * 2)), look(e, add(e, vn))); this.shadow(this.nearF, NEAR_MAP, vm, true); }
    }
    // (the eye, somewhere over its lens, and a part of a pixel aside)
    const fro = norm([s.eye[0] - s.at[0], s.eye[1] - s.at[1], s.eye[2] - s.at[2]]), dist = Math.hypot(s.eye[0] - s.at[0], s.eye[1] - s.at[1], s.eye[2] - s.at[2]), lens = moving ? 0 : 0.0066 * dist * Math.min(1.25, 0.5 + 4 / (dist * s.tan));
    const eye = add(s.eye, times(around(fro, halton(i + 1, 3), halton(i + 1, 5)), lens)), scale = moving ? [1, 1, 0.7, 0.5][this.less] : 1, w = Math.round(this.w * scale), h = Math.round(this.h * scale), view = eyeOf({ ...s, eye }, this.aspect, moving ? 0 : ((halton(i + 1, 2) - 0.5) * 2) / w, moving ? 0 : ((halton(i + 1, 3) - 0.5) * 2) / h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, moving ? this.fL : this.fM); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.useProgram(this.back.p); gl.uniform3fv(this.back.u.uB, day.back); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.lit.p); ([[this.sunD, 'tSun'], [this.skyD, 'tSky'], [this.nearD, 'tV']] as Array<[WebGLTexture, string]>).forEach(([t, k], q) => { gl.activeTexture(gl.TEXTURE0 + q); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[k], q); });
    gl.uniformMatrix4fv(u.uSunM, false, this.sunM); gl.uniformMatrix4fv(u.uSkyM, false, this.skyM); gl.uniformMatrix4fv(u.uVM, false, vm);
    const up = Math.max(0, skyD[1]), sc = skyD[1] < 0 ? [0.42, 0.34, 0.26] : [0.98 - 0.52 * up, 0.86 - 0.26 * up, 0.74 + 0.16 * up], am = moving ? day.sky : 0, set = (k: string, v: number[]) => gl.uniform3fv(u[k], v);
    set('uEye', eye); set('uSun', sun); set('uSunC', day.c); set('uSky', skyD); set('uSkyC', sc.map((v, q) => v * 1.71 * day.sky * day.tint[q] * (moving ? 0.34 : 1))); set('uUp', day.tint.map((v, q) => v * am * [0.44, 0.47, 0.56][q])); set('uDown', day.tint.map((v, q) => v * am * [0.3, 0.24, 0.18][q] * (0.5 + day.c[0] / 5))); set('uEnv', day.back); set('uVP', vp); set('uVN', vn); set('uVC', vc); set('uMid', this.mid);
    gl.uniform1f(u.uLamp, day.lamp); gl.uniform1f(u.uNear, near); gl.uniform1f(u.uCap, i < 24 && !(day.dark > 0.5) ? 1.1 : 4); gl.uniform1f(u.uWide, this.far * 2.6); gl.uniform2f(u.uRes, w, h);
    this.geometry(this.lit, view, coarse, true);
    if (moving) { this.gathered = 0; return; }
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fA[i % 2]); const m = this.mix; gl.useProgram(m.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.cM); gl.uniform1i(m.u.t, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.cA[1 - (i % 2)]); gl.uniform1i(m.u.p, 1); gl.uniform1f(m.u.k, 1 / (i + 1)); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.gathered = i + 1;
  }
  /** put what there is on the screen: the average, over what was drawn while it moved; and the boxes on top */
  present(s: Shot) {
    const gl = this.gl, W = this.w >> 2, H = this.h >> 2, unit = (n: number, t: WebGLTexture) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
    const picture = ({ p, u }: Prog) => { gl.useProgram(p); unit(0, this.cA[(Math.max(1, this.gathered) - 1) % 2]); gl.uniform1i(u.t, 0); unit(1, this.cL); gl.uniform1i(u.m, 1); gl.uniform1f(u.k, Math.min(1, this.gathered / 20)); gl.uniform1f(u.ex, this.day.ex); gl.uniform1f(u.sc, [1, 1, 0.7, 0.5][this.less]); gl.uniform2f(u.px, 1 / this.w, 1 / this.h); };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    gl.viewport(0, 0, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fB[0]); picture(this.bright); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.blur.p); gl.uniform1i(this.blur.u.t, 0); for (const [from, to, x, y] of [[0, 1, 1, 0], [1, 0, 0, 1]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fB[to]); unit(0, this.cB[from]); gl.uniform2f(this.blur.u.d, x / W, y / H); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); picture(this.show); unit(2, this.cB[0]); gl.uniform1i(this.show.u.g, 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!this.ghosts.length) return;
    const g = this.ghostP; gl.useProgram(g.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE); gl.bindVertexArray(this.ghostV); const M = eyeOf(s, this.aspect);
    for (const b of this.ghosts) { const m = M.slice(); for (const c of [0, 4, 8]) for (let r = 0; r < 4; r++) m[c + r] *= b.grow; for (let r = 0; r < 4; r++) m[12 + r] = M[12 + r] + M[r] * b.at[0] + M[4 + r] * b.at[1] + M[8 + r] * b.at[2]; gl.uniformMatrix4fv(g.u.uM, false, m); gl.uniform3f(g.u.uO, 0, 0, 0); gl.uniform4fv(g.u.uC, b.c); gl.drawArrays(gl.TRIANGLES, 0, 36); }
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  }
}
