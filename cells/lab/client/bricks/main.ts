/**
 * Bricks: a base, and bricks offered one at a time: the next one lies in its corner. Tap it for another; drag it out onto
 * the build and let go to press it on; or open the tray (`tray.ts`) and dig for the one you want. Bricks connect as the real
 * ones do (on studs, or under something) and stay: nothing falls, nothing clears, you build. The base grows as you need it.
 *
 * It begins at the menu (`menu.ts`): the builds you've kept (`shelf.ts`), over the one you're choosing, or a demo (`demo.ts`).
 * What's behind the menu is the build itself, so opening it is only the menu going away. The page's address says which
 * build you're at, so that going back goes to the menu, and loading the page again doesn't lose your place.
 *
 * The hands are a state or two: what's in hand (`carry`), and what's chosen (`selected`). A drag that isn't carrying
 * anything turns the view, wherever it starts. What's drawn is drawn when something changes, and not otherwise (`ask`).
 *
 * `?preview` builds a little town by itself, slowly (the lab's index); `?town`, the same, full size; `?town=built`, it's built,
 * and keeps still (its picture there).
 */
import { press } from '../blocks/bar';
import { Bag, EDGE, FIELD, PLATE, World, aim, baseFor, raycast, reachOf, town, turnOf, type Brick, type C3, type Rect, type Spec } from './build';
import { hexOf, isAny, nameOf, rgbOf } from './colours';
import { demo } from './demo';
import { Draw, type Loose, type Scene } from './draw';
import { Menu } from './menu';
import { Sheet } from './paints';
import { Shelf, type Saved } from './shelf';
import { Tray } from './tray';
import { clickSound, knock, noteOf, popSound, setSound, soundOn, thud, tick, tone, wake as soundWake } from './sound';
import { View } from './view';

const params = new URLSearchParams(location.search), preview = params.has('preview'), auto = preview || params.has('town'), built = params.get('town') === 'built';
const $ = (id: string) => document.getElementById(id)!;
const canvas = $('build') as HTMLCanvasElement, corner = $('next');
if (auto) document.body.classList.add('preview');
const wake = () => { if (!auto) soundWake(); };

const draw = new Draw(canvas, preview);
/** what of the page is the menu's, the tray's or the buttons', above and below; and how much is left free for them now: it
 * goes from the one to the other, so that the build moves out of their way */
const room = (): [number, number] => (auto ? [0, 0] : menu!.up ? menu!.room : [52, loose!.up ? $('tray').offsetHeight : innerHeight - $('hands').getBoundingClientRect().top]);
let spare: [number, number] = [0, 0];
const view = new View(() => ({ width: innerWidth, height: innerHeight, above: spare[0], below: spare[1] }));

// ─── the build ─────────────────────────────────────────────────────────────────────────────────
let world = new World();
/** the base under it: always what the bricks there are (and one on its way) need, no more */
let base: Rect = auto ? FIELD : baseFor([]);
/** what's been done, to undo: pressed on from the corner (it's offered again), changed (moved, turned, recoloured), or
 * removed */
type Act = { add: number; spec: Spec; loose?: boolean } | { change: number; from: Brick; to: Brick } | { remove: number; brick: Brick };
let history: Act[] = [];
/** how far a brick still has to come down (it presses on visibly) */
const lift = new Map<number, number>();

let bag = new Bag(Math.floor(Math.random() * 90000) + 1);
/** the colour you've asked for: the next one's made in it, and those after, till you let them come as they come */
let paint: number | null = null;
/** the brick on offer in its corner, and any put back by undo (offered again before the bag's) */
let offer: Spec = bag.next(), queue: Spec[] = [], turned = false;
const painted = (s: Spec, k: number | null): Spec => ({ ...s, own: s.own ?? s.colour, colour: k ?? s.own ?? s.colour });
const another = () => { const s = queue.shift() ?? bag.next(); return paint === null ? s : painted(s, paint); };
const offered = (): [number, number, number] => (turned ? [offer.d, offer.w, offer.h] : [offer.w, offer.d, offer.h]);

/** the placed brick that's chosen (-1: none) */
let selected = -1;
/** a brick in hand: out of the corner (`from` CORNER), or of the tray, or lifted off the build (then it's which). Whose finger it's in, where that is, and how far
 * it's been; where it would go (nowhere: let go, and it goes back) */
type Carry = { w: number; d: number; h: number; colour: number; from: number; was: Brick | null; anchor?: [number, number]; by: number; touch: boolean; x: number; y: number; x0: number; y0: number; far: number; moved: boolean; turned: boolean; to: C3 | null };
let carry: Carry | null = null;
const CORNER = -1, TRAY = -2;

