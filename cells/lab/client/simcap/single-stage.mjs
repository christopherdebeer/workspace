// SIMCAP · One sensor on the stage: one palm magnetometer + IMU, three synergy coordinates (thumb, index, grasp)
// and the IMU heading, followed by the filter in single.mjs. The hand fills the screen; the controls are in the
// glass sheet. The session, calibration and filter run in a worker (single-worker.mjs); the session starts playing
// as soon as it exists, and the estimate joins it when the filter is done.
// Defaults to the practical rig (the 12-pose routine); the exactly known rig is offered, labelled as the oracle.
import {COORDS, toFingers} from './single.mjs';
import {handPose, synergy, LAYOUTS} from './pose.mjs';
import {earthFrom} from './imu.mjs';
import {createStage, errorTint} from './stage.mjs';
import {createSheet} from './sheet.mjs';
import {run, HZ, SECONDS} from './single-worker.mjs';

const PLAY = 25;
const OPTIONS = {
  hand: [['exact', 'exact synergy'], ['tight', 'tight'], ['natural', 'natural'], ['independent', 'independent fingers'], ['measured', 'measured (daily activities)']],
  rings: [['dorsal', 'back of finger'], ['palmar', 'palm side']],
  rig: [['calibrated', '12-pose routine'], ['nominal', 'nominal, uncalibrated'], ['exact', 'known exactly (oracle)']],
  seed: [101, 102, 103, 104].map((s) => [String(s), `session ${s}`]),
  compare: [['ghost', 'Ghost'], ['split', 'Split'], ['truth', 'Truth'], ['estimate', 'Estimate']],
};
const DEFAULTS = {hand: 'natural', rings: 'dorsal', rig: 'calibrated', seed: '101', compare: 'ghost'};
const RIG_NOTE = {calibrated: 'calibrated rig', nominal: 'nominal rig', exact: 'oracle rig'};
const LEGEND = {
  ghost: '<i class="sw truth"></i>simulated truth <i class="sw ghost"></i>estimate',
  split: '<i class="sw truth"></i>truth · <i class="sw est"></i>estimate',
  truth: '<i class="sw truth"></i>simulated truth',
  estimate: '<i class="sw est"></i>estimate',
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

export function startSingleStage(doc = document) {
  const q = new URLSearchParams(location.search), preview = q.has('preview');
  const $ = (s) => doc.querySelector(s);
  const opt = Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => {
    const asked = q.get(k); return [k, asked && OPTIONS[k].some(([o]) => o === asked) ? asked : v];
  }));
  if (preview) opt.compare = 'truth';

  const stage = createStage($('#gl'), $('#xr'), {preview});
  if (!stage) { $('#nogl').hidden = false; return; }
  stage.compare(opt.compare);

  // ─── the sheet's contents ───
  const sheetEl = $('#sheet');
  const select = (k, label) => `<label class="field"><span>${label}</span><select data-k="${k}">${OPTIONS[k].map(([v, t]) => `<option value="${v}"${v === opt[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  sheetEl.querySelector('.peek').innerHTML = `
    <div class="peekrow">
      <button class="play round" type="button" aria-label="Pause"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="i-pause" d="M4 3h3v10H4zM9 3h3v10H9z"/><path class="i-play" d="M4 2.5l9.5 5.5L4 13.5z"/></svg></button>
      <div class="title"><strong>One sensor + IMU</strong><span class="status" aria-live="polite"></span></div>
      <div class="seg mini" role="group" aria-label="Compare">${OPTIONS.compare.slice(0, 2).map(([v, t]) => `<button type="button" data-compare="${v}">${t}</button>`).join('')}</div>
    </div>
    <div class="meters">${COORDS.map((n, j) => `<div class="meter" data-j="${j}"><span class="name">${n}</span><span class="bar"><i class="t"></i><i class="e"></i></span><span class="err">—</span></div>`).join('')}</div>
    <input class="scrub" type="range" min="0" max="${SECONDS * HZ - 1}" value="0" step="1" aria-label="Session time">`;
  sheetEl.querySelector('.body').innerHTML = `
    <section><h3>Scenario</h3><div class="grid2">${select('hand', 'Hand')}${select('rings', 'Rings')}${select('rig', 'Rig')}${select('seed', 'Session')}</div></section>
    <section><h3>Compare</h3><div class="seg" role="group" aria-label="Compare">${OPTIONS.compare.map(([v, t]) => `<button type="button" data-compare="${v}">${t}</button>`).join('')}</div></section>
    <section><h3>View</h3><div class="row">
      <div class="seg" role="group" aria-label="Camera">${[['palm', 'Palm'], ['back', 'Back'], ['side', 'Side'], ['home', 'Reset']].map(([v, t]) => `<button type="button" data-view="${v}">${t}</button>`).join('')}</div>
      <button type="button" class="toggle" data-toggle="xray" aria-pressed="false">X-ray</button><button type="button" class="toggle" data-toggle="bare" aria-pressed="false">Bare hand</button></div>
      <p class="hint">Drag the hand to orbit, pinch or scroll to zoom, double-tap to reset.</p></section>
    <section><h3>Last 10 s</h3><canvas class="trace" aria-label="Thumb, index and grasp over the last ten seconds, true and estimated"></canvas>
      <p class="hint"><i class="sw truth"></i>truth <i class="sw est"></i>estimate · 0 open, 1 closed</p></section>
    <section><h3>Readout</h3><table><thead><tr><th>coordinate</th><th>truth</th><th>estimate</th><th>error</th></tr></thead><tbody class="coords"></tbody></table><p class="stats"></p></section>
    <section class="about"><h3>What this is</h3>
      <p>One magnetometer gives three numbers, so the hand is reduced to three coordinates: thumb, index, and the other three fingers together (0 open, 1 closed). The filter solves them with the IMU's heading error, which drifts because heading comes from the gyro alone. "Natural" and "independent" hands leave the three coordinates; that departure shows as error, tinted on the estimated fingers.</p>
      <p>The default rig is what a wearer would have: ring mounts, sensor offset and gain solved from a 12-pose routine. "Known exactly" is the oracle: the simulator's own rig, which no wearer has. Synthetic throughout: authored mounts, couplings and IMU noise; no hardware performance is claimed.</p>
      <p class="links"><a href="/simcap/a/2026-12-13-single-sensor.md">Method and results</a> · <a href="/simcap/a/research-index.md">Research log</a> · <a href="/simcap/readme">README</a></p></section>`;

  let job = 0, worker = null, busy = false, s = null, fr = null, est = null, truthRig = null, estRig = null, calibration = null, phase = '', i = 0;
  let playing = true, traceDirty = true, lastTrace = -1;
  const status = sheetEl.querySelector('.status'), scrub = sheetEl.querySelector('.scrub'), legend = $('#legend');
  const sheet = preview ? null : createSheet(sheetEl, {
    topbar: $('#topbar'),
    onInsets: (i) => stage.insets(i),
    onState: () => { traceDirty = true; },
  });
  if (preview) stage.insets({top: 0, right: 0, bottom: 0, left: 0});

  // ─── the session: asked of the worker, played as it lands ───
  const makeWorker = () => {
    try {
      const src = doc.querySelector('script[type=module][src]')?.getAttribute('src') ?? doc.querySelector('script[src]')?.getAttribute('src');
      if (!src || typeof Worker === 'undefined' || q.has('noworkers')) return null;
      const u = new URL(src, location.href); u.searchParams.set('worker', 'simcap');
      const w = new Worker(u, {type: 'module'});
      w.onmessage = (e) => landed(e.data);
      w.onerror = () => { worker = null; busy = false; ask(); };   // (no worker after all: do it here)
      return w;
    } catch { return null; }
  };
  worker = makeWorker();
  function landed(d) {
    if (d.id !== job) return;
    if (d.stage === 'frames') { s = d.s; fr = d.fr; truthRig = {...s.rig, mounts: s.mounts}; i = Math.min(i, fr.length - 1); phase = opt.rig === 'calibrated' ? 'calibrating' : 'filtering'; }
    else if (d.stage === 'calibrating') phase = 'calibrating';
    else if (d.stage === 'tracking') { phase = 'filtering'; calibration = d.calibration; }
    else if (d.stage === 'done') { est = d.est ?? null; estRig = d.estimatedRig ?? null; calibration = d.calibration ?? null; phase = ''; busy = false; }
    else if (d.stage === 'error') { phase = `failed: ${d.message}`; busy = false; }
    show(true);
  }
  function ask() {
    const id = ++job; s = fr = est = estRig = calibration = null; phase = 'generating'; i = 0;
    const a = {seed: +opt.seed, side: opt.rings, coupling: opt.hand, rig: opt.rig, truthOnly: preview};
    if (worker) {
      if (busy) { worker.terminate(); worker = makeWorker(); }
      if (worker) { busy = true; worker.postMessage({id, ...a}); show(true); return; }
    }
    show(true);
    setTimeout(() => {
      try { const out = run(a, (stage, data) => landed({id, stage, ...data})); landed({id, stage: 'done', ...out}); }
      catch (e) { landed({id, stage: 'error', message: e.message}); }
    }, 40);
  }

  // ─── controls ───
  const syncUrl = () => {
    if (preview) return;
    const u = new URL(location.href);
    for (const k of Object.keys(DEFAULTS)) { if (opt[k] === DEFAULTS[k]) u.searchParams.delete(k); else u.searchParams.set(k, opt[k]); }
    history.replaceState(history.state, '', u);
  };
  const paintCompare = () => {
    for (const b of doc.querySelectorAll('[data-compare]')) b.setAttribute('aria-pressed', String(b.dataset.compare === opt.compare));
    legend.innerHTML = LEGEND[opt.compare];
  };
  for (const sel of sheetEl.querySelectorAll('select[data-k]')) sel.onchange = () => { opt[sel.dataset.k] = sel.value; syncUrl(); ask(); };
  for (const b of doc.querySelectorAll('[data-compare]')) b.onclick = () => { opt.compare = b.dataset.compare; stage.compare(opt.compare); paintCompare(); syncUrl(); };
  for (const b of sheetEl.querySelectorAll('[data-view]')) b.onclick = () => stage.view(b.dataset.view);
  for (const b of sheetEl.querySelectorAll('[data-toggle]')) b.onclick = () => {
    const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on));
    if (b.dataset.toggle === 'xray') stage.xray(on); else stage.hardware(!on);
  };
  const play = sheetEl.querySelector('.play');
  const setPlaying = (p) => { playing = p; play.setAttribute('aria-label', p ? 'Pause' : 'Play'); play.classList.toggle('paused', !p); };
  play.onclick = () => setPlaying(!playing);
  let resume = false;
  scrub.addEventListener('pointerdown', () => { resume = playing; setPlaying(false); });
  scrub.addEventListener('input', () => { if (fr) { i = +scrub.value; show(true); } });
  scrub.addEventListener('change', () => { if (resume) setPlaying(true); resume = false; });
  doc.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target === doc.body) { e.preventDefault(); setPlaying(!playing); } });
  paintCompare();

  // ─── a frame: the stage's hands, the meters, the readouts ───
  const meters = [...sheetEl.querySelectorAll('.meter')], coordsBody = sheetEl.querySelector('.coords'), stats = sheetEl.querySelector('.stats');
  function windowErrors(k) {
    const lo = Math.max(50, k - 10 * HZ), win = [];
    for (let a = lo; a <= k; a++) if (fr[a].clearance >= .006 && !fr[a].rail) win.push(...est[a].q.map((v, j) => Math.abs(v - fr[a].coords[j])));
    win.sort((a, b) => a - b);
    return win.length ? {median: win[win.length >> 1], p90: win[Math.floor(.9 * win.length)]} : null;
  }
  function show(force = false) {
    if (!fr) {
      status.textContent = phase === 'generating' ? 'generating a 40 s session…' : phase;
      stage.set({truth: null, estimate: null}); return;
    }
    const k = Math.floor(i) % fr.length, f = fr[k], e = est?.[k];
    const truth = {fingers: handPose(f.pose, truthRig), sites: LAYOUTS.A};
    const errs = e ? e.q.map((v, j) => Math.abs(v - f.coords[j])) : null;
    const estimate = e ? {fingers: handPose(synergy(toFingers(e.q)), estRig || truthRig), sites: LAYOUTS.A} : null;
    stage.set({truth, estimate, tints: errs ? toFingers(errs).map(errorTint) : [null, null, null, null, null]});
    if (preview) { window.__simcap = {view: 'single', preview: true, frame: k, frames: fr.length}; return; }
    scrub.value = String(k);
    meters.forEach((m, j) => {
      m.querySelector('.t').style.width = `${(100 * f.coords[j]).toFixed(1)}%`;
      const em = m.querySelector('.e'); em.hidden = !e; if (e) em.style.left = `${(100 * Math.max(0, Math.min(1, e.q[j]))).toFixed(1)}%`;
      const er = m.querySelector('.err'); er.textContent = errs ? errs[j].toFixed(2) : '—'; er.className = `err ${errs ? (errs[j] < .1 ? 'good' : 'warn') : ''}`;
    });
    const w = e ? windowErrors(k) : null;
    const base = RIG_NOTE[opt.rig];
    status.textContent = phase ? `${base} · ${phase === 'calibrating' ? 'calibrating 12 poses…' : phase === 'filtering' ? 'filtering…' : phase}`
      : `${base} · median ${w ? w.median.toFixed(2) : '—'} · p90 ${w ? w.p90.toFixed(2) : '—'}`;
    if (sheet && sheet.state !== 'peek') {
      coordsBody.innerHTML = COORDS.map((n, j) => `<tr><td>${n}</td><td>${f.coords[j].toFixed(2)}</td><td>${e ? e.q[j].toFixed(2) : '—'}</td><td class="${errs ? (errs[j] < .1 ? 'good' : 'warn') : ''}">${errs ? errs[j].toFixed(2) : '—'}</td></tr>`).join('');
      const eE = e ? earthFrom(f.R, e.heading) : null, eErr = eE ? Math.hypot(...eE.map((v, j) => v - f.ambient[j])) : null;
      stats.textContent = (calibration ? `Routine solved in ${calibration.seconds.toFixed(1)} s, fit ${calibration.rms.toFixed(2)} µT. ` : '')
        + (w ? `Last 10 s: coordinate error median ${w.median.toFixed(2)}, 90th percentile ${w.p90.toFixed(2)}. ` : '')
        + (eErr != null ? `Earth field predicted to ${eErr.toFixed(1)} µT. ` : '') + `Frame ${k + 1} of ${fr.length} (${(k / HZ).toFixed(1)} s).`;
      if (force || traceDirty || k !== lastTrace) { drawTrace(k); traceDirty = false; lastTrace = k; }
    }
    window.__simcap = {view: 'single', frame: k, frames: fr.length, estimate: !!est, phase, compare: opt.compare, rig: opt.rig, sheet: sheet?.state, errors: errs, window: w};
  }
  const trace = sheetEl.querySelector('.trace');
  function drawTrace(k) {
    const r = trace.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (trace.width !== W || trace.height !== H) { trace.width = W; trace.height = H; }
    const g = trace.getContext('2d'); g.clearRect(0, 0, W, H);
    const lo = Math.max(0, k - 10 * HZ), rowH = H / 3, X = (a) => 6 * dpr + (a - lo) / (10 * HZ) * (W - 12 * dpr);
    COORDS.forEach((n, j) => {
      const y0 = j * rowH, Y = (v) => y0 + rowH - 6 * dpr - (rowH - 18 * dpr) * Math.max(0, Math.min(1, v));
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y0 + rowH - .5); g.lineTo(W, y0 + rowH - .5); g.stroke();
      g.fillStyle = 'rgba(220,232,228,.6)'; g.font = `${10 * dpr}px ui-monospace,monospace`; g.fillText(n, 6 * dpr, y0 + 11 * dpr);
      for (const [key, col, wd] of [['truth', 'rgba(214,228,220,.55)', 3.5], ['est', '#eab777', 1.5]]) {
        if (key === 'est' && !est) continue;
        g.strokeStyle = col; g.lineWidth = wd * dpr; g.lineJoin = 'round'; g.beginPath();
        for (let a = lo; a <= k; a++) { const v = key === 'truth' ? fr[a].coords[j] : est[a].q[j]; a === lo ? g.moveTo(X(a), Y(v)) : g.lineTo(X(a), Y(v)); }
        g.stroke();
      }
    });
  }

  ask();
  let last = 0;
  const loop = (t) => {
    if (playing && fr && t - last > 1000 / PLAY) { last = t; i = (i + HZ / PLAY) % fr.length; show(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
