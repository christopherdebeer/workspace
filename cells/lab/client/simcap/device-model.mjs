// Real 3D files on the stage: a housing and a circuit board, as their own tools export them, in place of the drawn puck.
//   A board is KiCad's own export (File > Export > GLB, with the board's centre as origin): metres, Y up, every part a node
//     named by its reference. Nothing is converted. U3 is magnetometer A, and U4, if there is one, magnetometer B.
//   A housing is a .glb too (devtools/simcap-housing.py writes one from the printed parts): its node `board_seat` is where a
//     board's origin goes, `strap_top` the height of the strap under it. A node named `top…` comes off in X-ray.
//   An .stl (millimetres, z up) is taken as a housing with no seat: the board goes where the Puck's does.
// Both are put in one frame, the puck's (puck.mjs): x and y as the board is photographed, z up from the strap. For the
// picture only: the simulated sensor stays where the session put it, and X-ray draws the line between the two.
import {PUCK_V21} from './puck.mjs';

const mul = (A, B) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k]; return o; };   // column-major, as glTF
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], ONE = move(0, 0, 0);
const turnZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const Z_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];                 // glTF's Y up to the scene's z up
const Y_UP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];                 // and back: a board's corners are z up by the time they reach the seat
const point = (M, [x, y, z]) => [0, 1, 2].map((r) => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r]);
const local = (n) => {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], s = n.scale ?? [1, 1, 1], t = n.translation ?? [0, 0, 0];
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  return [R[0] * s[0], R[1] * s[0], R[2] * s[0], 0, R[3] * s[1], R[4] * s[1], R[5] * s[1], 0, R[6] * s[2], R[7] * s[2], R[8] * s[2], 0, ...t, 1];
};
const COMPONENT = {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array}, WIDTH = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4};
export const MOST = 60000;                                                       // vertices one file may have: the hand shares the buffer

/** a .glb as [{name, mesh}] parts, by top-level name, and where each named node is. `mesh`: 10 floats a vertex, as hand-render's */
export function parseGLB(buffer) {
  const v = new DataView(buffer); if (buffer.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw Error('not a .glb file');
  const jsonLength = v.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength))), bin = 28 + jsonLength;
  if (g.extensionsRequired?.length) throw Error(`needs ${g.extensionsRequired.join(', ')}, which this scene does not read`);
  const read = (i) => {
    const a = g.accessors[i], b = g.bufferViews[a.bufferView], T = COMPONENT[a.componentType], w = WIDTH[a.type], step = b.byteStride ?? w * T.BYTES_PER_ELEMENT, at = bin + (b.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (!T || a.sparse) throw Error('an array of a kind this scene does not read');
    if (step === w * T.BYTES_PER_ELEMENT) return new T(buffer.slice(at, at + a.count * step));
    const o = new T(a.count * w); for (let k = 0; k < a.count; k++) o.set(new T(buffer.slice(at + k * step, at + k * step + w * T.BYTES_PER_ELEMENT)), k * w); return o;
  };
  const parts = new Map(), at = {}; let count = 0;
  const visit = (i, M, name) => {
    const n = g.nodes[i], W = mul(M, local(n)), given = n.name && !n.name.startsWith('=>') ? n.name : null, own = name ?? given;   // (Open Cascade names its links "=>…")
    if (given && !at[given]) at[given] = W;
    if (n.mesh != null) for (const p of g.meshes[n.mesh].primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const P = read(p.attributes.POSITION), N = p.attributes.NORMAL != null ? read(p.attributes.NORMAL) : null, I = p.indices != null ? read(p.indices) : Uint32Array.from({length: P.length / 3}, (_, k) => k);
      if ((count += I.length) > MOST) throw Error(`too detailed: over ${MOST / 1000} thousand corners`);
      const m = g.materials?.[p.material]?.pbrMetallicRoughness ?? {}, col = (m.baseColorFactor ?? [.8, .8, .78]).slice(0, 3), grey = Math.max(...col) - Math.min(...col) < .06 && col[0] > .35 && col[0] < .8;
      const kind = m.metallicFactor > .5 || (m.metallicFactor == null && grey) ? 2 : 4, key = own ?? '', out = parts.get(key) ?? []; parts.set(key, out);
      const flip = W[0] * (W[5] * W[10] - W[6] * W[9]) - W[4] * (W[1] * W[10] - W[2] * W[9]) + W[8] * (W[1] * W[6] - W[2] * W[5]) < 0;
      for (let k = 0; k < I.length; k += 3) {
        const q = (flip ? [0, 2, 1] : [0, 1, 2]).map((j) => I[k + j]), c = q.map((j) => point(W, [P[3 * j], P[3 * j + 1], P[3 * j + 2]]));
        const e = [0, 1, 2].map((j) => c[1][j] - c[0][j]), f = [0, 1, 2].map((j) => c[2][j] - c[0][j]), face = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
        q.forEach((j, u) => { let d = N ? point([...W.slice(0, 12), 0, 0, 0, 1], [N[3 * j], N[3 * j + 1], N[3 * j + 2]]) : face; const l = Math.hypot(...d) || 1; out.push(...c[u], d[0] / l, d[1] / l, d[2] / l, ...col, kind); });
      }
    }
    for (const c of n.children ?? []) visit(c, W, own);
  };
  // (a file's one root holds the parts: their names count, not its own)
  const roots = g.scenes[g.scene ?? 0].nodes, only = roots.length === 1 && g.nodes[roots[0]].mesh == null ? g.nodes[roots[0]] : null;
  if (only) for (const i of only.children ?? []) visit(i, mul(Z_UP, local(only)), null); else for (const i of roots) visit(i, Z_UP, null);
  if (!count) throw Error('no surfaces in it');
  return {parts: [...parts].map(([name, a]) => ({name, mesh: Float32Array.from(a)})), at};
}

