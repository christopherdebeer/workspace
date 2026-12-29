import { createHash, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, type BatchWriteCommandInput, type QueryCommandInput } from '@aws-sdk/lib-dynamodb';
import type { AvailabilityNotification, BookCopy, DiscoverCopy, Edition, PeerRating, PublicBookView, PublicProfile, RatedBook, ReaderView, UserBook, UserBookState, Work } from '../shared/types';
import { safeCover, text } from '../shared/books';
import { shelvesForVisitors } from '../shared/shelves';
import { circleOf } from './groups';
import { getShelves } from './shelves';

const TABLE = process.env.TABLE_NAME ?? '';
const OWNER = process.env.CELL_OWNER ?? 'c15r';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const userPk = (caller: string): string => `USER#${caller}`;
export const profileIdFor = (caller: string): string => createHash('sha256').update(caller).digest('hex').slice(0, 12);
export const workIdFor = (edition: Pick<Edition, 'title' | 'authors'>): string => `w_${createHash('sha256').update(`${edition.title.trim().toLowerCase()}|${(edition.authors[0] ?? '').trim().toLowerCase()}`).digest('hex').slice(0, 16)}`;

/** Write the shared catalogue entry. For catalogue lookups ONLY: everyone sees
 *  a work, so nothing a reader typed about their own copy may reach it. */
export async function upsertWork(edition: Edition): Promise<Work> {
  const id = edition.workId || workIdFor(edition);
  const current = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'CATALOG', sk: `WORK#${id}` } }));
  const previous = current.Item?.value as Work | undefined;
  const work: Work = {
    id,
    title: edition.title,
    authors: edition.authors,
    coverUrl: edition.coverUrl || previous?.coverUrl,
    genres: edition.genres?.length ? edition.genres : previous?.genres,
    firstPublished: edition.publishedDate || previous?.firstPublished,
    editionIsbns: Array.from(new Set([...(previous?.editionIsbns ?? []), edition.isbn])),
  };
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'CATALOG', sk: `WORK#${id}`, entity: 'work', value: work } }));
  return work;
}

/**
 * The work a reader's copy belongs to: found, or started if nobody has one.
 *
 * An existing work is never touched. This was `upsertWork`, so retitling your
 * own copy retitled the book for every reader.
 */
export async function ensureWork(edition: Edition, workId?: string): Promise<Work> {
  const id = workId || workIdFor(edition);
  const Key = { pk: 'CATALOG', sk: `WORK#${id}` };
  const read = async (): Promise<Work | undefined> => (await ddb.send(new GetCommand({ TableName: TABLE, Key }))).Item?.value as Work | undefined;
  const existing = await read();
  if (existing) return existing;
  const work: Work = { id, title: edition.title, authors: edition.authors, coverUrl: safeCover(edition.coverUrl), genres: edition.genres, firstPublished: edition.publishedDate, editionIsbns: edition.isbn ? [edition.isbn] : [] };
  try {
    await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...Key, entity: 'work', value: work }, ConditionExpression: 'attribute_not_exists(pk)' }));
    return work;
  } catch (err) {
    if ((err as Error).name !== 'ConditionalCheckFailedException') throw err;
    return (await read()) ?? work;
  }
}

/** A book, and the copies this reader could ask for. Signed out, just the book. */
export async function getPublicBook(workId: string, caller?: string | null): Promise<PublicBookView | null> {
  const [workResult, copyRows, userResult, circle] = await Promise.all([
    ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'CATALOG', sk: `WORK#${workId}` } })),
    queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :copy)', ExpressionAttributeValues: { ':pk': `WORK#${workId}`, ':copy': 'COPY#' } }),
    caller ? ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: `USERBOOK#${workId}` } })) : Promise.resolve({}),
    caller ? circleOf(caller) : undefined,
  ]);
  const work = workResult.Item?.value as Work | undefined;
  if (!work) return null;
  const [copies, ratings] = await Promise.all([
    withNames(copyRows.map((row) => row.value as DiscoverCopy).filter((copy) => circle?.has(copy.shelfId))),
    caller && circle ? friendsRatings([...circle.keys()].filter((id) => id !== profileIdFor(caller)), workId) : [],
  ]);
  return { work, copies, ratings: ratings[0]?.ratings ?? [], userBook: (userResult as { Item?: { value?: UserBook } }).Item?.value };
}

