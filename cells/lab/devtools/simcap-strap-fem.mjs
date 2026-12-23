// SIMCAP strap study (2026-12-18): how the palm package moves on the hand as the hand changes pose, from a quasi-static
// finite-element model of the palm's soft tissue, the rigid puck on it and the elastic strap that holds it. The
// research question: is the seat plant's wear model (simcap-seat-plant.mjs; the layout benchmark's SIMCAP_WEAR=strap,
// where pose enters only as one grip number along a random direction per session) the right shape?
//
// Model (SI units; hand frame of pose.mjs: x radial → ulnar, y wrist → fingers, z dorsal → palmar):
//   pad     the palmar soft tissue under the strap: x ±34 mm, y 6–62 mm, from the metacarpals' palmar face (z 4 mm) to
//           the skin of hand-render.mjs's palm (cross-section ellipse plus thenar, hypothenar and knuckle pads);
//           hexahedral grid, six tetrahedra each, stable Neo-Hookean (the law and the 3×3 vertex blocks of the mote
//           solvers, client/mote/solver.ts and nedo.ts), E 30 kPa, ν 0.45
//   puck    rigid, 34 mm × 10 mm (hand-render.mjs's package), on the skin at the sensor site; penalty contact with
//           stick–slip friction (μ 0.8) on each skin point under it
//   strap   23 mm webbing round the hand through the puck's top (fixed to it across its width; in-plane shear
//           stiffness 3 000 N/m holds the puck's top corners along y and against yaw): seven cords across its width, each the convex hull of
//           the cross-section (the back of the hand fixed, the palm's skin as solved, the puck's top edge); tension
//           T = T0 + k·(girth − fitted girth), fitted on the open hand; a cord presses each hull point it runs over
//           with T·(sum of its two unit directions) and pulls the puck's top edge the same way (frictionless wrap)
//   pose    what moves the tissue's base (the Dirichlet layer and the distal face) and its rest shape, as the hand moves:
//             metacarpal arch: ring and little metacarpals flex at the carpometacarpal joint, up to 8° and 18° with
//               their fingers' MCP flexion, the little one 5° more with thumb opposition (cupping)
//             thenar: the tissue over the thumb metacarpal goes with it (handPose's thumb CMC → MCP), blended in
//               from x −10 to −34 mm
//             distal face: the skin over the MCP joints turns with each finger's proximal phalanx, 30 % of its angle
//             muscle: thenar thickens up to 15 % with thumb flexion and opposition, hypothenar 12 % with little
//               finger flexion, the central palm 6 % with mean finger flexion (growth of the rest shape along z)
//           Every one of these amplitudes is an assumption from anatomy texts, not a measurement: the study reports
//           how the answer moves with them (SIMCAP_FEM_SCALE=driver:factor,…).
// Solve: Gauss–Seidel vertex block descent on the pad points, a 6×6 Newton step for the puck, alternating to
// convergence (residual < 1e-4 N per point); warm-started along each pose sequence.
//
// Usage:  node devtools/simcap-strap-fem.mjs sweep OUT.json            one-joint sweeps on the nominal hand
//         node devtools/simcap-strap-fem.mjs kinmus POSES.f32 OUT.json [every] [sessions]   KIN-MUS paths (25 Hz)
//         node devtools/simcap-strap-fem.mjs load OUT.json             compliance: forces on the puck's top
import {readFileSync, writeFileSync} from 'node:fs';
import {handPose, synergy} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {PUCK_V21} from '../client/simcap/puck.mjs';

const MODE = process.argv[2] || 'sweep';
const env = (k, d) => (process.env[k] !== undefined ? +process.env[k] : d);
const SCALE = Object.fromEntries((process.env.SIMCAP_FEM_SCALE || '').split(',').filter(Boolean).map((s) => { const [k, v] = s.split(':'); return [k, +v]; }));
const sc = (k) => SCALE[k] ?? 1;
const MAT = {E: env('SIMCAP_FEM_E', 30e3), nu: .45};
const STRAP = {T0: env('SIMCAP_FEM_T0', 3), k: env('SIMCAP_FEM_K', 400), width: .023, cords: 7, shear: env('SIMCAP_FEM_SHEAR', 3000)};
// SIMCAP_FEM_MOUNT=outside (2026-12-23): the puck on the outside of the strap, as the owner wears it: the webbing holds it by
// its base, not over its top; the published case (36 × 12.5 mm) at the built rig's mean site, sensor at the chip's height.
// Default 'under' (the strap over the puck), which is the owner's inverted experiment and what the 18 December note ran.
const MOUNT = process.env.SIMCAP_FEM_MOUNT || 'under', OUTSIDE = MOUNT === 'outside';
if (!OUTSIDE && MOUNT !== 'under') throw Error('SIMCAP_FEM_MOUNT: under | outside');
const PUCK = {r: OUTSIDE ? PUCK_V21.radius : .017, h: OUTSIDE ? PUCK_V21.height : .010, kc: 5000, kt: 2000, mu: .8};
const HOLD = OUTSIDE ? 0 : PUCK.h;   // where on the puck the strap pulls, above its base
const SITE = OUTSIDE ? [0, .045, .0185 + PUCK_V21.chip.z] : [0, .033, .010];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const bump = (x, y, xc, yc, sx, sy) => Math.exp(-(((x - xc) / sx) ** 2 + ((y - yc) / sy) ** 2));

