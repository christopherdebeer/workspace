// Mote's crawling, without a page: on a flat floor (no grains), the classical solver, the controller asked to go +x;
// how far its middle goes, and whether it stays whole. (node cells/lab/devtools/mote-crawl.mjs [seconds] [h])
import { build } from 'esbuild';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './crawl'; export * from './creature'; export * from './world'; export * from './mesh'; export { Ball, FLOOR } from './solver'; export { PHYS } from './nedo';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const secs = Number(process.argv[2] ?? 8), h = Number(process.argv[3] ?? 0.02);
const c = checks();
const k = M.makeCreature(7, h), w = M.makeWorld(7);
if (process.env.MU) M.FLOOR.mu = Number(process.env.MU);
if (process.env.DRAG) M.PHYS.drag = Number(process.env.DRAG);
for (const key of Object.keys(M.CRAWL)) if (process.env['C_' + key]) M.CRAWL[key] = key === 'gait' ? process.env.C_gait : Number(process.env['C_' + key]);
if (M.ROLL) for (const key of Object.keys(M.ROLL)) if (process.env['R_' + key]) M.ROLL[key] = Number(process.env['R_' + key]);
w.near = () => false; w.grains = new Float32Array(0);
const b = new M.Ball(k.mesh, M.MATTER); b.world = w; b.gravity = -M.PHYS.gravity; b.drag = M.PHYS.drag;
const hold = { k: new Float64Array(k.mesh.n), kt: new Float64Array(3 * k.mesh.n) }; b.hold = hold;
const s0 = [0, M.floorHeight(w.waves, 0, 0) + 0.09, 0];
const S = Number(process.env.SCALE ?? 1); b.setScale(S); b.B.set(b.B.map((v) => v / S)); b.adjR.set(b.adjR.map((v) => v / S));
for (let i = 0; i < k.mesh.n; i++) for (let q = 0; q < 3; q++) b.x[3 * i + q] = k.mesh.rest[3 * i + q] * S + s0[q] + (q === 1 ? 0.09 * (S - 1) : 0);
const cen = () => { const r = [0, 0, 0]; for (let i = 0; i < k.mesh.n; i++) for (let q = 0; q < 3; q++) r[q] += b.x[3 * i + q] / k.mesh.n; return r; };
const dt = 1 / 120;
for (let s = 0; s < 120; s++) b.step(dt, 10); // settle
const crawl = new M.Crawl(k), a = cen(); crawl.scale = S;
let inv = 0, streak = 0, longest = 0, turn = 0, ang = null;
const tp = k.mesh.surfPts[0];
const drive = process.env.DRIVE ? JSON.parse(process.env.DRIVE) : [1, 0];
for (let s = 0; s < secs / dt; s++) {
  crawl.drive = drive;
  if (crawl.step(dt, b.x, w)) { b.B.set(crawl.B); b.adjR.set(crawl.adjR); }
  hold.k.fill(0); hold.kt.fill(0); crawl.springs(hold.k, hold.kt);
  b.step(dt, 10);
  { const p = cen(), sx = (b.x[3 * tp] - p[0]) * drive[0] + (b.x[3 * tp + 2] - p[2]) * drive[1], a2 = Math.atan2(b.x[3 * tp + 1] - p[1], sx); if (ang !== null) { let d = a2 - ang; d = Math.atan2(Math.sin(d), Math.cos(d)); turn -= d; } ang = a2; }
  inv = Math.max(inv, b.inverted); streak = b.inverted > 0 ? streak + dt : 0; longest = Math.max(longest, streak);
  if (process.env.PHASES) { const u = ((s * dt) % 1.0); for (const k of [0, 0.45, 0.48, 0.74, 0.78]) if (u >= k && u - dt < k) { const p = cen(); console.log(`  cycle ${Math.floor(s * dt)} u ${k}  mid ${((p[0] - a[0]) * 1000).toFixed(1)} mm  glue ${crawl.glue.size}`); } }
  if (process.env.TRACE && s % 12 === 0 && s < 420) { let lo = 1e9, hi = -1e9; for (let i = 0; i < k.mesh.n; i++) { lo = Math.min(lo, b.x[3 * i]); hi = Math.max(hi, b.x[3 * i]); } const p = cen(); console.log(`  ${(s * dt).toFixed(2)} back ${(lo - a[0]).toFixed(3)} front ${(hi - a[0]).toFixed(3)} mid ${(p[0] - a[0]).toFixed(3)} len ${(hi - lo).toFixed(3)} glue ${crawl.glue.size} slips ${crawl.slips}`); }
  if (s % 120 === 0) { const p = cen(); if (crawl.speed !== undefined) process.stdout.write(`v ${(crawl.speed * 100).toFixed(1)} cm/s  `); console.log(`t ${(s * dt).toFixed(1)}s  x ${(p[0] - a[0]).toFixed(3)}  z ${(p[2] - a[2]).toFixed(3)}  glue ${crawl.glue.size}  explores ${crawl.explores}  slips ${crawl.slips}  residual ${b.residual.toFixed(3)}`); }
}
const p = cen(), along = (p[0] - a[0]) * drive[0] + (p[2] - a[2]) * drive[1];
console.log('turned', (turn / 6.283).toFixed(2), 'times forward (one skin point about the middle)');
console.log('moved along the drive', along.toFixed(3), 'm in', secs, 's; across', ((p[2] - a[2]) * drive[0] - (p[0] - a[0]) * drive[1]).toFixed(3));
c.ok('it crawls the way it is asked, unaided (≥ 2 cm/s)', along / secs > 0.02, along / secs);
console.log('inverted: most at once', inv, ', longest stretch', longest.toFixed(2), 's');
c.ok('inversions only transient (≤ 3 at once, none longer than 0.3 s)', inv <= 3 && longest <= 0.3, `${inv}, ${longest.toFixed(2)} s`);
// settle: the drive taken away, it finishes and rests
crawl.drive = null;
for (let s = 0; s < 3 / dt; s++) { if (crawl.step(dt, b.x, w)) { b.B.set(crawl.B); b.adjR.set(crawl.adjR); } hold.k.fill(0); hold.kt.fill(0); crawl.springs(hold.k, hold.kt); b.step(dt, 10); }
c.ok('let go, it finishes its cycle and rests', crawl.state === 'still' && crawl.glue.size === 0, crawl.state);
c.done();
