/**
 * The stonework and the ground, drawn: each kind of part that `Site` (site.ts) plans, from the kit (kit.ts).
 */
import { SIDES } from '../blocks/courts';
import { at, add, mul, norm, cross, sub, rng, hash, chance, quad, box, rod, lathe, vert, four, wall, windowIn, arch, balustrade, merlons, column, clump, pot, tree, cypress, climber, tint, upright, MAT, UP, TRIM, RUB, PAVE, WOOD, IRON, GREEN, GERAN, ROSE, BOUG, type V3, type Frame, type Col, type Rand, type Hole } from './kit';
import { DEEP, type Part } from './site';

const ROCK: Col = [138, 126, 110], ASHLAR: Col = [206, 190, 160], SEA: Col = [26, 84, 98], LEAD: Col = [124, 134, 128], SOIL: Col = [96, 74, 54];
/** how high a garden wall is; how far water lies below the ground */
const GARDEN = 0.62, WATER = 0.14;
const CITRUS: Col[] = [[62, 92, 42], [80, 110, 50], [52, 78, 38], [70, 100, 44], [58, 86, 40], [88, 116, 54], [66, 94, 46], [226, 138, 40]], OLIVE: Col[] = [[118, 130, 94], [134, 144, 108], [98, 112, 78], [88, 100, 70]], HEDGE: Col[] = [[66, 88, 44], [84, 104, 54], [56, 76, 40]];

/** the frame of a cell's side: along it from its left as you face it, up, and out */
export function sideOf(x: number, y: number, z: number, s: number): Frame {
  return s === 0 ? { o: [x + 1, y, z + 1], r: [0, 0, -1], u: UP, n: [1, 0, 0] } : s === 1 ? { o: [x, y, z], r: [0, 0, 1], u: UP, n: [-1, 0, 0] } : s === 2 ? { o: [x, y, z + 1], r: [1, 0, 0], u: UP, n: [0, 0, 1] } : { o: [x + 1, y, z], r: [-1, 0, 0], u: UP, n: [0, 0, -1] };
}
/** a frame for what runs along x (0) or z (1), its origin in the middle of a cell's near end */
const along = (x: number, y: number, z: number, ax: number): Frame => (ax ? { o: [x + 0.5, y, z], r: [0, 0, 1], u: UP, n: [-1, 0, 0] } : { o: [x, y, z + 0.5], r: [1, 0, 0], u: UP, n: [0, 0, 1] });

/** the curve of an arch from a to b, springing at y and rising so high: a circle's middle, radius and angles */
function curve(a: number, b: number, y: number, rise: number) { const h = (b - a) / 2, R = (h * h + rise * rise) / (2 * rise), cy = y + rise - R, a0 = Math.atan2(y - cy, h); return { cx: (a + b) / 2, cy, R, a0, a1: Math.PI - a0 }; }
/** an arch's face at z, from its curve up to `top`, and the ring of stones round it */
function spandrel(F: Frame, a: number, b: number, y: number, rise: number, top: number, z: number, col: Col, mat: number, ring: Col, back = false) {
  const c = curve(a, b, y, rise), K = 14, G: Frame = back ? { o: at(F, a + b, 0, 0), r: mul(F.r, -1), u: F.u, n: mul(F.n, -1) } : F, p = (k: number): [number, number] => { const q = c.a1 + ((c.a0 - c.a1) * k) / K; return [c.cx + Math.cos(q) * c.R, c.cy + Math.sin(q) * c.R]; };
  for (let k = 0; k < K; k++) { const u = p(k), v = p(k + 1); quad(G, [u[0], u[1], z], [v[0], v[1], z], [v[0], top, z], [u[0], top, z], [0, 0, 1], col, mat); }
  const R = rng(hash(a, b, y)), m = Math.max(7, Math.round(((c.a1 - c.a0) * c.R) / 0.15) | 1), t = 0.17;
  for (let k = 0; k < m; k++) { const q0 = c.a0 + ((c.a1 - c.a0) * (k + 0.03)) / m, q1 = c.a0 + ((c.a1 - c.a0) * (k + 0.97)) / m, key = k === m >> 1; arch(G, c.cx, c.cy, c.R - 0.004, c.R + t * (key ? 1.25 : k % 2 ? 1.06 : 0.94), q0, q1, z + (key ? 0.03 : 0.014), z - 0.01, tint(ring, 0.07, R), 1); }
}
/** the underside of an arch, from z0 to z1 */
function barrel(F: Frame, a: number, b: number, y: number, rise: number, z0: number, z1: number, col: Col, mat: number) {
  const c = curve(a, b, y, rise), K = 14; let p: V3 = [a, y, 0];
  for (let k = 1; k <= K; k++) { const q = c.a1 + ((c.a0 - c.a1) * k) / K, v: V3 = [c.cx + Math.cos(q) * c.R, c.cy + Math.sin(q) * c.R, 0], n: V3 = [(c.cx - (p[0] + v[0]) / 2) / c.R, (c.cy - (p[1] + v[1]) / 2) / c.R, 0]; quad(F, [p[0], p[1], z0], [v[0], v[1], z0], [v[0], v[1], z1], [p[0], p[1], z1], n, col, mat); p = v; }
}

