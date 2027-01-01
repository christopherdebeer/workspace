// A study: the same plain blocks, made into a place. The reading (buildings, doors, tops) is Blocks' own; this says what each is.
import { World, key, unkey } from '@blocks/world'; import { Reads } from '@blocks/rules'; import { DEMOS } from '@blocks/demos';
import { rng, V, MAT, LAMPS, mesh, at, dir, turned, tipped, quad, tri, box, rod, tint, clump, pot, GREEN, BOUG, GERAN, wall, windowIn, doorIn, balcony, tiles, caps, vert } from './kit.js';
const W = new World(); for (const c of DEMOS.cliff()) W.cells.add(key(...c));
const has = (x, y, z) => W.has(x, y, z), R = new Reads(has), towns = new Map();
for (const k of W.cells) { const t = R.town.at(...unkey(k)); if (t) towns.set(t, t); }
const WASH = [[212, 172, 116], [204, 150, 122], [186, 116, 88], [158, 164, 184], [218, 192, 150], [206, 164, 138]], SHUT = [[74, 104, 76], [88, 120, 96], [62, 92, 74], [104, 134, 124]], DOOR = [[92, 58, 40], [58, 88, 68], [110, 66, 44], [50, 84, 88]];
const RUB = [172, 156, 130], ROCK = [138, 126, 110], UP = [0, 1, 0];
/** a house: [x0, x1) × [z0, z1), from y0, `st` storeys */
const houses = [...towns.values()].map((t) => { const c = [...t.blocks].map(unkey), lo = [0, 1, 2].map((i) => Math.min(...c.map((q) => q[i]))), hi = [0, 1, 2].map((i) => Math.max(...c.map((q) => q[i])) + 1); return { lo, hi, t }; }).sort((a, b) => a.lo[2] - b.lo[2] || a.lo[0] - b.lo[0]);
const used = [];
houses.forEach((h, i) => { // (neighbours never the same)
  const r = rng(h.lo[0] * 131 + h.lo[2] * 977 + 5), near = used.filter((u) => Math.hypot(u.lo[0] - h.lo[0], u.lo[2] - h.lo[2]) < 6).map((u) => u.w); let w; do w = Math.floor(r() * WASH.length); while (near.includes(w)); h.w = w; used.push(h); h.r = r;
});
const facade = (F, w, H, st, R0, style, o) => { // (openings in columns that run up the house; a door where the building has one)
  const cols = Math.max(1, Math.round(w / 0.78)), sh = H / st, holes = [], list = [], xs = []; for (let k = 0; k < cols; k++) xs.push((w * (k + 0.5)) / cols + (R0() - 0.5) * 0.05);
  const noble = o.front && st > 1 ? 1 : -1, dc = o.door ? Math.floor(R0() * cols) : -1;
  for (let s = 0; s < st; s++) for (let k = 0; k < cols; k++) {
    if (!o.front && R0() < 0.34) continue;
    if (s === 0 && o.door && (k === dc || (cols > 2 && k === (dc + 2) % cols))) { const d = { x: xs[k] - 0.13, y: 0.05, w: 0.26, h: 0.74, arch: R0() < 0.7, door: true }; holes.push(d); list.push(d); continue; }
    const tall = s === noble, small = s === 0 || (!o.front && R0() < 0.4), q = tall ? { w: 0.3, h: 0.68, y: s * sh + 0.03, tall } : small ? { w: 0.22, h: 0.34, y: s * sh + 0.34 } : { w: 0.28, h: 0.46, y: s * sh + 0.26 };
    const d = { ...q, x: xs[k] - q.w / 2 }; holes.push(d); list.push(d);
  }
  wall(F, w, H, holes, style.wash, MAT.plaster);
  for (const d of list) d.door ? doorIn(F, d, R0, style) : windowIn(F, d, R0, style);
  if (noble > 0) { if (R0() < 0.72 || cols > 2) balcony(F, xs[0] - 0.24, cols > 2 || R0() < 0.5 ? xs[cols - 1] + 0.24 : xs[0] + 0.26, noble * sh + 0.03, R0); else for (const x of xs) balcony(F, x - 0.2, x + 0.2, noble * sh + 0.03, R0); }
  box(F, 0, w, 0, 0.1, 0, 0.014, [178, 164, 142], MAT.rubble, 20);
  if (st > 2) box(F, 0, w, sh * 1 - 0.05, sh * 1 - 0.02, 0, 0.012, style.wash.map((v) => v * 0.9 + 22), MAT.trim);
};
/** one body of a house: walls round, and a gabled roof with its ridge along x (or z) */
function body(B, x0, x1, z0, z1, y0, H, st, ridgeX, R0, style, o) {
  const w = x1 - x0, d = z1 - z0, F = { front: { o: at(B, x1, y0, z0), r: dir(B, [-1, 0, 0]), u: UP, n: dir(B, [0, 0, -1]) }, back: { o: at(B, x0, y0, z1), r: dir(B, [1, 0, 0]), u: UP, n: dir(B, [0, 0, 1]) }, left: { o: at(B, x1, y0, z1), r: dir(B, [0, 0, -1]), u: UP, n: dir(B, [1, 0, 0]) }, right: { o: at(B, x0, y0, z0), r: dir(B, [0, 0, 1]), u: UP, n: dir(B, [-1, 0, 0]) } };
  facade(F.front, w, H, st, R0, style, { front: true, door: o.door }); facade(F.right, d, H, st, R0, style, {}); facade(F.left, d, H, st, R0, style, {}); wall(F.back, w, H, [], style.wash, MAT.plaster);
  if (o.flat) { // (a roof terrace: a balustrade, pots, and vines over poles)
    const top = { o: at(B, x0, y0 + H, z0), r: B.r, u: UP, n: B.n }; quad(top, [0, 0.01, 0], [w, 0.01, 0], [w, 0.01, d], [0, 0.01, d], [0, 1, 0], [196, 168, 138], MAT.paving);
    box(top, -0.04, w + 0.04, -0.05, 0.02, -0.04, 0.0, TR, MAT.trim); box(top, -0.04, 0, -0.05, 0.02, -0.04, d, TR, MAT.trim);
    const rail = (a, b, c, e) => { box(top, a, b, 0.26, 0.3, c, e, TR, MAT.trim); box(top, a, b, 0.0, 0.05, c, e, TR, MAT.trim); }; rail(-0.02, w, -0.02, 0.05); rail(-0.02, 0.05, 0, d);
    for (let q = 0.03; q < w; q += 0.075) rod(at(top, q, 0.04, 0.015), at(top, q, 0.27, 0.015), 0.02, 0.014, TR, MAT.trim, 6); for (let q = 0.03; q < d; q += 0.075) rod(at(top, 0.015, 0.04, q), at(top, 0.015, 0.27, q), 0.02, 0.014, TR, MAT.trim, 6);
    for (const [a, c] of [[0.015, 0.015], [w - 0.02, 0.015], [0.015, d - 0.02]]) box(top, a - 0.045, a + 0.045, 0, 0.36, c - 0.045, c + 0.045, style.wash, MAT.plaster);
    for (let q = 0; q < 5; q++) pot(at(top, 0.14 + R0() * (w - 0.3), 0.01, 0.13 + R0() * 0.1), 0.09 + R0() * 0.04, R0, R0() < 0.4 ? GERAN : GREEN);
    for (const a of [0.12, w - 0.06]) for (const c of [d * 0.42, d - 0.08]) rod(at(top, a, 0, c), at(top, a, 0.68, c), 0.014, 0.012, [120, 88, 60], MAT.paint, 5);
    for (let c = d * 0.38; c < d; c += 0.09) rod(at(top, 0.04, 0.69, c), at(top, w, 0.69, c), 0.009, 0.009, [120, 88, 60], MAT.paint, 5);
    for (let k = 0; k < 16; k++) clump(at(top, 0.05 + R0() * (w - 0.05), 0.71 + R0() * 0.03, d * 0.38 + R0() * d * 0.6), 0.13, 90, 0.026, GREEN, R0, 0.4);
    return;
  }
  const over = 0.09, verge = 0.06, pitch = Math.tan((17 + R0() * 5) * Math.PI / 180), hue = [[186, 116, 82], [176, 106, 74], [192, 126, 90]][Math.floor(R0() * 3)], top = y0 + H;
  const across = ridgeX ? d : w, along = ridgeX ? w : d, rise = (across / 2) * pitch, slope = Math.hypot(across / 2 + over, (across / 2 + over) * pitch), up = V.norm([0, 1, 0]);
  for (const s of [1, -1]) { // (each slope: u up it, n out of it)
    const out = ridgeX ? dir(B, [0, 0, s]) : dir(B, [s, 0, 0]), al = V.cross(UP, out), c = 1 / Math.hypot(1, pitch), u = V.add(V.mul(out, -c), V.mul(up, c * pitch)), n = V.add(V.mul(out, c * pitch), V.mul(up, c)), mid = ridgeX ? at(B, (x0 + x1) / 2, top + rise + 0.03, (z0 + z1) / 2) : at(B, (x0 + x1) / 2, top + rise + 0.03, (z0 + z1) / 2);
    const G = { o: V.add(mid, V.mul(al, -(along / 2 + verge))), r: al, u, n }; tiles(G, along + verge * 2, slope, R0, hue);
    for (const e of [0.01, along + verge * 2 - 0.01]) caps(at(G, e, -slope, 0.018), at(G, e, 0, 0.018), R0, 0.03);
    // (the gutter and its pipe, and a moulding under the eave)
    const g = (q, v, w2) => at(G, q, -slope - v, w2), C = [122, 92, 72]; rod(g(0, 0.012, -0.02), g(along + verge * 2, 0.012, -0.02), 0.02, 0.02, C, MAT.iron, 7);
    const wallF = s === 1 ? (ridgeX ? F.back : F.left) : (ridgeX ? F.front : F.right); box(wallF, -0.02, along + 0.02, H - 0.07, H + 0.0, 0, 0.035, TR, MAT.trim); box(wallF, -0.01, along + 0.01, H - 0.1, H - 0.07, 0, 0.018, TR, MAT.trim);
    rod(at(wallF, 0.06, 0.05, 0.022), at(wallF, 0.06, H - 0.04, 0.022), 0.013, 0.013, C, MAT.iron, 6); rod(at(wallF, 0.06, H - 0.04, 0.022), at(wallF, 0.06, H + 0.0, 0.09), 0.013, 0.013, C, MAT.iron, 6);
    const ge = ridgeX ? (s === 1 ? F.left : F.right) : (s === 1 ? F.back : F.front); tri(ge, [0, H, 0], [across, H, 0], [across / 2, H + rise, 0], [0, 0, 1], style.wash, MAT.plaster, 255);
    if (s === 1) { const a = V.add(V.add(mid, [0, 0.02, 0]), V.mul(al, -(along / 2 + verge))), b = V.add(V.add(mid, [0, 0.02, 0]), V.mul(al, along / 2 + verge)); caps(a, b, R0, 0.042); }
  }
  if (o.chimney) { const q = [x0 + w * (0.25 + R0() * 0.5), 0, z0 + d * (0.3 + R0() * 0.3)], C = { o: at(B, q[0], top, q[2]), r: B.r, u: UP, n: B.n }, h = rise + 0.26; box(C, -0.06, 0.06, 0, h, -0.06, 0.06, style.wash.map((v) => v * 0.95), MAT.plaster); box(C, -0.08, 0.08, h, h + 0.025, -0.08, 0.08, TR, MAT.trim); for (const a of [-0.05, 0.05]) for (const c of [-0.05, 0.05]) box(C, a - 0.014, a + 0.014, h + 0.025, h + 0.1, c - 0.014, c + 0.014, TR, MAT.trim); for (const s of [-1, 1]) { const G = { o: at(C, 0, h + 0.17, 0), r: [0, 0, s], u: V.norm([-s, 0.55, 0]), n: V.norm([s * 0.55, 1, 0]) }; box(G, -0.1, 0.1, -0.125, 0, 0, 0.016, hue, MAT.tile); } }
}
const TR = [226, 212, 186];
/** a climber up a wall: from its foot, over the openings, flowers thick at the top */
function climber(F, u0, h, R0, cols) { const tips = []; const go = (u, v, a, left, r) => { for (let k = 0; k < left; k++) { a += (R0() - 0.5) * 0.7; a = Math.max(-1.2, Math.min(1.2, a)); const nu = u + Math.sin(a) * 0.07, nv = v + Math.cos(a) * 0.07; rod(at(F, u, v, 0.02), at(F, nu, nv, 0.02), r, r * 0.9, [96, 74, 54], MAT.paint, 5); u = nu; v = nv; r *= 0.94; if (v > h * 0.3) tips.push([u, v]); if (R0() < 0.24 && left - k > 4) go(u, v, a + (R0() < 0.5 ? -1 : 1) * (0.5 + R0() * 0.6), Math.floor((left - k) * 0.7), r * 0.8); } }; go(u0, 0, 0, Math.round(h / 0.065), 0.016); for (const [u, v] of tips) if (R0() < 0.8) clump(at(F, u + (R0() - 0.5) * 0.08, v, 0.045 + R0() * 0.03), 0.055 + 0.05 * R0(), 60, 0.0165, R0() < 0.24 ? GREEN : cols, R0); }
houses.forEach((h, i) => {
  const R0 = h.r, [x0, y0, z0] = h.lo, [x1, y1, z1] = h.hi, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, a = (R0() - 0.5) * 0.11, w = (x1 - x0) * (0.9 + R0() * 0.14), d = (z1 - z0) * (0.82 + R0() * 0.12), st = y1 - y0, sh = 0.84 + R0() * 0.1, H = st * sh;
  const B = { o: [cx + (R0() - 0.5) * 0.14, 0, cz + (R0() - 0.5) * 0.16], r: [Math.cos(a), 0, Math.sin(a)], u: UP, n: [-Math.sin(a), 0, Math.cos(a)] }, style = { wash: WASH[h.w], shutter: SHUT[Math.floor(R0() * 4)], door: DOOR[Math.floor(R0() * 4)], lit: 0.17, shut: 0.16 };
  h.B = B; h.w2 = w / 2; h.d2 = d / 2; h.H = H;
  // (a broad tall one: a taller part, and a lower with a terrace on its roof; else one body, its gable to the front or the side)
  if (x1 - x0 > 2 && st > 3) { const q = -w / 2 + w * 0.37; body(B, q, w / 2, -d / 2, d / 2, y0, H, st, true, R0, style, { door: true, chimney: true }); body(B, -w / 2, q, -d / 2 - 0.03, d / 2 - 0.1, y0, sh * (st - 1), st - 1, true, R0, style, { door: true, flat: true }); }
  else if (x1 - x0 > 2) { const q = w / 2 - w * 0.36; body(B, -w / 2, q, -d / 2, d / 2, y0, H, st, true, R0, style, { door: true, chimney: true }); body(B, q, w / 2, -d / 2 + 0.12, d / 2, y0, sh * (st - 1) + 0.12, st - 1, true, R0, style, { door: R0() < 0.5 }); }
  else body(B, -w / 2, w / 2, -d / 2, d / 2, y0, H, st, R0() < 0.72, R0, style, { door: true, chimney: R0() < 0.7 });
  const front = { o: at(B, w / 2, y0, -d / 2), r: dir(B, [-1, 0, 0]), u: UP, n: dir(B, [0, 0, -1]) };
  if (i % 2 === 0 || R0() < 0.3) climber(front, R0() < 0.5 ? 0.08 : w - 0.1, Math.min(H * 0.8, 1.3 + R0() * 0.8), R0, R0() < 0.85 ? BOUG : GREEN);
  for (let q = 0.1; q < w; q += 0.12 + R0() * 0.3) if (R0() < 0.6) pot(at(front, q, 0, 0.1 + R0() * 0.05), 0.09 + R0() * 0.06, R0, R0() < 0.35 ? GERAN : GREEN);
});
// ─── the washing between houses on one terrace ───
for (const a of houses) for (const b of houses) if (a.lo[1] === b.lo[1] && a.lo[2] === b.lo[2] && b.lo[0] - a.hi[0] === 1) { const R0 = rng(a.lo[0] * 7 + 1), y = a.lo[1] + 1.25 + R0() * 0.5, p = at(a.B, a.w2, y, -0.35), q = at(b.B, -b.w2, y + 0.05, -0.35), pt = (t) => V.add(V.add(p, V.mul(V.sub(q, p), t)), [0, -0.28 * t * (1 - t), 0]); for (let k = 0; k < 12; k++) rod(pt(k / 12), pt((k + 1) / 12), 0.003, 0.003, [90, 84, 76], MAT.iron, 4); let t = 0.08; while (t < 0.86) { const w = 0.1 + R0() * 0.09, L = Math.hypot(...V.sub(q, p)), h = 0.12 + R0() * 0.14, c = [[238, 232, 220], [232, 226, 214], [188, 206, 222], [222, 178, 150], [240, 236, 226]][Math.floor(R0() * 5)], n = 5; for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const g = (i, j) => V.add(pt(t + (w / L) * (i / n)), [0, -h * (j / 4), Math.sin(i * 1.7 + t * 20) * 0.012 * (j / 2)]), N = V.norm([Math.cos(i * 1.7 + t * 20) * 0.3, 0, -1]); const v = [g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)]; for (const z of [0, 1, 2, 0, 2, 3]) vert(v[z], N, c, MAT.cloth); } t += w / L + 0.03 + R0() * 0.05; } }
// ─── the rock: a skin over the terraces, flat on top, worn and cracked down its sides ───
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, sm = (t) => t * t * (3 - 2 * t);
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = sm(x - i), b = sm(y - j), c = sm(z - k), L = (p, q, t) => p + (q - p) * t; return L(L(L(h3(i, j, k), h3(i + 1, j, k), a), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b), L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b), c); };
const SLABS = [[0, 14, 9, 13, 3], [0, 14, 13, 17, 5], [3, 14, 17, 21, 7], [10, 14, 9, 17, 7]];
// (fractured: upright blocks of no set size, each standing out or back a little, a crack between)
const cells = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = 9, b = 9, id = 0; for (let p = i - 1; p <= i + 1; p++) for (let q = j - 1; q <= j + 1; q++) for (let r = k - 1; r <= k + 1; r++) { const u = p + h3(p, q, r) - x, v = q + h3(p + 57, q, r) - y, w = r + h3(p, q + 57, r) - z, d = u * u + v * v + w * w; if (d < a) { b = a; a = d; id = h3(p, q, r + 91); } else if (d < b) b = d; } return [Math.sqrt(b) - Math.sqrt(a), id]; };
const rockAt = (x, y, z) => { let d = 9, w = null;
  for (const [x0, x1, z0, z1, top] of SLABS) { const q = Math.max(x0 - x, x - x1, z0 - z, z - z1); let s = q; if (Math.abs(q) < 0.9 && y < top + 0.3) { if (!w) { const t = (noise(x * 0.8, y * 0.6, z * 0.8) - 0.5), A = cells(x * 1.15 + t, y * 0.62 + t * 0.5, z * 1.15), C = cells(x * 2.9, y * 1.7 + t, z * 2.9); w = t * 0.5 + (A[1] - 0.5) * 0.34 + Math.max(0, 0.16 - A[0]) * 1.5 + (C[1] - 0.5) * 0.12 + Math.max(0, 0.14 - C[0]) * 0.5; } const foot = Math.max(0, 1 - y / 2.2) * 0.35, lip = Math.max(0, Math.min(1, (top - y) * 2.2)); s = q + (0.12 + w - foot) * lip + 0.03; } d = Math.min(d, Math.max(s, y - top + 0.004)); } return d; };
{ // (surface nets)
  const S = 10, X0 = -1, Y0 = -0.5, Z0 = 8, nx = 16 * S, ny = 8 * S, nz = 14 * S, D = new Float32Array((nx + 1) * (ny + 1) * (nz + 1)), I = (i, j, k) => (i * (ny + 1) + j) * (nz + 1) + k, id = new Int32Array(D.length).fill(-1), pts = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (let k = 0; k <= nz; k++) D[I(i, j, k)] = rockAt(X0 + i / S, Y0 + j / S, Z0 + k / S);
  const E = []; for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) E.push([a, b]);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const c = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => D[I(i + (q >> 2), j + ((q >> 1) & 1), k + (q & 1))]); let s = 0; for (const v of c) if (v < 0) s++; if (!s || s === 8) continue; let m = 0, p = [0, 0, 0]; for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); for (let g = 0; g < 3; g++) { const sh = 2 - g, A = (a >> sh) & 1, B = (b >> sh) & 1; p[g] += A + (B - A) * t; } m++; } id[I(i, j, k)] = pts.length; pts.push([X0 + (i + p[0] / m) / S, Y0 + (j + p[1] / m) / S, Z0 + (k + p[2] / m) / S]); }
  const N = pts.map((p) => { const e = 0.05; return V.norm([rockAt(p[0] + e, p[1], p[2]) - rockAt(p[0] - e, p[1], p[2]), rockAt(p[0], p[1] + e, p[2]) - rockAt(p[0], p[1] - e, p[2]), rockAt(p[0], p[1], p[2] + e) - rockAt(p[0], p[1], p[2] - e)]); });
  const face = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; for (const q of [a, b, c, a, c, d]) { const flat = N[q][1] > 0.93; vert(pts[q], N[q], flat ? [168, 150, 124] : ROCK, flat ? MAT.paving : MAT.rock); } };
  for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) for (let k = 1; k < nz; k++) { const s = D[I(i, j, k)] < 0; if (s !== D[I(i + 1, j, k)] < 0) face(id[I(i, j, k)], id[I(i, j - 1, k)], id[I(i, j - 1, k - 1)], id[I(i, j, k - 1)]); if (s !== D[I(i, j + 1, k)] < 0) face(id[I(i, j, k)], id[I(i - 1, j, k)], id[I(i - 1, j, k - 1)], id[I(i, j, k - 1)]); if (s !== D[I(i, j, k + 1)] < 0) face(id[I(i, j, k)], id[I(i - 1, j, k)], id[I(i - 1, j - 1, k)], id[I(i, j - 1, k)]); }
  // (what grows in its cracks and on its ledges)
  const R0 = rng(77); pts.forEach((p, q) => { if (N[q][1] > 0.25 && N[q][1] < 0.9 && R0() < 0.05 && p[1] > 0.6) clump(V.add(p, V.mul(N[q], 0.05)), 0.07 + R0() * 0.12, 70, 0.022, [[108, 116, 66], [88, 102, 54], [134, 128, 80], [72, 90, 46]], R0, 0.7); });
}
// ─── walls along the terraces' edges, and steps from one to the next ───
const WO = (x, y, z, ax) => ax === 'x' ? { o: [x, y, z], r: [1, 0, 0], u: UP, n: [0, 0, 1] } : { o: [x, y, z], r: [0, 0, 1], u: UP, n: [-1, 0, 0] };
{ const R0 = rng(4), edge = (F, len, gaps = []) => { let q = 0; while (q < len) { const s = Math.min(len - q, 0.35 + R0() * 0.3), m = q + s / 2; if (!gaps.some(([a, b]) => m > a && m < b)) { const h = 0.24 + R0() * 0.03; box(F, q, q + s, -0.85 - R0() * 0.25, h, -0.06 - R0() * 0.015, 0.1, RUB, MAT.rubble); box(F, q, q + s, h, h + 0.03, -0.075, 0.115, TR, MAT.trim); if (R0() < 0.3) pot(at(F, m, h + 0.03, 0.02), 0.08 + R0() * 0.04, R0, R0() < 0.5 ? GERAN : GREEN); if (R0() < 0.25) for (let k = 0; k < 5; k++) clump(at(F, m + (R0() - 0.5) * 0.3, h - 0.1 - k * 0.09, -0.1), 0.1, 90, 0.02, R0() < 0.25 ? BOUG : GREEN, R0); } q += s; } };
  edge(WO(0, 3, 9.1, 'x'), 10, [[2.2, 3.1]]); edge(WO(10, 7, 9.1, 'x'), 4); edge(WO(0.1, 3, 9.1, 'z'), 4); edge(WO(0, 5, 13.08, 'x'), 10, [[2.1, 2.95]]); edge(WO(3, 7, 17.08, 'x'), 11, [[4.1, 4.95]]); edge(WO(0.1, 5, 13.1, 'z'), 3.9); edge(WO(10.1, 7, 9.1, 'z'), 4);
  const flight = (x0, x1, z0, y0, rise, run) => { const m = Math.round(rise / 0.066 / 1.15); for (let k = 0; k < m; k++) box({ o: [x0, y0, z0], r: [1, 0, 0], u: UP, n: [0, 0, 1] }, 0, x1 - x0, 0, (rise * (k + 1)) / m, (run * k) / m, (run * (k + 1)) / m + 0.02, tint([196, 182, 156], 0.06, R0), MAT.trim); for (const s of [x0 - 0.1, x1]) for (let k = 0; k < 8; k++) box({ o: [s, y0, z0], r: [1, 0, 0], u: UP, n: [0, 0, 1] }, 0, 0.1, 0, (rise * (k + 1)) / 8 + 0.16, (run * k) / 8, (run * (k + 1)) / 8, RUB, MAT.rubble); };
  flight(2.15, 2.9, 11.0, 3, 2, 2.15); flight(4.1, 4.9, 14.95, 5, 2, 2.15);
  // (from the quay up to the first, along its face)
  const m = 26; for (let k = 0; k < m; k++) box({ o: [-0.2, 1, 8.25], r: [1, 0, 0], u: UP, n: [0, 0, 1] }, (2.9 * k) / m, (2.9 * (k + 1)) / m + 0.01, 0, (2 * (k + 1)) / m, 0, 0.95, [176, 162, 138], MAT.trim); for (let k = 0; k < 9; k++) box({ o: [-0.2, 1, 8.15], r: [1, 0, 0], u: UP, n: [0, 0, 1] }, (2.9 * k) / 9, (2.9 * (k + 1)) / 9, 0, (2 * (k + 1)) / 9 + 0.2, 0, 0.1, RUB, MAT.rubble); }
