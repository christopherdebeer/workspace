import { type Wings } from '../wings';
import { specimen, type Model } from './model';
import { insectShaders } from './shaders';

export function compileProgram(g: WebGL2RenderingContext, v: string, f: string) {
  const p = g.createProgram()!;
  for (const [type, src] of [
    [g.VERTEX_SHADER, v],
    [g.FRAGMENT_SHADER, f],
  ] as const) {
    const s = g.createShader(type)!;
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS))
      throw Error(g.getShaderInfoLog(s) || 'Shader compilation failed.');
    g.attachShader(p, s);
    g.deleteShader(s);
  }
  g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p) || 'Shader link failed.');
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    u: (name: string) => {
      if (!locations.has(name)) locations.set(name, g.getUniformLocation(p, name));
      return locations.get(name)!;
    },
  };
}

export type Program = ReturnType<typeof compileProgram>;
export function insectGeometry(
  g: WebGL2RenderingContext,
  atlas: Pick<Wings, 'box' | 'marks' | 'margins'>,
  wingTextureUnit: number,
  environment?: { head: string; light: string },
) {
  const sources = insectShaders(environment);
  const solid = compileProgram(g, sources.solidVertex, sources.solidFragment);
  const surface = compileProgram(g, sources.surfaceVertex, sources.surfaceFragment);
  function buffer(data: number[]) {
    const b = g.createBuffer()!;
    g.bindBuffer(g.ARRAY_BUFFER, b);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array(data), g.STATIC_DRAW);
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
  function mesh(data: number[]) {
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
      membranes = mesh(model.membranes);

    return { vao, count: model.solids.length / 16, surfaces, membranes };
  }
  g.useProgram(surface.p);
  g.uniform4fv(surface.u('uBox[0]'), atlas.box.subarray(8, 16));
  g.uniform4fv(surface.u('uMark[0]'), atlas.marks.subarray(8, 16));
  g.uniform1i(surface.u('uWings'), wingTextureUnit);
  const models = new Map<number, ReturnType<typeof upload>>();
  return function draw(index: number, setup: (p: Program) => void, translucent: boolean, fromLeft: boolean) {
    let m = models.get(index);
    if (!m) {
      m = upload(specimen(index === 1, atlas, !environment));
      models.set(index, m);
    }
    if (!translucent) {
      setup(solid);
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);
      g.bindVertexArray(m.vao);
      g.drawArraysInstanced(g.TRIANGLES, 0, 36, m.count);
      g.disable(g.CULL_FACE);
      setup(surface);
      g.bindVertexArray(m.surfaces.vao);
      g.drawArrays(g.TRIANGLES, 0, m.surfaces.count);
      return 2;
    }
    if (!m.membranes.count) return 0;
    setup(surface);
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    g.depthMask(false);
    g.bindVertexArray(m.membranes.vao);
    const count = m.membranes.count / 2,
      far = fromLeft ? count : 0;
    g.drawArrays(g.TRIANGLES, far, count);
    g.drawArrays(g.TRIANGLES, count - far, count);
    g.depthMask(true);
    g.disable(g.BLEND);
    return 2;
  };
}
