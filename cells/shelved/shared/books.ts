/** What may be stored about a book, whoever sends it. A copy on offer is drawn
 *  in strangers' browsers, so nothing in it may be larger or odder than a book. */
import type { BookCopy } from './types';

/** Covers come from the catalogues we look books up in. Any other address could
 *  be someone's own server, told each time a person looks at the book. */
export const safeCover = (url: unknown): string | undefined =>
  typeof url === 'string' && url.length < 500 && /^https:\/\/(covers\.openlibrary\.org\/b\/|books\.google\.com\/books\/content\?|books\.google\.com\/books\/publisher\/content)/.test(url) ? url : undefined;

export const text = (value: unknown, max: number): string | undefined => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '') || undefined;
const list = (value: unknown, count: number, max: number): string[] | undefined => Array.isArray(value) ? value.flatMap((item) => text(item, max) ?? []).slice(0, count) : undefined;
const conditions: unknown[] = ['new', 'very-good', 'good', 'fair'];

/** Only the parts that were sent, and only if they make sense. */
export function cleanBook(raw: Record<string, unknown>): Partial<BookCopy> {
  const pages = Math.round(Number(raw.pages));
  const fields: Partial<BookCopy> = {
    title: text(raw.title, 300), authors: list(raw.authors, 12, 120), genres: list(raw.genres, 8, 60),
    coverUrl: safeCover(raw.coverUrl), publisher: text(raw.publisher, 200), publishedDate: text(raw.publishedDate, 40),
    pages: pages > 0 && pages < 20000 ? pages : undefined,
    condition: conditions.includes(raw.condition) ? raw.condition as BookCopy['condition'] : undefined,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 1000) : undefined,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

const checks = (digits: string): boolean => {
  if (/^\d{13}$/.test(digits)) return [...digits].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  return /^\d{9}[\dX]$/.test(digits) && [...digits].reduce((sum, d, i) => sum + (d === 'X' ? 10 : Number(d)) * (10 - i), 0) % 11 === 0;
};

/** The 13 digits, from either length, or nothing if this is not a book's
 *  number. A book's back often has a second barcode, which is its price. */
export function toIsbn(raw: unknown): string | undefined {
  const digits = typeof raw === 'string' ? raw.toUpperCase().replace(/[^0-9X]/g, '') : '';
  if (!checks(digits)) return undefined;
  if (digits.length === 13) return /^97[89]/.test(digits) ? digits : undefined;
  const stem = `978${digits.slice(0, 9)}`;
  return stem + (10 - [...stem].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10) % 10;
}
