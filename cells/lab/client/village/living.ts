/**
 * What's alive, drawn over the picture: boats and washing that stir, smoke, ripples, doors that open, and the folk
 * (folk.ts). The picture itself is never touched: it's gathered without them, though with the shadows of what only stirs, and kept.
 * So once it's done, a moment of life costs only what's drawn here: small things, in the part of the screen the place takes up.
 *
 * They're drawn into a layer of their own, smoothed at the edges, by the same sun and the same light in the air; anything
 * behind something in the picture is left out, by the picture's own depth.
 */
import { invert } from '../blocks/mat';
import { LIVE_V, LIVE_F, FALL_V, FALL_F, SMOKE_V, SMOKE_F, WATER_V, WATER_F, PUT_F } from './living-glsl';
import { FULL_V } from './glsl';
import { begin, finish, box, lathe, rod, quad, upright, chance, hash, type Live, type Meshed, type V3 } from './kit';
import type { Day } from './render';
import type { Door, Person } from './folk';

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Held = { vao: WebGLVertexArrayObject; n: number; o: V3; s: number; live: Live[] };
/** a moment: the time by the place's own clock (it can stop); who's about, and which doors are open; is there smoke, and are there ripples */
export type Moment = { t: number; people: Person[]; doors: Door[]; stirring: boolean };
/** what the picture was drawn with */
export type Stage = { view: Float32Array; eye: V3; near: number; far: number; w: number; h: number; sharp: number; dep: WebGLTexture; day: Day; sunD: WebGLTexture; sunM: Float32Array; cards: WebGLTexture[]; grid: (u: Prog['u']) => void; known: number; lo: V3; hi: V3; pieces: Iterable<Held>; box: WebGLVertexArrayObject };
type Help = { gl: WebGL2RenderingContext; prog: (v: string, f: string) => Prog; tex: (w: number, h: number, f: number, soft?: boolean) => WebGLTexture; target: (c: WebGLTexture[]) => WebGLFramebuffer; upload: (m: Meshed) => Held; empty: WebGLVertexArrayObject };

