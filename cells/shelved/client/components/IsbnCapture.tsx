import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { AddBookInput, BookCopy, Edition, FoundBook } from '../../shared/types';
import { toIsbn } from '../../shared/books';
import { explainFailure } from '../../shared/access';
import { Field, PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { BookCover } from '../../shared/components/BookCover';
import { BrowserIsbnScanner } from '../scanner/browserScanner';
import { Dialog } from './Dialog';
import { read } from '../lib/substrate';

const Camera = styled.div`position: relative; aspect-ratio: 16/9; border-radius: 14px; overflow: hidden; background: #17251c; margin-bottom: 10px;`;
const Video = styled.video`width: 100%; height: 100%; object-fit: cover;`;
const Guide = styled.div`position: absolute; inset: 20% 12%; border: 2px solid ${theme.gold}; border-radius: 10px; box-shadow: 0 0 0 999px rgba(0,0,0,.22);`;
const Hint = styled.p`margin: 8px 0 14px; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;
const Search = styled.form`display: grid; grid-template-columns: 1fr auto; gap: 8px;`;
const Form = styled.form`display: grid; gap: 10px; margin-top: 14px;`;
const Label = styled.label`display: grid; gap: 5px; color: ${theme.quiet}; font-size: 14px;`;
const ErrorText = styled.p`margin: 10px 0; color: ${theme.clay}; font-size: 14px; line-height: 1.45;`;
const Heading = styled.h3`margin: 20px 0 4px; font: 600 18px/1.2 ${theme.serif};`;
const List = styled.ul`list-style: none; margin: 0; padding: 0;`;
const Item = styled.li`display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid ${theme.line};`;
const Name = styled.div`font: 600 16px/1.25 ${theme.serif}; overflow-wrap: anywhere;`;
const Small = styled.div`color: ${theme.quiet}; font-size: 13px; line-height: 1.4;`;
const Foot = styled.div`position: sticky; bottom: -22px; display: flex; flex-wrap: wrap; gap: 8px; margin: 14px -18px -22px; padding: 12px 18px max(22px, env(safe-area-inset-bottom)); background: ${theme.paperRaised};`;
const Tick = styled.label`display: grid; grid-template-columns: 40px minmax(0, 1fr) 24px; align-items: center; gap: 12px; min-height: 60px; padding: 9px 0; border-bottom: 1px solid ${theme.line}; cursor: pointer; & input { width: 22px; height: 22px; accent-color: ${theme.moss}; }`;

/** One book on its way to the shelf, from a scan, a search or the keyboard. */
interface Entry { key: number; title: string; book: AddBookInput; state: 'finding' | 'adding' | 'added' | 'owned' | 'unknown' | 'failed'; copy?: BookCopy; error?: string }
const said: Record<Entry['state'], string> = { finding: 'Looking it up…', adding: 'Adding…', added: 'On your shelf', owned: 'You already have this', unknown: 'Not in the catalogues', failed: '' };

const Cover = ({ book }: { book: Pick<AddBookInput, 'title' | 'coverUrl'> }): React.JSX.Element => <BookCover title={book.title} url={book.coverUrl} width={40} height={58} />;

/**
 * Filling a shelf. The sheet stays open and the camera stays on, so a pile of
 * books is one scan each; every book is saved as it is found. They start
 * private, and the last step asks once which ones to offer.
 */
export function IsbnCapture({ books, onAdd, onRemove, onLend, onClose }: { books: BookCopy[]; onAdd: (book: AddBookInput) => Promise<BookCopy>; onRemove: (id: string) => Promise<void>; onLend: (ids: string[]) => Promise<void>; /** `added` is true if any book was put on the shelf. */ onClose: (added: boolean) => void }): React.JSX.Element {
  const video = React.useRef<HTMLVideoElement>(null);
  // Where a camera is in the hand, open it at once: that is what they came for.
  const [scanning, setScanning] = React.useState(() => BrowserIsbnScanner.supported() && matchMedia('(pointer: coarse)').matches);
  const [entries, setEntries] = React.useState<Entry[]>([]);
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState<FoundBook[]>();
  const [searching, setSearching] = React.useState(false);
  const [typing, setTyping] = React.useState<{ key?: number; isbn: string; title: string; author: string }>();
  const [lending, setLending] = React.useState<Set<string>>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const next = React.useRef(0);
  /** Scanned since the sheet opened: the camera sees one barcode many times. */
  const seen = React.useRef(new Set<string>());

  const change = (key: number, patch: Partial<Entry>): void => setEntries((all) => all.map((entry) => entry.key === key ? { ...entry, ...patch } : entry));
  const start = (book: AddBookInput, state: Entry['state']): number => {
    const key = next.current++;
    setEntries((all) => [{ key, title: book.title, book, state }, ...all]);
    return key;
  };
  const add = async (key: number, book: AddBookInput): Promise<void> => {
    change(key, { book, title: book.title, state: 'adding', error: undefined });
    try { change(key, { copy: await onAdd(book), state: 'added' }); navigator.vibrate?.(60); }
    catch (err) { change(key, { state: 'failed', error: explainFailure(err) }); }
  };
  const lookUp = async (key: number, isbn: string): Promise<void> => {
    change(key, { state: 'finding', error: undefined });
    try {
      const { edition } = await read<{ edition: Edition }>('@c15r/shelved.lookup_isbn', { isbn });
      if (edition.title === 'Unknown title') change(key, { state: 'unknown' });
      else await add(key, { ...edition, isbn });
    } catch (err) {
      if (/not found in the book catalogues/.test((err as Error).message)) change(key, { state: 'unknown' });
      else change(key, { state: 'failed', error: explainFailure(err) });
    }
  };
  const byIsbn = (isbn: string): void => {
    if (seen.current.has(isbn)) return;
    seen.current.add(isbn);
    const owned = books.find((book) => toIsbn(book.isbn) === isbn);
    if (owned) { start({ ...owned, availability: 'private', note: undefined }, 'owned'); return; }
    void lookUp(start({ isbn, title: isbn, authors: [] }, 'finding'), isbn);
  };
  const scanned = React.useRef(byIsbn);
  scanned.current = byIsbn;

  React.useEffect(() => {
    if (!scanning || !video.current) return;
    const scanner = new BrowserIsbnScanner();
    void scanner.start(video.current, (code) => { const isbn = toIsbn(code); if (isbn) scanned.current(isbn); }).catch((err: Error) => {
      setScanning(false);
      setError(err.name === 'NotAllowedError' ? 'The camera is blocked for this site. You can search for books instead.' : 'The camera didn’t start. You can search for books instead.');
    });
    return () => scanner.stop();
  }, [scanning]);

  const search = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault(); setError(''); setTyping(undefined);
    const isbn = toIsbn(query);
    if (isbn) { seen.current.delete(isbn); byIsbn(isbn); setQuery(''); setFound(undefined); return; }
    if (/^[\d\sxX-]{9,}$/.test(query.trim())) { setError('That isn’t a book’s ISBN. Check the digits.'); return; }
    // The results need the room, and the phone's keyboard takes half of it.
    setSearching(true); setScanning(false); (document.activeElement as HTMLElement | null)?.blur();
    try { setFound((await read<{ books: FoundBook[] }>('@c15r/shelved.search_books', { query })).books); }
    catch (err) { setError(explainFailure(err)); }
    finally { setSearching(false); }
  };
  const pick = (book: FoundBook): void => { setFound((all) => all?.filter((other) => other !== book)); void add(start({ ...book, isbn: '' }, 'adding'), { ...book, isbn: '' }); };
  const typed = (event: React.FormEvent): void => {
    event.preventDefault();
    if (!typing?.title.trim()) return;
    const book: AddBookInput = { isbn: typing.isbn, title: typing.title.trim(), authors: typing.author.split(',').map((name) => name.trim()).filter(Boolean) };
    void add(typing.key ?? start(book, 'adding'), book);
    setTyping(undefined); setFound(undefined); setQuery('');
  };
  const undo = async (entry: Entry): Promise<void> => {
    change(entry.key, { state: 'adding' });
    try { await onRemove(entry.copy!.id); setEntries((all) => all.filter((other) => other.key !== entry.key)); seen.current.delete(entry.book.isbn); }
    catch (err) { change(entry.key, { state: 'added', error: explainFailure(err) }); }
  };

  const added = entries.filter((entry) => entry.state === 'added');
  const working = entries.some((entry) => entry.state === 'finding' || entry.state === 'adding');
  const close = (): void => onClose(added.length > 0);
  const finish = async (): Promise<void> => {
    if (!lending?.size) { close(); return; }
    setBusy(true); setError('');
    try { await onLend([...lending]); close(); }
    catch (err) { setError(explainFailure(err)); setBusy(false); }
  };

  if (lending) {
    const all = lending.size === added.length;
    const toggle = (id: string): void => setLending((now) => { const then = new Set(now); if (!then.delete(id)) then.add(id); return then; });
    return (
      <Dialog key="lend" label="Which would you lend?" title="Which would you lend?" onClose={close}>
        <Hint>Tick the ones people in your groups can ask to borrow. The rest stay private. You can change this any time from your shelf.</Hint>
        {added.length > 1 ? <QuietButton onClick={() => setLending(new Set(all ? [] : added.map((entry) => entry.copy!.id)))}>{all ? 'Untick all' : 'Tick all'}</QuietButton> : null}
        <div>{added.map((entry) => <Tick key={entry.key}><Cover book={entry.book} /><span><Name>{entry.title}</Name><Small>{entry.book.authors.join(', ')}</Small></span><input type="checkbox" checked={lending.has(entry.copy!.id)} onChange={() => toggle(entry.copy!.id)} /></Tick>)}</div>
        {error ? <ErrorText role="alert">{error}</ErrorText> : null}
        <Foot><PrimaryButton disabled={busy} onClick={() => void finish()}>{busy ? 'Saving…' : lending.size ? `Offer ${lending.size} to lend` : 'Keep them private'}</PrimaryButton></Foot>
      </Dialog>
    );
  }

  return (
    <Dialog key="add" label="Add books" title="Add books" onClose={close}>
      {scanning ? <><Camera><Video ref={video} muted playsInline /><Guide /></Camera><Hint>Point at the barcode on the back. Each book is added as it’s scanned, so just keep going.</Hint></> : null}
      <Search onSubmit={(event: React.FormEvent) => void search(event)}>
        <Field type="search" enterKeyHint="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Title, author or ISBN" placeholder="Title, author or ISBN" />
        <PrimaryButton type="submit" disabled={searching || query.trim().length < 2}>{searching ? 'Finding…' : 'Find'}</PrimaryButton>
      </Search>
      {!scanning && BrowserIsbnScanner.supported() ? <div style={{ marginTop: 10 }}><QuietButton onClick={() => { setError(''); setFound(undefined); setScanning(true); }}>Scan barcodes</QuietButton></div> : null}
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
      {found ? <>
        <Heading>{found.length ? 'Which one?' : 'Nothing found'}</Heading>
        <List>{found.map((book, i) => <Item key={`${book.title}${i}`}><Cover book={book} /><div><Name>{book.title}</Name><Small>{[book.authors.join(', '), book.publishedDate].filter(Boolean).join(' · ')}</Small></div><QuietButton aria-label={`Add ${book.title}`} onClick={() => pick(book)}>Add</QuietButton></Item>)}</List>
        {!typing ? <div style={{ marginTop: 12 }}><QuietButton onClick={() => setTyping({ isbn: '', title: query, author: '' })}>{found.length ? 'None of these: type it in' : 'Type it in'}</QuietButton></div> : null}
      </> : null}
      {typing ? <Form onSubmit={typed}>
        <Label>Title<Field autoFocus maxLength={300} value={typing.title} onChange={(event) => setTyping({ ...typing, title: event.target.value })} /></Label>
        <Label>Author<Field maxLength={200} value={typing.author} onChange={(event) => setTyping({ ...typing, author: event.target.value })} /></Label>
        <PrimaryButton type="submit" disabled={!typing.title.trim()}>Add this book</PrimaryButton>
      </Form> : null}
      {entries.length ? <div role="status" aria-live="polite">
        <Heading>{added.length ? `${added.length} added` : 'Your books'}</Heading>
        <List>{entries.map((entry) => <Item key={entry.key}><Cover book={entry.book} /><div><Name>{entry.title}</Name><Small>{entry.error || said[entry.state]}</Small></div>{
          entry.state === 'added' ? <QuietButton aria-label={`Undo ${entry.title}`} onClick={() => void undo(entry)}>Undo</QuietButton>
            : entry.state === 'owned' ? <QuietButton onClick={() => void add(entry.key, entry.book)}>Add another copy</QuietButton>
              : entry.state === 'unknown' ? <QuietButton onClick={() => { setScanning(false); setFound(undefined); setTyping({ key: entry.key, isbn: entry.book.isbn, title: '', author: '' }); }}>Type it in</QuietButton>
                : entry.state === 'failed' ? <QuietButton onClick={() => void (entry.title === entry.book.isbn ? lookUp(entry.key, entry.book.isbn) : add(entry.key, entry.book))}>Try again</QuietButton> : null
        }</Item>)}</List>
      </div> : null}
      {added.length ? <Foot><PrimaryButton disabled={working} onClick={() => { setError(''); setLending(new Set()); }}>{working ? 'Adding…' : 'Done'}</PrimaryButton></Foot> : null}
    </Dialog>
  );
}
