// SIMCAP · GPU training probe (2026-12-16): how fast could the single-sensor sequence model train in this browser?
// On button press it loads TensorFlow.js 4.22.0 with its WebGPU backend (vendored in the experiment's assets, fetched
// only then), and times, on this device:
//   1. matrix-multiply throughput (n = 1024, 2048): the ceiling a hand-written fused kernel could approach
//   2. the cost of one small dependent operation at the model's real shape (24×192 by 192×576, chained): what a
//      timestep-by-timestep recurrent network pays per step
//   3. training steps of the benchmark model's shape (dense 10→128→128, GRU 192 ×2, dense → 44; Adam, MSE) at batch 24
//      (as trained) and 256, on 150-step crops, projected to one epoch of benchmark v1 sizing (1.35 M sample-timesteps)
// The reference is PyTorch on one CPU core in the research container: 87 s per epoch for the same model and data.
// Batch 256 is skipped when a batch-24 step already takes over 10 s (a software or very slow GPU). `?probe=quick` runs
// tiny sizes, to test the flow. Results are text, to copy back into a conversation. Nothing is sent anywhere.

const TFJS = 'tfjs-4.22.0.min.js', WEBGPU = 'tfjs-backend-webgpu-4.22.0.min.js';
const CPU_EPOCH_S = 87, EPOCH_SAMPLE_STEPS = 75 * 24 * 750;

export const gpuProbeSection = `<section class="gpuprobe"><style>.gpuprobe button:disabled{opacity:.4;cursor:default}</style><h3>GPU training probe</h3>
  <p class="hint">Times model training on this device's GPU (WebGPU, through TensorFlow.js) and projects one training epoch of the learned estimator, against 87 s on one CPU core in the research container. Loads about 1.4 MB once; takes a minute or two; nothing leaves the page.</p>
  <div class="seg" role="group" aria-label="GPU probe"><button type="button" data-probe="run">Run probe</button><button type="button" data-probe="copy" disabled>Copy results</button></div>
  <pre class="probeout" hidden style="white-space:pre-wrap;font-size:11px;line-height:1.35;max-height:40vh;overflow:auto;background:rgba(0,0,0,.25);padding:8px;border-radius:8px;margin:8px 0 0"></pre></section>`;

const script = (src) => new Promise((ok, fail) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(Error(`could not load ${src}`)); document.head.append(s);
});
const now = () => performance.now();
const f = (x, d = 1) => (x == null || !isFinite(x) ? '—' : x.toFixed(d));

async function adapterInfo() {
  if (!navigator.gpu) return {webgpu: false};
  try {
    const a = await navigator.gpu.requestAdapter({powerPreference: 'high-performance'}); if (!a) return {webgpu: true, adapter: null};
    const i = a.info ?? (a.requestAdapterInfo ? await a.requestAdapterInfo() : {});
    return {webgpu: true, vendor: i.vendor || '', architecture: i.architecture || '', device: i.device || '', description: i.description || '',
      fallback: !!a.isFallbackAdapter, maxBufferMB: Math.round(a.limits.maxBufferSize / 2 ** 20), maxWorkgroupInvocations: a.limits.maxComputeInvocationsPerWorkgroup};
  } catch (e) { return {webgpu: true, error: e.message}; }
}

async function matmulRate(tf, n, reps) {
  const a = tf.randomNormal([n, n]), b = tf.randomNormal([n, n]);
  await tf.matMul(a, b).data();                                   // warm (shader compile)
  const t0 = now(); let c = a;
  for (let k = 0; k < reps; k++) { const next = tf.matMul(c, b); if (c !== a) c.dispose(); c = tf.div(next, n); next.dispose(); }
  await c.data(); const s = (now() - t0) / 1000; tf.dispose([a, b, c]);
  return {n, reps, gflops: 2 * n ** 3 * reps / s / 1e9, seconds: s};
}

async function chainedSmall(tf, reps) {
  const w1 = tf.randomNormal([192, 576], 0, .05), w2 = tf.randomNormal([576, 192], 0, .05); let x = tf.randomNormal([24, 192]);
  const step = (v) => tf.tidy(() => tf.tanh(tf.matMul(tf.tanh(tf.matMul(v, w1)), w2)));
  for (let k = 0; k < 20; k++) { const y = step(x); x.dispose(); x = y; } await x.data();
  const t0 = now(); for (let k = 0; k < reps; k++) { const y = step(x); x.dispose(); x = y; } await x.data();
  const s = (now() - t0) / 1000; tf.dispose([w1, w2, x]);
  return {reps, opsPerRep: 4, microsecondsPerOp: s / reps / 4 * 1e6};
}