/** where builds are kept; which of them this is (null: one that's only just begun, or the demo); and whether it has changed since its picture was made */
const shelf = new Shelf((() => { try { return localStorage; } catch { return null; } })());
let here: string | null = null, altered = false, warned = false;
function save() {
  if (auto || menu!.up || (carry && carry.from >= 0) || (!here && !world.count())) return; altered = true;
  const id = shelf.write(here, { bricks: world.list(), seed: bag.seed, drawn: bag.drawn, offer, queue, turned, paint });
  if (!id) { if (!warned) { warned = true; hint('this browser isn’t keeping builds: this one will be gone when you leave', 6000); } return; }
  if (!here) { here = id; window.history.replaceState(window.history.state, '', '#' + id); }
}
/** have this in hand: a build that was kept; or nothing, and a new bag */
function put(s: Saved | null) {
  world = new World(); history = []; lift.clear(); tried = null; selected = -1; document.body.classList.remove('has-sel'); altered = false; ground = null;
  for (const b of s?.bricks ?? []) if (world.fits(b.w, b.d, b.h, b.at)) world.add(b);
  bag = s ? new Bag(s.seed, s.drawn) : new Bag(Math.floor(Math.random() * 90000) + 1); paint = s?.paint ?? null; queue = s?.queue ?? []; offer = s?.offer ?? another(); turned = !!s?.turned; labels(); changed();
}
/** the bricks have changed: their light, and the base under them */
function changed() {
  draw.light(world); based(); rebuilt = regrown = true; $('undo').classList.toggle('none', !history.length); ask();
}
function based() {
  const c = carry, was = base; if (auto) base = FIELD; else base = baseFor(world.bricks, c && (c.to ? { ...c, at: c.to } : c.was));
  if (base.x0 === was.x0 && base.x1 === was.x1 && base.z0 === was.z0 && base.z1 === was.z1) return;
  view.all(base, world.top); regrown = true;
}

