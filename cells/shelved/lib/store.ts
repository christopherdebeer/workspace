import { createHash, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { AddBookInput, BookCopy, BorrowRequest, DiscoverCopy, Edition, Loan } from '../shared/types';
import { ensureProfile, notifyAvailability, ensureWork, setUserBook, workIdFor } from './social';

const TABLE = process.env.TABLE_NAME ?? '';
const OWNER = process.env.CELL_OWNER ?? 'c15r';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const userPk = (caller: string): string => `USER#${caller}`;
const copySk = (id: string): string => `COPY#${id}`;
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

/** Read one of the owner's copies. */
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
  const [work, profile] = await Promise.all([ensureWork(input, input.workId ?? (await getEdition(input.isbn))?.workId), ensureProfile(input.ownerId)]);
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

async function persist(input: BookCopy, announceAvailability = false, replacing?: BookCopy): Promise<BookCopy> {
  const { copy, publicCopy, items } = await copyWrites(input, replacing);
  await commit(items, 'This book changed while you were editing it. Please try again.');
  if (announceAvailability && isPublic(copy)) await notifyAvailability(publicCopy);
  return copy;
}

export async function listBooks(caller: string): Promise<BookCopy[]> {
  const res = await ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :copy)', ExpressionAttributeValues: { ':pk': userPk(caller), ':copy': 'COPY#' } }));
  return (res.Items ?? []).map((row) => row.value as BookCopy).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function listDiscovery(limit = 60): Promise<DiscoverCopy[]> {
  const res = await ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'DISCOVER' }, Limit: Math.min(Math.max(limit, 1), 100) }));
  return (res.Items ?? []).map((row) => row.value as DiscoverCopy).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function getBook(caller: string, id: string): Promise<BookCopy | null> {
  const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: userPk(caller), sk: copySk(id) } }));
  return (res.Item?.value as BookCopy | undefined) ?? null;
}

export async function addBook(caller: string, input: AddBookInput): Promise<BookCopy> {
  const stamp = new Date().toISOString();
  const copy: BookCopy = { ...input, id: randomUUID(), ownerId: caller, readingState: input.readingState ?? 'unread', availability: input.availability ?? 'private', addedAt: stamp, updatedAt: stamp };
  const stored = await persist(copy, isPublic(copy));
  if (stored.readingState !== 'unread') await setUserBook(caller, stored.workId!, stored.readingState === 'want' ? 'want' : stored.readingState);
  return stored;
}

export async function updateBook(caller: string, id: string, patch: Partial<BookCopy>): Promise<BookCopy | null> {
  const current = await getBook(caller, id);
  if (!current) return null;
  const next: BookCopy = { ...current, ...patch, id: current.id, ownerId: caller, addedAt: current.addedAt, updatedAt: new Date().toISOString() };
  const stored = await persist(next, !isPublic(current) && isPublic(next), current);
  if (patch.readingState && patch.readingState !== 'unread') await setUserBook(caller, stored.workId!, patch.readingState === 'want' ? 'want' : patch.readingState);
  return stored;
}

export async function removeBook(caller: string, id: string): Promise<boolean> {
  const current = await getBook(caller, id);
  if (!current) return false;
  if (current.loan) throw Object.assign(new Error('This book is promised or out on loan. Finish or cancel that first.'), { statusCode: 409 });
  await commit([
    { Delete: { TableName: TABLE, Key: { pk: userPk(caller), sk: copySk(id) }, ...unchanged(current) } },
    { Delete: { TableName: TABLE, Key: { pk: 'DISCOVER', sk: copySk(id) } } },
    { Delete: { TableName: TABLE, Key: { pk: `WORK#${current.workId || workIdFor(current)}`, sk: copySk(id) } } },
  ], 'This book changed while you were removing it. Please try again.');
  return true;
}

export async function requestBook(caller: string, copyId: string, deliveryMethod: BorrowRequest['deliveryMethod'] = 'local', message?: string): Promise<BorrowRequest> {
  const publicCopy = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'DISCOVER', sk: copySk(copyId) } }));
  const book = publicCopy.Item?.value as DiscoverCopy | undefined;
  const ownerId = publicCopy.Item?.ownerId as string | undefined;
  if (!book || !ownerId) throw Object.assign(new Error('This book is no longer available.'), { statusCode: 404 });
  if (ownerId === caller) throw Object.assign(new Error('This is your own copy.'), { statusCode: 400 });
  const stamp = new Date().toISOString();
  const request: BorrowRequest = { id: randomUUID(), copyId, title: book.title, coverUrl: book.coverUrl, requesterId: caller, ownerId, status: 'pending', deliveryMethod, message: message?.trim().slice(0, 500) || undefined, createdAt: stamp, updatedAt: stamp };
  await ddb.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLE, Item: { pk: userPk(ownerId), sk: `REQUEST#${copyId}#${caller}`, entity: 'borrow-request', value: request } } },
    { Put: { TableName: TABLE, Item: { pk: userPk(caller), sk: `SENT#${copyId}#${ownerId}`, entity: 'borrow-request-sent', value: request } } },
  ] }));
  return request;
}

/**
 * Who may move a request where.
 *
 * There used to be no way OUT of `accepted`: the owner could accept and then
 * the request sat there permanently, the copy never left the discover index,
 * and a posted book was indistinguishable from one still on the shelf. Each
 * entry is `from -> [to, who]`, because most of these are only sensible from
 * one side — the owner says it is on its way, the borrower says it arrived.
 */
