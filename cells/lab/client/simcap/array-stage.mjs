// SIMCAP · Array on the stage: six palm sensors (or four, or two) and the solver tracking 14 joint angles from the
// readings alone, every frame. An upper bound on what an array can tell, not a wearable design. The session,
// calibration and solve run in a worker (array-worker.mjs). Solving takes about a sixth of a second a frame, so the
// solved frames stream in and the playhead follows them; once the whole session is solved it plays in real time.
// Defaults to the practical rig (the 16-pose routine); the exactly known rig is offered, labelled as the oracle.
import {SETS, project, expand} from './estimate.mjs';
import {handPose} from './pose.mjs';
import {createStage, errorTint} from './stage.mjs';
import {rotation} from './imu.mjs';
import {createSheet} from './sheet.mjs';
import {steps, HZ, SECONDS, SET} from './array-worker.mjs';
import {readOptions, urlSync, spawnWorker, markNav, bootStep, bootDone, selectField, playButton, miniCompare, compareSection, viewSection, wireControls, player, drawTrace, COMPARE} from './shell.mjs';

const OPTIONS = {
  layout: [['hex', 'six palm sensors'], ['quad', 'four palm sensors'], ['AB', 'two (A + B)']],
  rings: [['palmar', 'palm side'], ['dorsal', 'back of finger']],
  cal: [['routine', '16-pose routine'], ['routine4', '16 poses × 4 wrist turns'], ['sensors', 'sensors only, rings nominal'], ['none', 'none'], ['exact', 'known exactly (oracle)']],
  seed: [101, 102, 103, 104].map((s) => [String(s), `session ${s}`]),
  compare: COMPARE,
};
const DEFAULTS = {layout: 'hex', rings: 'palmar', cal: 'routine', seed: '101', compare: 'ghost'};
const CAL_NOTE = {routine: 'calibrated rig', routine4: 'calibrated rig (×4 turns)', sensors: 'sensors calibrated', none: 'uncalibrated', exact: 'oracle rig'};
const TITLE = {hex: 'Six palm sensors', quad: 'Four palm sensors', AB: 'Two sensors (A + B)'};
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'];
const names = SETS[SET].names, ofFinger = FINGERS.map((f) => names.flatMap((n, j) => n.startsWith(f + '.') ? [j] : []));
const TRACED = ['thumb.cmc', 'index.mcp', 'middle.mcp', 'ring.mcp', 'little.mcp'].map((n) => names.indexOf(n));
const DEG = 40;                                   // degrees of joint error that errorTint reads as 1
const rgba = (t) => t ? `rgba(${t.slice(0, 3).map((v) => Math.round(255 * v)).join(',')},${(t[3] * .7).toFixed(2)})` : '';

