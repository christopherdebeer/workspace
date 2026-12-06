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
 * `?pass=projected|coverage` (or Pass, g) the generated photographs on the carriage; `?t=` seconds or `?shot=` a shot to start at; `?view=shot|plan|orbit`; `?cc=0` no captions; `?ride=0` a camera rigidly still in the carriage;
 * `?sheet=shot|list|gen|bible|refs|script|rev` opens the sheet; `?rev=0` the sheet as written; `?paused`; `?preview` the lab's card
 * (no controls, looping). `window.__dialogue` is for a harness.
 */
import { Renderer, SLOTS, type Box, type Pass, type Rect, type Relief, type ActorEyes } from './gl';
import { CUES, SHOTS, STARTS, TOTAL, shotAt, speaker, type Setup } from './shots';
import { Voice } from './voice';
import { STILLS } from './stills';
import { TAKES, takeAt, trackAt, attentionAt, headAt, perfAt, takeIn, type AttentionKey, type Take, type Perf } from './takes';
import { faceAt, setHasTake } from './face';
import { loadActor, headModel, type ActorMesh } from './actor';
import { applyScreening, SCREENING_KEYS } from './screening';
import { PASSENGER } from './study';
import { cutFor, cutB, cutC, cutG, cutGTurns, cutStudy, takeFrameAt, frameTime, type TakeG, pathAt, clipTime, clipX, layout as cutLayout, type Cut, type Clip } from './cut';
import { Ambience } from './sound';
import { TABS, mountPanel, type Tab } from './panel';
import { BEATS, CAMS, CLASSES, GEO, LANDMARKS, WALL, carriage, classOf, shotCam, speedAt, state, WORLD, platformAt, studyDark, STUDY_WINDOW_X } from './world';
import { REVISED, revisionsFor } from './revisions';
import { OBSERVATIONS } from './projections';
import { MESHES } from './meshes';
import { ACTORS, type ActorPlate } from './actors';
import { clamp, dot, lookAt, mul, norm, ortho, perspective, project, rotY, sub, vfovAt, vfovFor, cross, type M4, type V3 } from './m';

const q = new URLSearchParams(location.search);
// (a named screening sets what the page doesn't: screening.ts)
const SCREENING = applyScreening(q);
const preview = q.has('preview');
if (preview) document.body.classList.add('preview');
/** `?plate`: the picture alone, filling the page at one pixel per pixel, nothing over it (for rendering plates) */
const plate = q.has('plate');
if (plate) document.body.classList.add('plate');
/** `?empty`: the set alone, nobody in it; `?cam=C3` (with `?mm=`) a camera of the plan in place of the shot's */
const empty = q.has('empty');
const v3q = (k: string) => { const v = (q.get(k) ?? '').split(',').map(Number); return v.length === 3 && v.every(Number.isFinite) ? (v as V3) : null; };
/** `?eye=x,y,z&target=x,y,z&mm=24` (named by `?cam=`): a camera of one's own, for surveying the set */
let freeCam: { eye: V3; target: V3; mm: number } | null = v3q('eye') && v3q('target') ? { eye: v3q('eye')!, target: v3q('target')!, mm: Number(q.get('mm')) || 24 } : null;
let camOverride: string | null = freeCam ? (q.get('cam') ?? 'survey') : q.get('cam') && CAMS[q.get('cam')!] ? q.get('cam')! : null;
/**
 * `?project=<id>`: a generated photograph (projections.ts) projected back onto the carriage through the camera it
 * was generated from. With no camera asked for, the picture is taken from that same camera; `?move=r,u,b` moves it
 * (metres to its right, up, back) and `?around=deg` swings it round the point it looks at, to see what survives.
 */
const obs = OBSERVATIONS.find((o) => o.id === q.get('project')) ?? null;
let obsReady = false;
const obsView = obs ? lookAt(obs.eye, obs.target, [0, 1, 0]) : null;
/** the observation's camera, moved as asked */
function obsCam() {
  const o = obs!, f = norm(sub(o.target, o.eye)), right = norm(cross(f, [0, 1, 0])), up = cross(right, f);
  const mv = (q.get('move') ?? '0,0,0').split(',').map(Number), [mr, mu, mb] = [mv[0] || 0, mv[1] || 0, mv[2] || 0];
  let eye: V3 = [o.eye[0] + right[0] * mr + up[0] * mu - f[0] * mb, o.eye[1] + right[1] * mr + up[1] * mu - f[1] * mb, o.eye[2] + right[2] * mr + up[2] * mu - f[2] * mb];
  let target: V3 = [o.target[0] + right[0] * mr + up[0] * mu, o.target[1] + right[1] * mr + up[1] * mu, o.target[2] + right[2] * mr + up[2] * mu];
  const a = ((Number(q.get('around')) || 0) * Math.PI) / 180;
  if (a) { const d = sub(eye, target), r = rotY(d, a); eye = [target[0] + r[0], target[1] + r[1], target[2] + r[2]]; }
  return { eye, target, mm: Number(q.get('mm')) || o.mm };
}
/** the photographs made over this geometry (projections.ts), for the Projected and Coverage passes */
// (`?obs=a,b`: just these, in this order)
const MINE = q.get('obs') ? q.get('obs')!.split(',').map((id) => OBSERVATIONS.find((o) => o.id === id)).filter((o): o is (typeof OBSERVATIONS)[number] => !!o && o.geo === GEO)
  : OBSERVATIONS.filter((o) => o.geo === GEO);
const PASSES: Pass[] = ['beauty', 'depth', 'normal', 'lines', 'ids', 'pose', ...(MINE.length ? ['projected', 'sources', 'coverage'] as Pass[] : [])];
const projPass = (p: Pass) => p === 'projected' || p === 'coverage' || p === 'sources';
// (the film opens on the photographs, where there are any: the Projected pass; plates and a single observation's
// `?project=` view start on the boxes)
let pass: Pass = PASSES.find((p) => p === q.get('pass')) ?? (!plate && !q.has('project') && PASSES.includes('projected') ? 'projected' : 'beauty');
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('view');
const R = new Renderer(canvas);
if (q.get('pick') === 'view') R.pick = 'view';
for (const m of Object.values(MESHES)) R.addMesh(m);
/** load observations and hand them to the renderer (all of them before any is drawn) */
let obsLoading = false;
let loaded: typeof OBSERVATIONS = [];
function loadObservations(list: typeof OBSERVATIONS) {
  if (obsLoading || !list.length) return;
  obsLoading = true;
  // (each photograph on its own: one that fails to load is left out, not the lot)
  Promise.allSettled(list.map((o) => new Promise<HTMLImageElement>((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = (document.documentElement.dataset.assets ?? '') + o.image; })))
    .then((res) => {
      const okd = res.map((r, k) => [r, list[k]] as const).filter(([r]) => r.status === 'fulfilled');
      list = okd.map(([, o]) => o);
      const ims = okd.map(([r]) => (r as PromiseFulfilledResult<HTMLImageElement>).value);
      if (!ims.length) { obsLoading = false; return; }
      ims.forEach((im, k) => { const o = list[k]; R.addObservation(im, mul(perspective(vfovAt(o.mm, o.aspect), o.aspect, 0.1, 40), lookAt(o.eye, o.target, [0, 1, 0])), o.eye, o.rides !== undefined); });
      R.sourceColours = list.map((o) => o.colour);
      loaded = list;
      if (q.get('own') === 'panel') assignOwners(loaded);
      legend();
      obsReady = true; if (!playing) draw();
    })
    .catch(() => { obsLoading = false; });
}
if (obs) loadObservations([obs]);
else if (projPass(pass)) loadObservations(MINE);
const STATIC = carriage();
WORLD.passengers = q.get('passengers') === '1';

type View = 'shot' | 'plan' | 'orbit';
let view: View = (['shot', 'plan', 'orbit'] as View[]).find((v) => v === q.get('view')) ?? 'shot';
let cc = q.get('cc') !== '0' && !q.has('plate');
let inset = q.get('plan') === '1';
let t = clamp(Number(q.get('t') ?? (q.get('shot') && !q.get('cut') ? STARTS[clamp(Number(q.get('shot')) - 1, 0, SHOTS.length - 1)] : 0)) || 0, 0, TOTAL - 0.01);
// (paused until a person presses Play: browsers won't start sound without them, and their first tap unlocks it;
// `?play` starts it moving anyway, silent until that tap, and the lab's preview card loops)
let playing = q.has('play') || preview;
/** the cut being played (cut.ts): none for the revised film as the sheet has it, or an edit of it (`?cut=b`) */
let CUT: Cut | null = cutFor(q);
let CL = CUT ? cutLayout(CUT) : null;
/** the length of what's playing */
const total = () => CL?.total ?? TOTAL;
/** where the player's clock is in the source film: the clip it's in, how far through, and the source time */
/**
 * Cut time to the film's two source clocks (cut.ts, clipTime): `ts`, the picture's (what the camera sees), and `es`,
 * the event's (what's heard: voices, captions, the train's sound). They differ only in a cutaway (a clip's `picture`).
 * `held`: the event is paused here (a held clip), while life (`t`, the cut's own clock) goes on.
 */
function src(tc: number): { ts: number; es: number; k: number; u: number; held: boolean } {
  if (!CUT || !CL) return { ts: tc, es: tc, k: -1, u: 0, held: false };
  let k = 0; while (k + 1 < CUT.clips.length && CL.starts[k + 1] <= tc) k++;
  const c = CUT.clips[k], dur = c.secs ?? c.src[1] - c.src[0], x = clamp(tc - CL.starts[k], 0, dur - 1e-4);
  const ct = clipTime(c, x);
  return { ts: ct.pts, es: ct.ets, k, u: x / dur, held: ct.held };
}
/** the recorded lines, spoken at their cues while the film plays (voice.ts); `?voice=0` for captions alone */
const VO = new Voice(document.documentElement.dataset.assets ?? '', q);
let voiceOn = q.get('voice') !== '0' && !q.has('plate');
/** the carriage's sound (sound.ts), made from the train's own motion; `?sound=0` for silence but the voices */
const soundOn = q.get('sound') !== '0' && !q.has('plate');
const atBeat = (n: number) => STARTS[n - 1];
const AMB = new Ambience({
  chime: atBeat(BEATS.arrive) + 0.1, doors: atBeat(BEATS.doors) + 0.05,
  pen: [atBeat(BEATS.writes) + 0.6, atBeat(BEATS.writes) + 3.4],
  brakeFrom: atBeat(BEATS.arrive), brakeTo: atBeat(BEATS.leaves) + SHOTS[BEATS.leaves - 1].secs,
});
let dpr = 1;

const COL: Record<Setup, string> = {
  Wide: '#8a8f93', 'Two-shot': '#5f86b8', 'William single': '#4f9a95', 'Stranger single': '#8d6aa8',
  Reflection: '#b2689a', Insert: '#c4a548', Platform: '#6f9e64', Post: '#b8794a',
};
const BG: V3 = [0.043, 0.045, 0.05];
const ACCENT: V3 = [1, 0.42, 0.12];

// ─── the timeline ───
const bar = $('bar');
let segs: HTMLElement[] = [];
/** the timeline's segments: the sheet's shots, or the cut's clips (each coloured as the shot it comes from) */
function buildBar() {
  bar.innerHTML = (CUT && CL ? CUT.clips.map((c, i) => { const s = SHOTS[c.n - 1]; return `<i data-i='${i}' style='flex:${c.secs ?? c.src[1] - c.src[0]};background:${COL[s.setup]}' title='${c.n} · ${c.note}'></i>`; })
    : SHOTS.map((s, i) => `<i data-i='${i}' style='flex:${s.secs};background:${COL[s.setup]}' title='${s.n} · ${s.setup}'></i>`)).join('') + `<span class='fill' id='fill'></span><b id='head'></b>`;
  bar.setAttribute('aria-valuemax', String(Math.round(total())));
  segs = [...bar.querySelectorAll('i')] as HTMLElement[];
}
buildBar();
const scrub = (e: PointerEvent) => {
  const r = bar.getBoundingClientRect();
  seek(clamp((e.clientX - r.left) / r.width, 0, 0.9999) * total());
};
bar.addEventListener('pointerdown', (e) => { bar.setPointerCapture(e.pointerId); scrub(e); bar.onpointermove = scrub; });
const unscrub = () => { bar.onpointermove = null; };
bar.addEventListener('pointerup', unscrub);
// (the timeline from the keyboard: arrows five seconds, page keys thirty, home and end)
bar.addEventListener('keydown', (e) => {
  const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : e.key === 'PageUp' ? 30 : e.key === 'PageDown' ? -30 : 0;
  if (d) { e.preventDefault(); e.stopPropagation(); seek(t + d); sync(); }
  else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); seek(0); sync(); }
  else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); seek(total() - 0.01); sync(); }
});
bar.addEventListener('pointercancel', unscrub);

