/**
 * The carriage, the two men, the passengers and the props, blocked out in boxes, and where each
 * of them is at any moment of the film. Metres. +x is the direction of travel, +y up, +z William's
 * window (the platform side). Matches the carriage plan: four-seat bays, William in a forward-facing
 * window seat in the third bay, the Stranger one bay back across the aisle, doors at the front.
 */
import type { Box, Tag } from './gl';
import { SHOTS, STARTS, shotAt } from './shots';
import { REVISED } from './revisions';
import { clamp, lerp, rotY, smooth, type V3 } from './m';

export const WALL = 1.4;
const BAY = 1.9, X0 = -5.5;
export const xs = (b: number) => X0 + BAY * b;

const C = {
  floor: [0.25, 0.27, 0.28] as V3, wall: [0.84, 0.845, 0.82] as V3, panel: [0.74, 0.76, 0.74] as V3,
  ceil: [0.9, 0.9, 0.87] as V3, cushion: [0.53, 0.63, 0.62] as V3, back: [0.45, 0.56, 0.55] as V3,
  base: [0.28, 0.33, 0.33] as V3, post: [0.6, 0.63, 0.63] as V3, rack: [0.62, 0.64, 0.64] as V3,
  strip: [0.93, 1, 0.95] as V3, door: [0.55, 0.58, 0.6] as V3,
  will: [0.17, 0.29, 0.47] as V3, willHead: [0.62, 0.67, 0.76] as V3,
  str: [0.2, 0.21, 0.23] as V3, strHead: [0.8, 0.64, 0.62] as V3, strMark: [0.62, 0.16, 0.22] as V3, willMark: [0.3, 0.5, 0.85] as V3,
  pass: [0.36, 0.38, 0.39] as V3, passHead: [0.5, 0.51, 0.52] as V3,
  book: [0.8, 0.65, 0.22] as V3, note: [0.42, 0.1, 0.14] as V3, sack: [0.22, 0.23, 0.25] as V3,
  slab: [0.46, 0.47, 0.45] as V3, edge: [0.86, 0.8, 0.42] as V3, pillar: [0.3, 0.31, 0.32] as V3,
  lamp: [1, 1, 0.95] as V3, roof: [0.16, 0.17, 0.18] as V3, light: [1, 0.97, 0.9] as V3, station: [0.6, 0.61, 0.59] as V3,
};

const bx = (c: V3, s: V3, col: V3, tag: Tag = 'int', e = 0, yaw = 0): Box => ({ c, s, col, tag, e, yaw });

// ─── the carriage, built once ───
function seat(x0: number, side: number, window: boolean, forward: boolean, out: Box[]) {
  const z = side * (window ? 1.05 : 0.5);
  const cx = forward ? x0 + 0.35 : x0 + 1.55, bxx = forward ? x0 + 0.05 : x0 + 1.85;
  out.push(bx([cx, 0.2, z], [0.44, 0.4, 0.44], C.base));
  out.push(bx([cx, 0.45, z], [0.5, 0.1, 0.48], C.cushion));
  out.push(bx([bxx, 0.85, z], [0.1, 0.8, 0.48], C.back));
}

