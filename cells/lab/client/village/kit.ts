/**
 * The kit: the small parts that everything here is made of, and the pen that draws them. A part is laid in a frame (an
 * origin, and three directions: along, up, out), so a window is drawn the same way whichever wall it's in. 1 is a
 * block's side, three metres; so a hand's breadth is about .03.
 *
 * One mesh is drawn at a time: `begin`, then parts, then `finish`. What's drawn inside `finely` is the fine work (roof
 * tiles one by one, balusters, half the leaves), left out while the view moves on a slow device. What's drawn inside
 * `moving` is alive: it throws a shadow with the rest, but isn't in the still picture (living.ts draws it, over that).
 */
export type V3 = [number, number, number];
export type Frame = { o: V3; r: V3; u: V3; n: V3 };
export type Col = number[];
export type Rand = () => number;
/** a finished mesh: 16 bytes a vertex (where, from its middle `o` in units of `s`; its normal and stuff; its colour and
 * one number more), triangles (the plain ones, then those alive, then the fine), places on it to throw light from, and its lamps */
export type Meshed = { o: V3; s: number; v: Uint8Array; i: Uint32Array; coarse: number; alive: number; live: Live[]; spots: Float32Array; lamps: Float32Array };
/** something alive in a mesh: what; the point it moves about, and which way it faces; how wide and high, if that's wanted; and its triangles (none: it's only a place) */
export type Live = { kind: 'boat' | 'washing' | 'water' | 'door' | 'chimney'; o: V3; d: V3; w: number; h: number; from: number; n: number };

export const rng = (s: number): Rand => { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** a number from a place: the same there always, so what's chosen by it stays as the build grows round it */
export const hash = (...v: number[]) => { let h = 2166136261; for (const x of v) { h ^= Math.round(x * 64) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; } return h >>> 0; };
export const chance = (...v: number[]) => hash(...v) / 4294967296;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const MAT = { plaster: 0, trim: 1, rubble: 2, rock: 3, tile: 4, paint: 5, glass: 6, lit: 7, leaf: 8, water: 9, paving: 10, iron: 11, cloth: 12, soil: 13, louvre: 14, ground: 15, block: 16, lead: 17 };
export const UP: V3 = [0, 1, 0];
/** the world's own frame, its origin where you say */
export const upright = (x: number, y: number, z: number): Frame => ({ o: [x, y, z], r: [1, 0, 0], u: UP, n: [0, 0, 1] });

// ─── the pen ───
let cap = 1 << 15, count = 0, P = new Float32Array(cap * 3), B = new Uint8Array(cap * 8);
let coarse = new Uint32Array(1 << 16), nCoarse = 0, finer = new Uint32Array(1 << 16), nFine = 0, fine = false;
let lamps: number[] = [], alive: number[] = [], live: Live[] = [], living = false;
export function begin() { count = 0; nCoarse = 0; nFine = 0; fine = living = false; lamps = []; alive = []; live = []; }
export function finely(draw: () => void) { const was = fine; fine = true; draw(); fine = was; }
/** something alive, and what it's made of */
export function moving(kind: Live['kind'], o: V3, d: V3, draw?: () => void, w = 0, h = 0) { const from = alive.length; living = true; draw?.(); living = false; live.push({ kind, o, d, w, h, from, n: alive.length - from }); }
export const drawn = () => count;
const s8 = (v: number) => Math.max(-127, Math.min(127, Math.round(v * 127))) & 255;
export function vert(p: V3, n: V3, c: Col, mat: number, e = 255): number {
  if (count >= cap) { cap *= 2; const p2 = new Float32Array(cap * 3); p2.set(P); P = p2; const b2 = new Uint8Array(cap * 8); b2.set(B); B = b2; }
  P[count * 3] = p[0]; P[count * 3 + 1] = p[1]; P[count * 3 + 2] = p[2];
  const b = count * 8;
  B[b] = s8(n[0]); B[b + 1] = s8(n[1]); B[b + 2] = s8(n[2]); B[b + 3] = mat; B[b + 4] = c[0]; B[b + 5] = c[1]; B[b + 6] = c[2]; B[b + 7] = e;
  return count++;
}
export function tri3(a: number, b: number, c: number) {
  if (living) alive.push(a, b, c);
  else if (fine) { if (nFine + 3 > finer.length) { const t = new Uint32Array(finer.length * 2); t.set(finer); finer = t; } finer[nFine++] = a; finer[nFine++] = b; finer[nFine++] = c; }
  else { if (nCoarse + 3 > coarse.length) { const t = new Uint32Array(coarse.length * 2); t.set(coarse); coarse = t; } coarse[nCoarse++] = a; coarse[nCoarse++] = b; coarse[nCoarse++] = c; }
}
export const four = (a: number, b: number, c: number, d: number) => { tri3(a, b, c); tri3(a, c, d); };
/** a place light comes from after dark: a window, a lantern */
export const lamp = (p: V3, n: V3, strength: number) => { lamps.push(p[0], p[1], p[2], n[0], n[1], n[2], strength); };

/** how much of a surface each place on it stands for, when light's thrown back from it */
export const SPOT = 0.2;
export function finish(): Meshed | null {
  if (!count) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const o = lo.map((v, k) => (v + hi[k]) / 2) as V3, s = Math.max(...hi.map((v, k) => v - o[k]), 1e-3), v = new Uint8Array(count * 16), q = new Int16Array(v.buffer);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) q[i * 8 + k] = Math.round(((P[i * 3 + k] - o[k]) / s) * 32767);
    for (let k = 0; k < 8; k++) v[i * 16 + 8 + k] = B[i * 8 + k];
  }
  // (the tops of water, once more, for its ripples)
  const wet = alive.length; for (let t = 0; t < nCoarse; t += 3) { const b = coarse[t] * 8; if (B[b + 3] === MAT.water && B[b + 1] > 100 && B[b + 1] < 128) alive.push(coarse[t], coarse[t + 1], coarse[t + 2]); }
  if (alive.length > wet) live.push({ kind: 'water', o: [0, 0, 0], d: UP, w: 0, h: 0, from: wet, n: alive.length - wet });
  for (const l of live) l.from += nCoarse;
  const ix = new Uint32Array(nCoarse + alive.length + nFine); ix.set(coarse.subarray(0, nCoarse)); ix.set(alive, nCoarse); ix.set(finer.subarray(0, nFine), nCoarse + alive.length);
  // (places on it, evenly by area)
  const spots: number[] = [], R = rng(nCoarse); let due = R() * SPOT;
  for (let t = 0; t < nCoarse; t += 3) {
    const a = coarse[t] * 3, b = coarse[t + 1] * 3, c = coarse[t + 2] * 3, m = B[coarse[t] * 8 + 3];
    if (m === MAT.glass || m === MAT.water || m === MAT.lit || m === MAT.leaf) continue;
    // (rock that's gone in under something has no light to throw back)
    if (m === MAT.rock && !(B[coarse[t] * 8 + 7] && B[coarse[t + 1] * 8 + 7] && B[coarse[t + 2] * 8 + 7])) continue;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    due -= Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    while (due < 0) {
      due += SPOT;
      let f = R(), g = R(); if (f + g > 1) { f = 1 - f; g = 1 - g; }
      const n = coarse[t] * 8, sg = (z: number) => (B[n + z] > 127 ? B[n + z] - 256 : B[n + z]) / 127;
      spots.push(P[a] + ux * f + wx * g, P[a + 1] + uy * f + wy * g, P[a + 2] + uz * f + wz * g, sg(0), sg(1), sg(2), B[n + 4], B[n + 5], B[n + 6]);
    }
  }
  return { o, s, v, i: ix, coarse: nCoarse, alive: alive.length, live, spots: Float32Array.from(spots), lamps: Float32Array.from(lamps) };
}

