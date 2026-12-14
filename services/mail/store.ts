/**
 * The mail service's private table (ADR-0101 §2): address rows and rate
 * counters. pk/sk shape from TableFactory:
 *   ADDR#<local> / ADDR          → AddressRecord
 *   RATE#<bucket-key> / RATE     → { count, ttl }
 *   OWNER#<owner> / ADDR#<at>#<l> → owner index; OWNER#<owner> / EMAIL → verified email
 *   HELD#<local> / <at>#<id>     → HeldRecord (screened mail awaiting approval, TTL'd)
 *   THREAD#<token> / THREAD      → ThreadRecord (reply routing for forwarded mail, TTL'd)
 *   APPROVE#<sha256> / APPROVE   → ApprovalRecord (held-mail notice link, TTL'd)
 * Peers never read this table; they call mail commands.
 */
import type { DynamoDB } from 'aws-sdk';
import { seedRecords, type AddressRecord } from './address';

/** A screened message awaiting the owner's approval of its sender. */
export interface HeldRecord {
  local: string;
  /** SES message id. */
  id: string;
  sender: string;
  owner: string;
  cellId?: string;
  /** S3 key of the parsed EmailFactValue JSON, delivered on release. */
  ref: string;
  receivedAt: string;
  /** Epoch seconds; the row (and the slice's held fact) expire together. */
  ttl: number;
}

/**
 * Reply routing for a forwarded message: the owner's reply to
 * `<local>+r-<token>@domain` is relayed to `counterpart` from `<local>@domain`.
 */
export interface ThreadRecord {
  token: string;
  owner: string;
  local: string;
  counterpart: string;
  subject: string;
  /** Message-ID of the forwarded original, for In-Reply-To/References. */
  messageId?: string;
  createdAt: string;
  ttl: number;
}

/** A held-mail notice link: approve `sender` on `local`, for `owner` only. */
export interface ApprovalRecord {
  owner: string;
  local: string;
  sender: string;
  ttl: number;
}

export interface MailStore {
  getAddress(local: string): Promise<AddressRecord | undefined>;
  /** Create the row only if no row (live or tombstone) holds `local`. */
  claimAddress(rec: AddressRecord): Promise<boolean>;
  /** Increment a windowed counter; returns the new count. `ttl` is epoch seconds. */
  bump(key: string, ttl: number): Promise<number>;
  /** Idempotently write the system/reserved rows. */
  seed(now: string): Promise<void>;
  /** Replace mutable fields of an existing row (state, retiredAt, label, allowSenders). */
  updateAddress(local: string, patch: Partial<Pick<AddressRecord, 'state' | 'retiredAt' | 'label' | 'allowSenders' | 'intake' | 'deliver'>>): Promise<void>;
  putThread(rec: ThreadRecord): Promise<void>;
  getThread(token: string): Promise<ThreadRecord | undefined>;
  /** Keyed by the sha256 of the link token; the token itself is never stored. */
  putApproval(hash: string, rec: ApprovalRecord): Promise<void>;
  getApproval(hash: string): Promise<ApprovalRecord | undefined>;
  deleteApproval(hash: string): Promise<void>;
  putHeld(rec: HeldRecord): Promise<void>;
  /** Held messages for an address, oldest first (unexpired). */
  listHeld(local: string): Promise<HeldRecord[]>;
  deleteHeld(local: string, receivedAt: string, id: string): Promise<void>;
  /** An owner's addresses, newest first. */
  listAddresses(owner: string): Promise<AddressRecord[]>;
  /** The owner's verified account email (from auth.email.verified), if known. */
  getOwnerEmail(owner: string): Promise<string | undefined>;
  setOwnerEmail(owner: string, email: string): Promise<void>;
}

