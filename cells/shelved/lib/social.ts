import { createHash, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, type BatchWriteCommandInput, type QueryCommandInput } from '@aws-sdk/lib-dynamodb';
import type { AvailabilityNotification, BookCopy, DiscoverCopy, Edition, PublicBookView, PublicProfile, ReaderView, SocialGraph, UserBook, UserBookState, Work } from '../shared/types';
import { shelvesForVisitors } from '../shared/shelves';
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
 * own copy retitled the book for every reader. A work started here carries no
 * cover, since that would be a reader-chosen URL loaded in everyone's browser;
 * the next ISBN lookup fills it in.
 */
export async function ensureWork(edition: Edition, workId?: string): Promise<Work> {
  const id = workId || workIdFor(edition);
  const Key = { pk: 'CATALOG', sk: `WORK#${id}` };
  const read = async (): Promise<Work | undefined> => (await ddb.send(new GetCommand({ TableName: TABLE, Key }))).Item?.value as Work | undefined;
  const existing = await read();
  if (existing) return existing;
  const work: Work = { id, title: edition.title, authors: edition.authors, genres: edition.genres, firstPublished: edition.publishedDate, editionIsbns: [edition.isbn] };
  try {
    await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...Key, entity: 'work', value: work }, ConditionExpression: 'attribute_not_exists(pk)' }));
    return work;
  } catch (err) {
    if ((err as Error).name !== 'ConditionalCheckFailedException') throw err;
    return (await read()) ?? work;
  }
}

export async function getPublicBook(workId: string, caller?: string | null): Promise<PublicBookView | null> {
  const [workResult, copiesResult, userResult] = await Promise.all([
    ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'CATALOG', sk: `WORK#${workId}` } })),
    ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :copy)', ExpressionAttributeValues: { ':pk': `WORK#${workId}`, ':copy': 'COPY#' } })),
    caller ? ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: `USERBOOK#${workId}` } })) : Promise.resolve({}),
  ]);
  const work = workResult.Item?.value as Work | undefined;
  if (!work) return null;
  return { work, copies: (copiesResult.Items ?? []).map((row) => row.value as DiscoverCopy), userBook: (userResult as { Item?: { value?: UserBook } }).Item?.value };
}

export async function ensureProfile(caller: string): Promise<PublicProfile> {
  const existing = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: 'PROFILE' } }));
  if (existing.Item?.value) return existing.Item.value as PublicProfile;
  const id = profileIdFor(caller);
  const profile: PublicProfile = { id, handle: caller === OWNER ? 'c15r' : `reader-${id.slice(0, 6)}`, displayName: caller === OWNER ? 'Chris' : 'A reader', joinedAt: new Date().toISOString() };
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

export async function updateProfile(caller: string, patch: Partial<Pick<PublicProfile, 'handle' | 'displayName' | 'bio' | 'location' | 'favouriteGenres'>>): Promise<PublicProfile> {
  const current = await ensureProfile(caller);
  const cleanHandle = patch.handle?.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 28);
  const next: PublicProfile = { ...current, handle: cleanHandle || current.handle, displayName: patch.displayName?.trim().slice(0, 60) || current.displayName, bio: patch.bio?.trim().slice(0, 280) || undefined, location: patch.location?.trim().slice(0, 80) || undefined, favouriteGenres: patch.favouriteGenres?.map((value) => value.trim()).filter(Boolean).slice(0, 8) };
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: 'PROFILE', entity: 'private-profile', value: next } } },
    { Put: { TableName: TABLE, Item: { pk: 'PROFILES', sk: `PROFILE#${next.id}`, entity: 'public-profile', ownerId: caller, value: next } } },
  ] }));
  return next;
}

export async function listProfiles(): Promise<PublicProfile[]> {
  const result = await ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'PROFILES' } }));
  return (result.Items ?? []).map((row) => row.value as PublicProfile);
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

/** A reader's page, which anyone may open: see `shelvesForVisitors`. */
export async function getProfile(profileId: string): Promise<ReaderView | null> {
  const [row, onOffer] = await Promise.all([
    ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'PROFILES', sk: `PROFILE#${profileId}` } })),
    queryAll({ KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'DISCOVER' } }),
  ]);
  const profile = row.Item?.value as PublicProfile | undefined;
  if (!profile) return null;
  const books = onOffer.map((item) => item.value as DiscoverCopy).filter((book) => book.shelfId === profileId);
  // Their order is a nicety: without it the books still stand in a row.
  // So are their photos.
  const ownerId = row.Item?.ownerId as string | undefined;
  const [layout, photos] = ownerId ? await Promise.all([getShelves(ownerId).catch(() => undefined), shownPhotos(ownerId).catch(() => undefined)]) : [];
  return { profile, books: books.map((book) => ({ ...book, photos: photos?.get(book.id) })), ...shelvesForVisitors(layout, books) };
}

