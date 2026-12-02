/**
 * The carriage, the two men, the passengers and the props, blocked out in boxes, and where each
 * of them is at any moment of the film. Metres. +x is the direction of travel, +y up, +z William's
 * window (the platform side). Matches the carriage plan: four-seat bays, William in a forward-facing
 * window seat in the third bay, the Stranger one bay back across the aisle, doors at the front.
 */
import type { Box, Tag } from './gl';
import { SHOTS, STARTS, shotAt } from './shots';
import { REVISED } from './revisions';
import { PASSENGER, WALK, DARK } from './study';
import { MESHES, SEAT_GEO } from './meshes';
import { rig } from './rig';

/** which geometry: 2, the furniture as real forms (meshes.ts), unless `?geo=1` (or `__dialogueGeo`) asks for the
 * first, all boxes (the one the first plates and the first generations were made over) */
export const GEO: 1 | 2 = (() => {
  const g = (globalThis as { __dialogueGeo?: number }).__dialogueGeo;
  if (g === 1 || g === 2) return g;
  if (typeof location === 'undefined') return 2;
  return new URLSearchParams(location.search).get('geo') === '1' ? 1 : 2;
})();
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
  willFace: [0.5, 0.53, 0.6] as V3, strFace: [0.66, 0.5, 0.48] as V3, passFace: [0.42, 0.43, 0.44] as V3,
  book: [0.8, 0.65, 0.22] as V3, note: [0.42, 0.1, 0.14] as V3, sack: [0.22, 0.23, 0.25] as V3,
  slab: [0.46, 0.47, 0.45] as V3, edge: [0.86, 0.8, 0.42] as V3, pillar: [0.3, 0.31, 0.32] as V3,
  lamp: [1, 1, 0.95] as V3, roof: [0.16, 0.17, 0.18] as V3, light: [1, 0.97, 0.9] as V3, station: [0.6, 0.61, 0.59] as V3,
  table: [0.66, 0.66, 0.62] as V3, bracket: [0.5, 0.52, 0.52] as V3,
  farWin: [1, 0.8, 0.52] as V3, mast: [0.13, 0.14, 0.15] as V3,
  shell: [0.3, 0.32, 0.33] as V3, surround: [0.78, 0.79, 0.77] as V3, seal: [0.08, 0.08, 0.09] as V3,
  seam: [0.62, 0.64, 0.62] as V3, skirt: [0.2, 0.21, 0.22] as V3, cove: [0.88, 0.88, 0.85] as V3, rail: [0.7, 0.72, 0.73] as V3,
};

/**
 * What each box is, for the object-ID pass (the plates' `ids`): one flat colour per class, the same in every plate.
 * Our own palette, not a standard one: a box's class follows from its colour here, the glass from its tag.
 */
