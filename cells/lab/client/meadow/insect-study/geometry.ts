import { type Wings } from '../wings';
import { specimen, type Model } from './model';
import { insectShaders } from './shaders';
import { SOLID } from './species';

/** Starts a program compiling. Asking how it went makes the page wait for it, so that is left to `finish`. */
export function beginProgram(g: WebGL2RenderingContext, v: string, f: string) {
  const p = g.createProgram()!,
    shaders: WebGLShader[] = [];
  for (const [type, src] of [
    [g.VERTEX_SHADER, v],
    [g.FRAGMENT_SHADER, f],
  ] as const) {
    const s = g.createShader(type)!;
    g.shaderSource(s, src);
    g.compileShader(s);
    g.attachShader(p, s);
    shaders.push(s);
  }
  g.linkProgram(p);
  const parallel = g.getExtension('KHR_parallel_shader_compile');
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    /** Compiled, as far as can be told without waiting. */
    done: (): boolean => !parallel || g.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR),
    finish() {
      if (!g.getProgramParameter(p, g.LINK_STATUS))
        throw Error(shaders.map((s) => g.getShaderInfoLog(s)).join('') || g.getProgramInfoLog(p) || 'Shader link failed.');
      shaders.forEach((s) => g.deleteShader(s));
      return {
        p,
        u: (name: string) => {
          if (!locations.has(name)) locations.set(name, g.getUniformLocation(p, name));
          return locations.get(name)!;
        },
      };
    },
  };
}
export const compileProgram = (g: WebGL2RenderingContext, v: string, f: string) => beginProgram(g, v, f).finish();

export type Program = ReturnType<typeof compileProgram>;
/** A flying bee's wings, too quick to see: drawn at these points of their stroke at once, closest where they turn. */
const STROKE = [-1, -0.87, -0.5, 0, 0.5, 0.87, 1];
/** How much of the coat to draw for an insect so many pixels long. Fewer hairs are drawn wider, to cover as much. */
export const coatShare = (pixels: number) => Math.min(1, Math.max(0.12, pixels / 620));
export function insectGeometry(
  g: WebGL2RenderingContext,
  atlas: Pick<Wings, 'box' | 'marks' | 'margins'>,
  wingTextureUnit: number,
  environment?: { head: string; light: string },
) {
  const sources = insectShaders(environment);
  const started = [
    beginProgram(g, sources.solidVertex, sources.solidFragment),
    beginProgram(g, sources.surfaceVertex, sources.surfaceFragment),
  ];
  let solid: Program, surface: Program;
  const programs = () => {
    if (surface) return;
    [solid, surface] = started.map((s) => s.finish());
    g.useProgram(surface.p);
    g.uniform1i(surface.u('uWings'), wingTextureUnit);
  };
  function buffer(data: number[] | Float32Array) {
    const b = g.createBuffer()!;
    g.bindBuffer(g.ARRAY_BUFFER, b);
    g.bufferData(g.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), g.STATIC_DRAW);
    return b;
  }
  function attribute(i: number, n: number, stride: number, offset: number, divisor = 0) {
    g.enableVertexAttribArray(i);
    g.vertexAttribPointer(i, n, g.FLOAT, false, stride * 4, offset * 4);
    g.vertexAttribDivisor(i, divisor);
  }
  const corners: number[] = [];
  for (const face of [
    [4, 5, 7, 6],
    [0, 2, 3, 1],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [1, 3, 7, 5],
    [0, 4, 6, 2],
  ]) {
    for (const id of [face[0], face[1], face[2], face[0], face[2], face[3]])
      corners.push(id & 1 ? 1 : -1, id & 2 ? 1 : -1, id & 4 ? 1 : -1);
  }
  const cube = buffer(corners);
  function mesh(data: number[] | Float32Array) {
    const vao = g.createVertexArray()!;
    g.bindVertexArray(vao);
    buffer(data);
    attribute(0, 3, 11, 0);
    attribute(1, 3, 11, 3);
    attribute(2, 2, 11, 6);
    attribute(3, 3, 11, 8);
    return { vao, count: data.length / 11 };
  }
  function upload(model: Model) {
    const vao = g.createVertexArray()!;
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, cube);
    attribute(0, 3, 3, 0);
    buffer(model.solids);
    for (let k = 0; k < 4; k++) attribute(1 + k, 4, 16, k * 4, 1);
    const surfaces = mesh(model.surfaces),
      hairs = mesh(model.hairs),
      membranes = mesh(model.membranes);

    return { vao, count: model.solids.length / 16, surfaces, hairs, membranes };
  }
  const models = new Map<number, ReturnType<typeof upload>>();
  function prepare(index: number) {
    let m = models.get(index);
    if (!m) {
      m = upload(specimen(index, atlas, !environment, environment ? 0.6 : 1));
      models.set(index, m);
    }
    return m;
  }
  /** `share`: how much of the coat (coatShare); `flying`: a bee's wings blurred over their stroke. */
  function draw(
    index: number,
    pose: (p: Program) => void,
    translucent: boolean,
    fromLeft: boolean,
    share = 1,
    flying = false,
  ) {
    programs();
    const m = prepare(index),
      { wings, plan } = SOLID[index];
    // (where its head and its wings are hinged)
    const setup = (p: Program) => {
      pose(p);
      if (!plan) return;
      const { t, tr, wings: [w] } = plan;
      g.uniform3f(p.u('uNeck'), t[0] + tr[0] * 0.66, 0, plan.h[2] + 0.012);
      g.uniform4f(p.u('uHinge'), w.root[0] - 0.03, w.root[1] - 0.004, w.root[2] - 0.015, plan.sweep);
    };
    if (!translucent) {
      setup(solid);
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);
      g.bindVertexArray(m.vao);
      g.drawArraysInstanced(g.TRIANGLES, 0, 36, m.count);
      g.disable(g.CULL_FACE);
      setup(surface);
      g.uniform4fv(surface.u('uBox[0]'), atlas.box.subarray(wings * 4, wings * 4 + 8));
      g.uniform4fv(surface.u('uMark[0]'), atlas.marks.subarray(wings * 4, wings * 4 + 8));
      g.uniform1i(surface.u('uSheet'), wings);
      g.bindVertexArray(m.surfaces.vao);
      if (m.surfaces.count) g.drawArrays(g.TRIANGLES, 0, m.surfaces.count);
      // (the hairs lie in no order, so the first of them are an even thinning of the whole coat)
      const all = m.hairs.count / 9,
        full = environment ? all / 0.6 : all,
        hairs = Math.min(all, Math.ceil(full * share));
      g.uniform1f(surface.u('uHairWidth'), Math.min(3.5, full / hairs));
      g.bindVertexArray(m.hairs.vao);
      g.drawArrays(g.TRIANGLES, 0, hairs * 9);
      return 3;
    }
    if (!m.membranes.count) return 0;
    setup(surface);
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    g.depthMask(false);
    g.bindVertexArray(m.membranes.vao);
    const count = m.membranes.count / 2,
      far = fromLeft ? count : 0;
    const stroke = flying ? STROKE : [0];
    g.uniform1f(surface.u('uWingShare'), flying ? 0.34 : 1);
    for (const start of [far, count - far])
      for (const beat of stroke) {
        g.uniform1f(surface.u('uBeat'), beat);
        g.drawArrays(g.TRIANGLES, start, count);
      }
    g.depthMask(true);
    g.disable(g.BLEND);
    return 2 * stroke.length;
  }
  return Object.assign(draw, { prepare, compiled: () => started.every((s) => s.done()) });
}