/** fewer triangles: corners gathered into cells, wider until what is left fits. [x,y,z]×3 a triangle, mm */
function gathered(P) {
  for (let cell = .12; P.length / 3 > MOST; cell *= 1.35) {
    const sum = new Map(), key = (i) => `${Math.round(P[i] / cell)},${Math.round(P[i + 1] / cell)},${Math.round(P[i + 2] / cell)}`, of = [];
    for (let i = 0; i < P.length; i += 3) { const k = key(i), c = sum.get(k) ?? [0, 0, 0, 0]; c[0] += P[i]; c[1] += P[i + 1]; c[2] += P[i + 2]; c[3]++; sum.set(k, c); of.push(c); }
    const out = []; for (let i = 0; i < of.length; i += 3) { const [a, b, c] = [of[i], of[i + 1], of[i + 2]]; if (a !== b && b !== c && c !== a) for (const q of [a, b, c]) out.push(q[0] / q[3], q[1] / q[3], q[2] / q[3]); }
    P = out;
  }
  return P;
}
/** a binary or text .stl, millimetres and z up, as one white part. A large one is thinned to fit */
export function parseSTL(buffer, col = [.90, .91, .89]) {
  const v = new DataView(buffer), n = buffer.byteLength > 84 ? v.getUint32(80, true) : 0, out = []; let P = [];
  if (n && buffer.byteLength === 84 + 50 * n) { if (n > 4e5) throw Error(`too detailed: ${n} triangles`); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) P.push(v.getFloat32(96 + 50 * i + 4 * k, true)); }
  else P = [...new TextDecoder().decode(buffer).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => m.slice(1, 4).map(Number));
  P = gathered(P);
  for (let i = 0; i + 8 < P.length; i += 9) {
    const e = [0, 1, 2].map((j) => P[i + 3 + j] - P[i + j]), f = [0, 1, 2].map((j) => P[i + 6 + j] - P[i + j]), d = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...d) || 1;
    for (let k = 0; k < 9; k += 3) out.push(P[i + k] / 1000, P[i + k + 1] / 1000, P[i + k + 2] / 1000, d[0] / l, d[1] / l, d[2] / l, ...col, 4);
  }
  if (!out.length || !out.every(Number.isFinite)) throw Error('not an .stl file');
  return {parts: [{name: 'shell', mesh: Float32Array.from(out)}], at: {}};
}

export const parseModel = (name, buffer) => /\.stl$/i.test(name) ? parseSTL(buffer) : /\.glb(\.bin)?$/i.test(name) ? parseGLB(buffer) : (() => { throw Error('a .glb or an .stl, please'); })();
/** is it a board? KiCad's reference names say so */
export const isBoard = (model) => !model.at.board_seat && Object.keys(model.at).filter((k) => /^(U|C|R|BT|SW|J|TP|D|L|Q)\d+$/.test(k)).length >= 3;

