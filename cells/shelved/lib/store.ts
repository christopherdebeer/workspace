import { createHash, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { AddBookInput, BookCopy, BorrowRequest, DiscoverCopy, Edition, Loan, LoanView, Photo, PhotoKind } from '../shared/types';
import { circleOf } from './groups';
import { isOpen, stepsFrom, type Side } from '../shared/loans';
import { ensureProfile, forgetUserBook, inHand, notifyAvailability, ensureWork, listUserBooks, profileIdFor, queryAll, setUserBook, showsPhotos, workIdFor } from './social';

const TABLE = process.env.TABLE_NAME ?? '';
const OWNER = process.env.CELL_OWNER ?? 'c15r';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const userPk = (caller: string): string => `USER#${caller}`;
const copySk = (id: string): string => `COPY#${id}`;
const photoSk = (copyId: string, kind: PhotoKind): string => `PHOTO#${copyId}#${kind}`;
/**
 * Is this copy actually offerable right now?
 *
 * `availability` alone was the test, which conflated the owner's standing
 * intent with whether the book is free — so a copy stayed in the discover
 * index after its request was accepted, and a second reader could be accepted
 * for the same physical book. A live loan takes it out of circulation until it
 * comes back (or, for a pass, for good).
 */
const isPublic = (copy: BookCopy): boolean => copy.availability !== 'private' && !copy.loan;

/** One of the owner's copies as stored, for changing. To show one, use getBook. */
async function ownedCopy(ownerId: string, copyId: string): Promise<BookCopy | null> {
  const row = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(ownerId), sk: copySk(copyId) } }));
  return (row.Item?.value as BookCopy | undefined) ?? null;
}

function discovery(copy: BookCopy, shelfLabel?: string): DiscoverCopy {
  const shelfId = createHash('sha256').update(copy.ownerId).digest('hex').slice(0, 12);
  return {
    id: copy.id,
    workId: copy.workId || workIdFor(copy),
    shelfId,
    shelfLabel: shelfLabel ?? (copy.ownerId === OWNER ? 'Chris’s shelf' : 'A reader’s shelf'),
    isbn: copy.isbn,
    title: copy.title,
    authors: copy.authors,
    coverUrl: copy.coverUrl,
    publisher: copy.publisher,
    publishedDate: copy.publishedDate,
    genres: copy.genres,
    pages: copy.pages,
    availability: copy.availability as DiscoverCopy['availability'],
    condition: copy.condition,
    addedAt: copy.addedAt,
  };
}

type TransactItems = NonNullable<TransactWriteCommandInput['TransactItems']>;

/**
 * Commit together or not at all. A failed condition means someone else moved
 * first, which the reader can act on, so it is a 409 and not a crash.
 */
async function commit(items: TransactItems, conflict: string): Promise<void> {
  try { await ddb.send(new TransactWriteCommand({ TransactItems: items })); }
  catch (err) {
    if ((err as Error).name === 'TransactionCanceledException') throw Object.assign(new Error(conflict), { statusCode: 409 });
    throw err;
  }
}

/** True only while the copy is exactly the one we read, so a stale edit cannot erase a loan. */
const unchanged = (copy: BookCopy) => ({
  ConditionExpression: '#v.#updatedAt = :seen',
  ExpressionAttributeNames: { '#v': 'value', '#updatedAt': 'updatedAt' },
  ExpressionAttributeValues: { ':seen': copy.updatedAt },
});

/** A copy's rows: the owner's own, plus the two public indexes it is in or out of. */
async function copyWrites(input: BookCopy, replacing?: BookCopy): Promise<{ copy: BookCopy; publicCopy: DiscoverCopy; items: TransactItems }> {
  const [work, profile] = await Promise.all([ensureWork(input, input.workId ?? (input.isbn ? await getEdition(input.isbn) : null)?.workId), ensureProfile(input.ownerId)]);
  const copy: BookCopy = { ...input, workId: work.id };
  const publicCopy = discovery(copy, `${profile.displayName}’s shelf`);
  const index = (pk: string, entity: string) => isPublic(copy)
    ? { Put: { TableName: TABLE, Item: { pk, sk: copySk(copy.id), entity, ownerId: copy.ownerId, value: publicCopy } } }
    : { Delete: { TableName: TABLE, Key: { pk, sk: copySk(copy.id) } } };
  return { copy, publicCopy, items: [
    { Put: { TableName: TABLE, Item: { pk: userPk(copy.ownerId), sk: copySk(copy.id), entity: 'copy', isbn: copy.isbn, value: copy }, ...(replacing ? unchanged(replacing) : {}) } },
    index('DISCOVER', 'discover-copy'),
    index(`WORK#${work.id}`, 'work-copy'),
  ] };
}

