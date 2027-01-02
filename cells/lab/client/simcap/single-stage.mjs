// SIMCAP · One sensor on the stage: one palm magnetometer + IMU, three synergy coordinates (thumb, index, grasp)
// and the IMU heading, followed by the filter in single.mjs. The hand fills the screen; the controls are in the
// glass sheet. The session, calibration and filter run in a worker (single-worker.mjs); the session starts playing
// as soon as it exists, and the estimate joins it when the filter is done.
// Defaults to the learned estimator (2026-12-16 sequence benchmark: a GRU on the raw streams, five fingers with an
// uncertainty each, no rig needed); the filter is offered with the practical 12-pose routine, nominal, or the oracle rig.
import {COORDS, toFingers} from './single.mjs';
import {handPose, synergy, LAYOUTS} from './pose.mjs';
import {earthFrom, rotation} from './imu.mjs';
import {headingCorrected, headingOffset} from './attitude.mjs';
import {createStage, errorTint} from './stage.mjs';
import {deviceFields, wireDevice} from './device-picker.mjs';
import {createSheet} from './sheet.mjs';
import {run, ensureModel, modelName, lookAlikes, HZ, SECONDS} from './single-worker.mjs';
import {gpuProbeSection, wireGpuProbe} from './gpu-probe.mjs';
import {readOptions, urlSync, spawnWorker, markNav, bootStep, bootDone, selectField, playButton, miniCompare, compareSection, viewSection, wireControls, player, drawTrace, COMPARE, LEGEND} from './shell.mjs';

import {GESTURES, tour} from './gestures.mjs';
import {VISIT} from './single.mjs';
import {seated} from './hand-render.mjs';

