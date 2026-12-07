// Mote without a page: NeDO's weights read whole; the same seed makes the same world and creature; the creature's
// mesh is sound; dropped on the floor, the network's solve (the CPU reference, which the GPU's kernels are checked
// against by mote-gpu.mjs) cuts each step's residual, keeps every tetrahedron the right way out, and lands it and
// lets it settle on the floor; held and pulled, it follows; the classical solver does the same on the same world.
// (node cells/lab/devtools/mote.test.mjs)
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './nedo'; export * from './creature'; export * from './world'; export * from './mesh'; export { Ball } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const c = checks();

const bin = readFileSync(new URL('../static/mote/nedo.bin', import.meta.url));
const w = M.parseWeights(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
c.ok('the weights: all 113,574 of them, finite', w.all.length === 113574 && w.all.every(Number.isFinite), w.all.length);

const w1 = M.makeWorld(7), w2 = M.makeWorld(7), w3 = M.makeWorld(23);
c.ok('the same seed, the same world', w1.grains.join() === w2.grains.join() && w1.food.join() === w2.food.join());
c.ok('another seed, another world', w1.grains.join() !== w3.grains.join());
c.ok('four gates and five food', w1.gates.length === 4 && w1.food.length === 15, [w1.gates.length, w1.food.length]);
// each gate narrower than the creature
let narrow = true;
for (const gx of w1.gates) {
  const near = [];
  for (let q = 0; q < w1.grains.length; q += 4) if (Math.abs(w1.grains[q] - gx) < 0.3 && w1.grains[q + 3] >= 0.15) near.push(q);
  if (near.length < 2) { narrow = false; continue; }
  const [a, b] = near, d = Math.hypot(w1.grains[a] - w1.grains[b], w1.grains[a + 2] - w1.grains[b + 2]) - w1.grains[a + 3] - w1.grains[b + 3];
  if (!(d > 0.03 && d < M.BODY)) narrow = false;
}
c.ok('each gate open, but narrower than the creature', narrow);

const k1 = M.makeCreature(7, 0.03), k2 = M.makeCreature(7, 0.03);
c.ok('the same seed, the same creature', k1.mesh.n === k2.mesh.n && k1.mesh.rest.join() === k2.mesh.rest.join(), [k1.mesh.n, k2.mesh.n]);
let inv0 = 0;
for (let t = 0; t < k1.mesh.nt; t++) if (M.volume(k1.mesh.rest, k1.mesh.tets, t) <= 0) inv0++;
c.ok('its tetrahedra all the right way out', inv0 === 0, inv0);
const mass = k1.mass.reduce((a, b) => a + b, 0);
c.ok('its mass about that of its volume of water (1–3 kg)', mass > 1 && mass < 3, mass);
c.ok('its graph: every point its own neighbour', [...Array(k1.mesh.n).keys()].every((i) => k1.nbr.subarray(k1.nbrStart[i], k1.nbrStart[i + 1]).includes(i)));
c.ok('a nucleus and organelles inside, soft blobs fixed in its tetrahedra', k1.inner.nucleus.n > 100 && k1.inner.count >= 10 && [...k1.inner.bodies.tet].every((t) => t < k1.mesh.nt), k1.inner.count);

// dropped
const sim = new M.CpuNedo(k1, w1, w, M.MATTER);
sim.place(w1.start);
let cut = Infinity, inv = 0, minGap = Infinity;
const gapOf = (x) => { let g = Infinity; for (let i = 0; i < sim.n; i++) M.contacts(w1, x[3 * i], x[3 * i + 1], x[3 * i + 2], 0.05, (d) => { g = Math.min(g, d); }); return g; };
const cy = (x) => { let s = 0; for (let i = 0; i < sim.n; i++) s += x[3 * i + 1]; return s / sim.n; };
for (let s = 0; s < 150; s++) {
  sim.step(M.PHYS.iterations);
  if (s > 3) cut = Math.min(cut, sim.residualStart / Math.max(sim.residual, 1e-12));
  for (let t = 0; t < k1.mesh.nt; t++) if (M.volume(sim.x, k1.mesh.tets, t) <= 0) inv++;
  minGap = Math.min(minGap, gapOf(sim.x));
}
c.ok('each step, the network cuts the residual at least fivefold', cut > 5, cut);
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
c.done();
