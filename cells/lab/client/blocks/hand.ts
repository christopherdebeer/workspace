/**
 * The hand on a build: what a finger, or a mouse, does to it. Touch to see where a block would go, lift to set it, drag
 * to lay a run in the plane you touched; taking, the same but it takes. One finger off the slab turns the view, two hold
 * the ground and move it. It knows nothing of how the build is drawn: a page hands it a `Host`.
 *
 * A page that can show a run before it's laid (`Host.lay`) gets a steadier hand: a finger that sets off at once turns the
 * view, wherever it came down; one that rests a moment first (`HOLD`) lays a run, straight (run.ts), and nothing's built
 * till it lifts. A mouse has another button to turn with, so it needn't wait. (Village does; Blocks lays as it goes.)
 */
import { key, unkey, type Edit } from './world';
import type { View, Span } from './view';
import { Run } from './run';

export type Cell = [number, number, number];
export type Hit = { cell: Cell; normal: Cell; ground: boolean; at: number[] };
export interface Host {
  canvas: HTMLCanvasElement;
  view: View;
  has(x: number, y: number, z: number): boolean;
  /** how far the build runs */
  span(): Span;
  /** change the build, as a step of its own or as more of the last; null if that changes nothing */
  commit(add: number[], del: number[], join?: boolean): Edit | null;
  undo(): void;
  /** show where a block would go, or which would be taken; or nowhere */
  ghost(c: Cell | null): void;
  mark(c: Cell | null): void;
  /** a block was set, or taken: let it be heard */
  struck(c: Cell, taken: boolean): void;
  /** a finger came down (sound may begin only then) */
  touched(): void;
  /** show the run a drag would lay, by its stretches, or the blocks it would take; or nothing (null) */
  lay?(cells: Cell[] | null, legs: Array<[Cell, Cell]>, taking: boolean): void;
  /** a finger has rested long enough: from here a drag lays */
  held?(c: Cell, taking: boolean): void;
  /** a finger on the build set off at once, so it turned the view */
  turned?(): void;
}
/** how long a finger rests before its drag lays a run, in ms; and how far it may stray meanwhile, in px */
const HOLD = 260, STRAY = 9;
type Stroke = { id: number; x0: number; y0: number; axis: number; plane: number; layer: number; last: Cell; taking: boolean; started: boolean; moved: boolean; at: number; first: Hit; held: boolean; run: Run | null; swept: Map<string, Cell>; x: number; y: number };
type Two = { d: number; a: number; at: [number, number] };

/** the slab the build stands on, the ground cut square round it: all the ground there is to build on. It grows as the
 * build does */
export const slabOf = (s: Span) => (s.n ? { x0: s.x0 - 2, x1: s.x1 + 2, z0: s.z0 - 2, z1: s.z1 + 2 } : { x0: -4, x1: 4, z0: -4, z1: 4 });