async function persist(input: BookCopy, announceAvailability = false, replacing?: BookCopy, also: TransactItems = []): Promise<BookCopy> {
  const { copy, publicCopy, items } = await copyWrites(input, replacing);
  await commit([...items, ...also], 'This book changed while you were editing it. Please try again.');
  if (announceAvailability && isPublic(copy)) await notifyAvailability(publicCopy);
  return copy;
}

export async function listBooks(caller: string): Promise<BookCopy[]> {
  const [rows, userBooks] = await Promise.all([
    queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :copy)', ExpressionAttributeValues: { ':pk': userPk(caller), ':copy': 'COPY#' } }),
    listUserBooks(caller),
  ]);
  const mine = new Map(userBooks.map((book) => [book.workId, book]));
  return rows.map((row) => row.value as BookCopy).map((copy) => { const life = mine.get(copy.workId ?? ''); return { ...copy, readingState: life?.state ?? copy.readingState, rating: life?.rating }; }).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function getBook(caller: string, id: string): Promise<BookCopy | null> {
  return (await listBooks(caller)).find((book) => book.id === id) ?? null;
}

export async function addBook(caller: string, input: AddBookInput): Promise<BookCopy> {
  const stamp = new Date().toISOString();
  const copy: BookCopy = { ...input, id: randomUUID(), ownerId: caller, readingState: 'unread', availability: input.availability ?? 'private', addedAt: stamp, updatedAt: stamp };
  const stored = await persist(copy, isPublic(copy));
  // "Unread" is the form's default, so it must not undo a book already marked read.
  if (input.readingState && input.readingState !== 'unread') await setUserBook(caller, stored.workId!, input.readingState);
  return (await getBook(caller, stored.id)) ?? stored;
}

export async function updateBook(caller: string, id: string, { readingState, ...patch }: Partial<BookCopy>): Promise<BookCopy | null> {
  const current = await ownedCopy(caller, id);
  if (!current) return null;
  const next: BookCopy = { ...current, ...patch, id: current.id, ownerId: caller, addedAt: current.addedAt, updatedAt: new Date().toISOString() };
  // A book typed in by hand is known only by its title and author, so correcting
  // those can make it a different book. One with an ISBN stays what it is, and
  // the correction is about this copy alone: the book's page is everyone's.
  const [from, to] = [current.workId ?? workIdFor(current), workIdFor(next)];
  const moved = !current.isbn && !current.loan && from !== to && (patch.title !== undefined || patch.authors !== undefined);
  if (moved) next.workId = to;
  const stored = await persist(next, !isPublic(current) && isPublic(next), current, moved ? [{ Delete: { TableName: TABLE, Key: { pk: `WORK#${from}`, sk: copySk(id) } } }] : []);
  if (moved) await followBook(caller, from, to);
  if (current.availability === 'pass' && next.availability !== 'pass') await noLongerGiving(caller, id);
  if (readingState) await setUserBook(caller, stored.workId!, readingState);
  return getBook(caller, id);
}

/** What the reader has said of a book goes with it when it turns out to be another. */
async function followBook(caller: string, from: string, to: string): Promise<void> {
  const [books, life] = await Promise.all([listBooks(caller), listUserBooks(caller)]);
  const said = life.find((book) => book.workId === from);
  if (!said || books.some((book) => book.workId === from)) return;
  if (!life.some((book) => book.workId === to)) await setUserBook(caller, to, said.state, said.rating);
  await forgetUserBook(caller, from);
}

