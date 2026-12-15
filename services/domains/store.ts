/**
 * The domains service's private table. pk/sk shape from TableFactory:
 *   HOST#<host> / HOST          → DomainRecord (one claim per host, platform-wide)
 *   OWNER#<owner> / HOST#<host> → owner index (listing)
 */
import type { DynamoDB } from 'aws-sdk';
import type { DomainRecord } from './host';

export interface DomainStore {
  get(host: string): Promise<DomainRecord | undefined>;
  /** Create only if no row holds `host`. */
  claim(rec: DomainRecord): Promise<boolean>;
  put(rec: DomainRecord): Promise<void>;
  remove(rec: DomainRecord): Promise<void>;
  listByOwner(owner: string): Promise<DomainRecord[]>;
}

export function createMemoryDomainStore(): DomainStore & { rows: Map<string, DomainRecord> } {
  const rows = new Map<string, DomainRecord>();
  return {
    rows,
    async get(host) {
      return rows.get(host);
    },
    async claim(rec) {
      if (rows.has(rec.host)) return false;
      rows.set(rec.host, { ...rec });
      return true;
    },
    async put(rec) {
      rows.set(rec.host, { ...rec });
    },
    async remove(rec) {
      rows.delete(rec.host);
    },
    async listByOwner(owner) {
      return [...rows.values()].filter((r) => r.owner === owner);
    },
  };
}

let client: DynamoDB.DocumentClient | undefined;
function getClient(): DynamoDB.DocumentClient {
  if (!client) {
    const AWS = require('aws-sdk') as typeof import('aws-sdk');
    client = new AWS.DynamoDB.DocumentClient();
  }
  return client;
}

export function createDynamoDomainStore(table: string): DomainStore {
  const key = (host: string) => ({ pk: `HOST#${host}`, sk: 'HOST' });
  const strip = (item: Record<string, unknown>): DomainRecord => {
    const { pk: _pk, sk: _sk, ...rec } = item;
    return rec as unknown as DomainRecord;
  };
  const get = async (host: string): Promise<DomainRecord | undefined> => {
    const res = await getClient().get({ TableName: table, Key: key(host) }).promise();
    return res.Item ? strip(res.Item) : undefined;
  };
  return {
    get,
    async claim(rec) {
      try {
        await getClient()
          .put({ TableName: table, Item: { ...key(rec.host), ...rec }, ConditionExpression: 'attribute_not_exists(pk)' })
          .promise();
      } catch (err) {
        if ((err as { code?: string }).code === 'ConditionalCheckFailedException') return false;
        throw err;
      }
      await getClient().put({ TableName: table, Item: { pk: `OWNER#${rec.owner}`, sk: `HOST#${rec.host}`, host: rec.host } }).promise();
      return true;
    },
    async put(rec) {
      await getClient().put({ TableName: table, Item: { ...key(rec.host), ...rec } }).promise();
    },
    async remove(rec) {
      await getClient().delete({ TableName: table, Key: key(rec.host) }).promise();
      await getClient().delete({ TableName: table, Key: { pk: `OWNER#${rec.owner}`, sk: `HOST#${rec.host}` } }).promise();
    },
    async listByOwner(owner) {
      const res = await getClient()
        .query({ TableName: table, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': `OWNER#${owner}` } })
        .promise();
      const hosts = (res.Items ?? []).map((i) => String(i.host));
      const recs = await Promise.all(hosts.map((h) => get(h)));
      return recs.filter((r): r is DomainRecord => Boolean(r));
    },
  };
}