function seek(x: number) { VO.stop(); AMB.stop(); t = clamp(x, 0, total() - 0.001); if (playing && voiceOn) VO.startAt(src(t).es); if (!playing) draw(); }
const jump = (d: number) => {
  if (CUT && CL) { const k = src(t).k, into = t - CL.starts[k], j = d < 0 && into > 0.6 ? k : clamp(k + d, 0, CUT.clips.length - 1); return seek(CL.starts[j] + 0.001); }
  const i = shotAt(t);
  const into = t - STARTS[i];
  const k = d < 0 && into > 0.6 ? i : clamp(i + d, 0, SHOTS.length - 1);
  seek(STARTS[k] + 0.001);
};
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);
/** play another cut (from its start) */
function setCut(c: Cut | null) { CUT = c; CL = c ? cutLayout(c) : null; buildBar(); VO.stop(); AMB.stop(); t = 0; sync(); }
/** the Cut button: the revised film, cut B ending on the Stranger, cut B ending on the platform, round again */
const CUTS = [() => null, () => cutB('stranger'), () => cutB('platform'), () => cutB('exit'), () => cutC(), () => cutC(true), () => cutC('notebook'), () => cutG(), () => cutGTurns(), ...(PASSENGER ? [() => cutStudy('wide'), () => cutStudy('thumb')] : [])];
const CUT_IDS = [null, 'b-stranger', 'b-platform', 'b-exit', 'c', 'c-stay', 'c-stay-note', 'g', 'g-turn', ...(PASSENGER ? ['p-wide', 'p-thumb'] : [])];
function nextCut() { setCut(CUTS[(CUT_IDS.indexOf(CUT?.id ?? null) + 1) % CUTS.length]()); }
/** the cuts as a viewer chooses them: a name and what it does */
const CUT_NAMES: Record<string, [string, string]> = {
  a: ['Cut A · Original edit', 'The film as the sheet plans it: the Stranger seen watching before he speaks, singles for each line, his notebook at the end.'],
  'b-stranger': ['Cut B · Stranger ending', 'Held in the two-shot so William’s eyes move first; the ledger heard over his face; it ends on the Stranger alone.'],
  'b-platform': ['Cut B · Platform ending', 'Cut B, then after the Stranger’s ending, William on the platform as the train leaves.'],
  'b-exit': ['Cut B · Direct to platform', 'Cut B through “Good evening”, then straight to William on the platform: no notebook, no last look at the Stranger.'],
  c: ['Cut C · Continuous take', 'One camera from the empty seat opposite, the whole scene unbroken; it follows William off the train and rests on him on the platform.'],
  'c-stay': ['Cut C · The camera stays', 'The same unbroken take, but when William gets up the camera keeps its seat: he leaves, and we stay with the Stranger beside the empty place.'],
  g: ['Cut G · Generated takes', 'The sheet’s shots in order with the generated video takes where they’ve landed (the Stranger rising, the brush, the lines), the projection elsewhere.'],
  'p-wide': ['Study · Window, then the wide', 'The passenger study: half a minute at the window (the carriage in the glass, the Stranger there from the first frame), then the wide of him watching; from William leaving straight to the platform, half a minute aboard as the train leaves him.'],
  'p-thumb': ['Study · Window, then the thumb', 'The same study, but out of the window to William’s thumb on the page: the wide of the Stranger watching left out, so what the glass showed stays uncertain.'],
  'c-stay-note': ['Cut C · Stays, with the notebook', 'The camera stays with the Stranger beside the empty seat, and from the same seat take 232 plays: he writes a line in his notebook and shakes his head.'],
  'g-turn': ['Cut G · Shot 9 starts early', 'Cut G, but shot 9 starts sooner, over the Stranger’s “I’ve been watching you”: William’s eyes lift from the book and he turns before “Excuse me!?”; the Stranger’s close-up loses most of its take.'],
};
const cutKey = () => CUT?.id ?? 'a';
function buildCutMenu() {
  const m = $('cutmenu'); m.innerHTML = '';
  CUT_IDS.forEach((id, k) => {
    const key = id ?? 'a', [name, what] = CUT_NAMES[key];
    const b = document.createElement('button'); b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(cutKey() === key));
    const n = document.createElement('b'); n.textContent = name; const d = document.createElement('span'); d.textContent = what; b.append(n, d);
    // (choosing one plays it from its beginning; the one playing just closes the menu)
    // (with Production open, the same moment in the other cut, to compare one event's treatments; for a viewer, from
    // the beginning)
    b.onclick = () => {
      closeCutMenu(); if (cutKey() === key) return;
      VO.unlock(); const was = src(t).es, compare = !$('prod').hidden;
      setCut(CUTS[k]());
      if (compare) { const x = cutTimeOf(was); if (x !== null) { t = x; draw(); sync(); return; } }
      playing = false; toggle0();
    };
    m.append(b);
  });
}
/** the cut time at which the current cut shows source second x, or null if it never does */
function cutTimeOf(x: number): number | null {
  if (!CUT || !CL) return x;
  const k = CUT.clips.findIndex((c) => x >= c.src[0] && x < c.src[1]);
  if (k < 0) return null;
  return CL.starts[k] + clipX(CUT.clips[k], x);
}
function closeCutMenu() { $('cutmenu').hidden = true; $('cutbtn').setAttribute('aria-expanded', 'false'); }
function openCutMenu() { buildCutMenu(); $('cutmenu').hidden = false; $('cutbtn').setAttribute('aria-expanded', 'true'); ($('cutmenu').querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus(); }
/** the next cast: every pairing of the shortlists in turn, then voices off, then round again */
function nextCast() {
  const W = VO.list('william'), S = VO.list('stranger');
  if (!W.length || !S.length) return;
  if (!voiceOn) { voiceOn = true; VO.setCast('william', W[0]); VO.setCast('stranger', S[0]); return sync(); }
  const i = W.indexOf(VO.cast.william), j = S.indexOf(VO.cast.stranger);
  if (j + 1 < S.length) VO.setCast('stranger', S[j + 1]);
  else if (i + 1 < W.length) { VO.setCast('william', W[i + 1]); VO.setCast('stranger', S[0]); }
  else { voiceOn = false; VO.stop(); }
  sync();
}
const toggle = () => { VO.unlock(); toggle0(); };
const toggle0 = () => { if (!playing && t >= total() - 0.01) t = 0; playing = !playing; if (playing && voiceOn) VO.startAt(src(t).es); sync(); };
$('play').onclick = toggle;

/**
 * Attention marks (`&marks=1`, the study's screening): no timeline and no clock on screen; a Mark button (or the
 * key k) notes the moment whenever attention changes (something found, the eye moving to someone, losing interest).
 * The marks are kept in this browser for this link, and shown at the end, to copy: where in the film (the cut's
 * seconds), which shot, and the event's own second, so they can be laid against the assembly afterwards.
 */
const MARKING = q.has('marks');
const MARK_KEY = `dialogue-marks:${location.search}`;
const marks: { at: number; shot: number | null; event: number }[] = (() => { try { return JSON.parse(localStorage.getItem(MARK_KEY) ?? '[]'); } catch { return []; } })();
function mark() {
  const at = src(t), clip = CUT && at.k >= 0 ? CUT.clips[at.k] : null;
  marks.push({ at: Math.round(t * 10) / 10, shot: clip?.n ?? SHOTS[shotAt(at.ts)].n, event: Math.round(at.es * 10) / 10 });
  try { localStorage.setItem(MARK_KEY, JSON.stringify(marks)); } catch { /* kept for this visit only */ }
  const b = $('markbtn'); b.textContent = `Mark · ${marks.length}`; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 250);
}
function showMarks() {
  const box = $('marks'); box.hidden = false;
  const ta = box.querySelector('textarea')!;
  ta.value = `${CUT?.title ?? 'The film'}${q.get('exit') ? ` (exit: ${q.get('exit')})` : ''}\n` + marks.map((m, i) => `${i + 1}. ${m.at.toFixed(1)} s, shot ${m.shot} (event ${m.event.toFixed(1)} s)`).join('\n');
}
if (MARKING) {
  document.body.classList.add('marking');
  const b = document.createElement('button'); b.id = 'markbtn'; b.textContent = marks.length ? `Mark · ${marks.length}` : 'Mark'; b.title = 'Mark where your attention changes (k)';
  b.onclick = (e) => { e.stopPropagation(); mark(); };
  $('play').after(b);
  addEventListener('keydown', (e) => { if (e.key === 'k' && !(e.target instanceof HTMLTextAreaElement)) mark(); });
  const box = document.createElement('div'); box.id = 'marks'; box.hidden = true;
  box.innerHTML = '<p>Where your attention changed. Copy them to the production sheet’s screening notes.</p><textarea readonly></textarea><div><button data-k="copy">Copy</button><button data-k="clear">Clear and watch again</button><button data-k="close">Close</button></div>';
  box.onclick = (e) => {
    const k = (e.target as HTMLElement).dataset.k;
    if (k === 'copy') navigator.clipboard?.writeText(box.querySelector('textarea')!.value);
    if (k === 'clear') { marks.length = 0; try { localStorage.removeItem(MARK_KEY); } catch { /* */ } b.textContent = 'Mark'; box.hidden = true; t = 0; sync(); }
    if (k === 'close') box.hidden = true;
  };
  document.body.append(box);
}
$('prev').onclick = () => jump(-1);
$('next').onclick = () => jump(1);
$('cc').onclick = () => { cc = !cc; sync(); };
$('vo').onclick = () => { VO.unlock(); nextCast(); };
$('cutbtn').onclick = () => { VO.unlock(); if ($('cutmenu').hidden) openCutMenu(); else closeCutMenu(); };
// (production: every tool, in one panel over the picture)
$('prodbtn').onclick = () => { const p = $('prod'); p.hidden = !p.hidden; sync(); };
// (the film as it's set now, as a link that plays exactly it, and whether the assets still match a screening's)
let manifestDigest = '';
fetch((document.documentElement.dataset.assets ?? '') + 'manifest.json').then((r) => r.json()).then((m) => { manifestDigest = m.digest; sync(); }).catch(() => {});
function screeningLink() {
  const u = new URLSearchParams();
  if (CUT) { const [c, e] = CUT.id === 'c' ? ['c', ''] : CUT.id === 'c-stay' ? ['c', 'stay'] : ['b', CUT.id.slice(2)]; u.set('cut', c); if (e) u.set('end', e); }
  if (voiceOn) { u.set('william', VO.cast.william); u.set('stranger', VO.cast.stranger); } else u.set('voice', '0');
  if (TAKE) u.set('take', TAKE.id);
  u.set('heads', String(HEADS)); if (HANDHELD) u.set('ride', 'handheld');
  if (RELIEF_K !== 1) u.set('relief', String(RELIEF_K)); if (!RELIEF) u.set('relief', '0');
  if (!REVISED) u.set('rev', '0');
  u.set('cc', cc ? '1' : '0');
  if (manifestDigest) u.set('assets', manifestDigest);
  return `${location.origin}${location.pathname}?${u}`;
}
$('sharebtn').onclick = () => {
  const link = screeningLink(), b = $('sharebtn');
  const done = (ok: boolean) => { b.textContent = ok ? 'Link copied' : 'Copy failed: see the console'; setTimeout(() => { b.textContent = 'Copy screening link'; }, 2000); };
  console.log('screening:', link);
  (navigator.clipboard?.writeText(link) ?? Promise.reject()).then(() => done(true), () => { prompt('The screening link', link); done(false); });
};
// (sound: the voices and the carriage together, off and back as they were)
let muted = q.get('mute') === '1';
$('snd').onclick = () => { VO.unlock(); muted = !muted; applyMute(); sync(); };
function applyMute() { VO.muted = muted; AMB.level = muted ? 0 : 1; if (muted) { VO.stop(); } else if (playing && voiceOn) VO.startAt(src(t).es); }
// (fullscreen: the whole player, the picture, its stills, captions and controls together; where the browser won't
// (an iPhone allows it only for video), a theatre view: the picture as large as the window allows, the title away)
const canFull = !!(document.documentElement.requestFullscreen || (document.documentElement as any).webkitRequestFullscreen) && !/iPhone|iPod/.test(navigator.userAgent);
let theatre = false;
function toggleFull() {
  VO.unlock();
  if (canFull) {
    const d = document as any;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else { const el = document.documentElement as any; (el.requestFullscreen || el.webkitRequestFullscreen).call(el); }
  } else { theatre = !theatre; document.body.classList.toggle('theatre', theatre); $('fsx').hidden = !theatre; sync(); }
}
$('fs').onclick = toggleFull;
$('fsx').onclick = toggleFull;
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { sync(); resize(); });
// (the controls recede while the film plays, three seconds after the last touch; a tap brings them back without
// pausing; they stay while paused, while a menu is open, or while one of them has focus)
let lastPoke = performance.now();
const poke = () => { lastPoke = performance.now(); if (document.body.classList.contains('idle')) { document.body.classList.remove('idle'); } };
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'touchstart'] as const) addEventListener(ev, poke, { passive: true });
function idleCheck() {
  const busy = !playing || !$('cutmenu').hidden || !$('prod').hidden || panel.open || (!!document.activeElement && document.activeElement.matches(':focus-visible') && ($('ctl').contains(document.activeElement) || $('hud').contains(document.activeElement)));
  document.body.classList.toggle('idle', !busy && performance.now() - lastPoke > 3000 && !plate && !preview);
}
setInterval(idleCheck, 500);
// (the veil: the title until the photographs and the cards are in, so the first thing seen is the film, not boxes;
// ten seconds at most)
const veilFrom = performance.now();
const veilCheck = () => {
  const v = $('veil'); if (v.classList.contains('gone')) return;
  const ready = (!projPass(pass) || obsReady) && (!cardsWanted() || cardsDone >= ACTORS.length);
  if (ready || performance.now() - veilFrom > 10000 || plate || preview) { v.classList.add('gone'); setTimeout(() => { v.hidden = true; }, 700); }
  else setTimeout(veilCheck, 150);
};
setTimeout(veilCheck, 0);
applyMute();
addEventListener('pointerdown', (e) => { const m = $('cutmenu'); if (!m.hidden && !m.contains(e.target as Node) && e.target !== $('cutbtn')) closeCutMenu(); }, true);
// (depth in a held shot: the relief cards' heads moving on their necks, the camera floating as if held, both, neither)
const DEPTH_MODES = [['Still', 0, false], ['Heads', 1, false], ['Handheld', 0, true], ['Heads · handheld', 1, true]] as const;
const depthMode = () => DEPTH_MODES.findIndex(([, h, c]) => (HEADS > 0 ? 1 : 0) === h && HANDHELD === c);
const nextDepth = () => { const m = DEPTH_MODES[(Math.max(0, depthMode()) + 1) % DEPTH_MODES.length]; HEADS = m[1]; HANDHELD = m[2]; sync(); if (!playing) draw(); };
$('depthbtn').onclick = nextDepth;
// (the takes: none, then each in turn; a take is directed in cut B's two-shot, so choosing one opens that cut there)
const nextTake = () => {
  const k = TAKE ? TAKES.indexOf(TAKE) + 1 : 0; TAKE = k < TAKES.length ? TAKES[k] : null;
  // (shot 8's takes play in cut B's two-shot or cut C's; elsewhere, open cut B for them. 22's play in any cut)
  if (TAKE && TAKE.shot === 8 && !(CUT && (CUT.id.startsWith('b-') || CUT.id.startsWith('c')))) setCut(cutB('stranger'));
  if (TAKE) { (window as any).__dialogue?.at(TAKE.shot, 0.3); }
  sync(); if (!playing) draw();
};
$('takebtn').onclick = () => { VO.unlock(); nextTake(); };
// (the first tap or key anywhere arms the sound)
for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => VO.unlock(), { once: true, capture: true });
VO.load(CUES, (x) => SHOTS[shotAt(x)].n).then(() => sync());
setHasTake((who, c) => VO.covers(who, c.from));
const nextPass = () => {
  pass = PASSES[(PASSES.indexOf(pass) + 1) % PASSES.length];
  if (projPass(pass) && !obs) loadObservations(MINE);
  if (cardsWanted()) loadCards();
  sync();
};
$('pass').onclick = nextPass;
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
  if ((e.target as HTMLElement)?.closest?.('#cutmenu') && e.key !== 'Escape') return;
  if (e.key === ' ') { if ((e.target as HTMLElement)?.tagName === 'BUTTON') return; e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowLeft') jump(-1);
  else if (e.key === 'ArrowRight') jump(1);
  else if (e.key === 'c') { cc = !cc; sync(); }
  else if (e.key === 'v') nextCast();
  else if (e.key === 'k') nextCut();
  else if (e.key === 'h') nextDepth();
  else if (e.key === 'j') nextTake();
  else if (e.key === 'w') { view = view === 'shot' ? 'plan' : view === 'plan' ? 'orbit' : 'shot'; sync(); }
  else if (e.key === 'm') { $('snd').click(); }
  else if (e.key === 'f') toggleFull();
  else if (e.key === 'p') { inset = !inset; sync(); }
  else if (e.key === 'g') nextPass();
  else if (e.key === 's') { panel.toggle(); sync(); }
  else if (e.key === 'Escape') { if (!$('cutmenu').hidden) closeCutMenu(); else if (panel.open) panel.hide(); else if (!$('prod').hidden) $('prod').hidden = true; else if (theatre) toggleFull(); sync(); }
});
function sync() {
  if (!playing) { VO.stop(); AMB.stop(); }
  const cb = $('cutbtn');
  if (cb) cb.textContent = `${CUT_NAMES[cutKey()][0]} ▾`;
  const prodOpen = !$('prod').hidden;
  document.body.classList.toggle('prod', prodOpen);
  $('prodbtn').classList.toggle('on', prodOpen); $('prodbtn').setAttribute('aria-expanded', String(prodOpen));
  $('snd').textContent = muted ? 'Sound off' : 'Sound'; $('snd').setAttribute('aria-pressed', String(!muted)); $('snd').classList.toggle('on', !muted);
  const full = !!((document as any).fullscreenElement || (document as any).webkitFullscreenElement);
  $('fs').textContent = full ? 'Exit fullscreen' : canFull ? 'Fullscreen' : theatre ? 'Exit theatre' : 'Theatre';
  const tb = $('takebtn');
  // (a blind screening names no take: the versions are told apart by the screening's letter alone)
  if (tb) { tb.textContent = TAKE ? (q.has('blind') ? 'Take' : TAKE.title) : 'Take'; tb.classList.toggle('on', !!TAKE); tb.title = 'A directed take (j): William’s response to “I’ve been watching you” in cut B’s two-shot: the card’s three, and the canonical head’s 4 (one decision), 4b and 4x (takes.ts)'; }
  const db = $('depthbtn');
  if (db) { const m = depthMode(); db.textContent = m >= 0 ? DEPTH_MODES[m][0] : `Heads ×${HEADS}`; db.classList.toggle('on', HEADS > 0 || HANDHELD); db.title = 'Depth in a held shot (h): still; the heads moving a little on their necks; the camera floating as if held; both. The relief cards show it'; }
  const vo = $('vo');
  if (vo) { vo.textContent = voiceOn ? `${cap(VO.cast.william)} · ${cap(VO.cast.stranger)}` : 'Voices off'; vo.classList.toggle('on', voiceOn); vo.title = `Voices: ${VO.coverage} lines recorded in this cast (v cycles the cast)`; }
  $('play').textContent = playing ? 'Pause' : 'Play';
  $('play').setAttribute('aria-pressed', String(playing));
  $('cc').classList.toggle('on', cc); $('cc').setAttribute('aria-pressed', String(cc));
  $('pass').textContent = pass === 'beauty' ? 'Pass' : pass.charAt(0).toUpperCase() + pass.slice(1);
  $('pass').classList.toggle('on', pass !== 'beauty');
  $('pass').hidden = view === 'plan';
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
  dpr = plate ? 1 : Math.min(devicePixelRatio || 1, 2) * (preview ? 0.6 : 1);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if (!playing) draw();
}
addEventListener('resize', resize);