export function startArrayStage(doc = document) {
  const q = new URLSearchParams(location.search), preview = q.has('preview');
  const $ = (s) => doc.querySelector(s);
  const opt = readOptions(q, OPTIONS, DEFAULTS);
  if (preview) opt.compare = 'truth';
  markNav(doc, 'array');
  doc.title = 'SIMCAP · six palm sensors';
  $('#gl')?.setAttribute('aria-label', 'The simulated hand: truth, and the joints solved from the palm sensors. Drag to orbit.');

  const stage = createStage($('#gl'), $('#xr'), {preview});
  if (!stage) { $('#nogl').hidden = false; bootDone(doc); return; }
  stage.compare(opt.compare);

  // ─── the sheet's contents ───
  const sheetEl = $('#sheet'), select = (k, label) => selectField(OPTIONS, opt, k, label);
  sheetEl.querySelector('.peek').innerHTML = `
    <div class="peekrow">
      ${playButton}
      <div class="title"><strong>Six palm sensors</strong><span class="status" aria-live="polite"></span></div>
      ${miniCompare}
    </div>
    <div class="chips" aria-label="Mean joint error per finger">${FINGERS.map((f) => `<div class="chip">${f}<b>—</b></div>`).join('')}</div>
    <input class="scrub" type="range" min="0" max="${SECONDS * HZ - 1}" value="0" step="1" aria-label="Session time">
    <div class="solvedbar" aria-hidden="true"><i></i></div>`;
  sheetEl.querySelector('.body').innerHTML = `
    <section><h3>Scenario</h3><div class="grid2">${select('layout', 'Sensors')}${select('rings', 'Rings')}${select('cal', 'Calibration')}${select('seed', 'Session')}</div></section>
    ${compareSection}
    ${viewSection}
    <section><h3>Last 10 s</h3><canvas class="trace" aria-label="Thumb CMC and each finger's MCP over the last ten seconds, true and solved"></canvas>
      <p class="hint"><i class="sw truth"></i>truth <i class="sw est"></i>solved · each joint across its range</p></section>
    <section><h3>Readout</h3><table><thead><tr><th>joint</th><th>truth</th><th>solved</th><th>error</th></tr></thead><tbody class="joints"></tbody></table><p class="stats"></p></section>
    <section class="about"><h3>What this is</h3>
      <p>Six three-axis sensors on the palm read the five ring magnets together, and every frame the solver finds the 14 joint angles (thumb CMC and opposition; MCP, PIP and abduction of each finger) that explain the reading, starting from its last answer. DIP and thumb IP carry no magnet, so no reading can tell them; they follow fixed rules. The tint on the solved fingers is their mean joint error.</p>
      <p>The default rig is what a wearer would have: ring mounts, sensor offsets and gains solved from 16 roughly held poses. "Known exactly" is the oracle: the simulator's own rig, which no wearer has. An upper bound for an array, not a wearable design. Synthetic throughout: authored mounts, noise 0.5 µT; no hardware performance is claimed.</p>
      <p class="links"><a href="/simcap/a/2026-12-13-continuous-pose.md">Method and results</a> · <a href="/simcap/a/research-index.md">Research log</a> · <a href="/simcap/readme">README</a></p></section>`;

  let job = 0, worker = null, busy = false, s = null, fr = null, truthRig = null, estRig = null, calibration = null, phase = '', i = 0;
  let theta = [], rms = [], solved = 0, solveT0 = 0, follow = false, traceDirty = true, lastTrace = -1;
  const status = sheetEl.querySelector('.status'), scrub = sheetEl.querySelector('.scrub'), legend = $('#legend'), solvedBar = sheetEl.querySelector('.solvedbar i');
  const sheet = preview ? null : createSheet(sheetEl, {
    topbar: $('#topbar'),
    onInsets: (v) => stage.insets(v),
    onState: () => { traceDirty = true; },
  });
  if (preview) stage.insets({top: 0, right: 0, bottom: 0, left: 0});

  // ─── the session: asked of the worker, played as it lands ───
  const makeWorker = () => spawnWorker(doc, 'simcap-array', landed, () => { worker = null; busy = false; ask(); });
  worker = makeWorker();
  function landed(d) {
    if (d.id !== job) return;
    if (d.stage === 'frames') { s = d.s; fr = d.fr; truthRig = {...s.rig, mounts: s.mounts}; phase = preview ? '' : opt.cal.startsWith('routine') ? 'calibrating' : 'solving'; }
    else if (d.stage === 'calibrating') phase = 'calibrating';
    else if (d.stage === 'tracking') { phase = 'solving'; calibration = d.calibration; estRig = d.rig; i = 0; follow = true; solveT0 = performance.now(); }
    else if (d.stage === 'solved') { d.theta.forEach((t, k) => { theta[d.from + k] = t; rms[d.from + k] = d.rms[k]; }); solved = d.from + d.theta.length; }
    else if (d.stage === 'done') { phase = ''; busy = false; }
    else if (d.stage === 'error') { phase = `failed: ${d.message}`; busy = false; }
    if (fr || d.stage === 'error') bootDone(doc);
    if (d.stage !== 'solved') show(true);
  }
  function ask() {
    sheetEl.querySelector('.title strong').textContent = TITLE[opt.layout];
    const id = ++job; s = fr = estRig = calibration = null; theta = []; rms = []; solved = 0; phase = 'generating'; i = 0;
    bootStep(doc, 'simulating a 40-second session…');
    const a = {seed: +opt.seed, layout: opt.layout, side: opt.rings, cal: opt.cal, truthOnly: preview};
    if (worker) {
      if (busy) { worker.terminate(); worker = makeWorker(); }
      if (worker) { busy = true; worker.postMessage({id, ...a}); show(true); return; }
    }
    show(true);
    // (no worker: the same steps here, one at a time between frames)
    const it = steps(a);
    const next = () => {
      if (id !== job) return;
      try { const r = it.next(); if (r.done) return; landed({id, ...r.value}); setTimeout(next, 0); }
      catch (e) { landed({id, stage: 'error', message: e.message}); }
    };
    setTimeout(next, 40);
  }

  // ─── controls ───
  const sync = preview ? () => {} : urlSync(opt, DEFAULTS);
  wireControls({doc, sheetEl, stage, opt, legend, sync, onScenario: ask, attitude: true});
  const playback = player({doc, sheetEl, onScrub: (v) => { if (fr) { i = v; follow = v < solved; show(true); } }});

  // ─── a frame ───
  const chips = [...sheetEl.querySelectorAll('.chip')], jointsBody = sheetEl.querySelector('.joints'), stats = sheetEl.querySelector('.stats');
  const errorsAt = (k) => { const t = project(SET, fr[k].pose); return theta[k].map((v, j) => Math.abs(v - t[j])); };
  function windowErrors(k) {
    const lo = Math.max(0, k - 10 * HZ), win = [];
    for (let a = lo; a <= k; a++) if (theta[a]) win.push(...errorsAt(a));
    win.sort((a, b) => a - b);
    return win.length ? {median: win[win.length >> 1], p90: win[Math.floor(.9 * win.length)]} : null;
  }
  function show(force = false) {
    if (!fr) {
      status.textContent = phase === 'generating' ? 'generating a 40 s session…' : phase;
      stage.set({truth: null, estimate: null}); return;
    }
    const k = Math.min(fr.length - 1, Math.floor(i)), f = fr[k], th = theta[k];
    const truth = {fingers: handPose(f.pose, truthRig), sites: s.sites};
    const errs = th ? errorsAt(k) : null, perFinger = errs ? ofFinger.map((js) => js.reduce((a, j) => a + errs[j], 0) / js.length) : null;
    const estimate = th ? {fingers: handPose(expand(SET, th), estRig), sites: s.sites} : null;
    const tints = perFinger ? perFinger.map((e) => errorTint(e / DEG)) : [null, null, null, null, null];
    // (the solver is given the true attitude, through the Earth field it subtracts: no estimate of its own)
    stage.attitude({truth: rotation(...f.attitude), note: 'attitude given to the solver'});
    stage.set({truth, estimate, tints});
    if (preview) { window.__simcap = {view: 'array', preview: true, frame: k, frames: fr.length}; return; }
    scrub.value = String(k);
    solvedBar.style.width = `${(100 * solved / fr.length).toFixed(1)}%`;
    chips.forEach((c, n) => {
      c.querySelector('b').textContent = perFinger ? `${perFinger[n].toFixed(1)}°` : '—';
      c.style.backgroundImage = perFinger && tints[n][3] > .01 ? `linear-gradient(${rgba(tints[n])},${rgba(tints[n])})` : '';
    });
    const w = th ? windowErrors(k) : null, base = CAL_NOTE[opt.cal];
    const rate = phase === 'solving' && solved > 4 ? solved / HZ / ((performance.now() - solveT0) / 1000) : 0;
    status.textContent = phase === 'calibrating' ? `${base} · calibrating: 16 held poses${opt.cal === 'routine4' ? ' × 4 turns' : ''}…`
      : phase === 'solving' ? `${base} · solving live${rate ? `, ${rate < .95 ? `${rate.toFixed(2)}× real time` : 'real time'}` : '…'}${w ? ` · median ${w.median.toFixed(1)}°` : ''}`
      : phase ? `${base} · ${phase}`
      : `${base} · joint error median ${w ? w.median.toFixed(1) : '—'}° · p90 ${w ? w.p90.toFixed(1) : '—'}°`;
    if (sheet && sheet.state !== 'peek') {
      const t = project(SET, f.pose);
      jointsBody.innerHTML = names.map((n, j) => `<tr><td>${n}</td><td>${t[j].toFixed(1)}°</td><td>${th ? th[j].toFixed(1) + '°' : '—'}</td><td class="${errs ? (errs[j] < 5 ? 'good' : 'warn') : ''}">${errs ? errs[j].toFixed(1) + '°' : '—'}</td></tr>`).join('');
      stats.textContent = (calibration ? `Routine solved in ${calibration.seconds.toFixed(1)} s, fit ${calibration.rms.toFixed(2)} µT. ` : '')
        + (w ? `Last 10 s: joint error median ${w.median.toFixed(1)}°, 90th percentile ${w.p90.toFixed(1)}°. ` : '')
        + (th ? `Fit ${rms[k].toFixed(2)} µT rms. ` : '')
        + `Solved ${solved} of ${fr.length} frames. Frame ${k + 1} (${(k / HZ).toFixed(1)} s).`;
      if (force || traceDirty || k !== lastTrace) { drawTraceAt(k); traceDirty = false; lastTrace = k; }
    }
    window.__simcap = {view: 'array', frame: k, frames: fr.length, solved, phase, compare: opt.compare, cal: opt.cal, sheet: sheet?.state, errors: perFinger, window: w};
  }
  const trace = sheetEl.querySelector('.trace'), J = SETS[SET];
  const unit = (j, v) => (v - J.min[j]) / (J.max[j] - J.min[j]);
  const drawTraceAt = (k) => drawTrace(trace, TRACED.map((j) => ({
    name: names[j], truth: (a) => unit(j, project(SET, fr[a].pose)[j]), est: (a) => theta[a] ? unit(j, theta[a][j]) : null,
  })), k, 10 * HZ);

  ask();
  // (the playhead follows the solver while it solves: it waits at the last solved frame, unless scrubbed past it)
  let last = 0;
  const loop = (t) => {
    if (playback.playing && fr && t - last > 1000 / HZ) {
      last = t;
      const k = Math.floor(i);
      if (!(follow && phase === 'solving' && k + 1 >= solved)) i = (k + 1) % fr.length;
      show();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
