/**
 * Product images: intake, provenance, rights, and storage in Docket's OWN
 * table (`TABLE_NAME`) — bytes never go to the substrate (facts are embedded
 * and mirrored), and nothing is world-readable until it is approved.
 *
 *   pk image#<product>   sk <imageId>          metadata (ProductImage)
 *   pk imgdata#<imageId> sk 000, 001, …        bytes, ≤ CHUNK each
 *
 * The id is the sha256 of the stripped bytes, so adding the same picture twice
 * is a no-op and the id names exactly what is served.
 *
 * Rights rule: an image is shown on a page or offered for ads only when it is
 * `approved` AND its rights are `permitted` (written permission, recorded in
 * rightsNote) or `ours` (our own photo or our own generation). Anything that
 * arrives from outside — a supplier listing, a supplier email — starts as a
 * `candidate` with rights `unknown`.
 */
import { createHash } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand, DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { cleanImage, imageLinksIn, EXT, type Cleaned, type ImageFormat } from '../shared/imagebytes';

const TABLE = process.env.TABLE_NAME ?? '';
let ddb: DynamoDBDocumentClient | null = null;
const db = () => (ddb ??= DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }));

export const CHUNK = 300 * 1024;
export const MAX_DOWNLOAD = 12 * 1024 * 1024;
export const MAX_IMAGES_PER_PRODUCT = 40;

export type ImageSource = 'supplier-listing' | 'supplier-email' | 'sample-photo' | 'generated' | 'other';
export type ImageRights = 'unknown' | 'permitted' | 'ours';
export type ImageStatus = 'candidate' | 'approved' | 'rejected';
export const SOURCES: ImageSource[] = ['supplier-listing', 'supplier-email', 'sample-photo', 'generated', 'other'];
export const RIGHTS: ImageRights[] = ['unknown', 'permitted', 'ours'];
export const STATUSES: ImageStatus[] = ['candidate', 'approved', 'rejected'];

export interface ProductImage {
  id: string;
  product: string;
  format: ImageFormat;
  mime: string;
  width: number;
  height: number;
  size: number;
  source: ImageSource;
  /** Where it came from: the URL fetched, the listing page it was found on, the mail it arrived in, or the images it was made from. */
  provenance: { url?: string; page?: string; mail?: { from: string; subject?: string; receivedAt?: string; sesMessageId?: string; name?: string }; derivedFrom?: string[]; tool?: string; note?: string };
  supplierId?: string;
  rights: ImageRights;
  /** The evidence for `permitted`: who granted it, when, how (e.g. "supplier email 2026-12-15: may use listing photos in ads"). */
  rightsNote?: string;
  status: ImageStatus;
  primary?: boolean;
  alt?: string;
  stripped: string[];
  addedAt: string;
  updatedAt: string;
}

export const publishable = (i: Pick<ProductImage, 'status' | 'rights'>) => i.status === 'approved' && (i.rights === 'permitted' || i.rights === 'ours');
export const imagePath = (i: Pick<ProductImage, 'product' | 'id' | 'format'>) => `/w/${i.product}/i/${i.id}.${EXT[i.format]}`;

/** Default rights by source: only our own photos are ours by default. */
export const defaultRights = (source: ImageSource, derivedFrom?: string[]): ImageRights =>
  source === 'sample-photo' || (source === 'generated' && !derivedFrom?.length) ? 'ours' : 'unknown';

/** The checks a status/rights change must pass; null when allowed. */
export function rightsProblem(next: Pick<ProductImage, 'status' | 'rights' | 'rightsNote'>): string | null {
  if (next.status === 'approved' && next.rights === 'unknown') return 'cannot approve an image whose rights are unknown; set rights to permitted (with rightsNote) or ours';
  if (next.rights === 'permitted' && !next.rightsNote?.trim()) return 'rights permitted needs a rightsNote: who granted it, when, and how';
  return null;
}

const pkOf = (product: string) => `image#${product}`;
const dataPk = (id: string) => `imgdata#${id}`;

export async function listImages(product: string): Promise<ProductImage[]> {
  const r = await db().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': pkOf(product) } }));
  return ((r.Items ?? []) as Array<ProductImage & { pk: string; sk: string }>)
    .map(({ pk: _pk, sk: _sk, ...i }) => i as ProductImage)
    .sort((a, b) => Number(!!b.primary) - Number(!!a.primary) || a.addedAt.localeCompare(b.addedAt));
}

export async function getImage(product: string, id: string): Promise<ProductImage | null> {
  const r = await db().send(new GetCommand({ TableName: TABLE, Key: { pk: pkOf(product), sk: id } }));
  if (!r.Item) return null;
  const { pk: _pk, sk: _sk, ...i } = r.Item as ProductImage & { pk: string; sk: string };
  return i as ProductImage;
}

export async function saveImage(i: ProductImage): Promise<void> {
  await db().send(new PutCommand({ TableName: TABLE, Item: { pk: pkOf(i.product), sk: i.id, ...i } }));
}

