import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import type { DiscoverCopy, RatedBook } from '../types';
import { ClayButton, Field, Panel, PrimaryButton, QuietButton } from './Layout';
import { DiscoveryBookCard } from './DiscoveryBookCard';
import { BookCover } from './BookCover';
import { PendingCover, PendingNote, PendingRail } from './Pending';
import { RatedBookCard } from './RatedBookCard';

const Hero = styled.header`display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(260px, .8fr); gap: 32px; align-items: center; padding: clamp(34px, 7vw, 76px) 0 34px; @media (max-width: 720px) { grid-template-columns: 1fr; }`;
const Eyebrow = styled.p`margin: 0 0 10px; color: ${theme.clay}; font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase;`;
const Title = styled.h1`max-width: 760px; margin: 0; font: 500 clamp(43px, 8vw, 80px)/.94 ${theme.serif}; letter-spacing: -.045em;`;
const Copy = styled.p`max-width: 580px; margin: 22px 0 0; color: ${theme.quiet}; font-size: clamp(17px, 2vw, 20px); line-height: 1.55;`;
const Stack = styled.div`position: relative; height: 315px; & > div { position: absolute; bottom: 0; } & > :nth-child(1) { left: 8%; transform: rotate(-8deg); } & > :nth-child(2) { left: 36%; bottom: 14px; z-index: 2; transform: rotate(3deg); } & > :nth-child(3) { right: 1%; transform: rotate(10deg); } @media (max-width: 720px) { display: none; }`;
const Ways = styled.ol`display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 26px 34px; margin: 0; padding: 30px 0; border-top: 1px solid ${theme.line}; list-style: none; & h2 { margin: 0 0 7px; font: 600 25px/1.12 ${theme.serif}; letter-spacing: -.01em; } & p { margin: 0; color: ${theme.quiet}; font-size: 16px; line-height: 1.55; }`;
const Invited = styled.p`margin: 0; padding: 20px 0 30px; border-top: 1px solid ${theme.line}; color: ${theme.moss}; font-size: 15px; line-height: 1.55;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 9px; margin-top: 22px;`;
const Section = styled.section`padding: 24px 0 34px; border-top: 1px solid ${theme.line};`;
const Heading = styled.h2`margin: 0; font: 600 clamp(27px, 4vw, 42px)/1.05 ${theme.serif};`;
const Sub = styled.p`max-width: 520px; margin: 7px 0 18px; color: ${theme.quiet}; font-size: 15px; line-height: 1.5;`;
const Rail = styled.div`display: flex; align-items: flex-start; gap: 22px; overflow-x: auto; padding: 2px 4px 24px; scroll-snap-type: x proximity;`;
const Chips = styled.div`display: flex; gap: 8px; overflow-x: auto; padding-bottom: 17px;`;
const Chip = styled.button`min-height: 44px; white-space: nowrap; border: 1px solid ${theme.line}; border-radius: 999px; background: ${theme.paperRaised}; padding: 8px 13px; color: ${theme.ink}; cursor: pointer; &[aria-pressed="true"] { background: ${theme.moss}; color: white; border-color: ${theme.moss}; }`;
const ShelfGrid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px;`;
const ShelfCard = styled.button`min-height: 160px; padding: 18px; border: 1px solid ${theme.line}; border-radius: 16px; background: ${theme.paperRaised}; color: ${theme.ink}; overflow: hidden; cursor: pointer; text-align: left;`;
const ShelfName = styled.h3`margin: 0 0 5px; font: 600 21px/1.1 ${theme.serif};`;
const ShelfMeta = styled.p`margin: 0 0 14px; color: ${theme.quiet}; font-size: 13px;`;
const ShelfBooks = styled.div`display: flex; align-items: end; gap: 7px; height: 83px; overflow: hidden;`;
const Next = styled(Panel)`padding: 24px 20px; box-shadow: none; & h2 { margin: 0 0 6px; font: 600 25px/1.15 ${theme.serif}; } & p { max-width: 520px; margin: 0; color: ${theme.quiet}; font-size: 16px; line-height: 1.55; }`;
const Search = styled.form`display: flex; gap: 8px; max-width: 430px; & button { flex: none; }`;
const Wrong = styled.p`margin: 9px 0 0; color: ${theme.clay}; font-size: 14px;`;

/** For visitors, who cannot see anyone's shelves. Only ever decoration. */
const CLASSICS: Array<Pick<DiscoverCopy, 'title' | 'coverUrl'>> = [{ title: 'Middlemarch' }, { title: 'Treasure Island' }, { title: 'Persuasion' }];

export function Discover({ books, ratings, grouped, authed, pending, onSignIn, onAdd, onGroups, onOpenBook, onViewReader, onLookupIsbn }: {
  /** What other people in this reader's groups are offering. */
  books: DiscoverCopy[];
  /** What those people have read and rated, on offer or not. */
  ratings: RatedBook[];
  /** Whether they are in a group with anyone else yet. */
  grouped: 'none' | 'alone' | 'yes';
  authed: boolean;
  /** Nothing has loaded yet, so say so rather than showing an empty page as fact. */
  pending?: boolean;
  onSignIn: () => void; onAdd: () => void; onGroups: () => void; onOpenBook: (workId: string) => void; onViewReader: (profileId: string) => void; onLookupIsbn: (isbn: string) => Promise<void>;
}): React.JSX.Element {
  // Not worth sorting a handful.
  const genres = React.useMemo(() => books.length < 8 ? [] : Array.from(new Set(books.flatMap((b) => b.genres ?? []))).slice(0, 12), [books]);
  const [genre, setGenre] = React.useState('');
  const [isbn, setIsbn] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState('');
  const visible = genre && genres.includes(genre) ? books.filter((b) => b.genres?.includes(genre)) : books;
  const shelves = React.useMemo(() => { const map = new Map<string, DiscoverCopy[]>(); for (const book of books) map.set(book.shelfId, [...(map.get(book.shelfId) ?? []), book]); return [...map.values()]; }, [books]);
  const lookup = async (event: React.FormEvent): Promise<void> => { event.preventDefault(); setSearching(true); setSearchError(''); try { await onLookupIsbn(isbn); setIsbn(''); } catch (err) { setSearchError((err as Error).message); } finally { setSearching(false); } };
  const said = React.useMemo(() => new Map(ratings.map((book) => [book.workId, book.ratings])), [ratings]);
  // The heading is the same for everyone, so nothing jumps once we know who it is.
  const hero = (more?: React.ReactNode) => (
    <Hero>
      <div><Eyebrow>Books are better shared</Eyebrow><Title>Find your next book on someone else’s shelf.</Title>{more}</div>
      {pending ? <Stack aria-hidden="true"><div><PendingCover $w={164} $h={242} /></div><div><PendingCover $w={172} $h={255} /></div><div><PendingCover $w={158} $h={234} /></div></Stack>
        : <Stack aria-hidden="true">{(authed ? books : CLASSICS).slice(0, 3).map((book, i) => <div key={book.title}><BookCover title={book.title} url={book.coverUrl} width={[164, 172, 158][i]} height={[242, 255, 234][i]} /></div>)}</Stack>}
    </Hero>
  );
  if (pending) return <>{hero()}<PendingRail /><PendingNote>Seeing what’s on the shelves…</PendingNote></>;
  if (!authed) return (
    <>
      {hero(<><Copy>The best recommendations come from people you know. See what your friends have loved, borrow it from their shelf, and let your own books travel too.</Copy>
        <Actions><ClayButton onClick={onSignIn}>Open my shelf</ClayButton></Actions></>)}
      <Ways>
        <li><h2>Shelves with some life in them</h2><p>Scan a pile of books, then stand them as you would at home: spines out, favourites facing the room.</p></li>
        <li><h2>Readers, not strangers</h2><p>Friends, neighbours, the school gate. Send one link, and only your group sees what you share.</p></li>
        <li><h2>Books that go places</h2><p>Lend one, borrow one, help one travel onwards. Then say what you made of it.</p></li>
      </Ways>
      <Invited>Shelved is by invitation. If a friend sent you a link, open it to join them.</Invited>
    </>
  );
  return (
    <>
      {hero()}
      {books.length ? <Section><Heading>Ready for a new reader</Heading><Sub>Borrow it, ask for it, or help it travel onwards.</Sub>{genres.length > 1 ? <Chips>{['', ...genres].map((item) => <Chip key={item} aria-pressed={genre === item} onClick={() => setGenre(item)}>{item || 'All books'}</Chip>)}</Chips> : null}
        <Rail>{visible.map((book) => <DiscoveryBookCard key={book.id} book={book} ratings={said.get(book.workId ?? '')} onSelect={(copy) => copy.workId && onOpenBook(copy.workId)} />)}</Rail></Section>
        : grouped === 'yes' ? <Next><h2>Nobody has put a book out yet.</h2><p>The first shared shelf will make this place come alive. It could be yours.</p><Actions><PrimaryButton onClick={onAdd}>Add your books</PrimaryButton><QuietButton onClick={onGroups}>See your groups</QuietButton></Actions></Next>
          : <Next><h2>{grouped === 'alone' ? 'It’s just you in here so far.' : 'Who would you lend a book to?'}</h2><p>{grouped === 'alone' ? 'Send someone your group’s link. Their shelves will open up here.' : 'Start a group with them and send the link. Their shelves will open up here, and yours to them.'}</p><Actions><PrimaryButton onClick={onGroups}>{grouped === 'alone' ? 'Invite someone' : 'Make a group'}</PrimaryButton><QuietButton onClick={onAdd}>Add your books</QuietButton></Actions></Next>}
      {ratings.length ? <Section style={{ marginTop: books.length ? 0 : 28 }}><Heading>What your friends thought</Heading><Sub>Books they’ve read, best loved first. Tap one to see if you can borrow it.</Sub>
        <Rail>{ratings.slice(0, 40).map((book) => <RatedBookCard key={book.workId} book={book} onOpen={onOpenBook} />)}</Rail></Section> : null}
      {books.length ? <Section><Heading>Explore the shelves</Heading><Sub>Every shelf belongs to a reader, not a shop.</Sub><ShelfGrid>{shelves.map((shelf) => <ShelfCard key={shelf[0].shelfId} onClick={() => onViewReader(shelf[0].shelfId)}><ShelfName>{shelf[0].shelfLabel}</ShelfName><ShelfMeta>{shelf.length} book{shelf.length === 1 ? '' : 's'} on offer</ShelfMeta><ShelfBooks>{shelf.slice(0, 6).map((book) => <BookCover key={book.id} title={book.title} url={book.coverUrl} width={48} height={72} />)}</ShelfBooks></ShelfCard>)}</ShelfGrid></Section> : null}
      <Section style={{ marginTop: books.length || ratings.length ? 0 : 28 }}><Heading>After a particular book?</Heading><Sub>Save it even if nobody has a copy, and Shelved will watch the shelves for you.</Sub>
        <Search onSubmit={(event: React.FormEvent) => void lookup(event)}><Field inputMode="numeric" value={isbn} onChange={(event) => setIsbn(event.target.value)} aria-label="ISBN" placeholder="ISBN" /><QuietButton type="submit" disabled={searching || !isbn}>{searching ? 'Finding…' : 'Find book'}</QuietButton></Search>{searchError ? <Wrong role="alert">{searchError}</Wrong> : null}</Section>
    </>
  );
}