// ─── what a hand does ───────────────────────────────────────────────────────────────────────────
function select(id: number) {
  if (id !== selected && id >= 0) tick(1.5); if (id >= 0) loose?.away();
  selected = id; document.body.classList.toggle('has-sel', id >= 0); labels(); ask();
}
/** how far above a fingertip a brick's held, so that you can see it */
const ABOVE = 58;
const held = (c: Carry): [number, number] => [c.x, c.y - (c.touch ? ABOVE * Math.min(1, c.far / 70) : 0)];
function pickUp(e: PointerEvent, from: number, anchor?: [number, number], s?: Spec) {
  const b = from >= 0 ? world.remove(from) : null, [w, d, h] = b ? [b.w, b.d, b.h] : s ? [s.w, s.d, s.h] : offered();
  carry = { w, d, h, colour: (b ?? s ?? offer).colour, from, was: b, anchor, by: e.pointerId, touch: e.pointerType === 'touch', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: 0, moved: false, turned: false, to: b ? b.at : null };
  sheet.away(); loose?.away(); document.body.classList.add('carrying'); labels(); if (b) { tick(3); changed(); } ask();
}
/** the brick in hand goes with the finger: onto what's under it, or nowhere, over the sky or its own corner */
function follow(x = carry!.x, y = carry!.y) {
  const c = carry!; c.x = x; c.y = y; c.far = Math.max(c.far, Math.hypot(x - c.x0, y - c.y0)); if (c.far > 8) c.moved = true;
  if (c.from >= 0 && !c.moved && !c.turned) return;
  const r = corner.getBoundingClientRect(), { o, d } = view.ray(...held(c)), home = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  const at = home ? null : aim(world, o, d, [c.w, c.d, c.h], reachOf(baseFor(world.bricks)), c.anchor);
  if (String(at) !== String(c.to)) { c.to = at; if (at) tick(); based(); }
  ask();
}
function turnHeld() { const c = carry!; if (c.anchor) c.anchor = [c.anchor[1], c.anchor[0]]; [c.w, c.d] = [c.d, c.w]; c.turned = !c.turned; tick(2); follow(); }
/** let go: a brick from the corner is pressed on, one that was moved stays where it's put; over nowhere, it goes back */
function letGo(back = false) {
  const c = carry; if (!c) return; const at = back ? null : c.to, big = baseFor(world.bricks, c.was); carry = null; document.body.classList.remove('carrying');
  if (c.from === TRAY) {
    const s: Spec = { w: c.w, d: c.d, h: c.h, colour: c.colour };
    if (at) { const id = world.add({ ...s, at }); history.push({ add: id, spec: s, loose: true }); lift.set(id, 0.35); clickSound(at[1], c.colour); }
    // (nowhere: it drops back in the tray)
    else { loose!.add(s); loose!.open(); popSound(c.colour); }
  } else if (c.from === CORNER) {
    if (at) {
      const id = world.add({ w: c.w, d: c.d, h: c.h, colour: c.colour, at }); history.push({ add: id, spec: offer });
      offer = another(); turned = false; lift.set(id, 0.35); clickSound(at[1], c.colour);
    } else popSound(c.colour);
  } else {
    const was = c.was!, to: Brick = { ...was, w: c.w, d: c.d, at: at ?? was.at };
    if (at && (String(at) !== String(was.at) || c.w !== was.w)) { world.restore(c.from, to); history.push({ change: c.from, from: was, to }); lift.set(c.from, 0.25); clickSound(at[1], c.colour); }
    else { world.restore(c.from, was); if (c.moved) popSound(c.colour); }
  }
  changed(); if (at && (base.x0 < big.x0 || base.z0 < big.z0 || base.x1 > big.x1 || base.z1 > big.z1)) knock();
  labels(); save();
}
/** change a placed brick, if the change fits; remembered for undo */
function change(id: number, to: Brick): boolean {
  const from = world.bricks[id]; if (!from) return false; world.remove(id);
  if (!world.takes(to.w, to.d, to.h, to.at)) { world.restore(id, from); return false; }
  world.restore(id, to); history.push({ change: id, from, to }); changed(); save(); return true;
}
/** the one in hand turns, or the one chosen, or the next */
function turn() {
  if (carry) return turnHeld();
  if (selected < 0) { turned = !turned; tick(1.5); save(); ask(); return; }
  const to = turnOf(world, selected); if (to && change(selected, to)) { lift.set(selected, 0.15); clickSound(to.at[1], to.colour); } else { thud(); hint('no room to turn it there'); }
}
/** a colour for the one chosen; or for the next, and those after it (null: as they come) */
function colour(k: number | null) {
  if (carry) return;
  if (selected >= 0) { const b = world.bricks[selected]!; if (k !== null && k !== b.colour) { const a = history[history.length - 1], same = a && 'change' in a && a.change === selected && tried === a; if (same) { history.pop(); change(selected, { ...b, colour: k }); (history[history.length - 1] as { from: Brick }).from = a.from; } else change(selected, { ...b, colour: k }); tried = history[history.length - 1]; } }
  else { paint = k; offer = painted(offer, k); save(); }
  if (k !== null) tone(noteOf(k), 0, 0.9, 0.05); labels(); ask();
}
/** (trying one colour after another on a brick is one step to undo) */
let tried: Act | null = null;
function removeSelected() {
  if (carry) return; const b = world.remove(selected); if (!b) return;
  history.push({ remove: selected, brick: b }); popSound(b.colour); select(-1); changed(); save();
}
/** another brick, please: the offered one goes back in the bag */
function skip() { if (carry) return; offer = another(); turned = false; tick(1.5); labels(); save(); ask(); }
function undo() {
  if (carry) return; const a = history.pop(); if (!a) return;
  if ('add' in a) {
    // (pressed on from the corner: it's offered again; from the tray: it's in there again)
    world.remove(a.add); if (a.loose) loose?.add(a.spec); else { queue.unshift(offer); offer = a.spec; turned = false; } if (selected === a.add) select(-1); popSound(a.spec.colour);
  } else if ('change' in a) { world.remove(a.change); world.restore(a.change, a.from); popSound(a.from.colour); }
  else { world.restore(a.remove, a.brick); popSound(a.brick.colour); }
  tried = null; labels(); changed(); save();
}

