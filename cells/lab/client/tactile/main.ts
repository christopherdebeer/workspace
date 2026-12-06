/**
 * Tactile: the pebble in the hand, on a phone.
 *
 * A hardware simulation of the AtomS3R direct-dial reader: the firmware's own interaction logic
 * (afterword.c, compiled unchanged to WebAssembly, behind board.h's sensor-to-screen mapping) fed
 * by a simulated hand and IMU, drawn on a 3D device whose screen is the device's screen. Three
 * ways to hold it: drag it (the hand mode: sideways turns it like a dial, up and down tips it),
 * hold the phone itself as the device (phone mode: its accelerometer and gyro become the BMI270),
 * or replay a capture from the real device. Everything the firmware decides is shown as it
 * decides it: the gauges carry its thresholds, and a session records in its telemetry schema.
 *
 * Query: `preview` (quiet, the scripted operator holds it), `auto` (the operator, with the
 * instruments), `mode=motion`, `pace=<ms>`, `mount=<0-3>` (the firmware's belief about how the
 * IMU is mounted; 0 reproduces v0.7.0's tilted text), `walk=<0..1.5>`, `tremor=<deg>`.
 */
import { Core } from './core';
import { CORE } from './core.gen';
import { anglesOf, poseQuat, screenFromSensor, NATURAL, type Quat, type Reading, type Realism, type V3 } from './imu';
import { drawReader, LCD } from './lcd';
import { Operator } from './operator';
import { DeviceView } from './render';
import { Session, type Observation, type SimEvent } from './session';

const C = CORE.constants as Record<string, number>;
const params = new URLSearchParams(location.search);
const preview = params.has('preview');
const STORE = 'tactile:v2';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface Saved { pace: number; invertRoll: boolean; mount: number; hold: 'return' | 'hold'; realism: Realism; haptics: boolean }
const defaults: Saved = { pace: 440, invertRoll: false, mount: CORE.boardMount, hold: 'return', realism: { ...NATURAL }, haptics: false };
function load(): Saved {
  let s: Saved = { ...defaults, realism: { ...defaults.realism } };
  if (!preview) try { const j = JSON.parse(localStorage.getItem(STORE) ?? 'null'); if (j) s = { ...s, ...j, realism: { ...s.realism, ...j.realism } }; } catch { /* private window */ }
  if (params.has('pace')) s.pace = +params.get('pace')! || s.pace;
  if (params.has('mount')) s.mount = (+params.get('mount')! & 3);
  if (params.has('walk')) s.realism.walk = +params.get('walk')!;
  if (params.has('tremor')) s.realism.tremor = +params.get('tremor')!;
  if (preview) s.mount = CORE.boardMount;
  return s;
}
const saved = load();
const persist = () => { if (!preview) try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* fine */ } };

if (preview) document.documentElement.classList.add('preview');
$('fw').textContent = `fw ${CORE.firmware} · ${CORE.commit}`;
($('fw') as HTMLAnchorElement).href = `https://github.com/christopherdebeer/tactile/blob/${CORE.commit}/firmware/main/afterword.c`;

const core = Core.loadSync(Uint8Array.from(atob(CORE.wasm), (c) => c.charCodeAt(0)));
const session = new Session(core, { pace: saved.pace, invertRoll: saved.invertRoll, mount: saved.mount, realism: saved.realism, seed: 11, firmware: CORE.firmware });
session.hand.place(0, 0);

// --- the screen and the body -----------------------------------------------------------------
const lcd = document.createElement('canvas');
lcd.width = lcd.height = LCD;
const g = lcd.getContext('2d')!;
const view = new DeviceView($('view') as HTMLCanvasElement);
let lastFrameKey = '', lastFrameChange = 0;

