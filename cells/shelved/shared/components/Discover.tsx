import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import type { DiscoverCopy } from '../types';
import { ClayButton, Field, Panel, PrimaryButton, QuietButton } from './Layout';
import { DiscoveryBookCard } from './DiscoveryBookCard';
import { BookCover } from './BookCover';
import { PendingNote, PendingRail } from './Pending';

const Head = styled.header`padding: 26px 0 22px;`;
const Title = styled.h1`max-width: 760px; margin: 0; font: 500 clamp(34px, 7vw, 68px)/1 ${theme.serif}; letter-spacing: -.045em;`;
const Copy = styled.p`max-width: 580px; margin: 14px 0 0; color: ${theme.quiet}; font-size: 17px; line-height: 1.55;`;
const Steps = styled.ol`display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin: 30px 0 0; padding: 0; list-style: none;`;
const Step = styled.li`padding: 18px; border: 1px solid ${theme.line}; border-radius: 18px; background: ${theme.paperRaised}; & h2 { margin: 0 0 6px; font: 600 21px/1.15 ${theme.serif}; } & p { margin: 0; color: ${theme.quiet}; font-size: 15px; line-height: 1.5; }`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 9px; margin-top: 18px;`;
const Section = styled.section`padding: 24px 0 34px; border-top: 1px solid ${theme.line};`;
const Heading = styled.h2`margin: 0 0 16px; font: 600 clamp(25px, 4vw, 36px)/1.05 ${theme.serif};`;
const Rail = styled.div`display: flex; gap: 22px; overflow-x: auto; padding: 2px 4px 24px; scroll-snap-type: x proximity;`;
const Chips = styled.div`display: flex; gap: 8px; overflow-x: auto; padding-bottom: 17px;`;
const Chip = styled.button`min-height: 44px; white-space: nowrap; border: 1px solid ${theme.line}; border-radius: 999px; background: ${theme.paperRaised}; padding: 8px 13px; color: ${theme.ink}; cursor: pointer; &[aria-pressed="true"] { background: ${theme.moss}; color: white; border-color: ${theme.moss}; }`;
const ShelfGrid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px;`;
const ShelfCard = styled.button`min-height: 160px; padding: 18px; border: 1px solid ${theme.line}; border-radius: 16px; background: ${theme.paperRaised}; color: ${theme.ink}; overflow: hidden; cursor: pointer; text-align: left;`;
const ShelfName = styled.h3`margin: 0 0 5px; font: 600 21px/1.1 ${theme.serif};`;
const ShelfMeta = styled.p`margin: 0 0 14px; color: ${theme.quiet}; font-size: 13px;`;
const ShelfBooks = styled.div`display: flex; align-items: end; gap: 7px; height: 83px; overflow: hidden;`;
const Next = styled(Panel)`padding: 24px 20px; box-shadow: none; & h2 { margin: 0 0 6px; font: 600 25px/1.15 ${theme.serif}; } & p { max-width: 520px; margin: 0; color: ${theme.quiet}; font-size: 16px; line-height: 1.55; }`;
const Search = styled.form`display: flex; gap: 8px; max-width: 430px; & button { flex: none; }`;
const Quiet = styled.p`max-width: 520px; margin: 0 0 12px; color: ${theme.quiet}; font-size: 15px; line-height: 1.5;`;
const Wrong = styled.p`margin: 9px 0 0; color: ${theme.clay}; font-size: 14px;`;

export function Discover({ books, grouped, authed, pending, onSignIn, onAdd, onGroups, onOpenBook, onViewReader, onLookupIsbn }: {
  /** What other people in this reader's groups are offering. */
  books: DiscoverCopy[];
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
  // The heading is the same for everyone, so nothing jumps once we know who it is.
  const head = <Title>Borrow books from people you know.</Title>;
  if (pending) return <><Head>{head}</Head><PendingRail /><PendingNote>Opening Shelved…</PendingNote></>;
  if (!authed) return (
    <Head>{head}
      <Copy>Put your own books on a shelf, and share them with the people you’d lend to anyway.</Copy>
      <Actions><ClayButton onClick={onSignIn}>Sign in</ClayButton></Actions>
      <Steps>
        <Step><h2>Fill your shelves</h2><p>Scan the barcodes on a pile of books, and arrange them as you would at home.</p></Step>
        <Step><h2>Make a group</h2><p>Friends, neighbours, the school gate. Send them a link.</p></Step>
        <Step><h2>Borrow and lend</h2><p>Only your groups see what you offer. Everything else stays private.</p></Step>
      </Steps>
      <Copy style={{ fontSize: 15 }}>Shelved is by invitation. If someone sent you a link, open it to join them.</Copy>
    </Head>
  );
  return (
    <>
      <Head>{head}</Head>
      {books.length ? <>
        <Section>{genres.length > 1 ? <Chips>{['', ...genres].map((item) => <Chip key={item} aria-pressed={genre === item} onClick={() => setGenre(item)}>{item || 'All books'}</Chip>)}</Chips> : null}
          <Rail>{visible.map((book) => <DiscoveryBookCard key={book.id} book={book} onSelect={(copy) => copy.workId && onOpenBook(copy.workId)} />)}</Rail></Section>
        <Section><Heading>Look along their shelves</Heading><ShelfGrid>{shelves.map((shelf) => <ShelfCard key={shelf[0].shelfId} onClick={() => onViewReader(shelf[0].shelfId)}><ShelfName>{shelf[0].shelfLabel}</ShelfName><ShelfMeta>{shelf.length} book{shelf.length === 1 ? '' : 's'} on offer</ShelfMeta><ShelfBooks>{shelf.slice(0, 6).map((book) => <BookCover key={book.id} title={book.title} url={book.coverUrl} width={48} height={72} />)}</ShelfBooks></ShelfCard>)}</ShelfGrid></Section>
      </> : grouped === 'yes' ? <Next><h2>Nothing on offer yet.</h2><p>When someone in your groups offers a book, it will be here. You could go first.</p><Actions><PrimaryButton onClick={onAdd}>Add your books</PrimaryButton><QuietButton onClick={onGroups}>See your groups</QuietButton></Actions></Next>
        : <Next><h2>{grouped === 'alone' ? 'Your group is just you so far.' : 'Start with a group.'}</h2><p>{grouped === 'alone' ? 'Send someone the link, and the books they offer will be here.' : 'Make one for the people you’d lend a book to, and send them the link. You’ll see each other’s books here.'}</p><Actions><PrimaryButton onClick={onGroups}>{grouped === 'alone' ? 'Invite someone' : 'Make a group'}</PrimaryButton><QuietButton onClick={onAdd}>Add your books</QuietButton></Actions></Next>}
      <Section style={{ marginTop: books.length ? 0 : 28 }}><Heading>After a particular book?</Heading><Quiet>Look it up and mark it “Want to read”. We’ll tell you when someone in your groups offers it.</Quiet>
        <Search onSubmit={(event: React.FormEvent) => void lookup(event)}><Field inputMode="numeric" value={isbn} onChange={(event) => setIsbn(event.target.value)} aria-label="ISBN" placeholder="ISBN" /><QuietButton type="submit" disabled={searching || !isbn}>{searching ? 'Finding…' : 'Find book'}</QuietButton></Search>{searchError ? <Wrong role="alert">{searchError}</Wrong> : null}</Section>
    </>
  );
}