export function createMemoryMailStore(): MailStore & { rows: Map<string, AddressRecord>; held: Map<string, HeldRecord>; threads: Map<string, ThreadRecord> } {
  const rows = new Map<string, AddressRecord>();
  const counters = new Map<string, number>();
  const ownerEmails = new Map<string, string>();
  const held = new Map<string, HeldRecord>();
  const threads = new Map<string, ThreadRecord>();
  const approvals = new Map<string, ApprovalRecord>();
  const live = <T extends { ttl: number }>(r: T | undefined): T | undefined => (r && r.ttl > Math.floor(Date.now() / 1000) ? r : undefined);
  const store = {
    rows,
    held,
    threads,
    async putThread(rec: ThreadRecord) {
      threads.set(rec.token, rec);
    },
    async getThread(token: string) {
      return live(threads.get(token));
    },
    async putApproval(hash: string, rec: ApprovalRecord) {
      approvals.set(hash, rec);
    },
    async getApproval(hash: string) {
      return live(approvals.get(hash));
    },
    async deleteApproval(hash: string) {
      approvals.delete(hash);
    },
    async putHeld(rec: HeldRecord) {
      held.set(`${rec.local}|${rec.receivedAt}#${rec.id}`, rec);
    },
    async listHeld(local: string) {
      const now = Math.floor(Date.now() / 1000);
      return [...held.values()].filter((h) => h.local === local && h.ttl > now).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    },
    async deleteHeld(local: string, receivedAt: string, id: string) {
      held.delete(`${local}|${receivedAt}#${id}`);
    },
    async getAddress(local: string) {
      return rows.get(local);
    },
    async claimAddress(rec: AddressRecord) {
      if (rows.has(rec.local)) return false;
      rows.set(rec.local, rec);
      return true;
    },
    async bump(key: string) {
      const n = (counters.get(key) ?? 0) + 1;
      counters.set(key, n);
      return n;
    },
    async seed(now: string) {
      for (const r of seedRecords(now)) await store.claimAddress(r);
    },
    async updateAddress(local: string, patch: Partial<AddressRecord>) {
      const r = rows.get(local);
      if (r) rows.set(local, { ...r, ...patch });
    },
    async listAddresses(owner: string) {
      return [...rows.values()].filter((r) => r.owner === owner).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getOwnerEmail(owner: string) {
      return ownerEmails.get(owner);
    },
    async setOwnerEmail(owner: string, email: string) {
      ownerEmails.set(owner, email);
    },
  };
  return store;
}

let client: DynamoDB.DocumentClient | undefined;
export function __setMailDocumentClient(stub: DynamoDB.DocumentClient | undefined): void {
  client = stub;
}
function getClient(): DynamoDB.DocumentClient {
  if (!client) {
    const AWS = require('aws-sdk') as typeof import('aws-sdk');
    client = new AWS.DynamoDB.DocumentClient();
  }
  return client;
}

export function createDynamoMailStore(table: string): MailStore {
  const store: MailStore = {
    async getAddress(local) {
      const res = await getClient().get({ TableName: table, Key: { pk: `ADDR#${local}`, sk: 'ADDR' } }).promise();
      if (!res.Item) return undefined;
      const { pk: _pk, sk: _sk, ...rec } = res.Item;
      return rec as AddressRecord;
    },
    async claimAddress(rec) {
      try {
        await getClient()
          .put({
            TableName: table,
            Item: { pk: `ADDR#${rec.local}`, sk: 'ADDR', ...rec },
            ConditionExpression: 'attribute_not_exists(pk)',
          })
          .promise();
        // Owner index: one row per address under the owner, for listing.
        if (rec.owner) {
          await getClient()
            .put({ TableName: table, Item: { pk: `OWNER#${rec.owner}`, sk: `ADDR#${rec.createdAt}#${rec.local}`, local: rec.local } })
            .promise();
        }
        return true;
      } catch (err) {
        if ((err as { code?: string }).code === 'ConditionalCheckFailedException') return false;
        throw err;
      }
    },
    async bump(key, ttl) {
      const res = await getClient()
        .update({
          TableName: table,
          Key: { pk: `RATE#${key}`, sk: 'RATE' },
          UpdateExpression: 'ADD #c :one SET #t = if_not_exists(#t, :ttl)',
          ExpressionAttributeNames: { '#c': 'count', '#t': 'ttl' },
          ExpressionAttributeValues: { ':one': 1, ':ttl': ttl },
          ReturnValues: 'UPDATED_NEW',
        })
        .promise();
      return Number(res.Attributes?.count ?? 1);
    },
    async seed(now) {
      for (const r of seedRecords(now)) await store.claimAddress(r);
    },
    async updateAddress(local, patch) {
      const names: Record<string, string> = {};
      const values: Record<string, unknown> = {};
      const sets: string[] = [];
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        names[`#${k}`] = k;
        values[`:${k}`] = v;
        sets.push(`#${k} = :${k}`);
      }
      if (!sets.length) return;
      await getClient()
        .update({
          TableName: table,
          Key: { pk: `ADDR#${local}`, sk: 'ADDR' },
          UpdateExpression: `SET ${sets.join(', ')}`,
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        })
        .promise();
    },
    async listAddresses(owner) {
      const res = await getClient()
        .query({
          TableName: table,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :p)',
          ExpressionAttributeValues: { ':pk': `OWNER#${owner}`, ':p': 'ADDR#' },
          ScanIndexForward: false,
          Limit: 200,
        })
        .promise();
      const locals = (res.Items ?? []).map((i) => String(i.local));
      const recs = await Promise.all(locals.map((l) => store.getAddress(l)));
      return recs.filter((r): r is AddressRecord => !!r && r.owner === owner);
    },
    async putThread(rec) {
      await getClient().put({ TableName: table, Item: { pk: `THREAD#${rec.token}`, sk: 'THREAD', ...rec } }).promise();
    },
    async getThread(token) {
      const res = await getClient().get({ TableName: table, Key: { pk: `THREAD#${token}`, sk: 'THREAD' } }).promise();
      if (!res.Item) return undefined;
      const { pk: _pk, sk: _sk, ...rec } = res.Item;
      const r = rec as ThreadRecord;
      return r.ttl > Math.floor(Date.now() / 1000) ? r : undefined;
    },
    async putApproval(hash, rec) {
      await getClient().put({ TableName: table, Item: { pk: `APPROVE#${hash}`, sk: 'APPROVE', ...rec } }).promise();
    },
    async getApproval(hash) {
      const res = await getClient().get({ TableName: table, Key: { pk: `APPROVE#${hash}`, sk: 'APPROVE' } }).promise();
      if (!res.Item) return undefined;
      const { pk: _pk, sk: _sk, ...rec } = res.Item;
      const r = rec as ApprovalRecord;
      return r.ttl > Math.floor(Date.now() / 1000) ? r : undefined;
    },
    async deleteApproval(hash) {
      await getClient().delete({ TableName: table, Key: { pk: `APPROVE#${hash}`, sk: 'APPROVE' } }).promise();
    },
    async putHeld(rec) {
      await getClient().put({ TableName: table, Item: { pk: `HELD#${rec.local}`, sk: `${rec.receivedAt}#${rec.id}`, ...rec } }).promise();
    },
    async listHeld(local) {
      const res = await getClient()
        .query({
          TableName: table,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': `HELD#${local}` },
          Limit: 500,
        })
        .promise();
      // TTL deletion lags; filter expired rows ourselves.
      const now = Math.floor(Date.now() / 1000);
      return (res.Items ?? [])
        .map(({ pk: _pk, sk: _sk, ...r }) => r as HeldRecord)
        .filter((h) => h.ttl > now);
    },
    async deleteHeld(local, receivedAt, id) {
      await getClient().delete({ TableName: table, Key: { pk: `HELD#${local}`, sk: `${receivedAt}#${id}` } }).promise();
    },
    async getOwnerEmail(owner) {
      const res = await getClient().get({ TableName: table, Key: { pk: `OWNER#${owner}`, sk: 'EMAIL' } }).promise();
      return res.Item?.email as string | undefined;
    },
    async setOwnerEmail(owner, email) {
      await getClient().put({ TableName: table, Item: { pk: `OWNER#${owner}`, sk: 'EMAIL', email } }).promise();
    },
  };
  return store;
}
