/**
 * Blocks: set stone blocks on a slab with a finger. Each cell, stone or empty, is read from the cells round it
 * (rules.ts) as a few plain quantities (how open each face is, how much rests on it, what stands near it; for an empty
 * cell, how far walls close round it along its level), and two programs fill it with small cubes from its read and its
 * neighbours' (voxels.ts): columns, arches and capitals, windows and doors, a court's paving, water, beds and cypresses,
 * cornices and parapets. A house and its roof, and a dome, are read for a whole mass at once (tops.ts).
 * Every cell reads two cells each way, and an empty cell's court reaches further along its level, so one block set
 * changes the shapes round it and across its court, and the change runs out from the finger ring by ring.
 *
 * The hand: touch to see where the block would go (it shows already as it would be there, for as long as the finger
 * rests); lift to set it. Drag to lay a run of them in the plane you touched (a floor across a top, a wall up a side).
 * `take`, then touch or drag, takes. The slab is the ground: touch it, or a block, and you build; anywhere else, one
 * finger turns the view. Two fingers hold the ground and move it: drag, pinch, twist. The view never moves by itself;
 * `see all` takes in the whole build. On a desktop, right-drag turns, shift- or middle-drag moves, the wheel nears what's
 * under it, a right click takes.
 *
 * It draws only while there's something to see move: a hand on it, blocks springing up, the view on its way somewhere.
 * Water goes on rippling for half a minute after the last touch, at a dozen frames a second, and then that stops too.
 *
 * What's built is kept with its steps (kept.ts), so undo works after a reload; each demo has a place of its own.
 *
 * Responsive first: the block under the finger and its ring are shaped at once; the rest of what it changes comes over
 * the next frames (a few milliseconds of shaping a frame), each shape made once and kept by name (shape.ts). Shapes
 * spring, settle and sink in the vertex shader, so a touch is felt without any work on the CPU.
 *
 * `?demo=…` starts from a build (demos.ts); `?preview` builds one by itself, slowly, turning (the lab's index);
 * `?debug=1` no shadows, `2` normals, `3` each cube coloured plainly by its stuff. `window.__blocks` is for the harness.
 */
import { World, key, unkey } from './world';
import { load, keepWorld } from './kept';
import { Reads, thinning } from './rules';
import { around, drawnOf } from './reach';
import { patch, cellMesh, cacheStats, known, keep, type Mesh } from './shape';
import type { Job, Done } from './mesher';
import { Renderer, chunkOf, ortho, lookAt, mul, type Drawn } from './render';
import { View, type Span } from './view';
import { Hand, slabOf } from './hand';
import { Bar } from './bar';
import { DEMOS, type Cell } from './demos';

const params = new URLSearchParams(location.search);
const preview = params.has('preview');
/** `?debug=1` no shadows, `2` normals */
const debug = Number(params.get('debug') ?? 0);
if (preview) document.body.classList.add('preview');
/** the demo it starts from, if any */
const demo = preview ? null : DEMOS[params.get('demo') ?? ''] ? params.get('demo') : null;
const cellsOf = (list: Cell[]) => list.map((c) => key(...c));

// ─── the world, and what's drawn of it ───
let world = new World();
if (!preview) {
  let kept: World | null = null;
  try { kept = load(localStorage, demo); } catch { /* nothing kept */ }
  if (kept) world = kept;
  else if (demo) for (const k of cellsOf(DEMOS[demo]())) world.cells.add(k);
}
const has = (x: number, y: number, z: number) => world.has(x, y, z);
const reads = new Reads(has);
const canvas = document.getElementById('blocks') as HTMLCanvasElement;
const R = new Renderer(canvas);
R.debug = debug;
const t0 = performance.now();
const now = () => (performance.now() - t0) / 1000;

/** each drawn cell: its mesh, the name of its patch, its animation */
type Cellv = Drawn & { name: string };
const drawn = new Map<number, Cellv>();
const chunkCells = new Map<string, Set<number>>();
/** the cells of it that are water */
const water = new Set<number>();
const dirty = new Set<string>();
/** cells to shape again, by ring (how far from the edit that changed them) */
const RINGS = 5;
const queue: Array<Set<number>> = Array.from({ length: RINGS }, () => new Set());
/** blocks sinking away, drawn until they're gone */
let leaving: Array<Drawn & { until: number }> = [];
let leavingDirty = false;

