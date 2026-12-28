/** What has to hold before people who don't know each other share this cell. */
const table = new Map<string, any>();
jest.mock('@aws-sdk/client-dynamodb', () => ({ DynamoDBClient: class {} }));
const events: any[] = [];
jest.mock('@aws-sdk/client-eventbridge', () => ({ EventBridgeClient: class { async send(c: any) { events.push(JSON.parse(c.i.Entries[0].Detail)); return {}; } }, PutEventsCommand: class { constructor(public i: any) {} } }), { virtual: true });
jest.mock('@aws-sdk/lib-dynamodb', () => {
  class Command { constructor(public input: any) {} }
  const [Get, Put, Query, Transact, Batch] = [0, 1, 2, 3, 4].map(() => class extends Command {});
  const id = (k: any) => `${k.pk}|${k.sk}`;
  // Enough of a condition: new rows must be new, and versions must match.
  const holds = (op: any): boolean => {
    if (!op.ConditionExpression) return true;
    const row = table.get(id(op.Item ?? op.Key));
    if (/attribute_not_exists\(pk\)/.test(op.ConditionExpression)) return !row;
    const want = Object.values(op.ExpressionAttributeValues ?? {});
    return !!row && want.every((v) => v === row.value.id || v === row.value.updatedAt);
  };
  const send = async (c: any) => {
    const input = structuredClone(c.input);
    if (c instanceof Get) return { Item: structuredClone(table.get(id(input.Key))) };
    if (c instanceof Put) { table.set(id(input.Item), input.Item); return {}; }
    if (c instanceof Batch) { for (const r of Object.values(input.RequestItems)[0] as any[]) table.set(id(r.PutRequest.Item), r.PutRequest.Item); return {}; }
    if (c instanceof Transact) {
      const ops = input.TransactItems.map((i: any) => Object.entries(i)[0]);
      if (!ops.every(([, op]: any) => holds(op))) throw Object.assign(new Error('no'), { name: 'TransactionCanceledException', CancellationReasons: ops.map(([, op]: any) => ({ Code: holds(op) ? 'None' : 'ConditionalCheckFailed' })) });
      for (const [kind, op] of ops as any) kind === 'Put' ? table.set(id(op.Item), op.Item) : kind === 'Delete' ? table.delete(id(op.Key)) : 0;
      return {};
    }
    const { ':pk': pk, ...rest } = input.ExpressionAttributeValues; const prefix = Object.values(rest)[0] as string ?? '';
    const rows = [...table.values()].filter((r) => r.pk === pk && r.sk.startsWith(prefix)).sort((a, b) => (a.sk < b.sk ? -1 : 1));
    const from = input.ExclusiveStartKey?.at ?? 0; const size = Math.min(input.Limit ?? 10, 10); // small pages, so forgetting to follow them shows
    return { Items: structuredClone(rows.slice(from, from + size)), LastEvaluatedKey: from + size < rows.length ? { at: from + size } : undefined };
  };
  return { DynamoDBDocumentClient: { from: () => ({ send }) }, GetCommand: Get, PutCommand: Put, QueryCommand: Query, TransactWriteCommand: Transact, BatchWriteCommand: Batch };
});

import { handler } from '../cells/shelved/index';
import { profileIdFor } from '../cells/shelved/lib/social';
import { safeCover, toIsbn } from '../cells/shelved/shared/books';

