/**
 * The meadow's renderer (WebGL2): the ground (one quad), the rocks (one instanced draw), then the leaves, the blades and the flowers, block by block of 2 × 2 tiles, each one instanced draw,
 * into an antialiased frame with alpha-to-coverage (so a leaf's or a petal's outline is smooth and a hair-thin needle
 * is drawn as faint as it is thin); first the same draws from the sun, into a shadow map. Close to the plants, the
 * frame is drawn off screen and then blurred by its depth (depth of field), focused on the flowers.
 */
import { BAKE_FS, BAKE_VS, bakeBlooms, bakePairs } from './blooms';
import { LEAF_BAKE_FS, LEAF_KINDS, LEAF_MAP, LEAF_SORTS, LEAF_WIDTH } from './leaves';
import { BLADE_FS, BLADE_VS, FLOWER_FS, FLOWER_VS, PETAL_FS, PETAL_VS, GROUND_FS, GROUND_VS, BEYOND_FS, BEYOND_VS, LEAF_FS, LEAF_VS, LIFE_FS, LIFE_VS, ROCK_FS, ROCK_VS, FRAME_VS, DOF_HALF_FS, DOF_TILE_FS, DOF_GATHER_FS, DOF_FS } from './shaders';
import { ROCK } from './rocks';
import { LIFE, perchLift, type PerchSurface } from './life';
import { TRACK_RESOLUTION, type createTrackSurface } from './track';
import type { WoodMesh } from './deadwood';
import { WOOD_VS } from './deadwood-material';
import { CAP_VS, FUNGI_FS } from './fungi-material';
import { CAP, CAPS, capMeshes, type Cap, type TurfFungi } from './turf-fungi';
import { coatShare, insectGeometry, type Program } from './insect-study/geometry';
import { modelOf, SOLID } from './insect-study/species';
import { createFootContacts } from './insect-study/contact';
import { createInsectLod, crossing, lengthOf, selectInsects } from './insect-study/lod';
import { HEAD as MEADOW_GLSL, LIGHT as MEADOW_LIGHT } from './shaders';
import { bakeWings, WING_N } from './wings';
import { createMouse, type CoatKind, type Mouse } from './mouse/draw';
import type { Rigged } from './mouse/rig';
import { BLADE, HEAD, LEAF, type Meadow } from './meadow';
import { cameraOf, farOf, nearestOf, onPlane, runsOn, type View } from './camera';
import type { Light } from './light';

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

/** a tile in view: its key, its ground [x0, y0, x1, y1], how much its plants cover the ground at its corners
 *  (x0y0, x1y0, x0y1, x1y1) */
export interface TileView { key: string; rect: [number, number, number, number]; cover: [number, number, number, number] }
/** a frame: the time, the wind, and a finger brushing now (x, y, reach, how hard; 0: none) */
export interface Frame {
  time: number; wind: number; windDir: [number, number]; finger: [number, number, number, number];
  /** the clouds (weather.ts): their offset (x, y) and how much of the sky they cover */
  cloud: [number, number, number];
  /** the hour's light (light.ts) */
  light: Light;
  /** the hour: which flowers are shut (day.ts) */
  hour: number;
  /** the eye's exposure: higher under a cloud; and what it is for (0 the eye … 1 the flowers) */
  exposure: number; key: number;
  /** a gust sent (weather.ts frontsAt): when, where its front set off along the wind, how strong (0: none) */
  gust: [number, number, number];
  /** depth of field: how deep in the view it is focused (m), and the lens's aperture (m across; 0: none) */
  focus: number; aperture: number;
}

export const SHADOW_SIZE = 2048;