export async function ensureProfile(caller: string): Promise<PublicProfile> {
  const existing = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: 'PROFILE' } }));
  if (existing.Item?.value) return existing.Item.value as PublicProfile;
  const id = profileIdFor(caller);
  const profile: PublicProfile = { id, handle: caller, displayName: caller === OWNER ? 'Chris' : caller, joinedAt: new Date().toISOString() };
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: 'PROFILE', entity: 'private-profile', value: profile } } },
    { Put: { TableName: TABLE, Item: { pk: 'PROFILES', sk: `PROFILE#${id}`, entity: 'public-profile', ownerId: caller, value: profile } } },
  ] }));
  return profile;
}

/** On unless the reader turned them off. */
export async function wantsLoanEmails(caller: string): Promise<boolean> {
  const row = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: 'SETTINGS' } }));
  return (row.Item?.value as { loanEmails?: boolean } | undefined)?.loanEmails !== false;
}

export async function setLoanEmails(caller: string, loanEmails: boolean): Promise<void> {
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: userPk(caller), sk: 'SETTINGS', entity: 'settings', value: { loanEmails } } }));
}

export async function updateProfile(caller: string, patch: Partial<Pick<PublicProfile, 'displayName' | 'bio' | 'location' | 'favouriteGenres'>>): Promise<PublicProfile> {
  const current = await ensureProfile(caller);
  const next: PublicProfile = {
    ...current, handle: caller,
    // Left out means leave alone; sent empty means clear.
    displayName: patch.displayName === undefined ? current.displayName : text(patch.displayName, 60) || caller,
    ...(patch.bio !== undefined ? { bio: patch.bio.trim().slice(0, 280) || undefined } : {}),
    ...(patch.location !== undefined ? { location: text(patch.location, 80) } : {}),
    ...(patch.favouriteGenres !== undefined ? { favouriteGenres: patch.favouriteGenres.flatMap((genre) => text(genre, 40) ?? []).slice(0, 8) } : {}),
  };
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: 'PROFILE', entity: 'private-profile', value: next } } },
    { Put: { TableName: TABLE, Item: { pk: 'PROFILES', sk: `PROFILE#${next.id}`, entity: 'public-profile', ownerId: caller, value: next } } },
  ] }));
  return next;
}

export const listOffered = async (): Promise<DiscoverCopy[]> => (await queryAll({ KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'DISCOVER' } })).map((row) => row.value as DiscoverCopy);
const shelfOf = (profile: PublicProfile): string => `${profile.displayName}’s shelf`;

/** Profiles as they are now, by id. The copies kept elsewhere may hold an old name. */
export async function currentProfiles(ids: string[]): Promise<Map<string, PublicProfile>> {
  const rows = await Promise.all([...new Set(ids)].map((id) => ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'PROFILES', sk: `PROFILE#${id}` } }))));
  return new Map(rows.flatMap((row) => row.Item?.value ? [row.Item.value as PublicProfile] : []).map((profile) => [profile.id, profile]));
}

/** Books on offer, under the name their owner goes by today. */
export async function withNames(copies: DiscoverCopy[]): Promise<DiscoverCopy[]> {
  const people = await currentProfiles(copies.map((copy) => copy.shelfId));
  return copies.map((copy) => { const owner = people.get(copy.shelfId); return owner ? { ...copy, shelfLabel: shelfOf(owner) } : copy; });
}

/** On unless the reader turned them off. A row of its own, so that saving one
 *  choice can never undo another. */
const photoChoice = (caller: string) => ({ pk: userPk(caller), sk: 'SETTINGS#PHOTOS' });
export async function showsPhotos(caller: string): Promise<boolean> {
  const row = await ddb.send(new GetCommand({ TableName: TABLE, Key: photoChoice(caller) }));
  return (row.Item?.value as { show?: boolean } | undefined)?.show !== false;
}
export async function setShowPhotos(caller: string, show: boolean): Promise<void> {
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...photoChoice(caller), entity: 'settings', value: { show } } }));
}