// ─── hands on the glass ─────────────────────────────────────────────────────────────────────────
/** the placed brick under a place on the page, and which of its studs (by the cell it's seen through) */
function brickAt(px: number, py: number): { id: number; anchor: [number, number] } | null {
  const { o, d } = view.ray(px, py), hit = raycast(world, o, d, EDGE); if (!hit || hit.brick < 0) return null;
  const b = world.bricks[hit.brick]!, c = hit.cell.map((v, i) => v - hit.normal[i]); return { id: hit.brick, anchor: [c[0] - b.at[0], c[2] - b.at[2]] };
}
/** how long a finger rests on a brick before it lifts it, in ms; and how far it may stray meanwhile, in px (as in Village) */
const HOLD = 260, STRAY = 9;
type Ptr = { x: number; y: number; x0: number; y0: number; t0: number; moved: boolean; slide: boolean; mouse: boolean; on: { id: number; anchor: [number, number] } | null };
const pointers = new Map<number, Ptr>();
let told = false, dug = false;
let tapped = 0;
let two: { d: number; a: number; x: number; y: number } | null = null;
const spanOf = () => { const [a, b] = [...pointers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
/** is a brick in hand by another finger than this? Then this one helps: it turns the view, or (a tap) the brick */
const helps = (id: number) => !!carry && carry.by !== id;

canvas.addEventListener('pointerdown', (e) => {
  if (auto) return; wake(); hush(); sheet.away(); flight = null; canvas.setPointerCapture(e.pointerId);
  const p: Ptr = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: false, slide: e.button === 2 || e.button === 1 || e.shiftKey, mouse: e.pointerType === 'mouse', on: null }; pointers.set(e.pointerId, p);
  // (a second finger, and the first has only just lifted something: it's the view they want)
  if (carry && carry.from >= 0 && !carry.moved && helps(e.pointerId)) letGo(true);
  if (carry) return;
  if (pointers.size > 1) { two = pointers.size === 2 ? spanOf() : null; for (const q of pointers.values()) q.moved = true; view.settle(middle()); return; }
  // (behind the menu, a build's only to look at)
  if (p.slide) view.settle(middle()); else if (!menu!.up) p.on = brickAt(e.clientX, e.clientY);
  if (p.on) setTimeout(() => { if (pointers.get(e.pointerId) === p && pointers.size === 1 && !p.moved && !carry) pickUp(e, p.on!.id, p.on!.anchor); }, HOLD);
});
/** how far off what's in the middle of the picture is */
function middle(): number | null { const c = view.cam; return raycast(world, c.eye, c.fwd, reachOf(base))?.t ?? null; }
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  const far = Math.hypot(p.x - p.x0, p.y - p.y0);
  if (carry && carry.by === e.pointerId) {
    // (did it set off before it had rested, by its own clock? A page that's slow may have thought it was resting)
    const been = e.getCoalescedEvents?.() ?? [], off = !carry.moved && carry.from >= 0 && !p.mouse && (been.length ? been : [e]).some((q) => q.timeStamp - p.t0 < HOLD && Math.hypot(q.clientX - p.x0, q.clientY - p.y0) >= STRAY);
    if (!off) return follow(e.clientX, e.clientY); letGo(true);
  }
  if (two && pointers.size === 2 && !carry) {
    const now = spanOf(), da = Math.atan2(Math.sin(now.a - two.a), Math.cos(now.a - two.a));
    view.slide(now.x - two.x, now.y - two.y); view.closer(now.d / Math.max(two.d, 1), now.x, now.y); view.yaw -= da; two = now; ask(); return;
  }
  if (!p.moved && far < (p.mouse ? 5 : STRAY)) return;
  // (a mouse has a button to turn with, so what's chosen goes with it at once)
  if (!p.moved && p.mouse && p.on && p.on.id === selected && !carry) { p.moved = true; pickUp(e, selected, p.on.anchor); return follow(e.clientX, e.clientY); }
  if (!p.moved && p.on && !p.mouse && !told) { told = true; hint('rest a finger on a brick to lift it'); }
  p.moved = true; if (p.slide) view.slide(dx, dy); else view.turn(dx, dy); if (carry) follow(); ask();
});
const up = (e: PointerEvent) => {
  const p = pointers.get(e.pointerId); pointers.delete(e.pointerId); if (!p) return;
  if (two) { two = null; view.settle(middle()); for (const q of pointers.values()) { q.moved = true; q.on = null; } }
  if (carry) {
    if (helps(e.pointerId)) { if (!p.moved && e.type === 'pointerup') turnHeld(); return; }
    const c = carry, id = c.from, still = !c.moved && !c.turned; letGo(e.type !== 'pointerup'); if (still) select(id); return;
  }
  if (p.slide) view.settle(middle());
  if (p.moved || e.type !== 'pointerup' || p.slide || menu!.up) return;
  // a tap: on a brick, choose it (or let it be); on nothing, let be what was chosen (and twice: see all of it)
  if (!p.on) { if (e.timeStamp - tapped < 350) { tapped = 0; all(); } else tapped = e.timeStamp; }
  select(p.on && p.on.id !== selected ? p.on.id : -1);
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); flight = null; view.settle(middle()); view.closer(Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); ask(); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// the offered brick, in its corner: tap for another, drag it out onto the build to use it
let out: { id: number; x0: number; y0: number; moved: boolean } | null = null;
corner.addEventListener('pointerdown', (e) => { wake(); if (carry || out) return; hush(); corner.setPointerCapture(e.pointerId); out = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false }; });
corner.addEventListener('pointermove', (e) => {
  if (!out || out.id !== e.pointerId) return; if (Math.hypot(e.clientX - out.x0, e.clientY - out.y0) > 6) out.moved = true; if (!out.moved) return;
  if (!carry) { select(-1); pickUp(e, CORNER); } follow(e.clientX, e.clientY);
});
const dropped = (e: PointerEvent) => { if (!out || out.id !== e.pointerId) return; const { moved } = out; out = null; if (moved) letGo(e.type !== 'pointerup'); else if (e.type === 'pointerup') { sheet.show(); skip(); } };
corner.addEventListener('pointerup', dropped); corner.addEventListener('pointercancel', dropped);
corner.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); skip(); } });

