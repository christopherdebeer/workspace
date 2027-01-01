/**
 * Village: the build of Blocks (../blocks), made of real parts under gathered light. You set the same plain blocks with
 * the same hand, and they're read by the same rules; but where Blocks fills each cell with small cubes, here each
 * building, wall, arch and court is first planned as a whole (house.ts, site.ts), and then made of walls, windows, tiles
 * and balusters (kit.ts, stone.ts) by masons off the page's thread (yard.ts). render.ts draws it.
 *
 * A block set shows at once, plain, and springs up; the real parts take its place when they're made, a moment later. All
 * that a change makes different is put in together, so nothing's seen half done.
 *
 * It draws one plain picture a frame while anything moves. When all's still it gathers light for a hundred or so, and then
 * that picture's done. From then on only what's alive is drawn, over it (living.ts), thirty times a second; and when the page
 * has been left alone for a while, or is out of sight, that stops too, and nothing's done at all.
 *
 * `?demo=…` starts from a build (../blocks/demos.ts); `?preview` is a picture of one, with no hand on it (`near=…`: how near); `?hour=…` the hour; `?stats` says how fast
 * it goes; `?passes=…` gathers fewer pictures; `?less=…` (0 to 4) draws that much less as it moves; `?life=0` has nobody about and
 * nothing stirring; `?rest=…` how long, in seconds, till it rests. `window.__village` is for the harness.
 */
import { World, key, unkey, type Edit } from '../blocks/world';
import { load, keepWorld } from '../blocks/kept';
import { View, type Span } from '../blocks/view';
import { Hand, slabOf, type Cell } from '../blocks/hand';
import { Bar, press } from '../blocks/bar';
import { DEMOS } from '../blocks/demos';
import { Renderer, LENS, LEAST, dayAt, eyeOf } from './render';
import { begin, finish, box, quad, upright, MAT, type V3 } from './kit';
import { DEEP } from './site';
import { Work, type Ask, type Tell } from './yard';
import { Folk } from './folk';
import type { Walk } from './ways';

const params = new URLSearchParams(location.search), preview = params.has('preview'), stats = params.has('stats');
if (preview) document.body.classList.add('preview');
const named = params.get('demo') ?? (preview ? 'cliff' : ''), demo = DEMOS[named] ? named : null, WHO = 'village';
const start = () => (demo ? DEMOS[demo]().map((c) => key(...c)) : []);

// ─── the build ───
let world = new World();
{
  let kept: World | null = null;
  // (your own, the first time: as it stands in Blocks)
  try { if (!preview) kept = load(localStorage, demo, WHO) ?? (demo ? null : load(localStorage, null)); } catch { /* nothing kept */ }
  if (kept) world = kept; else for (const k of start()) world.cells.add(k);
}
const has = (x: number, y: number, z: number) => world.has(x, y, z);
const canvas = document.getElementById('village') as HTMLCanvasElement, R = new Renderer(canvas);
const t0 = performance.now();
if (params.has('passes')) R.passes = Number(params.get('passes'));

