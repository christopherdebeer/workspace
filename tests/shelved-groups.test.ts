/** Who can see whom: only people in a group together, and only for as long as they are. */
const table = new Map<string, any>();
let raced: (() => void) | undefined;
jest.mock('@aws-sdk/client-dynamodb', () => ({ DynamoDBClient: class {} }));
jest.mock('@aws-sdk/client-eventbridge', () => ({ EventBridgeClient: class { async send() { return {}; } }, PutEventsCommand: class {} }), { virtual: true });
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const command = (kind: string) => class { kind = kind; constructor(public input: any) {} };
  const id = (k: any) => `${k.pk}|${k.sk}`;
  const holds = (op: any): boolean => !op.ConditionExpression || op.ConditionExpression.split(' AND ').every((clause: string) => {
    const at = (path: string) => path.split('.').reduce((v, p) => v?.[op.ExpressionAttributeNames?.[p] ?? p], table.get(id(op.Item ?? op.Key)));
    const missing = clause.match(/^attribute_not_exists\((.+)\)$/);
    if (missing) return at(missing[1]) === undefined;
    const [path, value] = clause.split(' = ');
    return at(path) !== undefined && at(path) === op.ExpressionAttributeValues[value];
  });
  const send = async ({ kind, input: given }: any) => {
    const input = structuredClone(given);
    if (kind === 'get') return { Item: structuredClone(table.get(id(input.Key))) };
    if (kind === 'put') { table.set(id(input.Item), input.Item); return {}; }
    if (kind === 'batch') { for (const r of Object.values(input.RequestItems)[0] as any[]) table.set(id(r.PutRequest.Item), r.PutRequest.Item); return {}; }
    if (kind === 'transact') {
      const race = raced; raced = undefined; race?.();
      const ops = input.TransactItems.map((t: any) => t.Put ?? t.Delete);
      if (new Set(ops.map((o: any) => id(o.Item ?? o.Key))).size !== ops.length) throw new Error('two writes to one row');
      if (!ops.every(holds)) throw Object.assign(new Error('no'), { name: 'TransactionCanceledException' });
      for (const o of ops) o.Item ? table.set(id(o.Item), o.Item) : table.delete(id(o.Key));
      return {};
    }
    const { ':pk': pk, ...rest } = input.ExpressionAttributeValues; const prefix = (Object.values(rest)[0] as string) ?? '';
    const rows = [...table.values()].filter((r) => r.pk === pk && r.sk.startsWith(prefix)).sort((a, b) => (a.sk < b.sk ? -1 : 1));
    const from = input.ExclusiveStartKey?.at ?? 0; const to = from + Math.min(input.Limit ?? 3, 3); // tiny pages, so forgetting to follow them shows
    return { Items: structuredClone(rows.slice(from, to)), LastEvaluatedKey: to < rows.length ? { at: to } : undefined };
  };
  return { DynamoDBDocumentClient: { from: () => ({ send }) }, GetCommand: command('get'), PutCommand: command('put'), QueryCommand: command('query'), TransactWriteCommand: command('transact'), BatchWriteCommand: command('batch') };
});

import { handler } from '../cells/shelved/index';
import { profileIdFor } from '../cells/shelved/lib/social';
import { listLoans } from '../cells/shelved/lib/store';
import { toRate } from '../cells/shelved/shared/loans';

