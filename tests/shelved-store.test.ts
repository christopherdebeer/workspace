/**
 * Shelved with more than one reader in it: what is private, what is shared, and
 * who holds a book. Runs the real store against an in-memory table that honours
 * the condition expressions, because those are what stop two readers winning.
 */
type Row = { pk: string; sk: string; [k: string]: unknown };
const table = new Map<string, Row>();
/** Runs once, just before the next transaction: another reader getting in first. */
let raced: (() => void) | undefined;
/** How many batch writes to hand back unprocessed, as a busy table does. */
let busy = 0;

jest.mock('@aws-sdk/client-dynamodb', () => ({ DynamoDBClient: class {} }));
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const command = (kind: string) => class { kind = kind; constructor(public input: any) {} };
  const keyOf = (k: { pk: string; sk: string }) => `${k.pk}|${k.sk}`;
  const holds = (op: any): boolean => {
    if (!op.ConditionExpression) return true;
    const row = table.get(keyOf(op.Item ?? op.Key));
    const at = (path: string) => path.split('.').reduce<any>((v, p) => v?.[op.ExpressionAttributeNames?.[p] ?? p], row);
    return op.ConditionExpression.split(' AND ').every((clause: string) => {
      const missing = clause.match(/^attribute_not_exists\((.+)\)$/);
      if (missing) return at(missing[1]) === undefined;
      const [path, value] = clause.split(' = ');
      if (!value) throw new Error(`fake table cannot evaluate: ${clause}`);
      return at(path) !== undefined && at(path) === op.ExpressionAttributeValues[value];
    });
  };
  const fail = (name: string) => Object.assign(new Error(name), { name });
  const write = (item: any) => { table.set(keyOf(item), JSON.parse(JSON.stringify(item))); };
  const send = async ({ kind, input }: any) => {
    if (kind === 'get') return { Item: table.get(keyOf(input.Key)) };
    if (kind === 'put') { if (!holds(input)) throw fail('ConditionalCheckFailedException'); write(input.Item); return {}; }
    if (kind === 'query') {
      const { ':pk': pk, ...rest } = input.ExpressionAttributeValues;
      const prefix = (Object.values(rest)[0] as string) ?? '';
      // Small pages, so forgetting to ask for the next one shows.
      const all = [...table.values()].filter((r) => r.pk === pk && r.sk.startsWith(prefix));
      const from = input.ExclusiveStartKey?.at ?? 0; const to = from + Math.min(input.Limit ?? 10, 10);
      return { Items: all.slice(from, to), ...(to < all.length ? { LastEvaluatedKey: { at: to } } : {}) };
    }
    if (kind === 'batch') {
      const [[name, requests]] = Object.entries<any[]>(input.RequestItems);
      if (!requests.length || requests.length > 25) throw fail('ValidationException');
      if (busy) { busy--; write(requests[0].PutRequest.Item); return { UnprocessedItems: requests.length > 1 ? { [name]: requests.slice(1) } : {} }; }
      requests.forEach((r) => write(r.PutRequest.Item));
      return { UnprocessedItems: {} };
    }
    if (kind === 'transact') {
      const race = raced; raced = undefined; race?.();
      const ops = input.TransactItems.map((t: any) => t.Put ?? t.Delete);
      if (new Set(ops.map((o: any) => keyOf(o.Item ?? o.Key))).size !== ops.length) throw fail('ValidationException');
      if (!ops.every(holds)) throw fail('TransactionCanceledException');
      for (const o of ops) o.Item ? write(o.Item) : table.delete(keyOf(o.Key));
    }
    return {};
  };
  return {
    DynamoDBDocumentClient: { from: () => ({ send }) },
    GetCommand: command('get'), PutCommand: command('put'), QueryCommand: command('query'),
    TransactWriteCommand: command('transact'), BatchWriteCommand: command('batch'),
  };
});

import { getShelves, saveShelves } from '../cells/shelved/lib/shelves';
import { addBook, getBook, getPhotos, getShownPhoto, listBooks, listDiscovery, listLoans, markLoanRead, putEdition, removeBook, removePhoto, requestBook, sendLoanMessage, setDueDate, setPhoto, updateBook, updateBorrowRequest } from '../cells/shelved/lib/store';
import { getProfile, getPublicBook, listNotifications, listUserBooks, profileIdFor, setShowPhotos, setUserBook, upsertWork } from '../cells/shelved/lib/social';
import { conversation, hasUnread, isOpen, needs, stepsFor } from '../cells/shelved/shared/loans';

