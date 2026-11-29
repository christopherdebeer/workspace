/**
 * A Dialogue, blocked out: the 2009 two-hander on a night train as a previs. The carriage plan
 * built in boxes, the 27 shots cut from the seven planned camera positions (C1–C7 and two
 * inserts) at their lenses and lengths, the blocking timed to them, the dialogue as closed
 * captions. Three views of the same moment: the shot (2.39:1, with the plan beside or under it),
 * the plan from above, and an orbit round the whole carriage with every camera's frustum.
 *
 * Beside it, the whole production sheet (panel.ts): this shot's row, the shot list, the generation
 * plan, the Bible, the references and the script.
 *
 * `?t=` seconds or `?shot=` a shot to start at; `?view=shot|plan|orbit`; `?cc=0` no captions;
 * `?sheet=shot|list|gen|bible|refs|script|rev` opens the sheet; `?rev=0` the sheet as written; `?paused`; `?preview` the lab's card
 * (no controls, looping). `window.__dialogue` is for a harness.
 */
import { Renderer, type Box, type Rect } from './gl';
import { CUES, SHOTS, STARTS, TOTAL, shotAt, speaker, type Setup } from './shots';
import { TABS, mountPanel, type Tab } from './panel';
import { CAMS, WALL, carriage, shotCam, state } from './world';
import { REVISED } from './revisions';
import { clamp, lookAt, mul, ortho, perspective, project, rotY, sub, vfovFor, type M4, type V3 } from './m';

const q = new URLSearchParams(location.search);
const preview = q.has('preview');
if (preview) document.body.classList.add('preview');
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('view');
const R = new Renderer(canvas);
const STATIC = carriage();

type View = 'shot' | 'plan' | 'orbit';
let view: View = (['shot', 'plan', 'orbit'] as View[]).find((v) => v === q.get('view')) ?? 'shot';
let cc = q.get('cc') !== '0';
let inset = q.get('plan') !== '0';
let t = clamp(Number(q.get('t') ?? (q.get('shot') ? STARTS[clamp(Number(q.get('shot')) - 1, 0, SHOTS.length - 1)] : 0)) || 0, 0, TOTAL - 0.01);
let playing = !q.has('paused');
let dpr = 1;

const COL: Record<Setup, string> = {
  Wide: '#8a8f93', 'Two-shot': '#5f86b8', 'William single': '#4f9a95', 'Stranger single': '#8d6aa8',
  Reflection: '#b2689a', Insert: '#c4a548', Platform: '#6f9e64', Post: '#b8794a',
};
const BG: V3 = [0.043, 0.045, 0.05];
const ACCENT: V3 = [1, 0.42, 0.12];

// ─── the timeline ───
const bar = $('bar');
bar.innerHTML = SHOTS.map((s, i) => `<i data-i='${i}' style='flex:${s.secs};background:${COL[s.setup]}' title='${s.n} · ${s.setup}'></i>`).join('') + `<b id='head'></b>`;
const segs = [...bar.querySelectorAll('i')] as HTMLElement[];
const scrub = (e: PointerEvent) => {
  const r = bar.getBoundingClientRect();
  seek(clamp((e.clientX - r.left) / r.width, 0, 0.9999) * TOTAL);
};
bar.addEventListener('pointerdown', (e) => { bar.setPointerCapture(e.pointerId); scrub(e); bar.onpointermove = scrub; });
const unscrub = () => { bar.onpointermove = null; };
bar.addEventListener('pointerup', unscrub);
bar.addEventListener('pointercancel', unscrub);