// ─── the eye: Blocks', through a long lens ───
class Eye extends View {
  shot() { const f = this.focus as V3, c = Math.cos(this.pitch), d = this.dist / LENS; return { eye: [f[0] + Math.sin(this.yaw) * c * d, f[1] + Math.sin(this.pitch) * d, f[2] + Math.cos(this.yaw) * c * d] as V3, at: [...f] as V3, tan: LENS }; }
  /** (the ground round it too) */
  override fit(s: Span, at = false) { super.fit(s.n ? { ...s, x0: s.x0 - 1, x1: s.x1 + 1, z0: s.z0 - 1, z1: s.z1 + 1 } : s, at); }
  override aim() { const s = this.size(); this.vp = eyeOf(this.shot(), s.width / Math.max(1, s.height)); }
}
const view = new Eye(() => canvas.getBoundingClientRect());
view.pitch = 0.52;
let spanned = -1, spanOf: World | null = null, span: Span = { n: 0, x0: 0, x1: 0, z0: 0, z1: 0, top: 0 };
function spanNow(): Span {
  if (spanned === world.version && spanOf === world) return span;
  let n = 0, top = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const k of world.cells) { const [x, y, z] = unkey(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y); n++; }
  spanned = world.version; spanOf = world; span = n ? { n, x0, x1, z0, z1, top } : { n: 0, x0: 0, x1: 0, z0: 0, z1: 0, top: 0 };
  return span;
}
/** the light and the table, to fit all there is */
function fitted() {
  const b = slabOf(spanNow()), mid: V3 = [(b.x0 + b.x1) / 2, span.top / 2, (b.z0 + b.z1) / 2], far = Math.hypot((b.x1 - b.x0 + 1) / 2, span.top / 2 + 1.8, (b.z1 - b.z0 + 1) / 2), T = far * 4;
  R.bounds(mid, far, [b.x0 - 1.5, -1.7, b.z0 - 1.5], [b.x1 + 1.5, Math.ceil((span.top + 3) / 2) * 2, b.z1 + 1.5]);
  begin(); quad(upright(mid[0] + 0.5, -DEEP, mid[2] + 0.5), [-T, 0, T], [T, 0, T], [T, 0, -T], [-T, 0, -T], [0, 1, 0], [200, 180, 150], 18); R.put('table', finish());
}
/** (a ray from a place towards the sun, block by block: does it get there. It may begin just inside one: rock's worn back from its blocks) */
R.clear = (p, d) => {
  let out = false; const far = 1.8 * 24;
  for (let t = 0; t < far; t += 0.3) { const q = [0, 1, 2].map((i) => Math.round(p[i] + d[i] * t)); if (q[1] > span.top) return true; if (has(q[0], q[1], q[2])) { if (out || t > 0.7) return false; } else out = true; }
  return true;
};

// ─── what's alive ───
/** is anything to be seen stirring, and does it move: not if you've asked your device for less of that, nor in a picture of the page */
const LIFE = params.get('life') !== '0', MOVES = LIFE && !preview && !matchMedia('(prefers-reduced-motion: reduce)').matches;
/** how long after you last touched it the place goes on, before it rests; and how long it takes to come to rest, or wake (seconds) */
const REST = Number(params.get('rest') ?? 120), EASY = 1.6;
const folk = new Folk(); let walk: Walk | null = null, clock = 60, pace = 1, nap = 0;
/** the place has changed: where people can go now, and its doors. (The first time, they've been about a while) */
function people(first: boolean) { if (!LIFE) return; folk.set(walk, R.every('door').map(({ o, d, w, h }) => ({ o, d, w, h }))); if (first) for (let t = 0; t < 60; t += 0.05) folk.step(0.05); tellLife(); }
function tellLife() { R.now = { t: clock, people: folk.out, doors: folk.doors, stirring: LIFE }; }
/** is it going on, or still coming to rest */
const astir = () => MOVES && !document.hidden && (pace > 0 || performance.now() - about < REST * 1000);
function pass(dt: number) {
  if (!MOVES) return; const wake = performance.now() - about < REST * 1000; pace = Math.max(0, Math.min(1, pace + ((wake ? 1 : -1) * dt) / EASY)); if (!pace) return;
  const d = dt * pace * pace * (3 - 2 * pace); clock += d; folk.step(d); tellLife();
}

