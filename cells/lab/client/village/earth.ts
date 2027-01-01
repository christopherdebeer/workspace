/**
 * What nobody built: rock, and the ground that lies on it, and the lanes worn across it.
 *
 * Rock isn't made side by side from its blocks. The whole mass of it is taken together, as a solid that's full within and
 * empty without, with a soft step between: that rounds its edges and fills its corners. Then it's worn: it spreads
 * toward its foot, swells and sinks, and comes to the surface here and there through the turf on top. Where it meets what
 * was built, it keeps to it: it stands out a little under a wall, lies level by a house, and leaves a lane its room. Last, every
 * point of its surface is set in or out by the blocks it's cracked into. A `CH`-sided cube of it is one piece (`drawRock`),
 * worked out from the blocks a cell about it, so pieces always meet.
 */
import { add, mul, norm, cross, sub, rng, hash, chance, clump, vert, four, tint, MAT, type V3, type Col, type Rand } from './kit';

/** what's in each cell of a piece and one about it, a digit each, by x, then y, then z: 0 air, 1 rock, 2 other stone, 3 a house, 4
 * somewhere to walk or a flight, 5 a paved floor, 6 water, 7 over the head of anyone on a lane; and for each cell of it how high its rock goes on up from there */
export type Rock = { x: number; y: number; z: number; what: string; crest: number[] };
export const SIDE = 4;
const IN = SIDE + 2, FINE = 10, SPAN = 0.6, G = SIDE * FINE + 5;

const ROCK: Col = [162, 151, 136];
const sm = (t: number) => t * t * (3 - 2 * t), step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return sm(t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
const h3 = (i: number, j: number, k: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = sm(x - i), b = sm(y - j), c = sm(z - k), L = (p: number, q: number, t: number) => p + (q - p) * t; return L(L(L(h3(i, j, k), h3(i + 1, j, k), a), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b), L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b), c); };
/** upright blocks of no set size: how near a crack between them, and how far this one stands out here (each has a flat
 * face, set at a slant of its own) */
function blocks(x: number, y: number, z: number): [number, number] {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = 9, b = 9, P = i, Q = j, R = k, U = 0, V = 0, W = 0;
  for (let p = i - 1; p <= i + 1; p++) for (let r = k - 1; r <= k + 1; r++) {
    // (none of this column can be nearer than that)
    const ex = p < i ? x - i : p > i ? i + 1 - x : 0, ez = r < k ? z - k : r > k ? k + 1 - z : 0; if (Math.max(ex, ez) > b) continue;
    for (let q = j - 1; q <= j + 1; q++) { const v = q + h3(p + 57, q, r) - y; if (Math.abs(v) * 0.5 > b) continue; const u = p + h3(p, q, r) - x, w = r + h3(p, q + 57, r) - z, d = Math.max(Math.abs(u), Math.abs(w)) + Math.abs(v) * 0.5; if (d < a) { b = a; a = d; P = p; Q = q; R = r; U = u; V = v; W = w; } else if (d < b) b = d; }
  }
  return [b - a, h3(P, Q, R + 91) + (U * (h3(P, Q + 7, R) - 0.5) + V * (h3(P + 7, Q, R) - 0.65) + W * (h3(P, Q, R + 7) - 0.5)) * 1.5];
}

/** how much of each cell lies within SPAN of each line of points, each way */
const SHARE = (() => { const o = new Float32Array(G * IN); for (let i = 0; i < G; i++) { const p = (i - 2) / FINE + 1; for (let c = 0; c < IN; c++) o[i * IN + c] = Math.max(0, Math.min(p + SPAN, c + 1) - Math.max(p - SPAN, c)) / (2 * SPAN); } return o; })();
const T1 = new Float32Array(G * IN * IN), T2 = new Float32Array(G * G * IN);
/** something said of each cell, as it is round each point */
function spread(src: Float32Array, out: Float32Array) {
  T1.fill(0); T2.fill(0); out.fill(0);
  for (let x = 0; x < IN; x++) for (let y = 0; y < IN; y++) for (let z = 0; z < IN; z++) { const v = src[(x * IN + y) * IN + z]; if (v) for (let i = 0; i < G; i++) { const w = SHARE[i * IN + x]; if (w) T1[(i * IN + y) * IN + z] += v * w; } }
  for (let i = 0; i < G; i++) for (let y = 0; y < IN; y++) for (let z = 0; z < IN; z++) { const v = T1[(i * IN + y) * IN + z]; if (v) for (let j = 0; j < G; j++) { const w = SHARE[j * IN + y]; if (w) T2[(i * G + j) * IN + z] += v * w; } }
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) for (let z = 0; z < IN; z++) { const v = T2[(i * G + j) * IN + z]; if (v) for (let k = 0; k < G; k++) { const w = SHARE[k * IN + z]; if (w) out[(i * G + j) * G + k] += v * w; } }
}
const field = () => new Float32Array(G * G * G), cells = () => new Float32Array(IN * IN * IN);
const all = field(), rocks = field(), kept = field(), high = field(), full = field(), flat = field(), held = field(), seam = field(), sunk = field(), solid = new Uint8Array(G * G * G), tally = new Uint8Array(G * G), cAll = cells(), cRock = cells(), cKept = cells(), cHigh = cells();

