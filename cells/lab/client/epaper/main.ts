/**
 * E-paper: the round Waveshare board, on a phone, before it is flashed.
 *
 * The screen is the firmware's (board.ts): what each card says, how a picture becomes six inks, when
 * the pairing prompt will take a press. This page is what is around it: KEY, the phone, the wait.
 * The order of the states (set up, pair, connect) is played by this page from the SDK's
 * documentation; the network and the voice are not simulated.
 *
 * Query: `preview` (quiet, runs itself), `still=<STATE|picture>` (that, already on the glass),
 * `square` (show the corners too), `fast`.
 */
import { Board, cutOff, INKS, SIZE, STATES, type Outcome, type State } from './board';
import { CORE } from './core.gen';
import { postcard } from './postcard';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search), preview = params.has('preview');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const board = new Board(Uint8Array.from(atob(CORE.wasm), (c) => c.charCodeAt(0)));
const canvas = $<HTMLCanvasElement>('glass'), g = canvas.getContext('2d')!, image = g.createImageData(SIZE, SIZE), px = new Uint32Array(image.data.buffer);
const rgb = (c: number) => { const [r, gr, b] = INKS[c] ?? INKS[1]; return (255 << 24 | b << 16 | gr << 8 | r) >>> 0; };
const ink = Uint32Array.from({ length: 16 }, (_, c) => rgb(c));

let speed = preview || params.has('fast') ? 8 : 1, state: State = 'SETUP_IDLE', promptOn = false, pictured = false, asked = false;
let glass = board.glass(), playing: { from: number; ms: number; old: Uint8Array; o: Outcome } | null = null, due = 0, later: { at: number; f: () => void }[] = [];

// ---- the log: what happened, and the firmware's own lines -----------------------------------------
const started = performance.now();
function log(line: string, kind = ''): void {
  const li = document.createElement('li'), t = document.createElement('time');
  t.textContent = `${((performance.now() - started) / 1000).toFixed(1)}s`; li.className = kind; li.append(t, line);
  const list = $('log'); list.prepend(li); while (list.children.length > 80) list.lastChild!.remove();
}
board.onLog = (l) => log(l.replace(/^[IWE] /, ''), l[0] === 'E' ? 'bad' : 'fw');

// ---- the glass --------------------------------------------------------------------------------------
function show(of: (i: number) => number): void { for (let i = 0; i < px.length; i++) px[i] = ink[of(i)]; g.putImageData(image, 0, 0); }
/** A refresh as it looks: the panel drives its inks through one another before the picture settles. The
 *  sequence is for show (the real waveform is in the panel); never more than two changes a second. */
function drive(p: number, seconds: number): void {
  const old = playing!.old;
  if (calm) { const cut = p * SIZE; show((i) => (Math.floor(i / SIZE) < cut ? glass[i] : old[i])); return; }
  const n = Math.max(3, Math.min(16, Math.floor(seconds * 1.6))), k = Math.min(n - 1, Math.floor(p * n)), flood = [0, 1, 3, 2, 5, 6][k % 6];
  if (k === n - 1) show((i) => glass[i]);
  else if (k < 2) show((i) => (old[i] === 1 ? (k ? 1 : 0) : k ? old[i] : 1));
  else show((i) => (k % 2 ? glass[i] : glass[i] === 1 ? flood : 1));
}

// ---- time: a card settles for 1.5 s, then refreshes, and anything new meanwhile waits its turn --------
function soon(): void { if (!due) due = performance.now() + 1500 / speed; }
function after(ms: number, f: () => void): void { later.push({ at: performance.now() + ms / speed, f }); }
function play(o: Outcome, old: Uint8Array): void {
  for (const f of o.faults) log(`panel: ${f}`, 'bad');
  if (o.promptOff) promptOn = false;
  if (o.retryMs) after(o.retryMs, () => { board.wake(); soon(); });
  if (!o.shown) { promptOn ||= o.promptOn; paint(); return; }
  playing = { from: performance.now(), ms: o.refreshMs / speed, old, o };
  log(`refresh: ${(o.refreshMs / 1000).toFixed(1)} s`);
}
function run(f: () => Outcome): void { const old = glass, o = f(); glass = board.glass(); play(o, old); }
function tick(now: number): void {
  requestAnimationFrame(tick);
  if (document.hidden) return;
  if (playing) {
    const p = (now - playing.from) / playing.ms;
    if (p < 1) { drive(p, playing.ms / 1000); $('bar').style.transform = `scaleX(${Math.max(0, p)})`; return; }
    promptOn = playing.o.promptOn; playing = null; show((i) => glass[i]); $('bar').style.transform = 'scaleX(0)';
    if (board.pending) soon();
    paint();
  } else if (due && now >= due) { due = 0; run(() => board.run()); paint(); }
  const ready = later.filter((l) => now >= l.at); later = later.filter((l) => now < l.at); for (const l of ready) l.f();
}