// ─── the masons ───
let version = 0, shown = -1, asked = 0;
/** what each has come to; what's been made since it was last shown */
let at: number[] = []; const ready = new Map<string, Extract<Tell, { id: string }>>();
/** the steps not shown yet, and the blocks set in them, drawn plain till then; those taken */
let since: Array<{ v: number; e: Edit }> = []; const plain = new Set<number>();
let masons: Array<{ ask(a: Ask): void }> = [], local: Work | null = null;
function told(t: Tell) {
  if ('walk' in t) walk = t.walk; else if ('done' in t) at[t.done] = t.v; else if (shown < 0 && t.mesh) R.put(t.id, t.mesh); else ready.set(t.id, t);
  const all = Math.min(...at);
  if (all > shown && all >= 0) {
    const first = shown < 0; shown = all;
    for (const p of ready.values()) R.put(p.id, p.mesh, !first && (p.id[0] === 'h' || p.id[0] === 't'));
    ready.clear(); since = since.filter((s) => s.v > shown); settle(); people(first); madeMs = performance.now() - asked; lively(700);
  }
  lively(60);
}
/** the plain blocks there should be now: set, and not yet made */
function settle() {
  const now = new Set<number>(); for (const { e } of since) for (const k of e.add) if (world.cells.has(k)) now.add(k);
  for (const k of plain) if (!now.has(k)) { plain.delete(k); R.put(`set${k}`, null); }
  for (const k of now) if (!plain.has(k)) { plain.add(k); const [x, y, z] = unkey(k); begin(); box(upright(x, y, z), 0.01, 0.99, 0, 0.99, 0.01, 0.99, [214, 202, 180], MAT.block); R.put(`set${k}`, finish(), true); }
  if (!since.some((s) => s.e.del.length)) going = [];
}
function tell(add: number[], del: number[]) { asked = performance.now(); for (const m of masons) m.ask({ v: version, add, del }); }
function byHand() { const w = (local = new Work((t) => told(t))); at = [-1]; masons = [{ ask: (a) => w.ask(a) }]; w.ask({ v: version, add: [...world.cells], del: [], share: [0, 1] }); lively(60); }
{
  // (this bundle again, as a worker: its address, from the page's own script)
  const url = (document.querySelector('script[type=module][src]') as HTMLScriptElement | null)?.src, n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  asked = performance.now();
  try {
    if (!url || typeof Worker === 'undefined' || params.has('noworkers')) throw new Error('no workers');
    at = Array.from({ length: n }, () => -1);
    masons = at.map((_, i) => {
      const u = new URL(url); u.searchParams.set('worker', 'village'); const w = new Worker(u, { type: 'module' });
      w.onmessage = (e: MessageEvent<Tell>) => { if (!local) told(e.data); }; w.onerror = () => { if (!local) byHand(); };
      w.postMessage({ v: version, add: [...world.cells], del: [], share: [i, n] } satisfies Ask); return { ask: (a: Ask) => w.postMessage(a) };
    });
  } catch { byHand(); }
}

// ─── changes ───
let saving = 0;
function keepNow() { clearTimeout(saving); saving = 0; try { if (!preview) keepWorld(localStorage, demo, world, WHO); } catch { /* not kept */ } }
addEventListener('pagehide', () => { if (saving) keepNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saving) keepNow(); });
function changed(e: Edit) {
  since.push({ v: ++version, e }); settle(); tell(e.add, e.del);
  // (what's taken stays, marked, till all it changes has been made again)
  going = e.del.length > 40 ? [] : [...going, ...e.del.map((k) => unkey(k) as Cell)];
  fitted(); clearTimeout(saving); saving = window.setTimeout(keepNow, 400); bar.steps(world.history.length); lively(900);
}
function commit(add: number[], del: number[], join = false) { const e = world.apply(add, del, join); if (e) changed(e); return e; }
function undo() { const e = world.undo(); if (e) { changed(e); bar.click(0, 1, false); } }