const bounds = (parts) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const {mesh} of parts) for (let i = 0; i < mesh.length; i += 10) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], mesh[i + j]); hi[j] = Math.max(hi[j], mesh[i + j]); } return [lo, hi]; };
function bake(list) {                                                          // [[mesh, M]…] as one mesh
  const out = new Float32Array(list.reduce((a, [m]) => a + m.length, 0)); let o = 0;
  for (const [m, M] of list) for (let i = 0; i < m.length; i += 10, o += 10) {
    out.set(point(M, [m[i], m[i + 1], m[i + 2]]), o); for (let r = 0; r < 3; r++) out[o + 3 + r] = M[r] * m[i + 3] + M[4 + r] * m[i + 4] + M[8 + r] * m[i + 5];
    for (let k = 6; k < 10; k++) out[o + k] = m[i + k];
  }
  return out;
}
let made = 0;
/** housing (a model, or null for the Puck's own case) and board (a model, or null for the Puck's own) as the stage draws them:
 *  {key, closed, open, marks, radius, turn}. `closed` null: the drawn case. `drawn(tray)` gives the drawn Puck's inside
 *  (hand-render's openPuck), in this frame. `turn`: degrees, how the puck's x lies from the housing's strap axis. */
export function compose({housing = null, board = null, drawn}) {
  if (!housing && !board) return null;
  const under = PUCK_V21.board.z0, seatAt = housing?.at.board_seat ? mul(housing.at.board_seat, Y_UP) : move(0, 0, under), strap = housing?.at.strap_top?.[14] ?? 0;
  const yaw = Math.atan2(seatAt[1], seatAt[0]), into = mul(turnZ(-yaw), move(-seatAt[12], -seatAt[13], -strap)), seat = mul(into, seatAt);
  // (the board's own middle, for a file whose origin is KiCad's page corner: its largest flat part is the board itself)
  let own = ONE;
  if (board) { const wide = board.parts.map((p) => [p, ...bounds([p])]).sort((a, b) => (b[2][0] - b[1][0]) * (b[2][1] - b[1][1]) - (a[2][0] - a[1][0]) * (a[2][1] - a[1][1]))[0], c = [0, 1].map((j) => (wide[1][j] + wide[2][j]) / 2); if (Math.hypot(...c) > .001) own = move(-c[0], -c[1], 0); }
  const B = mul(seat, own), inside = board ? board.parts.map((p) => [p.mesh, B]) : [[drawn(false), mul(seat, move(0, 0, -under))]];
  const open = bake([...(housing ? housing.parts.filter((p) => !/^top/i.test(p.name)).map((p) => [p.mesh, into]) : [[drawn('only'), ONE]]), ...inside]);
  const closed = housing ? bake([...housing.parts.map((p) => [p.mesh, into]), ...(housing.at.board_seat ? [] : inside)]) : null;
  const K = PUCK_V21, named = (n, up = .0005) => board?.at[n] ? point(B, point(board.at[n], [0, 0, 0])).map((v, j) => v + (j === 2 ? up : 0)) : null, own2 = (p) => point(mul(seat, move(0, 0, -under)), [...p.at, p.z]);
  const marks = board
    ? [['magnetometer A', '#7ae8e4', named('U3')], ['magnetometer B', '#9fe08a', named('U4')], ['accelerometer + gyro', '#e8d9a8', named('U2')], ['radio + processor', '#d8b974', named('U1', .002)], ['steel coin cell', '#b9c6d2', named('BT1', -.002)]].filter((m) => m[2])
    : [['magnetometer', '#7ae8e4', own2(K.chip)], ['accelerometer + gyro', '#e8d9a8', own2(K.imu)], ['radio + processor', '#d8b974', own2(K.radio)], ['steel coin cell', '#b9c6d2', point(mul(seat, move(0, 0, -under)), [0, 0, (K.cell.z0 + K.cell.z1) / 2])]];
  const all = closed ?? open; let radius = 0, height = 0; for (let i = 0; i < all.length; i += 10) { radius = Math.max(radius, Math.hypot(all[i], all[i + 1])); height = Math.max(height, all[i + 2]); }
  return {key: ++made, closed, open, marks, radius, height, turn: housing?.at.board_seat ? yaw * 180 / Math.PI : null};
}