function seek(x: number) { t = clamp(x, 0, TOTAL - 0.001); if (!playing) draw(); }
const jump = (d: number) => {
  const i = shotAt(t);
  const into = t - STARTS[i];
  const k = d < 0 && into > 0.6 ? i : clamp(i + d, 0, SHOTS.length - 1);
  seek(STARTS[k] + 0.001);
};
const toggle = () => { if (!playing && t >= TOTAL - 0.01) t = 0; playing = !playing; sync(); };
$('play').onclick = toggle;
$('prev').onclick = () => jump(-1);
$('next').onclick = () => jump(1);
$('cc').onclick = () => { cc = !cc; sync(); };
$('inset').onclick = () => { inset = !inset; sync(); };
for (const v of ['shot', 'plan', 'orbit'] as View[]) $(`v-${v}`).onclick = () => { view = v; sync(); };
const panel = mountPanel($('sheet'), (x) => seek(x));
$('sheetbtn').onclick = () => { panel.toggle(); sync(); };
// (the sheet as written, or as the blockout revises it: a reload, since the shots' timing changes)
{
  const a = $<HTMLAnchorElement>('rev'), u = new URLSearchParams(location.search);
  if (REVISED) u.set('rev', '0'); else u.delete('rev');
  a.textContent = REVISED ? 'Revised' : 'As written';
  a.title = REVISED ? 'Playing the blockout’s revisions to the sheet; tap to play the sheet as written' : 'Playing the sheet as written; tap to play the blockout’s revisions';
  a.classList.toggle('on', REVISED);
  a.href = `${location.pathname}${u.toString() ? `?${u}` : ''}`;
}
addEventListener('keydown', (e) => {
  if (e.key === ' ') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowLeft') jump(-1);
  else if (e.key === 'ArrowRight') jump(1);
  else if (e.key === 'c') { cc = !cc; sync(); }
  else if (e.key === 'v') { view = view === 'shot' ? 'plan' : view === 'plan' ? 'orbit' : 'shot'; sync(); }
  else if (e.key === 'p') { inset = !inset; sync(); }
  else if (e.key === 's') { panel.toggle(); sync(); }
  else if (e.key === 'Escape' && panel.open) { panel.hide(); sync(); }
});
function sync() {
  $('play').textContent = playing ? 'Pause' : 'Play';
  $('play').setAttribute('aria-pressed', String(playing));
  $('cc').classList.toggle('on', cc);
  $('inset').classList.toggle('on', inset);
  $('inset').hidden = view !== 'shot';
  for (const v of ['shot', 'plan', 'orbit']) $(`v-${v}`).classList.toggle('on', v === view);
  $('sheetbtn').classList.toggle('on', panel.open);
  document.body.dataset.view = view;
  if (!playing) draw();
}

// ─── the orbit ───
const orbit = { yaw: -2.35, pitch: 0.62, dist: 9.5, at: [-0.6, 0.6, 0.3] as V3 };
const ptrs = new Map<number, { x: number; y: number }>();
canvas.addEventListener('pointerdown', (e) => { if (view !== 'orbit') return; canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p || view !== 'orbit') return;
  if (ptrs.size === 1) {
    orbit.yaw -= (e.clientX - p.x) * 0.008;
    orbit.pitch = clamp(orbit.pitch + (e.clientY - p.y) * 0.006, 0.05, 1.45);
  } else {
    const o = [...ptrs.entries()].find(([k]) => k !== e.pointerId)![1];
    const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
    if (d0 > 0) orbit.dist = clamp(orbit.dist * d0 / d1, 2.5, 30);
  }
  p.x = e.clientX; p.y = e.clientY;
  if (!playing) draw();
});
const lift = (e: PointerEvent) => ptrs.delete(e.pointerId);
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => { if (view !== 'orbit') return; e.preventDefault(); orbit.dist = clamp(orbit.dist * Math.exp(e.deltaY * 0.001), 2.5, 30); if (!playing) draw(); }, { passive: false });

// ─── layout ───
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2) * (preview ? 0.6 : 1);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if (!playing) draw();
}
addEventListener('resize', resize);

