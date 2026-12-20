/**
 * Meadow: a patch of wild meadow seen from straight above, at about the height of your eyes looking down at your
 * feet, the flowers swaying in a breeze. Touch it and the flowers lean away from your finger.
 *
 * Query: seed (the meadow), wind (0 … 3, how hard it blows, default 1), cam (the camera's height, metres: 0.6 … 3,
 * default 1.6), still (time held, for pictures), t (seconds, the moment held or started from), preview (the lab index's
 * quiet card).
 */
import { growMeadow } from './meadow';
import { createRenderer, type View } from './render';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 1) || 1;
const wind = Math.max(0, Math.min(3, Number(params.get('wind') ?? 1)));
const still = params.has('still');
const preview = params.has('preview');
const t0 = Number(params.get('t') ?? 0) || 0;
const camH = Math.max(.6, Math.min(3, Number(params.get('cam') ?? 1.6) || 1.6));

const canvas = document.getElementById('view') as HTMLCanvasElement;
const R = createRenderer(canvas);
const status = (text: string) => { const el = document.getElementById('nogl'); if (el) { el.textContent = text; el.hidden = false; } };
declare global { interface Window { __meadow?: Record<string, unknown> } }

if (!R) status('This needs WebGL 2.');
else {
  const CAM_H = camH, FOVY = 38 * Math.PI / 180;
  // (the device pixel ratio, lowered if the frames come slowly)
  let scale = Math.min(window.devicePixelRatio || 1, preview ? 1.25 : 2), view: View = { width: 1, height: 1, centre: [0, 0], camH: CAM_H, fovy: FOVY };
  let patchKey = '';
  function resize() {
    const r = canvas.getBoundingClientRect(), W = Math.max(1, Math.round(r.width * scale)), H = Math.max(1, Math.round(r.height * scale));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    view = { ...view, width: W, height: H };
    // the ground in view (at z = 0, the widest), and a margin for leaves reaching in from outside it
    const hy = Math.tan(FOVY / 2) * CAM_H, hx = hy * r.width / Math.max(1, r.height), m = .12;
    const key = `${(hx * 20).toFixed(0)}x${(hy * 20).toFixed(0)}`;
    if (key !== patchKey) {
      patchKey = key;
      const t = performance.now(), m_ = growMeadow(seed, [-hx - m, -hy - m, hx + m, hy + m], preview ? .6 : 1);
      R!.load(m_);
      window.__meadow = { ...window.__meadow, census: m_.census, parts: { blades: m_.nBlades, leaves: m_.nLeaves, heads: m_.nHeads }, grownMs: Math.round(performance.now() - t) };
    }
  }
  new ResizeObserver(resize).observe(canvas); resize();

  // ── touch: a push away from the finger, as strong as it moves, easing off when it stops ──
  let touch: [number, number, number, number] = [0, 0, 0, .12], last: [number, number, number] | null = null;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect(), [x, y] = R!.unproject(view, e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    const now = performance.now();
    if (last) { const v = Math.hypot(x - last[0], y - last[1]) / Math.max(8, now - last[2]) * 1000; touch = [x, y, Math.min(3.5, touch[2] * .5 + v * 4 + .6), .12]; }
    else touch = [x, y, Math.max(touch[2], 1.2), .12];
    last = [x, y, now];
    document.getElementById('hint')?.classList.add('gone');
  };
  if (!preview) {
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture?.(e.pointerId); last = null; onMove(e); });
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) onMove(e); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(ev, () => { last = null; });
  }

  // ── the loop ──
  const start = performance.now();
  let prev = start, slow = 0, frames = 0;
  const dirAt = (t: number): [number, number] => { const a = 2.2 + .35 * Math.sin(t * .031) + .15 * Math.sin(t * .11); return [Math.cos(a), Math.sin(a)]; };
  const frame = (now: number) => {
    const dt = Math.min(.1, (now - prev) / 1000); prev = now;
    const time = still ? t0 : t0 + (now - start) / 1000;
    touch[2] *= Math.exp(-dt * 2.2);
    try { R!.draw(view, { time, wind: wind * (.85 + .15 * Math.sin(time * .2)), windDir: dirAt(time), touch }); }
    catch (e) { status(String((e as Error).message ?? e)); throw e; }
    // (frames slower than about 40 a second for a while: fewer pixels)
    frames++;
    if (!still && frames > 30) { slow = slow * .95 + (dt > 1 / 38 ? 1 : 0) * .05; if (slow > .6 && scale > 1) { scale = Math.max(1, scale * .8); slow = 0; resize(); } }
    window.__meadow = { ...window.__meadow, ready: frames > 2, time, scale };
    if (!still || frames < 4) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setTimeout(() => document.getElementById('hint')?.classList.add('gone'), 6000);
}