const send = async (path: string, method: string, caller?: string, body?: unknown) => { const r: any = await handler({ rawPath: path, requestContext: { http: { method } }, headers: { 'x-cell-caller': caller }, body: body ? JSON.stringify(body) : undefined }); return { status: r.statusCode as number, body: JSON.parse(r.body) }; };
const call = async (caller: string, tool: string, args: unknown = {}) => { const r = await send(`/_tools/${tool}`, 'POST', caller, args); if (r.status !== 200) throw Object.assign(new Error(r.body.error), { status: r.status }); return r.body; };
const get = async (path: string) => (await send(path, 'GET')).body;
const emma = { isbn: '9780141439518', title: 'Emma', authors: ['Jane Austen'] };
const web = (answer: (url: string) => unknown) => jest.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => { const body = answer(String(url)); return { ok: !!body, json: async () => body } as any; });
beforeEach(() => { table.clear(); events.length = 0; jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => jest.restoreAllMocks());

describe('what may be stored about a book', () => {
  it('keeps covers from the catalogues only', async () => {
    for (const url of ['https://covers.openlibrary.org/b/id/1-L.jpg', 'https://books.google.com/books/content?id=x&img=1']) expect(safeCover(url)).toBe(url);
    for (const url of ['https://evil.example/x.png', 'http://covers.openlibrary.org/b/id/1-L.jpg', 'https://covers.openlibrary.org.evil.example/b/1', 'https://covers.openlibrary.org@evil.example/b/1', 'https://books.google.com/url?q=https://evil.example', 7]) expect(safeCover(url)).toBeUndefined();
    const { copy } = await call('ann', 'add_book', { ...emma, availability: 'lend', coverUrl: 'https://evil.example/x.png' });
    await call('ann', 'update_copy', { id: copy.id, coverUrl: 'https://evil.example/y.png' });
    expect(JSON.stringify([...table.values()])).not.toContain('evil.example');
  });
  it('drops odd shapes and cuts long text, adding and editing', async () => {
    const odd = { title: 'x'.repeat(5000), authors: Array(50).fill('y'.repeat(900)), condition: { a: 1 }, publisher: ['z'], publishedDate: 'd'.repeat(900), genres: [{}, 'Fiction'] };
    const { copy } = await call('ann', 'add_book', { isbn: emma.isbn, ...odd });
    expect(copy).toMatchObject({ title: 'x'.repeat(300), genres: ['Fiction'] });
    expect(copy.condition ?? copy.publisher).toBeUndefined();
    await call('ann', 'update_copy', { id: copy.id, ...odd, condition: 'fair' });
    const after = (await call('ann', 'update_copy', { id: copy.id, condition: { a: 1 } })).copy;
    expect(after.condition).toBe('fair');
    expect(JSON.stringify(after).length).toBeLessThan(3000);
  });
  it('knows a book’s number from a price or a slip of the finger', () => {
    expect(['978-0-14-143951-8', '0141439513', '080442957X'].map(toIsbn)).toEqual([emma.isbn, emma.isbn, '9780804429573']);
    expect(['9780141439519', '5012345678900', '12345', undefined].map(toIsbn)).toEqual([undefined, undefined, undefined, undefined]);
  });
  it('takes a book with no ISBN, but not a wrong one', async () => {
    const { copy } = await call('ann', 'add_book', { title: 'Village Recipes', availability: 'lend' });
    expect(copy).toMatchObject({ isbn: '', title: 'Village Recipes', authors: [] });
    expect((await get(`/api/works/${copy.workId}`)).work.editionIsbns).toEqual([]);
    await expect(call('ann', 'add_book', { ...emma, isbn: '9780141439519' })).rejects.toThrow(/not valid/);
    await expect(call('ann', 'add_book', { isbn: emma.isbn })).rejects.toThrow(/title/);
  });
});

describe('who people are', () => {
  it('shows today’s name everywhere, after a rename', async () => {
    await call('ann', 'update_profile', { displayName: 'Oldname', handle: 'ann' });
    const { copy } = await call('ann', 'add_book', { ...emma, availability: 'lend' });
    await call('bob', 'follow_profile', { profileId: profileIdFor('ann') });
    await call('ann', 'follow_profile', { profileId: profileIdFor('bob') });
    await call('ann', 'update_profile', { displayName: 'Newname' });
    const seen = JSON.stringify([await get('/api/discover'), await get('/api/profiles'), await get(`/api/profiles/${profileIdFor('ann')}`), await get(`/api/works/${copy.workId}`), await call('bob', 'home'), await call('bob', 'browse_available')]);
    expect(seen).toContain('Newname’s shelf'); expect(seen).not.toContain('Oldname');
  });
  it('gives a handle to one reader, frees it when they change, and refuses account names', async () => {
    await call('ann', 'update_profile', { handle: 'Austen' });
    await expect(call('bob', 'update_profile', { handle: 'austen' })).rejects.toMatchObject({ status: 409, message: '@austen is taken. Try another.' });
    await expect(call('bob', 'update_profile', { handle: 'ann' })).rejects.toMatchObject({ status: 409 });
    await call('ann', 'update_profile', { handle: 'ann' });
    expect((await call('bob', 'update_profile', { handle: 'austen' })).profile.handle).toBe('austen');
    const both = await Promise.allSettled([call('cat', 'update_profile', { handle: 'same' }), call('dan', 'update_profile', { handle: 'same' })]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });
  it('changes only the parts of a profile that were sent', async () => {
    await call('ann', 'update_profile', { displayName: 'Ann', bio: 'Trains', location: 'Leith', favouriteGenres: ['Essays'] });
    expect((await call('ann', 'update_profile', { displayName: 'Anna', bio: '' })).profile).toMatchObject({ displayName: 'Anna', location: 'Leith', favouriteGenres: ['Essays'] });
    expect((await call('ann', 'home')).social.profile.bio).toBeUndefined();
  });
});

describe('asking', () => {
  const offer = async (availability = 'lend', book: object = emma) => (await call('ann', 'add_book', { ...book, availability })).copy;
  it('stays a loan if the owner switches to passing on before saying yes', async () => {
    const copy = await offer();
    const { request } = await call('bob', 'request_book', { copyId: copy.id });
    await call('ann', 'update_copy', { id: copy.id, availability: 'pass' });
    expect((await call('ann', 'update_borrow_request', { requestId: request.id, status: 'accepted' })).request.kind).toBe('lend');
    expect((await call('ann', 'update_borrow_request', { requestId: request.id, status: 'delivered' })).request.status).toBe('delivered');
    expect((await call('ann', 'list_books')).books).toHaveLength(1);
  });
  it('cannot be used to flood someone’s inbox', async () => {
    const copy = await offer();
    let sent = 0;
    for (let i = 0; i < 12; i++) try { const { request } = await call('bob', 'request_book', { copyId: copy.id }); sent++; await call('bob', 'update_borrow_request', { requestId: request.id, status: 'cancelled' }); } catch (err) { expect(err).toMatchObject({ status: 429 }); }
    expect([sent, events.length]).toEqual([8, 8]);
    await call('cat', 'request_book', { copyId: copy.id });
  });
  it('leaves a message unread if it came after the screen was drawn', async () => {
    const { request } = await call('bob', 'request_book', { copyId: (await offer()).id });
    const drawn = (await call('ann', 'send_loan_message', { requestId: request.id, text: 'one' })).request;
    await call('ann', 'send_loan_message', { requestId: request.id, text: 'two' });
    const seen = (await call('bob', 'mark_loan_read', { requestId: request.id, upTo: drawn.updatedAt })).request;
    expect(seen.messages.filter((m: any) => m.at > seen.seen.requester).map((m: any) => m.text)).toEqual(['two']);
  });
  it('tells people still waiting when the book is removed or passed on', async () => {
    const [gone, given] = [await offer(), await offer('pass', { title: 'Persuasion' })];
    await call('bob', 'request_book', { copyId: gone.id });
    await call('ann', 'remove_copy', { id: gone.id });
    await call('bob', 'request_book', { copyId: given.id });
    const { request } = await call('cat', 'request_book', { copyId: given.id });
    for (const status of ['accepted', 'completed']) await call('ann', 'update_borrow_request', { requestId: request.id, status });
    expect((await call('bob', 'list_borrow_requests')).outgoing.map((r: any) => r.status)).toEqual(['declined', 'declined']);
    expect(events.filter((e) => e.user === 'bob' && /said no/.test(e.line))).toHaveLength(2);
  });
  it('lets an owner give up on a parcel that never arrived', async () => {
    const { request } = await call('bob', 'request_book', { copyId: (await offer()).id, deliveryMethod: 'post' });
    for (const status of ['accepted', 'shipped', 'cancelled']) await call('ann', 'update_borrow_request', { requestId: request.id, status });
    expect((await call('ann', 'list_books')).books[0].loan).toBeUndefined();
  });
  it('browses the newest books, however many there are', async () => {
    for (let i = 0; i < 70; i++) table.set(`DISCOVER|COPY#${String(i).padStart(3, '0')}`, { pk: 'DISCOVER', sk: `COPY#${String(i).padStart(3, '0')}`, value: { id: `c${i}`, title: `B${i}`, shelfId: 's', shelfLabel: 'S', availability: 'lend', addedAt: String(1000 + i) } });
    expect((await get('/api/discover')).books[0].id).toBe('c69');
    expect((await call('ann', 'browse_for_me')).books).toHaveLength(70);
  });
});

describe('the catalogues', () => {
  it('finds books by title, with no ISBN claimed', async () => {
    const asked = web((url) => url.includes('search.json') ? { docs: [{ title: 'Emma', author_name: ['Jane Austen'], cover_i: 5, first_publish_year: 1815 }, {}] } : null);
    expect((await call('ann', 'search_books', { query: 'emma & co' })).books).toEqual([{ title: 'Emma', authors: ['Jane Austen'], publishedDate: '1815', coverUrl: 'https://covers.openlibrary.org/b/id/5-L.jpg' }]);
    expect(String(asked.mock.calls[0][0])).toContain('q=emma%20%26%20co&');
  });
  it('tries the second catalogue, and says when neither answers', async () => {
    web((url) => url.includes('googleapis') ? { items: [{ volumeInfo: { title: 'Emma' } }] } : null);
    expect((await call('ann', 'search_books', { query: 'emma' })).books).toMatchObject([{ title: 'Emma' }]);
    web(() => null);
    await expect(call('ann', 'search_books', { query: 'emma' })).rejects.toThrow(/aren’t answering/);
  });
  it('keeps an ISBN on one book when the catalogues disagree about its title', async () => {
    web((url) => url.includes('googleapis') ? { items: [{ volumeInfo: { title: 'Emma', authors: ['Jane Austen'] } }] } : null);
    const first = (await call('ann', 'lookup_isbn', { isbn: '0141439513' })).edition;
    web((url) => url.includes('/api/books') ? { [`ISBN:${emma.isbn}`]: { title: 'Emma: a novel' } } : null);
    const later = (await call('bob', 'lookup_isbn', { isbn: emma.isbn })).edition;
    expect([later.title, later.workId]).toEqual(['Emma: a novel', first.workId]);
  });
  it('gets everything about a book in one request, and asks again only for a missing cover', async () => {
    const book = { title: 'Emma', authors: [{ name: 'Jane Austen' }], publishers: [{ name: 'Penguin' }], subjects: [{ name: 'Fiction' }, { name: 'nyt:x=1' }], number_of_pages: 474, cover: { large: 'https://covers.openlibrary.org/b/id/9-L.jpg' } };
    const asked = web((url) => url.includes('/api/books') ? { [`ISBN:${emma.isbn}`]: book } : null);
    expect((await call('ann', 'lookup_isbn', { isbn: emma.isbn })).edition).toMatchObject({ title: 'Emma', authors: ['Jane Austen'], publisher: 'Penguin', genres: ['Fiction'], pages: 474, coverUrl: book.cover.large });
    expect(asked.mock.calls.filter(([url]) => String(url).includes('openlibrary'))).toHaveLength(1);
    table.clear();
    web((url) => url.includes('/api/books') ? { [`ISBN:${emma.isbn}`]: { ...book, cover: undefined } } : url.includes('search.json') ? { docs: [{ cover_i: 7 }] } : null);
    expect((await call('ann', 'lookup_isbn', { isbn: emma.isbn })).edition.coverUrl).toBe('https://covers.openlibrary.org/b/id/7-L.jpg');
  });
  it('looks nothing up for a number that is not a book', async () => {
    const asked = web(() => null);
    const alarm = jest.spyOn(console, 'error');
    expect((await send('/api/isbn/5012345678900', 'GET')).status).toBe(400);
    expect(asked).not.toHaveBeenCalled();
    expect((await send(`/api/isbn/${emma.isbn}`, 'GET')).status).toBe(404);
    expect(alarm).not.toHaveBeenCalled(); // an unknown book is not a fault
  });
});
