// SIMCAP · Replay on the stage: the GAMBIT recording of 31 December 2025, played sample by sample. One palm
// magnetometer, five finger labels held in turn. The hand on the stage is the labelled hold; the ghost is the
// nearest of the 32 additive templates (open plus each single flex, summed), which is what the six-reference
// calibration predicts. Compound holds were kept out of the fit, so they are the test. The recording and its
// analysis are the lab's static files; nothing is solved here beyond the nearest template.
import {NAMES, bits} from './model.js';
import {rigDefaults, plant, closest} from './physics.mjs';
import {handPose, chordPose} from './pose.mjs';
import {createStage, errorTint} from './stage.mjs';
import {createSheet} from './sheet.mjs';
import {esc, readOptions, urlSync, markNav, bootStep, bootDone, selectField, playButton, miniCompare, compareSection, viewSection, wireControls, player, COMPARE, LEGEND} from './shell.mjs';

const OPTIONS = {
  mount: [['photos', "palmar, thumb ring on the tip bone (owner's photos)"], ['palmar', 'palmar (ML design)'], ['dorsal', 'dorsal (attachment guide)']],
  compare: COMPARE,
};
const DEFAULTS = {mount: 'photos', compare: 'ghost'};
const RATE = 26;                                       // samples a second on playback (the capture's own rate is not recorded)
const pretty = (m) => m === 0 ? 'Open' : m === 31 ? 'Fist' : NAMES.filter((_, i) => m & (1 << i)).join(' + ');
const v3 = (v) => v.map((x) => x.toFixed(0)).join(' / ');
const AXES = ['#edb779', '#82cec4', '#a4a9ee'];

