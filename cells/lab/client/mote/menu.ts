/**
 * Mote: the title and the menu, drawn in the darkfield over the creature going about its business. The buttons are
 * soft bodies (soft.ts), cells of the same glass as the creature, floating in a space of their own in front of the
 * scene: each breathes and wobbles, dents where it is touched and squashes as it is pressed, and glows while held.
 * The words are drawn from a canvas of text into the same frame, the title's letters bobbing a little.
 *
 * Screens: the title (a splash: the name comes up, then the buttons one by one; a touch hurries it), paused (the
 * same buttons over the game), settings (the page's own panel; no buttons here), and play (nothing of this).
 */
import { Soft } from './soft';
import type { Overlay } from './look/darkfield';

export type Screen = 'title' | 'paused' | 'settings' | 'play';
export interface Item { id: string; label: string }

interface Button { id: string; label: string; soft: Soft; seed: number; x: number; y: number; rx: number; ry: number; glow: number; press: number; born: number; tap: number[] | null }

const FOV = (40 * Math.PI) / 180, EYE = 2;
const SOFT_N = new Soft(() => 0.5, 3, 0.05).n;
const MAX = 4;

export class Menu {
  screen: Screen = 'play';
  /** a button chosen (after its squash), with its id */
  onPick: (id: string) => void = () => {};
  /** seconds since this screen came up */
  private t = 0;
  private buttons: Button[] = [];
  private held: Button | null = null;
  private pending: { b: Button; at: number } | null = null;
  // (the bodies, as the darkfield takes soft bodies)
  private pos = new Float32Array(3 * SOFT_N * MAX); private rest = new Float32Array(3 * SOFT_N * MAX); private look = new Float32Array(4 * SOFT_N * MAX);
  private tris: Uint32Array; private count = 0;
  // (the words: a canvas of them, where each is on it)
  private canvas: HTMLCanvasElement | null = null; private atlas = new Map<string, number[]>(); private version = 0; private quads = new Float32Array(30 * 64); private nQuads = 0;
  private W = 1; private H = 1; private wpx = 1; private hpx = 1; private dpr = 1;
  private vp = new Float32Array(16);

  constructor() {
    const one = new Soft(() => 0.5, 3, 0.05), t = one.tris;
    this.tris = new Uint32Array(t.length * MAX);
    for (let b = 0; b < MAX; b++) for (let k = 0; k < t.length; k++) this.tris[b * t.length + k] = t[k] + b * SOFT_N;
  }

  /** bring up a screen, with these buttons */
  show(screen: Screen, items: Item[] = []) {
    const was = this.screen;
    this.screen = screen; this.held = null; this.pending = null;
    if (screen === 'play' || screen === 'settings') { this.buttons = []; return; }
    // (the title's splash only from the start; coming back to it, or pausing, the buttons are there at once)
    this.t = screen === 'title' && was === 'play' && !this.started ? 0 : 3;
    this.started = true;
    this.buttons = items.map((it, i) => {
      let s = (i + 1) * 9301 + it.id.length * 49297;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      return { id: it.id, label: it.label, soft: new Soft(r, 3, 0.05), seed: i * 1.7 + 0.3, x: 0, y: 0, rx: 0, ry: 0, glow: 0, press: 0, born: 1.5 + 0.18 * i, tap: null };
    });
    for (const b of this.buttons) this.word(b.label, 30);
  }
  private started = false;
  /** a button's words changed (as "new game" asking to be sure) */
  relabel(id: string, label: string) { const b = this.buttons.find((x) => x.id === id); if (b) { b.label = label; this.word(label, 30); } }
  get splashing() { return this.screen === 'title' && this.t < 2.4; }

