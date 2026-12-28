import { createHash, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { AddBookInput, BookCopy, BorrowRequest, DiscoverCopy, Edition, Loan, LoanView } from '../shared/types';
import { isOpen, stepsFrom, type Side } from '../shared/loans';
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
  const [incomingKey, sentKey] = [{ pk: userPk(ownerId), sk: `REQUEST#${copyId}#${caller}` }, { pk: userPk(caller), sk: `SENT#${copyId}#${ownerId}` }];
  const previous = (await ddb.send(new GetCommand({ TableName: TABLE, Key: incomingKey }))).Item?.value as BorrowRequest | undefined;
  // One live request per reader per copy: asking again must not wipe out the
  // first one, still less one that has since been accepted.
  if (previous && isOpen(previous.status)) throw Object.assign(new Error('You have already asked for this book.'), { statusCode: 409 });
  const stamp = new Date().toISOString();
  const request: BorrowRequest = { id: randomUUID(), copyId, title: book.title, coverUrl: book.coverUrl, requesterId: caller, ownerId, status: 'pending', deliveryMethod, kind: book.availability === 'pass' ? 'pass' : 'lend', message: message?.trim().slice(0, 500) || undefined, createdAt: stamp, updatedAt: stamp };
  await commit([
    { Put: { TableName: TABLE, Item: { ...incomingKey, entity: 'borrow-request', value: request }, ...(previous ? sameRequest(previous) : { ConditionExpression: 'attribute_not_exists(pk)' }) } },
    { Put: { TableName: TABLE, Item: { ...sentKey, entity: 'borrow-request-sent', value: request } } },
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
export function updateBorrowRequest(caller: string, requestId: string, status: BorrowRequest['status']): Promise<BorrowRequest> {
  return changeRequest(caller, requestId, async (current, side, stamp) => {
    const copy = await ownedCopy(current.ownerId, current.copyId);
    // Fixed when the loan starts: changing the book's availability midway must
    // not turn a loan into a gift.
    const kind: Loan['kind'] = copy?.loan?.requestId === current.id ? copy.loan.kind
      : current.status === 'pending' && copy ? (copy.availability === 'pass' ? 'pass' : 'lend')
        : current.kind ?? 'lend';
    const steps = stepsFrom(current.status, kind).filter((step) => step.to === status);
    if (!steps.length) throw refuse(`a ${current.status} request cannot become ${status}`);
    if (!steps.some((step) => step.by === 'either' || step.by === side)) throw refuse(steps[0].by === 'owner' ? 'only the owner can do that' : 'only the borrower can do that', 403);
    const next: BorrowRequest = { ...current, status, kind, updatedAt: stamp };
    return { patch: { status, kind }, items: await loanWrites(next, kind, copy) };
  });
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

export function markLoanRead(caller: string, requestId: string): Promise<BorrowRequest> {
  return changeRequest(caller, requestId, async (current, side, stamp) => ({ patch: { seen: { ...current.seen, [side]: stamp } } }));
}

/** An empty date clears it. */
export function setDueDate(caller: string, requestId: string, dueAt: string): Promise<BorrowRequest> {
  if (dueAt && (!/^\d{4}-\d{2}-\d{2}$/.test(dueAt) || Number.isNaN(Date.parse(dueAt)))) throw refuse('a date like 2027-01-31 is required');
  return changeRequest(caller, requestId, async (current, side) => {
    if (side !== 'owner') throw refuse('only the owner can do that', 403);
    if (current.kind === 'pass' || !['accepted', 'shipped', 'delivered'].includes(current.status)) throw refuse('Only a book on loan can have a return date.', 409);
    return { patch: { dueAt: dueAt || undefined } };
  });
}

/** The caller's requests, each with who the other reader is. */
export async function listLoans(caller: string): Promise<LoanView[]> {
  const { incoming, outgoing } = await listBorrowRequests(caller);
  const people = new Map(await Promise.all([...new Set([...incoming.map((r) => r.requesterId), ...outgoing.map((r) => r.ownerId)])].map(async (account) => [account, await ensureProfile(account)] as const)));
  const view = (request: BorrowRequest, side: Side): LoanView => {
    const account = side === 'owner' ? request.requesterId : request.ownerId;
    const profile = people.get(account)!;
    return { ...request, side, other: { account, profileId: profile.id, name: profile.displayName, location: profile.location } };
  };
  return [...incoming.map((r) => view(r, 'owner')), ...outgoing.map((r) => view(r, 'requester'))].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
