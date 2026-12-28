import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { BookCopy, Pose, Shelf, ShelfLayout } from '../../shared/types';
import { place } from '../../shared/shelves';
import { QuietButton } from '../../shared/components/Layout';
import { sizeOf, type ShelvedBook } from '../lib/spines';
import { Dialog } from './Dialog';
import { footprint, Spine } from './Spine';

const Tools = styled.div`display: flex; gap: 8px; overflow-x: auto; margin: 0 -16px; padding: 4px 16px; scrollbar-width: none; &::-webkit-scrollbar { display: none; }`;
const Tool = styled(QuietButton)`flex: none; font-size: 14px; &[aria-pressed="true"] { border-color: ${theme.moss}; background: ${theme.mossSoft}; }`;
const Hint = styled.p`margin: 10px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;
export const Wall = styled.div`display: grid; column-gap: 40px; align-items: start; overflow-x: clip; margin: 0 -8px; padding: 0 8px 12px;`;
const Head = styled.div`display: flex; align-items: center; gap: 8px; margin-top: 22px; color: ${theme.quiet}; font-size: 14px;`;
const Name = styled.input`flex: 1; min-width: 0; height: 44px; padding: 0; border: 0; border-radius: 4px; background: none; color: ${theme.ink}; font: 600 21px/1 ${theme.serif}; text-overflow: ellipsis; &:focus { outline: 2px solid ${theme.gold}; outline-offset: 3px; }`;
const Quiet = styled.button`min-width: 44px; min-height: 44px; border: 0; background: none; color: ${theme.moss}; font-size: 14px; font-weight: 700; cursor: pointer;`;
/** Books stand straight against the page: the wall is whatever is behind them. */
export const Books = styled.div`display: flex; align-items: flex-end; padding: 20px 10px 0;`;
export const Plank = styled.div`position: relative; height: 13px; border-radius: 2px; background: linear-gradient(180deg, #d3ab7d, #bd9062 22%, #a87c50 78%, #8b6440); box-shadow: 0 9px 13px -4px rgba(72,53,37,.38), 0 22px 26px -14px rgba(72,53,37,.24);`;
export const Holder = styled.button`
  position: relative; flex: none; display: block; margin: 0 1px 0 0; padding: 0; border: 0; background: none; color: inherit; text-align: left; cursor: grab; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; transition: transform .16s;
  &:focus-visible { outline: 3px solid ${theme.clay}; outline-offset: 2px; z-index: 2; }
  @media (hover: hover) { &[data-stands="true"]:hover { transform: translateY(-7px); } }
  @media (prefers-reduced-motion: reduce) { transition: none; }
  &[data-lifted="true"] { width: 0 !important; height: 0 !important; margin: 0; overflow: hidden; opacity: 0; }
`;
export const Pile = styled.div`flex: none; display: flex; flex-direction: column-reverse; align-items: flex-start; margin: 0 3px;`;
const Away = styled.span`display: flex; align-items: center; justify-content: center; border: 1.5px dashed ${theme.quiet}; border-bottom: 0; border-radius: 3px 3px 0 0; color: ${theme.quiet}; writing-mode: vertical-rl; white-space: nowrap; overflow: hidden; font: italic 500 13px/1.1 ${theme.serif};`;
const Slip = styled.span`position: absolute; background: ${theme.moss}; &[data-give="true"] { background: ${theme.clay}; }`;
const Gap = styled.div`flex: 0 1 auto; min-width: 10px; margin: 0 2px; border: 1.5px dashed ${theme.moss}; border-radius: 3px; background: ${theme.mossSoft};`;
const Ghost = styled.div`position: fixed; left: 0; top: 0; z-index: 40; pointer-events: none; filter: drop-shadow(0 14px 12px rgba(72,53,37,.4));`;
const Bare = styled.p`margin: 0; min-height: 92px; display: grid; place-items: end start; padding-bottom: 14px; color: ${theme.quiet}; font: italic 16px/1.4 ${theme.serif};`;
const Said = styled.p`position: fixed; z-index: 45; left: 50%; bottom: max(18px, env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); margin: 0; padding: 11px 17px; border-radius: 22px; background: ${theme.ink}; color: #fff8e9; font-size: 15px; &:empty { display: none; }`;
const Orders = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;

const PAD = 10;
/** Things side by side on a plank: one book, or a pile of them lying flat. */
type Unit = { ids: string[]; w: number; flat: boolean };

/** Books run along a plank until it is full, then carry on along another below. */
export function planks(shelf: Pick<Shelf, 'books'>, byId: Map<string, ShelvedBook>, poseOf: (id: string) => Pose, unit: number, width: number): Unit[][] {
  const units: Unit[] = []; let tall = 0;
  for (const id of shelf.books) {
    const book = byId.get(id)!; const pose = poseOf(id); const size = footprint(book, pose); const last = units[units.length - 1];
    if (pose === 'flat' && last?.flat && tall + size.h < 190) { last.ids.push(id); last.w = Math.max(last.w, size.w * unit + 6); tall += size.h; continue; }
    if (pose === 'flat') tall = size.h;
    units.push({ ids: [id], w: size.w * unit + (pose === 'flat' ? 6 : 1), flat: pose === 'flat' });
  }
  const rows: Unit[][] = [[]]; let used = 0;
  for (const next of units) {
    if (used && used + next.w > width - PAD * 2) { rows.push([]); used = 0; }
    rows[rows.length - 1].push(next); used += next.w;
  }
  return rows;
}

const surname = (book: BookCopy): string => book.authors[0]?.trim().split(/\s+/).pop() ?? '';
const orders: Array<[string, (a: BookCopy, b: BookCopy) => number]> = [
  ['Author', (a, b) => surname(a).localeCompare(surname(b)) || a.title.localeCompare(b.title)],
  ['Title', (a, b) => a.title.replace(/^(the|a|an) /i, '').localeCompare(b.title.replace(/^(the|a|an) /i, ''))],
  ['Height', (a, b) => sizeOf(b).h - sizeOf(a).h || sizeOf(b).w - sizeOf(a).w],
  ['Newest first', (a, b) => b.addedAt.localeCompare(a.addedAt)],
];

/** How the wall divides at this width: two shelves abreast when there is room. */
export function measure(width: number, shelves: number): { unit: number; columns: number; column: number } {
  const columns = width >= 860 && shelves > 1 ? 2 : 1;
  return { unit: width < 700 ? 1.15 : 1.2, columns, column: Math.floor((width - (columns - 1) * 40) / columns) };
}
export function useWidth(ref: React.RefObject<HTMLElement>): number {
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const look = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    look.observe(ref.current!); return () => look.disconnect();
  }, []);
  return width;
}