/** the picture's rectangle and the plan's, in device pixels from the bottom left */
function layout(): { frame: Rect | null; plan: Rect | null; full: Rect } {
  const W = canvas.width, H = canvas.height;
  if (plate) { const all: Rect = { x: 0, y: 0, w: W, h: H }; return { frame: all, plan: null, full: all }; }
  // (the picture's rectangle is the window's own, whatever controls are shown: they lie over it or in its letterbox, so
  // a button never makes William's face smaller and controls receding never makes it jump; only the production sheet,
  // on a wide screen, takes a side of it)
  const top = 0, bot = 0;
  const side = panel.open && innerWidth >= 1000 ? $('sheet').offsetWidth * dpr : 0;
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
  const ts = src(t).ts, i = shotAt(ts), sc = shotCam(i, (ts - STARTS[i]) / SHOTS[i].secs);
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

/** the camera the picture is taken through now: the shot's, or the one `?cam=` names */
/**
 * The ride: a camera rigged in a moving carriage isn't perfectly still against it. A few millimetres of sway and
 * bounce and a few hundredths of a degree of pan and tilt, at the frequencies a carriage rides at (lateral sway under
 * a hertz, vertical bounce near two), growing with the train's speed; under braking the rig nods forward. Off in
 * the plates (conditioning images are still) and with `?ride=0`. A video model is told it in words instead.
 */
const RIDE = !plate && q.get('ride') !== '0';
/** `?ride=handheld`: the camera floats as if held, a centimetre or so each way, on top of the train's shake */
let HANDHELD = q.get('ride') === 'handheld';
function ride(cam: { eye: V3; target: V3; mm: number }, t: number) {
  if (!RIDE) return cam;
  const a = clamp(speedAt(t) / 18, 0, 1), brake = Math.max(0, -(speedAt(t + 0.1) - speedAt(t - 0.1)) / 0.2);
  const w = (f: number, p = 0) => Math.sin(2 * Math.PI * f * t + p);
  const f = norm(sub(cam.target, cam.eye)), right = norm(cross(f, [0, 1, 0])), up = cross(right, f), dist = Math.hypot(...sub(cam.target, cam.eye));
  const dx = a * (0.0018 * w(0.83) + 0.0008 * w(1.37, 1)), dy = a * (0.0012 * w(2.1, 0.4) + 0.0005 * w(3.3, 2));
  const deg = Math.PI / 180, pan = a * 0.025 * deg * w(0.93, 1.7), tilt = a * 0.02 * deg * w(1.9) - 0.06 * deg * brake;
  if (HANDHELD) {
    // (an operator's float: slow, a centimetre or so across and up, half that in and out, and a little pan and tilt)
    const hx = 0.012 * (0.6 * w(0.21) + 0.4 * w(0.47, 2)), hy = 0.008 * (0.6 * w(0.17, 1) + 0.4 * w(0.39, 3)), hz = 0.006 * w(0.13, 0.5);
    const hp = 0.25 * deg * (0.7 * w(0.19, 2.2) + 0.3 * w(0.53)), ht = 0.18 * deg * (0.7 * w(0.15, 0.7) + 0.3 * w(0.44, 1.1));
    const e = [cam.eye[0] + right[0] * hx + up[0] * hy + f[0] * hz, cam.eye[1] + right[1] * hx + up[1] * hy + f[1] * hz, cam.eye[2] + right[2] * hx + up[2] * hy + f[2] * hz] as V3;
    const tg0 = [cam.target[0] + right[0] * (hx + hp * dist) + up[0] * (hy + ht * dist), cam.target[1] + right[1] * (hx + hp * dist) + up[1] * (hy + ht * dist), cam.target[2] + right[2] * (hx + hp * dist) + up[2] * (hy + ht * dist)] as V3;
    cam = { ...cam, eye: e, target: tg0 };
  }
  const off = (v: V3, k: number): V3 => [v[0] + (right[0] * dx + up[0] * dy) * k, v[1] + (right[1] * dx + up[1] * dy) * k, v[2] + (right[2] * dx + up[2] * dy) * k];
  const eye = off(cam.eye, 1), tg = off(cam.target, 1);
  return { ...cam, eye, target: [tg[0] + (right[0] * pan + up[0] * tilt) * dist, tg[1] + (right[1] * pan + up[1] * tilt) * dist, tg[2] + (right[2] * pan + up[2] * tilt) * dist] as V3 };
}
function frameCam(i: number, u: number) {
  if (obs && !q.has('cam') && !freeCam) return obsCam();
  if (!camOverride) { const c = shotCam(i, u); return c ? ride(c, t) : c; }
  if (freeCam) return freeCam;
  const c = CAMS[camOverride];
  return { eye: c.eye, target: c.target, mm: Number(q.get('mm')) || lensOf(camOverride, SHOTS.length - 1) };
}

/** the ID colour of each box, for the ids pass (boxes with no class, the marks, are left out) */
const idCol = (b: Box): Box | null => { const k = classOf(b); return k ? { ...b, col: CLASSES[k].rgb.map((x) => x / 255) as V3, e: 1 } : null; };
/** whether the lit platform is out there to be seen: then the passes look through the glass, else it's a surface */
const seeThrough = (platform: number, n: number) => Math.abs(platform) < 90 && n >= 21;

/** the conditioning passes, drawn into the picture's rectangle */
function drawPass(r: Rect, boxes: Box[], vp: M4, view: M4, eye: V3, st: ReturnType<typeof state>, n: number, dr: [number, number]) {
  // (in a shot in the window glass, at night, the passes show what the glass shows: the carriage mirrored in it)
  const glass = SHOTS.find((s) => s.n === n)!.setup === 'Reflection' && !camOverride && !seeThrough(st.platform, n);
  const solid = boxes.filter((b) => b.tag !== 'mark' && !(b.tag === 'glass' && (glass || seeThrough(st.platform, n))));
  const ids = (list: Box[]) => list.map(idCol).filter((b): b is Box => !!b);
  const kind = pass as 'depth' | 'normal' | 'ids' | 'lines';
  if (kind === 'lines') R.frame(r, [1, 1, 1]);
  R.pass(kind, kind === 'ids' ? ids(solid) : solid, vp, view, eye, dr);
  if (glass) {
    const seen = boxes.filter((b) => b.tag === 'int' || b.tag === 'ceil' || b.tag === 'fig');
    R.mirrorPass(kind, kind === 'ids' ? ids(seen) : seen, boxes.filter((b) => b.tag === 'glass'), vp, view, eye, WALL, dr);
  }
}

// ─── who is in view, and which of their joints the camera can see ───
// (a window surround's bounds would close the window: the surround is a frame, not a solid)
const SOLID = STATIC.filter((b) => (b.tag === 'int' || b.tag === 'ceil') && !b.mesh?.startsWith('window') && b.mesh !== 'cove');
const PANES = STATIC.filter((b) => b.tag === 'glass');
/** does the segment a→b pass through a box (the carriage's boxes are all square to it)? */
function hits(a: V3, b: V3, box: Box): boolean {
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const lo = box.c[k] - box.s[k] / 2, hi = box.c[k] + box.s[k] / 2, d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) { if (a[k] < lo || a[k] > hi) return false; continue; }
    let u = (lo - a[k]) / d, v = (hi - a[k]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return t1 > 0.02 && t0 < 0.97;
}
const clear = (a: V3, b: V3) => !SOLID.some((x) => hits(a, b, x));
/** OpenPose's sides swap in a mirror: the reflection's right arm is where a left arm would be */
const MIRROR_ORDER = [0, 1, 5, 6, 7, 2, 3, 4, 11, 12, 13, 8, 9, 10, 15, 14, 17, 16];
interface InView { who: string; head: V3; joints: V3[]; faces: V3; seen: boolean[]; glass: boolean }
/**
 * Everyone the camera could show: each figure, with which joints it can see past the carriage; and for a shot
 * in the window glass at night, each figure as reflected in the glass on the side the camera faces (seen where
 * the line of sight lands on a pane and nothing is in the way either side of it).
 */
function inView(st: ReturnType<typeof state>, eye: V3, target: V3, shot: (typeof SHOTS)[number]): InView[] {
  const out: InView[] = st.figures.map((f) => ({ who: f.who, head: f.head, joints: f.joints, faces: f.faces, seen: f.joints.map((j) => clear(eye, j)), glass: false }));
  if (shot.setup === 'Reflection' && !camOverride && !seeThrough(st.platform, shot.n)) {
    const side = Math.sign(target[2] - eye[2]) || 1, wz = side * WALL;
    for (const f of st.figures) {
      const m = (p: V3): V3 => [p[0], p[1], 2 * wz - p[2]];
      const joints = MIRROR_ORDER.map((k) => m(f.joints[k]));
      const real = MIRROR_ORDER.map((k) => f.joints[k]);
      const seen = joints.map((j, k) => {
        const s = (wz - eye[2]) / (j[2] - eye[2]);
        if (!(s > 0 && s < 1)) return false;
        const q: V3 = [eye[0] + (j[0] - eye[0]) * s, eye[1] + (j[1] - eye[1]) * s, wz - side * 0.05];
        const onPane = PANES.some((b) => Math.abs(q[0] - b.c[0]) <= b.s[0] / 2 && Math.abs(q[1] - b.c[1]) <= b.s[1] / 2 && Math.sign(b.c[2]) === side);
        return onPane && clear(eye, q) && clear(q, real[k]);
      });
      out.push({ who: `${f.who} (in the glass)`, head: m(f.head), joints, faces: [f.faces[0], f.faces[1], -f.faces[2]], seen, glass: true });
    }
  }
  return out;
}
/** the depth pass's range for a picture: from a little short of the nearest person in it, out to the far end
 * (out to the station when it's there to see) */
function depthRange(people: InView[], eye: V3, target: V3, platform: number, n: number): [number, number] {
  const fwd = norm(sub(target, eye));
  const ds = people.filter((p) => p.seen.some(Boolean)).map((p) => dot(sub(p.head, eye), fwd)).filter((d) => d > 0.2);
  const near = clamp(0.6 * (ds.length ? Math.min(...ds) : 1.5), 0.3, 3);
  return [Math.round(near * 100) / 100, seeThrough(platform, n) ? 40 : 12];
}

// ─── the pose pass: OpenPose's COCO-18 skeleton, its limb colours, over black ───
const LIMBS = [[1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10], [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17]];
const POSE_COL = [[255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0], [0, 255, 0], [0, 255, 85], [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255], [0, 0, 255], [85, 0, 255], [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85]];
const poseCanvas = document.createElement('canvas');
poseCanvas.id = 'pose';
Object.assign(poseCanvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'none' });
$('frame').prepend(poseCanvas);
/** the made stills, over the frame (open gate, cropped to the film's 2.39:1 by covering it, centred as the extraction is) */
const stillImgs = [0, 1].map(() => { const im = document.createElement('img'); im.className = 'still'; im.alt = ''; im.hidden = true; return im; });
$('frame').prepend(...stillImgs); // (in order: the second, the end of 26, over the first)
/** a clip's generated take (cut G), muted, over the projection: kept on the film's clock, its lips on the line's cue */
const takeVideo = document.createElement('video');
Object.assign(takeVideo, { muted: true, playsInline: true, preload: 'auto', className: 'still', hidden: true });
takeVideo.setAttribute('muted', ''); takeVideo.setAttribute('playsinline', '');
$('frame').append(takeVideo);
// (paused, a seek asked for before the video had loaded is put right once it has)
takeVideo.addEventListener('loadedmetadata', () => { if (!playing) draw(); });
const takeBlobs = new Map<string, string>();
/**
 * seconds into a clip's video at x seconds into the clip, and the rate it runs at there: the video's generated onset of
 * each line put on that line's cue (one onset: an offset; several: eased between them, piecewise), else its offset
 */
function showTake(c: Clip | null, x: number) {
  if (!c?.video) { if (!takeVideo.hidden) { takeVideo.pause(); takeVideo.hidden = true; } return false; }
  const f = (document.documentElement.dataset.assets ?? '') + c.video.file;
  // (each take fetched whole and played from memory: seekable whatever the server does with ranges)
  if (takeVideo.dataset.f !== f) {
    takeVideo.dataset.f = f;
    const have = takeBlobs.get(f);
    if (have) takeVideo.src = have;
    else fetch(f).then((r) => r.blob()).then((b) => { const u = URL.createObjectURL(b); takeBlobs.set(f, u); if (takeVideo.dataset.f === f) takeVideo.src = u; }).catch(() => {});
  }
  takeVideo.hidden = false;
  // (in the take's own frames: paused, the frame the alignment asks for, seeked at its centre; playing, re-seeked only
  // if it drifts more than three frames)
  const fps = (c.video as TakeG).fps ?? 24, tt = takeFrameAt(c, x), last = Math.max(0, Math.floor((takeVideo.duration || 99) * fps) - 1);
  const frame = Math.min(tt.frame, last), want = frameTime(frame, fps);
  if (playing) {
    const r = Math.min(2, Math.max(0.5, tt.rate));
    if (Math.abs(takeVideo.playbackRate - r) > 0.01) takeVideo.playbackRate = r;
    if (takeVideo.paused) takeVideo.play().catch(() => {});
    if (Math.abs(takeVideo.currentTime - Math.min(tt.t, want)) > 3 / fps) takeVideo.currentTime = Math.min(tt.t, want);
  } else {
    if (!takeVideo.paused) takeVideo.pause();
    if (Math.floor(takeVideo.currentTime * fps + 1e-6) !== frame) takeVideo.currentTime = want;
  }
  takeVideo.dataset.frame = String(frame);
  return true;
}
const smoothstep = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/** a figure's joints in the picture, in its pixels from the top left (null: behind the camera) */
function keypoints(joints: V3[], vp: M4, r: Rect): ([number, number] | null)[] {
  return joints.map((j) => { const s = project(vp, j); return s ? [(s[0] * 0.5 + 0.5) * r.w, (0.5 - s[1] * 0.5) * r.h] : null; });
}
function drawPose(r: Rect, vp: M4, people: InView[]) {
  poseCanvas.width = r.w; poseCanvas.height = r.h;
  const g = poseCanvas.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, r.w, r.h);
  const sc = r.h / 536, lw = Math.max(2, 4 * sc), dot = Math.max(2, 4 * sc);
  for (const f of people) {
    // (a joint the carriage hides is left out, as OpenPose leaves out what it can't see)
    const k = keypoints(f.joints, vp, r).map((p, ki) => (f.seen[ki] ? p : null));
    LIMBS.forEach(([a, b], li) => {
      const A = k[a], B = k[b];
      if (!A || !B) return;
      g.strokeStyle = `rgb(${POSE_COL[li].join(',')})`; g.globalAlpha = 0.6; g.lineWidth = lw * 1.6;
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke();
    });
    g.globalAlpha = 1;
    k.forEach((p, ki) => { if (!p) return; g.fillStyle = `rgb(${POSE_COL[ki].join(',')})`; g.beginPath(); g.arc(p[0], p[1], dot, 0, Math.PI * 2); g.fill(); });
  }
}