const send = async (path: string, method = 'GET', caller?: string, body?: unknown) => { const r: any = await handler({ rawPath: path, requestContext: { http: { method } }, headers: { 'x-cell-caller': caller }, body: body ? JSON.stringify(body) : undefined }); return { status: r.statusCode as number, headers: r.headers, text: r.body as string }; };
const call = async (caller: string, tool: string, args: unknown = {}) => { const r = await send(`/_tools/${tool}`, 'POST', caller, args); const body = JSON.parse(r.text); if (r.status !== 200) throw Object.assign(new Error(body.error), { status: r.status }); return body; };
const make = async (who: string, name = 'School gate') => (await call(who, 'create_group', { name })).group;
const join = (who: string, code: string, displayName?: string) => call(who, 'join_group', { code, displayName });
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64');
const emma = { isbn: '9780141439518', title: 'Emma', authors: ['Jane Austen'], availability: 'lend' };
/** Every way one reader could see another's book. */
const sees = async (who: string, copy: any) => [
  (await call(who, 'browse_available')).books.length,
  (await call(who, 'get_book', { workId: copy.workId })).book.copies.length,
  (await call(who, 'get_reader', { profileId: profileIdFor('ann') })).reader?.books.length ?? 0,
  (await call(who, 'get_photos', { photos: [{ copyId: copy.id, kind: 'spine' }] })).photos.length,
];
/** Ann and Bob in one group; Cat in another, which the owner of the cell began. */
let gate: any; let copy: any;
beforeEach(async () => {
  table.clear(); raced = undefined;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const first = await make('c15r', 'Street');
  await join('cat', first.code); await join('ann', first.code); await call('ann', 'leave_group', { groupId: first.id });
  gate = await make('ann'); await join('bob', gate.code);
  copy = (await call('ann', 'add_book', emma)).copy;
  await call('ann', 'set_photo', { id: copy.id, kind: 'spine', data: jpeg, ratio: 0.2 });
});
afterEach(() => jest.restoreAllMocks());

it('lets nobody in without an invitation, to anything', async () => {
  const { tools } = JSON.parse((await send('/_tools', 'GET', 'c15r')).text);
  expect(tools.length).toBeGreaterThan(30);
  for (const { name } of tools.filter((tool: any) => tool.name !== 'join_group')) await expect(call('stranger', name)).rejects.toMatchObject({ status: 403, message: expect.stringContaining('by invitation') });
  await expect(join('stranger', 'x'.repeat(22))).rejects.toMatchObject({ status: 404 });
  expect([...table.keys()].filter((key) => key.includes('stranger'))).toEqual([]);
  await join('stranger', gate.code, 'Sam');
  expect((await call('stranger', 'home')).profile.displayName).toBe('Sam');
});

it('shows a book on offer to the group and to nobody else', async () => {
  expect(await sees('bob', copy)).toEqual([1, 1, 1, 1]);
  expect(await sees('cat', copy)).toEqual([0, 0, 0, 0]);
  await expect(call('cat', 'request_book', { copyId: copy.id })).rejects.toMatchObject({ status: 404 });
  expect((await call('bob', 'request_book', { copyId: copy.id })).request.status).toBe('pending');
});

it('tells the public about a book, never who has it', async () => {
  const page = await send(`/api/works/${copy.workId}`);
  expect(JSON.parse(page.text)).toMatchObject({ work: { title: 'Emma' }, copies: [] });
  for (const path of ['/api/discover', '/api/profiles', `/api/profiles/${profileIdFor('ann')}`, `/api/photos/${profileIdFor('ann')}/${copy.id}/spine/x`]) expect((await send(path)).text).not.toMatch(/Emma|shelf/);
});

it('tells only the group when a book someone wants is offered', async () => {
  await call('ann', 'update_copy', { id: copy.id, availability: 'private' });
  for (const who of ['bob', 'cat']) await call(who, 'set_user_book', { workId: copy.workId, state: 'want' });
  await call('ann', 'update_copy', { id: copy.id, availability: 'lend' });
  const told = async (who: string) => (await call(who, 'home')).notifications.length;
  expect([await told('bob'), await told('cat')]).toEqual([1, 0]);
});

it('ends everything when someone is removed, their old link included', async () => {
  await expect(call('bob', 'remove_member', { groupId: gate.id, profileId: profileIdFor('ann') })).rejects.toMatchObject({ status: 403 });
  const after = (await call('ann', 'remove_member', { groupId: gate.id, profileId: profileIdFor('bob') })).group;
  expect(after.members.map((m: any) => m.id)).toEqual([profileIdFor('ann')]);
  expect(await sees('bob', copy)).toEqual([0, 0, 0, 0]);
  await expect(join('bob', gate.code)).rejects.toMatchObject({ status: 404 });
  expect((await call('bob', 'list_groups')).groups).toEqual([]);
  await join('bob', after.code);
  expect(await sees('bob', copy)).toEqual([1, 1, 1, 1]);
});