// ─── the hand, and what's round the build ───
let ghost: Cell | null = null, mark: Cell | null = null, going: Cell[] = [], about = performance.now();
function boxes() {
  const out: Renderer['ghosts'] = going.filter((c) => !has(...c)).map((c) => ({ at: c as V3, c: [0.62, 0.17, 0.1, 0.4], grow: 1.03 }));
  const breath = performance.now() - about < 3000 && !stillNow ? 0.08 * Math.sin(performance.now() / 150) : 0;
  if (laying) { if (laying.taking) for (const c of laying.cells) out.push({ at: c as V3, c: [0.72, 0.2, 0.12, 0.5], grow: 1.03 }); else laying.legs.forEach((l, i) => { const b = stretch(l, i); if (b) out.push(b); }); }
  if (ghost && !has(...ghost)) out.push({ at: ghost as V3, c: [0.98, 0.93, 0.82, rested ? 0.85 : 0.55 + breath], grow: rested ? 1.1 : 0.98 });
  if (mark) out.push({ at: mark as V3, c: [0.72, 0.2, 0.12, 0.5], grow: 1.03 });
  return out;
}
/** the run a finger's laying, or the blocks it's taking, before it lifts; and whether it's rested long enough to */
let laying: { cells: Cell[]; legs: Array<[Cell, Cell]>; taking: boolean } | null = null, rested = false, heard = 0;
/** a stretch of a run as one long box (its first cell left out, where that's the last one's corner) */
function stretch([a, b]: [Cell, Cell], i: number): Renderer['ghosts'][number] | null {
  const d = b.map((v, k) => Math.sign(v - a[k])), from = i ? a.map((v, k) => v + d[k]) : a; if (i && from.join() === b.map((v, k) => v + d[k]).join()) return null;
  return { at: from.map((v, k) => (v + b[k]) / 2) as V3, size: from.map((v, k) => Math.abs(b[k] - v) + 0.98) as V3, c: [0.98, 0.93, 0.82, 0.62], grow: 1 };
}
const same = (a: Cell | null, b: Cell | null) => a === b || (!!a && !!b && a.join() === b.join());
/** how often it's been said how to lay a run */
let advised = 0; try { advised = Number(localStorage.getItem('village:told')) || 0; } catch { /* as if never */ }
const hand = new Hand({
  canvas, view, has, span: spanNow, commit, undo, touched: () => bar.audio(),
  ghost(c) { if (!same(c, ghost)) { ghost = c; rested = false; lively(30, false); } }, mark(c) { if (!same(c, mark)) { mark = c; lively(30, false); } },
  lay(cells, legs, taking) {
    // (each cell it gains or gives back, heard)
    if (cells && cells.length !== laying?.cells.length && performance.now() - heard > 45) { heard = performance.now(); bar.click(cells[cells.length - 1]?.[1] ?? 0, taking ? 1.2 : 1.5, taking); }
    laying = cells ? { cells, legs, taking } : null; lively(30, false);
  },
  held(c, taken) { rested = true; bar.click(c[1], 1.5, taken); bar.buzz(8); lively(30, false); },
  turned() { if (advised < 2) { advised++; bar.say('to lay a run, rest your finger a moment, then drag', 5000); try { localStorage.setItem('village:told', String(advised)); } catch { /* not kept */ } } },
  struck(c, taken) { bar.click(c[1], 1, taken); bar.buzz(taken ? 6 : 5); },
}, preview);
const bar = new Bar(hand, { undo, fit: () => { view.fit(spanNow()); lively(60); }, again() { const s = new Set(start()); return !!commit([...s], [...world.cells].filter((k) => !s.has(k))); } });
if (demo) { const mine = document.getElementById('mine'); if (mine) mine.hidden = false; }
/** the hours a button goes round */
const HOURS: Array<[string, number]> = [['morning', 9.3], ['noon', 12.6], ['evening', 17.1], ['night', 20.5]];
let hour = 0;
try { hour = Math.max(0, HOURS.findIndex(([n]) => n === localStorage.getItem('village:light'))); } catch { /* as it comes */ }
// (an hour asked for: the button is named for the nearest)
{ const own = Number(params.get('hour')); if (own) hour = HOURS.reduce((b, [, h], i) => (Math.abs(h - own) < Math.abs(HOURS[b][1] - own) ? i : b), 0); }
const lightBtn = document.getElementById('light');
function daylight() { const own = Number(params.get('hour')); R.hour(dayAt(own || HOURS[hour][1])); folk.busy = 1 - 0.65 * R.day.dark; if (lightBtn) lightBtn.textContent = HOURS[hour][0]; document.body.classList.toggle('dark', R.day.dark > 0.5); lively(60); }
press(lightBtn, () => { hour = (hour + 1) % HOURS.length; params.delete('hour'); try { localStorage.setItem('village:light', HOURS[hour][0]); } catch { /* not kept */ } daylight(); });

