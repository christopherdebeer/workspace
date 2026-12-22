import { bakeWings, WING_N } from '../wings';
import { add, cross, dot, mul, sub, unit, type Vec } from './model';
import { skyFragment, skyVertex } from './shaders';
import { insectGeometry, compileProgram, type Program } from './geometry';

interface Camera {
  eye: Vec;
  forward: Vec;
  right: Vec;
  vp: Float32Array;
}
function camera(eye: Vec, target: Vec, aspect: number, ortho = false): Camera {
  const f = unit(sub(target, eye)),
    r = unit(cross(f, [0, 0, 1])),
    u = cross(r, f);
  const near = 0.06,
    far = 16,
    tan = 0.238,
    half = 2.3;
  const sx = ortho ? 1 / half : 1 / (tan * aspect),
    sy = ortho ? 1 / half : 1 / tan;
  const sz = ortho ? 2 / (far - near) : (far + near) / (far - near);
  const zOff = ortho ? -(far + near) / (far - near) : (-2 * near * far) / (far - near);
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    m[4 * i] = r[i] * sx;
    m[4 * i + 1] = u[i] * sy;
    m[4 * i + 2] = f[i] * sz;
    m[4 * i + 3] = ortho ? 0 : f[i];
  }
  m[12] = -dot(r, eye) * sx;
  m[13] = -dot(u, eye) * sy;
  m[14] = -dot(f, eye) * sz + zOff;
  m[15] = ortho ? 1 : -dot(f, eye);
  return { eye, forward: f, right: r, vp: m };
}
const light = camera(mul(unit([-0.385, -0.505, 0.772]), 5), [0, 0, 0], 1, true);
const SHADOW_SIZE = 1024;
export interface Orbit {
  yaw: number;
  elevation: number;
  zoom: number;
}

export function createStudy(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: false });
  if (!gl) throw Error('This study needs WebGL 2.');
  const g = gl;
  const sky = compileProgram(g, skyVertex, skyFragment);
  function shadowTarget() {
    const depth = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, depth);
    g.texStorage2D(g.TEXTURE_2D, 1, g.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    for (const pname of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
      g.texParameteri(g.TEXTURE_2D, pname, g.LINEAR);
    for (const pname of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
      g.texParameteri(g.TEXTURE_2D, pname, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE);
    const fb = g.createFramebuffer()!;
    g.bindFramebuffer(g.FRAMEBUFFER, fb);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, depth, 0);
    g.drawBuffers([g.NONE]);
    g.readBuffer(g.NONE);
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      throw Error('Could not create the shadow map.');
    return { depth, fb };
  }
  const atlas = bakeWings(),
    wingTex = g.createTexture()!;
  g.activeTexture(g.TEXTURE1);
  g.bindTexture(g.TEXTURE_2D_ARRAY, wingTex);
  g.texImage3D(g.TEXTURE_2D_ARRAY, 0, g.RGBA16F, WING_N, WING_N, 6, 0, g.RGBA, g.FLOAT, atlas.data);
  for (const pname of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
    g.texParameteri(g.TEXTURE_2D_ARRAY, pname, g.LINEAR);
  for (const pname of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
    g.texParameteri(g.TEXTURE_2D_ARRAY, pname, g.CLAMP_TO_EDGE);
  g.activeTexture(g.TEXTURE0);
  const models = [shadowTarget(), shadowTarget()];
  const drawInsect = insectGeometry(g, atlas, 1);
  g.bindFramebuffer(g.FRAMEBUFFER, null);
  g.bindVertexArray(null);
  function setup(p: Program, cam: Camera, shadow: boolean, bee: number, t: number) {
    g.useProgram(p.p);
    g.uniformMatrix4fv(p.u('uVP'), false, cam.vp);
    g.uniformMatrix4fv(p.u('uLightVP'), false, light.vp);
    g.uniform3fv(p.u('uEye'), cam.eye);
    g.uniform3fv(p.u('uDirection'), cam.forward);
    g.uniform3fv(p.u('uRight'), cam.right);
    g.uniform1f(p.u('uTime'), t);
    g.uniform1f(p.u('uSpecies'), bee);
    g.uniform1f(p.u('uShadowPass'), +shadow);
    g.uniform1i(p.u('uDepth'), 0);
  }
  const shadowTime = [-1, -1];
  function geometry(bee: number, cam: Camera, t: number, shadow: boolean) {
    g.enable(g.DEPTH_TEST);
    g.depthMask(true);
    g.disable(g.BLEND);
    const prepare = (program: Program) => setup(program, cam, shadow, bee, t);
    drawInsect(bee, prepare, false, false);
    if (!shadow) drawInsect(bee, prepare, true, cam.eye[1] < 0);
  }
  return function draw(
    views: { index: number; view: Orbit; x: number; y: number; w: number; h: number }[],
    time: number,
  ) {
    for (const { index, view, x, y, w, h } of views) {
      const m = models[index];
      if (shadowTime[index] < 0 || Math.abs(time - shadowTime[index]) > 0.065) {
        g.disable(g.SCISSOR_TEST);
        g.bindFramebuffer(g.FRAMEBUFFER, m.fb);
        g.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
        g.bindTexture(g.TEXTURE_2D, models[1 - index].depth);
        g.clear(g.DEPTH_BUFFER_BIT);
        geometry(index, light, time, true);
        shadowTime[index] = time;
      }
      const aspect = w / h,
        target: Vec = index ? [-0.08, 0, 0.22] : [-0.09, 0, 0.28],
        span = (index ? 0.98 : 1.05) * view.zoom * (views.length === 1 ? 0.86 : 1);
      const dist = span / (0.238 * Math.min(aspect, 1)),
        horizontal = dist * Math.cos(view.elevation);
      const eye: Vec = add(target, [
        horizontal * Math.cos(view.yaw),
        horizontal * Math.sin(view.yaw),
        dist * Math.sin(view.elevation),
      ]);
      const cam = camera(eye, target, aspect);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(x, y, w, h);
      g.scissor(x, y, w, h);
      g.enable(g.SCISSOR_TEST);
      g.clear(g.DEPTH_BUFFER_BIT);
      g.disable(g.DEPTH_TEST);
      g.disable(g.CULL_FACE);
      g.bindVertexArray(null);
      g.useProgram(sky.p);
      g.uniform3fv(sky.u('uDirection'), cam.forward);
      g.uniform3fv(sky.u('uRight'), cam.right);
      g.uniform1f(sky.u('uSpecies'), index);
      g.uniform1f(sky.u('uAspect'), aspect);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.bindTexture(g.TEXTURE_2D, m.depth);
      geometry(index, cam, time, false);
    }
    g.disable(g.SCISSOR_TEST);
    g.bindVertexArray(null);
  };
}