// ─── rock ───
const sm = (t: number) => t * t * (3 - 2 * t), h3 = (i: number, j: number, k: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = sm(x - i), b = sm(y - j), c = sm(z - k), L = (p: number, q: number, t: number) => p + (q - p) * t; return L(L(L(h3(i, j, k), h3(i + 1, j, k), a), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b), L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b), c); };
/** upright blocks of no set size: how near a crack between them, and how far this one stands out here (each has a flat
 * face, set at a slant of its own) */
function blocks(x: number, y: number, z: number): [number, number] {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = 9, b = 9, id = 0;
  for (let p = i - 1; p <= i + 1; p++) for (let q = j - 1; q <= j + 1; q++) for (let r = k - 1; r <= k + 1; r++) { const u = p + h3(p, q, r) - x, v = q + h3(p + 57, q, r) - y, w = r + h3(p, q + 57, r) - z, d = Math.max(Math.abs(u), Math.abs(w)) + Math.abs(v) * 0.5; if (d < a) { b = a; a = d; id = h3(p, q, r + 91) + (u * (h3(p, q + 7, r) - 0.5) + v * (h3(p + 7, q, r) - 0.65) + w * (h3(p, q, r + 7) - 0.5)) * 1.5; } else if (d < b) b = d; }
  return [b - a, id];
}
/** how far rock stands out from its blocks' side, at a place */
function stands(x: number, y: number, z: number): number {
  const t = noise(x * 0.8, y * 0.6, z * 0.8) - 0.5, [e, i] = blocks(x * 1.15 + t, y * 0.62 + t * 0.5, z * 1.15), [f, j] = blocks(x * 2.9, y * 1.7 + t, z * 2.9);
  return 0.1 + t * 0.34 + (i - 0.5) * 0.24 - Math.max(0, 0.07 - e) * 1.2 + (j - 0.5) * 0.07 - Math.max(0, 0.06 - f) * 0.4;
}
/** a bare side of rock (`Site.crag` says what its numbers are) */
function crag(x: number, y: number, z: number, s: number, left: number, right: number, leftFoot: number, rightFoot: number, flush: number, below: number, above: number) {
  const F = sideOf(x, y, z, s), N = 12, R = rng(hash(x, y, z, s, 3)), P: V3[] = [], W = N + 1, ramp = (d: number) => Math.min(1, d / 0.3);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = i / N, b = j / N;
    // (spread a little at its foot; flush with the stone over it, and with what it stops at)
    let foot = below ? 0 : 0.16 * Math.max(0, 1 - b / 0.45) ** 2, k = 1;
    if (leftFoot) foot *= ramp(a); if (rightFoot) foot *= ramp(1 - a);
    if (!above) k = Math.min(k, ramp(1 - b)); if (left === 2) k = Math.min(k, ramp(a)); if (right === 2) k = Math.min(k, ramp(1 - a));
    if (flush & 1) k = Math.min(k, ramp(Math.hypot(a, b))); if (flush & 2) k = Math.min(k, ramp(Math.hypot(1 - a, b))); if (flush & 4) k = Math.min(k, ramp(Math.hypot(a, 1 - b))); if (flush & 8) k = Math.min(k, ramp(Math.hypot(1 - a, 1 - b)));
    const w = (Math.max(-0.2, stands(...at(F, a, b, 0))) + foot) * k, side = i === 0 && left < 2 ? -left : i === N && right < 2 ? right : 0;
    P.push(at(F, a + side * w, b, w));
  }
  const q = (i: number, j: number) => P[j * W + i], c = (v: number) => Math.max(0, Math.min(N, v)), norms = P.map((_, k) => { const i = k % W, j = (k - i) / W; return norm(cross(sub(q(c(i + 1), j), q(c(i - 1), j)), sub(q(i, c(j + 1)), q(i, c(j - 1))))); });
  const v = P.map((p, k) => { const flat = norms[k][1] > 0.8; return vert(p, norms[k], flat ? [150, 138, 104] : tint(ROCK, 0.05, R), MAT.rock); });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * W + i; four(v[k], v[k + 1], v[k + W + 1], v[k + W]); }
  // (what grows in its cracks and on its ledges)
  P.forEach((p, k) => { if (norms[k][1] > 0.3 && R() < 0.14 && (k / W) % 1) clump(add(p, mul(norms[k], 0.04)), 0.07 + R() * 0.1, 46, 0.024, [[108, 116, 66], [88, 102, 54], [134, 128, 80], [72, 90, 46]], R, 0.7); });
}

