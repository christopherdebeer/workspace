/**
 * Deferred, coalesced map upkeep: stream batches queue map changes; one
 * scheduled refresh per scope per window applies them together.
 */
import { DynamoDB } from 'aws-sdk';
import { HashingEmbedder, MemoryVectorStore, createMemoryStateStore, createObservedState, projectionFact, LAYOUT_KEY, layoutShardKey, type StateStore } from '../platform/runtime';
import { bucketOf, createDynamoMapQueue, createMemoryMapQueue, mergeBatches, packVectors, unpackVectors, WINDOW_MS } from '../services/vector-indexer/map-queue';

const store = new MemoryVectorStore();
const memState = createMemoryStateStore();
jest.mock('../platform/runtime/s3-vectors-store', () => {
  const actual = jest.requireActual('../platform/runtime/s3-vectors-store');
  return { ...actual, vectorsFromEnv: () => ({ store, embedder: new HashingEmbedder(3) }) };
});
jest.mock('../platform/runtime/dynamo-state-store-v3', () => ({ createDynamoStateStoreV3: () => memState }));
process.env.SUBSTRATE_TABLE = 'substrate';
import { handler, applyMapQueue, __setMapDeps } from '../services/vector-indexer/handler';

const M = (obj: Record<string, unknown>) => DynamoDB.Converter.marshall(obj);
const write = (key: string, title: string) => ({ eventName: 'INSERT', dynamodb: { NewImage: M({ sk: `KEY#${key}`, scope: 'alice', key, value: { title } }) } });
const share = { eventName: 'INSERT', dynamodb: { NewImage: M({ sk: 'KEY#_public/doc:*', scope: 'alice', key: '_public/doc:*', type: 'public-share', value: { pattern: 'doc:*' } }) } };

describe('map queue helpers', () => {
  it('round-trips vectors as float32', () => {
    const v = [[0.5, -0.25, 1], [0.125, 0, -1]];
    expect(unpackVectors(packVectors(v), 2)).toEqual(v);
  });
  it('merges oldest-first: the last operation on a key wins', () => {
    const merged = mergeBatches([
      { sk: '1', puts: [{ key: 'a', vector: [1] }, { key: 'b', vector: [1] }], removes: [], publicRebuild: false },
      { sk: '2', puts: [{ key: 'a', vector: [2] }], removes: ['b'], publicRebuild: true },
    ]);
    expect(merged).toEqual({ puts: [{ key: 'a', vector: [2] }], removes: ['b'], publicRebuild: true });
  });
});

