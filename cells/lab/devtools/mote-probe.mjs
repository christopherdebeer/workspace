// Mote at rest, left alone: does it feel about (probes put out, some finding a grain or the floor to hold), without
// wandering off or turning tetrahedra inside out? Classical solver, at the world's start (grains about). (node mote-probe.mjs [secs])
import { build } from 'esbuild';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './crawl'; export * from './creature'; export * from './world'; export * from './nedo'; export { Ball } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const secs = Number(process.argv[2] ?? 30), c = checks(), dt = 1 / 120;
const k = M.makeCreature(7, 0.02), w = M.makeWorld(7), n = k.mesh.n;
// (a grain put beside it, to find)
w.near(w.start[0], w.start[2], true);
w.near = () => false;
const b = new M.Ball(k.mesh, M.MATTER); b.world = w; b.gravity = -M.PHYS.gravity; b.drag = M.PHYS.drag;
b.hold = { k: new Float64Array(n), kt: new Float64Array(3 * n) };
for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) b.x[3 * i + q] = k.mesh.rest[3 * i + q] + w.start[q] + (q === 1 ? 0.06 : 0);
for (let s = 0; s < 240; s++) b.step(dt, 10);
const cen = () => { const r = [0, 0, 0]; for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) r[q] += b.x[3 * i + q] / n; return r; };
const crawl = new M.Crawl(k), a = cen();
// (a grain put just ahead of its front, once it has settled, a little more than its touch away: a probe has to reach it)
{ const r = 0.02, gapTo = (gx) => { const gy = M.floorHeight(w.waves, gx, a[2]) + 0.6 * r; let m = 1; for (const i of k.mesh.surfPts) m = Math.min(m, Math.hypot(b.x[3 * i] - gx, b.x[3 * i + 1] - gy, b.x[3 * i + 2] - a[2]) - r); return [m, gy]; };
  let gx = a[0]; while (gapTo(gx)[0] < 0.008) gx += 0.001; const g = Array.from(w.grains); g.push(gx, gapTo(gx)[1], a[2], r); w.grains = new Float32Array(g); }
if (process.env.DEBUG) { let mx = -1, my = 1, MY = -1; for (let i = 0; i < n; i++) { mx = Math.max(mx, b.x[3 * i] - w.start[0]); } const G = w.grains, q = G.length - 4; console.log('front x', mx.toFixed(3), 'grain x', (G[q] - w.start[0]).toFixed(3), 'y', (G[q + 1] - b.x[1]).toFixed(3), 'r', G[q + 3], 'z off', (G[q + 2] - a[2]).toFixed(3), 'grains', G.length / 4, 'R', crawl.R); }
let inv = 0, streak = 0, longest = 0, gripT = 0;
for (let s = 0; s < secs / dt; s++) {
  crawl.probe = true; crawl.interest = process.env.TOWARD ? [1, 0] : null;
  if (crawl.step(dt, b.x, w)) { b.B.set(crawl.B); b.adjR.set(crawl.adjR); }
  b.hold.k.fill(0); b.hold.kt.fill(0); crawl.springs(b.hold.k, b.hold.kt);
  b.step(dt, 10);
  inv = Math.max(inv, b.inverted); streak = b.inverted > 0 ? streak + dt : 0; longest = Math.max(longest, streak);
  if (crawl.probeState === 'gripping a grain') gripT += dt;
  if (process.env.DEBUG && s % 30 === 0) { const G = w.grains, q = G.length - 4; let mg = 1; for (const i of k.mesh.surfPts) mg = Math.min(mg, Math.hypot(b.x[3 * i] - G[q], b.x[3 * i + 1] - G[q + 1], b.x[3 * i + 2] - G[q + 2]) - G[q + 3]); if (crawl.probeState !== 'resting') console.log((s * dt).toFixed(2), crawl.probeState, 'gap to the grain', (mg * 1000).toFixed(1), 'mm', 'centre x', (cen()[0] - w.start[0]).toFixed(3)); }
  if (s % 600 === 0) console.log(`t ${(s * dt).toFixed(0)}s  ${crawl.probeState}  probes ${crawl.probes} holds ${crawl.holds} glue ${crawl.glue.size}`);
}
const p = cen(), drift = Math.hypot(p[0] - a[0], p[2] - a[2]);
console.log(`probes ${crawl.probes}, holds ${crawl.holds}, gripping a grain ${gripT.toFixed(1)} s; drifted ${(drift * 100).toFixed(1)} cm; inverted most ${inv}, longest ${longest.toFixed(2)} s`);
c.ok('it feels about at rest (≥ 1 probe every 6 s)', crawl.probes >= secs / 6, crawl.probes);
c.ok('some probes find something to hold', crawl.holds > 0, crawl.holds);
c.ok('probing is not crawling: its middle stays within 6 cm (a grip tugs it a little)', drift < 0.06, drift);
c.ok('inversions only transient (≤ 3, none longer than 0.3 s)', inv <= 3 && longest <= 0.3, `${inv}, ${longest.toFixed(2)}`);
c.done();
