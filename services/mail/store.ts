/**
 * The mail service's private table (ADR-0101 §2): address rows and rate
 * counters. pk/sk shape from TableFactory:
 *   ADDR#<local> / ADDR          → AddressRecord
 *   RATE#<bucket-key> / RATE     → { count, ttl }
 * Peers never read this table; they call mail commands.
 */
import type { DynamoDB } from 'aws-sdk';
import { seedRecords, type AddressRecord } from './address';

export interface MailStore {
  getAddress(local: string): Promise<AddressRecord | undefined>;
  /** Create the row only if no row (live or tombstone) holds `local`. */
  claimAddress(rec: AddressRecord): Promise<boolean>;
  /** Increment a windowed counter; returns the new count. `ttl` is epoch seconds. */
  bump(key: string, ttl: number): Promise<number>;
  /** Idempotently write the system/reserved rows. */
  seed(now: string): Promise<void>;
}

export function createMemoryMailStore(): MailStore & { rows: Map<string, AddressRecord> } {
  const rows = new Map<string, AddressRecord>();
  const counters = new Map<string, number>();
  const store = {
    rows,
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
  };
  return store;
}