export const CLASSES: Record<string, { rgb: [number, number, number]; what: string }> = {
  floor: { rgb: [80, 50, 50], what: 'the carriage floor' },
  wall: { rgb: [120, 120, 120], what: 'walls, panels under and over the windows, window posts, the partition, end walls' },
  ceiling: { rgb: [120, 120, 80], what: 'the ceiling' },
  window: { rgb: [230, 230, 230], what: 'window glass (in the film: black at night, reflecting the carriage)' },
  door: { rgb: [8, 255, 51], what: 'the vestibule doors' },
  seat: { rgb: [204, 70, 3], what: 'seats: cushion, back, base' },
  table: { rgb: [255, 6, 82], what: 'the bay tables and their wall brackets' },
  rack: { rgb: [255, 184, 6], what: 'luggage racks: shelf, front rail, brackets' },
  'window-surround': { rgb: [190, 120, 255], what: 'the window surrounds: the moulded frame, the recess back to the glass, the rubber seal' },
  light: { rgb: [255, 255, 170], what: 'the ceiling light strips' },
  william: { rgb: [40, 90, 220], what: 'William: body and clothes' },
  'william-head': { rgb: [120, 180, 255], what: 'William: head' },
  stranger: { rgb: [150, 5, 61], what: 'the Stranger: body and clothes' },
  'stranger-head': { rgb: [255, 120, 160], what: 'the Stranger: head' },
  passenger: { rgb: [110, 110, 160], what: 'the other two passengers: bodies' },
  'passenger-head': { rgb: [180, 180, 220], what: 'the other two passengers: heads' },
  'william-face': { rgb: [0, 230, 255], what: 'William: the front of his face (a nose block, so which way he faces is unmistakable)' },
  'stranger-face': { rgb: [255, 0, 200], what: 'the Stranger: the front of his face (a nose block)' },
  'passenger-face': { rgb: [140, 140, 255], what: 'the other passengers: the fronts of their faces' },
  book: { rgb: [255, 220, 0], what: 'William’s paperback' },
  notebook: { rgb: [255, 90, 0], what: 'the Stranger’s notebook' },
  rucksack: { rgb: [0, 140, 140], what: 'William’s rucksack' },
  platform: { rgb: [160, 150, 100], what: 'the platform at Waverley' },
  'platform-edge': { rgb: [200, 255, 0], what: 'the platform’s edge line' },
  station: { rgb: [90, 60, 120], what: 'the station: back wall, pillars, roof, bench' },
  'station-light': { rgb: [255, 230, 230], what: 'the station’s lamps' },
  'exterior-light': { rgb: [255, 200, 120], what: 'lights passing outside' },
  'distant-window': { rgb: [255, 150, 40], what: 'lit windows far off (the passenger study)' },
  mast: { rgb: [60, 70, 40], what: 'the line’s masts passing close outside (the passenger study)' },
};
const CLASS_OF = new Map<V3, string>([
  [C.floor, 'floor'], [C.wall, 'wall'], [C.panel, 'wall'], [C.post, 'wall'], [C.ceil, 'ceiling'], [C.door, 'door'],
  [C.cushion, 'seat'], [C.back, 'seat'], [C.base, 'seat'], [C.shell, 'seat'], [C.table, 'table'], [C.bracket, 'table'], [C.rack, 'rack'], [C.rail, 'rack'], [C.strip, 'light'],
  [C.surround, 'window-surround'], [C.seal, 'window-surround'], [C.seam, 'wall'], [C.skirt, 'wall'], [C.cove, 'ceiling'],
  [C.will, 'william'], [C.willHead, 'william-head'], [C.str, 'stranger'], [C.strHead, 'stranger-head'],
  [C.pass, 'passenger'], [C.passHead, 'passenger-head'], [C.willFace, 'william-face'], [C.strFace, 'stranger-face'], [C.passFace, 'passenger-face'], [C.book, 'book'], [C.note, 'notebook'], [C.sack, 'rucksack'],
  [C.slab, 'platform'], [C.edge, 'platform-edge'], [C.pillar, 'station'], [C.station, 'station'], [C.roof, 'station'],
  [C.lamp, 'station-light'], [C.light, 'exterior-light'], [C.farWin, 'distant-window'], [C.mast, 'mast'],
]);
/** a box's class (marks, which only plan and orbit draw, have none) */
export const classOf = (b: Box): string | null => (b.tag === 'glass' ? 'window' : b.tag === 'mark' ? null : CLASS_OF.get(b.col) ?? null);

const bx = (c: V3, s: V3, col: V3, tag: Tag = 'int', e = 0, yaw = 0): Box => ({ c, s, col, tag, e, yaw });

// ─── the carriage, built once ───
function seat(x0: number, side: number, window: boolean, forward: boolean, out: Box[]) {
  const z = side * (window ? 1.05 : 0.5);
  const cx = forward ? x0 + 0.35 : x0 + 1.55, bxx = forward ? x0 + 0.05 : x0 + 1.85;
  out.push(bx([cx, 0.2, z], [0.44, 0.4, 0.44], C.base));
  out.push(bx([cx, 0.45, z], [0.5, 0.1, 0.48], C.cushion));
  out.push(bx([bxx, 0.85, z], [0.1, 0.8, 0.48], C.back));
}

/** an instance of a mesh at an origin and yaw; its centre and size are its bounds in the world, for the CPU's tests */
function inst(mesh: string, at: V3, yaw: number, col: V3, tag: Tag = 'int'): Box {
  const m = MESHES[mesh], c = Math.cos(yaw), s = Math.sin(yaw);
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const x of [m.min[0], m.max[0]]) for (const y of [m.min[1], m.max[1]]) for (const z of [m.min[2], m.max[2]]) {
    const w: V3 = [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c];
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], w[i]); hi[i] = Math.max(hi[i], w[i]); }
  }
  return { c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], s: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], col, tag, e: 0, yaw, mesh, at };
}