  // ─── the frame ────────────────────────────────────────────────────────────────────────────────────────────
  tick(dt: number, now: number, wpx: number, hpx: number, dpr: number) {
    this.t += dt; this.wpx = wpx; this.hpx = hpx; this.dpr = dpr;
    const aspect = wpx / hpx, H = EYE * Math.tan(FOV / 2), W = H * aspect; this.W = W; this.H = H;
    persp(this.vp, FOV, aspect, EYE);
    // (laid out: a column below the middle, as wide as suits the screen)
    const n = this.buttons.length, rx = Math.min(0.62 * W, 0.5 * H), ry = Math.min(0.075 * H, rx * 0.24), gap = ry * 2.9;
    // (below the creature, which sits in the middle: the column's foot a little above the bottom)
    const top = -0.92 * H + ry * 1.6 + (n - 1) * gap;
    this.count = 0;
    const time = now / 1000;
    this.buttons.forEach((b, i) => {
      b.x = 0; b.y = top - i * gap; b.rx = rx; b.ry = ry;
      const age = this.t - (this.screen === 'title' ? b.born : 0.15 * i), grow = clamp01(age / 0.6), a = ease(grow);
      b.press += ((this.held === b ? 1 : 0) - b.press) * Math.min(1, dt * 14);
      b.glow += (((this.held === b ? 1 : 0) + (this.pending?.b === b ? 1 : 0)) * 0.9 - b.glow) * Math.min(1, dt * 8);
      if (a <= 0) return;
      // its target: an ellipsoid, breathing, its surface rippling slowly; squashed while pressed; swelling as it comes
      const sq = b.press, sx = rx * (1 + 0.06 * sq) * (0.6 + 0.4 * a), sy = ry * (1 - 0.12 * sq) * (0.6 + 0.4 * a), sz = ry * 0.8 * (1 - 0.45 * sq) * a;
      const S = b.soft, U = S.unit, T = S.target;
      for (let k = 0; k < S.n; k++) {
        const ux = U[3 * k], uy = U[3 * k + 1], uz = U[3 * k + 2];
        const rip = 1 + 0.035 * Math.sin(time * 1.3 + b.seed + ux * 3.1 + uy * 2.3) + 0.02 * Math.sin(time * 2.1 + uz * 4.0 + b.seed * 2);
        T[3 * k] = b.x + ux * sx * rip; T[3 * k + 1] = b.y + uy * sy * rip; T[3 * k + 2] = uz * sz * rip;
      }
      const press = b.tap ? [b.tap[0], b.tap[1], sz * 1.05] : null;
      S.pressK = 9000;
      S.step(dt, null, press, ry * 0.9, 0.8);
      if (this.count >= MAX) return;
      const o = this.count * SOFT_N;
      for (let k = 0; k < SOFT_N; k++) {
        for (let c = 0; c < 3; c++) { this.pos[3 * (o + k) + c] = S.x[3 * k + c]; this.rest[3 * (o + k) + c] = U[3 * k + c] * 0.6; }
        this.look[4 * (o + k)] = 7; this.look[4 * (o + k) + 1] = b.seed; this.look[4 * (o + k) + 2] = b.glow; this.look[4 * (o + k) + 3] = a;
      }
      this.count++;
    });
    // a chosen button: once it has squashed, it is chosen
    if (this.pending && now - this.pending.at > 140) { const id = this.pending.b.id; this.pending = null; this.onPick(id); }
    this.words(time);
  }

  /** the layer for the darkfield to draw over the scene */
  overlay(): Overlay {
    return {
      vp: this.vp, eye: [0, 0, EYE],
      bodies: this.count ? { softPos: this.pos, softRest: this.rest, softLook: this.look, softTris: this.tris, softCount: this.count, softMax: MAX } : null,
      text: this.canvas, version: this.version, quads: this.quads, nQuads: this.nQuads,
    };
  }

  // ─── touch ────────────────────────────────────────────────────────────────────────────────────────────────
  /** a finger down (client px, the canvas's css size): true if the menu took it */
  down(x: number, y: number, cw: number, ch: number): boolean {
    if (this.screen === 'play' || this.screen === 'settings') return false;
    if (this.splashing) { this.t = 2.4; return true; }
    const [X, Y] = this.toUi(x, y, cw, ch), b = this.hit(X, Y);
    if (b) { this.held = b; b.tap = [X, Y]; }
    return true;
  }
  move(x: number, y: number, cw: number, ch: number) {
    if (!this.held) return;
    const [X, Y] = this.toUi(x, y, cw, ch);
    this.held.tap = [X, Y];
    if (this.hit(X, Y) !== this.held) { this.held.tap = null; this.held = null; }
  }
  up(x: number, y: number, cw: number, ch: number) {
    const b = this.held; this.held = null;
    if (!b) return;
    b.tap = null;
    const [X, Y] = this.toUi(x, y, cw, ch);
    if (this.hit(X, Y) === b) this.pending = { b, at: performance.now() };
  }
  private toUi(x: number, y: number, cw: number, ch: number) { return [((x / cw) * 2 - 1) * this.W, (1 - (y / ch) * 2) * this.H]; }
  private hit(X: number, Y: number) { return this.buttons.find((b) => ((X - b.x) / b.rx) ** 2 + ((Y - b.y) / b.ry) ** 2 < 1.25) ?? null; }

