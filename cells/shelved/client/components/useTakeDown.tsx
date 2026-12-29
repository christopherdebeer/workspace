/**
 * Taking a book off the shelf. Pulled sideways it comes out and turns to show
 * its cover; let go early and it slides home, let go past the mark and it
 * opens, exactly as a tap would. The one book then travels to its place on the
 * open sheet (whatever is marked `data-held`), and back to its gap on closing.
 *
 * Everything chases a target a little each frame, so any of these can be
 * interrupted by another without a jump.
 */
import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { Pose } from '../../shared/types';
import { depthOf, sizeOf, type ShelvedBook } from '../lib/spines';
import { TILT } from './Spine';
import { hold, Volume, type Held } from './Volume';

const Air = styled.div`position: fixed; inset: 0; z-index: 41; overflow: hidden; pointer-events: none; & > * { position: absolute; left: 0; top: 0; }`;
const Fall = styled.span`display: block; border-radius: 6px; background: rgba(48,32,18,.6); filter: blur(15px);`;
const Tell = styled.span`padding: 8px 14px; border-radius: 18px; background: ${theme.ink}; color: #fff8e9; font-size: 14px; font-weight: 650; white-space: nowrap; opacity: 0; transition: opacity .14s;`;

/** Pixels of pull after which letting go opens the book. */
export const FAR_ENOUGH = 104;
const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (p: number): number => p * p * (3 - 2 * p);

type Mode = 'pulled' | 'opening' | 'open' | 'home';
type Taken = { id: string; mode: Mode; now: Held; from: { x: number; y: number }; to: { x: number; y: number }; lift: number; since: number; slot?: HTMLElement; frame: number; last: number };

