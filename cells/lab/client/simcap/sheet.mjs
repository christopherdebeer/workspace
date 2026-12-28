// A frosted-glass sheet over a full-screen stage: collapsed to a peek by default, dragged or tapped open to half or
// full. On a phone it rises from the bottom edge; on a wide screen it is a card docked at the right. It tells the
// stage how much of the screen it covers (`onInsets`), so the stage can frame its subject in what is left.
const STATES = ['peek', 'half', 'full'];
const WIDE = '(min-width: 900px)';

export function createSheet(el, {onInsets = () => {}, onState = () => {}, topbar = null} = {}) {
  const grip = el.querySelector('.grip'), peek = el.querySelector('.peek'), body = el.querySelector('.body');
  const wide = window.matchMedia(WIDE);
  let state = el.dataset.state && STATES.includes(el.dataset.state) ? el.dataset.state : 'peek', drag = null;

  // (the height of the sheet shown in each state, in CSS pixels)
  const full = () => {
    const top = topbar ? topbar.getBoundingClientRect().bottom : 0;
    return Math.max(220, window.innerHeight - top - (wide.matches ? 32 : 8));
  };
  const heights = () => {
    const f = full(), p = Math.min(f, grip.offsetHeight + peek.offsetHeight + 6);
    return {peek: p, half: Math.min(f, Math.max(p + 140, Math.round(window.innerHeight * (wide.matches ? .62 : .52)))), full: f};
  };
  // (on a phone, the 38 px under the top bar hold the legend and the wrist numbers: the subject is framed below them)
  function place(h, animate) {
    const f = full();
    el.style.height = `${f}px`;
    el.style.transition = animate ? '' : 'none';
    el.style.transform = `translateY(${Math.max(0, f - h)}px)`;
    body.style.maxHeight = `${Math.max(0, h - grip.offsetHeight - peek.offsetHeight)}px`;
    // (the scene's own controls end where the sheet begins)
    document.documentElement.style.setProperty('--sheet', `${wide.matches ? 0 : Math.round(h)}px`);
    if (wide.matches) onInsets({top: 0, right: el.getBoundingClientRect().width + 32, bottom: 0, left: 0});
    else onInsets({top: topbar ? topbar.getBoundingClientRect().bottom + 38 : 0, strip: 38, right: 0, bottom: h, left: 0});
  }
  function set(next, animate = true) {
    state = next; el.dataset.state = state;
    grip.setAttribute('aria-expanded', String(state !== 'peek'));
    grip.setAttribute('aria-label', state === 'peek' ? 'Open controls' : state === 'half' ? 'Expand controls' : 'Collapse controls');
    body.inert = state === 'peek';
    place(heights()[state], animate); onState(state);
  }

  // ─── drag: the grip and the peek's own surface (not its buttons and inputs) ───
  const draggable = (t) => !t.closest('button:not(.grip), input, select, a, label');
  const down = (e) => {
    if (!draggable(e.target)) return;
    drag = {y: e.clientY, t: performance.now(), h: heights()[state], v: 0, moved: 0, last: e.clientY, lt: performance.now()};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    if (!drag) return;
    const now = performance.now(), dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.abs(dy));
    drag.v = (e.clientY - drag.last) / Math.max(1, now - drag.lt); drag.last = e.clientY; drag.lt = now;
    if (drag.moved > 4) place(Math.min(full(), Math.max(heights().peek * .8, drag.h - dy)), false);
  };
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null;
    if (d.moved <= 4) { if (e.type === 'pointerup' && e.target.closest('.grip, .peek')) set(state === 'peek' ? 'half' : 'peek'); return; }
    const hs = heights(), h = d.h - (e.clientY - d.y) - d.v * 180;   // (a flick carries)
    set(STATES.reduce((a, b) => Math.abs(hs[b] - h) < Math.abs(hs[a] - h) ? b : a));
  };
  for (const t of [grip, peek]) {
    t.addEventListener('pointerdown', down); t.addEventListener('pointermove', move);
    t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  }
  grip.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(state === 'peek' ? 'half' : 'peek'); }
    if (e.key === 'ArrowUp') { e.preventDefault(); set(STATES[Math.min(2, STATES.indexOf(state) + 1)]); }
    if (e.key === 'ArrowDown') { e.preventDefault(); set(STATES[Math.max(0, STATES.indexOf(state) - 1)]); }
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'peek') set('peek'); });
  const again = () => set(state, false);
  window.addEventListener('resize', again); wide.addEventListener?.('change', again);
  new ResizeObserver(again).observe(peek);
  set(state, false);
  foldSections(body);
  return {set, get state() { return state; }, refresh: again, unfold: (section) => fold(section, false)};
}

// ─── collapsible sections: each body section's heading becomes a toggle. Secondary sections (Compare, View, What this
// is) start folded; whatever the reader opens or closes is remembered per view in this browser. ───
const FOLDED = new Set(['compare', 'view', 'what this is']);
const foldKey = (section) => `simcap.fold.${new URLSearchParams(location.search).get('view') || 'single'}.${section.dataset.fold}`;
function fold(section, folded, remember = true) {
  section.classList.toggle('folded', folded);
  section.querySelector(':scope > h3 > .fold')?.setAttribute('aria-expanded', String(!folded));
  if (remember) try { localStorage.setItem(foldKey(section), folded ? '1' : '0'); } catch {}
}
export function foldSections(body) {
  for (const section of body.querySelectorAll(':scope > section')) {
    const h = section.querySelector(':scope > h3'); if (!h || h.querySelector('.fold')) continue;
    const title = h.textContent.trim();
    section.dataset.fold = title.toLowerCase();
    h.innerHTML = `<button type="button" class="fold" aria-expanded="true">${h.innerHTML}</button>`;
    h.firstChild.addEventListener('click', () => fold(section, !section.classList.contains('folded')));
    let saved = null; try { saved = localStorage.getItem(foldKey(section)); } catch {}
    fold(section, saved == null ? FOLDED.has(section.dataset.fold) : saved === '1', false);
  }
}
