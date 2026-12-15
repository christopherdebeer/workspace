/**
 * Vector indexer time budget (2026-12-15): embedding and vector writes always
 * run; the best-effort edge pass stops when the Lambda deadline nears instead
 * of timing the whole batch out. And Titan embeddings run concurrently, in order.
 */
import { DynamoDB } from 'aws-sdk';
import { HashingEmbedder, MemoryVectorStore, createMemoryStateStore } from '../platform/runtime';

const store = new MemoryVectorStore();
const memState = createMemoryStateStore();
jest.mock('../platform/runtime/s3-vectors-store', () => {
  const actual = jest.requireActual('../platform/runtime/s3-vectors-store');
  return { ...actual, vectorsFromEnv: () => ({ store, embedder: new HashingEmbedder(64) }) };
});
jest.mock('../platform/runtime/dynamo-state-store-v3', () => ({ createDynamoStateStoreV3: () => memState }));

process.env.SUBSTRATE_TABLE = 'substrate';
import { handler } from '../services/vector-indexer/handler';

const M = (obj: Record<string, unknown>) => DynamoDB.Converter.marshall(obj);
const batch = (n: number) => ({
  Records: Array.from({ length: n }, (_, i) => ({
    eventName: 'INSERT',
    dynamodb: { NewImage: M({ sk: `KEY#note-${i}`, scope: 'alice', key: `note-${i}`, value: { title: `note number ${i} about storage` } }) },
  })),
});

describe('vector indexer time budget', () => {
  const logs: string[] = [];
  beforeEach(() => {
    logs.length = 0;
    jest.spyOn(console, 'log').mockImplementation((m: string) => void logs.push(String(m)));
    jest.spyOn(console, 'warn').mockImplementation((m: string) => void logs.push(String(m)));
  });
  afterEach(() => jest.restoreAllMocks());

  it('indexes every fact and runs the edge pass when there is time', async () => {
    await handler(batch(5), { getRemainingTimeInMillis: () => 100_000 });
    const summary = JSON.parse(logs.find((l) => l.includes('vector-indexer batch'))!);
    expect(summary).toMatchObject({ records: 5, puts: 5, edgesSkipped: 0, patchesSkipped: 0 });
    expect((await store.query('slice-alice-d64', new Array(64).fill(0.1), { topK: 10 })).length).toBe(5);
  });

  it('still indexes every fact but skips the edge pass when the deadline is close', async () => {
    await handler(batch(5), { getRemainingTimeInMillis: () => 5_000 });
    const summary = JSON.parse(logs.find((l) => l.includes('vector-indexer batch'))!);
    expect(summary).toMatchObject({ puts: 5, edgesSkipped: 5, patchesSkipped: 1 });
  });
});

describe('BedrockEmbedder', () => {
  it('embeds concurrently and keeps the input order', async () => {
    let inFlight = 0;
    let peak = 0;
    jest.doMock('@aws-sdk/client-bedrock-runtime', () => ({
      InvokeModelCommand: class {
        constructor(public input: { body: string }) {}
      },
      BedrockRuntimeClient: class {
        async send(cmd: { input: { body: string } }) {
          inFlight++;
          peak = Math.max(peak, inFlight);
          await new Promise((r) => setTimeout(r, 5));
          inFlight--;
          const text = (JSON.parse(cmd.input.body) as { inputText: string }).inputText;
          return { body: new TextEncoder().encode(JSON.stringify({ embedding: [Number(text)] })) };
        }
      },
    }));
    const { BedrockEmbedder } = jest.requireActual('../platform/runtime/s3-vectors-store') as typeof import('../platform/runtime/s3-vectors-store');
    const out = await new BedrockEmbedder({ dimension: 1 }).embed(Array.from({ length: 20 }, (_, i) => String(i)));
    expect(out.map((v) => v[0])).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(peak).toBe(8);
  });
});