/** the second geometry's seat: base, cushion, shell and pad, facing +x (forward) or −x */
function seatForms(x0: number, side: number, window: boolean, forward: boolean, out: Box[]) {
  const z = side * (window ? 1.05 : 0.5), at: V3 = [forward ? x0 + 0.35 : x0 + 1.55, 0, z], yaw = forward ? 0 : Math.PI;
  out.push(inst('seat-base', at, yaw, C.base), inst('seat-cushion', at, yaw, C.cushion), inst('seat-shell', at, yaw, C.shell), inst('seat-pad', at, yaw, C.back));
}

export function carriage(): Box[] {
  if (GEO === 2) return carriage2();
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
  // a table in every bay, between the facing pairs: from the wall to the aisle seat's edge, knees under it
  for (let b = 0; b < 5; b++) for (const side of [1, -1]) {
    o.push(bx([xs(b) + 0.95, 0.705, side * 0.815], [0.4, 0.03, 1.07], C.table));
    o.push(bx([xs(b) + 0.95, 0.56, side * 1.3], [0.24, 0.26, 0.06], C.bracket));
  }
  return o;
}

/** the carriage in its second geometry: the shell as before, the furniture and fittings as real forms */
function carriage2(): Box[] {
  const o: Box[] = [];
  o.push(bx([0.25, -0.05, 0], [12.6, 0.1, 2.9], C.floor));
  o.push(bx([0.25, 2.16, 0], [12.6, 0.1, 2.9], C.ceil, 'ceil'));
  o.push(bx([-6.05, 1.05, 0], [0.1, 2.2, 2.9], C.wall));
  o.push(bx([6.55, 1.05, 0], [0.1, 2.2, 2.9], C.wall));
  for (const side of [1, -1]) {
    const z = side * WALL, yaw = side === 1 ? 0 : Math.PI;
    o.push(bx([-0.95, 0.425, z], [10.1, 0.85, 0.1], C.panel));
    o.push(bx([-0.95, 1.93, z], [10.1, 0.36, 0.1], C.wall));
    o.push(bx([-5.8, 1.3, z], [0.4, 0.9, 0.1], C.post));
    for (let b = 1; b <= 5; b++) o.push(bx([xs(b), 1.3, z], [0.3, 0.9, 0.1], C.post));
    // (the glass in the middle of the wall's thickness, at the back of the surround's recess)
    for (let b = 0; b < 5; b++) {
      o.push({ ...bx([xs(b) + BAY / 2, 1.3, z], [BAY - 0.3, 0.9, 0.01], [0, 0, 0], 'glass'), side });
      o.push(inst('window-surround', [xs(b) + BAY / 2, 0, 0], yaw, C.surround), inst('window-seal', [xs(b) + BAY / 2, 0, 0], yaw, C.seal));
    }
    // (the lower panels' seams, at each window post, and the skirting)
    for (let b = 0; b <= 5; b++) o.push(bx([b === 0 ? -5.6 : xs(b), 0.42, side * 1.347], [0.008, 0.76, 0.004], C.seam));
    o.push(bx([-0.95, 0.045, side * 1.345], [10.1, 0.09, 0.012], C.skirt));
    o.push(inst('cove', [0, 0, 0], yaw, C.cove, 'ceil'));
    o.push(bx([4.55, 1.05, z], [0.9, 2.1, 0.1], C.wall));
    o.push(bx([6.35, 1.05, z], [0.3, 2.1, 0.1], C.wall));
    o.push(bx([5.6, 2.03, z], [1.2, 0.16, 0.1], C.wall));
    o.push(bx([4.1, 1.05, side * 0.925], [0.08, 2.1, 0.95], C.wall));
    // racks: a thin shelf, a front rail, a bracket at each post
    o.push(bx([-0.95, 1.85, side * 1.17], [10, 0.022, 0.4], C.rack, 'ceil'));
    o.push(inst('rack-rail', [-0.95, 1.865, side * 0.975], 0, C.rail, 'ceil'));
    for (const x of [-5.55, xs(1), xs(2), xs(3), xs(4), 3.95]) o.push(inst('rack-bracket', [x, 0, 0], yaw, C.rail, 'ceil'));
    o.push(bx([-0.95, 2.09, side * 0.45], [10, 0.03, 0.12], C.strip, 'ceil', 1));
  }
  o.push(bx([4.1, 2.02, 0], [0.08, 0.16, 0.9], C.wall));
  for (let b = 0; b < 5; b++) for (const side of [1, -1]) for (const w of [true, false]) {
    seatForms(xs(b), side, w, true, o); seatForms(xs(b), side, w, false, o);
  }
  for (let b = 0; b < 5; b++) for (const side of [1, -1]) {
    const yaw = side === 1 ? 0 : Math.PI;
    o.push(inst('table-top', [xs(b) + 0.95, 0, side * 0.815], yaw, C.table), inst('table-bracket', [xs(b) + 0.95, 0, side * 0.815], yaw, C.bracket));
  }
  return o;
}

