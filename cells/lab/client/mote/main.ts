/**
 * Mote: a soft creature on the floor of a drop of water, moved by hand, its body solved by NeDO's network on the GPU
 * (or, without WebGPU, by vertex block descent). See static/mote.md.
 *
 * Touch the creature and flick: it is held where you touched it for a moment and pushed a little way (the hand is an
 * impulse, not a leash). Touch anywhere else and drag to look round it; pinch to come closer. Squeeze it through the gates to the food.
 */
import { noPageZoom } from '../kit/nozoom';
import { MATTER, grownShape, makeCreature, type Creature } from './creature';
import { GpuNedo } from './gpu';
import { PHYS, parseWeights } from './nedo';
import { parseTiny, TINY } from './tiny';
import { Ball, FINGER } from './solver';
import { MIN_GRAIN, REACH, contacts, floorHeight, foodNear, makeWorld, type Food } from './world';
import { blob, carry as follow, embed, Jelly, repeat, type Embedded } from './blobs';
import { seeded } from '../kit/rng';
import { Darkfield, macroLook } from './look/darkfield';
import { Crawl } from './crawl';
import { Hand } from './hand';
import { CRITTERS, Critters, type CritterEvent } from './critters';
import { Menu, type Item } from './menu';
import { applyTune, buildTunePanel } from './tune';
import { Frame } from './frame';
import { FLOW, Flow, Ooze, rows } from './flow';