// ─── frames ───
export const at = (F: Frame, a: number, b: number, c: number): V3 => [F.o[0] + F.r[0] * a + F.u[0] * b + F.n[0] * c, F.o[1] + F.r[1] * a + F.u[1] * b + F.n[1] * c, F.o[2] + F.r[2] * a + F.u[2] * b + F.n[2] * c];
export const dir = (F: Frame, a: number, b: number, c: number): V3 => [F.r[0] * a + F.u[0] * b + F.n[0] * c, F.r[1] * a + F.u[1] * b + F.n[1] * c, F.r[2] * a + F.u[2] * b + F.n[2] * c];
/** a frame in a frame: from (x, y, z) in it, turned about up by a */
export const turned = (F: Frame, x: number, y: number, z: number, a = 0): Frame => ({ o: at(F, x, y, z), r: dir(F, Math.cos(a), 0, Math.sin(a)), u: F.u, n: dir(F, -Math.sin(a), 0, Math.cos(a)) });

// ─── plain shapes ───
type E4 = number | [number, number, number, number];
export function quad(F: Frame, a: V3, b: V3, c: V3, d: V3, n: V3, col: Col, mat: number, e: E4 = 255) {
  const N = dir(F, ...n), v = [a, b, c, d].map((q, i) => vert(at(F, ...q), N, col, mat, typeof e === 'number' ? e : e[i]));
  four(v[0], v[1], v[2], v[3]);
}
export function tri(F: Frame, a: V3, b: V3, c: V3, n: V3, col: Col, mat: number, e = 255) { const N = dir(F, ...n); tri3(vert(at(F, ...a), N, col, mat, e), vert(at(F, ...b), N, col, mat, e), vert(at(F, ...c), N, col, mat, e)); }
/** a box; `but`: faces left out (bits, +x −x +y −y +z −z) */
export function box(F: Frame, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: Col, mat: number, e = 255, but = 0) {
  if (!(but & 16)) quad(F, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, mat, e);
  if (!(but & 32)) quad(F, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, mat, e);
  if (!(but & 1)) quad(F, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, mat, e);
  if (!(but & 2)) quad(F, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, mat, e);
  if (!(but & 4)) quad(F, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, mat, e);
  if (!(but & 8)) quad(F, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, mat, e);
}
/** a round bar, or a cone, from p to q */
export function rod(p: V3, q: V3, r0: number, r1: number, col: Col, mat: number, k = 6, e = 255) {
  const d = norm(sub(q, p)), a = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP)), b = cross(d, a), row: number[] = [];
  for (let i = 0; i < k; i++) { const t = (i / k) * Math.PI * 2, m = add(mul(a, Math.cos(t)), mul(b, Math.sin(t))); row.push(vert(add(p, mul(m, r0)), m, col, mat, e), vert(add(q, mul(m, r1)), m, col, mat, e)); }
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; four(row[i * 2], row[j * 2], row[j * 2 + 1], row[i * 2 + 1]); }
}
/** turned work, as off a lathe: [radius, height] from the foot up, about a point; its top closed */
export function lathe(p: V3, prof: Array<[number, number]>, col: Col, mat: number, k = 12, e = 255, sharp = false) {
  const ring = (j: number, n: V3[]) => Array.from({ length: k }, (_, i) => { const t = (i / k) * Math.PI * 2; return vert([p[0] + Math.cos(t) * prof[j][0], p[1] + prof[j][1], p[2] + Math.sin(t) * prof[j][0]], n[i], col, mat, e); });
  const out = (a: number, b: number) => { const dr = prof[b][0] - prof[a][0], dy = prof[b][1] - prof[a][1], l = Math.hypot(dr, dy) || 1; return Array.from({ length: k }, (_, i) => { const t = (i / k) * Math.PI * 2; return [(Math.cos(t) * dy) / l, -dr / l, (Math.sin(t) * dy) / l] as V3; }); };
  let last: number[] | null = null;
  for (let j = 0; j + 1 < prof.length; j++) {
    const m = sharp || !last ? out(j, j + 1) : out(Math.max(0, j - 1), Math.min(prof.length - 1, j + 1)), a: number[] = sharp || !last ? ring(j, m) : last, b = ring(j + 1, sharp ? m : out(j, Math.min(prof.length - 1, j + 2)));
    for (let i = 0; i < k; i++) { const q = (i + 1) % k; four(a[i], a[q], b[q], b[i]); }
    last = b;
  }
  const [r, y] = prof[prof.length - 1];
  if (r > 1e-4) { const c = vert([p[0], p[1] + y, p[2]], UP, col, mat, e), t = Array.from({ length: k }, (_, i) => vert([p[0] + Math.cos((i / k) * Math.PI * 2) * r, p[1] + y, p[2] + Math.sin((i / k) * Math.PI * 2) * r], UP, col, mat, e)); for (let i = 0; i < k; i++) tri3(c, t[(i + 1) % k], t[i]); }
}
export const tint = (c: Col, k: number, R: Rand): Col => { const d = (R() - 0.5) * 2 * k; return c.map((v) => Math.max(0, Math.min(255, v * (1 + d) + (R() - 0.5) * k * 30))); };