it('keeps groups that share a member apart', async () => {
  const other = await make('bob', 'Book club'); await join('cat', other.code);
  expect(await sees('cat', copy)).toEqual([0, 0, 0, 0]);
  expect((await call('cat', 'list_groups')).groups.map((g: any) => g.name)).toEqual(['Book club', 'Street']);
  await expect(call('cat', 'rename_group', { groupId: gate.id, name: 'Mine' })).rejects.toMatchObject({ status: 404 });
});

it('hands the group on when whoever runs it leaves, and closes it after the last', async () => {
  await call('ann', 'leave_group', { groupId: gate.id });
  expect((await call('bob', 'list_groups')).groups[0]).toMatchObject({ mine: true, members: [{ id: profileIdFor('bob') }] });
  expect(await sees('bob', copy)).toEqual([0, 0, 0, 0]);
  await call('bob', 'leave_group', { groupId: gate.id });
  expect(JSON.stringify([...table.entries()])).not.toContain(gate.id);
  expect((await call('bob', 'list_books')).books).toEqual([]); // still a reader
});

it('does not let someone in on a link replaced while they were joining', async () => {
  raced = () => { const row = table.get(`GROUP#${gate.id}|META`); row.value = { ...row.value, code: 'new', updatedAt: 'later' }; };
  await expect(join('cat', gate.code)).rejects.toMatchObject({ status: 409 });
  expect(await sees('cat', copy)).toEqual([0, 0, 0, 0]);
});

it('shows an invitation without its members, and joining twice changes nothing', async () => {
  await call('ann', 'update_profile', { displayName: 'Ann' });
  expect(JSON.parse((await send(`/api/invites/${gate.code}`)).text)).toEqual({ name: 'School gate', runBy: 'Ann', members: 2 });
  expect((await send('/api/invites/nope')).status).toBe(404);
  expect((await join('bob', gate.code)).group.members).toHaveLength(2);
  const renewed = (await call('ann', 'renew_invite', { groupId: gate.id })).group;
  expect((await send(`/api/invites/${gate.code}`)).status).toBe(404);
  expect((await send(`/api/invites/${renewed.code}`)).status).toBe(200);
});

