/**
 * Life in the meadow: honeybees and bumblebees working the flowers, hoverflies hanging in the air and darting, a
 * butterfly or two, and seeds drifting over on the wind.
 *
 * The insects are a small simulation, here on the CPU; they are drawn by the GPU (shaders.ts: LIFE), one instance
 * each. An insect on a flower is given the flower's plant, and the vertex shader moves it with the same sway and touch
 * as the head it sits on, tilted as the head is, so it rides the flower exactly; arriving and leaving, it takes up that
 * sway, and gives it up, little by little.
 *
 * - They go to the flowers they like (a bumblebee to the purple stars, a hoverfly to open daisies, a butterfly to the
 *   big heads), and not to a head still opening or past its best (shaders.ts: headState), one hidden under another, or
 *   one lately emptied (by itself or any other): so they work their way across a patch.
 * - A flower feels them: it dips as one lands, by the insect's weight, and springs back when it goes (`loads`).
 * - How many: as many as the flowers in view will feed, so a bed of wildflowers hums and a grassland has a bee or
 *   none. Newcomers fly in from beyond the edge; when there are too many, some fly off.
 * - A bee slows before a flower and hangs there a moment, facing it, then comes in to land, or thinks better of it. It
 *   stands with its head over the disc, probing, and steps round it from place to place. It lifts off backwards,
 *   turns, and flies to another near by. A hoverfly hangs still in the air, turns on the spot, darts. A butterfly
 *   flaps and glides on an erratic path; settled, its head to the disc, it feeds, now and then turning a little, its
 *   wings closing, half opening, or spread to the sun.
 * - A finger brushing near puts them up: they scatter away from it, and come back to the flowers after.
 * - They take the day as it comes (day.ts). A butterfly is only as warm as the sun makes it: under a cloud's shadow it
 *   makes for the nearest flower and sits there, its wings shut over its back, until the sun is back; then it spreads
 *   them to it a while before it is off again (if the cloud is long in passing, it flits a little way in the end). In a
 *   gust those on flowers cling on, and those in the air are carried aside and head up into it. Toward evening they
 *   thin out, kind by kind; a butterfly, and the odd bumblebee, goes to sleep on a flower that stays open.
 * - A flower has only so much nectar: a visit takes some, and it fills again over a couple of minutes, whether or not
 *   it is in view. A bee looking one over is seldom taken in by an empty one, and nobody stays long on it.
 * - Seeds ride the wind (the same field that bends the plants), rising and sinking a little; a finger's passing
 *   stirs them.
 */
import { seeded, type Rand } from '../kit/rng';
import { HEAD, type Meadow } from './meadow';
import { abed, about, lateOf, shutOf, warmth } from './day';
import { frontsAt, hash11, smooth, vnoise } from './weather';

/** floats per instance: (x, y, z, heading), (kind, wings, on a flower 0 … 1, size), (which way its back faces: x, y;
 *  its legs' place in their stride; its seed), (its flower's plant: x, y, phase, stiffness), (how much it is feeding
 *  0 … 1, 0, 0, 0) */
export const LIFE = 20;
/** the most flowers bent by an insect's weight at once (shaders.ts uLoad) */
export const LOADS = 12;
export const BEE = 0, BUMBLE = 1, HOVER = 2, WHITE = 3, BLUE = 4, COPPER = 5, SEED = 6;
export const LIFE_NAMES = ['bee', 'bumblebee', 'hoverfly', 'white', 'blue', 'copper', 'seed'];

type V3 = [number, number, number];
export interface PerchSurface { x:number; y:number; z:number; size:number; n:V3; sp:number; seed:number; rotation:number }
interface Head extends PerchSurface { open: number; pl: [number, number, number, number]; like: number[]; /** when it was last visited; what nectar it had then (0 … 1), and when that was */ fed: number; nectar: number; at: number; /** how early or late it shuts */ late: number }
interface Bug {
  /** which one (for following it) */
  id: number;
  kind: number; p: V3; v: V3; heading: number; size: number; seed: number;
  state: 'fly' | 'perch' | 'hover' | 'leave' | 'flee';
  target: Head | null; perch: Head | null; attach: number; timer: number;
  /** where on the disc it sits (angle, radius), its wings (butterfly: how far raised; others: 1 flying) */
  ca: number; cr: number; wing: number; phase: number; glide: number; goal: V3;
  /** the flower it has just left, and how much it still goes with its sway (1 … 0, leaving) */
  left: Head | null; leaveK: number;
  /** how it leans (its back's direction, x and y); how far along its legs are in their stride */
  tilt: [number, number]; gait: number;
  /** on a flower: stepping round to (caTo), or feeding, until; how much it feeds; where its wings are going */
  caTo: number; act: number; feed: number; wingTo: number; wingT: number;
  /** in the air: since it took off (s), whether it has looked this flower over, and for how much longer it will */
  up: number; looked: boolean; look: number; lookT: number;
  /** how much sun it has felt lately (0 … 1); how long it has sat out a cloud or a gust (s); for how much longer it
   *  basks; whether, in the air, it has turned for the nearest flower */
  sun: number; wait: number; bask: number; refuge: boolean;
}