// ─── the quay and the water ───
{ const F = { o: [0, 0, 0], r: [1, 0, 0], u: UP, n: [0, 0, 1] }; box(F, -0.2, 14.2, -0.3, 1, 6.9, 9.6, RUB, MAT.rubble); quad(F, [-0.2, 1.004, 6.9], [14.2, 1.004, 6.9], [14.2, 1.004, 9.6], [-0.2, 1.004, 9.6], [0, 1, 0], [168, 150, 124], MAT.paving); box(F, -0.25, 14.25, 0.94, 1.02, 6.82, 7.0, TR, MAT.trim); quad(F, [-40, 0.45, -40], [60, 0.45, -40], [60, 0.45, 6.95], [-40, 0.45, 6.95], [0, 1, 0], [60, 120, 120], MAT.water); }
// ─── a café on the first terrace, and trees at the back ───
{ const R0 = rng(9), para = (x, y, z) => { rod([x, y, z], [x, y + 0.82, z], 0.012, 0.01, [150, 120, 88], MAT.paint, 6); const K = 8; for (let k = 0; k < K; k++) { const p = (q, r, h) => [x + Math.cos((q / K) * 6.283) * r, y + h, z + Math.sin((q / K) * 6.283) * r], a = p(k, 0.46, 0.66), b = p(k + 1, 0.46, 0.66), c = [x, y + 0.84, z], N = V.norm([Math.cos(((k + 0.5) / K) * 6.283) * 0.4, 1, Math.sin(((k + 0.5) / K) * 6.283) * 0.4]); for (const q of [a, b, c]) vert(q, N, [240, 230, 208], MAT.cloth); const d = V.add(a, [0, -0.05, 0]), e = V.add(b, [0, -0.05, 0]); for (const q of [a, b, e, a, e, d]) vert(q, [N[0], 0, N[2]], [236, 226, 204], MAT.cloth); } }, table = (x, y, z) => { rod([x, y, z], [x, y + 0.25, z], 0.01, 0.01, [60, 56, 52], MAT.iron, 5); rod([x, y + 0.25, z], [x, y + 0.262, z], 0.14, 0.14, [236, 228, 210], MAT.paint, 14); clump([x, y + 0.262, z], 0.139, 0, 0.01, GREEN, R0); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, b = ((k + 1) / 14) * 6.283; for (const q of [[x, y + 0.262, z], [x + Math.cos(a) * 0.14, y + 0.262, z + Math.sin(a) * 0.14], [x + Math.cos(b) * 0.14, y + 0.262, z + Math.sin(b) * 0.14]]) vert(q, [0, 1, 0], [236, 228, 210], MAT.paint); } const s0 = R0() * 6; for (let k = 0; k < 3; k++) { const t = s0 + k * 2.1, F = { o: [x + Math.cos(t) * 0.24, y, z + Math.sin(t) * 0.24], r: [-Math.sin(t), 0, Math.cos(t)], u: UP, n: [Math.cos(t), 0, Math.sin(t)] }, c = [92, 122, 98]; box(F, -0.055, 0.055, 0.14, 0.152, -0.05, 0.05, c, MAT.paint); for (const a of [-0.05, 0.045]) for (const b of [-0.05, 0.045]) box(F, a, a + 0.006, 0, b > 0 ? 0.3 : 0.14, b, b + 0.006, c, MAT.paint); for (const v of [0.2, 0.24, 0.28]) box(F, -0.05, 0.05, v, v + 0.02, 0.045, 0.051, c, MAT.paint); } };
  para(4.3, 3, 9.95); table(4.3, 3, 9.95); table(5.15, 3, 9.7); table(3.55, 3, 9.75); para(8.3, 3, 10.0); table(8.3, 3, 10.0);
  const tree = (x, y, z, h, seed) => { const R0 = rng(seed), go = (p, d, len, r, lev) => { let q = p; for (let k = 0; k < 4; k++) { d = V.norm(V.add(d, [(R0() - 0.5) * 0.45, lev ? 0.12 : 0.2, (R0() - 0.5) * 0.45])); const e = V.add(q, V.mul(d, len / 4)); rod(q, e, r, r * 0.88, [112, 90, 70], MAT.rock, 7); q = e; r *= 0.88; } if (lev >= 3) { for (let k = 0; k < 4; k++) clump(V.add(q, [(R0() - 0.5) * 0.3, (R0() - 0.3) * 0.3, (R0() - 0.5) * 0.3]), 0.24, 300, 0.024, [[66, 86, 44], [82, 102, 52], [54, 74, 40], [98, 114, 60]], R0, 0.85); return; } const m = lev ? 3 : 4, a0 = R0() * 6.28; for (let k = 0; k < m; k++) { const a = a0 + (k / m) * 6.28 + (R0() - 0.5) * 0.7, s = 0.75 + R0() * 0.35; go(q, V.norm([Math.cos(a) * s, 0.75, Math.sin(a) * s]), len * (0.62 + R0() * 0.16), r * 0.68, lev + 1); } }; go([x, y, z], [0.1, 1, 0], h * 0.34, 0.085, 0); };
  tree(3.45, 7, 19.9, 2.6, 11); tree(6.95, 7, 20.3, 3.0, 23); tree(11.5, 7, 20.3, 2.8, 5); tree(0.55, 5, 15.9, 2.2, 31); tree(13.4, 7, 10.2, 2.3, 8); tree(9.7, 5, 16.3, 2.0, 41); }
// ─── and the blocks themselves, as they were set ───
const n0 = mesh().n; for (const k of W.cells) { const [x, y, z] = unkey(k), F = { o: [x, y, z], r: [1, 0, 0], u: UP, n: [0, 0, 1] }, g = 0.012, open = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => !has(x + a, y + b, z + c)); if (open) box(F, g, 1 - g, g, 1 - g, g, 1 - g, [206, 196, 178], MAT.trim); }
export const M = mesh(), PLAIN = [n0, M.n - n0], BLOCKS = W.cells.size;
export { LAMPS };
