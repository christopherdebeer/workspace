/**
 * Deferred, coalesced map upkeep: stream batches queue map changes; one
 * scheduled refresh per scope per window applies them together.
 */
import { DynamoDB } from 'aws-sdk';
import { HashingEmbedder, MemoryVectorStore, createMemoryStateStore, createObservedState, projectionFact, LAYOUT_KEY } from '../platform/runtime';
import { bucketOf, createMemoryMapQueue, mergeBatches, packVectors, unpackVectors, WINDOW_MS } from '../services/vector-indexer/map-queue';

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
