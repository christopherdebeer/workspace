// The scene's own 3D files (static/simcap/simcap-models.json): each loads, boards and housings are told apart, a board lands where
// its housing holds it, and files as people have them (KiCad's page origin, a plain .stl, junk) are taken or refused plainly.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseGLB, parseSTL, parseModel, isBoard, compose, MOST} from '../client/simcap/device-model.mjs';
import {openPuck} from '../client/simcap/hand-render.mjs';
import {PUCK_V21} from '../client/simcap/puck.mjs';
const dir = new URL('../static/simcap/', import.meta.url), bytes = (f) => { const b = readFileSync(new URL(f, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const drawn = (tray) => { const d = {data: new Float32Array(400000), offset: 0}; openPuck(d, [0, 0, 0], tray); return d.data.slice(0, d.offset); };
const box = (m) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < m.length; i += 10) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], m[i + j]); hi[j] = Math.max(hi[j], m[i + j]); } return [lo, hi]; };
const lists = JSON.parse(readFileSync(new URL('simcap-models.json', dir))), boards = {}, housings = {};
for (const m of lists.boards) { const b = boards[m.id] = parseGLB(bytes(m.file)); assert.ok(isBoard(b), m.id); for (const r of ['U1', 'U2', 'U3', 'U4', 'BT1', 'SW1']) assert.ok(b.at[r], `${m.id} ${r}`); }
for (const m of lists.housings) { const h = housings[m.id] = parseGLB(bytes(m.file)); assert.ok(!isBoard(h) && h.at.board_seat && h.at.strap_top, m.id); assert.ok(h.parts.some((p) => /^top/.test(p.name)) && h.parts.some((p) => !/^top/.test(p.name))); }
let n = 0;
for (const [hid, housing] of [['', null], ...Object.entries(housings)]) for (const [bid, board] of [['', null], ...Object.entries(boards)]) {
  if (!housing && !board) { assert.equal(compose({drawn}), null); continue; }
  const d = compose({housing, board, drawn}), A = d.marks[0]; n++;
  assert.ok([d.open, d.closed].every((m) => !m || (m.length % 10 === 0 && m.every(Number.isFinite) && m.length <= 2 * MOST * 10)));
  // magnetometer A over the place the simulator has it, in every housing: the model's one place on the hand
  assert.match(A[0], /^magnetometer/); assert.ok(Math.hypot(A[2][0] - PUCK_V21.chip.at[0], A[2][1] - PUCK_V21.chip.at[1]) < .0004, `${hid} ${bid} A at ${A[2]}`);
  if (housing) {                                                             // the board inside the base's outline, above the strap and under the closed top
    const lie = box(d.open), shut = box(d.closed); assert.ok(lie[1][2] <= shut[1][2] + 1e-6, `${hid} ${bid} stands proud`); assert.ok(A[2][2] > .005 && A[2][2] < .011);
    const chip = Math.atan2(A[2][1], A[2][0]) * 180 / Math.PI + d.turn; assert.ok(Math.abs((chip % 360 + 360) % 360 - 180) < 2, `${hid}: A lies on the strap's line, towards the thumb, ${chip}`);
  }
}
// normals are unit and, on a closed shell, face outwards on the whole
for (const h of Object.values(housings)) for (const {mesh} of h.parts) { let vol = 0; for (let i = 0; i < mesh.length; i += 30) { const [a, b, c] = [0, 10, 20].map((o) => mesh.subarray(i + o, i + o + 3)); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; assert.ok(Math.abs(Math.hypot(mesh[i + 3], mesh[i + 4], mesh[i + 5]) - 1) < 1e-3); } assert.ok(vol > 1e-7, `volume ${vol}`); }
// a board exported with KiCad's page corner as origin is brought to its own middle
{ const b = parseGLB(bytes(lists.boards.at(-1).file)), off = [.1, -.1], shifted = {parts: b.parts.map((p) => ({...p, mesh: p.mesh.map((v, i) => i % 10 < 2 ? v + off[i % 10] : v)})), at: Object.fromEntries(Object.entries(b.at).map(([k, M]) => [k, M.map((v, i) => i === 12 ? v + off[0] : i === 13 ? v + off[1] : v)]))};
  const p = compose({board: b, drawn}).marks[0][2], q = compose({board: shifted, drawn}).marks[0][2]; assert.ok(Math.hypot(...p.map((v, j) => v - q[j])) < 1e-4); }
// an .stl, binary and text, and things that are not models
{ const s = new ArrayBuffer(84 + 50), v = new DataView(s); v.setUint32(80, 1, true); [0, 0, 0, 10, 0, 0, 0, 10, 0].forEach((x, i) => v.setFloat32(96 + 4 * i, x, true));
  const h = parseSTL(s); assert.ok(Math.abs(h.parts[0].mesh[10] - .01) < 1e-9 && h.parts[0].mesh[5] === 1); assert.ok(compose({housing: h, drawn}).closed.length > 30, 'a housing with no seat shows the board too');
  const t = parseSTL(new TextEncoder().encode('solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid').buffer); assert.deepEqual([...t.parts[0].mesh], [...h.parts[0].mesh]); }
{ const n = 36000, s = new ArrayBuffer(84 + 50 * n), v = new DataView(s), at = (i, j) => { const a = i / 180 * 2 * Math.PI, z = j / 100 * 9; return [20 * Math.cos(a), 20 * Math.sin(a), z]; }; v.setUint32(80, n, true); let k = 0;     // a finely cut tube is thinned, and keeps its size
  for (let i = 0; i < 180; i++) for (let j = 0; j < 100; j++) for (const t of [[at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]]) { t.flat().forEach((x, q) => v.setFloat32(96 + 50 * k + 4 * q, x, true)); k++; }
  const m = parseSTL(s).parts[0].mesh, [lo, hi] = box(m); assert.ok(m.length / 10 <= MOST && m.length > 1e4 && hi[0] - lo[0] > .0395 && hi[2] - lo[2] > .0088, `${m.length / 30} triangles`); }
assert.throws(() => parseModel('x.glb', new ArrayBuffer(40)), /not a \.glb/); assert.throws(() => parseModel('x.stl', new ArrayBuffer(40)), /not an \.stl/); assert.throws(() => parseModel('x.step', new ArrayBuffer(40)), /\.glb or an \.stl/);
console.log(`${lists.housings.length} housings, ${lists.boards.length} boards, ${n} ways together: all good`);