noPageZoom();
// (the dials, as last set on this device: before anything is built from the tables)
const tuned = applyTune();
// ─── what goes wrong, caught: on the page (the message line) and in the console (eruda, on a phone) ───────────
const report0: Record<string, unknown> = {};
const errors: string[] = [];
function fault(kind: string, detail: unknown) {
  const text = `${kind}: ${detail instanceof Error ? `${detail.message}\n${detail.stack ?? ''}` : typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
  console.error('[mote]', text);
  errors.push(text.slice(0, 300)); if (errors.length > 20) errors.shift();
  report0.errors = errors;
  const m = document.getElementById('message'); if (m) m.textContent = text.split('\n')[0].slice(0, 160);
}
addEventListener('error', (e) => fault('error', e.error ?? e.message));
addEventListener('unhandledrejection', (e) => fault('unhandled rejection', e.reason));
const qs = new URLSearchParams(location.search);
const preview = qs.has('preview');
const seed = Number(qs.get('seed') ?? 7) || 7;
const canvas = document.querySelector('canvas')!;
const $ = (id: string) => document.getElementById(id);
const say = (s: string) => { const m = $('message'); if (m) m.textContent = s; };
if (preview) document.documentElement.classList.add('preview');

const world = makeWorld(seed);
// (?near: start beside the nearest piece of food, a body's length short of it)
if (qs.has('near')) {
  const f = foodNear(world, 0, 0, 6, () => false)[0];
  if (f) { const fx = f.x - 0.13, fz = f.z; world.start = [fx, floorHeight(world.waves, fx, fz) + 0.09, fz]; }
}
// The smooth drop oozes by surface tension and slow flow. The spined jelly rolls.
const flowOn = !qs.has('jelly');
if (flowOn) { const h = $('hint'); if (h) h.innerHTML = 'drag it to draw it along · hold still on it to press it<br>pull it into prey to eat · drag off it to look'; }
const creature: Creature = makeCreature(seed, qs.get('q') === 'high' ? 0.013 : preview ? 0.02 : 0.016, flowOn, macroLook);
const n = creature.mesh.n;
const report: Record<string, unknown> = Object.assign(report0, { seed, verts: n, tets: creature.mesh.nt });
(window as unknown as { __mote: unknown }).__mote = report;

// ─── the solvers ───────────────────────────────────────────────────────────────────────────────────────────────
// (two networks on the GPU, tinyNeDO and NeDO's own, both made at the start so a tap changes between them; or the
// classical solver on the CPU)
type Net = 'tiny' | 'nedo';
type Mode = Net | 'classic';
let mode: Mode = 'classic';
const gpus: Partial<Record<Net, GpuNedo>> = {};
/** the network running (the mode's), if one is */
let gpu: GpuNedo | null = null;
const NAME: Record<Mode, string> = { tiny: 'tinyNeDO', nedo: 'NeDO', classic: 'classical' };
const classic = new Ball(creature.mesh, flowOn ? { ...MATTER, E: FLOW.E, nu: FLOW.nu } : MATTER);
const flow = new Flow(creature.mesh), ooze = new Ooze(creature.mesh, creature.mesh.R);
/** how far a point is from the floor or a grain, in the frame (as the solver meets them) */
const gapAt = (x: number, y: number, z: number) => { let g = Infinity; contacts(simWorld, x, y, z, 0.01, (d) => { if (d < g) g = d; }); return g; };
// A network supports the skin at contactR above the geometry. Measure a dragged foot's grip from that surface.
const networkGripGap = (x: number, y: number, z: number) => gapAt(x, y, z) - PHYS.contactR;
const flowHold = { k: new Float64Array(creature.mesh.n), kt: new Float64Array(3 * creature.mesh.n) };
/** the creature's frame (frame.ts): it is solved at its mesh's size always, the world made over about it */
const cf = new Frame(world), simWorld = cf.sim;
classic.world = simWorld; classic.gravity = -PHYS.gravity; classic.drag = PHYS.drag;
const CLASSIC = { dt: 1 / 120, iterations: 10 };
const asked = qs.get('it') ? Math.max(1, Math.min(60, Number(qs.get('it')) || PHYS.iterations)) : 0;
const its: Record<Net, number> = { tiny: asked || TINY.iterations, nedo: asked || PHYS.iterations };
let iterations = its.tiny;
const hold = { k: new Float64Array(n), kt: new Float64Array(3 * n) };
/** its own way of moving (crawl.ts): rest shapes and glue, given to whichever solver runs */
const crawl = new Crawl(creature);
/** the wild things about it (critters.ts): prey, predators, phages; and its vigour. ?alone: none */
const critters = new Critters(world, creature, seed), wild = !qs.has('alone');
// (the world's food, shared: what a ciliate grazes is gone for the creature too)
critters.food = {
  near: (x, z, r, a, b) => foodNear(world, x, z, r, (id) => eatenIds.has(id), a, b),
  take: (id) => { eatenIds.add(id); for (const s of slots) if (s.food && s.food.id === id && !s.swallowed) { s.food = null; s.jelly = null; } },
};
classic.hold = hold;
/** growth: its size against the mesh, kept between visits (?size=1.5 to start at a size, ?fresh to start again) */
const SAVE = 'mote.save';
/** what a visit left: its size (log), vigour, food eaten; and whether there was one to resume */
let saved: { g: number; vigour: number; eaten: number } | null = null;
try {
  if (!qs.has('fresh')) {
    const j = localStorage.getItem(SAVE), old = localStorage.getItem('mote.growth');
    if (j) saved = JSON.parse(j); else if (old) saved = { g: Number(old) || 0, vigour: 1, eaten: 0 };
  }
} catch { /* (no storage) */ }
critters.grown(saved?.g ?? CRITTERS.gMin); if (saved) critters.vigour = Math.max(0.2, Math.min(1, saved.vigour ?? 1));
if (qs.get('size')) critters.grown(Math.log(Math.max(0.01, Number(qs.get('size')) || 1)));
const keep = () => { try { localStorage.setItem(SAVE, JSON.stringify({ g: +critters.g.toFixed(4), vigour: +critters.vigour.toFixed(3), eaten: eatenCount })); } catch { /* (no storage) */ } };
/** the size the solvers and the hand have now (they follow critters.size) */
let sized = critters.size, savedAt = 0, view = sized;
let baseGrains: Float32Array<ArrayBufferLike> = new Float32Array(0), heavyAt = 0, heavyN = 0;
/** the world's waves and grains in the frame, given to every solver */
const reframe = () => { cf.update(); for (const g of Object.values(gpus)) { g.setWaves(simWorld.waves); g.setGrains(simWorld.grains); } };
/** a new size: the world made over about where it is (it stays put, in the frame and in the world) */
const applySize = (s: number) => {
  const c = centre(simPos());
  sized = s; cf.resize(s, c);
  const t = cf.toTrue(c);
  world.near(t[0], t[2], true, REACH * s, MIN_GRAIN * s);  baseGrains = world.grains; heavyN = -1; reframe();
  grow();
};
/** what it has grown into at its size: its feet (a round cell with soft nubs at its smallest, all of them by its first
 *  size), how much of its own way of moving it has (it only oozes at its smallest, rolls itself by a quarter of its
 *  first size), and whether it feels about with probes (from a fifth) */
const GROWN = { from: 0.03, feet: 1, feetMin: 0.3, moves: 0.25, ableMin: 0.3, probes: 0.2 };
const ramp = (s: number, a: number, b: number) => { const t = clamp(Math.log(s / a) / Math.log(b / a), 0, 1); return t * t * (3 - 2 * t); };
let feetAt = -1;
function grow() {
  const k = GROWN.feetMin + (1 - GROWN.feetMin) * ramp(sized, GROWN.from, GROWN.feet);
  crawl.able = GROWN.ableMin + (1 - GROWN.ableMin) * ramp(sized, GROWN.from, GROWN.moves);
  if (Math.abs(k - feetAt) > 0.02) { feetAt = k; crawl.setBase(grownShape(creature, k)); report.feet = +k.toFixed(2); }
}
const place = () => {
  const s = world.start, S = critters.size;
  sized = S; grow();
  // (the frame's origin under where it starts, on the floor)
  cf.reset(S, [s[0], floorHeight(world.waves, s[0], s[2]), s[2]]);
  world.near(s[0], s[2], true, REACH * S, MIN_GRAIN * S); baseGrains = world.grains; heavyN = -1;
  reframe();
  const at: [number, number, number] = [0, 0.09, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) classic.x[3 * i + k] = creature.mesh.rest[3 * i + k] + at[k];
  classic.v.fill(0);
  for (const g of Object.values(gpus)) g.place(at);
};
place();
// (?phages: a few phages about it from the start, to see them come)
if (qs.has('phages') && wild) { const s = world.start; for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; critters.make('phage', s, [s[0] + 0.15 * Math.cos(a), s[2] + 0.15 * Math.sin(a)]); } }

/** where the creature was when the GPU was lost, for the next device to take it from */
let carry: Float64Array | null = null, losses = 0;
/** the GPU lost (the system took it back: memory, a watchdog, the page in the background): carry on with the
 * classical solver from where it was, and try a fresh device, up to three times */
function lost(why: string) {
  if (!gpus.tiny && !gpus.nedo) return;
  const from = Float64Array.from(simPos()), was = mode;
  delete gpus.tiny; delete gpus.nedo;
  gpu = null; classic.x.set(from); classic.v.fill(0); mode = 'classic';
  if (was !== 'classic') want = was;
  losses++; report.losses = losses; report.lostWhy = why;
  if (losses > 3) { say(`the GPU was lost ${losses} times (${why}): the classical solver`); ui(); return; }
  say(`the GPU was lost (${why}): starting it again…`); ui();
  setTimeout(() => {
    carry = Float64Array.from(classic.x);
    startGpu().then((w) => { say(w || ''); ui(); setHold(); }).catch((e) => { say(`WebGPU failed (${String(e).slice(0, 80)}): the classical solver`); ui(); });
  }, 1000);
}

/** the network to start with: tinyNeDO, unless ?solver=nedo (or the one running when the GPU was lost) */
let want: Net = qs.get('solver') === 'nedo' ? 'nedo' : 'tiny';
async function startGpu(): Promise<string> {
  if (qs.get('solver') === 'classic') return 'classical solver (asked for)';
  // The liquid starts on the classical solver by default. Both networks are available in settings.
  const startClassic = flowOn && !qs.get('solver');
  const nav = navigator as Navigator & { gpu?: GPU };
  if (!nav.gpu) return startClassic ? '' : 'no WebGPU here: the classical solver';
  const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return startClassic ? '' : 'no WebGPU adapter: the classical solver';
  const device = await adapter.requestDevice();
  const at = document.documentElement.dataset.assets ?? '';
  const [nb, tb] = await Promise.all([fetch(`${at}nedo.bin`), fetch(`${at}tiny_nedo_v2.bin`)].map(async (r) => (await r).arrayBuffer()));
  device.pushErrorScope('validation');
  const mat = flowOn ? { ...MATTER, E: FLOW.E, nu: FLOW.netNu } : MATTER, skin = flowOn ? { gamma: FLOW.gamma, k: FLOW.skinK } : undefined;
  const made: Partial<Record<Net, GpuNedo>> = { tiny: new GpuNedo(device, creature, simWorld, parseTiny(tb), mat, skin), nedo: new GpuNedo(device, creature, simWorld, parseWeights(nb), mat, skin) };
  if (flowOn) for (const g of Object.values(made)) g!.setShape(classic.B, classic.adjR);
  const err = await device.popErrorScope();
  if (err) return `WebGPU failed (${err.message.slice(0, 80)}): the classical solver`;
  device.lost.then((l: { message: string; reason?: string }) => { fault('GPU device lost', l.message || l.reason || 'no reason given'); lost(l.message || l.reason || 'no reason given'); });
  (device as unknown as { onuncapturederror: (e: { error: { message: string } }) => void }).onuncapturederror = (e) => fault('WebGPU', e.error.message);
  for (const [k, g] of Object.entries(made) as [Net, GpuNedo][]) {
    g.compiled.then((ms) => { for (const m of ms) (m.startsWith('error') ? fault : (a: string, b: string) => console.warn('[mote]', a, b))(`${NAME[k]} shader`, m); });
    g.onBad = (why) => recover(k, why);
  }
  Object.assign(gpus, made);
  // carry over where the classical one has it
  const from = carry ?? classic.x;
  for (const g of Object.values(gpus)) g.setState(from, centre(from));
  carry = null;
  if (startClassic) { gpu = null; mode = 'classic'; } else { gpu = gpus[want]!; mode = want; iterations = its[want]; }
  report.adapter = (adapter as GPUAdapter & { info?: { vendor?: string; architecture?: string } }).info?.vendor ?? 'webgpu';
  report.clusters = gpus.tiny!.clusters;
  return '';
}

/** a network's step went to NaN: put the body back where it last was good (its history fresh), and log what it saw */
let recoveries = 0;
function recover(k: Net, why: Record<string, unknown>) {
  const g = gpus[k];
  if (!g) return;
  recoveries++; report.recoveries = recoveries;
  fault(`${NAME[k]} diverged (recovered, ${recoveries})`, { ...why, iterations, steps, mode });
  // (again and again: the last good state is no good either; its rest shape, where it is, with the fingers let go)
  const now = performance.now();
  recentFaults.push(now); while (recentFaults.length && now - recentFaults[0] > 3000) recentFaults.shift();
  if (recentFaults.length >= 3) {
    const c = centre(g.x), r = creature.mesh.rest, x = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) x[3 * i + q] = r[3 * i + q] + c[q] + (q === 1 ? 0.01 : 0);
    hand.clear(); setHold(); g.setState(x, c); recentFaults.length = 0;
    fault(`${NAME[k]}`, 'diverged three times in three seconds: reset to its rest shape');
  } else { g.setState(g.x, centre(g.x)); g.setHold(hold.k, hold.kt); }
}
const recentFaults: number[] = [];
/** the creature's points as the solver has them (in its frame) */
const simPos = (): ArrayLike<number> => (gpu ? gpu.x : classic.x);
/** the creature's points as they are in the world (m): what the critters, the food and the drawing meet */
const truePos = new Float64Array(3 * n);
const pos = (): ArrayLike<number> => cf.allTrue(simPos(), truePos);

function switchTo(m: Mode) {
  if (m === mode || (m !== 'classic' && !gpus[m])) return;
  const from = Float64Array.from(simPos());
  // (the liquid body's rest shapes go with it: the GPU's are its own, changed there)
  const was = gpu;
  if (m === 'classic') {
    classic.x.set(from); classic.v.fill(0); gpu = null;
    if (flowOn && was) was.readShape().then((b) => { if (mode === 'classic') { classic.B.set(b); rows(creature.mesh, classic.B, classic.adjR, classic.adjStart); } });
  } else {
    gpu = gpus[m]!; gpu.setState(from, centre(from)); iterations = its[m];
    if (flowOn) { if (was) was.readShape().then((b) => { if (gpu === gpus[m]) gpu.setShape(b); }); else gpu.setShape(classic.B); }
  }
  mode = m;
  setHold();
  ui();
}

// ─── the hand ──────────────────────────────────────────────────────────────────────────────────────────────────
// (hand.ts: a touch stretches the skin under it only so far, and the rest of the pull goes into the whole body as a
// force and a torque, so it rolls and tumbles and keeps its momentum, and isn't torn; a swipe rolls it hand over hand;
// let go moving and it's thrown; a finger held still catches it)
const hand = new Hand(creature); hand.liquid = flowOn;
/** the creature's own time (s); when last it was touched (its time) */
let spS = 0, clock = 0, lastClock = 0, touched = -1e9, glued = false, held = false, calm = 0, lastCen: number[] | null = null;
/** each frame: the hold rebuilt, from the hand and the glue */
function setHold() {
  hold.k.fill(0); hold.kt.fill(0);
  hand.springs(simPos(), clock - holdClock, clock, hold.k, hold.kt, (sx, sy) => { const p = pick(sx, sy); return p ? cf.toSim(p) : null; }, performance.now());
  holdClock = clock;
  crawl.springs(hold.k, hold.kt);
  if (wild) critters.springs(simPos(), hold.k, hold.kt);
  for (const g of Object.values(gpus)) g.setHold(hold.k, hold.kt);
}
let holdClock = 0;
/** take hold at `p` (a point in the world) */
function grab(id: number, p: [number, number, number], sx = 0, sy = 0) {
  const hint = $("hint"); if (hint && id >= 0) hint.style.opacity = "0";
  // (touched, it stops whatever it was doing of its own)
  crawl.interrupt(); touched = clock;
  hand.grab(id, cf.toSim(p), simPos(), performance.now(), clock, sx, sy, sub(p, eye()).map((v, _i, a) => v / Math.hypot(a[0], a[1], a[2])));
  // (where and how big a pixel is there: the finger's moves are measured from here, the same every way)
  const { e, f } = basis(), rect = canvas.getBoundingClientRect();
  const depth = Math.max(1e-6, dot(sub(p, e), f));
  anchors.set(id, { p: [...p], sx, sy, px: (2 * depth * lensTangent()) / rect.height });
}
/** a finger's move against the creature's: more than one to one, as the view follows it and the finger would else
 *  run out of screen (about what the ray to the level gave left and right, now the same every way) */
const DRAG = { gain: 2.5 };
/** each finger's hold: the point it took (world), the screen point it took it at, and a pixel's length there (m) */
const anchors = new Map<number, { p: number[]; sx: number; sy: number; px: number }>();
void FINGER;

// ─── the camera ────────────────────────────────────────────────────────────────────────────────────────────────
// (?el=, ?dist=: where the view starts, as the reference films' low close camera: ?el=0.25&dist=0.35)
// Frame the whole drop with room to pull on a phone. Explicit camera studies keep their framing.
const framing = () => macroLook ? Math.max(0.225, 0.24 * canvas.clientHeight / Math.max(1, canvas.clientWidth)) : 0.92;
let openingDistance = framing();
const cam = { az: -Math.PI / 2 + 0.35, el: Number(qs.get('el')) || (macroLook ? 0.24 : 0.82), dist: Number(qs.get('dist')) || openingDistance, at: cf.toTrue(centre(classic.x)) };
const closest = macroLook ? 0.050 : 0.25;
if (macroLook && !qs.has('dist')) addEventListener('resize', () => {
  const next = framing();
  cam.dist = clamp(cam.dist*next/openingDistance,closest,3);
  openingDistance = next;
});
// Below this working distance, magnify optically so the camera can study the
// inclusions without crossing the membrane. Picking uses the same projection.
const workingDistance = () => macroLook ? Math.max(0.15, cam.dist) : cam.dist;
const lensTangent = () => Math.tan(0.75/2)*cam.dist/workingDistance();
function eye(): number[] {
  // (the view draws back as it grows, so it stays about the same on the screen and the world shrinks around it)
  const d = workingDistance() * view;
  return [cam.at[0] + d * Math.cos(cam.el) * Math.sin(cam.az), cam.at[1] + d * Math.sin(cam.el), cam.at[2] + d * Math.cos(cam.el) * Math.cos(cam.az)];
}
function basis() {
  const e = eye(), f = norm(sub(cam.at, e)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  return { e, f, r, u };
}
function ray(px: number, py: number) {
  const { e, f, r, u } = basis(), rect = canvas.getBoundingClientRect();
  const sx = ((px - rect.left) / rect.width) * 2 - 1, sy = 1 - ((py - rect.top) / rect.height) * 2, t = lensTangent(), asp = rect.width / rect.height;
  return { o: e, d: norm([f[0] + r[0] * sx * t * asp + u[0] * sy * t, f[1] + r[1] * sx * t * asp + u[1] * sy * t, f[2] + r[2] * sx * t * asp + u[2] * sy * t]) };
}

// ─── the skin, from the body ───────────────────────────────────────────────────────────────────────────────────
const skin = creature.skin, skinPos = new Float32Array(3 * skin.n);
function updateSkin() {
  const x = pos(), T = creature.mesh.tets;
  for (let i = 0; i < skin.n; i++) {
    const t = skin.tet[i];
    let px = 0, py = 0, pz = 0;
    for (let k = 0; k < 4; k++) { const v = 3 * T[4 * t + k], w = skin.w[4 * i + k]; px += w * x[v]; py += w * x[v + 1]; pz += w * x[v + 2]; }
    skinPos[3 * i] = px; skinPos[3 * i + 1] = py; skinPos[3 * i + 2] = pz;
  }
}
function pick(px: number, py: number, slop = 0): [number, number, number] | null {
  const { o, d } = ray(px, py), tr = skin.tris;
  let best = Infinity;
  for (let q = 0; q < tr.length; q += 3) {
    const a = 3 * tr[q], b = 3 * tr[q + 1], c = 3 * tr[q + 2];
    const e1 = [skinPos[b] - skinPos[a], skinPos[b + 1] - skinPos[a + 1], skinPos[b + 2] - skinPos[a + 2]];
    const e2 = [skinPos[c] - skinPos[a], skinPos[c + 1] - skinPos[a + 1], skinPos[c + 2] - skinPos[a + 2]];
    const p = cross(d, e2), det = dot(e1, p);
    if (Math.abs(det) < 1e-12) continue;
    const s = [o[0] - skinPos[a], o[1] - skinPos[a + 1], o[2] - skinPos[a + 2]], u = dot(s, p) / det;
    if (u < 0 || u > 1) continue;
    const qv = cross(s, e1), v = dot(d, qv) / det;
    if (v < 0 || u + v > 1) continue;
    const t = dot(e2, qv) / det;
    if (t > 0 && t < best) best = t;
  }
  // (a little generous: a touch just off its edge still takes hold, but by a margin on the screen, `slop` pixels,
  //  not in the world: a margin a body wide fills the screen zoomed in close, and turning the view needs the space)
  if (best === Infinity) {
    if (slop <= 0) return null;
    const { f } = basis(), px = (2 * lensTangent()) / canvas.getBoundingClientRect().height;
    let near = -1, nearPx = slop;
    for (let i = 0; i < skin.n; i++) {
      const v = [skinPos[3 * i] - o[0], skinPos[3 * i + 1] - o[1], skinPos[3 * i + 2] - o[2]], t = dot(v, d), depth = dot(v, f);
      if (t <= 0 || depth <= 0) continue;
      const miss = Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t) / (depth * px);
      if (miss < nearPx) { nearPx = miss; near = i; }
    }
    return near < 0 ? null : [skinPos[3 * near], skinPos[3 * near + 1], skinPos[3 * near + 2]];
  }
  return [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best];
}

// ─── input ─────────────────────────────────────────────────────────────────────────────────────────────────────
// (a finger on the body takes hold of it: drag slowly to work the skin, swipe to roll it, flick to throw it, hold
// still to catch it; a finger anywhere else turns the camera round it, two pinch to come closer; a mouse: scroll)
interface Ptr { x: number; y: number; grab: boolean; cam: boolean }
const pointers = new Map<number, Ptr>();
let pinch0 = 0, dist0 = cam.dist;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (preview) return;
  canvas.setPointerCapture(e.pointerId);
  if (menu.down(e.clientX, e.clientY, canvas.clientWidth, canvas.clientHeight)) { menuPtr = e.pointerId; return; }
  const mouseCam = e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey);
  const p = mouseCam ? null : pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 6 : 16);
  const q: Ptr = { x: e.clientX, y: e.clientY, grab: !!p, cam: mouseCam };
  pointers.set(e.pointerId, q);
  if (p) { grab(e.pointerId, p, e.clientX, e.clientY); return; }
  q.cam = true;
  const free = [...pointers.values()].filter((v) => !v.grab);
  if (free.length >= 2) { pinch0 = Math.hypot(free[0].x - free[1].x, free[0].y - free[1].y); dist0 = cam.dist; }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === menuPtr) { menu.move(e.clientX, e.clientY, canvas.clientWidth, canvas.clientHeight); return; }
  const q = pointers.get(e.pointerId);
  if (!q) return;
  const dx = e.clientX - q.x, dy = e.clientY - q.y;
  q.x = e.clientX; q.y = e.clientY;
  // (a finger that slipped off: takes hold again if it comes back over the body)
  if (q.grab && !hand.grips.has(e.pointerId)) { const p = pick(e.clientX, e.clientY); if (p) grab(e.pointerId, p, e.clientX, e.clientY); return; }
  const f = hand.grips.get(e.pointerId);
  if (f) {
    // (the finger moves over the level at the height it took hold, the same distance for a pixel every way: across
    //  the screen along the camera's right, up it along the ground away from the camera. A ray cast to that level
    //  would stretch moves up the screen, more the further up (the ground seen at a slant), and shrink moves down)
    const A = anchors.get(e.pointerId);
    if (A) {
      const { r, f: fw } = basis(), gl = Math.hypot(fw[0], fw[2]) || 1, g = [fw[0] / gl, 0, fw[2] / gl], rl = Math.hypot(r[0], r[2]) || 1;
      const mx = (e.clientX - A.sx) * A.px * DRAG.gain, my = -(e.clientY - A.sy) * A.px * DRAG.gain;
      const w = [A.p[0] + (r[0] / rl) * mx + g[0] * my, A.p[1], A.p[2] + (r[2] / rl) * mx + g[2] * my];
      const ws = cf.toSim(w);
      hand.move(e.pointerId, [ws[0], f.plane, ws[2]], performance.now(), e.clientX, e.clientY);
    }
    touched = clock;
    return;
  }
  const cams = [...pointers.values()].filter((v) => v.cam);
  if (cams.length >= 2) {
    const [a, b] = cams, dd = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) cam.dist = clamp((dist0 * pinch0) / dd, closest, 3);
    // (both fingers moving together: turn round it, by half each one's move)
    cam.az -= dx * 0.003; cam.el = clamp(cam.el + dy * 0.0025, 0.15, 1.45);
  } else if (q.cam) {
    cam.az -= dx * 0.006; cam.el = clamp(cam.el + dy * 0.005, 0.15, 1.45);
  }
});
const up = (e: PointerEvent) => {
  if (e.pointerId === menuPtr) { menuPtr = -1; menu.up(e.clientX, e.clientY, canvas.clientWidth, canvas.clientHeight); return; }
  const q = pointers.get(e.pointerId);
  pointers.delete(e.pointerId); anchors.delete(e.pointerId); hand.release(e.pointerId, clock, performance.now());
  if (q?.cam) pinch0 = 0;
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), closest, 3); }, { passive: false });

/** ?auto: on its own, toward the nearest food it can sense, else wandering */
let wander = Math.random() * 6.283;
function autoDir(c: number[], dt: number): [number, number] | null {
  // (a predator near: away from it, first)
  const pr = wild ? critters.predatorNear(c, 0.35 * sized) : null;
  if (pr) { const dx = c[0] - pr[0], dz = c[2] - pr[2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  // (hungry, it senses food further off; well fed and none near, it rests between wanderings)
  const v = wild ? critters.vigour : 1;
  let best: number[] | null = null, bd = (v < 0.5 ? 2.6 : v > 0.7 ? 1.6 : 2.2) * sized;  // (food is sparse: it smells it from well off)
  for (const sl of slots) if (sl.jelly && !sl.swallowed && edible(sl.jelly.size)) { const d = Math.hypot(sl.jelly.centre[0] - c[0], sl.jelly.centre[2] - c[2]); if (d < bd) { bd = d; best = sl.jelly.centre; } }
  if (best) { report.goal = `food ${(bd / sized).toFixed(2)}`; const dx = best[0] - c[0], dz = best[2] - c[2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  report.goal = `none (${slots.filter((sl) => sl.jelly && !sl.swallowed).length} held, ${slots.filter((sl) => sl.jelly && !sl.swallowed && edible(sl.jelly.size)).length} edible)`;
  if (v > 0.7 && clock % 14 > 8) return null;
  wander += (Math.random() - 0.5) * dt * 3;
  return [Math.cos(wander), Math.sin(wander)];
}
/** the nearest thing worth feeling for (food, a critter, a scrap), within a probe's reach: its way (x, z) */
function interest(c: number[]): [number, number] | null {
  let best: number[] | null = null, bd = 0.32 * sized;
  const consider = (p: number[]) => { const d = Math.hypot(p[0] - c[0], p[2] - c[2]); if (d < bd && d > 0.03 * sized) { bd = d; best = p; } };
  for (const sl of slots) if (sl.jelly && !sl.swallowed) consider(sl.jelly.centre);
  if (wild) for (const q of critters.list) if (!q.eaten && !q.latch) consider(q.seg[0]);
  if (!best) return null;
  const b = best as number[], l = Math.hypot(b[0] - c[0], b[2] - c[2]) || 1;
  return [(b[0] - c[0]) / l, (b[2] - c[2]) / l];
}
/** what the wild things did, said once in a while */
let lastSaid = -1e9;
function onCritter(e: CritterEvent) {
  const now = performance.now(), quiet = now - lastSaid < 2500;
  const line = e.kind === 'ate' ? (eatenCount++, e.what === 'prey' ? 'caught one and engulfed it' : `big enough now: it engulfed a ${e.what === 'predator' ? 'predator' : 'rival'}`) : e.kind === 'bitten' ? 'bitten!' : e.kind === 'stunned' ? 'rolled into it: stunned'
    : e.kind === 'shaken' ? (quiet ? '' : 'shook a phage off') : e.kind === 'latched' ? (quiet ? '' : 'phages on its skin: roll fast to shake them off')
    : e.kind === 'rivalAte' ? (e.near && !quiet ? 'a rival amoeba took the food' : '')
    : e.kind === 'hunted' ? (e.near && !quiet ? 'a predator caught a ciliate' : '') : e.kind === 'lysed' ? (e.near && !quiet ? 'phages burst a ciliate' : '')
    : e.kind === 'grew' ? `it grew: ${critters.size.toFixed(2)}× its first size` : e.kind === 'shrank' ? `starving, it lives on itself: shrunk to ${critters.size.toFixed(2)}×`
    : 'depleted: it crawls weakly now, and needs food';
  if (e.kind === 'ate') ui();
  if (line) { say(line); lastSaid = now; }
}
/** left alone this long (s, its time) and nearly still, it goes about its own business; ?still: never */
const IDLE = 2, auto = !qs.has('still');
/** the classical solver's inverted tetrahedra: for how long now, the longest, the most at once */
let invT = 0, invLong = 0, invMax = 0;

// ─── the food ──────────────────────────────────────────────────────────────────────────────────────────────────
// (each piece a jelly of its own, lying on the floor: dented where the creature presses, wobbling back; reached, it
// is swallowed: drawn inside, fixed in the creature's tetrahedra as an organ is, and it dissolves there. The world
// has food without end: a few slots of jelly are given to the pieces nearest the creature, and taken back from those
// it leaves behind)
const SLOTS = 8, FR = 0.017, SEE = 2.6;
/** the creature's body radius (m, in the world), and what it can take in: food from EAT[0] to EAT[1] of that across
 *  (smaller is beneath its notice, bigger it can only push about) */
const bodyR = () => 0.05 * sized, EAT = [0.15, 0.85];
const edible = (r: number) => r >= EAT[0] * bodyR() && r <= EAT[1] * bodyR();
const FN = blob(() => 0.5, 2).n, foodTris = repeat(blob(() => 0.5, 2).tris, FN, SLOTS);
const foodPos = new Float32Array(3 * FN * SLOTS), foodRest = new Float32Array(3 * FN * SLOTS);
interface Slot { food: Food | null; jelly: Jelly | null; swallowed: { at: number; e: Embedded; from: Float32Array } | null }
const slots: Slot[] = Array.from({ length: SLOTS }, () => ({ food: null, jelly: null, swallowed: null }));
const eatenIds = new Set<number>();
let eatenCount = saved?.eaten ?? 0;
let t0 = performance.now(), foodClock = 0;
/** the slots given to the uneaten pieces nearest (x, z): those far behind freed, the nearest new ones taken up */
function assignFood(x: number, z: number) {
  // (what it can eat first, nearest first: crumbs far too small, or pieces too big, only in the slots left over, so
  // a field of dust never crowds out its meals)
  const all = foodNear(world, x, z, SEE * sized, (id) => eatenIds.has(id), 0.06 * bodyR(), 2.5 * bodyR());
  const ok = all.filter((f) => edible(f.r)), want = ok.slice(0, SLOTS - 2).concat(all.filter((f) => !edible(f.r)).slice(0, 2));
  for (const f of ok.slice(SLOTS - 2)) if (want.length < SLOTS) want.push(f);
  const ids = new Set(want.map((f) => f.id));
  for (const s of slots) if (s.food && !s.swallowed && !ids.has(s.food.id)) { s.food = null; s.jelly = null; }
  const have = new Set(slots.filter((s) => s.food).map((s) => s.food!.id));
  for (const f of want) {
    if (have.has(f.id)) continue;
    const s = slots.find((q) => !q.food);
    if (!s) break;
    const r = seeded(f.id), size = f.r;
    s.food = f; s.swallowed = null;
    s.jelly = new Jelly(blob(r, 2, 7, 0.75), [f.x, floorHeight(world.waves, f.x, f.z) + size * 0.7, f.z], size);
    // (textured as if it were the usual size: a crumb's chloroplasts as many as a big one's)
    foodRest.set(Float32Array.from(s.jelly.rest, (v) => (v * FR) / size), 3 * FN * slots.indexOf(s));
  }
}
function feed(c: number[], now: number) {
  for (const s of slots) {
    if (!s.jelly || s.swallowed) continue;
    const j = s.jelly, f = j.centre;
    if (edible(j.size) && Math.hypot(c[0] - f[0], c[2] - f[2]) < bodyR() + j.size && Math.abs(c[1] - f[1]) < 0.1 * sized) {
      eatenIds.add(s.food!.id); eatenCount++; critters.fed(critters.worth(j.size, CRITTERS.food, FR));
      // (where it is now, and where it goes: a little off the middle of the creature, a little smaller)
      const from = new Float32Array(3 * FN); j.write(from);
      // (it stays on the side it came in by, between the nucleus and the skin)
      const dx = f[0] - c[0], dz = f[2] - c[2], l = Math.hypot(dx, dz) || 1;
      const off = [(dx / l) * 0.03 * sized, 0.006 * sized, (dz / l) * 0.03 * sized], to = new Float64Array(3 * FN);
      for (let i = 0; i < 3 * FN; i++) to[i] = c[i % 3] + off[i % 3] + (from[i] - f[i % 3]) * 0.6;
      s.swallowed = { at: now, e: embed(pos(), creature.mesh.tets, creature.mesh.nt, to, foodTris.subarray(0, foodTris.length / SLOTS)), from };
      say(eatenCount % 5 === 0 ? `${eatenCount} eaten, in ${((performance.now() - t0) / 1000).toFixed(0)} s` : '');
      ui();
    }
  }
}
const press = new Float64Array(3 * creature.mesh.surfPts.length);
let lastAssign = -1e9;
function foodTick(dt: number, now: number) {
  const x = pos(), c = centre(x), sp = creature.mesh.surfPts, tmp = new Float32Array(3 * FN);
  if (now - lastAssign > 250) { assignFood(c[0], c[2]); lastAssign = now; }
  let pressed = false;
  slots.forEach((s, q) => {
    const at = 3 * FN * q, sw = s.swallowed;
    if (!s.jelly) { foodPos.fill(-50, at, at + 3 * FN); return; }
    if (!sw) {
      const j = s.jelly, near = Math.hypot(c[0] - j.centre[0], c[1] - j.centre[1], c[2] - j.centre[2]) < 0.1 * sized + 2 * j.size;
      if (near && !pressed) { sp.forEach((i, k) => { press[3 * k] = x[3 * i]; press[3 * k + 1] = x[3 * i + 1]; press[3 * k + 2] = x[3 * i + 2]; }); pressed = true; }
      for (let st = 0, m = Math.ceil(dt * 240); st < m; st++) j.step(dt / m, now / 1000 + q, near ? press : null, 0.012 * sized);
      j.write(foodPos, FN * q);
      return;
    }
    const k = (now - sw.at) / 1000;
    // (gone: the slot free for the next piece)
    if (k > 24.5) { s.food = null; s.jelly = null; s.swallowed = null; foodPos.fill(-50, at, at + 3 * FN); return; }
    follow(sw.e, x, creature.mesh.tets, tmp);
    // (drawn in over half a second, whole for four, then dissolving over twenty)
    const inn = Math.min(1, k / 0.5), ease = inn * inn * (3 - 2 * inn), keep = clamp(1 - (k - 4) / 20, 0, 1);
    let mx = 0, my = 0, mz = 0;
    for (let i = 0; i < FN; i++) { mx += tmp[3 * i] / FN; my += tmp[3 * i + 1] / FN; mz += tmp[3 * i + 2] / FN; }
    for (let i = 0; i < FN; i++) for (let d = 0; d < 3; d++) {
      const m = d === 0 ? mx : d === 1 ? my : mz, inside = m + (tmp[3 * i + d] - m) * keep;
      foodPos[at + 3 * i + d] = sw.from[3 * i + d] + (inside - sw.from[3 * i + d]) * ease;
    }
  });
}
function resetFood() {
  for (const s of slots) { s.food = null; s.jelly = null; s.swallowed = null; }
  eatenIds.clear(); eatenCount = 0; lastAssign = -1e9;
}

// ─── drawing ───────────────────────────────────────────────────────────────────────────────────────────────────
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })!;
foodTick(0, 0);
updateSkin();
// (the look: volumetric darkfield)
let dark: Darkfield | null = null;
try { dark = new Darkfield(gl, { world, creature, seed, size: () => view, pos, skinPos, foodPos, foodRest, foodTris, critters: wild ? critters : undefined }, preview ? 0.6 : 1); }
catch (e) { fault('darkfield: this device could not draw it', e); }
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fault('WebGL context lost', 'the drawing went (the GPU reset?): reload'); });

function draw(now: number) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  if (!dark) return;
  updateSkin();
  const b = basis();
  dark.draw({ vp: viewProj(b.e, cam.at, w / h), eye: b.e, fwd: b.f, at: cam.at, w, h, now, fovY: 2*Math.atan(lensTangent()) });
  if (menu.screen === 'title' || menu.screen === 'paused') { menu.tick(Math.min(0.05, (now - menuLast) / 1000), now, w, h, dpr); dark.overlay(menu.overlay(), now); }
  menuLast = now;
}

// ─── the loop ──────────────────────────────────────────────────────────────────────────────────────────────────
let steps = 1, last = performance.now(), simT = 0, realT = 0, frames = 0, fps = 0, simSpeed = 0;
/** a frame: whatever throws in it is caught and shown, and the next frame comes anyway (an uncaught throw here used
 * to stop the loop, and the page went still or black) */
function frame(now: number) {
  try { step(now); } catch (e) { fault('frame', e); }
  requestAnimationFrame(frame);
}
function step(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; realT += dt;
  if (preview) previewHand(now);
  // (left alone and settled, it crawls of its own accord: toward food it can sense, else wandering)
  {
    const x = pos(), cc = centre(x), dts = clock - lastClock;
    lastClock = clock;
    if (menu.screen !== 'play') { touched = -1e9; critters.harmless = true; cam.az += dt * 0.05; } else critters.harmless = false;
    if (hand.holding) touched = clock;
    const sp = dts > 0 && lastCen ? Math.hypot(cc[0] - lastCen[0], cc[2] - lastCen[2]) / dts / sized : 0;
    lastCen = cc;
    // (settled: its speed, smoothed over half a second, low; a resting body's jitter doesn't count)
    spS += (sp - spS) * Math.min(1, dts * 2);
    calm = spS < 0.04 ? calm + dts : 0;
    // (its own agency comes back as the motion it was given dies away: settled a little, a moment after the hand)
    const own = auto && !hand.holding && clock - touched > IDLE && (crawl.state === 'crawling' || (flowOn && ooze.dir !== null) || calm > 1.2 || clock - touched > 5);  // (and never left waiting long on a body that won't quite settle)
    if (wild) critters.tick(dts, x, crawl.state === 'crawling', onCritter);
    crawl.power = wild ? critters.power : 1;
    crawl.drive = own ? autoDir(cc, dts) : null;
    report.hand = { grips: hand.grips.size, regrips: hand.regrips, slips: hand.slips, holding: hand.holding, g: [...hand.grips.values()].map((g) => ({ moved: g.moved, pressing: !!g.pressing, age: +(clock - g.born).toFixed(2), pts: g.pts.length })) };
    report.own = own; report.calm = +calm.toFixed(2); report.sp = +spS.toFixed(3);
    // (at rest and left alone it feels about: toward the nearest thing of interest within reach, else anywhere)
    crawl.probe = auto && !hand.holding && clock - touched > IDLE && !crawl.drive && sized >= GROWN.probes;
    crawl.interest = crawl.probe ? interest(cc) : null;
    if (classic.inverted > 0 && !gpu) { invT += dts; invMax = Math.max(invMax, classic.inverted); invLong = Math.max(invLong, invT); } else invT = 0;
    if (flowOn) { const d = crawl.drive, l = d ? Math.hypot(d[0], d[1]) : 0; ooze.dir = d && l > 1e-9 ? [d[0] / l, d[1] / l] : null; crawl.probe = false; report.ooze = ooze.dir ? ooze.glue.size : 'still'; }
    else if (crawl.step(dts, simPos(), simWorld)) { classic.B.set(crawl.B); classic.adjR.set(crawl.adjR); for (const g of Object.values(gpus)) g.setShape(crawl.B, crawl.adjR); }
    setHold();
  }
  if (gpu) {
    // (only once the GPU has finished the last batch, and as many steps as fit in about 10 ms of its time: one,
    // till it's been timed)
    if (!gpu.inFlight) {
      // (enough steps to keep its time with ours, two a frame at sixty, if the GPU can do them in 14 ms)
      const want = Math.max(1, Math.round(Math.max(dt, 1 / 60) / PHYS.dt));
      steps = gpu.stepMs > 0 ? clamp(Math.min(want, Math.floor(14 / gpu.stepMs)), 1, 4) : 1;
      if (flowOn) {
        // (the liquid body on a network: its skin's pull is the GPU's each step; its rest shapes flow and the ooze
        // reshapes them there too, once a frame after the steps; the ooze's grip on the ground, a few points, and the
        // liquid's pressure (one number) are the CPU's, from the positions last read back)
        const sdt = steps * PHYS.dt, t0 = performance.now();
        flowHold.k.set(hold.k); flowHold.kt.set(hold.kt);
        const pull = hand.pullDirection();
        ooze.step(sdt, gpu.x, classic.B, classic.adjR, classic.adjStart, flowHold.k, flowHold.kt, pull ? networkGripGap : gapAt, false, pull);
        const L = ooze.last;
        gpu.shapeStep = { a: Math.min(1, sdt / FLOW.tau), ooze: ooze.dir && !pull ? { del: L.rate * sdt, reaching: L.reaching, centre: L.centre, d: ooze.dir, R: ooze.R } : null };
        gpu.press = flow.pressure(gpu.x);
        gpu.setHold(flowHold.k, flowHold.kt);
        report.flowMs = +(performance.now() - t0).toFixed(2);
      }
      gpu.run(steps, iterations);
      simT += steps * PHYS.dt; clock += steps * PHYS.dt;
    }
    const c = centre(gpu.x), O = gpu.origin;  // (in the frame)
    if (Math.hypot(c[0] - O[0], c[1] - O[1], c[2] - O[2]) > 0.25) { gpu.recentre([c[0], c[1], c[2]]); setHold(); }
  } else {
    const t1 = performance.now();
    const good = Float64Array.from(classic.x);
    const pull = hand.pullDirection();
    for (let s = 0; s < 2; s++) {
      if (flowOn) {
        // (the liquid body: each step, the skin's pull and the oozing grip on top of the hand's and the critters')
        flowHold.k.set(hold.k); flowHold.kt.set(hold.kt);
        flow.skin(classic.x, flowHold.k, flowHold.kt, 1, classic.v, CLASSIC.dt);
        ooze.step(CLASSIC.dt, classic.x, classic.B, classic.adjR, classic.adjStart, flowHold.k, flowHold.kt, gapAt, true, pull);
        classic.hold = flowHold;
      }
      classic.step(CLASSIC.dt, CLASSIC.iterations);
      if (flowOn) { flow.flow(classic.x, classic.B, classic.adjR, classic.adjStart, CLASSIC.dt); classic.hold = hold; }
    }
    if (!classic.x.every(Number.isFinite)) { recoveries++; report.recoveries = recoveries; fault(`classical NaN (recovered, ${recoveries})`, { residual: classic.residual }); classic.x.set(good); classic.v.fill(0); }
    simT += 2 * CLASSIC.dt; clock += 2 * CLASSIC.dt;
    report.classicMs = performance.now() - t1;
  }
  if (flowOn) {
    {
      // (its shape, for the page's report: width, height, and its lowest point above the floor under its middle)
      const x = simPos(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], x[3 * i + q]); hi[q] = Math.max(hi[q], x[3 * i + q]); }
      const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
      report.shape = { W: +((hi[0] - lo[0] + hi[2] - lo[2]) / 2).toFixed(4), H: +(hi[1] - lo[1]).toFixed(4), gap: +gapAt(cx, lo[1], cz).toFixed(4), inv: gpu ? -1 : classic.inverted };
    }
  }
  const c = centre(pos());
  report.at = c; report.S = cf.S; report.simAt = centre(simPos());
  // (the grains it can meet: those near it, gathered again as it goes)
  // (and loose pieces too big for it to push, met as grains: gathered with them, and every half second)
  const fresh = world.near(c[0], c[2], false, REACH * sized, MIN_GRAIN * sized);
  if (fresh) baseGrains = world.grains;
  if (fresh || clock - heavyAt > 0.5) {
    heavyAt = clock;
    const heavy = wild ? critters.obstacles(c[0], c[2], REACH * sized) : [];
    if (fresh || heavy.length || heavyN) {
      heavyN = heavy.length;
      const all = new Float32Array(baseGrains.length + heavy.length); all.set(baseGrains); all.set(heavy, baseGrains.length);
      world.grains = all; cf.grains(); for (const g of Object.values(gpus)) g.setGrains(simWorld.grains);
    }
  }
  for (let k = 0; k < 3; k++) cam.at[k] += (c[k] - cam.at[k]) * Math.min(1, dt * 4);
  // growth: the solvers and the hand follow its size; the view eases after it; saved every few seconds
  if (wild && Math.abs(critters.size / sized - 1) > 0.002) applySize(critters.size);
  view += (sized - view) * Math.min(1, dt * 0.8);
  // (the hand works in the frame: a finger's move on the screen is the same move of the creature at every size)
  hand.zoom = (cam.dist * view) / (0.92 * sized);
  if (wild && menu.screen === 'play' && performance.now() - savedAt > 4000) { savedAt = performance.now(); keep(); }
  // (feeding and digestion on the creature's time, like everything living)
  feed(c, clock * 1000);
  foodTick(clock - foodClock, clock * 1000); foodClock = clock;
  try { draw(now); } catch (e) { fault('draw', e); }
  const err = gl.getError(); if (err && !report.glError) { report.glError = err; fault('WebGL', `error 0x${err.toString(16)}`); }
  readout();
}

function readout() {
  const el = $('readout');
  if (!el || preview) return;
  // (frames a second, and how fast the creature's time runs against ours, over the last second)
  frames++;
  if (realT >= 1) { fps = frames / realT; simSpeed = simT / realT; report.fps = fps; report.speed = simSpeed; simT = realT = 0; frames = 0; }
  const head = `${fps.toFixed(0)} fps · sim ×${simSpeed.toFixed(2)} · ${crawl.state === 'still' ? (crawl.probe ? crawl.probeState : 'still') : crawl.state}${crawl.state !== 'still' ? ` (glue ${crawl.glue.size}, explored ${crawl.explores})` : ''} · `;
  report.probe = crawl.probeState; report.probes = crawl.probes; report.holds = crawl.holds;
  const c0 = cam.at;
  { const kinds: Record<string, number> = {}; for (const q of critters.list) kinds[q.kind] = (kinds[q.kind] ?? 0) + 1; report.kinds = kinds; let pd = 9; for (const q of critters.list) if (q.kind === 'phage') pd = Math.min(pd, Math.hypot(q.seg[0][0] - c0[0], q.seg[0][2] - c0[2])); report.phageNear = +pd.toFixed(3);  const nr: Record<string, number> = {}; for (const q of critters.list) { const d = Math.hypot(q.seg[0][0] - c0[0], q.seg[0][2] - c0[2]) / sized; if (!(q.kind in nr) || d < nr[q.kind]) nr[q.kind] = +d.toFixed(2); } report.nearest = nr; }
  report.vel = +(crawl.speed / 0.05).toFixed(2); report.size = +sized.toFixed(3); report.crawl = crawl.state; report.vigour = +critters.vigour.toFixed(3); report.critters = critters.list.length; report.latched = critters.latched; report.carried = critters.carried; report.matter = critters.matter.length;
  report.inverted = { now: classic.inverted, longest: +invLong.toFixed(2), most: invMax }; report.slips = hand.slips;
  { const f = $('food'); if (f) f.textContent = `${eatenCount} eaten${wild ? ` · ${critters.mood}${critters.latched ? ` · ${critters.latched} phages` : ''}${critters.carried ? ` · carrying ${critters.carried}` : ''} · size ${sized.toFixed(2)}×` : ''}`; }
  if (gpu) {
    el.textContent = head + `${NAME[mode]} · WebGPU · ${n} points${gpu.tiny ? ` (${gpu.clusters} clusters)` : ''} · ${steps}×${iterations} it/frame · GPU ${gpu.stepMs.toFixed(1)} ms/step · residual ${fmt(gpu.residualStart)} → ${fmt(gpu.residual)} N · step e^${gpu.logScale[0].toFixed(1)}${recoveries ? ` · diverged, recovered ×${recoveries}` : ''}`;
    report.residual = [gpu.residualStart, gpu.residual]; report.logScale = gpu.logScale; report.steps = steps;
  } else {
    el.textContent = head + `classical (vertex block descent) · ${n} points · ${CLASSIC.iterations} it · residual ${fmt(classic.residual)} N · inverted ${classic.inverted} (longest ${invLong.toFixed(2)} s, most ${invMax})${recoveries ? ` · recovered ×${recoveries}` : ''}`;
    report.residual = [classic.residual];
  }
}
const fmt = (v: number) => (v === 0 ? '0' : v < 0.01 ? v.toExponential(1) : v.toFixed(3));

const itSel = $('iterations') as HTMLSelectElement | null;
function ui() {
  const got = eatenCount, f = $('food');
  if (f) f.textContent = `${got} eaten`;
  const b = $('solver') as HTMLButtonElement | null;
  if (b) { b.textContent = NAME[mode]; b.disabled = !gpus.tiny && !gpus.nedo; }
  if (itSel) { itSel.value = String(iterations); itSel.disabled = mode === 'classic'; }
  report.mode = mode; report.eaten = got;
}
$('solver')?.addEventListener('click', () => switchTo(mode === 'tiny' ? 'nedo' : mode === 'nedo' ? 'classic' : 'tiny'));
itSel?.addEventListener('change', () => { iterations = Number(itSel.value); if (mode !== 'classic') its[mode] = iterations; });

/** the card's own hand: now and then it takes hold and draws the creature on a little */
function previewHand(now: number) {
  // (a swipe across its top, every few seconds)
  const phase = (now / 1000) % 4;
  if (phase < 0.3 && !hand.grips.has(-1) && !hand.grips.has(-999)) {
    const x = pos(), c = centre(x);
    let top = 0; for (const i of creature.mesh.surfPts) if (x[3 * i + 1] > x[3 * top + 1]) top = i;
    previewT = clock; previewAt = [c[0], x[3 * top + 1], c[2]];
    grab(-1, [...previewAt] as [number, number, number]);
  }
  if (hand.grips.has(-1)) {
    const t = clock - previewT, dir = Math.floor(now / 4000) % 2 ? 1 : -1;
    hand.move(-1, cf.toSim([previewAt[0] + dir * t * 0.5 * sized, previewAt[1], previewAt[2]]), now);
    if (t > 0.3) hand.release(-1, clock, now);
  }
  cam.az += 0.0015;
}
let previewT = 0, previewAt = [0, 0, 0];

// ─── small vector helpers ──────────────────────────────────────────────────────────────────────────────────────
function centre(x: ArrayLike<number>): number[] { let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += x[3 * i]; b += x[3 * i + 1]; c += x[3 * i + 2]; } return [a / n, b / n, c / n]; }
function sub(a: number[], b: number[]) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add(a: number[], b: number[]) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale(a: number[], s: number) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot(a: number[], b: number[]) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a: number[], b: number[]) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a: number[]) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
function viewProj(e: number[], at: number[], aspect: number): Float32Array {
  const f = norm(sub(at, e)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const vm = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1];
  const t = 1 / lensTangent(), near = 0.01 * Math.min(1, view), far = 20 * Math.max(0.2, Math.min(1, view));
  const proj = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += proj[k * 4 + j] * vm[i * 4 + k]; o[i * 4 + j] = s; }
  return o;
}

// ─── the title and the menu ────────────────────────────────────────────────────────────────────────────────────
// (it opens on the title: the creature going about its business under its name; resume, a new game, settings.
// ⋯ or Escape pauses to the same buttons over the game. ?play: straight in.)
const menu = new Menu();
let menuPtr = -1, menuLast = performance.now(), confirmNew = 0;
const body = document.body;
function screen(to: 'title' | 'paused' | 'settings' | 'tune' | 'play') {
  const items: Item[] = [];
  if (to === 'title') { if (saved) items.push({ id: 'resume', label: 'resume' }); items.push({ id: 'new', label: 'new game' }, { id: 'settings', label: 'settings' }); }
  if (to === 'paused') items.push({ id: 'resume', label: 'resume' }, { id: 'new', label: 'new game' }, { id: 'settings', label: 'settings' });
  if (to !== 'settings' && to !== 'tune' && menu.screen !== 'settings') back = to === 'play' ? back : to;
  menu.show(to === 'tune' ? 'settings' : to, items);
  for (const k of ['title', 'paused', 'settings', 'tune', 'play']) body.classList.toggle(`on-${k}`, k === to);
  if (to !== 'play') { hand.clear(); setHold(); for (const id of [...pointers.keys()]) pointers.delete(id); crawl.interrupt(); }
  confirmNew = 0;
}
/** where settings goes back to */
let back: 'title' | 'paused' = 'title';
function newGame() {
  hand.clear(); crawl.interrupt(); critters.reset(); critters.grown(CRITTERS.gMin); critters.vigour = 1; eatenCount = 0;
  place(); view = sized; cam.at = cf.toTrue(centre(simPos())); resetFood(); setHold(); t0 = performance.now(); say(''); saved = { g: CRITTERS.gMin, vigour: 1, eaten: 0 }; keep(); ui();
}
menu.onPick = (id) => {
  if (id === 'resume') { screen('play'); saved = saved ?? { g: critters.g, vigour: critters.vigour, eaten: eatenCount }; return; }
  if (id === 'new') {
    const progress = saved && (saved.g > CRITTERS.gMin + 0.01 || saved.eaten > 0 || eatenCount > 0);
    if (progress && performance.now() - confirmNew > 3000) { confirmNew = performance.now(); menu.relabel('new', 'tap again: start over'); setTimeout(() => { if (performance.now() - confirmNew >= 2900) menu.relabel('new', 'new game'); }, 3000); return; }
    newGame(); screen('play'); return;
  }
  if (id === 'settings') screen('settings');
};
$('more')?.addEventListener('click', () => { if (menu.screen === 'play') { keep(); screen('paused'); } });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (menu.screen === 'play') { keep(); screen('paused'); } else if (menu.screen === 'paused') screen('play'); else if (menu.screen === 'settings') screen(back); });
$('s-back')?.addEventListener('click', () => (body.classList.contains('on-tune') ? screen('settings') : screen(back)));
$('s-tune')?.addEventListener('click', () => screen('tune'));
// (tuning: try it in play, the dials a tap away)
document.addEventListener('click', (e) => { if ((e.target as HTMLElement | null)?.id === 'tune-try') { body.classList.add('tuning'); if (!saved) newGame(); screen('play'); } });
$('dials')?.addEventListener('click', () => screen('tune'));
$('s-hint')?.addEventListener('click', () => { try { localStorage.removeItem('mote.hinted'); } catch { /* */ } const h = $('hint'); if (h) { h.style.display = ''; h.classList.remove('gone'); } });
addEventListener('pagehide', () => { if (menu.screen === 'play') keep(); });
{
  const root = $('tune');
  let rho = MATTER.rho;
  if (root) buildTunePanel(root, (g) => {
    if (g === 'MATTER') { if (MATTER.rho !== rho && MATTER.rho > 0) { classic.density(MATTER.rho, rho); rho = MATTER.rho; } classic.material(MATTER); }
    if (g === 'PHYS') { classic.gravity = -PHYS.gravity; classic.drag = PHYS.drag; }
  });
  if (tuned) report.tuned = tuned;
}
screen(preview || !dark || qs.has('play') ? 'play' : 'title');

ui();
startGpu().then((why) => { if (why) say(why); ui(); report.ready = true; }).catch((e) => { say(`WebGPU failed (${String(e).slice(0, 80)}): the classical solver`); ui(); report.ready = true; });
requestAnimationFrame(frame);
