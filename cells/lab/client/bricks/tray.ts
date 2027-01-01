/**
 * The tray: loose bricks, all jumbled, that slides up over the bottom of the page. Put a finger on one and it's in your
 * fingers: dragged about, it shoves the others aside, so that's how you dig. Tap one and it comes up
 * from under the others, turning over, and lies on top. Drag one
 * up and out over the far side and the tray slides away, and the brick's in your hand over the build (`out`). The next
 * time it's opened it's been filled up again.
 */
import { Bag, PLATE, type Spec } from './build';
import { press } from '../blocks/bar';
import { STUD_H } from './glsl';
import { Heap, STEP, type Loose, type Q4, type V3 } from './heap';
import { rattle } from './sound';
import { FRONT, SIDE, TrayDraw } from './traydraw';
import { TAN, camera, clamp, unit, type Cam } from './view';

export interface Does {
  /** a brick's been pulled out, by this finger; its long way, as you see it: to the right, and toward you */
  out(e: PointerEvent, s: Spec, long: [number, number]): void;
  move(x: number, y: number): void;
  /** the finger's let go (or it was taken from us) */
  drop(ok: boolean): void;
  opened(): void; closed(): void;
}
/** half how wide it is, in studs, on a phone (on a wide page, as much wider as it's less tall); and how steeply you look into it */
const WIDE = 6.9, PITCH = 1.07;
/** how full: so many studs deep, if they lay solid */
const FULL = 1.75;