/** the picture's rectangle and the plan's, in device pixels from the bottom left */
function layout(): { frame: Rect | null; plan: Rect | null; full: Rect } {
  const W = canvas.width, H = canvas.height;
  const top = preview ? 0 : $('top').offsetHeight * dpr, bot = preview ? 0 : $('foot').offsetHeight * dpr;
  const side = panel.open && !narrow() ? $('sheet').offsetWidth * dpr : 0;
  const full: Rect = { x: 0, y: bot, w: Math.max(1, W - side), h: Math.max(1, H - top - bot) };
  if (view !== 'shot') return { frame: null, plan: view === 'plan' ? full : null, full };
  const portrait = full.h > full.w * 0.9;
  if (portrait && !preview) {
    const fh = Math.round(full.w / 2.39);
    const frame: Rect = { x: 0, y: full.y + full.h - fh, w: full.w, h: fh };
    const plan: Rect | null = inset ? { x: 0, y: full.y, w: full.w, h: full.h - fh - Math.round(10 * dpr) } : null;
    if (!inset) frame.y = full.y + Math.round((full.h - fh) / 2);
    return { frame, plan, full };
  }
  let fw = full.w, fh = Math.round(fw / 2.39);
  if (fh > full.h) { fh = full.h; fw = Math.round(fh * 2.39); }
  const frame: Rect = { x: Math.round((full.w - fw) / 2), y: full.y + Math.round((full.h - fh) / 2), w: fw, h: fh };
  const pw = Math.round(Math.min(fw * 0.3, 420 * dpr)), ph = Math.round(pw / 2.6);
  const plan: Rect | null = inset && !preview ? { x: frame.x + fw - pw - Math.round(10 * dpr), y: frame.y + fh - ph - Math.round(10 * dpr), w: pw, h: ph } : null;
  return { frame, plan, full };
}

/** a phone: the sheet opens under the picture rather than beside it */
function narrow() { return innerWidth <= 620; }

// ─── drawing ───
const CAM_KEYS = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', ...(REVISED ? ['C8'] : [])];
/** a camera's lens as its latest shot so far has it (its first, before it is used): the Bible's rule */
function lensOf(k: string, i: number): number {
  for (let j = i; j >= 0; j--) if (SHOTS[j].cam === k) return SHOTS[j].mm;
  return SHOTS.find((s) => s.cam === k)?.mm ?? 50;
}

function frustum(eye: V3, target: V3, mm: number, d: number, pts: number[], col: V3, flat: boolean) {
  const f = sub(target, eye), yaw = Math.atan2(-f[2], f[0]), pitch = flat ? 0 : Math.atan2(f[1], Math.hypot(f[0], f[2]));
  const hv = vfovFor(mm) / 2, hh = Math.atan(Math.tan(hv) * 2.39);
  const ray = (a: number, b: number): V3 => {
    const v: V3 = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
    // tilt by pitch about the camera's right axis, then turn by yaw
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const w: V3 = [v[0] * cp - v[1] * sp, v[0] * sp + v[1] * cp, v[2]];
    const r = rotY(w, yaw);
    return [eye[0] + r[0] * d, (flat ? 2.6 : eye[1] + r[1] * d), eye[2] + r[2] * d];
  };
  const e: V3 = [eye[0], flat ? 2.6 : eye[1], eye[2]];
  const L = (a: V3, b: V3) => pts.push(...a, ...col, ...b, ...col);
  if (flat) { const a = ray(hh, 0), b = ray(-hh, 0); L(e, a); L(e, b); L(a, b); return; }
  const c = [ray(hh, hv), ray(-hh, hv), ray(-hh, -hv), ray(hh, -hv)];
  for (let i = 0; i < 4; i++) { L(e, c[i]); L(c[i], c[(i + 1) % 4]); }
}

function camLines(flat: boolean, active: string): number[] {
  const pts: number[] = [];
  const i = shotAt(t), sc = shotCam(i, (t - STARTS[i]) / SHOTS[i].secs);
  for (const k of CAM_KEYS) {
    const c = CAMS[k], on = k === active;
    const eye = on && sc ? sc.eye : c.eye;
    frustum(eye, c.target, on && sc ? sc.mm : lensOf(k, i), k === 'C1' ? (flat ? 4.5 : 1.6) : (flat ? 1.5 : 0.6), pts, on ? ACCENT : [0.55, 0.57, 0.6], flat);
  }
  return pts;
}

