/** Docket product images: byte checks, metadata stripping, rights gating, storage, serving, supplier-mail intake. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const table = new Map<string, Record<string, unknown>>();
const k = (key: { pk: string; sk: string }) => `${key.pk}|${key.sk}`;
const facts = new Map<string, unknown>();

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
    if (c instanceof PutCommand) { table.set(k(i.Item!), { ...i.Item!, ...(i.Item!.data ? { data: Buffer.from(i.Item!.data as Uint8Array) } : {}) }); return {}; }
    if (c instanceof GetCommand) return { Item: table.get(k(i.Key!)) };
    if (c instanceof DeleteCommand) { table.delete(k(i.Key!)); return {}; }
    if (c instanceof QueryCommand) return { Items: [...table.values()].filter((r) => r.pk === i.ExpressionAttributeValues?.[':p']) };
    throw new Error('unexpected');
  };
  return { DynamoDBDocumentClient: { from: () => ({ send }) }, PutCommand, GetCommand, DeleteCommand, QueryCommand };
});
jest.mock('@aws-sdk/client-dynamodb', () => ({ DynamoDBClient: class {} }));
jest.mock('../cells/docket/lib/store', () => ({
  NS: 'docket',
  keys: { product: (id: string) => `docket/product/${id}` },
  get: async (key: string) => facts.get(key) ?? null,
  list: async (prefix: string) => [...facts.entries()].filter(([key]) => key.startsWith(prefix)).map(([, v]) => v),
  put: async (key: string, value: unknown) => void facts.set(key, value),
  newId: () => 'x', nowIso: () => '2026-12-15T00:00:00.000Z',
}));

import { cleanImage, sniff, imageLinksIn } from '../cells/docket/shared/imagebytes';
import { intake, listImages, getImage, saveImage, readBytes, publishable, rightsProblem, fetchableUrl, fetchListing, imagePath, CHUNK } from '../cells/docket/lib/images';
import { landingRoute } from '../cells/docket/lib/landing';
import { mailImages, imageProductFor, type DeskEvent, type Supplier } from '../cells/docket/lib/desk';
import { toolCall } from '../cells/docket/lib/tools';
import { withInlineImages, CELL_INLINE_IMAGE_BYTES, type EmailMessage } from '../services/mail/deliver';

const fx = (n: string) => readFileSync(join(__dirname, 'fixtures/docket', n));
const has = (b: Buffer, s: string) => b.includes(Buffer.from(s, 'latin1'));

beforeEach(() => { table.clear(); facts.clear(); });

describe('image bytes', () => {
  it('identifies by magic number, not by name or declared type', () => {
    expect(sniff(fx('t.jpg'))).toBe('jpeg');
    expect(sniff(fx('t.png'))).toBe('png');
    expect(sniff(fx('t.webp'))).toBe('webp');
    expect(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(() => cleanImage(Buffer.from('GIF89a......'))).toThrow(/not a JPEG, PNG or WebP/);
  });

  it('strips EXIF and comments from a JPEG and reads its size', () => {
    const src = fx('t.jpg');
    expect(has(src, 'SecretCam')).toBe(true);
    const c = cleanImage(src);
    expect(c).toMatchObject({ format: 'jpeg', width: 640, height: 480 });
    expect(c.stripped).toEqual(expect.arrayContaining(['EXIF', 'comment']));
    expect(has(c.bytes, 'SecretCam')).toBe(false);
    expect(has(c.bytes, 'hello')).toBe(false);
    expect(c.bytes[c.bytes.length - 2]).toBe(0xff);
    expect(c.bytes[c.bytes.length - 1]).toBe(0xd9);
  });

  it('strips text and eXIf chunks from a PNG', () => {
    const src = fx('t.png');
    expect(has(src, 'Someone')).toBe(true);
    const c = cleanImage(src);
    expect(c).toMatchObject({ format: 'png', width: 640, height: 480 });
    expect(has(c.bytes, 'Someone')).toBe(false);
    expect(has(c.bytes, 'SecretCam')).toBe(false);
    expect(has(c.bytes, 'IEND')).toBe(true);
  });

  it('strips EXIF and XMP from WebP (lossy and lossless) and clears the VP8X flags', () => {
    for (const f of ['t.webp', 't-lossless.webp']) {
      const c = cleanImage(fx(f));
      expect(c).toMatchObject({ format: 'webp', width: 640, height: 480 });
      expect(has(c.bytes, 'SecretCam')).toBe(false);
      expect(has(c.bytes, 'secret')).toBe(false);
      expect(c.bytes.readUInt32LE(4)).toBe(c.bytes.length - 8);
      const x = c.bytes.indexOf('VP8X');
      if (x > 0) expect(c.bytes[x + 8] & 0x0c).toBe(0);
    }
  });

  it('refuses images too small for a page or ad', () => {
    expect(() => cleanImage(fx('small.jpg'))).toThrow(/short edge/);
  });

  it('finds og:image and <img> links on a listing page', () => {
    const html = `<meta property="og:image" content="https://cdn.example.com/a.jpg?x=1&amp;y=2"><img src="/b.png"><img src="http://insecure.example.com/c.jpg"><img src="sprite.gif">`;
    expect(imageLinksIn(html, 'https://shop.example.com/item/1')).toEqual(['https://cdn.example.com/a.jpg?x=1&y=2', 'https://shop.example.com/b.png']);
  });
});

describe('rights', () => {
  it('shows only approved images whose rights are permitted or ours', () => {
    expect(publishable({ status: 'approved', rights: 'ours' })).toBe(true);
    expect(publishable({ status: 'approved', rights: 'permitted' })).toBe(true);
    expect(publishable({ status: 'approved', rights: 'unknown' })).toBe(false);
    expect(publishable({ status: 'candidate', rights: 'ours' })).toBe(false);
  });
  it('refuses approval with unknown rights, and permitted without evidence', () => {
    expect(rightsProblem({ status: 'approved', rights: 'unknown' })).toMatch(/rights are unknown/);
    expect(rightsProblem({ status: 'candidate', rights: 'permitted' })).toMatch(/rightsNote/);
    expect(rightsProblem({ status: 'approved', rights: 'permitted', rightsNote: 'supplier email 2026-12-15' })).toBeNull();
  });
});

describe('storage', () => {
  it('stores stripped bytes chunked, content-addressed, and de-duplicates', async () => {
    const a = await intake(fx('t.jpg'), { product: 'p1', source: 'supplier-listing', provenance: { url: 'https://x/a.jpg' } });
    expect(a.duplicate).toBe(false);
    expect(a.image).toMatchObject({ product: 'p1', status: 'candidate', rights: 'unknown', width: 640 });
    expect(a.image.id).toMatch(/^[a-f0-9]{20}$/);
    expect((await readBytes(a.image.id))!.equals(a.cleaned.bytes)).toBe(true);
    const b = await intake(fx('t.jpg'), { product: 'p1', source: 'supplier-listing', provenance: {} });
    expect(b.duplicate).toBe(true);
    expect(await listImages('p1')).toHaveLength(1);
  });

  it('splits large images into several chunks and reassembles them', async () => {
    const big = Buffer.concat([fx('t.png').subarray(0, 33), Buffer.alloc(0)]);
    // A PNG with a large IDAT: valid structure, bytes above one chunk.
    const idat = Buffer.alloc(12 + CHUNK * 2);
    idat.writeUInt32BE(CHUNK * 2, 0);
    idat.write('IDAT', 4, 'latin1');
    const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
    const r = await intake(Buffer.concat([big, idat, iend]), { product: 'p1', source: 'other', provenance: {} });
    const parts = [...table.values()].filter((x) => x.pk === `imgdata#${r.image.id}`);
    expect(parts.length).toBe(3);
    expect((await readBytes(r.image.id))!.length).toBe(r.image.size);
  });

  it('our own sample photos are ours by default; supplier images are unknown', async () => {
    const r = await intake(fx('t.png'), { product: 'p1', source: 'sample-photo', provenance: {} });
    expect(r.image.rights).toBe('ours');
    const g = await intake(fx('t.webp'), { product: 'p1', source: 'generated', provenance: { derivedFrom: ['abc'] } });
    expect(g.image.rights).toBe('unknown');
  });
});

describe('set_image', () => {
  it('refuses an explicit approval while rights are unknown, and takes an image down when rights are withdrawn', async () => {
    facts.set('docket/product/p1', { id: 'p1', name: 'Widget' });
    const { image } = await intake(fx('t.jpg'), { product: 'p1', source: 'supplier-listing', provenance: {} });
    const refused = await toolCall('set_image', { product: 'p1', image: image.id, status: 'approved' });
    expect(refused.statusCode).toBe(400);
    expect(await toolCall('set_image', { product: 'p1', image: image.id, status: 'approved', rights: 'permitted' })).toMatchObject({ statusCode: 400 });
    const okd = await toolCall('set_image', { product: 'p1', image: image.id, status: 'approved', rights: 'permitted', rightsNote: 'supplier email 2026-12-15', primary: true });
    expect(okd).toMatchObject({ statusCode: 200, body: { image: { publishable: true, primary: true } } });
    const down = await toolCall('set_image', { product: 'p1', image: image.id, rights: 'unknown', primary: false });
    expect(down).toMatchObject({ statusCode: 200, body: { image: { status: 'candidate', publishable: false } } });
  });
});

describe('set_sourcing', () => {
  it('converts the quote to USD, replaces the estimate in the economics, keeps the estimate, and links the supplier', async () => {
    facts.set('docket/product/p1', { id: 'p1', name: 'Widget', econInput: { price: 100, productCost: 30 }, econ: { contribution: 0 }, status: 'candidate' });
    facts.set('docket/supplier/s1', { id: 's1', name: 'Acme', domains: [], products: [], status: 'active' });
    const r = await toolCall('set_sourcing', { id: 'p1', sourcing: { supplierId: 's1', sku: 'W-1', unitCost: { amount: 100, currency: 'CNY', usdPerUnit: 0.14 }, shipping: { cost: { amount: 8, currency: 'USD' }, daysMin: 7, daysMax: 12, to: 'gb' } } });
    expect(r.statusCode).toBe(200);
    const p = facts.get('docket/product/p1') as { econInput: { productCost: number; shippingCost: number }; sourcing: Record<string, unknown>; supplier: string };
    expect(p.econInput).toMatchObject({ productCost: 14, shippingCost: 8 });
    expect(p.sourcing).toMatchObject({ supplierId: 's1', sku: 'W-1', estimateWas: { productCost: 30 }, unitCost: { amount: 100, currency: 'CNY', usd: 14 }, shipping: { to: 'GB', daysMax: 12 } });
    expect(p.supplier).toBe('Acme');
    expect((facts.get('docket/supplier/s1') as { products: string[] }).products).toEqual(['p1']);
    expect(await toolCall('set_sourcing', { id: 'p1', sourcing: { supplierId: 'nope' } })).toMatchObject({ statusCode: 404 });
  });
});

describe('fetching', () => {
  it('fetches only public https hosts, re-checking every redirect', async () => {
    expect(() => fetchableUrl('http://example.com/a.jpg')).toThrow(/https/);
    expect(() => fetchableUrl('https://169.254.169.254/latest')).toThrow(/host/);
    expect(() => fetchableUrl('https://localhost/a.jpg')).toThrow(/host/);
    const hop = (async (url: string) => (url.includes('start')
      ? new Response(null, { status: 302, headers: { location: 'https://10.0.0.1/x.jpg' } })
      : new Response('x'))) as unknown as typeof fetch;
    await expect(fetchListing('https://cdn.example.com/start', hop)).rejects.toThrow(/host/);
  });

  it('returns image bytes, or the image links of a page', async () => {
    const img = (async () => new Response(fx('t.jpg'), { headers: { 'content-type': 'image/jpeg' } })) as unknown as typeof fetch;
    const r = await fetchListing('https://cdn.example.com/a.jpg', img);
    expect(r.kind).toBe('image');
    const page = (async () => new Response('<meta property="og:image" content="https://cdn.example.com/hero.jpg">', { headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
    expect(await fetchListing('https://shop.example.com/p', page)).toEqual({ kind: 'page', url: 'https://shop.example.com/p', links: ['https://cdn.example.com/hero.jpg'] });
  });
});

describe('landing', () => {
  const publish = () => facts.set('docket/product/p1', { name: 'Widget', landing: { published: true, headline: 'A widget' } });

  it('serves an image only while it is publishable, and checks rights on every request', async () => {
    publish();
    const { image } = await intake(fx('t.jpg'), { product: 'p1', source: 'supplier-listing', provenance: {} });
    const path = imagePath(image);
    expect((await landingRoute('GET', path, '', undefined))!.statusCode).toBe(404);
    await saveImage({ ...image, status: 'approved', rights: 'permitted', rightsNote: 'supplier email' });
    const ok = (await landingRoute('GET', path, '', undefined))!;
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('image/jpeg');
    expect(ok.isBase64Encoded).toBe(true);
    expect(has(Buffer.from(ok.body, 'base64'), 'SecretCam')).toBe(false);
    expect((await landingRoute('GET', path.replace('.jpg', '.png'), '', undefined))!.statusCode).toBe(404);
    await saveImage({ ...(await getImage('p1', image.id))!, status: 'rejected' });
    expect((await landingRoute('GET', path, '', undefined))!.statusCode).toBe(404);
  });

  it('shows publishable images on the page with relative links, and allows them in the CSP', async () => {
    publish();
    const a = await intake(fx('t.jpg'), { product: 'p1', source: 'sample-photo', provenance: {} });
    const b = await intake(fx('t.png'), { product: 'p1', source: 'supplier-listing', provenance: {} });
    await saveImage({ ...a.image, status: 'approved', primary: true, alt: 'The widget on a bench' });
    const r = (await landingRoute('GET', '/w/p1', '', undefined))!;
    expect(r.headers['content-security-policy']).toContain("img-src 'self'");
    expect(r.body).toContain(`src="../w/p1/i/${a.image.id}.jpg"`);
    expect(r.body).toContain('alt="The widget on a bench"');
    expect(r.body).not.toContain(b.image.id);
  });
});

describe('supplier mail', () => {
  const supplier: Supplier = { id: 's1', name: 'Acme', domains: ['acme.example'], products: ['p1'], status: 'active', createdAt: 't', updatedAt: 't' };
  const event = { purpose: 'supplier', from: { address: 'sales@acme.example' }, subject: 'Photos', at: '2026-12-15T00:00:00Z' } as DeskEvent;

  it("lands on the supplier's only product, else the inbox", () => {
    expect(imageProductFor(supplier)).toBe('p1');
    expect(imageProductFor({ ...supplier, products: ['p1', 'p2'] })).toBe('_inbox');
    expect(imageProductFor(undefined)).toBe('_inbox');
  });

  it('takes inline image attachments in as candidates with unknown rights, and names the rest', async () => {
    const msg = {
      from: { address: 'sales@acme.example' }, subject: 'Photos', text: '', sesMessageId: 'm1',
      attachments: [
        { name: 'front.jpg', type: 'image/jpeg', size: 1, content: fx('t.jpg').toString('base64') },
        { name: 'tiny.jpg', type: 'image/jpeg', size: 1, content: fx('small.jpg').toString('base64') },
        { name: 'huge.png', type: 'image/png', size: 9e6, ref: 'attachments/x' },
        { name: 'invoice.pdf', type: 'application/pdf', size: 1, ref: 'attachments/y' },
      ],
    };
    const r = await mailImages(msg, event, supplier);
    expect(r).toMatchObject({ product: 'p1', notInline: ['huge.png'] });
    expect(r!.added).toHaveLength(1);
    expect(r!.refused).toEqual([{ name: 'tiny.jpg', reason: expect.stringMatching(/short edge/) }]);
    const [img] = await listImages('p1');
    expect(img).toMatchObject({ source: 'supplier-email', rights: 'unknown', status: 'candidate', supplierId: 's1', provenance: { mail: { from: 'sales@acme.example', name: 'front.jpg' } } });
  });

  it('ignores images on platform mail', async () => {
    const msg = { from: { address: 'x@meta.example' }, subject: '', text: '', attachments: [{ name: 'a.jpg', type: 'image/jpeg', size: 1, content: fx('t.jpg').toString('base64') }] };
    expect(await mailImages(msg, { ...event, purpose: 'platform' }, undefined)).toBeUndefined();
  });
});

describe('mail service: images inline for cells', () => {
  const base: EmailMessage = {
    from: { address: 'a@b.c' }, to: 'x@parc.land', subject: 's', receivedAt: 't', text: '', sesMessageId: 'm', verdicts: {}, sender: 'allowed',
    attachments: [],
  };
  it('inlines small images, keeps other types and anything over the budget as references', async () => {
    const objects: Record<string, Buffer> = { a: Buffer.alloc(10, 1), b: Buffer.alloc(CELL_INLINE_IMAGE_BYTES, 2), c: Buffer.from('%PDF') };
    const v = await withInlineImages({
      ...base,
      attachments: [
        { name: 'a.jpg', type: 'image/jpeg', size: 10, ref: 'a' },
        { name: 'b.png', type: 'image/png', size: CELL_INLINE_IMAGE_BYTES, ref: 'b' },
        { name: 'c.pdf', type: 'application/pdf', size: 4, ref: 'c' },
      ],
    }, { getObject: async (key) => objects[key], log: () => {} });
    expect(v.attachments[0].content).toBe(objects.a.toString('base64'));
    expect(v.attachments[1].content).toBeUndefined();
    expect(v.attachments[2].content).toBeUndefined();
  });
});