const emma = { isbn: '9780141439518', title: 'Emma', authors: ['Jane Austen'] };
const offered = async (id: string) => (await listDiscovery()).some((b) => b.id === id);
const twoAsk = async (availability: 'lend' | 'pass' = 'lend') => {
  const copy = await addBook('owner', { ...emma, availability });
  return { copy, first: await requestBook('ann', copy.id), second: await requestBook('bob', copy.id) };
};
beforeEach(() => { table.clear(); raced = undefined; busy = 0; });

describe('reading life is private', () => {
  it('never shows a private book, or any reading state, on the public profile', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'private', readingState: 'reading' });
    await setUserBook('owner', copy.workId!, 'dnf');
    expect((await listUserBooks('owner'))[0].state).toBe('dnf');
    expect(JSON.stringify(await getProfile(profileIdFor('owner')))).not.toContain('Emma');
  });
  it('does not serve rows mirrored before this was fixed, and clears them on the next change', async () => {
    const copy = await addBook('owner', { ...emma });
    const pk = `PROFILE#${profileIdFor('owner')}`; const sk = `USERBOOK#${copy.workId}`;
    table.set(`${pk}|${sk}`, { pk, sk, value: { work: { title: 'Emma' } } });
    expect(JSON.stringify(await getProfile(profileIdFor('owner')))).not.toContain('Emma');
    await setUserBook('owner', copy.workId!, 'read');
    expect(table.has(`${pk}|${sk}`)).toBe(false);
  });
});

describe('the shared catalogue is not a reader’s to edit', () => {
  it('keeps edits to your copy on your copy', async () => {
    const work = await upsertWork({ ...emma, coverUrl: 'https://covers.openlibrary.org/1.jpg' });
    const mine = await addBook('mallory', { ...emma, coverUrl: 'https://evil.example/x.png' });
    await updateBook('mallory', mine.id, { title: 'Changed', coverUrl: 'https://evil.example/y.png' });
    expect((await getBook('mallory', mine.id))!.title).toBe('Changed');
    expect((await getPublicBook(mine.workId!))!.work).toEqual(work);
  });
  it('files a copy under the looked-up book even if the title was corrected first', async () => {
    const work = await upsertWork(emma);
    await putEdition({ ...emma, workId: work.id });
    expect((await addBook('ann', { ...emma, title: 'Emma (Penguin)' })).workId).toBe(work.id);
  });
  it('starts a book nobody has, without a reader-chosen cover', async () => {
    const copy = await addBook('ann', { ...emma, coverUrl: 'https://evil.example/x.png' });
    expect((await getPublicBook(copy.workId!))!.work).toMatchObject({ title: 'Emma', editionIsbns: [emma.isbn] });
    expect((await getPublicBook(copy.workId!))!.work.coverUrl).toBeUndefined();
  });
});

