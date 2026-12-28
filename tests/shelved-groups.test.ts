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