// ---------- geometry: hand-render.mjs's palm ----------
const palmRows = [[-.047, -.003, .0001, .0001], [-.046, -.003, .024, .014], [-.035, -.003, .026, .014], [-.024, -.003, .025, .0125], [-.012, -.002, .029, .013], [.002, -.002, .034, .013], [.018, -.003, .039, .0135], [.034, -.001, .039, .0125], [.046, .001, .037, .0110], [.054, .001, .035, .0100], [.060, -.001, .030, .0082]];
function palmProfile(y) { let j = 0; while (j < palmRows.length - 2 && y > palmRows[j + 1][0]) j++; const a = palmRows[j], b = palmRows[j + 1], u = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]; }
const knuckles = [[-.024, .058], [-.006, .064], [.012, .061], [.028, .052]];
function skinZ(x, y) {
  const [cx, rx, rz] = palmProfile(y), v = Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  let pad = .0070 * bump(x, y, -.021, .014, .017, .026) + .0045 * bump(x, y, .024, .017, .014, .027);
  for (const [kx, ky] of knuckles) pad += .0028 * bump(x, y, kx, ky - .009, .008, .010);
  return rz * v + pad * v;
}
const BONE = .004, X0 = -.034, X1 = .034, Y0 = .006, Y1 = .062, NX = 17, NY = 14, NZ = 4;