// ─── colours ───
export const TRIM: Col = [226, 212, 186], RUB: Col = [172, 156, 130], IRON: Col = [46, 42, 40], PAVE: Col = [176, 158, 132], POT: Col = [178, 98, 62], WOOD: Col = [120, 88, 60];
export const GREEN: Col[] = [[74, 98, 48], [92, 116, 58], [60, 84, 44], [112, 128, 66]], BOUG: Col[] = [[168, 42, 96], [184, 58, 112], [146, 34, 86], [196, 84, 124]], GERAN: Col[] = [[200, 52, 44], [214, 96, 86], [86, 110, 54], [70, 96, 46]], ROSE: Col[] = [[196, 62, 74], [232, 190, 180], [84, 108, 54], [70, 94, 46], [94, 118, 60]];
const DARK: Col = [40, 46, 48], GLOW: Col = [255, 205, 130];

// ─── what grows ───
/** leaves about a point: each a small folded rhomb, facing out from it and up; half of them fine work */
export function clump(c: V3, rad: number, many: number, size: number, cols: Col[], R: Rand, flat = 1) {
  const some = (k: number, grow: number) => { for (let i = 0; i < k; i++) {
    let d: V3; do d = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]; while (dot(d, d) > 1);
    const p: V3 = [c[0] + d[0] * rad, c[1] + d[1] * rad * flat, c[2] + d[2] * rad], out = norm([d[0] + (R() - 0.5) * 1.3, d[1] + 0.35 + (R() - 0.5) * 1.3, d[2] + (R() - 0.5) * 1.3]);
    const a = norm(cross(out, [R() - 0.5, R() - 0.5, R() - 0.5])), b = cross(out, a), s = size * grow * (0.6 + R() * 0.8), col = tint(cols[Math.floor(R() * cols.length)], 0.18, R);
    // (deeper in is darker; and lit as part of the whole round of them)
    const e = Math.round(110 + 145 * Math.min(1, Math.sqrt(dot(d, d)))), L = norm([d[0] * 0.7 + out[0] * 0.6, d[1] * 0.7 + out[1] * 0.6 + 0.2, d[2] * 0.7 + out[2] * 0.6]), lift = mul(out, s * 0.12);
    four(vert(add(p, mul(a, -s)), L, col, MAT.leaf, e), vert(add(add(p, mul(b, s * 0.5)), lift), L, col, MAT.leaf, e), vert(add(p, mul(a, s)), L, col, MAT.leaf, e), vert(add(add(p, mul(b, -s * 0.5)), lift), L, col, MAT.leaf, e));
  } };
  some(Math.ceil(many * 0.4), 1.25); finely(() => some(Math.floor(many * 0.6), 1));
}
export function pot(p: V3, s: number, R: Rand, leaves: Col[]) {
  const c = tint(POT, 0.15, R);
  lathe(p, [[s * 0.34, 0], [s * 0.5, s * 0.86], [s * 0.58, s * 0.88], [s * 0.58, s * 1.02], [s * 0.46, s]], c, MAT.tile, 8, 255, true);
  clump(add(p, [0, s * 1.55, 0]), s * (0.8 + R() * 0.5), 44, s * 0.34, leaves, R, 1.1);
}
/** a climber up a wall from its foot: a stem that forks, and leaves and flowers thick at the top */
export function climber(F: Frame, x: number, h: number, R: Rand, cols: Col[]) {
  const tips: Array<[number, number]> = [];
  const go = (u: number, v: number, a: number, left: number, r: number) => {
    for (let k = 0; k < left; k++) {
      a = Math.max(-1.2, Math.min(1.2, a + (R() - 0.5) * 0.7));
      const nu = u + Math.sin(a) * 0.1, nv = v + Math.cos(a) * 0.1;
      rod(at(F, u, v, 0.02), at(F, nu, nv, 0.02), r, r * 0.86, [96, 74, 54], MAT.paint, 4);
      u = nu; v = nv; r *= 0.92;
      if (v > h * 0.3) tips.push([u, v]);
      if (R() < 0.34 && left - k > 3) go(u, v, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6), Math.floor((left - k) * 0.7), r * 0.8);
    }
  };
  go(x, 0, 0, Math.round(h / 0.09), 0.016);
  for (const [u, v] of tips) clump(at(F, u + (R() - 0.5) * 0.08, v, 0.045 + R() * 0.03), 0.07 + 0.05 * R(), 46, 0.021, R() < 0.24 ? GREEN : cols, R);
}
/** a tree: a trunk that forks three times, and leaves in rounds at the ends of it */
export function tree(p: V3, h: number, R: Rand, cols: Col[] = [[66, 86, 44], [82, 102, 52], [54, 74, 40], [98, 114, 60]]) {
  const go = (o: V3, d: V3, len: number, r: number, lev: number) => {
    let q = o;
    for (let k = 0; k < 3; k++) { d = norm(add(d, [(R() - 0.5) * 0.5, lev ? 0.12 : 0.2, (R() - 0.5) * 0.5])); const e = add(q, mul(d, len / 3)); rod(q, e, r, r * 0.86, [112, 90, 70], MAT.rock, lev ? 5 : 7); q = e; r *= 0.86; }
    if (lev >= 2) { for (let k = 0; k < 5; k++) clump(add(q, [(R() - 0.5) * 0.42, (R() - 0.35) * 0.34, (R() - 0.5) * 0.42]), 0.27, 130, 0.036, cols, R, 0.8); return; }
    const m = lev ? 3 : 4, a0 = R() * 6.28;
    for (let k = 0; k < m; k++) { const a = a0 + (k / m) * 6.28 + (R() - 0.5) * 0.7, s = 0.8 + R() * 0.35; go(q, norm([Math.cos(a) * s, 0.75, Math.sin(a) * s]), len * (0.66 + R() * 0.16), r * 0.66, lev + 1); }
  };
  go(p, [0.1 * (R() - 0.5), 1, 0], h * 0.4, 0.07, 0);
}
/** a cypress: tall, close and dark */
export function cypress(p: V3, h: number, R: Rand) {
  rod(p, add(p, [0, h * 0.2, 0]), 0.04, 0.035, [112, 90, 70], MAT.rock, 6);
  const m = Math.round(h * 7), cols: Col[] = [[46, 66, 40], [56, 78, 46], [38, 56, 36]];
  for (let k = 0; k < m; k++) { const t = k / (m - 1), r = 0.23 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.84)) + 0.03; clump(add(p, [(R() - 0.5) * 0.06, h * (0.12 + t * 0.86), (R() - 0.5) * 0.06]), r, 90, 0.032, cols, R, 1.25); }
}

