// SIMCAP stage views: the parts every view on the stage shares (options from the URL and back, the worker, the
// play button and scrub, compare and camera controls, the trace). Each view (single-stage.mjs, array-stage.mjs)
// owns its session, its readouts and its sheet's words.

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
export const COMPARE = [['ghost', 'Ghost'], ['bones', 'Bones'], ['split', 'Split'], ['truth', 'Truth'], ['estimate', 'Estimate']];
export const LEGEND = {
  ghost: '<i class="sw truth"></i>simulated truth <i class="sw ghost"></i>estimate',
  bones: '<i class="ln dash"></i>truth <i class="ln"></i>estimate <i class="ln gap"></i>gap',
  split: '<i class="sw truth"></i>truth · <i class="sw est"></i>estimate',
  truth: '<i class="sw truth"></i>simulated truth',
  estimate: '<i class="sw est"></i>estimate',
};

/** the options asked in the URL, where they are offered; the defaults otherwise */
export function readOptions(q, options, defaults) {
  return Object.fromEntries(Object.entries(defaults).map(([k, v]) => {
    const asked = q.get(k); return [k, asked && options[k].some(([o]) => String(o) === asked) ? asked : v];
  }));
}
/** writes the options that differ from the defaults into the URL (the rest of the query, `view` included, is kept) */
export function urlSync(opt, defaults) {
  return () => {
    const u = new URL(location.href);
    for (const k of Object.keys(defaults)) { if (opt[k] === defaults[k]) u.searchParams.delete(k); else u.searchParams.set(k, opt[k]); }
    history.replaceState(history.state, '', u);
  };
}
/** the lab's bundle as a worker serving `name` (client/main.ts), or null where there is none */
export function spawnWorker(doc, name, onmessage, onfail) {
  try {
    const src = doc.querySelector('script[type=module][src]')?.getAttribute('src') ?? doc.querySelector('script[src]')?.getAttribute('src');
    if (!src || typeof Worker === 'undefined' || new URLSearchParams(location.search).has('noworkers')) return null;
    const u = new URL(src, location.href); u.searchParams.set('worker', name);
    const w = new Worker(u, {type: 'module'});
    w.onmessage = (e) => onmessage(e.data);
    w.onerror = () => onfail();
    return w;
  } catch { return null; }
}
/** the boot layer (simcap.html #boot): what is happening until the view's first hand is drawn. Steps cross-fade;
 *  bootDone fades the layer out and the stage, legend and sheet in. Both are no-ops once booted. */
export function bootStep(doc, text) {
  const el = doc.querySelector('#boot .step');
  if (!el || !doc.body.classList.contains('booting') || el.textContent === text) return;
  el.dataset.js = '1'; el.classList.add('swap');
  setTimeout(() => { el.textContent = text; el.classList.remove('swap'); }, 160);
}
export function bootDone(doc) {
  if (!doc.body.classList.contains('booting')) return;
  // (one frame later, so the stage has drawn the hand before it fades in)
  requestAnimationFrame(() => requestAnimationFrame(() => doc.body.classList.remove('booting')));
}
/** marks the top bar's link for this view */
export function markNav(doc, view) {
  for (const a of doc.querySelectorAll('#topbar .views a')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

// ─── markup ───
export const selectField = (options, opt, k, label) => `<label class="field"><span>${label}</span><select data-k="${k}">${options[k].map(([v, t]) => `<option value="${v}"${String(v) === opt[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
export const playButton = `<button class="play round" type="button" aria-label="Pause"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="i-pause" d="M4 3h3v10H4zM9 3h3v10H9z"/><path class="i-play" d="M4 2.5l9.5 5.5L4 13.5z"/></svg></button>`;
// Compare and the camera live on the scene (#scenebar, beside the canvas), not in the sheet: the sections below are
// kept as exports so the stages' templates need no change, and render nothing.
export const miniCompare = '';
export const compareSection = '';
export const viewSection = '';
const VIEW_BUTTONS = [['palm', 'Palm'], ['back', 'Back'], ['side', 'Side'], ['home', 'Reset']];
const sceneBarHTML = (withCompare, withWorld) => `${withCompare ? `<div class="seg v" role="group" aria-label="Compare">${COMPARE.map(([v, t]) => `<button type="button" data-compare="${v}">${t === 'Estimate' ? 'Est.' : t}</button>`).join('')}</div>` : ''}
  <div class="seg v" role="group" aria-label="Camera">${VIEW_BUTTONS.map(([v, t]) => `<button type="button" data-view="${v}">${t}</button>`).join('')}</div>
  <div class="seg v" role="group" aria-label="Layers"><button type="button" class="toggle" data-toggle="xray" aria-pressed="false" title="Draw the skeletons, ring magnets and sensors">X-ray</button><button type="button" class="toggle" data-toggle="bare" aria-pressed="false" title="Hide the strap, rings and sensor">Bare</button>${withWorld ? '<button type="button" class="toggle" data-toggle="world" aria-pressed="false" title="Draw each hand at its own wrist attitude, true and estimated, and orbit the world (up stays up, north is marked)">World</button>' : ''}</div>`;

/** fades the bar's lower edge while there is more to scroll to */
function fadeMore(bar) {
  const paint = () => bar.classList.toggle('more', bar.scrollHeight - bar.scrollTop - bar.clientHeight > 4);
  bar.onscroll = paint; if (typeof ResizeObserver !== 'undefined') new ResizeObserver(paint).observe(bar); paint();
}

/** wires the scenario selects (`onScenario` after one changes; none wired without it), compare, camera and toggles */
export function wireControls({doc, sheetEl, stage, opt, legend, sync, onScenario, compare = true, legends = LEGEND, attitude = false, xray = false}) {
  const bar = doc.getElementById('scenebar');
  if (bar) { bar.innerHTML = sceneBarHTML(compare, attitude); bar.hidden = false; bar.title = 'Drag the hand to orbit, pinch or scroll to zoom, double-tap to reset'; fadeMore(bar); }
  const paintCompare = () => {
    for (const b of doc.querySelectorAll('[data-compare]')) b.setAttribute('aria-pressed', String(b.dataset.compare === opt.compare));
    legend.innerHTML = legends[opt.compare] ?? LEGEND[opt.compare];
  };
  if (onScenario) for (const sel of sheetEl.querySelectorAll('select[data-k]')) sel.onchange = () => { opt[sel.dataset.k] = sel.value; sync(); onScenario(); };
  for (const b of doc.querySelectorAll('[data-compare]')) b.onclick = () => { opt.compare = b.dataset.compare; stage.compare(opt.compare); paintCompare(); sync(); };
  for (const b of doc.querySelectorAll('#scenebar [data-view]')) b.onclick = () => stage.view(b.dataset.view);
  for (const b of doc.querySelectorAll('#scenebar [data-toggle]')) b.onclick = () => {
    const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on));
    if (b.dataset.toggle === 'xray') stage.xray(on); else if (b.dataset.toggle === 'world') stage.world(on); else stage.hardware(!on);
  };
  paintCompare();
  if (xray) doc.querySelector('#scenebar [data-toggle="xray"]')?.click();
  return {legend: paintCompare};
}

/** the play button, the scrub and the space bar. `onScrub(frame)` as the scrub moves. */
export function player({doc, sheetEl, onScrub}) {
  const play = sheetEl.querySelector('.play'), scrub = sheetEl.querySelector('.scrub');
  const p = {
    playing: true,
    set(on) { p.playing = on; play.setAttribute('aria-label', on ? 'Pause' : 'Play'); play.classList.toggle('paused', !on); },
  };
  play.onclick = () => p.set(!p.playing);
  let resume = false;
  scrub.addEventListener('pointerdown', () => { resume = p.playing; p.set(false); });
  scrub.addEventListener('input', () => onScrub(+scrub.value));
  scrub.addEventListener('change', () => { if (resume) p.set(true); resume = false; });
  doc.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target === doc.body) { e.preventDefault(); p.set(!p.playing); } });
  return p;
}

