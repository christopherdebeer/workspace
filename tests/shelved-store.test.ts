/**
 * Shelved with more than one reader in it: what is private, what is shared, and
 * who holds a book. Runs the real store against an in-memory table that honours
 * the condition expressions, because those are what stop two readers winning.
 */
type Row = { pk: string; sk: string; [k: string]: unknown };
const table = new Map<string, Row>();
/** Runs once, just before the next transaction: another reader getting in first. */
let raced: (() => void) | undefined;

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
      return { Items: [...table.values()].filter((r) => r.pk === pk && r.sk.startsWith(prefix)) };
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

import { addBook, getBook, listBooks, listDiscovery, putEdition, removeBook, requestBook, updateBook, updateBorrowRequest } from '../cells/shelved/lib/store';
import { getProfile, getPublicBook, listUserBooks, profileIdFor, setUserBook, upsertWork } from '../cells/shelved/lib/social';

const emma = { isbn: '9780141439518', title: 'Emma', authors: ['Jane Austen'] };
const offered = async (id: string) => (await listDiscovery()).some((b) => b.id === id);
const twoAsk = async (availability: 'lend' | 'pass' = 'lend') => {
  const copy = await addBook('owner', { ...emma, availability });
  return { copy, first: await requestBook('ann', copy.id), second: await requestBook('bob', copy.id) };
};
beforeEach(() => { table.clear(); raced = undefined; });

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