// ─── actor cards (actors.ts): cutouts registered at the eyes, in place of a man's blockout ───
let cardsLoading = false;
/** relief cards (research.md, 2c): on unless `?relief=0`; `?relief=2` doubles the depth, to see it */
const RELIEF = q.get('relief') !== '0';
const RELIEF_K = Number(q.get('relief')) > 0 ? Number(q.get('relief')) : 1;
/** the take directed (takes.ts; `?take=1|2|3`, the Take button, key j), or none: the cut as it is */
let TAKE: Take | null = TAKES.find((x) => x.id === q.get('take')) ?? null;
/** the half-second test: the performance's smile moved later by this many seconds (`&delay=0.5`) */
const PERF_DELAY = Number(q.get('delay') ?? 0) || 0;
/** the performance's yaw sign in the world (+ toward his left): measured (devtools/takes/fit.mjs) */
const PERF_YAW_SIGN = 1;
/** (calibration: `&perfyaw=` forces the performance's yaw, degrees) */
const PERF_YAW_FORCE = q.has('perfyaw') ? Number(q.get('perfyaw')) : null, PERF_PITCH_FORCE = q.has('perfpitch') ? Number(q.get('perfpitch')) : null;
/** a relief card's head moves a little on the neck (`?heads=0` holds it still, `?heads=2` doubles it) */
let HEADS = q.has('heads') ? Number(q.get('heads')) || 0 : 1;
/** the small turn of a man's head on his neck at time t: a slow drift in turn and nod, the turn leaning with the
 * train's sway, about ±1.5° and ±1° (the card's grid bends at the collar) */
function headMotion(who: 'william' | 'stranger', t: number, sway: number) {
  const ph = who === 'william' ? 0 : 2.4, deg = Math.PI / 180, w = (f: number, p = 0) => Math.sin(2 * Math.PI * f * t + p + ph);
  return {
    yaw: HEADS * deg * (1.0 * w(0.11) + 0.5 * w(0.27, 1.3) + 40 * sway),
    pitch: HEADS * deg * (0.6 * w(0.17, 0.8) + 0.35 * w(0.41, 2.1)),
  };
}
let cardsDone = 0;
function cardsWanted() { return q.has('cards') || pass === 'projected'; }
function loadCards() {
  if (cardsLoading) return;
  cardsLoading = true;
  for (const a of ACTORS) { const im = new Image(); im.onload = () => { R.addCard(a.id, im); cardsDone++; if (!playing) draw(); }; im.onerror = () => cardsDone++; im.src = (document.documentElement.dataset.assets ?? '') + a.image; }
  // (a face's controls: each reference and its map, loaded as cards under their own ids: <card>:<control>[:map])
  for (const a of ACTORS) for (const [k, c] of Object.entries(a.controls ?? {})) for (const [id, f] of [[`${a.id}:${k}`, c.image], [`${a.id}:${k}:map`, c.map]]) {
    const im = new Image(); im.onload = () => { R.addCard(id, im); if (!playing) draw(); }; im.src = (document.documentElement.dataset.assets ?? '') + f;
  }
  // (each card's relief, where it has one: its offset map read back as pixels, made into a grid)
  for (const a of ACTORS) if (a.relief && RELIEF) {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(im, 0, 0);
      R.addRelief(a.id, x.getImageData(0, 0, im.width, im.height)); if (!playing) draw();
    };
    im.src = (document.documentElement.dataset.assets ?? '') + a.relief;
  }
}
/** what each man's card stands in for: his blockout and the prop he holds */
const PARTS: Record<'william' | 'stranger', Set<string>> = {
  william: new Set(['william', 'william-head', 'william-face', 'book']),
  stranger: new Set(['stranger', 'stranger-head', 'stranger-face', 'notebook']),
};
/** the card this shot shows a man by, if any: in the glass for a shot in the window at night, else direct */
/** the cards a cut's clip asks for at this moment (`cards` on the clip), over the choice by angle */
let forcedCards: Partial<Record<'william' | 'stranger', string>> = {};
/** the camera a card is chosen for: the shot's (or the clip's) named camera and lens, or a travelling one (cut C), which
 * sees the men directly whatever the source shot was, and has no name for cards made for a camera to prefer */
type CardView = { cam: string | null; mm: number; travelling: boolean };
function actorCard(who: 'william' | 'stranger', shot: (typeof SHOTS)[number], st: ReturnType<typeof state>, eye: V3, target: V3, view: CardView = { cam: shot.cam, mm: shot.mm, travelling: false }): ActorPlate | null {
  // (the study's platform: William walking, so the blockout figure with its stride, not a standing card sliding along)
  if (PASSENGER && who === 'william' && shot.n === 26) return null;
  const want = forcedCards[who], chosen = want ? ACTORS.find((x) => x.id === want && R.hasCard(x.id)) : undefined;
  if (chosen && cardsWanted()) return chosen;
  // (William on the platform has a figure but no pose in the carriage's blocking: he's standing)
  const pose = (who === 'william' ? st.william : st.stranger) ?? (st.figures.some((f) => f.who === who) ? { sit: 0, head: 0 } : null);
  if (!cardsWanted() || !pose) return null;
  // (seated in his seat, on his feet, or between the two, rising or lowering himself: a card made for that)
  const posture = pose.sit >= 0.9 ? 'seated' : pose.sit <= 0.1 ? 'standing' : 'rising';
  const use = shot.setup === 'Reflection' && !view.travelling ? (seeThrough(st.platform, shot.n) ? null : 'glass') : 'direct';
  const wf = st.figures.find((f) => f.who === who);
  if (!wf) return null;
  // (the beat by the blocking: turned once his head has turned toward the other man)
  // (`?beat=reading|turned` forces one, to compare the two through the same camera at the same instant)
  const forced = q.get('beat');
  const beat = forced === 'reading' || forced === 'turned' ? forced : Math.abs(pose.head ?? 0) > 0.2 ? 'turned' : 'reading';
  const fits = ACTORS.filter((x) => !x.forced && x.who === who && x.use === use && (x.posture ?? 'seated') === posture && (posture === 'standing' || x.beat === beat || x.beat === 'any') && (!x.lenses || x.lenses.includes(view.mm)) && (!x.shots || x.shots.includes(shot.n)) && (!x.madeAt || (!!view.cam && !!x.cams?.includes(view.cam))) && R.hasCard(x.id));
  if (!fits.length) return null;
  // (only near the angle the plate was made from: a seated man, the camera, or its mirror in the glass, within 40° of
  // the plate's view of his face)
  const side = Math.sign(target[2] - eye[2]) || 1, E: V3 = use === 'glass' ? [eye[0], eye[1], 2 * side * WALL - eye[2]] : eye;
  const d = norm([E[0] - wf.head[0], 0, E[2] - wf.head[2]]), f = wf.faces, R_: V3 = [-f[2], 0, f[0]];
  const az = (Math.atan2(dot(d, R_), dot(d, f)) * 180) / Math.PI;
  // (of those near enough, one made for this camera first, then the nearest in angle; a beat of its own before 'any')
  // (angles round the man, wrapped: 170° and −170° are 20° apart)
  const off = (x: ActorPlate) => Math.abs((((az - x.azimuth) % 360) + 540) % 360 - 180);
  const near = fits.filter((x) => off(x) <= 40);
  const rank = (x: ActorPlate) => (view.cam && x.cams?.includes(view.cam) ? 0 : 1000) + (x.beat === beat ? 0 : 100) + off(x);
  // (a man on his feet, or getting up or down, with no card near enough takes the nearest within 110°: a little off his angle reads as a man; a
  // blockout box in frame doesn't)
  const far = posture !== 'seated' && !near.length ? fits.filter((x) => off(x) <= 110) : [];
  return (near.length ? near : far).sort((x, y) => rank(x) - rank(y))[0] ?? null;
}
/**
 * The seated body's reference: where a man's collar, shoulders and book spine are, in his own frame (from his seat,
 * facing his way), measured once through shot 7's camera from his reading plate as its eyes place it. A plate with
 * body marks is then registered to these, wherever the camera is: one upright scale and placement fitted to all of
 * them, and the photographed head goes where the photograph has it. (`?reg=eyes` keeps every card on its eyes.)
 */
const BODY_KEYS = ['collar', 'shoulderR', 'shoulderL', 'spineTop', 'spineBottom'] as const;
const bodyRefs = new Map<string, V3[]>();
function bodyRef(who: 'william' | 'stranger'): V3[] | null {
  if (bodyRefs.has(who)) return bodyRefs.get(who)!;
  const ref = ACTORS.find((a) => a.who === who && a.use === 'direct' && a.beat === 'reading' && a.body);
  const i = SHOTS.findIndex((s) => s.n === 7);
  if (!ref || i < 0) return null;
  const t7 = STARTS[i] + SHOTS[i].secs / 2, st = state(t7), cam = shotCam(i, 0.5)!, f = st.figures.find((x) => x.who === who), pose = who === 'william' ? st.william : st.stranger;
  if (!f || !pose) return null;
  const W = 1600, H = Math.round(1600 / 2.39), aspect = W / H, vf = vfovAt(cam.mm, aspect);
  const vp = mul(perspective(vf, aspect, 0.03, 300), lookAt(cam.eye, cam.target, [0, 1, 0]));
  const px = (p: V3) => { const s = project(vp, p)!; return [(s[0] * 0.5 + 0.5) * W, (0.5 - s[1] * 0.5) * H]; };
  // (the reference plate placed by its eyes, as before: image → screen)
  const sR = px(f.joints[14]), sL = px(f.joints[15]), iR = ref.eyes.right, iL = ref.eyes.left;
  const kk = Math.hypot(sL[0] - sR[0], sL[1] - sR[1]) / Math.hypot(iL[0] - iR[0], iL[1] - iR[1]);
  const eI = [(iR[0] + iL[0]) / 2, (iR[1] + iL[1]) / 2], eS = [(sR[0] + sL[0]) / 2, (sR[1] + sL[1]) / 2];
  // (each body mark's screen point, back along its ray onto the card's plane through his head, then into his frame)
  const fwd = norm(sub(cam.target, cam.eye)), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd), tv = Math.tan(vf / 2), th = tv * aspect;
  const out = BODY_KEYS.map((key) => {
    const ip = ref.body![key], X = (ip[0] - eI[0]) * kk + eS[0], Y = (ip[1] - eI[1]) * kk + eS[1];
    const x = (X / W) * 2 - 1, y = 1 - (Y / H) * 2;
    const dir: V3 = [fwd[0] + right[0] * x * th + up[0] * y * tv, fwd[1] + right[1] * x * th + up[1] * y * tv, fwd[2] + right[2] * x * th + up[2] * y * tv];
    const tt = dot(sub(f.head, cam.eye), fwd) / dot(dir, fwd);
    const w: V3 = [cam.eye[0] + dir[0] * tt, cam.eye[1] + dir[1] * tt, cam.eye[2] + dir[2] * tt];
    return rotY([w[0] - pose.x, w[1], w[2] - pose.z], -pose.yaw);
  });
  bodyRefs.set(who, out);
  return out;
}
/** the last cards placed, for a harness: which, where its marks landed, and how much it was scaled */
const placedCards: { id: string; k: number; eyes: number[][]; body: number[][] | null }[] = [];

/**
 * Place a card: the midpoint of its eyes onto the midpoint of `eyeR`, `eyeL` (world) as the camera sees them, scaled
 * so the eyes are as far apart as there, and kept upright (a photographed head tilts; the blockout's eyes are level,
 * and matching them would tilt the whole man). A flipped plate, in the glass, is flipped first. Drawn at the depth
 * of `head`.
 */