// --- input -------------------------------------------------------------------------------------
type Mode = 'hand' | 'motion' | 'replay';
let mode: Mode = 'hand';
let operator: Operator | null = preview || params.has('auto') ? new Operator() : null;
const stage = $('stage');
const PX = 0.0062;                         // rad per CSS pixel of drag (≈ 80 px for a 28° turn)
let drag: { x: number; y: number; roll: number; pitch: number; id: number } | null = null;
stage.addEventListener('pointerdown', (e) => {
  if (mode !== 'hand' || operator) return;
  stage.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, roll: session.hand.targetRoll, pitch: session.hand.targetPitch, id: e.pointerId };
  stage.classList.add('held');
  $('coach').style.opacity = '0';
});
stage.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  session.hand.targetRoll = clamp(drag.roll + (e.clientX - drag.x) * PX, -1.2, 1.2);
  session.hand.targetPitch = clamp(drag.pitch - (e.clientY - drag.y) * PX, -0.9, 0.9);
});
const release = (e: PointerEvent) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag = null; stage.classList.remove('held');
  if (saved.hold === 'return') { session.hand.targetRoll = 0; session.hand.targetPitch = 0; }
};
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);
// keys: arrows turn and tip while held (desktop, and a check that nothing needs a finger)
const keys = new Set<string>();
addEventListener('keydown', (e) => { if (e.key.startsWith('Arrow')) { keys.add(e.key); e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.key));

function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : v > hi ? hi : v; }

// phone: its IMU becomes the device's (screen axes: x right, y up the screen, z out of it; the
// session mounts them in the virtual BMI270 as the real chip sits)
let phone: Reading | null = null, phoneStatus = '';
const ios = typeof (window as unknown as { DeviceMotionEvent?: { requestPermission?: unknown } }).DeviceMotionEvent?.requestPermission === 'function';
function onMotion(e: DeviceMotionEvent) {
  const a = e.accelerationIncludingGravity, r = e.rotationRate;
  if (!a || a.x === null) return;
  const sign = ios ? -1 : 1;                       // iOS reports gravity, not specific force
  let acc: V3 = [sign * (a.x ?? 0), sign * (a.y ?? 0), sign * (a.z ?? 0)];
  const d = Math.PI / 180;
  let gyr: V3 = [(r?.beta ?? 0) * d, (r?.gamma ?? 0) * d, (r?.alpha ?? 0) * d];
  const turn = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;   // landscape: rotate into the screen's axes
  if (turn) { const c = Math.cos(turn), s = Math.sin(turn); acc = [c * acc[0] + s * acc[1], -s * acc[0] + c * acc[1], acc[2]]; gyr = [c * gyr[0] + s * gyr[1], -s * gyr[0] + c * gyr[1], gyr[2]]; }
  const { roll, pitch } = anglesOf(acc);
  phone = { accel: acc, gyro: gyr, q: [0, 0, 0, 1], roll, pitch };
}
async function startMotion(): Promise<boolean> {
  const M = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
  if (!M) { phoneStatus = 'no motion sensors here'; return false; }
  try {
    if (typeof M.requestPermission === 'function' && (await M.requestPermission()) !== 'granted') { phoneStatus = 'motion refused: allow Motion & Orientation for this site'; return false; }
  } catch { phoneStatus = 'tap phone again to allow motion'; return false; }
  addEventListener('devicemotion', onMotion);
  phoneStatus = 'hold the phone upright, screen facing you';
  return true;
}
function setMode(m: Mode) {
  mode = m;
  $('m-hand').setAttribute('aria-pressed', String(m === 'hand'));
  $('m-motion').setAttribute('aria-pressed', String(m === 'motion'));
  session.source = m === 'motion' ? () => phone ?? session.hand.step(0.01) : m === 'replay' ? replaySource : null;
  session.sourceFrame = m === 'replay' ? 'sensor' : 'screen';
  $('coach').textContent = m === 'motion' ? phoneStatus || 'the phone is the device' : m === 'replay' ? 'replaying a capture' : 'drag sideways to turn the dial';
  $('coach').style.opacity = '1';
}
$('m-hand').onclick = () => setMode('hand');
$('m-motion').onclick = async () => { if (await startMotion()) setMode('motion'); else { $('coach').textContent = phoneStatus; $('coach').style.opacity = '1'; } };
if (params.get('mode') === 'motion') void startMotion().then((ok) => ok && setMode('motion'));

