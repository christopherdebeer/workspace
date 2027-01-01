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
  save(); showUndo();
  return e;
}
function undo() {
  const e = world.undo();
  if (!e) return;
  changed([...e.add, ...e.del], e.add);
  click(0, 1, false);
  save(); showUndo();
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
/** the slab the build stands on, the ground cut square round it: all the ground there is to build on. It grows as the
 * build does */
const slabOf = (s: Span) => (s.n ? { x0: s.x0 - 2, x1: s.x1 + 2, z0: s.z0 - 2, z1: s.z1 + 2 } : { x0: -4, x1: 4, z0: -4, z1: 4 });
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

// ─── picking: the ray from a point on the screen, through the lattice, to a block or the ground ───
type Hit = { cell: Cell; normal: Cell; ground: boolean; at: number[] };
/** what's under a point of the screen: a block, or the slab; nothing (the sky) past its edge */
function pick(cx: number, cy: number): Hit | null {
  const { o, d } = view.ray(cx, cy);
  const tg = d[1] < -1e-6 ? (-0.5 - o[1]) / d[1] : Infinity;
  // (the lattice, cell by cell along the ray: cells are centred on whole numbers)
  const p = [o[0] + 0.5, o[1] + 0.5, o[2] + 0.5], c = p.map(Math.floor), step = d.map((v) => (v > 0 ? 1 : -1));
  const tMax = [0, 1, 2].map((i) => (d[i] === 0 ? Infinity : ((d[i] > 0 ? c[i] + 1 - p[i] : p[i] - c[i]) / Math.abs(d[i]))));
  const tDelta = d.map((v) => (v === 0 ? Infinity : 1 / Math.abs(v)));
  let n: Cell = [0, 0, 0], t = 0;
  for (let i = 0; i < 600 && t < Math.min(tg, 300); i++) {
    if (c[1] >= 0 && has(c[0], c[1], c[2])) return { cell: [c[0], c[1], c[2]], normal: n, ground: false, at: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] };
    const ax = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
    t = tMax[ax]; c[ax] += step[ax]; tMax[ax] += tDelta[ax];
    n = [0, 0, 0]; n[ax] = -step[ax];
  }
  if (tg < 300) {
    const g = [o[0] + d[0] * tg, -0.5, o[2] + d[2] * tg], b = slabOf(spanNow()), x = Math.floor(g[0] + 0.5), z = Math.floor(g[2] + 0.5);
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return null;
    return { cell: [Math.floor(g[0] + 0.5), -1, Math.floor(g[2] + 0.5)], normal: [0, 1, 0], ground: true, at: g };
  }
  return null;
}
/** the cell under a point of the screen, in the plane a stroke is laid in */
function onPlane(cx: number, cy: number, s: Stroke): Cell | null {
  const { o, d } = view.ray(cx, cy), ax = s.axis, at = s.plane;
  if (Math.abs(d[ax]) < 1e-4) return null;
  const t = (at - o[ax]) / d[ax];
  if (t < 0 || t > 300) return null;
  const q = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t].map((v) => Math.floor(v + 0.5)) as Cell;
  q[ax] = s.layer;
  if (q[1] < 0) return null;
  return q;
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

// ─── the hand ───
type Stroke = { id: number; x0: number; y0: number; axis: number; plane: number; layer: number; last: Cell; taking: boolean; started: boolean; moved: boolean; at: number; first: Hit };
let stroke: Stroke | null = null;
let taking = false;
const touches = new Map<number, { x: number; y: number }>();
let twoFinger: Two | null = null;
/** one finger on the sky, or the mouse's other buttons: turning the view, or moving it */
let swing: { id: number; x: number; y: number; pan: boolean } | null = null;
type Two = { d: number; a: number; at: [number, number] };
const two = (): Two => { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), at: [(a.x + b.x) / 2, (a.y + b.y) / 2] }; };