type Lift = { id: string; from: HTMLElement; pointer: number; x: number; y: number; startX: number; startY: number; dx: number; dy: number; on: boolean; timer?: number; frame?: number; target?: { shelf: string; before?: string } };
type Spot = { shelf: string; row: number; at: number };

export function Shelves({ layout, books, awayNote, onChange, onOpen }: {
  /** Already arranged: every id here is one of `books`. */
  layout: ShelfLayout; books: BookCopy[];
  /** Who has a book that is not here. Its place is kept. */
  awayNote: (book: BookCopy) => string | undefined;
  onChange: (next: ShelfLayout) => void;
  onOpen: (id: string) => void;
}): React.JSX.Element {
  const byId = React.useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const poseOf = (id: string): Pose => awayNote(byId.get(id)!) ? 'spine' : layout.pose[id] ?? 'spine';
  const wall = React.useRef<HTMLDivElement>(null); const ghost = React.useRef<HTMLDivElement>(null);
  const width = useWidth(wall);
  const [far, setFar] = React.useState(false); const [lending, setLending] = React.useState(false);
  const [past, setPast] = React.useState<ShelfLayout[]>([]);
  const [tidying, setTidying] = React.useState<string>();
  const [said, setSaid] = React.useState('');
  const [lifted, setLifted] = React.useState<string>(); const [spot, setSpot] = React.useState<Spot>();
  const naming = React.useRef<string>();

  React.useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 3500); return () => clearTimeout(t); }, [said]);
  React.useEffect(() => { if (!naming.current) return; const field = document.getElementById(`shelf-${naming.current}`) as HTMLInputElement | null; if (field) { naming.current = undefined; field.focus(); field.select(); } });

  const { columns, column, unit: near } = measure(width, layout.shelves.length);
  const unit = near * (far ? 0.5 : 1);
  const change = (next: ShelfLayout): void => { setPast((all) => [...all.slice(-24), layout]); onChange(next); };
  const undo = (): void => { const was = past[past.length - 1]; setPast(past.slice(0, -1)); onChange({ ...was, version: layout.version }); };

  /* Picking a book up: hold it on a touch screen, or just drag with a mouse.
     The handlers live on the window for as long as one is held. The rows keep
     their breaks and the held book keeps its (empty) element until it is put
     down, because a browser drops a touch whose element leaves the page. */
  const lift = React.useRef<Lift>(); const settledAt = React.useRef(0);
  const latest = React.useRef({ layout, change }); latest.current = { layout, change };

  const aim = (): void => {
    const held = lift.current!;
    const rows = [...wall.current!.querySelectorAll<HTMLElement>('[data-row]')];
    const away = (r: DOMRect): number => Math.max(r.left - held.x, held.x - r.right, 0) + Math.max(r.top - held.y, held.y - r.bottom, 0);
    const row = rows.reduce((best, r) => away(r.getBoundingClientRect()) < away(best.getBoundingClientRect()) ? r : best);
    const units = [...row.querySelectorAll<HTMLElement>(':scope > [data-unit]')];
    let at = units.findIndex((u) => { const r = u.getBoundingClientRect(); return u.dataset.unit !== held.id && held.x < r.left + r.width / 2; });
    if (at < 0) at = units.length;
    const shelf = row.dataset.shelf!; const index = Number(row.dataset.row);
    // The first book after the gap: later on this plank, or at the start of the next.
    const after = [...units.slice(at), ...rows.filter((r) => r.dataset.shelf === shelf && Number(r.dataset.row) > index).flatMap((r) => [...r.querySelectorAll<HTMLElement>(':scope > [data-unit]')])];
    held.target = { shelf, before: after.flatMap((u) => u.dataset.unit!.split(' ')).find((id) => id !== held.id) };
    setSpot((now) => now && now.shelf === shelf && now.row === index && now.at === at ? now : { shelf, row: index, at });
  };
  const follow = (): void => { const held = lift.current!; if (ghost.current) ghost.current.style.transform = `translate(${held.x - held.dx}px, ${held.y - held.dy - 10}px) rotate(-2deg)`; };
  const pickUp = (): void => {
    const held = lift.current; if (!held) return;
    const r = held.from.getBoundingClientRect();
    held.on = true; held.dx = held.x - r.left; held.dy = held.y - r.top;
    navigator.vibrate?.(12); setLifted(held.id); aim();
    const drift = (): void => { // near the top or bottom of the screen, the wall scrolls along
      if (!lift.current?.on) return;
      const by = held.y < 70 ? -9 : held.y > innerHeight - 60 ? 9 : 0;
      if (by) { scrollBy({ top: by, behavior: 'instant' as ScrollBehavior }); aim(); }
      held.frame = requestAnimationFrame(drift);
    };
    held.frame = requestAnimationFrame(drift);
  };
  const putDown = (keep: boolean): void => {
    const held = lift.current; if (!held) return;
    lift.current = undefined; clearTimeout(held.timer);
    if (!held.on) return;
    cancelAnimationFrame(held.frame!); settledAt.current = Date.now(); setLifted(undefined); setSpot(undefined);
    if (!keep || !held.target) return;
    const { layout: now, change: apply } = latest.current;
    const next = place(now, held.id, held.target.shelf, held.target.before);
    if (JSON.stringify(next.shelves) !== JSON.stringify(now.shelves)) apply(next);
  };
  React.useLayoutEffect(() => { if (lifted) follow(); }, [lifted]);
  React.useEffect(() => {
    const move = (event: PointerEvent): void => {
      const held = lift.current; if (!held || event.pointerId !== held.pointer) return;
      held.x = event.clientX; held.y = event.clientY;
      if (held.on) { follow(); aim(); return; }
      const gone = Math.hypot(held.x - held.startX, held.y - held.startY);
      if (event.pointerType === 'mouse' ? gone > 5 : gone > 9) { if (event.pointerType === 'mouse') pickUp(); else putDown(false); }
    };
    const up = (event: PointerEvent): void => { if (event.pointerId === lift.current?.pointer) putDown(event.type === 'pointerup'); };
    const still = (event: TouchEvent): void => { if (lift.current?.on) event.preventDefault(); };
    const key = (event: KeyboardEvent): void => { if (event.key === 'Escape') putDown(false); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('keydown', key);
    addEventListener('touchmove', still, { passive: false });
    return () => { putDown(false); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('keydown', key); removeEventListener('touchmove', still); };
  }, []);

  const hold = (id: string) => ({
    'data-book': id, 'data-lifted': lifted === id,
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button || lift.current) return;
      lift.current = { id, from: event.currentTarget, pointer: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, dx: 0, dy: 0, on: false };
      if (event.pointerType !== 'mouse') lift.current.timer = window.setTimeout(pickUp, 330);
    },
    onClick: () => { if (Date.now() - settledAt.current > 350) onOpen(id); },
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onDragStart: (event: React.DragEvent) => event.preventDefault(),
  });
  const slip = (book: BookCopy, pose: Pose) => lending && book.availability !== 'private' && !book.loan
    ? <Slip data-give={book.availability === 'pass'} style={pose === 'flat' ? { left: '100%', top: 'calc(50% - 4px)', width: 15, height: 8 } : { left: 'calc(50% - 5px)', bottom: '100%', width: 10, height: 15 }} /> : null;
  const draw = (id: string): React.JSX.Element => {
    const book = byId.get(id)!; const away = awayNote(book); const pose = poseOf(id);
    if (away) { const size = sizeOf(book); return <Holder key={id} type="button" aria-label={`${book.title}, ${away}`} data-stands="true" {...hold(id)}><Away style={{ width: Math.max(24, size.w * unit), height: size.h * unit }}>{far ? '' : `${book.title}, ${away}`}</Away></Holder>; }
    return <Holder key={id} type="button" aria-label={`${book.title}${book.authors[0] ? ` by ${book.authors[0]}` : ''}`} data-stands={pose !== 'flat'} {...hold(id)}>{slip(book, pose)}<Spine book={book} pose={pose} unit={unit} /></Holder>;
  };
  const gapFor = (id: string): React.JSX.Element => { const size = footprint(byId.get(id)!, poseOf(id)); return <Gap key="gap" style={{ width: Math.max(14, size.w * unit), height: size.h * unit }} />; };

  const tidyShelf = layout.shelves.find((shelf) => shelf.id === tidying);
  const counts = { lend: books.filter((b) => !b.loan && (b.availability === 'lend' || b.availability === 'ask')).length, give: books.filter((b) => !b.loan && b.availability === 'pass').length };
  return (
    <section aria-label="Your shelves">
      <Tools>
        {past.length ? <Tool onClick={undo}>Undo</Tool> : null}
        <Tool aria-pressed={far} onClick={() => setFar(!far)}>Stand back</Tool>
        <Tool aria-pressed={lending} onClick={() => setLending(!lending)}>Show what I lend</Tool>
        <Tool onClick={() => { const id = `s${Date.now().toString(36)}`; naming.current = id; change({ ...layout, shelves: [...layout.shelves, { id, name: 'New shelf', books: [] }] }); }}>Add a shelf</Tool>
      </Tools>
      <Hint>{lending ? `Green slips: ${counts.lend} to lend. Red slips: ${counts.give} to pass on.` : 'Hold a book to move it. Tap one to take it down.'}</Hint>
      <Wall ref={wall} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {width ? layout.shelves.map((shelf) => (
          <section key={shelf.id} aria-label={shelf.name}>
            <Head>
              <Name key={shelf.name} id={`shelf-${shelf.id}`} aria-label="Shelf name" maxLength={40} defaultValue={shelf.name}
                onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                onBlur={(event: React.FocusEvent<HTMLInputElement>) => { const name = event.target.value.trim(); if (!name) event.target.value = shelf.name; else if (name !== shelf.name) change({ ...layout, shelves: layout.shelves.map((s) => s.id === shelf.id ? { ...s, name } : s) }); }} />
              <span>{shelf.books.length} {shelf.books.length === 1 ? 'book' : 'books'}</span>
              {shelf.books.length > 1 ? <Quiet aria-label={`Tidy ${shelf.name}`} onClick={() => setTidying(shelf.id)}>Tidy</Quiet> : null}
              {!shelf.books.length && layout.shelves.length > 1 ? <Quiet aria-label={`Take down ${shelf.name}`} onClick={() => change({ ...layout, shelves: layout.shelves.filter((s) => s.id !== shelf.id) })}>Take down</Quiet> : null}
            </Head>
            {planks(shelf, byId, poseOf, unit, column).map((row, r) => {
              const cells = row.map((u) => u.flat
                ? <Pile key={u.ids[0]} data-unit={u.ids.join(' ')}>{u.ids.map(draw)}</Pile>
                : <div key={u.ids[0]} data-unit={u.ids[0]} style={{ flex: 'none' }}>{draw(u.ids[0])}</div>);
              if (lifted && spot?.shelf === shelf.id && spot.row === r) cells.splice(spot.at, 0, gapFor(lifted));
              return <React.Fragment key={r}><Books data-row={r} data-shelf={shelf.id} style={columns > 1 ? { minHeight: 216 * unit + 20 } : undefined}>{cells.length ? cells : <Bare>Nothing here yet. Bring a book over.</Bare>}</Books><Plank /></React.Fragment>;
            })}
          </section>
        )) : null}
      </Wall>
      {lifted ? <Ghost ref={ghost}><Spine book={byId.get(lifted)!} pose={poseOf(lifted)} unit={unit} /></Ghost> : null}
      {tidyShelf ? <Dialog label={`Tidy ${tidyShelf.name}`} title={`Tidy ${tidyShelf.name}`} onClose={() => setTidying(undefined)}><Hint style={{ margin: '0 0 12px' }}>Put this shelf in order by:</Hint><Orders>{orders.map(([label, compare]) => <QuietButton key={label} onClick={() => { change({ ...layout, shelves: layout.shelves.map((s) => s.id === tidyShelf.id ? { ...s, books: s.books.map((id) => byId.get(id)!).sort(compare).map((b) => b.id) } : s) }); setTidying(undefined); setSaid('Tidied. Undo puts it back.'); }}>{label}</QuietButton>)}</Orders></Dialog> : null}
      <Said role="status">{said}</Said>
    </section>
  );
}