// --- replay a capture --------------------------------------------------------------------------
// Captures are raw BMI270 readings (sensor frame); they go to the core unchanged, through the
// firmware mount set here. Where the capture carries the device's own reader state, it is checked
// against this core: rate, and the text's upright angle (which shows a wrong mount at once).
type Recorded = { rate?: number; text_rotation_rad?: number; mount_quarter_turns?: number };
let replay: { rows: Observation[]; t0: number; i: number; start: number; total: number; rateAgree: number; rotTotal: number; rotAgree: number; rotOffset: number } | null = null;
function replaySource(t: number): Reading {
  if (!replay) return session.hand.step(0.01);
  const due = replay.t0 + (t - replay.start) * 1e6;
  while (replay.i + 1 < replay.rows.length && replay.rows[replay.i + 1].monotonic_us <= due) replay.i++;
  const r = replay.rows[replay.i];
  const a = r.acceleration_mps2 as V3, w = r.angular_velocity_rps as V3;
  const { roll, pitch } = anglesOf(screenFromSensor(a, session.physicalMount));
  return { accel: a, gyro: w, q: poseQuat(roll, pitch), roll, pitch };
}
function startReplay(text: string) {
  const rows = text.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((o): o is Observation => o && o.type === 'observation' && Array.isArray(o.acceleration_mps2) && Array.isArray(o.angular_velocity_rps));
  if (!rows.length) { $('trace-status').textContent = 'No observation records in that file.'; return; }
  session.reset();
  replay = { rows, t0: rows[0].monotonic_us, i: 0, start: session.t, total: 0, rateAgree: 0, rotTotal: 0, rotAgree: 0, rotOffset: 0 };
  operator = null; ($('s-auto') as HTMLInputElement).checked = false;
  setMode('replay');
  const recordedMount = (rows[0].reader as Recorded | undefined)?.mount_quarter_turns;
  $('trace-status').textContent = `Replaying ${rows.length} observations (${((rows[rows.length - 1].monotonic_us - rows[0].monotonic_us) / 1e6).toFixed(1)} s) from ${rows[0].role ?? 'a device'} · firmware ${rows[0].firmware_version ?? '?'}${recordedMount !== undefined ? ` · device mount ${recordedMount}` : ''} · this core's mount ${session.mount}.`;
}
function checkReplay() {
  if (!replay) return;
  const r = replay.rows[replay.i].reader as Recorded | undefined;
  if (r?.rate !== undefined && session.state.ready) {
    replay.total++;
    if (Math.abs(r.rate - session.state.rate) < 0.15) replay.rateAgree++;
  }
  if (r?.text_rotation_rad !== undefined && session.state.ready) {
    let d = (r.text_rotation_rad - session.state.textRotation) * 57.2958;
    d -= 360 * Math.round(d / 360);
    replay.rotTotal++; replay.rotOffset += d;
    if (Math.abs(d) < 3) replay.rotAgree++;
  }
  if (replay.i >= replay.rows.length - 1) {
    const pct = (n: number, of: number) => of ? `${Math.round((100 * n) / of)}%` : 'n/a';
    const offset = replay.rotTotal ? ` (mean recorded − simulated ${(replay.rotOffset / replay.rotTotal).toFixed(1)}°)` : '';
    $('trace-status').textContent = `Replay finished. The recorded reader state agreed with this core on rate (±0.15) ${pct(replay.rateAgree, replay.total)} and on text angle (±3°) ${pct(replay.rotAgree, replay.rotTotal)} of ready ticks${offset}.`;
    replay = null; setMode('hand');
  }
}

// --- settings ------------------------------------------------------------------------------------
const bindRange = (id: string, get: () => number, set: (v: number) => void, fmt: (v: number) => string) => {
  const el = $(`s-${id}`) as HTMLInputElement, out = $(`v-${id}`);
  el.value = String(get()); out.textContent = fmt(get());
  el.oninput = () => { set(+el.value); out.textContent = fmt(+el.value); persist(); };
};
bindRange('pace', () => saved.pace, (v) => { saved.pace = v; core.setPace(v); }, (v) => `${v} ms`);
bindRange('tremor', () => saved.realism.tremor, (v) => { saved.realism.tremor = v; session.hand.realism = saved.realism; }, (v) => `${v.toFixed(2)}°`);
bindRange('walk', () => saved.realism.walk, (v) => { saved.realism.walk = v; }, (v) => (v ? `${v.toFixed(2)}×` : 'still'));
bindRange('noise', () => saved.realism.noise, (v) => { saved.realism.noise = v; }, (v) => `${v.toFixed(1)}×`);
bindRange('bias', () => saved.realism.bias, (v) => { saved.realism.bias = v; }, (v) => `${(v * 57.3).toFixed(2)} °/s`);
session.hand.realism = saved.realism;
const check = (id: string, get: () => boolean, set: (v: boolean) => void) => {
  const el = $(`s-${id}`) as HTMLInputElement; el.checked = get(); el.onchange = () => { set(el.checked); persist(); };
};
check('invert-roll', () => saved.invertRoll, (v) => { saved.invertRoll = v; core.setInvertRoll(v); });
check('haptics', () => saved.haptics, (v) => { saved.haptics = v; });
check('auto', () => !!operator, (v) => { operator = v ? new Operator() : null; if (!v) { session.hand.targetRoll = 0; session.hand.targetPitch = 0; } });
const hold = $('s-hold') as HTMLSelectElement;
hold.value = saved.hold; hold.onchange = () => { saved.hold = hold.value as Saved['hold']; persist(); };
const mountSel = $('s-mount') as HTMLSelectElement;
mountSel.value = String(saved.mount);
mountSel.onchange = () => { saved.mount = +mountSel.value & 3; persist(); session.setMount(saved.mount); };
$('v-board').textContent = String(CORE.boardMount);
$('reset').onclick = () => session.reset({ pace: saved.pace, invertRoll: saved.invertRoll, mount: saved.mount });
$('recentre').onclick = () => session.recentre();