/** how much of what's there isn't rock */
const other = (m: number, rk: number) => (m - rk) / (m || 1);
/** the rock of one piece: its surface, and what grows on it */
export function drawRock(r: Rock) {
  for (let i = 0; i < IN * IN * IN; i++) { const c = r.what.charCodeAt(i) - 48; cAll[i] = c >= 1 && c <= 3 ? 1 : 0; cRock[i] = c === 1 ? 1 : 0; cKept[i] = c === 4 ? 1 : c === 5 ? 0.6 : c === 7 ? 0.45 : 0; cHigh[i] = c === 1 ? r.crest[i] : 0; }
  spread(cAll, all); spread(cRock, rocks); spread(cKept, kept); spread(cHigh, high);
  const at3 = (i: number, j: number, k: number) => (i * G + j) * G + k, place = (i: number, o: number) => o + (i - 2) / FINE;
  // (how far inside it each point is, or outside)
  solid.fill(0); tally.fill(0);
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) {
    const q = at3(i, j, k), m = all[q], rk = rocks[q]; let g = (m - 0.5) * 2 * SPAN;
    if (rk > 0.001 && g > -0.6 && g < 0.42) {
      const x = place(i, r.x), y = place(j, r.y), z = place(k, r.z), d = (a: number, b: number) => all[Math.min(a, G * G * G - 1)] - all[Math.max(b, 0)];
      const gx = i && i < G - 1 ? d(q + G * G, q - G * G) : 0, gy = j && j < G - 1 ? d(q + G, q - G) : 0, gz = k && k < G - 1 ? d(q + 1, q - 1) : 0, len = Math.hypot(gx, gy, gz) || 1, up = step(0.55, 0.9, -gy / len);
      // (what it's the surface of, a little way in from here)
      let own = 48; for (const t of [0.3, 0.6]) { if (own !== 48 && own < 52) break; own = r.what.charCodeAt((Math.floor(x + (gx / len) * t - r.x + 1) * IN + Math.floor(y + (gy / len) * t - r.y + 1)) * IN + Math.floor(z + (gz / len) * t - r.z + 1)); }
      const sink = own === 49 ? step(0.64, 0.82, other(m, rk)) : step(0.48, 0.66, other(m, rk));
      const s = m - rk, by = step(0.03, 0.28, kept[q]), deep = Math.max(0, high[q] / rk - y);
      // (it stands in ribs, broad ones and narrow, with clefts between)
      const big = noise(x * 0.5 + 7, y * 0.24, z * 0.5) - 0.5, rib = 1 - Math.abs(2 * noise(x * 1.05, y * 0.3 + 3, z * 1.05) - 1), mid = noise(x * 1.5, y * 1.1 + 3, z * 1.5) - 0.5;
      // (and is never worn so far in that thin rock would be holed)
      const tall = mix(0.35, 1, step(1, 3.5, high[q] / rk)); let side = Math.max(-0.17, Math.min(0.44, 0.04 + (big * 0.55 + (rib - 0.5) * 0.3) * tall + mid * 0.08 + 0.085 * Math.min(deep, 5))); side = mix(side, 0.02, by);
      if (s > 0.01) side = mix(side, Math.max(side, 0.13), step(0, 0.1, s));
      const top = mix(mid * 0.12 + Math.max(0, big - 0.1) * 0.9, 0, Math.max(by, step(0, 0.2, s)));
      // (and goes in under whatever's built by it)
      g = mix(g + mix(side, top, up), -0.08, sink) - 0.22 * step(0.12, 0.35, kept[q]) * step(0.15, 0.35, other(m, rk)) - 0.4 * step(0.25, 0.42, kept[q]) * (1 - step(0.28, 0.42, rk)); sunk[q] = sink; flat[q] = up; held[q] = by; seam[q] = step(0.01, 0.1, s);
    } else { flat[q] = 0; held[q] = seam[q] = sunk[q] = 1; if (rk <= 0.001) g = -1; }
    full[q] = g; if (g > 0) { solid[q] = 1; tally[i * G + j]++; }
  }
  // (its surface: a point in each small cube it passes through, and a face across each edge it crosses)
  const H = G - 1, id = new Int32Array(H * H * H).fill(-1), P: V3[] = [], up: number[] = [], dark: number[] = [], where: number[] = [];
  for (let i = 0; i < H; i++) for (let j = 0; j < H; j++) { const c = i * G + j, row = tally[c] + tally[c + 1] + tally[c + G] + tally[c + G + 1]; if (row && row < 4 * G) for (let k = 0; k < H; k++) {
    const q = at3(i, j, k), n = solid[q] + solid[q + 1] + solid[q + G] + solid[q + G + 1] + solid[q + G * G] + solid[q + G * G + 1] + solid[q + G * G + G] + solid[q + G * G + G + 1]; if (!n || n === 8) continue;
    const c = [full[q], full[q + 1], full[q + G], full[q + G + 1], full[q + G * G], full[q + G * G + 1], full[q + G * G + G], full[q + G * G + G + 1]];
    let x = 0, y = 0, z = 0, m = 0; for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) { const u = c[a], v = c[a | bit]; if (u > 0 !== v > 0) { const t = u / (u - v); x += (a >> 2 & 1) + (bit === 4 ? t : 0); y += (a >> 1 & 1) + (bit === 2 ? t : 0); z += (a & 1) + (bit === 1 ? t : 0); m++; } }
    const p: V3 = [place(i + x / m, r.x), place(j + y / m, r.y), place(k + z / m, r.z)], n1 = norm([c[0] + c[1] + c[2] + c[3] - c[4] - c[5] - c[6] - c[7], c[0] + c[1] + c[4] + c[5] - c[2] - c[3] - c[6] - c[7], c[0] + c[2] + c[4] + c[6] - c[1] - c[3] - c[5] - c[7]]);
    const t = noise(p[0] * 0.8, p[1] * 0.6, p[2] * 0.8) - 0.5, [e, w] = blocks(p[0] * 1.15 + t, p[1] * 0.62 + t * 0.5, p[2] * 1.15), [f, v] = blocks(p[0] * 2.9, p[1] * 1.7 + t, p[2] * 2.9), lie = flat[q], crack = (Math.max(0, 0.1 - e) * 1.5 + Math.max(0, 0.07 - f) * 0.6) * (1 - lie), set = Math.min(0.17, (w - 0.58) * 0.42 + (v - 0.5) * 0.1) * (1 - 0.9 * lie) * (1 - 0.6 * held[q]), part = other(all[q], rocks[q]), out = (1 - sunk[q]) * Math.max(-0.22, mix(set, Math.max(0, set), seam[q]) - crack * (1 - 0.4 * held[q]) * (1 - 0.6 * seam[q]));
    id[(i * H + j) * H + k] = P.length; P.push(add(p, mul(n1, out))); up.push(lie); dark.push(part > 0.6 ? 0 : Math.round(255 * Math.max(0.05, 1 - crack * 5.5))); where.push(i, j, k);
  } }
  const N: V3[] = P.map(() => [0, 0, 0]), faces: number[] = [], cube = (i: number, j: number, k: number) => id[(i * H + j) * H + k];
  const face = (a: number, b: number, c: number, d: number, flip: boolean, mine: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) [b, d] = [d, b];
    const n = cross(sub(P[c], P[a]), sub(P[d], P[b])); for (const v of [a, b, c, d]) { N[v][0] += n[0]; N[v][1] += n[1]; N[v][2] += n[2]; }
    if (mine) faces.push(a, b, c, d);
  };
  const L = 2, U = SIDE * FINE + 2, foot = r.y ? L : 1, own = (i: number, j: number, k: number) => i >= L && i < U && j >= foot && j < U && k >= L && k < U;
  for (let w = 0; w < where.length; w += 3) {
    const i = where[w], j = where[w + 1], k = where[w + 2]; if (!i || !j || !k) continue; const q = at3(i, j, k), a = full[q] > 0;
    if (a !== full[q + G * G] > 0) face(cube(i, j - 1, k - 1), cube(i, j, k - 1), cube(i, j, k), cube(i, j - 1, k), !a, own(i, j, k));
    if (a !== full[q + G] > 0) face(cube(i - 1, j, k - 1), cube(i - 1, j, k), cube(i, j, k), cube(i, j, k - 1), !a, own(i, j, k));
    if (a !== full[q + 1] > 0) face(cube(i - 1, j - 1, k), cube(i, j - 1, k), cube(i, j, k), cube(i - 1, j, k), !a, own(i, j, k));
  }
  // (what can't be seen isn't drawn: under the ground, or inside what was built)
  const V = new Int32Array(P.length).fill(-1), R = rng(hash(r.x, r.y, r.z, 3)), dim = (v: number) => { if (V[v] < 0) V[v] = vert(P[v], norm(N[v]), ROCK, MAT.rock, dark[v]); return V[v]; };
  const inside = (v: number) => { const q = at3(where[v * 3], where[v * 3 + 1], where[v * 3 + 2]), m = all[q]; return P[v][1] < -0.2 || other(m, rocks[q]) > 0.82; };
  for (let f = 0; f < faces.length; f += 4) { const q = [faces[f], faces[f + 1], faces[f + 2], faces[f + 3]]; if (q.every(inside)) continue; four(dim(q[0]), dim(q[1]), dim(q[2]), dim(q[3])); }
  // (what grows: in its cracks and on its ledges; and on top, tufts, and a shrub here and there)
  for (let v = 0; v < P.length; v++) {
    if (V[v] < 0 || !own(where[v * 3], where[v * 3 + 1], where[v * 3 + 2])) continue; const n = norm(N[v]), q = at3(where[v * 3], where[v * 3 + 1], where[v * 3 + 2]); if (n[1] < 0.35 || kept[q] > 0.12) continue; const p = P[v], luck = R();
    if (up[v] < 0.5) { if (luck < 0.045) clump(add(p, mul(n, 0.04)), 0.07 + R() * 0.09, 40, 0.024, SCRUB, R, 0.7); }
    else if (Math.max(held[q], seam[q]) < 0.6 || n[1] > 0.9) { const wild = noise(p[0] * 0.7 + 31, 1, p[2] * 0.7); if (luck < 0.02 * wild) clump(add(p, [0, 0.03, 0]), 0.05 + R() * 0.04, 22, 0.022, DRY, R, 0.8); else if (luck > 1 - 0.022 * step(0.5, 0.8, wild)) shrub(p, 0.1 + R() * 0.12, R); }
  }
}
const SCRUB: Col[] = [[108, 116, 66], [88, 102, 54], [134, 128, 80], [72, 90, 46]], DRY: Col[] = [[138, 132, 78], [112, 120, 62], [156, 144, 92], [96, 108, 56]], BUSH: Col[][] = [[[74, 92, 48], [92, 108, 58], [60, 80, 42]], [[112, 122, 84], [130, 138, 100], [96, 108, 72]], [[86, 100, 52], [104, 116, 62], [168, 140, 168], [150, 120, 158]]];
/** a low round bush */
export function shrub(p: V3, r: number, R: Rand) { const c = BUSH[Math.floor(R() * BUSH.length)], m = 2 + Math.floor(R() * 3); for (let k = 0; k < m; k++) clump(add(p, [(R() - 0.5) * r * 1.3, r * (0.45 + R() * 0.3), (R() - 0.5) * r * 1.3]), r * (0.6 + R() * 0.3), 60, 0.026, c, R, 0.8); }
/** a loose stone, half sunk: round, with a few flat sides */
export function boulder(p: V3, r: number, R: Rand) {
  const A = 9, B = 6, rows: number[][] = [], cut: Array<[V3, number]> = Array.from({ length: 7 }, () => [norm([R() - 0.5, R() * 0.9 - 0.3, R() - 0.5]), 0.66 + R() * 0.24]), s: V3 = [0.85 + R() * 0.4, 0.6 + R() * 0.3, 0.85 + R() * 0.4], c = tint(ROCK, 0.12, R), P: V3[][] = [];
  for (let b = 0; b <= B; b++) { const t = (b / B) * 2.3, row: V3[] = []; for (let a = 0; a < A; a++) { const q = (a / A) * Math.PI * 2, d: V3 = [Math.sin(t) * Math.cos(q), Math.cos(t), Math.sin(t) * Math.sin(q)]; let l = 1; for (const [n, h] of cut) { const u = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (u > 0.05) l = Math.min(l, h / u); } row.push([p[0] + d[0] * l * r * s[0], p[1] + d[1] * l * r * s[1], p[2] + d[2] * l * r * s[2]]); } P.push(row); }
  for (let b = 0; b <= B; b++) rows.push(P[b].map((q, a) => { const u = P[Math.max(0, b - 1)][a], d = P[Math.min(B, b + 1)][a], e = P[b][(a + 1) % A], w = P[b][(a + A - 1) % A]; return vert(q, b ? norm(cross(sub(d, u), sub(w, e))) : [0, 1, 0], c, MAT.rock); }));
  for (let b = 0; b < B; b++) for (let a = 0; a < A; a++) { const e = (a + 1) % A; four(rows[b][a], rows[b][e], rows[b + 1][e], rows[b + 1][a]); }
}

