/** A whole book, all six sides of it, to take in the hand and turn. */
import * as React from 'react';
import styled from '../../shared/styled';
import { depthOf, isHardback, sizeOf, useSpineColours, type ShelvedBook } from '../lib/spines';
import { BackFace, CoverFace, SpineFace } from './Spine';

const Solid = styled.span`position: relative; display: block; transform-style: preserve-3d; will-change: transform;`;
const Side = styled.span`position: absolute; left: 50%; top: 50%; display: block; backface-visibility: hidden; -webkit-backface-visibility: hidden;`;
const Shade = styled.span`position: absolute; inset: 0; border-radius: 2px; background: #1b110a; opacity: 0; pointer-events: none;`;
const Sheen = styled.span`position: absolute; inset: 0; border-radius: 2px; background: linear-gradient(105deg, transparent 38%, rgba(255,255,255,.34) 50%, transparent 62%) no-repeat; background-size: 260% 100%; pointer-events: none;`;
const paper = 'linear-gradient(90deg, rgba(74,50,28,.32), transparent 12%, transparent 88%, rgba(74,50,28,.3))';

export interface Held { x: number; y: number; s: number; rx: number; ry: number; rz: number }

/** Where the middle of the book is, and which way it is turned. `ry` 0 is spine towards you, -90 the front cover. */
export function hold(solid: HTMLElement, { x, y, s, rx, ry, rz }: Held): void {
  const { w, h, d } = { w: Number(solid.dataset.w), h: Number(solid.dataset.h), d: Number(solid.dataset.d) };
  const across = Math.abs(Math.sin(ry * Math.PI / 180));
  // The nearest face stays level with the page, so its lettering stays sharp.
  const near = across * w / 2 + (1 - across) * d / 2;
  solid.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) perspective(1300px) scale(${s}) rotateX(${rx}deg) translateZ(${-near}px) rotateZ(${rz}deg) rotateY(${ry}deg)`;
  // Each side darkens as it turns from the light, and a sheen crosses the cover.
  const facing = (turn: number): string => String(Math.min(0.62, 0.62 * (1 - Math.max(0, Math.cos((ry + turn) * Math.PI / 180))) ** 1.4));
  solid.style.setProperty('--spine', facing(0)); solid.style.setProperty('--cover', facing(90)); solid.style.setProperty('--back', facing(-90)); solid.style.setProperty('--fore', facing(180));
  solid.style.setProperty('--sheen', `${((ry % 180 + 180) % 180) * 1.5 - 60}%`);
}

export const Volume = React.forwardRef<HTMLSpanElement, { book: ShelvedBook; unit: number }>(function Volume({ book, unit }, ref) {
  const size = sizeOf(book); const [w, h, d] = [size.w * unit, size.h * unit, depthOf(book) * unit];
  const colours = useSpineColours(book, book.coverUrl); const inset = isHardback(book) ? 3 : 1;
  const side = (width: number, height: number, transform: string): React.CSSProperties => ({ width, height, margin: `${-height / 2}px 0 0 ${-width / 2}px`, transform });
  const lines = (way: string): string => `repeating-linear-gradient(${way}, #f5ecd6 0 1px, #d9caa8 1px 1.8px)`;
  return (
    <Solid ref={ref} data-w={w} data-h={h} data-d={d} style={{ width: w, height: h }}>
      <Side style={side(w, h, `translateZ(${d / 2}px)`)}><SpineFace book={book} unit={unit} /><Shade style={{ opacity: 'var(--spine)' }} /></Side>
      <Side style={side(d, h, `rotateY(90deg) translateZ(${w / 2}px)`)}><CoverFace book={book} unit={unit} /><Sheen style={{ backgroundPosition: 'var(--sheen) 0' }} /><Shade style={{ opacity: 'var(--cover)' }} /></Side>
      <Side style={side(d, h, `rotateY(-90deg) translateZ(${w / 2}px)`)}><BackFace book={book} /><Shade style={{ opacity: 'var(--back)' }} /></Side>
      <Side style={{ ...side(w - 1, h - inset * 2, `rotateY(180deg) translateZ(${d / 2 - inset}px)`), background: `${paper}, ${lines('90deg')}` }}><Shade style={{ opacity: 'var(--fore)' }} /></Side>
      {[90, -90].map((turn) => <Side key={turn} style={{ ...side(w, d, `rotateX(${turn}deg) translateZ(${h / 2 - (turn > 0 ? 0 : inset)}px)`), border: 'solid', borderWidth: '0 2px', borderColor: colours.back, background: `${paper}, ${lines('90deg')}` }} />)}
    </Solid>
  );
});

const Stand = styled.div`position: relative; flex: none; display: grid; place-items: center; cursor: grab; touch-action: pan-y; user-select: none; -webkit-user-select: none; &:active { cursor: grabbing; } &::after { content: ''; position: absolute; left: 12%; right: 12%; bottom: -5px; height: 12px; border-radius: 50%; background: rgba(48,32,18,.34); filter: blur(7px); }`;
/** The angle a book is shown at in the hand: mostly cover, some spine. */
export const SHOWN = -61;

/** Push it round with a finger to see the spine and the back. It keeps turning for a moment. */
export function TurnBook({ book, unit }: { book: ShelvedBook; unit: number }): React.JSX.Element {
  const solid = React.useRef<HTMLSpanElement>(null); const ry = React.useRef(SHOWN);
  const spin = React.useRef({ x: 0, on: false, speed: 0, frame: 0 });
  const { w, h } = sizeOf(book); const box = { w: w * unit, h: h * unit };
  const show = (): void => { if (solid.current) hold(solid.current, { x: box.w / 2, y: box.h / 2, s: 1, rx: -5, ry: ry.current, rz: 0 }); };
  React.useLayoutEffect(show);
  React.useEffect(() => () => cancelAnimationFrame(spin.current.frame), []);
  const coast = (): void => { const now = spin.current; now.speed *= 0.94; ry.current += now.speed; show(); if (!now.on && Math.abs(now.speed) > 0.08) now.frame = requestAnimationFrame(coast); };
  const stop = (): void => { if (!spin.current.on) return; spin.current.on = false; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) coast(); };
  return (
    <Stand data-turn style={{ width: depthOf(book) * unit * 0.88 + w * unit * 0.5 + 8, height: box.h + 6 }}
      onPointerDown={(event: React.PointerEvent<HTMLDivElement>) => { event.currentTarget.setPointerCapture(event.pointerId); cancelAnimationFrame(spin.current.frame); spin.current = { x: event.clientX, on: true, speed: 0, frame: 0 }; }}
      onPointerMove={(event: React.PointerEvent) => { const now = spin.current; if (!now.on) return; now.speed = (event.clientX - now.x) * 0.75; now.x = event.clientX; ry.current += now.speed; show(); }}
      onPointerUp={stop} onPointerCancel={stop} onDragStart={(event: React.DragEvent) => event.preventDefault()}>
      <span data-held={SHOWN} style={{ display: 'block', width: box.w, height: box.h }}><Volume ref={solid} book={book} unit={unit} /></span>
    </Stand>
  );
}
