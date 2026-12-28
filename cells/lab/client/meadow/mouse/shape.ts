/**
 * A harvest mouse, at rest, in centimetres: forward is +x, left +y, up +z, its feet on z = 0.
 *
 * Its form is a signed distance: a dozen ellipsoids run smoothly together. It is worked out once, here, and turned into
 * a mesh; the same ellipsoids say which bone each point moves with (the nearer one of them is, the more of its bone),
 * so nothing is painted by hand. From that mesh grow its hairs: where each stands, which way it lies, how long it is.
 * Pure: no GPU here.
 */
import { seeded } from '../../kit/rng';

export type V3 = [number, number, number];
/** the bones, and what each turns about (cm); its parent */
export const RUMP = 0, WAIST = 1, CHEST = 2, NECK = 3, SKULL = 4, THIGH_L = 5, THIGH_R = 6, ARM_L = 7, ARM_R = 8, EAR_L = 9, EAR_R = 10;
export const BONES = 11;
export const JOINT: V3[] = [[-.75, 0, 1.55], [-.1, 0, 1.55], [.55, 0, 1.5], [1.3, 0, 1.55], [1.72, 0, 1.68], [-1.2, .55, 1.35], [-1.2, -.55, 1.35], [.95, .48, 1.2], [.95, -.48, 1.2], [1.72, .46, 2.16], [1.72, -.46, 2.16]];
export const PARENT = [WAIST, -1, WAIST, CHEST, NECK, RUMP, RUMP, CHEST, CHEST, SKULL, SKULL];

/** a part: its middle, its radii, its bone, and how far it is pitched nose-down (radians) */
interface Part { c: V3; r: V3; bone: number; pitch?: number }
const both = (c: V3, r: V3, left: number, pitch = 0): Part[] => [{ c, r, bone: left, pitch }, { c: [c[0], -c[1], c[2]], r, bone: left === SKULL ? SKULL : left + 1, pitch }];
const PARTS: Part[] = [
  { c: [-1.22, 0, 1.4], r: [1.14, 1, 1.18], bone: RUMP },
  { c: [-.2, 0, 1.52], r: [1.2, .97, 1.12], bone: WAIST },
  { c: [.78, 0, 1.38], r: [.95, .8, .92], bone: CHEST },
  { c: [1.42, 0, 1.52], r: [.74, .68, .72], bone: NECK },
  { c: [2.06, 0, 1.66], r: [.74, .67, .64], bone: SKULL },
  { c: [2.64, 0, 1.45], r: [.52, .36, .34], bone: SKULL, pitch: .32 },
  { c: [2.98, 0, 1.33], r: [.22, .2, .17], bone: SKULL },
  ...both([2.42, .3, 1.38], [.4, .29, .3], SKULL),
  ...both([-1.12, .8, .95], [.8, .4, .82], THIGH_L, .5),
  ...both([.98, .56, .86], [.34, .27, .55], ARM_L, -.25),
];
/** its nose's tip; how round its eyes are (EYE, below: where) */
export const NOSE: V3 = [3.2, 0, 1.33], EYE_R = .185;

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flat = (v: V3, n: V3): V3 => { const k = dot(v, n); return unit([v[0] - n[0] * k, v[1] - n[1] * k, v[2] - n[2] * k]); };

