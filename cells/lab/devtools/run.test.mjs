// A run laid by a dragged finger (client/blocks/run.ts): straight though the finger wanders, square at a plain turn, one
// corner for a slant and never a stair; taken back as the finger goes back; and never past where it may go.
// (node cells/lab/devtools/run.test.mjs)
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const out = join(tmpdir(), `run-${process.pid}.mjs`); await build({ entryPoints: [new URL('../client/blocks/run.ts', import.meta.url).pathname], outfile: out, format: 'esm', logLevel: 'error' }); const { Run } = await import(out);
const lay = (pts, { axis = 1, low = [-50, 0, -50], high = [50, 50, 50] } = {}) => { const r = new Run(pts[0], axis, low, high); for (const p of pts.slice(1)) r.to(p); return r; };
const corners = (r) => r.legs.length - 1, spread = (cs, i) => new Set(cs.map((c) => c[i])).size;
/** every cell next to the one before */
const joined = (cs) => cs.every((c, i) => !i || c.reduce((s, v, k) => s + Math.abs(v - cs[i - 1][k]), 0) === 1);
let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

assert.deepEqual(lay([[0, 2, 0]]).cells, [[0, 2, 0]], 'no drag: one');
// (a wandering finger: a cell or so to either side, all the way)
for (let t = 0; t < 50; t++) { const pts = [[0, 0, 0]]; for (let x = 1; x <= 24; x++) pts.push([x, 0, Math.round((R() - 0.5) * 2.4)]); pts.push([25, 0, 0]); const r = lay(pts); assert.equal(spread(r.cells, 2), 1, 'straight, though the finger wanders'); assert.equal(r.cells.length, 26); }
// (a slow drift to the side is no corner)
{ const pts = []; for (let x = 0; x <= 30; x++) pts.push([x, 0, Math.round(x * 0.12)]); assert.equal(corners(lay(pts)), 0, 'a drift is straight'); }
// (a slant: one corner at most, at any slope)
for (let a = 0; a < 90; a += 3) for (const n of [6, 12, 30]) { const pts = []; for (let i = 0; i <= n; i++) pts.push([Math.round(Math.cos((a * Math.PI) / 180) * i), 0, Math.round(Math.sin((a * Math.PI) / 180) * i)]); const r = lay(pts); assert.ok(corners(r) <= 1, `a slant of ${a}° over ${n}: ${corners(r)} corners`); assert.ok(joined(r.cells)); }
// (plain turns: each a corner, where it was made)
{ const r = lay([[0, 0, 0], [10, 0, 0], [10, 0, 8], [2, 0, 8], [2, 0, 3]]); assert.deepEqual(r.legs, [[[0, 0, 0], [10, 0, 0]], [[10, 0, 0], [10, 0, 8]], [[10, 0, 8], [2, 0, 8]], [[2, 0, 8], [2, 0, 3]]], 'round a court'); assert.ok(joined(r.cells)); assert.equal(r.cells.length, 11 + 8 + 8 + 5); }
// (drawn back the way it came, it's all taken back)
{ const r = lay([[0, 0, 0], [10, 0, 0], [10, 0, 8]]); r.to([10, 0, 0]); r.to([4, 0, 0]); assert.equal(r.cells.length, 5, 'back along it'); r.to([0, 0, 0]); assert.equal(r.cells.length, 1, 'and to where it began'); r.to([0, 0, 6]); assert.equal(corners(r), 0, 'and off another way'); assert.equal(r.cells.length, 7); }
// (up a wall; and no further than it may)
{ const r = lay([[3, 1, 2], [3, 6, 2]], { axis: 0 }); assert.equal(r.cells.length, 6); assert.equal(spread(r.cells, 1), 6, 'up a side'); r.to([3, 90, 2]); assert.equal(Math.max(...r.cells.map((c) => c[1])), 50, 'and no higher than it may'); }
{ const r = lay([[0, 0, 0], [400, 0, 1]], { high: [9, 9, 9] }); assert.equal(r.cells.length, 10, 'nor off the ground there is'); }
// (any wandering at all: joined up, each cell once)
for (let t = 0; t < 300; t++) { let c = [0, 3, 0]; const r = new Run(c, 1, [-12, 0, -12], [12, 9, 12]); for (let i = 0; i < 40; i++) { c = [c[0] + Math.round((R() - 0.5) * 9), 3, c[2] + Math.round((R() - 0.5) * 9)]; r.to(c); const cs = r.cells; assert.equal(new Set(cs.map(String)).size, cs.length); assert.ok(cs.every((q) => Math.abs(q[0]) <= 12 && Math.abs(q[2]) <= 12 && q[1] === 3)); } }
console.log('run ok');