/** a trace of the last `span` frames up to frame k: one row per entry, truth thick and pale, estimate thin and amber.
 *  `rows`: [{name, truth: (a) => 0..1, est: (a) => 0..1 or null}] */
export function drawTrace(canvas, rows, k, span) {
  const r = canvas.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d'); g.clearRect(0, 0, W, H);
  const lo = Math.max(0, k - span), rowH = H / rows.length, X = (a) => 6 * dpr + (a - lo) / span * (W - 12 * dpr);
  rows.forEach((row, j) => {
    const y0 = j * rowH, Y = (v) => y0 + rowH - 6 * dpr - (rowH - 18 * dpr) * Math.max(0, Math.min(1, v));
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y0 + rowH - .5); g.lineTo(W, y0 + rowH - .5); g.stroke();
    g.fillStyle = 'rgba(220,232,228,.6)'; g.font = `${10 * dpr}px ui-monospace,monospace`; g.fillText(row.name, 6 * dpr, y0 + 11 * dpr);
    for (const [key, col, wd] of [['truth', 'rgba(214,228,220,.55)', 3.5], ['est', '#eab777', 1.5]]) {
      g.strokeStyle = col; g.lineWidth = wd * dpr; g.lineJoin = 'round'; g.beginPath();
      let pen = false;
      for (let a = lo; a <= k; a++) {
        const v = row[key](a);
        if (v == null) { pen = false; continue; }
        if (pen) g.lineTo(X(a), Y(v)); else { g.moveTo(X(a), Y(v)); pen = true; }
      }
      g.stroke();
    }
  });
}

/** a labelled slider: `<input data-r=key>` with its value shown in the label's <output> */
export const rangeField = (key, title, min, max, step, value) => `<label class="field range"><span>${esc(title)}<output>${value}</output></span><input type="range" data-r="${key}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
/** wires every `[data-r]` slider under `root`: `onInput(key, value, ended)` as it moves (ended once it is let go) */
export function wireRanges(root, onInput) {
  for (const s of root.querySelectorAll('input[data-r]')) {
    const out = s.parentElement.querySelector('output');
    s.oninput = () => { out.value = s.value; onInput(s.dataset.r, +s.value, false); };
    s.onchange = () => onInput(s.dataset.r, +s.value, true);
  }
}
/** sets `[data-r]` sliders (and their outputs) from `values` without firing them */
export function setRanges(root, values) {
  for (const s of root.querySelectorAll('input[data-r]')) if (s.dataset.r in values) { s.value = values[s.dataset.r]; s.parentElement.querySelector('output').value = s.value; }
}
/** a 32 × 32 chord confusion grid: truth rows, decoded columns */
export function drawConfusion(canvas, confusion, n = 16) {
  const r = canvas.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr);
  if (canvas.width !== W || canvas.height !== W) { canvas.width = W; canvas.height = W; }
  const g = canvas.getContext('2d'), c = W / 32; g.clearRect(0, 0, W, W);
  for (let a = 0; a < 32; a++) for (let b = 0; b < 32; b++) {
    const v = confusion[a][b] / n;
    g.fillStyle = v ? (a === b ? `rgba(143,221,176,${.18 + .82 * v})` : `rgba(245,160,100,${.25 + .75 * v})`) : 'rgba(255,255,255,.04)';
    g.fillRect(b * c + .5, a * c + .5, c - 1, c - 1);
  }
}