const readAt = (x: number, y: number, z: number) => reads.at(x, y, z);

/** shape a cell again: at once if its shape's known (or `now`), else asked of a worker and put in when it comes */
function reshape(k: number, ring: number, born: Set<number>, sync: boolean) {
  const [x, y, z] = unkey(k);
  const p = patch(readAt, x, y, z), had = drawn.get(k);
  want.set(k, p.name);
  if ((had?.name ?? '') === p.name) return;
  const mesh = !p.name ? cellMesh(p) : known(p.name) ?? (sync || !pool.length ? cellMesh(p) : null);
  if (mesh) { put(k, p.name, mesh, born.has(k), ring); return; }
  // (asked of a worker; every cell waiting on the same shape gets it when it comes)
  const w = asked.get(p.name);
  if (w) { w.cells.push([k, ring, born.has(k)]); return; }
  const id = ++jobs, worker = pool[id % pool.length];
  asked.set(p.name, { cells: [[k, ring, born.has(k)]], id });
  names.set(id, p.name);
  worker.postMessage({ id, reads: p.reads, floor: p.floor } satisfies Job);
}
function put(k: number, name: string, mesh: Mesh, isBorn: boolean, ring: number) {
  const [x, y, z] = unkey(k), t = now(), ch = chunkOf(x, y, z), had = drawn.get(k);
  if (readAt(x, y, z).pool) water.add(k); else water.delete(k);
  spring();
  if (!mesh.i.length) { if (had) { drawn.delete(k); chunkCells.get(ch)?.delete(k); dirty.add(ch); } return; }
  // (the set block springs up; those round it settle, later and less the further they are)
  const amp = isBorn ? 1 : 0.07 / (1 + ring), at = isBorn ? t : t + ring * 0.045;
  drawn.set(k, { mesh, x, y, z, t0: at, amp, name });
  let set = chunkCells.get(ch);
  if (!set) chunkCells.set(ch, (set = new Set()));
  set.add(k); dirty.add(ch);
}

// ─── the workers: this bundle again, shaping (none where it can't be loaded as one: shaped here, a few ms a frame) ───
/** what each cell's shape should be now (its patch's name), so a shape that comes late is put in only if it still is */
const want = new Map<number, string>();
const asked = new Map<string, { cells: Array<[number, number, boolean]>; id: number }>();
const names = new Map<number, string>();
let jobs = 0;
const pool: Worker[] = [];
try {
  // (the bundle's own address, from the page's script: not import.meta, which a page that loads the bundle as a
  // classic script couldn't parse)
  const url = (document.querySelector('script[type=module][src]') as HTMLScriptElement | null)?.src;
  if (url && typeof Worker !== 'undefined' && !params.has('noworkers')) {
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < n; i++) {
      const u = new URL(url); u.searchParams.set('worker', 'blocks');
      const w = new Worker(u, { type: 'module' });
      w.onmessage = (e: MessageEvent<Done>) => {
        const name = names.get(e.data.id);
        names.delete(e.data.id);
        if (!name) return;
        const mesh = { v: e.data.v, i: e.data.i };
        keep(name, mesh);
        const job = asked.get(name);
        asked.delete(name);
        for (const [k, ring, isBorn] of job?.cells ?? []) if (want.get(k) === name) put(k, name, mesh, isBorn, ring);
      };
      w.onerror = () => { pool.length = 0; for (const [name, job] of asked) for (const [k, ring] of job.cells) { queue[Math.min(ring, RINGS - 1)].add(k); want.delete(k); } asked.clear(); void name; };
      pool.push(w);
    }
  }
} catch { pool.length = 0; }

