// A study: the small kit of parts buildings are made of. Everything is laid in frames {o, r, u, n}; 1 = a block's side (3 m).
export const rng = (s) => { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const V = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
export const MAT = { plaster: 0, trim: 1, rubble: 2, rock: 3, tile: 4, paint: 5, glass: 6, lit: 7, leaf: 8, water: 9, paving: 10, iron: 11, cloth: 12, soil: 13 };
let cap = 1 << 16, n = 0, P = new Float32Array(cap * 3), B = new Uint8Array(cap * 8);
const grow = () => { cap *= 2; const p = new Float32Array(cap * 3); p.set(P); P = p; const b = new Uint8Array(cap * 8); b.set(B); B = b; };
const S8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127))) & 255;
export function vert(p, nn, col, mat, e = 255) {
  if (n >= cap) grow();
  P[n * 3] = p[0]; P[n * 3 + 1] = p[1]; P[n * 3 + 2] = p[2];
  const b = n * 8; B[b] = S8(nn[0]); B[b + 1] = S8(nn[1]); B[b + 2] = S8(nn[2]); B[b + 3] = mat; B[b + 4] = col[0]; B[b + 5] = col[1]; B[b + 6] = col[2]; B[b + 7] = e; n++;
}
export const mesh = () => ({ n, P: P.subarray(0, n * 3), B: B.subarray(0, n * 8) });
export const at = (F, a, b, c) => [F.o[0] + F.r[0] * a + F.u[0] * b + F.n[0] * c, F.o[1] + F.r[1] * a + F.u[1] * b + F.n[1] * c, F.o[2] + F.r[2] * a + F.u[2] * b + F.n[2] * c];
export const dir = (F, d) => [F.r[0] * d[0] + F.u[0] * d[1] + F.n[0] * d[2], F.r[1] * d[0] + F.u[1] * d[1] + F.n[1] * d[2], F.r[2] * d[0] + F.u[2] * d[1] + F.n[2] * d[2]];
/** a frame within a frame: its origin, and turned about up by a */
export const turned = (F, o, a = 0) => ({ o: at(F, ...o), r: dir(F, [Math.cos(a), 0, Math.sin(a)]), u: F.u, n: dir(F, [-Math.sin(a), 0, Math.cos(a)]) });
/** tipped about its r by a */
export const tipped = (F, o, a) => ({ o: at(F, ...o), r: F.r, u: dir(F, [0, Math.cos(a), Math.sin(a)]), n: dir(F, [0, -Math.sin(a), Math.cos(a)]) });
export function quad(F, a, b, c, d, nn, col, mat, e) { const N = dir(F, nn), es = Array.isArray(e) ? e : [e, e, e, e], p = [a, b, c, d].map((q) => at(F, ...q)); for (const i of [0, 1, 2, 0, 2, 3]) vert(p[i], N, col, mat, es[i]); }
export function tri(F, a, b, c, nn, col, mat, e) { const N = dir(F, nn); for (const q of [a, b, c]) vert(at(F, ...q), N, col, mat, e); }
export function box(F, x0, x1, y0, y1, z0, z1, col, mat, e = 255) {
  quad(F, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, mat, e); quad(F, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, mat, e);
  quad(F, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, mat, e); quad(F, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, mat, e);
  quad(F, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, mat, e); quad(F, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, mat, e);
}
/** a round bar or a cone from p to q (world), radii r0, r1 */
export function rod(p, q, r0, r1, col, mat, k = 6, e = 255) {
  const d = V.norm(V.sub(q, p)), a = V.norm(V.cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = V.cross(d, a), N = [], A = [], C = [];
  for (let i = 0; i <= k; i++) { const t = (i / k) * Math.PI * 2, m = V.add(V.mul(a, Math.cos(t)), V.mul(b, Math.sin(t))); N.push(m); A.push(V.add(p, V.mul(m, r0))); C.push(V.add(q, V.mul(m, r1))); }
  for (let i = 0; i < k; i++) { const j = i + 1; vert(A[i], N[i], col, mat, e); vert(A[j], N[j], col, mat, e); vert(C[j], N[j], col, mat, e); vert(A[i], N[i], col, mat, e); vert(C[j], N[j], col, mat, e); vert(C[i], N[i], col, mat, e); }
}
export const tint = (c, k, R) => { const d = (R() - 0.5) * 2 * k; return c.map((v) => Math.max(0, Math.min(255, v * (1 + d) + (R() - 0.5) * k * 30))); };
/** leaves about a point: each a small folded rhomb, facing out from it and up */
/** fewer leaves, each larger, on a small screen */
const FEW = typeof innerWidth === 'number' && Math.min(innerWidth, innerHeight) < 600 && typeof document === 'object' && document.getElementById('which') ? 0.55 : 1;
export function clump(c, rad, count, size, cols, R, flat = 1) {
  count = Math.round(count * FEW); size /= Math.sqrt(FEW);
  for (let i = 0; i < count; i++) {
    let d; do d = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]; while (V.dot(d, d) > 1);
    const p = [c[0] + d[0] * rad, c[1] + d[1] * rad * flat, c[2] + d[2] * rad], out = V.norm([d[0] + (R() - 0.5) * 1.3, d[1] + 0.35 + (R() - 0.5) * 1.3, d[2] + (R() - 0.5) * 1.3]);
    const a = V.norm(V.cross(out, [R() - 0.5, R() - 0.5, R() - 0.5])), b = V.cross(out, a), s = size * (0.6 + R() * 0.8), col = tint(cols[Math.floor(R() * cols.length)], 0.18, R);
    // (deeper in is darker)
    const e = Math.round(110 + 145 * Math.min(1, Math.sqrt(V.dot(d, d)))), L = V.norm([d[0] * 0.7 + out[0] * 0.6, d[1] * 0.7 + out[1] * 0.6 + 0.2, d[2] * 0.7 + out[2] * 0.6]);
    const q = [V.add(p, V.mul(a, -s)), V.add(p, V.add(V.mul(b, s * 0.5), V.mul(out, s * 0.12))), V.add(p, V.mul(a, s)), V.add(p, V.add(V.mul(b, -s * 0.5), V.mul(out, s * 0.12)))];
    for (const k of [0, 1, 2, 0, 2, 3]) vert(q[k], L, col, MAT.leaf, e);
  }
}
export function pot(p, s, R, leaves) {
  const c = tint([178, 98, 62], 0.15, R); rod(p, V.add(p, [0, s, 0]), s * 0.36, s * 0.5, c, MAT.tile, 9); rod(V.add(p, [0, s * 0.86, 0]), V.add(p, [0, s * 1.02, 0]), s * 0.56, s * 0.56, c, MAT.tile, 9);
  clump(V.add(p, [0, s * 1.6, 0]), s * (0.8 + R() * 0.5), 110, s * 0.22, leaves, R, 1.1);
}
export const GREEN = [[74, 98, 48], [92, 116, 58], [60, 84, 44], [112, 128, 66]], BOUG = [[168, 42, 96], [184, 58, 112], [146, 34, 86], [196, 84, 124]], GERAN = [[200, 52, 44], [214, 96, 86], [86, 110, 54], [70, 96, 46]];
/** a wall w across and h high with openings {x, y, w, h, arch} cut in it */
export function wall(F, w, h, holes, col, mat, foot = 1) {
  const xs = [...new Set([0, w, ...holes.flatMap((o) => [o.x, o.x + o.w])])].sort((a, b) => a - b), ys = [...new Set([0, h, ...holes.flatMap((o) => [o.y, o.y + o.h])])].sort((a, b) => a - b), ev = (y) => Math.round(255 * Math.min(1, (y + (1 - foot)) / 1));
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    if (holes.some((o) => cx > o.x && cx < o.x + o.w && cy > o.y && cy < o.y + o.h)) continue;
    quad(F, [xs[i], ys[j], 0], [xs[i + 1], ys[j], 0], [xs[i + 1], ys[j + 1], 0], [xs[i], ys[j + 1], 0], [0, 0, 1], col, mat, [ev(ys[j]), ev(ys[j]), ev(ys[j + 1]), ev(ys[j + 1])]);
  }
  const D = 0.055;
  for (const o of holes) {
    const { x, y } = o, X = x + o.w, Y = y + o.h, r = o.w / 2, sp = o.arch ? Y - r : Y, c = col.map((v) => v * 0.97);
    quad(F, [x, y, 0], [x, y, -D], [x, sp, -D], [x, sp, 0], [1, 0, 0], c, mat); quad(F, [X, y, -D], [X, y, 0], [X, sp, 0], [X, sp, -D], [-1, 0, 0], c, mat); quad(F, [x, y, 0], [X, y, 0], [X, y, -D], [x, y, -D], [0, 1, 0], [205, 195, 176], MAT.trim);
    if (!o.arch) { quad(F, [x, Y, -D], [X, Y, -D], [X, Y, 0], [x, Y, 0], [0, -1, 0], c, mat); continue; }
    const K = 10; let px = x, py = sp;
    for (let k = 1; k <= K; k++) {
      const a = Math.PI * (1 - k / K), qx = x + r + Math.cos(a) * r, qy = sp + Math.sin(a) * r;
      quad(F, [px, py, 0], [qx, qy, 0], [qx, Y, 0], [px, Y, 0], [0, 0, 1], col, mat); quad(F, [px, py, -D], [qx, qy, -D], [qx, qy, 0], [px, py, 0], [x + r - (px + qx) / 2, sp - (py + qy) / 2, 0].map((v) => v / r), c, mat); px = qx; py = qy;
    }
  }
}
const around = (F, o, t, z, col) => { // (a raised band round an opening)
  const { x, y } = o, X = x + o.w, Y = y + o.h, r = o.w / 2, sp = o.arch ? Y - r : Y;
  box(F, x - t, x, y, sp, -0.002, z, col, MAT.trim); box(F, X, X + t, y, sp, -0.002, z, col, MAT.trim);
  if (!o.arch) { box(F, x - t, X + t, Y, Y + t, -0.002, z, col, MAT.trim); return; }
  const K = 10; for (let k = 0; k < K; k++) { const p = (q, R) => { const a = Math.PI * (1 - q / K); return [x + r + Math.cos(a) * R, sp + Math.sin(a) * R]; }, a = p(k, r), b = p(k + 1, r), c = p(k + 1, r + t), d = p(k, r + t); quad(F, [...a, z], [...b, z], [...c, z], [...d, z], [0, 0, 1], col, MAT.trim); quad(F, [...d, z], [...c, z], [...c, 0], [...d, 0], [(c[0] + d[0]) / 2 - x - r, (c[1] + d[1]) / 2 - sp, 0].map((v) => v / (r + t)), col, MAT.trim); }
};
/** where light comes out after dark: windows and door lanterns */
export const LAMPS = [];
const TRIM = [226, 212, 186];
export function windowIn(F, o, R, style) {
  const { x, y } = o, X = x + o.w, Y = y + o.h, D = 0.055, mid = x + o.w / 2, t = 0.012, paint = [206, 198, 178], lit = R() < style.lit;
  around(F, o, 0.028, 0.008, TRIM);
  if (!o.tall) { box(F, x - 0.045, X + 0.045, y - 0.026, y, -0.01, 0.034, TRIM, MAT.trim); }
  quad(F, [x, y, -D], [X, y, -D], [X, Y, -D], [x, Y, -D], [0, 0, 1], lit ? [255, 205, 130] : [40, 46, 48], lit ? MAT.lit : MAT.glass, Math.round(R() * 255));
  for (const [a, b] of [[x, x + t], [mid - t / 2, mid + t / 2], [X - t, X]]) box(F, a, b, y, Y, -D, -D + 0.014, paint, MAT.paint);
  if (lit) LAMPS.push([at(F, mid, y + o.h / 2, 0.05), F.n, 1]);
  const rows = o.tall ? 4 : 3; for (let k = 0; k <= rows; k++) { const q = y + ((Y - y - t) * k) / rows; box(F, x, X, q, q + t * (k % rows ? 0.7 : 1), -D, -D + 0.012, paint, MAT.paint); }
  // (the shutters: mostly open against the wall, some ajar, some shut)
  const how = R(), w = o.w / 2, closed = how < style.shut, c = tint(style.shutter, 0.1, R);
  for (const s of [0, 1]) {
    const a = closed ? 0.02 + R() * 0.05 : how < style.shut + 0.25 ? 1.5 + R() * 1.1 : 2.95 + R() * 0.12;
    const H = s ? { o: at(F, X, y, 0.006), r: V.mul(F.r, -1), u: F.u, n: F.n } : { o: at(F, x, y, 0.006), r: F.r, u: F.u, n: F.n }, G = turned(H, [0, 0, 0], a), h = o.h, e = 0.02, q = 0.012;
    box(G, 0, e, 0, h, 0, q, c, MAT.paint); box(G, w - e, w - 0.003, 0, h, 0, q, c, MAT.paint); for (const v of [0, h * 0.42, h - e * 1.3]) box(G, e, w - e, v, v + e * 1.3, 0, q, c, MAT.paint);
    const m = Math.round(h / 0.024); for (let k = 0; k < m; k++) { const v = (h * k) / m; quad(G, [e, v, 0.001], [w - e, v, 0.001], [w - e, v + h / m * 0.95, q - 0.001], [e, v + h / m * 0.95, q - 0.001], [0, -0.45, 0.9], c, MAT.paint); quad(G, [e, v, q - 0.001], [w - e, v, q - 0.001], [w - e, v + h / m * 0.95, 0.001], [e, v + h / m * 0.95, 0.001], [0, 0.45, -0.9], c, MAT.paint); }
  }
  if (!o.tall && R() < 0.22) { box(F, x + 0.01, X - 0.01, y, y + 0.045, 0.02, 0.075, [150, 84, 56], MAT.tile); for (let k = 0; k < 5; k++) clump(at(F, x + 0.03 + (o.w - 0.06) * k / 4, y + 0.075, 0.05), 0.04, 46, 0.014, GERAN, R); }
}
export function doorIn(F, o, R, style) {
  const { x, y } = o, X = x + o.w, Y = y + o.h, D = 0.05, r = o.w / 2, sp = o.arch ? Y - r : Y, c = tint(style.door, 0.12, R), m = 5;
  around(F, o, 0.04, 0.012, TRIM);
  for (let k = 0; k < m; k++) { const a = x + (o.w * k) / m; box(F, a + 0.002, a + o.w / m - 0.002, y, sp, -D - 0.01, -D + 0.006, tint(c, 0.06, R), MAT.paint); }
  for (const v of [0.12, 0.55, 0.9]) box(F, x, X, y + (sp - y) * v, y + (sp - y) * v + 0.022, -D, -D + 0.013, c, MAT.paint);
  if (o.arch) { quad(F, [x, sp, -D], [X, sp, -D], [X, Y, -D], [x, Y, -D], [0, 0, 1], R() < 0.5 ? [255, 205, 130] : [40, 46, 48], R() < 0.5 ? MAT.lit : MAT.glass, 90); box(F, x, X, sp - 0.01, sp + 0.012, -D, -D + 0.016, c, MAT.paint); box(F, x + r - 0.006, x + r + 0.006, sp, Y, -D, -D + 0.014, c, MAT.paint); }
  box(F, x - 0.07, X + 0.07, y - 0.05, y, 0, 0.1, [190, 180, 160], MAT.trim); box(F, x - 0.1, X + 0.1, y - 0.1, y - 0.045, 0, 0.18, [184, 174, 154], MAT.trim);
  // (a lantern)
  const l = [X + 0.11, sp + 0.03, 0.05]; LAMPS.push([at(F, l[0], l[1], 0.1), V.norm(dir(F, [0, -0.75, 1])), 1.5]); rod(at(F, l[0], l[1] + 0.05, 0), at(F, l[0], l[1] + 0.05, 0.05), 0.005, 0.005, [40, 38, 36], MAT.iron, 5); box(F, l[0] - 0.018, l[0] + 0.018, l[1] - 0.02, l[1] + 0.03, 0.035, 0.07, [255, 196, 110], MAT.lit, 250); box(F, l[0] - 0.024, l[0] + 0.024, l[1] + 0.03, l[1] + 0.042, 0.03, 0.076, [40, 38, 36], MAT.iron);
}
export function balcony(F, x0, x1, y, R) {
  const d = 0.24, h = 0.3, iron = [46, 42, 40]; box(F, x0, x1, y - 0.045, y, 0, d, TRIM, MAT.trim); box(F, x0 + 0.015, x1 - 0.015, y - 0.07, y - 0.045, 0, d - 0.02, TRIM, MAT.trim);
  const m = Math.max(2, Math.round((x1 - x0) / 0.5)); for (let k = 0; k <= m; k++) { const q = x0 + 0.04 + ((x1 - x0 - 0.08) * k) / m; box(F, q - 0.02, q + 0.02, y - 0.17, y - 0.07, 0, 0.07, TRIM, MAT.trim); box(F, q - 0.02, q + 0.02, y - 0.12, y - 0.07, 0.07, 0.16, TRIM, MAT.trim); }
  const bar = (a, b, c, e, f, g) => box(F, a, b, c, e, f, g, iron, MAT.iron), s = 0.0045;
  for (const v of [0.03, h]) { bar(x0, x1, y + v - s, y + v + s * 1.6, d - 0.02 - s, d - 0.02 + s); for (const q of [x0 + s, x1 - s]) bar(q - s, q + s, y + v - s, y + v + s * 1.6, 0, d - 0.02); }
  for (let q = x0; q <= x1 + 1e-6; q += (x1 - x0) / Math.round((x1 - x0) / 0.036)) bar(q - s * 0.7, q + s * 0.7, y, y + h, d - 0.02 - s * 0.7, d - 0.02 + s * 0.7);
  for (let k = 1; k < 6; k++) for (const q of [x0 + s, x1 - s]) bar(q - s * 0.7, q + s * 0.7, y, y + h, (d * k) / 6.5 - s * 0.7, (d * k) / 6.5 + s * 0.7);
  for (let q = x0 + 0.06; q < x1 - 0.05; q += 0.09 + R() * 0.16) if (R() < 0.75) pot(at(F, q, y, d - 0.07), 0.06 + R() * 0.03, R, R() < 0.55 ? GERAN : GREEN);
}
/** round clay tiles down a slope: w across, len down it from its ridge; F's u runs up the slope, n out of it */
export function tiles(F, w, len, R, hue) {
  const cw = 0.056, ch = 0.115, m = Math.round(w / cw), rows = Math.ceil(len / ch);
  quad(F, [0, -len, 0], [w, -len, 0], [w, 0, 0], [0, 0, 0], [0, 0, 1], [96, 52, 36], MAT.tile, 90); box(F, 0, w, -len, 0, -0.03, -0.002, [150, 120, 92], MAT.trim);
  for (let i = 0; i < m; i++) for (let j = 0; j < rows; j++) {
    const x = (w * (i + 0.5)) / m + (R() - 0.5) * 0.005, y1 = -j * ch + 0.012, y0 = Math.max(-len - 0.018, -(j + 1) * ch - 0.004), rr = (w / m) * 0.47, k = 4, t = R(), lift = (R() - 0.5) * 0.004;
    const col = tint(t < 0.12 ? [142, 96, 74] : t < 0.3 ? [204, 146, 108] : t < 0.4 ? [156, 82, 56] : hue, 0.12, R); let pa = null;
    for (let q = 0; q <= k; q++) { const a = Math.PI * (q / k), c = -Math.cos(a), s = Math.sin(a), A = [x + c * rr * 1.06, y0, s * rr * 0.9 + 0.012 + lift], B2 = [x + c * rr * 0.9, y1, s * rr * 0.75 + 0.001], N = [c, 0.06, s]; if (pa) { const e = 255, N0 = dir(F, pa[2]), N1 = dir(F, N), v = [at(F, ...pa[0]), at(F, ...A), at(F, ...B2), at(F, ...pa[1])], nn = [N0, N1, N1, N0]; for (const z of [0, 1, 2, 0, 2, 3]) vert(v[z], nn[z], col, MAT.tile, e); } pa = [A, B2, N]; }
    // (the open end of the lowest)
    if (j === rows - 1) for (let q = 0; q < k; q++) { const p = (g) => { const a = Math.PI * (g / k); return [x - Math.cos(a) * rr * 1.06, y0, Math.sin(a) * rr * 0.9 + 0.012]; }; tri(F, [x, y0, 0], p(q), p(q + 1), [0, -1, 0], [70, 40, 30], MAT.tile, 80); }
  }
}
/** caps along a line (a ridge, a verge) */
export function caps(p, q, R, r = 0.036) { const L = Math.hypot(...V.sub(q, p)), m = Math.max(1, Math.round(L / 0.12)); for (let k = 0; k < m; k++) { const a = V.add(p, V.mul(V.sub(q, p), k / m)), b = V.add(p, V.mul(V.sub(q, p), (k + 1.12) / m)); rod(a, b, r * 0.9, r * 1.08, tint([200, 112, 74], 0.14, R), MAT.tile, 8); } }