function placeCard(a: ActorPlate, vp: M4, r: Rect, eyeR: V3, eyeL: V3, head: V3, glassSide: number | null, gain: number, bodyAt?: V3[], ankles?: V3, quiet = false): { id: string; corners: [number, number][]; depth: number; glassSide: number | null; gain: number } | undefined {
  const px = (p: V3): [number, number] | null => { const s = project(vp, p); return s ? [(s[0] * 0.5 + 0.5) * r.w, (0.5 - s[1] * 0.5) * r.h] : null; };
  const sR = px(eyeR), sL = px(eyeL);
  if (!sR || !sL) return undefined;
  const flip = glassSide !== null;
  const img = (x: number, y: number): [number, number] => [flip ? a.width - x : x, y];
  const iR = img(...a.eyes.right), iL = img(...a.eyes.left);
  // (scaled by how big a metre at his eyes is on screen, against how big it is on the card: the card's eye spacing over
  // the rig's, foreshortened by the angle the card was made at. Not by the eyes' spacing on screen, which shrinks as
  // he turns side-on (the Stranger lowering himself in, side-on, came out a doll) and grows as a camera sees him more
  // squarely than his card did (seated beside William in cut C, he came out too big))
  const em: V3 = [(eyeR[0] + eyeL[0]) / 2, (eyeR[1] + eyeL[1]) / 2, (eyeR[2] + eyeL[2]) / 2];
  const sM = px(em), sM2 = px([em[0], em[1] + 0.1, em[2]]);
  const ipd = Math.hypot(eyeR[0] - eyeL[0], eyeR[1] - eyeL[1], eyeR[2] - eyeL[2]) || 0.064;
  const cardPerM = Math.hypot(iL[0] - iR[0], iL[1] - iR[1]) / (ipd * Math.max(0.3, Math.cos((a.azimuth * Math.PI) / 180)));
  let k = sM && sM2 && q.get('scale') !== 'eyes' ? Math.hypot(sM2[0] - sM[0], sM2[1] - sM[1]) / 0.1 / cardPerM : Math.hypot(sL[0] - sR[0], sL[1] - sR[1]) / Math.hypot(iL[0] - iR[0], iL[1] - iR[1]);
  let mI = [(iR[0] + iL[0]) / 2, (iR[1] + iL[1]) / 2], mS = [(sR[0] + sL[0]) / 2, (sR[1] + sL[1]) / 2];
  // (made through this camera: placed where the frame drew him, as big as 10 cm at his head is now against then)
  const made = a.madeAt && !flip ? a.madeAt : null;
  const hW: V3 | null = made ? [head[0] + made.offset[0], head[1] + made.offset[1], head[2] + made.offset[2]] : null;
  const sH = hW ? px(hW) : null, sU = hW ? px([hW[0], hW[1] + 0.1, hW[2]]) : null;
  // (seen from behind: anchored on the back of the head, at ear height: the head's centre, back from the eyes by as far
  // again and a little more, ~10 cm behind it)
  if (a.headBack && !flip) {
    const sB = px([head[0] + (head[0] - em[0]) * 1.1, em[1], head[2] + (head[2] - em[2]) * 1.1]);
    if (sB) { mI = img(...a.headBack); mS = sB; }
  }
  // (standing, with the ankles marked: scaled by the eyes-to-ankles height, kept on the eyes)
  const sA = a.feet && ankles ? px(ankles) : null;
  if (sA && a.feet) { const fI = img(...a.feet); k = Math.hypot(sA[0] - mS[0], sA[1] - mS[1]) / Math.hypot(fI[0] - mI[0], fI[1] - mI[1]); }
  if (made && sH && sU) { k = Math.hypot(sU[0] - sH[0], sU[1] - sH[1]) / ((0.1 * made.f) / made.dist); mI = [...made.head]; mS = sH; }
  // (by the body, where the plate is marked and the reference known: least squares, one scale, upright)
  const targets = bodyAt && a.body && !flip && !made ? bodyAt.map(px) : null;
  if (targets && targets.every(Boolean)) {
    const src = BODY_KEYS.map((key) => a.body![key]), dst = targets as [number, number][];
    const ms = [src.reduce((s, p) => s + p[0], 0) / src.length, src.reduce((s, p) => s + p[1], 0) / src.length];
    const md = [dst.reduce((s, p) => s + p[0], 0) / dst.length, dst.reduce((s, p) => s + p[1], 0) / dst.length];
    let num = 0, den = 0;
    src.forEach((p, j) => { const ax = p[0] - ms[0], ay = p[1] - ms[1]; num += ax * (dst[j][0] - md[0]) + ay * (dst[j][1] - md[1]); den += ax * ax + ay * ay; });
    k = num / den; mI = ms; mS = md;
  }
  if (!quiet) placedCards.push({ id: a.id, k, eyes: [a.eyes.right, a.eyes.left].map((p) => { const q = img(...p); return [(q[0] - mI[0]) * k + mS[0], (q[1] - mI[1]) * k + mS[1]]; }),
    body: a.body ? BODY_KEYS.map((key) => { const q = img(...a.body![key]); return [(q[0] - mI[0]) * k + mS[0], (q[1] - mI[1]) * k + mS[1]]; }) : null });
  const map = (p: [number, number]): [number, number] => {
    const X = (p[0] - mI[0]) * k + mS[0], Y = (p[1] - mI[1]) * k + mS[1];
    return [(X / r.w) * 2 - 1, 1 - (Y / r.h) * 2];
  };
  // (the texture's corners, top left first: where each lands in the image, flipped or not, then on screen)
  const corners = ([[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][]).map(([u, v]) => map(img(u * a.width, v * a.height)));
  const c = [0, 1, 2, 3].map((i) => vp[i] * head[0] + vp[4 + i] * head[1] + vp[8 + i] * head[2] + vp[12 + i]);
  return { id: a.id, corners, depth: Math.min(1, Math.max(0, (c[2] / c[3]) * 0.5 + 0.5)), glassSide, gain };
}

/** the Sources pass's key: each photograph's colour, and grey for what none of them saw */
function legend() {
  const el = $('legend');
  el.innerHTML = '';
  for (const o of loaded.filter((x) => !boundIds || boundIds.split(',').includes(x.id))) {
    const row = document.createElement('div'), sw = document.createElement('i');
    sw.style.background = `rgb(${o.colour.map((v) => Math.round(v * 255)).join(',')})`;
    row.append(sw, o.id);
    el.append(row);
  }
  const none = document.createElement('div'), sw = document.createElement('i');
  sw.style.background = 'rgb(31,31,31)'; none.append(sw, 'none saw it');
  const out = document.createElement('div'), sw2 = document.createElement('i');
  sw2.style.background = 'rgb(0,0,255)'; out.append(sw2, 'not counted: people, glass, outside');
  el.append(none, out);
}

/**
 * `?own=panel`: each upholstered part of a seat (cushion, pad, shell) takes one photograph, the one that sees most
 * of it, most squarely and nearest, wherever that one saw it; so a seat's weave doesn't change halfway across.
 * Judged from points over the part (its middle and its faces' middles), each one in a photograph's frame and not
 * hidden from it by anything but the rest of the same seat.
 */
function assignOwners(list: typeof OBSERVATIONS) {
  const cams = list.map((o) => ({ o, vp: mul(perspective(vfovAt(o.mm, o.aspect), o.aspect, 0.1, 40), lookAt(o.eye, o.target, [0, 1, 0])) }));
  for (const b of STATIC) {
    if (!b.mesh || !/^seat-(cushion|pad|shell)$/.test(b.mesh)) continue;
    const pts: V3[] = [b.c];
    for (let k = 0; k < 3; k++) for (const sg of [1, -1]) { const p: V3 = [...b.c]; p[k] += (sg * b.s[k]) / 2 * 0.9; pts.push(p); }
    const others = SOLID.filter((x) => x !== b && !(x.at && b.at && x.at[0] === b.at[0] && x.at[2] === b.at[2]));
    let best = -1, bestScore = 0;
    cams.forEach(({ o, vp }, k) => {
      let score = 0;
      for (const p of pts) {
        const s = project(vp, p);
        if (!s || Math.abs(s[0]) > 1 || Math.abs(s[1]) > 1) continue;
        if (others.some((x) => hits(o.eye, p, x))) continue;
        score += 1 / Math.max(0.3, Math.hypot(p[0] - o.eye[0], p[1] - o.eye[1], p[2] - o.eye[2]));
      }
      if (score > bestScore) { bestScore = score; best = k; }
    });
    b.own = best >= 0 ? best : undefined;
  }
}

/**
 * The photographs bound for this frame: the shader takes SLOTS (six), the film may have more: those taken nearest where the
 * camera is, pointing most nearly its way (`?obs=` keeps the order asked for). Each slot's colour in the Sources
 * pass is its photograph's.
 */
let boundIds = '';
function bindObservations(cam: { eye: V3; target: V3 } | null) {
  if (!loaded.length) return;
  let idx = loaded.map((_, k) => k);
  if (cam && !q.get('obs') && loaded.length > SLOTS) {
    const f = norm(sub(cam.target, cam.eye));
    const score = (o: (typeof loaded)[number]) => {
      const g = norm(sub(o.target, o.eye)), ang = Math.acos(clamp(dot(f, g), -1, 1)) * 180 / Math.PI;
      return ang + 40 * Math.hypot(...sub(o.eye, cam.eye));
    };
    idx = idx.sort((a, b) => score(loaded[a]) - score(loaded[b])).slice(0, SLOTS);
  }
  R.setActive(idx);
  R.sourceColours = idx.map((k) => loaded[k].colour);
  const ids = idx.map((k) => loaded[k].id).join(',');
  if (ids !== boundIds) { boundIds = ids; if (pass === 'sources') legend(); }
}

/**
 * `?actor=lab`: the canonical actor alone (actor.ts), for experiment A. The head at 1.3 m up; a camera on a sphere
 * round it (drag to orbit, wheel or pinch to come closer), the head's own turn and nod set apart from the camera's
 * (arrow keys), and the passes: photographic (1), clay (2), confidence (3), wireframe (4); u flags the unobserved in
 * the photographic pass. `window.__actor` sets it all, for the sweeps (devtools/actor/evaluate.mjs).
 */
const ACTOR_LAB = q.get('actor') === 'lab';
const lab = { camYaw: Number(q.get('cy') ?? 0), camPitch: Number(q.get('cp') ?? 0), dist: Number(q.get('cd') ?? 0.9), mm: Number(q.get('mm') ?? 50), headYaw: 0, headPitch: 0, aboutNeck: false, obs: q.get('views') !== '0', mode: Number(q.get('apass') ?? 0), flag: q.get('flag') === '1' ? 1 : 0, ready: false, ref: false, gaze: Number(q.get('gaze') ?? 0), gazeYaw: Number(q.get('gyaw') ?? 0), blink: 0, smile: Number(q.get('smile') ?? 0), t: -1 };
let actorMesh: ActorMesh | null = null, actorLoading = false, actorReady = false;
/** the canonical head and its pictures (identity card, observations, the lens card, its footprint on the card), loaded
 * once: for the lab, and for a take it plays in the film */
function ensureActor(onReady: () => void) {
  if (actorLoading) return; actorLoading = true;
  const base = document.documentElement.dataset.assets ?? '';
  loadActor(base, 'william').then((m) => {
    actorMesh = m; if (!m) return;
    R.addActor('william', m);
    const lensCard = (m.meta as any).gaze?.lensCard as string | undefined;
    const extra: [string, string][] = [...(lensCard ? [['actor-william-lens', lensCard] as [string, string]] : []), ['actor-william-mask', 'actor/william/card-head-mask.png'], ['actor-william-blink', (m.meta as any).gaze?.blinkCard ?? 'a-william-direct-blink.webp'], ['actor-william-smile', 'a-william-direct-smile.webp'], ['actor-william-ex', 'a-william-direct-ex.webp'], ['actor-william-sorry', 'a-william-direct-sorry.webp'], ...(TAKE?.perf?.patch ? [['actor-william-patch', TAKE.perf.patch.atlas] as [string, string]] : [])];
    extra.forEach(([id, f]) => { const im = new Image(); im.onload = () => { R.addCard(id, im); draw(); }; im.src = base + f; });
    const files: [string, string][] = [['actor-william', m.meta.identity], ...(m.observations ?? []).map((f, k) => [`actor-william-${k + 1}`, f] as [string, string])];
    let left = files.length;
    const done = () => { if (--left === 0) { actorReady = true; onReady(); } };
    files.forEach(([id, f]) => { const im = new Image(); im.onload = () => { R.addCard(id, im); done(); }; im.onerror = done; im.src = base + f; });
  });
}
if (ACTOR_LAB) {
  document.body.classList.add('actorlab');
  ensureActor(() => { lab.ready = true; draw(); });
  (window as any).__actor = { set: (o: Partial<typeof lab>) => { Object.assign(lab, o); draw(); }, get: () => ({ ...lab, meta: actorMesh?.meta }), ready: () => lab.ready };
  addEventListener('keydown', (e) => {
    if (e.key >= '1' && e.key <= '4') lab.mode = Number(e.key) - 1;
    else if (e.key === 'ArrowLeft') lab.headYaw -= 0.087; else if (e.key === 'ArrowRight') lab.headYaw += 0.087;
    else if (e.key === 'ArrowUp') lab.headPitch -= 0.087; else if (e.key === 'ArrowDown') lab.headPitch += 0.087;
    else if (e.key === 'g') lab.gaze = Math.min(lab.gaze + 5, 60); else if (e.key === 'b') lab.gaze = Math.max(lab.gaze - 5, 0);
    else if (e.key === 'u') lab.flag = 1 - lab.flag; else if (e.key === 'o') lab.obs = !lab.obs; else if (e.key === 'r') lab.ref = !lab.ref;
    else return;
    draw();
  });
  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; lab.camYaw -= (e.clientX - drag.x) * 0.4; lab.camPitch = clamp(lab.camPitch + (e.clientY - drag.y) * 0.3, -80, 80); drag = { x: e.clientX, y: e.clientY }; draw(); });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); lab.dist = clamp(lab.dist * Math.exp(e.deltaY * 0.001), 0.3, 4); draw(); }, { passive: false });
}
function drawActorLab() {
  const Wc = canvas.width, Hc = canvas.height;
  R.frame({ x: 0, y: 0, w: Wc, h: Hc }, [0.16, 0.16, 0.17]);
  if (!lab.ready || !actorMesh) return;
  const at: V3 = [0, 1.3, 0];
  // (the camera on its sphere round the eyes; `ref`: the identity card's own camera, its view in head space)
  let eye: V3;
  if (lab.ref) { const v = actorMesh.meta.camera.view; eye = [at[0] + v[0] * lab.dist, at[1] + v[1] * lab.dist, at[2] + v[2] * lab.dist]; }
  else { const y = (lab.camYaw * Math.PI) / 180, p = (lab.camPitch * Math.PI) / 180; eye = [at[0] + Math.sin(y) * Math.cos(p) * lab.dist, at[1] + Math.sin(p) * lab.dist, at[2] + Math.cos(y) * Math.cos(p) * lab.dist]; }
  let target: V3 = [at[0], at[1] - 0.02, at[2]];
  if (lab.t >= 0) Object.assign(lab, actorTakeAt(TAKE4, lab.t));
  // (`aboutNeck`: the camera orbits the head's own pivot on the neck instead of the eyes, so a camera turned +θ and a
  // head turned −θ should give the same picture: the independence test)
  if (lab.aboutNeck && !lab.ref) {
    const c: V3 = [at[0], at[1] - 0.12, at[2] - 0.07], y = (lab.camYaw * Math.PI) / 180;
    const rot = (v: V3): V3 => { const d = sub(v, c); return [c[0] + d[0] * Math.cos(y) + d[2] * Math.sin(y), v[1], c[2] - d[0] * Math.sin(y) + d[2] * Math.cos(y)]; };
    eye = rot([at[0], at[1], at[2] + lab.dist]); target = rot(target);
  }
  const vp = mul(perspective(vfovAt(lab.mm, Wc / Hc), Wc / Hc, 0.05, 20), lookAt(eye, target, [0, 1, 0]));
  R.drawActor('william', 'actor-william', headModel(at, lab.headYaw, lab.headPitch), vp, eye, lab.mode, lab.flag, lab.obs ? (actorMesh.observations ?? []).map((_, k) => `actor-william-${k + 1}`) : [], (() => { const e = actorEyes(actorMesh!, lab.gaze, lab.gazeYaw); if (e) { e.blink = lab.blink; e.smile = lab.smile; } return e; })());
}
/**
 * Take 4 (research.md, 7f), on the canonical actor with no new pictures: he looks up from the book, meets the
 * Stranger's eyes, glances at the door, back to him, and down to the book. Saccades are fast (about 0.15 s); the
 * head follows the eyes late and slow, and only partly. Each key: when it arrives (s), how long it takes to get
 * there, the gaze off reading (up, degrees), its yaw (+ his left: the Stranger at his right, the door at his left)
 * and the head's nod (radians, − up). `?actor=lab&take=4` plays it; `__actor.set({ t })` holds a moment.
 */
