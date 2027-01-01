/**
 * A picture that's drawn when something's changed, and then, once nothing has, made finer: `STILL` more of it, each a
 * little different (by whoever draws it), averaged, and brought up over the first. Bricks and the tray each have one.
 */
export const STILL = 24;
export type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

export function program(gl: WebGL2RenderingContext, v: string, f: string): Prog {
  const p = gl.createProgram()!;
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as Array<[number, string]>) { const q = gl.createShader(t)!; gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q) ?? 'shader'); gl.attachShader(p, q); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
  const u: Prog['u'] = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i)!.name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}
/** a run of numbers spread evenly (Halton), for the average */
export const spread = (i: number, b: number) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; r += f * (n % b); } return r; };

export class Picture {
  private show: Prog; private copy: Prog; private empty: WebGLVertexArrayObject;
  private fMany: WebGLFramebuffer | null = null; private rMany: WebGLRenderbuffer[] = []; private tOne: WebGLTexture | null = null; private fOne: WebGLFramebuffer | null = null; private tNew: WebGLTexture | null = null; private fNew: WebGLFramebuffer | null = null; private tSum: WebGLTexture | null = null; private fSum: WebGLFramebuffer | null = null;
  private many: number; private part = 1;
  /** can it be averaged, here? */
  sums: boolean;
  w = 0; h = 0;
  /** how many are in the average */
  gathered = 0;
  constructor(private gl: WebGL2RenderingContext, full: string, show: string, copy: string) {
    this.sums = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float')); this.many = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.show = program(gl, full, show); this.copy = program(gl, full, copy); this.empty = gl.createVertexArray()!;
  }
  get passes() { return this.sums ? STILL : 0; }
  /** the picture's size; true if that's changed */
  size(w: number, h: number): boolean {
    const gl = this.gl; if (w === this.w && h === this.h) return false; this.w = w; this.h = h;
    for (const t of [this.tOne, this.tNew, this.tSum]) gl.deleteTexture(t); for (const f of [this.fMany, this.fOne, this.fNew, this.fSum]) gl.deleteFramebuffer(f); for (const b of this.rMany) gl.deleteRenderbuffer(b);
    const made = (f: number) => { const t = gl.createTexture()!, b = gl.createFramebuffer()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return [t, b] as const; };
    gl.activeTexture(gl.TEXTURE1); [this.tOne, this.fOne] = made(gl.RGBA8); [this.tNew, this.fNew] = made(gl.RGBA8);
    if (this.sums) { [this.tSum, this.fSum] = made(gl.RGBA16F); this.sums = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindTexture(gl.TEXTURE_2D, this.tSum); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    this.fMany = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMany); this.rMany = ([[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const).map(([f, at]) => { const b = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.many, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b; });
    this.gathered = 0; return true;
  }
  /** draw here, this much of it */
  begin(w: number, h: number) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMany); gl.viewport(0, 0, w, h); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); }
  /** it's drawn: a first picture, only so much of its size each way (a phone that's slow) */
  first(part = 1) { this.part = part; this.settle(this.fOne, Math.round(this.w * part), Math.round(this.h * part)); this.gathered = 0; this.put(); }
  /** it's drawn: one more for the average */
  more() {
    const gl = this.gl; this.settle(this.fNew, this.w, this.h); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fSum); gl.viewport(0, 0, this.w, this.h); if (!this.gathered) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(this.copy.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tNew); gl.uniform1i(this.copy.u.uOne, 1); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
    this.gathered++; this.put();
  }
  private settle(to: WebGLFramebuffer | null, w: number, h: number) { const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fMany); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  /** onto the canvas: the first, and over it the average, as it comes up */
  put() {
    const gl = this.gl, { p, u } = this.show, t = this.gathered / STILL; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tOne); gl.uniform1i(u.uOne, 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.tSum); gl.uniform1i(u.uSum, 2); gl.uniform1f(u.uN, Math.max(1, this.gathered)); gl.uniform1f(u.uMix, t * t * (3 - 2 * t)); gl.uniform2f(u.uPart, this.part, this.part); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
  }
  /** what's on the canvas (the tests) */
  pixels(): Uint8Array { const gl = this.gl, v = new Uint8Array(this.w * this.h * 4); this.put(); gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, v); return v; }
}