export class Hand {
  private stroke: Stroke | null = null;
  /** taking, not setting */
  taking = false;
  private touches = new Map<number, { x: number; y: number }>();
  private twoFinger: Two | null = null;
  /** one finger on the sky, or the mouse's other buttons: turning the view, or moving it */
  private swing: { id: number; x: number; y: number; pan: boolean } | null = null;
  private rightTap: { x: number; y: number; button: number } | null = null;
  /** `still`: it does nothing (a preview) */
  constructor(private h: Host, still = false) {
    const { canvas } = h;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (still) return;
      canvas.setPointerCapture(e.pointerId);
      h.touched();
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        // (a second finger: whatever the first began is no stroke after all)
        if (this.stroke) this.endStroke(true, e.timeStamp);
        this.swing = null;
        this.twoFinger = this.two();
        return;
      }
      if (this.touches.size > 2) return;
      if (e.button === 1 || (e.button === 2 && e.pointerType === 'mouse') || e.shiftKey) { this.swing = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: e.button === 1 || e.shiftKey }; this.rightTap = { x: e.clientX, y: e.clientY, button: e.button }; return; }
      const hit = this.pick(e.clientX, e.clientY);
      // (on the sky: turn the view)
      if (!hit) { this.swing = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: false }; return; }
      this.beginStroke(e, hit);
    });
    canvas.addEventListener('pointermove', (e) => {
      const t = this.touches.get(e.pointerId);
      if (t) { t.x = e.clientX; t.y = e.clientY; }
      if (this.twoFinger && this.touches.size >= 2) {
        // (the ground held between the fingers stays there, as they move, spread and twist)
        const was = this.twoFinger, is = this.two();
        h.view.grip(was.at, is.at, h.span(), () => { h.view.dist *= was.d / Math.max(is.d, 1); h.view.yaw += Math.atan2(Math.sin(is.a - was.a), Math.cos(is.a - was.a)); });
        this.twoFinger = is;
        return;
      }
      if (this.swing && this.swing.id === e.pointerId) {
        if (this.swing.pan) h.view.grip([this.swing.x, this.swing.y], [e.clientX, e.clientY], h.span()); else h.view.turn(e.clientX - this.swing.x, e.clientY - this.swing.y);
        this.swing.x = e.clientX; this.swing.y = e.clientY;
        return;
      }
      if (this.stroke && this.stroke.id === e.pointerId) { this.moveStroke(e); return; }
      // (a mouse hovering: where a block would go)
      if (e.pointerType === 'mouse' && !e.buttons && !still) {
        const hit = this.pick(e.clientX, e.clientY);
        if (this.taking) { h.ghost(null); h.mark(hit && !hit.ground ? hit.cell : null); }
        else { h.mark(null); h.ghost(hit ? this.placeFor(hit) : null); }
      }
    });
    const up = (e: PointerEvent) => {
      this.touches.delete(e.pointerId);
      if (this.twoFinger) { if (this.touches.size < 2) this.twoFinger = null; return; }
      if (this.swing && this.swing.id === e.pointerId) {
        this.swing = null;
        // (a right click that didn't turn: take what's under it)
        if (this.rightTap && this.rightTap.button === 2 && Math.hypot(e.clientX - this.rightTap.x, e.clientY - this.rightTap.y) < 5) { const hit = this.pick(e.clientX, e.clientY); if (hit && !hit.ground) this.take1(hit.cell, false); }
        this.rightTap = null;
        return;
      }
      if (this.stroke && this.stroke.id === e.pointerId) this.endStroke(e.type === 'pointercancel', e.timeStamp);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (!this.stroke) { h.ghost(null); h.mark(null); } });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); const at: [number, number] = [e.clientX, e.clientY]; h.view.grip(at, at, h.span(), () => { h.view.dist *= Math.exp(e.deltaY * 0.0015); }); }, { passive: false });
  }
  private two(): Two { const [a, b] = [...this.touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), at: [(a.x + b.x) / 2, (a.y + b.y) / 2] }; }
  /** nothing shown where a block would go */
  away() { this.h.ghost(null); this.h.mark(null); }

  /** what's under a point of the screen: a block, or the slab; nothing (the sky) past its edge */
  pick(cx: number, cy: number): Hit | null {
    const { o, d } = this.h.view.ray(cx, cy);
    const tg = d[1] < -1e-6 ? (-0.5 - o[1]) / d[1] : Infinity;
    // (the lattice, cell by cell along the ray: cells are centred on whole numbers)
    const p = [o[0] + 0.5, o[1] + 0.5, o[2] + 0.5], c = p.map(Math.floor), step = d.map((v) => (v > 0 ? 1 : -1));
    const tMax = [0, 1, 2].map((i) => (d[i] === 0 ? Infinity : ((d[i] > 0 ? c[i] + 1 - p[i] : p[i] - c[i]) / Math.abs(d[i]))));
    const tDelta = d.map((v) => (v === 0 ? Infinity : 1 / Math.abs(v)));
    let n: Cell = [0, 0, 0], t = 0;
    for (let i = 0; i < 600 && t < Math.min(tg, 300); i++) {
      if (c[1] >= 0 && this.h.has(c[0], c[1], c[2])) return { cell: [c[0], c[1], c[2]], normal: n, ground: false, at: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] };
      const ax = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
      t = tMax[ax]; c[ax] += step[ax]; tMax[ax] += tDelta[ax];
      n = [0, 0, 0]; n[ax] = -step[ax];
    }
    if (tg < 300) {
      const g = [o[0] + d[0] * tg, -0.5, o[2] + d[2] * tg], b = slabOf(this.h.span()), x = Math.floor(g[0] + 0.5), z = Math.floor(g[2] + 0.5);
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return null;
      return { cell: [Math.floor(g[0] + 0.5), -1, Math.floor(g[2] + 0.5)], normal: [0, 1, 0], ground: true, at: g };
    }
    return null;
  }
  /** the cell under a point of the screen, in the plane a stroke is laid in */
  private onPlane(cx: number, cy: number, s: Stroke): Cell | null {
    const { o, d } = this.h.view.ray(cx, cy), ax = s.axis, at = s.plane;
    if (Math.abs(d[ax]) < 1e-4) return null;
    const t = (at - o[ax]) / d[ax];
    if (t < 0 || t > 300) return null;
    const q = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t].map((v) => Math.floor(v + 0.5)) as Cell;
    q[ax] = s.layer;
    if (q[1] < 0) return null;
    return q;
  }

  private placeFor(h: Hit): Cell { return [h.cell[0] + h.normal[0], h.cell[1] + h.normal[1], h.cell[2] + h.normal[2]]; }
  private beginStroke(e: PointerEvent, h: Hit) {
    const take = this.taking || e.button === 2;
    const target = take ? h.cell : this.placeFor(h);
    const axis = h.normal[0] ? 0 : h.normal[1] ? 1 : 2;
    // (the plane of the face touched: a run is laid across it, at the height (or depth) of the block set on it)
    const plane = target[axis] - h.normal[axis] * 0.5;
    const b = slabOf(this.h.span()), lay = !!this.h.lay;
    const s: Stroke = this.stroke = { id: e.pointerId, x0: e.clientX, y0: e.clientY, axis, plane, layer: target[axis], last: target, taking: take, started: false, moved: false, at: e.timeStamp, first: h, held: e.pointerType === 'mouse', run: lay && !take ? new Run(target, axis, [b.x0, 0, b.z0], [b.x1, this.h.span().top + 8, b.z1]) : null, swept: new Map(), x: e.clientX, y: e.clientY };
    if (lay && !s.held) setTimeout(() => this.hold(s), HOLD);
    if (take) { if (!h.ground) this.h.mark(h.cell); }
    else this.h.ghost(target);
  }
  private hold(s: Stroke) { if (this.stroke !== s || s.held) return; s.held = true; this.h.held?.(s.last, s.taking); }
  private take1(c: Cell, join: boolean) {
    if (!this.h.has(...c)) return;
    const e = this.h.commit([], [key(...c)], join);
    if (e) this.h.struck(c, true);
    this.h.mark(null);
  }
  /** set these, as one step (or as part of the one before), heard once */
  private setAll(cells: Cell[], join: boolean) {
    const e = this.h.commit(cells.filter((c) => c[1] >= 0 && !this.h.has(...c)).map((c) => key(...c)), [], join);
    if (!e) return;
    this.h.struck(unkey(e.add[e.add.length - 1]), false);
  }
  private moveStroke(e: PointerEvent) {
    const s = this.stroke!;
    if (this.h.lay) {
      const far = Math.hypot(e.clientX - s.x0, e.clientY - s.y0);
      if (!s.moved && e.pointerType !== 'mouse') {
        // (had it set off before it had rested? Then it's turning the view. By the finger's own clock, and every place it's
        // been, so a page that's slow, or that hears of several moves at once, doesn't mistake it)
        const been = e.getCoalescedEvents?.() ?? [], off = (been.length ? been : [e]).find((q) => q.timeStamp - s.at < HOLD && Math.hypot(q.clientX - s.x0, q.clientY - s.y0) >= STRAY);
        if (off) { this.stroke = null; this.away(); this.swing = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: false }; this.h.view.turn(e.clientX - off.clientX, e.clientY - off.clientY); this.h.turned?.(); return; }
        if (far < STRAY) return;
        this.hold(s);
      }
      if (!s.moved && far < 6) return;
      s.moved = true; this.away();
      if (!s.run) {
        // (all it passes over, however quick)
        const n = Math.max(1, Math.ceil(Math.hypot(e.clientX - s.x, e.clientY - s.y) / 5));
        for (let i = s.swept.size ? 1 : 0; i <= n; i++) { const h = this.pick(s.x + ((e.clientX - s.x) * i) / n, s.y + ((e.clientY - s.y) * i) / n); if (h && !h.ground) s.swept.set(h.cell.join(), h.cell); }
        s.x = e.clientX; s.y = e.clientY; this.h.lay([...s.swept.values()], [], true); return;
      }
      const c = this.onPlane(e.clientX, e.clientY, s); if (c) s.run.to(c);
      this.h.lay(s.run.cells, s.run.legs, false); return;
    }
    if (!s.moved && Math.hypot(e.clientX - s.x0, e.clientY - s.y0) < 6) return;
    s.moved = true;
    if (s.taking) {
      const h = this.pick(e.clientX, e.clientY);
      if (h && !h.ground) { this.take1(h.cell, s.started); s.started = true; }
      return;
    }
    const c = this.onPlane(e.clientX, e.clientY, s);
    if (!c || c.join() === s.last.join()) return;
    // (every cell from the last to this, so a quick drag leaves no gaps)
    const run = line(s.last, c, s.axis);
    this.setAll(s.started ? run : [s.last, ...run], s.started);
    s.started = true;
    s.last = c;
    this.h.ghost(null);
  }
  /** `when`: by the finger's own clock, so a slow page doesn't take two fingers for one */
  private endStroke(cancel: boolean, when: number) {
    const s = this.stroke;
    if (!s) return;
    this.stroke = null;
    if (this.h.lay) {
      this.h.lay(null, [], s.taking); this.away(); if (cancel) return;
      if (!s.moved) { if (!s.taking) this.setAll([s.last], false); else if (!s.first.ground) this.take1(s.first.cell, false); }
      else if (s.run) this.setAll(s.run.cells, false);
      else { const cs = [...s.swept.values()], did = this.h.commit([], cs.map((c) => key(...c))); if (did) this.h.struck(cs[cs.length - 1], true); }
      return;
    }
    // (two fingers seldom land together: what the first did before the second came was no stroke)
    if (cancel && s.started && when - s.at < 300) this.h.undo();
    if (!cancel && !s.started) {
      if (s.taking) { if (!s.first.ground) this.take1(s.first.cell, false); }
      else this.setAll([s.last], false);
    }
    this.h.ghost(null); this.h.mark(null);
  }
}

/** the cells from a to b in a stroke's plane, a step at a time (a's left out) */
export function line(a: Cell, b: Cell, axis: number): Cell[] {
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
