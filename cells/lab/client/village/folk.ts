/**
 * The folk: a few people, out and about. Each lives behind some door. They come out, go along the lanes and the steps to
 * another door or to an edge with something to see, stop there a while, and go in again.
 *
 * - **Where they can go** comes from the ways (ways.ts `walk`): nobody's ever anywhere there's no lane, or stair, or floor.
 * - **How they pass**: each keeps a little to their own right, so two who meet go by each other; and nobody walks into whoever's in front.
 * - **When you build**, those whose way is still there go on along it. The others find another, or if they're left with
 *   nowhere to stand, they're gone, and somebody else comes out of a door.
 *
 * Nothing's drawn here: it's only where everybody is (`people`) and how far each door stands open. A cell is centred on whole
 * numbers, as on the page; lengths are in cells, and a cell is three metres.
 */
import { SIDES } from '../blocks/courts';
import { key, unkey } from '../blocks/world';
import { rng, type Rand, type V3 } from './kit';
import type { Walk } from './ways';

/** how fast people stroll, cells a second; how far to their own right they keep; how far a step takes them */
const PACE = 0.34, RIGHT = 0.13, STRIDE = 0.21;
/** how far apart the points of a path are; how near you may come to whoever's in front */
const STEP = 0.06, NEAR = 0.3;
/** a door: the middle of its sill, which way it faces, how wide and high it is, and how far it's open */
export type Door = { o: V3; d: V3; w: number; h: number; open: number };
export type Person = {
  /** where they stand; which way they face; how far through their stride they are, and how much they swing (0 standing) */
  p: V3; yaw: number; stride: number; swing: number;
  /** how tall, against a grown person; how much of them there is (they come and go in a blink, if their floor's taken away) */
  size: number; here: number;
  /** what they look like: which figure, and a number to dress them by */
  who: number; dress: number;
  doing: 'in' | 'walk' | 'stand'; wait: number; cell: number; path: Path | null; s: number; v: number; face: number; spot: number; to: number; home: number;
};
/** a path: points a little apart (x, y, z each), the cell each is in, which way it goes there; does it start at a door, and end at one */
type Path = { at: Float32Array; cells: number[]; yaw: Float32Array; n: number; out: number; into: number; end: number; face: number };
/** how many live here, for its doors; and the most */
const SHARE = 0.75, MOST = 12;
const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI, yawOf = (x: number, z: number) => Math.atan2(x, z);
/** round towards a way to face, no faster than so much a second */
const turn = (q: Person, to: number, dt: number, most: number) => { const a = wrap(to - q.yaw) * Math.min(1, dt * 9); q.yaw += Math.max(-most * dt, Math.min(most * dt, a)); };

export class Folk {
  people: Person[] = []; doors: Door[] = [];
  /** how busy it is (0 to 1): how many of them are out at once */
  busy = 1;
  private R: Rand; private links = new Map<number, number[]>(); private flights = new Map<string, { cells: Walk['flights'][number]['cells'] }>(); private stairs = new Map<string, Array<[number, number]>>();
  private looks: Walk['looks'] = []; private step0 = new Map<number, number[]>();
  constructor(seed = 7) { this.R = rng(seed); }