type TakeKey = { t: number; d: number; gaze?: number; gazeYaw?: number; headPitch?: number; headYaw?: number };
const TAKE4: TakeKey[] = [
  { t: 0, d: 0, gaze: 0, gazeYaw: 0, headPitch: 0, headYaw: 0 },
  { t: 1.35, d: 0.16, gaze: 34, gazeYaw: -8 },                 // (the eyes go first)
  { t: 2.3, d: 0.8, headPitch: -0.14, headYaw: -0.06 },        // (the head follows, late, partly)
  { t: 2.3, d: 0.8, gaze: 26, gazeYaw: -4 },                   // (the eyes give back what the head took: still on him)
  { t: 3.35, d: 0.14, gazeYaw: 30, gaze: 20 },                 // (the door)
  { t: 3.95, d: 0.15, gazeYaw: -4, gaze: 26 },                 // (back to him)
  { t: 4.9, d: 0.22, gaze: 0, gazeYaw: 0 },                    // (down to the book)
  { t: 5.9, d: 0.9, headPitch: 0, headYaw: 0 },
];
const TAKE_LEN = 7;
function actorTakeAt(keys: TakeKey[], t: number) {
  const out: Record<string, number> = {};
  for (const ch of ['gaze', 'gazeYaw', 'headPitch', 'headYaw'] as const) {
    let v = 0;
    for (const k of keys) {
      const x = k[ch]; if (x === undefined) continue;
      if (t >= k.t) v = x;
      else if (t > k.t - k.d) { const u = (t - (k.t - k.d)) / k.d; v = v + (x - v) * u * u * (3 - 2 * u); break; }
      else break;
    }
    out[ch] = v;
  }
  return out;
}
if (ACTOR_LAB && q.get('take') === '4') {
  const t0 = performance.now();
  const tick = () => { lab.t = ((performance.now() - t0) / 1000) % TAKE_LEN; draw(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

/**
 * The canonical head placed where its card puts it in a shot (take 4): the head was fitted from that card, so its card
 * uv is an affine map of head space (`cardAffine`); the card's relief places each card point through the shot's camera
 * (its corners, out along the ray to the eyes' depth, gl.ts RELIEF_VS). Composing the two, linearised at the eyes, is
 * the head's matrix: lateral scale from the card's size in the shot, depth along the card camera's own axis at the same
 * scale. Then the head's turn and nod about the relief's neck pivot, as the card's head turns.
 */
type Basis = { eye: V3; fw: V3; rt: V3; up: V3; tan2: [number, number] };
function headOnCard(A: number[][], corners: [number, number][], b: Basis, hd: number): M4 {
  const a0: V3 = [A[0][0], A[0][1], A[0][2]], a1: V3 = [A[1][0], A[1][1], A[1][2]];
  let vd = norm(cross(a0, a1)); if (vd[2] < 0) vd = [-vd[0], -vd[1], -vd[2]];
  const pK = Math.abs(corners[1][0] - corners[0][0]) * b.tan2[0] * hd * Math.hypot(...a0);
  const lerp = (p: [number, number], q: [number, number], k: number): [number, number] => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const place = (p: V3): V3 => {
    const u = A[0][0] * p[0] + A[0][1] * p[1] + A[0][2] * p[2] + A[0][3], v = A[1][0] * p[0] + A[1][1] * p[1] + A[1][2] * p[2] + A[1][3];
    const xy = lerp(lerp(corners[0], corners[1], u), lerp(corners[3], corners[2], u), v), d = hd - pK * dot(vd, p);
    return [0, 1, 2].map((i) => b.eye[i] + (b.fw[i] + xy[0] * b.tan2[0] * b.rt[i] + xy[1] * b.tan2[1] * b.up[i]) * d) as V3;
  };
  const h = 0.01, O = place([0, 0, 0]);
  const col = (e: V3) => { const p = place([e[0] * h, e[1] * h, e[2] * h]), q = place([-e[0] * h, -e[1] * h, -e[2] * h]); return [0, 1, 2].map((i) => (p[i] - q[i]) / (2 * h)); };
  const cx = col([1, 0, 0]), cy = col([0, 1, 0]), cz = col([0, 0, 1]);
  return new Float32Array([...cx, 0, ...cy, 0, ...cz, 0, ...O, 1]);
}
/** a rotation about an axis through a point, as a matrix (Rodrigues: the relief's own rot) */
function rotAbout(piv: V3, ax: V3, t: number): M4 {
  const [x, y, z] = ax, c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  const R = [c + x * x * k, y * x * k + z * s, z * x * k - y * s, x * y * k - z * s, c + y * y * k, z * y * k + x * s, x * z * k + y * s, y * z * k - x * s, c + z * z * k];
  const rp = [R[0] * piv[0] + R[3] * piv[1] + R[6] * piv[2], R[1] * piv[0] + R[4] * piv[1] + R[7] * piv[2], R[2] * piv[0] + R[5] * piv[1] + R[8] * piv[2]];
  return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, piv[0] - rp[0], piv[1] - rp[1], piv[2] - rp[2], 1]);
}
const lin = (M: M4, v: V3): V3 => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]];
function inv3(M: M4, v: V3): V3 {
  const a = M[0], b = M[4], c = M[8], d = M[1], e = M[5], f = M[9], g = M[2], h = M[6], i = M[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  const m = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((x) => x / det);
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
const DOOR: V3 = [3.3, 1.5, -0.5];        // (the door at the end of the carriage he faces)
/**
 * Take 4's head and eyes this frame: the head on its card, turned by the shot's own sway and by its own keys (what it
 * faces, how far, how fast, from where it is); the eyes, from inside the head as it now is, on what they look at (so
 * they hold on him as the head comes round), between the old target and the new through the saccade.
 */
function actorInShot(m: ActorMesh, base: M4, piv: V3, pax: V3, sway: { yaw: number; pitch: number }, att: ReturnType<typeof attentionAt>, targets: Record<string, V3 | null>) {
  const rest = ((m.meta as any).gaze?.restDeg ?? -25) * Math.PI / 180;
  const O: V3 = [base[12], base[13], base[14]], f0 = norm(lin(base, [0, Math.sin(rest), Math.cos(rest)]));
  const az = (v: V3) => Math.atan2(v[0], v[2]), el = (v: V3) => Math.asin(clamp(v[1], -1, 1));
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const dirTo = (k: string) => { const T = targets[k]; return T ? norm(sub(T, O)) : f0; };
  // (the head, apart from the eyes (7n): each head key's orientation is its share of the turn toward what it faces; the
  // head eases from the orientation on screen when a key starts to that over the key's duration (takes.ts headAt), so a
  // new target never re-aims the head in one frame. The nod's sign found from the axis)
  const probe = lin(rotAbout([0, 0, 0], pax, 0.1), f0), sgn = el(probe) > el(f0) ? 1 : -1;
  const angles = (k: AttentionKey): [number, number] => {
    const t = dirTo(k.face!), sh = k.share ?? 0;
    return [clamp(wrap(az(t) - az(f0)) * sh, -0.9, 0.9), clamp((el(t) - el(f0)) * sh * sgn, -0.45, 0.45)];
  };
  const [dyaw, dpitch] = headAt(att.heads, att.u, att.secs, angles);
  const model = mul(rotAbout(piv, pax, sway.pitch + dpitch), mul(rotAbout(piv, [0, 1, 0], sway.yaw + dyaw), base));
  (window as any).__actorPose = { u: att.u, yaw: dyaw, pitch: dpitch };
  // (the eyes: each target seen from the head as it is now, in the head's frame; reading is the rest)
  const eyesTo = (k: string) => {
    if (k === 'book' || !targets[k]) return { g: 0, y: 0 };
    const Om: V3 = [model[12], model[13], model[14]], d = norm(inv3(model, sub(targets[k]!, Om)));
    return { g: el(d) * 180 / Math.PI - rest * 180 / Math.PI, y: Math.atan2(d[0], d[2]) * 180 / Math.PI };
  };
  const a = eyesTo(att.before), b = eyesTo(att.look);
  const gaze = clamp(a.g + (b.g - a.g) * att.sacc, 0, 60), yaw = clamp(a.y + (b.y - a.y) * att.sacc, -40, 40);
  // (a blink with a large shift of gaze, as people do: closing through the saccade's first half, open by its end)
  const big = Math.hypot(b.g - a.g, b.y - a.y) > 15 ? 1 : 0, bl = big * Math.max(0, 1 - Math.abs(att.sacc - 0.35) / 0.35);
  const e = actorEyes(m, gaze, yaw); if (e) e.blink = bl;
  return { model, rest: base, eyes: e };
}
/** the head played by a performance's channels (takes.ts perfAt): turned and nodded from the card's head about the neck,
 * the eyes solved to what they look at as the head now is, the smile and blink as given; the mouth's card for the
 * syllable, or the take's own mouth as a patch */
function actorPerf(m: ActorMesh, base: M4, piv: V3, pax: V3, sway: { yaw: number; pitch: number }, pf: ReturnType<typeof perfAt>, targets: Record<string, V3 | null>, perf: Perf, vis: { tex: string; w: number } | null) {
  const rest = ((m.meta as any).gaze?.restDeg ?? -25) * Math.PI / 180, rad = Math.PI / 180;
  const f0 = norm(lin(base, [0, Math.sin(rest), Math.cos(rest)]));
  const probe = lin(rotAbout([0, 0, 0], pax, 0.1), f0), sgn = Math.asin(clamp(probe[1], -1, 1)) > Math.asin(clamp(f0[1], -1, 1)) ? -1 : 1;
  const model = mul(rotAbout(piv, pax, sway.pitch + pf.pitch * rad * sgn), mul(rotAbout(piv, [0, 1, 0], sway.yaw + pf.yaw * rad * PERF_YAW_SIGN), base));
  (window as any).__actorPose = { yaw: pf.yaw, pitch: pf.pitch, smile: pf.smile, frame: pf.patchFrame };
  const eyesTo = (k: string) => {
    if (k === 'book' || !targets[k]) return { g: 0, y: 0 };
    const Om: V3 = [model[12], model[13], model[14]], d = norm(inv3(model, sub(targets[k]!, Om)));
    return { g: Math.asin(clamp(d[1], -1, 1)) / rad - rest / rad, y: Math.atan2(d[0], d[2]) / rad };
  };
  const a = eyesTo(pf.before), b = eyesTo(pf.look);
  const e = actorEyes(m, clamp(a.g + (b.g - a.g) * pf.sacc, 0, 60), clamp(a.y + (b.y - a.y) * pf.sacc, -40, 40));
  if (e) {
    e.blink = pf.blink; e.smile = pf.smile;
    if (vis) { e.mouthTex = vis.tex; e.mouthW = vis.w; }
    if (perf.patch && pf.patchW > 0) e.patch = { tex: 'actor-william-patch', rect: perf.patch.rect, cols: perf.patch.cols, rows: perf.patch.rows, cell: pf.patchFrame, w: pf.patchW };
  }
  return { model, rest: base, eyes: e };
}
/** the eyes this frame: `gazeDeg` off reading, + up (the lens card's gaze is its own: `meta.gaze`) */
function actorEyes(m: ActorMesh, gazeDeg: number, yawDeg = 0): ActorEyes | undefined {
  const g = (m.meta as any).gaze, E = (m.meta as any).eyes, A = (m.meta as any).cardAffine;
  if (!g || !E || !A) return undefined;
  const rad = Math.PI / 180;
  const L = (m.meta as any).landmarks478 as V3[] | undefined;
  // (the mouth for the smile: its centre between the lips (13, 14), its corners (61 his right, 291 his left))
  const mouth = L ? { centre: [(L[13][0] + L[14][0]) / 2, (L[13][1] + L[14][1]) / 2, (L[13][2] + L[14][2]) / 2] as V3, right: L[61], left: L[291] } : undefined;
  return { blinkTex: 'actor-william-blink', smileTex: 'actor-william-smile', smile: 0, mouth, gaze: gazeDeg * rad, yaw: yawDeg * rad, gazeLens: (g.lensDeg - g.restDeg) * rad, lidFollow: g.lidFollow, lensTex: 'actor-william-lens', left: E.left.centre, right: E.right.centre, cardAffine: A };
}

/** a clip's travelling camera at source second ts: its path, turned toward whoever it follows (where he was `lag` ago) */
function clipPath(c: Clip, ts: number) {
  const p = pathAt(c.path!, ts);
  if (!c.follow) return p;
  const h = state(Math.max(0, ts - c.follow.lag)).heads[c.follow.who];
  if (!h) return p;
  const f = sub(p.target, p.eye), d = sub(h, p.eye), rad = Math.PI / 180;
  const a0 = Math.atan2(f[0], f[2]), a1 = Math.atan2(d[0], d[2]);
  let da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); da = clamp(da, -c.follow.max * rad, c.follow.max * rad);
  (window as any).__follow = { head: h, eye: p.eye, turn: da / rad, want: Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) / rad };
  const L = Math.hypot(f[0], f[2]), a = a0 + da, el = Math.atan2(d[1], Math.hypot(d[0], d[2]));
  return { ...p, target: [p.eye[0] + Math.sin(a) * L, p.eye[1] + Math.tan(clamp(el, -0.3, 0.3)) * L, p.eye[2] + Math.cos(a) * L] as V3 };
}