function buildPad() {
  const nodes = [], id = (i, j, k) => (k * (NY + 1) + j) * (NX + 1) + i;
  for (let k = 0; k <= NZ; k++) for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const x = X0 + (X1 - X0) * i / NX, y = Y0 + (Y1 - Y0) * j / NY, top = Math.max(skinZ(x, y), BONE + .002);
    nodes.push([x, y, BONE + (top - BONE) * k / NZ]);
  }
  const tets = [], kuhn = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map((b) => id(i + (b & 1), j + ((b >> 1) & 1), k + ((b >> 2) & 1)));
    for (const t of kuhn) { let q = t.map((b) => c[b]); if (det3(sub3(nodes[q[1]], nodes[q[0]]), sub3(nodes[q[2]], nodes[q[0]]), sub3(nodes[q[3]], nodes[q[0]])) < 0) q = [q[0], q[2], q[1], q[3]]; tets.push(q); }
  }
  const n = nodes.length, kind = new Uint8Array(n);   // 0 free, 1 base (Dirichlet), 2 distal face (Dirichlet)
  for (let k = 0; k <= NZ; k++) for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) kind[id(i, j, k)] = k === 0 ? 1 : j === NY ? 2 : 0;
  const top = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) top.push(id(i, j, NZ));
  return {nodes, tets, n, kind, top, id};
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const det3 = (a, b, c) => dot3(a, cross3(b, c)), norm3 = (a) => Math.hypot(...a);
function inv3(m) { // m as rows [[..],[..],[..]]
  const [a, b, c] = m, d = det3(a, b, c), ci = [cross3(b, c), cross3(c, a), cross3(a, b)];   // rows of adj^T
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => ci[j][i] / d));
}
function solve3(H, g) { const inv = inv3(H); return [0, 1, 2].map((i) => inv[i][0] * g[0] + inv[i][1] * g[1] + inv[i][2] * g[2]); }
const rotX = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const apply = (R, v) => [dot3(R[0], v), dot3(R[1], v), dot3(R[2], v)];
const matmul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
function rodrigues(w) { const t = norm3(w); if (t < 1e-12) return [[1, -w[2], w[1]], [w[2], 1, -w[0]], [-w[1], w[0], 1]]; const k = mul3(w, 1 / t), K = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]], K2 = matmul(K, K), s = Math.sin(t), c = 1 - Math.cos(t); return [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? 1 : 0) + s * K[i][j] + c * K2[i][j])); }
function rotBetween(a, b) { a = mul3(a, 1 / norm3(a)); b = mul3(b, 1 / norm3(b)); const v = cross3(a, b), s = norm3(v), c = dot3(a, b); if (s < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; return rodrigues(mul3(v, Math.atan2(s, c) / s)); }

// ---------- pose → the tissue's boundary and rest shape ----------
const RIG = singleSession(320001, {side: 'dorsal'});
const thumbOf = (q) => { const f = handPose(q, {...RIG.rig, mounts: RIG.mounts})[0]; return [f.pts[0], f.pts[1]]; };
const OPENQ = synergy([.05, .05, .05, .05, .05]), [T0a, T0b] = thumbOf(OPENQ);
const rays = [-.024, -.006, .012, .028];
function drivers(q) {
  const mcp = [3, 7, 11, 15].map((o) => clamp(q[o] / 80, 0, 1.2)), opp = clamp(q[1] / 50, 0, 1.2), cmc = clamp((q[0] - 12) / 45, 0, 1.2);
  const flexAll = [3, 7, 11, 15].map((o) => clamp(((q[o] - 4) / 66 + (q[o + 1] - 5) / 76) / 2, 0, 1.2));
  const phi = [0, 0, 8 * mcp[2] * sc('arch'), (18 * mcp[3] + 5 * opp) * sc('arch')].map((d) => d * Math.PI / 180);
  const [a, b] = thumbOf(q), Rt = rotBetween(sub3(T0b, T0a), sub3(b, a));
  return {phi, thumb: {R: Rt, from: T0a, to: a}, mcp: [3, 7, 11, 15].map((o) => q[o] * Math.PI / 180),
    grow: {thenar: .15 * clamp((cmc + opp) / 2, 0, 1.2) * sc('muscle'), hypo: .12 * flexAll[3] * sc('muscle'), central: .06 * flexAll.reduce((s, v) => s + v, 0) / 4 * sc('muscle')}};
}
const rayInterp = (x, vals) => { if (x <= rays[0]) return vals[0]; if (x >= rays[3]) return vals[3]; let j = 0; while (x > rays[j + 1]) j++; const u = (x - rays[j]) / (rays[j + 1] - rays[j]); return vals[j] + (vals[j + 1] - vals[j]) * u; };
function boundary(p, kind, D) {   // where a Dirichlet point goes under pose drivers D
  let [x, y, z] = p;
  const phi = rayInterp(x, D.phi), l = Math.max(0, y - .008);
  let out = [x, y - l * (1 - Math.cos(phi)), z + l * Math.sin(phi)];
  if (kind === 2) {   // the distal face turns with the proximal phalanges, about the MCP axis (y = Y1, z = 0)
    const th = .3 * sc('distal') * rayInterp(x, D.mcp), R = rotX(th), r = apply(R, [0, 0, out[2]]);
    out = [out[0], out[1] + r[1], r[2]];
  }
  const w = sc('thenar') * smooth((-x - .010) / .024) * smooth((.056 - y) / .012);
  if (w > 0) { const moved = add3(apply(D.thumb.R, sub3(out, D.thumb.from)), D.thumb.to); out = add3(out, mul3(sub3(moved, out), w)); }
  return out;
}
const growthAt = (x, y, D) => 1 + D.grow.thenar * bump(x, y, -.021, .016, .014, .022) + D.grow.hypo * bump(x, y, .024, .018, .012, .024) + D.grow.central * bump(x, y, 0, .035, .018, .02);

// ---------- the model ----------
export function makeModel() {
  const pad = buildPad(), {n, nodes, tets} = pad, nt = tets.length;
  const mu = MAT.E / (2 * (1 + MAT.nu)), lambda = MAT.E * MAT.nu / ((1 + MAT.nu) * (1 - 2 * MAT.nu)) + mu, alpha = 1 + mu / lambda;
  const Bm0 = [], V0 = new Float64Array(nt), cen = [];
  tets.forEach((t, e) => { const [a, b, c, d] = t.map((i) => nodes[i]); const Dm = [sub3(b, a), sub3(c, a), sub3(d, a)];   // columns
    const M = [0, 1, 2].map((i) => [Dm[0][i], Dm[1][i], Dm[2][i]]); Bm0.push(inv3(M)); V0[e] = Math.abs(det3(...Dm)) / 6; cen.push(mul3(add3(add3(a, b), add3(c, d)), .25)); });
  const adj = Array.from({length: n}, () => []); tets.forEach((t, e) => t.forEach((i, k) => adj[i].push([e, k])));
  const x = new Float64Array(3 * n); nodes.forEach((p, i) => x.set(p, 3 * i));
  const rest = Float64Array.from(x);
  const topSet = new Set(pad.top);
  // strap cords: rows of top nodes nearest each cord's y
  const cordY = Array.from({length: STRAP.cords}, (_, c) => SITE[1] - STRAP.width / 2 + STRAP.width * (c + .5) / STRAP.cords);
  const cordRow = cordY.map((y) => Math.round((y - Y0) / (Y1 - Y0) * NY));
  const back = cordY.map((y) => { const [cx, rx, rz] = palmProfile(y), pts = []; for (let k = 0; k <= 24; k++) { const a = Math.PI + Math.PI * k / 24; pts.push([cx + rx * Math.cos(a), rz * Math.sin(a)]); } pts.push([cx + rx, 0], [cx - rx, 0]); return pts; });
  const puckRest = [SITE[0], SITE[1], Math.max(...pad.top.filter((i) => Math.hypot(nodes[i][0] - SITE[0], nodes[i][1] - SITE[1]) < PUCK.r).map((i) => nodes[i][2]))];
  const S = {pad, n, x, rest, mu, lambda, alpha, Bm: Bm0.map((B) => B.map((r) => r.slice())), V: Float64Array.from(V0), Bm0, V0, cen, adj, topSet, cordY, cordRow, back,
    puck: {c: puckRest.slice(), R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]]}, puckRest, anchors: new Map(), T: STRAP.T0, Lref: null, ext: {f: [0, 0, 0], at: [0, 0, PUCK.h]}, info: {}};
  return S;
}