export function carriage(): Box[] {
  const o: Box[] = [];
  o.push(bx([0.25, -0.05, 0], [12.6, 0.1, 2.9], C.floor));
  o.push(bx([0.25, 2.16, 0], [12.6, 0.1, 2.9], C.ceil, 'ceil'));
  o.push(bx([-6.05, 1.05, 0], [0.1, 2.2, 2.9], C.wall));
  o.push(bx([6.55, 1.05, 0], [0.1, 2.2, 2.9], C.wall));
  for (const side of [1, -1]) {
    const z = side * WALL;
    // the saloon: panels under and over the windows, posts between them
    o.push(bx([-0.95, 0.425, z], [10.1, 0.85, 0.1], C.panel));
    o.push(bx([-0.95, 1.93, z], [10.1, 0.36, 0.1], C.wall));
    o.push(bx([-5.8, 1.3, z], [0.4, 0.9, 0.1], C.post));
    for (let b = 1; b <= 5; b++) o.push(bx([xs(b), 1.3, z], [0.3, 0.9, 0.1], C.post));
    for (let b = 0; b < 5; b++) o.push({ ...bx([xs(b) + BAY / 2, 1.3, side * (WALL - 0.03)], [BAY - 0.3, 0.9, 0.02], [0, 0, 0], 'glass'), side });
    // the vestibule: solid either side of the door, a header over it
    o.push(bx([4.55, 1.05, z], [0.9, 2.1, 0.1], C.wall));
    o.push(bx([6.35, 1.05, z], [0.3, 2.1, 0.1], C.wall));
    o.push(bx([5.6, 2.03, z], [1.2, 0.16, 0.1], C.wall));
    // the partition, with the gap for the aisle
    o.push(bx([4.1, 1.05, side * 0.925], [0.08, 2.1, 0.95], C.wall));
    // racks and lights
    o.push(bx([-0.95, 1.85, side * 1.17], [10, 0.04, 0.42], C.rack, 'ceil'));
    o.push(bx([-0.95, 2.09, side * 0.45], [10, 0.03, 0.12], C.strip, 'ceil', 1));
  }
  o.push(bx([4.1, 2.02, 0], [0.08, 0.16, 0.9], C.wall));
  for (let b = 0; b < 5; b++) for (const side of [1, -1]) for (const w of [true, false]) {
    seat(xs(b), side, w, true, o); seat(xs(b), side, w, false, o);
  }
  return o;
}

// ─── figures ───
type Part = [V3, V3];
// thighL, thighR, shinL, shinR, torso, head, armL, armR (local: facing +x, origin at the hip)
const SIT: Part[] = [
  [[0.12, 0.52, -0.09], [0.46, 0.15, 0.16]], [[0.12, 0.52, 0.09], [0.46, 0.15, 0.16]],
  [[0.36, 0.25, -0.09], [0.13, 0.5, 0.14]], [[0.36, 0.25, 0.09], [0.13, 0.5, 0.14]],
  [[-0.08, 0.83, 0], [0.24, 0.6, 0.4]], [[-0.06, 1.27, 0], [0.2, 0.24, 0.19]],
  [[0.1, 0.74, -0.2], [0.32, 0.09, 0.09]], [[0.1, 0.74, 0.2], [0.32, 0.09, 0.09]],
];
const STAND: Part[] = [
  [[0, 0.72, -0.09], [0.15, 0.42, 0.16]], [[0, 0.72, 0.09], [0.15, 0.42, 0.16]],
  [[0, 0.26, -0.09], [0.13, 0.5, 0.14]], [[0, 0.26, 0.09], [0.13, 0.5, 0.14]],
  [[0, 1.23, 0], [0.24, 0.6, 0.4]], [[0, 1.67, 0], [0.2, 0.24, 0.19]],
  [[0, 1.18, -0.25], [0.09, 0.55, 0.09]], [[0, 1.18, 0.25], [0.09, 0.55, 0.09]],
];

export interface Pose { x: number; z: number; yaw: number; sit: number; walk: number; aside?: number; head?: number; bow?: number }

