/**
 * Deferred, coalesced map upkeep (2026-12-15).
 *
 * Every stream batch used to patch the workspace map (`_home/embed2d` shards
 * and the public `.pub` layout) itself, and every `_public/` share rebuilt the
 * public layout. Those are large items in the busiest DynamoDB partition, so
 * bursts throttled and batches spent 25–90s backing off. Now a batch only
 * queues what changed (vectors as float32, removes, a rebuild flag) in a small
 * table of its own, and one EventBridge Scheduler one-shot per scope per
 * minute applies the queue: one write per touched shard, one public patch or
 * rebuild. Idle workspaces cost nothing: no change, no schedule.
 */

/** Queue window: changes in one window are applied together just after it ends. */
export const WINDOW_MS = 60_000;
export const bucketOf = (ms: number): number => Math.floor(ms / WINDOW_MS);

export interface QueuedBatch {
  sk: string;
  puts: Array<{ key: string; vector: number[] }>;
  removes: string[];
  publicRebuild: boolean;
}

export interface MapQueue {
  enqueue(scope: string, bucket: number, batch: Omit<QueuedBatch, 'sk'>): Promise<void>;
  /** Every queued batch for the scope from windows before `beforeBucket`, oldest first. */
  pending(scope: string, beforeBucket: number): Promise<QueuedBatch[]>;
  remove(scope: string, sks: string[]): Promise<void>;
}

/** Most vectors per queue item (1024-d float32 = 4 KB each; items cap at 400 KB). */
const VECTORS_PER_ITEM = 16;
/** BatchWriteItem's cap. */
const DELETES_PER_CALL = 25;
const pad = (b: number) => String(b).padStart(12, '0');
const rand = () => Math.random().toString(36).slice(2, 10);

export function packVectors(vectors: number[][]): Uint8Array {
  const dim = vectors[0]?.length ?? 0;
  const f = new Float32Array(vectors.length * dim);
  vectors.forEach((v, i) => f.set(v, i * dim));
  return new Uint8Array(f.buffer);
}
export function unpackVectors(bytes: Uint8Array, count: number): number[][] {
  if (!count) return [];
  const copy = new Uint8Array(bytes); // aligned copy
  const f = new Float32Array(copy.buffer);
  const dim = f.length / count;
  return Array.from({ length: count }, (_, i) => Array.from(f.subarray(i * dim, (i + 1) * dim)));
}

/** Merge queued batches oldest-first: the last operation on a key wins. */
export function mergeBatches(batches: QueuedBatch[]): { puts: Array<{ key: string; vector: number[] }>; removes: string[]; publicRebuild: boolean } {
  const last = new Map<string, number[] | null>();
  let publicRebuild = false;
  for (const b of batches) {
    for (const p of b.puts) last.set(p.key, p.vector);
    for (const k of b.removes) last.set(k, null);
    publicRebuild ||= b.publicRebuild;
  }
  const puts: Array<{ key: string; vector: number[] }> = [];
  const removes: string[] = [];
  for (const [key, v] of last) (v ? puts.push({ key, vector: v }) : removes.push(key));
  return { puts, removes, publicRebuild };
}

export function createMemoryMapQueue(): MapQueue & { items: Map<string, Map<string, QueuedBatch>> } {
  const items = new Map<string, Map<string, QueuedBatch>>();
  return {
    items,
    async enqueue(scope, bucket, batch) {
      const m = items.get(scope) ?? new Map<string, QueuedBatch>();
      items.set(scope, m);
      const sk = `${pad(bucket)}#${rand()}`;
      m.set(sk, { sk, ...batch });
    },
    async pending(scope, beforeBucket) {
      return [...(items.get(scope)?.values() ?? [])].filter((b) => b.sk < pad(beforeBucket)).sort((a, b) => (a.sk < b.sk ? -1 : 1));
    },
    async remove(scope, sks) {
      for (const sk of sks) items.get(scope)?.delete(sk);
    },
  };
}

interface DocLike {
  send(cmd: unknown): Promise<{
    Items?: Array<Record<string, unknown>>;
    LastEvaluatedKey?: Record<string, unknown>;
    UnprocessedItems?: Record<string, unknown[]>;
  }>;
}

