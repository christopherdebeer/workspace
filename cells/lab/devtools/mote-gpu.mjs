// Mote's GPU solver against its CPU reference: the same creature dropped in the same world, step by step, on WebGPU
// (SwiftShader in headless Chromium) and in plain JavaScript; positions, residuals and the step size should agree.
// (node cells/lab/devtools/mote-gpu.mjs [h] [steps] [nedo|tiny] [skin]; skin: the liquid body, its skin's pull taken on
// the GPU by its own kernel and on the CPU by flow.ts's Flow.skin into the hold)
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const entry = `
import { GpuNedo } from './gpu'; import { CpuNedo, parseWeights, PHYS } from './nedo'; import { parseTiny, TINY } from './tiny';
import { makeCreature, MATTER } from './creature'; import { makeWorld } from './world'; import { FLOW, Flow, Ooze } from './flow';
window.go = async (h, steps, net, skin) => {
  const w = net === 'tiny' ? parseTiny(await (await fetch('/tiny_nedo_v2.bin')).arrayBuffer()) : parseWeights(await (await fetch('/nedo.bin')).arrayBuffer()), it = net === 'tiny' ? TINY.iterations : PHYS.iterations, c = makeCreature(7, h, skin), world = makeWorld(7), mat = skin ? { ...MATTER, E: FLOW.E, nu: FLOW.netNu } : MATTER;
  const d = await (await navigator.gpu.requestAdapter()).requestDevice();
  d.pushErrorScope('validation'); const g = new GpuNedo(d, c, world, w, mat, skin ? { gamma: FLOW.gamma, k: FLOW.skinK } : undefined);
  let err = await d.popErrorScope(); if (err) return 'validation: ' + err.message;
  const at = world.start, cpu = new CpuNedo(c, world, w, mat); cpu.place(at); g.place(at);
  const fl = new Flow(c.mesh);
  const out = [];
  for (let s = 0; s < steps; s++) {
    if (skin) { cpu.hold.k.fill(0); cpu.hold.kt.fill(0); fl.skin(cpu.x, cpu.hold.k, cpu.hold.kt, 1, cpu.v, PHYS.dt); g.press = fl.p; }
    cpu.step(it); g.run(1, it);
    await d.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r, 30));
    let m = 0; for (let i = 0; i < 3 * c.mesh.n; i++) m = Math.max(m, Math.abs(cpu.x[i] - g.x[i]));
    out.push({ s, diff: m, cpu: [cpu.residualStart, cpu.residual], gpu: [g.residualStart, g.residual], ls: [cpu.logScale[0], g.logScale[0]] });
  }
  return out;
};
// the liquid body's rest shapes changed on the GPU (its shape kernel: the flow and the ooze) against flow.ts on the CPU
window.shape = async (h, net, reaching) => {
  const w = net === 'tiny' ? parseTiny(await (await fetch('/tiny_nedo_v2.bin')).arrayBuffer()) : parseWeights(await (await fetch('/nedo.bin')).arrayBuffer()), it = net === 'tiny' ? TINY.iterations : PHYS.iterations, c = makeCreature(7, h, true), world = makeWorld(7), mat = { ...MATTER, E: FLOW.E, nu: FLOW.netNu };
  // (stretched past the yield: every tetrahedron's rest shape B · diag(1.15, 1, 1/1.15))
  for (let t = 0; t < c.mesh.nt; t++) for (let r = 0; r < 3; r++) { c.B[9 * t + 3 * r] *= 1.15; c.B[9 * t + 3 * r + 2] /= 1.15; }
  const d = await (await navigator.gpu.requestAdapter()).requestDevice();
  d.pushErrorScope('validation'); const g = new GpuNedo(d, c, world, w, mat, { gamma: FLOW.gamma, k: FLOW.skinK });
  const err = await d.popErrorScope(); if (err) return 'validation: ' + err.message;
  const at = world.start, cpu = new CpuNedo(c, world, w, mat); cpu.place(at); g.place(at);
  cpu.step(it); g.run(1, it); await d.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r, 30));
  const fl = new Flow(c.mesh), oz = new Ooze(c.mesh, c.mesh.R), dt = 4 * PHYS.dt, k = new Float64Array(c.mesh.n), kt = new Float64Array(3 * c.mesh.n);
  oz.dir = [0.6, 0.8]; oz.t = reaching ? 0 : 0.6 * 1.6;
  const B0 = Float64Array.from(c.B);
  // (both from the GPU's positions, the ones its kernel will see: the first step has them millimetres apart already)
  cpu.x.set(g.x);
  // (the GPU's kernel: the flow first, then the reshaping, from the positions it has; the CPU's the same, in order)
  fl.flow(cpu.x, c.B, c.adjR, c.adjStart, dt);
  oz.step(dt, cpu.x, c.B, c.adjR, c.adjStart, k, kt, () => 1);
  const L = oz.last;
  g.shapeStep = { a: Math.min(1, dt / FLOW.tau), ooze: { del: L.rate * dt, reaching: L.reaching, centre: L.centre, d: oz.dir, R: oz.R } };
  g.run(0, it); await d.queue.onSubmittedWorkDone();
  const gb = await g.readShape();
  let worst = 0, moved = 0, scale = 0;
  for (let t = 0; t < c.mesh.nt; t++) {
    let dc = 0, dg = 0, sc = 0;
    for (let q = 0; q < 9; q++) { const o = 9 * t + q; dc = Math.max(dc, Math.abs(c.B[o] - B0[o])); dg = Math.max(dg, Math.abs(gb[o] - c.B[o])); sc = Math.max(sc, Math.abs(c.B[o])); }
    if (dc > 1e-6 * sc) moved++;
    worst = Math.max(worst, dg / sc); scale = Math.max(scale, dc / sc);
  }
  return { nt: c.mesh.nt, moved, change: scale, worst, reaching: L.reaching, xdiff: Math.max(...Array.from(cpu.x, (v, i) => Math.abs(v - g.x[i]))) };
};`;
const js = (await build({ stdin: { contents: entry, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const browser = await chromium.launch({ executablePath: (await import('node:fs')).existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader'] });
const page = await browser.newPage();
await page.route('https://mote.test/**', (r) => {
  const u = r.request().url();
  if (u.endsWith('tiny_nedo_v2.bin')) return r.fulfill({ body: readFileSync(new URL('../static/mote/tiny_nedo_v2.bin', import.meta.url)) });
  if (u.endsWith('nedo.bin')) return r.fulfill({ body: readFileSync(new URL('../static/mote/nedo.bin', import.meta.url)) });
  if (u.endsWith('x.js')) return r.fulfill({ body: js, contentType: 'text/javascript' });
  return r.fulfill({ body: '<script src="/x.js"></script>', contentType: 'text/html' });
});
await page.goto('https://mote.test/');
const net = process.argv[4] ?? 'nedo', skin = process.argv[5] === 'skin', shapeMode = process.argv[5] === 'shape';
console.log('network:', net, skin ? '(liquid body, skin on the GPU)' : '');
if (shapeMode) {
  const c = checks();
  for (const reaching of [true, false]) {
    const r = await page.evaluate(([h, n, re]) => window.shape(h, n, re), [Number(process.argv[2] ?? 0.03), net, reaching]);
    console.log(reaching ? 'reaching' : 'pulling', JSON.stringify(r));
    c.ok(`the GPU's shape kernel builds (${reaching ? 'reaching' : 'pulling'})`, typeof r === 'object', r);
    if (typeof r === 'object') {
      c.ok('it changes the rest shapes (most tetrahedra flowed or reshaped)', r.moved > r.nt / 2, r.moved);
      c.ok('as the CPU does: each B within 1e-4 of its size (the change itself ~1e-2)', r.worst < 1e-4, r.worst);
    }
  }
  await browser.close(); c.done(); process.exit(0);
}
const res = await page.evaluate(([h, s, n, k]) => window.go(h, s, n, k), [Number(process.argv[2] ?? 0.03), Number(process.argv[3] ?? 5), net, skin]);
await browser.close();
const c = checks();
c.ok('the GPU solver builds and runs without a validation error', Array.isArray(res), res);
if (Array.isArray(res)) {
  for (const r of res) console.log(`  step ${r.s}: |Δx| ${(r.diff * 1e6).toFixed(1)} µm · residual cpu ${r.cpu.map((v) => v.toExponential(2))} gpu ${r.gpu.map((v) => v.toExponential(2))} · log step ${r.ls.map((v) => v.toFixed(2))}`);
  // (the liquid body, falling out of balance at the start, is chaotic under the network: two CPU runs 0.1 µm apart
  //  are 200 µm apart in six steps, so only the first step can agree closely; the rest are checked as residuals)
  if (skin) c.ok('the first step agrees within 1 µm (the skin and pressure kernel as Flow.skin)', res[0].diff < 1e-6, res[0].diff);
  else c.ok('positions agree within 20 µm every step', res.every((r) => r.diff < 2e-5), res.map((r) => r.diff));
  // (late in a settle the residual is micronewtons, where float32 noise is as big as it: a factor of ten there)
  c.ok('each step\'s residual cut at least fivefold on the GPU, and ending within ×10 of the CPU\'s', res.every((r) => r.gpu[1] < r.gpu[0] / 5 && r.gpu[1] / r.cpu[1] < 10 && r.cpu[1] / r.gpu[1] < 10), res.map((r) => [r.cpu[1], r.gpu[1]]));
  c.ok('the step size learnt alike (within 1 in log)', res.every((r) => Math.abs(r.ls[0] - r.ls[1]) < 1), res.map((r) => r.ls));
}
c.done();
