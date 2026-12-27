/** The mouse on the GPU: its skin, its tubes and its coat, drawn into whichever pass the meadow is making (render.ts). */
import { beginProgram, type Program } from '../insect-study/geometry';
import { earAt, EAR_L, EAR_R, EYE, EYE_R, HAIR, hairs, NOSE, SKULL, skinMesh, VERTEX, type V3 } from './shape';
import { TUBE, type Rigged } from './rig';
import { SDF_FS, SHELL_FS, SHELL_VS, SKIN_FS, SKIN_VS, STRAND_FS, STRAND_VS, TUBE_FS, TUBE_VS } from './shaders';

export type CoatKind = 'strands' | 'shells' | 'sdf' | 'none';
export const COATS: CoatKind[] = ['strands', 'shells', 'sdf', 'none'];
/** how many shells, and how many steps the ray takes */
const LAYERS = 28, STEPS = 28;
type GL = WebGL2RenderingContext;

export function createMouse(gl: GL, coat: CoatKind = 'strands') {
  const begun = { skin: beginProgram(gl, SKIN_VS, SKIN_FS), tube: beginProgram(gl, TUBE_VS, TUBE_FS), strand: beginProgram(gl, STRAND_VS, STRAND_FS), shell: beginProgram(gl, SHELL_VS, coat === 'sdf' ? SDF_FS : SHELL_FS) };
  let P: Record<keyof typeof begun, Program> | undefined;
  let mesh: { vao: WebGLVertexArrayObject; shell: WebGLVertexArrayObject; count: number; body: number }, hair: { vao: WebGLVertexArrayObject; count: number; whiskers: number }, tubes: { vao: WebGLVertexArrayObject; inst: WebGLBuffer; count: number };
  const buffer = (d: ArrayBufferView, target: number = gl.ARRAY_BUFFER) => { const b = gl.createBuffer()!; gl.bindBuffer(target, b); gl.bufferData(target, d, gl.STATIC_DRAW); return b; };
  const attribute = (p: Program, name: string, n: number, stride: number, offset: number, each = 0) => { const l = gl.getAttribLocation(p.p, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, offset * 4); gl.vertexAttribDivisor(l, each); };
  const array = (make: () => void) => { const v = gl.createVertexArray()!; gl.bindVertexArray(v); make(); gl.bindVertexArray(null); return v; };

  /** its eyes, nose and ears, after its body in the one mesh */
  function features(v: number[], idx: number[], from: number) {
    const push = (p: V3, n: V3, kind: number, bone: number) => { v.push(...p, ...n, 0, 0, 1, 0, kind, 0, bone, bone, bone, 1, 0); return from + v.length / VERTEX - 1; };
    const ball = (c: V3, r: V3, kind: number) => {
      const rows: number[][] = [];
      for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI; rows.push([]); for (let j = 0; j <= 18; j++) { const b = j / 18 * Math.PI * 2, n: V3 = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]; rows[i].push(push([c[0] + n[0] * r[0], c[1] + n[1] * r[1], c[2] + n[2] * r[2]], n, kind, SKULL)); } }
      for (let i = 0; i < 12; i++) for (let j = 0; j < 18; j++) idx.push(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]);
    };
    for (const s of [1, -1]) {
      ball([EYE[0], EYE[1] * s, EYE[2]], [EYE_R, EYE_R * .92, EYE_R], 3);
      const rows: number[][] = [], U = 12, W = 12;
      for (let i = 0; i <= U; i++) { rows.push([]); for (let j = 0; j <= W; j++) {
        const u = i / U, w = j / W * 2 - 1, p = earAt(u, w), a = earAt(Math.min(.99, u + .02), w), b = earAt(Math.max(0, u - .02), w), c = earAt(u, w + .03), d = earAt(u, w - .03), d1 = a.map((q, k) => q - b[k]), d2 = c.map((q, k) => q - d[k]);
        const n = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]], l = Math.hypot(...n) || 1;
        rows[i].push(push([p[0], p[1] * s, p[2]], [n[0] / l, n[1] / l * s, n[2] / l], 2, s > 0 ? EAR_L : EAR_R));
      } }
      for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) idx.push(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]);
    }
    ball([NOSE[0] - .06, 0, NOSE[2] + .02], [.1, .105, .085], 4);
  }
  /** made ready a step at a time, so no frame waits long; true once it is */
  let step = 0, skin: ReturnType<typeof skinMesh>;
  function prepare(): boolean {
    if (step === 0) skin = skinMesh();
    else if (step === 1) {
      if (!Object.values(begun).every((b) => b.done())) return false;
      P = Object.fromEntries(Object.entries(begun).map(([k, b]) => [k, b.finish()])) as typeof P;
    } else if (step === 2) {
      const more: number[] = [], idx: number[] = [], n = skin.vertices.length / VERTEX; features(more, idx, n);
      const v = new Float32Array(skin.vertices.length + more.length); v.set(skin.vertices); v.set(more, skin.vertices.length);
      const b = buffer(v), e = buffer(Uint16Array.from([...skin.indices, ...idx]), gl.ELEMENT_ARRAY_BUFFER);
      const vao = (p: Program) => array(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
        [['aP', 3, 0], ['aN', 3, 3], ['aLay', 3, 6], ['aC', 3, 9], ['aB', 3, 12], ['aW', 2, 15]].forEach(([name, k, o]) => attribute(p, name as string, k as number, VERTEX, o as number));
      });
      mesh = { vao: vao(P!.skin), shell: vao(P!.shell), count: skin.indices.length + idx.length, body: skin.indices.length };
    } else if (step === 3) {
      const h = hairs(skin), strip: number[] = []; for (let i = 0; i <= 4; i++) strip.push(i / 4, -1, i / 4, 1);
      hair = { count: h.count, whiskers: h.whiskers, vao: array(() => { buffer(new Float32Array(strip)); attribute(P!.strand, 'aV', 2, 2, 0); buffer(h.data); ['aA', 'aB', 'aC', 'aD'].forEach((n, i) => attribute(P!.strand, n, 4, HAIR, i * 4, 1)); }) };
    } else if (step === 4) {
      const v: number[] = [], N = 8, R = 10; for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) v.push((i + a) / N, (j + b) / R * Math.PI * 2);
      const inst = gl.createBuffer()!;
      tubes = { inst, count: 0, vao: array(() => { buffer(new Float32Array(v)); attribute(P!.tube, 'aV', 2, 2, 0); gl.bindBuffer(gl.ARRAY_BUFFER, inst); ['aA', 'aB1', 'aC1', 'aD'].forEach((n, i) => attribute(P!.tube, n, 4, TUBE, i * 4, 1)); }) };
    } else return true;
    step++; return step > 4;
  }
  return {
    prepare, ready: () => step > 4,
    /** `share`: how much of its coat to draw (1 close to; fewer hairs, wider, farther off). Gives how many draws it took */
    draw(common: (p: WebGLProgram) => void, shadow: boolean, sun: number[], r: Rigged, share: number, sniff = 0): number {
      if (step <= 4) return 0;
      let draws = 2;
      const use = (p: Program) => { common(p.p); gl.uniform1f(p.u('uOpen'), .35); gl.uniformMatrix4fv(p.u('uBone[0]'), false, r.bones); gl.uniform3fv(p.u('uSunWay'), sun); gl.uniform1f(p.u('uSniff'), sniff); };
      use(P!.skin); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      use(P!.tube); gl.bindVertexArray(tubes.vao); gl.bindBuffer(gl.ARRAY_BUFFER, tubes.inst); gl.bufferData(gl.ARRAY_BUFFER, r.tubes, gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, 480, r.count);
      if (coat === 'none') { gl.bindVertexArray(null); return draws; }
      // (its shadow is cast by a sixth of its hairs, whichever coat it wears; its whiskers are hairs in all of them)
      const s = shadow ? Math.min(share, .16) : share, all = hair.count, n = shadow || coat === 'strands' ? Math.max(hair.whiskers, Math.ceil(all * s)) : hair.whiskers;
      use(P!.strand); gl.uniform1f(P!.strand.u('uWide'), Math.min(4, Math.pow(all / n, .85))); gl.bindVertexArray(hair.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, n); draws++;
      if (!shadow && coat !== 'strands') {
        use(P!.shell); gl.uniform1f(P!.shell.u('uCells'), 26); gl.bindVertexArray(mesh.shell); draws++;
        if (coat === 'shells') { gl.uniform1f(P!.shell.u('uLayers'), LAYERS); gl.drawElementsInstanced(gl.TRIANGLES, mesh.body, gl.UNSIGNED_SHORT, 0, LAYERS); }
        else { gl.uniform1f(P!.shell.u('uLayers'), 1); gl.uniform1f(P!.shell.u('uSteps'), STEPS); gl.drawElementsInstanced(gl.TRIANGLES, mesh.body, gl.UNSIGNED_SHORT, 0, 1); }
      }
      gl.bindVertexArray(null);
      return draws;
    },
  };
}
export type Mouse = ReturnType<typeof createMouse>;