export function createRenderer(canvas: HTMLCanvasElement, detailedInsects = true, solids: { mesh: WoodMesh; fs: string }[] = [], track?: ReturnType<typeof createTrackSurface>, mouseCoat?: CoatKind) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const compile = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(`meadow shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'aV');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(`meadow program: ${gl.getProgramInfoLog(p)}`);
    return p;
  };
  const programs = { blade: compile(BLADE_VS, BLADE_FS), leaf: compile(LEAF_VS, LEAF_FS), flower: compile(FLOWER_VS, FLOWER_FS), petal: compile(PETAL_VS, PETAL_FS), ground: compile(GROUND_VS, track ? GROUND_FS.replace('#version 300 es', '#version 300 es\n#define MEADOW_TRACK') : GROUND_FS), beyond: compile(BEYOND_VS, BEYOND_FS), life: compile(LIFE_VS, LIFE_FS), rock: compile(ROCK_VS, ROCK_FS), dof: compile(FRAME_VS, DOF_FS), dofHalf: compile(FRAME_VS, DOF_HALF_FS), dofTile: compile(FRAME_VS, DOF_TILE_FS), dofGather: compile(FRAME_VS, DOF_GATHER_FS) };

  // (single things made for one place: a fallen limb, what grows on it)
  const branches = solids.map(({ mesh: wood, fs }) => {
    const prog = compile(WOOD_VS, fs), vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, wood.vertices, gl.STATIC_DRAW);
    ['aV', 'aNormal', 'aGrain'].forEach((name, i) => {
      const location = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 36, i * 12);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wood.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { prog, vao, count: wood.indices.length, bounds: wood.bounds };
  });

  // ── base meshes, fine and coarse (the coarse when the camera is high: a third of the vertices, the same outlines,
  // which the fragment shaders draw): a blade strip, a leaf grid, a flower grid, a quad ──
  const strip = (n: number) => { const v: number[] = []; for (let i = 0; i <= n; i++) v.push(i / n, -1, i / n, 1); return v; };
  const grid = (nx: number, ny: number, x0: number, x1: number, y0: number, y1: number) => {
    const v: number[] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = (a: number, b: number) => [x0 + (x1 - x0) * a / nx, y0 + (y1 - y0) * b / ny];
      v.push(...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1));
    }
    return v;
  };
  const quad = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
  const baseBuf = (v: number[]) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); return { b, verts: v.length / 2 }; };
  type Kind = { prog: WebGLProgram; mode: number; names: string[]; stride: number; fine: { b: WebGLBuffer; verts: number }; coarse: { b: WebGLBuffer; verts: number } };
  const KINDS: Record<'leaves' | 'blades' | 'flowers', Kind> = {
    leaves: { prog: programs.leaf, mode: gl.TRIANGLES, names: ['aA', 'aB', 'aC', 'aP'], stride: LEAF, fine: baseBuf(grid(4, 2, 0, 1, -.5, .5)), coarse: baseBuf(grid(2, 1, 0, 1, -.5, .5)) },
    blades: { prog: programs.blade, mode: gl.TRIANGLE_STRIP, names: ['aR', 'aM', 'aT', 'aC', 'aP'], stride: BLADE, fine: baseBuf(strip(7)), coarse: baseBuf(strip(3)) },
    flowers: { prog: programs.flower, mode: gl.TRIANGLES, names: ['aA', 'aB', 'aC', 'aD', 'aP'], stride: HEAD, fine: baseBuf(grid(5, 5, -1, 1, -1, 1)), coarse: baseBuf(grid(2, 2, -1, 1, -1, 1)) },
  };
  /** one tile's plants of one kind, on the GPU: its instances, a VAO for each mesh */
  type Part = { inst: WebGLBuffer; count: number; vao: { fine: WebGLVertexArrayObject; coarse: WebGLVertexArrayObject } };
  const part = (k: Kind, data: Float32Array, count: number): Part => {
    if (data.length !== count * k.stride) throw Error('meadow: instance data size');
    const inst = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const vao = (base: { b: WebGLBuffer }) => {
      const v = gl.createVertexArray()!; gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, base.b);
      const lv = gl.getAttribLocation(k.prog, 'aV'); gl.enableVertexAttribArray(lv); gl.vertexAttribPointer(lv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      k.names.forEach((n, i) => {
        const l = gl.getAttribLocation(k.prog, n); if (l < 0) return;
        gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, k.names.length * 16, i * 16); gl.vertexAttribDivisor(l, 1);
      });
      gl.bindVertexArray(null);
      return v;
    };
    return { inst, count, vao: { fine: vao(k.fine), coarse: vao(k.coarse) } };
  };
  // ── a near head's own petals (shaders.ts PETAL_VS): one mesh, the disc's fan (65 vertices) then 30 petals of 6 × 5
  // vertices, indexed. Heads of up to 8 petals (cosmos, scarlet, purple) draw the disc and 8 petals; those with more
  // (golden, chamomile) all 30. The big heads of a tile, the few then the many, in a buffer of their own ──
  const petalMesh = (() => {
    const v: number[] = [0, 0], idx: number[] = [];
    for (let ring = 1; ring <= 4; ring++) for (let j = 0; j < 16; j++) { const a = j / 16 * Math.PI * 2, r = ring / 4; v.push(Math.cos(a) * r, Math.sin(a) * r); }
    const at = (ring: number, j: number) => ring === 0 ? 0 : 1 + (ring - 1) * 16 + (j % 16);
    for (let ring = 0; ring < 4; ring++) for (let j = 0; j < 16; j++) {
      if (ring === 0) idx.push(0, at(1, j), at(1, j + 1));
      else idx.push(at(ring, j), at(ring + 1, j), at(ring + 1, j + 1), at(ring, j), at(ring + 1, j + 1), at(ring, j + 1));
    }
    const disc = idx.length;
    for (let k = 0; k < 30; k++) {
      const base = v.length / 2;
      for (let i = 0; i <= 5; i++) for (let j = 0; j <= 4; j++) v.push(i / 5, j / 2 - 1);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const a = base + i * 5 + j, b = a + 5; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    }
    const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    const e = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return { b, e, few: disc + 8 * 120, many: disc + 30 * 120 };
  })();
  type Petals = { inst: WebGLBuffer; few: number; many: number; top: { few: [number, number]; many: [number, number] }; vao: { few: WebGLVertexArrayObject; many: WebGLVertexArrayObject } } | null;
  const FEW = new Set([0, 1, 5]), MANY = new Set([2, 6]);
  const petals = (heads: Float32Array, n: number): Petals => {
    const few: number[] = [], many: number[] = [];
    for (let i = 0; i < n; i++) { const sp = heads[i * HEAD + 11]; if (FEW.has(sp)) few.push(i); else if (MANY.has(sp)) many.push(i); }
    if (!few.length && !many.length) return null;
    const data = new Float32Array((few.length + many.length) * HEAD);
    [...few, ...many].forEach((i, o) => data.set(heads.subarray(i * HEAD, (i + 1) * HEAD), o * HEAD));
    const inst = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const prog = programs.petal, names = ['aA', 'aB', 'aC', 'aD', 'aP'];
    const vao = (first: number) => {
      const va = gl.createVertexArray()!; gl.bindVertexArray(va);
      gl.bindBuffer(gl.ARRAY_BUFFER, petalMesh.b);
      const lv = gl.getAttribLocation(prog, 'aV'); gl.enableVertexAttribArray(lv); gl.vertexAttribPointer(lv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, petalMesh.e);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      names.forEach((nm, i) => { const l = gl.getAttribLocation(prog, nm); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, HEAD * 4, first * HEAD * 4 + i * 16); gl.vertexAttribDivisor(l, 1); });
      gl.bindVertexArray(null);
      return va;
    };
    // (the biggest of them and the highest: where even those together are too small on the screen, none is drawn so)
    const top = (l: number[]): [number, number] => [Math.max(0, ...l.map((i) => heads[i * HEAD + 3])), Math.max(0, ...l.map((i) => heads[i * HEAD + 2]))];
    return { inst, few: few.length, many: many.length, top: { few: top(few), many: top(many) }, vao: { few: vao(0), many: vao(few.length) } };
  };
  type Parts = Record<'leaves' | 'blades' | 'flowers', Part> & { petals: Petals };
  const upload = (m: Pick<Meadow, 'leaves' | 'nLeaves' | 'blades' | 'nBlades' | 'heads' | 'nHeads'>): Parts =>
    ({ leaves: part(KINDS.leaves, m.leaves, m.nLeaves), blades: part(KINDS.blades, m.blades, m.nBlades), flowers: part(KINDS.flowers, m.heads, m.nHeads), petals: petals(m.heads, m.nHeads) });
  const free = (t: Parts) => {
    for (const p of [t.leaves, t.blades, t.flowers]) { gl.deleteBuffer(p.inst); gl.deleteVertexArray(p.vao.fine); gl.deleteVertexArray(p.vao.coarse); }
    if (t.petals) { gl.deleteBuffer(t.petals.inst); gl.deleteVertexArray(t.petals.vao.few); gl.deleteVertexArray(t.petals.vao.many); }
  };
  const cat = (a: Float32Array[]) => { const o = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let at = 0; for (const x of a) { o.set(x, at); at += x.length; } return o; };
  // (tiles are drawn four at a time, a block of 2 × 2 merged into one buffer once all four are grown: a quarter of the
  // draws. A tile on its own until then, and again if one of its block is let go)
  const grown = new Map<string, Meadow>();          // each tile's plants, kept to merge and part again
  const tiles = new Map<string, Parts | null>();    // a tile's own buffers (null: drawn in its block)
  const blocks = new Map<string, Parts>();
  const blockOf = (key: string) => { const [i, j] = key.split(',').map(Number); return `${Math.floor(i / 2)},${Math.floor(j / 2)}`; };
  const members = (bk: string) => { const [bi, bj] = bk.split(',').map(Number); return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => `${bi * 2 + a},${bj * 2 + b}`); };
  const groundVao = gl.createVertexArray()!; gl.bindVertexArray(groundVao);
  const qb = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quad), gl.STATIC_DRAW);
  for (const p of [programs.ground, programs.beyond, programs.dof, programs.dofHalf, programs.dofTile, programs.dofGather]) { const l = gl.getAttribLocation(p, 'aV'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); }
  gl.bindVertexArray(null);

  // ── the flowers' petals and centres (blooms.ts), read from units 6 to 9, and the leaves (leaves.ts), from 10 and 11:
  // sculpted into maps now ──
  {
    const whole = () => { gl.bindVertexArray(groundVao); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.bindVertexArray(null); };
    const maps = bakeBlooms(gl, compile(BAKE_VS, BAKE_FS), whole);
    maps.push(...bakePairs(gl, compile(BAKE_VS, LEAF_BAKE_FS), whole, LEAF_MAP, Array.from({ length: LEAF_KINDS * LEAF_SORTS }, (_, k) => [Math.floor(k / LEAF_SORTS), k % LEAF_SORTS, LEAF_WIDTH[Math.floor(k / LEAF_SORTS)]] as [number, number, number])));
    gl.useProgram(programs.leaf); gl.uniform1i(gl.getUniformLocation(programs.leaf, 'uLeafA'), 10); gl.uniform1i(gl.getUniformLocation(programs.leaf, 'uLeafB'), 11);
    maps.forEach((t, i) => { gl.activeTexture(gl.TEXTURE6 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); });
    gl.activeTexture(gl.TEXTURE0);
    for (const p of [programs.flower, programs.petal]) { gl.useProgram(p); ['uPetalA', 'uPetalB', 'uDiscA', 'uDiscB'].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(p, n), 6 + i)); }
  }

  // ── the butterflies' wings (wings.ts): six maps of distances, baked with the first insects ──
  let wingTex: WebGLTexture | null = null;
  let atlas: Pick<ReturnType<typeof bakeWings>, 'box' | 'marks' | 'margins'>;
  let updateFeet: ReturnType<typeof createFootContacts> | undefined;
  let supports: (PerchSurface | null)[] = [];
  let drawModel: ReturnType<typeof insectGeometry> | undefined;
  // (the solid insects are made ready ahead of the first that needs them, a step a frame, so none of it holds a frame up;
  // until they are, every insect is a card)
  let made = 0, lastTime = -1;
  const lod = createInsectLod();
  const makeModels = () => {
    if (made === 0) wingsReady();
    else if (made === 1) { drawModel = insectGeometry(gl, atlas, 5, { head: MEADOW_GLSL, light: MEADOW_LIGHT }); updateFeet = createFootContacts(gl); }
    else if (made === 2) { if (!drawModel!.compiled() || !updateFeet!.compiled()) return; }
    else drawModel!.prepare(made - 3);
    gl.bindVertexArray(null); made++;
  };
  const MADE = 3 + SOLID.length;
  const wingsReady = () => {
    if (wingTex) return;
    const b = bakeWings(), p = programs.life; atlas = { box: b.box, marks: b.marks, margins: b.margins };
    wingTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D_ARRAY, wingTex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, WING_N, WING_N, 6, 0, gl.RGBA, gl.FLOAT, b.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(p); gl.uniform1i(u(p, 'uWings'), 5); gl.uniform4fv(u(p, 'uWingBox'), b.box); gl.uniform4fv(u(p, 'uWingMark'), b.marks);
  };

  // ── a mouse (mouse/): its bones as they are this frame, and where it is ──
  const mouse: Mouse | null = mouseCoat ? createMouse(gl, mouseCoat) : null;
  let mousePose: { rigged: Rigged; at: [number, number, number]; sniff: number } | null = null, stands = [0, 0, 0, 0];

  // ── life (life.ts): a card for each insect and seed, its instances rewritten each frame ──
  const lifeVao = gl.createVertexArray()!, lifeInst = gl.createBuffer()!;
  const cardRows = new Float32Array(64 * LIFE);
  let allLife: Float32Array = new Float32Array(0), totalLife = 0, followedRow = -1, modelRows: number[] = [], turns: number[] = [];
  let lifeCount = 0, loadN = 0, loadAt: Float32Array = new Float32Array(4);
  gl.bindVertexArray(lifeVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  { const l = gl.getAttribLocation(programs.life, 'aV'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); }
  gl.bindBuffer(gl.ARRAY_BUFFER, lifeInst); gl.bufferData(gl.ARRAY_BUFFER, 64 * LIFE * 4, gl.DYNAMIC_DRAW);
  ['aA', 'aB', 'aC', 'aP', 'aD'].forEach((n, i) => { const l = gl.getAttribLocation(programs.life, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, LIFE * 4, i * 16); gl.vertexAttribDivisor(l, 1); });
  gl.bindVertexArray(null);

  // ── rocks (rocks.ts): a sphere of 2562 points, its instances the rocks near the view ──
  const sphere = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    let v: number[][] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    v = v.map(norm);
    for (let k = 0; k < 4; k++) {
      const mid = new Map<string, number>(), m = (a: number, b: number) => {
        const key = a < b ? `${a},${b}` : `${b},${a}`; let i = mid.get(key);
        if (i === undefined) { i = v.length; v.push(norm([0, 1, 2].map((c) => v[a][c] + v[b][c]))); mid.set(key, i); }
        return i;
      };
      f = f.flatMap(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
    }
    return { v: new Float32Array(v.flat()), i: new Uint16Array(f.flat()) };
  })();
  const rockVao = gl.createVertexArray()!, rockInst = gl.createBuffer()!;
  let rockCount = 0, rockCap = 0;
  gl.bindVertexArray(rockVao);
  { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, sphere.v, gl.STATIC_DRAW);
    const l = gl.getAttribLocation(programs.rock, 'aV'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.i, gl.STATIC_DRAW); }
  gl.bindBuffer(gl.ARRAY_BUFFER, rockInst);
  ['aA', 'aB', 'aC'].forEach((n, i) => { const l = gl.getAttribLocation(programs.rock, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, ROCK * 4, i * 16); gl.vertexAttribDivisor(l, 1); });
  const stoneAttr = gl.getAttribLocation(programs.rock, 'aStone');
  gl.enableVertexAttribArray(stoneAttr); gl.vertexAttribPointer(stoneAttr, 1, gl.FLOAT, false, ROCK * 4, 48);
  gl.vertexAttribDivisor(stoneAttr, 1);
  gl.bindVertexArray(null);

  // ── the caps in the ground (turf-fungi.ts): each shape's mesh, and the ones of that shape near the view ──
  type Caps = { vao: WebGLVertexArrayObject; inst: WebGLBuffer; n: number; count: number };
  let capProg: WebGLProgram | null = null, caps: Caps[] = [];
  function capsReady() {
    if (capProg) return;
    const prog = capProg = compile(CAP_VS, FUNGI_FS);
    caps = capMeshes().map((m) => {
      const vao = gl!.createVertexArray()!, inst = gl!.createBuffer()!;
      gl!.bindVertexArray(vao);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer()); gl!.bufferData(gl!.ARRAY_BUFFER, m.vertices, gl!.STATIC_DRAW);
      ['aV', 'aNormal', 'aGrain'].forEach((name, i) => { const l = gl!.getAttribLocation(prog, name); if (l < 0) return; gl!.enableVertexAttribArray(l); gl!.vertexAttribPointer(l, 3, gl!.FLOAT, false, 36, i * 12); });
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, gl!.createBuffer()); gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, m.indices, gl!.STATIC_DRAW);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, inst);
      ['aA', 'aB'].forEach((name, i) => { const l = gl!.getAttribLocation(prog, name); gl!.enableVertexAttribArray(l); gl!.vertexAttribPointer(l, 4, gl!.FLOAT, false, CAP * 4, i * 16); gl!.vertexAttribDivisor(l, 1); });
      gl!.bindVertexArray(null);
      return { vao, inst, n: m.indices.length, count: 0 };
    });
  }

  const trackTex = track ? gl.createTexture() : null;
  if (trackTex) {
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D, trackTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.useProgram(programs.ground);
    gl.uniform1i(gl.getUniformLocation(programs.ground, 'uTrack'), 13);
    gl.activeTexture(gl.TEXTURE0);
  }
  let trackKey = '', hadTrack = true;
  // Assemble just the metre pages covered by the ground draw, including a texel for edge filtering.
  const setTrack = (rect: number[]) => {
    if (!track || !trackTex) return;
    const n = TRACK_RESOLUTION, guard = 1/n;
    const x0 = Math.floor(rect[0]-guard), x1 = Math.ceil(rect[2]+guard);
    const y0 = Math.floor(rect[1]-guard), y1 = Math.ceil(rect[3]+guard);
    const key = `${x0},${y0},${x1},${y1}`;
    if (key === trackKey) return;
    trackKey = key;
    const pages: { i: number; j: number; data: Uint8Array }[] = [];
    for (let i = x0; i < x1; i++) for (let j = y0; j < y1; j++) {
      const data = track(i,j);
      if (data) pages.push({ i, j, data });
    }
    if (!pages.length && !hadTrack) return;
    hadTrack = pages.length > 0;
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D, trackTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, hadTrack ? (x1-x0)*n : 1, hadTrack ? (y1-y0)*n : 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const { i, j, data } of pages)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (i-x0)*n, (j-y0)*n, n, n, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.useProgram(programs.ground);
    gl.uniform4f(gl.getUniformLocation(programs.ground, 'uTrackRect'), x0, y0, x1-x0, y1-y0);
    gl.activeTexture(gl.TEXTURE0);
  };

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

  // ── depth of field: the frame drawn into an antialiased framebuffer, resolved into a colour texture and a depth
  // texture, then blurred at half size and put together on the screen (shaders.ts, DOF) ──
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  // (in light, not in what the screen shows, where the GPU can draw to floats: 11 bits a channel, as big as the 8-bit
  // one, or 16)
  const colour = gl.getExtension('EXT_color_buffer_float') ? gl.R11F_G11F_B10F : gl.getExtension('EXT_color_buffer_half_float') ? gl.RGBA16F : gl.RGBA8, hdr = colour !== gl.RGBA8;
  const msFb = gl.createFramebuffer()!, rsFb = gl.createFramebuffer()!;
  let msCol: WebGLRenderbuffer | null = null, msDep: WebGLRenderbuffer | null = null, colTex: WebGLTexture | null = null, depTex: WebGLTexture | null = null, tw = 0, th = 0;
  // (the small ones: the half-size frame with its blur, the widest near blur by tiles, what is behind and what is in front)
  const half = hdr ? gl.RGBA16F : gl.RGBA8, small: { fb: WebGLFramebuffer; tex: WebGLTexture[]; w: number; h: number }[] = [];
  const target = (w: number, h: number, format: number, n: number) => {
    const fb = gl.createFramebuffer()!, tex: WebGLTexture[] = []; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.activeTexture(gl.TEXTURE3);
    for (let i = 0; i < n; i++) {
      const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); tex.push(t);
    }
    gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    small.push({ fb, tex, w, h });
  };
  const targets = (w: number, h: number) => {
    if (w === tw && h === th) return;
    for (const b of [msCol, msDep]) if (b) gl.deleteRenderbuffer(b);
    for (const t of [colTex, depTex]) if (t) gl.deleteTexture(t);
    for (const s of small) { gl.deleteFramebuffer(s.fb); for (const t of s.tex) gl.deleteTexture(t); }
    small.length = 0;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    target(hw, hh, half, 1); target(Math.ceil(hw / 16), Math.ceil(hh / 16), gl.RGBA8, 1); target(hw, hh, half, 2);
    msCol = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, msCol); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, colour, w, h);
    msDep = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, msDep); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msFb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msCol); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msDep);
    gl.activeTexture(gl.TEXTURE3);
    colTex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, colTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, colour, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE4);
    depTex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, depTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rsFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colTex, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    tw = w; th = h;
  };
  let lastBlur = 0;

  // ── the touch field (brush.ts): lean and its rate, a float texture over the ground round the camera ──
  const fieldTex = gl.createTexture()!;
  let fieldN = 0, fieldAt: [number, number, number] = [0, 0, 1];
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fieldTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
  // ── how much the plants cover the ground: a texel at each corner of the tiles in view ──
  const coverTex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, coverTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  let coverKey = '', coverO: [number, number, number, number] = [0, 0, 1, 0], coverN: [number, number] = [1, 1], groundR: [number, number, number, number] = [0, 0, 0, 0];
  /** the cover texture for these tiles (a whole rectangle of them), unless it is already so */
  const setCover = (shown: TileView[]) => {
    if (!shown.length) return;
    const T = shown[0].rect[2] - shown[0].rect[0], at = (t: TileView) => [Math.round(t.rect[0] / T), Math.round(t.rect[1] / T)];
    let i0 = 1e9, j0 = 1e9, i1 = -1e9, j1 = -1e9;
    for (const t of shown) { const [i, j] = at(t); i0 = Math.min(i0, i); j0 = Math.min(j0, j); i1 = Math.max(i1, i); j1 = Math.max(j1, j); }
    const key = `${i0},${j0},${i1},${j1},${T}`; if (key === coverKey) return;
    const nx = i1 - i0 + 2, ny = j1 - j0 + 2, c = new Float32Array(nx * ny);
    for (const t of shown) {
      const [i, j] = at(t), x = i - i0, y = j - j0;
      c[y * nx + x] = t.cover[0]; c[y * nx + x + 1] = t.cover[1]; c[(y + 1) * nx + x] = t.cover[2]; c[(y + 1) * nx + x + 1] = t.cover[3];
    }
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, coverTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, nx, ny, 0, gl.RED, gl.FLOAT, c);
    gl.activeTexture(gl.TEXTURE0);
    coverKey = key; coverO = [i0 * T, j0 * T, T, 0]; coverN = [nx, ny]; groundR = [i0 * T, j0 * T, (i1 + 1) * T, (j1 + 1) * T];
  };

  const uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  const u = (p: WebGLProgram, name: string) => { let m = uniforms.get(p); if (!m) uniforms.set(p, m = new Map()); if (!m.has(name)) m.set(name, gl.getUniformLocation(p, name)); return m.get(name)!; };
  return {
    gl,
    /** the touch field: n × n texels (lean x, y, rate x, y) over the square of ground at corner (x, y), size wide */
    setField(texels: Float32Array, n: number, corner: [number, number], size: number) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fieldTex);
      if (n !== fieldN) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, texels); fieldN = n; }
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.FLOAT, texels);
      gl.activeTexture(gl.TEXTURE0);
      fieldAt = [corner[0], corner[1], size];
    },
    models: () => modelRows.map(row => SOLID[modelOf(allLife[row * LIFE + 4])].name),
    /** one step nearer to having the solid insects ready (`all`: ready now, however long it takes) */
    makeModels(all: boolean) { if (detailedInsects) do { if (made < MADE) makeModels(); } while (all && made < MADE); },
    /** this frame's insects and seeds (life.ts) */
    setLife(data: Float32Array, count: number, loads: Float32Array, n: number, perches: (PerchSurface | null)[] = [], followed = -1) {
      loadAt = loads; loadN = n;
      totalLife = Math.min(count, 64);
      if (detailedInsects) { allLife = data; supports = perches; followedRow = followed; return; }
      lifeCount = totalLife;
      if (lifeCount) { gl.bindBuffer(gl.ARRAY_BUFFER, lifeInst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, lifeCount * LIFE); }
    },
    /** the mouse, as it is this frame (`all`: made ready now, however long it takes) */
    setMouse(rigged: Rigged, at: [number, number, number], all = false, sniff = 0, stand = [0, 0, 0, 0]) { if (!mouse) return; do { if (mouse.prepare()) break; } while (all); mousePose = { rigged, at, sniff }; stands = stand; },
    /** the rocks near the view (rocks.ts pack) */
    setRocks(data: Float32Array, count: number) {
      rockCount = count; if (!count) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, rockInst);
      if (count > rockCap) { rockCap = Math.max(count, rockCap * 2, 16); gl.bufferData(gl.ARRAY_BUFFER, rockCap * ROCK * 4, gl.DYNAMIC_DRAW); }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * ROCK);
    },
    /** the caps standing near the view */
    setCaps(near: Cap[], fungi: TurfFungi) {
      capsReady();   // (at the first frame, whether any is in view or not, so that meeting one doesn't stop the page)
      for (let k = 0; k < Math.min(CAPS, caps.length); k++) {
        const of = near.filter((c) => c.shape === k); caps[k].count = of.length;
        if (of.length) { gl.bindBuffer(gl.ARRAY_BUFFER, caps[k].inst); gl.bufferData(gl.ARRAY_BUFFER, fungi.pack(of), gl.DYNAMIC_DRAW); }
      }
    },
    /** a tile's plants, put on the GPU (replacing any under the same key) */
    addTile(key: string, m: Meadow) {
      this.dropTile(key);
      grown.set(key, m); tiles.set(key, upload(m));
      const bk = blockOf(key), ms = members(bk).map((k) => grown.get(k));
      if (ms.every((x) => x)) {
        const all = ms as Meadow[];
        blocks.set(bk, upload({ leaves: cat(all.map((x) => x.leaves)), nLeaves: all.reduce((s, x) => s + x.nLeaves, 0), blades: cat(all.map((x) => x.blades)), nBlades: all.reduce((s, x) => s + x.nBlades, 0), heads: cat(all.map((x) => x.heads)), nHeads: all.reduce((s, x) => s + x.nHeads, 0) }));
        for (const k of members(bk)) { const t = tiles.get(k); if (t) free(t); tiles.set(k, null); }
      }
    },
    dropTile(key: string) {
      if (!grown.has(key)) return;
      const bk = blockOf(key), b = blocks.get(bk);
      if (b) { free(b); blocks.delete(bk); for (const k of members(bk)) if (k !== key && grown.has(k)) tiles.set(k, upload(grown.get(k)!)); }
      const t = tiles.get(key); if (t) free(t);
      tiles.delete(key); grown.delete(key);
    },
    hasTile: (key: string) => grown.has(key),
    /** the widest blur in the last frame (px; 0: none) */
    blur: () => lastBlur,
    tileKeys: () => [...grown.keys()],
    /** draws the tiles in view (each with its ground and how much the plants cover it at its corners), those named in
     *  `casters` too in the sun's view (tiles beyond the screen whose shadows reach into it), the ground in view being
     *  `rect` ([x0, y0, x1, y1]; tilted, the nearer of it, where shadows are cast). `ground`: a whole rectangle of tiles
     *  taking those in. Gives how many draw calls it took */
    draw(view: View, f: Frame, shownTiles: TileView[], casters: string[], rect: [number, number, number, number], ground: TileView[] = shownTiles): number {
      let draws = 0;
      const { width: W, height: H, camH, fovy, tilt } = view, aspect = W / H, SUN = f.light.dir;
      // (the plainer meshes above 1.9 m, the fine ones moved onto them from 1.55 m)
      const cam = cameraOf(view), { eye, fwd } = cam, far = tilt ? farOf(view) : camH + .5, open = !!tilt && runsOn(view, far), near = view.reach !== undefined ? Math.max(.003, Math.min(.05, cam.dist * .12)) : tilt ? Math.max(.05, cam.dist * .3 * Math.sin(tilt)) : .05, coarse = camH > 1.9, morph = Math.min(1, Math.max(0, (camH - 1.55) / .35));
      setCover(ground);
      setTrack(groundR);
      const VP = mul(perspective(fovy, aspect, near, far), lookAt(eye, [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]], cam.up));
      // the sun's view: an ortho box round the ground in view, up to the tallest plant
      const [x0, y0, x1, y1] = [rect[0] - .15, rect[1] - .15, rect[2] + .15, rect[3] + .15], mid = [(x0 + x1) / 2, (y0 + y1) / 2, .3];
      const LV = lookAt([mid[0] + SUN[0] * 2, mid[1] + SUN[1] * 2, mid[2] + SUN[2] * 2], mid, [0, 1, 0]);
      let lx0 = 1e9, lx1 = -1e9, ly0 = 1e9, ly1 = -1e9, lz0 = 1e9, lz1 = -1e9;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [0, .8]) {
        const q = [0, 1, 2].map((i) => LV[i] * x + LV[4 + i] * y + LV[8 + i] * z + LV[12 + i]);
        lx0 = Math.min(lx0, q[0]); lx1 = Math.max(lx1, q[0]); ly0 = Math.min(ly0, q[1]); ly1 = Math.max(ly1, q[1]); lz0 = Math.min(lz0, -q[2]); lz1 = Math.max(lz1, -q[2]);
      }
      // (a low sun's shadows are cast from further off: the box reaches back up toward it)
      const back = Math.max(0, .8 * (1 / SUN[2] - SUN[2]) - .29), deepL = lz1 - lz0 + .1;
      const LVP = mul(ortho(lx0, lx1, ly0, ly1, lz0 - .05 - back, lz1 + .05), LV);
      const pixK = 2 * Math.tan(fovy / 2) / H;
      if (detailedInsects) {
        const passed = lastTime < 0 || f.time <= lastTime ? Infinity : f.time - lastTime; lastTime = f.time;
        const shown = made < MADE ? [] : lod(passed, allLife, totalLife, (held) => selectInsects(allLife, totalLife, VP, canvas.clientHeight || H, fovy, followedRow, held));
        modelRows = shown.map((m) => m.row); turns = shown.map((m) => m.turned);
        lifeCount = 0;
        for (let row = 0; row < totalLife; row++) {
          const i = modelRows.indexOf(row), gone = i < 0 ? 0 : 1 - crossing(turns[i]).card;
          if (gone >= 1) continue;
          cardRows.set(allLife.subarray(row * LIFE, (row + 1) * LIFE), lifeCount * LIFE);
          cardRows[lifeCount++ * LIFE + 17] = i >= 0 && crossing(turns[i]).modelShades ? Math.max(gone, .02) : gone;
          { const o = row * LIFE, k = allLife[o + 6]; if (i >= 0) cardRows[(lifeCount - 1) * LIFE + 18] = crossing(turns[i]).model * ((1 - k) * .22 * allLife[o + 7] + k * perchLift(allLife[o + 4])); }
        }
        if (lifeCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, lifeInst);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, cardRows, 0, lifeCount * LIFE);
        }
        if (modelRows.length) draws += updateFeet!(modelRows, allLife, supports);
      }

      // (how many pixels across a head must be to be drawn with its own petals: shaders.ts petalled)
      const petalPx = 48 * Math.pow(Math.max(1, camH / 1.5), 1.5), bigEnough = ([size, z]: [number, number], nearest: number) => 2 * size / (pixK * Math.max(tilt ? nearest : camH - z, .05)) >= petalPx;

      // is it to be blurred (the widest blur anywhere, between the ground and the tallest plants, over about a point on
      // the screen)? Then it is drawn off screen. The blur comes in from nothing as the camera comes down, so there is no step
      const focusD = Math.max(.05, f.focus), K0 = f.aperture * H / (2 * Math.tan(fovy / 2));
      const widest = K0 * Math.max(Math.abs(1 / (tilt ? far : camH) - 1 / focusD), Math.abs(1 / Math.max(.05, tilt ? near : camH - .7) - 1 / focusD));
      const ease = Math.max(0, Math.min(1, (widest / (H / Math.max(1, canvas.clientHeight || H)) - 1.2) / 1.8)), K = K0 * ease, blur = Math.min(H * .016, 32, widest * ease);
      const dof = f.aperture > 0 && blur > .5;
      lastBlur = dof ? blur : 0;

      const common = (p: WebGLProgram, vp: M4, shadow: boolean) => {
        gl.useProgram(p);
        gl.uniformMatrix4fv(u(p, 'uVP'), false, vp);
        gl.uniform1f(u(p, 'uTime'), f.time); gl.uniform1f(u(p, 'uWind'), f.wind); gl.uniform2fv(u(p, 'uWindDir'), f.windDir);
        gl.uniform1f(u(p, 'uShadowPass'), shadow ? 1 : 0);
        gl.uniform4fv(u(p, 'uFinger'), f.finger); gl.uniform1i(u(p, 'uField'), 1); gl.uniform3f(u(p, 'uFieldO'), fieldAt[0], fieldAt[1], fieldAt[2]);
        gl.uniform1f(u(p, 'uPixK'), shadow ? (lx1 - lx0) / SHADOW_SIZE / (tilt ? cam.dist : camH) : pixK);
        gl.uniform1f(u(p, 'uLodPx'), pixK); gl.uniform1f(u(p, 'uPetalPx'), petalPx);
        gl.uniform3fv(u(p, 'uSun'), SUN); gl.uniform3fv(u(p, 'uEye'), eye); gl.uniform3fv(u(p, 'uFwd'), fwd);
        gl.uniform3fv(u(p, 'uSunC'), f.light.sun); gl.uniform3fv(u(p, 'uSkyC'), f.light.sky); gl.uniform3fv(u(p, 'uCloudC'), f.light.cloud); gl.uniform3fv(u(p, 'uLeafC'), f.light.leafy);
        gl.uniform1f(u(p, 'uKey'), f.key); gl.uniform1f(u(p, 'uSoft'), f.light.soft); gl.uniform1f(u(p, 'uShadowBias'), .0006 * deepL / (deepL + back));
        gl.uniform4f(u(p, 'uHaze'), open ? Math.max(cam.dist * 1.3, far * .55) : 0, open ? far * .97 : 0, tilt ? .75 : 1, view.reach ?? 0);
        const on = view.on ?? [view.centre[0], view.centre[1], view.pivot, (view.reach ?? 0) * .15];
        gl.uniform4f(u(p, 'uPart'), eye[0], eye[1], on[0], on[1]); gl.uniform1f(u(p, 'uPartR'), (view.reach ?? 0) * .16); gl.uniform4fv(u(p, 'uOn'), on); gl.uniform4fv(u(p, 'uStands'), stands);
        gl.uniformMatrix4fv(u(p, 'uLightVP'), false, LVP); gl.uniform1f(u(p, 'uExposure'), f.exposure); gl.uniform1f(u(p, 'uLinear'), dof && hdr ? 1 : 0); gl.uniform4f(u(p, 'uLens'), 1 / W, 1 / H, Math.max(1, aspect), Math.max(1, 1 / aspect)); gl.uniform4f(u(p, 'uCloud'), f.cloud[0], f.cloud[1], f.cloud[2], 0); gl.uniform2f(u(p, 'uDay'), f.hour, f.cloud[2]); gl.uniform4f(u(p, 'uGust'), f.gust[0], f.gust[1], f.gust[2], 0); gl.uniform1f(u(p, 'uShadowTexel'), 1 / SHADOW_SIZE);
        gl.uniform1i(u(p, 'uShadow'), 0); gl.uniform1i(u(p, 'uLoads'), loadN); if (loadN) gl.uniform4fv(u(p, 'uLoad'), loadAt); gl.uniform4fv(u(p, 'uBounds'), groundR);
        gl.uniform1i(u(p, 'uCover'), 2); gl.uniform4fv(u(p, 'uCoverO'), coverO); gl.uniform2fv(u(p, 'uCoverN'), coverN);
      };
      // (the sun's view needs no fine meshes for leaves and blades: the shapes are cut in the fragment shader the same.
      // A flower's cup must be the same in both, or it shades itself in speckles where the plainer one stands proud)
      const lodOf = (name: string, shadow: boolean) => coarse || (shadow && name !== 'flowers') ? 'coarse' : 'fine';
      // (how near the eye a tile, or its block, comes)
      const size = shownTiles.length ? shownTiles[0].rect[2] - shownTiles[0].rect[0] : 1;
      const nearestBox = (key: string, block: number) => {
        let [i, j] = key.split(',').map(Number); const n = 1 + block; i = Math.floor(i / n) * n; j = Math.floor(j / n) * n;
        return nearestOf(cam, [i * size, j * size, (i + n) * size, (j + n) * size]);
      };
      const pass = (vp: M4, shadow: boolean) => {
        const drawNear = (translucent: boolean) => {
          if (!drawModel || !modelRows.length) return;
          if (translucent) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
          for (const [index, row] of modelRows.entries()) {
            const pose = allLife.subarray(row * LIFE, (row + 1) * LIFE), which = modelOf(pose[4]), clear = !!SOLID[which].plan;
            const cross = crossing(turns[index]);
            if (translucent && !clear || shadow && !cross.modelShades) continue;
            const prepare = (program: Program) => {
              common(program.p, vp, shadow);
              gl.uniform1f(program.u('uSpecies'), which); gl.uniform1f(program.u('uFade'), shadow ? 1 : cross.model);
              gl.uniform4fv(program.u('uPose[0]'), pose);
              gl.uniform1f(program.u('uLift'), perchLift(pose[4]));
              gl.uniform1i(program.u('uFeet'), 12);
              gl.uniform1i(program.u('uContactRow'), supports[row] ? index : -1);
              gl.uniform3f(program.u('uDirection'), -SUN[0], -SUN[1], -SUN[2]);
              gl.uniform3f(program.u('uRight'), 1, 0, 0);
            };
            const left = -(eye[0] - pose[0]) * Math.sin(pose[3]) + (eye[1] - pose[1]) * Math.cos(pose[3]);
            draws += drawModel(which, prepare, translucent, left < 0, shadow ? 0 : coatShare(lengthOf(allLife, row, VP, H, fovy)), pose[5] > .5);
          }
          if (translucent) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        };

        const list = shadow ? casters : shownTiles.map((t) => t.key);
        /** each buffer of plants in view: a tile's own, or its block's, once */
        const each = (draw: (t: Parts, nearest: number) => void) => {
          const seen = new Set<string>();
          for (const key of list) {
            if (!grown.has(key)) continue;
            let t = tiles.get(key), box = 0;
            if (!t) { const bk = blockOf(key); if (seen.has(bk)) continue; seen.add(bk); t = blocks.get(bk); box = 1; }
            if (t) draw(t, tilt && t.petals ? nearestBox(key, box) : 0);
          }
        };
        // (from the top down, what stands highest first: whatever it hides is then thrown out by its depth, not lit)
        if (lifeCount) { wingsReady(); common(programs.life, vp, shadow); gl.uniform1f(u(programs.life, 'uMorph'), 0); gl.bindVertexArray(lifeVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lifeCount); draws++; }
        drawNear(false);
        if (mouse && mousePose) {
          // (so many pixels to a centimetre of it: all its hairs are drawn only close to)
          const { at, rigged, sniff } = mousePose, d = Math.max(.02, (at[0] - eye[0]) * fwd[0] + (at[1] - eye[1]) * fwd[1] + (at[2] - eye[2]) * fwd[2]), px = .01 / (pixK * d);
          draws += mouse.draw((p) => common(p, vp, shadow), shadow, SUN, rigged, Math.max(.1, Math.min(1, px / 75)), sniff);
        }
        // (the near heads' own petals)
        common(programs.petal, vp, shadow); gl.uniform1f(u(programs.petal, 'uMorph'), 0);
        each(({ petals: pt }, nearest) => {
          if (!pt) return;
          if (pt.few && bigEnough(pt.top.few, nearest)) { gl.bindVertexArray(pt.vao.few); gl.drawElementsInstanced(gl.TRIANGLES, petalMesh.few, gl.UNSIGNED_SHORT, 0, pt.few); draws++; }
          if (pt.many && bigEnough(pt.top.many, nearest)) { gl.bindVertexArray(pt.vao.many); gl.drawElementsInstanced(gl.TRIANGLES, petalMesh.many, gl.UNSIGNED_SHORT, 0, pt.many); draws++; }
        });
        for (const name of ['flowers', 'blades', 'leaves'] as const) {
          const k = KINDS[name], lod = lodOf(name, shadow), mesh = k[lod];
          common(k.prog, vp, shadow);
          gl.uniform1f(u(k.prog, 'uMorph'), lod === 'fine' ? morph : 0);
          each((t) => { const p = t[name]; if (!p?.count) return; gl.bindVertexArray(p.vao[lod]); gl.drawArraysInstanced(k.mode, 0, mesh.verts, p.count); draws++; });
        }
        for (const branch of branches) if (branch.bounds[0] <= x1 + back && branch.bounds[2] >= x0 - back &&
            branch.bounds[1] <= y1 + back && branch.bounds[3] >= y0 - back) {
          common(branch.prog, vp, shadow); gl.uniform1f(u(branch.prog, 'uOpen'), .7);
          gl.bindVertexArray(branch.vao);
          gl.drawElements(gl.TRIANGLES, branch.count, gl.UNSIGNED_SHORT, 0); draws++;
        }
        if (capProg && caps.some((c) => c.count)) {
          common(capProg, vp, shadow); gl.uniform1f(u(capProg, 'uMorph'), 0);
          for (const c of caps) if (c.count) { gl.bindVertexArray(c.vao); gl.drawElementsInstanced(gl.TRIANGLES, c.n, gl.UNSIGNED_SHORT, 0, c.count); draws++; }
        }
        if (rockCount) {
          common(programs.rock, vp, shadow); gl.uniform1f(u(programs.rock, 'uMorph'), 0); gl.uniform1f(u(programs.rock, 'uOpen'), .8);
          gl.bindVertexArray(rockVao); gl.drawElementsInstanced(gl.TRIANGLES, sphere.i.length, gl.UNSIGNED_SHORT, 0, rockCount); draws++;
        }
        // (the ground under all the tiles in view, whether their plants are grown yet or not: one quad)
        if (!shadow) { common(programs.ground, vp, false); gl.uniform1f(u(programs.ground, 'uMorph'), 0); gl.bindVertexArray(groundVao); gl.drawArrays(gl.TRIANGLES, 0, 6); draws++; }
        if (!shadow && open) {
          const p = programs.beyond; common(p, vp, false); gl.uniform1f(u(p, 'uMorph'), 0);
          gl.uniform3fv(u(p, 'uRight'), cam.right.map((x) => x * cam.hx)); gl.uniform3fv(u(p, 'uUp'), cam.up.map((x) => x * cam.hy));
          gl.bindVertexArray(groundVao); gl.drawArrays(gl.TRIANGLES, 0, 6); draws++;
        }
        if (!shadow) drawNear(true);
      };
      // the sun's pass: depth only
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb); gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      pass(LVP, true);
      // the frame
      if (dof) targets(W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dof ? msFb : null); gl.viewport(0, 0, W, H);
      gl.clearColor(.02, .025, .015, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      pass(VP, false);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.disable(gl.DEPTH_TEST);
      if (dof) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rsFb);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        const [frame, tiles, layers] = small, bind = (unit: number, t: WebGLTexture | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
        const step = (p: WebGLProgram, to: { fb: WebGLFramebuffer; w: number; h: number } | null, from: Record<string, WebGLTexture | null>) => {
          gl.useProgram(p); let unit = 3;
          for (const name in from) { bind(unit, from[name]); gl.uniform1i(u(p, name), unit++); }
          gl.uniform2f(u(p, 'uPx'), 1 / W, 1 / H); gl.uniform1f(u(p, 'uLinear'), hdr ? 1 : 0);
          gl.uniform1f(u(p, 'uNear'), near); gl.uniform1f(u(p, 'uFar'), far); gl.uniform1f(u(p, 'uFocus'), focusD);
          gl.uniform1f(u(p, 'uK'), K); gl.uniform1f(u(p, 'uMax'), blur);
          gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H);
          gl.drawArrays(gl.TRIANGLES, 0, 6); draws++;
        };
        gl.bindVertexArray(groundVao);
        step(programs.dofHalf, frame, { uCol: colTex, uDep: depTex });
        step(programs.dofTile, tiles, { uHalf: frame.tex[0] });
        step(programs.dofGather, layers, { uHalf: frame.tex[0], uTile: tiles.tex[0] });
        step(programs.dof, null, { uCol: colTex, uDep: depTex, uBack: layers.tex[0], uFront: layers.tex[1] });
        for (let k = 3; k < 7; k++) bind(k, null);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindVertexArray(null);
      return draws;
    },
    /** a screen point (CSS px from the top left) on the plane at height z */
    unproject: (view: View, px: number, py: number, cssW: number, cssH: number, z = .3): [number, number] =>
      onPlane({ ...view, width: cssW, height: cssH }, px / cssW * 2 - 1, 1 - py / cssH * 2, z),
  };
}