export function setPoseExport(S, q) { return setPose(S, q); }
export const internal = {strapForces: (S) => strapForces(S), contactOf: (S, i, p) => contactOf(S, i, p), pointBlock: (S, i, g, H) => pointBlock(S, i, g, H), rel: (S) => rel(S), OPENQ};
function setPose(S, q) {
  const D = drivers(q), {pad, x, rest} = S;
  for (let i = 0; i < S.n; i++) if (pad.kind[i]) x.set(boundary(pad.nodes[i], pad.kind[i], D), 3 * i);
  S.Bm = S.Bm0.map((B, e) => { const g = growthAt(S.cen[e][0], S.cen[e][1], D); S.V[e] = S.V0[e] * g; return B.map((r) => [r[0], r[1], r[2] / g]); });   // rest shape stretched along z by g: B·G⁻¹
  flatten(S);
  S.D = D;
}

function flatten(S) {   // per tetrahedron: B (9), and per (tet, corner) its shape-gradient row r (3)
  const nt = S.pad.tets.length; S.Bf ||= new Float64Array(9 * nt); S.Rf ||= new Float64Array(12 * nt); S.T4 ||= Uint32Array.from(S.pad.tets.flat());
  S.Bm.forEach((B, e) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S.Bf[9 * e + 3 * i + j] = B[i][j]; for (let k = 0; k < 4; k++) S.Rf.set(rowOf(B, k), 12 * e + 3 * k); });
  if (!S.adjF) { const cnt = new Uint32Array(S.n + 1); S.adj.forEach((a, i) => (cnt[i + 1] = cnt[i] + a.length)); S.adjS = cnt; S.adjF = new Uint32Array(cnt[S.n] * 2); S.adj.forEach((a, i) => a.forEach(([e, k], m) => { S.adjF[2 * (cnt[i] + m)] = e; S.adjF[2 * (cnt[i] + m) + 1] = k; })); }
}
/** one point's elastic gradient and 3×3 block (into g[0..2], H[0..8]) */
function pointBlock(S, i, g, H) {
  const {x, Bf, Rf, T4, V, mu, lambda, alpha, adjS, adjF} = S;
  g[0] = g[1] = g[2] = 0; H.fill(0);
  for (let m = adjS[i]; m < adjS[i + 1]; m++) {
    const e = adjF[2 * m], k = adjF[2 * m + 1], a = 3 * T4[4 * e], b = 3 * T4[4 * e + 1], c = 3 * T4[4 * e + 2], d = 3 * T4[4 * e + 3], o = 9 * e;
    const e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2], e2x = x[c] - x[a], e2y = x[c + 1] - x[a + 1], e2z = x[c + 2] - x[a + 2], e3x = x[d] - x[a], e3y = x[d + 1] - x[a + 1], e3z = x[d + 2] - x[a + 2];
    // F = Ds B, Ds columns e1 e2 e3
    const F00 = e1x * Bf[o] + e2x * Bf[o + 3] + e3x * Bf[o + 6], F01 = e1x * Bf[o + 1] + e2x * Bf[o + 4] + e3x * Bf[o + 7], F02 = e1x * Bf[o + 2] + e2x * Bf[o + 5] + e3x * Bf[o + 8];
    const F10 = e1y * Bf[o] + e2y * Bf[o + 3] + e3y * Bf[o + 6], F11 = e1y * Bf[o + 1] + e2y * Bf[o + 4] + e3y * Bf[o + 7], F12 = e1y * Bf[o + 2] + e2y * Bf[o + 5] + e3y * Bf[o + 8];
    const F20 = e1z * Bf[o] + e2z * Bf[o + 3] + e3z * Bf[o + 6], F21 = e1z * Bf[o + 1] + e2z * Bf[o + 4] + e3z * Bf[o + 7], F22 = e1z * Bf[o + 2] + e2z * Bf[o + 5] + e3z * Bf[o + 8];
    const C00 = F11 * F22 - F12 * F21, C01 = F12 * F20 - F10 * F22, C02 = F10 * F21 - F11 * F20;
    const C10 = F21 * F02 - F22 * F01, C11 = F22 * F00 - F20 * F02, C12 = F20 * F01 - F21 * F00;
    const C20 = F01 * F12 - F02 * F11, C21 = F02 * F10 - F00 * F12, C22 = F00 * F11 - F01 * F10;
    const J = F00 * C00 + F01 * C01 + F02 * C02, q = 12 * e + 3 * k, r0 = Rf[q], r1 = Rf[q + 1], r2 = Rf[q + 2], v = V[e];
    const c0 = C00 * r0 + C01 * r1 + C02 * r2, c1 = C10 * r0 + C11 * r1 + C12 * r2, c2 = C20 * r0 + C21 * r1 + C22 * r2, lj = lambda * (J - alpha), rr = r0 * r0 + r1 * r1 + r2 * r2;
    g[0] += v * (mu * (F00 * r0 + F01 * r1 + F02 * r2) + lj * c0); g[1] += v * (mu * (F10 * r0 + F11 * r1 + F12 * r2) + lj * c1); g[2] += v * (mu * (F20 * r0 + F21 * r1 + F22 * r2) + lj * c2);
    const L = v * lambda, M = v * mu * rr;
    H[0] += M + L * c0 * c0; H[1] += L * c0 * c1; H[2] += L * c0 * c2; H[4] += M + L * c1 * c1; H[5] += L * c1 * c2; H[8] += M + L * c2 * c2;
  }
  H[3] = H[1]; H[6] = H[2]; H[7] = H[5];
}
function tetGrad(S, e, x) {   // P (first Piola) and F for tetrahedron e
  const t = S.pad.tets[e], p = t.map((i) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]]), Ds = [sub3(p[1], p[0]), sub3(p[2], p[0]), sub3(p[3], p[0])], B = S.Bm[e];
  const F = [0, 1, 2].map((i) => [0, 1, 2].map((j) => Ds[0][i] * B[0][j] + Ds[1][i] * B[1][j] + Ds[2][i] * B[2][j]));
  const J = det3(F[0], F[1], F[2]), cof = [cross3(F[1], F[2]), cross3(F[2], F[0]), cross3(F[0], F[1])];   // rows of cof(F)
  return {F, J, cof};
}
const rowOf = (B, k) => (k === 0 ? [-(B[0][0] + B[1][0] + B[2][0]), -(B[0][1] + B[1][1] + B[2][1]), -(B[0][2] + B[1][2] + B[2][2])] : B[k - 1]);