  /** the place as it is now: where you can walk, and its doors */
  set(w: Walk | null, doors: Array<Omit<Door, 'open'>>) {
    const was = new Map(this.doors.map((d) => [d.o.join(), d.open])); this.links.clear(); this.flights.clear(); this.stairs.clear(); this.step0.clear(); this.looks = w?.looks ?? []; this.doors = [];
    if (w) {
      for (const c of w.cells) this.links.set(key(...c), []);
      for (const [k, l] of this.links) { const [x, y, z] = unkey(k); for (const [dx, dz] of SIDES) { const n = key(x + dx, y, z + dz); if (this.links.has(n)) l.push(n); } }
      for (const f of w.flights) {
        const a = key(...f.from), b = key(...f.to); if (!this.links.has(a) || !this.links.has(b)) continue;
        this.links.get(a)!.push(b); this.links.get(b)!.push(a); this.flights.set(`${a},${b}`, { cells: f.cells }); this.flights.set(`${b},${a}`, { cells: [...f.cells].reverse() });
        for (const [x, y, z, up] of f.cells) { const c = `${x},${z}`; (this.stairs.get(c) ?? this.stairs.set(c, []).get(c)!).push([y, up]); }
      }
      for (const d of doors) { const k = this.cellOf(d); if (!this.links.has(k)) continue; (this.step0.get(k) ?? this.step0.set(k, []).get(k)!).push(this.doors.length); this.doors.push({ ...d, open: was.get(d.o.join()) ?? 0 }); }
    }
    const many = this.doors.length ? Math.max(1, Math.min(MOST, Math.round(this.doors.length * SHARE))) : 0;
    while (this.people.length < many) this.people.push(this.someone());
    for (const q of this.people) this.settle(q);
    // (fewer live here now: those who're in go first)
    while (this.people.length > many) { const i = this.people.findIndex((q) => q.doing === 'in'); this.people.splice(i < 0 ? this.people.length - 1 : i, 1); }
  }
  private cellOf(d: Omit<Door, 'open'>) { return key(Math.round(d.o[0] + d.d[0] * 0.5), Math.round(d.o[1] + 0.45), Math.round(d.o[2] + d.d[2] * 0.5)); }
  private someone(): Person {
    const { R } = this, home = Math.floor(R() * this.doors.length);
    return { p: [0, 0, 0], yaw: 0, stride: R() * 6, swing: 0, size: R() < 0.16 ? 0.68 : 0.95 + R() * 0.1, here: 1, who: Math.floor(R() * 4), dress: Math.floor(R() * 1e6), doing: 'in', wait: 1 + R() * 14, cell: this.doors[home] ? this.cellOf(this.doors[home]) : 0, path: null, s: 0, v: 0, face: 0, spot: -1, to: -1, home };
  }
  /** is a place in the cell it's said to be in? (A sill's in the wall, so that takes a door: and doors move, as a house is built on) */
  private within(k: number, x: number, y: number, z: number) { const [a, , c] = unkey(k); return (Math.round(x) === a && Math.round(z) === c) || this.doors.some((d) => Math.hypot(d.o[0] - x, d.o[2] - z) < 0.42 && Math.abs(d.o[1] - y) < 0.12); }
  /** the place has changed under someone: on, by another way, or gone */
  private settle(q: Person) {
    const n = this.doors.length; if (q.home >= n) q.home = n ? Math.floor(this.R() * n) : 0;
    if (q.doing === 'in') { q.cell = n ? this.cellOf(this.doors[q.home]) : 0; return; }
    if (q.path) {
      const { path } = q, from = Math.floor(q.s / STEP), good = (k: number) => this.links.has(k) || (() => { const [x, y, z] = unkey(k); return (this.stairs.get(`${x},${z}`) ?? []).some(([b]) => b === y); })();
      let whole = true; for (let i = from; i < path.n && whole; i++) whole = good(path.cells[i]) && this.within(path.cells[i], path.at[i * 3], path.at[i * 3 + 1], path.at[i * 3 + 2]) && ((path.out >= 0 && i < 0.6 / STEP) || (path.into > 0 && i > path.n - 1 - 0.6 / STEP) || Math.abs(this.floor(path.at[i * 3], path.at[i * 3 + 2], path.at[i * 3 + 1]) - path.at[i * 3 + 1]) < 0.08);
      const d = path.end < 0 ? -2 : this.doors.findIndex((e) => Math.hypot(e.o[0] - path.at[path.n * 3 - 3], e.o[2] - path.at[path.n * 3 - 1]) < 0.3); if (whole && d !== -1) { if (d >= 0) path.end = d; path.out = -1; return; }
      q.cell = path.cells[Math.min(from, path.n - 1)];
    }
    q.path = null; q.spot = -1;
    // (they may have been on steps that are a floor now)
    const held = this.links.has(q.cell) && Math.abs(unkey(q.cell)[1] - 0.5 - q.p[1]) < 0.1 && this.within(q.cell, ...q.p);
    if (held && (q.doing === 'stand' || this.leave(q, [...q.p]))) return;
    q.here = 0; q.doing = 'in'; q.wait = 2 + this.R() * 8; q.cell = n ? this.cellOf(this.doors[q.home]) : 0;
  }