export async function ownerOf(profileId: string): Promise<string | undefined> {
  return (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'PROFILES', sk: `PROFILE#${profileId}` } }))).Item?.ownerId as string | undefined;
}

/** The photos of a reader's books that others may see, by book. */
async function shownPhotos(ownerId: string): Promise<Map<string, BookCopy['photos']>> {
  if (!(await showsPhotos(ownerId))) return new Map();
  const rows = await queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :copy)', ExpressionAttributeValues: { ':pk': userPk(ownerId), ':copy': 'COPY#' } });
  return new Map(rows.map((row) => row.value as BookCopy).map((copy) => [copy.id, Object.fromEntries(Object.entries(copy.photos ?? {}).filter(([, ref]) => ref.shown).map(([kind, { id, ratio }]) => [kind, { id, ratio }]))]));
}

/** A reader's page, for people in a group with them: see `shelvesForVisitors`. */
export async function getReader(profileId: string, caller: string): Promise<ReaderView | null> {
  if (!(await circleOf(caller)).has(profileId)) return null;
  const [row, onOffer] = await Promise.all([
    ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'PROFILES', sk: `PROFILE#${profileId}` } })),
    listOffered(),
  ]);
  const profile = row.Item?.value as PublicProfile | undefined;
  if (!profile) return null;
  const books = onOffer.filter((book) => book.shelfId === profileId).map((book) => ({ ...book, shelfLabel: shelfOf(profile) }));
  // Their order is a nicety: without it the books still stand in a row.
  // So are their photos.
  const ownerId = row.Item?.ownerId as string | undefined;
  const [layout, photos, rated] = await Promise.all([ownerId && getShelves(ownerId).catch(() => undefined), ownerId && shownPhotos(ownerId).catch(() => undefined), friendsRatings([profileId]).catch(() => [])]);
  return { profile, books: books.map((book) => ({ ...book, photos: photos ? photos.get(book.id) : undefined })), rated, ...shelvesForVisitors(layout || undefined, books) };
}

/** Every row, however many pages DynamoDB splits them into. */
export async function queryAll(input: Omit<QueryCommandInput, 'TableName' | 'Limit'>): Promise<Array<Record<string, unknown>>> {
  const rows: Array<Record<string, unknown>> = [];
  let ExclusiveStartKey: QueryCommandInput['ExclusiveStartKey'];
  do {
    const page = await ddb.send(new QueryCommand({ ...input, TableName: TABLE, ExclusiveStartKey }));
    rows.push(...(page.Items ?? []));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return rows;
}

/**
 * Ratings are kept apart from the rest of a reading life, which is private.
 * One row for each book a reader has rated, under their profile id; it goes
 * when the rating does. Read only for people the caller shares a group with.
 */
const ratingKey = (profileId: string, workId: string) => ({ pk: `RATED#${profileId}`, sk: `WORK#${workId}` });
interface StoredRating extends Omit<RatedBook, 'ratings'> { rating: number; at: string }

/** What these readers rated, one entry a book, best first; or just one book. */
async function friendsRatings(profileIds: string[], workId?: string): Promise<RatedBook[]> {
  const [people, ...rows] = await Promise.all([
    currentProfiles(profileIds),
    ...profileIds.map((id) => workId
      ? ddb.send(new GetCommand({ TableName: TABLE, Key: ratingKey(id, workId) })).then(({ Item }) => Item ? [Item] : [])
      : queryAll({ KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': `RATED#${id}` } })),
  ]);
  const books = new Map<string, RatedBook>();
  profileIds.forEach((profileId, i) => {
    for (const row of rows[i] as Array<Record<string, unknown>>) {
      const { rating, at, ...book } = row.value as StoredRating;
      const entry = books.get(book.workId) ?? { ...book, ratings: [] };
      entry.ratings.push({ profileId, name: people.get(profileId)?.displayName ?? 'A reader', rating, at } satisfies PeerRating);
      books.set(book.workId, entry);
    }
  });
  const latest = (book: RatedBook) => book.ratings.reduce((max, { at }) => at > max ? at : max, '');
  const average = (book: RatedBook) => book.ratings.reduce((sum, { rating }) => sum + rating, 0) / book.ratings.length;
  for (const book of books.values()) book.ratings.sort((a, b) => b.rating - a.rating || b.at.localeCompare(a.at));
  return [...books.values()].sort((a, b) => average(b) - average(a) || b.ratings.length - a.ratings.length || latest(b).localeCompare(latest(a)));
}

/** What people in this reader's groups have read and rated. */
export async function ratingsFor(caller: string): Promise<RatedBook[]> {
  const me = profileIdFor(caller);
  return friendsRatings([...(await circleOf(caller)).keys()].filter((id) => id !== me));
}

/** Rate a book out of five, which says they have read it. Zero takes it back. */
export async function rateBook(caller: string, workId: string, rating: number): Promise<UserBook> {
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) throw Object.assign(new Error('a rating is a whole number from 1 to 5, or 0 to take it back'), { statusCode: 400 });
  if (rating) return setUserBook(caller, workId, 'read', rating);
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: `USERBOOK#${workId}` } }));
  return setUserBook(caller, workId, (Item?.value as UserBook | undefined)?.state ?? 'read', 0);
}