// ─── how people look ───
/** colours are numbered (skin, top, skirt or trousers, hair or hat, shoes, what's carried), and each is dressed by their own; the stuff says what swings: 21, 22 legs, 23, 24 arms */
const slot = (k: number, shade = 255) => [k * 40, shade, 0];
function figure(who: number): Meshed {
  const F = upright(0, 0, 0), skirt = who % 2 === 1; begin();
  for (const [x, m] of [[-0.027, 21], [0.027, 22]]) { rod([x, 0.27, 0], [x, 0.02, 0], skirt ? 0.014 : 0.027, skirt ? 0.011 : 0.018, slot(skirt ? 0 : 2), m, 7); box(F, x - 0.017, x + 0.017, 0, 0.022, -0.022, 0.042, slot(4), m); }
  if (skirt) lathe([0, 0.07, 0], [[0.078, 0], [0.071, 0.06], [0.054, 0.15], [0.044, 0.2]], slot(2), 20, 10);
  lathe([0, 0.25, 0], [[0.047, 0], [0.048, 0.03], [0.042, 0.075], [0.052, 0.14], [0.05, 0.175], [0.022, 0.2], [0.016, 0.215]], slot(1), 20, 9);
  for (const [x, m] of [[-0.057, 23], [0.057, 24]]) { const e = x * 1.22; rod([x, 0.435, 0], [e, 0.27, 0.012], 0.02, 0.014, slot(1, 235), m, 6); rod([e, 0.272, 0.012], [e, 0.235, 0.016], 0.011, 0.012, slot(0), m, 6); }
  lathe([0, 0.452, 0.004], [[0.012, 0], [0.032, 0.014], [0.04, 0.042], [0.036, 0.07], [0.018, 0.086], [0.001, 0.09]], slot(0), 20, 9);
  // (a cap; a scarf; a straw hat; hair tied up)
  if (who === 0) { lathe([0, 0.5, -0.002], [[0.042, 0], [0.046, 0.014], [0.042, 0.036], [0.02, 0.048], [0.001, 0.049]], slot(3), 20, 9); box(F, -0.026, 0.026, 0.505, 0.512, 0.03, 0.066, slot(3, 220), 20); }
  else if (who === 1) { lathe([0, 0.476, -0.007], [[0.03, 0], [0.043, 0.02], [0.044, 0.045], [0.03, 0.068], [0.001, 0.074]], slot(3), 20, 9); }
  else if (who === 2) { lathe([0, 0.512, 0], [[0.084, 0], [0.084, 0.006], [0.044, 0.012], [0.041, 0.042], [0.001, 0.05]], slot(3), 20, 12); }
  else { lathe([0, 0.482, -0.006], [[0.034, 0], [0.043, 0.018], [0.043, 0.042], [0.026, 0.062], [0.001, 0.066]], slot(3), 20, 9); lathe([0, 0.52, -0.046], [[0.01, 0], [0.02, 0.012], [0.018, 0.028], [0.001, 0.038]], slot(3, 235), 20, 7); lathe([0.075, 0.165, 0.016], [[0.03, 0], [0.041, 0.045], [0.041, 0.05], [0.03, 0.05]], slot(5), 24, 8); rod([0.07, 0.21, 0.05], [0.07, 0.25, 0.016], 0.003, 0.003, slot(5), 24, 4); rod([0.07, 0.25, 0.016], [0.07, 0.21, -0.018], 0.003, 0.003, slot(5), 24, 4); }
  return finish()!;
}
const SKIN = [[226, 178, 146], [204, 152, 116], [166, 114, 82], [122, 82, 58], [236, 196, 168]], TOP = [[236, 230, 216], [176, 78, 56], [70, 100, 130], [198, 156, 84], [112, 122, 82], [222, 206, 176], [132, 66, 74], [96, 108, 118]], LOW = [[70, 72, 84], [112, 88, 66], [150, 134, 108], [56, 66, 92], [128, 60, 54], [92, 98, 74]], HAIR = [[52, 38, 30], [92, 62, 40], [150, 142, 134], [34, 30, 30], [140, 98, 58]], HAT = [[96, 88, 78], [60, 66, 78], [132, 104, 74]], SCARF = [[190, 70, 58], [226, 214, 190], [84, 116, 140], [206, 160, 80]], STRAW = [[222, 196, 138], [206, 176, 116]];
const linear = (c: number[]) => c.map((v) => Math.pow(v / 255, 2.2)), pick = <T>(a: T[], ...by: number[]) => a[hash(...by) % a.length];
const dressed = (q: Person) => new Float32Array([pick(SKIN, q.dress, 1), pick(TOP, q.dress, 2), pick(LOW, q.dress, 3), pick([HAT, SCARF, STRAW, HAIR][q.who], q.dress, 4), [58, 46, 40], [176, 138, 88]].flatMap(linear));