/** The owner would now rather lend it, so nobody is still asking to keep it. */
async function noLongerGiving(ownerId: string, copyId: string): Promise<void> {
  const asking = (await listBorrowRequests(ownerId)).incoming.filter((request) => request.copyId === copyId && request.status === 'pending' && request.kind === 'pass');
  for (const request of asking) await changeRequest(ownerId, request.id, async (now) => ({ patch: now.status === 'pending' ? { kind: 'lend' } : {} }));
}

/** A picture leaves with its book, whether that is removed or given away. */
const dropPhotos = (ownerId: string, copyId: string): TransactItems => (['spine', 'cover'] as const).map((kind) => ({ Delete: { TableName: TABLE, Key: { pk: userPk(ownerId), sk: photoSk(copyId, kind) } } }));

/** Pictures sit beside the copy in its owner's own rows, never at a web address. */
export async function setPhoto(caller: string, copyId: string, kind: PhotoKind, data: string, ratio: number): Promise<BookCopy> {
  if (!/^\/9j\/[A-Za-z0-9+/]+=*$/.test(data)) throw refuse('a JPEG photo is required');
  if (data.length > 200_000) throw refuse('That photo is too large.', 413);
  if (!(ratio >= 0.01 && ratio <= 3)) throw refuse('a valid photo shape is required');
  const current = await ownedCopy(caller, copyId);
  if (!current) throw refuse('copy not found', 404);
  const photo: Photo = { copyId, kind, id: randomUUID(), data };
  const next: BookCopy = { ...current, photos: { ...current.photos, [kind]: { id: photo.id, ratio, shown: true } }, updatedAt: new Date().toISOString() };
  return persist(next, false, current, [{ Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: photoSk(copyId, kind), entity: 'photo', value: photo } } }]);
}

export async function removePhoto(caller: string, copyId: string, kind: PhotoKind): Promise<BookCopy> {
  const current = await ownedCopy(caller, copyId);
  if (!current) throw refuse('copy not found', 404);
  const { [kind]: _gone, ...photos } = current.photos ?? {};
  return persist({ ...current, photos, updatedAt: new Date().toISOString() }, false, current, [{ Delete: { TableName: TABLE, Key: { pk: userPk(caller), sk: photoSk(copyId, kind) } } }]);
}

/** Someone else's photo: only while the book is on offer to this reader and its owner shares photos. */
async function shownPhoto(circle: Map<string, string>, copyId: string, kind: PhotoKind): Promise<Photo | undefined> {
  const offered = (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'DISCOVER', sk: copySk(copyId) } }))).Item?.value as DiscoverCopy | undefined;
  const ownerId = offered && circle.get(offered.shelfId);
  if (!ownerId || !(await showsPhotos(ownerId))) return undefined;
  const ref = (await ownedCopy(ownerId, copyId))?.photos?.[kind];
  const photo = ref?.shown ? (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(ownerId), sk: photoSk(copyId, kind) } }))).Item?.value as Photo | undefined : undefined;
  return photo?.id === ref?.id ? photo : undefined;
}

/** The caller's own photos, and those their groups may see. */
export async function getPhotos(caller: string, wanted: Array<{ copyId: string; kind: PhotoKind }>): Promise<Photo[]> {
  const rows = await Promise.all(wanted.map(({ copyId, kind }) => ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: photoSk(copyId, kind) } }))));
  const circle = rows.every((row) => row.Item) ? undefined : await circleOf(caller);
  const photos = await Promise.all(rows.map((row, i) => row.Item?.value as Photo | undefined ?? shownPhoto(circle!, wanted[i].copyId, wanted[i].kind)));
  return photos.filter((photo): photo is Photo => !!photo);
}

export async function removeBook(caller: string, id: string): Promise<boolean> {
  const current = await ownedCopy(caller, id);
  if (!current) return false;
  if (current.loan) throw Object.assign(new Error('This book is promised or out on loan. Finish or cancel that first.'), { statusCode: 409 });
  await commit([
    { Delete: { TableName: TABLE, Key: { pk: userPk(caller), sk: copySk(id) }, ...unchanged(current) } },
    { Delete: { TableName: TABLE, Key: { pk: 'DISCOVER', sk: copySk(id) } } },
    { Delete: { TableName: TABLE, Key: { pk: `WORK#${current.workId || workIdFor(current)}`, sk: copySk(id) } } },
    ...dropPhotos(caller, id),
  ], 'This book changed while you were removing it. Please try again.');
  return true;
}