/**
 * Where a reader is with one book. The only place that is written.
 *
 * `rating` left out keeps the one they gave, for as long as they have read it.
 */
export async function setUserBook(caller: string, workId: string, state: UserBookState, rating?: number): Promise<UserBook> {
  const profile = await ensureProfile(caller);
  const workResult = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'CATALOG', sk: `WORK#${workId}` } }));
  const work = workResult.Item?.value as Work | undefined;
  if (!work) throw Object.assign(new Error('book not found'), { statusCode: 404 });
  const current = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: `USERBOOK#${workId}` } }));
  const stamp = new Date().toISOString();
  const before = current.Item?.value as UserBook | undefined;
  const stars = state === 'read' || state === 'reading' ? rating ?? before?.rating : 0;
  const userBook: UserBook = { workId, state, ...(stars ? { rating: stars } : {}), work, createdAt: before?.createdAt ?? stamp, updatedAt: stamp };
  const key = ratingKey(profile.id, workId);
  const shared = stars
    ? [{ Put: { TableName: TABLE, Item: { ...key, entity: 'rating', value: { workId, title: work.title, authors: work.authors, coverUrl: work.coverUrl, rating: stars, at: stamp } satisfies StoredRating } } }]
    : before?.rating ? [{ Delete: { TableName: TABLE, Key: key } }] : [];
  const watch = state === 'want'
    ? { Put: { TableName: TABLE, Item: { pk: `WATCH#${workId}`, sk: `USER#${caller}`, entity: 'availability-watch', userId: caller } } }
    : { Delete: { TableName: TABLE, Key: { pk: `WATCH#${workId}`, sk: `USER#${caller}` } } };
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: `USERBOOK#${workId}`, entity: 'user-book', value: userBook } } },
    // Reading life is private. It used to be mirrored under the public profile,
    // which published books marked "Just me"; clear any copy left from then.
    { Delete: { TableName: TABLE, Key: { pk: `PROFILE#${profile.id}`, sk: `USERBOOK#${workId}` } } },
    watch,
    ...shared,
  ] }));
  return userBook;
}

/** The book has reached them, so stop looking out for a copy. */
export async function inHand(account: string, workId: string): Promise<void> {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(account), sk: `USERBOOK#${workId}` } }));
  if ((Item?.value as UserBook | undefined)?.state === 'want') await setUserBook(account, workId, 'unread');
}

export async function forgetUserBook(caller: string, workId: string): Promise<void> {
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Delete: { TableName: TABLE, Key: { pk: userPk(caller), sk: `USERBOOK#${workId}` } } },
    { Delete: { TableName: TABLE, Key: { pk: `WATCH#${workId}`, sk: `USER#${caller}` } } },
    { Delete: { TableName: TABLE, Key: ratingKey(profileIdFor(caller), workId) } },
  ] }));
}