describe('deferred map upkeep', () => {
  const queue = createMemoryMapQueue();
  const scheduled: Array<[string, number]> = [];
  let now = 10 * WINDOW_MS + 1000;
  beforeAll(async () => {
    const state = createObservedState(memState);
    const vecs = Array.from({ length: 10 }, (_, i) => [Math.sin(i), Math.cos(i * 1.7), i * 0.3]);
    await state.put({ scope: 'alice', key: LAYOUT_KEY, value: projectionFact(vecs, vecs.map((_, i) => `k${i}`), 3, 't'), type: 'graph-layout' });
    __setMapDeps({ queue, schedule: async (s, b) => void scheduled.push([s, b]), now: () => now });
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterAll(() => __setMapDeps(undefined));

  it('stream batches queue map changes and schedule one refresh per window, writing no map', async () => {
    const before = (await memState.get('alice', LAYOUT_KEY))!.revision;
    await handler({ Records: [write('n1', 'first note')] });
    await handler({ Records: [write('n2', 'second note'), share] });
    expect((await memState.get('alice', LAYOUT_KEY))!.revision).toBe(before);
    expect(queue.items.get('alice')!.size).toBe(2);
    expect(scheduled).toEqual([['alice', bucketOf(now)], ['alice', bucketOf(now)]]); // the scheduler dedupes by name
  });

  it('the refresh applies only ended windows, in one pass, then empties the queue', async () => {
    expect(await applyMapQueue('alice', memState, { queue, schedule: async () => {}, now: () => now })).toMatchObject({ batches: 0 });
    now += WINDOW_MS;
    const res = await applyMapQueue('alice', memState, { queue, schedule: async () => {}, now: () => now });
    expect(res).toMatchObject({ batches: 2, puts: 2, publicRebuild: true });
    const coords = ((await memState.get('alice', LAYOUT_KEY))!.value as { coords: Record<string, unknown> }).coords;
    expect(Object.keys(coords)).toEqual(expect.arrayContaining(['n1', 'n2']));
    expect(queue.items.get('alice')!.size).toBe(0);
  });
});

describe('a refresh is cheap and makes progress', () => {
  const now = 50 * WINDOW_MS;
  const shards = 4;
  async function setup(rows: number) {
    const store = createMemoryStateStore();
    const vecs = Array.from({ length: 10 }, (_, i) => [Math.sin(i), Math.cos(i * 1.7), i * 0.3]);
    const { coords: _coords, ...manifest } = projectionFact(vecs, vecs.map((_, i) => `k${i}`), 3, 't');
    await createObservedState(store).put({ scope: 'bob', key: LAYOUT_KEY, value: { ...manifest, shards }, type: 'graph-layout' });
    const queue = createMemoryMapQueue();
    for (let i = 0; i < rows; i++) await queue.enqueue('bob', 10 + Math.floor(i / 50), { puts: [{ key: `n${i}`, vector: [i, 1, 0] }], removes: [], publicRebuild: false });
    const placed = async () => {
      let n = 0;
      for (let i = 0; i < shards; i++) n += Object.keys(((await store.get('bob', layoutShardKey(i)))?.value as { coords?: object })?.coords ?? {}).length;
      return n;
    };
    const scheduled: number[] = [];
    return { store, queue, placed, scheduled, deps: { queue, schedule: async (_s: string, b: number) => void scheduled.push(b), now: () => now } };
  }

  it('never lists the partition or records its map reads as attention', async () => {
    const { store, queue, deps } = await setup(20);
    await queue.enqueue('bob', 12, { puts: [], removes: [], publicRebuild: true });
    const calls: string[] = [];
    const spied: StateStore = {
      ...store,
      list: async (...a) => (calls.push('list'), store.list(...a)),
      recordTouch: async (...a) => (calls.push('touch'), store.recordTouch(...a)),
    };
    expect(await applyMapQueue('bob', spied, deps)).toMatchObject({ batches: 21, publicRebuild: true, left: 0 });
    expect(calls).toEqual([]);
  });

  it('a backlog drains completely in one refresh when there is time', async () => {
    const { store, queue, placed, scheduled, deps } = await setup(560);
    expect(await applyMapQueue('bob', store, deps)).toMatchObject({ batches: 560, left: 0 });
    expect(queue.items.get('bob')!.size).toBe(0);
    expect(await placed()).toBe(560);
    expect(scheduled).toEqual([]);
  });

  it('low on time: keeps what it finished and schedules the rest', async () => {
    const { store, queue, placed, scheduled, deps } = await setup(560);
    const budget = [110_000, 20_000];
    expect(await applyMapQueue('bob', store, deps, () => budget.shift()!)).toMatchObject({ batches: 200, left: 360 });
    expect(queue.items.get('bob')!.size).toBe(360);
    expect(await placed()).toBe(200);
    expect(scheduled).toEqual([bucketOf(now)]);
  });

  it('a failure part-way keeps the finished steps cleared and the rest queued', async () => {
    const { store, queue, deps } = await setup(560);
    let puts = 0;
    const failing: StateStore = {
      ...store,
      put: async (...a) => {
        if (++puts > shards) throw new Error('throttled');
        return store.put(...a);
      },
    };
    await expect(applyMapQueue('bob', failing, deps)).rejects.toThrow('throttled');
    expect(queue.items.get('bob')!.size).toBe(360);
  });
});

describe('clearing queue rows', () => {
  it('deletes in batches of 25 and retries what DynamoDB hands back', async () => {
    const { DynamoDBDocumentClient } = await import('@aws-sdk/lib-dynamodb');
    const sizes: number[] = [];
    const send = jest.fn(async (cmd: { input: { RequestItems: Record<string, unknown[]> } }) => {
      const reqs = cmd.input.RequestItems.q;
      sizes.push(reqs.length);
      return sizes.length === 1 ? { UnprocessedItems: { q: reqs.slice(0, 3) } } : {};
    });
    const from = jest.spyOn(DynamoDBDocumentClient, 'from').mockReturnValue({ send } as never);
    await createDynamoMapQueue('q').remove('bob', Array.from({ length: 30 }, (_, i) => `sk${i}`));
    from.mockRestore();
    expect(sizes).toEqual([25, 3, 5]);
  });
});