export function startReplayStage(doc = document) {
  const q = new URLSearchParams(location.search), preview = q.has('preview');
  const $ = (s) => doc.querySelector(s), assets = doc.body.dataset.assets || '';
  const opt = readOptions(q, OPTIONS, DEFAULTS);
  if (preview) opt.compare = 'truth';
  markNav(doc, 'replay');
  doc.title = 'SIMCAP · GAMBIT replay';
  $('#gl')?.setAttribute('aria-label', 'The labelled hold from the GAMBIT recording, and the chord its nearest template names. Drag to orbit.');

  const stage = createStage($('#gl'), $('#xr'), {preview});
  if (!stage) { $('#nogl').hidden = false; bootDone(doc); return; }
  stage.compare(opt.compare);

  const sheetEl = $('#sheet');
  sheetEl.querySelector('.peek').innerHTML = `
    <div class="peekrow">
      ${playButton}
      <div class="title"><strong>GAMBIT recording</strong><span class="status" aria-live="polite">loading the recording…</span></div>
      ${miniCompare}
    </div>
    <canvas class="signal" aria-label="Recorded X, Y and Z field across the capture, labelled holds shaded; tap to jump"></canvas>
    <input class="scrub" type="range" min="0" max="1" value="0" step="1" aria-label="Sample">`;
  sheetEl.querySelector('.body').innerHTML = `
    <section><h3>Recording</h3><div class="grid2"><label class="field"><span>Jump to hold</span><select class="hold"></select></label>${selectField(OPTIONS, opt, 'mount', 'Rings drawn')}</div>
      <p class="readout" aria-live="polite"></p></section>
    <section><h3>Held-out compound holds</h3><table><thead><tr><th>chord</th><th>median error</th><th>scatter</th><th>rank / 32</th></tr></thead><tbody class="held"></tbody></table>
      <p class="hint">Median error: the hold's median field against its additive prediction. Scatter: the hold's own median spread. Rank: where the true chord falls among the 32 templates.</p></section>
    ${compareSection}
    ${viewSection}
    <section class="about"><h3>What this is</h3>
      <p>A real capture, 31 December 2025: 3,807 samples from one palm magnetometer, with explicit five-finger labels for 2,187 of them, every board-frame field sample in acquisition order. Open and each single flex fix six anchors; summed, they predict all 32 chords. The four compound holds never enter the fit, so they test it, and the nearest of the 32 predictions named none of their medians and 2 of 806 frames. The ghost hand is that nearest prediction.</p>
      <p>Wrist pose and movement vary through the capture, so this tests the end-to-end baseline, not the cause of its errors. Ring polarity and sites were not recorded for this capture. Photos from a session of the same period show the magnets on the palm side of the middle bones, the thumb's on its tip bone, and the rings free to turn; the hand is drawn that way by default, or with either guide mount. Playback is ${RATE} samples a second: the capture's own rate is not part of the record.</p>
      <p class="links"><a href="/simcap/a/2026-12-12-physical-bench.md">Physical bench and replay</a> · <a href="/simcap/a/research-index.md">Research log</a> · <a href="/simcap/readme">README</a></p></section>`;

  const status = sheetEl.querySelector('.status'), scrub = sheetEl.querySelector('.scrub'), legend = $('#legend');
  const readout = sheetEl.querySelector('.readout'), holdSel = sheetEl.querySelector('.hold'), signal = sheetEl.querySelector('.signal');
  const sheet = preview ? null : createSheet(sheetEl, {topbar: $('#topbar'), onInsets: (v) => stage.insets(v), onState: () => queueMicrotask(() => show())});
  if (preview) stage.insets({top: 0, right: 0, bottom: 0, left: 0});
  const sync = preview ? () => {} : urlSync(opt, DEFAULTS);
  wireControls({doc, sheetEl, stage, opt, legend, sync, onScenario: () => { hands.clear(); show(); }});
  for (const b of doc.querySelectorAll('[data-compare]')) b.addEventListener('click', () => show());
  let report = null, trace = null, uT = null, i = 0, hands = new Map();
  const playback = player({doc, sheetEl, onScrub: (v) => { i = v; show(); }});

  const hand = (mask) => {
    // drawn with the current hand (the v2 thumb); the archived plant supplies only the sensor sites
    if (!hands.has(mask)) {
      const rig = {...rigDefaults, side: opt.mount === 'dorsal' ? 'dorsal' : 'palmar', thumbRing: opt.mount === 'photos' ? 'distal' : 'proximal'};
      hands.set(mask, {...plant(bits(mask), rig), fingers: handPose(chordPose(bits(mask), rig), rig)});
    }
    return hands.get(mask);
  };
  const blockAt = (k) => report.blocks.find((b) => b.start <= k && k <= b.end);

  async function load() {
    bootStep(doc, 'loading the recording…');
    const get = async (name) => { const r = await fetch(assets + name); if (!r.ok) throw Error(`${name}: HTTP ${r.status}`); return r.json(); };
    [report, trace] = await Promise.all([get('2026-12-12-gambit-replay.json'), get('2026-12-12-gambit-trace.json')]);
    if (report.sha256 !== trace.sha256 || report.frames !== trace.counts.length) throw Error('the capture and its analysis differ');
    uT = trace.counts.map((v) => v.map((x) => x * trace.uT_per_count));
    scrub.max = String(uT.length - 1);
    holdSel.innerHTML = `<option value="">unlabelled stretch</option>` + report.blocks.map((b) => `<option value="${b.start}">${esc(pretty(b.mask))} · ${b.start}–${b.end}</option>`).join('');
    holdSel.onchange = () => { if (holdSel.value) { i = +holdSel.value; show(); } };
    sheetEl.querySelector('.held').innerHTML = report.held_out_compounds.map((r) => `<tr><td>${esc(pretty(r.mask))}</td><td class="warn">${r.residual_uT.toFixed(0)} µT</td><td>${r.within_hold_p50_uT.toFixed(0)} µT</td><td>${r.rank}</td></tr>`).join('');
    i = report.blocks.find((b) => b.mask === 31)?.start ?? 0;
    paintSignal(true); show();
  }
  // (the whole capture's trace, drawn once to an offscreen canvas; each frame only adds the hold and the playhead)
  let base = null;
  function paintSignal(rebuild = false) {
    if (!uT) return;
    const r = signal.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (rebuild || !base || base.width !== W || base.height !== H) {
      base = Object.assign(doc.createElement('canvas'), {width: W, height: H});
      const g = base.getContext('2d'), n = uT.length, all = uT.flat().map(Math.abs).sort((a, b) => a - b), peak = all[Math.floor(.99 * all.length)] * 1.1;   // (a few rail spikes would flatten the rest: they clip)
      g.fillStyle = 'rgba(234,183,119,.10)';
      for (const b of report.blocks) g.fillRect(W * b.start / n, 0, W * (b.end - b.start + 1) / n, H);
      AXES.forEach((col, a) => {
        g.strokeStyle = col; g.globalAlpha = .8; g.lineWidth = dpr; g.beginPath();
        uT.forEach((v, j) => { const x = j * W / n, y = H / 2 - Math.max(-1, Math.min(1, v[a] / peak)) * (H / 2 - 3 * dpr); j ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke();
      });
      g.globalAlpha = 1;
    }
    if (signal.width !== W || signal.height !== H) { signal.width = W; signal.height = H; }
    const g = signal.getContext('2d'), n = uT.length, b = blockAt(i);
    g.clearRect(0, 0, W, H); g.drawImage(base, 0, 0);
    if (b) { g.fillStyle = 'rgba(234,183,119,.16)'; g.fillRect(W * b.start / n, 0, W * (b.end - b.start + 1) / n, H); }
    g.fillStyle = '#fff'; g.fillRect(Math.round(i * W / n) - dpr / 2, 0, dpr, H);
  }
  signal.addEventListener('pointerdown', (e) => {
    if (!uT) return;
    const jump = (ev) => { const r = signal.getBoundingClientRect(); i = Math.max(0, Math.min(uT.length - 1, Math.round((ev.clientX - r.left) / r.width * (uT.length - 1)))); show(); };
    signal.setPointerCapture(e.pointerId); jump(e);
    signal.onpointermove = jump; signal.onpointerup = () => { signal.onpointermove = null; };
  });
  new ResizeObserver(() => paintSignal()).observe(signal);

  function show() {
    if (!uT) return;
    const k = Math.floor(i), v = uT[k], b = blockAt(k), best = closest(v, report.templates_uT), guess = best[0].mask;
    // (an unlabelled stretch has no truth: the nearest template alone is drawn)
    const truth = b ? hand(b.mask) : null, est = hand(guess);
    const wrong = b ? bits(guess).map((x, j) => Math.abs(x - bits(b.mask)[j])) : null;
    stage.compare(b ? opt.compare : 'estimate');
    stage.set({truth, estimate: est, tints: wrong ? wrong.map(errorTint) : [null, null, null, null, null]});
    bootDone(doc);
    legend.innerHTML = b ? LEGEND[opt.compare] : '<i class="sw est"></i>unlabelled · nearest template';
    if (preview) { window.__simcap = {view: 'replay', preview: true, sample: k}; return; }
    scrub.value = String(k); paintSignal();
    if (holdSel.value !== (b ? String(b.start) : '')) holdSel.value = b ? String(b.start) : '';
    const fit = b ? (b.mask === guess ? 'named ✓' : `named ${pretty(guess)}`) : `nearest ${pretty(guess)}`;
    status.textContent = b ? `${pretty(b.mask)} hold · template ${fit}` : `unlabelled · ${fit}`;
    if (sheet && sheet.state !== 'peek') {
      const held = b && report.held_out_compounds.find((r) => r.mask === b.mask && r.frames === b.n);
      readout.textContent = `Sample ${k + 1} of ${uT.length} · X/Y/Z ${v3(v)} µT`
        + (b ? ` · additive prediction for ${pretty(b.mask)} ${v3(report.templates_uT[b.mask])} µT` : '')
        + ` · nearest ${pretty(guess)} (${best[0].distance.toFixed(0)} µT), next ${pretty(best[1].mask)} (${best[1].distance.toFixed(0)} µT)`
        + (b ? `. ${held ? 'A held-out compound: never in the fit.' : b.mask === 0 || [1, 2, 4, 8, 16].includes(b.mask) ? 'An anchor hold: part of the fit.' : ''}${b.transport_rail_frames ? ` ${b.transport_rail_frames} of its ${b.n} samples touched the 16-bit rail.` : ''}` : '.');
    }
    window.__simcap = {view: 'replay', sample: k, samples: uT.length, hold: b?.mask ?? null, guess, compare: opt.compare, sheet: sheet?.state};
  }

  load().catch((e) => { status.textContent = `recording unavailable: ${e.message}`; bootDone(doc); });
  let last = 0;
  const loop = (t) => {
    if (playback.playing && uT && t - last > 1000 / RATE) { last = t; i = (Math.floor(i) + 1) % uT.length; show(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