// strap: per cord, the convex hull of (back of hand, top skin row, puck's top edge) in (x, z)
function hull(pts) {
  const P = pts.map((p, i) => [p[0], p[1], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = []; for (const p of P) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.slice().reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function strapForces(S) {
  const {x, puck} = S, f = new Map(), puckF = [], cordT = S.T / STRAP.cords; let L = 0;
  S.cordY.forEach((y, c) => {
    const j = S.cordRow[c], nodes = []; for (let i = 0; i <= NX; i++) nodes.push(S.pad.id(i, j, NZ));
    const pts = S.back[c].map((p) => [p[0], p[1], -1]);
    nodes.forEach((i) => pts.push([x[3 * i], x[3 * i + 2], i]));
    const dy = y - SITE[1], half = Math.sqrt(Math.max(0, PUCK.r ** 2 - dy * dy));
    const corners = [-half, half].map((u) => add3(puck.c, apply(puck.R, [u, dy, HOLD])));
    corners.forEach((p, k) => pts.push([p[0], p[2], -2 - k]));
    const H = hull(pts.map((p) => [p[0], p[1]])).map((h) => pts[h[2]]);
    for (let k = 0; k < H.length; k++) {
      const a = H[(k + H.length - 1) % H.length], b = H[k], cN = H[(k + 1) % H.length];
      const u1 = [a[0] - b[0], a[1] - b[1]], u2 = [cN[0] - b[0], cN[1] - b[1]], l1 = Math.hypot(...u1), l2 = Math.hypot(...u2);
      L += l2 / STRAP.cords;
      const F2 = [cordT * (u1[0] / l1 + u2[0] / l2), cordT * (u1[1] / l1 + u2[1] / l2)];
      if (b[2] >= 0) { const col = nodes.indexOf(b[2]);   // spread over the point and its neighbours in the row (a cord is not a knife edge)
        for (const [dc, w] of [[-1, .25], [0, .5], [1, .25]]) { const ii = nodes[clamp(col + dc, 0, NX)], prev = f.get(ii) || [0, 0, 0]; f.set(ii, [prev[0] + w * F2[0], prev[1], prev[2] + w * F2[1]]); } }
      else if (b[2] <= -2) puckF.push([corners[-2 - b[2]], [F2[0], 0, F2[1]]]);
    }
  });
  return {f, puckF, L};
}

// contact of top skin points with the puck's base (in puck frame: z' = 0 plane, radius r), stick–slip anchors
function contactOf(S, i, p) {
  const {puck} = S, Rt = [[puck.R[0][0], puck.R[1][0], puck.R[2][0]], [puck.R[0][1], puck.R[1][1], puck.R[2][1]], [puck.R[0][2], puck.R[1][2], puck.R[2][2]]];
  const l = apply(Rt, sub3(p, puck.c)); if (Math.hypot(l[0], l[1]) > PUCK.r) { S.anchors.delete(i); return null; }
  const pen = l[2]; if (pen <= 0) { S.anchors.delete(i); return null; }
  const fn = PUCK.kc * pen;
  let a = S.anchors.get(i); if (!a) { a = [l[0], l[1]]; S.anchors.set(i, a); }
  let ft = [-PUCK.kt * (l[0] - a[0]), -PUCK.kt * (l[1] - a[1])]; const m = Math.hypot(...ft), cap = PUCK.mu * fn;
  if (m > cap) { const s = cap / m; ft = [ft[0] * s, ft[1] * s]; a[0] = l[0] + ft[0] / PUCK.kt; a[1] = l[1] + ft[1] / PUCK.kt; }
  const fLocal = [ft[0], ft[1], -fn];   // force on the skin point
  return {f: apply(puck.R, fLocal), n: apply(puck.R, [0, 0, 1]), kn: PUCK.kc, stick: m <= cap};
}

export function solve(S, {tol = 1e-4, maxSweeps = 4000} = {}) {
  const {x, n, pad, adj, mu, lambda, alpha} = S;
  let sweep = 0, res = 1, st = null; const g = [0, 0, 0], Hf = new Float64Array(9);
  for (; sweep < maxSweeps; sweep++) {
    { const nw = strapForces(S), beta = st ? .08 : 1;   // under-relaxed: which skin points the cords run over can flip between sweeps
      if (!st) st = {f: new Map(), puckF: nw.puckF, L: nw.L};
      for (const k of new Set([...st.f.keys(), ...nw.f.keys()])) { const a = st.f.get(k) || [0, 0, 0], b = nw.f.get(k) || [0, 0, 0]; st.f.set(k, [0, 1, 2].map((j) => a[j] + beta * (b[j] - a[j]))); }
      st.puckF = nw.puckF.map(([p, fb], j) => [p, st.puckF[j] ? [0, 1, 2].map((u) => st.puckF[j][1][u] + beta * (fb[u] - st.puckF[j][1][u])) : fb]); st.L = nw.L; }
    S.L = st.L; if (S.Lref !== null) S.T = Math.max(0, STRAP.T0 + STRAP.k * (st.L - S.Lref));
    res = 0; let cnt = 0;
    for (let i = 0; i < n; i++) {
      if (pad.kind[i]) continue;
      pointBlock(S, i, g, Hf); const H = [[Hf[0], Hf[1], Hf[2]], [Hf[3], Hf[4], Hf[5]], [Hf[6], Hf[7], Hf[8]]];
      const sf = st.f.get(i); if (sf) { g[0] -= sf[0]; g[1] -= sf[1]; g[2] -= sf[2]; }
      if (S.topSet.has(i)) { const ct = contactOf(S, i, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]); if (ct) { for (let a = 0; a < 3; a++) { g[a] -= ct.f[a]; for (let b = 0; b < 3; b++) H[a][b] += ct.kn * ct.n[a] * ct.n[b] + (a === b ? PUCK.kt * .5 : 0); } } }
      const d = solve3(H, g), dl = norm3(d), cap = 5e-4, s = dl > cap ? cap / dl : 1;
      x[3 * i] -= s * d[0]; x[3 * i + 1] -= s * d[1]; x[3 * i + 2] -= s * d[2];
      res += dot3(g, g); cnt++; if (S.diag) { const r2 = dot3(g, g); if (r2 > S.diag.max) { S.diag.max = r2; S.diag.i = i; } }
    }
    res = Math.sqrt(res / cnt);
    // the puck: forces from the skin under it, the strap at its top edge and any outside load; a 6×6 Newton step
    const {puck} = S, G = new Array(6).fill(0), K = Array.from({length: 6}, () => new Array(6).fill(0));
    const addF = (p, f) => { const r = sub3(p, puck.c), m = cross3(r, f); for (let a = 0; a < 3; a++) { G[a] -= f[a]; G[3 + a] -= m[a]; } };
    for (const i of pad.top) { const p = [x[3 * i], x[3 * i + 1], x[3 * i + 2]], ct = contactOf(S, i, p); if (!ct) continue;
      addF(p, mul3(ct.f, -1)); const r = sub3(p, puck.c), J = [[1, 0, 0, 0, r[2], -r[1]], [0, 1, 0, -r[2], 0, r[0]], [0, 0, 1, r[1], -r[0], 0]];
      for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) { let s = 0; for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) s += J[u][a] * (ct.kn * ct.n[u] * ct.n[v] + (u === v ? PUCK.kt : 0)) * J[v][b]; K[a][b] += s; } }
    for (const [p, f] of st.puckF) addF(p, f);
    // the band across its width: the webbing is fixed to the puck along both edges and gripped by the skin under it
    // round the hand, so the puck's top corners are held along y (toward where they sat when the strap was fitted)
    if (S.cornerRest) S.cordY.forEach((y, c) => { const dy = y - SITE[1], half = Math.sqrt(Math.max(0, PUCK.r ** 2 - dy * dy)), k = STRAP.shear / (2 * STRAP.cords);
      [-half, half].forEach((u, j) => { const p = add3(puck.c, apply(puck.R, [u, dy, HOLD])), r = sub3(p, puck.c); addF(p, [0, -k * (p[1] - S.cornerRest[2 * c + j]), 0]);
        const Jy = [0, 1, 0, -r[2], 0, r[0]]; for (let a = 0; a < 6; a++) for (let b2 = 0; b2 < 6; b2++) K[a][b2] += k * Jy[a] * Jy[b2]; }); });
    if (norm3(S.ext.f) > 0) addF(add3(puck.c, apply(puck.R, S.ext.at)), S.ext.f);
    for (let a = 0; a < 6; a++) K[a][a] += 1e-3 + (a < 3 ? 0 : 1e-6);
    const dq = gauss6(K, G), lin = Math.hypot(dq[0], dq[1], dq[2]), ang = Math.hypot(dq[3], dq[4], dq[5]), s6 = Math.min(1, 3e-4 / Math.max(lin, 1e-12), .01 / Math.max(ang, 1e-12));
    puck.c = sub3(puck.c, mul3(dq.slice(0, 3), s6)); puck.R = matmul(rodrigues(mul3(dq.slice(3), -s6)), puck.R);
    const resP = Math.hypot(...G.slice(0, 3));
    if (sweep > 20 && res < tol && resP < tol * 20) break;
  }
  S.info = {sweeps: sweep, residual: res, T: S.T, L: S.L, contacts: S.anchors.size};
  return S.info;
}
function gauss6(A, b) { const n = 6, M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } const x = new Array(n).fill(0); for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; } return x; }