  /** the cells from one to another, by the shortest way; the stairs' among them */
  private route(a: number, b: number): Array<[number, number, number, number]> | null {
    const by = new Map<number, number>([[a, a]]), list = [a];
    for (let n = 0; n < list.length && !by.has(b); n++) for (const k of this.links.get(list[n]) ?? []) if (!by.has(k)) { by.set(k, list[n]); list.push(k); }
    if (!by.has(b)) return null;
    const keys = [b]; while (keys[0] !== a) keys.unshift(by.get(keys[0])!);
    const out: Array<[number, number, number, number]> = []; keys.forEach((k, i) => { const f = i ? this.flights.get(`${keys[i - 1]},${k}`) : undefined; if (f) out.push(...f.cells); out.push([...unkey(k), -2]); });
    return out;
  }
  /** how high the floor is at a place, near a height: a floor's, a landing's, or somewhere up the steps */
  private floor(x: number, z: number, near: number): number {
    const a = Math.round(x), c = Math.round(z); let best = near, d = Infinity;
    for (const [y, up] of this.stairs.get(`${a},${c}`) ?? []) { const [dx, dz] = up < 0 ? [0, 0] : SIDES[up], h = y - 0.5 + (up < 0 ? 0 : Math.min(1, Math.max(0, 0.54 + (x - a) * dx + (z - c) * dz))); if (Math.abs(h - near) < d) { d = Math.abs(h - near); best = h; } }
    for (const y of [Math.round(near + 0.5), Math.floor(near + 0.5), Math.ceil(near + 0.5)]) if (this.links.has(key(a, y, c)) && Math.abs(y - 0.5 - near) < d) { d = Math.abs(y - 0.5 - near); best = y - 0.5; }
    return best;
  }
  /** a path through some cells, from a place (or out of a door) to a place (or in at one): corners rounded, and kept a little to the right */
  private lay(cells: Array<[number, number, number, number]>, from: V3 | Door, to: V3 | Door, face: number): Path {
    const mid = cells.slice(1, -1).map(([x, y, z, up]) => [x, y - 0.5 + (up >= 0 ? 0.5 : 0), z] as V3), y0 = cells[0][1] - 0.5, y1 = cells[cells.length - 1][1] - 0.5, sill = (d: Door, n: number, y: number): V3 => [d.o[0] + d.d[0] * n, y, d.o[2] + d.d[2] * n];
    let pts: V3[] = ['d' in from ? sill(from, 0.3, y0) : from, ...mid, 'd' in to ? sill(to, 0.3, y1) : to];
    for (let n = 0; n < 3 && pts.length > 2; n++) { const q: V3[] = [pts[0]]; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], m = (t: number) => a.map((v, k) => v + (b[k] - v) * t) as V3; if (i) q.push(m(0.25)); if (i + 2 < pts.length) q.push(m(0.75)); } q.push(pts[pts.length - 1]); pts = q; }
    if ('d' in from) pts.unshift(sill(from, -0.16, y0)); if ('d' in to) pts.push(sill(to, -0.16, y1));
    // (evenly spaced)
    const ev: V3[] = [pts[0]]; let left = STEP; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); let t = left; while (t <= l) { ev.push(a.map((v, k) => v + (b[k] - v) * (t / l)) as V3); t += STEP; } left = t - l; }
    if (ev.length < 2) ev.push(pts[pts.length - 1]);
    const n = ev.length, at = new Float32Array(n * 3), yaw = new Float32Array(n), ids: number[] = [], edge = 0.62 / STEP;
    for (let i = 0; i < n; i++) {
      const a = ev[Math.max(0, i - 2)], b = ev[Math.min(n - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, fx = (b[0] - a[0]) / l, fz = (b[2] - a[2]) / l, ease = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); }, side = RIGHT * ease((i - 0.3 / STEP) / edge) * ease((n - 1 - i - 0.3 / STEP) / edge);
      const x = ev[i][0] - fz * side, z = ev[i][2] + fx * side, near = ev[i][1], lift = (d: V3 | Door) => ('d' in d ? 0.05 * (1 - ease((Math.hypot(x - d.o[0], z - d.o[2]) - 0.17) / 0.2)) : 0);
      const first = 'd' in from && i < 0.5 / STEP, final = 'd' in to && i > n - 1 - 0.5 / STEP, y = first ? y0 : final ? y1 : this.floor(x, z, near);
      at[i * 3] = x; at[i * 3 + 1] = y + Math.max(lift(from), lift(to)); at[i * 3 + 2] = z; yaw[i] = yawOf(fx, fz);
      // (the cell it's in: a door's sill is in the cell before it)
      const c = first ? cells[0] : final ? cells[cells.length - 1] : null, st = c ? undefined : (this.stairs.get(`${Math.round(x)},${Math.round(z)}`) ?? []).find(([b]) => y > b - 0.56 && y < b + 0.56);
      ids.push(c ? key(c[0], c[1], c[2]) : key(Math.round(x), st ? st[0] : Math.round(y + 0.5), Math.round(z)));
    }
    return { at, cells: ids, yaw, n, out: 'd' in from ? this.doors.indexOf(from) : -1, into: 'd' in to ? 1 : 0, end: 'd' in to ? this.doors.indexOf(to) : -1, face };
  }
  /** somewhere to go next, from where they are: an edge with a view (by the water, more often), or a door */
  private leave(q: Person, from: V3 | Door): boolean {
    const { R } = this, near = (k: number) => { const r = this.route(q.cell, k); return r && r.length > 1 ? r : null; };
    for (let tries = 0; tries < 6; tries++) {
      if (this.looks.length && q.doing !== 'stand' ? R() < 0.6 : this.looks.length && R() < 0.3) {
        let i = Math.floor(R() * this.looks.length); if (!this.looks[i][4] && R() < 0.5) i = Math.floor(R() * this.looks.length);
        // (one or two at a place, side by side, clear of a mooring post in the middle)
        const there = this.people.filter((o) => o !== q && o.spot >> 1 === i), slot = there.some((o) => (o.spot & 1) === 0) ? 1 : 0; if (there.length > 1) continue;
        const [x, y, z, s] = this.looks[i], r = near(key(x, y, z)); if (!r) continue; const [dx, dz] = SIDES[s], a = (slot ? 1 : -1) * 0.21, crowd = this.people.some((o) => o !== q && o.spot >= 0 && Math.hypot(this.looks[o.spot >> 1]?.[0] - x, this.looks[o.spot >> 1]?.[2] - z) < 0.1 && o.spot >> 1 !== i); if (crowd) continue;
        q.path = this.lay(r, from, [x + dx * 0.22 + dz * a, y - 0.5, z + dz * 0.22 + dx * a], yawOf(dx, dz)); q.spot = i * 2 + slot;
      } else {
        const d = q.doing === 'stand' || R() < 0.4 ? q.home : Math.floor(R() * this.doors.length); if (!this.doors[d]) continue; const r = near(this.cellOf(this.doors[d])); if (!r) continue;
        q.path = this.lay(r, from, this.doors[d], 0); q.to = d; q.spot = -1;
      }
      q.doing = 'walk'; q.s = 0; q.v = 0; return true;
    }
    return false;
  }

  /** a moment passes */
  step(dt: number) {
    const { R, people } = this, want = this.doors.map(() => 0), out = people.filter((q) => q.doing !== 'in').length, most = Math.ceil(people.length * this.busy); let more = most - out;
    for (const q of people) {
      if (q.doing === 'in') {
        q.here = 1; q.wait -= dt; if (q.wait > 0 || more <= 0 || !this.doors.length) continue;
        // (not while someone's in the doorway)
        const d = this.doors[q.home]; if (people.some((o) => o !== q && o.doing !== 'in' && Math.hypot(o.p[0] - d.o[0], o.p[2] - d.o[2]) < 0.5)) { q.wait = 1 + R() * 2; continue; }
        q.cell = this.cellOf(d); if (this.leave(q, d)) { more--; this.place(q); q.yaw = q.path!.yaw[0]; } else q.wait = 5 + R() * 10;
        continue;
      }
      if (q.doing === 'stand') {
        q.swing = Math.max(0, q.swing - dt * 4); q.wait -= dt; turn(q, q.face, dt, 2.2);
        if (q.wait < 0 && !this.leave(q, [...q.p])) q.wait = 6;
        continue;
      }
      const path = q.path!, end = (path.n - 1) * STEP, i = Math.min(path.n - 1, Math.floor(q.s / STEP)), up = Math.abs(path.at[Math.min(path.n - 1, i + 3) * 3 + 1] - path.at[i * 3 + 1]) > 0.06, fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
      let v = PACE * (q.size < 0.8 ? 0.94 : 1) * (0.9 + (q.dress % 100) / 500) * (up ? 0.62 : 1) * Math.max(0.12, Math.cos(Math.min(1.5, Math.abs(wrap(path.yaw[i] - q.yaw))))) * Math.min(1, 0.25 + (end - q.s) / 0.3);
      // (whoever's in front, going the same way: no faster than they are)
      for (const o of people) { if (o === q || o.doing !== 'walk' || Math.abs(o.p[1] - q.p[1]) > 0.4) continue; const dx = o.p[0] - q.p[0], dz = o.p[2] - q.p[2], d = Math.hypot(dx, dz), ahead = dx * fx + dz * fz; if (d < NEAR && ahead > 0.02 && Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz > 0.2) v = Math.min(v, o.v * Math.max(0, (d - 0.16) / (NEAR - 0.16))); }
      q.v += (v - q.v) * Math.min(1, dt * 5); q.s += q.v * dt; q.stride += ((q.v * dt) / (STRIDE * q.size)) * Math.PI; q.swing += (Math.min(1, q.v / (PACE * 0.55)) - q.swing) * Math.min(1, dt * 6);
      if (path.out >= 0 && q.s < 0.55) want[path.out] = 1; if (path.end >= 0 && end - q.s < 0.6) want[path.end] = 1;
      if (q.s >= end - 1e-3) {
        q.s = end; this.place(q); q.cell = path.cells[path.n - 1]; q.path = null;
        if (path.into) { q.doing = 'in'; q.home = path.end; q.wait = 5 + R() * 22; q.swing = 0; } else { q.doing = 'stand'; q.face = path.face; const by = people.find((o) => o !== q && o.doing === 'stand' && o.spot >> 1 === q.spot >> 1 && o.spot >= 0); if (by) { const facing = (a: Person, b: Person) => wrap(yawOf(b.p[0] - a.p[0], b.p[2] - a.p[2]) - path.face) * 0.6 + path.face; q.face = facing(q, by); by.face = facing(by, q); by.wait = Math.max(by.wait, 8 + R() * 8); } q.wait = 8 + R() * 20; }
      } else this.place(q, dt);
    }
    this.doors.forEach((d, i) => { d.open += Math.max(-dt * 1.6, Math.min(dt * 2.4, want[i] - d.open)); });
  }
  /** put someone where they are along their path, facing along it */
  private place(q: Person, dt = 0) {
    const { at, yaw, n } = q.path!, f = Math.min(n - 1.0001, q.s / STEP), i = Math.max(0, Math.floor(f)), t = f - i, j = Math.min(n - 1, i + 1);
    for (let k = 0; k < 3; k++) q.p[k] = at[i * 3 + k] + (at[j * 3 + k] - at[i * 3 + k]) * t;
    turn(q, yaw[j], dt, 5);
  }
  /** those who're out */
  get out(): Person[] { return this.people.filter((q) => q.doing !== 'in' && q.here > 0); }
}
