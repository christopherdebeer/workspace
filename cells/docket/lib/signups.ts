/**
 * Waitlist signups — personal data, so they live in Docket's OWN table
 * (`TABLE_NAME`, private to this cell), never in the substrate: substrate facts
 * are embedded for search and mirrored to the analytics lake, which would make
 * an email address permanent and searchable. Here an email is stored once,
 * for one purpose (one message when the product is or will not be stocked),
 * kept at most RETENTION_DAYS, and erased outright on request.
 *
 *   pk  signup#<productId>   sk  <sha256(product|email)[:24]>
 *
 * The table has no TTL configured, so expiry is enforced here: expired rows
 * are deleted whenever a product's signups are read.
 */
import { createHash, randomBytes } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand, DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

export const RETENTION_DAYS = 180;
const TABLE = process.env.TABLE_NAME ?? '';
let ddb: DynamoDBDocumentClient | null = null;
const db = () => (ddb ??= DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }));

export interface Signup {
  pk: string;
  sk: string;
  product: string;
  email: string;
  variant: string;
  country?: string;
  at: string;
  consent: true;
  forgetHash: string;
  expiresAt: string;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const signupId = (product: string, email: string) => sha(`${product}|${email.trim().toLowerCase()}`).slice(0, 24);
const pkOf = (product: string) => `signup#${product}`;

const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$/;
export const validEmail = (e: string) => e.length <= 254 && EMAIL.test(e);

/** Short variant codes on the ad's URL map to experiment variants. */
export const VARIANTS: Record<string, string> = { A: 'A-modelled', B: 'B-broad-control' };

/** Add (or refresh) a signup; returns the id and a one-time forget token. */
export async function addSignup(product: string, email: string, variant: string, country: string | undefined, now = new Date()): Promise<{ id: string; token: string }> {
  const id = signupId(product, email);
  const token = randomBytes(18).toString('base64url');
  const item: Signup = {
    pk: pkOf(product), sk: id, product, email: email.trim(), variant, country,
    at: now.toISOString(), consent: true, forgetHash: sha(token),
    expiresAt: new Date(now.getTime() + RETENTION_DAYS * 86400_000).toISOString(),
  };
  await db().send(new PutCommand({ TableName: TABLE, Item: item }));
  return { id, token };
}

/** Erase a signup if the token matches. Deleted outright: no history is kept. */
export async function forgetSignup(product: string, id: string, token: string): Promise<boolean> {
  const r = await db().send(new GetCommand({ TableName: TABLE, Key: { pk: pkOf(product), sk: id } }));
  const item = r.Item as Signup | undefined;
  if (!item || item.forgetHash !== sha(token)) return false;
  await db().send(new DeleteCommand({ TableName: TABLE, Key: { pk: pkOf(product), sk: id } }));
  return true;
}

/** Live signups for a product; expired ones are deleted on the way. */
export async function listSignups(product: string, now = new Date()): Promise<Signup[]> {
  const out: Signup[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await db().send(new QueryCommand({
      TableName: TABLE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': pkOf(product) }, ExclusiveStartKey: start,
    }));
    for (const it of (r.Items ?? []) as Signup[]) {
      if (it.expiresAt <= now.toISOString()) await db().send(new DeleteCommand({ TableName: TABLE, Key: { pk: it.pk, sk: it.sk } }));
      else out.push(it);
    }
    start = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (start);
  return out;
}

/** Pure: counts by variant and country — what experiments need, without emails. */
export function countSignups(rows: Pick<Signup, 'variant' | 'country' | 'at'>[], since?: string) {
  const live = since ? rows.filter((r) => r.at >= since) : rows;
  const byVariant: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  for (const r of live) {
    byVariant[r.variant] = (byVariant[r.variant] ?? 0) + 1;
    const c = r.country ?? 'unknown';
    byCountry[c] = (byCountry[c] ?? 0) + 1;
  }
  return { total: live.length, byVariant, byCountry };
}