// the package's placement relative to the hand: the sensor site's displacement (mm) and the puck's tilt (deg, about x, y, z)
function placementOf(S) {
  const {puck, puckRest} = S, site = add3(puck.c, apply(puck.R, sub3(SITE, puckRest)));
  const R = puck.R, ang = [Math.atan2(R[2][1], R[2][2]), Math.asin(clamp(-R[2][0], -1, 1)), Math.atan2(R[1][0], R[0][0])].map((a) => a * 180 / Math.PI);
  return {d: sub3(site, SITE).map((v) => v * 1000), angles: ang};
}
export function fit(S) {   // put the strap on the open hand at tension T0
  setPose(S, OPENQ); S.Lref = null; S.cornerRest = null; S.T = STRAP.T0; solve(S); S.Lref = S.L;
  S.cornerRest = S.cordY.flatMap((y) => { const dy = y - SITE[1], half = Math.sqrt(Math.max(0, PUCK.r ** 2 - dy * dy)); return [-half, half].map((u) => add3(S.puck.c, apply(S.puck.R, [u, dy, HOLD]))[1]); });
  solve(S);
  S.home = placementOf(S); return S.info;
}
const rel = (S) => { const p = placementOf(S); return {d: p.d.map((v, k) => +(v - S.home.d[k]).toFixed(3)), angles: p.angles.map((v, k) => +(v - S.home.angles[k]).toFixed(3))}; };