// ─── walls, and what's let into them ───
export type Hole = { x: number; y: number; w: number; h: number; arch?: boolean; kind: 'window' | 'tall' | 'small' | 'door' | 'great' };
const DEEP = 0.055;
/** a strip of wall from y0 to y1 with openings cut in it, each with its depth; `foot`: how high over the ground outside
 * its own foot is (damp and dust are low down) */
export function wall(F: Frame, x0: number, x1: number, y0: number, y1: number, holes: Hole[], col: Col, mat: number, foot: number) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((o) => [o.x, o.x + o.w])])].filter((v) => v >= x0 && v <= x1).sort((a, b) => a - b), ys = [...new Set([y0, y1, ...holes.flatMap((o) => [o.y, o.y + o.h])])].filter((v) => v >= y0 && v <= y1).sort((a, b) => a - b);
  const ev = (y: number) => Math.round(255 * Math.max(0, Math.min(1, y - y0 + foot)));
  for (let j = 0; j + 1 < ys.length; j++) {
    // (runs of wall between the openings, each one piece)
    let from = -1;
    for (let i = 0; i < xs.length; i++) {
      const cx = (xs[i] + (xs[i + 1] ?? xs[i])) / 2, cy = (ys[j] + ys[j + 1]) / 2, is = i + 1 < xs.length && !holes.some((o) => cx > o.x && cx < o.x + o.w && cy > o.y && cy < o.y + o.h);
      if (is && from < 0) from = xs[i];
      if (!is && from >= 0) { quad(F, [from, ys[j], 0], [xs[i], ys[j], 0], [xs[i], ys[j + 1], 0], [from, ys[j + 1], 0], [0, 0, 1], col, mat, [ev(ys[j]), ev(ys[j]), ev(ys[j + 1]), ev(ys[j + 1])]); from = -1; }
    }
  }
  const c = col.map((v) => v * 0.97), D = DEEP;
  for (const o of holes) {
    const { x, y } = o, X = x + o.w, Y = y + o.h, r = o.w / 2, sp = o.arch ? Y - r : Y;
    quad(F, [x, y, 0], [x, y, -D], [x, sp, -D], [x, sp, 0], [1, 0, 0], c, mat); quad(F, [X, y, -D], [X, y, 0], [X, sp, 0], [X, sp, -D], [-1, 0, 0], c, mat); quad(F, [x, y, 0], [X, y, 0], [X, y, -D], [x, y, -D], [0, 1, 0], [205, 195, 176], MAT.trim);
    if (!o.arch) { quad(F, [x, Y, -D], [X, Y, -D], [X, Y, 0], [x, Y, 0], [0, -1, 0], c, mat); continue; }
    const K = 8; let px = x, py = sp;
    for (let k = 1; k <= K; k++) {
      const a = Math.PI * (1 - k / K), qx = x + r + Math.cos(a) * r, qy = sp + Math.sin(a) * r;
      quad(F, [px, py, 0], [qx, qy, 0], [qx, Y, 0], [px, Y, 0], [0, 0, 1], col, mat); quad(F, [px, py, -D], [qx, qy, -D], [qx, qy, 0], [px, py, 0], [(x + r - (px + qx) / 2) / r, (sp - (py + qy) / 2) / r, 0], c, mat); px = qx; py = qy;
    }
  }
}
/** a raised band round an opening */
function band(F: Frame, o: Hole, t: number, z: number, col: Col) {
  const { x, y } = o, X = x + o.w, Y = y + o.h, r = o.w / 2, sp = o.arch ? Y - r : Y;
  box(F, x - t, x, y, sp, -0.002, z, col, MAT.trim, 255, 8 | 32); box(F, X, X + t, y, sp, -0.002, z, col, MAT.trim, 255, 8 | 32);
  if (!o.arch) { box(F, x - t, X + t, Y, Y + t, -0.002, z, col, MAT.trim, 255, 32); return; }
  arch(F, x + r, sp, r, r + t, 0, Math.PI, z, 0, col, 8);
}
/** an arch's face, and the edge of it over: from angle a0 to a1 about (x, y), between two radii, its face at z */
export function arch(F: Frame, x: number, y: number, r0: number, r1: number, a0: number, a1: number, z: number, back: number, col: Col, K = 10) {
  const p = (q: number, r: number): [number, number] => { const a = a1 + ((a0 - a1) * q) / K; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; };
  for (let k = 0; k < K; k++) { const a = p(k, r0), b = p(k + 1, r0), c = p(k + 1, r1), d = p(k, r1); quad(F, [...a, z], [...b, z], [...c, z], [...d, z], [0, 0, 1], col, MAT.trim); quad(F, [...d, z], [...c, z], [...c, back], [...d, back], [((c[0] + d[0]) / 2 - x) / r1, ((c[1] + d[1]) / 2 - y) / r1, 0], col, MAT.trim); }
}
export type Dress = { shutter: Col; door: Col; lit: number; shut: number };
/** a window in an opening: its panes and bars, its surround and sill, and shutters, mostly open, some ajar, some shut */
export function windowIn(F: Frame, o: Hole, R: Rand, d: Dress) {
  const { x, y } = o, X = x + o.w, Y = y + o.h, D = DEEP, mid = x + o.w / 2, t = 0.012, paint: Col = [206, 198, 178], lit = R() < d.lit, tall = o.kind === 'tall', great = o.kind === 'great';
  band(F, o, great ? 0.045 : 0.028, great ? 0.014 : 0.008, TRIM);
  if (!tall) box(F, x - 0.045, X + 0.045, y - 0.026, y, -0.01, 0.034, TRIM, MAT.trim, 255, 32);
  quad(F, [x, y, -D], [X, y, -D], [X, Y, -D], [x, Y, -D], [0, 0, 1], lit ? GLOW : DARK, lit ? MAT.lit : MAT.glass, Math.round(R() * 255));
  if (lit) lamp(at(F, mid, y + o.h / 2, 0.05), F.n, great ? 1.6 : 1);
  const bars = great ? [x + o.w / 3, x + (o.w * 2) / 3] : [x + t / 2, mid, X - t / 2], rows = great ? Math.round(o.h / 0.16) : tall ? 4 : 3;
  for (const a of bars) box(F, a - t / 2, a + t / 2, y, Y, -D, -D + 0.014, paint, MAT.paint, 255, 4 | 8 | 32);
  for (let k = 0; k <= rows; k++) { const q = y + ((o.h - t) * k) / rows; box(F, x, X, q, q + t * (k % rows ? 0.7 : 1), -D, -D + 0.012, paint, MAT.paint, 255, 1 | 2 | 32); }
  if (great) return;
  const how = R(), w = o.w / 2, shut = how < d.shut, c = tint(d.shutter, 0.1, R), h = o.arch ? o.h - o.w * 0.3 : o.h;
  for (const s of [0, 1]) {
    const a = shut ? 0.02 + R() * 0.05 : how < d.shut + 0.25 ? 1.5 + R() * 1.1 : 2.95 + R() * 0.12, e = 0.02, q = 0.012;
    const H: Frame = s ? { o: at(F, X, y, 0.006), r: mul(F.r, -1), u: F.u, n: F.n } : { o: at(F, x, y, 0.006), r: F.r, u: F.u, n: F.n }, G = turned(H, 0, 0, 0, a);
    // (the leaf, its slats shaded in, in a frame with a rail across)
    box(G, e, w - e, 0, h, 0.002, q - 0.003, c, MAT.louvre, 255, 1 | 2 | 4 | 8);
    box(G, 0, e, 0, h, 0, q, c, MAT.paint); box(G, w - e, w - 0.003, 0, h, 0, q, c, MAT.paint); for (const v of [0, h * 0.42, h - e * 1.3]) box(G, e, w - e, v, v + e * 1.3, 0, q, c, MAT.paint, 255, 1 | 2);
  }
  if (!tall && R() < 0.2) { box(F, x + 0.01, X - 0.01, y, y + 0.045, 0.02, 0.075, [150, 84, 56], MAT.tile); for (let k = 0; k < 4; k++) clump(at(F, x + 0.03 + ((o.w - 0.06) * k) / 3, y + 0.075, 0.05), 0.045, 26, 0.019, GERAN, R); }
}
/** a door in an opening: boards, a light over it if it's arched, a step or two, and a lantern by it */
export function doorIn(F: Frame, o: Hole, R: Rand, d: Dress) {
  const { x, y } = o, X = x + o.w, Y = y + o.h, D = 0.05, r = o.w / 2, sp = o.arch ? Y - r : Y, c = tint(d.door, 0.12, R), m = 5;
  band(F, o, 0.04, 0.012, TRIM); moving('door', at(F, x + r, y, -D + 0.02), F.n, undefined, o.w, sp - y);
  for (let k = 0; k < m; k++) { const a = x + (o.w * k) / m; box(F, a + 0.002, a + o.w / m - 0.002, y, sp, -D - 0.01, -D + 0.006, tint(c, 0.06, R), MAT.paint, 255, 4 | 8 | 32); }
  for (const v of [0.12, 0.55, 0.9]) box(F, x, X, y + (sp - y) * v, y + (sp - y) * v + 0.022, -D, -D + 0.013, c, MAT.paint, 255, 1 | 2 | 32);
  if (o.arch) { const on = R() < 0.5; quad(F, [x, sp, -D], [X, sp, -D], [X, Y, -D], [x, Y, -D], [0, 0, 1], on ? GLOW : DARK, on ? MAT.lit : MAT.glass, 90); box(F, x, X, sp - 0.01, sp + 0.012, -D, -D + 0.016, c, MAT.paint, 255, 32); box(F, x + r - 0.006, x + r + 0.006, sp, Y, -D, -D + 0.014, c, MAT.paint, 255, 32); }
  box(F, x - 0.07, X + 0.07, y - 0.05, y, 0, 0.1, [190, 180, 160], MAT.trim, 255, 8 | 32); box(F, x - 0.1, X + 0.1, y - 0.1, y - 0.045, 0, 0.18, [184, 174, 154], MAT.trim, 255, 8 | 32);
  const lx = X + 0.11, ly = sp + 0.03; lamp(at(F, lx, ly, 0.1), norm(dir(F, 0, -0.75, 1)), 1.5);
  rod(at(F, lx, ly + 0.05, 0), at(F, lx, ly + 0.05, 0.05), 0.005, 0.005, IRON, MAT.iron, 5); box(F, lx - 0.018, lx + 0.018, ly - 0.02, ly + 0.03, 0.035, 0.07, GLOW, MAT.lit, 250); box(F, lx - 0.024, lx + 0.024, ly + 0.03, ly + 0.042, 0.03, 0.076, IRON, MAT.iron);
}
/** a balcony on brackets, its railing, and pots along it */
export function balcony(F: Frame, x0: number, x1: number, y: number, R: Rand) {
  const d = 0.24, h = 0.3, s = 0.0045, bar = (a: number, b: number, c: number, e: number, f: number, g: number, but = 0) => box(F, a, b, c, e, f, g, IRON, MAT.iron, 255, but);
  box(F, x0, x1, y - 0.045, y, 0, d, TRIM, MAT.trim, 255, 32); box(F, x0 + 0.015, x1 - 0.015, y - 0.07, y - 0.045, 0, d - 0.02, TRIM, MAT.trim, 255, 4 | 32);
  const m = Math.max(1, Math.round((x1 - x0) / 0.5)); for (let k = 0; k <= m; k++) { const q = x0 + 0.04 + ((x1 - x0 - 0.08) * k) / m; box(F, q - 0.02, q + 0.02, y - 0.17, y - 0.07, 0, 0.07, TRIM, MAT.trim, 255, 4 | 32); box(F, q - 0.02, q + 0.02, y - 0.12, y - 0.07, 0.07, 0.16, TRIM, MAT.trim, 255, 4 | 32); }
  for (const v of [0.03, h]) { bar(x0, x1, y + v - s, y + v + s * 1.6, d - 0.02 - s, d - 0.02 + s); for (const q of [x0 + s, x1 - s]) bar(q - s, q + s, y + v - s, y + v + s * 1.6, 0, d - 0.02); }
  finely(() => {
    const n = Math.round((x1 - x0) / 0.042);
    for (let k = 0; k <= n; k++) { const q = x0 + ((x1 - x0) * k) / n; bar(q - s * 0.7, q + s * 0.7, y, y + h, d - 0.02 - s * 0.7, d - 0.02 + s * 0.7, 4 | 8); }
    for (let k = 1; k < 6; k++) for (const q of [x0 + s, x1 - s]) bar(q - s * 0.7, q + s * 0.7, y, y + h, (d * k) / 6.5 - s * 0.7, (d * k) / 6.5 + s * 0.7, 4 | 8);
  });
  for (let q = x0 + 0.06; q < x1 - 0.05; q += 0.09 + R() * 0.2) if (R() < 0.7) pot(at(F, q, y, d - 0.07), 0.06 + R() * 0.03, R, R() < 0.55 ? GERAN : GREEN);
}
/** a stone balustrade from x0 to x1, its middle at z, piers at its ends */
export function balustrade(F: Frame, x0: number, x1: number, y: number, z: number, pier: Col, mat: number = MAT.plaster) {
  box(F, x0, x1, y + 0.25, y + 0.29, z - 0.038, z + 0.038, TRIM, MAT.trim); box(F, x0, x1, y, y + 0.045, z - 0.034, z + 0.034, TRIM, MAT.trim, 255, 8);
  const n = Math.max(1, Math.round((x1 - x0) / 0.085)); finely(() => { for (let k = 0; k < n; k++) { const p = at(F, x0 + ((x1 - x0) * (k + 0.5)) / n, y + 0.045, z); lathe(p, [[0.013, 0], [0.024, 0.06], [0.011, 0.14], [0.018, 0.205]], TRIM, MAT.trim, 6); } });
  for (const x of [x0, x1]) { box(F, x - 0.045, x + 0.045, y, y + 0.33, z - 0.045, z + 0.045, pier, mat, 255, 8); box(F, x - 0.057, x + 0.057, y + 0.33, y + 0.355, z - 0.057, z + 0.057, TRIM, MAT.trim); }
}

