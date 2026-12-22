// SIMCAP · Bench on the stage: the 2025 GAMBIT idea (one or two palm sensors, five ring magnets, 32 open/flexed
// chords) with every mount and environment knob, decoded against a frozen six-pose calibration. The hand on the
// stage is the commanded pose; the ghost is the chord the readout decodes it as, tinted where a finger is wrong.
// Three sources drive the hand: the virtual timeline (32 chords at 120 Hz, the wrist moving; it plays), a pose
// set by hand, and ring wear over time. All of it is cheap (a frame is well under a millisecond), so it runs here.
import {NAMES, rng, bits} from './model.js';
import {handPose, chordPose} from './pose.mjs';
import {rigDefaults, plant, measure, encode, closest, calibrate, openReference, rezero, sweep} from './physics.mjs';
import {scenario, stateAt, durationTicks, clockHz} from './timeline.mjs';
import {sessionRows, header} from './corpus.mjs';
import {decode} from './decoder.mjs';
import {neutral, wearSession, worn} from './wear.mjs';
import {createStage, errorTint} from './stage.mjs';
import {rotation} from './imu.mjs';
import {createSheet} from './sheet.mjs';
import {esc, readOptions, urlSync, markNav, bootDone, selectField, playButton, compareSection, viewSection, wireControls, player, rangeField, wireRanges, setRanges, drawConfusion, COMPARE} from './shell.mjs';

const OPTIONS = {
  mode: [['A', 'Palm A'], ['diff', 'A−B differential'], ['AB', 'Joint A+B · six axes']],
  compare: COMPARE,
};
const DEFAULTS = {mode: 'A', compare: 'ghost'};
const MODE_SHORT = {A: 'A', diff: 'A−B', AB: 'A+B'};
const SOURCE = {timeline: 'virtual timeline', manual: 'pose set by hand', wear: 'ring wear'};
const PLAY = 30, TICKS = clockHz / PLAY;               // real time: 4 ticks a frame
const pretty = (m) => m === 0 ? 'Open' : m === 31 ? 'Fist' : NAMES.filter((_, i) => m & (1 << i)).join(' + ');
const maskOf = (flex) => flex.reduce((m, v, i) => m + ((v >= .5) << i), 0);
const v3 = (v) => v.map((x) => x.toFixed(1)).join(' / ');
const MOUNT = [['remount', 'Ring displacement (mm)', -7, 7, .5], ['tilt', 'Ring tilt (°)', -90, 90, 1]];
const HAND = [['handRoll', 'Roll (°)', -180, 180, 1], ['handPitch', 'Pitch (°)', -90, 90, 1], ['handYaw', 'Yaw (°)', -180, 180, 1],
  ['closure', 'Flexion amplitude', .8, 1.2, .01], ['coupling', 'Neighbour flexion', 0, .5, .01]];
const SENSORS = [['sensorY', 'Sensor distal offset (mm)', 15, 55, 1], ['sensorZ', 'Sensor palm height (mm)', 4, 24, 1],
  ['baseline', 'A–B spacing (mm)', 0, 45, 1], ['noise', 'Sensor noise σ (µT)', 0, 12, .5]];
const WEAR = [['w.slide', 'Axial slide (mm)', -6, 6, .1], ['w.clock', 'Ring rotation (°)', -180, 180, .5], ['w.tilt', 'Disc tilt (°)', -80, 80, .5], ['w.radius', 'Centre radius (mm)', 5, 12, .1]];
const WEAR_TIME = [['minutes', 'Wear time (min)', 0, 120, .1], ['wseed', 'Wear trajectory seed', 251, 299, 1],
  ['drift', 'Creep amplitude', 0, 2, .1], ['slip', 'Slip amplitude', 0, 2, .1], ['settleScale', 'Settling time ×', .1, 3, .1]];

const wearVals = (m) => Object.fromEntries(['slide', 'clock', 'tilt', 'radius'].map((k) => ['w.' + k, m[k]]));

