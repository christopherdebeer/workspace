import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, Pose, PublicProfile, ReaderView } from '../../shared/types';
import { shelvesForVisitors } from '../../shared/shelves';
import { cellPath } from '../lib/paths';
import type { ShelvedBook } from '../lib/spines';
import { Books, Holder, measure, Pile, Plank, planks, useWidth, Wall } from './Shelves';
import { Spine } from './Spine';

const Section = styled.section`margin-top: 30px;`;
const Heading = styled.h2`margin: 0; font: 600 26px/1.15 ${theme.serif};`;
const Text = styled.p`margin: 8px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;

async function load(id: string): Promise<ReaderView> {
  // Always asked afresh: a book its owner has just kept back should be gone.
  const response = await fetch(cellPath(`/api/profiles/${encodeURIComponent(id)}`), { cache: 'no-cache' });
  if (!response.ok) throw new Error('reader not loaded');
  const view = await response.json() as ReaderView;
  const addressed = (book: ReaderView['books'][number]): ShelvedBook['photos'] => Object.fromEntries(Object.entries(book.photos ?? {}).map(([kind, ref]) => [kind, { ...ref, url: cellPath(`/api/profiles/${encodeURIComponent(id)}/photos/${book.id}/${kind}/${ref.id}`) }]));
  return { ...view, books: view.books.map((book) => ({ ...book, photos: addressed(book) })) };
}

const offer = (books: DiscoverCopy[]): string => {
  const give = books.filter((book) => book.availability === 'pass').length; const lend = books.length - give;
  return [lend ? `${lend} to borrow` : '', give ? `${give} to pass on` : ''].filter(Boolean).join(', ');
};

/** Another reader's shelves, to look along but not to rearrange. */
export function ReaderShelves({ profile, isMe, available, onOpenBook }: {
  profile: PublicProfile; isMe: boolean;
  /** Everything on offer, from anyone. When it changes, so may these shelves. */
  available: DiscoverCopy[];
  onOpenBook: (workId: string) => void;
}): React.JSX.Element {
  const [view, setView] = React.useState<Pick<ReaderView, 'books' | 'shelves' | 'pose'>>();
  React.useEffect(() => {
    let here = true;
    load(profile.id).catch(() => {
      // Their order didn't arrive, but what they have on offer is already here.
      const books = available.filter((book) => book.shelfId === profile.id);
      return { books, ...shelvesForVisitors(undefined, books) };
    }).then((next) => { if (here) setView(next); });
    return () => { here = false; };
  }, [profile.id, available]);
  const wall = React.useRef<HTMLDivElement>(null);
  const width = useWidth(wall);
  const shelves = view?.shelves ?? [];
  const { unit, columns, column } = measure(width, shelves.length);
  const byId = new Map(view?.books.map((book) => [book.id, book]));
  const poseOf = (id: string): Pose => view?.pose[id] ?? 'spine';
  const draw = (id: string): React.JSX.Element => {
    const book = byId.get(id)!; const pose = poseOf(id);
    return <Holder key={id} type="button" aria-label={`Open ${book.title}${book.authors[0] ? ` by ${book.authors[0]}` : ''}`} data-book={id} data-stands={pose !== 'flat'} style={{ cursor: 'pointer' }} onClick={() => { if (book.workId) onOpenBook(book.workId); }}><Spine book={book} pose={pose} unit={unit} /></Holder>;
  };
  return (
    <Section aria-label={`${profile.displayName}’s shelves`} aria-busy={!view}>
      <Heading>{isMe ? 'Your shelves, as others see them' : `${profile.displayName}’s shelves`}</Heading>
      <Text>{!view ? 'Fetching the books…' : !view.books.length ? 'Nothing on offer just now.' : `${offer(view.books)}. ${isMe ? 'Only books you’re offering are here. Your shelf names stay with you.' : 'Tap a book to ask for it.'}`}</Text>
      <Wall ref={wall} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, rowGap: 14 }}>
        {width ? shelves.map((shelf, i) => (
          <div key={i}>{planks(shelf, byId, poseOf, unit, column).map((row, r) => (
            <React.Fragment key={r}>
              <Books data-row={r} style={columns > 1 ? { minHeight: 216 * unit + 20 } : undefined}>{row.map((u) => u.flat ? <Pile key={u.ids[0]}>{u.ids.map(draw)}</Pile> : draw(u.ids[0]))}</Books>
              <Plank />
            </React.Fragment>
          ))}</div>
        )) : null}
      </Wall>
    </Section>
  );
}