let born = new Set<number>();
/** cells changed: what's round them is read again, and shaped again, nearest first */
function changed(cells: number[], added: number[]) {
  born = new Set(added);
  const list = around(reads.changed(cells)), from = cells.map(unkey);
  for (const k of list) {
    // (how far off: the nearest of the cells changed; of a great many changed at once, all alike)
    let ring = RINGS - 1;
    if (from.length <= 24) { const [x, y, z] = unkey(k); for (const [a, b, c] of from) ring = Math.min(ring, Math.max(Math.abs(x - a), Math.abs(y - b), Math.abs(z - c))); }
    else if (born.has(k)) ring = 1;
    // (in the nearest ring it's in)
    let nearer = false;
    for (let r = 0; r < ring && !nearer; r++) nearer = queue[r].has(k);
    if (!nearer) queue[ring].add(k);
  }
  spring();
  // (the touched cell at once (its shape's known already, from the ghost); its ring as soon as it can be)
  pump(pool.length ? 3 : 4, 1);
}
/** shape what's waiting, nearest ring first, for up to `ms` (or through ring `upTo`) */
function pump(ms: number, upTo = RINGS - 1) {
  const end = performance.now() + ms;
  for (let r = 0; r <= upTo; r++) {
    for (const k of queue[r]) {
      queue[r].delete(k);
      for (let q = r + 1; q < RINGS; q++) queue[q].delete(k);
      reshape(k, r, born, r === 0);
      if (r > 0 && performance.now() > end) return;
    }
  }
}
const waiting = () => queue.reduce((n, q) => n + q.size, 0) + asked.size;

function flush() {
  for (const ch of dirty) {
    const cells: Drawn[] = [];
    for (const k of chunkCells.get(ch) ?? []) { const d = drawn.get(k); if (d) cells.push(d); }
    R.setChunk(ch, cells);
  }
  dirty.clear();
  const t = now();
  if (leaving.some((l) => l.until < t)) { leaving = leaving.filter((l) => l.until >= t); leavingDirty = true; }
  if (leavingDirty) { R.setChunk('leaving', leaving); leavingDirty = false; }
}

/** every cell drawn again from nothing (a new world) */
function rebuildAll() {
  R.clearChunks(); drawn.clear(); chunkCells.clear(); water.clear(); reads.clear();
  for (const q of queue) q.clear();
  born = new Set();
  for (const k of drawnOf(world, reads)) queue[2].add(k);
}

// ─── edits ───
let saveTimer = 0;
function keepNow() { clearTimeout(saveTimer); saveTimer = 0; try { if (!preview) keepWorld(localStorage, demo, world); } catch { /* not kept */ } }
function save() { clearTimeout(saveTimer); saveTimer = window.setTimeout(keepNow, 400); }
// (and at once when the page goes)
addEventListener('pagehide', () => { if (saveTimer) keepNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) keepNow(); });
let lastEditMs = 0;
function commit(add: number[], del: number[], join = false) {
  const t = performance.now();
  // (what's taken sinks away as it was)
  for (const k of del) { const d = drawn.get(k); if (d && world.cells.has(k)) { leaving.push({ ...d, t0: now(), amp: -1, until: now() + 0.2 }); leavingDirty = true; } }
  const e = world.apply(add, del, join);
  if (!e) return null;
  changed([...e.add, ...e.del], e.add);
  lastEditMs = performance.now() - t;
  save(); bar.steps(world.history.length);
  return e;
}
function undo() {
  const e = world.undo();
  if (!e) return;
  changed([...e.add, ...e.del], e.add);
  bar.click(0, 1, false);
  save(); bar.steps(world.history.length);
}

