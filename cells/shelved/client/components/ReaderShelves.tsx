import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, Pose, ReaderView } from '../../shared/types';
import { Books, Holder, measure, Pile, Plank, planks, useWidth, Wall } from './Shelves';
import { oakGrain } from '../lib/textures';
import { Spine } from './Spine';
import { usePulling, useTakeDown } from './useTakeDown';

const Section = styled.section`margin-top: 30px;`;
const Heading = styled.h2`margin: 0; font: 600 26px/1.15 ${theme.serif};`;
const Text = styled.p`margin: 8px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;

const offer = (books: DiscoverCopy[]): string => {
  const give = books.filter((book) => book.availability === 'pass').length; const lend = books.length - give;
  return [lend ? `${lend} to borrow` : '', give ? `${give} to pass on` : ''].filter(Boolean).join(', ');
};

/** Another reader's shelves, to look along but not to rearrange. */
export function ReaderShelves({ view, isMe, onOpenBook }: { view: ReaderView; isMe: boolean; onOpenBook: (workId: string) => void }): React.JSX.Element {
  const { profile, shelves } = view;
  const wall = React.useRef<HTMLDivElement>(null);
  const width = useWidth(wall);
  const { unit, columns, column } = measure(width, shelves.length);
  const byId = new Map(view.books.map((book) => [book.id, book]));
  const poseOf = (id: string): Pose => view.pose[id] ?? 'spine';
  const take = useTakeDown({ byId, poseOf, unit, onOpen: (id) => { const { workId } = byId.get(id)!; if (workId) onOpenBook(workId); } });
  const pulling = usePulling(take);
  const draw = (id: string): React.JSX.Element => {
    const book = byId.get(id)!; const pose = poseOf(id);
    return <Holder key={id} type="button" aria-label={`Open ${book.title}${book.authors[0] ? ` by ${book.authors[0]}` : ''}`} data-book={id} data-out={take.out === id} {...pulling(id)}><Spine book={book} pose={pose} unit={unit} /></Holder>;
  };
  return (
    <Section aria-label={`${profile.displayName}’s shelves`}>
      <Heading>{isMe ? 'Your shelves, as others see them' : `${profile.displayName}’s shelves`}</Heading>
      <Text>{!view.books.length ? 'Nothing on offer just now.' : `${offer(view.books)}. ${isMe ? 'Only books you’re offering are here. Your shelf names stay with you.' : 'Pull a book sideways to see its cover, or tap to ask for it.'}`}</Text>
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
    </Section>
  );
}