// ─── each frame, while there's anything to see move; then, the light gathered ───
let due = false, moving = 0, last = performance.now(), frames = 0, each = 1, gap = 16, slow = 0, stillAt = 0, stillMs = 0, madeMs = 0, stillNow = false, turned = 0, quick = 0, whole = false, some = 2, lessWas = -1;
/** the most it's been found too slow to draw while it moves. (A phone begins with less, and is given more if it keeps up; where
 * that came to is kept for next time) */
let tooMuch = -1; if (matchMedia('(pointer: coarse)').matches) R.less = 2;
try { const was = localStorage.getItem('village:less'); if (was !== null) R.less = Math.min(LEAST, Math.max(0, Number(was) || 0)); } catch { /* as it comes */ }
const fixed = params.has('less'); if (fixed) R.less = Math.min(LEAST, Number(params.get('less')) || 0);
/** draw it moving for at least `ms`; or (`again` false) only put what there is on the screen once more */
function lively(ms: number, again = true) { if (again) moving = Math.max(moving, performance.now() + ms); if (!due) { due = true; requestAnimationFrame(frame); } }
function frame() {
  due = false; const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1), was = now - last; last = now; frames++; R.time = (now - t0) / 1000;
  if (local) { const end = now + 8; while (performance.now() < end && local.step()); }
  if (R.size()) moving = Math.max(moving, now + 30);
  const before = [view.yaw, view.pitch, view.dist, ...view.focus].join(); view.step(dt); const moved = eyeWas !== [view.yaw, view.pitch, view.dist, ...view.focus].join() || before !== eyeWas; eyeWas = [view.yaw, view.pitch, view.dist, ...view.focus].join();
  const go = now < moving || moved || view.easing || R.settling;
  pass(dt);
  R.ghosts = boxes();
  if (go) {
    if (stillNow) lessWas = R.less;
    stillNow = whole = false; stillAt = 0; if (R.waiting && (moved || view.easing)) R.rise(0, true);
    // (the light in the air, if there's any still to gather: a little each frame)
    const busy = !R.airy; if (busy) R.light(gap < 20 ? 2 : gap < 34 || frames % 2 ? 1 : 0);
    // (too slow while it moves, and that not why: draw less; a good while fast enough: a little more again)
    if (was < 250) gap += (was - gap) * 0.15;
    if (busy || fixed) slow = Math.min(slow, 0); else if (gap > 36 && ++slow > 8 && R.less < LEAST) { tooMuch = R.less++; slow = -12; gap = 26; quick = 0; } else if (gap <= 36 && slow > 0) slow = 0;
    if (gap < 18.5 && ++quick > 45 && R.less - 1 > tooMuch && !fixed) { R.less--; quick = 0; } else if (gap >= 18.5) quick = 0;
    if (moved && was < 250) turned = turned ? turned + (was - turned) * 0.08 : was;
    if (!R.waiting) R.draw(view.shot(), true); each = 1;
  } else if (!R.filled || R.waiting) {
    // (all still, and no light yet to draw by: some of that first, and it shows as it comes)
    if (!stillAt) { stillAt = now; some = 2; } else if (was < 24) some = Math.min(12, some + 1); else if (was > 40) some = Math.max(1, some - 1);
    R.light(some); R.rise(dt); if (!R.waiting || R.rising) R.draw(view.shot(), true);
  } else if (!whole) { if (!stillAt) stillAt = now; whole = true; R.draw(view.shot(), true, true);
  } else if (R.gathered < R.passes) {
    // (as many pictures a frame as keep it at thirty a second or so)
    if (R.gathered) { if (was < 22) each = Math.min(6, each + 1); else if (was > 40) each = Math.max(1, each - 1); }
    for (let i = 0; i < each && R.gathered < R.passes; i++) R.draw(view.shot(), false);
    if (R.gathered >= R.passes) { stillMs = performance.now() - stillAt; stillNow = true; if (R.less !== lessWas) try { localStorage.setItem('village:less', String(R.less)); } catch { /* not kept */ } }
  }
  R.present(view.shot()); after?.();
  if (stats) say();
  const busy = ghost && performance.now() - about < 3000 && !go && stillNow;
  if (go || R.gathered < R.passes || busy || (local && shown < version)) lively(0, false);
  // (the picture's done, and only what's alive goes on: thirty times a second is enough for that)
  else if (astir() && !nap) nap = window.setTimeout(() => { nap = 0; lively(0, false); }, Math.max(0, 31 - (performance.now() - now)));
}
let eyeWas = '';
/** (for the harness: called as each picture's put on the screen, while it can still be read) */
let after: (() => void) | null = null;
const line = document.getElementById('stats');
function say() { if (line) line.textContent = `${turned ? `turning: ${Math.round(1000 / turned)} a second` : 'turn it to see how fast'} · full picture in: ${stillMs ? (stillMs / 1000).toFixed(1) + ' s' : '…'} · made in ${(madeMs / 1000).toFixed(2)} s · ${(R.triangles / 1e6).toFixed(2)} M triangles, ${Math.round(R.bytes / 1e6)} MB${R.less ? ` · drawing less (${R.less})` : ''}`; }
for (const what of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'click']) addEventListener(what, () => { about = performance.now(); lively(0, false); }, { capture: true, passive: true });
for (const what of ['resize', 'pageshow', 'orientationchange']) addEventListener(what, () => lively(200));
document.addEventListener('visibilitychange', () => { if (!document.hidden) lively(60); });
// (the picture lost, as a phone may drop it while the page is away: the build's kept, so open it again)
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());