function draw() {
  if (ACTOR_LAB) { drawActorLab(); return; }
  const L = layout();
  const at = src(t), ts = at.ts, clip = CUT && at.k >= 0 ? CUT.clips[at.k] : null;
  forcedCards = clip?.cards && at.u >= (clip.cards.from ?? 0) ? clip.cards : {};
  // (a directed take holds its card through the shot: the take moves the face, not a cut to another card)
  if (TAKE && takeIn(TAKE, SHOTS[shotAt(at.ts)].n)) forcedCards = { ...forcedCards, [TAKE.who]: TAKE.card };
  const i = shotAt(ts), shot = SHOTS[i], u = (ts - STARTS[i]) / shot.secs;
  const st = state(ts, { empty });
  const boxes = STATIC.concat(st.boxes);
  // (projected: the photographs on the carriage, through whatever camera this is; with ?project=, that one alone)
  const proj = obsReady && ((!!obs && pass === 'beauty') || projPass(pass));
  R.coverage = q.has('coverage') || pass === 'coverage';
  R.sources = pass === 'sources';
  const counting = R.coverage || R.sources;
  $('legend').hidden = !(pass === 'sources' && obsReady && view !== 'plan');
  const camNow = clip?.path ? ride(clipPath(clip, ts), t) : clip?.cam && CAMS[clip.cam] ? ride({ eye: CAMS[clip.cam].eye, target: CAMS[clip.cam].target, mm: clip.mm ?? lensOf(clip.cam, i) }, t) : frameCam(i, u);
  // (what each photograph could see: the set only. No photograph has the blockout men in it (the empty set's are
  // empty, round 3's have their people cut out), so they hide nothing from it: where a card stands off its blocking,
  // the set behind the blockout figure is still seen)
  // (a photograph of the station rides with the platform: its camera moved along the train by however far the platform
  // has moved since it was taken)
  if (proj) loaded.forEach((o, k) => {
    if (o.rides === undefined) return;
    const dx = platformAt(ts) - platformAt(o.rides), e: V3 = [o.eye[0] + dx, o.eye[1], o.eye[2]], g: V3 = [o.target[0] + dx, o.target[1], o.target[2]];
    R.setObsCamera(k, mul(perspective(vfovAt(o.mm, o.aspect), o.aspect, 0.1, 40), lookAt(e, g, [0, 1, 0])), e, dx);
  });
  if (proj) { bindObservations(camNow); R.observe(boxes.filter((b) => b.tag !== 'glass' && b.tag !== 'mark' && b.tag !== 'fig')); }
  const active = clip?.cam ?? shot.cam;
  const shown = new Set<string>();
  R.frame({ x: 0, y: 0, w: canvas.width, h: canvas.height }, BG);

  if (L.frame) {
    const r = L.frame, cam = camNow;
    R.frame(r, [0, 0, 0]);
    poseCanvas.style.display = cam && pass === 'pose' ? '' : 'none';
    if (cam && pass !== 'beauty' && !projPass(pass)) {
      const viewM = lookAt(cam.eye, cam.target, [0, 1, 0]), vp = mul(perspective(vfovAt(cam.mm, r.w / r.h), r.w / r.h, 0.03, 300), viewM);
      const people = inView(st, cam.eye, cam.target, shot);
      if (pass === 'pose') drawPose(r, vp, people);
      else drawPass(r, boxes, vp, viewM, cam.eye, st, shot.n, depthRange(people, cam.eye, cam.target, st.platform, shot.n));
    } else if (cam) {
      const vp = mul(perspective(vfovAt(cam.mm, r.w / r.h), r.w / r.h, 0.03, 300), lookAt(cam.eye, cam.target, [0, 1, 0]));
      const view: CardView = clip?.path ? { cam: null, mm: cam.mm, travelling: true } : { cam: clip?.cam ?? shot.cam, mm: clip?.mm ?? shot.mm, travelling: false };
      const cards = (['william', 'stranger'] as const).map((who) => ({ who, card: actorCard(who, shot, st, cam.eye, cam.target, view) })).filter((x) => !!x.card) as { who: 'william' | 'stranger'; card: ActorPlate }[];
      // (a man on his feet carries his rucksack, and his card shows it: the box on his back goes with him)
      const hidden = (use: 'direct' | 'glass') => (b: Box) => b.tag === 'fig' && cards.some((x) => x.card.use === use && (PARTS[x.who].has(classOf(b) ?? '') || (x.who === 'william' && x.card.posture === 'standing' && classOf(b) === 'rucksack')));
      const hideW = hidden('direct'), hideWg = hidden('glass');
      const opaque = boxes.filter((b) => b.tag !== 'glass' && b.tag !== 'mark' && !hideW(b));
      // (the photographs are of the empty set: the people stay blockout over them)
      if (proj && counting) {
        // (coverage and sources count the carriage only: the people, what's outside and the glass drawn flat blue, to be left out)
        R.projected(opaque.filter((b) => b.tag !== 'fig' && b.tag !== 'ext'), vp, cam.eye, 0, [0, 0, 0]);
        const vm = lookAt(cam.eye, cam.target, [0, 1, 0]);
        R.pass('ids', boxes.filter((b) => b.tag === 'fig' || b.tag === 'ext' || b.tag === 'glass').map((b) => ({ ...b, col: [0, 0, 1] as V3, e: 1 })), vp, vm, cam.eye);
      } else if (proj) {
        // (the study's outside, the long platform and the scenery, has no photographs: drawn as blockout, not hatched)
        const flat = (b: Box) => b.tag === 'fig' || (PASSENGER && b.tag === 'ext');
        R.projected(opaque.filter((b) => !flat(b)), vp, cam.eye, 0.018, [0, 0, 0]); R.boxes(opaque.filter(flat), vp, cam.eye, 0.018, [0, 0, 0]);
      }
      else R.boxes(opaque, vp, cam.eye, 0.018, [0, 0, 0]);
      if (!(proj && counting)) R.panes(boxes.filter((b) => b.tag === 'glass'), vp, cam.eye);
      // the carriage in the glass, as bright as it is (no boost for the men): strong against the night,
      // faint once the lit platform is outside (projected: the photograph's carriage, as the glass would show it)
      const mirrored = boxes.filter((b) => (b.tag === 'int' || b.tag === 'ceil' || b.tag === 'fig') && !hideWg(b));
      const lit = clamp(1 - (Math.abs(st.platform) - 25) / 40, 0, 1);
      // (each man's card, where one stands in for him: direct, or in the glass from the mirrored camera; placed first,
      // so a card in the glass can hide what's behind it there; the nearer drawn last, so a card in front covers one
      // behind)
      const placed = cards.map((x) => ({ ...x, f: st.figures.find((f) => f.who === x.who)! }))
        .sort((a, b) => Math.hypot(...sub(b.f.head, cam.eye)) - Math.hypot(...sub(a.f.head, cam.eye)));
      placedCards.length = 0;
      // (the shot's own camera, or the clip's, without the ride: a relief's shape is made from it, whatever the camera does)
      const rc = clip?.path ? clipPath(clip, ts) : clip?.cam && CAMS[clip.cam] ? { eye: CAMS[clip.cam].eye, target: CAMS[clip.cam].target, mm: clip.mm ?? lensOf(clip.cam, i) } : (shotCam(i, 0) ?? cam);
      const refVp = mul(perspective(vfovAt(rc.mm, r.w / r.h), r.w / r.h, 0.03, 300), lookAt(rc.eye, rc.target, [0, 1, 0]));
      // (a card with a relief drawn as one, its shape made from the shot's own camera: placed through that camera,
      // out along its rays, drawn through the camera as it is now; in the glass the same, from the man mirrored)
      const fw = norm(sub(rc.target, rc.eye)), rt = norm(cross(fw, [0, 1, 0])), upv = cross(rt, fw), ty = Math.tan(vfovAt(rc.mm, r.w / r.h) / 2);
      const basis = { eye: rc.eye, fw, rt, up: upv, tan2: [ty * r.w / r.h, ty] as [number, number] };
      const mid = (a: V3, b: V3, k = 0.5): V3 => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1]), a[2] + k * (b[2] - a[2])];
      const reliefOf = (card: ActorPlate, J: V3[], head: V3, glassSide: number | null, who: 'william' | 'stranger', sway: number, bodyAt?: V3[], ankles?: V3): Relief | undefined => {
        if (!RELIEF || !R.hasRelief(card.id)) return undefined;
        const rq = placeCard(card, refVp, r, J[14], J[15], head, glassSide, 1, bodyAt, ankles, true);
        if (!rq) return undefined;
        // (the head turns on the top of the neck, between the collar's base and the ears; what's above the collar goes
        // with it, faded in over the chin, so the book and the body stay where they are)
        const neck = J[1], ears = mid(J[16], J[17]), piv = mid(neck, ears, 0.45);
        const hm = headMotion(who, t, sway), axis = norm(cross([0, 1, 0], norm(sub(rc.eye, piv))));
        // (a take, where one is directed for this man in this shot: its turn and nod on top, its face's controls)
        const tk = TAKE && TAKE.who === who && TAKE.shot === shot.n && TAKE.card === card.id ? takeAt(TAKE, u) : null;
        if (tk) { hm.yaw += (tk.turn * Math.PI) / 180; hm.pitch += (tk.nod * Math.PI) / 180; }
        // (the trunk's twist: about the vertical through the hips' middle, from the hips' height to the shoulders'; the
        // head's pivot goes round with it, the head turning on top)
        // (where the card has a turned reference (W5), the reference carries the turn and the twist only what's beyond it)
        const turnedW = tk && card.controls?.turned ? Math.min(1, Math.max(0, tk.chest / 20)) : 0;
        const hips = mid(J[8], J[11]), shoulders = mid(J[2], J[5]), chest = tk ? ((tk.chest - 20 * turnedW) * Math.PI) / 180 : 0;
        const trunk = chest ? { at: hips, rise: [hips[1] + 0.05, shoulders[1] - 0.05] as [number, number], yaw: chest } : undefined;
        const twisted = (p: V3): V3 => { const r = rotY([p[0] - hips[0], 0, p[2] - hips[2]], chest); return [hips[0] + r[0], p[1], hips[2] + r[2]]; };
        const pivNow = chest ? twisted(piv) : piv;
        // (the face: blinks, his lines' mouth shapes, the shot's track, the take; face.ts)
        // (the mouth on the event's clock, what's heard, unless the picture is a cutaway from another moment; blinks on
        // life's: a held face still blinks)
        const fc = faceAt(card, who, at.ts === at.es ? at.es : ts, CUES, tk, trackAt(shot.n, who, u), voiceOn && at.ts === at.es ? (w, x) => VO.mouthAt(w, x) : undefined, t);
        const morph = fc.length ? { size: [card.width, card.height] as [number, number], controls: fc } : undefined;
        const hd = dot(sub(mid(J[14], J[15]), rc.eye), fw);
        // (take 4: the canonical head plays him, where his card's head is; the card's head cut out of the relief)
        let cut: string | undefined;
        // (the pilot: the canonical head played channel by channel, the mouth from his card's controls this moment)
        if (TAKE?.perf && TAKE.who === who && takeIn(TAKE, shot.n) && TAKE.card === card.id && glassSide === null) {
          if (!actorLoading) ensureActor(draw);
          const A = (actorMesh?.meta as any)?.cardAffine;
          if (actorReady && actorMesh && A) {
            const p0 = STARTS[SHOTS.findIndex((x) => x.n === TAKE!.perf!.shots[0])];
            const pf = perfAt(TAKE.perf, ts - p0, PERF_DELAY); if (PERF_YAW_FORCE !== null) pf.yaw = PERF_YAW_FORCE; if (PERF_PITCH_FORCE !== null) pf.pitch = PERF_PITCH_FORCE;
            const other = st.figures.find((f) => f.who === (who === 'william' ? 'stranger' : 'william'));
            const eyesOf = other ? mid(other.joints[14], other.joints[15]) : null;
            const vis = fc.find((x) => /:(ex|sorry)$/.test(x.img));
            actorDraws.push(actorPerf(actorMesh, headOnCard(A, rq.corners, basis, hd), pivNow, axis, hm, pf, { stranger: eyesOf, door: DOOR, book: null }, TAKE.perf, vis ? { tex: `actor-william-${vis.img.split(':')[1]}`, w: vis.w } : null));
            cut = 'actor-william-mask';
          }
        }
        if (TAKE?.actor && TAKE.who === who && TAKE.shot === shot.n && TAKE.card === card.id && glassSide === null) {
          if (!actorLoading) ensureActor(draw);
          const A = (actorMesh?.meta as any)?.cardAffine;
          if (actorReady && actorMesh && A) {
            const att = attentionAt(TAKE.actor, u, (shot as any).secs ?? 3);
            const other = st.figures.find((f) => f.who === (who === 'william' ? 'stranger' : 'william'));   // (by name: the carriage has a passenger too)
            const eyesOf = other ? mid(other.joints[14], other.joints[15]) : null;
            actorDraws.push(actorInShot(actorMesh, headOnCard(A, rq.corners, basis, hd), pivNow, axis, hm, att, { stranger: eyesOf, door: DOOR, book: null }));
            cut = 'actor-william-mask';
          }
        }
        return { corners: rq.corners, ref: basis, hd, k: RELIEF_K,
          head: { pivot: pivNow, axis, rise: [neck[1] + 0.25 * (ears[1] - neck[1]), neck[1] + 0.75 * (ears[1] - neck[1])], yaw: hm.yaw, pitch: hm.pitch, trunk }, morph, cut };
      };
      const quads: (NonNullable<ReturnType<typeof placeCard>> & { relief?: Relief })[] = [];
      const actorDraws: ReturnType<typeof actorInShot>[] = [];
      for (const { who, card, f } of placed) {
        const pose = who === 'william' ? st.william : st.stranger, ref = q.get('reg') === 'eyes' ? null : bodyRef(who);
        const bodyAt = ref && pose ? ref.map((l) => { const w = rotY(l, pose.yaw); return [w[0] + pose.x, w[1], w[2] + pose.z + 0.6 * (pose.sway ?? 0)] as V3; }) : undefined;
        const ankles: V3 = [(f.joints[10][0] + f.joints[13][0]) / 2, (f.joints[10][1] + f.joints[13][1]) / 2, (f.joints[10][2] + f.joints[13][2]) / 2];
        const sway = pose?.sway ?? 0;
        if (card.use === 'direct') {
          const qd = placeCard(card, vp, r, f.joints[14], f.joints[15], f.head, null, 1, bodyAt, ankles);
          if (qd) quads.push({ ...qd, relief: reliefOf(card, f.joints, f.head, null, who, sway, bodyAt, ankles) });
        } else {
          const side = Math.sign(cam.target[2] - cam.eye[2]) || 1, wz = side * WALL, m = (p: V3): V3 => [p[0], p[1], 2 * wz - p[2]];
          const gain = 0.26 - 0.18 * lit, J = f.joints.map(m);
          const qd = placeCard(card, vp, r, J[14], J[15], m(f.head), side, gain);
          if (qd) quads.push({ ...qd, relief: reliefOf(card, J, m(f.head), side, who, sway) });
        }
      }
      // the glass: the reflected room, nearer things hiding farther, the glass cards among them
      // (the study's darker stretch: the carriage stronger in the glass)
      const dk = 0.12 * studyDark(ts);
      if (!(proj && counting)) R.reflectScene(mirrored.filter((b) => b.tag !== 'fig'), mirrored.filter((b) => b.tag === 'fig'), quads.filter((x) => x.glassSide !== null), vp, cam.eye, WALL, (proj ? 0.3 : 0.26) - 0.18 * lit + dk, 0.26 - 0.18 * lit + dk, proj);
      // (the carriage's depth again, the reflections having cleared it: so the seats in front of a man hide his card)
      const direct = quads.filter((x) => x.glassSide === null);
      if (direct.length) R.depthOnly(opaque.filter((b) => b.tag !== 'fig' && b.tag !== 'ext'), vp, cam.eye);
      for (const x of direct) {
        if (x.relief) R.drawRelief(x.id, x.relief.corners, x.relief.ref, x.relief.hd, x.relief.k, vp, x.relief.head, x.relief.morph, x.relief.cut);
        else R.drawCard(x.id, x.corners, x.depth, null, x.gain);
      }
      // (the canonical head where a take has it play him, photographic, over the card it was cut from)
      for (const a of actorDraws) R.drawActor('william', 'actor-william', a.model, vp, cam.eye, 0, 0, (actorMesh?.observations ?? []).map((_, k) => `actor-william-${k + 1}`), a.eyes, a.rest);
    }
    const css = { l: r.x / dpr, t: (canvas.height - r.y - r.h) / dpr, w: r.w / dpr, h: r.h / dpr };
    Object.assign($('frame').style, { left: `${css.l}px`, top: `${css.t}px`, width: `${css.w}px`, height: `${css.h}px` });
    // (a made still in place of the projection where there is one; 26 dissolves from its start to its end)
    // (in a cut, a clip's performance frames in sequence: the one before held under the next as it fades in)
    const showing = proj && !plate && pass === 'projected' && q.get('stills') !== '0' && !clip?.path;
    let pair: [string | undefined, string | undefined, number] = [undefined, undefined, 0];
    const dur0 = clip ? clip.secs ?? clip.src[1] - clip.src[0] : 0;
    if (showTake(showing ? clip : null, at.u * dur0)) {
      // (the generated take covers the frame: no stills under it)
    } else if (showing && clip?.frames?.length) {
      const fr = clip.frames, dur = clip.secs ?? clip.src[1] - clip.src[0];
      let j = 0; while (j + 1 < fr.length && fr[j + 1].at <= at.u) j++;
      const fade = (from: number) => clamp((at.u - from) * dur / 0.25, 0, 1);
      // (before the first frame, the projection; past a frame's `until`, the projection again)
      if (at.u < fr[0].at || (fr[j].until !== undefined && at.u >= fr[j].until!)) pair = [undefined, undefined, 0];
      else pair = j === 0 ? (fr[0].at > 0 ? [undefined, fr[0].file, fade(fr[0].at)] : [fr[0].file, undefined, 0]) : [fr[j - 1].file, fr[j].file, fade(fr[j].at)];
    } else if (showing && STILLS[shot.n]) {
      const st0 = STILLS[shot.n];
      pair = [st0[0], st0[1], smoothstep(0.15, 0.85, u)];
    }
    for (let k = 0; k < 2; k++) {
      const im = stillImgs[k], f = (k === 0 ? pair[0] : pair[1]);
      if (!f) { im.hidden = true; continue; }
      if (im.dataset.f !== f) { im.src = (document.documentElement.dataset.assets ?? '') + f; im.dataset.f = f; }
      im.hidden = false;
      im.style.opacity = String(k === 0 ? 1 : pair[2]);
    }
  }
  if (L.plan) planView(L.plan, boxes, active, shown, view === 'plan' || L.plan.w > 700 * dpr, Math.abs(st.platform) < 30 || shot.n >= 24);
  if (view === 'orbit') {
    const r = L.full;
    const eye: V3 = [orbit.at[0] + orbit.dist * Math.cos(orbit.pitch) * Math.cos(orbit.yaw), orbit.at[1] + orbit.dist * Math.sin(orbit.pitch), orbit.at[2] + orbit.dist * Math.cos(orbit.pitch) * Math.sin(orbit.yaw)];
    const vp = mul(perspective(0.8, r.w / r.h, 0.05, 300), lookAt(eye, orbit.at, [0, 1, 0]));
    R.frame(r, [0.07, 0.075, 0.08]);
    const seen = boxes.filter((b) => b.tag !== 'ceil' && b.tag !== 'glass' && !(b.tag === 'ext' && (b.c[1] > 2.5 || b.e > 0)));
    if (proj) { R.projected(seen.filter((b) => b.tag !== 'fig'), vp, eye, 0.01, [0.07, 0.075, 0.08]); R.boxes(seen.filter((b) => b.tag === 'fig'), vp, eye, 0.01, [0.07, 0.075, 0.08]); }
    else R.boxes(seen, vp, eye, 0.01, [0.07, 0.075, 0.08]);
    R.lines(camLines(false, active), vp, true);
    for (const k of CAM_KEYS) { label(k, vp, r, CAMS[k].eye, k === active, true); shown.add(k); }
  }
  for (const [k, el] of labels) if (!shown.has(k)) el.style.display = 'none';

  // the words
  $('title').hidden = !(view === 'shot' && shot.cam === 'BLACK');
  // (captions say what's heard: the event's clock)
  const es = at.es;
  const cue = cc ? CUES.find((c) => es >= c.from && es < c.to && !c.sound) ?? CUES.find((c) => es >= c.from && es < c.to) : undefined;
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
  const stale = q.get('assets') && manifestDigest && q.get('assets') !== manifestDigest;
  const heldNote = at.held ? ' · held (the event paused, life going on)' : at.ts !== at.es ? ` · cutaway (the picture ${(at.ts - at.es).toFixed(1)} s off the sound)` : '';
  $('shotline').textContent = (SCREENING ? `Screening: ${SCREENING.title}${stale ? ' (the assets have changed since)' : ''} · ` : stale ? 'The assets have changed since this link was made · ' : '') + (CUT && clip ? `${CUT.title} · ${at.k + 1} / ${CUT.clips.length} · shot ${clip.n} · ${clip.note}`
    : `${shot.n} / ${SHOTS.length} · ${shot.setup}${shot.camera ? ' · ' + shot.camera : ''}${shot.cam === 'BLACK' ? '' : ' · ' + shot.mm + 'mm'}${revised ? ' · revised' : ''}`) + heldNote;
  // (the sheet follows the event's shot; on a generated take, the take's shot, even where an early start reaches
  // into the shot before)
  panel.update(clip?.video ? Math.max(0, SHOTS.findIndex((x) => x.n === clip.n)) : i);
  // on a phone the sheet fills the space between the picture and the timeline
  const sh = $('sheet');
  if (panel.open && narrow()) {
    const fr = $('frame').getBoundingClientRect();
    sh.style.top = `${Math.round(view === 'shot' ? fr.bottom + 6 : innerHeight * 0.42)}px`;
    sh.style.bottom = `${$('ctl').offsetHeight}px`;
  } else { sh.style.top = ''; sh.style.bottom = ''; }
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('time').textContent = `${mm(t)} / ${mm(total())}`;
  segs.forEach((s, k) => s.classList.toggle('on', k === (CUT ? at.k : i)));
  $('head').style.left = `${(t / total()) * 100}%`;
  $('fill').style.width = `${(t / total()) * 100}%`;
  bar.setAttribute('aria-valuenow', String(Math.round(t))); bar.setAttribute('aria-valuetext', `${mm(t)} of ${mm(total())}`);
  // (captions clear of the controls while they're shown over the picture)
  const fr = $('frame').getBoundingClientRect(), ctlTop = document.body.classList.contains('idle') ? innerHeight : $('ctl').getBoundingClientRect().top;
  // (in portrait, where the letterbox below is deep, under the picture, clear of the faces)
  const below = innerHeight - fr.bottom - (innerHeight - ctlTop);
  $('caption').style.bottom = innerHeight > innerWidth && below > 60 ? `${-Math.min(below - 8, 56)}px` : `${Math.max(fr.height * 0.08, fr.bottom - ctlTop + 8)}px`;
}