describe('one book, one reader at a time', () => {
  it('refuses to promise the same book twice', async () => {
    const { copy, first, second } = await twoAsk();
    await updateBorrowRequest('owner', first.id, 'accepted');
    await expect(updateBorrowRequest('owner', second.id, 'accepted')).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('already promised') });
    expect((await getBook('owner', copy.id))!.loan!.withId).toBe('ann');
  });
  it.each([['owner', 'declined'], ['bob', 'cancelled']] as const)('stays off offer when %s has the other request %s', async (who, status) => {
    const { copy, first, second } = await twoAsk();
    await updateBorrowRequest('owner', first.id, 'accepted');
    expect((await updateBorrowRequest(who, second.id, status)).status).toBe(status);
    expect(await offered(copy.id)).toBe(false);
    expect((await getBook('owner', copy.id))!.loan!.requestId).toBe(first.id);
  });
  it('lets only one of two simultaneous accepts through', async () => {
    const { copy, first, second } = await twoAsk();
    const key = `USER#owner|COPY#${copy.id}`;
    raced = () => { const row = table.get(key)! as any; table.set(key, { ...row, value: { ...row.value, updatedAt: 'later', loan: { requestId: first.id, withId: 'ann' } } }); };
    await expect(updateBorrowRequest('owner', second.id, 'accepted')).rejects.toMatchObject({ statusCode: 409 });
    expect((await getBook('owner', copy.id))!.loan!.withId).toBe('ann');
    expect((table.get(`USER#owner|REQUEST#${copy.id}#bob`) as any).value.status).toBe('pending');
  });
  it('does not let a stale edit erase a loan', async () => {
    const { copy, first } = await twoAsk();
    const key = `USER#owner|COPY#${copy.id}`;
    raced = () => { const row = table.get(key)! as any; table.set(key, { ...row, value: { ...row.value, updatedAt: 'later', loan: { requestId: first.id } } }); };
    await expect(updateBook('owner', copy.id, { note: 'hi' })).rejects.toMatchObject({ statusCode: 409 });
    expect((await getBook('owner', copy.id))!.loan!.requestId).toBe(first.id);
  });
  it('brings a lent book back, and then the next reader can have it', async () => {
    const { copy, first, second } = await twoAsk();
    await updateBorrowRequest('owner', first.id, 'accepted');
    await updateBorrowRequest('owner', first.id, 'shipped');
    await updateBorrowRequest('ann', first.id, 'delivered');
    // Changing the shelf setting midway must not turn the loan into a gift.
    await updateBook('owner', copy.id, { availability: 'pass' });
    await updateBorrowRequest('ann', first.id, 'returned');
    expect(await offered(copy.id)).toBe(false);
    await updateBorrowRequest('owner', first.id, 'completed');
    expect(await offered(copy.id)).toBe(true);
    expect((await updateBorrowRequest('owner', second.id, 'accepted')).status).toBe('accepted');
  });
  it('hands a passed-on book over exactly once', async () => {
    const { copy, first } = await twoAsk('pass');
    await updateBorrowRequest('owner', first.id, 'accepted');
    await updateBorrowRequest('owner', first.id, 'shipped');
    await updateBorrowRequest('ann', first.id, 'delivered');
    await updateBorrowRequest('ann', first.id, 'completed');
    expect(await listBooks('owner')).toEqual([]);
    expect(await listBooks('ann')).toMatchObject([{ id: copy.id, ownerId: 'ann', availability: 'private' }]);
    expect(await offered(copy.id)).toBe(false);
  });
});

describe('removing a book', () => {
  it('is refused while it is promised, and allowed once that is cancelled', async () => {
    const { copy, first } = await twoAsk();
    await updateBorrowRequest('owner', first.id, 'accepted');
    await expect(removeBook('owner', copy.id)).rejects.toMatchObject({ statusCode: 409 });
    await updateBorrowRequest('owner', first.id, 'cancelled');
    expect(await removeBook('owner', copy.id)).toBe(true);
    expect(await offered(copy.id)).toBe(false);
  });
  it('leaves a request for a removed book declinable but not acceptable', async () => {
    const { copy, first, second } = await twoAsk();
    await removeBook('owner', copy.id);
    await expect(updateBorrowRequest('owner', first.id, 'accepted')).rejects.toMatchObject({ statusCode: 404 });
    expect((await updateBorrowRequest('owner', second.id, 'declined')).status).toBe('declined');
  });
});