for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button')) b.onclick = () => {
  for (const o of document.querySelectorAll<HTMLButtonElement>('#tabs button')) o.setAttribute('aria-selected', String(o === b));
  for (const p of document.querySelectorAll<HTMLElement>('#panel section')) p.hidden = p.dataset.panel !== b.dataset.tab;
};

// trace
$('rec').onclick = () => {
  session.recording = !session.recording;
  $('rec').setAttribute('aria-pressed', String(session.recording));
  $('rec').textContent = session.recording ? '■ Stop' : '● Record';
  if (session.recording) session.log = [];
  $('trace-status').textContent = session.recording ? 'Recording at the sensor task\'s 100 Hz…' : `${session.log.length} observations recorded.`;
};
$('save').onclick = () => {
  const blob = new Blob([session.log.map((o) => JSON.stringify(o)).join('\n') + '\n'], { type: 'application/x-ndjson' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `tactile-sim-${new Date().toISOString().replace(/[:.]/g, '_')}.jsonl`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('load').onclick = () => $('file').click();
($('file') as HTMLInputElement).onchange = async (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) startReplay(await f.text()); };

// --- instruments -------------------------------------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
const el = (parent: Element, tag: string, attrs: Record<string, string | number>) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent.appendChild(n); return n;
};
const ROLL_SPAN = 1.0;                 // ±57° of turn across the dial
const polar = (a: number, r: number) => [80 + r * Math.sin(a), 84 - r * Math.cos(a)];
const arc = (a0: number, a1: number, r: number) => {
  const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${Math.abs(a1 - a0) > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};
const dialA = (roll: number) => (clamp(roll, -ROLL_SPAN, ROLL_SPAN) / ROLL_SPAN) * (Math.PI / 2);
const rollSvg = $('g-roll') as unknown as SVGSVGElement;
const rollLabel = rollSvg.parentElement!.querySelector('.lab')!;
el(rollSvg, 'path', { d: arc(-Math.PI / 2, Math.PI / 2, 66), fill: 'none', stroke: 'var(--edge)', 'stroke-width': 10 });
el(rollSvg, 'path', { d: arc(dialA(C.PAUSE_EXIT), dialA(C.FULL_SCALE), 66), fill: 'none', stroke: 'var(--teal)', 'stroke-width': 10, opacity: 0.55 });
el(rollSvg, 'path', { d: arc(dialA(-C.FULL_SCALE), dialA(-C.PAUSE_EXIT), 66), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 10, opacity: 0.55 });
el(rollSvg, 'path', { d: arc(dialA(-C.PAUSE_ENTER), dialA(C.PAUSE_ENTER), 66), fill: 'none', stroke: 'var(--muted)', 'stroke-width': 10, opacity: 0.35 });
el(rollSvg, 'text', { x: 150, y: 90, 'font-size': 8, fill: 'var(--muted)', 'text-anchor': 'end' }).textContent = 'forward';
el(rollSvg, 'text', { x: 10, y: 90, 'font-size': 8, fill: 'var(--muted)' }).textContent = 'reverse';
const intentNeedle = el(rollSvg, 'line', { x1: 80, y1: 84, x2: 80, y2: 26, stroke: 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
const rollNeedle = el(rollSvg, 'line', { x1: 80, y1: 84, x2: 80, y2: 22, stroke: 'var(--ink)', 'stroke-width': 2.5, 'stroke-linecap': 'round' });
el(rollSvg, 'circle', { cx: 80, cy: 84, r: 4, fill: 'var(--ink)' });

// upright: the text's absolute counter-rotation, as the firmware draws it
const uprightSvg = $('g-upright') as unknown as SVGSVGElement;
el(uprightSvg, 'circle', { cx: 30, cy: 46, r: 26, fill: 'none', stroke: 'var(--edge)', 'stroke-width': 6 });
el(uprightSvg, 'line', { x1: 30, y1: 16, x2: 30, y2: 22, stroke: 'var(--muted)', 'stroke-width': 1.5 });
const uprightNeedle = el(uprightSvg, 'line', { x1: 30, y1: 46, x2: 30, y2: 24, stroke: 'var(--ink)', 'stroke-width': 2.5, 'stroke-linecap': 'round' });
const uprightText = el(uprightSvg, 'text', { x: 30, y: 88, 'font-size': 9, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-family': 'ui-monospace,monospace' });

const R_MAX = C.MAX_RATE, R_MIN = -C.MAX_RATE, rx = (v: number) => 10 + ((clamp(v, R_MIN, R_MAX) - R_MIN) / (R_MAX - R_MIN)) * 140;
const rateSvg = $('g-rate') as unknown as SVGSVGElement;
el(rateSvg, 'rect', { x: 10, y: 50, width: 140, height: 10, rx: 5, fill: 'var(--edge)' });
el(rateSvg, 'rect', { x: rx(R_MIN), y: 50, width: rx(0) - rx(R_MIN), height: 10, rx: 5, fill: 'var(--accent)', opacity: 0.25 });
for (let v = -R_MAX; v <= R_MAX; v++) {
  el(rateSvg, 'line', { x1: rx(v), x2: rx(v), y1: 62, y2: v === 0 ? 70 : 66, stroke: 'var(--muted)', 'stroke-width': v === 0 ? 1.5 : 1 });
  el(rateSvg, 'text', { x: rx(v), y: 80, 'font-size': 8, 'text-anchor': 'middle', fill: 'var(--muted)' }).textContent = `${v}×`;
}
const rateBar = el(rateSvg, 'rect', { x: rx(0), y: 50, width: 0, height: 10, rx: 3, fill: 'var(--ink)' });
const rateText = el(rateSvg, 'text', { x: 80, y: 36, 'font-size': 16, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-family': 'ui-monospace,monospace' });

const deg = (r: number) => { const d = Math.round(r * 57.2958); return `${d >= 0 ? '+' : '−'}${Math.abs(d)}°`; };
function instruments() {
  const s = session.state;
  const a = dialA(s.roll), [x, y] = polar(a, 62);
  rollNeedle.setAttribute('x2', x.toFixed(1)); rollNeedle.setAttribute('y2', y.toFixed(1));
  const intent = mode === 'hand' ? session.hand.targetRoll : s.roll;
  const [ix, iy] = polar(dialA(intent), 58);
  intentNeedle.setAttribute('x2', ix.toFixed(1)); intentNeedle.setAttribute('y2', iy.toFixed(1));
  rollLabel.textContent = `dial ${s.ready ? deg(s.roll) : '—'}`;
  const ua = (s.textDegrees * Math.PI) / 180;
  uprightNeedle.setAttribute('x2', (30 + 22 * Math.sin(ua)).toFixed(1)); uprightNeedle.setAttribute('y2', (46 - 22 * Math.cos(ua)).toFixed(1));
  uprightText.textContent = s.ready ? `${s.textDegrees >= 0 ? '+' : ''}${s.textDegrees.toFixed(0)}°` : '—';
  const x0 = rx(0), x1 = rx(s.rate);
  rateBar.setAttribute('x', String(Math.min(x0, x1))); rateBar.setAttribute('width', String(Math.abs(x1 - x0)));
  rateBar.setAttribute('fill', s.rate < 0 ? 'var(--accent)' : 'var(--ink)');
  rateText.textContent = s.rate === 0 ? 'paused' : `${s.rate < 0 ? '◂ ' : ''}${Math.abs(s.rate).toFixed(2)}×`;
  const flag = (id: string, on: boolean) => $(id).classList.toggle('on', on);
  flag('f-ready', s.ready); flag('f-active', s.dialActive); flag('f-mount', s.mount !== session.physicalMount);
  $('f-mount').textContent = s.mount !== session.physicalMount ? `mount ${s.mount} ≠ board ${session.physicalMount}` : `mount ${s.mount}`;
  $('f-stage').textContent = `${CORE.firmware} dial · word ${s.wordIndex + 1}`;
  $('trail').textContent = operator ? `seeking “${operator.target}”` : '';
}

let shown = 0;
function events() {
  if (session.events.length === shown) return;
  for (const e of session.events.slice(shown)) haptic(e);
  shown = session.events.length;
  $('log-empty').hidden = shown > 0;
  const items = session.events.slice(-80).reverse().map((e) =>
    `<li class="${e.kind}"><time>${e.t.toFixed(1)}s</time><span>${e.kind}</span><span>${e.detail}</span></li>`);
  $('log').innerHTML = items.join('');
}
function metrics() {
  const m = session.metrics;
  const rows: [string, string][] = [
    ['session', `${session.t.toFixed(0)} s`],
    ['words shown', String(m.words)],
    ['stops / reversals', `${m.stops} / ${m.reversals}`],
    ['rate range', `${m.minRate.toFixed(2)}× … ${m.maxRate.toFixed(2)}×`],
    ['time paused', `${m.pausedSeconds.toFixed(1)} s`],
    ['centre captures / losses', `${m.centres} / ${m.losses}`],
    ...(operator ? [['operator', `${operator.found.length} found, ${operator.overshoots} overshoots${operator.found.length ? `, last in ${operator.found[operator.found.length - 1].seconds.toFixed(1)} s` : ''}`] as [string, string]] : []),
    ['thresholds', `stop ${deg(C.PAUSE_ENTER)} · go ${deg(C.PAUSE_EXIT)} · ${C.MAX_RATE}× at ${deg(C.FULL_SCALE)} · centre after ${C.SETTLE_MS} ms still`],
    ['mount', `board ${session.physicalMount} · firmware ${session.mount}`],
  ];
  $('metrics').innerHTML = rows.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join('');
}
function haptic(e: SimEvent) {
  if (!saved.haptics || !navigator.vibrate) return;
  const p = e.kind === 'centre' ? [6] : e.kind === 'stop' ? [10] : e.kind === 'reverse' ? [12, 40, 12] : e.kind === 'lost' ? [60] : null;
  if (p) navigator.vibrate(p);
}

// --- the loop ------------------------------------------------------------------------------------
let last = performance.now(), ui = 0;
const report = {} as Record<string, unknown>;
(window as unknown as { __tactile: unknown }).__tactile = report;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'hand') {
    if (operator) {
      const i = operator.next(session.t, session.frame, session.state);
      session.hand.targetRoll = i.roll; session.hand.targetPitch = i.pitch;
    } else if (keys.size) {
      const r = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), p = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
      session.hand.targetRoll = 0.45 * r; session.hand.targetPitch = 0.5 * p;
    } else if (!drag && saved.hold === 'return' && !operator) { /* the spring brings it home */ }
  }
  session.advance(dt);
  if (mode === 'replay') checkReplay();
  if (preview && session.t > 150) { session.reset(); operator = new Operator(); }

  const f = session.frame, key = `${f.word}|${f.status}|${f.hint}|${session.state.anchor}|${session.state.textDegrees}`;
  if (key !== lastFrameKey) { drawReader(g, f, session.state.anchor, session.state.textDegrees, `dial ${CORE.firmware}`); view.screen(lcd); lastFrameKey = key; lastFrameChange = session.t; }
  // the firmware's backlight: dims 30 s after the screen last changed, off after two minutes
  const idle = session.t - lastFrameChange;
  const backlight = idle > 120 ? 0 : idle > 30 ? 20 / 112 : 1;
  const r = session.reading;
  let q: Quat, light: V3;
  if (mode === 'motion') {
    q = [0, 0, 0, 1];
    const a = r.accel, n = Math.hypot(a[0], a[1], a[2]) || 1;
    light = [a[0] / n * 0.7 - 0.25, a[1] / n * 0.7 + 0.2, 0.75];
  } else {
    q = r.q; light = [-0.45, 0.75, 0.62];
  }
  view.draw({ q, light, backlight });
  instruments();
  if (now - ui > 200) { events(); metrics(); ui = now; }
  Object.assign(report, { t: session.t, mode, frame: f, state: session.state, events: session.events.length, metrics: session.metrics, found: operator?.found.length ?? 0 });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