// ─── the ground, and lanes across it ───
/** how well trodden a place is, from 0 to 1. `codes`: what lanes run through this cell and the eight about it, by x, then z
 * (ways.ts: the sides each leaves by, bits 0..3, and which of those it leaves by the middle of, 5..8) */
export function trodden(codes: number[], x: number, y: number, z: number): (px: number, pz: number) => number {
  const lines: number[] = [];
  for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) {
    const code = codes[a * 3 + c]; if (!code) continue; const X = x + a - 1, Z = z + c - 1, ends: Array<[number, number]> = [];
    // (it crosses from cell to cell a little to one side or the other, the same seen from both)
    for (let s = 0; s < 4; s++) if (code & (1 << s)) { const gx = s === 0 ? X + 1 : X, gz = s === 2 ? Z + 1 : Z, o = code & (32 << s) ? 0.5 : 0.5 + (chance(gx, y, gz, s < 2 ? 1 : 2) - 0.5) * 0.5; ends.push(s < 2 ? [gx, Z + o] : [X + o, gz]); }
    const mx = X + 0.5 + (ends.length > 1 ? (chance(X, y, Z, 3) - 0.5) * 0.3 : 0), mz = Z + 0.5 + (ends.length > 1 ? (chance(X, y, Z, 4) - 0.5) * 0.3 : 0);
    if (ends.length === 2) { const [p, q] = ends; let u = p[0], v = p[1]; for (let k = 1; k <= 6; k++) { const t = k / 6, e = 1 - t, nx = e * e * p[0] + 2 * e * t * mx + t * t * q[0], nz = e * e * p[1] + 2 * e * t * mz + t * t * q[1]; lines.push(u, v, nx, nz); u = nx; v = nz; } }
    else for (const [u, v] of ends) lines.push(mx, mz, u, v);
  }
  return (px, pz) => { let d = 9; for (let i = 0; i < lines.length; i += 4) { const ax = lines[i], az = lines[i + 1], bx = lines[i + 2] - ax, bz = lines[i + 3] - az, t = Math.max(0, Math.min(1, ((px - ax) * bx + (pz - az) * bz) / (bx * bx + bz * bz || 1))); d = Math.min(d, Math.hypot(px - ax - bx * t, pz - az - bz * t)); } return 1 - step(0.2, 0.52, d); };
}
/** a cell of open ground near a lane, at a height */
/** (`by`: bits for its sides with something built on them, which it goes in under a little) */
export function turf(x: number, y: number, z: number, lift: number, by: number, codes: number[]) {
  const on = trodden(codes, x, y, z), K = 8, v: number[] = [], side = (i: number, hi: number, lo: number) => (i === K && by & hi ? 0.07 : !i && by & lo ? -0.07 : 0);
  for (let i = 0; i <= K; i++) for (let k = 0; k <= K; k++) { const px = x + i / K + side(i, 1, 2), pz = z + k / K + side(k, 4, 8); v.push(vert([px, y + lift, pz], [0, 1, 0], [180, 160, 130], MAT.ground, Math.round(255 * (1 - on(px, pz))))); }
  for (let i = 0; i < K; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k; four(v[a + 1], v[a + K + 2], v[a + K + 1], v[a]); }
}