// ---- the board, used --------------------------------------------------------------------------------
function go(s: State, why?: string): void { state = s; if (why) log(why); board.state(s); if (board.pending) soon(); paint(); }
function key(): void {
  if (state === 'SETUP_IDLE') go('BLE_ADVERTISING', 'KEY: set up');
  else if (state === 'PAIRING_CONFIRM_REQUIRED') {
    if (!promptOn) { log('KEY ignored: the prompt is not on the glass yet', 'bad'); return; }
    promptOn = false; go('WIFI_CONNECTING', 'KEY: confirmed');
    after(4000, () => { if (state !== 'WIFI_CONNECTING') return; board.title('Muse'); go('WS_CONNECTED', 'connected'); });
  } else if (state === 'WS_CONNECTED') { asked = true; log('KEY: a voice note would go to Muse. Nothing on this board shows it, and the reply is in the app'); paint(); }
  else log('KEY: nothing to do here');
}
function phone(): void { go('BLE_CONNECTED', 'phone: found MuseGadget-Disp'); after(2000, () => { if (state === 'BLE_CONNECTED') go('PAIRING_CONFIRM_REQUIRED', 'phone: asks to pair'); }); }
function picture(source: CanvasImageSource, w: number, h: number): void {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const x = c.getContext('2d', { willReadFrequently: true })!, k = Math.max(SIZE / w, SIZE / h);
  x.fillStyle = '#fff'; x.fillRect(0, 0, SIZE, SIZE); x.imageSmoothingQuality = 'high'; x.drawImage(source, (SIZE - w * k) / 2, (SIZE - h * k) / 2, w * k, h * k);
  pictured = true; run(() => board.picture(x.getImageData(0, 0, SIZE, SIZE).data)); paint();
}
const sample = () => { const c = postcard(SIZE); picture(c, SIZE, SIZE); };

// ---- the page around it ----------------------------------------------------------------------------
function paint(): void {
  const waiting = !!playing || due > 0, hint = playing ? (speed > 1 ? 'Refreshing, hurried. The real panel takes 18 seconds' : 'Refreshing. The real panel takes this long too')
    : waiting ? 'Settling, in case more is coming'
    : pictured ? 'Kept without power until something else is drawn'
    : state === 'SETUP_IDLE' ? 'Press KEY to begin'
    : state === 'BLE_ADVERTISING' ? 'Open the Muse app, or let the phone find it'
    : state === 'PAIRING_CONFIRM_REQUIRED' ? (promptOn ? 'Now press KEY' : 'The prompt is not up yet')
    : state === 'WS_CONNECTED' ? (asked ? 'The reply appears in the app, not here' : 'Press KEY to talk, or send a picture')
    : 'Any card can be shown from Screens';
  $('hint').textContent = hint;
  $('phone').hidden = state !== 'BLE_ADVERTISING'; $<HTMLButtonElement>('phone').disabled = waiting;
  $('back').hidden = !pictured; $<HTMLButtonElement>('back').disabled = $<HTMLButtonElement>('sample').disabled = $<HTMLButtonElement>('choose').disabled = !!playing;
  $<HTMLSelectElement>('state').value = state;
  const n = pictured || playing ? 0 : cutOff(glass);
  $('cut').textContent = n ? `The round glass cuts ${n} pixels off this card's words.` : pictured ? 'A picture loses its corners.' : 'Nothing on this card is cut off.';
}
function tabs(): void {
  const all = [...document.querySelectorAll<HTMLButtonElement>('#tabs button')];
  const pick = (b: HTMLButtonElement) => { for (const t of all) { const on = t === b; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; $(t.dataset.tab!).hidden = !on; } };
  all.forEach((b, i) => { b.onclick = () => pick(b); b.onkeydown = (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const n = all[(i + d + all.length) % all.length]; pick(n); n.focus(); } }; });
}
function tilt(): void {
  const stage = $('stage'), dev = $('device'); let at: [number, number] | null = null;
  const set = (x: number, y: number) => { dev.style.transform = `rotateX(${y}deg) rotateY(${x}deg)`; dev.style.setProperty('--gx', `${50 - x * 1.6}%`); dev.style.setProperty('--gy', `${30 + y * 1.6}%`); };
  stage.onpointerdown = (e) => { if ((e.target as HTMLElement).closest('button')) return; at = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); dev.style.transition = 'none'; };
  stage.onpointermove = (e) => { if (at) set(Math.max(-28, Math.min(28, (e.clientX - at[0]) / 5)), Math.max(-28, Math.min(28, (at[1] - e.clientY) / 5))); };
  stage.onpointerup = stage.onpointercancel = () => { at = null; dev.style.transition = ''; set(0, 0); };
}

