import { KINDS, SHOWCASE, groups, EXPERIMENTS, type Experiment } from './experiments';
import { HEAD, esc } from './look';
import { shareTags } from './share';

/**
 * The lab's front page: for finding an experiment, and for seeing it run before opening it. Made for a phone held in
 * one hand; a wide screen gets the same parts side by side.
 *
 *   the finder   search and the kinds, always at the top
 *   the stage    one experiment running large, with its other ways in; it goes round SHOWCASE until it's touched. On a
 *                phone, a tile opens it over the page, and it swipes from one to the next; on a wide screen it stays beside
 *                the tiles and a tile puts its experiment on it
 *   the tiles    every experiment: a picture (posters.mjs) and a line. The experiment itself takes the picture's place in
 *                a tile or two at a time, moving round those in view once the page is still
 *
 * What runs is the experiment, in a frame, at its `preview` query: it costs a whole GL context and the lab's whole
 * bundle, so there are never more than LIVE of them, and one that's done with is taken down at once.
 *
 * Where it is stays in the address (`?q=` what's searched for, `?kind=`, `?x=` the one on the stage), so coming back from
 * an experiment comes back to the same place, and a link to any of it can be shared.
 */
export interface Poster { hash: string; colour: string }

/** what the page's script needs of an experiment */
const entry = (e: Experiment, readme: boolean, p?: Poster) => ({
  id: e.id, title: e.title, kind: e.group, line: e.line, blurb: e.blurb, tags: e.tags, preview: e.preview, cell: e.at ? 1 : 0,
  ways: e.presets.map((w) => [w.label, w.query]), readme: readme ? 1 : 0, poster: p ? `/~/p/${e.id}/${p.hash}.jpg` : '', colour: p?.colour ?? '',
});

export function frontPage(posters: Record<string, Poster>, hasReadme: (e: Experiment) => boolean, card?: string): string {
  const data = Object.fromEntries(EXPERIMENTS.map((e) => [e.id, entry(e, hasReadme(e), posters[e.id])]));
  const tile = (e: Experiment) => {
    const d = data[e.id];
    return `<a class="tile" href="/${e.id}" data-id="${e.id}"><span class="pic"${d.colour ? ` style="background:${d.colour}"` : ''}>${d.poster ? `<img src="${d.poster}" alt="" width="360" height="450" loading="lazy" decoding="async">` : ''}</span><b class="px">${esc(e.title)}${e.at ? ' <i title="a cell of its own">↗</i>' : ''}</b><span class="line">${esc(e.line)}</span></a>`;
  };
  const kinds = groups();
  const cells = EXPERIMENTS.filter((e) => e.at).length;
  return `${HEAD('Lab')}
${shareTags({ path: '/', title: 'Lab', line: `${EXPERIMENTS.length} experiments in 3D, drawing, play and interface`, about: `${EXPERIMENTS.length} experiments in 3D, drawing, play and interface, running in the page.`, alt: 'Pictures of some of the experiments', card })}
<style>${CSS}</style>
</head>
<body>
<header class="bar"><h1 class="px"><a href="/">Lab</a></h1><span class="muted">${EXPERIMENTS.length} experiments, running</span></header>
<nav class="finder" aria-label="Find an experiment">
  <div class="search"><input id="q" type="search" placeholder="find: a game, sound, nature…" aria-label="Search the experiments" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></div>
  <div class="kinds" role="group" aria-label="Kinds"><button type="button" class="chip" data-kind="" aria-pressed="true">All <i>${EXPERIMENTS.length}</i></button><button type="button" class="chip" data-kind="Recent" aria-pressed="false" hidden>Recent <i></i></button>${kinds.map((g) => `<button type="button" class="chip" data-kind="${g.name}" aria-pressed="false">${g.name} <i>${g.experiments.length}</i></button>`).join('')}</div>
</nav>
<div class="page">
<div class="hold"><section id="stage" aria-label="On the stage">
  <div class="screen"><img alt=""><a class="through" href="/"><span class="px run">live</span></a><i class="turn"></i></div>
  <div class="about">
    <div class="head"><h2 class="px"></h2><span class="muted kind"></span></div>
    <p class="line"></p>
    <p class="blurb muted"></p>
    <div class="ways" role="group" aria-label="Ways in"></div>
    <div class="tags"></div>
    <div class="acts"><a class="go" href="/">open &rarr;</a><button type="button" class="more">more</button><a class="notes" href="/">notes</a><button type="button" class="prev" aria-label="Previous">&larr;</button><button type="button" class="next" aria-label="Next">&rarr;</button></div>
  </div>
  <button type="button" class="shut" aria-label="Close">&times;</button>
</section></div>
<main>
  <p class="found" role="status" hidden></p>
  <section class="kind results" hidden><div class="grid"></div></section>
${kinds.map((g) => `  <section class="kind" data-kind="${g.name}"><h2 class="px">${g.name} <span class="muted">${KINDS[g.name]}</span></h2><div class="grid">${g.experiments.map(tile).join('')}</div></section>`).join('\n')}
  <p class="muted foot">${cells} of these (↗) live outside the lab, at addresses of their own.</p>
</main>
</div>
<script>const LAB = ${JSON.stringify(data).replace(/</g, '\\u003c')}, SHOWCASE = ${JSON.stringify(SHOWCASE)};</script>
<script>${SCRIPT}</script>
</body>
</html>`;
}