const labels = new Map<string, HTMLElement>();
function label(k: string, vp: M4, r: Rect, p: V3, on: boolean, show: boolean) {
  let el = labels.get(k);
  if (!el) { el = document.createElement('span'); el.className = 'cam'; el.textContent = k; $('labels').append(el); labels.set(k, el); }
  const s = show ? project(vp, p) : null;
  if (!s || Math.abs(s[0]) > 1.05 || Math.abs(s[1]) > 1.05) { el.style.display = 'none'; return; }
  el.style.display = '';
  el.classList.toggle('on', on);
  el.style.left = `${(r.x + (s[0] * 0.5 + 0.5) * r.w) / dpr}px`;
  el.style.top = `${(canvas.height - (r.y + (s[1] * 0.5 + 0.5) * r.h)) / dpr}px`;
}

function planView(r: Rect, boxes: Box[], active: string, shown: Set<string>, all: boolean, outside: boolean) {
  // the whole carriage, the front to the right, William's window at the bottom (as the plan draws it)
  const x0 = -6.4, x1 = 6.9, z0 = -1.7, z1 = outside ? 3.4 : 1.7, aspect = r.w / r.h;
  let w = x1 - x0, h = z1 - z0;
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const vp = mul(ortho(-w / 2, w / 2, -h / 2, h / 2, 0.1, 40), lookAt([cx, 20, cz], [cx, 0, cz], [0, 0, -1]));
  R.frame(r, [0.07, 0.075, 0.08]);
  R.boxes(boxes.filter((b) => b.tag !== 'ceil' && b.tag !== 'glass' && !(b.tag === 'ext' && (b.c[1] > 2.5 || b.e > 0))), vp, [cx, 20, cz]);
  R.lines(camLines(true, active), vp, false);
  for (const k of CAM_KEYS) if (all || k === active) { label(k, vp, r, [CAMS[k].eye[0], 2.6, CAMS[k].eye[2]], k === active, true); shown.add(k); }
}