describe('a loan between two readers, in person', () => {
  const today = '2027-01-10';
  const viewOf = async (who: string, id: string) => (await listLoans(who)).find((l) => l.id === id)!;
  /** Only ever take a step the page would have offered. */
  const press = async (who: string, id: string, to: any) => {
    const loan = await viewOf(who, id);
    expect(stepsFor(loan, loan.side)).toContain(to);
    return updateBorrowRequest(who, id, to);
  };
  it('goes from asking to home again using only the buttons offered', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'lend' });
    const { id } = await requestBook('ann', copy.id, 'local', 'I’m at the school gate on Fridays');
    expect(await viewOf('owner', id)).toMatchObject({ side: 'owner', other: { account: 'ann', name: 'A reader' }, message: expect.stringContaining('school gate') });
    expect(needs(await viewOf('owner', id), 'owner', today)).toBe(true);
    expect(needs(await viewOf('ann', id), 'requester', today)).toBe(false);
    await press('owner', id, 'accepted');
    expect(stepsFor(await viewOf('owner', id), 'owner')).not.toContain('shipped');
    await setDueDate('owner', id, '2027-01-09');
    await press('ann', id, 'delivered');
    expect((await getBook('owner', copy.id))!.loan!.status).toBe('held');
    expect(needs(await viewOf('ann', id), 'requester', today)).toBe(true); // overdue
    // The borrower cannot put someone else's book back on offer.
    await expect(updateBorrowRequest('ann', id, 'completed')).rejects.toMatchObject({ statusCode: 403 });
    await press('ann', id, 'returned');
    expect(await offered(copy.id)).toBe(false);
    await press('owner', id, 'completed');
    expect(await offered(copy.id)).toBe(true);
    expect((await requestBook('ann', copy.id)).status).toBe('pending'); // may ask again
  });
  it('gives a passed-on book to its new reader at the handover', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'pass' });
    const { id } = await requestBook('ann', copy.id);
    await press('owner', id, 'accepted');
    expect(stepsFor(await viewOf('ann', id), 'requester')).toEqual(['completed', 'cancelled']);
    await press('owner', id, 'completed');
    expect(await listBooks('ann')).toMatchObject([{ id: copy.id }]);
    expect(await listBooks('owner')).toEqual([]);
  });
  it('always leaves someone a way forward', async () => {
    for (const status of ['pending', 'accepted', 'shipped', 'delivered', 'returned'] as const) for (const kind of ['lend', 'pass'] as const) for (const deliveryMethod of ['local', 'post'] as const) {
      if (status === 'returned' && kind === 'pass') continue;
      const r = { status, kind, deliveryMethod } as any;
      expect([...stepsFor(r, 'owner'), ...stepsFor(r, 'requester')].filter((s) => s !== 'cancelled')).not.toEqual([]);
    }
  });
  it('carries messages both ways, and knows which are unread', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'lend' });
    const { id } = await requestBook('ann', copy.id);
    await sendLoanMessage('owner', id, ' Friday? ');
    const ann = await viewOf('ann', id);
    expect(conversation(ann)).toMatchObject([{ from: 'owner', text: 'Friday?' }]);
    expect([hasUnread(ann, 'requester'), hasUnread(await viewOf('owner', id), 'owner')]).toEqual([true, false]);
    await markLoanRead('ann', id);
    expect(hasUnread(await viewOf('ann', id), 'requester')).toBe(false);
    await expect(sendLoanMessage('mallory', id, 'hi')).rejects.toMatchObject({ statusCode: 404 });
    await updateBorrowRequest('ann', id, 'cancelled');
    await expect(sendLoanMessage('owner', id, 'hi')).rejects.toMatchObject({ statusCode: 409 });
  });
  it('keeps a message that crosses an accept', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'lend' });
    const { id } = await requestBook('ann', copy.id);
    raced = () => { for (const key of [`USER#owner|REQUEST#${copy.id}#ann`, `USER#ann|SENT#${copy.id}#owner`]) { const row = table.get(key)! as any; table.set(key, { ...row, value: { ...row.value, updatedAt: '2027-01-01T00:00:00.000Z', messages: [{ from: 'requester', text: 'Any day', at: 'x' }] } }); } };
    expect(await updateBorrowRequest('owner', id, 'accepted')).toMatchObject({ status: 'accepted', messages: [{ text: 'Any day' }] });
  });
  it('does not let asking twice wipe the first request', async () => {
    const { copy, first } = await twoAsk();
    await expect(requestBook('ann', copy.id)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('already asked') });
    raced = () => { const key = `USER#owner|REQUEST#${copy.id}#cat`; table.set(key, { pk: 'USER#owner', sk: `REQUEST#${copy.id}#cat`, value: { id: 'x', status: 'accepted' } }); };
    await expect(requestBook('cat', copy.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(isOpen((await viewOf('ann', first.id)).status)).toBe(true);
  });
  it('lets only the owner set a sensible return date', async () => {
    const { first } = await twoAsk();
    await updateBorrowRequest('owner', first.id, 'accepted');
    await expect(setDueDate('ann', first.id, '2027-02-01')).rejects.toMatchObject({ statusCode: 403 });
    expect(() => setDueDate('owner', first.id, 'soon')).toThrow('a date like');
    expect((await setDueDate('owner', first.id, '2027-02-01')).dueAt).toBe('2027-02-01');
  });
});