  // ─── words ────────────────────────────────────────────────────────────────────────────────────────────────
  /** a word on the canvas of words (size: css px it is drawn at, twice over for sharpness) */
  private word(text: string, size: number) {
    const key = `${size}|${text}`;
    if (this.atlas.has(key)) return;
    if (!this.canvas) { this.canvas = document.createElement('canvas'); this.canvas.width = 1024; this.canvas.height = 1024; this.cursor = [8, 8, 0]; }
    const g = this.canvas.getContext('2d')!, px = size * 2;
    const font = size >= 60 ? `200 ${px}px ui-monospace, "SF Mono", Menlo, monospace` : `${px}px ui-monospace, "SF Mono", Menlo, monospace`;
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + px * 0.6, h = Math.ceil(px * 1.5);
    let [cx, cy, rowH] = this.cursor;
    if (cx + w > 1024) { cx = 8; cy += rowH + 8; rowH = 0; }
    if (cy + h > 1024) { this.atlas.clear(); g.clearRect(0, 0, 1024, 1024); cx = 8; cy = 8; rowH = 0; for (const b of this.buttons) if (b.label !== text) this.word(b.label, 30); }
    g.save(); g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.shadowColor = size >= 60 ? 'rgba(140, 200, 255, 0.9)' : 'rgba(150, 205, 255, 0.7)'; g.shadowBlur = px * (size >= 60 ? 0.18 : 0.25);
    g.fillStyle = size >= 60 ? '#eaf6ff' : '#f2f8ff';
    g.fillText(text, cx + w / 2, cy + h / 2);
    g.restore();
    this.atlas.set(key, [cx, cy, w, h]);
    this.cursor = [cx + w + 8, cy, Math.max(rowH, h)];
    this.version++;
  }
  private cursor = [8, 8, 0];

  private words(time: number) {
    let q = 0;
    const put = (text: string, size: number, X: number, Y: number, alpha: number, shown = size) => {
      const e = this.atlas.get(`${size}|${text}`);
      if (!e || alpha <= 0.01 || q >= this.quads.length / 30) return;
      const hh = (1.5 * shown * this.dpr) / this.hpx, hw = hh * (e[2] / e[3]) * (this.hpx / this.wpx);
      const cx = X / this.W, cy = Y / this.H, u0 = e[0] / 1024, v0 = e[1] / 1024, u1 = (e[0] + e[2]) / 1024, v1 = (e[1] + e[3]) / 1024;
      const V = [[cx - hw, cy + hh, u0, v0], [cx + hw, cy + hh, u1, v0], [cx + hw, cy - hh, u1, v1], [cx - hw, cy + hh, u0, v0], [cx + hw, cy - hh, u1, v1], [cx - hw, cy - hh, u0, v1]];
      V.forEach((v, k) => this.quads.set([v[0], v[1], v[2], v[3], alpha], 30 * q + 5 * k));
      q++;
    };
    if (this.screen === 'title' || this.screen === 'paused') {
      // the name: letters coming up one by one, then bobbing a little, as if afloat
      const title = this.screen === 'title', size = 64, shown = title ? Math.min(78, (this.wpx / this.dpr) * 0.2) : 44;
      const letters = ['M', 'o', 't', 'e'], adv = shown * 0.82, y0 = this.H * (title ? 0.5 : 0.62);
      letters.forEach((L, i) => {
        this.word(L, size);
        const a = title ? ease(clamp01((this.t - 0.25 - 0.18 * i) / 0.8)) : 1;
        const X = ((i - 1.5) * adv * this.dpr / this.hpx) * 2 * this.H, Y = y0 + Math.sin(time * 1.1 + i * 1.3) * 0.012 * this.H + (1 - a) * -0.05 * this.H;
        put(L, size, X, Y, a, shown);
      });
      if (title) { const sub = 'a soft thing, alive in the dark'; this.word(sub, 14); put(sub, 14, 0, y0 - 0.17 * this.H, ease(clamp01((this.t - 1.0) / 1.0)) * 0.75); }
    }
    for (const b of this.buttons) {
      const age = this.t - (this.screen === 'title' ? b.born : 0.15 * this.buttons.indexOf(b));
      put(b.label, 30, b.x, b.y - b.press * 0.01 * this.H, ease(clamp01((age - 0.2) / 0.5)), 17);
    }
    this.nQuads = q;
  }
}

function clamp01(v: number) { return Math.max(0, Math.min(1, v)); }
function ease(t: number) { return t * t * (3 - 2 * t); }
/** a projection with the eye at (0, 0, eye) looking down −z (column-major, as WebGL takes it) */
function persp(o: Float32Array, fov: number, aspect: number, eye: number) {
  const f = 1 / Math.tan(fov / 2), near = 0.1, far = 10, nf = 1 / (near - far);
  o.fill(0);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
  // (the eye moved back: translate by −eye along z)
  o[14] += -eye * o[10]; o[15] = eye;
}