function placeFor(h: Hit): Cell { return [h.cell[0] + h.normal[0], h.cell[1] + h.normal[1], h.cell[2] + h.normal[2]]; }
function beginStroke(e: PointerEvent, h: Hit) {
  const take = taking || e.button === 2;
  const target = take ? h.cell : placeFor(h);
  const axis = h.normal[0] ? 0 : h.normal[1] ? 1 : 2;
  // (the plane of the face touched: a run is laid across it, at the height (or depth) of the block set on it)
  const plane = target[axis] - h.normal[axis] * 0.5;
  stroke = { id: e.pointerId, x0: e.clientX, y0: e.clientY, axis, plane, layer: target[axis], last: target, taking: take, started: false, moved: false, at: performance.now(), first: h };
  if (take) { if (!h.ground) showMark(h.cell); }
  else showGhost(target);
}
function take1(c: Cell, join: boolean) {
  if (!has(...c)) return;
  const e = commit([], [key(...c)], join);
  if (e) { click(c[1], 1, true); buzz(6); }
  showMark(null);
}
/** set these, as one step (or as part of the one before), heard once */
function setAll(cells: Cell[], join: boolean) {
  const e = commit(cells.filter((c) => c[1] >= 0 && !has(...c)).map((c) => key(...c)), [], join);
  if (!e) return;
  const c = unkey(e.add[e.add.length - 1]), r = reads.at(...c), [tx, tz] = thinning(r);
  click(c[1], 1 + 0.35 * Math.min(tx, tz) - 0.2 * (1 - r.soft / 7), false); buzz(5);
}
function moveStroke(e: PointerEvent) {
  const s = stroke!;
  if (!s.moved && Math.hypot(e.clientX - s.x0, e.clientY - s.y0) < 6) return;
  s.moved = true;
  if (s.taking) {
    const h = pick(e.clientX, e.clientY);
    if (h && !h.ground) { take1(h.cell, s.started); s.started = true; }
    return;
  }
  const c = onPlane(e.clientX, e.clientY, s);
  if (!c || c.join() === s.last.join()) return;
  // (every cell from the last to this, so a quick drag leaves no gaps)
  const run = line(s.last, c, s.axis);
  setAll(s.started ? run : [s.last, ...run], s.started);
  s.started = true;
  s.last = c;
  showGhost(null);
}
function endStroke(cancel = false) {
  const s = stroke;
  if (!s) return;
  stroke = null;
  // (two fingers seldom land together: what the first did before the second came was no stroke)
  if (cancel && s.started && performance.now() - s.at < 300) undo();
  if (!cancel && !s.started) {
    if (s.taking) { if (!s.first.ground) take1(s.first.cell, false); }
    else setAll([s.last], false);
  }
  showGhost(null); showMark(null);
}
/** the cells from a to b in a stroke's plane, a step at a time (a's left out) */
function line(a: Cell, b: Cell, axis: number): Cell[] {
  const [u, v] = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];
  const out: Cell[] = [], du = b[u] - a[u], dv = b[v] - a[v], n = Math.max(Math.abs(du), Math.abs(dv));
  let pu = a[u], pv = a[v];
  for (let i = 1; i <= n; i++) {
    const nu = a[u] + Math.round((du * i) / n), nv = a[v] + Math.round((dv * i) / n);
    // (no diagonal steps: a run joins face to face)
    if (nu !== pu && nv !== pv) { const q = [...a] as Cell; q[u] = nu; q[v] = pv; out.push(q); }
    const q = [...a] as Cell; q[u] = nu; q[v] = nv; out.push(q);
    pu = nu; pv = nv;
  }
  return out;
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (preview) return;
  canvas.setPointerCapture(e.pointerId);
  audio();
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    // (a second finger: whatever the first began is no stroke after all)
    if (stroke) endStroke(true);
    swing = null;
    twoFinger = two();
    return;
  }
  if (touches.size > 2) return;
  if (e.button === 1 || (e.button === 2 && e.pointerType === 'mouse') || e.shiftKey) { swing = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: e.button === 1 || e.shiftKey }; rightTap = { x: e.clientX, y: e.clientY, button: e.button }; return; }
  const h = pick(e.clientX, e.clientY);
  // (on the sky: turn the view)
  if (!h) { swing = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: false }; return; }
  beginStroke(e, h);
});
let rightTap: { x: number; y: number; button: number } | null = null;
canvas.addEventListener('pointermove', (e) => {
  const t = touches.get(e.pointerId);
  if (t) { t.x = e.clientX; t.y = e.clientY; }
  if (twoFinger && touches.size >= 2) {
    // (the ground held between the fingers stays there, as they move, spread and twist)
    const was = twoFinger, is = two();
    view.grip(was.at, is.at, spanNow(), () => { view.dist *= was.d / Math.max(is.d, 1); view.yaw += Math.atan2(Math.sin(is.a - was.a), Math.cos(is.a - was.a)); });
    twoFinger = is;
    return;
  }
  if (swing && swing.id === e.pointerId) {
    if (swing.pan) view.grip([swing.x, swing.y], [e.clientX, e.clientY], spanNow()); else view.turn(e.clientX - swing.x, e.clientY - swing.y);
    swing.x = e.clientX; swing.y = e.clientY;
    return;
  }
  if (stroke && stroke.id === e.pointerId) { moveStroke(e); return; }
  // (a mouse hovering: where a block would go)
  if (e.pointerType === 'mouse' && !e.buttons && !preview) {
    const h = pick(e.clientX, e.clientY);
    if (taking) { showGhost(null); showMark(h && !h.ground ? h.cell : null); }
    else { showMark(null); showGhost(h ? placeFor(h) : null); }
  }
});
const up = (e: PointerEvent) => {
  touches.delete(e.pointerId);
  if (twoFinger) { if (touches.size < 2) twoFinger = null; return; }
  if (swing && swing.id === e.pointerId) {
    swing = null;
    // (a right click that didn't turn: take what's under it)
    if (rightTap && rightTap.button === 2 && Math.hypot(e.clientX - rightTap.x, e.clientY - rightTap.y) < 5) { const h = pick(e.clientX, e.clientY); if (h && !h.ground) take1(h.cell, false); }
    rightTap = null;
    return;
  }
  if (stroke && stroke.id === e.pointerId) endStroke(e.type === 'pointercancel');
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('pointerleave', () => { if (!stroke) { showGhost(null); showMark(null); } });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); const at: [number, number] = [e.clientX, e.clientY]; view.grip(at, at, spanNow(), () => { view.dist *= Math.exp(e.deltaY * 0.0015); }); }, { passive: false });
// ─── the bar ───
const $ = (id: string) => document.getElementById(id);
const undoBtn = $('undo');
function showUndo() { undoBtn?.classList.toggle('none', !world.history.length); }
undoBtn?.addEventListener('click', undo);
$('all')?.addEventListener('click', () => view.fit(spanNow()));
const takeBtn = $('take');
function setTaking(on: boolean) { taking = on; takeBtn?.classList.toggle('on', on); showGhost(null); showMark(null); }
takeBtn?.addEventListener('click', () => setTaking(!taking));
const hint = $('hint');
let hintTimer = 0;
function say(text: string, ms: number) { if (!hint) return; hint.textContent = text; hint.classList.add('on'); clearTimeout(hintTimer); hintTimer = window.setTimeout(() => hint.classList.remove('on'), ms); }
/** begin again: your own, from bare ground; a demo, as it came */
$('again')?.addEventListener('click', () => {
  const start = new Set(demo ? cellsOf(DEMOS[demo]()) : []);
  if (!commit([...start], [...world.cells].filter((k) => !start.has(k)))) return;
  click(0, 0.8, true);
  say('begun again · undo brings back what was here', 6000);
});
if (demo) { const mine = $('mine'); if (mine) mine.hidden = false; }
let soundOn = true;
try { soundOn = localStorage.getItem('blocks:sound') !== 'off'; } catch { /* default */ }
const soundBtn = $('sound');
const showSound = () => { if (soundBtn) soundBtn.textContent = `sound · ${soundOn ? 'on' : 'off'}`; };
showSound();
soundBtn?.addEventListener('click', () => { soundOn = !soundOn; try { localStorage.setItem('blocks:sound', soundOn ? 'on' : 'off'); } catch { /* not kept */ } showSound(); });
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'x' || e.key === 'e') setTaking(!taking);
});