// ─── walls ───
function freeWall(x: number, y: number, z: number, w: number, to: number[], top: number) {
  const F = upright(x, y, z), h = top === 1 ? GARDEN : 1, a = 0.5 - w / 2, reach = (f: number, far: boolean) => (f === 0 || f === 3 ? (far ? 1 - a : a) : f === 2 ? (far ? 1.08 : -0.08) : far ? 1 : 0), R = rng(hash(x, y, z, 7));
  const runs: Array<[number, number, number]> = [], alongX = to[0] || to[1] || !(to[2] || to[3]), alongZ = to[2] || to[3];
  if (alongX) runs.push([0, reach(to[1], false), reach(to[0], true)]); if (alongZ) runs.push([1, reach(to[3], false), reach(to[2], true)]);
  for (const [ax, p, q] of runs) {
    const G = along(x, y, z, ax), on = (f: number) => f === 1; // (an end that goes on isn't drawn)
    box(G, p, q, 0, h, -w / 2, w / 2, RUB, MAT.rubble, 255, 8 | 4 | (on(to[ax ? 2 : 0]) ? 1 : 0) | (on(to[ax ? 3 : 1]) ? 2 : 0));
    if (top === 2) merlons(G, p, q, h, -w / 2 - 0.02, w / 2 + 0.02, RUB);
    else if (top) box(G, p - (on(to[ax ? 3 : 1]) ? 0 : 0.03), q + (on(to[ax ? 2 : 0]) ? 0 : 0.03), h, h + 0.05, -w / 2 - 0.03, w / 2 + 0.03, TRIM, MAT.trim);
    else quad(G, [p, h, w / 2], [q, h, w / 2], [q, h, -w / 2], [p, h, -w / 2], [0, 1, 0], RUB, MAT.rubble);
  }
  // (a garden wall: something over it here and there, and a pot on a corner)
  if (top === 1 && !(to.includes(3))) {
    const ax = alongX ? 0 : 1, G = along(x, y, z, ax), t = chance(x, z, 17);
    if (t < 0.3) for (let k = 0; k < 7; k++) { const u = R(); clump(at(G, u, h + 0.05 - R() * 0.3, (R() < 0.5 ? -1 : 1) * (w / 2 + 0.03)), 0.1 + R() * 0.05, 50, 0.024, t < 0.12 ? BOUG : GREEN, R); }
    else if (alongX && alongZ) pot([x + 0.5, y + h + 0.05, z + 0.5], 0.13, R, GERAN);
  }
}
function bay(x: number, y: number, z: number, s: number, h: number, room: number) {
  const F = sideOf(x, y, z, s), o: Hole = { x: 0.27, y: Math.min(0.5, h * 0.3), w: 0.46, h: h - Math.min(0.5, h * 0.3) - 0.3, arch: true, kind: 'great' }, R = rng(hash(x, y, z, s));
  wall(F, 0, 1, 0, h, room ? [o] : [], ASHLAR, MAT.rubble, 1);
  if (room) windowIn(F, o, R, { shutter: TRIM, door: WOOD, lit: 0.1, shut: 0 });
  for (const a of [0, 1]) { box(F, a - 0.09, a + 0.09, 0, h - 0.06, 0, 0.07, ASHLAR, MAT.trim, 255, 8 | 32); box(F, a - 0.11, a + 0.11, 0, 0.16, 0, 0.1, TRIM, MAT.trim, 255, 8 | 32); box(F, a - 0.11, a + 0.11, h - 0.14, h - 0.06, 0, 0.1, TRIM, MAT.trim, 255, 32); }
  box(F, 0, 1, 0, 0.09, 0, 0.05, TRIM, MAT.trim, 255, 8 | 32);
}
function cornice(F: Frame, l: number, r: number) { box(F, -l, 1 + r, 0.84, 0.9, 0, 0.05, TRIM, MAT.trim, 255, 32); box(F, -l, 1 + r, 0.9, 1, 0, 0.1, TRIM, MAT.trim, 255, 32); }
/** what runs along the top of broad stone on one side: 0 a kerb, 1 a parapet, 2 a balustrade, 3 a quay's edge; `l`, `r`:
 * at each end it 0 goes on, 1 turns a corner, 2 stops against something */