function partAt(p: Part, x: number, y: number, z: number) {
  let dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2];
  if (p.pitch) { const c = Math.cos(p.pitch), s = Math.sin(p.pitch), t = dx * c - dz * s; dz = dx * s + dz * c; dx = t; }
  const a = dx / p.r[0], b = dy / p.r[1], c = dz / p.r[2], k0 = Math.hypot(a, b, c), k1 = Math.hypot(a / p.r[0], b / p.r[1], c / p.r[2]);
  return k1 < 1e-6 ? -Math.min(...p.r) : k0 * (k0 - 1) / k1;
}
/** how far outside its skin a point is (cm; inside, below 0) */
export function skinAt(x: number, y: number, z: number) {
  const K = .2; let sum = 0;
  for (const p of PARTS) sum += Math.exp(-partAt(p, x, y, z) / K * 1.5);
  return -Math.log(sum) * K / 1.5;
}
const normalAt = (x: number, y: number, z: number): V3 => {
  const e = .02;
  return unit([skinAt(x + e, y, z) - skinAt(x - e, y, z), skinAt(x, y + e, z) - skinAt(x, y - e, z), skinAt(x, y, z + e) - skinAt(x, y, z - e)]);
};
/** the middle of its left eye: set in its skin, a little proud of it */
export const EYE: V3 = (() => { let p: V3 = [2.4, .6, 1.8]; for (let i = 0; i < 4; i++) { const d = skinAt(...p), g = normalAt(...p); p = [p[0] - g[0] * d, p[1] - g[1] * d, p[2] - g[2] * d]; } const g = normalAt(...p); return [p[0] - g[0] * .06, p[1] - g[1] * .06, p[2] - g[2] * .06]; })();
/** the three bones a point of the skin goes with, and how much with each */
function bonesAt(p: V3): { b: V3; w: V3 } {
  const w = new Float32Array(BONES);
  for (const part of PARTS) w[part.bone] += Math.exp(-partAt(part, ...p) / .16);
  const top = [...w.keys()].sort((i, j) => w[j] - w[i]).slice(0, 3), sum = top.reduce((s, i) => s + w[i], 0);
  return { b: top as V3, w: top.map((i) => w[i] / sum) as V3 };
}

const hash3 = (i: number, j: number, k: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
export function noise3(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = [x - i, y - j, z - k].map((f) => f * f * (3 - 2 * f));
  let v = 0;
  for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, d = c >> 2; v += hash3(i + a, j + b, k + d) * (a ? s[0] : 1 - s[0]) * (b ? s[1] : 1 - s[1]) * (d ? s[2] : 1 - s[2]); }
  return v;
}

/** the coat at a point of the skin: which way it lies (along the skin), how long it is (cm), how far up it stands
 *  (0 flat … 1), and how much it is the white of its underside (0 … 1) */
export interface Coat { lay: V3; length: number; stand: number; white: number }
export function coatAt(p: V3, n: V3): Coat {
  const [x, y, z] = p, side = Math.abs(y), head = smooth(1.15, 1.95, x), thigh = smooth(.45, .8, side) * smooth(1.35, .8, z) * smooth(0, -.7, x);
  const away: V3 = [x - NOSE[0] - .15, y * 1.35, (z - NOSE[2] - .12) * 1.25], hind = smooth(-1.4, -2.2, x);
  const back: V3 = [-1, 0, -.5 * Math.abs(n[1]) - .9 * hind - 1.1 * thigh];
  const lay = flat(unit(back).map((v, i) => mix(v, unit(away)[i], head)) as V3, n);
  const fromNose = Math.hypot(x - NOSE[0], y, z - NOSE[2]), under = smooth(-.15, -.75, n[2]);
  let length = mix(.62, .5, under) * mix(1, .6, thigh);
  length = mix(length, .05 + .27 * smooth(.15, 1.7, fromNose), head);
  length *= mix(1, .42, smooth(1, .45, z) * smooth(.4, 1.2, x) * (1 - head));   // (its forearms)
  const eye = Math.hypot(x - EYE[0], side - EYE[1], z - EYE[2]); length *= mix(.3, 1, smooth(.19, .5, eye));
  const edge = n[2] + (z - 1.02) * .55 + (noise3(x * 2.4 + 9, y * 2.4, z * 2.4) - .5) * .3 - head * .12;
  return { lay, length, stand: mix(.42, .3, head) + .1 * under, white: smooth(-.12, -.4, edge) };
}

/** floats to a vertex: where (3), which way out (3), which way its hair lies (3), its length, how white, how curved the
 *  skin is there (1/cm), its bones (3), their shares (2: the third is what is left) */
