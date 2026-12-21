/**
 * Meadow: a wild meadow seen from straight above, at about the height of your eyes looking down at your feet, the
 * flowers swaying in a breeze. Drag to wander over it (it goes on as far as you go), pinch or scroll to come closer or
 * stand back; the flowers lean away from your touch.
 *
 * The meadow is grown in tiles of half a metre as they come into view (meadow.ts, each tile seeded by where it is, the
 * drifts running on across them), a couple a frame, ahead of the edge of the screen.
 *
 * Query: seed (the meadow), wind (0 … 3, how hard it blows, default 1), cam (the camera's height, metres, default 1.6),
 * x, y (where it looks, metres), still (time held, for pictures), t (seconds, the moment held or started from),
 * preview (the lab index's quiet card).
 */
import { ecology, growMeadow, SPECIES_NAMES } from './meadow';
import { createRenderer, type TileView, type View } from './render';

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(params.get(k)); return params.has(k) && Number.isFinite(v) ? v : d; };
const seed = num('seed', 1) || 1;
const wind = Math.max(0, Math.min(3, num('wind', 1)));
const still = params.has('still');
const preview = params.has('preview');
const t0 = num('t', 0);

const canvas = document.getElementById('view') as HTMLCanvasElement;
const R = createRenderer(canvas);
const status = (text: string) => { const el = document.getElementById('nogl'); if (el) { el.textContent = text; el.hidden = false; } };
declare global { interface Window { __meadow?: Record<string, unknown> } }

/** the tile size (metres; small, so few are drawn beyond the screen's edge), the plane a drag holds under the finger (mid-height of the plants), the nearest the camera
 *  comes (no head stands above 0.66 m; the near plane is 5 cm out) */
const TILE = .25, GRIP_Z = .25, MIN_H = .74, FOVY = 38 * Math.PI / 180;

