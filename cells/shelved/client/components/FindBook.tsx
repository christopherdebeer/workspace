import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { BookCopy, DiscoverCopy, FoundBook, RatedBook, UserBook } from '../../shared/types';
import { toIsbn } from '../../shared/books';
import { findBooks, sameBook } from '../../shared/find';
import { BookCover } from '../../shared/components/BookCover';
import { Field, PrimaryButton } from '../../shared/components/Layout';

const Box = styled.section`padding: 0 0 30px;`;
const Search = styled.form`display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; max-width: 620px;`;
const Results = styled.div`max-width: 620px;`;
const Label = styled.h2`margin: 20px 0 2px; color: ${theme.quiet}; font: 650 14px/1.4 ${theme.sans};`;
const List = styled.ul`margin: 0; padding: 0; list-style: none; & li { border-bottom: 1px solid ${theme.line}; }`;
const Row = styled.button`display: grid; grid-template-columns: 40px minmax(0, 1fr); align-items: center; gap: 13px; width: 100%; min-height: 76px; padding: 9px 0; border: 0; background: none; color: ${theme.ink}; text-align: left; cursor: pointer; &:focus-visible { outline: 3px solid ${theme.gold}; outline-offset: 2px; } & strong { display: block; font: 600 18px/1.2 ${theme.serif}; overflow-wrap: anywhere; } & span span { display: block; margin-top: 2px; color: ${theme.quiet}; font-size: 13px; line-height: 1.4; } & em { display: block; margin-top: 2px; color: ${theme.moss}; font-style: normal; font-size: 13px; font-weight: 650; line-height: 1.4; }`;
const Text = styled.p`margin: 14px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;
const Wrong = styled(Text)`color: ${theme.clay};`;
const FEW = 6;

const Book = ({ book, notes, disabled, onOpen }: { book: FoundBook; notes?: string[]; disabled?: boolean; onOpen: () => void }): React.JSX.Element => (
  <li><Row type="button" disabled={disabled} onClick={onOpen}><BookCover title={book.title} url={book.coverUrl} width={40} height={58} /><span><strong>{book.title}</strong><span>{[book.authors.join(', ') || 'Unknown author', book.publishedDate].filter(Boolean).join(' · ')}</span>{notes?.length ? <em>{notes.join(' · ')}</em> : null}</span></Row></li>
);

/**
 * One box for any book. What the reader and their groups have shows as they
 * type; everything else is asked of the catalogues when they press Find.
 */
export function FindBook({ mine, offered, rated, reading, onOpenMine, onOpenBook, onOpenFound, onOpenIsbn, onSearch }: {
  mine: BookCopy[]; offered: DiscoverCopy[]; rated: RatedBook[]; reading: UserBook[];
  onOpenMine: (copyId: string) => void; onOpenBook: (workId: string) => void;
  onOpenFound: (book: FoundBook) => Promise<void>; onOpenIsbn: (isbn: string) => Promise<void>; onSearch: (query: string) => Promise<FoundBook[]>;
}): React.JSX.Element {
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState<FoundBook[]>();
  const [all, setAll] = React.useState(false);
  const [busy, setBusy] = React.useState<'finding' | 'opening'>();
  const [error, setError] = React.useState('');
  const turn = React.useRef(0);
  const hits = React.useMemo(() => findBooks(query, { mine, offered, rated, reading }), [query, mine, offered, rated, reading]);
  // The catalogues write a title their own way. If we know the book, it is above.
  const known = new Set(hits.map(sameBook));
  const elsewhere = found?.filter((book, i) => !known.has(sameBook(book)) && found.findIndex((other) => sameBook(other) === sameBook(book)) === i);
  const type = (next: string): void => { turn.current++; setQuery(next); setFound(undefined); setAll(false); setError(''); setBusy(undefined); };
  const run = async (kind: 'finding' | 'opening', work: () => Promise<void>): Promise<void> => {
    const now = ++turn.current; setBusy(kind); setError('');
    try { await work(); } catch (err) { if (now === turn.current) setError((err as Error).message); } finally { if (now === turn.current) setBusy(undefined); }
  };
  const search = (event: React.FormEvent): void => {
    event.preventDefault();
    const isbn = toIsbn(query);
    if (!isbn && /^[\d\sxX-]{9,}$/.test(query.trim())) { setError('That isn’t a book’s ISBN. Check the digits.'); return; }
    // The results need the room, and the phone's keyboard takes half of it.
    (document.activeElement as HTMLElement | null)?.blur();
    void run(isbn ? 'opening' : 'finding', async () => {
      if (isbn) { await onOpenIsbn(isbn); return; }
      const now = turn.current; const books = await onSearch(query);
      if (now === turn.current) setFound(books);
    });
  };
  const shown = all ? hits : hits.slice(0, FEW);
  const asked = query.trim().length >= 2;
  return (
    <Box aria-label="Find a book">
      <Search role="search" onSubmit={search}>
        <Field type="search" enterKeyHint="search" autoComplete="off" maxLength={120} value={query} onChange={(event: React.ChangeEvent<HTMLInputElement>) => type(event.target.value)} aria-label="Find a book by title, author or ISBN" placeholder="Title, author or ISBN" />
        <PrimaryButton type="submit" disabled={!!busy || !asked}>{busy === 'finding' ? 'Finding…' : busy === 'opening' ? 'Opening…' : 'Find'}</PrimaryButton>
      </Search>
      {asked ? <Results aria-live="polite">
        {hits.length ? <><Label>On shelves you know</Label><List>{shown.map((hit) => <Book key={hit.workId} book={hit} notes={hit.notes} onOpen={() => hit.copyId && !hit.offered ? onOpenMine(hit.copyId) : onOpenBook(hit.workId)} />)}</List>{hits.length > shown.length ? <Row type="button" style={{ display: 'block', minHeight: 48, color: theme.moss, fontWeight: 700 }} onClick={() => setAll(true)}>Show all {hits.length}</Row> : null}</> : null}
        {error ? <Wrong role="alert">{error}</Wrong> : null}
        {elsewhere?.length ? <><Label>{hits.length ? 'Other books' : 'Nobody you know has it yet. Open it to be told when they do.'}</Label><List>{elsewhere.map((book, i) => <Book key={`${book.title}${i}`} book={book} disabled={busy === 'opening'} onOpen={() => void run('opening', () => onOpenFound(book))} />)}</List></>
          : elsewhere ? <Text>{hits.length ? 'Nothing else by that name in the book catalogues.' : 'Nothing found. Try fewer words, or just the author.'}</Text>
            : !error && !busy ? <Text>{hits.length ? 'Not here? Press Find to look through every book.' : 'Not on any shelf you can see. Press Find to look through every book.'}</Text> : null}
      </Results> : null}
    </Box>
  );
}