/** a figure's boxes, posed; returns where its head is */
export function figure(p: Pose, body: V3, head: V3, out: Box[]): V3 {
  let at: V3 = [p.x, 1.5, p.z];
  for (let i = 0; i < 8; i++) {
    const a = STAND[i], b = SIT[i];
    const c: V3 = [lerp(a[0][0], b[0][0], p.sit), lerp(a[0][1], b[0][1], p.sit), lerp(a[0][2], b[0][2], p.sit)];
    const s: V3 = [lerp(a[1][0], b[1][0], p.sit), lerp(a[1][1], b[1][1], p.sit), lerp(a[1][2], b[1][2], p.sit)];
    let yaw = p.yaw;
    if (i < 4) {
      // a stride, and knees turned into the aisle to let someone by
      const sw = Math.sin(p.walk) * 0.16 * (1 - p.sit) * (i % 2 ? -1 : 1);
      c[0] += i < 2 ? sw * 0.5 : sw;
      if (p.aside) { c[2] -= 0.2 * p.aside * (i < 2 ? 0.6 : 1); yaw += 0.35 * p.aside; }
    }
    if (i === 5) { yaw += p.head ?? 0; if (p.bow) { c[0] += 0.06 * p.bow; c[1] -= 0.06 * p.bow; } }
    if (i >= 6 && p.sit < 0.5) c[0] += -Math.sin(p.walk) * 0.1 * (i === 6 ? 1 : -1);
    const w = rotY(c, p.yaw);
    out.push(bx([p.x + w[0], w[1], p.z + w[2]], s, i === 5 ? head : body, 'fig', 0, yaw));
    if (i === 5) at = [p.x + w[0], w[1], p.z + w[2]];
  }
  return at;
}

// ─── the film's clock: who is where ───
/**
 * The beats the blocking is timed to, by the shot list row that plays each one. Everything below
 * reads these names, not numbers: if the sheet reorders or renumbers its shots, this table is the
 * one place to say where each beat went.
 */
export const BEATS = {
  /** the Stranger closes his notebook, pockets it and stands */
  stands: 5,
  /** he walks up the aisle and sits beside William */
  sits: 6,
  /** they talk, heads turned to each other: from the first exchange to the accountant line */
  talkFrom: 9, talkTo: 20,
  /** the Stranger's eyes on William, before he speaks */
  watchFrom: 10,
  /** the announcement, and the train slowing into Waverley */
  arrive: 21,
  /** William packs his book, stands and gets past the Stranger */
  leaves: 22,
  /** the doors open; William goes out */
  doors: 23,
  /** the notebook: a time and a place written */
  writes: 24,
  /** the sigh, the notebook lowered */
  sighs: 25,
  /** the train pulls away from William on the platform */
  departs: 26,
};
const B = BEATS;
const at = (n: number) => STARTS[n - 1];
const dur = (n: number) => SHOTS[n - 1].secs;
const local = (t: number, n: number) => (t - at(n)) / dur(n);

interface Key { u: number; x: number; z: number; yaw: number; sit: number }
function path(keys: Key[], u: number): Pose {
  if (u <= keys[0].u) return { ...keys[0], walk: 0 };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (u <= b.u) {
      const k = (u - a.u) / (b.u - a.u), e = smooth(k);
      // the stride follows the ground covered
      const dist = Math.hypot(b.x - a.x, b.z - a.z) * k + i * 1.3;
      let dy = b.yaw - a.yaw; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
      return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), yaw: a.yaw + dy * e, sit: lerp(a.sit, b.sit, e), walk: dist * 7 };
    }
  }
  return { ...keys[keys.length - 1], walk: 0 };
}

export const SEAT_W: V3 = [xs(2) + 0.3, 0, 1.05];
export const SEAT_S0: V3 = [xs(1) + 0.3, 0, -0.5];
export const SEAT_S: V3 = [xs(2) + 0.3, 0, 0.5];

const S6: Key[] = [
  { u: 0, x: SEAT_S0[0] + 0.15, z: -0.5, yaw: 0, sit: 0 },
  { u: 0.12, x: SEAT_S0[0] + 0.3, z: -0.08, yaw: -1.2, sit: 0 },
  { u: 0.2, x: SEAT_S0[0] + 0.55, z: 0, yaw: 0, sit: 0 },
  { u: 0.62, x: -0.85, z: 0, yaw: 0, sit: 0 },
  { u: 0.72, x: -0.85, z: 0.45, yaw: -Math.PI / 2, sit: 0 },
  { u: 0.8, x: -0.95, z: 0.5, yaw: 0, sit: 0 },
  { u: 1, x: SEAT_S[0], z: 0.5, yaw: 0, sit: 1 },
];
const W22: Key[] = [
  { u: 0, x: SEAT_W[0], z: 1.05, yaw: 0, sit: 1 },
  { u: 0.1, x: SEAT_W[0], z: 1.05, yaw: 0, sit: 1 },
  { u: 0.25, x: SEAT_W[0] + 0.25, z: 1.05, yaw: 0, sit: 0 },
  { u: 0.35, x: -0.95, z: 0.95, yaw: Math.PI / 2, sit: 0 },
  { u: 0.62, x: -0.95, z: 0.02, yaw: Math.PI / 2, sit: 0 },
  { u: 0.72, x: -0.75, z: 0, yaw: 0, sit: 0 },
  { u: 1, x: 1.0, z: 0, yaw: 0, sit: 0 },
];
const W23: Key[] = [
  { u: 0, x: 1.0, z: 0, yaw: 0, sit: 0 },
  { u: 0.75, x: 4.6, z: 0, yaw: 0, sit: 0 },
  { u: 1, x: 5.6, z: 0.8, yaw: -1.0, sit: 0 },
];

