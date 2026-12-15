// Mote without a page: NeDO's weights read whole; the same seed makes the same world and creature; the creature's
// mesh is sound; dropped on the floor, the network's solve (the CPU reference, which the GPU's kernels are checked
// against by mote-gpu.mjs) cuts each step's residual, keeps every tetrahedron the right way out, and lands it and
// lets it settle on the floor; held and pulled, it follows; the classical solver does the same on the same world.
// (node cells/lab/devtools/mote.test.mjs)
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './nedo'; export * from './creature'; export * from './world'; export * from './mesh'; export * from './tiny'; export { Ball } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const c = checks();

const bin = readFileSync(new URL('../static/mote/nedo.bin', import.meta.url));
const w = M.parseWeights(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
c.ok('the weights: all 113,574 of them, finite', w.all.length === 113574 && w.all.every(Number.isFinite), w.all.length);

const w1 = M.makeWorld(7), w2 = M.makeWorld(7), w3 = M.makeWorld(23);
const sig = (w) => w.around(3, -2, 2.5).map((c) => c.grains.join() + c.food.map((f) => f.id).join()).join('|');
c.ok('the same seed, the same world', sig(w1) === sig(w2) && w1.grains.join() === w2.grains.join());
c.ok('another seed, another world', sig(w1) !== sig(w3));
// endless: far chunks made on demand, the same however they're reached
const far = M.makeWorld(7).chunk(400, -250), far2 = M.makeWorld(7); far2.around(0, 0, 3); 
c.ok('a chunk 400 m off is made, and the same however it is reached', far.grains.join() === far2.chunk(400, -250).grains.join() && far.grains.length > 0);
let gates = 0, food = 0, grains = 0;
for (const ch of w1.around(0, 0, 12)) { food += ch.food.length; grains += ch.grains.length / 4; for (let q = 0; q < ch.grains.length; q += 4) if (ch.grains[q + 3] >= 0.15) gates++; }
c.ok('within 12 m: thousands of grains, food, gates', grains > 2000 && food > 50 && gates > 20, [grains, food, gates]);
// the grains the solvers meet follow the creature, and are never more than MAXG
w1.near(37.3, -12.1, true);
c.ok('the grains near it gathered where it is, at most MAXG', w1.grains.length / 4 <= M.MAXG && w1.grains.length > 0 && [...Array(w1.grains.length / 4).keys()].every((q) => Math.hypot(w1.grains[4 * q] - 37.3, w1.grains[4 * q + 2] + 12.1) - w1.grains[4 * q + 3] < M.REACH), w1.grains.length / 4);
w1.near(0, 0, true);

const k1 = M.makeCreature(7, 0.03), k2 = M.makeCreature(7, 0.03);
c.ok('the same seed, the same creature', k1.mesh.n === k2.mesh.n && k1.mesh.rest.join() === k2.mesh.rest.join(), [k1.mesh.n, k2.mesh.n]);
let inv0 = 0;
for (let t = 0; t < k1.mesh.nt; t++) if (M.volume(k1.mesh.rest, k1.mesh.tets, t) <= 0) inv0++;
c.ok('its tetrahedra all the right way out', inv0 === 0, inv0);
const mass = k1.mass.reduce((a, b) => a + b, 0);
c.ok('its mass about that of its volume of water (0.4–3 kg)', mass > 0.4 && mass < 3, mass);
c.ok('its graph: every point its own neighbour', [...Array(k1.mesh.n).keys()].every((i) => k1.nbr.subarray(k1.nbrStart[i], k1.nbrStart[i + 1]).includes(i)));
c.ok('a nucleus and organelles inside, soft blobs fixed in its tetrahedra', k1.inner.nucleus.n > 100 && k1.inner.count >= 10 && [...k1.inner.bodies.tet].every((t) => t < k1.mesh.nt), k1.inner.count);

// dropped
const sim = new M.CpuNedo(k1, w1, w, M.MATTER);
sim.place(w1.start);
const cuts = []; let inv = 0, minGap = Infinity;
const gapOf = (x) => { let g = Infinity; for (let i = 0; i < sim.n; i++) M.contacts(w1, x[3 * i], x[3 * i + 1], x[3 * i + 2], 0.05, (d) => { g = Math.min(g, d); }); return g; };
const cy = (x) => { let s = 0; for (let i = 0; i < sim.n; i++) s += x[3 * i + 1]; return s / sim.n; };
for (let s = 0; s < 150; s++) {
  sim.step(M.PHYS.iterations);
  if (s > 3) cuts.push(sim.residualStart / Math.max(sim.residual, 1e-12));
  for (let t = 0; t < k1.mesh.nt; t++) if (M.volume(sim.x, k1.mesh.tets, t) <= 0) inv++;
  minGap = Math.min(minGap, gapOf(sim.x));
}
cuts.sort((a, b) => a - b); const cut = cuts[cuts.length >> 1];
c.ok('each step, the network cuts the residual (median at least fivefold)', cut > 5, cut);
c.ok('no tetrahedron inside out, ever', inv === 0, inv);
c.ok('it never sinks into the floor or a grain more than 3 mm', minGap > -0.003, minGap);
const floorUnder = M.floorHeight(w1.waves, w1.start[0], w1.start[2]);
const rest = cy(sim.x) - floorUnder;
c.ok('it lands, and rests on the floor (its middle 2–7 cm up)', rest > 0.02 && rest < 0.07, rest);

// held and pulled 10 cm along the channel
const n = sim.n, k = new Float64Array(n), kt = new Float64Array(3 * n);
const cx0 = sim.x.reduce((a, v, i) => (i % 3 === 0 ? a + v : a), 0) / n;
const top = [...k1.mesh.surfPts].sort((a, b) => sim.x[3 * b + 1] - sim.x[3 * a + 1]).slice(0, 20);
for (const i of top) { k[i] = 140 / top.length; for (let q = 0; q < 3; q++) kt[3 * i + q] = k[i] * (sim.x[3 * i + q] + (q === 0 ? 0.1 : 0)); }
sim.hold = { k, kt };
for (let s = 0; s < 300; s++) sim.step(M.PHYS.iterations);
const cx1 = sim.x.reduce((a, v, i) => (i % 3 === 0 ? a + v : a), 0) / n;
c.ok('held and drawn 10 cm, it follows (5–11 cm)', cx1 - cx0 > 0.05 && cx1 - cx0 < 0.11, cx1 - cx0);

// the classical solver, the same world
const ball = new M.Ball(k1.mesh, M.MATTER);
ball.world = w1; ball.gravity = -M.PHYS.gravity; ball.drag = M.PHYS.drag;
for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) ball.x[3 * i + q] = k1.mesh.rest[3 * i + q] + w1.start[q];
for (let s = 0; s < 120; s++) ball.step(1 / 120, 10);
const crest = cy(ball.x) - floorUnder;
c.ok('the classical solver lands it too, and rests it on the floor', crest > 0.02 && crest < 0.07 && ball.inverted === 0, [crest, ball.inverted]);
// tinyNeDO: its weights, its clusters, and the same drop
{
  const tb = readFileSync(new URL('../static/mote/tiny_nedo_v2.bin', import.meta.url));
  const T = M.parseTiny(tb.buffer.slice(tb.byteOffset, tb.byteOffset + tb.byteLength));
  c.ok('tinyNeDO: its 11,272 weights, finite', T.all.length === 11272 && T.all.every(Number.isFinite));
  const g = M.coarsen(k1.mesh.n, k1.nbrStart, k1.nbr);
  const sizes = [...Array(g.C).keys()].map((q) => g.memS[q + 1] - g.memS[q]);
  c.ok('its clusters: every point in one, none over 16', sizes.reduce((a, b) => a + b, 0) === k1.mesh.n && Math.max(...sizes) <= 16, [g.C, Math.max(...sizes)]);
  const ts = new M.CpuNedo(k1, w1, T, M.MATTER); ts.place(w1.start);
  let tinv = 0;
  for (let s = 0; s < 150; s++) { ts.step(M.TINY.iterations); for (let t = 0; t < k1.mesh.nt; t++) if (M.volume(ts.x, k1.mesh.tets, t) <= 0) tinv++; }
  const th = cy(ts.x) - floorUnder;
  c.ok('tinyNeDO lands it and rests it on the floor too (2–7 cm up)', th > 0.02 && th < 0.07, th);
  c.ok('tinyNeDO: no tetrahedron inside out', tinv === 0, tinv);
}
c.done();