daylight(); fitted(); view.fit(spanNow(), true); if (preview) view.dist *= Number(params.get('near') ?? 0.8); bar.steps(world.history.length); lively(60);
if (!world.cells.size && !preview) bar.say('touch the ground to set a block · rest, then drag, to lay a run · drag at once to turn · two fingers to move and zoom', 9000);

// ─── for the harness ───
(window as unknown as { __village: unknown }).__village = {
  get frames() { return frames; }, get cells() { return world.cells.size; }, get list() { return [...world.cells].map(unkey); },
  get settled() { return shown === version && !plain.size; }, get still() { return stillNow; }, get gathered() { return R.gathered; },
  get triangles() { return R.triangles; }, get bytes() { return R.bytes; }, get plain() { return plain.size; }, get madeMs() { return madeMs; }, get workers() { return local ? 0 : masons.length; }, get less() { return R.less; },
  place: (x: number, y: number, z: number) => commit([key(x, y, z)], []), take: (x: number, y: number, z: number) => commit([], [key(x, y, z)]), undo,
  view: (yaw: number, pitch: number, dist: number, focus?: number[]) => { view.hold(yaw, pitch, dist, focus); lively(30); },
  get eye() { return { yaw: view.yaw, pitch: view.pitch, dist: view.dist, focus: [...view.focus] }; },
  ground: (x: number, y: number) => view.ground(x, y),
  get folk() { return folk.out.map((q) => ({ p: [...q.p], doing: q.doing, yaw: q.yaw })); }, get clock() { return clock; }, get pace() { return pace; },
  get ghost() { return ghost; }, get mark() { return mark; }, get laying() { return laying; }, see: () => R.see(26, 56), wake: (ms = 40) => lively(ms), set after(f: (() => void) | null) { after = f; },
};