// the train: steady until the announcement, then into Waverley, still until it departs.
// As written, it stops within the announcement's shot (3.6 m/s²). Revised (revisions.ts, 'arrival'),
// the cut into that shot skips time: it is already down to 8 m/s and brakes at 1 m/s², stopping
// 8 s later, a few seconds into William getting up.
const SPEED = 18, PULL = 0.25;
const SLOW = REVISED ? { v0: 8, a: 1 } : { v0: SPEED, a: SPEED / 5 };
const ARRIVE = (SLOW.v0 * SLOW.v0) / (2 * SLOW.a), BRAKE = SLOW.v0 / SLOW.a;
export function travelled(t: number): number {
  const t0 = at(B.arrive), t1 = at(B.departs), d0 = SPEED * t0;
  if (t < t0) return SPEED * t;
  if (t < t0 + BRAKE) { const k = t - t0; return d0 + SLOW.v0 * k - 0.5 * SLOW.a * k * k; }
  if (t < t1) return d0 + ARRIVE;
  const tau = t - t1;
  return d0 + ARRIVE + 0.5 * PULL * tau * tau;
}
/** the train's speed, m/s */
export const speedAt = (t: number) => (travelled(t + 0.05) - travelled(t - 0.05)) / 0.1;
/** where the platform is, along the train (0: stopped at it) */
export const platformAt = (t: number) => SPEED * at(B.arrive) + ARRIVE - travelled(t);
/** where William stands on the platform, along the train when it stopped: outside his own window as
 * written; revised, five metres back along the platform from the doors he got off by */
const OFF_X = REVISED ? 0.4 : SEAT_W[0] + 0.1;

export interface State {
  boxes: Box[]; william: Pose | null; stranger: Pose; shot: number; platform: number; doors: number;
  /** where each man's head is (William's on the platform once he's off), for checking the framing */
  heads: { william: V3 | null; stranger: V3 };
}

