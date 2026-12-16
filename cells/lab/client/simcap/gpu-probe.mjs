// SIMCAP · GPU training probe (2026-12-16): how fast could the single-sensor sequence model train in this browser?
// On button press it loads TensorFlow.js 4.22.0 with its WebGPU backend (vendored in the experiment's assets, fetched
// only then), and times, on this device:
//   1. matrix-multiply throughput (n = 1024, 2048): the ceiling a hand-written fused kernel could approach
//   2. the cost of one small dependent operation at the model's real shape (24×192 by 192×576, chained): what a
//      timestep-by-timestep recurrent network pays per step
//   3. training steps of the benchmark model's shape (dense 10→128→128, GRU 192 ×2, dense → 44; Adam, MSE) at batch 24
//      (as trained) and 256, on crops of 10–100 steps, projected (a line through step time against crop length) to
//      750-step crops and one epoch of benchmark v1 sizing (1.35 M sample-timesteps)
// The reference is PyTorch on one CPU core in the research container: 87 s per epoch for the same model and data.
// Each stage syncs with the GPU often and frees its memory; the view's own rendering pauses while the probe runs.
// Batch 256 is skipped when a batch-24 step already takes over 10 s (a software or very slow GPU). `?probe=quick` runs
// tiny sizes, to test the flow. Results are text, to copy back into a conversation. Nothing is sent anywhere.

const TFJS = 'tfjs-4.22.0.min.js', WEBGPU = 'tfjs-backend-webgpu-4.22.0.min.js';
const CPU_EPOCH_S = 87, EPOCH_SAMPLE_STEPS = 75 * 24 * 750;