// ─── roofs ───
/** round clay tiles down a slope: w across, len down it from its ridge; F's `u` runs up the slope and `n` out of it.
 * `seen`: is this place on it one to be seen (not under another roof, or in a wall); `cut`: how far it draws in each
 * side at the top, for a hip */
export function tiles(F: Frame, w: number, len: number, R: Rand, hue: Col, seen: (x: number, down: number) => boolean = () => true, cut = 0) {
  const m = Math.max(2, Math.round(w / 0.056)), rows = Math.max(1, Math.round(len / 0.115)), ch = len / rows, cw = w / m;
  // (the boards they lie on, and the underside)
  quad(F, [0, -len, 0], [w, -len, 0], [w - cut, 0, 0], [cut, 0, 0], [0, 0, 1], [96, 52, 36], MAT.tile, 90);
  if (cut) quad(F, [0, -len, -0.03], [w, -len, -0.03], [w - cut, 0, -0.03], [cut, 0, -0.03], [0, 0, -1], [150, 120, 92], MAT.trim); else box(F, 0, w, -len, 0, -0.03, -0.002, [150, 120, 92], MAT.trim, 255, 16);
  /** a half-round from y0 up to y1, its lower end the wider and standing off */
  const half = (x: number, y0: number, y1: number, r: number, z0: number, z1: number, col: Col, e: number) => {
    const row: number[] = [];
    for (let q = 0; q <= 4; q++) { const a = Math.PI * (q / 4), c = -Math.cos(a), s = Math.sin(a), N = dir(F, c, 0.06, s); row.push(vert(at(F, x + c * r * 1.06, y0, s * r * 0.9 + z0), N, col, MAT.tile, e), vert(at(F, x + c * r * 0.92, y1, s * r * 0.78 + z1), N, col, MAT.tile, e)); }
    for (let q = 0; q < 4; q++) four(row[q * 2], row[q * 2 + 2], row[q * 2 + 3], row[q * 2 + 1]);
  };
  for (let i = 0; i < m; i++) {
    const x = (i + 0.5) * cw;
    // (each column, in the runs of it that are seen: plainly, and then tile by tile)
    let from = -1;
    for (let j = 0; j <= rows; j++) {
      const s = j < rows && seen(x, (j + 0.5) * ch);
      if (s && from < 0) from = j;
      if (!s && from >= 0) { half(x, -j * ch - (j === rows ? 0.018 : 0), -from * ch, cw * 0.46, 0.002, 0, tint(hue, 0.1, R), 225); from = -1; }
    }
    finely(() => { for (let j = 0; j < rows; j++) {
      const t = R(), dx = (R() - 0.5) * 0.005, lift = R() * 0.005, c = tint(t < 0.12 ? [142, 96, 74] : t < 0.3 ? [204, 146, 108] : t < 0.4 ? [156, 82, 56] : hue, 0.12, R);
      if (seen(x, (j + 0.5) * ch)) half(x + dx, -(j + 1) * ch - (j === rows - 1 ? 0.02 : 0.004), -j * ch + 0.01, cw * 0.48, 0.013 + lift, 0.003, c, 255);
    } });
    // (the open end of the lowest)
    if (seen(x, len - 0.02)) { const p = (g: number): V3 => { const a = Math.PI * (g / 4); return [x - Math.cos(a) * cw * 0.5, -len - 0.019, Math.sin(a) * cw * 0.44 + 0.008]; }; for (let q = 0; q < 4; q++) tri(F, [x, -len - 0.019, 0], p(q), p(q + 1), [0, -1, 0], [70, 40, 30], MAT.tile, 80); }
  }
}
/** round caps along a line: a ridge, a hip, a verge */
export function caps(p: V3, q: V3, R: Rand, r = 0.036, seen: (p: V3) => boolean = () => true) {
  const d = sub(q, p), m = Math.max(1, Math.round(Math.hypot(...d) / 0.12));
  for (let k = 0; k < m; k++) { const a = add(p, mul(d, k / m)); if (seen(add(p, mul(d, (k + 0.5) / m)))) rod(a, add(p, mul(d, (k + 1.12) / m)), r * 0.9, r * 1.08, tint([200, 112, 74], 0.14, R), MAT.tile, 7); }
}
/** a round column with a base and a capital, h high */
export function column(p: V3, h: number, r: number, col: Col = TRIM) {
  const F = upright(...p); box(F, -r * 1.5, r * 1.5, 0, r * 0.5, -r * 1.5, r * 1.5, col, MAT.trim, 255, 8);
  lathe(add(p, [0, r * 0.5, 0]), [[r * 1.35, 0], [r * 1.35, r * 0.3], [r * 1.08, r * 0.5], [r, r * 0.9], [r * 0.99, h * 0.4], [r * 0.86, h - r * 2.1], [r * 1.0, h - r * 2], [r * 0.9, h - r * 1.85], [r * 1.45, h - r * 1.1]], col, MAT.trim, 14);
  box(F, -r * 1.55, r * 1.55, h - r * 0.62, h, -r * 1.55, r * 1.55, col, MAT.trim);
}
/** teeth along both edges of the top of a wall, from x0 to x1, and the walk between them, from z0 to z1 */
export function merlons(F: Frame, x0: number, x1: number, y: number, z0: number, z1: number, col: Col) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.34)), w = (x1 - x0) / n, t = Math.min(0.13, (z1 - z0) / 2);
  quad(F, [x0, y + 0.02, z1 - t], [x1, y + 0.02, z1 - t], [x1, y + 0.02, z0 + t], [x0, y + 0.02, z0 + t], [0, 1, 0], PAVE, MAT.paving);
  for (const [a, b] of [[z0, z0 + t], [z1 - t, z1]]) {
    box(F, x0, x1, y - 0.06, y + 0.13, a, b, col, MAT.rubble, 255, 8);
    for (let k = 0; k < n; k++) { const p = x0 + w * (k + 0.2), q = p + w * 0.6; box(F, p, q, y + 0.13, y + 0.31, a, b, col, MAT.rubble, 255, 8); box(F, p - 0.01, q + 0.01, y + 0.31, y + 0.335, a - 0.01, b + 0.01, TRIM, MAT.trim); }
  }
}