// (the GPU's hash, for a head's age: shaders.ts hash11 and headState, in single precision)
const f32 = Math.fround;
/** whether a head is open and in its prime (1), still opening or past its best (little) */
/** how far open a head is (shaders.ts headState x: a few still opening) */
const opening = (seed: number) => { const s = hash11(f32(f32(seed * 53.1) + 1.7)); return s < .13 ? .45 + s * 3 : 1; };
// (the disc's dome, as a near head's own petals draw it (shaders.ts discZ, cupOf, speciesOf), in head radii, rr head
// radii out from its middle: an insect on it sits on top of it)
const DISC_D = [.19, .2, .3, .2, .22, .13, .34], DOME = [.35, .3, .4, .2, .2, .2, .75], CUP = [.18, .25, .05, .15, .15, .15, -.08];
const discTop = (sp: number, open: number, rr: number) => {
  const D = DISC_D[sp] ?? .2, q = Math.min(1, rr / D), cup = (CUP[sp] ?? .15) + (1 - open) * .9;
  return cup * rr * rr + .05 + (DOME[sp] ?? .2) * D * Math.pow(1 - q * q, sp === 6 ? .7 : 1) + (q >= 1 ? .03 : 0);
};
const prime = (seed: number) => { const s = hash11(f32(f32(seed * 53.1) + 1.7)); return s < .13 ? .15 : s > .85 ? .25 : 1; };
// (the GPU's wind, for the seeds: shaders.ts windAt)
export function windAt(x: number, y: number, time: number, dir: [number, number], wind: number, gust: [number, number, number] = [0, 0, 0]): [number, number] {
  const F = frontsAt(x, y, time, dir, wind, gust)[0] * 1.5;
  const qx = x * 1.3 - dir[0] * time * .5, qy = y * 1.3 - dir[1] * time * .5;
  const g = smooth(.05, 1.1, vnoise(qx, qy) * .6 + vnoise(qx * 2.7 + 7.3, qy * 2.7 + 7.3) * .4);
  const c = (vnoise(qx * 1.1 + 19, qy * 1.1 + 19) - .5) * .8, k = (.2 + 1.25 * g) * wind;
  return [(dir[0] - dir[1] * c) * k + dir[0] * F, (dir[1] + dir[0] * c) * k + dir[1] * F];
}

/** each kind: its size (half its length, metres), its speed (m/s), how high above the disc it sits, and how much it
 *  likes each flower (cosmos, scarlet, golden, forget-me-not, floret, purple, chamomile) */
const KINDS: Record<number, { size: number; speed: number; lift: number; like: number[] }> = {
  [BEE]: { size: .0075, speed: .42, lift: .006, like: [1, .7, 1, .35, .45, 1, .8] },
  [BUMBLE]: { size: .0095, speed: .36, lift: .009, like: [.9, .6, .8, .15, .1, 1.4, .5] },
  [HOVER]: { size: .0065, speed: .55, lift: .005, like: [.6, .3, 1, .2, .8, .3, 1.1] },
  [WHITE]: { size: .019, speed: .38, lift: .005, like: [1.2, .8, .8, 0, 0, 1, .3] },
  [BLUE]: { size: .016, speed: .34, lift: .004, like: [.6, .6, .9, 0, 0, 1.3, .5] },
  [COPPER]: { size: .015, speed: .36, lift: .004, like: [.8, .7, 1.3, 0, 0, .8, .6] },
  [SEED]: { size: .0075, speed: 0, lift: 0, like: [] },
};
const butterfly = (k: number) => k >= WHITE && k <= COPPER;
/** the nectar each takes in a second (of a full flower), feeding */
const SIP = [.26, .4, .07, .1, .1, .1];
/** a butterfly's wings: shut over its back; spread to the sun (white, blue, copper: a white only half) */
const SHUT = 1.4, BASK = [.5, .16, .1];
/** how far each bends a flower half a metre tall (metres; a shorter one less) */
const WEIGHT = [.011, .024, .004, .009, .007, .007];
/** how big each kind is (half its length, metres) */
export const lifeSize = (k: number) => KINDS[k].size;
export const perchLift = (k: number) => KINDS[k].lift;

export interface LifeFrame {
  time: number; dt: number;
  /** the ground in view [x0, y0, x1, y1], the camera's height */
  rect: [number, number, number, number]; camH: number;
  /** a finger brushing now (x, y, reach, how hard; 0: none) */
  finger: [number, number, number, number];
  wind: number; windDir: [number, number];
  /** a gust sent (weather.ts frontsAt) */
  gust?: [number, number, number];
  /** how far the plants are leant by touch at a point (brush.ts) */
  lean: (x: number, y: number) => [number, number];
  /** the hour (light.ts), how much of the sky is covered, and how much sun reaches a point (weather.ts) */
  hour?: number; cover?: number; sun?: (x: number, y: number) => number;
}