export async function requestBook(caller: string, copyId: string, message?: string): Promise<BorrowRequest> {
  const publicCopy = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'DISCOVER', sk: copySk(copyId) } }));
  const book = publicCopy.Item?.value as DiscoverCopy | undefined;
  const ownerId = publicCopy.Item?.ownerId as string | undefined;
  if (!book || !ownerId || !(await circleOf(caller)).has(book.shelfId)) throw Object.assign(new Error('This book is no longer available.'), { statusCode: 404 });
  if (ownerId === caller) throw Object.assign(new Error('This is your own copy.'), { statusCode: 400 });
  const [incomingKey, sentKey] = [{ pk: userPk(ownerId), sk: `REQUEST#${copyId}#${caller}` }, { pk: userPk(caller), sk: `SENT#${copyId}#${ownerId}` }];
  const previous = (await ddb.send(new GetCommand({ TableName: TABLE, Key: incomingKey }))).Item?.value as BorrowRequest | undefined;
  // One live request per reader per copy: asking again must not wipe out the
  // first one, still less one that has since been accepted.
  if (previous && isOpen(previous.status)) throw Object.assign(new Error('You have already asked for this book.'), { statusCode: 409 });
  // Each ask emails the owner, and only so many emails go out in a day.
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const recent = (await listBorrowRequests(caller)).outgoing.filter((sent) => sent.createdAt > dayAgo);
  if (recent.length >= 20 || recent.filter((sent) => sent.ownerId === ownerId).length >= 8) throw refuse('That’s a lot of asking for one day. Try again tomorrow.', 429);
  // The live request keeps the plain key, which is what allows only one. A
  // finished one moves aside under its own id, where the same lists find it.
  const archive: TransactItems = previous ? [
    { Put: { TableName: TABLE, Item: { pk: incomingKey.pk, sk: `${incomingKey.sk}#${previous.id}`, entity: 'borrow-request', value: previous } } },
    { Put: { TableName: TABLE, Item: { pk: sentKey.pk, sk: `${sentKey.sk}#${previous.id}`, entity: 'borrow-request-sent', value: previous } } },
  ] : [];
  const stamp = new Date().toISOString();
  const request: BorrowRequest = { id: randomUUID(), copyId, workId: book.workId, title: book.title, coverUrl: book.coverUrl, requesterId: caller, ownerId, status: 'pending', kind: book.availability === 'pass' ? 'pass' : 'lend', message: message?.trim().slice(0, 500) || undefined, createdAt: stamp, updatedAt: stamp };
  await commit([
    { Put: { TableName: TABLE, Item: { ...incomingKey, entity: 'borrow-request', value: request }, ...(previous ? sameRequest(previous) : { ConditionExpression: 'attribute_not_exists(pk)' }) } },
    { Put: { TableName: TABLE, Item: { ...sentKey, entity: 'borrow-request-sent', value: request } } },
    ...archive,
  ], 'You have already asked for this book.');
  return request;
}

/** True only while a request is exactly the one we read. */
const sameRequest = (request: BorrowRequest) => ({
  ConditionExpression: '#v.#id = :id AND #v.#updatedAt = :seen',
  ExpressionAttributeNames: { '#v': 'value', '#id': 'id', '#updatedAt': 'updatedAt' },
  ExpressionAttributeValues: { ':id': request.id, ':seen': request.updatedAt },
});

/**
 * Change a request on both readers' sides at once.
 *
 * Each side holds a whole copy, so two readers acting together (a message
 * crossing an accept) could overwrite one another. The write only lands on the
 * version it was based on; if that has moved, read again and re-decide.
 */
