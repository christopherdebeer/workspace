/**
 * Substrate access for @c15r/dropship. Reads go through the IAM-scoped cell
 * reader (owner's slice, no token); writes go out on the organ path
 * (`substrate.write.requested`), applied asynchronously by the workspace with
 * `@c15r/dropship` provenance — so an immediate re-read can lag by a bus hop.
 */
import { createCellReader, createDynamoStateStore } from '@parc/runtime/cell';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';

export const OWNER = process.env.CELL_OWNER || 'c15r';
const TABLE = process.env.SUBSTRATE_TABLE || '';

export const NS = 'dropship';
export const keys = {
  hyp: (id: string) => `${NS}/hyp/${id}`,
  product: (id: string) => `${NS}/product/${id}`,
  exp: (id: string) => `${NS}/exp/${id}`,
  obs: (exp: string, id: string) => `${NS}/obs/${exp}/${id}`,
};

export const nowIso = () => new Date().toISOString();
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const reader = () => createCellReader(createDynamoStateStore(TABLE), OWNER);
let bus: EventBridgeClient | null = null;

export async function put(key: string, value: unknown, type: string, tags: string[], via: string): Promise<void> {
  bus ??= new EventBridgeClient({});
  await bus.send(new PutEventsCommand({
    Entries: [{
      EventBusName: process.env.EVENT_BUS_NAME,
      Source: process.env.SERVICE_NAME,
      DetailType: 'substrate.write.requested',
      Detail: JSON.stringify({ key, value, type, tags: ['dropship', ...tags], via }),
    }],
  }));
}

export async function supersede(key: string): Promise<void> {
  bus ??= new EventBridgeClient({});
  await bus.send(new PutEventsCommand({
    Entries: [{
      EventBusName: process.env.EVENT_BUS_NAME,
      Source: process.env.SERVICE_NAME,
      DetailType: 'substrate.write.requested',
      Detail: JSON.stringify({ key, op: 'supersede' }),
    }],
  }));
}

export async function get<T>(key: string): Promise<T | null> {
  const r = await reader().peek(key);
  return r ? (r.value as T) : null;
}

export async function list<T>(prefix: string): Promise<T[]> {
  const recs = await reader().list(prefix);
  return recs.map((r) => r.value as T).filter(Boolean);
}

/** Keys under a prefix (for cascading retires). */
export async function listKeys(prefix: string): Promise<string[]> {
  const recs = await reader().list(prefix);
  return recs.map((r) => r.key);
}