// ─── the camera ───
const view = new View(() => canvas.getBoundingClientRect());
/** how far the build runs each way, and how high (reckoned again when it changes) */
let spanned = -1, spanOf: World | null = null, span: Span = { n: 0, x0: 0, x1: 0, z0: 0, z1: 0, top: 0 };
function spanNow(): Span {
  if (spanned === world.version && spanOf === world) return span;
  let n = 0, top = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const k of world.cells) { const [x, y, z] = unkey(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y); n++; }
  spanned = world.version; spanOf = world;
  return (span = n ? { n, x0, x1, z0, z1, top } : { n: 0, x0: 0, x1: 0, z0: 0, z1: 0, top: 0 });
}
const slab = { lo: [-4.5, -1.6, -4.5], hi: [4.5, -0.5, 4.5] };
/** (true while it's still on its way) */
function frameSlab(dt: number): boolean {
  const b = slabOf(spanNow()), lo = [b.x0 - 0.5, -1.6, b.z0 - 0.5], hi = [b.x1 + 0.5, -0.5, b.z1 + 0.5], g = 1 - Math.exp(-dt * 6);
  for (let i = 0; i < 3; i++) { slab.lo[i] += (lo[i] - slab.lo[i]) * g; slab.hi[i] += (hi[i] - slab.hi[i]) * g; }
  return slab.lo.some((v, i) => Math.abs(v - lo[i]) > 0.002) || slab.hi.some((v, i) => Math.abs(v - hi[i]) > 0.002);
}
const SUN = (() => { const s = [-0.62, 0.62, 0.32], l = Math.hypot(s[0], s[1], s[2]); return s.map((v) => v / l); })();
function lightMatrix(): Float32Array {
  // (the sun's view, fitted round the build, wherever the eye is)
  const s = spanNow(), c = [(s.x0 + s.x1) / 2, 0, (s.z0 + s.z1) / 2], r = Math.min(90, Math.max(8, Math.hypot((s.x1 - s.x0) / 2, s.top, (s.z1 - s.z0) / 2) + 2));
  return mul(ortho(-r, r, -r, r, 1, 260), lookAt([c[0] + SUN[0] * 120, c[1] + SUN[1] * 120, c[2] + SUN[2] * 120], c, [0, 1, 0]));
}

// ─── the ghost: the block to come, as it would be there ───
function asIf(add: Cell): Mesh {
  const ka = key(...add);
  const look = (x: number, y: number, z: number) => has(x, y, z) || (y >= 0 && key(x, y, z) === ka);
  const as = new Reads(look);
  return cellMesh(patch((x, y, z) => as.at(x, y, z), ...add));
}
let ghostAt = '';
function showGhost(c: Cell | null) {
  const id = c ? c.join() : '';
  if (id === ghostAt) return;
  ghostAt = id;
  R.setGhost(c && !has(...c) ? [{ mesh: asIf(c), x: c[0], y: c[1], z: c[2], t0: now(), amp: 1 }] : []);
}
let markAt = '';
function showMark(c: Cell | null) {
  const id = c ? c.join() : '';
  if (id === markAt) return;
  markAt = id;
  const d = c ? drawn.get(key(...c)) : undefined;
  R.setMark(d ? [{ ...d, t0: 0, amp: 0 }] : []);
}

// ─── the hand, and what's round the build ───
const hand = new Hand({
  canvas, view, has, span: spanNow, commit, undo, ghost: showGhost, mark: showMark, touched: () => { if (!preview) bar.audio(); },
  // (each stone's own note: higher for a slender one, deeper in a mass)
  struck(c, taken) { if (taken) { bar.click(c[1], 1, true); bar.buzz(6); return; } const r = reads.at(...c), [tx, tz] = thinning(r); bar.click(c[1], 1 + 0.35 * Math.min(tx, tz) - 0.2 * (1 - r.soft / 7), false); bar.buzz(5); },
}, preview);
const bar = new Bar(hand, {
  undo, fit: () => view.fit(spanNow()),
  again() { const start = new Set(demo ? cellsOf(DEMOS[demo]()) : []); return !!commit([...start], [...world.cells].filter((k) => !start.has(k))); },
});
if (demo) { const mine = document.getElementById('mine'); if (mine) mine.hidden = false; }