export class Living {
  private live: Prog; private fall: Prog; private smoke: Prog; private water: Prog; private put: Prog;
  private folk: Held[]; private pane: Held; private lamp: Held; private dress = new Map<Person, Float32Array>();
  private many: number; private cM: WebGLRenderbuffer | null = null; private dM: WebGLRenderbuffer | null = null; private fM: WebGLFramebuffer | null = null; private layer: WebGLTexture | null = null; private fL: WebGLFramebuffer | null = null; private w = 0; private h = 0;
  /** the part of the screen it was last drawn in */
  private rect: [number, number, number, number] = [0, 0, 0, 0];
  constructor(private at: Help) {
    const { gl, prog } = at; this.live = prog(LIVE_V, LIVE_F); this.fall = prog(FALL_V, FALL_F); this.smoke = prog(SMOKE_V, SMOKE_F); this.water = prog(WATER_V, WATER_F); this.put = prog(FULL_V, PUT_F);
    this.many = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number); this.folk = [0, 1, 2, 3].map((w) => at.upload(figure(w)));
    begin(); quad(upright(0, 0, 0), [-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0], [0, 0, 1], [0, 0, 0], 20); this.pane = at.upload(finish()!);
    begin(); lathe([0, 0, 0], [[0.012, 0], [0.02, 0.012], [0.02, 0.034], [0.006, 0.048]], [0, 0, 0], 20, 6, 255, true); this.lamp = at.upload(finish()!);
  }
  /** room for it, as large as the picture */
  private room(w: number, h: number) {
    if (w === this.w && h === this.h) return; const { gl, tex, target } = this.at;
    for (const r of [this.cM, this.dM]) if (r) gl.deleteRenderbuffer(r); for (const f of [this.fM, this.fL]) if (f) gl.deleteFramebuffer(f); if (this.layer) gl.deleteTexture(this.layer); this.w = w; this.h = h;
    const store = (f: number) => { const r = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.many, f, w, h); return r; };
    this.cM = store(gl.RGBA8); this.dM = store(gl.DEPTH_COMPONENT24); this.fM = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fM); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.cM); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.dM);
    this.layer = tex(w, h, gl.RGBA8, true); this.fL = target([this.layer]);
  }
  /** the part of the screen the place takes up, smoke and all */
  private reach(S: Stage): [number, number, number, number] {
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1; const M = S.view;
    for (let i = 0; i < 8; i++) { const x = i & 1 ? S.hi[0] : S.lo[0], y = i & 2 ? S.hi[1] + 1 : S.lo[1], z = i & 4 ? S.hi[2] : S.lo[2], w = M[3] * x + M[7] * y + M[11] * z + M[15], u = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w, v = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const at = (v: number, n: number) => Math.max(0, Math.min(n, Math.round((v * 0.5 + 0.5) * n))); return [at(x0, S.w), at(y0, S.h), at(x1, S.w), at(y1, S.h)];
  }
  /** draw this moment's layer */
  draw(S: Stage, now: Moment) {
    const { gl } = this.at, { day } = S, list = [...S.pieces].filter((p) => p.live.length), T = now.t; this.rect = [0, 0, 0, 0];
    if (!list.length && !now.people.length) return; this.room(S.w, S.h); const r = this.reach(S); if (r[2] <= r[0] || r[3] <= r[1]) return; this.rect = r;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fM); gl.viewport(0, 0, S.w, S.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(r[0], r[1], r[2] - r[0], r[3] - r[1]); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const sky = day.sky, up = day.tint.map((v, q) => v * sky * [0.44, 0.47, 0.56][q]), down = day.tint.map((v, q) => v * sky * [0.3, 0.24, 0.18][q] * (0.5 + day.c[0] / 5)), tell = ({ p, u }: Prog) => {
      gl.useProgram(p); gl.uniformMatrix4fv(u.uM, false, S.view); [S.dep, S.sunD].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[['tDep', 'tSun'][i]], i); }); S.cards.forEach((t, i) => { gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_3D, t); gl.uniform1i(u[['tX', 'tY', 'tZ'][i]], 2 + i); }); S.grid(u);
      gl.uniform2f(u.uPx, S.sharp / S.w, S.sharp / S.h); gl.uniform4f(u.uNF, S.near, S.far, 0, 0); gl.uniform2f(u.uRes, S.w, S.h); gl.uniform3fv(u.uSun, day.sun); gl.uniform3fv(u.uSunC, day.c); gl.uniform3fv(u.uUp, up); gl.uniform3fv(u.uDown, down); gl.uniform1f(u.uAir, S.known); gl.uniform1f(u.uEx, day.ex); gl.uniformMatrix4fv(u.uSunM, false, S.sunM); gl.uniform3fv(u.uEye, S.eye); gl.uniform1f(u.uT, T);
    };
    const light = 0.3 * day.c[0] + 0.5 * day.c[1] + 0.2 * day.c[2], dark = (light * day.sun[1]) / (light * day.sun[1] + 0.75 * sky + 0.05), lit = day.dark > 0.5 ? now.people.filter((q) => chance(q.dress, 9) < 0.85) : [];
    /** where someone's lantern is */
    const hand = (q: Person): V3 => [q.p[0] + (Math.cos(q.yaw) * 0.085 + Math.sin(q.yaw) * 0.03) * q.size, q.p[1] + 0.17 * q.size, q.p[2] + (-Math.sin(q.yaw) * 0.085 + Math.cos(q.yaw) * 0.03) * q.size];

    // what only changes the picture under it: ripples, shadows, the light of a lantern
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (now.stirring) { const { u } = this.water; tell(this.water); for (const p of list) for (const l of p.live) if (l.kind === 'water') { gl.uniform3fv(u.uO, p.o); gl.uniform1f(u.uS, p.s); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, l.from * 4); } }
    if (now.people.length) {
      const { u } = this.fall; tell(this.fall); gl.uniformMatrix4fv(u.uInv, false, invert(S.view)); gl.uniform1f(u.uDark, dark); gl.uniform1f(u.uLit, 0); gl.bindVertexArray(S.box); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
      const within = (lo: V3, hi: V3) => { gl.uniform3f(u.uC, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); gl.uniform3f(u.uH, (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2); gl.drawArrays(gl.TRIANGLES, 0, 36); };
      for (const q of now.people) { const tall = 0.55 * q.size, far = Math.min(1.5, (tall * Math.hypot(day.sun[0], day.sun[2])) / Math.max(0.05, day.sun[1])), l = Math.hypot(day.sun[0], day.sun[2]) || 1, x = q.p[0] - (day.sun[0] / l) * far, z = q.p[2] - (day.sun[2] / l) * far; gl.uniform3fv(u.uFoot, q.p); gl.uniform1f(u.uTall, tall); within([Math.min(q.p[0], x) - 0.17, q.p[1] - 1, Math.min(q.p[2], z) - 0.17], [Math.max(q.p[0], x) + 0.17, q.p[1] + tall, Math.max(q.p[2], z) + 0.17]); }
      for (const q of lit) { const h = hand(q), R = 1.1; gl.uniform3fv(u.uFoot, h); gl.uniform1f(u.uTall, 0.02); gl.uniform1f(u.uLit, 0.075 * (1 + 0.08 * Math.sin(T * 7 + q.dress))); within([h[0] - R, h[1] - R, h[2] - R], [h[0] + R, h[1] + R, h[2] + R]); }
      gl.disable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    }

    // what's solid
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); tell(this.live); const { u } = this.live, none = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const pose = (R: number[], pv: V3, by: V3) => { gl.uniformMatrix3fv(u.uR, false, R); gl.uniform3fv(u.uPv, pv); gl.uniform3fv(u.uBy, by); }, show = (p: Held, n = p.n, from = 0) => { gl.uniform3fv(u.uO, p.o); gl.uniform1f(u.uS, p.s); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4); };
    gl.uniform3f(u.uGlow, 0, 0, 0);
    for (const p of list) for (const l of p.live) {
      if (!l.n || (l.kind !== 'boat' && l.kind !== 'washing')) continue; const a = chance(l.o[0], l.o[2], 3) * 6.28;
      gl.uniform1i(u.uKind, l.kind === 'washing' ? 1 : 0); gl.uniform1f(u.uOff, l.kind === 'washing' ? 0.12 : 0.03); gl.uniform3fv(u.uDir, [Math.abs(l.d[0]), 0, Math.abs(l.d[2])]); gl.uniform1f(u.uT, now.stirring ? T + a * 3 : 0);
      if (l.kind === 'boat' && now.stirring) { const roll = 0.045 * Math.sin(T * 1.15 + a) + 0.02 * Math.sin(T * 1.9 + a * 2), nod = 0.014 * Math.sin(T * 0.8 + a * 3); pose(about(l.d, roll, nod), l.o, [0, 0.009 * Math.sin(T * 0.95 + a * 1.7) + 0.004 * Math.sin(T * 2.1), 0]); } else pose(none, l.o, [0, 0, 0]);
      show(p, l.n, l.from);
    }
    gl.uniform1i(u.uKind, 3); const inside = day.dark > 0.5 ? [0.5, 0.27, 0.1] : [0.035, 0.026, 0.02];
    for (const d of now.doors) if (d.open > 0.02) { const e = 1 - Math.cos((Math.min(1, d.open) * Math.PI) / 2), w = d.w * e, x = d.d[2], z = -d.d[0], s = -(d.w - w) / 2; gl.uniform3fv(u.uGlow, inside); pose([x * w, 0, z * w, 0, d.h, 0, d.d[0], 0, d.d[2]], [0, 0, 0], [d.o[0] + x * s, d.o[1], d.o[2] + z * s]); show(this.pane); }
    gl.uniform3f(u.uGlow, 0, 0, 0); gl.uniform1i(u.uKind, 2); gl.uniform1f(u.uOff, 0.02);
    for (const q of now.people) { const c = Math.cos(q.yaw) * q.size, s = Math.sin(q.yaw) * q.size; let d = this.dress.get(q); if (!d) { if (this.dress.size > 60) this.dress.clear(); this.dress.set(q, (d = dressed(q))); } gl.uniform3fv(u.uPal ?? u['uPal[0]'], d); gl.uniform1f(u.uStride, q.stride); gl.uniform1f(u.uSwing, q.swing); pose([c, 0, -s, 0, q.size, 0, s, 0, c], [0, 0, 0], q.p); show(this.folk[q.who]); }
    gl.uniform1i(u.uKind, 3); gl.uniform3f(u.uGlow, 2.6, 1.5, 0.6); for (const q of lit) { pose(none, [0, 0, 0], hand(q)); show(this.lamp); }

    // smoke
    if (now.stirring) {
      const { u } = this.smoke, M = S.view, side = (i: number): V3 => { const l = Math.hypot(M[i], M[i + 4], M[i + 8]); return [M[i] / l, M[i + 4] / l, M[i + 8] / l]; }; tell(this.smoke); gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform3fv(u.uRight, side(0)); gl.uniform3fv(u.uOver, side(1)); gl.bindVertexArray(this.at.empty);
      for (const p of list) for (const l of p.live) if (l.kind === 'chimney') { gl.uniform3fv(u.uAt, l.o); gl.uniform1f(u.uSeed, chance(...l.o)); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 11); }
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fM); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fL); gl.blitFramebuffer(r[0], r[1], r[2], r[3], r[0], r[1], r[2], r[3], gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.disable(gl.SCISSOR_TEST);
  }
  /** the layer, laid over what's on the screen (out of focus by `dof`, as the picture is) */
  over(S: Stage, dof: number[]) {
    const { gl } = this.at, { p, u } = this.put, r = this.rect; if (!this.layer || r[2] <= r[0]) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(r[0], r[1], r[2] - r[0], r[3] - r[1]); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(p);
    [this.layer, S.dep].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[['v', 'dep'][i]], i); });
    gl.uniform4f(u.uDof, dof[0], dof[1], dof[2], dof[3]); gl.uniform2f(u.px, 1 / S.w, 1 / S.h); gl.uniform1f(u.sc, S.sharp); gl.bindVertexArray(this.at.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  }
}
/** turned about a level line d by a, and about the line across it by b (small both) */
function about(d: V3, a: number, b: number): number[] {
  const c = Math.cos(a), s = Math.sin(a), [x, , z] = d, k = 1 - c, R = [x * x * k + c, z * s, x * z * k, -z * s, c, x * s, x * z * k, -x * s, z * z * k + c], n: V3 = [-z, 0, x], e = Math.cos(b), f = Math.sin(b), q = 1 - e, Q = [n[0] * n[0] * q + e, n[2] * f, n[0] * n[2] * q, -n[2] * f, e, n[0] * f, n[0] * n[2] * q, -n[0] * f, n[2] * n[2] * q + e], o: number[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) o.push(Q[i] * R[j * 3] + Q[3 + i] * R[j * 3 + 1] + Q[6 + i] * R[j * 3 + 2]);
  return o;
}