export function state(t: number): State {
  const o: Box[] = [];
  const n = SHOTS[shotAt(t)].n;

  // the Stranger
  let S: Pose;
  if (n < B.stands || (n === B.stands && local(t, B.stands) < 0.55)) S = { x: SEAT_S0[0], z: -0.5, yaw: 0, sit: 1, walk: 0 };
  else if (n === B.stands) { const k = smooth((local(t, B.stands) - 0.55) / 0.45); S = { x: SEAT_S0[0] + 0.15 * k, z: -0.5, yaw: 0, sit: 1 - k, walk: 0 }; }
  else if (n === B.sits) S = path(S6, local(t, B.sits));
  else S = { x: SEAT_S[0], z: 0.5, yaw: 0, sit: 1, walk: 0 };
  if (n === B.leaves) { const u = local(t, B.leaves); S.aside = smooth((u - 0.22) / 0.12) * (1 - smooth((u - 0.62) / 0.12)); }
  if (n >= B.watchFrom && n <= B.talkTo) S.head = -0.22;
  if (n === B.doors) S.head = -0.05;

  // William
  let W: Pose | null;
  if (n < B.leaves) W = { x: SEAT_W[0], z: 1.05, yaw: 0, sit: 1, walk: 0, bow: n <= B.sits ? 1 : 0.3 };
  else if (n === B.leaves) W = path(W22, local(t, B.leaves));
  else if (n === B.doors) W = path(W23, local(t, B.doors));
  else W = null;
  if (W && n >= B.talkFrom && n <= B.talkTo) W.head = 0.42;
  if (W && n === B.sits && local(t, B.sits) > 0.8) W.head = 0.3;

  const sHead = figure(S, C.str, C.strHead, o);
  let wHead: V3 | null = W ? figure(W, C.will, C.willHead, o) : null;
  // (who is who from above: plan and orbit only)
  o.push(bx([S.x, 2.4, S.z], [0.34, 0.02, 0.34], C.strMark, 'mark', 1));
  if (W) o.push(bx([W.x, 2.4, W.z], [0.34, 0.02, 0.34], C.willMark, 'mark', 1));
  // the two other passengers, at the far end, backs to the front, heads down
  for (const z of [-1.05, 0.5]) figure({ x: xs(0) + 1.6, z, yaw: Math.PI, sit: 1, walk: 0, bow: 1 }, C.pass, C.passHead, o);

  // props
  const onW = (l: V3) => { const w = rotY(l, W!.yaw); return [W!.x + w[0], w[1], W!.z + w[2]] as V3; };
  const onS = (l: V3) => { const w = rotY(l, S.yaw); return [S.x + w[0], w[1], S.z + w[2]] as V3; };
  const u22 = n === B.leaves ? local(t, B.leaves) : n < B.leaves ? -1 : 2;
  if (W && u22 < 0.18) o.push(bx(onW([0.27, 0.8, 0]), [0.17, 0.03, 0.24], C.book, 'fig', 0, W.yaw));
  if (W && u22 < 0.3) o.push(bx([SEAT_W[0] + 0.52, 0.17, 1.05], [0.26, 0.34, 0.3], C.sack, 'fig'));
  else if (W) o.push(bx(onW([-0.2, 1.2, 0]), [0.14, 0.4, 0.3], C.sack, 'fig', 0, W.yaw));
  if (n === B.stands && local(t, B.stands) < 0.5) o.push(bx(onS([0.27, 0.8, 0]), [0.1, 0.025, 0.14], C.note, 'fig', 0, S.yaw));
  if (n === B.writes) o.push(bx(onS([0.27, 0.8, 0]), [0.2, 0.02, 0.14], C.note, 'fig', 0, S.yaw));
  if (n === B.sighs) o.push(bx(onS([0.22, 0.62, 0]), [0.1, 0.025, 0.14], C.note, 'fig', 0, S.yaw));

  // the doors on the platform side: open from William's going until the train departs
  const doors = n >= B.doors && n < B.departs ? smooth((t - at(B.doors)) / 1.0) * (1 - smooth((t - (at(B.departs) - 0.8)) / 0.8)) : 0;
  for (const side of [1, -1]) {
    const op = side === 1 ? doors : 0, z = side * WALL;
    o.push(bx([5.3 - 0.6 * op, 0.975, z], [0.6, 1.95, 0.06], C.door));
    o.push(bx([5.9 + 0.6 * op, 0.975, z], [0.6, 1.95, 0.06], C.door));
  }

  // outside: the platform, and William on it once he's off
  const px = platformAt(t);
  if (Math.abs(px) < 90) {
    o.push(bx([px, -0.6, 4.1], [70, 1.1, 4.6], C.slab, 'ext'));
    o.push(bx([px, 2.6, 7.3], [70, 5.4, 0.3], C.station, 'ext'));
    o.push(bx([px, -0.04, 1.95], [70, 0.02, 0.18], C.edge, 'ext'));
    o.push(bx([px, 6.4, 4.4], [70, 0.2, 9], C.roof, 'ext'));
    for (let k = -4; k <= 4; k++) {
      o.push(bx([px + k * 8, 3.2, 5.6], [0.35, 6.4, 0.35], C.pillar, 'ext'));
      o.push(bx([px + k * 8 + 4, 4.6, 3.4], [1.3, 0.08, 0.22], C.lamp, 'ext', 1));
    }
    o.push(bx([px - 4.5, 0.22, 5.4], [1.8, 0.44, 0.5], C.pillar, 'ext'));
    if (n > B.doors) {
      wHead = figure({ x: px + OFF_X, z: 2.75, yaw: -Math.PI / 2, sit: 0, walk: 0 }, C.will, C.willHead, o);
      o.push(bx([px + OFF_X, 2.4, 2.75], [0.34, 0.02, 0.34], C.willMark, 'mark', 1));
    }
  }

  // passing lights, front to back, slowing as the train pulls in
  if (n <= B.arrive || speedAt(t) > 0.5 && n < B.departs) {
    const d = travelled(t), L = 72, sp = 9;
    for (const side of [1, -1]) {
      if (side === 1 && px < 40) continue;
      for (let k = 0; k < 8; k++) {
        const x = ((((k * sp + (side > 0 ? 0 : 4.5) - d) % L) + L) % L) - L / 2 - 1;
        o.push(bx([x, 1.25 + 0.5 * ((k * 37) % 5) / 5, side * 4.2], [0.8, 0.2, 0.2], C.light, 'ext', 1));
      }
    }
  }
  return { boxes: o, william: W, stranger: S, shot: n, platform: px, doors, heads: { william: wHead, stranger: sHead } };
}