if (!R) status('This needs WebGL 2.');
else {
  // (the device pixel ratio, lowered if the frames come slowly)
  const topScale = Math.min(window.devicePixelRatio || 1, preview ? 1.25 : 2);
  let scale = topScale, fast = 0, changed = 0;
  // (where to start, unless asked: the nearest edge of a bed of wildflowers, where it meets something else)
  const home = (() => {
    const e = ecology(seed);
    for (let rr = 0; rr < 30; rr += .25) for (let a = 0; a < 6.28; a += .3) {
      const x = rr * Math.cos(a), y = rr * Math.sin(a), w = e.weights(x, y);
      if (w[2] > .35 && w[2] < .65) return [x, y];
    }
    return [0, 0];
  })();
  const cam = { x: num('x', home[0]), y: num('y', home[1]), h: num('cam', 1.6) };
  let view: View = { width: 1, height: 1, centre: [cam.x, cam.y], camH: cam.h, fovy: FOVY }, css = { w: 1, h: 1 };
  /** the highest the camera goes: about 3 m² of ground in view, whatever the screen's shape (a cost bound) */
  const maxH = () => Math.min(3, Math.sqrt(3 / (css.w / css.h)) / (2 * Math.tan(FOVY / 2)));
  const clampH = () => { cam.h = Math.max(MIN_H, Math.min(maxH(), cam.h)); };
  function resize() {
    const r = canvas.getBoundingClientRect(), W = Math.max(1, Math.round(r.width * scale)), H = Math.max(1, Math.round(r.height * scale));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    css = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    view = { ...view, width: W, height: H };
    clampH();
  }
  new ResizeObserver(resize).observe(canvas); resize();

  // ── the tiles: grown as they come into view, dropped when far behind ──
  const counts = new Map<string, { blades: number; leaves: number; heads: number; census: Record<string, number> }>();
  const keyOf = (i: number, j: number) => `${i},${j}`;
  /** how much the plants cover the ground at a tile's corners (for the light under them, and bare earth) */
  const eco = ecology(seed), views = new Map<string, TileView>();
  const tileView = (i: number, j: number): TileView => {
    const key = keyOf(i, j); let v = views.get(key);
    if (!v) {
      const x0 = i * TILE, y0 = j * TILE, x1 = x0 + TILE, y1 = y0 + TILE;
      views.set(key, v = { key, rect: [x0, y0, x1, y1], cover: [eco.cover(x0, y0), eco.cover(x1, y0), eco.cover(x0, y1), eco.cover(x1, y1)] });
      if (views.size > 2000) views.delete(views.keys().next().value!);
    }
    return v;
  };
  /** where the plants whose shadows fall in view stand: up-sun of it, as far as the tallest (0.66 m) throws a shadow
   *  (the sun is up and to the left: render.ts SUN) */
  const casterRect = (rect: [number, number, number, number]): [number, number, number, number] => [rect[0] - .3, rect[1], rect[2], rect[3] + .35];
  /** the ground in view (at z = 0, the widest) */
  const groundRect = (): [number, number, number, number] => {
    const hy = Math.tan(FOVY / 2) * cam.h, hx = hy * css.w / css.h;
    return [cam.x - hx, cam.y - hy, cam.x + hx, cam.y + hy];
  };
  function tilesFor(rect: [number, number, number, number], margin: number) {
    const out: { key: string; i: number; j: number; d: number }[] = [];
    for (let i = Math.floor((rect[0] - margin) / TILE); i <= Math.floor((rect[2] + margin) / TILE); i++)
      for (let j = Math.floor((rect[1] - margin) / TILE); j <= Math.floor((rect[3] + margin) / TILE); j++)
        out.push({ key: keyOf(i, j), i, j, d: Math.hypot((i + .5) * TILE - cam.x, (j + .5) * TILE - cam.y) });
    return out.sort((a, b) => a.d - b.d);
  }
  function grow(i: number, j: number) {
    const m = growMeadow(seed, [i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE], preview ? .6 : 1, [i, j]);
    R!.addTile(keyOf(i, j), m);
    counts.set(keyOf(i, j), { blades: m.nBlades, leaves: m.nLeaves, heads: m.nHeads, census: m.census });
  }
  /** this frame's tiles: the missing nearest grown (all of them when nothing is drawn yet, or time is held). (Looking
   *  straight down, an upright stem rooted beyond the edge leans out of view as it rises; but grass and the arching
   *  sprigs reach sideways, up to about 25 cm, so the margin takes in most of that.) */
  function tilesNow() {
    const rect = groundRect(), want = tilesFor(rect, .16), missing = want.filter((t) => !R!.hasTile(t.key));
    const casters = tilesFor(casterRect(rect), .16), missingC = casters.filter((t) => !R!.hasTile(t.key));
    const budget = still || missing.length === want.length ? missing.length : 2;
    missing.slice(0, budget).forEach((t) => grow(t.i, t.j));
    if (still) missingC.forEach((t) => grow(t.i, t.j));
    // then those casting shadows into view, then a ring further out, ahead of a drag, when there is time
    else if (!missing.length) { const next = missingC[0] ?? tilesFor(rect, .6).find((t) => !R!.hasTile(t.key)); if (next) grow(next.i, next.j); }
    if (counts.size > 360) {
      const keep = new Set(tilesFor(rect, 1.2).map((t) => t.key));
      for (const k of R!.tileKeys()) if (!keep.has(k)) { R!.dropTile(k); counts.delete(k); }
    }
    return { rect, keys: want.map((t) => t.key), shown: want.map((t) => tileView(t.i, t.j)), casters: casters.map((t) => t.key) };
  }

  // ── gestures: drag to pan (the ground under the finger stays under it, and glides on when let go), pinch or scroll
  // to zoom about the point between the fingers; the flowers lean away from a touch ──
  const pointers = new Map<number, { x: number; y: number }>();
  let glide = { x: 0, y: 0 }, lastMove = 0, pinchD = 0;
  let touch: [number, number, number, number] = [0, 0, 0, .12], hover: [number, number, number] | null = null;
  const local = (e: PointerEvent | WheelEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const at = (p: { x: number; y: number }, z = GRIP_Z) => R!.unproject({ ...view, centre: [cam.x, cam.y], camH: cam.h }, p.x, p.y, css.w, css.h, z);
  /** zoom by `k` (below 1 comes closer) keeping the point under the screen point `p` where it is */
  function zoomAbout(p: { x: number; y: number }, k: number) {
    const [wx, wy] = at(p), h0 = cam.h;
    cam.h *= k; clampH();
    const f = (cam.h - GRIP_Z) / (h0 - GRIP_Z);
    cam.x = wx - (wx - cam.x) * f; cam.y = wy - (wy - cam.y) * f;
  }
  const mid = () => { const ps = [...pointers.values()]; return { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) }; };
  const gone = () => document.getElementById('hint')?.classList.add('gone');
  if (!preview) {
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture?.(e.pointerId); pointers.set(e.pointerId, local(e)); glide = { x: 0, y: 0 };
      if (pointers.size === 2) pinchD = mid().d;
      const [x, y] = at(local(e), .3); touch = [x, y, Math.max(touch[2], 1.1), .12];
      gone();
    });
    canvas.addEventListener('pointermove', (e) => {
      const now = performance.now(), p = local(e), was = pointers.get(e.pointerId);
      if (!was) {   // (a mouse over the meadow, no button: it stirs as it passes, as fast as it moves)
        if (e.pointerType !== 'mouse') return;
        const [x, y] = at(p, .3);
        if (hover) { const v = Math.hypot(x - hover[0], y - hover[1]) / Math.max(8, now - hover[2]) * 1000; touch = [x, y, Math.min(3.5, touch[2] * .5 + v * 4), .12]; }
        hover = [x, y, now]; return;
      }
      if (pointers.size === 1) {
        const [ax, ay] = at(was), [bx, by] = at(p), dx = ax - bx, dy = ay - by, dt = Math.max(8, now - lastMove) / 1000;
        cam.x += dx; cam.y += dy;
        glide = { x: glide.x * .6 + dx / dt * .4, y: glide.y * .6 + dy / dt * .4 }; lastMove = now;
        const [x, y] = at(p, .3); touch = [x, y, Math.max(touch[2], .9), .12];
        pointers.set(e.pointerId, p);
      } else if (pointers.size === 2) {
        const m0 = mid(); pointers.set(e.pointerId, p); const m1 = mid();
        zoomAbout(m1, pinchD / Math.max(10, m1.d)); pinchD = m1.d;
        const [ax, ay] = at(m0), [bx, by] = at(m1); cam.x += ax - bx; cam.y += ay - by;
        touch[2] *= .5;
      }
    });
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size === 1) pinchD = 0;
      // (a glide only from a drag still moving when let go)
      if (pointers.size || performance.now() - lastMove > 90) glide = { x: 0, y: 0 };
    };
    for (const ev of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(ev, up);
    canvas.addEventListener('pointerleave', () => { hover = null; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAbout(local(e), Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015))); gone(); }, { passive: false });
    canvas.tabIndex = 0;
    window.addEventListener('keydown', (e) => {
      const s = cam.h * .15, d: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] };
      if (d[e.key]) { cam.x += d[e.key][0]; cam.y += d[e.key][1]; e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') zoomAbout({ x: css.w / 2, y: css.h / 2 }, .85);
      else if (e.key === '-' || e.key === '_') zoomAbout({ x: css.w / 2, y: css.h / 2 }, 1 / .85);
    });
  }

  // ── the loop ──
  const start = performance.now();
  let prev = start, slow = 0, frames = 0;
  const dirAt = (t: number): [number, number] => { const a = 2.2 + .35 * Math.sin(t * .031) + .15 * Math.sin(t * .11); return [Math.cos(a), Math.sin(a)]; };
  const frame = (now: number) => {
    const dt = Math.min(.1, (now - prev) / 1000); prev = now;
    const time = still ? t0 : t0 + (now - start) / 1000;
    touch[2] *= Math.exp(-dt * 2.2);
    if (!pointers.size && (glide.x || glide.y)) {
      cam.x += glide.x * dt; cam.y += glide.y * dt;
      const k = Math.exp(-dt * 3.2); glide = { x: glide.x * k, y: glide.y * k };
      if (Math.hypot(glide.x, glide.y) < .01) glide = { x: 0, y: 0 };
    }
    view = { ...view, centre: [cam.x, cam.y], camH: cam.h };
    const { rect, keys, shown, casters } = tilesNow();
    try { R!.draw(view, { time, wind: wind * (.85 + .15 * Math.sin(time * .2)), windDir: dirAt(time), touch }, shown, casters, rect); }
    catch (e) { status(String((e as Error).message ?? e)); throw e; }
    // (frames slower than about 40 a second for a while: fewer pixels; quick again for a few seconds, as when coming
    // closer and fewer plants are in view: more, back up to the screen's own)
    frames++;
    if (!still && frames > 30) {
      slow = slow * .95 + (dt > 1 / 38 ? 1 : 0) * .05; fast = fast * .98 + (dt < 1 / 52 ? 1 : 0) * .02;
      if (slow > .6 && scale > 1) { scale = Math.max(1, scale * .8); slow = 0; fast = 0; changed = now; resize(); }
      else if (fast > .97 && scale < topScale && now - changed > 4000) { scale = Math.min(topScale, scale * 1.15); fast = 0; changed = now; resize(); }
    }
    const drawn = keys.map((k) => counts.get(k)).filter((c) => !!c);
    window.__meadow = {
      ready: frames > 2, time, scale, cam: { ...cam }, tiles: drawn.length,
      parts: { blades: drawn.reduce((s, c) => s + c.blades, 0), leaves: drawn.reduce((s, c) => s + c.leaves, 0), heads: drawn.reduce((s, c) => s + c.heads, 0) },
      census: Object.fromEntries(SPECIES_NAMES.map((n) => [n, drawn.reduce((s, c) => s + c.census[n], 0)])),
    };
    if (!still || frames < 4) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setTimeout(() => document.getElementById('hint')?.classList.add('gone'), 6000);
}