document.documentElement.classList.toggle('preview', preview);
if (!board.boot()) log('the board did not start', 'bad');
const still = params.get('still');
if (still && (STATES as readonly string[]).includes(still)) state = still as State;
board.state(state);
{ const o = board.run(); promptOn = o.promptOn; }                              // (switched on a while ago: its first card is up)
glass = board.glass();
if (still === 'picture') { pictured = true; const c = postcard(SIZE); board.picture(c.getContext('2d')!.getImageData(0, 0, SIZE, SIZE).data); glass = board.glass(); }
show((i) => glass[i]);
tabs(); tilt();
$('key').onclick = key; $('phone').onclick = phone; $('sample').onclick = sample;
$('back').onclick = () => { pictured = false; board.showStatus(); if (board.pending) soon(); paint(); };
$('choose').onclick = () => $('file').click();
$<HTMLInputElement>('file').onchange = async (e) => {
  const input = e.target as HTMLInputElement, f = input.files?.[0]; input.value = ''; if (!f) return;
  try { const b = await createImageBitmap(f); picture(b, b.width, b.height); b.close(); } catch { log(`could not read ${f.name} as a picture`, 'bad'); }
};
$('state').append(...STATES.map((s) => new Option(s.toLowerCase().replace(/_/g, ' '), s)));
$('state').onchange = () => { if (pictured) { pictured = false; board.showStatus(); } promptOn = false; go($<HTMLSelectElement>('state').value as State); };
const square = $<HTMLInputElement>('square'), corners = () => $('device').classList.toggle('square', square.checked);
square.checked = params.has('square'); square.onchange = corners; corners();
$<HTMLInputElement>('unplug').onchange = (e) => { const off = (e.target as HTMLInputElement).checked; board.unplug(off); log(off ? 'panel unplugged' : 'panel plugged in'); };
const fast = $('fast'), pace = () => fast.setAttribute('aria-pressed', String(speed > 1));
fast.onclick = () => { const p = playing ? (performance.now() - playing.from) / playing.ms : 0, was = speed; speed = speed > 1 ? 1 : 8; if (playing) { playing.ms *= was / speed; playing.from = performance.now() - p * playing.ms; } pace(); };
pace();
$('build').textContent = `SDK ${CORE.sdk.slice(0, 7)} + port`;
paint(); requestAnimationFrame(tick);
if (preview && !still) {
  const steps: (() => void)[] = [sample, () => { pictured = false; board.showStatus(); go('BLE_ADVERTISING'); }, () => { board.title('Muse'); go('WS_CONNECTED'); }];
  let k = 0; const next = () => { if (!playing && !due) steps[k++ % steps.length](); }; next(); setInterval(next, 4200);
}
(window as unknown as Record<string, unknown>).__epaper = { get state() { return state; }, get busy() { return !!playing || due > 0; }, get promptOn() { return promptOn; }, get cut() { return cutOff(glass); }, ready: true };