export function useTakeDown({ byId, poseOf, unit, onOpen }: { byId: Map<string, ShelvedBook>; poseOf: (id: string) => Pose; unit: number; onOpen: (id: string) => void }) {
  const [out, setOut] = React.useState<string>();
  const taken = React.useRef<Taken>();
  const solid = React.useRef<HTMLSpanElement>(null); const fall = React.useRef<HTMLSpanElement>(null); const tell = React.useRef<HTMLSpanElement>(null);
  const latest = React.useRef({ byId, poseOf, unit, onOpen }); latest.current = { byId, poseOf, unit, onOpen };

  const holder = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-book="${CSS.escape(id)}"]`);
  const atRest = (id: string): Held | undefined => {
    if (!latest.current.byId.has(id)) return undefined; // removed while it was down
    const r = holder(id)?.getBoundingClientRect(); const pose = latest.current.poseOf(id);
    return r && { x: r.left + r.width / 2, y: r.top + r.height / 2, s: 1, rx: -TILT, ry: pose === 'face' ? -90 : 0, rz: pose === 'flat' ? -90 : 0 };
  };
  const finish = (): void => {
    const book = taken.current; if (!book) return;
    cancelAnimationFrame(book.frame); taken.current = undefined;
    if (book.slot) book.slot.style.opacity = '';
    setOut(undefined);
  };
  const pulled = (book: Taken): number => Math.min(1, Math.hypot(book.to.x - book.from.x, book.to.y - book.from.y) / FAR_ENOUGH);

  const step = (time: number): void => {
    const book = taken.current; if (!book) return;
    const gone = Math.min(0.05, (time - book.last) / 1000); book.last = time;
    const rest = atRest(book.id);
    // While its sheet is open the book is there, not here. When the sheet shuts, bring it home.
    if (book.mode === 'open') {
      const slot = document.querySelector<HTMLElement>('[data-held]');
      if (slot) { const r = slot.getBoundingClientRect(); book.now = { ...book.now, x: r.left + r.width / 2, y: Math.min(innerHeight, r.top + r.height / 2) }; }
      else if (!document.querySelector('[role="dialog"]')) { if (calm()) { finish(); return; } book.mode = 'home'; book.since = time; }
      if (book.mode === 'open') { book.frame = requestAnimationFrame(step); return; }
    }
    if (!latest.current.byId.has(book.id) || (!rest && book.mode !== 'opening')) { finish(); return; }
    let aim: Held; let pace = 13;
    if (book.mode === 'home') aim = rest!;
    else if (book.mode === 'pulled') {
      const p = pulled(book); const turn = ease(Math.max(0, Math.min(1, (p - 0.06) / 0.86)));
      const half = 86 * latest.current.unit;
      aim = { x: Math.max(half, Math.min(innerWidth - half, rest!.x + book.to.x - book.from.x)) * turn + (rest!.x + book.to.x - book.from.x) * (1 - turn), y: Math.max(130, rest!.y + (book.to.y - book.from.y) * 0.8 - book.lift * p), s: 1 + 0.16 * ease(p), rx: rest!.rx - 2 * p, ry: rest!.ry + (-90 - rest!.ry) * turn * 0.98, rz: rest!.rz * (1 - turn) };
      pace = 26;
    } else {
      book.slot = document.querySelector<HTMLElement>('[data-held]') ?? undefined;
      if (book.slot) {
        book.slot.style.opacity = '0'; const r = book.slot.getBoundingClientRect();
        aim = { x: r.left + r.width / 2, y: r.top + r.height / 2, s: r.height / (sizeOf(latest.current.byId.get(book.id)!).h * latest.current.unit), rx: -5, ry: Number(book.slot.dataset.held), rz: 0 };
      } else if (time - book.since > 4000) { book.mode = 'home'; aim = rest ?? book.now; } // nothing opened
      else aim = { x: innerWidth / 2, y: innerHeight * 0.36, s: 1.2, rx: -5, ry: -84, rz: 0 };
    }
    const near = 1 - Math.exp(-gone * pace); const now = { ...book.now };
    for (const key of Object.keys(now) as Array<keyof Held>) now[key] += (aim[key] - now[key]) * near;
    book.now = now;
    const left = Math.hypot(aim.x - now.x, aim.y - now.y) + Math.abs(aim.ry - now.ry) + Math.abs(aim.rz - now.rz) + Math.abs(aim.s - now.s) * 60;
    if (book.mode === 'home' && left < 1.2) { finish(); return; }
    if (book.mode === 'opening' && book.slot && left < 1.2) { book.slot.style.opacity = ''; book.slot = undefined; book.mode = 'open'; }
    if (solid.current && fall.current) {
      hold(solid.current, now);
      const up = Math.min(1, Math.abs(now.ry - (rest?.ry ?? 0)) / 90 + (now.s - 1) * 3); const w = Number(solid.current.dataset.w); const d = Number(solid.current.dataset.d); const h = Number(solid.current.dataset.h);
      const wide = w + (d - w) * Math.abs(Math.sin(now.ry * Math.PI / 180));
      fall.current.style.transform = `translate(${now.x - d / 2 + 10 + 12 * up}px, ${now.y - h / 2 + 10 + 20 * up}px) rotate(${now.rz}deg) scale(${wide / d * now.s}, ${now.s})`;
      fall.current.style.opacity = String(0.62 * Math.max(0, up)); solid.current.parentElement!.style.visibility = book.mode === 'open' ? 'hidden' : 'visible';
      if (tell.current) { tell.current.style.opacity = book.mode === 'pulled' && pulled(book) >= 1 ? '1' : '0'; tell.current.style.transform = `translate(${now.x}px, ${now.y + h * now.s / 2 + 14}px) translateX(-50%)`; }
    }
    book.frame = requestAnimationFrame(step);
  };
  const begin = (id: string, mode: Mode, x = 0, y = 0, lift = 0): void => {
    finish();
    const now = atRest(id); if (!now) return;
    const at = performance.now();
    taken.current = { id, mode, now, from: { x, y }, to: { x, y }, lift, since: at, frame: 0, last: at };
    setOut(id);
  };
  React.useLayoutEffect(() => { const book = taken.current; if (!out || !book) return; cancelAnimationFrame(book.frame); if (solid.current) hold(solid.current, book.now); book.frame = requestAnimationFrame(step); }, [out]);
  React.useEffect(() => finish, []);

  const book = out ? byId.get(out) : undefined;
  const size = book ? sizeOf(book) : { w: 0, h: 0 };
  return {
    /** The book that is off the shelf, whose gap to leave. */
    out,
    /** Start pulling. A finger covers what it touches, so the book rides above it. */
    pull: (id: string, x: number, y: number, finger: boolean): void => begin(id, 'pulled', x, y, finger ? 46 : 0),
    drag: (x: number, y: number): void => {
      const held = taken.current; if (held?.mode !== 'pulled') return;
      const before = pulled(held) >= 1; held.to = { x, y };
      if (!before && pulled(held) >= 1) navigator.vibrate?.(10);
    },
    /** Let go: it opens if it had come far enough, and goes home if not. */
    letGo: (keep = true): void => {
      const held = taken.current; if (held?.mode !== 'pulled') return;
      held.since = performance.now();
      if (keep && pulled(held) >= 1) { held.mode = 'opening'; latest.current.onOpen(held.id); } else held.mode = 'home';
    },
    open: (id: string): void => { if (!calm()) begin(id, 'opening'); latest.current.onOpen(id); },
    inTheAir: book ? (
      <Air aria-hidden="true"><Fall ref={fall} style={{ width: depthOf(book) * unit, height: size.h * unit, opacity: 0 }} /><Volume ref={solid} book={book} unit={unit} /><Tell ref={tell}>Let go to open</Tell></Air>
    ) : null,
  };
}
export type TakeDown = ReturnType<typeof useTakeDown>;

/** For shelves where books can be pulled out but not moved about. */
export function usePulling(take: TakeDown) {
  const held = React.useRef<{ id: string; x: number; y: number; on: boolean }>(); const ended = React.useRef(0);
  const stop = (keep: boolean) => (): void => { if (held.current?.on) { ended.current = Date.now(); take.letGo(keep); } held.current = undefined; };
  return (id: string) => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => { if (!event.button) held.current = { id, x: event.clientX, y: event.clientY, on: false }; },
    onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
      const now = held.current; if (!now) return;
      if (now.on) { take.drag(event.clientX, event.clientY); return; }
      const across = Math.abs(event.clientX - now.x);
      if (across > 7 && across > Math.abs(event.clientY - now.y)) { now.on = true; event.currentTarget.setPointerCapture(event.pointerId); take.pull(id, now.x, now.y, event.pointerType !== 'mouse'); take.drag(event.clientX, event.clientY); }
    },
    onPointerUp: stop(true), onPointerCancel: stop(false),
    onClick: () => { if (Date.now() - ended.current > 350) take.open(id); },
    onDragStart: (event: React.DragEvent) => event.preventDefault(),
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  });
}