addEventListener('keydown', (e) => {
  if (auto || (e.target as HTMLElement).tagName === 'INPUT') return; if (menu!.up) { if (e.key === 'Escape' && menu!.chosen) menu!.pick(null); return; } const k = e.key.toLowerCase();
  if (k === 'z') undo(); else if (e.metaKey || e.ctrlKey || e.altKey) return;
  else if (k === 'r') turn(); else if (k === 'n') skip(); else if (k === 'f') all(); else if (k === 't') { if (!carry) { if (loose?.up) loose.away(); else loose?.open(); } }
  else if (k === 'c') { if (!carry) { if (sheet.up) sheet.away(); else sheet.open(); } }
  else if (k === 'delete' || k === 'backspace') removeSelected();
  else if (k === 'escape') { if (carry) { out = null; letGo(true); } else if (sheet.up) sheet.away(); else if (loose?.up) loose.away(); else select(-1); }
});

// ─── the page ───────────────────────────────────────────────────────────────────────────────────
/** the tray of loose bricks: what's pulled out of it is in hand, as one from the corner is */
const loose = auto ? null : new Tray($('tray'), $('dig'), $('hands'), {
  out(e, s, [right, near]) {
    // (it lies the way it lay in the tray, as near as it can: its long way along, or away from you)
    const c = view.cam, l = Math.hypot(c.fwd[0], c.fwd[2]), x = c.right[0] * right - (c.fwd[0] / l) * near, z = c.right[2] * right - (c.fwd[2] / l) * near, long = Math.max(s.w, s.d), short = Math.min(s.w, s.d), across = Math.abs(x) > Math.abs(z);
    wake(); select(-1); pickUp(e, TRAY, undefined, { ...s, w: across ? long : short, d: across ? short : long }); carry!.far = 99; follow(e.clientX, e.clientY);
  },
  move(x, y) { if (carry?.from === TRAY) follow(x, y); }, drop(ok) { if (carry?.from === TRAY) letGo(!ok); },
  opened() { wake(); sheet.away(); if (!dug) { dug = true; hint('drag through them to dig · tap one to bring it to the top · pull one up and out to build with it', 5200); } else hush(); ask(); },
  closed() { ask(); },
});
const sheet = new Sheet($('colour'), {
  now: () => ({ colour: selected >= 0 ? world.bricks[selected]?.colour ?? null : paint, free: selected < 0, mixed: [...new Set(world.bricks.flatMap((b) => (b && isAny(b.colour) ? [b.colour] : [])))].slice(-8) }),
  choose: colour, opened: () => { loose?.away(); clearOf(); },
});
function labels() {
  const k = selected >= 0 ? world.bricks[selected]?.colour ?? 0 : offer.colour;
  $('dot').style.background = hexOf(k); $('colour').title = `${nameOf(k)}: change it`;
  $('word').textContent = carry?.from === CORNER ? 'put it back' : 'next'; corner.setAttribute('aria-label', `the next brick: ${offer.w} by ${offer.d} ${offer.h === 1 ? 'plate' : 'brick'}, ${nameOf(offer.colour)}. Tap for another`); sheet.show();
}
let hushing = 0;
/** say something for a moment (`ms` 0: till a finger comes down) */
function hint(text: string, ms = 2600) { const h = $('hint'); h.textContent = text; h.classList.add('on'); clearTimeout(hushing); if (ms) hushing = window.setTimeout(hush, ms); }
function hush() { $('hint').classList.remove('on'); }
function all() { view.all(base, world.top); view.fit(); ask(); }
press($('turn'), () => { wake(); turn(); }); press($('undo'), () => { wake(); undo(); }); press($('remove'), () => { wake(); removeSelected(); });