async function changeRequest(caller: string, requestId: string, change: (current: BorrowRequest, side: Side, stamp: string) => Promise<{ patch: Partial<BorrowRequest>; items?: TransactItems }>): Promise<BorrowRequest> {
  for (let attempt = 1; ; attempt++) {
    const lists = await listBorrowRequests(caller);
    const current = [...lists.incoming, ...lists.outgoing].find((request) => request.id === requestId);
    if (!current) throw Object.assign(new Error('request not found'), { statusCode: 404 });
    const stamp = new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString();
    const { patch, items = [] } = await change(current, current.ownerId === caller ? 'owner' : 'requester', stamp);
    const next: BorrowRequest = { ...current, ...patch, updatedAt: stamp };
    try {
      await commit([
        { Put: { TableName: TABLE, Item: { pk: userPk(current.ownerId), sk: `REQUEST#${current.copyId}#${current.requesterId}`, entity: 'borrow-request', value: next }, ...sameRequest(current) } },
        { Put: { TableName: TABLE, Item: { pk: userPk(current.requesterId), sk: `SENT#${current.copyId}#${current.ownerId}`, entity: 'borrow-request-sent', value: next } } },
        ...items,
      ], 'This book or request just changed. Refresh and try again.');
      return next;
    } catch (err) {
      if ((err as { statusCode?: number }).statusCode !== 409 || attempt === 3) throw err;
    }
  }
}

const refuse = (message: string, statusCode = 400): Error => Object.assign(new Error(message), { statusCode });

/** Who may move a request where is in shared/loans.ts; this applies it. */
export async function updateBorrowRequest(caller: string, requestId: string, status: BorrowRequest['status']): Promise<BorrowRequest> {
  let released = false;
  const updated = await changeRequest(caller, requestId, async (current, side, stamp) => {
    const copy = await ownedCopy(current.ownerId, current.copyId);
    // Fixed when it was asked for, which is what both readers' cards say:
    // changing the book's availability since must not turn a loan into a gift.
    // The other way round is the owner's to decide, right up to their yes.
    const asked: Loan['kind'] = copy?.loan?.requestId === current.id ? copy.loan.kind : current.kind ?? 'lend';
    const kind: Loan['kind'] = current.status === 'pending' && asked === 'pass' && copy && copy.availability !== 'pass' ? 'lend' : asked;
    const steps = stepsFrom(current.status, kind).filter((step) => step.to === status);
    if (!steps.length) throw refuse(`a ${current.status} request cannot become ${status}`);
    if (!steps.some((step) => step.by === 'either' || step.by === side)) throw refuse(steps[0].by === 'owner' ? 'only the owner can do that' : 'only the borrower can do that', 403);
    // Things may have changed since they asked.
    if (status === 'accepted' && copy) {
      const stuck = stuckFor(current, copy, await circleOf(current.ownerId));
      if (stuck === 'private') throw refuse('This book is marked as just yours. Offer it again before you say yes.', 409);
      if (stuck === 'apart') throw refuse('You don’t share a group with them any more, so you can’t lend it to them here.', 409);
    }
    const next: BorrowRequest = { ...current, status, kind, updatedAt: stamp };
    released = copy?.loan?.requestId === current.id && !isOpen(status);
    return { patch: { status, kind, workId: copy?.workId ?? current.workId, ...(status === 'accepted' ? { acceptedAt: stamp } : {}) }, items: await loanWrites(next, kind, copy) };
  });
  // They have it now, so they are not still looking for one.
  if ((status === 'delivered' || (status === 'completed' && updated.kind === 'pass')) && updated.workId) await inHand(updated.requesterId, updated.workId).catch((err: Error) => console.error('[shelved] could not clear a want', err.message));
  // Back on offer, so tell whoever is waiting. The public row is only there if
  // it is: not when it was passed on, or the owner has since made it private.
  if (released) await announceFree(updated).catch((err: Error) => console.error('[shelved] could not tell waiting readers', err.message));
  return updated;
}

/** Why the owner cannot say yes just now, if they cannot. */
const stuckFor = (request: BorrowRequest, copy: BookCopy | null, circle: Map<string, string>): LoanView['stuck'] =>
  !circle.has(profileIdFor(request.requesterId)) ? 'apart' : copy?.availability === 'private' ? 'private' : undefined;

