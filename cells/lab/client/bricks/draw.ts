/**
 * Drawing the build (WebGL2): bricks and studs, each one a box or a stud drawn many times over. A picture's drawn when
 * something has changed, and only then. Once it's still, more are averaged into it (`picture.ts`), each with the sun a hair to one
 * side and everything a part of a pixel over: so shadows soften with distance and edges are smooth. How light it is stays
 * the same. Then nothing's drawn at all.
 */
import { H, PLATE, type Brick, type C3, type Rect, type World } from './build';
import { linear, rgbOf } from './colours';
import { AIR_F, BACK_F, CARD_F, COPY_F, FLOOR_F, FLOOR_V, FULL_V, SHOW_F, SOLID_F, SOLID_V } from './glsl';
import { boxMesh, studMesh } from './meshes';
import { Picture, program, spread, type Prog } from './picture';
import { camera, clamp, cross, unit, type Cam } from './view';

/** the sun: over your shoulder as you first see it, so one side's in its light and the other just catches it */
const SUN = (() => { const a = -1.86, e = 0.83; return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)] as C3; })();
/** while it moves, and a phone's slow: how much smaller the picture is drawn */
const PART = [1, 0.8, 0.64, 0.5];
type Mesh = { vao: WebGLVertexArrayObject; n: number };
type Lot = { meshes: Mesh[]; buf: WebGLBuffer; n: number };
/** a brick, wherever it is (it needn't be on a stud) */
export interface Loose { at: C3; w: number; d: number; h: number; colour: number; alpha: number }
/** all there is to a picture, besides the build */
export interface Scene { cam: Cam; stud: number; hand: Loose | null; chosen: Brick | null; next: { brick: Loose; box: DOMRect; on: boolean; yaw: number; pitch: number } | null }

export class Draw {
  private gl: WebGL2RenderingContext;
  private back: Prog; private solid: Prog; private floor: Prog; private card: Prog; private airy: Prog;
  /** the picture it's drawn in: and how far along that is */
  pic: Picture;
  private empty: WebGLVertexArrayObject;
  private bricks: Lot; private studs: Lot; private plate: Lot; private plateStuds: Lot; private few: Lot; private fewStuds: Lot;
  private cells: WebGLTexture; private high: WebGLTexture; private highs = new Uint8Array(0); private air: WebGLTexture | null = null; private airF: WebGLFramebuffer; private airIs = ''; private rows = 8; private deep = 256; private kept = { x0: 0, z0: 0, w: 0, d: 0, top: 0 };
  private base: Rect = { x0: 0, z0: 0, x1: 0, z1: 0 }; private baseCol: C3 = [1, 1, 1];
  private sharp = 1;
  /** how much less it draws while it moves (0: no less) */
  less = 0;
  triangles = 0;

