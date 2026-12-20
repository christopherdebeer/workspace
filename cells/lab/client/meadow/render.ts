/**
 * The meadow's renderer (WebGL2): the ground, then the leaves, the blades and the flowers, each one instanced draw,
 * into an antialiased frame with alpha-to-coverage (so a leaf's or a petal's outline is smooth and a hair-thin needle
 * is drawn as faint as it is thin); first the same draws from the sun, into a shadow map.
 */
import { BLADE_FS, BLADE_VS, FLOWER_FS, FLOWER_VS, GROUND_FS, GROUND_VS, LEAF_FS, LEAF_VS, VIGNETTE_FS, VIGNETTE_VS } from './shaders';
import { BLADE, HEAD, LEAF, type Meadow } from './meadow';

type M4 = Float32Array;
const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const norm = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function lookAt(eye: number[], at: number[], up: number[]): M4 {
  const f = norm([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), s = norm(cross(f, up)), u = cross(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
}
const perspective = (fovy: number, aspect: number, n: number, f: number): M4 => {
  const t = 1 / Math.tan(fovy / 2);
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
};
const ortho = (l: number, r: number, b: number, t: number, n: number, f: number): M4 =>
  new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);

export interface View { width: number; height: number; centre: [number, number]; camH: number; fovy: number }
export interface Frame { time: number; wind: number; windDir: [number, number]; touch: [number, number, number, number] }

/** the sun: high, from the upper left of the frame */
export const SUN = norm([-.42, .5, 1]);
export const SHADOW_SIZE = 2048;

export function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const compile = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(`meadow shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(`meadow program: ${gl.getProgramInfoLog(p)}`);
    return p;
  };
  const programs = { blade: compile(BLADE_VS, BLADE_FS), leaf: compile(LEAF_VS, LEAF_FS), flower: compile(FLOWER_VS, FLOWER_FS), ground: compile(GROUND_VS, GROUND_FS), vignette: compile(VIGNETTE_VS, VIGNETTE_FS) };

  // ── base meshes: a blade strip, a leaf grid, a flower grid, a quad ──
  const strip: number[] = []; for (let i = 0; i <= 7; i++) strip.push(i / 7, -1, i / 7, 1);
  const grid = (nx: number, ny: number, x0: number, x1: number, y0: number, y1: number) => {
    const v: number[] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = (a: number, b: number) => [x0 + (x1 - x0) * a / nx, y0 + (y1 - y0) * b / ny];
      v.push(...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1));
    }
    return v;
  };
  const leafGrid = grid(4, 3, 0, 1, -.5, .5), flowerGrid = grid(5, 5, -1, 1, -1, 1), quad = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];

  type Layer = { vao: WebGLVertexArrayObject; inst: WebGLBuffer; count: number; verts: number; mode: number; prog: WebGLProgram };
  const layer = (prog: WebGLProgram, base: number[], mode: number, names: string[]): Layer => {
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(base), gl.STATIC_DRAW);
    const lv = gl.getAttribLocation(prog, 'aV'); gl.enableVertexAttribArray(lv); gl.vertexAttribPointer(lv, 2, gl.FLOAT, false, 0, 0);
    const inst = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    names.forEach((n, i) => {
      const l = gl.getAttribLocation(prog, n); if (l < 0) return;
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, names.length * 16, i * 16); gl.vertexAttribDivisor(l, 1);
    });
    gl.bindVertexArray(null);
    return { vao, inst, count: 0, verts: base.length / 2, mode, prog };
  };
  const blades = layer(programs.blade, strip, gl.TRIANGLE_STRIP, ['aR', 'aM', 'aT', 'aC', 'aP']);
  const leaves = layer(programs.leaf, leafGrid, gl.TRIANGLES, ['aA', 'aB', 'aC', 'aP']);
  const flowers = layer(programs.flower, flowerGrid, gl.TRIANGLES, ['aA', 'aB', 'aC', 'aD', 'aP']);
  const groundVao = gl.createVertexArray()!; gl.bindVertexArray(groundVao);
  const qb = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quad), gl.STATIC_DRAW);
  for (const p of [programs.ground, programs.vignette]) { const l = gl.getAttribLocation(p, 'aV'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); }
  gl.bindVertexArray(null);

  // ── the shadow map ──
  const shadowTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const shadowFb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  const u = (p: WebGLProgram, name: string) => { let m = uniforms.get(p); if (!m) uniforms.set(p, m = new Map()); if (!m.has(name)) m.set(name, gl.getUniformLocation(p, name)); return m.get(name)!; };
  let bounds: [number, number, number, number] = [-1, -1, 1, 1];

  return {
    gl,
    /** new plants (a new seed, or a new patch on a resize) */
    load(m: Meadow) {
      bounds = m.bounds;
      for (const [L, data, n, stride] of [[blades, m.blades, m.nBlades, BLADE], [leaves, m.leaves, m.nLeaves, LEAF], [flowers, m.heads, m.nHeads, HEAD]] as const) {
        gl.bindBuffer(gl.ARRAY_BUFFER, L.inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); L.count = n;
        if (data.length !== n * stride) throw Error('meadow: instance data size');
      }
    },
    draw(view: View, f: Frame) {
      const { width: W, height: H, centre, camH, fovy } = view, aspect = W / H;
      const eye = [centre[0], centre[1], camH];
      const VP = mul(perspective(fovy, aspect, .3, camH + .5), lookAt(eye, [centre[0], centre[1], 0], [0, 1, 0]));
      // the sun's view: an ortho box round the patch, up to the tallest plant
      const [x0, y0, x1, y1] = bounds, mid = [(x0 + x1) / 2, (y0 + y1) / 2, .3];
      const LV = lookAt([mid[0] + SUN[0] * 2, mid[1] + SUN[1] * 2, mid[2] + SUN[2] * 2], mid, [0, 1, 0]);
      let lx0 = 1e9, lx1 = -1e9, ly0 = 1e9, ly1 = -1e9, lz0 = 1e9, lz1 = -1e9;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [0, .8]) {
        const q = [0, 1, 2].map((i) => LV[i] * x + LV[4 + i] * y + LV[8 + i] * z + LV[12 + i]);
        lx0 = Math.min(lx0, q[0]); lx1 = Math.max(lx1, q[0]); ly0 = Math.min(ly0, q[1]); ly1 = Math.max(ly1, q[1]); lz0 = Math.min(lz0, -q[2]); lz1 = Math.max(lz1, -q[2]);
      }
      const LVP = mul(ortho(lx0, lx1, ly0, ly1, lz0 - .05, lz1 + .05), LV);
      const pixK = 2 * Math.tan(fovy / 2) / H;

      const common = (p: WebGLProgram, vp: M4, shadow: boolean) => {
        gl.useProgram(p);
        gl.uniformMatrix4fv(u(p, 'uVP'), false, vp);
        gl.uniform1f(u(p, 'uTime'), f.time); gl.uniform1f(u(p, 'uWind'), f.wind); gl.uniform2fv(u(p, 'uWindDir'), f.windDir);
        gl.uniform4fv(u(p, 'uTouch'), f.touch); gl.uniform1f(u(p, 'uShadowPass'), shadow ? 1 : 0);
        gl.uniform1f(u(p, 'uPixK'), shadow ? (lx1 - lx0) / SHADOW_SIZE / camH : pixK); gl.uniform1f(u(p, 'uCamH'), camH);
        gl.uniform3fv(u(p, 'uSun'), SUN); gl.uniform3fv(u(p, 'uEye'), eye);
        gl.uniformMatrix4fv(u(p, 'uLightVP'), false, LVP); gl.uniform1f(u(p, 'uExposure'), 1.05); gl.uniform1f(u(p, 'uShadowTexel'), 1 / SHADOW_SIZE);
        gl.uniform1i(u(p, 'uShadow'), 0); gl.uniform4fv(u(p, 'uBounds'), [x0 - .3, y0 - .3, x1 + .3, y1 + .3]);
      };
      const pass = (vp: M4, shadow: boolean) => {
        common(programs.ground, vp, shadow); gl.bindVertexArray(groundVao); if (!shadow) gl.drawArrays(gl.TRIANGLES, 0, 6);
        for (const L of [leaves, blades, flowers]) {
          if (!L.count) continue;
          common(L.prog, vp, shadow); gl.bindVertexArray(L.vao); gl.drawArraysInstanced(L.mode, 0, L.verts, L.count);
        }
      };
      // the sun's pass: depth only
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb); gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      pass(LVP, true);
      // the frame
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      gl.clearColor(.02, .025, .015, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      pass(VP, false);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      // the vignette, multiplied
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      gl.useProgram(programs.vignette); gl.uniform2f(u(programs.vignette, 'uAspect'), Math.max(1, aspect), Math.max(1, 1 / aspect));
      gl.bindVertexArray(groundVao); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
    },
    /** a screen point (CSS px from the top left) on the plane at height z */
    unproject(view: View, px: number, py: number, cssW: number, cssH: number, z = .3): [number, number] {
      const ty = Math.tan(view.fovy / 2) * (view.camH - z), tx = ty * cssW / cssH;
      return [view.centre[0] + (px / cssW * 2 - 1) * tx, view.centre[1] - (py / cssH * 2 - 1) * ty];
    },
  };
}