describe('readers waiting for a book', () => {
  const told = async (who: string) => (await listNotifications(who)).filter((n) => !n.read).length;
  it('are told when a lent book comes home, but not the reader who just had it', async () => {
    const { copy, first } = await twoAsk();
    for (const who of ['ann', 'cat', 'owner']) await setUserBook(who, copy.workId!, 'want');
    await updateBorrowRequest('owner', first.id, 'accepted');
    await updateBorrowRequest('ann', first.id, 'delivered');
    await updateBorrowRequest('ann', first.id, 'returned');
    expect(await told('cat')).toBe(0);
    await updateBorrowRequest('owner', first.id, 'completed');
    expect([await told('cat'), await told('ann'), await told('owner')]).toEqual([1, 0, 0]);
  });
  it('are told when a promise is called off, and only then', async () => {
    const { copy, first, second } = await twoAsk();
    await setUserBook('cat', copy.workId!, 'want');
    await updateBorrowRequest('owner', second.id, 'declined'); // it was free all along
    await updateBorrowRequest('owner', first.id, 'accepted');
    expect(await told('cat')).toBe(0);
    await updateBorrowRequest('owner', first.id, 'cancelled');
    expect(await told('cat')).toBe(1);
  });
  it('hear nothing when it is passed on, or no longer offered', async () => {
    const gift = await twoAsk('pass');
    await setUserBook('cat', gift.copy.workId!, 'want');
    await updateBorrowRequest('owner', gift.first.id, 'accepted');
    await updateBorrowRequest('owner', gift.first.id, 'completed');
    const lent = await twoAsk();
    table.delete(`USER#cat|NOTICE#${lent.copy.workId}#${lent.copy.id}`);
    await updateBorrowRequest('owner', lent.first.id, 'accepted');
    await updateBook('owner', lent.copy.id, { availability: 'private' });
    await updateBorrowRequest('owner', lent.first.id, 'cancelled');
    expect(await told('cat')).toBe(0);
  });
  it('are all told, however many, even when the table is busy', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'private' });
    const readers = Array.from({ length: 60 }, (_, i) => `r${i}`);
    for (const who of readers) await setUserBook(who, copy.workId!, 'want');
    busy = 2;
    await updateBook('owner', copy.id, { availability: 'lend' });
    expect(await Promise.all(readers.map(told))).toEqual(readers.map(() => 1));
  });
  it('never make the change itself look failed', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'private' });
    await setUserBook('cat', copy.workId!, 'want');
    await setUserBook('dan', copy.workId!, 'want');
    for (let i = 0; i < 9; i++) await setUserBook(`r${i}`, copy.workId!, 'want');
    busy = 99;
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await updateBook('owner', copy.id, { availability: 'lend' }))!.availability).toBe('lend');
    expect(quiet).toHaveBeenCalledWith(expect.stringContaining('could not tell'), expect.any(String));
    quiet.mockRestore();
  });
});

describe('one reading state per book', () => {
  const both = async (who: string, id: string) => {
    const copy = (await listBooks(who)).find((b) => b.id === id)!;
    return [copy.readingState, (await getPublicBook(copy.workId!, who))!.userBook?.state];
  };
  it('agrees wherever it is changed, on every copy, and can go back to unread', async () => {
    const one = await addBook('owner', { ...emma, readingState: 'reading' });
    const two = await addBook('owner', emma);
    expect([one.readingState, two.readingState]).toEqual(['reading', 'reading']);
    await setUserBook('owner', one.workId!, 'dnf');
    expect(await both('owner', one.id)).toEqual(['dnf', 'dnf']);
    expect((await updateBook('owner', two.id, { readingState: 'unread' }))!.readingState).toBe('unread');
    expect(await both('owner', one.id)).toEqual(['unread', 'unread']);
  });
  it('settles rows that already disagree in favour of the book’s own record', async () => {
    const copy = await addBook('owner', emma);
    const row = table.get(`USER#owner|COPY#${copy.id}`)! as any;
    row.value.readingState = 'reading';
    expect((await getBook('owner', copy.id))!.readingState).toBe('reading'); // no record yet
    await setUserBook('owner', copy.workId!, 'read');
    expect(await both('owner', copy.id)).toEqual(['read', 'read']);
    await updateBook('owner', copy.id, { note: 'hi' });
    expect(await both('owner', copy.id)).toEqual(['read', 'read']);
  });
});