  constructor(private canvas: HTMLCanvasElement, private small = false) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('this browser has no WebGL 2');
    this.gl = gl; this.pic = new Picture(gl, FULL_V, SHOW_F, COPY_F);
    const made = (v: string, f: string) => program(gl, v, f); this.back = made(FULL_V, BACK_F); this.solid = made(SOLID_V, SOLID_F); this.floor = made(FLOOR_V, FLOOR_F); this.card = made(FULL_V, CARD_F); this.airy = made(FULL_V, AIR_F);
    this.empty = gl.createVertexArray()!;
    const boxes = [boxMesh()], stud = [studMesh(20, 0.035), studMesh(12, 0.035), studMesh(8, 0)];
    this.bricks = this.lot(boxes); this.studs = this.lot(stud); this.plate = this.lot(boxes); this.plateStuds = this.lot(stud); this.deep = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE); this.few = this.lot(boxes); this.fewStuds = this.lot(stud.slice(0, 1));
    this.cells = gl.createTexture()!; this.high = gl.createTexture()!; this.airF = gl.createFramebuffer()!; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }
  private lot(meshes: number[][]): Lot {
    const gl = this.gl, buf = gl.createBuffer()!;
    return { buf, n: 0, meshes: meshes.map((m) => {
      const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m), gl.STATIC_DRAW);
      for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [i, n, at] of [[2, 3, 0], [3, 3, 3], [4, 4, 6], [5, 1, 10]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, at * 4); gl.vertexAttribDivisor(i, 1); }
      gl.bindVertexArray(null); return { vao, n: m.length / 6 };
    }) };
  }
  private fill(l: Lot, v: number[]) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW); l.n = v.length / 11; }
  private draw(l: Lot, which = 0) { const gl = this.gl, m = l.meshes[which]; if (!l.n) return; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, l.n); this.triangles += (m.n / 3) * l.n; }

  /** fit the canvas to the page; true if that changed it */
  size(): boolean {
    const r = Math.min(devicePixelRatio || 1, 2.5) * (this.small ? 0.7 : 1), W = Math.max(8, innerWidth * r), Hh = Math.max(8, innerHeight * r), s = Math.min(1, Math.sqrt(1.5e6 / (W * Hh))), w = Math.round(W * s), h = Math.round(Hh * s); this.sharp = w / innerWidth;
    if (!this.pic.size(w, h)) return false; this.canvas.width = w; this.canvas.height = h; return true;
  }

  /** the base, and its studs that show */
  ground(world: World, base: Rect, colour: C3) {
    const si: number[] = [], b0 = linear(colour); this.base = base; this.baseCol = b0;
    for (let z = base.z0; z < base.z1; z++) for (let x = base.x0; x < base.x1; x++) if (!world.at(x, 0, z)) si.push(x, 0, z, 1, 1, 1, ...b0, 1, 3);
    this.fill(this.plate, [base.x0 - 0.02, -0.32, base.z0 - 0.02, base.x1 - base.x0 + 0.04, 0.32, base.z1 - base.z0 + 0.04, ...b0, 1, 3]); this.fill(this.plateStuds, si);
  }
  /** the build, as it is now (`lift`: how far each brick still has to come down) */
  build(world: World, lift: Map<number, number>) {
    const bi: number[] = [], si: number[] = [];
    world.bricks.forEach((b, id) => {
      if (!b) return; const c = linear(rgbOf(b.colour)), y = b.at[1] * PLATE + (lift.get(id) ?? 0) * PLATE * 3, top = b.at[1] + b.h - 1;
      bi.push(b.at[0], y, b.at[2], b.w, b.h * PLATE, b.d, ...c, 1, 0);
      for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) if (world.studShows(b.at[0] + x, top, b.at[2] + z)) si.push(b.at[0] + x, y + b.h * PLATE, b.at[2] + z, 1, 1, 1, ...c, 1, 0);
    });
    this.fill(this.bricks, bi); this.fill(this.studs, si);
  }

  private of: World | null = null;
  /** the cells, for the light: those that have changed, or all of them if there's more of the world than there was */
  light(world: World) {
    const gl = this.gl, { x0, z0, w, d, top } = world, k = this.kept, f = world.changes(), whole = world !== this.of || w !== k.w || d !== k.d || x0 !== k.x0 || z0 !== k.z0; if (!whole && !f) return;
    const lo: C3 = whole ? [x0, 0, z0] : f!.lo, hi: C3 = whole ? [x0 + w, H, z0 + d] : f!.hi, W = hi[0] - lo[0], T = hi[1] - lo[1], D = hi[2] - lo[2], v = new Uint8Array(W * T * D * 4), colours = new Map<number, C3>();
    for (let y = lo[1]; y < Math.min(hi[1], top); y++) for (let z = lo[2]; z < hi[2]; z++) for (let x = lo[0]; x < hi[0]; x++) {
      const id = world.at(x, y, z); if (!id) continue; let c = colours.get(id); if (!c) colours.set(id, (c = linear(rgbOf(world.bricks[id - 1]!.colour)).map((q) => Math.round(q * 255)) as C3));
      const i = (x - lo[0] + W * (y - lo[1] + T * (z - lo[2]))) * 4; v[i] = c[0]; v[i + 1] = c[1]; v[i + 2] = c[2]; v[i + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, this.cells);
    if (w !== k.w || d !== k.d) { gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, w, H, d, 0, gl.RGBA, gl.UNSIGNED_BYTE, v); this.edges(gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texSubImage3D(gl.TEXTURE_3D, 0, lo[0] - x0, lo[1], lo[2] - z0, W, T, D, gl.RGBA, gl.UNSIGNED_BYTE, v);
    // (and how high the highest thing stands in each patch of four cells by four)
    const a = w / 4, b = d / 4; if (this.highs.length !== a * b || whole) this.highs = new Uint8Array(a * b); for (let j = Math.max(0, (lo[2] - z0) >> 2); j < b && z0 + j * 4 < hi[2]; j++) for (let i = Math.max(0, (lo[0] - x0) >> 2); i < a && x0 + i * 4 < hi[0]; i++) { let y = top; const any = (q: number) => { for (let k = 0; k < 16; k++) if (world.at(x0 + i * 4 + (k & 3), q, z0 + j * 4 + (k >> 2))) return true; return false; }; while (y && !any(y - 1)) y--; this.highs[j * a + i] = y; }
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.high); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, a, b, 0, gl.RED, gl.UNSIGNED_BYTE, this.highs); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.activeTexture(gl.TEXTURE0);
    gl.generateMipmap(gl.TEXTURE_3D); this.kept = { x0, z0, w, d, top }; this.of = world;
    const s = this.stale; this.stale = whole || !s ? { lo, hi } : { lo: lo.map((q, a) => Math.min(q, s.lo[a])) as C3, hi: hi.map((q, a) => Math.max(q, s.hi[a])) as C3 };
  }
  private edges(small: number) { const gl = this.gl; for (const [k, q] of [[gl.TEXTURE_MIN_FILTER, small], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, q); }
  /** the cells whose light isn't worked out yet */
  private stale: { lo: C3; hi: C3 } | null = null;
  /** the light in the air, from the cells: a layer at a time, for each of the six ways a face might look; only as far round
   * what's changed as it makes a difference */
  private breathe() {
    const { gl, kept: { x0, z0, w, d, top } } = this, rows = d * 6 > this.deep ? 0 : Math.min(H, Math.ceil((top + 5) / 8) * 8), is = [x0, z0, w, rows, d].join(), s = this.stale!; this.stale = null; this.rows = rows; gl.activeTexture(gl.TEXTURE3);
    // (more than this phone can keep: then it's as light all over as where nothing's near)
    if (!rows) return;
    const whole = is !== this.airIs, lo = whole ? [0, 0, 0] : [Math.max(0, s.lo[0] - x0 - 14), Math.max(0, s.lo[1] - 24), Math.max(0, s.lo[2] - z0 - 14)], hi = whole ? [w, rows, d] : [Math.min(w, s.hi[0] - x0 + 14), Math.min(rows, s.hi[1] + 24), Math.min(d, s.hi[2] - z0 + 14)];
    if (whole) { gl.deleteTexture(this.air); this.air = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.air); gl.texStorage3D(gl.TEXTURE_3D, 1, this.pic.sums ? gl.RGBA16F : gl.RGBA8, w, rows, d * 6); this.edges(gl.LINEAR); this.airIs = is; }
    gl.bindTexture(gl.TEXTURE_3D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, this.cells); gl.bindFramebuffer(gl.FRAMEBUFFER, this.airF); gl.viewport(0, 0, w, rows); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.SCISSOR_TEST); gl.scissor(lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]);
    this.tell(this.airy, null, SUN, [0, 0]); gl.bindVertexArray(this.empty);
    for (let k = 0; k < 6; k++) { const n = [0, 0, 0]; n[k >> 1] = k & 1 ? -1 : 1; gl.uniform3f(this.airy.u.uN, n[0], n[1], n[2]); for (let z = lo[2]; z < hi[2]; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.air, 0, k * d + z); gl.uniform1f(this.airy.u.uZ, z); gl.drawArrays(gl.TRIANGLES, 0, 3); } }
    gl.disable(gl.SCISSOR_TEST);
  }

  private tell(q: Prog, c: Cam | null, sun: C3, shake: [number, number]) {
    const { gl, kept: k, base: b } = this, { u } = q; gl.useProgram(q.p); if (c) gl.uniformMatrix4fv(u.uVP, false, c.vp); if (u.uAir) { gl.uniform1i(u.uAir, 3); gl.uniform1f(u.uRows, this.rows); } gl.uniform2f(u.uShake, ...shake); gl.uniform1i(u.uCells, 0); gl.uniform1i(u.uHigh, 4); gl.uniform3f(u.uBox, k.x0, 0, k.z0); gl.uniform3f(u.uBoxN, k.w, H, k.d); gl.uniform3f(u.uSun, ...sun); gl.uniform4f(u.uBase, b.x0, b.z0, b.x1, b.z1); gl.uniform1f(u.uTop, k.top + 0.01);
    if (u.uGround) gl.uniform3f(u.uGround, ...(this.baseCol.map((v) => v * 0.5 + 0.17) as C3)); if (c && u.uEye) gl.uniform3f(u.uEye, ...c.eye);
  }
  private one(s: Scene, w: number, h: number, sun: C3, shake: [number, number]) {
    const gl = this.gl, { solid } = this; this.triangles = 0; if (this.stale) this.breathe(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, this.air);
    this.pic.begin(w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.enable(gl.CULL_FACE); gl.depthFunc(gl.LEQUAL);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, this.cells);
    gl.useProgram(this.back.p); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // (the shade on what it stands on, over the backdrop)
    this.tell(this.floor, s.cam, sun, shake); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST);
    this.tell(solid, s.cam, sun, shake); gl.uniform1f(solid.u.uPlain, 0); gl.uniform1f(solid.u.uStud, 0); this.draw(this.bricks); this.draw(this.plate); gl.uniform1f(solid.u.uStud, 1);
    // (rounder studs the nearer you are, unless there are thousands)
    for (const l of [this.studs, this.plateStuds]) this.draw(l, Math.max(s.stud > 24 ? 0 : s.stud > 11 ? 1 : 2, l.n < 2500 ? 0 : l.n < 6000 ? 1 : 2));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (s.hand) {
      // (its depth first: so you see it, and through it, but not its own inside)
      this.loose(s.hand, 1); gl.colorMask(false, false, false, false); this.pair(solid); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.depthMask(false); this.pair(solid);
      // (and its outline, faintly, through whatever's in front of it)
      const b = s.hand; this.fill(this.few, [...b.at, b.w, b.h * PLATE, b.d, 1, 1, 1, 0.55, 2]); gl.depthFunc(gl.GREATER); gl.uniform1f(solid.u.uStud, 0); this.draw(this.few); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (s.chosen) { const b = s.chosen, m = 0.035; this.fill(this.few, [b.at[0] - m, b.at[1] * PLATE - m, b.at[2] - m, b.w + m * 2, b.h * PLATE + m * 2, b.d + m * 2, 1, 1, 1, 1, 2]); gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform1f(solid.u.uStud, 0); this.draw(this.few); gl.depthMask(true); gl.disable(gl.BLEND); }
    if (s.next) {
      // the next brick, in its corner: lying as it'd go down, seen from where you are
      const k = (this.sharp * w) / this.pic.w, { box, brick: b, on, yaw, pitch } = s.next, x = Math.round(box.left * k), y = h - Math.round(box.bottom * k), bw = Math.round(box.width * k), bh = Math.round(box.height * k), r = Math.hypot(b.w, b.d) * 1.75 + 2, c = Math.cos(pitch), a: C3 = [c * Math.cos(yaw), Math.sin(pitch), c * Math.sin(yaw)];
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.viewport(x, y, bw, bh); gl.useProgram(this.card.p); gl.uniform2f(this.card.u.uSize, bw, bh); gl.uniform1f(this.card.u.uOn, on ? 1 : 0); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      if (b.alpha > 0) { gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, bw, bh); gl.clear(gl.DEPTH_BUFFER_BIT); this.tell(solid, camera([a[0] * r, a[1] * r + 0.1, a[2] * r], unit([-a[0], -a[1], -a[2]]), bw / bh, 18 / box.height, r), SUN, [(shake[0] * w) / bw, (shake[1] * h) / bh]); gl.uniform1f(solid.u.uPlain, 1); this.loose(b, 0); this.pair(solid); gl.uniform1f(solid.u.uPlain, 0); gl.disable(gl.SCISSOR_TEST); }
      gl.viewport(0, 0, w, h);
    }
  }
  private loose(b: Loose, kind: number) {
    const c = linear(rgbOf(b.colour)), si: number[] = []; for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) si.push(b.at[0] + x, b.at[1] + b.h * PLATE, b.at[2] + z, 1, 1, 1, ...c, b.alpha, kind);
    this.fill(this.few, [...b.at, b.w, b.h * PLATE, b.d, ...c, b.alpha, kind]); this.fill(this.fewStuds, si);
  }
  private pair(q: Prog) { const gl = this.gl; gl.uniform1f(q.u.uStud, 0); this.draw(this.few); gl.uniform1f(q.u.uStud, 1); this.draw(this.fewStuds); }
  /** something's changed: a picture of it as it is */
  moving(s: Scene) {
    const part = PART[clamp(this.less, 0, PART.length - 1)], { w, h } = this.pic; this.one(s, Math.round(w * part), Math.round(h * part), SUN, [0, 0]); this.pic.first(part);
  }
  /** nothing has: one more for the average */
  still(s: Scene) {
    const { w, h } = this.pic, i = this.pic.gathered + 1, r = 0.034 * Math.sqrt(spread(i, 5)), a = spread(i, 7) * Math.PI * 2, x = unit([SUN[2], 0, -SUN[0]]), y = cross(SUN, x), sun = unit([0, 1, 2].map((k) => SUN[k] + x[k] * Math.cos(a) * r + y[k] * Math.sin(a) * r) as C3);
    this.one(s, w, h, sun, [((spread(i, 2) - 0.5) * 2) / w, ((spread(i, 3) - 0.5) * 2) / h]); this.pic.more();
  }
}