export function createDynamoMapQueue(tableName: string): MapQueue {
  let doc: DocLike | undefined;
  let lib: typeof import('@aws-sdk/lib-dynamodb') | undefined;
  const client = async () => {
    if (!doc) {
      lib = await import('@aws-sdk/lib-dynamodb');
      const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
      doc = lib.DynamoDBDocumentClient.from(new DynamoDBClient({})) as unknown as DocLike;
    }
    return { doc, lib: lib! };
  };
  const ttl = () => Math.floor(Date.now() / 1000) + 7 * 86400;
  return {
    async enqueue(scope, bucket, batch) {
      const { doc, lib } = await client();
      const chunks: Array<Omit<QueuedBatch, 'sk'>> = [];
      for (let i = 0; i < Math.max(batch.puts.length, 1); i += VECTORS_PER_ITEM) {
        chunks.push({ puts: batch.puts.slice(i, i + VECTORS_PER_ITEM), removes: i === 0 ? batch.removes : [], publicRebuild: i === 0 && batch.publicRebuild });
      }
      for (const c of chunks) {
        await doc.send(
          new lib.PutCommand({
            TableName: tableName,
            Item: {
              pk: scope,
              sk: `${pad(bucket)}#${rand()}`,
              keys: c.puts.map((p) => p.key),
              ...(c.puts.length ? { vecs: packVectors(c.puts.map((p) => p.vector)) } : {}),
              removes: c.removes,
              pub: c.publicRebuild,
              ttl: ttl(),
            },
          }),
        );
      }
    },
    async pending(scope, beforeBucket) {
      const { doc, lib } = await client();
      const out: QueuedBatch[] = [];
      let start: Record<string, unknown> | undefined;
      do {
        const res = await doc.send(
          new lib.QueryCommand({
            TableName: tableName,
            KeyConditionExpression: 'pk = :pk AND sk < :before',
            ExpressionAttributeValues: { ':pk': scope, ':before': pad(beforeBucket) },
            ExclusiveStartKey: start,
          }),
        );
        for (const it of res.Items ?? []) {
          const keys = (it.keys as string[]) ?? [];
          const vecs = keys.length ? unpackVectors(it.vecs as Uint8Array, keys.length) : [];
          out.push({ sk: it.sk as string, puts: keys.map((key, i) => ({ key, vector: vecs[i] })), removes: (it.removes as string[]) ?? [], publicRebuild: it.pub === true });
        }
        start = res.LastEvaluatedKey;
      } while (start);
      return out;
    },
    async remove(scope, sks) {
      const { doc, lib } = await client();
      for (let i = 0; i < sks.length; i += DELETES_PER_CALL) {
        let requests: unknown[] = sks.slice(i, i + DELETES_PER_CALL).map((sk) => ({ DeleteRequest: { Key: { pk: scope, sk } } }));
        for (let attempt = 0; requests.length; attempt++) {
          if (attempt === 5) throw new Error(`map queue: ${requests.length} rows could not be cleared`);
          if (attempt) await new Promise((r) => setTimeout(r, 50 * 2 ** attempt));
          const res = await doc.send(new lib.BatchWriteCommand({ RequestItems: { [tableName]: requests as never } }));
          requests = res.UnprocessedItems?.[tableName] ?? [];
        }
      }
    },
  };
}

/** One-shot schedule that applies the scope's queue just after `bucket` ends.
 *  Name-deduped: the first batch in a window creates it, the rest find it. */
export type ScheduleRefresh = (scope: string, bucket: number) => Promise<void>;

export function createSchedulerRefresh(targetArn: string, roleArn: string): ScheduleRefresh {
  return async (scope, bucket) => {
    const { SchedulerClient, CreateScheduleCommand } = await import('@aws-sdk/client-scheduler');
    const { createHash } = await import('node:crypto');
    const at = new Date(Math.max((bucket + 1) * WINDOW_MS + 5_000, Date.now() + 15_000));
    try {
      await new SchedulerClient({}).send(
        new CreateScheduleCommand({
          Name: `map-${createHash('sha1').update(scope).digest('hex').slice(0, 16)}-${bucket}`,
          ScheduleExpression: `at(${at.toISOString().slice(0, 19)})`,
          FlexibleTimeWindow: { Mode: 'OFF' },
          ActionAfterCompletion: 'DELETE',
          Target: { Arn: targetArn, RoleArn: roleArn, Input: JSON.stringify({ mapRefresh: { scope } }), RetryPolicy: { MaximumRetryAttempts: 2 } },
        }),
      );
    } catch (err) {
      if ((err as { name?: string }).name !== 'ConflictException') throw err;
    }
  };
}