export function createLife(seed: number) {
  const r: Rand = seeded(seed * 7919 + 17);
  const tiles = new Map<string, Head[]>();
  /** the flowers of tiles let go, for what nectar they were left with */
  const past = new Map<string, Head[]>();
  let hour = 14, cover = 0, sunlit = (_x: number, _y: number) => 1;
  /** (a chamomile with its rays hanging has its disc as open as ever) */
  const shut = (h: Head) => h.sp === 6 ? 0 : shutOf(h.sp, h.late, hour, cover);
  /** how well there is room on it: a butterfly's wings want more than a bee does */
  const open = (h: Head, k = 0) => k >= WHITE ? 1 - smooth(.12, .36, shut(h)) : 1 - smooth(.3, .62, shut(h));
  /** the nectar in a flower now: it fills again in a couple of minutes */
  const sweet = (h: Head) => Math.min(1, h.nectar + (since - h.at) / 130);
  const sip = (h: Head, much: number) => { h.nectar = Math.max(0, sweet(h) - much); h.at = since; };
  /** whether it is asleep, once on a flower: a butterfly, now and then a bumblebee, and the one followed */
  const sleeps = (b: Bug) => b.kind !== SEED && abed(b.kind, b.seed, hour) && (butterfly(b.kind) || b.id === held || (b.kind === BUMBLE && b.seed < .35));
  const bugs: Bug[] = [];
  /** the one being followed (the camera with it): it isn't sent off when there are too many, and leaving it flies on
   *  across the meadow until it finds a flower */
  let held = -1, nextId = 0, lastRect: number[] = [0, 0, 0, 0];
  let since = 0, spawnWait = 0, lastFinger: [number, number] | null = null, wantedAt = -1, want: ReturnType<typeof wanted> | null = null;
  const out = new Float32Array(64 * LIFE);
  const perches: (PerchSurface | null)[] = [];
  /** the plants bent by an insect's weight, or still swinging after one has left: which way, how far, how fast */
  const loads: { x: number; y: number; stiff: number; dx: number; dy: number; o: number; v: number; want: number }[] = [];
  const loadOut = new Float32Array(LOADS * 4); let nLoads = 0;

  const headsOf = (m: Meadow): Head[] => {
    const hs: Head[] = [];
    for (let i = 0; i < m.nHeads; i++) {
      const h = m.heads.subarray(i * HEAD, (i + 1) * HEAD), sp = h[11], open = prime(h[15]);
      if (h[3] < .0025) continue;   // (the smallest florets: only for what they hide)
      hs.push({ x: h[0], y: h[1], z: h[2], size: h[3], n: [h[4], h[5], h[6]], sp, seed:h[15], rotation:h[7], open: opening(h[15]), pl: [h[16], h[17], h[18], h[19]], fed: -99, nectar: .05 + .95 * hash11(f32(h[15] * 91.7)), at: 0, late: lateOf(h[15]), like: [BEE, BUMBLE, HOVER, WHITE, BLUE, COPPER].map((k) => h[3] < .004 ? 0 : KINDS[k].like[sp] * open) });
    }
    return hs;
  };
  /** the heads seen within `rect` (the ground's, at z = 0): looking straight down, higher up less of it is seen */
  let camH = 1.6;
  const headsIn = (rect: number[]) => {
    const o: Head[] = [], cx = (rect[0] + rect[2]) / 2, cy = (rect[1] + rect[3]) / 2, hx = (rect[2] - rect[0]) / 2, hy = (rect[3] - rect[1]) / 2;
    for (const hs of tiles.values()) for (const h of hs) { const k = (camH - h.z) / camH; if (Math.abs(h.x - cx) < hx * k && Math.abs(h.y - cy) < hy * k) o.push(h); }
    return o;
  };
  /** whether a head lies under another, higher one (seen from above), so whatever sat on it would be hidden */
  const under = (h: Head, room: number) => {
    for (const hs of tiles.values()) for (const o of hs) if (o !== h && o.z > h.z + .004) { const d = o.size * 1.12 + room, dx = o.x - h.x, dy = o.y - h.y; if (dx * dx + dy * dy < d * d) return true; }
    return false;
  };
  /** a flower for this kind to go to: liked, near, in view (not the one it is on), not lately emptied, not hidden */
  const pick = (b: Bug, rect: number[], near: number, avoid?: [number, number]): Head | null => {
    const ki = Math.min(b.kind, COPPER);
    let best: Head | null = null, bw = 0;
    const hs = headsIn(rect);
    for (const h of hs) {
      if (h === b.perch || h === b.left) continue;
      const d = Math.hypot(h.x - b.p[0], h.y - b.p[1]);
      let w = h.like[ki] * Math.exp(-d / near) * (b.refuge ? 1 : butterfly(b.kind) ? smooth(0, .22, d) + .1 : smooth(0, .05, d) + .2) * Math.sqrt(h.size / .02) * (.4 + r());
      if (avoid && Math.hypot(h.x - avoid[0], h.y - avoid[1]) < .15) w *= .02;
      if (since - h.fed < 25) w *= .15 + .5 * (since - h.fed) / 25;
      if (w <= bw) continue;
      w *= (.12 + 1.1 * sweet(h)) * open(h, b.kind);
      if (w <= bw) continue;
      if (bugs.some((o) => o !== b && (o.perch === h || o.target === h))) w *= .05;
      if (w > bw && !under(h, b.size * .6)) { bw = w; best = h; }
    }
    return bw > .02 ? best : null;
  };
  /** where on its flower it sits now (before the flower's sway: the GPU adds that) */
  const axes = (n: V3): [V3, V3] => {
    const a: V3 = Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
    let t1: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    const l = Math.hypot(...t1); t1 = [t1[0] / l, t1[1] / l, t1[2] / l];
    return [t1, [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]]];
  };
  const perchAt = (b: Bug, h: Head): V3 => {
    const n = h.n, [t1, t2] = axes(n);
    const c = Math.cos(b.ca) * b.cr * h.size, s = Math.sin(b.ca) * b.cr * h.size, lift = KINDS[b.kind].lift + discTop(h.sp, h.open, b.cr) * h.size;
    return [h.x + n[0] * lift + t1[0] * c + t2[0] * s, h.y + n[1] * lift + t1[1] * c + t2[1] * s, h.z + n[2] * lift + t1[2] * c + t2[2] * s];
  };
  const make = (kind: number, p: V3): Bug => ({
    id: nextId++, kind, p, v: [0, 0, 0], heading: r() * 6.283, size: KINDS[kind].size * (.9 + .2 * r()), seed: r(),
    state: 'fly', target: null, perch: null, attach: 0, timer: 0, ca: r() * 6.283, cr: .3 * r(), wing: 1, phase: r() * 6.283, glide: 0, goal: [...p],
    left: null, leaveK: 0, tilt: [0, 0], gait: 0, caTo: 0, act: 0, feed: 0, wingTo: .3, wingT: 0, up: 9, looked: false, look: 0, lookT: 0, sun: sunlit(p[0], p[1]) * warmth(hour), wait: 0, bask: 0, refuge: false,
  });
  /** where on a flower it will stand: on the side it comes from, its head over the disc (its middle half a body out) */
  const stand = (b: Bug, h: Head) => {
    const [t1, t2] = axes(h.n), dx = b.p[0] - h.x, dy = b.p[1] - h.y;
    b.ca = b.caTo = Math.hypot(dx, dy) > h.size * .3 ? Math.atan2(t2[0] * dx + t2[1] * dy, t1[0] * dx + t1[1] * dy) : r() * 6.283;
    b.cr = Math.min(.75, b.size * (butterfly(b.kind) ? .75 : b.kind === HOVER ? .5 : .55) / h.size);
  };
  /** the way to its flower's middle from where it is */
  const facing = (b: Bug, h: Head, p: V3) => Math.atan2(h.y - p[1], h.x - p[0]);
  const turn = (b: Bug, to: number, k: number) => { b.heading += Math.atan2(Math.sin(to - b.heading), Math.cos(to - b.heading)) * Math.min(1, k); };
  const aim = (b: Bug, h: Head | null) => { b.target = h; b.looked = false; b.look = b.lookT = 0; if (h) stand(b, h); };
  const land = (b: Bug, h: Head) => { b.perch = h; b.target = null; b.state = 'perch'; b.timer = butterfly(b.kind) ? 4 + 8 * r() : b.kind === HOVER ? 1.5 + 3 * r() : 2 + (b.kind === BUMBLE ? 3 : 4.5) * r(); b.act = .3; b.wingT = butterfly(b.kind) ? .8 + r() : 0; b.wingTo = 1.35; h.fed = since; b.timer *= .4 + .7 * sweet(h); b.wait = 0; b.refuge = false; };
  /** the flower it is on, or arriving at, or still leaving, and how much of that flower's sway it takes */
  const heldBy = (b: Bug) => {
    const leaving = !b.perch && b.left && b.leaveK > b.attach, h = b.perch ?? (leaving ? b.left : b.target);
    return { h, k: b.perch ? b.attach : leaving ? b.leaveK : b.target ? b.attach : 0 };
  };
  const leaveFlower = (b: Bug, away?: [number, number]) => {
    if (b.perch) { b.left = b.perch; b.leaveK = b.attach; b.perch.fed = since; }
    b.perch = null; b.state = 'fly'; b.attach = 0; b.up = away ? 1 : 0; b.feed = 0; b.bask = 0; b.refuge = false;
    // (up and a little backwards, off the flower, before it turns to go; startled, straight away from it)
    const a = away ? Math.atan2(b.p[1] - away[1], b.p[0] - away[0]) + (r() - .5) : b.heading + Math.PI + (r() - .5) * 1.2, s = away ? .7 : .07;
    b.v = [Math.cos(a) * s, Math.sin(a) * s, away ? .2 : .16];
  };

  /** a butterfly's wings, settled: spread, or shut if it is cold or asleep */
  const restingWings = (b: Bug) => sleeps(b) || b.sun < .35 ? SHUT : .22;
  /** on this flower, as if it had been there a while: feeding, a butterfly's wings spread */
  const settled = (b: Bug, h: Head) => {
    stand(b, h); land(b, h); b.attach = b.feed = 1; b.p = perchAt(b, h); b.v = [0, 0, 0];
    b.heading = facing(b, h, b.p) + (b.seed - .5) * .5; b.tilt = [h.n[0], h.n[1]]; b.wing = b.wingTo = butterfly(b.kind) ? restingWings(b) : 0; b.wingT = 2 + r();
  };

  /** the kinds and how many the flowers in view will feed (the insects); the seeds by the wind */
  const wanted = (f: LifeFrame) => {
    const hs = headsIn(f.rect), area = (f.rect[2] - f.rect[0]) * (f.rect[3] - f.rect[1]);
    const feed = (k: number) => hs.reduce((s, h) => s + h.like[k] * Math.min(1, .5 + sweet(h)) * open(h, k), 0);
    const here = (k: number, n: number) => { const a = about(k, hour, cover, f.wind); return a >= 1 ? n : Math.round(n * a); };
    const bees = feed(BEE), bumbles = feed(BUMBLE), hovers = feed(HOVER), flutter = feed(WHITE) + feed(BLUE) + feed(COPPER);
    return {
      [BEE]: here(BEE, Math.min(7, Math.max(bees > 6 ? 1 : 0, Math.floor(bees / 22 + .5)))), [BUMBLE]: here(BUMBLE, Math.min(3, Math.floor(bumbles / 45 + .3))), [HOVER]: here(HOVER, Math.min(3, Math.floor(hovers / 38 + .4))),
      // (as the page opens on an evening or a dawn, one may be there asleep)
      butterflies: since < 1.5 && (hour > 20 || hour < 7.5) ? Math.min(1, Math.floor(flutter / 60 + .35)) : here(WHITE, Math.min(2, Math.floor(flutter / 90 + .35))),
      [SEED]: f.wind < .15 ? 0 : Math.min(16, Math.round(area * 7 * Math.min(f.wind, 2))),
    };
  };

  return {
    addTile(key: string, m: Meadow) {
      const hs = headsOf(m), was = past.get(key); tiles.set(key, hs);
      if (was) { past.delete(key); if (was.length === hs.length) hs.forEach((h, i) => { h.nectar = was[i].nectar; h.at = was[i].at; h.fed = was[i].fed; }); }
    },
    dropTile(key: string) {
      const hs = tiles.get(key); if (!hs) return;
      tiles.delete(key); past.set(key, hs); if (past.size > 400) past.delete(past.keys().next().value!);
      for (const b of bugs) { if (b.perch && hs.includes(b.perch)) leaveFlower(b); if (b.target && hs.includes(b.target)) b.target = null; }
    },
    /** moves it all on by dt; gives the instances to draw and how many */
    step(f: LifeFrame) {
      const { dt, rect, finger } = f, top = Math.min(.72, f.camH - .07);   // (above the tallest heads, 0.66 m)
      since += dt; spawnWait -= dt; camH = f.camH; lastRect = f.rect; hour = f.hour ?? 14; cover = f.cover ?? 0; if (f.sun) sunlit = f.sun;
      const inView = [rect[0] + .02, rect[1] + .02, rect[2] - .02, rect[3] - .02];
      const fingerV: [number, number] = finger[3] > 0 && lastFinger && dt > 0 ? [(finger[0] - lastFinger[0]) / dt, (finger[1] - lastFinger[1]) / dt] : [0, 0];
      lastFinger = finger[3] > 0 ? [finger[0], finger[1]] : null;

      // ── how many: newcomers, leavers ──
      if (!want || since - wantedAt > .5) { want = wanted(f); wantedAt = since; }
      const have: Record<number, number> = {};
      for (const b of bugs) if (b.state !== 'leave') { const k = butterfly(b.kind) ? -1 : b.kind; have[k] = (have[k] ?? 0) + 1; }
      const need: [number, number][] = [[BEE, want[BEE]], [BUMBLE, want[BUMBLE]], [HOVER, want[HOVER]], [-1, want.butterflies], [SEED, want[SEED]]];
      for (const [k, n] of need) {
        const h = have[k] ?? 0;
        if (h > n) { const b = bugs.find((x) => (butterfly(x.kind) ? -1 : x.kind) === k && x.state !== 'leave' && x.state !== 'perch' && x.id !== held); if (b) { b.state = 'leave'; b.target = null; b.perch = null; } }
        if (h >= n || (spawnWait > 0 && k !== SEED && since > 1.5)) continue;
        const kind = k === -1 ? [WHITE, BLUE, COPPER][Math.floor(r() * 3)] : k;
        // (at the start, already here, on the flowers or in the air; after, coming in from beyond the edge: the
        // seeds from upwind)
        const early = since < 1.5;
        if (kind === SEED) {
          const [x0, y0, x1, y1] = rect, d = f.windDir;
          const p: V3 = early ? [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), .3 + .25 * r()]
            : Math.abs(d[0]) > Math.abs(d[1]) ? [d[0] > 0 ? x0 - .1 : x1 + .1, y0 + r() * (y1 - y0), .3 + .25 * r()] : [x0 + r() * (x1 - x0), d[1] > 0 ? y0 - .1 : y1 + .1, .3 + .25 * r()];
          bugs.push(make(SEED, p));
        } else if (early) {
          const b = make(kind, [rect[0] + r() * (rect[2] - rect[0]), rect[1] + r() * (rect[3] - rect[1]), .3]);
          const h = pick(b, rect, 1); if (!h) continue;
          bugs.push(b);
          stand(b, h);
          if (r() < .7) { land(b, h); b.attach = 1; b.timer *= r(); b.p = perchAt(b, h); b.heading = facing(b, h, b.p); b.tilt = [h.n[0], h.n[1]]; b.wingT = 0; } else { b.target = h; b.p = [h.x + (r() - .5) * .2, h.y + (r() - .5) * .2, Math.min(top, h.z + .05)]; }
        } else {
          const e = r() * 4, x0 = rect[0] - .12, x1 = rect[2] + .12, y0 = rect[1] - .12, y1 = rect[3] + .12;
          const p: V3 = e < 1 ? [x0, y0 + r() * (y1 - y0), .3] : e < 2 ? [x1, y0 + r() * (y1 - y0), .3] : e < 3 ? [x0 + r() * (x1 - x0), y0, .3] : [x0 + r() * (x1 - x0), y1, .3];
          const b = make(kind, p); aim(b, pick(b, rect, .6)); b.heading = b.target ? facing(b, b.target, p) : 0;
          if (!b.target) continue;
          bugs.push(b); spawnWait = .6 + r();
        }
      }

      // ── each moves on ──
      const disturbed = (x: number, y: number) => {
        if (finger[3] > 0 && Math.hypot(x - finger[0], y - finger[1]) < finger[2] * 2.2) return true;
        const l = f.lean(x, y); return Math.hypot(l[0], l[1]) > .3;
      };
      for (const b of bugs) {
        const K = KINDS[b.kind];
        if (b.kind === SEED) {
          // (the wind, a little turbulence, buoyant: sinking slowly, lifted in a gust; stirred by a finger)
          const w = windAt(b.p[0], b.p[1], f.time, f.windDir, f.wind, f.gust), g = Math.hypot(w[0], w[1]);
          const tx = w[0] * .32 + (vnoise(b.seed * 50 + f.time * .7, 3) - .5) * .06, ty = w[1] * .32 + (vnoise(7, b.seed * 50 + f.time * .7) - .5) * .06;
          const k = 1 - Math.exp(-dt * 2.5);
          b.v[0] += (tx - b.v[0]) * k; b.v[1] += (ty - b.v[1]) * k;
          b.v[2] += ((g - .6) * .08 - .004 + (vnoise(b.seed * 90, f.time * .5) - .5) * .08 - b.v[2]) * k;
          if (finger[3] > 0) { const d = Math.hypot(b.p[0] - finger[0], b.p[1] - finger[1]), s = Math.max(0, 1 - d / .14) * finger[3]; b.v[0] += fingerV[0] * s * dt * 6; b.v[1] += fingerV[1] * s * dt * 6; b.v[2] += s * dt * 1.5; }
          for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
          if (b.p[2] < .3) b.v[2] += (.3 - b.p[2]) * dt * 8;   // (over the plants, mostly)
          b.p[2] = Math.min(b.p[2], top);
          b.heading += dt * (b.seed - .5) * .8;
          continue;
        }
        b.phase += dt;
        // (the sun it feels, a second or so behind; the wind where it is)
        const lit = sunlit(b.p[0], b.p[1]) * warmth(hour), cold = butterfly(b.kind) && b.sun < .35, blow = windAt(b.p[0], b.p[1], f.time, f.windDir, f.wind, f.gust), blows = Math.hypot(blow[0], blow[1]);
        b.sun = since < 1.5 ? lit : b.sun + (lit - b.sun) * (1 - Math.exp(-dt / 1.1));
        if (b.state === 'perch' && b.perch) {
          b.attach = Math.min(1, b.attach + dt * 5);
          const h = b.perch, fly = butterfly(b.kind), asleep = sleeps(b);
          // (it sits out a cloud, or a gust, clinging on: but not for ever)
          const waits = asleep || ((cold || blows > (fly ? 1.7 : 2.3)) && b.wait < 14 + 14 * b.seed);
          if (waits) b.wait += dt; else { b.timer -= dt; b.act -= dt; }
          if (cold && b.sun >= .35) { b.bask = 3 + 3 * r(); b.timer = Math.max(b.timer, b.bask + .4); }   // (the sun is back)
          b.bask -= dt;
          if (!waits && b.bask <= 0) sip(h, dt * b.feed * SIP[b.kind]);
          if (!waits && b.bask <= 0 && sweet(h) < .05) b.timer = Math.min(b.timer, .4);
          if (shut(h) > (fly ? .36 : .6)) b.timer = Math.min(b.timer, asleep ? 0 : .4);
          // (it feeds in one place, then steps round the disc to another; a butterfly shifts less, and seldomer)
          const togo = b.caTo - b.ca, stepping = Math.abs(togo) > .04;
          if (stepping) {
            const w = Math.sign(togo) * Math.min(Math.abs(togo) / dt, (fly ? .012 : .016) / Math.max(.004, b.cr * h.size));
            b.ca += w * dt; b.gait += Math.abs(w) * dt * b.cr * h.size / b.size * 9; b.act = Math.max(b.act, (fly ? 1.5 : .5) + (fly ? 4 : 1.6) * r());
          } else if (b.act <= 0) b.caTo = b.ca + (r() < .7 ? 1 : -1) * (b.seed < .5 ? 1 : -1) * (fly ? .25 + .5 * r() : .5 + .9 * r());
          b.feed += ((stepping || waits || b.bask > 0 ? 0 : 1) - b.feed) * (1 - Math.exp(-dt * (fly ? 4 : 9)));
          const at = perchAt(b, h), ease = 1 - Math.exp(-dt * 11);
          for (let q = 0; q < 3; q++) b.p[q] += (at[q] - b.p[q]) * ease;
          // (its head to the flower's middle, a bee leaning into its steps, nosing about as it feeds)
          turn(b, facing(b, h, at) + (stepping ? Math.sign(togo) * (fly ? .2 : .55) : (vnoise(b.seed * 70, b.phase * (fly ? .5 : 1.4)) - .5) * (fly ? .3 : .7)), dt * (fly ? 3 : 6));
          for (const q of [0, 1]) b.tilt[q] += (h.n[q] - b.tilt[q]) * ease;
          if (fly) {
            // (its wings: shut over its back, half open, or spread, each a while, going there in one quick movement; a
            // flick now and then)
            b.wingT -= dt;
            if (waits) { b.wingTo = SHUT; b.wingT = 0; } else if (b.bask > 0) { b.wingTo = BASK[b.kind - WHITE] + .04 * Math.sin(b.phase * 1.3); b.wingT = 0; }
            else if (b.wingT <= 0) { const q = r(); b.wingTo = q < .22 ? 1.38 : q < .5 ? .75 + .3 * r() : .12 + .3 * r(); b.wingT = q < .22 ? .8 + 1.5 * r() : 1.5 + 3.5 * r(); }
            b.wing += (b.wingTo - b.wing) * (1 - Math.exp(-dt * (waits || b.bask > 0 ? 2.6 : 7)));
          }
          if (disturbed(h.x, h.y)) { leaveFlower(b, [finger[0], finger[1]]); b.state = 'flee'; b.timer = .6 + .8 * r(); continue; }
          if (b.timer <= 0) { const to = pick(b, inView, b.kind === BUMBLE ? .15 : fly ? .6 : .25); leaveFlower(b); aim(b, to); if (!to) b.state = b.kind === HOVER ? 'hover' : 'leave'; b.timer = 1 + 2 * r(); b.goal = [b.p[0], b.p[1], Math.min(top, b.p[2] + .04)]; }
          continue;
        }
        b.leaveK = Math.max(0, b.leaveK - dt * 3); b.attach = 0; b.up += dt; b.feed = 0;
        const was: [number, number] = [b.v[0], b.v[1]]; let faces: number | null = null;
        if (b.state === 'flee') {
          b.timer -= dt;
          if (b.timer <= 0) { b.state = 'fly'; aim(b, pick(b, inView, .4, finger[3] > 0 ? [finger[0], finger[1]] : undefined)); if (!b.target) b.state = 'leave'; }
        }
        // (a butterfly caught by a cloud, a gust or the evening makes for the nearest flower)
        if (b.state === 'fly' && butterfly(b.kind) && !b.refuge && (cold || blows > 2 || sleeps(b))) { b.refuge = true; const h = pick(b, inView, .1); if (h) aim(b, h); }
        // (carried aside by the wind, less as it comes in to land; the way it faces is the way it flies through the air)
        let push: [number, number] = [0, 0];
        // where it is going
        let goal: V3, speed = K.speed, accel = 3.5;
        if (b.state === 'leave' && b.id === held) {
          // (followed, the screen goes with it: it flies on the way it is heading, looking for a flower)
          goal = [b.p[0] + Math.cos(b.heading), b.p[1] + Math.sin(b.heading), Math.min(top, .3)];
          b.timer -= dt;
          if (b.timer <= 0) { b.timer = .7; aim(b, pick(b, inView, .5)); if (b.target) b.state = 'fly'; }
        } else if (b.state === 'leave') {
          const cx = (rect[0] + rect[2]) / 2, cy = (rect[1] + rect[3]) / 2, a = Math.atan2(b.p[1] - cy, b.p[0] - cx);
          goal = [b.p[0] + Math.cos(a), b.p[1] + Math.sin(a), Math.min(top, .45)];
        } else if (b.state === 'hover') {
          // (a hoverfly hangs in the air, turning now and then; then darts somewhere else, or to a flower)
          b.timer -= dt; goal = b.goal; speed = .25; accel = 9;
          if (b.timer <= 0) {
            if (r() < .45) { aim(b, pick(b, inView, .2)); if (b.target) b.state = 'fly'; }
            if (b.state === 'hover') { const a = r() * 6.283, d = .05 + .12 * r(); b.goal = [b.p[0] + Math.cos(a) * d, b.p[1] + Math.sin(a) * d, Math.min(top, .2 + .3 * r())]; b.timer = .8 + 2 * r(); b.heading += (r() - .5) * 2; }
          }
        } else if (b.state === 'flee') goal = [b.p[0] + b.v[0], b.p[1] + b.v[1], Math.min(top, b.p[2] + .1)], speed = K.speed * 2;
        else if (b.target) {
          const t = perchAt(b, b.target); goal = t;
          // (a bee or a hoverfly stops a couple of centimetres short, and looks the flower over; then lands on it, or,
          // finding little in it, or on a whim, goes to another)
          if (!butterfly(b.kind) && !b.looked) {
            const a = Math.atan2(b.p[1] - t[1], b.p[0] - t[0]), o = .024 + b.size;
            goal = [t[0] + Math.cos(a) * o, t[1] + Math.sin(a) * o, Math.min(top, t[2] + .012)];
            if (b.look > 0) {
              b.look -= dt; b.lookT += dt; faces = facing(b, b.target, b.p); accel = 6;
              const s = (vnoise(b.seed * 21, b.phase * 2.4) - .5) * .05 * smooth(0, .3, b.lookT); goal[0] -= Math.sin(a) * s; goal[1] += Math.cos(a) * s;
              if (b.look <= 0) { b.looked = true; if (r() < (sweet(b.target) < .25 ? .7 : .1)) { const other = pick(b, inView, .2); b.target.fed = since; if (other) aim(b, other); } else stand(b, b.target); }
            } else if (Math.hypot(goal[0] - b.p[0], goal[1] - b.p[1], goal[2] - b.p[2]) < .014) b.look = (b.kind === HOVER ? .5 : .2) + .5 * r();
          }
        }
        else { aim(b, pick(b, inView, .4)); if (!b.target) b.state = b.kind === HOVER ? 'hover' : 'leave'; goal = b.goal; }
        const dx = goal[0] - b.p[0], dy = goal[1] - b.p[1], dz = goal[2] - b.p[2], d = Math.hypot(dx, dy, dz);
        if (b.state === 'fly' && b.target) {
          // (cruising a little above the flowers, down to the one it is making for; slowing to land)
          const cruise = Math.min(top, goal[2] + Math.min(.08, d * .4) * (1 - .6 * smooth(1.2, 2.6, blows)));   // (keeping low in a wind)
          const fly = butterfly(b.kind), last = fly || b.looked, D = Math.hypot(b.target.x - b.p[0], b.target.y - b.p[1]);
          speed *= Math.min(1, (last ? .2 : .04) + d / .08) * smooth(-.1, .45, b.up);
          if (last && d < .004 + (fly ? .003 : 0)) { land(b, b.target); continue; }
          if (D < .045 + b.size && !fly) faces = facing(b, b.target, b.p);
          const vz = (d < .05 ? dz : cruise - b.p[2]) * 4;
          let ux = dx / (d + 1e-6), uy = dy / (d + 1e-6);
          // (a bee's flight swings from side to side, no two swings alike; a butterfly's is all sudden turns, tossed about
          // by its own wingbeats, now one way, now another)
          const wob = fly ? 4.4 * (vnoise(b.seed * 30, b.phase * .9) - .5) + 5.2 * (vnoise(b.seed * 57, b.phase * 3.3) - .5) : 3.4 * (vnoise(b.seed * 30, b.phase * 1.5) - .5) + 1.4 * (vnoise(b.seed * 44, b.phase * 4.5) - .5);
          if (fly) { speed *= b.glide > 0 ? .85 : .75 + .5 * vnoise(b.seed * 81, b.phase * 3.1); accel = 7; }
          const wa = wob * (b.refuge ? .5 : 1) * Math.min(1, d / (fly ? .06 : .14)), c = Math.cos(wa), s = Math.sin(wa); [ux, uy] = [ux * c - uy * s, ux * s + uy * c];
          const k = 1 - Math.exp(-dt * accel), carried = (fly ? .07 : .055) * smooth(.02, .2, d) * Math.min(1, 3 / (blows + 1e-6));
          push = [blow[0] * carried, blow[1] * carried];
          b.v[0] += (ux * speed + push[0] - b.v[0]) * k; b.v[1] += (uy * speed + push[1] - b.v[1]) * k; b.v[2] += (vz - b.v[2]) * k;
          b.attach = last ? Math.max(0, 1 - d / .03) : 0;
        } else {
          const k = 1 - Math.exp(-dt * accel), sp = Math.min(speed, d * 6);
          const jit = b.state === 'hover' ? [(vnoise(b.seed * 13, b.phase * 3) - .5) * .02, (vnoise(b.phase * 3, b.seed * 17) - .5) * .02] : [0, 0];
          b.v[0] += (dx / (d + 1e-6) * sp + jit[0] - b.v[0]) * k; b.v[1] += (dy / (d + 1e-6) * sp + jit[1] - b.v[1]) * k; b.v[2] += (dz / (d + 1e-6) * sp - b.v[2]) * k;
        }
        for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
        b.p[2] = Math.min(top, Math.max(.05, b.p[2]));
        if (b.state === 'hover' && Math.hypot(b.v[0], b.v[1]) < .08) { /* (hanging: keeps its heading) */ }
        else if (faces !== null) turn(b, faces, dt * 7);
        else if (b.up > .18 && Math.hypot(b.v[0], b.v[1]) > .02) turn(b, Math.atan2(b.v[1] - push[1] * 1.6, b.v[0] - push[0] * 1.6), dt * (butterfly(b.kind) ? 7 : 9));
        // (it leans the way it speeds up: into a turn, nose down as it sets off, back as it stops; coming in, as its
        // flower lies)
        { const k = 1 - Math.exp(-dt * 7), g = dt > 0 ? .05 / dt : 0, near = b.target ? b.attach : 0;
          for (const q of [0, 1] as const) { const lean = Math.max(-.4, Math.min(.4, (b.v[q] - was[q]) * g)); b.tilt[q] += (lean * (1 - near) + (b.target?.n[q] ?? 0) * near - b.tilt[q]) * k; } }
        // (a butterfly flaps in bursts and glides between; the others' wings are a blur)
        if (butterfly(b.kind)) {
          b.glide -= dt; if (b.glide < -.5 - r() * .6) b.glide = .2 + .5 * r();
          const w = b.phase * 58 + b.seed * 6;
          // (down quicker than up, tossing it up at each stroke)
          b.wing = b.glide > 0 ? .3 + .08 * Math.sin(b.phase * 3) : .72 + .74 * Math.sin(w + .5 * Math.sin(w));
          if (b.glide <= 0) b.p[2] += Math.cos(w) * dt * .16;
        } else b.wing = 1;
      }
      // ── gone beyond the edge, or too many ──
      const far = [rect[0] - .35, rect[1] - .35, rect[2] + .35, rect[3] + .35];
      for (let i = bugs.length - 1; i >= 0; i--) { const p = bugs[i].p; if (p[0] < far[0] || p[0] > far[2] || p[1] < far[1] || p[1] > far[3]) bugs.splice(i, 1); }
      while (bugs.length > 64) bugs.splice(bugs[0].id === held ? 1 : 0, 1);

      // ── the flowers bent by the weight on them: each a spring, swinging a little as one lands or leaves ──
      for (const l of loads) l.want = 0;
      for (const b of bugs) {
        const h = b.perch; if (!h || b.attach < .3) continue;
        let l = loads.find((q) => q.x === h.pl[0] && q.y === h.pl[1]);
        if (!l) {
          if (loads.length >= LOADS) continue;
          // (the way the head already leans from its root, or faces)
          let dx = h.x - h.pl[0] + h.n[0] * .03, dy = h.y - h.pl[1] + h.n[1] * .03; const m = Math.hypot(dx, dy);
          if (m < 1e-4) { dx = 1; dy = 0; } else { dx /= m; dy /= m; }
          loads.push(l = { x: h.pl[0], y: h.pl[1], stiff: h.pl[3], dx, dy, o: 0, v: 0, want: 0 });
          if (since < 1.5) l.o = WEIGHT[b.kind] / l.stiff;
        }
        l.want += WEIGHT[b.kind] / l.stiff;
      }
      for (let i = loads.length - 1; i >= 0; i--) {
        const l = loads[i], w = 11 / Math.sqrt(l.stiff), h = Math.min(dt, .05);
        l.v += (w * w * (l.want - l.o) - 2 * .2 * w * l.v) * h; l.o += l.v * h;
        if (!l.want && Math.abs(l.o) < 1e-4 && Math.abs(l.v) < 1e-3) loads.splice(i, 1);
      }
      nLoads = loads.length;
      loads.forEach((l, i) => loadOut.set([l.x, l.y, l.dx * l.o, l.dy * l.o], i * 4));

      let n = 0, followedRow = -1;
      for (const b of bugs) {
        const { h, k } = heldBy(b);
        out.set([b.p[0], b.p[1], b.p[2], b.heading, b.kind, butterfly(b.kind) ? b.wing : b.perch ? 0 : 1, k, b.size, b.tilt[0], b.tilt[1], b.gait, b.seed], n * LIFE);
        out.set(h && k > 0 ? h.pl : [b.p[0], b.p[1], 0, 1e3], n * LIFE + 12);
        out[n * LIFE + 16] = b.feed;
        perches[n] = b.perch;
        if (b.id === held) followedRow = n;
        n++;
      }
      return { data: out, count: n, loads: loadOut, nLoads, perches, followedRow };
    },
    /** how far a plant is bent by the weight on it, at a height z (shaders.ts sway) */
    bentAt(pl: ArrayLike<number>, z: number): [number, number] {
      const l = loads.find((q) => q.x === pl[0] && q.y === pl[1]), h = Math.min(1.6, z / .5), k = l ? l.o * h * h : 0;
      return l ? [l.dx * k, l.dy * k] : [0, 0];
    },
    /** where each is drawn (on a flower: where it sits on it), for finding the one tapped */
    list(): { id: number; kind: number; p: V3; on: boolean }[] {
      return bugs.map((b) => ({ id: b.id, kind: b.kind, p: [b.p[0], b.p[1], b.p[2]] as V3, on: !!b.perch }));
    },
    /** an insect of this kind (-1: a butterfly, any) at (x, y), or as near it as there is a flower for one: settled
     *  there, about to be off again in a couple of seconds. Its id, or -1 (no flower for it) */
    welcome(x: number, y: number, kind = -1) {
      const b = make(kind < 0 ? [WHITE, BLUE, COPPER][Math.floor(r() * 3)] : kind, [x, y, .3]), h = pick(b, lastRect, .12) ?? pick(b, lastRect, .4) ?? pick(b, lastRect, 2); if (!h) return -1;
      settled(b, h); b.timer = 2.5 + r(); bugs.push(b);
      return b.id;
    },
    /** put this one on a flower it likes near by, settled there (for pictures: time held). Whether it could */
    settle(id: number) {
      const b = bugs.find((x) => x.id === id);
      if (!b || b.kind === SEED) return false;
      if (b.perch) { b.wing = butterfly(b.kind) ? restingWings(b) : 0; return true; }
      const h = pick(b, lastRect, 2); if (!h) return false;
      settled(b, h);
      return true;
    },
    /** follow this one (-1: none); where it is now, or null once it has gone */
    hold(id: number) { held = id; },
    where(id: number) {
      const b = bugs.find((x) => x.id === id);
      // (depth: the height it is drawn at, for its nearness: on a flower, above all of the disc (LIFE_VS))
      // (attach, pl: how far it moves with a flower, and which; v: how fast it flies)
      const on = b && heldBy(b);
      return b && on ? { kind: b.kind, p: [...b.p] as V3, v: (b.perch ? [0, 0, 0] : [...b.v]) as V3, size: b.size, heading: b.heading, attach: on.k,
        depth: .003 + b.size * on.k, pl: on.h && on.k > 0 ? on.h.pl : null } : null;
    },
    /** the nectar in the flowers insects go to (of one tile) */
    nectar: (key?: string) => [...(key === undefined ? tiles.values() : [tiles.get(key) ?? []])].flat().filter((h) => h.like.some((k) => k > 0)).map((h) => ({ x: h.x, y: h.y, n: sweet(h) })),
    /** how many of each, and how many on a flower */
    census() {
      const c: Record<string, number> = Object.fromEntries(LIFE_NAMES.map((k) => [k, 0]));
      for (const b of bugs) c[LIFE_NAMES[b.kind]]++;
      return { ...c, perched: bugs.filter((b) => b.perch).length, at: bugs.map((b) => { const p = b.p; return [LIFE_NAMES[b.kind], +p[0].toFixed(3), +p[1].toFixed(3), +p[2].toFixed(3), b.state]; }) };
    },
  };
}
export type Life = ReturnType<typeof createLife>;