export async function readBytes(id: string): Promise<Buffer | null> {
  const r = await db().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': dataPk(id) } }));
  const items = ((r.Items ?? []) as Array<{ sk: string; data: Uint8Array }>).sort((a, b) => a.sk.localeCompare(b.sk));
  return items.length ? Buffer.concat(items.map((x) => Buffer.from(x.data))) : null;
}

async function writeBytes(id: string, bytes: Buffer): Promise<void> {
  for (let n = 0, off = 0; off < bytes.length; n++, off += CHUNK) {
    await db().send(new PutCommand({ TableName: TABLE, Item: { pk: dataPk(id), sk: String(n).padStart(3, '0'), data: bytes.subarray(off, off + CHUNK) } }));
  }
}

/** Delete an image's record, and its bytes unless another product still uses them. */
export async function deleteImage(product: string, id: string, others: string[] = []): Promise<void> {
  await db().send(new DeleteCommand({ TableName: TABLE, Key: { pk: pkOf(product), sk: id } }));
  for (const p of others) if (p !== product && (await getImage(p, id))) return;
  const r = await db().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': dataPk(id) } }));
  for (const it of (r.Items ?? []) as Array<{ pk: string; sk: string }>) await db().send(new DeleteCommand({ TableName: TABLE, Key: { pk: it.pk, sk: it.sk } }));
}

export interface IntakeMeta {
  product: string;
  source: ImageSource;
  provenance: ProductImage['provenance'];
  supplierId?: string;
  rights?: ImageRights;
  rightsNote?: string;
  alt?: string;
}

/** Clean, de-duplicate and store; an existing image keeps its status and rights. */
export async function intake(raw: Buffer, meta: IntakeMeta, now = new Date().toISOString()): Promise<{ image: ProductImage; duplicate: boolean; cleaned: Cleaned }> {
  const cleaned = cleanImage(raw);
  const id = createHash('sha256').update(cleaned.bytes).digest('hex').slice(0, 20);
  const prev = await getImage(meta.product, id);
  if (prev) return { image: prev, duplicate: true, cleaned };
  const existing = await listImages(meta.product);
  if (existing.length >= MAX_IMAGES_PER_PRODUCT) throw new Error(`product already has ${existing.length} images (limit ${MAX_IMAGES_PER_PRODUCT}); delete rejected ones first`);
  if (!(await readBytes(id))) await writeBytes(id, cleaned.bytes);
  const rights = meta.rights ?? defaultRights(meta.source, meta.provenance.derivedFrom);
  const image: ProductImage = {
    id, product: meta.product, format: cleaned.format, mime: cleaned.mime, width: cleaned.width, height: cleaned.height,
    size: cleaned.bytes.length, source: meta.source, provenance: meta.provenance, supplierId: meta.supplierId,
    rights, rightsNote: meta.rightsNote, status: 'candidate', alt: meta.alt, stripped: cleaned.stripped, addedAt: now, updatedAt: now,
  };
  const problem = rightsProblem(image);
  if (problem) throw new Error(problem);
  await saveImage(image);
  return { image, duplicate: false, cleaned };
}

/* ── fetching a listing URL ───────────────────────────────────────── */
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i;
const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:.]+\])$/i;

export function fetchableUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error('not a URL'); }
  if (u.protocol !== 'https:') throw new Error('only https URLs are fetched');
  if (u.username || u.password) throw new Error('URLs with credentials are not fetched');
  if (PRIVATE_HOST.test(u.hostname) || IP_LITERAL.test(u.hostname)) throw new Error('that host is not fetched');
  return u;
}

async function readCapped(res: Response, cap: number): Promise<Buffer> {
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > cap) throw new Error(`response is ${(len / 1048576).toFixed(1)} MB; limit ${cap / 1048576} MB`);
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { await reader.cancel(); throw new Error(`response exceeds ${cap / 1048576} MB`); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export type Fetched = { kind: 'image'; bytes: Buffer; url: string } | { kind: 'page'; url: string; links: string[] };

/** GET a URL (redirects re-checked hop by hop); an HTML page yields the image links it offers. */
export async function fetchListing(raw: string, fetchFn: typeof fetch = fetch): Promise<Fetched> {
  let u = fetchableUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetchFn(u.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { accept: 'image/avif,image/webp,image/jpeg,image/png,text/html;q=0.5', 'user-agent': 'Mozilla/5.0 (compatible; docket-intake/1.0)' },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      u = fetchableUrl(new URL(res.headers.get('location')!, u).href);
      continue;
    }
    if (!res.ok) throw new Error(`fetch failed (${res.status})`);
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    if (type.includes('text/html')) {
      const html = (await readCapped(res, 2 * 1024 * 1024)).toString('utf8');
      return { kind: 'page', url: u.href, links: imageLinksIn(html, u.href) };
    }
    return { kind: 'image', bytes: await readCapped(res, MAX_DOWNLOAD), url: u.href };
  }
  throw new Error('too many redirects');
}
