// Mote's crawling under the learned solvers (CPU references of tinyNeDO and NeDO): on a flat floor, asked to go +x,
// do they stay finite and whole, how well do they converge, and how far does it get? (node mote-crawl-nets.mjs [secs] [tiny|nedo])
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './crawl'; export * from './creature'; export * from './world'; export * from './nedo'; export * from './tiny'; export { FLOOR } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const secs = Number(process.argv[2] ?? 4), kind = process.argv[3] ?? 'tiny';
const c = checks();
const k0 = M.makeCreature(7, 0.02), w = M.makeWorld(7);
w.near = () => false; w.grains = new Float32Array(0);
const k = { ...k0, B: k0.B.slice(), adjR: k0.adjR.slice() };
const file = kind === 'tiny' ? 'tiny_nedo_v2.bin' : 'nedo.bin', bin = readFileSync(new URL('../static/mote/' + file, import.meta.url));
const ab = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
const net = kind === 'tiny' ? M.parseTiny(ab) : M.parseWeights(ab), its = kind === 'tiny' ? 8 : M.PHYS.iterations;
const b = new M.CpuNedo(k, w, net, M.MATTER), n = k.mesh.n;
b.place([0, M.floorHeight(w.waves, 0, 0) + 0.09, 0]);
const cen = () => { const r = [0, 0, 0]; for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) r[q] += b.x[3 * i + q] / n; return r; };
for (let s = 0; s < 90; s++) b.step(its);
const crawl = new M.Crawl(k0), a = cen(), dt = M.PHYS.dt;
let finite = true, worst = 0, cuts = [];
for (let s = 0; s < secs / dt; s++) {
  crawl.drive = [1, 0];
  if (crawl.step(dt, b.x, w)) { k.B.set(crawl.B); k.adjR.set(crawl.adjR); }
  b.hold.k.fill(0); b.hold.kt.fill(0); crawl.springs(b.hold.k, b.hold.kt);
  b.step(its);
  if (!b.x.every(Number.isFinite)) { finite = false; break; }
  worst = Math.max(worst, b.residual); cuts.push(b.residualStart / Math.max(b.residual, 1e-12));
  if (s % 120 === 0) { const p = cen(); console.log(`t ${(s * dt).toFixed(1)}s  x ${(p[0] - a[0]).toFixed(3)}  z ${(p[2] - a[2]).toFixed(3)}  residual ${b.residual.toFixed(3)}  logScale ${b.logScale[0].toFixed(1)}  glue ${crawl.glue.size}`); }
}
cuts.sort((x, y) => x - y);
const p = cen(), along = p[0] - a[0];
console.log(kind, 'moved', along.toFixed(3), 'm in', secs, 's; median residual cut', cuts[cuts.length >> 1]?.toFixed(2), 'worst residual', worst.toFixed(3));
c.ok(`${kind}: stays finite while its rest shape changes`, finite);
c.ok(`${kind}: never diverges (residual < 1e4)`, worst < 1e4, worst);
c.ok(`${kind}: it gets somewhere (≥ 1 cm/s)`, along / secs > 0.01, along / secs);
c.done();