function draw() {
  const L = layout();
  const i = shotAt(t), shot = SHOTS[i], u = (t - STARTS[i]) / shot.secs;
  const st = state(t);
  const boxes = STATIC.concat(st.boxes);
  const active = shot.cam;
  const shown = new Set<string>();
  R.frame({ x: 0, y: 0, w: canvas.width, h: canvas.height }, BG);

  if (L.frame) {
    const r = L.frame, cam = shotCam(i, u);
    R.frame(r, [0, 0, 0]);
    if (cam) {
      const vp = mul(perspective(vfovFor(cam.mm), r.w / r.h, 0.03, 300), lookAt(cam.eye, cam.target, [0, 1, 0]));
      R.boxes(boxes.filter((b) => b.tag !== 'glass' && b.tag !== 'mark'), vp, cam.eye, 0.018, [0, 0, 0]);
      R.panes(boxes.filter((b) => b.tag === 'glass'), vp, cam.eye);
      // the carriage in the glass, as bright as it is (no boost for the men): strong against the night,
      // faint once the lit platform is outside
      const mirrored = boxes.filter((b) => b.tag === 'int' || b.tag === 'ceil' || b.tag === 'fig');
      const lit = clamp(1 - (Math.abs(st.platform) - 25) / 40, 0, 1);
      R.reflections(mirrored, vp, cam.eye, WALL, 0.26 - 0.18 * lit);
    }
    const css = { l: r.x / dpr, t: (canvas.height - r.y - r.h) / dpr, w: r.w / dpr, h: r.h / dpr };
    Object.assign($('frame').style, { left: `${css.l}px`, top: `${css.t}px`, width: `${css.w}px`, height: `${css.h}px` });
  }
  if (L.plan) planView(L.plan, boxes, active, shown, view === 'plan' || L.plan.w > 700 * dpr, Math.abs(st.platform) < 30 || shot.n >= 24);
  if (view === 'orbit') {
    const r = L.full;
    const eye: V3 = [orbit.at[0] + orbit.dist * Math.cos(orbit.pitch) * Math.cos(orbit.yaw), orbit.at[1] + orbit.dist * Math.sin(orbit.pitch), orbit.at[2] + orbit.dist * Math.cos(orbit.pitch) * Math.sin(orbit.yaw)];
    const vp = mul(perspective(0.8, r.w / r.h, 0.05, 300), lookAt(eye, orbit.at, [0, 1, 0]));
    R.frame(r, [0.07, 0.075, 0.08]);
    R.boxes(boxes.filter((b) => b.tag !== 'ceil' && b.tag !== 'glass' && !(b.tag === 'ext' && (b.c[1] > 2.5 || b.e > 0))), vp, eye, 0.01, [0.07, 0.075, 0.08]);
    R.lines(camLines(false, active), vp, true);
    for (const k of CAM_KEYS) { label(k, vp, r, CAMS[k].eye, k === active, true); shown.add(k); }
  }
  for (const [k, el] of labels) if (!shown.has(k)) el.style.display = 'none';

  // the words
  $('title').hidden = !(view === 'shot' && shot.cam === 'BLACK');
  const cue = cc ? CUES.find((c) => t >= c.from && t < c.to && !c.sound) ?? CUES.find((c) => t >= c.from && t < c.to) : undefined;
  const capEl = $('caption');
  const capText = cue ? (cue.sound ? `[${cue.text.replace(/[.]$/, '')}]` : cue.text) : '';
  if (capEl.dataset.k !== `${cue?.who}|${capText}`) {
    capEl.dataset.k = `${cue?.who}|${capText}`;
    capEl.innerHTML = '';
    if (cue) {
      if (cue.who) { const w = document.createElement('b'); w.textContent = speaker(cue.who); capEl.append(w, ' '); }
      const s = document.createElement('span'); s.textContent = capText; if (cue.sound) s.className = 'snd'; capEl.append(s);
    }
    capEl.hidden = !cue;
  }
  const revised = shot.mm !== shot.bibleMm || shot.camera !== shot.row.camera || shot.secs !== shot.row.secs || shot.see !== shot.row.see;
  $('shotline').textContent = `${shot.n} / ${SHOTS.length} · ${shot.setup}${shot.camera ? ' · ' + shot.camera : ''}${shot.cam === 'BLACK' ? '' : ' · ' + shot.mm + 'mm'}${revised ? ' · revised' : ''}`;
  panel.update(i);
  // on a phone the sheet fills the space between the picture and the timeline
  const sh = $('sheet');
  if (panel.open && narrow()) {
    const fr = $('frame').getBoundingClientRect();
    sh.style.top = `${Math.round(view === 'shot' ? fr.bottom + 6 : innerHeight * 0.42)}px`;
    sh.style.bottom = `${$('foot').offsetHeight}px`;
  } else { sh.style.top = ''; sh.style.bottom = ''; }
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('time').textContent = `${mm(t)} / ${mm(TOTAL)}`;
  segs.forEach((s, k) => s.classList.toggle('on', k === i));
  $('head').style.left = `${(t / TOTAL) * 100}%`;
}

// ─── the clock ───
let last = performance.now();
function tick(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) {
    t += dt;
    if (t >= TOTAL) { if (preview) t = Number(q.get('t') ?? 0) || 0; else { t = TOTAL - 0.001; playing = false; sync(); } }
    draw();
  }
  requestAnimationFrame(tick);
}

(window as unknown as Record<string, unknown>).__dialogue = {
  get t() { return t; }, get shot() { return SHOTS[shotAt(t)].n; }, get playing() { return playing; },
  seek: (x: number) => seek(x), play: () => { playing = true; sync(); }, pause: () => { playing = false; sync(); },
  view: (v: View) => { view = v; sync(); }, sheet: (k?: Tab) => { if (k) panel.show(k); else panel.hide(); sync(); }, ready: true,
  /** go to a point `u` (0–1) of the way through shot `n`, by its number in the sheet */
  at: (n: number, u = 0) => { const i = SHOTS.findIndex((s) => s.n === n); if (i >= 0) seek(STARTS[i] + clamp(u, 0, 0.999) * SHOTS[i].secs); },
  revised: REVISED,
};

const asked = q.get('sheet') as Tab | null;
if (asked && !preview) panel.show(TABS.some(([k]) => k === asked) ? asked : 'shot');
resize();
sync();
requestAnimationFrame(tick);