export const gpuProbeSection = `<section class="gpuprobe"><style>.gpuprobe button:disabled{opacity:.4;cursor:default}</style><h3>GPU training probe</h3>
  <p class="hint">Times model training on this device's GPU (WebGPU, through TensorFlow.js) and projects one training epoch of the learned estimator, against 87 s on one CPU core in the research container. Loads about 1.4 MB once; takes a minute or two; nothing leaves the page.</p>
  <div class="seg" role="group" aria-label="GPU probe"><button type="button" data-probe="run">Run probe</button><button type="button" data-probe="copy" disabled>Copy results</button></div>
  <button type="button" data-probe="forget" hidden style="margin-top:6px;font-size:11px">Forget skips</button>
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
  const w = tf.matMul(a, b); await w.data(); w.dispose();          // warm (shader compile)
  const t0 = now(); let c = a;
  for (let k = 0; k < reps; k++) {
    const next = tf.matMul(c, b); if (c !== a) c.dispose(); c = tf.div(next, n); next.dispose();
    if (k % 4 === 3) await c.data();                               // (a sync now and then: no long unsynchronised queue)
  }
  await c.data(); const s = (now() - t0) / 1000; tf.dispose([a, b, c]);
  return {n, reps, gflops: 2 * n ** 3 * reps / s / 1e9, seconds: s};
}

async function chainedSmall(tf, reps, tick) {
  const w1 = tf.randomNormal([192, 576], 0, .05), w2 = tf.randomNormal([576, 192], 0, .05); let x = tf.randomNormal([24, 192]);
  // (relu, not tanh: the same cost, one shader fewer to compile; a sync every 25 steps, as a training loop would have)
  const step = (v) => tf.tidy(() => tf.relu(tf.matMul(tf.relu(tf.matMul(v, w1)), w2)));
  for (let k = 0; k < 10; k++) { const y = step(x); x.dispose(); x = y; } await x.data();
  let t = 0;
  for (let k = 0; k < reps; k += 25) {
    const t0 = now(); for (let j = k; j < Math.min(reps, k + 25); j++) { const y = step(x); x.dispose(); x = y; } await x.data(); t += now() - t0;
    tick?.(Math.min(reps, k + 25));
  }
  tf.dispose([w1, w2, x]);
  return {reps, opsPerRep: 4, microsecondsPerOp: t / 1000 / reps / 4 * 1e6, syncEvery: 25};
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

// A crash (iOS ends the tab, or the browser's GPU process) cannot be caught, so progress is saved on this device as it
// goes: after a reload the sheet shows what had run and the stage it stopped in, ready to copy, and the next run skips
// every stage that has stopped a run before ("Forget" clears that).
const KEY = 'simcap-gpu-probe', SKIP = 'simcap-gpu-probe-skip';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  drop(k) { try { localStorage.removeItem(k); } catch {} },
};

/** hooks: {onStart(), onEnd()} — the view pauses its own rendering while the probe has the GPU */
export function wireGpuProbe(sheetEl, assets = '', hooks = {}) {
  const run = sheetEl.querySelector('[data-probe="run"]'), copy = sheetEl.querySelector('[data-probe="copy"]'), forget = sheetEl.querySelector('[data-probe="forget"]'), out = sheetEl.querySelector('.probeout');
  if (!run) return;
  let lines = [], res = null, stage = '';
  const show = () => { out.hidden = !lines.length; out.textContent = lines.join('\n'); out.scrollTop = out.scrollHeight; };
  const save = (done = false) => store.set(KEY, {lines, res, stage, done});
  const say = (s) => { lines.push(s); show(); save(); };
  const skips = () => store.get(SKIP) ?? [];
  const paintForget = () => { const k = skips(); forget.hidden = !k.length; forget.textContent = `Forget skips (${k.join(', ')})`; };
  const finish = () => { out.dataset.result = lines.join('\n'); copy.disabled = !lines.length; };

  // (a run that never finished: the page was reloaded inside a stage)
  const prev = store.get(KEY);
  if (prev && !prev.done && prev.lines?.length) {
    lines = [...prev.lines, '', `⚠ the page reloaded during stage "${prev.stage}" (likely the browser ended the tab or its GPU process); later runs skip it`, '', JSON.stringify({...prev.res, crashedIn: prev.stage})];
    if (prev.stage && !skips().includes(prev.stage)) store.set(SKIP, [...skips(), prev.stage]);
    store.set(KEY, {...prev, done: true, lines}); show(); finish();
  }
  paintForget();
  forget.onclick = () => { store.drop(SKIP); paintForget(); };

  run.onclick = async () => {
    run.disabled = true; copy.disabled = true; lines = []; hooks.onStart?.();
    const quick = new URLSearchParams(location.search).get('probe') === 'quick', t00 = now(), skip = skips();
    res = {probe: 'simcap-gpu-probe-3', quick, date: new Date().toISOString(), userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency ?? null, cpuEpochS: CPU_EPOCH_S, skipped: skip, memory: {}};
    let tf = null;
    const stageRun = async (name, fn) => {
      if (skip.includes(name)) { say(`${name}: skipped (it stopped an earlier run)`); return; }
      stage = name; save(); await new Promise((r) => setTimeout(r, 50));
      await fn();
      if (tf) { res.memory[name] = Math.round(tf.memory().numBytes / 2 ** 20); }
      stage = ''; save();
    };
    try {
      say('SIMCAP GPU training probe'); say(navigator.userAgent);
      if (skip.length) say(`skipping: ${skip.join(', ')}`);
      res.gpu = await adapterInfo();
      say(`WebGPU: ${res.gpu.webgpu ? (res.gpu.adapter === null ? 'no adapter' : [res.gpu.vendor, res.gpu.architecture, res.gpu.device, res.gpu.description].filter(Boolean).join(' · ') || 'adapter (no details)') : 'not available'}${res.gpu.fallback ? ' (software fallback)' : ''}`);
      await stageRun('load', async () => {
        say('loading TensorFlow.js…');
        if (!window.tf) await script(assets + TFJS);
        tf = window.tf;
        if (res.gpu.webgpu && res.gpu.adapter !== null) { if (!tf.findBackend('webgpu')) await script(assets + WEBGPU); }
        let backend = null; for (const b of ['webgpu', 'webgl', 'cpu']) { try { if (await tf.setBackend(b)) { backend = b; break; } } catch {} }
        await tf.ready(); res.backend = backend; say(`backend: ${backend} (tfjs ${tf.version.tfjs})`);
        if (backend === 'cpu') say('no GPU backend: the numbers below are the browser CPU fallback');
      });
      if (!tf) throw Error('TensorFlow.js not loaded');
      res.matmul = [];
      for (const [n, reps] of quick ? [[128, 2]] : [[1024, 16], [2048, 8]])
        await stageRun(`matmul${n}`, async () => { const r = await matmulRate(tf, n, reps); res.matmul.push(r); say(`matmul ${n}×${n}: ${f(r.gflops, 0)} GFLOP/s`); });
      await stageRun('smallop', async () => {
        say('small dependent op…');
        const reps = quick ? 25 : 300;
        res.chained = await chainedSmall(tf, reps, (k) => { stage = `smallop ${k}/${reps}`; save(); });
        stage = 'smallop'; say(`small dependent op (24×192·192×576): ${f(res.chained.microsecondsPerOp, 0)} µs each`);
      });
      // training: crops of growing length, each its own saved stage (a 150-step crop ended the tab on iOS), stopping
      // when a step passes 8 s; a step costs about a + b·L, so a line through the crops that ran gives its cost at the
      // benchmark's 750 steps without running one
      res.train = [];
      for (const B of quick ? [4, 8] : [24, 256]) {
        if (B > 24 && !res.train.some((r) => r.batch === 24 && r.stepS)) { say(`batch ${B}: skipped (no batch-24 result)`); continue; }
        for (const L of quick ? [4, 8] : [10, 25, 50, 100]) {
          const last = res.train.filter((r) => r.batch === B && r.stepS).at(-1);
          if (last && last.stepS > 8) { say(`batch ${B}, ${L} steps: skipped (the last crop took ${f(last.stepS, 1)} s a step)`); break; }
          await stageRun(`train${B}x${L}`, async () => {
            const r = await trainStep(tf, B, L); res.train.push(r);
            say(`training batch ${B}, ${L}-step crops: ${f(r.stepS, 3)} s/step (first ${f(r.firstStepS, 1)} s)`);
          });
        }
        const pts = res.train.filter((r) => r.batch === B && r.stepS);
        if (pts.length >= 2) {
          const n = pts.length, mx = pts.reduce((a, r) => a + r.crop, 0) / n, my = pts.reduce((a, r) => a + r.stepS, 0) / n;
          const b = pts.reduce((a, r) => a + (r.crop - mx) * (r.stepS - my), 0) / pts.reduce((a, r) => a + (r.crop - mx) ** 2, 0), a0 = my - b * mx;
          const step750 = a0 + 750 * b, epoch = step750 * EPOCH_SAMPLE_STEPS / (B * 750);
          (res.projection ??= {})[B] = {fixedS: a0, perTimestepMs: b * 1000, step750S: step750, epochS: epoch, vsCpu: CPU_EPOCH_S / epoch, crops: pts.map((r) => r.crop)};
          say(`  batch ${B}: ${f(b * 1000, 2)} ms per timestep + ${f(a0, 2)} s per step → 750-step step ≈ ${f(step750, 1)} s → one epoch ≈ ${f(epoch, 0)} s, ${f(CPU_EPOCH_S / epoch, 1)}× the CPU's 87 s`);
        }
      }
      res.seconds = (now() - t00) / 1000; say(`done in ${f(res.seconds, 0)} s.`);
    } catch (e) { res.error = String(e?.message ?? e); res.errorIn = stage; say(`error in ${stage || 'setup'}: ${res.error}`); }
    lines.push('', JSON.stringify(res)); show(); stage = ''; save(true);
    run.disabled = false; finish(); paintForget(); hooks.onEnd?.();
  };
  copy.onclick = async () => {
    const text = out.dataset.result ?? out.textContent;
    try { await navigator.clipboard.writeText(text); }
    catch { const r = document.createRange(); r.selectNodeContents(out); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); s.removeAllRanges(); }
    const was = copy.textContent; copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = was; }, 1500);
  };
}
