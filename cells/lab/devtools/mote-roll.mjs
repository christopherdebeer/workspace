// Mote's hand, without a page: a swipe across the top of the creature, then let go (a throw). How far it goes, how
// many times it turns over, and whether it stays whole. (node mote-roll.mjs [speed m/s] [swipe s] [solver: classic|tiny])
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './hand'; export * from './creature'; export * from './world'; export * from './nedo'; export * from './tiny'; export { Ball, FLOOR } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const speed = Number(process.argv[2] ?? 0.8), swipe = Number(process.argv[3] ?? 0.3), kind = process.argv[4] ?? 'classic';
if (process.env.DRAG) M.PHYS.drag = Number(process.env.DRAG);
if (process.env.MU) { M.FLOOR.mu = Number(process.env.MU); M.PHYS.friction = Number(process.env.MU); }
for (const k of Object.keys(M.HAND)) if (process.env['H_' + k]) M.HAND[k] = Number(process.env['H_' + k]);
const c = checks();
// (SCALE: grown or shrunk; the swipe is the same on the screen, so its speed in the world goes with the size)
const SC = Number(process.env.SCALE ?? 1);
const k = M.makeCreature(7, 0.02), w = M.makeWorld(7), n = k.mesh.n;
// (ROUND=f: its rest shape stretched by f in height, toward round; the elastic rest from it, as makeCreature builds it)
if (process.env.ROUND) { const f = Number(process.env.ROUND), r = k.mesh.rest; for (let i = 0; i < n; i++) r[3 * i + 1] *= f; if (M.restMatrices) k.B = M.restMatrices(k.mesh); }
w.near = () => false; w.grains = new Float32Array(0);
if (process.env.FLAT) w.waves.fill(0); // (FLAT=1: a level floor)
const dt = M.PHYS.dt, at = [0, M.floorHeight(w.waves, 0, 0) + 0.09, 0];
let S;
if (kind === 'classic') {
  const b = new M.Ball(k.mesh, M.MATTER); b.world = w; b.gravity = -M.PHYS.gravity; b.drag = M.PHYS.drag;
  b.hold = { k: new Float64Array(n), kt: new Float64Array(3 * n) };
  if (process.env.FEET) { // (FEET=0..1: how far its feet have grown, as the page sets them: the rest shape, and each point's rows from it, as crawl.ts does)
    const B = M.grownShape(k, Number(process.env.FEET)), T = k.mesh.tets, fill = k.adjStart.slice(0, n), R = b.adjR;
    b.B.set(B);
    for (let t = 0; t < k.mesh.nt; t++) for (let q = 0; q < 4; q++) {
      const e = fill[T[4 * t + q]]++, o = 9 * t;
      if (q === 0) for (let c = 0; c < 3; c++) R[3 * e + c] = -(B[o + c] + B[o + 3 + c] + B[o + 6 + c]);
      else for (let c = 0; c < 3; c++) R[3 * e + c] = B[o + 3 * (q - 1) + c];
    }
  }
  b.setScale(SC); b.B.set(b.B.map((v) => v / SC)); b.adjR.set(b.adjR.map((v) => v / SC));
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) b.x[3 * i + q] = k.mesh.rest[3 * i + q] * SC + at[q] + (q === 1 ? 0.09 * (SC - 1) : 0);
  S = { x: b.x, hold: b.hold, step: () => b.step(dt, 10), inv: () => b.inverted };
} else {
  const bin = readFileSync(new URL('../static/mote/tiny_nedo_v2.bin', import.meta.url));
  const b = new M.CpuNedo(k, w, M.parseTiny(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), M.MATTER);
  b.place(at);
  S = { get x() { return b.x; }, hold: b.hold, step: () => b.step(8), inv: () => 0 };
}
for (let s = 0; s < 90; s++) S.step();
const cen = () => { const r = [0, 0, 0]; for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) r[q] += S.x[3 * i + q] / n; return r; };
// the turn about z: from each point's motion about the middle (Σ m r×v / Σ m r²)
let prev = Float64Array.from(S.x), roll = 0, inv = 0, clock = 0;
const spin = () => {
  const cc = cen(); let L = 0, I = 0;
  for (let i = 0; i < n; i++) { const m = k.mass[i], rx = S.x[3 * i] - cc[0], ry = S.x[3 * i + 1] - cc[1], vx = (S.x[3 * i] - prev[3 * i]) / dt, vy = (S.x[3 * i + 1] - prev[3 * i + 1]) / dt; L += m * (rx * vy - ry * vx); I += m * (rx * rx + ry * ry); }
  return L / I;
};
const hand = new M.Hand(k), a = cen(); hand.scale = SC;
// the top of it
let top = 0; for (const i of k.mesh.surfPts) if (S.x[3 * i + 1] > S.x[3 * top + 1]) top = i;
const repick = (sx, sz) => { let best = null, by = -1e9; for (const i of k.mesh.surfPts) { if (Math.hypot(S.x[3 * i] - sx, S.x[3 * i + 2] - sz) < 0.015 * SC && S.x[3 * i + 1] > by) { by = S.x[3 * i + 1]; best = [S.x[3 * i], by, S.x[3 * i + 2]]; } } return best; };
const p0 = [S.x[3 * top], S.x[3 * top + 1], S.x[3 * top + 2]];
hand.grab(0, p0, S.x, 0, 0, p0[0], p0[2]);
const HOLDS = Number(process.env.HOLD ?? 0), total = swipe + HOLDS + 5;
let maxV = 0, lastMove = 0, caught = false, vBefore = 0, vAfter = -1, tCatch = 0;
const speedNow = () => { const c1 = cen(); let vx = 0; for (let i = 0; i < n; i++) vx += (S.x[3 * i] - prev[3 * i]) / dt / n; return Math.abs(vx); };
for (let s = 0; s < total / dt; s++) {
  const t = s * dt, ms = t * 1000;
  if (t < swipe) { const fx = p0[0] + speed * SC * t; hand.move(0, [fx, p0[1], p0[2]], ms, fx, p0[2]); }
  else if (t < swipe + HOLDS) { /* (HOLD=s: the finger stays down, still, before it lets go) */ }
  else if (hand.grips.has(0)) hand.release(0, clock, ms);
  // (CATCH: a finger put down on its top a moment after the throw, and held still)
  if (process.env.CATCH && t >= swipe + 0.3 && !caught) { const cc = cen(); const p = repick(cc[0], cc[2]); if (p) { hand.grab(1, p, S.x, ms, clock, cc[0], cc[2]); caught = true; vBefore = speedNow(); tCatch = t; } }
  if (caught && t - tCatch > 0.6 && vAfter < 0) vAfter = speedNow();
  S.hold.k.fill(0); S.hold.kt.fill(0); hand.springs(S.x, dt, clock, S.hold.k, S.hold.kt, repick);
  prev = Float64Array.from(S.x);
  S.step(); clock += dt;
  if (!S.x.every(Number.isFinite)) { console.log('NaN at', t); break; }
  inv = Math.max(inv, S.inv());
  const om = spin(); roll -= om * dt; // (rolling toward +x turns it clockwise seen from +z)
  const cc = cen(), v = Math.hypot(cc[0] - (prev ? 0 : 0), 0);
  if (s % (Number(process.env.EVERY) || 60) === 0) console.log(`t ${t.toFixed(2)}  finger ${t < swipe ? (speed * SC * t).toFixed(3) : "-"}  x ${(cc[0] - a[0]).toFixed(3)}  y ${(cc[1] - a[1]).toFixed(3)}  turned ${(roll / 6.283).toFixed(2)}  ω ${om.toFixed(1)}  grips ${hand.grips.size} regrips ${hand.regrips}`);
  if (Math.abs(om) > 0.3) lastMove = t;
}
const cc = cen();
console.log(`went ${(cc[0] - a[0]).toFixed(3)} m, turned over ${(roll / 6.283).toFixed(2)} times, still turning until ${lastMove.toFixed(2)} s (let go at ${swipe}); inverted max ${inv}`);
if (process.env.CATCH) { console.log('caught: speed', vBefore.toFixed(3), '→', vAfter.toFixed(3), 'm/s, 0.6 s after the finger came down'); c.ok('a still finger arrests it (speed under a fifth)', vAfter < vBefore * 0.2 || vAfter < 0.01, `${vBefore} → ${vAfter}`); }
c.ok('a good swipe rolls it about once or twice (0.7–2.5 turns)', roll / 6.283 > 0.7 && roll / 6.283 < 2.5, roll / 6.283);
c.ok('it coasts after the throw (still turning 0.8 s later)', lastMove > swipe + 0.8, lastMove);
c.ok('whole: at most a few tetrahedra inside out for a moment (≤ 3)', inv <= 3, inv);
c.done();