// ─── the cameras on the plan ───
export interface CamDef { eye: V3; target: V3; label: string }
export const CAMS: Record<string, CamDef> = {
  C1: { eye: [3.6, 1.8, 0.0], target: [-2.6, 0.95, 0.2], label: 'C1' },
  C2: { eye: [-0.05, 1.25, 0.78], target: [-1.4, 1.25, 0.78], label: 'C2' },
  C3: { eye: [-0.05, 1.24, 1.03], target: [-1.46, 1.24, 1.05], label: 'C3' },
  C4: { eye: [-0.05, 1.24, 0.52], target: [-1.46, 1.24, 0.5], label: 'C4' },
  C5: { eye: [-0.05, 1.22, 1.0], target: [-1.46, 1.27, 2.0], label: 'C5' },
  // (revised: the front bay's window seat, its lens against the glass, turned 70° back; as written: the Stranger's seat, straight out)
  C6: REVISED
    ? { eye: [3.4, 1.25, 1.25], target: [3.4 - 3 * Math.sin(1.22), 1.42, 1.25 + 3 * Math.cos(1.22)], label: 'C6' }
    : { eye: [-1.25, 1.32, 0.66], target: [-1.25, 1.5, 3.5], label: 'C6' },
  C7: { eye: [-2.0, 1.24, -0.5], target: [-3.26, 1.24, -0.5], label: 'C7' },
  // (revised only: over the aisle seat one bay forward, looking back at the bay, for William leaving)
  C8: { eye: [1.6, 1.6, -0.3], target: [-1.3, 1.45, 0.75], label: 'C8' },
  BOOK: { eye: [-0.3, 1.75, 1.05], target: [-1.13, 0.79, 1.05], label: 'insert' },
  NOTE: { eye: [-0.3, 1.75, 0.5], target: [-1.13, 0.79, 0.5], label: 'insert' },
};

/** the camera a shot uses at a point in it (the push-in moves) */
export function shotCam(i: number, u: number): { eye: V3; target: V3; mm: number } | null {
  const s = SHOTS[i];
  if (s.cam === 'BLACK') return null;
  const d = CAMS[s.cam];
  // the push-in (the ledger line: the one shot whose Camera column says so)
  if (/push-in/.test(s.camera)) {
    const k = smooth(clamp(u, 0, 1));
    return { eye: [lerp(d.eye[0], -0.7, k), lerp(d.eye[1], 1.25, k), lerp(d.eye[2], 0.51, k)], target: d.target, mm: s.mm };
  }
  return { eye: d.eye, target: d.target, mm: s.mm };
}
