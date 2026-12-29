/** One look through every book this reader can already see. */
import type { BookCopy, DiscoverCopy, FoundBook, RatedBook, UserBook, UserBookState } from './types';
import { toIsbn } from './books';

export interface Hit { workId: string; title: string; authors: string[]; coverUrl?: string; /** The reader's own copy, if they have one. */ copyId?: string; /** Someone else is offering it. */ offered?: boolean; /** What is known of it, nearest first. */ notes: string[] }

const words = (text: string): string[] => text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** The same book however a catalogue writes it: no subtitle, no leading "The". */
export const sameBook = (book: Pick<FoundBook, 'title' | 'authors'>): string => `${words(book.title.split(/[:(]/)[0]).filter((word, i) => i > 0 || !['the', 'a', 'an'].includes(word)).join(' ')}|${words(book.authors[0] ?? '').pop() ?? ''}`;

const lives: Partial<Record<UserBookState, string>> = { want: 'You want to read it', reading: 'You’re reading it', read: 'You’ve read it' };
const names = (all: string[]): string => { const some = [...new Set(all)]; return some.length > 2 ? `${some[0]} and ${some.length - 1} others` : some.join(' and '); };

export function findBooks(query: string, { mine, offered, rated, reading }: { mine: BookCopy[]; offered: DiscoverCopy[]; rated: RatedBook[]; reading: UserBook[] }): Hit[] {
  const asked = words(query); const isbn = toIsbn(query);
  if (!isbn && query.trim().length < 2) return [];
  const wanted = (book: { title: string; authors: string[]; isbn?: string }): boolean => {
    if (isbn) return !!book.isbn && toIsbn(book.isbn) === isbn;
    const has = words(`${book.title} ${book.authors.join(' ')}`);
    return !!asked.length && asked.every((word) => has.some((one) => one.startsWith(word)));
  };
  const hits = new Map<string, Hit>(); const near = new Map<string, number>();
  const note = (workId: string | undefined, book: Pick<FoundBook, 'title' | 'authors' | 'coverUrl'>, text: string | undefined, rank: number): void => {
    if (!workId) return;
    const hit = hits.get(workId) ?? { workId, title: book.title, authors: book.authors, coverUrl: book.coverUrl, notes: [] };
    if (text) hit.notes.push(text);
    hit.coverUrl ??= book.coverUrl; hits.set(workId, hit); near.set(workId, Math.min(near.get(workId) ?? 9, rank));
  };
  for (const book of mine.filter(wanted)) if (!book.workId || !hits.get(book.workId)?.copyId) { note(book.workId, book, 'On your shelf', 1); const hit = hits.get(book.workId ?? ''); if (hit) hit.copyId = book.id; }
  const offers = new Map<string, DiscoverCopy[]>();
  for (const copy of offered.filter(wanted)) if (copy.workId) offers.set(copy.workId, [...(offers.get(copy.workId) ?? []), copy]);
  for (const [workId, copies] of offers) { note(workId, copies[0], `On ${names(copies.map((copy) => copy.shelfLabel))}`, 0); hits.get(workId)!.offered = true; }
  for (const book of rated) if (wanted(book) || hits.has(book.workId)) note(book.workId, book, `Rated by ${names(book.ratings.map((one) => one.name))}`, 2);
  for (const { workId, state, work } of reading) if (hits.has(workId) || (lives[state] && wanted(work))) note(workId, work, lives[state], 3);
  return [...hits.values()].sort((a, b) => near.get(a.workId)! - near.get(b.workId)! || a.title.localeCompare(b.title));
}