export const TRANSITIONS: Record<string, Array<{ to: BorrowRequest['status']; by: 'owner' | 'requester' | 'either' }>> = {
  pending: [
    { to: 'accepted', by: 'owner' },
    { to: 'declined', by: 'owner' },
    { to: 'cancelled', by: 'requester' },
  ],
  // Still recallable until it moves: plans change, and a copy stuck reserved
  // forever because someone went quiet is worse than an ungraceful cancel.
  accepted: [
    { to: 'shipped', by: 'owner' },
    { to: 'cancelled', by: 'either' },
  ],
  shipped: [{ to: 'delivered', by: 'requester' }],
  // A lend goes back; a pass is done when it lands. Which of these is offered
  // depends on the copy's kind, enforced below rather than here.
  delivered: [
    { to: 'returned', by: 'either' },
    { to: 'completed', by: 'either' },
  ],
  returned: [{ to: 'completed', by: 'either' }],
};

export async function updateBorrowRequest(caller: string, requestId: string, status: BorrowRequest['status']): Promise<BorrowRequest> {
  const lists = await listBorrowRequests(caller);
  const current = [...lists.incoming, ...lists.outgoing].find((request) => request.id === requestId);
  if (!current) throw Object.assign(new Error('request not found'), { statusCode: 404 });
  const isOwner = current.ownerId === caller;
  const move = (TRANSITIONS[current.status] ?? []).find((t) => t.to === status);
  if (!move) throw Object.assign(new Error(`a ${current.status} request cannot become ${status}`), { statusCode: 400 });
  if (move.by !== 'either' && (move.by === 'owner') !== isOwner) {
    throw Object.assign(new Error(move.by === 'owner' ? 'only the owner can do that' : 'only the borrower can do that'), { statusCode: 403 });
  }
  const next: BorrowRequest = { ...current, status, updatedAt: new Date().toISOString() };
  // Still the same request, still in the state this move starts from.
  const guard = {
    ConditionExpression: '#v.#id = :id AND #v.#status = :from',
    ExpressionAttributeNames: { '#v': 'value', '#id': 'id', '#status': 'status' },
    ExpressionAttributeValues: { ':id': current.id, ':from': current.status },
  };
  await commit([
    { Put: { TableName: TABLE, Item: { pk: userPk(current.ownerId), sk: `REQUEST#${current.copyId}#${current.requesterId}`, entity: 'borrow-request', value: next }, ...guard } },
    { Put: { TableName: TABLE, Item: { pk: userPk(current.requesterId), sk: `SENT#${current.copyId}#${current.ownerId}`, entity: 'borrow-request-sent', value: next } } },
    ...await loanWrites(next),
  ], 'This book or request just changed. Refresh and try again.');
  return next;
}

/**
 * The copy's half of a request moving, committed in the SAME transaction.
 *
 * It used to follow in a second write, unconditionally: accepting two pending
 * requests promised one book twice, and declining the second put the book back
 * on offer while the first reader still had it. So a copy's loan now belongs to
 * exactly one request, and no other request can replace or clear it.
 */
async function loanWrites(request: BorrowRequest): Promise<TransactItems> {
  const copy = await ownedCopy(request.ownerId, request.copyId);
  const accepting = request.status === 'accepted';
  if (!copy) {
    if (accepting) throw Object.assign(new Error('This book is no longer on your shelf.'), { statusCode: 404 });
    return []; // nothing left to reserve or release; let the request finish
  }
  if (copy.loan && copy.loan.requestId !== request.id) {
    if (accepting) throw Object.assign(new Error('This book is already promised to another reader.'), { statusCode: 409 });
    return [];
  }
  // Fixed when the loan starts: changing the book's availability midway must
  // not turn a loan into a gift.
  const kind: Loan['kind'] = copy.loan?.kind ?? (copy.availability === 'pass' ? 'pass' : 'lend');
  const put = async (loan?: Loan): Promise<TransactItems> => {
    const next: BookCopy = { ...copy, updatedAt: request.updatedAt };
    if (loan) next.loan = loan; else delete next.loan;
    return (await copyWrites(next, copy)).items;
  };
  const held = (status: Loan['status']) => put({ requestId: request.id, withId: request.requesterId, kind, since: request.updatedAt, status });
  switch (request.status) {
    case 'accepted': return held('reserved');
    case 'shipped': return held('in-transit');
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
  const query = (prefix: string) => ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': userPk(caller), ':prefix': prefix } }));
  const [incoming, outgoing] = await Promise.all([query('REQUEST#'), query('SENT#')]);
  return {
    incoming: (incoming.Items ?? []).map((row) => row.value as BorrowRequest),
    outgoing: (outgoing.Items ?? []).map((row) => row.value as BorrowRequest),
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
 * note, and their reading state. Those were about them.
 */
async function transferWrites(request: BorrowRequest, copy: BookCopy): Promise<TransactItems> {
  const moved: BookCopy = { ...copy, ownerId: request.requesterId, availability: 'private', readingState: 'unread', addedAt: request.updatedAt, updatedAt: request.updatedAt };
  delete moved.loan;
  delete moved.note;
  return [
    ...(await copyWrites(moved)).items,
    { Delete: { TableName: TABLE, Key: { pk: userPk(request.ownerId), sk: copySk(request.copyId) }, ...unchanged(copy) } },
  ];
}
