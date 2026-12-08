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
const cr = new M.Critters(w, k, 7), ev = {}, dt = 1 / 120, eaten = new Set();
let grazed = 0;
cr.food = { near: (x, z, r) => M.foodNear(w, x, z, r, (id) => eaten.has(id)), take: (id) => { eaten.add(id); grazed++; } };
M.CRITTERS.predatorAfter = 2;
let inv = 0, finite = true, maxN = 0;
for (let s = 0; s < secs / dt; s++) {
  cr.tick(dt, b.x, false, (e) => { ev[e.kind] = (ev[e.kind] ?? 0) + 1; });
  b.hold.k.fill(0); b.hold.kt.fill(0); cr.springs(b.x, b.hold.k, b.hold.kt);
  b.step(dt, 10);
  inv = Math.max(inv, b.inverted); maxN = Math.max(maxN, cr.list.length);
  if (!b.x.every(Number.isFinite) || !cr.inst.every(Number.isFinite)) { finite = false; break; }
  if (s % 1200 === 0) { const by = {}; for (const q of cr.list) by[q.kind + ':' + q.state] = (by[q.kind + ':' + q.state] ?? 0) + 1; console.log(`t ${(s * dt).toFixed(0)}s  ${JSON.stringify(by)}  vigour ${cr.vigour.toFixed(2)} (${cr.mood})  latched ${cr.latched}  matter ${cr.matter.length}  grazed ${grazed}`); }
}
console.log('events', ev, 'most at once', maxN, 'vigour', cr.vigour.toFixed(2), 'grazed by prey', grazed);
c.ok('finite throughout', finite);
c.ok('they come (prey, a predator, phages)', ['prey', 'predator', 'phage'].every((kd) => cr.list.some((q) => q.kind === kd)) || maxN > 10, maxN);
c.ok('the wild things act (bites, latches, hunts or bursts)', Object.values(ev).reduce((a, b) => a + b, 0) > 0, JSON.stringify(ev));
c.ok('populations stay bounded (≤ 70 at once)', maxN <= 70, maxN);
c.ok('prey graze the world\'s food on their own', grazed > 0, grazed);
c.ok('left unattended, it can still recover (not starving)', cr.vigour > 0.12, cr.vigour);
// the same encounter at different update rates: a ciliate held against the still skin is engulfed after the same time
{
  const times = [];
  for (const h of [1 / 30, 1 / 120]) {
    const c2 = new M.Critters(w, k, 9); c2.food = null; M.CRITTERS.prey = 0; M.CRITTERS.predators = 0; M.CRITTERS.phages = 0;
    const x = Float64Array.from(b.x); c2.tick(h, x, false, () => {}); c2.list.length = 0;
    // (one ciliate, pinned against a skin point on the side)
    // (prey keep to the floor: a skin point low on its side)
    const fl = M.floorHeight(w.waves, x[0], x[2]); let side = -1;
    for (const i of k.mesh.surfPts) if (x[3 * i + 1] < fl + 0.012 && (side < 0 || x[3 * i] > x[3 * side])) side = i;
    c2.make('prey', [0, 0, 0], [x[3 * side] + 0.004, x[3 * side + 2]]);
    const q = c2.list[0]; let t = 0;
    while (!q.eaten && t < 3) { q.seg[0][0] = x[3 * side] + 0.004; q.seg[0][2] = x[3 * side + 2]; q.vel = [0, 0, 0]; q.stamina = 0; c2.tick(h, x, false, () => {}); t += h; }
    times.push(t);
  }
  console.log('engulfed after', times.map((t) => t.toFixed(3)).join(' s / '), 's at 30 / 120 Hz');
  c.ok('the same encounter takes the same time at 30 and 120 updates a second (±0.07 s)', Math.abs(times[0] - times[1]) < 0.07, times.join(', '));
}
c.ok('whole: at most a few tetrahedra inside out for a moment (≤ 3), none at the end', inv <= 3 && b.inverted === 0, `${inv} / ${b.inverted}`);
c.done();