export const VERTEX = 17;
export interface Skin { vertices: Float32Array; indices: Uint16Array }
/** the skin as a mesh: a grid of cells, a point in each that the skin runs through, drawn onto the skin */
export function skinMesh(cell = .115): Skin {
  const lo: V3 = [-2.75, -1.45, -.05], n = [6.2, 2.9, 2.95].map((s) => Math.ceil(s / cell) + 1), at = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = skinAt(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const id = new Int32Array(v.length).fill(-1), points: V3[] = [], indices: number[] = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let s: V3 = [0, 0, 0], c = 0;
    for (let e = 0; e < 12; e++) {
      // (the cell's twelve edges: four along each way)
      const axis = e >> 2, a = [0, 0, 0]; a[(axis + 1) % 3] = e & 1; a[(axis + 2) % 3] = (e >> 1) & 1; const b = [...a]; b[axis] = 1;
      const p = v[at(i + a[0], j + a[1], k + a[2])], q = v[at(i + b[0], j + b[1], k + b[2])];
      if (p < 0 === q < 0) continue;
      const t = p / (p - q); c++; for (let d = 0; d < 3; d++) s[d] += mix(a[d], b[d], t);
    }
    if (!c) continue;
    let q: V3 = [lo[0] + (i + s[0] / c) * cell, lo[1] + (j + s[1] / c) * cell, lo[2] + (k + s[2] / c) * cell];
    for (let r = 0; r < 2; r++) { const d = skinAt(...q), g = normalAt(...q); q = [q[0] - g[0] * d, q[1] - g[1] * d, q[2] - g[2] * d]; }
    id[at(i, j, k)] = points.length; points.push(q);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) for (let axis = 0; axis < 3; axis++) {
    const p = v[at(i, j, k)], q = v[at(i + +(axis === 0), j + +(axis === 1), k + +(axis === 2))];
    if (p < 0 === q < 0) continue;
    const u = [0, 0, 0], w = [0, 0, 0]; u[(axis + 1) % 3] = 1; w[(axis + 2) % 3] = 1;
    const f = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => id[at(i - u[0] * a - w[0] * b, j - u[1] * a - w[1] * b, k - u[2] * a - w[2] * b)]);
    if (p < 0) indices.push(f[0], f[1], f[2], f[0], f[2], f[3]); else indices.push(f[0], f[2], f[1], f[0], f[3], f[2]);
  }
  const vertices = new Float32Array(points.length * VERTEX);
  points.forEach((p, i) => {
    const nn = normalAt(...p), c = coatAt(p, nn), b = bonesAt(p), e = .12, bend = (skinAt(p[0] + e, p[1], p[2]) + skinAt(p[0] - e, p[1], p[2]) + skinAt(p[0], p[1] + e, p[2]) + skinAt(p[0], p[1] - e, p[2]) + skinAt(p[0], p[1], p[2] + e) + skinAt(p[0], p[1], p[2] - e) - 6 * skinAt(...p)) / (e * e) / 2;
    vertices.set([...p, ...nn, ...c.lay, c.length, c.white, bend, ...b.b, b.w[0], b.w[1]], i * VERTEX);
  });
  return { vertices, indices: Uint16Array.from(indices) };
}

/** floats to a hair: its root (3) and length; which way out (3) and its own luck; which way it lies (3) and its kind
 *  (0 back … 1 underside; 2 … 3 a guard hair, dark-tipped; 4 a whisker; 5 on an ear); its bones (packed) and their
 *  shares (2), and how far up it stands */