// ─── the menu, and going to and from it ─────────────────────────────────────────────────────────
/** the demo's bricks, once it's been worked out; and what it stands on */
let shown: Brick[] | null = null, ground: C3 | null = null;
const lighthouse = () => (shown ??= auto ? [] : demo().bricks);
const menu = auto ? null : new Menu($('menu'), {
  list: () => shelf.list(), face: (id) => shelf.face(id), rename: (id, name) => shelf.rename(id, name), drop: (id) => shelf.drop(id), get about() { return `a lighthouse, in ${lighthouse().length.toLocaleString('en-GB')} bricks`; },
  choose(id) {
    // (it fades to the next, so that one doesn't jump into the other)
    wake(); tick(1.5); canvas.style.opacity = '0'; swap = () => { swap = null; behind(id); canvas.style.opacity = ''; }; const mine = swap; setTimeout(() => { if (swap === mine) mine(); }, 170);
  },
  open() { wake(); swap?.(); if (here) { window.history.pushState({ menu: true }, '', '#' + here); build(); } },
  fresh() { wake(); swap?.(); window.history.pushState({ menu: true }, '', '#new'); begin(); },
});
let swap: (() => void) | null = null;
/** put a build behind the menu (null: the demo), and come round to it */
function behind(id: string | null) {
  const s = id ? shelf.read(id) : null; here = s ? id : null;
  if (s) put(s); else { put({ bricks: lighthouse(), seed: 9, drawn: 0, offer: bag.next(), queue: [], turned: false }); ground = rgbOf(13); regrown = true; }
  spare = room(); view.all(base, world.top); view.yaw = -2.25; view.pitch = s ? 0.62 : 0.5; fly(1.5, -0.55);
}
/** the menu goes, and there you are */
function build() { menu!.away(); labels(); fly(); }
function begin() { here = null; put(null); if (!shelf.list().length) hint('drag the next brick out of its corner · tap it for another · rest a finger on a brick to move it', 0); build(); }
/** to the menu, with what you were at behind it */
function leave() {
  if (carry) letGo(true); sheet.away(); loose!.away(); hush(); select(-1); portrait(); if (here && !world.count()) { shelf.drop(here); here = null; }
  menu!.show(here); if (here) fly(); else behind(null);
}
/** be where the page's address says */
function arrive() {
  const id = location.hash.slice(1), s = id && id !== 'new' ? shelf.read(id) : null; swap?.(); if (!menu!.up && id === (here ?? 'new')) return;
  if (s) { if (here !== id) { here = id; put(s); } build(); } else if (id === 'new') begin(); else if (!menu!.up) leave();
}
addEventListener('popstate', arrive);
press($('builds'), () => { if (carry) return; wake(); if ((window.history.state as { menu?: boolean } | null)?.menu) window.history.back(); else { window.history.replaceState(null, '', location.pathname + location.search); leave(); } });

/** a little picture of this build, all of it, from the side you're looking from: for its place in the menu */
const FACE = { w: 232, h: 168 };
function portrait() {
  if (!here || !altered || !world.count()) return; altered = false; lift.clear(); rebuilt = true; draw.size(); ready();
  const tall = Math.min(innerHeight, (innerWidth * FACE.h) / FACE.w), wide = (tall * FACE.w) / FACE.h, m = (innerHeight - tall) / 2, k = canvas.width / innerWidth, all = world.list(), shot = new View(() => ({ width: innerWidth, height: innerHeight, above: m, below: m }));
  const x = all.flatMap((b) => [b.at[0], b.at[0] + b.w]), z = all.flatMap((b) => [b.at[2], b.at[2] + b.d]); shot.all({ x0: Math.min(...x) - 1, z0: Math.min(...z) - 1, x1: Math.max(...x) + 1, z1: Math.max(...z) + 1 }, world.top); shot.yaw = view.yaw; shot.pitch = 0.6; shot.fit(tops());
  draw.moving({ cam: shot.cam, stud: shot.stud * k, hand: null, chosen: null, next: null }); const to = document.createElement('canvas'); to.width = FACE.w; to.height = FACE.h;
  to.getContext('2d')!.drawImage(canvas, ((innerWidth - wide) / 2) * k, m * k, wide * k, tall * k, 0, 0, FACE.w, FACE.h); shelf.keepFace(here, to.toDataURL('image/jpeg', 0.84)); draw.moving(scene()); ask();
}
// (the page may never be seen again once it's hidden)
if (!auto) document.addEventListener('visibilitychange', () => { if (document.hidden && !menu!.up && !carry) portrait(); });
const sounding = () => { $('sound').textContent = soundOn() ? 'sound · on' : 'sound · off'; }; sounding();
press($('sound'), () => { wake(); setSound(!soundOn()); sounding(); });