const PLAY = 25;
const OPTIONS = {
  hand: [['exact', 'exact synergy'], ['tight', 'tight'], ['natural', 'natural'], ['independent', 'independent fingers'], ['measured', 'measured (daily activities)']],
  rings: [['worn', 'palm side, as worn'], ['palmar', 'palm side, old bench rig'], ['dorsal', 'back of finger, old bench rig']],
  polarity: [['aligned', 'aligned + + + + +'], ['current', 'mixed + + − + −']],
  rig: [['learned', 'learned model'], ['calibrated', 'filter · 12-pose routine'], ['nominal', 'filter · nominal rig'], ['exact', 'filter · rig known (oracle)']],
  motion: [['random', 'random movement'], ['tour', 'the named poses in turn']],
  pose: [['', '—'], ...GESTURES.map(([k, n]) => [k, n])],
  puck: [['nudged', 'nudged by the fingers'], ['still', 'held still']],
  seed: [101, 102, 103, 104].map((s) => [String(s), `session ${s}`]),
  gate: [['fade', 'fade uncertain fingers'], ['off', 'draw every finger alike']],
  alike: [['', 'off'], ['on', 'on']],
  compare: COMPARE,
};
const DEFAULTS = {motion: 'random', pose: '', alike: '', puck: 'nudged', hand: 'natural', rings: 'worn', polarity: 'aligned', rig: 'learned', seed: '101', gate: 'fade', compare: 'bones'};
const ALIKE_LEGEND = {ghost: '<i class="sw truth"></i>this hand <i class="sw ghost"></i>look-alike', bones: '<i class="ln dash"></i>this hand <i class="ln"></i>look-alike', split: '<i class="sw truth"></i>this hand · <i class="sw est"></i>another, same reading', estimate: '<i class="sw est"></i>look-alike'};
const RIG_NOTE = {learned: 'learned model', calibrated: 'filter, calibrated rig', nominal: 'filter, nominal rig', exact: 'filter, oracle rig'};
const RIG_SHORT = {learned: 'learned', calibrated: 'calibrated filter', nominal: 'nominal filter', exact: 'oracle filter'};   // (beside the error numbers, on one line)
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'little'];
// Confidence gate. Set for the 'still' model (2026-12-16 layout-behaviour note) at its median σ on benchmark v1 (.165)
// fading to a quarter by its 98.6 % point (.275; 2026-12-17 correction: not ~80 % as first stated). For the real-motion
// model (2026-12-17 real-motion-training note) the same two quantiles on v1 are σ .136 and .258; on real motion its σ
// is lower (median .094), so real-motion fingers are faded less. The strap-wear model (2026-12-17 real-motion-controls note) has σ .141 and .258 at the same points. An uncertain finger reads as "not known" rather than
// as a confident move.
// The 2026-12-18 Mac-trained models have their σ calibrated on held-out people (2σ covers about 95 %, where the earlier
// models were overconfident), so their σ is larger; the same two quantiles on v1 are, per polarity:
// The worn model (bet 15, 2026-12-27): the same two quantiles on its own rig's test sessions.
const GATE = {current: [.213, .445], aligned: [.201, .468], worn: [.120, .431]};
const presenceOf = (polarity) => { const [sure, unsure] = GATE[polarity] ?? GATE.current; return (sd) => 1 - .75 * Math.min(1, Math.max(0, (sd - sure) / (unsure - sure))); };
export function startSingleStage(doc = document) {
  const q = new URLSearchParams(location.search), preview = q.has('preview');
  const $ = (s) => doc.querySelector(s);
  const opt = readOptions(q, OPTIONS, DEFAULTS);
  if (preview) opt.compare = 'truth';
  markNav(doc, 'single');

  const stage = createStage($('#gl'), $('#xr'), {preview});
  if (!stage) { $('#nogl').hidden = false; bootDone(doc); return; }
  stage.compare(opt.compare);
  // Reproduce side views without changing the default camera or orbit controls.
  const profile = q.get('profile');
  if (profile === 'thumb' || profile === 'little') {
    Object.assign(stage.state, {yaw: profile === 'thumb' ? 4.70 : 1.56, pitch: .08, zoom: .84});
  }

  // ─── the sheet's contents ───
  const sheetEl = $('#sheet');
  const select = (k, label) => selectField(OPTIONS, opt, k, label);
  sheetEl.querySelector('.peek').innerHTML = `
    <div class="peekrow">
      ${playButton}
      <div class="title"><strong>One sensor + IMU</strong><span class="status" aria-live="polite"></span></div>
      ${miniCompare}
    </div>
    <div class="meters">${COORDS.map((n, j) => `<div class="meter" data-j="${j}"><span class="name">${n}</span><span class="bar"><i class="t"></i><i class="e"></i></span><span class="err">—</span></div>`).join('')}</div>
    <input class="scrub" type="range" min="0" max="${SECONDS * HZ - 1}" value="0" step="1" aria-label="Session time">`;
  sheetEl.querySelector('.body').innerHTML = `
    <section><h3>Scenario</h3><div class="grid2">${select('motion', 'Movement')}${select('pose', 'Go to pose')}${select('hand', 'Finger independence')}${select('rings', 'Rings')}${select('polarity', 'Ring polarity')}${select('rig', 'Estimator')}${select('puck', 'Puck')}${select('seed', 'Session')}${select('gate', 'Uncertain fingers')}</div></section>
    ${compareSection}
    ${deviceFields}
    ${viewSection}
    <section><h3>Last 10 s</h3><canvas class="trace" aria-label="Thumb, index and grasp over the last ten seconds, true and estimated"></canvas>
      <p class="hint"><i class="sw truth"></i>truth <i class="sw est"></i>estimate · 0 open, 1 closed</p></section>
    <section><h3>Readout</h3><table><thead><tr><th class="rowname">coordinate</th><th>truth</th><th>estimate</th><th>error</th></tr></thead><tbody class="coords"></tbody></table><p class="stats"></p></section>
    ${gpuProbeSection}
    <section class="about"><h3>What this is</h3>
      <p>The default scene is the device as built: magnets on the palm side of the fingers, all the same way round, and a Puck.js on a strap, with its steel cell, sensor limit and off-centre chip. The estimator is a recurrent network trained on 102 400 simulated sessions of that device, each on a hand with its own proportions, half of them deliberate hands (<a href="/simcap/notes/2026-12-27-from-14-longer-v1">bet 15</a>). It reads the raw streams and is told nothing. The puck always sits at one place, to within 4 mm and 20° of turn, with its sensor on the strap’s line on the thumb’s side. Worn elsewhere, the estimate falls apart. The rings sit as they would be worn: turned 15° at most, up to 8 mm either way along the finger, and creeping. The fingers nudge the puck as they move, by <a href="/simcap/notes/2026-12-23-puck-nudge">a tissue model's estimate</a>.</p>
      <p>Go to pose: nineteen named poses, set by eye from an artist's reference sheet, each visited once in a session. All 19 joint angles are set, so spread, hooks and pinches show. The estimator reads <a href="/simcap/notes/2026-12-23-named-poses">several of them badly</a>.</p>
      <p>Alike: stops the hand and looks for other hands that would give the sensor the same reading, to within .3 µT on each axis, worn exactly the same way and with at least one finger more than .2 away. Up to six are shown in turn in the estimate's place. One reading is three numbers, so nearly every hand has many (<a href="/simcap/notes/2026-12-29-collisions-v1">look-alike readings</a>).</p>
      <p>Bones: the truth is dashed, the estimate solid. What separates them is filled, yellow to red with distance, and a fingertip more than 12 mm off is labelled.</p>
      <p>Palm relief and finger profiles adapted from <a href="https://www.artec3d.com/3d-models/hand">Hand by Artec Group Inc.</a> under <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. <a href="/simcap/a/2026-12-31-artec-fit.md">Surface fit and checks</a></p>
      <p>The rest of this text is about the two old bench rigs, still offered under Rings.</p>
      <p>The bench rigs' estimator is learned: a recurrent network trained on simulated raw magnetometer, gyro and accelerometer streams against the true hand, across 1 200 sessions of scripted motion, 1 160 of real hand motion (KIN-MUS UJI daily activities, 14 people, replayed through the simulated sensor, half of them with the ring band slipping on a strap mount) and 600 more strap sessions, with unseen rigs, with a loss on how the hand changes as well as where it is (<a href="/simcap/notes/2026-12-17-real-motion-training">real-motion training</a>, <a href="/simcap/notes/2026-12-17-real-motion-controls">controls and wear</a>), trained longer on a Mac GPU and with its uncertainty calibrated on held-out people (<a href="/simcap/notes/2026-12-18-mac-training">Mac training</a>). It needs no calibration, estimates all five fingers, and states its uncertainty (± one standard deviation in the readout); it cannot separate hands whose readings are identical, and says so with wider uncertainty. Fingers it is unsure of (σ above about .21) are drawn faint, fading to a quarter by σ .45 (about .20 and .47 for aligned rings); set “Uncertain fingers” to draw every finger alike. The fade tracks general uncertainty: it does not mark a still finger that is drifting because its neighbour moves, nor a small real movement the model missed (<a href="/simcap/notes/2026-12-17-hold-or-move">probe</a>). It was trained with rings on the back of the fingers and a sensor close to the palm. The built prototype has its magnets on the palm side and a raised puck; simulated on that geometry, this model does worse than a constant guess, so it does not work on the prototype until it is retrained (<a href="/simcap/notes/2026-12-22-programme-critique">critique, 22 December</a>). <a href="/simcap/notes/2026-12-16-sequence-benchmark">Benchmark</a>.</p>
      <p>Ring polarity is which way each ring's north face points. The mixed pattern (+ + − + −) was the original design. With every ring the same way round (+ + + + +), an isolated ring-finger move is no longer read as its neighbours moving the other way, and cross-talk is about a third lower. The middle finger is picked out less often in return, so across the five fingers the right one is named only slightly more often (<a href="/simcap/notes/2026-12-18-aligned-attribution">deployed models on isolated moves</a>). Each polarity has its own learned model, trained on the same recipe; the aligned one is more accurate on real hand motion, worn and unworn, for both training seeds (<a href="/simcap/notes/2026-12-18-aligned-default">aligned default</a>). Each drawn magnet is marked + or − on its outward face (zoom in). Real rings would have to be built, or two of them flipped, to match.</p>
      <p>The filter: one magnetometer gives three numbers, so the hand is reduced to three coordinates: thumb, index, and the other three fingers together (0 open, 1 closed). The filter solves them with the IMU's heading error, which drifts because heading comes from the gyro alone. "Natural" and "independent" hands leave the three coordinates; that departure shows as error, tinted on the estimated fingers.</p>
      <p>X-ray takes the cover off the puck: a steel coin cell under the board, and the magnetometer near the board's edge, 12 mm from the middle (measured on the maker's photo of the v2 board; the prototype is a v2.1, and how the puck was turned in the strap is unknown). The ring marked A is where this view simulates the sensor, about 15 mm closer to the bones than the real chip. The cell also stretches the field about 2.5 to 1, which this view leaves out (<a href="/simcap/notes/2026-12-23-puck-internals">puck internals</a>).</p>
      <p>The default rig is what a wearer would have: ring mounts, sensor offset and gain solved from a 12-pose routine. "Known exactly" is the oracle: the simulator's own rig, which no wearer has. Synthetic throughout: authored mounts, couplings and IMU noise; no hardware performance is claimed.</p>
      <p class="links"><a href="/simcap/notes/2026-12-13-single-sensor">Method and results</a> · <a href="/simcap/notes">Research notes</a> · <a href="/simcap/readme">README</a></p></section>`;

  const rigNow = () => opt.rings === 'worn' ? 'learned' : opt.rig;   // (the filter needs a known mount, which the worn puck has not)
  let job = 0, worker = null, busy = false, s = null, fr = null, est = null, truthRig = null, estRig = null, calibration = null, phase = '', i = 0;
  let traceDirty = true, lastTrace = -1;
  const status = sheetEl.querySelector('.status'), scrub = sheetEl.querySelector('.scrub'), legend = $('#legend');
  const sheet = preview ? null : createSheet(sheetEl, {
    topbar: $('#topbar'),
    // (on a phone, the hand moves out from under the controls at the left, which covered the thumb)
    onInsets: (i) => stage.insets(i.right ? i : {...i, left: 44}),
    onState: () => { traceDirty = true; },
  });
  if (preview) stage.insets({top: 0, right: 0, bottom: 0, left: 0});

  // ─── the session: asked of the worker, played as it lands ───
  const makeWorker = () => spawnWorker(doc, 'simcap', landed, () => { worker = null; busy = false; ask(); });   // (no worker after all: do it here)
  worker = makeWorker();
  function landed(d) {
    if (d.id !== job) return;
    if (d.stage === 'frames') { s = d.s; fr = d.fr; truthRig = {...s.rig, mounts: s.mounts}; i = Math.min(i, fr.length - 1); phase = rigNow() === 'calibrated' ? 'calibrating' : rigNow() === 'learned' ? 'estimating' : 'filtering'; }
    else if (d.stage === 'model') phase = 'model';
    else if (d.stage === 'calibrating') phase = 'calibrating';
    else if (d.stage === 'tracking') { phase = rigNow() === 'learned' ? 'estimating' : 'filtering'; calibration = d.calibration; }
    else if (d.stage === 'alike') { if (opt.alike && d.frame === held) { same = d; turn = performance.now(); } }
    else if (d.stage === 'done') { est = d.est ?? null; estRig = d.estimatedRig ?? null; calibration = d.calibration ?? null; phase = ''; busy = false; }
    else if (d.stage === 'error') { phase = `failed: ${d.message}`; busy = false; }
    if (fr || d.stage === 'error') bootDone(doc);
    if (d.stage === 'frames' && opt.alike) seek();
    show(true);
  }
  // the frame where the asked pose has been held for a second (the session opens with a second of open hand)
  const order = () => tour(+opt.seed), poseFrame = () => Math.round((1 + VISIT * (order().findIndex((g) => g[0] === opt.pose) + .85)) * HZ);
  const poseAt = (k) => opt.motion === 'tour' && k >= HZ ? order()[Math.floor((k / HZ - 1) / VISIT) % GESTURES.length] : null;
  function ask() {
    const id = ++job; s = fr = est = estRig = calibration = same = null; held = -1; phase = 'generating'; i = 0; if (opt.pose && opt.motion === 'tour') i = poseFrame();
    bootStep(doc, 'simulating a 40-second session…');
    const a = {seed: +opt.seed, side: opt.rings, coupling: opt.hand, polarity: opt.polarity, motion: opt.motion, puck: opt.puck, rig: rigNow(), truthOnly: preview, assets: doc.body.dataset.assets ?? ''};
    if (worker) {
      if (busy) { worker.terminate(); worker = makeWorker(); }
      if (worker) { busy = true; worker.postMessage({id, ...a}); show(true); return; }
    }
    show(true);
    setTimeout(async () => {
      try {
        const weights = a.rig === 'learned' && !a.truthOnly ? ensureModel(a.assets, modelName(a.side, a.polarity)) : null; weights?.catch(() => {});
        const out = run({...a, awaitModel: !!weights}, (stage, data) => landed({id, stage, ...data}));
        if (out.pending) { landed({id, stage: 'model'}); await weights; landed({id, stage: 'done', ...out.pending()}); } else landed({id, stage: 'done', ...out});
      }
      catch (e) { landed({id, stage: 'error', message: e.message}); }
    }, 40);
  }

  // ─── look-alikes: other hands that give the sensor the same reading as the one held here, shown in the estimate's place, a few seconds each ───
  const TURN = 2600; let same = null, held = -1, turn = 0;
  function seek() {
    playback.set(false); if (opt.rings !== 'worn') return;      // (only the worn device is held still for this)
    held = Math.floor(i) % fr.length; same = null;
    const a = {alike: true, frame: held, seed: +opt.seed, polarity: opt.polarity, puck: opt.puck, pose: Array.from(fr[held].pose)}, id = job;
    if (worker) worker.postMessage({id, ...a}); else setTimeout(() => landed({id, stage: 'alike', frame: a.frame, ...lookAlikes(a)}), 40);
  }
  const twin = () => same?.twins.length ? same.twins[Math.floor((performance.now() - turn) / TURN) % same.twins.length] : null;
  function setAlike(on) { opt.alike = on ? 'on' : ''; if (!on) { same = null; held = -1; } sync(); alikeButton?.setAttribute('aria-pressed', String(on)); Object.assign(legends, LEGEND, on ? ALIKE_LEGEND : {}); controls.legend(); if (on && fr) seek(); show(true); }

  // ─── controls ───
  const sync = preview ? () => {} : urlSync(opt, DEFAULTS), legends = {...LEGEND};
  if (!preview) wireDevice({doc, sheetEl, stage, assets: doc.body.dataset.assets ?? ''});
  const bare = q.get('bare') === '1';
  const controls = wireControls({doc, sheetEl, stage, opt, legend, sync, onScenario: ask, attitude: true, xray: !preview && !bare, legends});
  if (bare) doc.querySelector('#scenebar [data-toggle="bare"]')?.click();
  const alikeButton = preview ? null : doc.querySelector('#scenebar [data-toggle="xray"]')?.parentElement.appendChild(Object.assign(doc.createElement('button'), {type: 'button', className: 'toggle', textContent: 'Alike', title: 'Stop here and show other hands that give the sensor this same reading'}));
  if (alikeButton) alikeButton.onclick = () => setAlike(!opt.alike);
  // a pose asked for: the tour, stopped there; playing on, or random movement, lets go of it
  const poseSel = sheetEl.querySelector('select[data-k="pose"]'), motionSel = sheetEl.querySelector('select[data-k="motion"]');
  poseSel.onchange = () => { opt.pose = poseSel.value; if (!opt.pose) return sync(); playback.set(false); const was = opt.motion; opt.motion = motionSel.value = 'tour'; sync(); if (was === 'tour' && fr) { i = poseFrame(); if (opt.alike) seek(); show(true); } else ask(); };
  motionSel.onchange = () => { opt.motion = motionSel.value; opt.pose = poseSel.value = ''; sync(); ask(); };
  // (the gate only changes the drawing: no new session)
  const gateSel = sheetEl.querySelector('select[data-k="gate"]'); if (gateSel) gateSel.onchange = () => { opt.gate = gateSel.value; sync(); show(true); };
  const playback = player({doc, sheetEl, onScrub: (v) => { if (fr) { i = v; same = null; show(true); } }});
  scrub.addEventListener('change', () => { if (opt.alike && fr) seek(); });

  if (opt.pose) { opt.motion = motionSel.value = 'tour'; playback.set(false); }
  if (opt.alike) setAlike(true);
  // (the probe has the GPU to itself while it runs: playback pauses, and resumes if it was playing)
  let wasPlaying = false;
  wireGpuProbe(sheetEl, doc.body.dataset.assets ?? '', {onStart: () => { wasPlaying = playback.playing; playback.set(false); },
    onEnd: () => { if (wasPlaying) playback.set(true); }});

  // ─── a frame: the stage's hands, the meters, the readouts ───
  const meters = [...sheetEl.querySelectorAll('.meter')], coordsBody = sheetEl.querySelector('.coords'), stats = sheetEl.querySelector('.stats');
  function windowErrors(k) {
    const lo = Math.max(50, k - 10 * HZ), win = [];
    // per-finger error for every estimator, so the filter and the learned model compare on the same terms
    for (let a = lo; a <= k; a++) if (fr[a].clearance >= .006 && !fr[a].rail) win.push(...fingersOf(est[a]).map((v, j) => Math.abs(v - fr[a].fingers[j])));
    win.sort((a, b) => a - b);
    return win.length ? {median: win[win.length >> 1], p90: win[Math.floor(.9 * win.length)]} : null;
  }
  const fingersOf = (e) => e.f ?? toFingers(e.q);
  const short = (v) => v.toFixed(2).replace(/^0\./, '.');   // (.04, not 0.04: the peek's status stays on one line)
  function show(force = false) {
    if (!fr) {
      status.textContent = phase === 'generating' ? 'generating a 40 s session…' : phase;
      stage.set({truth: null, estimate: null}); return;
    }
    const k = Math.floor(i) % fr.length, f = fr[k], other = opt.alike ? twin() : null, e = !opt.alike ? est?.[k] : other && {q: [other.fingers[0], other.fingers[1], (other.fingers[2] + other.fingers[3] + other.fingers[4]) / 3], f: other.fingers, joints: other.pose, sd: null};
    const device = s.worn ? (() => { const puck = {...s.worn.puck, ...f.seat}; return {sites: [seated(puck, s.worn.site)], puck}; })() : {sites: LAYOUTS.A};
    const truth = {fingers: handPose(f.pose, truthRig), ...device};
    const errs = e ? e.q.map((v, j) => Math.abs(v - f.coords[j])) : null;
    const ferrs = e ? fingersOf(e).map((v, j) => Math.abs(v - f.fingers[j])) : null;
    // the learned model predicts the joints themselves; the filter's three coordinates go through the synergy
    const estimate = e ? {fingers: handPose(e.joints ?? synergy(toFingers(e.q)), estRig || truthRig), ...device} : null;
    // the wrist: the true attitude, and the estimate's. The filter solves a heading correction on top of the IMU's
    // attitude; the learned model estimates no attitude, so its hand carries the IMU's own. A gyro cannot know north, so
    // the simulated filter starts at a random heading; it is set right once, at the first frame, and what then shows is drift
    stage.attitude({truth: rotation(...f.attitude), estimate: e && !other ? (e.heading != null ? headingCorrected(f.R, e.heading) : headingCorrected(f.R, headingOffset(fr[0].R, rotation(...fr[0].attitude)))) : null,
      label: e && !other ? (e.heading != null ? 'IMU + filter heading' : 'IMU, heading set at start') : ''});
    stage.set({truth, estimate, tints: ferrs ? ferrs.map(errorTint) : [null, null, null, null, null],
      presence: e?.sd && opt.gate === 'fade' ? e.sd.map(presenceOf(modelName(opt.rings, opt.polarity))) : [1, 1, 1, 1, 1]});
    if (preview) { window.__simcap = {view: 'single', preview: true, frame: k, frames: fr.length}; return; }
    scrub.value = String(k);
    meters.forEach((m, j) => {
      m.querySelector('.t').style.width = `${(100 * Math.max(0, Math.min(1, f.coords[j]))).toFixed(1)}%`;
      const em = m.querySelector('.e'); em.hidden = !e; if (e) em.style.left = `${(100 * Math.max(0, Math.min(1, e.q[j]))).toFixed(1)}%`;
      const er = m.querySelector('.err'); er.textContent = errs ? errs[j].toFixed(2) : '—'; er.className = `err ${errs ? (errs[j] < .1 ? 'good' : 'warn') : ''}`;
    });
    const w = e && !other ? windowErrors(k) : null;
    const kind = rigNow(), base = RIG_NOTE[kind] + (kind !== 'learned' ? '' : opt.rings === 'palmar' ? ' (trained on back-of-finger rings only)' : opt.rings === 'worn' && opt.polarity !== 'aligned' ? ' (trained on aligned rings only)' : '');
    const at = poseAt(k), name = at ? `${at[1]} · ` : '';
    const n = other ? same.twins.indexOf(other) : -1, far = other ? ferrs.indexOf(Math.max(...ferrs)) : 0;
    status.textContent = opt.alike ? `${name}${opt.rings !== 'worn' ? 'look-alikes: only for rings as worn' : other ? `look-alike ${n + 1} of ${same.twins.length} · same reading · ${FINGER_NAMES[far]} ${short(ferrs[far])} apart` : same ? 'no look-alike found here' : 'looking for hands that read the same…'}`
      : phase ? `${base} · ${phase === 'calibrating' ? 'calibrating 12 poses…' : phase === 'filtering' ? 'filtering…' : phase === 'estimating' ? 'estimating…' : phase === 'model' ? 'fetching its weights…' : phase}`
      : w ? `${name}${base.replace(RIG_NOTE[kind], RIG_SHORT[kind])} · median ${short(w.median)} · p90 ${short(w.p90)}` : base;
    if (sheet && sheet.state !== 'peek') {
      coordsBody.innerHTML = e?.f
        ? FINGER_NAMES.map((n, j) => `<tr><td>${n}</td><td>${f.fingers[j].toFixed(2)}</td><td>${e.f[j].toFixed(2)}${e.sd ? ` <span class="hint">±${e.sd[j].toFixed(2)}</span>` : ''}</td><td class="${ferrs[j] < .1 ? 'good' : 'warn'}">${ferrs[j].toFixed(2)}</td></tr>`).join('')
        : COORDS.map((n, j) => `<tr><td>${n}</td><td>${f.coords[j].toFixed(2)}</td><td>${e ? e.q[j].toFixed(2) : '—'}</td><td class="${errs ? (errs[j] < .1 ? 'good' : 'warn') : ''}">${errs ? errs[j].toFixed(2) : '—'}</td></tr>`).join('');
      sheetEl.querySelector('th.rowname').textContent = e?.f ? 'finger' : 'coordinate';
      const eE = e && e.heading != null ? earthFrom(f.R, e.heading) : null, eErr = eE ? Math.hypot(...eE.map((v, j) => v - f.ambient[j])) : null;
      stats.textContent = (calibration ? `Routine solved in ${calibration.seconds.toFixed(1)} s, fit ${calibration.rms.toFixed(2)} µT. ` : '')
        + (w ? `Last 10 s: finger error median ${w.median.toFixed(2)}, 90th percentile ${w.p90.toFixed(2)}. ` : '')
        + (eErr != null ? `Earth field predicted to ${eErr.toFixed(1)} µT. ` : '') + `Frame ${k + 1} of ${fr.length} (${(k / HZ).toFixed(1)} s).`;
      if (force || traceDirty || k !== lastTrace) { drawTraceAt(k); traceDirty = false; lastTrace = k; }
    }
    window.__simcap = {view: 'single', frame: k, frames: fr.length, estimate: !!est, pose: at?.[0] ?? null, nudge: f.seat ?? null, phase, compare: opt.compare, alike: n + 1, rig: kind, rings: opt.rings, sheet: sheet?.state, errors: errs, fingerErrors: ferrs, sd: e?.sd ?? null, presence: stage.state.presence, gate: opt.gate, window: w};
  }
  const trace = sheetEl.querySelector('.trace');
  const drawTraceAt = (k) => drawTrace(trace, COORDS.map((name, j) => ({name, truth: (a) => fr[a].coords[j], est: (a) => est ? est[a].q[j] : null})), k, 10 * HZ);
  ask();
  let last = 0, shown = null;
  const loop = (t) => {
    // (playing on lets go of the look-alikes)
    if (opt.alike && playback.playing && fr && !phase.startsWith('generating')) setAlike(false);
    if (opt.alike && fr && twin() !== shown) { shown = twin(); show(true); }
    if (playback.playing && fr && t - last > 1000 / PLAY) { last = t; i = (i + HZ / PLAY) % fr.length; show(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