async function announceFree(request: BorrowRequest): Promise<void> {
  const row = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'DISCOVER', sk: copySk(request.copyId) } }));
  if (row.Item?.value) await notifyAvailability(row.Item.value as DiscoverCopy, request.requesterId);
}

export function sendLoanMessage(caller: string, requestId: string, raw: string): Promise<BorrowRequest> {
  const text = raw.trim().slice(0, 500);
  if (!text) throw refuse('a message is required');
  return changeRequest(caller, requestId, async (current, side, stamp) => {
    if (!isOpen(current.status)) throw refuse('This request is finished, so it can’t take new messages.', 409);
    // Both copies are one item each; the cap keeps them far below its limit.
    if ((current.messages ?? []).length >= 100) throw refuse('This conversation is full.', 409);
    return { patch: { messages: [...(current.messages ?? []), { from: side, text, at: stamp }], seen: { ...current.seen, [side]: stamp } } };
  });
}

/** `upTo` is the request's `updatedAt` as it was shown, so that a message which
 *  arrived since, and is not on that screen, still counts as unread. */
export function markLoanRead(caller: string, requestId: string, upTo?: string): Promise<BorrowRequest> {
  return changeRequest(caller, requestId, async (current, side, stamp) => {
    const shown = upTo && upTo < stamp ? upTo : stamp;
    const before = current.seen?.[side] ?? '';
    return { patch: { seen: { ...current.seen, [side]: shown > before ? shown : before } } };
  });
}

/** The book has left this shelf, so nobody still waiting can have it. */
export async function declineWaiting(ownerId: string, copyId: string): Promise<BorrowRequest[]> {
  const waiting = (await listBorrowRequests(ownerId)).incoming.filter((request) => request.copyId === copyId && request.status === 'pending');
  const told: BorrowRequest[] = [];
  for (const request of waiting) {
    try { told.push(await updateBorrowRequest(ownerId, request.id, 'declined')); }
    catch (err) { console.error('[shelved] could not decline a waiting request', (err as Error).message); }
  }
  return told;
}

/** An empty date clears it. */
export function setDueDate(caller: string, requestId: string, dueAt: string): Promise<BorrowRequest> {
  if (dueAt && (!/^\d{4}-\d{2}-\d{2}$/.test(dueAt) || Number.isNaN(Date.parse(dueAt)))) throw refuse('a date like 2027-01-31 is required');
  return changeRequest(caller, requestId, async (current, side) => {
    if (side !== 'owner') throw refuse('only the owner can do that', 403);
    if (current.kind === 'pass' || !['accepted', 'delivered'].includes(current.status)) throw refuse('Only a book on loan can have a return date.', 409);
    return { patch: { dueAt: dueAt || undefined } };
  });
}

/** "Not now" to rating a borrowed book. Kept on the borrower's side alone: the
 *  request itself is shared, and the owner has no business knowing. */
export async function skipRating(caller: string, requestId: string): Promise<void> {
  const loan = (await listBorrowRequests(caller)).outgoing.find((request) => request.id === requestId);
  if (!loan) throw refuse('request not found', 404);
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: userPk(caller), sk: `UNASKED#${loan.id}`, entity: 'rating-skipped', value: { requestId: loan.id } } }));
}