// ─── touch felt: a click of stone on stone, higher up the higher it's set; a buzz ───
let ac: AudioContext | null = null;
function audio() {
  if (ac || preview) return;
  try { ac = new AudioContext(); } catch { ac = null; }
}
/** `tone`: the stone's own (higher for a slender one, deeper in a mass) */
function click(y: number, tone: number, down: boolean) {
  if (!ac || !soundOn) return;
  if (ac.state === 'suspended') void ac.resume();
  const t = ac.currentTime, f = (down ? 180 : 320) * Math.pow(2, Math.min(y, 14) / 14) * tone;
  // (the knock: a short burst of noise through a band, and the stone's own note under it)
  const n = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.04), ac.sampleRate), ch = n.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3);
  const src = ac.createBufferSource(); src.buffer = n;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 4; bp.Q.value = 3;
  const g = ac.createGain(); g.gain.value = 0.35;
  src.connect(bp).connect(g).connect(ac.destination); src.start(t);
  const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (down ? 0.6 : 0.92), t + 0.12);
  const og = ac.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.28, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o.connect(og).connect(ac.destination); o.start(t); o.stop(t + 0.16);
}
const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* none */ } };

// ─── the preview: a build by itself, a block at a time ───
let script: Cell[] = [], scriptAt = 0, scriptNext = 0;
if (preview) script = (DEMOS[params.get('demo') ?? ''] ?? DEMOS.courtyard)();
// (`built`: already standing, and left so, for a picture of it)
if (preview && params.has('built')) { world = new World(); for (const c of script) world.cells.add(key(...c)); scriptNext = Infinity; }
if (!preview) view.fit(spanNow(), true);
showUndo();
if (world.cells.size) rebuildAll();
if (!world.cells.size && !preview) say('touch the slab to set a block · drag to lay a run · off the slab, drag to turn · two fingers to move and zoom', 9000);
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