function edge(x: number, y: number, z: number, s: number, kind: number, l: number, r: number) {
  const F = sideOf(x, y, z, s), R = rng(hash(x, y, z, s, 9)), t = kind === 1 ? 0.13 : 0.16, x0 = l === 2 ? -t : 0, x1 = r === 2 ? 1 + t : 1;
  if (kind === 2) { balustrade(F, 0, 1, 1, -0.07, TRIM, MAT.trim); return; }
  if (kind === 1) {
    const h = 0.25; box(F, x0, x1, 1, 1 + h, -t, 0, RUB, MAT.rubble, 255, 4 | 8 | (r ? 0 : 1) | (l ? 0 : 2)); box(F, x0 - (l === 1 ? 0.02 : 0), x1 + (r === 1 ? 0.02 : 0), 1 + h, 1 + h + 0.035, -t - 0.02, 0.02, TRIM, MAT.trim, 255, 8);
    if (R() < 0.34) pot(at(F, 0.2 + R() * 0.6, 1 + h + 0.035, -t / 2), 0.09 + R() * 0.03, R, R() < 0.5 ? GERAN : GREEN);
    if (R() < 0.1) for (let k = 0; k < 6; k++) clump(at(F, 0.3 + R() * 0.4, 1 + h - R() * 0.5, 0.04), 0.1, 50, 0.024, GREEN, R);
    return;
  }
  const e = kind === 3 ? 0.03 : 0.02; box(F, 0, 1, 1 - 0.13, 1 + 0.03, -t, e, kind === 3 ? [200, 188, 164] : TRIM, MAT.trim, 255, 32);
  if (kind === 3) { box(F, 0, 1, 0, 0.3, 0.001, 0.02, [92, 92, 74], MAT.rubble, 255, 8 | 32); if (R() < 0.5) lathe(at(F, 0.5, 1.03, -0.1), [[0.045, 0], [0.032, 0.03], [0.03, 0.08], [0.05, 0.1], [0.045, 0.125]], IRON, MAT.iron, 8); }
}
function dome(p: V3, r: number) {
  const K = r > 1.9 ? 16 : 12, h = 0.35 + r * 0.24, out = r, w = 2 * out * Math.tan(Math.PI / K), R = rng(hash(...p));
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2, n: V3 = [Math.cos(a), 0, Math.sin(a)], q: V3 = [Math.sin(a), 0, -Math.cos(a)], F: Frame = { o: add(add(p, mul(n, out)), mul(q, -w / 2)), r: q, u: UP, n }, o: Hole = { x: w * 0.3, y: h * 0.24, w: w * 0.4, h: h * 0.6, arch: true, kind: 'great' };
    wall(F, 0, w, 0, h, [o], ASHLAR, MAT.trim, 1); windowIn(F, o, R, { shutter: TRIM, door: WOOD, lit: 0.1, shut: 0 });
    box(F, -0.05, 0.05, 0, h, 0, 0.05, TRIM, MAT.trim, 255, 8 | 32);
  }
  lathe(p, [[out + 0.1, 0], [out + 0.1, 0.08], [out + 0.02, 0.1]], TRIM, MAT.trim, K * 2, 255, true); lathe(add(p, [0, h, 0]), [[out + 0.02, -0.06], [out + 0.1, -0.02], [out + 0.14, 0.05], [out + 0.02, 0.09]], TRIM, MAT.trim, K * 2, 255, true);
  const base = add(p, [0, h + 0.07, 0]), rise = r * 1.02, shell = (t: number): [number, number] => [Math.cos(t) * r, Math.sin(t) * rise], M = 14, top = 1.44;
  lathe(base, Array.from({ length: M + 1 }, (_, i) => shell((i / M) * top)), LEAD, MAT.lead, K * 3);
  for (let k = 0; k < K; k++) { const a = ((k + 0.5) / K) * Math.PI * 2, at2 = (t: number): V3 => { const [q, y] = shell(t); return [base[0] + Math.cos(a) * (q + 0.01), base[1] + y, base[2] + Math.sin(a) * (q + 0.01)]; }; for (let i = 0; i < M; i++) rod(at2((i / M) * top), at2(((i + 1) / M) * top), 0.032 * (1 - i / M / 2), 0.032 * (1 - (i + 1) / M / 2), [108, 118, 112], MAT.lead, 5); }
  const t = add(base, [0, rise * Math.sin(top) - 0.02, 0]), q = r * 0.17; lathe(t, [[q * 1.35, 0], [q * 1.35, 0.06], [q, 0.07]], TRIM, MAT.trim, 16, 255, true);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; rod(add(t, [Math.cos(a) * q * 0.85, 0.06, Math.sin(a) * q * 0.85]), add(t, [Math.cos(a) * q * 0.85, 0.42, Math.sin(a) * q * 0.85]), 0.028, 0.028, TRIM, MAT.trim, 6); }
  lathe(add(t, [0, 0.06, 0]), [[q * 0.6, 0], [q * 0.6, 0.36]], [60, 58, 54], MAT.glass, 10); lathe(add(t, [0, 0.41, 0]), [[q * 1.25, 0], [q * 1.25, 0.05], [q * 0.95, 0.12], [q * 0.4, 0.24], [0.02, 0.32]], LEAD, MAT.lead, 16); rod(add(t, [0, 0.7, 0]), add(t, [0, 1.0, 0]), 0.012, 0.004, [196, 160, 84], MAT.iron, 5); lathe(add(t, [0, 0.78, 0]), [[0.005, 0], [0.04, 0.03], [0.04, 0.05], [0.005, 0.08]], [196, 160, 84], MAT.iron, 8);
}