async function trainStep(tf, B, L, steps = 2) {
  const m = tf.sequential({layers: [
    tf.layers.dense({inputShape: [L, 10], units: 128, activation: 'relu'}), tf.layers.dense({units: 128, activation: 'relu'}),
    tf.layers.gru({units: 192, returnSequences: true}), tf.layers.gru({units: 192, returnSequences: true}), tf.layers.dense({units: 44})]});
  m.compile({optimizer: tf.train.adam(2e-3), loss: 'meanSquaredError'});
  const x = tf.randomNormal([B, L, 10]), y = tf.randomNormal([B, L, 44]);
  let t0 = now(); await m.trainOnBatch(x, y); const first = (now() - t0) / 1000;
  t0 = now(); for (let k = 0; k < steps; k++) await m.trainOnBatch(x, y); const per = (now() - t0) / 1000 / steps;
  tf.dispose([x, y]); m.dispose();
  const epoch = per / (B * L) * EPOCH_SAMPLE_STEPS;
  return {batch: B, crop: L, firstStepS: first, stepS: per, epochS: epoch, vsCpu: CPU_EPOCH_S / epoch};
}

export function wireGpuProbe(sheetEl, assets = '') {
  const run = sheetEl.querySelector('[data-probe="run"]'), copy = sheetEl.querySelector('[data-probe="copy"]'), out = sheetEl.querySelector('.probeout');
  if (!run) return;
  let lines = [];
  const say = (s) => { lines.push(s); out.hidden = false; out.textContent = lines.join('\n'); out.scrollTop = out.scrollHeight; };
  run.onclick = async () => {
    run.disabled = true; copy.disabled = true; lines = [];
    const quick = new URLSearchParams(location.search).get('probe') === 'quick', t00 = now();
    const res = {probe: 'simcap-gpu-probe-1', quick, date: new Date().toISOString(), userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency ?? null, cpuEpochS: CPU_EPOCH_S};
    try {
      say('SIMCAP GPU training probe'); say(navigator.userAgent);
      res.gpu = await adapterInfo();
      say(`WebGPU: ${res.gpu.webgpu ? (res.gpu.adapter === null ? 'no adapter' : [res.gpu.vendor, res.gpu.architecture, res.gpu.device, res.gpu.description].filter(Boolean).join(' · ') || 'adapter (no details)') : 'not available'}${res.gpu.fallback ? ' (software fallback)' : ''}`);
      say('loading TensorFlow.js…');
      if (!window.tf) await script(assets + TFJS);
      const tf = window.tf;
      if (res.gpu.webgpu && res.gpu.adapter !== null) { if (!tf.findBackend('webgpu')) await script(assets + WEBGPU); }
      let backend = null; for (const b of ['webgpu', 'webgl', 'cpu']) { try { if (await tf.setBackend(b)) { backend = b; break; } } catch {} }
      await tf.ready(); res.backend = backend; say(`backend: ${backend} (tfjs ${tf.version.tfjs})`);
      if (backend === 'cpu') say('no GPU backend: the numbers below are the browser CPU fallback');
      res.matmul = [];
      for (const [n, reps] of quick ? [[128, 2]] : [[1024, 20], [2048, 10]]) { const r = await matmulRate(tf, n, reps); res.matmul.push(r); say(`matmul ${n}×${n}: ${f(r.gflops, 0)} GFLOP/s`); }
      res.chained = await chainedSmall(tf, quick ? 10 : 300); say(`small dependent op (24×192·192×576): ${f(res.chained.microsecondsPerOp, 0)} µs each`);
      res.train = [];
      for (const [B, L] of quick ? [[4, 8], [8, 8]] : [[24, 150], [256, 150]]) {
        if (B > 24 && res.train[0]?.stepS > 10) { say(`batch ${B}: skipped (batch 24 already takes ${f(res.train[0].stepS, 0)} s a step)`); res.train.push({batch: B, skipped: true}); continue; }
        say(`training batch ${B}, ${L}-step crops…`);
        const r = await trainStep(tf, B, L); res.train.push(r);
        say(`  ${f(r.stepS, 2)} s/step (first ${f(r.firstStepS, 1)} s) → one epoch ≈ ${f(r.epochS, 0)} s, ${f(r.vsCpu, 1)}× the CPU's 87 s`);
      }
      res.seconds = (now() - t00) / 1000; say(`done in ${f(res.seconds, 0)} s.`);
    } catch (e) { res.error = String(e?.message ?? e); say(`error: ${res.error}`); }
    say(''); say(JSON.stringify(res));
    run.disabled = false; copy.disabled = false; out.dataset.result = lines.join('\n');
  };
  copy.onclick = async () => {
    const text = out.dataset.result ?? out.textContent;
    try { await navigator.clipboard.writeText(text); }
    catch { const r = document.createRange(); r.selectNodeContents(out); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); s.removeAllRanges(); }
    const was = copy.textContent; copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = was; }, 1500);
  };
}