// ─── drawing, when there's something to draw ────────────────────────────────────────────────────
let asked = 0, fresh = true, seen = '', rebuilt = true, regrown = true, last = 0, slow = 0, quick = 0, busy = false, frames = 0;
/** how far the picture has still to slide, in px: so that what's being coloured isn't under the colours */
let glide = 0;
/** the eye's on its way somewhere: from where, to where, how long that takes, and how far along it is */
let flight: { from: View['held']; to: View['held']; s: number; t: number } | null = null;
/** the top corners of every brick: what there is to fit in the picture */
const tops = (): C3[] => world.list().flatMap((b) => [0, b.w].flatMap((x) => [0, b.d].map((z): C3 => [b.at[0] + x, (b.at[1] + b.h) * PLATE, b.at[2] + z])));
/** go to where all of it shows, as the page is to be (starting so far round from there) */
function fly(s = 0.6, round = 0) {
  const was = spare; spare = room(); const from = view.held; view.all(base, world.top); view.fit(menu!.up ? tops() : undefined); const to = view.held; spare = was; if (round) Object.assign(from, to, { yaw: to.yaw + round }); view.hold(from.yaw, from.pitch, from.dist, from.look); flight = { from, to, s, t: 0 }; ask();
}
function clearOf() {
  const b = world.bricks[selected]; if (!b || !sheet.up) return;
  const low = Math.max(...[0, b.w].flatMap((x) => [0, b.d].map((z) => view.at([b.at[0] + x, b.at[1] * PLATE, b.at[2] + z])[1]))), over = low - $('paints').getBoundingClientRect().top + 24;
  if (over > 0) { view.settle(middle()); glide = -over; ask(); }
}
/** something's changed: draw it */
function ask() { fresh = true; if (!asked) asked = requestAnimationFrame(frame); }