export function startBenchStage(doc = document) {
  const q = new URLSearchParams(location.search), preview = q.has('preview');
  const $ = (s) => doc.querySelector(s), assets = doc.body.dataset.assets || '';
  const opt = readOptions(q, OPTIONS, DEFAULTS);
  if (preview) opt.compare = 'truth';
  markNav(doc, 'bench');
  doc.title = 'SIMCAP · bench';
  $('#gl')?.setAttribute('aria-label', 'The simulated hand: the commanded chord, and the chord the readout decodes. Drag to orbit.');

  const stage = createStage($('#gl'), $('#xr'), {preview});
  if (!stage) { $('#nogl').hidden = false; bootDone(doc); return; }
  stage.compare(opt.compare);

  // ─── state ───
  const c = {...rigDefaults}, commands = [0, 0, 0, 0, 0];
  let bank = calibrate(c), calText = 'Factory session · six poses', rows = null;
  let source = 'timeline', seed = Number.isInteger(+q.get('seed')) && q.get('seed') ? +q.get('seed') : 301, s = scenario(seed), tick = 0, tally = {n: 0, ok: 0};
  const wear = {design: neutral(), finger: 0, chord: 31, minutes: 0, wseed: 251, options: {drift: 1, slip: 1, settleScale: 1}};

  // ─── the sheet ───
  const sheetEl = $('#sheet'), modeSeg = (cls) => `<div class="seg ${cls}" role="group" aria-label="Readout">${OPTIONS.mode.map(([v]) => `<button type="button" data-mode="${v}">${MODE_SHORT[v]}</button>`).join('')}</div>`;
  const ranges = (list, vals) => list.map(([k, t, lo, hi, st]) => rangeField(k, t, lo, hi, st, vals[k])).join('');
  sheetEl.querySelector('.peek').innerHTML = `
    <div class="peekrow">
      ${playButton}
      <div class="title"><strong>Bench · 32 chords</strong><span class="status" aria-live="polite"></span></div>
      ${modeSeg('mini')}
    </div>
    <div class="chips" role="group" aria-label="Fingers: tap to flex or extend">${NAMES.map((f, i) => `<button type="button" class="chip" data-finger="${i}" aria-pressed="false">${f}<b>—</b></button>`).join('')}</div>
    <input class="scrub" type="range" min="0" max="${durationTicks - 1}" value="0" step="1" aria-label="Virtual time">`;
  sheetEl.querySelector('.body').innerHTML = `
    <section><h3>Source</h3><div class="seg" role="group" aria-label="Source">${Object.entries(SOURCE).map(([v, t]) => `<button type="button" data-source="${v}">${t}</button>`).join('')}</div>
      <p class="readout" aria-live="polite"></p></section>
    <section><h3>Readout and calibration</h3>${selectField(OPTIONS, opt, 'mode', 'Readout')}
      <p class="hint calstate"></p>
      <div class="actions"><button type="button" class="toggle" data-act="openRef">Re-zero with open hand</button><button type="button" class="toggle" data-act="fitSix">Capture six references</button><button type="button" class="toggle" data-act="restore">Default session</button><button type="button" class="toggle" data-act="candidate">Capture-fit candidate</button></div></section>
    <section><h3>Sweep at this mount</h3><table><thead><tr><th>readout</th><th>exact / 512</th><th>at rail</th></tr></thead><tbody class="sweep"></tbody></table>
      <canvas class="confusion" aria-label="Confusion of the chosen readout: truth rows, decoded columns"></canvas>
      <p class="hint sweepnote"></p></section>
    <section><h3>Pose</h3><div class="grid2">${NAMES.map((f, i) => rangeField('f' + i, `${f} flexion (%)`, 0, 100, 1, 0)).join('')}</div>
      <div class="actions"><button type="button" class="toggle" data-act="open">Open</button><button type="button" class="toggle" data-act="fist">Fist</button></div></section>
    <section><h3>Mount</h3><div class="grid2">
      ${selectField({side: [['dorsal', 'Dorsal'], ['palmar', 'Palmar']]}, {side: c.side}, 'side', 'Disc mount')}
      ${selectField({polarity: [['mixed', 'Mixed + + − + −'], ['same', 'All toward palm']]}, {polarity: c.polarity}, 'polarity', 'North axis')}
      ${selectField({field: [['cylinder', 'Finite disc'], ['point', 'Point dipole']]}, {field: c.field}, 'field', 'Magnet model')}
      ${selectField({selected: NAMES.map((n, i) => [String(i), n])}, {selected: String(c.selected)}, 'selected', 'Adjust ring')}
      ${ranges(MOUNT, c)}</div></section>
    <section><h3>Hand and sensors</h3><div class="grid2">${ranges(HAND, c)}${ranges(SENSORS, c)}</div></section>
    <section class="timeline"><h3>Virtual timeline</h3><div class="grid2"><label class="field"><span>Scenario seed</span><input type="number" class="seed" value="${seed}" min="0" max="4294967295" step="1"></label></div>
      <div class="actions"><button type="button" class="toggle" data-act="train">Run trained models on this seed</button><button type="button" class="toggle" data-act="csv" hidden>Download seed CSV</button></div>
      <p class="hint trainout"></p><p class="hint">32 chords in a seeded order, a second each, at a 120 Hz virtual clock; the wrist turns as it goes. <a href="/simcap/a/2026-12-13-virtual-clock.md">Sampling-rate study</a></p></section>
    <section class="wear"><h3>Ring placement and wear</h3><div class="grid2">
      ${selectField({finger: NAMES.map((n, i) => [String(i), n])}, {finger: '0'}, 'finger', 'Edit finger')}
      ${selectField({sign: [['1', '+'], ['-1', '−']]}, {sign: '1'}, 'sign', 'Polarity')}
      ${selectField({chord: Array.from({length: 32}, (_, m) => [String(m), pretty(m)])}, {chord: '31'}, 'chord', 'Commanded chord')}
      ${ranges(WEAR, wearVals(wear.design[0]))}${ranges(WEAR_TIME, {...wear.options, minutes: 0, wseed: 251})}</div>
      <div class="actions"><button type="button" class="toggle" data-act="wcandidate">Tested layout</button><button type="button" class="toggle" data-act="wreset">Reference layout</button><button type="button" class="toggle" data-act="wslip">Jump to this ring's slip</button><button type="button" class="toggle" data-act="wexport">Export training burst</button></div>
      <p class="hint wearout"></p></section>
    ${compareSection}
    ${viewSection}
    <section class="about"><h3>What this is</h3>
      <p>One palm sensor (A), an optional second (B), five ring magnets, and a decoder that names the nearest of 32 open/flexed chords against references captured once, at one wrist attitude. The ghost is that decoded chord; a tinted finger is one it gets wrong. Turn the wrist and the Earth's field moves under a frozen calibration: the A−B differential cancels it, a single sensor does not.</p>
      <p>Synthetic: authored geometry, magnet model and noise. The capture-fit candidate is the mount the 2026-12-12 geometry search fitted to the GAMBIT recording. No hardware performance is claimed. The hand is drawn with the current thumb; the bench's field still comes from the archived physics and its legacy thumb.</p>
      <p class="links"><a href="/simcap/a/2026-12-13-remount-study.md">Remount study</a> · <a href="/simcap/a/2026-12-12-physical-bench.md">Physical bench</a> · <a href="/simcap/a/research-index.md">Research log</a> · <a href="/simcap/readme">README</a></p></section>`;

  const status = sheetEl.querySelector('.status'), scrub = sheetEl.querySelector('.scrub'), legend = $('#legend');
  const readout = sheetEl.querySelector('.readout'), chips = [...sheetEl.querySelectorAll('.chip')];
  let sweepDirty = true;
  const sheet = preview ? null : createSheet(sheetEl, {topbar: $('#topbar'), onInsets: (v) => stage.insets(v), onState: () => { sweepDirty = true; queueMicrotask(() => show()); }});   // (paused or set by hand, nothing else would redraw the readouts)
  if (preview) stage.insets({top: 0, right: 0, bottom: 0, left: 0});

  // ─── controls ───
  const sync = preview ? () => {} : urlSync(opt, DEFAULTS);
  const syncAll = () => { sync(); if (preview) return; const u = new URL(location.href); if (seed === 301) u.searchParams.delete('seed'); else u.searchParams.set('seed', seed); history.replaceState(history.state, '', u); };
  wireControls({doc, sheetEl, stage, opt, legend, sync, attitude: true});   // (compare, camera, toggles: the selects are wired here)
  const playback = player({doc, sheetEl, onScrub: (v) => { setSource('timeline'); tick = v; show(); }});
  const setSource = (v) => {
    source = v; if (v !== 'timeline') playback.set(false);
    for (const b of sheetEl.querySelectorAll('[data-source]')) b.setAttribute('aria-pressed', String(b.dataset.source === v));
  };
  sheetEl.querySelector('.play').addEventListener('click', () => { if (playback.playing) setSource('timeline'); });
  for (const b of sheetEl.querySelectorAll('[data-source]')) b.onclick = () => { setSource(b.dataset.source); if (b.dataset.source === 'timeline') playback.set(true); show(); };
  const setMode = (m) => {
    opt.mode = m; tally = {n: 0, ok: 0}; sync(); sweepDirty = true;
    for (const b of sheetEl.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    sheetEl.querySelector('select[data-k=mode]').value = m; show();
  };
  for (const b of sheetEl.querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
  const changed = () => { tally = {n: 0, ok: 0}; rows = null; sweepDirty = true; show(); };
  for (const sel of sheetEl.querySelectorAll('select[data-k]')) sel.onchange = () => {
    const k = sel.dataset.k, v = sel.value;
    if (k === 'mode') return setMode(v);
    if (['side', 'polarity', 'field', 'selected'].includes(k)) { c[k] = k === 'selected' ? +v : v; return changed(); }
    // (wear)
    if (k === 'finger') { wear.finger = +v; sheetEl.querySelector('select[data-k=sign]').value = String(wear.design[wear.finger].sign); setRanges(sheetEl.querySelector('.wear'), wearVals(wear.design[wear.finger])); }
    if (k === 'sign') wear.design[wear.finger].sign = +v;
    if (k === 'chord') wear.chord = +v;
    setSource('wear'); show();
  };
  wireRanges(sheetEl.querySelector('.body'), (k, v, ended) => {
    if (/^f\d$/.test(k)) { commands[+k[1]] = v / 100; setSource('manual'); return show(); }
    if (k in c) { c[k] = v; if (ended) changed(); else show(); return; }
    if (k.startsWith('w.')) wear.design[wear.finger][k.slice(2)] = v;
    else if (k === 'minutes') wear.minutes = v;
    else if (k === 'wseed') wear.wseed = v;
    else if (k in wear.options) wear.options[k] = v;
    setSource('wear'); show();
  });
  const seedIn = sheetEl.querySelector('.seed');
  seedIn.oninput = () => { const v = seedIn.valueAsNumber; if (!Number.isInteger(v) || v < 0 || v > 4294967295) return; seed = v; s = scenario(seed); tally = {n: 0, ok: 0}; syncAll(); setSource('timeline'); show(); };

  const say = (t) => { readout.textContent = t; };
  const fetchJson = async (name) => { const r = await fetch(assets + name); if (!r.ok) throw Error(`${name}: HTTP ${r.status}`); return r.json(); };
  let weights = null, exported = null;
  const acts = {
    openRef() { bank = rezero(bank, openReference(c, 503)); calText = 'Open-hand re-zero · finger changes frozen'; changed(); },
    fitSix() { bank = calibrate(c, 503); calText = 'Six poses captured at the current settings'; changed(); },
    restore() { Object.assign(c, rigDefaults); bank = calibrate(c); calText = 'Factory session · six poses'; refreshInputs(); changed(); },
    async candidate() { Object.assign(c, (await fetchJson('2026-12-12-geometry-grid.json')).best.config); refreshInputs(); calText += ' · mount changed since'; changed(); },
    open() { commands.fill(0); setRanges(sheetEl, Object.fromEntries(commands.map((v, i) => ['f' + i, 0]))); setSource('manual'); show(); },
    fist() { commands.fill(1); setRanges(sheetEl, Object.fromEntries(commands.map((v, i) => ['f' + i, 100]))); setSource('manual'); show(); },
    async train(btn) {
      btn.disabled = true; const out = sheetEl.querySelector('.trainout'); out.textContent = 'Generating virtual observations…';
      try {
        weights ??= await fetchJson('2026-12-13-decoder.json');
        const all = sessionRows(seed, true, 2), settled = all.filter((r) => r[10] === 1);
        const scores = ['A', 'diff', 'joint'].map((m) => `${m} ${settled.filter((r) => decode([r.slice(2, 5), r.slice(5, 8)], m, weights) === r[9]).length}/${settled.length}`);
        exported = {seed, text: [header, ...all.map((r) => r.join(','))].join('\n') + '\n'};
        out.textContent = `Seed ${seed}, settled chords, trained decoders: ${scores.join(' · ')}`; sheetEl.querySelector('[data-act=csv]').hidden = false;
      } finally { btn.disabled = false; }
    },
    csv() { if (exported) download(`simcap-seed-${exported.seed}.csv`, exported.text, 'text/csv'); },
    async wcandidate() { const r = await fetchJson('2026-12-13-wear-search.json'); wear.design = r.designs[r.chosen].map((m) => ({...m})); refreshWear(); },
    wreset() { wear.design = neutral(); refreshWear(); },
    wslip() { wear.minutes = wearSession(wear.wseed)[wear.finger].event; refreshWear(); },
    wexport() {
      const mounts = worn(wear.design, wearSession(wear.wseed), wear.minutes, wear.options);
      download(`simcap-wear-${wear.wseed}-${wear.minutes.toFixed(1)}.json`, JSON.stringify({schema: 'simcap-wear-burst-1', seed: wear.wseed, minutes: wear.minutes, options: wear.options, nominal: wear.design, effective: mounts, columns: header.split(','), rows: sessionRows(wear.wseed, true, 2, mounts)}), 'application/json');
    },
  };
  for (const b of sheetEl.querySelectorAll('[data-act]')) b.onclick = async () => { try { await acts[b.dataset.act](b); } catch (e) { say(e.message); } };
  function refreshInputs() {
    setRanges(sheetEl.querySelector('.body'), Object.fromEntries([...MOUNT, ...HAND, ...SENSORS].map(([k]) => [k, c[k]])));
    for (const k of ['side', 'polarity', 'field', 'selected']) sheetEl.querySelector(`select[data-k=${k}]`).value = String(c[k]);
  }
  function refreshWear() {
    const w = sheetEl.querySelector('.wear');
    setRanges(w, {...wearVals(wear.design[wear.finger]), minutes: wear.minutes, wseed: wear.wseed, ...wear.options});
    w.querySelector('select[data-k=sign]').value = String(wear.design[wear.finger].sign);
    setSource('wear'); show();
  }
  for (const b of chips) b.onclick = () => {
    const i = +b.dataset.finger;
    if (source !== 'manual') { const f = current().flex; f.forEach((v, j) => { commands[j] = v >= .5 ? 1 : 0; }); }
    commands[i] = commands[i] >= .5 ? 0 : 1;
    setRanges(sheetEl, Object.fromEntries(commands.map((v, j) => ['f' + j, Math.round(100 * v)])));
    setSource('manual'); show();
  };
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], {type})), a = doc.createElement('a');
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ─── what is on the stage now: the pose, its rig, the reading, the decode ───
  function current() {
    if (source === 'wear') {
      const r = rng(wear.wseed + 7300), cfg = {...rigDefaults, closure: .94 + .12 * r(), sensorY: 30 + 6 * r(), sensorZ: 8 + 4 * r()};
      const mounts = worn(wear.design, wearSession(wear.wseed), wear.minutes, wear.options), flex = bits(wear.chord);
      const p = plant(flex, {...cfg, mounts}), wbank = Array.from({length: 32}, (_, m) => plant(bits(m), {...cfg, mounts: wear.design}).field[0]);
      const best = closest(p.field[0], wbank);
      return {flex, p, rig: {...cfg, mounts: wear.design}, best, target: wear.chord, mounts};
    }
    let flex = commands, rig = c, moving = false, target = maskOf(commands), noiseSeed = c.seed + 1107;
    if (source === 'timeline') {
      const st = stateAt(s, tick);
      flex = st.truth.flex; moving = st.truth.moving; target = st.truth.target; noiseSeed = (Math.imul(seed, 16777619) ^ tick) >>> 0;
      rig = {...c, handRoll: c.handRoll + st.rig.handRoll, handPitch: c.handPitch + st.rig.handPitch, handYaw: c.handYaw + st.rig.handYaw};
    }
    const p = plant(flex, rig), obs = measure(p.field, rig.noise, rng(noiseSeed));
    const best = bank[opt.mode] ? closest(encode(obs, opt.mode), bank[opt.mode]) : null;
    return {flex, p, rig, obs, best, moving, target};
  }
  function show() {
    let k;
    try { k = current(); }
    catch (e) { status.textContent = `outside the evaluated domain: ${e.message}`; stage.set({truth: null, estimate: null}); bootDone(doc); return; }
    const {flex, p, rig, best, moving, target, obs} = k, guess = best?.[0].mask;
    const decoded = guess == null ? null : bits(guess);
    // drawn with the current hand (the v2 thumb). The bench's field is still the archived physics, whose thumb is the
    // legacy two-segment one, so the drawn thumb ring is not exactly where the field's thumb magnet is.
    const drawn = (cmd, pl, r) => ({...pl, fingers: handPose(chordPose(cmd, r), r)});
    const estimate = decoded ? drawn(decoded, plant(decoded, rig), rig) : null;
    const wrong = decoded ? decoded.map((b, i) => Math.abs(b - flex[i])) : null;
    // (the decoder estimates no attitude: its references were captured at one, and the A−B differential is what copes)
    stage.attitude({truth: rotation(rig.handYaw, rig.handPitch, rig.handRoll), note: 'decoder: no attitude'});
    stage.set({truth: drawn(flex, p, k.mounts ? {...rig, mounts: k.mounts} : rig), estimate, tints: wrong ? wrong.map(errorTint) : [null, null, null, null, null]});
    bootDone(doc);
    if (preview) { window.__simcap = {view: 'bench', preview: true}; return; }
    if (source === 'timeline' && !moving && guess != null) { tally.n++; tally.ok += guess === target; }
    scrub.value = String(tick);
    chips.forEach((b, i) => {
      b.querySelector('b').textContent = `${Math.round(100 * flex[i])}%`;
      b.setAttribute('aria-pressed', String(flex[i] >= .5));
      const t = wrong && errorTint(wrong[i]); b.style.backgroundImage = t && t[3] > .01 ? `linear-gradient(rgba(245,133,82,${(t[3] * .7).toFixed(2)}),rgba(245,133,82,${(t[3] * .7).toFixed(2)}))` : '';
    });
    const said = source === 'wear' ? 'A, time-zero calibration' : MODE_SHORT[opt.mode];
    const head = guess == null ? 'calibration unusable for this readout: a reference reached its rail'
      : moving ? `between chords · ${said} reads ${pretty(guess)}` : `${pretty(target)} → ${said} reads ${pretty(guess)}${guess === target ? ' ✓' : ''}`;
    status.textContent = source === 'timeline' && tally.n > 20 ? `${head} · ${(100 * tally.ok / tally.n).toFixed(0)}% of settled frames` : head;
    if (sheet && sheet.state !== 'peek') {
      say(guess == null ? head : source === 'wear'
        ? `Minute ${wear.minutes.toFixed(1)} of wear: commanded ${pretty(target)}, decoded ${pretty(guess)} (${best[0].distance.toFixed(1)} µT, next ${pretty(best[1].mask)}). Each ring's mount has crept and slipped since its calibration.`
        : `${SOURCE[source]} · ${moving ? 'between chords' : pretty(target)} · nearest ${pretty(guess)} (${best[0].distance.toFixed(1)} µT), next ${pretty(best[1].mask)} (${best[1].distance.toFixed(1)} µT). Palm A ${v3(obs[0].uT)} µT. Closest sensor–magnet ${(1000 * p.minDistance).toFixed(1)} mm.`);
      sheetEl.querySelector('.calstate').textContent = calText;
      if (source === 'wear') {
        const m = k.mounts[wear.finger];
        sheetEl.querySelector('.wearout').textContent = `${NAMES[wear.finger]} now: slide ${m.slide.toFixed(2)} mm, rotation ${m.clock.toFixed(1)}°, tilt ${m.tilt.toFixed(1)}°, radius ${m.radius.toFixed(2)} mm.`;
      }
      if (sweepDirty) paintSweep();
    }
    window.__simcap = {view: 'bench', source, tick, mode: opt.mode, target, guess, moving, compare: opt.compare, sheet: sheet?.state, tally: {...tally}};
  }
  function paintSweep() {
    sweepDirty = false;
    try { rows ??= sweep(c, bank); }
    catch (e) { sheetEl.querySelector('.sweep').innerHTML = ''; sheetEl.querySelector('.sweepnote').textContent = 'Outside the evaluated domain.'; return; }
    sheetEl.querySelector('.sweep').innerHTML = Object.entries(rows).map(([m, r]) => `<tr><td>${esc(OPTIONS.mode.find(([v]) => v === m)[1])}</td><td class="${r.n && r.correct === r.n ? 'good' : 'warn'}">${r.n ? r.correct : 'reference at rail'}</td><td>${r.n ? r.rails : '—'}</td></tr>`).join('');
    if (rows[opt.mode]?.n) drawConfusion(sheetEl.querySelector('.confusion'), rows[opt.mode].confusion);
    sheetEl.querySelector('.sweepnote').textContent = `32 chords × 16 noise draws at this mount and attitude (seed ${c.seed + 1009}), decoded by the chosen readout. Green: right; amber: confused.`;
  }

  setSource('timeline'); setMode(opt.mode);
  if (preview) { commands.splice(0, 5, 0, .68, .25, .85, 0); source = 'manual'; playback.set(false); show(); return; }
  let last = 0;
  const loop = (t) => {
    if (playback.playing && source === 'timeline' && t - last > 1000 / PLAY) { last = t; tick = (tick + TICKS) % durationTicks; if (tick < TICKS) tally = {n: 0, ok: 0}; show(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