export async function followProfile(caller: string, targetProfileId: string): Promise<void> {
  const me = await ensureProfile(caller);
  const target = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'PROFILES', sk: `PROFILE#${targetProfileId}` } }));
  const profile = target.Item?.value as PublicProfile | undefined;
  if (!profile || !target.Item?.ownerId) throw Object.assign(new Error('reader not found'), { statusCode: 404 });
  if (profile.id === me.id) throw new Error('you cannot follow yourself');
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: `FOLLOWING#${profile.id}`, entity: 'following', value: profile } } },
    { Put: { TableName: TABLE, Item: { pk: `PROFILE#${profile.id}`, sk: `FOLLOWER#${me.id}`, entity: 'follower', value: me } } },
  ] }));
}

export async function unfollowProfile(caller: string, targetProfileId: string): Promise<void> {
  const me = await ensureProfile(caller);
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Delete: { TableName: TABLE, Key: { pk: userPk(caller), sk: `FOLLOWING#${targetProfileId}` } } },
    { Delete: { TableName: TABLE, Key: { pk: `PROFILE#${targetProfileId}`, sk: `FOLLOWER#${me.id}` } } },
  ] }));
}

export async function socialGraph(caller: string): Promise<SocialGraph> {
  const profile = await ensureProfile(caller);
  const query = (pk: string, prefix: string) => ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': pk, ':prefix': prefix } }));
  const [following, followers] = await Promise.all([query(userPk(caller), 'FOLLOWING#'), query(`PROFILE#${profile.id}`, 'FOLLOWER#')]);
  return { profile, following: (following.Items ?? []).map((row) => row.value as PublicProfile), followers: (followers.Items ?? []).map((row) => row.value as PublicProfile) };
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

/** Where a reader is with one book. The only place that is written. */
export async function setUserBook(caller: string, workId: string, state: UserBookState): Promise<UserBook> {
  const profile = await ensureProfile(caller);
  const workResult = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'CATALOG', sk: `WORK#${workId}` } }));
  const work = workResult.Item?.value as Work | undefined;
  if (!work) throw Object.assign(new Error('book not found'), { statusCode: 404 });
  const current = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: `USERBOOK#${workId}` } }));
  const stamp = new Date().toISOString();
  const userBook: UserBook = { workId, state, work, createdAt: (current.Item?.value as UserBook | undefined)?.createdAt ?? stamp, updatedAt: stamp };
  const watch = state === 'want'
    ? { Put: { TableName: TABLE, Item: { pk: `WATCH#${workId}`, sk: `USER#${caller}`, entity: 'availability-watch', userId: caller } } }
    : { Delete: { TableName: TABLE, Key: { pk: `WATCH#${workId}`, sk: `USER#${caller}` } } };
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: `USERBOOK#${workId}`, entity: 'user-book', value: userBook } } },
    // Reading life is private. It used to be mirrored under the public profile,
    // which published books marked "Just me"; clear any copy left from then.
    { Delete: { TableName: TABLE, Key: { pk: `PROFILE#${profile.id}`, sk: `USERBOOK#${workId}` } } },
    watch,
  ] }));
  return userBook;
}

export async function listUserBooks(caller: string): Promise<UserBook[]> {
  const rows = await queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': 'USERBOOK#' } });
  return rows.map((row) => row.value as UserBook).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Tell everyone waiting for this book that a copy is free.
 *
 * Runs after the change that freed it has been saved, so a failure here is
 * logged and never reported as that change failing.
 */
export async function notifyAvailability(book: DiscoverCopy, except?: string): Promise<void> {
  if (!book.workId) return;
  try {
    const watchers = await queryAll({ KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': `WATCH#${book.workId}` } });
    const createdAt = new Date().toISOString();
    const requests = watchers.flatMap((watcher) => {
      const userId = watcher.userId as string | undefined;
      if (!userId || userId === except || profileIdFor(userId) === book.shelfId) return [];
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
  const result = await ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': 'NOTICE#' } }));
  return (result.Items ?? []).map((row) => row.value as AvailabilityNotification).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markNotificationRead(caller: string, workId: string, copyId: string): Promise<void> {
  const key = { pk: userPk(caller), sk: `NOTICE#${workId}#${copyId}` };
  const current = await ddb.send(new GetCommand({ TableName: TABLE, Key: key }));
  if (!current.Item?.value) return;
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...current.Item, value: { ...(current.Item.value as AvailabilityNotification), read: true } } }));
}

export async function browseFor(caller: string): Promise<DiscoverCopy[]> {
  const [booksResult, graph, userBooks] = await Promise.all([
    ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'DISCOVER' } })),
    socialGraph(caller),
    listUserBooks(caller),
  ]);
  const following = new Set(graph.following.map((profile) => profile.id));
  const wants = new Set(userBooks.filter((book) => book.state === 'want').map((book) => book.workId));
  const taste = new Set(userBooks.filter((book) => book.state === 'read').flatMap((book) => book.work.genres ?? []));
  return (booksResult.Items ?? []).map((row) => row.value as DiscoverCopy).sort((a, b) => {
    const score = (book: DiscoverCopy) => (book.workId && wants.has(book.workId) ? 100 : 0) + (following.has(book.shelfId) ? 50 : 0) + (book.genres?.some((genre) => taste.has(genre)) ? 10 : 0);
    return score(b) - score(a) || b.addedAt.localeCompare(a.addedAt);
  });
}