if (MODE === 'sweep') {
  const t0 = Date.now(), out = {sweeps: {}};
  const lines = {
    grip: (u) => synergy([.05, u, u, u, u]), fist: (u) => synergy([u, u, u, u, u]), thumbOpp: (u) => { const q = synergy([.05, .05, .05, .05, .05]); q[1] = 50 * u; q[0] = 12 + 30 * u; return q; },
    little: (u) => synergy([.05, .05, .05, .05, u]), index: (u) => synergy([.05, u, .05, .05, .05]), ring: (u) => synergy([.05, .05, .05, u, .05]),
  };
  const only = process.env.SIMCAP_FEM_LINES ? process.env.SIMCAP_FEM_LINES.split(',') : null;
  for (const [name, fn] of Object.entries(lines).filter(([k]) => !only || only.includes(k))) {
    const S = makeModel(), f0 = fit(S), rows = []; out.fit ||= {...f0, home: S.home};   // a fresh fit for each joint; up, then back down (hysteresis)
    for (const u of [0, .125, .25, .375, .5, .625, .75, .875, 1, .75, .5, .25, 0]) { setPose(S, fn(u)); const info = solve(S); rows.push({u, ...rel(S), T: +info.T.toFixed(3), contacts: info.contacts, sweeps: info.sweeps, residual: +info.residual.toExponential(2)}); }
    out.sweeps[name] = rows; console.log(name, JSON.stringify(rows[8]), 'back', JSON.stringify(rows.at(-1)));
  }
  out.seconds = (Date.now() - t0) / 1000; out.params = {MAT, STRAP, PUCK, MOUNT, SCALE};
  writeFileSync(process.argv[3] || '/dev/stdout', JSON.stringify(out, null, 1));
}
if (MODE === 'load') {
  const S = makeModel(); fit(S); const out = {};
  for (const [pname, q] of [['open', OPENQ], ['grip', synergy([.6, .7, .7, .7, .7])]]) {
    setPose(S, q); S.ext.f = [0, 0, 0]; solve(S); const base = rel(S); out[pname] = {};
    for (const [lname, f] of [['press5N', [0, 0, -5]], ['press15N', [0, 0, -15]], ['shearX3N', [3, 0, -5]], ['shearY3N', [0, 3, -5]]]) {
      S.ext.f = f; S.ext.at = [0, 0, PUCK.h]; solve(S); const r = rel(S); out[pname][lname] = {d: r.d.map((v, k) => +(v - base.d[k]).toFixed(3)), angles: r.angles.map((v, k) => +(v - base.angles[k]).toFixed(3)), T: +S.T.toFixed(2), sweeps: S.info.sweeps};
      S.ext.f = [0, 0, 0]; solve(S);
    }
    console.log(pname, JSON.stringify(out[pname]));
  }
  writeFileSync(process.argv[3] || '/dev/stdout', JSON.stringify({loads: out, params: {MAT, STRAP, PUCK, MOUNT, SCALE}}, null, 1));
}
if (MODE === 'kinmus') {
  const b = readFileSync(process.argv[3]), K = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), every = +(process.argv[5] || 25), sessions = +(process.argv[6] || 26);
  const T = 60 * 25, R = K.length / 19 / T, rows = [], t0 = Date.now();
  for (let s = 0; s < Math.min(sessions, R); s++) {
    const r = Math.floor(s * R / Math.min(sessions, R)), S = makeModel(); fit(S);   // each session a fresh fit (a new wearer)
    for (let k = 0; k < T; k += every) { const q = Array.from(K.subarray((r * T + k) * 19, (r * T + k + 1) * 19)); setPose(S, q); const info = solve(S); const p = rel(S);
      rows.push([r, k, ...p.d, ...p.angles, info.T, info.contacts, info.sweeps, info.residual, ...q]); }
    console.log('session', r, rows.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  writeFileSync(process.argv[4], JSON.stringify({columns: ['row', 'frame', 'dx', 'dy', 'dz', 'ax', 'ay', 'az', 'T', 'contacts', 'sweeps', 'residual', ...Array.from({length: 19}, (_, i) => 'q' + i)], rows, params: {MAT, STRAP, PUCK, MOUNT, SCALE, every}}));
}