/** The caller's requests, each with who the other reader is. */
export async function listLoans(caller: string): Promise<LoanView[]> {
  const [{ incoming, outgoing }, skipped] = await Promise.all([listBorrowRequests(caller), queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': 'UNASKED#' } })]);
  const unasked = new Set(skipped.map((row) => (row.value as { requestId: string }).requestId));
  const people = new Map(await Promise.all([...new Set([...incoming.map((r) => r.requesterId), ...outgoing.map((r) => r.ownerId)])].map(async (account) => [account, await ensureProfile(account)] as const)));
  const view = (request: BorrowRequest, side: Side): LoanView => {
    const account = side === 'owner' ? request.requesterId : request.ownerId;
    const profile = people.get(account)!;
    return { ...request, side, other: { account, profileId: profile.id, name: profile.displayName, location: profile.location } };
  };
  const asking = incoming.filter((request) => request.status === 'pending');
  const circle = asking.length ? await circleOf(caller) : undefined;
  const stuck = new Map(await Promise.all(asking.map(async (request) => [request.id, stuckFor(request, await ownedCopy(caller, request.copyId), circle!)] as const)));
  return [...incoming.map((r) => ({ ...view(r, 'owner'), ...(stuck.get(r.id) ? { stuck: stuck.get(r.id) } : {}) })), ...outgoing.map((r) => ({ ...view(r, 'requester'), ...(unasked.has(r.id) ? { unasked: true } : {}) }))].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * The copy's half of a request moving, committed in the SAME transaction.
 *
 * It used to follow in a second write, unconditionally: accepting two pending
 * requests promised one book twice, and declining the second put the book back
 * on offer while the first reader still had it. So a copy's loan now belongs to
 * exactly one request, and no other request can replace or clear it.
 */
async function loanWrites(request: BorrowRequest, kind: Loan['kind'], copy: BookCopy | null): Promise<TransactItems> {
  const accepting = request.status === 'accepted';
  if (!copy) {
    if (accepting) throw Object.assign(new Error('This book is no longer on your shelf.'), { statusCode: 404 });
    return []; // nothing left to reserve or release; let the request finish
  }
  if (copy.loan && copy.loan.requestId !== request.id) {
    if (accepting) throw Object.assign(new Error('This book is already promised to another reader.'), { statusCode: 409 });
    return [];
  }
  const put = async (loan?: Loan): Promise<TransactItems> => {
    const next: BookCopy = { ...copy, updatedAt: request.updatedAt };
    if (loan) next.loan = loan; else delete next.loan;
    return (await copyWrites(next, copy)).items;
  };
  const held = (status: Loan['status']) => put({ requestId: request.id, withId: request.requesterId, kind, since: request.updatedAt, status });
  switch (request.status) {
    case 'accepted': return held('reserved');
    case 'delivered': return held('held');
    case 'returned': return held('returning');
    // Terminal, and the two kinds end differently: a lend comes back into
    // circulation, a pass has changed hands.
    case 'completed': return kind === 'pass' ? transferWrites(request, copy) : put();
    case 'declined':
    case 'cancelled': return copy.loan ? put() : [];
    default: return [];
  }
}

export async function listBorrowRequests(caller: string): Promise<{ incoming: BorrowRequest[]; outgoing: BorrowRequest[] }> {
  const query = (prefix: string) => queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': prefix } });
  const [incoming, outgoing] = await Promise.all([query('REQUEST#'), query('SENT#')]);
  return {
    incoming: incoming.map((row) => row.value as BorrowRequest),
    outgoing: outgoing.map((row) => row.value as BorrowRequest),
  };
}

export async function getEdition(isbn: string): Promise<Edition | null> {
  const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'EDITION', sk: `ISBN#${isbn}` } }));
  return (res.Item?.value as Edition | undefined) ?? null;
}

export async function putEdition(edition: Edition): Promise<void> {
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'EDITION', sk: `ISBN#${edition.isbn}`, entity: 'edition', cachedAt: new Date().toISOString(), value: edition } }));
}

/**
 * Move a passed-on copy to the reader who received it.
 *
 * "Pass on" means the book is theirs now, so the record follows the object
 * rather than being deleted — deleting would throw away the edition data we
 * looked up from the ISBN and leave the new owner re-scanning a book they are
 * holding. The copy keeps its id, so the request history still points at it.
 *
 * What does not travel: the previous owner's lending intent, their private
 * note, their photos, and their reading state. Those were about them.
 */
async function transferWrites(request: BorrowRequest, copy: BookCopy): Promise<TransactItems> {
  const moved: BookCopy = { ...copy, ownerId: request.requesterId, availability: 'private', readingState: 'unread', addedAt: request.updatedAt, updatedAt: request.updatedAt };
  delete moved.loan;
  delete moved.note;
  delete moved.photos;
  return [
    ...(await copyWrites(moved)).items,
    { Delete: { TableName: TABLE, Key: { pk: userPk(request.ownerId), sk: copySk(request.copyId) }, ...unchanged(copy) } },
    ...dropPhotos(request.ownerId, request.copyId),
  ];
}