// ─── the preview: a build by itself, a block at a time ───
let script: Cell[] = [], scriptAt = 0, scriptNext = 0;
if (preview) script = (DEMOS[params.get('demo') ?? ''] ?? DEMOS.courtyard)();
// (`built`: already standing, and left so, for a picture of it)
if (preview && params.has('built')) { world = new World(); for (const c of script) world.cells.add(key(...c)); scriptNext = Infinity; }
if (!preview) view.fit(spanNow(), true);
bar.steps(world.history.length);
if (world.cells.size) rebuildAll();
if (!world.cells.size && !preview) bar.say('touch the slab to set a block · drag to lay a run · off the slab, drag to turn · two fingers to move and zoom', 9000);
function autobuild(t: number) {
  if (!preview || t < scriptNext) return;
  if (scriptAt < script.length) { const c = script[scriptAt++]; commit([key(...c)], [], scriptAt > 1); scriptNext = t + 0.12; }
  else if (scriptAt === script.length) { scriptAt++; scriptNext = t + 5; }
  else { commit([], [...world.cells]); world.history.length = 0; scriptAt = 0; scriptNext = t + 1.2; }
}

// ─── each frame, while there's anything to see move ───
/** how long a set block springs and its neighbours settle; how long water ripples on after the last touch, and how often
 * it's drawn then (ms) */
const SPRING = 1000, RIPPLE = 30000, RIPPLES = 80;
let frames = 0, last = now(), meshMs = 0, due = false, springing = 0, lively = 0, touched = performance.now(), later = 0;
/** draw again, and go on drawing for at least `ms` */
function wake(ms = 0) {
  lively = Math.max(lively, performance.now() + ms);
  if (!due) { due = true; requestAnimationFrame(frame); }
}
/** what's built is moving: its shadow too */
function spring() { springing = performance.now() + SPRING; wake(SPRING); }
function frame() {
  due = false; clearTimeout(later);
  const t = now(), dt = Math.min(t - last, 0.1);
  last = t;
  autobuild(t);
  // (the preview: the eye goes round it, and keeps it all in sight)
  if (preview) { view.yaw += dt * 0.12; view.fit(spanNow()); }
  const m0 = performance.now();
  pump(preview ? 4 : 6);
  const shadows = !frames || dirty.size > 0 || leavingDirty || leaving.length > 0 || performance.now() < springing;
  flush();
  meshMs = performance.now() - m0;
  const settling = frameSlab(dt);
  view.step(dt);
  // (the block to come breathes while the hand's about, and then waits)
  const about = performance.now() - touched < 3000;
  R.draw({ vp: view.vp, light: lightMatrix(), sun: SUN, time: t, slab, cursor: null, ghostAlpha: 0.5 + (about ? 0.14 * Math.sin(t * 7) : 0), shadows });
  frames++;
  const at = performance.now();
  if (preview || at < lively || settling || view.easing || leaving.length || queue.some((q) => q.size) || (ghostAt && about)) wake();
  else if (water.size && at - touched < RIPPLE && !document.hidden) later = window.setTimeout(() => wake(), RIPPLES);
}
for (const what of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'click']) addEventListener(what, () => { touched = performance.now(); wake(100); }, { capture: true, passive: true });
for (const what of ['resize', 'pageshow', 'orientationchange']) addEventListener(what, () => wake(300));
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(300); });
// (the picture lost, as a phone may drop it while the page is away: the build's kept, so open it again)
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());
wake(SPRING);

// ─── for the harness ───
(window as unknown as { __blocks: unknown }).__blocks = {
  get frames() { return frames; },
  get cells() { return world.cells.size; },
  get waiting() { return waiting(); },
  get drawn() { return drawn.size; },
  get lastEditMs() { return lastEditMs; },
  get meshMs() { return meshMs; },
  get workers() { return pool.length; },
  cache: cacheStats,
  place: (x: number, y: number, z: number) => commit([key(x, y, z)], []),
  take: (x: number, y: number, z: number) => commit([], [key(x, y, z)]),
  read: (x: number, y: number, z: number) => reads.at(x, y, z),
  view: (yaw: number, pitch: number, dist: number, focus?: number[]) => { view.hold(yaw, pitch, dist, focus); wake(); },
  /** go on drawing for so long; and as if nobody had touched it for a while */
  wake, leave: () => { touched = -1e9; },
  get eye() { return { yaw: view.yaw, pitch: view.pitch, dist: view.dist, focus: [...view.focus] }; },
  ground: (x: number, y: number) => view.ground(x, y),
  get list() { return [...world.cells].map(unkey); },
  settled: () => waiting() === 0,
  undo,
};