// ─── what stands on the ground, and floats ───
const PAINTS: Col[] = [[46, 96, 128], [176, 64, 46], [222, 212, 186], [58, 112, 92], [206, 156, 70]];
function boat(x: number, z: number, side: number, which: number) {
  const R = rng(hash(x, z, 77)), s = side < 0 ? 0 : side, yaw = (s < 2 ? Math.PI / 2 : 0) + (R() - 0.5) * 0.16 + (R() < 0.5 ? Math.PI : 0), [dx, dz] = side < 0 ? [0, 0] : SIDES[side], o: V3 = [x + 0.5 + dx * 0.2, -WATER - 0.02, z + 0.5 + dz * 0.2], F: Frame = { o, r: [Math.cos(yaw), 0, Math.sin(yaw)], u: UP, n: [-Math.sin(yaw), 0, Math.cos(yaw)] };
  const L = 0.58 + R() * 0.08, B = 0.19, M = 12, paint = PAINTS[(which + Math.floor(R() * 5)) % 5], rows: number[][] = [], inner: number[][] = [], rim: V3[][] = [[], []];
  for (let i = 0; i <= M; i++) {
    const t = i / M, u = t * 2 - 1, b = B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), u > 0 ? 2.2 : 3.4)), 0.6) + 0.004, sheer = 0.1 + 0.055 * u * u + (u > 0 ? 0.03 * u : 0), a: number[] = [], c: number[] = [];
    for (let k = 0; k <= 8; k++) { const q = (k / 8) * 2 - 1, w = Math.sin(q * 1.5) / Math.sin(1.5), y = -0.06 + (sheer + 0.06) * Math.pow(Math.abs(q), 2.2), n = norm([u * 0.4, -0.5 + Math.abs(q) * 0.4, q * 1.4]), p = at(F, u * L, y, w * b), N: V3 = add(add(mul(F.r, n[0]), mul(F.n, n[2])), [0, n[1], 0]); a.push(vert(p, norm(N), Math.abs(q) > 0.8 ? [232, 226, 206] : paint, MAT.paint)); c.push(vert(at(F, u * L * 0.97, y + 0.012, w * b * 0.9), mul(norm(N), -1), [150, 118, 82], MAT.paint)); }
    rows.push(a); inner.push(c); rim[0].push(at(F, u * L, sheer, -b)); rim[1].push(at(F, u * L, sheer, b));
  }
  for (let i = 0; i < M; i++) for (let k = 0; k < 8; k++) { four(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]); four(inner[i][k], inner[i + 1][k], inner[i + 1][k + 1], inner[i][k + 1]); }
  for (const r of rim) for (let i = 0; i < M; i++) rod(r[i], r[i + 1], 0.009, 0.009, WOOD, MAT.paint, 5);
  for (const u of [-0.5, 0, 0.42]) box(F, u * L - 0.028, u * L + 0.028, 0.045, 0.058, -B * 0.92, B * 0.92, [164, 128, 86], MAT.paint);
  if (R() < 0.45) { const top = at(F, 0.12 * L, 0.85, 0); rod(at(F, 0.12 * L, -0.03, 0), top, 0.014, 0.009, [170, 134, 92], MAT.paint, 6); const g = at(F, -0.8 * L, 0.2, 0), e = at(F, 0.12 * L, 0.2, 0); rod(e, g, 0.01, 0.007, [170, 134, 92], MAT.paint, 5); for (let k = 0; k < 6; k++) { const a = add(mul(e, 1 - k / 6), mul(g, k / 6)), b = add(mul(e, 1 - (k + 1.1) / 6), mul(g, (k + 1.1) / 6)); rod(add(a, [0, 0.022, 0]), add(b, [0, 0.022, 0]), 0.024 + R() * 0.008, 0.024 + R() * 0.006, [226, 214, 188], MAT.cloth, 6); } for (const b of [-1, 1]) rod(top, at(F, 0.1 * L, 0.11, b * B), 0.002, 0.002, [90, 80, 66], MAT.paint, 3); rod(top, at(F, L, 0.17, 0), 0.002, 0.002, [90, 80, 66], MAT.paint, 3); }
  else for (const b of [-1, 1]) rod(at(F, -0.7 * L, 0.08, b * 0.04), at(F, 0.5 * L, 0.085, b * 0.07), 0.007, 0.007, [190, 156, 110], MAT.paint, 5);
  if (side >= 0) { const e = Math.cos(yaw) * (dx || 1) + Math.sin(yaw) * (dz || 1) > 0 ? 1 : -1, a = at(F, e * L * 0.96, 0.16, 0), b: V3 = [x + 0.5 + dx * 0.56 + Math.abs(dz) * e * 0.3, 1.02, z + 0.5 + dz * 0.56 + Math.abs(dx) * e * 0.3]; let p = a; for (let k = 1; k <= 6; k++) { const t = k / 6, q: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * 0.1, a[2] + (b[2] - a[2]) * t]; rod(p, q, 0.006, 0.006, [176, 156, 118], MAT.paint, 4); p = q; } }
}
function washing(x: number, y: number, z: number, ax: number) {
  const F = along(x, y, z, ax), R = rng(hash(x, y, z, 5)), hang = (v: number) => 0.62 - 0.09 * (1 - (2 * v - 1) ** 2), C: Col[] = [[238, 234, 224], [238, 234, 224], [148, 170, 190], [206, 138, 112], [224, 196, 138], [178, 192, 170]]; let p = at(F, -0.06, hang(0) + 0.02, 0);
  for (let k = 1; k <= 8; k++) { const v = k / 8, q = at(F, -0.06 + 1.12 * v, hang(v) + (k === 8 ? 0.02 : 0), 0); rod(p, q, 0.004, 0.004, [214, 206, 186], MAT.paint, 3); p = q; }
  for (let u = 0.06 + R() * 0.06; u < 0.84; ) { const w = 0.1 + R() * 0.14, h = 0.2 + R() * 0.2, c = C[Math.floor(R() * C.length)], K = 4, a: number[] = [], b: number[] = [], bow = (R() - 0.5) * 0.08; for (let k = 0; k <= K; k++) { const g = u + (w * k) / K, sway = Math.sin(k * 1.9 + u * 9) * 0.014, n = norm(add(mul(F.n, 1), mul(F.r, Math.cos(k * 1.9 + u * 9) * 0.5))); a.push(vert(at(F, g, hang(g) + 0.004, 0), n, c, MAT.cloth)); b.push(vert(at(F, g, hang(g) - h, bow + sway), n, c, MAT.cloth)); } for (let k = 0; k < K; k++) four(b[k], b[k + 1], a[k + 1], a[k]); u += w + 0.02 + R() * 0.07; }
}
function bed(x: number, z: number, rim: number, by: number) {
  const F = upright(x, 0, z), R = rng(hash(x, z, 13)); quad(F, [0, 0.06, 1], [1, 0.06, 1], [1, 0.06, 0], [0, 0.06, 0], [0, 1, 0], SOIL, MAT.soil);
  SIDES.forEach((_, s) => { if (rim & (1 << s)) box(sideOf(x, 0, z, s), 0, 1, 0, 0.1, -0.09, 0, TRIM, MAT.trim, 255, 8); });
  const how = chance(x, z, 21); for (let k = 0; k < 9; k++) clump([x + 0.14 + R() * 0.72, 0.12 + R() * 0.05, z + 0.14 + R() * 0.72], 0.09 + R() * 0.06, 44, 0.025, how < 0.35 ? ROSE : how < 0.6 ? [...GREEN, [148, 132, 186], [164, 148, 200]] : how < 0.8 ? GERAN : HEDGE, R, 0.8);
  SIDES.forEach((_, s) => { if (by & (1 << s) && chance(x, z, s, 23) < 0.4) { const [dx, dz] = SIDES[s], G = sideOf(x + dx, 0, z + dz, s ^ 1); climber({ ...G, o: at(G, 0, 0, -0.06) }, 0.3 + R() * 0.4, 0.9, R, chance(x, z, s) < 0.5 ? ROSE : GREEN); } });
}
function pool(x: number, z: number, rim: number) {
  const F = upright(x, 0, z), h = 0.17, t = 0.11;
  if (rim === 15) { // (by itself: a fountain)
    const p: V3 = [x + 0.5, 0, z + 0.5], ring = (r: number, y: number) => Array.from({ length: 8 }, (_, k): V3 => { const a = ((k + 0.5) / 8) * Math.PI * 2; return [p[0] + Math.cos(a) * r, y, p[2] + Math.sin(a) * r]; });
    lathe(p, [[0.47, 0], [0.47, 0.03], [0.42, 0.04], [0.42, 0.2], [0.45, 0.22], [0.45, 0.25], [0.36, 0.25], [0.36, 0.1]], TRIM, MAT.trim, 8, 255, true); const w = ring(0.37, 0.19), c = vert([p[0], 0.19, p[2]], UP, SEA, MAT.water); const v = w.map((q) => vert(q, UP, SEA, MAT.water)); v.forEach((a, k) => four(c, v[(k + 1) % 8], a, c));
    lathe(p, [[0.09, 0.1], [0.09, 0.22], [0.05, 0.26], [0.045, 0.46], [0.07, 0.5], [0.2, 0.56], [0.21, 0.58], [0.18, 0.575], [0.05, 0.54], [0.03, 0.66], [0.045, 0.69], [0.02, 0.73]], TRIM, MAT.trim, 14); return;
  }
  quad(F, [0, 0.1, 1], [1, 0.1, 1], [1, 0.1, 0], [0, 0.1, 0], [0, 1, 0], SEA, MAT.water);
  SIDES.forEach((_, s) => { if (rim & (1 << s)) box(sideOf(x, 0, z, s), 0, 1, 0, h, -t, 0, TRIM, MAT.trim, 255, 8); });
}
/** the ground: turf and earth on a slab of it, and water where there's water, to its edge */
function slab(x0: number, x1: number, z0: number, z1: number, wet: number[]) {
  const sea = new Set<string>(); for (let i = 0; i < wet.length; i += 2) sea.add(`${wet[i]},${wet[i + 1]}`); const is = (x: number, z: number) => sea.has(`${x},${z}`), F = upright(0, 0, 0), flat = (a: number, b: number, c: number, d: number, y: number, col: Col, mat: number) => quad(F, [a, y, d], [b, y, d], [b, y, c], [a, y, c], [0, 1, 0], col, mat);
  for (let z = z0; z < z1; z++) { let from = x0; for (let x = x0; x <= x1; x++) if (x === x1 || is(x, z) !== is(from, z)) { if (is(from, z)) flat(from, x, z, z + 1, -WATER, SEA, MAT.water); else flat(from, x, z, z + 1, 0, [180, 160, 130], MAT.ground); from = x; } }
  const side = (s: number, x: number, z: number) => { const G = sideOf(x, 0, z, s); if (is(x, z)) { quad(G, [0, -0.5, 0], [1, -0.5, 0], [1, -WATER, 0], [0, -WATER, 0], [0, 0, 1], [44, 118, 112], MAT.water); quad(G, [0, -DEEP, 0], [1, -DEEP, 0], [1, -0.5, 0], [0, -0.5, 0], [0, 0, 1], [26, 78, 80], MAT.water); } else quad(G, [0, -DEEP, 0], [1, -DEEP, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1], [180, 160, 130], MAT.ground); };
  for (let x = x0; x < x1; x++) { side(2, x, z1 - 1); side(3, x, z0); } for (let z = z0; z < z1; z++) { side(0, x1 - 1, z); side(1, x0, z); }
}