export const HAIR = 16;
export interface Hairs { data: Float32Array; count: number; /** the first so many are its whiskers: always drawn */ whiskers: number }
const pack = (b: V3) => b[0] + 16 * b[1] + 256 * b[2];
/** a cupped ear, across (v, -1 … 1) and up (u, 0 … 1): where, on the left (cm) */
export function earAt(u: number, v: number): V3 {
  const w = .43 * Math.pow(Math.sin(Math.PI * Math.min(1, .16 + u * .84)), .55) * (u > .999 ? 0 : 1), h = .82 * u, cup = .34 * v * v * w * (1.4 - u) + .12 * u * u;
  // (up and back, out to the side, its hollow turned forward and out)
  const f: V3 = unit([.72, .62, .22]), up: V3 = flat([-.42, .42, .9], f), across: V3 = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]], o = JOINT[EAR_L];
  return [0, 1, 2].map((i) => o[i] + up[i] * (h - .1) + across[i] * v * w + f[i] * (cup - .1)) as V3;
}
export function hairs(skin: Skin, many = 42000): Hairs {
  const r = seeded(4177), rows: number[][] = [], { vertices: V, indices: I } = skin, at = (i: number, o: number) => V[i * VERTEX + o];
  // (its whiskers: from pads either side of its muzzle, in rows, the hindmost longest, fanned out and a little back)
  const whiskers: number[][] = [];
  for (const s of [1, -1]) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) {
    const x = 2.94 - k * .1, z = 1.25 + row * .06, y = .2 + k * .035, a = .75 + k * .24 + (r() - .5) * .16, e = (row - 1.4) * .3 + (r() - .5) * .16;
    const d = unit([Math.cos(a) * Math.cos(e), s * Math.sin(a) * Math.cos(e), Math.sin(e)]);
    whiskers.push([x, s * y, z, .75 + .34 * k + .25 * r(), 0, 0, -1, r(), ...d, 4, pack([SKULL, SKULL, SKULL]), 1, 0, 0]);
  }
  let total = 0; const areas: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], u = [0, 1, 2].map((o) => at(b, o) - at(a, o)), w = [0, 1, 2].map((o) => at(c, o) - at(a, o));
    // (thicker where it is short, or the skin would show)
    const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2 * Math.min(4.5, .5 / Math.max(at(a, 9), .05));
    areas.push(area); total += area;
  }
  let owed = 0;
  areas.forEach((area, t) => {
    owed += area / total * many;
    for (; owed > r(); owed--) {
      let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const [a, b, c] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], p = [0, 1, 2].map((o) => at(a, o) + (at(b, o) - at(a, o)) * u + (at(c, o) - at(a, o)) * v) as V3;
      if (Math.hypot(p[0] - EYE[0], Math.abs(p[1]) - EYE[1], p[2] - EYE[2]) < EYE_R * 1.12 || Math.hypot(p[0] - NOSE[0], p[1], p[2] - NOSE[2]) < .15) continue;
      const n = normalAt(...p), k = coatAt(p, n), bones = bonesAt(p), guard = r() < .12 && k.white < .5 && k.length > .2;
      // (locks of it lie one way and another, and each hair a little its own)
      const q: V3 = [p[0] * 2.7, p[1] * 2.7, p[2] * 2.7], swirl = (noise3(...q) - .5) * 1.1 + (r() - .5) * .55, over: V3 = [n[1] * k.lay[2] - n[2] * k.lay[1], n[2] * k.lay[0] - n[0] * k.lay[2], n[0] * k.lay[1] - n[1] * k.lay[0]];
      const lay = unit([0, 1, 2].map((i) => k.lay[i] + over[i] * swirl) as V3), white = k.white > r() * .7 + .15 ? 1 : 0;
      rows.push([...p, k.length * (.72 + .5 * r()) * (guard ? 1.28 : 1), ...n, r(), ...lay, guard ? 2 + r() * .9 : white, pack(bones.b), bones.w[0], bones.w[1], k.stand * (.65 + .7 * r()) + (guard ? .06 : 0)]);
    }
  });
  // (short down on its ears, back and front, thicker at the rim)
  for (const s of [1, -1]) for (let i = 0; i < many * .035; i++) {
    const u = Math.pow(r(), .75), v = r() * 2 - 1, p = earAt(u, v), a = earAt(Math.min(1, u + .02), v), b = earAt(u, Math.min(1, v + .02)), d1 = [0, 1, 2].map((k) => a[k] - p[k]) as V3, d2 = [0, 1, 2].map((k) => b[k] - p[k]) as V3;
    const face = r() < .5 ? 1 : -1, n = unit([d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]]).map((c) => c * face) as V3, lay = unit([0, 1, 2].map((k) => d1[k] / (Math.hypot(...d1) || 1) + d2[k] / (Math.hypot(...d2) || 1) * v * .8) as V3), m = (q: V3): V3 => [q[0], q[1] * s, q[2]];
    rows.push([...m(p), .1 + .09 * r() + .06 * smooth(.6, 1, Math.max(u, Math.abs(v))), ...m(n), r(), ...m(lay), 5, pack(s > 0 ? [EAR_L, EAR_L, EAR_L] : [EAR_R, EAR_R, EAR_R]), 1, 0, .35]);
  }
  // (in no order: the first of them are an even thinning of the coat)
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  const all = [...whiskers, ...rows], data = new Float32Array(all.length * HAIR);
  all.forEach((h, i) => data.set(h, i * HAIR));
  return { data, count: all.length, whiskers: whiskers.length };
}
