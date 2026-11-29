/**
 * A small WebGL2 renderer for blocked-out geometry: instanced boxes (centre, size, yaw, colour,
 * how much each glows), lines for cameras and overlays, and a stencil for the windows so the
 * carriage can be seen reflected in them, faintly, as night glass does.
 */
import type { M4, V3 } from './m';

export type Tag = 'int' | 'ceil' | 'glass' | 'ext' | 'fig' | 'mark';
export interface Box { c: V3; s: V3; yaw: number; col: V3; e: number; tag: Tag; side?: number }
export interface Rect { x: number; y: number; w: number; h: number }

const BOX_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec3 ic; layout(location=3) in vec3 isz; layout(location=4) in float iy; layout(location=5) in vec4 icol;
uniform mat4 vp; out vec3 vN; out vec3 vW; out vec4 vC;
void main(){
  float c=cos(iy), s=sin(iy);
  vec3 l=p*isz; vec3 r=vec3(l.x*c+l.z*s, l.y, -l.x*s+l.z*c);
  vec3 w=ic+r; vN=vec3(n.x*c+n.z*s, n.y, -n.x*s+n.z*c); vW=w; vC=icol;
  gl_Position=vp*vec4(w,1.);
}`;
const BOX_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec4 vC; uniform vec3 eye; uniform float fogD; uniform vec3 fogC; uniform float gain; out vec4 o;
void main(){
  vec3 N=normalize(vN); vec3 L=normalize(vec3(.35,1.,.25));
  float sh=.36+.40*max(dot(N,L),0.)+.18*(N.y*.5+.5)+.05*abs(N.x);
  vec3 col=mix(vC.rgb*sh, vC.rgb, vC.a);
  float f=1.-exp(-length(vW-eye)*fogD);
  col=mix(col, fogC, clamp(f,0.,1.));
  o=vec4(col*gain,1.);
}`;
const LINE_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 c; uniform mat4 vp; out vec3 vc;
void main(){ vc=c; gl_Position=vp*vec4(p,1.); }`;
const LINE_FS = `#version 300 es
precision mediump float; in vec3 vc; out vec4 o; void main(){ o=vec4(vc,1.); }`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
    return sh;
  };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? 'link');
  return pr;
}

function cube(): Float32Array {
  // six faces, two triangles each, position + normal, counter-clockwise from outside
  const f: number[] = [];
  const face = (n: V3, u: V3, v: V3) => {
    const c = (a: number, b: number): number[] => [n[0] * .5 + u[0] * a + v[0] * b, n[1] * .5 + u[1] * a + v[1] * b, n[2] * .5 + u[2] * a + v[2] * b, ...n];
    f.push(...c(-.5, -.5), ...c(.5, -.5), ...c(.5, .5), ...c(-.5, -.5), ...c(.5, .5), ...c(-.5, .5));
  };
  face([1, 0, 0], [0, 0, -1], [0, 1, 0]); face([-1, 0, 0], [0, 0, 1], [0, 1, 0]);
  face([0, 1, 0], [1, 0, 0], [0, 0, -1]); face([0, -1, 0], [1, 0, 0], [0, 0, 1]);
  face([0, 0, 1], [1, 0, 0], [0, 1, 0]); face([0, 0, -1], [-1, 0, 0], [0, 1, 0]);
  return new Float32Array(f);
}

export class Renderer {
  gl: WebGL2RenderingContext;
  private box: WebGLProgram; private line: WebGLProgram;
  private vao: WebGLVertexArrayObject; private inst: WebGLBuffer;
  private lvao: WebGLVertexArrayObject; private lbuf: WebGLBuffer;
  private data = new Float32Array(11 * 4096);
  private u: Record<string, WebGLUniformLocation | null>;
  private lu: WebGLUniformLocation | null;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, stencil: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is needed');
    this.gl = gl;
    this.box = compile(gl, BOX_VS, BOX_FS);
    this.line = compile(gl, LINE_VS, LINE_FS);
    this.u = Object.fromEntries(['vp', 'eye', 'fogD', 'fogC', 'gain'].map((k) => [k, gl.getUniformLocation(this.box, k)]));
    this.lu = gl.getUniformLocation(this.line, 'vp');

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const at = (loc: number, size: number, off: number) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 44, off); gl.vertexAttribDivisor(loc, 1);
    };
    at(2, 3, 0); at(3, 3, 12); at(4, 1, 24); at(5, 4, 28);

    this.lvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lvao);
    this.lbuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lbuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }

  /** set the drawing rectangle (CSS-free device pixels, origin bottom left) and clear it */
  frame(r: Rect, col: V3) {
    const gl = this.gl;
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(r.x, r.y, r.w, r.h); gl.scissor(r.x, r.y, r.w, r.h);
    gl.clearColor(col[0], col[1], col[2], 1); gl.clearStencil(0);
    gl.depthMask(true); gl.stencilMask(0xff); gl.colorMask(true, true, true, true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  }

  private upload(list: Box[], mirror: number | null, gain = 1): number {
    const n = Math.min(list.length, 4096), d = this.data;
    for (let i = 0; i < n; i++) {
      const b = list[i], o = i * 11;
      d[o] = b.c[0]; d[o + 1] = b.c[1]; d[o + 2] = mirror === null ? b.c[2] : 2 * mirror - b.c[2];
      d[o + 3] = b.s[0]; d[o + 4] = b.s[1]; d[o + 5] = b.s[2];
      d[o + 6] = mirror === null ? b.yaw : -b.yaw;
      d[o + 7] = b.col[0] * gain; d[o + 8] = b.col[1] * gain; d[o + 9] = b.col[2] * gain; d[o + 10] = b.e;
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 11);
    return n;
  }

  private use(vp: M4, eye: V3, fog: number, fogC: V3, gain: number) {
    const gl = this.gl;
    gl.useProgram(this.box);
    gl.uniformMatrix4fv(this.u.vp, false, vp);
    gl.uniform3fv(this.u.eye, eye); gl.uniform1f(this.u.fogD, fog); gl.uniform3fv(this.u.fogC, fogC); gl.uniform1f(this.u.gain, gain);
    gl.bindVertexArray(this.vao);
  }

  /** opaque boxes */
  boxes(list: Box[], vp: M4, eye: V3, fog = 0, fogC: V3 = [0, 0, 0]) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    this.use(vp, eye, fog, fogC, 1);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.upload(list, null));
  }

  /** window panes into the stencil (1 for the +z side, 2 for -z), where they can be seen */
  panes(list: Box[], vp: M4, eye: V3) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.stencilMask(0xff);
    gl.colorMask(false, false, false, false); gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.use(vp, eye, 0, [0, 0, 0], 1);
    for (const side of [1, -1]) {
      const sel = list.filter((b) => b.side === side);
      gl.stencilFunc(gl.ALWAYS, side === 1 ? 1 : 2, 0xff);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.upload(sel, null));
    }
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.CULL_FACE);
  }

  /** the carriage mirrored in each wall's glass, added faintly through the panes */
  reflections(list: Box[], vp: M4, eye: V3, wall: number, strength: number) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.stencilMask(0);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.CULL_FACE);
    this.use(vp, eye, 0.05, [0, 0, 0], strength);
    for (const side of [1, -1]) {
      gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
      // a fresh depth for the mirrored world, kept inside the panes
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.upload(list, side * wall));
    }
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff);
  }

  lines(pts: number[], vp: M4, depth: boolean) {
    if (!pts.length) return;
    const gl = this.gl;
    gl.useProgram(this.line);
    gl.uniformMatrix4fv(this.lu, false, vp);
    gl.bindVertexArray(this.lvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lbuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
    if (depth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    gl.drawArrays(gl.LINES, 0, pts.length / 6);
  }
}