// ─── figures ───
export interface Pose { x: number; z: number; yaw: number; sit: number; walk: number; aside?: number; head?: number; bow?: number;
  /** the ride: how far the head sways across the carriage (world z, metres), the shoulders a little less */
  sway?: number;
  /** what his hands hold (rig.ts) */
  holds?: 'book' | 'notebook' | 'notebook-open' | 'notebook-low' }

/** a posed figure: where its head is, and its joints in the OpenPose COCO-18 order (nose, neck, right shoulder,
 * elbow, wrist, left shoulder, elbow, wrist, right hip, knee, ankle, left hip, knee, ankle, right eye, left eye,
 * right ear, left ear), worked out from its boxes. Its right is local +z (it faces +x). */
export interface Figure { head: V3; joints: V3[]; /** which way the face points (unit, horizontal) */ faces: V3 }
/** each head's face: a nose block on the front of it, so a head that is otherwise a cube says which way it faces */
const FACE = new Map<V3, V3>([[C.willHead, C.willFace], [C.strHead, C.strFace], [C.passHead, C.passFace]]);

/** each man's standing height, by his colours: William 1.78 m, the Stranger 1.81, the passengers 1.75 */
const HEIGHT = new Map<V3, number>([[C.will, 1.78], [C.str, 1.81], [C.pass, 1.75]]);
/** a figure, posed: the rig (rig.ts) builds him, his boxes go into the scene */
export function figure(p: Pose, body: V3, head: V3, out: Box[]): Figure {
  const r = rig(p, { body, head, face: FACE.get(head) ?? head, prop: p.holds === 'book' ? C.book : C.note, height: HEIGHT.get(body) ?? 1.78 });
  out.push(...r.boxes);
  return { head: r.head, joints: r.joints, faces: r.faces };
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
  /** the Stranger's eyes on William: from his first question once he's seated (revised; as written, from 10) */
  watchFrom: REVISED ? 7 : 10,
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

// (the table fills the bay between the facing seats, so nobody walks through it: the Stranger stops in the aisle
// beside his seat, turns to the window and lowers himself in sideways; William stands in the gap between his seat
// and the table and edges out along it, past the Stranger's knees)
const S6: Key[] = [
  { u: 0, x: SEAT_S0[0] + 0.15, z: -0.5, yaw: 0, sit: 0 },
  { u: 0.12, x: SEAT_S0[0] + 0.3, z: -0.08, yaw: -1.2, sit: 0 },
  { u: 0.2, x: SEAT_S0[0] + 0.55, z: 0, yaw: 0, sit: 0 },
  { u: 0.62, x: SEAT_S[0] + 0.15, z: 0, yaw: 0, sit: 0 },
  { u: 0.72, x: SEAT_S[0] + 0.12, z: 0.05, yaw: -Math.PI / 2, sit: 0 },
  { u: 0.84, x: SEAT_S[0] + 0.05, z: 0.3, yaw: -Math.PI / 2, sit: 0.35 },
  { u: 1, x: SEAT_S[0], z: 0.5, yaw: 0, sit: 1 },
];
const W22: Key[] = [
  { u: 0, x: SEAT_W[0], z: 1.05, yaw: 0, sit: 1 },
  { u: 0.1, x: SEAT_W[0], z: 1.05, yaw: 0, sit: 1 },
  { u: 0.25, x: SEAT_W[0] + 0.2, z: 1.05, yaw: 0, sit: 0 },
  { u: 0.35, x: SEAT_W[0] + 0.2, z: 0.95, yaw: Math.PI / 2, sit: 0 },
  { u: 0.62, x: SEAT_W[0] + 0.2, z: 0.05, yaw: Math.PI / 2, sit: 0 },
  { u: 0.72, x: SEAT_W[0] + 0.4, z: 0, yaw: 0, sit: 0 },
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
const SPEED = 18, PULL = PASSENGER ? WALK.pull : 0.25;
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

/** where our window is in the study's ending (the camera's, aboard): along the train */
export const STUDY_WINDOW_X = xs(2) + BAY / 2;
const rotYAt = (p: Pose, l: V3): V3 => { const w = rotY(l, p.yaw); return [p.x + w[0], w[1], p.z + w[2]]; };
/** how dark it is outside in the study's opening (0-1), for the reflections: the darker stretch, eased in and out */
export function studyDark(t: number): number {
  if (!PASSENGER || SHOTS[shotAt(t)].n !== 1) return 0;
  const x = t - at(1);
  return smooth((x - DARK.from) / 1.5) * (1 - smooth((x - DARK.to + 1.5) / 1.5));
}

export interface State {
  boxes: Box[]; william: Pose | null; stranger: Pose; shot: number; platform: number; doors: number;
  /** where each man's head is (William's on the platform once he's off), for checking the framing */
  heads: { william: V3 | null; stranger: V3 };
  /** everyone in the scene, posed: their heads and joints (for the pose pass and the plates' keypoints) */
  figures: { who: 'william' | 'stranger' | 'passenger'; head: V3; joints: V3[]; faces: V3 }[];
}

/** the scene at `t`; `empty` leaves out the people, their props and the lights passing outside (the set alone) */
/** the film's options: the two other passengers are left out (the director's call, after the audit: grey boxes in
 * every wide, and no card for them); `?passengers=1` puts them back */
export const WORLD = { passengers: false };

export function state(t: number, { empty = false }: { empty?: boolean } = {}): State {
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
  // (the insert: he goes back to the top of the page and starts again, his head down to it)
  if (W && n === 14) W.head = 0;
  if (W && n === B.sits && local(t, B.sits) > 0.76) W.head = 0.3;

  // the ride: seated or standing, a man sways across the carriage with it, a centimetre at the head at speed, each
  // at his own phase (the body lags the floor)
  const ride = clamp(speedAt(t) / SPEED, 0, 1), sway = (ph: number) => ride * (0.007 * Math.sin(2 * Math.PI * 0.83 * t + ph) + 0.003 * Math.sin(2 * Math.PI * 1.37 * t + 2 * ph));
  S.sway = sway(0.9);
  if (W) W.sway = sway(2.3);
  // (what the hands hold: William's book until he packs it in 22; the Stranger's notebook as he pockets it in 5, opens it
  // on his knee to write in 24 and lowers it in 25)
  const u22h = n === B.leaves ? local(t, B.leaves) : n < B.leaves ? -1 : 2;
  if (W && u22h < 0.18) W.holds = 'book';
  if (n === B.stands && local(t, B.stands) < 0.5) S.holds = 'notebook';
  if (n === B.writes) S.holds = 'notebook-open';
  if (n === B.sighs) S.holds = 'notebook-low';
  const figures: State['figures'] = [];
  const sFig = figure(S, C.str, C.strHead, o), sHead = sFig.head;
  figures.push({ who: 'stranger', ...sFig });
  const wFig = W ? figure(W, C.will, C.willHead, o) : null;
  let wHead: V3 | null = wFig?.head ?? null;
  if (wFig) figures.push({ who: 'william', ...wFig });
  // (who is who from above: plan and orbit only)
  o.push(bx([S.x, 2.4, S.z], [0.34, 0.02, 0.34], C.strMark, 'mark', 1));
  if (W) o.push(bx([W.x, 2.4, W.z], [0.34, 0.02, 0.34], C.willMark, 'mark', 1));
  // the two other passengers, at the far end, backs to the front, heads down
  if (WORLD.passengers) for (const z of [-1.05, 0.5]) figures.push({ who: 'passenger', ...figure({ x: xs(0) + 1.6, z, yaw: Math.PI, sit: 1, walk: 0, bow: 1 }, C.pass, C.passHead, o) });

  // props
  const onW = (l: V3) => { const w = rotY(l, W!.yaw); return [W!.x + w[0], w[1], W!.z + w[2]] as V3; };
  const onS = (l: V3) => { const w = rotY(l, S.yaw); return [S.x + w[0], w[1], S.z + w[2]] as V3; };
  const u22 = n === B.leaves ? local(t, B.leaves) : n < B.leaves ? -1 : 2;

  if (W && u22 < 0.3) o.push(bx([SEAT_W[0] + 0.52, 0.17, 1.05], [0.26, 0.34, 0.3], C.sack, 'fig'));
  else if (W) o.push(bx(onW([-0.2, 1.2, 0]), [0.14, 0.4, 0.3], C.sack, 'fig', 0, W.yaw));

  // the doors on the platform side: open from William's going until the train departs
  const doors = n >= B.doors && n < B.departs ? smooth((t - at(B.doors)) / 1.0) * (1 - smooth((t - (at(B.departs) - 0.8)) / 0.8)) : 0;
  for (const side of [1, -1]) {
    const op = side === 1 ? doors : 0, z = side * WALL;
    o.push(bx([5.3 - 0.6 * op, 0.975, z], [0.6, 1.95, 0.06], C.door));
    o.push(bx([5.9 + 0.6 * op, 0.975, z], [0.6, 1.95, 0.06], C.door));
  }

  // outside: the platform, and William on it once he's off
  const px = platformAt(t);
  // (the study: a platform long enough to walk along and to be left on, running 160 m back from the doors)
  const PL = PASSENGER ? 200 : 70, PC = PASSENGER ? -65 : 0, K0 = PASSENGER ? -20 : -4;
  if (Math.abs(px) < (PASSENGER ? 260 : 90)) {
    o.push(bx([px + PC, -0.6, 4.1], [PL, 1.1, 4.6], C.slab, 'ext'));
    o.push(bx([px + PC, 2.6, 7.3], [PL, 5.4, 0.3], C.station, 'ext'));
    o.push(bx([px + PC, -0.04, 1.95], [PL, 0.02, 0.18], C.edge, 'ext'));
    o.push(bx([px + PC, 6.4, 4.4], [PL, 0.2, 9], C.roof, 'ext'));
    for (let k = K0; k <= 4; k++) {
      o.push(bx([px + k * 8, 3.2, 5.6], [0.35, 6.4, 0.35], C.pillar, 'ext'));
      o.push(bx([px + k * 8 + 4, 4.6, 3.4], [1.3, 0.08, 0.22], C.lamp, 'ext', 1));
    }
    o.push(bx([px - 4.5, 0.22, 5.4], [1.8, 0.44, 0.5], C.pillar, 'ext'));
    if (n > B.doors) {
      // (the study: already walking along the platform, the way the train goes, at an ordinary pace)
      const along = PASSENGER ? STUDY_WINDOW_X + WALK.behindAtDeparture + WALK.pace * (t - at(B.departs)) : OFF_X;
      const wp: Pose = PASSENGER ? { x: px + along, z: WALK.out, yaw: 0, sit: 0, walk: along * 7 } : { x: px + OFF_X, z: 2.75, yaw: -Math.PI / 2, sit: 0, walk: 0 };
      if (PASSENGER) o.push(bx(rotYAt(wp, [-0.2, 1.2, 0]), [0.14, 0.4, 0.3], C.sack, 'fig'));
      const f = figure(wp, C.will, C.willHead, o);
      wHead = f.head; figures.push({ who: 'william', ...f });
      o.push(bx([wp.x, 2.4, wp.z], [0.34, 0.02, 0.34], C.willMark, 'mark', 1));
    }
  }

  // (the study's opening: a row of distant lit windows that stays with us, the line's masts passing close, and a darker
  // stretch without the near lights, in which the carriage shows more clearly in the glass)
  const darkNow = PASSENGER && n === 1 && t - at(1) > DARK.from && t - at(1) < DARK.to;
  if (PASSENGER && n <= B.arrive && !empty) {
    const d = travelled(t);
    for (const side of [1, -1]) {
      // (terraces off across the fields: 16 houses to a row, 2 floors, most windows lit, rows 70-130 m out, one passing
      // about every 8 s and each in view for longer than that; repeating every 600 m)
      for (let r = 0; r < 4; r++) {
        const zr = side * (70 + 30 * ((r * 2 + (side > 0 ? 1 : 0)) % 3)), x0 = ((((r * 150 + (side > 0 ? 0 : 75) - d) % 600) + 600) % 600) - 300;
        for (let k = 0; k < 16; k++) for (let fl = 0; fl < 2; fl++) {
          if (((r * 7 + k * 3 + fl * 5) % 5) === 0) continue;
          o.push(bx([x0 + k * 6, 2.5 + fl * 2.8, zr], [2.2, 1.5, 0.2], C.farWin, 'ext', 1));
        }
      }
      // (masts every 50 m, 3.6 m out: a dark shape passing about every 3 s at speed)
      for (let k = 0; k < 5; k++) { const x = ((((k * 50 - d) % 250) + 250) % 250) - 125; o.push(bx([x, 3, side * 3.6], [0.3, 6, 0.3], C.mast, 'ext')); }
    }
  }
  // passing lights, front to back, slowing as the train pulls in
  if (!darkNow && (n <= B.arrive || speedAt(t) > 0.5 && n < B.departs)) {
    const d = travelled(t), L = 72, sp = 9;
    for (const side of [1, -1]) {
      if (side === 1 && px < 40) continue;
      for (let k = 0; k < 8; k++) {
        const x = ((((k * sp + (side > 0 ? 0 : 4.5) - d) % L) + L) % L) - L / 2 - 1;
        o.push(bx([x, 1.25 + 0.5 * ((k * 37) % 5) / 5, side * 4.2], [0.8, 0.2, 0.2], C.light, 'ext', 1));
      }
    }
  }
  const boxes = empty ? o.filter((b) => b.tag !== 'fig' && b.tag !== 'mark' && !(b.tag === 'ext' && b.col === C.light)) : o;
  return { boxes, william: W, stranger: S, shot: n, platform: px, doors, heads: { william: wHead, stranger: sHead }, figures: empty ? [] : figures };
}

// ─── landmarks: named points of the set, for measuring where a generated picture puts them ───
/**
 * The bay William and the Stranger sit in, by its corners: the table top's four, the window's four, and the tops of
 * the two seat backs either side of the table (their outer corners, and the division between the pair). `rear` is
 * toward the back of the train (−x), `front` toward the doors; `wall` and `aisle` the table's two ends.
 */
export const LANDMARKS: { name: string; p: V3 }[] = (() => {
  // (in the second geometry the corners are rounded: a corner's landmark is its arc's middle, the point a hand marks)
  const tc = GEO === 2 ? 0.04 * (1 - Math.SQRT1_2) : 0, wc = GEO === 2 ? 0.09 * (1 - Math.SQRT1_2) : 0;
  const x0 = xs(2), tr = x0 + 0.75 + tc, tf = x0 + 1.15 - tc, ty = 0.72, wr = xs(2) + 0.15 + wc, wf = xs(3) - 0.15 - wc;
  const fwd = GEO === 2 ? x0 + 0.35 + SEAT_GEO.backTopX + 0.03 : x0 + 0.1, back = GEO === 2 ? x0 + 1.55 - SEAT_GEO.backTopX - 0.03 : x0 + 1.8, top = 1.25;
  return [
    { name: 'table, aisle-rear corner', p: [tr, ty, 0.28 + tc] }, { name: 'table, aisle-front corner', p: [tf, ty, 0.28 + tc] },
    { name: 'table, wall-rear corner', p: [tr, ty, 1.35 - tc] }, { name: 'table, wall-front corner', p: [tf, ty, 1.35 - tc] },
    { name: 'window, top-rear corner', p: [wr, 1.75 - wc, 1.36] }, { name: 'window, top-front corner', p: [wf, 1.75 - wc, 1.36] },
    { name: 'window, bottom-rear corner', p: [wr, 0.85 + wc, 1.36] }, { name: 'window, bottom-front corner', p: [wf, 0.85 + wc, 1.36] },
    { name: 'William’s seat back, top, window corner', p: [fwd, top, 1.29] }, { name: 'William and the Stranger’s seat backs, top, between them', p: [fwd, top, 0.775] },
    { name: 'the Stranger’s seat back, top, aisle corner', p: [fwd, top, 0.26] },
    { name: 'facing seat backs, top, window corner', p: [back, top, 1.29] }, { name: 'facing seat backs, top, between them', p: [back, top, 0.775] },
    { name: 'facing seat backs, top, aisle corner', p: [back, top, 0.26] },
  ];
})();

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
  // (the inserts from the reader's own eyes, a little above and in front of them: the book is held up to his face,
  // so from the facing seat it would show its cover: over his right shoulder, clear of his head however far he bows it;
  // the notebook lies open on the Stranger's knee, seen from just in front of his face)
  BOOK: { eye: [-1.21, 1.46, 1.31], target: [-1.04, 1.02, 1.05], label: 'insert' },
  NOTE: { eye: [-1.18, 1.45, 0.52], target: [-1.2, 0.626, 0.585], label: 'insert' },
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
