import { safeCover, toIsbn } from '../shared/books';
import type { Edition, FoundBook } from '../shared/types';
import { getEdition, putEdition } from './store';
import { upsertWork } from './social';


const refuse = (statusCode: number, message: string): Error => Object.assign(new Error(message), { statusCode });

const safeFetch = async (url: string, ms = 6500): Promise<Response | null> => {
  try { const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Shelved/0.2 (parc.land cell)' }, signal: AbortSignal.timeout(ms) }); return response.ok ? response : null; }
  catch { return null; }
};

async function googleEdition(isbn: string): Promise<Edition | null> {
  const response = await safeFetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}&maxResults=1`);
  if (!response) return null;
  const data = await response.json() as { items?: Array<{ volumeInfo?: { title?: string; authors?: string[]; publisher?: string; publishedDate?: string; pageCount?: number; categories?: string[]; imageLinks?: Record<string, string> } }> };
  const info = data.items?.[0]?.volumeInfo;
  if (!info?.title) return null;
  const images = info.imageLinks ?? {};
  const cover = images.extraLarge || images.large || images.medium || images.thumbnail || images.smallThumbnail;
  return {
    isbn,
    title: info.title,
    authors: info.authors ?? [],
    publisher: info.publisher,
    publishedDate: info.publishedDate,
    pages: info.pageCount || undefined,
    genres: (info.categories ?? []).flatMap((category) => category.split('/')).map((value) => value.trim()).filter(Boolean).slice(0, 6),
    coverUrl: safeCover(cover?.replace(/^http:/, 'https:')),
  };
}

/** One request brings the edition with its authors, subjects and cover. Asking
 *  for each in turn took three times as long, with a reader waiting. */
async function openLibraryEdition(isbn: string): Promise<Edition | null> {
  const response = await safeFetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, 9000);
  if (!response) return null;
  const data = (await response.json() as Record<string, { title?: string; authors?: Array<{ name?: string }>; publishers?: Array<{ name?: string }>; publish_date?: string; subjects?: Array<{ name?: string }>; number_of_pages?: number; cover?: { large?: string } } | undefined>)[`ISBN:${isbn}`];
  if (!data?.title) return null;
  let coverUrl = safeCover(data.cover?.large);
  if (!coverUrl) {
    // Another edition of the same book often has one.
    const search = await safeFetch(`https://openlibrary.org/search.json?isbn=${isbn}&fields=cover_i&limit=1`);
    const id = search ? (await search.json() as { docs?: Array<{ cover_i?: number }> }).docs?.[0]?.cover_i : undefined;
    if (id && id > 0) coverUrl = `https://covers.openlibrary.org/b/id/${id}-L.jpg`;
  }
  const names = (list?: Array<{ name?: string }>): string[] => (list ?? []).flatMap(({ name }) => name?.trim() || []);
  return {
    isbn, title: data.title.trim(), authors: names(data.authors).slice(0, 4), publisher: names(data.publishers)[0], publishedDate: data.publish_date, pages: data.number_of_pages || undefined, coverUrl,
    genres: [...new Set(names(data.subjects))].filter((subject) => subject.length < 36 && !/[:=]/.test(subject)).slice(0, 6),
  };
}

export async function lookupIsbn(raw: unknown): Promise<Edition> {
  const isbn = toIsbn(raw);
  if (!isbn) throw refuse(400, 'That isn’t a book’s ISBN. Check the digits.');
  const cached = await getEdition(isbn);
  const cacheIsRich = cached?.metadataVersion === 3 && !!cached?.genres?.length && !!cached.coverUrl && !cached.coverUrl.includes('/b/isbn/');
  if (cached && cacheIsRich) {
    const work = await upsertWork(cached);
    const enriched = { ...cached, workId: work.id };
    if (cached.workId !== work.id) await putEdition(enriched);
    return enriched;
  }

  const [google, openLibrary] = await Promise.all([googleEdition(isbn), openLibraryEdition(isbn)]);
  if (!google && !openLibrary && cached) return cached;
  if (!google && !openLibrary) throw refuse(404, 'That ISBN was not found in the book catalogues.');
  let edition: Edition = {
    metadataVersion: 3,
    isbn,
    title: google?.title || openLibrary?.title || cached?.title || 'Unknown title',
    authors: google?.authors?.length ? google.authors : openLibrary?.authors?.length ? openLibrary.authors : cached?.authors ?? [],
    publisher: google?.publisher || openLibrary?.publisher || cached?.publisher,
    publishedDate: google?.publishedDate || openLibrary?.publishedDate || cached?.publishedDate,
    pages: google?.pages || openLibrary?.pages || cached?.pages,
    genres: google?.genres?.length ? google.genres : openLibrary?.genres?.length ? openLibrary.genres : cached?.genres,
    coverUrl: google?.coverUrl || openLibrary?.coverUrl,
    // The catalogues spell titles differently, and a work is found by its title.
    // Once an ISBN belongs to a book it stays there, whichever answered today.
    workId: cached?.workId,
  };
  const work = await upsertWork(edition);
  edition = { ...edition, workId: work.id };
  await putEdition(edition);
  return edition;
}

/** By title or author, for books with no barcode to scan. */
export async function searchBooks(raw: unknown): Promise<FoundBook[]> {
  const query = typeof raw === 'string' ? raw.trim().slice(0, 120) : '';
  if (query.length < 2) throw refuse(400, 'Type a title or an author.');
  const response = await safeFetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=title,author_name,cover_i,first_publish_year,number_of_pages_median&limit=8`);
  if (response) {
    const { docs = [] } = await response.json() as { docs?: Array<{ title?: string; author_name?: string[]; cover_i?: number; first_publish_year?: number; number_of_pages_median?: number }> };
    return docs.flatMap((doc) => doc.title ? [{
      title: doc.title, authors: (doc.author_name ?? []).slice(0, 3), pages: doc.number_of_pages_median,
      publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
      coverUrl: doc.cover_i && doc.cover_i > 0 ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : undefined,
    }] : []);
  }
  const google = await safeFetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=8&printType=books`);
  if (!google) throw refuse(503, 'The book catalogues aren’t answering. Try again in a minute.');
  const { items = [] } = await google.json() as { items?: Array<{ volumeInfo?: { title?: string; authors?: string[]; publishedDate?: string; pageCount?: number; imageLinks?: Record<string, string> } }> };
  return items.flatMap(({ volumeInfo: info }) => info?.title ? [{ title: info.title, authors: (info.authors ?? []).slice(0, 3), pages: info.pageCount || undefined, publishedDate: info.publishedDate?.slice(0, 4), coverUrl: safeCover(info.imageLinks?.thumbnail?.replace(/^http:/, 'https:')) }] : []);
}
