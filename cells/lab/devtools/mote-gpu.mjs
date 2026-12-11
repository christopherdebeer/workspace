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
import { makeCreature, MATTER } from './creature'; import { makeWorld } from './world'; import { FLOW, Flow } from './flow';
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
const net = process.argv[4] ?? 'nedo', skin = process.argv[5] === 'skin';
console.log('network:', net, skin ? '(liquid body, skin on the GPU)' : '');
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
