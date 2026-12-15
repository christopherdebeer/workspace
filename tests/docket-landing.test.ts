/** Docket waitlist pages: signups in the cell's own table, honest copy, erasure. */
const table = new Map<string, Record<string, unknown>>();
const k = (key: { pk: string; sk: string }) => `${key.pk}|${key.sk}`;

jest.mock('@aws-sdk/lib-dynamodb', () => {
  type Key = { pk: string; sk: string };
  interface Input { Item?: Key & Record<string, unknown>; Key?: Key; ExpressionAttributeValues?: Record<string, string> }
  class Cmd { constructor(public input: Input) {} }
  class PutCommand extends Cmd {}
  class GetCommand extends Cmd {}
  class DeleteCommand extends Cmd {}
  class QueryCommand extends Cmd {}
  const send = async (c: Cmd) => {
    const i = c.input;
    if (c instanceof PutCommand) { table.set(k(i.Item!), i.Item!); return {}; }
    if (c instanceof GetCommand) return { Item: table.get(k(i.Key!)) };
    if (c instanceof DeleteCommand) { table.delete(k(i.Key!)); return {}; }
    if (c instanceof QueryCommand) return { Items: [...table.values()].filter((r) => r.pk === i.ExpressionAttributeValues?.[':p']) };
    throw new Error('unexpected');
  };
  return { DynamoDBDocumentClient: { from: () => ({ send }) }, PutCommand, GetCommand, DeleteCommand, QueryCommand };
});
jest.mock('@aws-sdk/client-dynamodb', () => ({ DynamoDBClient: class {} }));

const products: Record<string, unknown> = {};
jest.mock('../cells/docket/lib/store', () => ({
  NS: 'docket', OWNER: 'c15r',
  keys: { product: (id: string) => `docket/product/${id}` },
  get: jest.fn(async (key: string) => products[key] ?? null),
}));

import { landingRoute, rel } from '../cells/docket/lib/landing';
import { listSignups, countSignups, signupId } from '../cells/docket/lib/signups';

const form = (o: Record<string, string>) => new URLSearchParams(o).toString();

beforeEach(() => {
  table.clear();
  products['docket/product/bonbon'] = { id: 'bonbon', name: 'Bonbon mould set', landing: { published: true, headline: 'Polycarbonate bonbon moulds', points: ['Rigid polycarbonate'], priceUsd: 38, priceGbp: 30 } };
  products['docket/product/draft'] = { id: 'draft', name: 'Draft', landing: { published: false, headline: 'x' } };
});

describe('docket waitlist pages', () => {
  it('serves a published page with an honest status and no payment', async () => {
    const r = (await landingRoute('GET', '/w/bonbon', 'v=A&c=GB', undefined))!;
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('Not available yet');
    expect(r.body).toContain('£30');
    expect(r.body).toContain('value="A-modelled"');
    expect(r.body).toContain('action="../_public/w/bonbon/join"');
    expect(r.body).not.toMatch(/card|checkout|pay now/i);
    expect(r.headers['x-robots-tag']).toBe('noindex');
  });
  it('404s unpublished, unknown and malformed products', async () => {
    expect((await landingRoute('GET', '/w/draft', '', undefined))!.statusCode).toBe(404);
    expect((await landingRoute('GET', '/w/nope', '', undefined))!.statusCode).toBe(404);
    expect((await landingRoute('GET', '/w/..%2f', '', undefined))!.statusCode).toBe(404);
  });
  it('stores a signup in the cell table and returns a forget link', async () => {
    const r = (await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'A@Example.com', consent: 'yes', v: 'A-modelled', c: 'GB' })))!;
    expect(r.statusCode).toBe(200);
    const rows = await listSignups('bonbon');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ variant: 'A-modelled', country: 'GB', consent: true });
    expect(rows[0].sk).toBe(signupId('bonbon', 'a@example.com'));
    expect(r.body).toMatch(/forget\?s=[0-9a-f]{24}&amp;t=|forget\?s=[0-9a-f]{24}&t=/);
  });
  it('requires a valid email and consent; drops honeypot posts silently', async () => {
    expect((await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'nope', consent: 'yes' })))!.statusCode).toBe(400);
    expect((await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'a@b.co' })))!.statusCode).toBe(400);
    expect((await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'a@b.co', consent: 'yes', website: 'x' })))!.statusCode).toBe(200);
    expect(table.size).toBe(0);
  });
  it('rejects unknown variants as direct traffic', async () => {
    await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'a@b.co', consent: 'yes', v: 'evil' }));
    expect((await listSignups('bonbon'))[0].variant).toBe('direct');
  });
  it('erases only with the right token, behind a confirm step', async () => {
    const r = (await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'a@b.co', consent: 'yes' })))!;
    const [, s, t] = r.body.match(/forget\?s=([0-9a-f]{24})&(?:amp;)?t=([^"]+)"/)!;
    const confirm = (await landingRoute('GET', '/w/bonbon/forget', `s=${s}&t=${t}`, undefined))!;
    expect(confirm.body).toContain('Delete my email');
    expect(table.size).toBe(1);
    expect((await landingRoute('POST', '/_public/w/bonbon/forget', '', form({ s, t: 'wrong' })))!.statusCode).toBe(404);
    expect((await landingRoute('POST', '/_public/w/bonbon/forget', '', form({ s, t: decodeURIComponent(t) })))!.statusCode).toBe(200);
    expect(table.size).toBe(0);
  });
  it('deletes expired signups when read', async () => {
    await landingRoute('POST', '/_public/w/bonbon/join', '', form({ email: 'a@b.co', consent: 'yes' }));
    expect(await listSignups('bonbon', new Date(Date.now() + 181 * 86400_000))).toHaveLength(0);
    expect(table.size).toBe(0);
  });
  it('counts by variant and country without emails', () => {
    const c = countSignups([{ variant: 'A', country: 'GB', at: '2' }, { variant: 'B', at: '3' }, { variant: 'A', at: '1' }], '2');
    expect(c).toEqual({ total: 2, byVariant: { A: 1, B: 1 }, byCountry: { GB: 1, unknown: 1 } });
  });
  it('links relatively, so pages work on the cell host, the apex path and a storefront host', () => {
    const resolve = (page: string, from: string, to: string) => new URL(rel(from, to), `https://h${page}`).pathname;
    expect(resolve('/w/bonbon', '/w/bonbon', '/_public/w/bonbon/join')).toBe('/_public/w/bonbon/join');
    expect(resolve('/@c15r/docket/w/bonbon', '/w/bonbon', '/_public/w/bonbon/join')).toBe('/@c15r/docket/_public/w/bonbon/join');
    expect(resolve('/_public/w/bonbon/join', '/_public/w/bonbon/join', '/w/bonbon/forget')).toBe('/w/bonbon/forget');
    expect(resolve('/@c15r/docket/w/bonbon/forget', '/w/bonbon/forget', '/_public/w/bonbon/forget')).toBe('/@c15r/docket/_public/w/bonbon/forget');
  });
  it('ignores non-landing paths', async () => {
    expect(await landingRoute('POST', '/_public/other', '', '')).toBeNull();
  });
});
