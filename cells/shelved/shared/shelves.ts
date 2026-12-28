/**
 * Where a reader's books stand: named shelves, in order, spine out unless they
 * say otherwise. It is about the room, not the book, so it is one record per
 * reader and never on the copies, which other readers can partly see.
 */
import type { BookCopy, DiscoverCopy, Pose, ReaderView, ShelfLayout } from './types';

export const FIRST_SHELF = { id: 'first', name: 'My books' };

/** What to draw: every owned book exactly once, and nothing that has gone.
 *  A book with no place yet arrives at the end of the first shelf. */
export function arrange(layout: ShelfLayout | undefined, books: Array<Pick<BookCopy, 'id'>>): ShelfLayout {
  const left = new Set(books.map((book) => book.id));
  const saved = layout?.shelves.length ? layout.shelves : [{ ...FIRST_SHELF, books: [] }];
  const shelves = saved.map((shelf) => ({ ...shelf, books: shelf.books.filter((id) => left.delete(id)) }));
  // Oldest first, so a run of new books lands in the order it was added.
  shelves[0].books.push(...books.filter((book) => left.has(book.id)).map((book) => book.id).reverse());
  return { version: layout?.version ?? 0, shelves, pose: layout?.pose ?? {} };
}

/** Put a book on a shelf, before another book or at the end. */
export function place(layout: ShelfLayout, id: string, shelfId: string, before?: string): ShelfLayout {
  const shelves = layout.shelves.map((shelf) => {
    const books = shelf.books.filter((other) => other !== id);
    if (shelf.id === shelfId) {
      const at = before ? books.indexOf(before) : -1;
      books.splice(at < 0 ? books.length : at, 0, id);
    }
    return { ...shelf, books };
  });
  return { ...layout, shelves };
}

export function turn(layout: ShelfLayout, id: string, pose: Pose): ShelfLayout {
  const { [id]: _was, ...rest } = layout.pose;
  return { ...layout, pose: pose === 'spine' ? rest : { ...rest, [id]: pose } };
}

/** The same shelves as a visitor may see them: just the books on offer, closed
 *  up, with no trace of the names, the empty shelves or anything held back. */
export function shelvesForVisitors(layout: ShelfLayout | undefined, onOffer: DiscoverCopy[]): Pick<ReaderView, 'shelves' | 'pose'> {
  const arranged = arrange(layout, [...onOffer].sort((a, b) => b.addedAt.localeCompare(a.addedAt)));
  const seen = new Set(onOffer.map((book) => book.id));
  return {
    shelves: arranged.shelves.filter((shelf) => shelf.books.length).map((shelf) => ({ books: shelf.books })),
    pose: Object.fromEntries(Object.entries(arranged.pose).filter(([id]) => seen.has(id))),
  };
}

/** Only what a layout may hold, however it was sent. */
export function cleanLayout(raw: unknown): ShelfLayout {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<ShelfLayout>;
  if (!Array.isArray(input.shelves) || !input.shelves.length) throw new Error('at least one shelf is required');
  const isId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
  const placed = new Set<string>();
  const shelfIds = new Set<string>();
  const shelves = input.shelves.slice(0, 60).map((shelf) => {
    if (!isId(shelf?.id) || shelfIds.has(shelf.id)) throw new Error('invalid shelf id');
    shelfIds.add(shelf.id);
    const books = (Array.isArray(shelf.books) ? shelf.books : []).filter((id) => isId(id) && placed.size < 5000 && !placed.has(id) && !!placed.add(id));
    return { id: shelf.id, name: String(shelf.name ?? '').trim().slice(0, 40) || 'Shelf', books };
  });
  const pose = Object.fromEntries(Object.entries(input.pose ?? {}).filter(([id, value]) => placed.has(id) && (value === 'face' || value === 'flat')));
  return { version: Number.isInteger(input.version) ? input.version! : 0, shelves, pose };
}