export class Tray {
  up = false;
  private heap: Heap; private specs = new Map<number, Spec>(); private bag = new Bag(Math.floor(Math.random() * 90000) + 1); private tag = 0;
  private canvas: HTMLCanvasElement; private draw: TrayDraw | null = null; private cam!: Cam; private shift = 0; private want = 0;
  /** the brick in the fingers, in the tray; and a brick that's gone out with a finger */
  private held: { id: number; b: Loose; y: number; x0: number; y0: number; far: number } | null = null; private gone = -1;
  /** a finger that's only pushing them about */
  private push: { id: number; y: number; t: number } | null = null;
  private asked = 0; private last = 0; private over = 0; private slow = 16; private less = 0; private loud = 0; frames = 0;
  constructor(private el: HTMLElement, private button: HTMLElement, private foot: HTMLElement, private does: Does) {
    this.canvas = el.querySelector('canvas')!; this.heap = new Heap(WIDE, 6); this.fit(); this.fill();
    press(button, () => (this.up ? this.away() : this.open()));
    this.canvas.addEventListener('pointerdown', (e) => this.down(e)); this.canvas.addEventListener('pointermove', (e) => this.moved(e)); for (const k of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(k, (e) => this.lift(e)); this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const grip = el.querySelector<HTMLElement>('.grip')!; let from = -1; grip.addEventListener('pointerdown', (e) => { from = e.clientY; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener('pointermove', (e) => { if (from >= 0) el.style.transform = `translate(-50%, ${Math.max(0, e.clientY - from)}px)`; el.style.transition = from >= 0 ? 'none' : ''; });
    for (const k of ['pointerup', 'pointercancel'] as const) grip.addEventListener(k, (e) => { if (from < 0) return; const by = e.clientY - from; from = -1; el.style.transform = el.style.transition = ''; if (Math.abs(by) < 6 || by > 50) this.away(); });
    // (it settles before it's wanted, a little at a time, out of sight)
    const quietly = () => { if (this.up || this.heap.still) return; const t = performance.now(); while (performance.now() - t < 6 && !this.heap.still) this.heap.step(); this.heap.knocks.length = 0; setTimeout(quietly, 12); }; setTimeout(quietly, 700);
  }

  /** the eye over it: so that it fills its place on the page, between its far side and the buttons */
  private fit() {
    const W = this.el.clientWidth || 390, H = this.el.clientHeight || 420, low = H - (innerHeight - this.foot.getBoundingClientRect().top) - 4, high = 30, away: V3 = [0, Math.sin(PITCH), Math.cos(PITCH)], h = this.heap; let dist = 40, deep = h.deep; this.shift = 0; h.wide = clamp(WIDE * (W / (low - high)) * 0.9, WIDE, 11);
    const see = () => { this.cam = camera([away[0] * dist, away[1] * dist + 2, away[2] * dist], [-away[0], -away[1], -away[2]], W / H, this.shift, dist); return (p: V3) => { const m = this.cam.vp, k = (r: number) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r], w = k(3); return [((k(0) / w + 1) / 2) * W, ((1 - k(1) / w) / 2) * H]; }; };
    for (let n = 0; n < 30; n++) { let at = see(); dist *= ((at([h.wide, FRONT, deep])[0] - W / 2) / (W / 2 - 9)) ** 0.9; at = see(); const a = at([0, SIDE, -deep])[1], b = at([0, FRONT, deep])[1]; deep = clamp(deep * ((low - high) / (b - a)) ** 0.8, 3.5, 11); this.shift += ((a + b - low - high) / H); }
    h.deep = deep; see();
  }
  private ray(x: number, y: number): { o: V3; d: V3 } {
    const r = this.el.getBoundingClientRect(), W = r.width, H = r.height, c = this.cam, a = (((x - r.left) / W) * 2 - 1) * TAN * (W / H), b = (1 - ((y - r.top) / H) * 2 - this.shift) * TAN; return { o: c.eye, d: unit([0, 1, 2].map((k) => c.fwd[k] + c.right[k] * a + c.up[k] * b) as V3) };
  }
  /** where a finger is, at a height */
  private on(x: number, y: number, high: number): V3 { const { o, d } = this.ray(x, y), t = (high - o[1]) / Math.min(-0.05, d[1]), { wide, deep } = this.heap; return [clamp(o[0] + d[0] * t, -wide + 0.4, wide - 0.4), high, clamp(o[2] + d[2] * t, -deep + 0.4, deep - 0.4)]; }

  private one(s: Spec, p: V3) { const r = Math.random, q = [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...q) || 1, tag = this.tag++; this.specs.set(tag, s); return this.heap.put([s.w, s.h * PLATE + STUD_H, s.d], p, q.map((v) => v / l) as Q4, tag); }
  private anywhere(high: number): V3 { const { wide, deep } = this.heap; return [(Math.random() - 0.5) * (wide * 2 - 5), high, (Math.random() - 0.5) * (deep * 2 - 5)]; }
  private fill() {
    const { wide, deep } = this.heap; let full = 0, k = 0; while (full < wide * deep * 4 * FULL && k < 120) { const s = this.bag.next(); full += s.w * s.d * s.h * PLATE; this.one(s, this.anywhere(3 + k * 0.45)); k++; } this.want = k;
  }
  /** one goes in, from above */
  add(s: Spec) { this.one({ w: s.w, d: s.d, h: s.h, colour: s.colour }, this.anywhere(SIDE + 4 + Math.random() * 3)); this.ask(); }

  open() {
    if (this.up) return; this.does.opened(); this.up = true; this.el.classList.add('up'); document.body.classList.add('tray-up'); this.button.setAttribute('aria-expanded', 'true'); this.fit();
    try { this.draw ??= new TrayDraw(this.canvas); } catch { return; }
    // (filled up again; and it all jumps a little, as a tray does when it's pulled out)
    while (this.heap.bricks.length < this.want) this.add(this.bag.next()); for (const b of this.heap.bricks) if (b.p[1] < SIDE) this.heap.knock(b, [(Math.random() - 0.5) * 2, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 2], [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
    this.last = performance.now(); this.ask();
  }
  away() { if (!this.up) return; this.up = false; this.el.classList.remove('up'); document.body.classList.remove('tray-up'); this.button.setAttribute('aria-expanded', 'false'); this.heap.hold = this.heap.finger = this.held = this.push = null; this.does.closed(); }

  private down(e: PointerEvent) {
    this.canvas.setPointerCapture(e.pointerId); if (this.gone >= 0) return; const { o, d } = this.ray(e.clientX, e.clientY), hit = this.heap.hit(o, d);
    if (hit && !this.held) { this.heap.grab(hit.b, hit.p); this.held = { id: e.pointerId, b: hit.b, y: hit.p[1], x0: e.clientX, y0: e.clientY, far: 0 }; rattle(0.5); }
    else { this.push = { id: e.pointerId, y: clamp(hit ? hit.p[1] - 0.4 : 0.8, 0.6, SIDE), t: e.timeStamp }; this.heap.finger = { p: this.on(e.clientX, e.clientY, this.push.y), r: 0.85, v: [0, 0, 0] }; }
    this.ask();
  }
  private moved(e: PointerEvent) {
    const { held: g, push: f, heap } = this; if (e.pointerId === this.gone) return this.does.move(e.clientX, e.clientY);
    if (g && g.id === e.pointerId) {
      const top = this.el.getBoundingClientRect().top, near = clamp((top + 70 - e.clientY) / 50, 0, 1); g.far = Math.max(g.far, Math.hypot(e.clientX - g.x0, e.clientY - g.y0)); if (g.far < 7) return;
      // over the far side: it's out
      if (e.clientY < top + 16) { const s = this.specs.get(g.b.tag)!, k = s.d > s.w ? 2 : 0, long: [number, number] = [g.b.r[k * 3], g.b.r[k * 3 + 2]]; heap.take(g.b); this.specs.delete(g.b.tag); this.gone = e.pointerId; this.away(); return this.does.out(e, s, long); }
      // (it comes up a little as it's drawn along, and over the side when it gets there)
      heap.hold!.to = this.on(e.clientX, e.clientY, g.y + Math.min(0.9, g.far * 0.012) + near * Math.max(0, SIDE + 1 - g.y)); this.ask();
    } else if (f && f.id === e.pointerId && heap.finger) { const p = this.on(e.clientX, e.clientY, f.y), dt = Math.max(0.008, (e.timeStamp - f.t) / 1000); f.t = e.timeStamp; heap.finger.v = p.map((v, k) => clamp((v - heap.finger!.p[k]) / dt, -12, 12)) as V3; heap.finger.p = p; this.ask(); }
  }
  private lift(e: PointerEvent) {
    const { held: g, push: f, heap } = this; if (e.pointerId === this.gone) { this.gone = -1; return this.does.drop(e.type === 'pointerup'); }
    if (g && g.id === e.pointerId) { this.held = null; heap.hold = null; if (g.far < 7 && e.type === 'pointerup') { const r = () => Math.random() - 0.5; heap.pop(g.b, [r() * 3 + 6, r() * 3, r() * 4]); rattle(0.8); } this.ask(); }
    if (f && f.id === e.pointerId) { this.push = null; heap.finger = null; this.ask(); }
  }

  /** the page's another size */
  resize() { this.fit(); this.ask(); }
  private ask() { if (this.up && !this.asked) this.asked = requestAnimationFrame((t) => this.frame(t)); }
  private frame(now: number) {
    this.asked = 0; if (!this.up || !this.draw) return; this.frames++; const gap = now - this.last, { heap, draw } = this; this.last = now;
    const r = Math.min(devicePixelRatio || 1, 2.2), W = Math.round(this.el.clientWidth * r), H = Math.round(this.el.clientHeight * r); let fresh = draw.size(W, H);
    if (!heap.still) {
      // (as many steps as there's been time for, but never so many that it falls behind)
      this.over = Math.min(this.over + gap / 1000, STEP * 2.5); for (; this.over >= STEP; this.over -= STEP) heap.step(); fresh = true;
      this.slow = this.slow * 0.9 + Math.min(gap, 200) * 0.1; if (this.slow > 27 && this.less < 2) { this.less++; this.slow = 18; }
      // (what it sounds like: the hardest knock there's been, not too many of them)
      const k = Math.max(0, ...heap.knocks); heap.knocks.length = 0; if (k > 2.5 && now - this.loud > 26) { this.loud = now; rattle(Math.min(1, k / 26)); }
    }
    const i = this.draw.pic; if (fresh) { draw.fill(heap, (b) => this.specs.get(b.tag)!.colour); draw.draw(heap, this.cam, false, [1, 0.8, 0.62][this.less]); } else if (i.gathered < i.passes) draw.draw(heap, this.cam, true, 1);
    if (!heap.still || i.gathered < i.passes) this.ask();
  }
  /** (the tests) */
  get state() {
    const r = this.el.getBoundingClientRect(), m = this.cam.vp, at = (p: V3) => { const k = (q: number) => m[q] * p[0] + m[4 + q] * p[1] + m[8 + q] * p[2] + m[12 + q], w = k(3); return [r.left + ((k(0) / w + 1) / 2) * r.width, r.top + ((1 - k(1) / w) / 2) * r.height]; };
    return { up: this.up, count: this.heap.bricks.length, want: this.want, still: this.heap.still && !this.asked, resting: this.heap.still, frames: this.frames, holding: this.held ? this.specs.get(this.held.b.tag) : null, top: r.top, list: this.heap.bricks.map((b) => ({ tag: b.tag, p: b.p, at: at(b.p), ...this.specs.get(b.tag)! })), less: this.less, deep: this.heap.deep };
  }
  /** the brick you'd touch there */
  under(x: number, y: number) { const { o, d } = this.ray(x, y), h = this.heap.hit(o, d); return h ? h.b.tag : -1; }
  pixels() { return this.draw?.pic.pixels(); }
}
