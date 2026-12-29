import * as React from 'react';
import type { Pose, ReaderView } from '../../shared/types';
import type { ShelvedBook } from '../lib/spines';
import { oakGrain } from '../lib/textures';
import { Books, Holder, measure, Pile, Plank, planks, useWidth, Wall } from './Shelves';
import { Spine } from './Spine';
import { usePulling, useTakeDown } from './useTakeDown';

/** Shelves to look along and pull books from, but not to rearrange. */
export function LookShelves({ books, shelves, pose, onOpen }: { books: ShelvedBook[]; shelves: ReaderView['shelves']; pose: ReaderView['pose']; onOpen: (id: string) => void }): React.JSX.Element {
  const wall = React.useRef<HTMLDivElement>(null);
  const width = useWidth(wall);
  const { unit, columns, column } = measure(width, shelves.length);
  const byId = new Map(books.map((book) => [book.id, book]));
  const poseOf = (id: string): Pose => pose[id] ?? 'spine';
  const take = useTakeDown({ byId, poseOf, unit, onOpen });
  const pulling = usePulling(take);
  const draw = (id: string): React.JSX.Element => {
    const book = byId.get(id)!;
    return <Holder key={id} type="button" aria-label={`Open ${book.title}${book.authors[0] ? ` by ${book.authors[0]}` : ''}`} data-book={id} data-out={take.out === id} {...pulling(id)}><Spine book={book} pose={poseOf(id)} unit={unit} /></Holder>;
  };
  return (
    <>
      <Wall ref={wall} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, rowGap: 14, '--oak': oakGrain() } as React.CSSProperties}>
        {width ? shelves.map((shelf, i) => (
          <div key={i}>{planks(shelf, byId, poseOf, unit, column).map((row, r) => (
            <React.Fragment key={r}>
              <Books data-row={r} style={columns > 1 ? { minHeight: 216 * unit + 38 } : undefined}>{row.map((u) => u.flat ? <Pile key={u.ids[0]}>{u.ids.map(draw)}</Pile> : draw(u.ids[0]))}</Books>
              <Plank />
            </React.Fragment>
          ))}</div>
        )) : null}
      </Wall>
      {take.inTheAir}
    </>
  );
}
