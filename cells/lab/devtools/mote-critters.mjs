// Mote's wild things, without a page: the creature left still on the classical solver among them for a while. Do
// they come, does the predator bite, do phages latch, does it stay whole and finite? (node mote-critters.mjs [secs])
import { build } from 'esbuild';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './critters'; export * from './creature'; export * from './world'; export * from './nedo'; export { Ball } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const secs = Number(process.argv[2] ?? 40), c = checks();
const k = M.makeCreature(7, 0.02), w = M.makeWorld(7), n = k.mesh.n;
const b = new M.Ball(k.mesh, M.MATTER); b.world = w; b.gravity = -M.PHYS.gravity; b.drag = M.PHYS.drag;
b.hold = { k: new Float64Array(n), kt: new Float64Array(3 * n) };
for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) b.x[3 * i + q] = k.mesh.rest[3 * i + q] + w.start[q];
w.near(w.start[0], w.start[2], true);
const cr = new M.Critters(w, k, 7), ev = {}, dt = 1 / 120;
M.CRITTERS.predatorAfter = 2;
let inv = 0, finite = true, maxN = 0;
for (let s = 0; s < secs / dt; s++) {
  cr.tick(dt, b.x, (e) => { ev[e.kind] = (ev[e.kind] ?? 0) + 1; });
  b.hold.k.fill(0); b.hold.kt.fill(0); cr.springs(b.x, b.hold.k, b.hold.kt);
  b.step(dt, 10);
  inv = Math.max(inv, b.inverted); maxN = Math.max(maxN, cr.list.length);
  if (!b.x.every(Number.isFinite) || !cr.inst.every(Number.isFinite)) { finite = false; break; }
  if (s % 1200 === 0) console.log(`t ${(s * dt).toFixed(0)}s  critters ${cr.list.map((q) => q.kind[0] + ':' + q.state).join(' ')}  vigour ${cr.vigour.toFixed(2)}  latched ${cr.latched}`);
}
console.log('events', ev, 'most at once', maxN, 'vigour', cr.vigour.toFixed(2));
c.ok('finite throughout', finite);
c.ok('they come (prey, a predator, phages)', ['prey', 'predator', 'phage'].every((kd) => cr.list.some((q) => q.kind === kd)) || maxN > 10, maxN);
c.ok('left still, it gets bitten or latched', (ev.bitten ?? 0) + (ev.latched ?? 0) > 0, JSON.stringify(ev));
c.ok('whole: at most a few tetrahedra inside out for a moment (≤ 3), none at the end', inv <= 3 && b.inverted === 0, `${inv} / ${b.inverted}`);
c.done();