describe('asking again', () => {
  it('keeps the finished request, on both sides, and works on the new one', async () => {
    const { copy, first } = await twoAsk();
    await updateBorrowRequest('owner', first.id, 'accepted');
    await sendLoanMessage('owner', first.id, 'Friday?');
    await updateBorrowRequest('ann', first.id, 'cancelled');
    const again = await requestBook('ann', copy.id);
    await updateBorrowRequest('owner', again.id, 'declined');
    const third = await requestBook('ann', copy.id);
    await expect(requestBook('ann', copy.id)).rejects.toMatchObject({ statusCode: 409 });
    await updateBorrowRequest('owner', third.id, 'accepted');
    for (const who of ['ann', 'owner']) {
      const mine = (await listLoans(who)).filter((l) => l.requesterId === 'ann');
      expect(Object.fromEntries(mine.map((l) => [l.id, l.status]))).toEqual({ [first.id]: 'cancelled', [again.id]: 'declined', [third.id]: 'accepted' });
      expect(mine.find((l) => l.id === first.id)!.messages).toMatchObject([{ text: 'Friday?' }]);
    }
    await expect(updateBorrowRequest('owner', first.id, 'accepted')).rejects.toThrow('cannot become');
  });
});

describe('a reader’s own shelves and photos', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64');
  const picturesOf = (id: string) => [...table.keys()].filter((key) => key.includes(`PHOTO#${id}`)).length;

  test('a photo is kept for its owner only, and never shown with the book on offer', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'lend' });
    const kept = await setPhoto('owner', copy.id, 'spine', jpeg, 0.2);
    expect(await getPhotos('owner', [{ copyId: copy.id, kind: 'spine' }])).toEqual([{ copyId: copy.id, kind: 'spine', id: kept.photos!.spine!.id, data: jpeg }]);
    expect(await getPhotos('ann', [{ copyId: copy.id, kind: 'spine' }])).toEqual([]);
    await expect(setPhoto('ann', copy.id, 'cover', jpeg, 0.7)).rejects.toThrow('not found');
    expect(JSON.stringify([await listDiscovery(), await getPublicBook(copy.workId!, 'ann')])).not.toMatch(/photo|spine/i);
    expect((await removePhoto('owner', copy.id, 'spine')).photos).toEqual({});
    expect(picturesOf(copy.id)).toBe(0);
  });
  test('only a sensible JPEG is kept', async () => {
    const copy = await addBook('owner', emma);
    await expect(setPhoto('owner', copy.id, 'spine', Buffer.from('<svg/>').toString('base64'), 0.2)).rejects.toThrow('JPEG');
    await expect(setPhoto('owner', copy.id, 'spine', `/9j/${'A'.repeat(200_000)}`, 0.2)).rejects.toThrow('too large');
    await expect(setPhoto('owner', copy.id, 'spine', jpeg, NaN)).rejects.toThrow('shape');
  });
  test('photos leave with the book, given away or removed', async () => {
    const { copy, first } = await twoAsk('pass');
    await setPhoto('owner', copy.id, 'cover', jpeg, 0.7);
    await updateBorrowRequest('owner', first.id, 'accepted');
    await updateBorrowRequest('ann', first.id, 'completed');
    expect((await getBook('ann', copy.id))!.photos).toBeUndefined();
    expect(picturesOf(copy.id)).toBe(0);
    await setPhoto('ann', copy.id, 'cover', jpeg, 0.7);
    await removeBook('ann', copy.id);
    expect(picturesOf(copy.id)).toBe(0);
  });
  test('a stale arrangement cannot overwrite a newer one', async () => {
    const start = await getShelves('owner');
    const named = (name: string) => ({ ...start, shelves: [{ ...start.shelves[0], name }] });
    const saved = await saveShelves('owner', named('Hall'));
    await expect(saveShelves('owner', named('Attic'))).rejects.toMatchObject({ statusCode: 409 });
    await saveShelves('owner', { ...named('Study'), version: saved.version });
    expect((await getShelves('owner')).shelves[0].name).toBe('Study');
    expect((await getShelves('ann')).version).toBe(0);
  });

  test('visitors see the shelves with only what is on offer, and no sign of the rest', async () => {
    const add = (n: number, availability: 'private' | 'lend' | 'pass') => addBook('owner', { ...emma, isbn: `978000000000${n}`, title: `Book ${n}`, availability });
    const [a, secret, b, hidden, c] = [await add(1, 'lend'), await add(2, 'private'), await add(3, 'pass'), await add(4, 'private'), await add(5, 'lend')];
    await saveShelves('owner', { version: 0, pose: { [a.id]: 'flat', [secret.id]: 'face' }, shelves: [
      { id: 'sbedroom', name: 'By the bed', books: [b.id, secret.id] },
      { id: 'ssafe', name: 'Locked cupboard', books: [hidden.id] },
      { id: 'shall', name: 'Hall', books: [c.id, a.id] },
    ] });
    const kept = await setPhoto('owner', secret.id, 'cover', jpeg, 0.7);
    const seen = (await getProfile(profileIdFor('owner')))!;
    expect(seen.shelves).toEqual([{ books: [b.id] }, { books: [c.id, a.id] }]);
    expect(seen.pose).toEqual({ [a.id]: 'flat' });
    const all = JSON.stringify(seen);
    for (const word of [secret.id, hidden.id, 'By the bed', 'Locked', 'Hall', 'sbedroom', 'ssafe', kept.photos!.cover!.id, 'version', 'ownerId']) expect(all).not.toContain(word);

    // Out on loan is not on offer either, and leaves no gap.
    const { request } = await requestBook('ann', c.id) as unknown as { request?: { id: string } };
    const loanId = request?.id ?? (await listLoans('owner')).find((loan) => loan.copyId === c.id)!.id;
    await updateBorrowRequest('owner', loanId, 'accepted');
    expect((await getProfile(profileIdFor('owner')))!.shelves).toEqual([{ books: [b.id] }, { books: [a.id] }]);
  });
  test('others see a photo only while its book is on offer and its owner agrees', async () => {
    const me = profileIdFor('owner');
    const copy = await addBook('owner', { ...emma, availability: 'lend' });
    const id = (await setPhoto('owner', copy.id, 'spine', jpeg, 0.2)).photos!.spine!.id;
    const shown = async () => [(await getProfile(me))!.books[0]?.photos?.spine?.id, await getShownPhoto(me, copy.id, 'spine', id)];
    expect(await shown()).toEqual([id, jpeg]);
    expect(await getShownPhoto(profileIdFor('ann'), copy.id, 'spine', id)).toBeNull();
    expect(await getShownPhoto(me, copy.id, 'spine', 'guess')).toBeNull();
    expect(await getShownPhoto(me, copy.id, 'cover', id)).toBeNull();

    await setShowPhotos('owner', false);
    expect(await shown()).toEqual([undefined, null]);
    await setShowPhotos('owner', true);
    await updateBook('owner', copy.id, { availability: 'private' });
    expect(await shown()).toEqual([undefined, null]);
    await updateBook('owner', copy.id, { availability: 'lend' });
    expect(await shown()).toEqual([id, jpeg]);

    // Taken when the page said only its owner could see it, so still true.
    const row = [...table.values()].find((item) => (item as { sk: string }).sk === `COPY#${copy.id}` && (item as { pk: string }).pk === 'USER#owner') as unknown as { value: { photos: { spine: { shown?: true } } } };
    delete row.value.photos.spine.shown;
    expect(await shown()).toEqual([undefined, null]);
    expect(await getPhotos('owner', [{ copyId: copy.id, kind: 'spine' }])).toHaveLength(1);
  });
  test('a reader who never arranged anything still has a shelf to look along', async () => {
    const copy = await addBook('owner', { ...emma, availability: 'lend' });
    expect((await getProfile(profileIdFor('owner')))!.shelves).toEqual([{ books: [copy.id] }]);
    expect(await getProfile('nobody')).toBeNull();
  });
});