// (the quiet builder: a preview, or a town to watch)
let townSeed = Number(params.get('seed')) || 21, builder = town(townSeed), since = 0, rest = 0;
function quietly(dt: number) {
  view.yaw += dt * 0.1; since += dt; fresh = true;
  if (rest > 0) { rest -= dt; if (rest <= 0) { world = new World(); lift.clear(); builder = town(++townSeed); changed(); } return; }
  while (since > 0.12) {
    since -= 0.12; const n = builder.next(); if (n.done) { rest = 5; break; }
    const b = n.value; if (world.takes(b.w, b.d, b.h, b.at)) { lift.set(world.add(b), 0.5); changed(); break; }
  }
}
function scene(): Scene {
  const cam = view.cam, c = carry; let hand: Loose | null = null;
  if (c) {
    // (where it'd go; or, over nowhere, as it's held, fainter)
    if (c.to) hand = { at: [c.to[0], c.to[1] * PLATE, c.to[2]], w: c.w, d: c.d, h: c.h, colour: c.colour, alpha: 0.78 };
    else { const { o, d } = view.ray(...held(c)), t = view.dist * 0.8; hand = { at: [o[0] + d[0] * t - c.w / 2, o[1] + d[1] * t - (c.h * PLATE) / 2, o[2] + d[2] * t - c.d / 2], w: c.w, d: c.d, h: c.h, colour: c.colour, alpha: 0.5 }; }
  }
  const [w, d, h] = offered(), gone = c?.from === CORNER;
  return { cam, stud: view.stud * (canvas.width / innerWidth), hand, chosen: c ? null : world.bricks[selected] ?? null, next: auto || menu!.up ? null : { box: corner.getBoundingClientRect(), on: gone, yaw: view.yaw, pitch: Math.max(0.45, Math.min(1, view.pitch)), brick: { at: [-w / 2, (-h * PLATE) / 2, -d / 2], w, d, h, colour: offer.colour, alpha: gone ? 0 : 1 } } };
}
/** what's changed of the bricks and the base, sent to be drawn */
function ready() {
  if (regrown) { draw.ground(world, base, auto ? [0.25, 0.52, 0.27] : ground ?? bag.base); regrown = false; fresh = true; }
  if (rebuilt) { draw.build(world, lift); rebuilt = false; fresh = true; }
}
function frame(now: number) {
  asked = 0; frames++; const gap = now - last, dt = Math.min(0.05, gap / 1000); last = now; if (draw.size()) fresh = true;
  if (auto && !built) quietly(dt);
  for (const [id, l] of lift) { const n = Math.max(0, l - Math.max(l * dt * 7, dt * 0.3)); if (n <= 0) lift.delete(id); else lift.set(id, n); rebuilt = true; }
  ready();
  if (glide) { const g = Math.abs(glide) < 1 ? glide : glide * Math.min(1, dt * 12); view.slide(0, g); glide -= g; fresh = true; }
  const want = room(), off = Math.max(Math.abs(want[0] - spare[0]), Math.abs(want[1] - spare[1])); if (off) { const k = off < 1 ? 1 : Math.min(1, dt * 11); spare = [spare[0] + (want[0] - spare[0]) * k, spare[1] + (want[1] - spare[1]) * k]; if (carry) follow(); }
  if (flight) { const f = flight; f.t = Math.min(1, f.t + Math.min(0.3, gap / 1000) / f.s); const k = 1 - (1 - f.t) ** 3, on = (a: number, b: number) => a + (b - a) * k; view.hold(on(f.from.yaw, f.to.yaw), on(f.from.pitch, f.to.pitch), on(f.from.dist, f.to.dist), f.from.look.map((v, i) => on(v, f.to.look[i])) as C3); if (f.t >= 1) flight = null; }
  // (the view's changed, whoever changed it: what's been gathered is of the old one)
  const from = view.cam.vp.join(); if (from !== seen) { seen = from; fresh = true; }
  if (fresh) {
    // (is it keeping up? If not, smaller pictures while it moves; if it is, easily, a little larger again)
    if (busy && gap < 400) { slow = slow * 0.85 + gap * 0.15; if (slow > 27 && draw.less < 3) { draw.less++; slow = 18; quick = 0; } else if (slow < 17.5 && draw.less && ++quick > 240) { draw.less--; quick = 0; } } else slow = 16;
    fresh = false; busy = true; draw.moving(scene());
  } else { busy = false; if (draw.pic.gathered < draw.pic.passes) draw.still(scene()); }
  if ((auto && !built) || lift.size || glide || flight || off > 1 || draw.pic.gathered < draw.pic.passes) { if (!asked) asked = requestAnimationFrame(frame); }
}
function fitted() { view.all(base, world.top); if (menu?.up && !flight) { spare = room(); view.fit(tops()); } ask(); }
addEventListener('resize', () => { fitted(); loose?.resize(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }); canvas.addEventListener('webglcontextrestored', () => location.reload());

draw.size();
if (auto) { if (built) for (const b of builder) if (world.takes(b.w, b.d, b.h, b.at)) world.add(b); changed(); all(); labels(); if (built) view.dist *= 0.66; else if (preview) view.dist *= 0.92; }
else {
  // (one that was kept before there were pictures has none yet)
  for (const b of shelf.list()) if (!shelf.face(b.id)) { const s = shelf.read(b.id); if (s) { put(s); here = b.id; altered = true; view.pitch = 0.6; portrait(); } } here = null;
  menu!.up = true; arrive(); if (menu!.up) { menu!.show(null); behind(null); } else { spare = room(); flight = null; all(); }
  requestAnimationFrame(() => document.body.classList.add('begun'));
}
Object.defineProperty(window, '__bricks', { value: {
  get bricks() { return world.count(); }, get height() { return world.height(); }, get list() { return world.list(); }, get base() { return base; }, get offer() { return { ...offer, turned }; }, get paint() { return paint; }, get selected() { return selected; }, get sel() { return world.bricks[selected] ?? null; },
  get here() { return here; }, get menu() { return { up: menu!.up, chosen: menu!.chosen, list: shelf.list() }; }, /** to the last one there was, or a new one */ enter() { const [b] = shelf.list(); if (b) { menu!.pick(b.id); menu!.pick(b.id); } else $('fresh').click(); flight = null; spare = room(); all(); },
  get carrying() { return carry ? { from: carry.from, w: carry.w, d: carry.d, to: carry.to, moved: carry.moved } : null; }, get ghost() { return carry?.to ?? null; }, get undo() { return history.length; }, get frames() { return frames; }, get still() { return !asked && !fresh; }, get gathered() { return draw.pic.gathered; }, get less() { return draw.less; }, get triangles() { return draw.triangles; }, get tray() { return loose?.state; }, under: (x: number, y: number) => loose?.under(x, y) ?? -1, trayPixels: () => loose?.pixels(),
  get eye() { return { yaw: view.yaw, pitch: view.pitch, dist: view.dist, look: [...view.look] }; }, view(yaw: number, pitch: number, dist: number, look?: C3) { view.hold(yaw, pitch, dist, look); ask(); }, at: (p: C3) => view.at(p), aim: (x: number, y: number, w: number, d: number, h: number) => { const { o, d: q } = view.ray(x, y); return aim(world, o, q, [w, d, h], reachOf(base)); }, on: (x: number, y: number) => brickAt(x, y)?.id ?? -1, pixels: () => draw.pic.pixels(), size: () => [draw.pic.w, draw.pic.h],
} });