/** draw a list of parts */
export function drawSite(parts: Part[]) {
  for (const [what, ...v] of parts) {
    const [x, y, z] = v, R = (): Rand => rng(hash(x, y, z, what.length, what.charCodeAt(0)));
    if (what === 'floor') quad(upright(x, y, z), [0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], [0, 1, 0], PAVE, MAT.paving);
    else if (what === 'edge') { const s = v[3], plus = v[5], minus = v[6], r = s === 0 || s === 3 ? minus : plus, l = s === 0 || s === 3 ? plus : minus; edge(x, y, z, s, v[4], l, r); if (v[4] === 2) cornice(sideOf(x, y, z, s), l === 1 ? 0.1 : 0, r === 1 ? 0.1 : 0); }
    else if (what === 'face') quad(sideOf(x, y, z, v[3]), [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], v[4] === 2 ? [214, 200, 172] : v[4] ? ASHLAR : RUB, v[4] === 2 ? MAT.plaster : MAT.rubble);
    else if (what === 'soffit') { const F = upright(x, y, z); quad(F, [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, -1, 0], WOOD, MAT.paint); for (let k = 0; k < 4; k++) box(F, 0, 1, -0.07, 0, 0.1 + k * 0.25, 0.16 + k * 0.25, WOOD, MAT.paint, 255, 4); }
    else if (what === 'vault') { const [, , , ax, a, b, sp, rise, first, f0, f1, hall] = v, F = along(ax ? x : 0, 0, ax ? 0 : z, ax), c = hall ? ASHLAR : RUB; if (!first) continue; barrel(F, a, b, sp, rise, -0.5, 0.5, c, MAT.rubble); if (ax ? f1 : f0) spandrel(F, a, b, sp, rise, y + 1, 0.5, c, MAT.rubble, TRIM); if (ax ? f0 : f1) spandrel(F, a, b, sp, rise, y + 1, 0.5, c, MAT.rubble, TRIM, true); }
    else if (what === 'arch') { const [, , , ax, a, b, sp, rise, w] = v, F = along(ax ? x : 0, 0, ax ? 0 : z, ax); barrel(F, a, b, sp, rise, -w / 2, w / 2, RUB, MAT.rubble); for (const back of [false, true]) spandrel(F, a, b, sp, rise, y + 1, w / 2, RUB, MAT.rubble, TRIM, back); quad(F, [a, y + 1, w / 2], [b, y + 1, w / 2], [b, y + 1, -w / 2], [a, y + 1, -w / 2], [0, 1, 0], RUB, MAT.rubble); }
    else if (what === 'coping') { const [, , , ax, w, a, b] = v; box(along(ax ? x : 0, y, ax ? 0 : z, ax), a, b, 1, 1.05, -w / 2 - 0.03, w / 2 + 0.03, TRIM, MAT.trim, 255, 8); }
    else if (what === 'teeth') { const [, , , ax, w, a, b] = v; merlons(along(ax ? x : 0, y, ax ? 0 : z, ax), a, b, 1, -w / 2 - 0.02, w / 2 + 0.02, RUB); }
    else if (what === 'pier') {
      const [, , , low, top, slim, w] = v, c: V3 = [x + 0.5, y, z + 0.5], F = upright(...c);
      if (slim) column(c, low - y, 0.18); else { const a = Math.min(w, 0.78) / 2; box(F, -a - 0.05, a + 0.05, 0, 0.14, -a - 0.05, a + 0.05, TRIM, MAT.trim, 255, 8); box(F, -a, a, 0.14, low - y - 0.1, -a, a, RUB, MAT.rubble, 255, 4 | 8); box(F, -a - 0.045, a + 0.045, low - y - 0.1, low - y, -a - 0.045, a + 0.045, TRIM, MAT.trim); }
      if (top - low > 0.01) box(F, -w / 2, w / 2, low - y, top - y, -w / 2, w / 2, RUB, MAT.rubble, 255, 4);
    }
    else if (what === 'corbel') {
      const w = v[3], j = v.slice(4), x0 = (ax: number, far: boolean) => (j[ax * 2 + (far ? 0 : 1)] ? (far ? 1 : 0) : far ? 0.5 + w / 2 : 0.5 - w / 2);
      for (const ax of j[0] || j[1] ? (j[2] || j[3] ? [0, 1] : [0]) : [1]) box(along(x, y, z, ax), x0(ax, false), x0(ax, true), 0, 1, -w / 2, w / 2, RUB, MAT.rubble);
      // (timber struts, from the foot of what holds it)
      j.forEach((f, s) => { if (f === 2) { const [dx, dz] = SIDES[s]; for (const g of [-0.3, 0.3]) { const a: V3 = [x + 0.5 + dx * 0.56 + dz * g * w, y - 0.62, z + 0.5 + dz * 0.56 + dx * g * w], b: V3 = [x + 0.5 - dx * 0.3 + dz * g * w, y + 0.01, z + 0.5 - dz * 0.3 + dx * g * w]; rod(a, b, 0.035, 0.035, WOOD, MAT.paint, 5); } box(along(x, y, z, s < 2 ? 0 : 1), 0, 1, -0.06, 0, -w * 0.36, w * 0.36, WOOD, MAT.paint); } });
    }
    else if (what === 'wall') freeWall(x, y, z, v[3], v.slice(4, 8), v[8]);
    else if (what === 'bay') bay(x, y, z, v[3], v[4], v[5]);
    else if (what === 'crag') crag(x, y, z, v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10]);
    else if (what === 'dome') dome([x, y, z], v[3]);
    else if (what === 'tree') { const r = R(); if (v[4] === 1) cypress([x, y, z], v[3], r); else tree([x, y, z], v[3], r, v[4] === 2 ? CITRUS : chance(x, z) < 0.5 ? OLIVE : undefined); }
    else if (what === 'water') { const [a, c, shore] = v; SIDES.forEach(([dx, dz], s) => { if (shore & (1 << s)) { const F = sideOf(a + dx, 0, c + dz, s ^ 1); quad(F, [0, -0.4, 0], [1, -0.4, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1], [120, 112, 92], MAT.rubble); box(F, 0, 1, -0.05, 0.03, -0.14, 0.02, TRIM, MAT.trim, 255, 32); } }); }
    else if (what === 'boat') boat(v[0], v[1], v[2], v[3]);
    else if (what === 'pool') pool(v[0], v[1], v[2]);
    else if (what === 'bed') bed(v[0], v[1], v[2], v[3]);
    else if (what === 'court') quad(upright(v[0], 0, v[1]), [0, 0.012, 1], [1, 0.012, 1], [1, 0.012, 0], [0, 0.012, 0], [0, 1, 0], PAVE, MAT.paving);
    else if (what === 'gate') {
      const F = along(v[0], 0, v[1], v[2]), h = GARDEN + 0.14; for (const a of [0.02, 0.98]) { box(F, a - 0.09, a + 0.09, 0, h, -0.2, 0.2, RUB, MAT.rubble, 255, 8); box(F, a - 0.12, a + 0.12, h, h + 0.05, -0.23, 0.23, TRIM, MAT.trim); lathe(at(F, a, h + 0.05, 0), [[0.05, 0], [0.03, 0.03], [0.075, 0.09], [0.075, 0.13], [0.03, 0.18], [0.005, 0.19]], TRIM, MAT.trim, 10); }
      for (const g of [0, 1]) { const a = (g ? -1 : 1) * 1.15, H: Frame = { o: at(F, g ? 0.89 : 0.11, 0.03, 0), r: add(mul(F.r, g ? -Math.cos(a) : Math.cos(a)), mul(F.n, Math.abs(Math.sin(a)))), u: UP, n: cross(F.r, UP) }, W = 0.38, r = 0.006; for (const y2 of [0.04, 0.44]) rod(at(H, 0, y2, 0), at(H, W, y2, 0), r, r, IRON, MAT.iron, 4); for (let k = 0; k <= 8; k++) rod(at(H, (W * k) / 8, 0, 0), at(H, (W * k) / 8, 0.5 + 0.08 * Math.sin((k / 8) * 1.57), 0), r * 0.8, r * 0.7, IRON, MAT.iron, 4); }
    }
    else if (what === 'washing') washing(x, y, z, v[3]);
    else if (what === 'slab') slab(v[0], v[1], v[2], v[3], v.slice(4));
    else throw new Error(`no such part: ${what}`);
  }
}