describe('ratings', () => {
  const stars = async (who: string) => (await call(who, 'home')).ratings.map((b: any) => [b.title, b.ratings.map((r: any) => [r.name, r.rating])]);
  it('shows a group what someone thought of a book, even one they keep to themselves, and nobody else', async () => {
    const { copy: mine } = await call('ann', 'add_book', { ...emma, isbn: '9780141439587', title: 'Persuasion', availability: 'private' });
    await call('ann', 'update_profile', { displayName: 'Ann B' });
    const { book } = await call('ann', 'rate_book', { workId: mine.workId, rating: 4 });
    expect(book).toMatchObject({ state: 'read', rating: 4 });
    expect((await call('ann', 'list_books')).books.find((b: any) => b.id === mine.id)).toMatchObject({ readingState: 'read', rating: 4 });
    expect(await stars('bob')).toEqual([['Persuasion', [['Ann B', 4]]]]);
    expect((await call('bob', 'get_book', { workId: mine.workId })).book).toMatchObject({ copies: [], ratings: [{ name: 'Ann B', rating: 4 }] });
    expect((await call('bob', 'get_reader', { profileId: profileIdFor('ann') })).reader.rated).toHaveLength(1);
    expect(JSON.stringify((await call('bob', 'home')).ratings)).not.toMatch(/"(ownerId|account|availability)"/);
    // Not my own, not to another group, not signed out, and not once we part.
    expect(await stars('ann')).toEqual([]);
    expect(await stars('cat')).toEqual([]);
    expect((await call('cat', 'get_book', { workId: mine.workId })).book.ratings).toEqual([]);
    expect(JSON.parse((await send(`/api/works/${mine.workId}`)).text).ratings).toEqual([]);
    await call('bob', 'leave_group', { groupId: gate.id }); await make('bob', 'Mine');
    expect(await stars('bob')).toEqual([]);
  });
  it('gathers everyone’s, best loved first, and changes or goes with the reader’s mind', async () => {
    await join('dee', gate.code);
    const other = (await call('ann', 'add_book', { ...emma, isbn: '', title: 'Zuleika' })).copy.workId;
    await call('ann', 'rate_book', { workId: copy.workId, rating: 3 }); await call('bob', 'rate_book', { workId: copy.workId, rating: 5 });
    await call('bob', 'rate_book', { workId: other, rating: 5 });
    expect(await stars('dee')).toEqual([['Zuleika', [['bob', 5]]], ['Emma', [['bob', 5], ['ann', 3]]]]);
    await call('bob', 'rate_book', { workId: copy.workId, rating: 1 }); expect((await stars('dee'))[1][1]).toEqual([['ann', 3], ['bob', 1]]);
    // Reading it again keeps the rating; taking it back, or wanting to read it, does not.
    await call('bob', 'set_user_book', { workId: copy.workId, state: 'reading' }); expect((await stars('dee'))[1][1]).toHaveLength(2);
    const { book } = await call('bob', 'rate_book', { workId: copy.workId, rating: 0 }); expect(book).toMatchObject({ state: 'reading' }); expect(book.rating).toBeUndefined();
    await call('ann', 'set_user_book', { workId: copy.workId, state: 'want' });
    expect(await stars('dee')).toEqual([['Zuleika', [['bob', 5]]]]);
  });
  it('takes only whole stars, on books that exist', async () => {
    for (const rating of [6, -1, 2.5, '4', undefined]) await expect(call('ann', 'rate_book', { workId: copy.workId, rating })).rejects.toMatchObject({ status: 400 });
    await expect(call('ann', 'rate_book', { workId: 'nope', rating: 3 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('asking what a borrower made of a book', () => {
  const asks = async (who: string) => { const home = await call(who, 'home'); return toRate(home.loans, home.userBooks).map((loan) => loan.id); };
  const borrow = async (last: 'returned' | 'completed' = 'returned', from = copy) => {
    const { request } = await call('bob', 'request_book', { copyId: from.id });
    await call('ann', 'update_borrow_request', { requestId: request.id, status: 'accepted' }); await call('bob', 'update_borrow_request', { requestId: request.id, status: 'delivered' });
    expect(await asks('bob')).toEqual([]); // still reading it
    await call(last === 'returned' ? 'bob' : 'ann', 'update_borrow_request', { requestId: request.id, status: last });
    return request.id as string;
  };
  it('asks the borrower once it is given back, whoever said so, until they answer', async () => {
    const first = await borrow();
    expect(await asks('bob')).toEqual([first]); expect(await asks('ann')).toEqual([]);
    await call('ann', 'update_borrow_request', { requestId: first, status: 'completed' }); expect(await asks('bob')).toEqual([first]);
    await call('bob', 'rate_book', { workId: copy.workId, rating: 5 }); expect(await asks('bob')).toEqual([]);
    const second = (await call('ann', 'add_book', { ...emma, isbn: '', title: 'Zuleika' })).copy;
    const loan = await borrow('completed', second); expect(await asks('bob')).toEqual([loan]);
    await call('bob', 'set_user_book', { workId: second.workId, state: 'dnf' }); expect(await asks('bob')).toEqual([]);
  });
  it('takes "not now" for an answer without telling the owner, and asks afresh after another loan', async () => {
    const first = await borrow('completed');
    await expect(call('ann', 'skip_rating', { requestId: first })).rejects.toMatchObject({ status: 404 });
    await call('bob', 'skip_rating', { requestId: first }); expect(await asks('bob')).toEqual([]);
    expect(JSON.stringify([await call('ann', 'home'), await call('ann', 'list_borrow_requests')])).not.toMatch(/unasked/i);
    const again = await borrow('completed'); expect(await asks('bob')).toEqual([again]);
    await call('bob', 'skip_rating', { requestId: again }); expect(await asks('bob')).toEqual([]); // and not the older one either
  });
  it('does not ask about a book that is theirs to keep', async () => {
    const gift = (await call('ann', 'add_book', { ...emma, isbn: '', title: 'Zuleika', availability: 'pass' })).copy;
    const { request } = await call('bob', 'request_book', { copyId: gift.id });
    await call('ann', 'update_borrow_request', { requestId: request.id, status: 'accepted' }); await call('bob', 'update_borrow_request', { requestId: request.id, status: 'completed' });
    expect(await asks('bob')).toEqual([]);
  });
  it('knows the book on loans begun before requests kept it', async () => {
    const { request } = await call('bob', 'request_book', { copyId: copy.id });
    for (const row of table.values()) if (row.value?.id === request.id) delete row.value.workId;
    for (const [who, status] of [['ann', 'accepted'], ['bob', 'delivered'], ['bob', 'returned']]) await call(who, 'update_borrow_request', { requestId: request.id, status });
    expect(await asks('bob')).toEqual([request.id]);
  });
});

describe('saying yes to what is true now, not when they asked', () => {
  const ask = async (id: string) => (await call('bob', 'request_book', { copyId: id })).request.id as string;
  const move = (who: string, requestId: string, status: string) => call(who, 'update_borrow_request', { requestId, status });
  const seen = async (who: string, id: string) => (await listLoans(who)).find((loan) => loan.id === id)!;
  it('lends a book the owner has stopped giving away, and tells both readers before the yes', async () => {
    const gift = (await call('ann', 'add_book', { ...emma, isbn: '', title: 'Zuleika', availability: 'pass' })).copy;
    const id = await ask(gift.id); expect((await seen('bob', id)).kind).toBe('pass');
    await call('ann', 'update_copy', { id: gift.id, availability: 'lend' });
    expect([(await seen('ann', id)).kind, (await seen('bob', id)).kind]).toEqual(['lend', 'lend']);
    expect((await move('ann', id, 'accepted')).request.kind).toBe('lend');
    await expect(move('ann', id, 'completed')).rejects.toMatchObject({ status: 400 });
    await move('bob', id, 'delivered'); await move('ann', id, 'completed');
    expect((await call('ann', 'list_books')).books.map((b: any) => b.title)).toContain('Zuleika'); expect((await call('bob', 'list_books')).books).toEqual([]);
  });
  it('lends it even if the request was never updated', async () => {
    const gift = (await call('ann', 'add_book', { ...emma, isbn: '', title: 'Zuleika', availability: 'pass' })).copy; const id = await ask(gift.id);
    await call('ann', 'update_copy', { id: gift.id, availability: 'ask' });
    for (const row of table.values()) if (row.value?.id === id) row.value.kind = 'pass';
    expect((await move('ann', id, 'accepted')).request.kind).toBe('lend');
  });
  it('cannot promise a book marked as just theirs, but can offer it again or say no', async () => {
    const id = await ask(copy.id); await call('ann', 'update_copy', { id: copy.id, availability: 'private' });
    expect((await seen('ann', id)).stuck).toBe('private'); expect((await seen('bob', id)).stuck).toBeUndefined();
    await expect(move('ann', id, 'accepted')).rejects.toMatchObject({ status: 409 });
    await call('ann', 'update_copy', { id: copy.id, availability: 'lend' }); expect((await seen('ann', id)).stuck).toBeUndefined();
    expect((await move('ann', id, 'accepted')).request.status).toBe('accepted');
  });
  it('cannot promise a book to someone who has left, and a promise already made still stands', async () => {
    const id = await ask(copy.id); await call('bob', 'leave_group', { groupId: gate.id });
    expect((await seen('ann', id)).stuck).toBe('apart'); await expect(move('ann', id, 'accepted')).rejects.toMatchObject({ status: 409 });
    expect((await move('ann', id, 'declined')).request.status).toBe('declined');
    await join('bob', gate.code); const again = await ask(copy.id); await move('ann', again, 'accepted'); await call('bob', 'leave_group', { groupId: gate.id });
    await move('bob', again, 'delivered'); expect((await move('ann', again, 'completed')).request.status).toBe('completed');
  });
  it('stops looking for a book once it is in their hands', async () => {
    const state = async () => (await call('bob', 'list_user_books')).books[0].state;
    await call('bob', 'set_user_book', { workId: copy.workId, state: 'want' }); const id = await ask(copy.id); await move('ann', id, 'accepted'); expect(await state()).toBe('want');
    await move('bob', id, 'delivered'); expect(await state()).toBe('unread');
    await call('bob', 'set_user_book', { workId: copy.workId, state: 'reading' }); await move('bob', id, 'returned'); expect(await state()).toBe('reading');
  });
  it('only says a book is available while it is', async () => {
    const told = async () => (await call('bob', 'list_notifications')).notifications.length;
    await call('ann', 'update_copy', { id: copy.id, availability: 'private' }); await call('bob', 'set_user_book', { workId: copy.workId, state: 'want' });
    await call('ann', 'update_copy', { id: copy.id, availability: 'lend' }); expect(await told()).toBe(1);
    await call('ann', 'update_copy', { id: copy.id, availability: 'private' }); expect(await told()).toBe(0);
    await call('ann', 'update_copy', { id: copy.id, availability: 'lend' }); expect(await told()).toBe(1);
    await call('bob', 'leave_group', { groupId: gate.id }); expect(await told()).toBe(0);
  });
});

describe('correcting a title', () => {
  it('makes a book typed by hand the book it should have been, and takes what was said of it along', async () => {
    const typo = (await call('ann', 'add_book', { isbn: '', title: 'Zulieka', authors: ['Max Beerbohm'], availability: 'lend' })).copy;
    await call('ann', 'rate_book', { workId: typo.workId, rating: 4 });
    const { copy: right } = await call('ann', 'update_copy', { id: typo.id, title: 'Zuleika' });
    expect(right).toMatchObject({ title: 'Zuleika', readingState: 'read', rating: 4 }); expect(right.workId).not.toBe(typo.workId);
    const { book } = await call('bob', 'get_book', { workId: right.workId });
    expect(book.work.title).toBe('Zuleika'); expect(book.copies).toHaveLength(1); expect(book.ratings).toHaveLength(1);
    const { book: old } = await call('bob', 'get_book', { workId: typo.workId }); expect([old.copies, old.ratings]).toEqual([[], []]);
    expect((await call('ann', 'list_user_books')).books).toHaveLength(1);
  });
  it('leaves everyone else’s page of a catalogued book alone', async () => {
    const { copy: mine } = await call('ann', 'update_copy', { id: copy.id, title: 'Emma, annotated' });
    expect(mine.workId).toBe(copy.workId); const { book } = await call('bob', 'get_book', { workId: copy.workId });
    expect(book.work.title).toBe('Emma'); expect(book.copies[0].title).toBe('Emma, annotated');
  });
});

it('offers every book, however many there are', async () => {
  for (let i = 0; i < 205; i++) await call('ann', 'add_book', { isbn: '', title: `Volume ${i}`, authors: [], availability: 'lend' });
  expect((await call('bob', 'home')).browse).toHaveLength(206);
  expect(await call('bob', 'browse_available', { limit: 10 })).toMatchObject({ count: 10, total: 206 });
}, 30000);

describe('opening a book from the catalogues', () => {
  it('starts its page once, and never rewrites one that exists', async () => {
    const found = { title: 'Zuleika Dobson', authors: ['Max Beerbohm'], publishedDate: '1911' };
    const { workId } = await call('bob', 'open_found', found);
    expect(await call('ann', 'open_found', { ...found, publishedDate: '2000', coverUrl: 'https://evil.example/x.jpg' })).toEqual({ workId });
    expect((await call('ann', 'get_book', { workId })).book.work).toMatchObject({ title: 'Zuleika Dobson', firstPublished: '1911' });
    await call('bob', 'set_user_book', { workId, state: 'want' }); await call('ann', 'add_book', { isbn: '', ...found, availability: 'lend' });
    expect((await call('bob', 'list_notifications')).notifications).toHaveLength(1);
  });
});