const CSS = `
  html { scroll-padding-top: 112px; }
  html.over { overflow: hidden; }
  body { padding-top: 0; }
  .bar { padding-top: max(14px, env(safe-area-inset-top)); border: 0; }
  h1 { font-size: 22px; margin: 0; }
  h1 a { text-decoration: none; }
  i { font-style: normal; }
  button, input { font: inherit; color: inherit; }
  button { background: none; cursor: pointer; }
  :focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }

  .finder { position: sticky; top: 0; z-index: 5; background: var(--paper); margin: 0 -16px; padding: 6px 16px 0; border-bottom: 1px solid var(--rule); }
  /* (16px: any smaller and an iPhone zooms the page to the field) */
  .search input { width: 100%; height: 44px; font-size: 16px; padding: 0 12px; background: transparent; border: 1px solid var(--rule); border-radius: 0; -webkit-appearance: none; appearance: none; }
  .search input::placeholder { color: var(--soft); opacity: 1; }
  .kinds, .ways { display: flex; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .kinds::-webkit-scrollbar, .ways::-webkit-scrollbar { display: none; }
  .kinds { margin: 0 -16px; padding: 0 10px; }
  .chip { flex: none; height: 44px; padding: 0 8px; border: 0; white-space: nowrap; color: var(--soft); }
  .chip i { font-size: 11px; }
  .chip[aria-pressed="true"] { color: var(--ink); box-shadow: inset 0 -3px var(--ink); }

  .hold { margin: 0 -16px; }
  #stage { position: relative; background: var(--paper); }
  .screen { position: relative; height: min(54svh, 125vw); overflow: hidden; background: var(--faint); touch-action: pan-y; }
  .screen img, .screen iframe, .pic img, .pic iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; object-fit: cover; }
  .screen iframe, .pic iframe { pointer-events: none; opacity: 0; transition: opacity .5s; }
  iframe.on { opacity: 1 !important; }
  .through { position: absolute; inset: 0; z-index: 1; }
  .run { position: absolute; left: 12px; bottom: 10px; font-size: 11px; line-height: 1; padding: 4px 6px 5px; background: var(--paper); color: var(--ink); opacity: 0; transition: opacity .3s; }
  .live .run { opacity: 1; }
  .turn { position: absolute; z-index: 2; left: 0; bottom: 0; height: 3px; width: 100%; background: var(--ink); transform: scaleX(0); transform-origin: left; }
  .turning .turn { transform: scaleX(1); transition: transform var(--turn) linear; }
  .about { padding: 10px 16px 14px; border-bottom: 1px solid var(--rule); }
  .head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .head h2 { font-size: 18px; line-height: 1.25; margin: 0; }
  .about p { margin: 4px 0 10px; }
  .ways { gap: 6px; margin: 0 -16px 10px; padding: 0 16px; }
  .ways button { flex: none; height: 40px; padding: 0 12px; border: 1px solid var(--rule); white-space: nowrap; }
  .ways button[aria-pressed="true"] { background: var(--ink); color: var(--paper); }
  .tags { display: flex; flex-wrap: wrap; gap: 0 14px; margin-bottom: 8px; }
  .tags button { border: 0; padding: 8px 0; color: var(--soft); text-decoration: underline; text-underline-offset: 3px; }
  .acts { display: flex; gap: 6px; }
  .acts > * { height: 46px; min-width: 46px; padding: 0 14px; border: 1px solid var(--rule); text-decoration: none; display: grid; place-items: center; }
  .acts .go { flex: 1; background: var(--ink); color: var(--paper); }
  .shut { position: absolute; z-index: 3; top: max(10px, env(safe-area-inset-top)); right: 10px; width: 46px; height: 46px; border: 0; background: var(--paper); font-size: 24px; line-height: 1; }
  [hidden], #stage .shut, #stage:not(.over) .blurb, #stage:not(.over) .tags, #stage:not(.over) .notes, #stage:not(.over) .ways, #stage.over .more { display: none; }
  #stage.over { position: fixed; inset: 0; z-index: 10; display: flex; flex-direction: column; }
  #stage.over .screen { flex: 1 1 0; height: auto; min-height: 38svh; }
  #stage.over .about { flex: 0 1 auto; max-height: 56svh; overflow-y: auto; overscroll-behavior: contain; border: 0; padding-bottom: 0; }
  #stage.over .acts { position: sticky; bottom: 0; background: var(--paper); padding: 8px 0 max(12px, env(safe-area-inset-bottom)); }
  #stage.over .shut { display: block; }
  .blurb.clip { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; cursor: pointer; }
  .finding #stage:not(.over) { display: none; }

  section.kind { margin-top: 24px; }
  section.kind h2 { font-size: 15px; margin: 0 0 10px; }
  section.kind h2 .muted { font: 12px ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; margin-left: 6px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 10px; }
  .tile { display: block; text-decoration: none; min-width: 0; -webkit-tap-highlight-color: transparent; }
  .pic { position: relative; display: block; aspect-ratio: 4 / 5; overflow: hidden; background: var(--faint); margin-bottom: 7px; }
  /* (at twice the tile and halved: laid out as the previews were made to be, and as sharp as the picture it replaces) */
  .pic iframe { width: 200%; height: 200%; right: auto; bottom: auto; transform: scale(.5); transform-origin: 0 0; }
  .pic::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 16%, transparent); }
  .tile:active .pic, .tile.up .pic { outline: 3px solid var(--ink); }
  .tile b { display: block; font-size: 13px; line-height: 1.25; overflow-wrap: anywhere; }
  .tile .line { display: block; font-size: 12px; line-height: 1.4; color: var(--soft); margin-top: 2px; }
  .found { margin: 10px 0 0; } .results { margin-top: 6px !important; }
  .found button { border: 0; padding: 10px 0; text-decoration: underline; text-underline-offset: 3px; }
  .foot { margin: 30px 0 10px; font-size: 12px; }

  @media (min-width: 640px) { .grid { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); } }
  @media (min-width: 1000px) {
    body { padding-left: 28px; padding-right: 28px; }
    .bar, .finder, .page { max-width: 1400px; margin-left: auto; margin-right: auto; }
    .finder { padding-left: 0; padding-right: 0; display: grid; grid-template-columns: 380px 1fr; gap: 0 36px; padding-bottom: 6px; }
    .kinds { margin: 0; padding: 0; }
    .page { display: grid; grid-template-columns: 380px minmax(0, 1fr); gap: 36px; align-items: start; }
    .hold { margin: 18px 0 0; position: sticky; top: 76px; }
    #stage, .finding #stage:not(.over) { max-height: calc(100vh - 140px); display: flex; flex-direction: column; }
    #stage .screen { flex: 0 1 475px; height: 475px; min-height: 240px; }
    #stage .about { flex: 0 1 auto; min-height: 250px; overflow-y: auto; padding: 10px 0 0; border: 0; }
    #stage .acts { position: sticky; bottom: 0; background: var(--paper); padding-top: 8px; }
    #stage:not(.over) .ways { display: flex; flex-wrap: wrap; flex: none; max-height: 70px; overflow-y: auto; margin: 0 0 10px; padding: 0; }
    .ways button { height: 32px; }
    #stage:not(.over) .blurb { display: -webkit-box; } #stage:not(.over) .notes { display: grid; } #stage .more { display: none; }
    .tile:hover .pic { outline: 3px solid var(--ink); }
  }
  /* (a phone on its side: the picture beside the words) */
  @media (max-width: 999px) and (max-height: 500px) and (orientation: landscape) {
    #stage.over { flex-direction: row; }
    #stage.over .screen { flex: 1 1 48%; height: 100%; }
    #stage.over .about { flex: 1 1 52%; max-height: none; display: flex; flex-direction: column; padding-right: max(16px, env(safe-area-inset-right)); }
    #stage.over .head, #stage.over .about .line { padding-right: 56px; } #stage.over .acts { margin-top: auto; } #stage.over .ways { flex: none; }
    .screen { height: 72svh; }
  }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;

// (kept as plain browser script, with no build of its own: it is all the script the page has. No backticks or \${ in it)
const SCRIPT = `
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const wide = matchMedia('(min-width: 1000px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const saving = !!(navigator.connection && navigator.connection.saveData);
  const stage = $('#stage'), screen = $('.screen', stage), field = $('#q'), tiles = new Map($$('.tile').map((t) => [t.dataset.id, t]));
  const home = new Map([...tiles.values()].map((t) => [t, t.parentElement]));
  const TURN = 12000, ROUNDS = 8;

  // ── an experiment running in a frame ──
  // (a new frame every time: pointing an old one elsewhere would put a step in the page's history for each)
  function run(box, id, query, ready) {
    const f = document.createElement('iframe');
    f.src = '/' + id + (query ? '?' + query : ''); f.title = LAB[id].title + ' (running)'; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
    const img = $('img', box); if (img) img.after(f); else box.prepend(f);
    // it's shown once there is something on it: its canvas read back small, in the frame it was drawn in, until it isn't
    // all one colour. (A page with no canvas once it has words; a cell elsewhere can't be looked into, so after a while)
    const t0 = Date.now(), c = document.createElement('canvas'); c.width = c.height = 8;
    const x = c.getContext('2d', { willReadFrequently: true }); let seen = 0;
    const show = () => { if (f.isConnected && !f.classList.contains('on')) { f.classList.add('on'); if (ready) ready(); } };
    const look = () => {
      if (!f.isConnected) return;
      const ms = Date.now() - t0; let doc = null; try { doc = f.contentDocument; } catch (e) {}
      if (ms > (doc ? 9000 : 6000)) return show();
      if (!doc) return setTimeout(look, 400);
      const big = [...doc.querySelectorAll('canvas')].filter((k) => k.width > 40 && k.clientWidth > 40).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (!big) { if (doc.readyState === 'complete' && ms > 1500 && doc.body && doc.body.innerText.trim()) return show(); return setTimeout(look, 300); }
      f.contentWindow.requestAnimationFrame(() => {
        try {
          x.clearRect(0, 0, 8, 8); x.drawImage(big, 0, 0, 8, 8);
          const d = x.getImageData(0, 0, 8, 8).data; let lo = 255, hi = 0;
          for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const v = d[i] + d[i + 1] + d[i + 2]; lo = Math.min(lo, v / 3); hi = Math.max(hi, v / 3); }
          if (hi - lo > 8) seen++;
        } catch (e) {}
        if (seen > 1) show(); else setTimeout(look, 250);
      });
    };
    setTimeout(look, 500);
    return f;
  }
  // (its GL contexts let go by hand: a phone allows only so many, and is slow to notice that a frame has gone)
  function stop(f) {
    if (!f) return;
    try { for (const c of f.contentDocument.querySelectorAll('canvas')) { const g = c.getContext('webgl2') || c.getContext('webgl'), l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } } catch (e) {}
    f.remove();
  }

  // ── the stage ──
  let on = null, frame = null, way = -1, turns = 0, turn = 0, touched = false, opener = null, inView = true;
  const over = () => stage.classList.contains('over');
  const order = () => {   // what next and previous go through: the tiles as they are on the page, or the showcase
    if (!over() && !wide.matches || !touched && !over()) return SHOWCASE;
    const l = $$('.tile').filter((t) => t.offsetParent !== null).map((t) => t.dataset.id);
    return l.includes(on) ? l : Object.keys(LAB);
  };
  const ask = (d, w) => w < 0 ? d.preview : ('preview' + (d.ways[w][1] ? '&' + d.ways[w][1] : ''));
  const open = (d, w) => '/' + d.id + (w >= 0 && d.ways[w][1] ? '?' + d.ways[w][1] : '');
  function start() {
    stop(frame); frame = null; clearTimeout(turn); stage.classList.remove('live', 'turning');
    if (!on || document.hidden || !stage.getClientRects().length || !inView && !over() || (calm.matches || saving) && !touched) return;
    const id = on;
    frame = run(screen, id, ask(LAB[id], way), () => {
      stage.classList.add('live');
      if (touched || ++turns >= ROUNDS) return;
      stage.style.setProperty('--turn', TURN + 'ms'); stage.classList.add('turning');
      turn = setTimeout(() => { if (!touched && on === id) put(step(1), true); }, TURN);
    });
    tidy();
  }
  const step = (by) => { const l = order(), i = l.indexOf(on); return l[(i + by + l.length) % l.length]; };
  function put(id, self) {
    const d = LAB[id]; if (!d) return;
    if (!self) touched = true;
    on = id; way = -1;
    const img = $('img', screen); img.hidden = !d.poster; if (d.poster) img.src = d.poster; screen.style.background = d.colour || '';
    $('h2', stage).textContent = d.title; $('.head .kind', stage).textContent = d.kind + (d.cell ? ' ↗' : ''); $('.line', stage).textContent = d.line;
    const b = $('.blurb', stage); b.textContent = d.blurb; b.classList.add('clip'); $('.about', stage).scrollTop = 0;
    $('.notes', stage).hidden = !d.readme; $('.notes', stage).href = '/' + id + '/readme';
    const ways = $('.ways', stage); ways.replaceChildren(...(d.ways.length > 1 ? d.ways : []).map((w, i) => {
      const k = document.createElement('button'); k.type = 'button'; k.textContent = w[0]; k.setAttribute('aria-pressed', 'false');
      k.onclick = () => { touched = true; way = way === i ? -1 : i; $$('button', ways).forEach((o, j) => o.setAttribute('aria-pressed', String(j === way))); link(); start(); };
      return k;
    })); ways.hidden = d.ways.length < 2; ways.scrollLeft = 0;
    $('.tags', stage).replaceChildren(...d.tags.map((t) => { const k = document.createElement('button'); k.type = 'button'; k.textContent = t; k.onclick = () => { shut(); field.value = t; kind = ''; find(true); scrollTo(0, 0); }; return k; }));
    tiles.forEach((t, k) => t.classList.toggle('up', wide.matches && touched && k === id));
    link(); start();
    if (over()) address({ x: id });
  }
  const link = () => { const h = open(LAB[on], way); $('.go', stage).href = h; $('.through', stage).href = h; $('.through', stage).setAttribute('aria-label', 'Open ' + LAB[on].title); };
  function lift(id, push) {
    opener = document.activeElement; stage.classList.add('over'); document.documentElement.classList.add('over');
    stage.setAttribute('role', 'dialog'); stage.setAttribute('aria-modal', 'true');
    if (push) { const u = new URL(location); u.searchParams.set('x', id); history.pushState({ lifted: 1 }, '', u); }
    if (on === id && frame) { touched = true; clearTimeout(turn); stage.classList.remove('turning'); } else put(id);
    $('.shut', stage).focus({ preventScroll: true }); tidy();
  }
  function lower() {
    if (!over()) return;
    stage.classList.remove('over'); document.documentElement.classList.remove('over'); stage.removeAttribute('role'); stage.removeAttribute('aria-modal');
    if (!inView || !stage.getClientRects().length) { stop(frame); frame = null; stage.classList.remove('live'); }
    const t = tiles.get(on); if (t && t.offsetParent && (!opener || opener.dataset && opener.dataset.id !== on)) { const r = t.getBoundingClientRect(); if (r.top < 100 || r.bottom > innerHeight) t.scrollIntoView({ block: 'center' }); }
    if (t && t.offsetParent) t.focus({ preventScroll: true });
    rest();
  }
  // (closing is going back, when opening it was a step forward: so the phone's own back closes it too)
  function shut() { if (!over()) return; if (history.state && history.state.lifted) { const u = new URL(location); u.searchParams.delete('x'); history.replaceState(null, '', u); } else address({ x: '' }); lower(); }

  $('.next', stage).onclick = () => put(step(1)); $('.prev', stage).onclick = () => put(step(-1));
  $('.more', stage).onclick = () => lift(on, true); $('.shut', stage).onclick = shut;
  $('.blurb', stage).onclick = (e) => e.currentTarget.classList.toggle('clip');
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (over()) shut(); else if (document.activeElement === field && field.value) { field.value = ''; find(); } }
    else if (e.key === '/' && document.activeElement !== field) { e.preventDefault(); field.focus(); }
    else if (over() && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) put(step(e.key === 'ArrowRight' ? 1 : -1));
    else if (over() && e.key === 'Tab') { const l = $$('a, button', stage).filter((k) => k.offsetParent), a = l[0], z = l[l.length - 1]; if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
  });
  // swiped sideways: the next one, or the one before
  let from = null, swiped = false;
  screen.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; swiped = false; });
  screen.addEventListener('pointerup', (e) => { if (!from) return; const dx = e.clientX - from[0], dy = e.clientY - from[1]; from = null; if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) { swiped = true; put(step(dx < 0 ? 1 : -1)); } });
  screen.addEventListener('pointercancel', () => { from = null; });
  screen.addEventListener('dragstart', (e) => e.preventDefault());
  screen.addEventListener('click', (e) => { if (swiped) { e.preventDefault(); swiped = false; } }, true);

  // ── the ones opened lately, on this device ──
  const lately = () => { try { return JSON.parse(localStorage.getItem('lab.recent') || '[]').filter((i) => LAB[i]); } catch (e) { return []; } };
  const opened = (id) => { try { localStorage.setItem('lab.recent', JSON.stringify([id, ...lately().filter((i) => i !== id)].slice(0, 12))); } catch (e) {} };
  for (const a of [$('.go', stage), $('.through', stage)]) a.addEventListener('click', () => { if (!swiped) opened(on); });

  // ── the finder ──
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[’']/g, '');
  const words = (s) => plain(s).split(/[^\\p{L}\\p{N}]+/u).filter(Boolean);
  const LITTLE = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'in', 'on', 'to', 'for', 'some', 'something']);
  const index = Object.values(LAB).map((d) => ({ id: d.id, title: words(d.title).join(' '), name: plain(d.title + ' ' + d.id), fields: [[10, words(d.title + ' ' + d.id)], [6, words(d.kind + ' ' + d.tags.join(' '))], [4, words(d.line)], [3, words(d.ways.map((w) => w[0]).join(' '))], [1, words(d.blurb)]] }));
  // (how many letters apart two words are, counted no further than 2)
  const apart = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 3; let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[b.length]; };
  function search(q) {
    let t = words(q); const said = t.filter((w) => !LITTLE.has(w)); if (said.length) t = said;
    const whole = words(q).join(' '), by = (near) => index.map((d) => {
      let sum = d.title === whole || d.id === whole ? 20 : 0;   // (its very name)
      for (const w0 of t) {
        const w = w0.length > 3 ? w0.replace(/(?<=[^s])s$/, '') : w0; let best = 0;
        for (const [k, ws] of d.fields) for (const v of ws) if (v === w0 || v === w) best = Math.max(best, k * 1.5); else if (v.startsWith(w)) best = Math.max(best, k);
        if (!best && w.length > 2 && d.name.replace(/ /g, '').includes(w)) best = 7;
        if (!best && near && w.length > 3) for (const [k, ws] of d.fields.slice(0, 3)) for (const v of ws) if (apart(w, v) <= (w.length > 6 ? 2 : 1)) best = Math.max(best, k / 2);
        if (!best) return null;
        sum += best;
      }
      return { id: d.id, sum };
    }).filter(Boolean).sort((a, b) => b.sum - a.sum).map((d) => d.id);
    const l = by(false); return l.length ? l : by(true);   // (misspelt, only when nothing was spelt so)
  }
  window.__lab = { search, state: () => ({ on, way, over: over(), live: $$('.pic iframe').length, stage: !!frame }) };
  let kind = '';
  const results = $('.results'), found = $('.found'), recent = $('.chip[data-kind=Recent]');
  const address = (o) => { const u = new URL(location); for (const k in o) if (o[k]) u.searchParams.set(k, o[k]); else u.searchParams.delete(k); history.replaceState(history.state, '', u); };
  function find(keep) {
    const q = field.value.trim(), all = lately(); recent.hidden = !all.length; $('i', recent).textContent = all.length;
    if (kind === 'Recent' && !all.length) kind = '';
    $$('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.kind === kind)));
    // (a list in an order of its own is laid out apart from the kinds; the tiles are moved to it, and back after)
    const list = q ? search(q).filter((i) => !kind || (kind === 'Recent' ? all.includes(i) : LAB[i].kind === kind)) : kind === 'Recent' ? all : null;
    tiles.forEach((t) => { if (t.parentElement !== home.get(t)) t.remove(); });
    home.forEach((h, t) => { if (!t.isConnected) h.append(t); });
    $$('section.kind[data-kind]').forEach((s) => { const g = $('.grid', s); [...g.children].sort((a, b) => place.get(a) - place.get(b)).forEach((t) => g.append(t)); s.hidden = !!list || !!kind && s.dataset.kind !== kind; });
    if (list) $('.grid', results).append(...list.map((i) => tiles.get(i)));
    { const c = $('.chip[aria-pressed=true]'), k = $('.kinds'); k.scrollLeft = c.offsetLeft - k.offsetLeft + c.offsetWidth / 2 - k.clientWidth / 2; }
    results.hidden = !list; found.hidden = !q;
    if (q) {
      const more = kind ? search(q).length - list.length : 0;
      found.replaceChildren(list.length ? list.length + (list.length === 1 ? ' experiment' : ' experiments') + (kind ? ' in ' + kind : '') + '. ' : 'Nothing here for “' + q + '”' + (kind ? ' in ' + kind : '') + '. ');
      const k = document.createElement('button'); k.type = 'button'; k.textContent = more ? 'look in all (' + (list.length + more) + ')' : 'clear'; k.onclick = () => { if (more) kind = ''; else field.value = ''; find(); }; found.append(k);
    }
    const was = document.body.classList.contains('finding'); document.body.classList.toggle('finding', !!q || !!kind);
    if (on && !wide.matches && !over() && was !== (!!q || !!kind)) start();   // (the stage put away while finding, and back after)
    if (!keep || q || kind) address({ q, kind });
    rest();
  }
  const place = new Map([...tiles.values()].map((t, i) => [t, i]));
  const up = () => { const y = $('.bar').offsetHeight; if (scrollY > y) scrollTo(0, y); };
  field.addEventListener('input', () => { find(); up(); });
  field.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; field.blur(); const l = field.value.trim() ? search(field.value) : []; if (l.length === 1) show(l[0]); });
  $$('.chip').forEach((c) => c.addEventListener('click', () => { kind = kind === c.dataset.kind ? '' : c.dataset.kind; find(); up(); }));

  // ── the tiles ──
  const show = (id) => { if (wide.matches) { put(id); address({ x: id }); } else lift(id, true); };
  tiles.forEach((t, id) => t.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); show(id); }));
  const seen = new Set(), live = new Map(); let still = 0, round = 0, last = [];
  const io = new IntersectionObserver((l) => { for (const e of l) { const id = e.target.dataset.id; if (e.intersectionRatio > .6) seen.add(id); else { seen.delete(id); if (!e.isIntersecting) drop(id); } } rest(); }, { threshold: [0, .6] });
  tiles.forEach((t) => io.observe(t));
  const drop = (id) => { stop(live.get(id)); live.delete(id); };
  const room = () => over() || calm.matches || saving || document.hidden ? 0 : (wide.matches ? 3 : 2) - (frame ? 1 : 0);
  const tidy = () => { while (live.size > room()) drop(live.keys().next().value); };
  // once the page has been still a moment, those nearest the middle run; then others in view, turn about
  function rest() { clearTimeout(still); round = 0; still = setTimeout(turnabout, 500); }
  function turnabout() {
    clearTimeout(still); tidy(); const n = room(); if (n < 1) return;
    const mid = innerHeight / 2, far = (id) => { const r = tiles.get(id).getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - mid) + r.left / 1000; };
    const l = [...seen].filter((id) => tiles.get(id).offsetParent && !(frame && id === on)).sort((a, b) => far(a) - far(b));
    const next = l.filter((id) => !last.includes(id)).concat(l.filter((id) => last.includes(id))).slice(0, n);
    for (const id of [...live.keys()]) if (!next.includes(id)) drop(id);
    for (const id of next) { if (!live.has(id)) live.set(id, run($('.pic', tiles.get(id)), id, LAB[id].preview)); last = [...last.filter((i) => i !== id), id].slice(-Math.max(0, l.length - n)); }
    if (l.length > n && ++round < 10) still = setTimeout(turnabout, 10000);
  }
  addEventListener('scroll', rest, { passive: true }); addEventListener('resize', rest);
  new IntersectionObserver((l) => { const was = inView; inView = l[l.length - 1].isIntersecting; if (inView === was || over()) return; if (inView) start(); else { stop(frame); frame = null; clearTimeout(turn); stage.classList.remove('live', 'turning'); } }).observe($('.hold'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(frame); frame = null; clearTimeout(turn); stage.classList.remove('live', 'turning'); tidy(); } else { start(); rest(); } });
  screen.addEventListener('pointerdown', () => { touched = true; clearTimeout(turn); stage.classList.remove('turning'); });

  // ── where it is ──
  function here(first) {
    const p = new URLSearchParams(location.search), x = p.get('x');
    field.value = p.get('q') || ''; kind = $$('.chip').some((c) => c.dataset.kind === p.get('kind')) ? p.get('kind') : ''; find(true);
    if (x && LAB[x]) { if (wide.matches) put(x); else if (!over()) lift(x, false); else if (on !== x) put(x); }
    else { lower(); if (first) put(SHOWCASE[Math.floor(Math.random() * SHOWCASE.length)], true); }
  }
  addEventListener('popstate', () => here(false));
  // (a page kept by the browser and come back to: what was opened since is lately)
  addEventListener('pageshow', (e) => { if (e.persisted) { find(true); start(); } });
  wide.addEventListener('change', () => { if (wide.matches) lower(); });
  here(true);
})();
`;