// ─── the clock ───
let last = performance.now();
function tick(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) {
    const was = t;
    t += dt;
    // (sound runs on the event's clock, which a hold pauses and a cutaway doesn't touch: across a cut that jumps it, what
    // was sounding stops)
    const a = src(was).es, b = src(Math.min(t, total() - 0.001)).es, joined = b >= a && b - a < dt + 0.05;
    if (!joined) VO.stop();
    if (voiceOn && joined) VO.advance(a, b);
    if (voiceOn && !joined) VO.startAt(b);
    if (soundOn && VO.context) { AMB.attach(VO.context); AMB.start(); if (joined) AMB.advance(a, b, VO.sounding > 0, dt); }
    if (t >= total()) { if (preview) t = Number(q.get('t') ?? 0) || 0; else { t = total() - 0.001; playing = false; sync(); if (MARKING) showMarks(); } }
    draw();
  }
  requestAnimationFrame(tick);
}

(window as unknown as Record<string, unknown>).__dialogue = {
  get t() { return t; }, get shot() { return SHOTS[shotAt(src(t).ts)].n; }, get playing() { return playing; },
  /** the cut playing (`null`: the revised film), and choosing one: `setCut('b', 'stranger' | 'platform')` or `setCut(null)` */
  get cut() { return CUT ? { id: CUT.id, title: CUT.title, total: total(), clip: src(t).k, clips: CUT.clips.map((c, k) => ({ n: c.n, start: CL!.starts[k], note: c.note })) } : null; },
  setCut: (id: string | null, end?: 'stranger' | 'platform' | 'exit' | 'stay') => setCut(id === 'g' ? cutG() : id === 'c' ? cutC(end === 'stay') : id ? cutB((end ?? 'stranger') as 'stranger') : null),
  seek: (x: number) => seek(x), play: () => { playing = true; sync(); }, pause: () => { playing = false; sync(); },
  /** the voices: who is cast (`cast('william', 'desmond')`), and how many lines that cast has recorded */
  get voices() { return { on: voiceOn, cast: { ...VO.cast }, recorded: VO.coverage, armed: VO.armed, sounding: VO.sounding }; },
  cast: (who: 'william' | 'stranger', name: string) => { voiceOn = true; VO.setCast(who, name); sync(); },
  view: (v: View) => { view = v; sync(); }, sheet: (k?: Tab) => { if (k) panel.show(k); else panel.hide(); sync(); }, ready: true,
  /** go to a point `u` (0–1) of the way through shot `n`, by its number in the sheet */
  at: (n: number, u = 0) => {
    const i = SHOTS.findIndex((s) => s.n === n); if (i < 0) return;
    const x = STARTS[i] + clamp(u, 0, 0.999) * SHOTS[i].secs;
    if (!CUT || !CL) return seek(x);
    // (in a cut: the first clip that holds that moment of the source)
    const k = CUT.clips.findIndex((c) => x >= c.src[0] && x < c.src[1]);
    if (k >= 0) seek(CL.starts[k] + clipX(CUT.clips[k], x));
  },
  revised: REVISED,
  shots: SHOTS.map((s, k) => ({ n: s.n, cam: s.cam, setup: s.setup, start: STARTS[k], secs: s.secs })),
  get pass() { return pass; },
  setPass: (p: Pass) => { pass = p; sync(); },
  plate: () => plateInfo(),
  /** look through any camera, without a reload (the solver's loop): eye, target, lens in mm */
  /** the cut's clocks at cut time x: picture, event, held */
  clocks: (x: number) => src(x),
  /** the mouth the recorded take gives a man at film time x (face.ts) */
  mouth: (who: string, x: number) => VO.mouthAt(who, x),
  /** a directed take by id ('1', '2', '3'), or null */
  take: (id: string | null) => { TAKE = TAKES.find((x) => x.id === id) ?? null; sync(); draw(); },
  /** depth in a held shot: heads (0 still, 1, 2 doubled) and the handheld camera */
  depth: (heads: number, handheld: boolean) => { HEADS = heads; HANDHELD = handheld; sync(); draw(); },
  setCam: (eye: V3, target: V3, mm: number) => { freeCam = { eye, target, mm }; camOverride = q.get('cam') ?? 'survey'; draw(); },
  /** the cards placed in the last frame: which, its eyes' and body marks' screen points, its scale */
  get cards() { return placedCards.map((c) => ({ ...c })); },
  /** how to read a plate: what every pass's pixels mean, and the coordinates the manifest uses */
  conventions: {
    world: 'metres; +x the direction of travel (the front of the carriage, the doors), +y up, +z William’s window and the platform side. The carriage floor is y = 0.',
    camera: 'a full-frame sensor cropped to 2.39:1 (36 × 15.06 mm), focal length `mm`; `view` world→camera (camera looks down its −z, +y up) and `projection` OpenGL clip space, both 4×4 column-major; `intrinsics` in this plate’s pixels, origin top left.',
    passes: {
      beauty: 'the blockout as drawn: flat-lit grey boxes, the carriage reflected in the night glass. For layout, not for look.',
      glass: 'in the shots in the window glass (1, 13), at night, every pass shows what the glass shows: inside the panes, the carriage as reflected, at its apparent depth (behind the glass) and with its own classes; around them, the window frame as it is.',
      depth: 'grey g = (1/d − 1/far) / (1/near − 1/far), d metres along the camera’s axis, [near, far] the plate’s `depthRange` (near: a little short of the nearest person in it): near white, far black; nearer than near is white, nothing at all black. 8-bit.',
      normal: 'surface normal in camera space, rgb = n × 0.5 + 0.5: red +x right, green +y up, blue +z toward the camera. Nothing: black.',
      lines: 'every box’s edges, black on white, hidden lines removed (1 px).',
      ids: 'one flat colour per class (see `classes`); black where there is nothing. Not antialiased by intent: match colours exactly.',
      pose: 'OpenPose COCO-18 skeletons over black, its standard limb colours, for everyone in view. A joint the carriage hides is left out (a man behind a seat back is a head and shoulders). In the shots in the window glass, the reflections are skeletons too, their sides swapped as a mirror swaps them.',
    },
    windows: 'at night the glass is drawn as a surface in every pass (the class `window`); when the lit platform is outside (from shot 21), the passes look through it. `windows` on each plate says which.',
    classes: Object.fromEntries([['nothing', { rgb: [0, 0, 0], what: 'nothing there: outside at night, beyond the carriage' }], ...Object.entries(CLASSES)]),
    keypoints: 'per subject, 18 points in OpenPose COCO-18 order (nose, neck, right shoulder, right elbow, right wrist, left shoulder, left elbow, left wrist, right hip, right knee, right ankle, left hip, left knee, left ankle, right eye, left eye, right ear, left ear): `keypointsPx` in the plate’s pixels (null: behind the camera; may fall outside the frame), `seen` whether the carriage leaves each one visible, `joints` the same in the world (for a reflection, where it appears to be, behind the glass).',
    framing: 'from the film frame’s height (2.39:1) at the subject’s head: ECU < 0.3 m, CU < 0.48, MCU < 0.75, medium < 1.3, wide beyond.',
    facing: 'per subject, which way the face points as the camera sees it: `degreesFromCamera` (0 straight at the lens, 180 straight away) and words in the picture’s terms (frame left and right). Every head has a nose block on its front (classes `*-face`), so the blockout itself says which way each one faces.',
    aspect: 'a plate may be taller than the film (an open gate): the lens, the camera and the centre of the picture are the film’s, the horizontal field of view the same, only the vertical one extended. `film.extraction` is the 2.39:1 frame inside it, in the plate’s pixels; a separate guide image marks it, and the plates themselves carry no marks.',
    landmarks: 'named corners of the bay the two men sit in (table, window, seat-back tops), projected into each plate where they fall inside it: `px` in the plate’s pixels, `seen` whether the carriage leaves them visible. To measure a generated picture, mark where it puts each one and compare.',
  },
};

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const r4s = (v: ArrayLike<number>) => Array.from(v, r4);
const SIZES: [string, number][] = [['ECU', 0.3], ['CU', 0.48], ['MCU', 0.75], ['Medium', 1.3], ['Wide', Infinity]];
/**
 * What a plate of the picture as it is now needs to say: the camera (where, the lens, its matrices, and its
 * intrinsics in this picture's pixels), the shot as played, and everyone in view: where their heads and joints are
 * in the world and in the picture, and the framing they get. Matrices are column-major, as WebGL takes them;
 * `view` is world to camera (the camera looks down its -z, +y up), `projection` OpenGL clip space.
 */
/**
 * Which way someone faces, as the camera sees it: the angle between where their face points and the way back to
 * the lens (0: straight at it), and the words for it, in the picture's own terms (frame left and right).
 */
function facing(f: InView, eye: V3, fwd: V3) {
  const to = norm([eye[0] - f.head[0], 0, eye[2] - f.head[2]]), fc = norm([f.faces[0], 0, f.faces[2]]);
  const ang = (Math.acos(clamp(dot(to, fc), -1, 1)) * 180) / Math.PI;
  const right = norm(cross(fwd, [0, 1, 0]));
  const side = dot(fc, right) >= 0 ? 'frame right' : 'frame left';
  const words = ang < 8 ? 'facing the camera, straight at the lens'
    : ang < 30 ? `facing the camera, the head turned a little to ${side}`
    : ang < 75 ? `three-quarter front, face toward the camera and turned to ${side}`
      : ang < 110 ? `in profile, facing ${side}`
        : ang < 150 ? `three-quarter rear, back of the head toward the camera, turned to ${side}`
          : 'facing away from the camera: the back of the head toward the lens';
  return { degreesFromCamera: Math.round(ang), words };
}

function plateInfo() {
  const L = layout(), r = L.frame;
  const i = shotAt(t), shot = SHOTS[i], u = (t - STARTS[i]) / shot.secs, cam = frameCam(i, u);
  if (!r || !cam) return null;
  // (the picture's own vertical field of view, taller than the film's in an open-gate plate; the framing is named
  // from the film's 2.39:1 frame, as the sheet means it)
  const vfov = vfovAt(cam.mm, r.w / r.h), filmV = vfovFor(cam.mm), viewM = lookAt(cam.eye, cam.target, [0, 1, 0]), proj = perspective(vfov, r.w / r.h, 0.03, 300), vp = mul(proj, viewM);
  const fy = r.h / 2 / Math.tan(vfov / 2);
  const st = state(t, { empty }), fwd = norm(sub(cam.target, cam.eye));
  const people = inView(st, cam.eye, cam.target, shot);
  const subjects = people.map((f) => {
    const depth = dot(sub(f.head, cam.eye), fwd);
    if (depth <= 0.05 || !f.seen.some(Boolean)) return null;
    const kp = keypoints(f.joints, vp, r), h = project(vp, f.head);
    const headPx = h ? [(h[0] * 0.5 + 0.5) * r.w, (0.5 - h[1] * 0.5) * r.h] : null;
    const inFrame = !!headPx && headPx[0] >= 0 && headPx[0] <= r.w && headPx[1] >= 0 && headPx[1] <= r.h;
    const frameH = 2 * depth * Math.tan(filmV / 2);
    return {
      who: f.who, facing: facing(f, cam.eye, fwd), inFrame, distanceM: r4(depth), frameHeightM: r4(frameH), framing: SIZES.find(([, m]) => frameH < m)![0],
      head: r4s(f.head), headPx: headPx && r4s(headPx),
      keypointsPx: kp.map((p) => (p ? r4s(p) : null)), seen: f.seen, joints: f.joints.map(r4s),
    };
  }).filter((x) => !!x && x.keypointsPx.some((p, k) => p && x.seen[k] && p[0] >= 0 && p[0] <= r.w && p[1] >= 0 && p[1] <= r.h));
  const filmH = Math.round(r.w / 2.39);
  const landmarks = LANDMARKS.map((m) => {
    const s = project(vp, m.p);
    if (!s) return null;
    const px = [(s[0] * 0.5 + 0.5) * r.w, (0.5 - s[1] * 0.5) * r.h];
    if (px[0] < 0 || px[0] > r.w || px[1] < 0 || px[1] > r.h) return null;
    return { name: m.name, p: r4s(m.p), px: r4s(px), seen: clear(cam.eye, m.p) };
  }).filter(Boolean);
  return {
    shot: shot.n, u: r4(u), t: r4(t), empty,
    film: { aspect: 2.39, extraction: { x: 0, y: Math.round((r.h - filmH) / 2), w: r.w, h: Math.min(r.h, filmH) } },
    camera: {
      name: camOverride ?? shot.cam, eye: r4s(cam.eye), target: r4s(cam.target), up: [0, 1, 0], mm: cam.mm,
      sensorMm: [36, r4((36 * r.h) / r.w)], aspect: r4(r.w / r.h), vfovDeg: r4((vfov * 180) / Math.PI), hfovDeg: r4((2 * Math.atan(Math.tan(vfov / 2) * (r.w / r.h)) * 180) / Math.PI),
      near: 0.03, far: 300, view: r4s(viewM), projection: r4s(proj),
      intrinsics: { width: r.w, height: r.h, fx: r4(fy), fy: r4(fy), cx: r.w / 2, cy: r.h / 2 },
    },
    sheet: camOverride ? null : {
      setup: shot.setup, camera: shot.camera, size: shot.size, see: shot.see, says: shot.says, notes: shot.note, secs: shot.secs,
      revisions: revisionsFor(shot.n).map((x) => x.id),
    },
    windows: seeThrough(st.platform, shot.n) ? 'see-through (the lit platform is outside)' : 'surface (night outside)',
    depthRange: depthRange(people, cam.eye, cam.target, st.platform, shot.n),
    subjects,
    landmarks,
  };
}

const asked = q.get('sheet') as Tab | null;
if (asked && !preview) panel.show(TABS.some(([k]) => k === asked) ? asked : 'shot');
if (cardsWanted()) loadCards();
resize();
sync();
requestAnimationFrame(tick);