export async function listUserBooks(caller: string): Promise<UserBook[]> {
  const rows = await queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': 'USERBOOK#' } });
  return rows.map((row) => row.value as UserBook).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Tell the owner's groups, or those in them waiting for it, that a copy is free.
 *
 * Runs after the change that freed it has been saved, so a failure here is
 * logged and never reported as that change failing.
 */
export async function notifyAvailability(book: DiscoverCopy, except?: string): Promise<void> {
  if (!book.workId) return;
  try {
    const ownerId = await ownerOf(book.shelfId);
    const circle = new Set(ownerId ? (await circleOf(ownerId)).values() : []);
    const watchers = await queryAll({ KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': `WATCH#${book.workId}` } });
    const createdAt = new Date().toISOString();
    const requests = watchers.flatMap((watcher) => {
      const userId = watcher.userId as string | undefined;
      if (!userId || !circle.has(userId) || userId === except || profileIdFor(userId) === book.shelfId) return [];
      const notice: AvailabilityNotification = { id: randomUUID(), type: 'available', workId: book.workId!, copyId: book.id, title: book.title, coverUrl: book.coverUrl, shelfLabel: book.shelfLabel, read: false, createdAt };
      return [{ PutRequest: { Item: { pk: userPk(userId), sk: `NOTICE#${book.workId}#${book.id}`, entity: 'notification', value: notice } } }];
    });
    // 25 is the most one batch may hold, and a busy table can hand some back.
    for (let at = 0; at < requests.length; at += 25) {
      let batch: NonNullable<BatchWriteCommandInput['RequestItems']> = { [TABLE]: requests.slice(at, at + 25) };
      for (let attempt = 0; batch[TABLE]?.length; attempt++) {
        if (attempt === 5) throw new Error(`${batch[TABLE].length} readers were not told`);
        if (attempt) await new Promise((done) => setTimeout(done, 50 * 2 ** attempt));
        batch = (await ddb.send(new BatchWriteCommand({ RequestItems: batch }))).UnprocessedItems ?? {};
      }
    }
  } catch (err) {
    console.error('[shelved] could not tell waiting readers', (err as Error).message);
  }
}

export async function listNotifications(caller: string): Promise<AvailabilityNotification[]> {
  const notices = (await queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': 'NOTICE#' } })).map((row) => row.value as AvailabilityNotification);
  if (!notices.length) return [];
  // Said when it was true. Only worth repeating while it still is.
  const [circle, offers] = await Promise.all([circleOf(caller), Promise.all(notices.map((notice) => ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'DISCOVER', sk: `COPY#${notice.copyId}` } }))))]);
  return notices.filter((_, i) => { const offer = offers[i].Item?.value as DiscoverCopy | undefined; return offer && circle.has(offer.shelfId); }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markNotificationRead(caller: string, workId: string, copyId: string): Promise<void> {
  const key = { pk: userPk(caller), sk: `NOTICE#${workId}#${copyId}` };
  const current = await ddb.send(new GetCommand({ TableName: TABLE, Key: key }));
  if (!current.Item?.value) return;
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...current.Item, value: { ...(current.Item.value as AvailabilityNotification), read: true } } }));
}

/** What other people in this reader's groups are offering, best matches first. */
export async function browseFor(caller: string): Promise<DiscoverCopy[]> {
  const [offered, circle, userBooks] = await Promise.all([
    listOffered(),
    circleOf(caller),
    listUserBooks(caller),
  ]);
  const wants = new Set(userBooks.filter((book) => book.state === 'want').map((book) => book.workId));
  const taste = new Set(userBooks.filter((book) => book.state === 'read').flatMap((book) => book.work.genres ?? []));
  const me = profileIdFor(caller);
  const ranked = offered.filter((book) => book.shelfId !== me && circle.has(book.shelfId)).sort((a, b) => {
    const score = (book: DiscoverCopy) => (book.workId && wants.has(book.workId) ? 100 : 0) + (book.genres?.some((genre) => taste.has(genre)) ? 10 : 0);
    return score(b) - score(a) || b.addedAt.localeCompare(a.addedAt);
  });
  return withNames(ranked);
}
