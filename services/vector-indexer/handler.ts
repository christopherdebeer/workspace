/**
 * Vector indexer (ADR-0030 Increment 2) — the live, incremental half of semantic
 * indexing. A consumer on the SubstrateTable's DynamoDB stream (NEW_AND_OLD_IMAGES,
 * dormant until now): each fact create/update is embedded and upserted into its
 * slice's vector index; supersession/delete removes it. The batch `reindex` admin
 * command is the replay; this keeps the index live without a hot-path cost (it runs
 * off the stream, not inside the write).
 *
 * It never makes an access decision — it only mirrors facts into the index, which is
 * a candidate generator re-checked authoritatively at search time (ADR-0030 Decision 1).
 */
import { DynamoDB } from 'aws-sdk';
import {
  indexableText,
  metadataForFact,
  indexForScope,
  selectNeighbors,
  similarConfig,
  refreshSimilarEdges,
  reconcileInbound,
  INBOUND_HORIZON,
  dropSimilarEdges,
  createObservedState,
  projectVector,
  LAYOUT_KEY,
  layoutShardKey,
  layoutShardOf,
  PUB_LAYOUT_KEY,
  publicLayout,
  publicPatternCovers,
  StatePreconditionError,
  type VectorRecord,
  type StateStore,
  type ProjectionFact,
  type LayoutManifest,
  type LayoutShard,
  type PublicLayout,
} from '../../platform/runtime';
import { vectorsFromEnv } from '../../platform/runtime/s3-vectors-store';
import { bucketOf, createDynamoMapQueue, createSchedulerRefresh, mergeBatches, type MapQueue, type ScheduleRefresh } from './map-queue';
import { contentHash } from '../../platform/runtime/content-hash';
import { createDynamoStateStoreV3 as createDynamoStateStore } from '../../platform/runtime/dynamo-state-store-v3';

const unmarshall = DynamoDB.Converter.unmarshall;

/** Minimal shape of a DynamoDB stream record (avoids an @types/aws-lambda dep). */
interface StreamRecord {
  eventName?: 'INSERT' | 'MODIFY' | 'REMOVE';
  dynamodb?: { NewImage?: Record<string, unknown>; OldImage?: Record<string, unknown> };
}
interface StreamEvent {
  Records?: StreamRecord[];
}

/** The fact attributes the indexer reads off an unmarshalled item. */
interface FactItem {
  sk?: string;
  scope?: string;
  key?: string;
  value?: unknown;
  type?: string | null;
  tags?: string[];
  superseded?: boolean;
  /** Delete-effect timer (a lease/presence row) — ephemeral by declaration. */
  timerEffect?: 'delete' | 'enable' | null;
}

interface IndexPlan {
  scope: string;
  puts: Array<{ key: string; text: string; meta: ReturnType<typeof metadataForFact> }>;
  removes: Set<string>;
}

/**
 * Pure: turn a batch of stream records into per-index work (texts to embed + keys to
 * remove), with no embedding or IO — the testable core of the indexer. Filters to
 * facts (`sk` = `KEY#…`), drops the vector on REMOVE/supersession, and sha-skips a
 * metadata-only rewrite (same embeddable text, still live). Index membership is the
 * shared `indexableText` rule (one predicate for both vector writers); `dim` is the
 * active embedder's dimension — threaded from the caller so the index name and the
 * vectors written into it can never disagree (the old module-level env-derived DIM
 * re-decided it with divergent case-sensitivity vs `vectorsFromEnv`).
 */
export function planStreamWork(event: StreamEvent, dim: number): Map<string, IndexPlan> {
  const plans = new Map<string, IndexPlan>();
  const planFor = (index: string, scope: string): IndexPlan => {
    let p = plans.get(index);
    if (!p) plans.set(index, (p = { scope, puts: [], removes: new Set() }));
    return p;
  };
  for (const r of event.Records ?? []) {
    const img = r.dynamodb?.NewImage ? (unmarshall(r.dynamodb.NewImage as DynamoDB.DocumentClient.AttributeMap) as FactItem) : null;
    const old = r.dynamodb?.OldImage ? (unmarshall(r.dynamodb.OldImage as DynamoDB.DocumentClient.AttributeMap) as FactItem) : null;
    const item = img ?? old;
    // Facts only: their sort key is `KEY#<key>` (skip edges `EDGE#`, and the
    // TRAJ#/SEQ# partitions which aren't facts at all).
    if (!item || typeof item.sk !== 'string' || !item.sk.startsWith('KEY#')) continue;
    const scope = item.scope;
    const key = item.key;
    if (typeof scope !== 'string' || typeof key !== 'string') continue;
    const index = indexForScope(scope, dim);

    // Hard delete (incl. delete-effect timer TTL) or supersession → drop the vector.
    if (r.eventName === 'REMOVE' || img?.superseded) {
      planFor(index, scope).removes.add(key);
      continue;
    }
    // Membership is the ONE shared rule (`indexableText`): live, not ephemeral-
    // by-declaration, embeddable. A delete-effect timer — a lease, a presence
    // row — self-destructs and must never enter the index: embedding it mints
    // `similarTo` kinship edges between coordination artefacts, which then lead
    // the contested/suggestions views (timer-deleted leases held the top 19
    // contested slots at 0.99 cosine). Vocabulary-free — the timer IS the
    // declaration. The stream's extra duty over the shared rule is choosing
    // remove-vs-skip for a non-member: an ephemeral fact actively DROPS any
    // existing vector under its key (a durable fact later reusing it re-embeds
    // on its own write); a merely unembeddable value just skips.
    const text = indexableText({ key, value: img?.value, superseded: img?.superseded, timerEffect: img?.timerEffect });
    if (!text) {
      if (img?.timerEffect === 'delete') planFor(index, scope).removes.add(key);
      continue;
    }
    // sha-skip: a metadata-only rewrite (same embeddable text, still live) leaves the
    // vector unchanged — don't re-embed.
    if (old && !old.superseded && indexableText({ key, value: old.value, timerEffect: old.timerEffect }) === text) continue;
    planFor(index, scope).puts.push({ key, text, meta: metadataForFact({ type: img?.type ?? undefined, tags: img?.tags, superseded: false }) });
  }
  return plans;
}

/** Pure: the scopes whose `_public/` share reflections changed in this batch
 *  (ADR-0092 A3). `share {to:"public"}` writes `_public/<pattern>`; `unshare`
 *  supersedes it — both are ordinary facts on the stream, so this IS the
 *  share/unshare trigger. `planStreamWork` deliberately never plans work for
 *  them (`indexableText` skips `_` keys); this companion scan is what turns
 *  them into a public-projection rebuild. */
export function publicShareChanges(event: StreamEvent): Set<string> {
  const scopes = new Set<string>();
  for (const r of event.Records ?? []) {
    const img = r.dynamodb?.NewImage ? (unmarshall(r.dynamodb.NewImage as DynamoDB.DocumentClient.AttributeMap) as FactItem) : null;
    const old = r.dynamodb?.OldImage ? (unmarshall(r.dynamodb.OldImage as DynamoDB.DocumentClient.AttributeMap) as FactItem) : null;
    const item = img ?? old;
    if (!item || typeof item.sk !== 'string' || !item.sk.startsWith('KEY#_public/')) continue;
    if (typeof item.scope === 'string') scopes.add(item.scope);
  }
  return scopes;
}

const pubScopesCount = (event: StreamEvent): number => publicShareChanges(event).size;

/** Time kept back from the Lambda deadline for the work that must finish. */
const RESERVE_MS = 12_000;

/** Deferred map upkeep wiring: env-built in Lambda, injectable in tests. */
interface MapDeps {
  queue: MapQueue;
  schedule: ScheduleRefresh;
  now: () => number;
}
let mapDepsOverride: MapDeps | null | undefined;
export function __setMapDeps(d: MapDeps | null | undefined): void {
  mapDepsOverride = d;
}
function mapDeps(selfArn: string | undefined): MapDeps | null {
  if (mapDepsOverride !== undefined) return mapDepsOverride;
  const table = process.env.MAP_QUEUE_TABLE;
  const role = process.env.MAP_REFRESH_ROLE_ARN;
  if (!table || !role || !selfArn) return null; // not configured → patch inline (the old path)
  return { queue: createDynamoMapQueue(table), schedule: createSchedulerRefresh(selfArn, role), now: Date.now };
}

interface LambdaContext {
  getRemainingTimeInMillis?: () => number;
  invokedFunctionArn?: string;
}

/** Most queue rows one refresh step applies before clearing them. */
const REFRESH_CHUNK = 200;

/** Time a refresh step needs before it may start: a step that starts must be
 *  able to finish, or its rows are applied again next time. */
const REFRESH_RESERVE_MS = 40_000;

/** The scheduled half of map upkeep: apply every queued change for the scope
 *  from windows that have ended — one patch per touched shard, then one public
 *  patch, or one public rebuild when a share changed.
 *
 *  Works oldest-first in steps of {@link REFRESH_CHUNK} rows and clears each
 *  step's rows once its writes landed, so a refresh that fails or runs low on
 *  time keeps what it finished. Before 2027-01-01 the queue was cleared only at
 *  the very end: once one refresh timed out the backlog never shrank, and every
 *  later refresh timed out too. Rows left over get a refresh of their own. */
export async function applyMapQueue(
  scope: string,
  store: StateStore,
  deps: MapDeps,
  timeLeft: () => number = () => Infinity,
): Promise<Record<string, unknown>> {
  const started = Date.now();
  const batches = await deps.queue.pending(scope, bucketOf(deps.now()));
  const stats = { batches: 0, puts: 0, removes: 0, publicRebuild: false, left: batches.length };
  for (let i = 0; i < batches.length && timeLeft() >= REFRESH_RESERVE_MS; i += REFRESH_CHUNK) {
    const step = batches.slice(i, i + REFRESH_CHUNK);
    const { puts, removes, publicRebuild } = mergeBatches(step);
    if (puts.length || removes.length) await patchProjection(store, scope, puts, removes);
    if (publicRebuild) await rebuildPublicProjection(store, scope);
    else if (puts.length || removes.length) await patchPublicProjection(store, scope, puts, removes);
    await deps.queue.remove(scope, step.map((b) => b.sk));
    stats.batches += step.length;
    stats.puts += puts.length;
    stats.removes += removes.length;
    stats.publicRebuild ||= publicRebuild;
    stats.left -= step.length;
  }
  if (stats.left) await deps.schedule(scope, bucketOf(deps.now()));
  return { msg: 'map refresh', scope, ...stats, ms: Date.now() - started };
}

export async function handler(event: StreamEvent | { mapRefresh: { scope: string } }, context?: LambdaContext): Promise<void> {
  if ('mapRefresh' in event) {
    const table = process.env.SUBSTRATE_TABLE;
    const deps = mapDeps(context?.invokedFunctionArn);
    if (!table || !deps || typeof event.mapRefresh?.scope !== 'string') return;
    const timeLeft = context?.getRemainingTimeInMillis ? () => context.getRemainingTimeInMillis!() : undefined;
    console.log(JSON.stringify(await applyMapQueue(event.mapRefresh.scope, createDynamoStateStore(table), deps, timeLeft)));
    return;
  }
  const vectors = vectorsFromEnv();
  if (!vectors) return; // backend not configured → no-op (safe)
  // Time budget (2026-12-15: batches of up to 100 changed facts timed out at
  // 60s, every retry re-ran the whole batch, and exhausted batches were
  // dropped unindexed). Embedding and the vector writes are the indexer's
  // job and always run; the edge pass and the projection patches are
  // best-effort and stop when the budget runs low (the next write to a key,
  // or the next batch `project()`, catches them up).
  const started = Date.now();
  const deadline = context?.getRemainingTimeInMillis ? started + context.getRemainingTimeInMillis() : Infinity;
  const timeLeft = () => deadline - Date.now();
  const stats = { records: event.Records?.length ?? 0, indexes: 0, puts: 0, removes: 0, embedMs: 0, edgeMs: 0, patchMs: 0, pubPatchMs: 0, rebuildMs: 0, queued: 0, pubScopes: pubScopesCount(event), edgesSkipped: 0, patchesSkipped: 0 };
  const deferred = mapDeps(context?.invokedFunctionArn);
  // Per scope: the map changes this batch queues for the scheduled refresh.
  const queued = new Map<string, { puts: Array<{ key: string; vector: number[] }>; removes: string[]; publicRebuild: boolean }>();
  const queueFor = (scope: string) => {
    let q = queued.get(scope);
    if (!q) queued.set(scope, (q = { puts: [], removes: [], publicRebuild: false }));
    return q;
  };

  // The embedder is the ONE dimension source — index name and written vectors
  // derive from the same value, so they cannot skew.
  const dim = vectors.embedder.dimension;
  const plans = planStreamWork(event, dim);
  const pubScopes = publicShareChanges(event);
  if (!plans.size && !pubScopes.size) return;
  // ADR-0031: inferred similarTo edges live in the substrate table; the indexer writes
  // them directly through the raw store (no trajectory/resolve side effects).
  // `stateStore` is the layout-work handle (projection patches + the ADR-0092
  // public projection) — needed whether or not similarTo inference is enabled;
  // `edgeStore` remains the sim-gated alias for the edge pass.
  const sim = similarConfig();
  const table = process.env.SUBSTRATE_TABLE;
  const stateStore: StateStore | null = table ? createDynamoStateStore(table) : null;
  const edgeStore: StateStore | null = sim.enabled ? stateStore : null;

  for (const [index, { scope, puts, removes }] of plans) {
    stats.indexes++;
    stats.puts += puts.length;
    stats.removes += removes.size;
    await vectors.store.ensureIndex(index, { dimension: dim });
    let putVecs: number[][] = [];
    if (puts.length) {
      const t0 = Date.now();
      putVecs = await vectors.embedder.embed(puts.map((p) => p.text));
      stats.embedMs += Date.now() - t0;
      const records: VectorRecord[] = puts.map((p, i) => ({ key: p.key, vector: putVecs[i], metadata: p.meta }));
      await vectors.store.put(index, records);
    }
    if (removes.size) await vectors.store.remove(index, [...removes]);

    // Reconcile inferred similarTo edges for this scope (best-effort: a failure must
    // not poison the stream batch — the vectors are already committed).
    if (edgeStore && (puts.length || removes.size)) {
      const t0 = Date.now();
      try {
        const now = new Date().toISOString();
        // PER-KEY edge reads (2026-08-01 cost review): the whole-scope
        // `listEdges` here read every edge row (~30k, ~10MB) per stream batch
        // — one of the amplifiers that turned the Jul 29 backfill into 900M
        // RRUs. Every consumer below only inspects edges TOUCHING the key
        // being reconciled (authoredPairs for key↔neighbour pairs, `mine`
        // outbound, inbound claims, drops), so two targeted queries — the
        // partition prefix outbound, gsi-in inbound — replace the partition
        // read at a few rows each.
        const edgesTouching = async (key: string) => {
          const [out, inn] = await Promise.all([edgeStore.edgesFrom(scope, key), edgeStore.edgesTo(scope, key)]);
          const seen = new Set<string>();
          return [...out, ...inn].filter((e) => {
            const id = `${e.from}|${e.rel}|${e.to}`;
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
          });
        };
        for (let i = 0; i < puts.length; i++) {
          if (timeLeft() < RESERVE_MS) {
            stats.edgesSkipped += puts.length - i;
            break;
          }
          const existing = await edgesTouching(puts[i].key);
          // One wider k-NN serves both directions: `selectNeighbors` still slices to
          // `sim.k` for the outbound set, while the tail gives `reconcileInbound` an
          // evidentiary floor to judge inbound claims against (see INBOUND_HORIZON).
          const matches = await vectors.store.query(index, putVecs[i], { topK: Math.max(sim.k + 1, INBOUND_HORIZON) });
          const neighbors = selectNeighbors(matches, puts[i].key, { k: sim.k, minScore: sim.minScore });
          await refreshSimilarEdges(edgeStore, scope, puts[i].key, neighbors, sim.strength, existing, now);
          // A fact only reaches `puts` when its embeddable text CHANGED — which is
          // exactly when every inbound `similarTo` claim about it became unverified.
          await reconcileInbound(edgeStore, scope, puts[i].key, matches, sim.strength, existing);
        }
        for (const key of removes) {
          if (timeLeft() < RESERVE_MS) {
            stats.edgesSkipped++;
            continue;
          }
          await dropSimilarEdges(edgeStore, scope, key, await edgesTouching(key));
        }
      } catch (err) {
        console.warn('vector-indexer similarTo edge pass failed (vectors indexed)', { scope, error: (err as Error).message });
      }
      stats.edgeMs += Date.now() - t0;
    }

    // Keep the semantic-layout fact (`_home/embed2d`) fresh incrementally (ADR-0047
    // stage 3): once a batch `workspace.project` has run and persisted its basis,
    // placing ONE MORE vector on that same map is a few dot products
    // (projectVector) — no full-index re-read, no PCA. Best-effort + CAS'd: a
    // concurrent stream batch racing the same fact just skips this patch (the
    // next write, or the next full `project()`, catches it up); a missing/basis-
    // less fact (project() never run yet) is silently skipped — there is no map
    // to place a point on until the first batch run creates one.
    if (deferred && (puts.length || removes.size)) {
      const q = queueFor(scope);
      q.puts.push(...puts.map((p, i) => ({ key: p.key, vector: putVecs[i] })));
      q.removes.push(...removes);
    } else if (stateStore && (puts.length || removes.size) && timeLeft() < RESERVE_MS) {
      stats.patchesSkipped++;
    } else if (stateStore && (puts.length || removes.size)) {
      const tp = Date.now();
      try {
        await patchProjection(stateStore, scope, puts.map((p, i) => ({ key: p.key, vector: putVecs[i] })), [...removes]);
      } catch (err) {
        console.warn('vector-indexer projection patch failed (vectors indexed)', { scope, error: (err as Error).message });
      }
      stats.patchMs += Date.now() - tp;
      const tq = Date.now();
      // ADR-0092 Inc 2: keep the audience-safe public projection fresh too — a
      // covered fact's coord patches in beside the main atlas; an uncovered one
      // never enters. Best-effort, same as the main patch.
      try {
        await patchPublicProjection(stateStore, scope, puts.map((p, i) => ({ key: p.key, vector: putVecs[i] })), [...removes]);
      } catch (err) {
        console.warn('vector-indexer public projection patch failed (vectors indexed)', { scope, error: (err as Error).message });
      }
      stats.pubPatchMs += Date.now() - tq;
    }
  }

  // ADR-0092 A3: a `_public/` share/unshare in this batch → wholesale rebuild of
  // that scope's public projection from the existing layout atlas + the CURRENT
  // patterns. Runs LAST so it reads this batch's own coord patches; complete-
  // state (no delta), so a lost race self-heals on the next rebuild. This is
  // also where an unshared key's name leaves `.pub` (the bounded staleness
  // window the ADR states honestly).
  if (deferred) {
    for (const scope of pubScopes) queueFor(scope).publicRebuild = true;
    const bucket = bucketOf(deferred.now());
    for (const [scope, q] of queued) {
      try {
        await deferred.queue.enqueue(scope, bucket, q);
        await deferred.schedule(scope, bucket);
        stats.queued += q.puts.length + q.removes.length + (q.publicRebuild ? 1 : 0);
      } catch (err) {
        console.warn('vector-indexer map queue failed (map catches up on the next project())', { scope, error: (err as Error).message });
      }
    }
  } else if (stateStore) {
    for (const scope of pubScopes) {
      if (timeLeft() < RESERVE_MS) {
        stats.patchesSkipped++;
        continue;
      }
      const tr = Date.now();
      try {
        await rebuildPublicProjection(stateStore, scope);
      } catch (err) {
        console.warn('vector-indexer public projection rebuild failed', { scope, error: (err as Error).message });
      }
      stats.rebuildMs += Date.now() - tr;
    }
  }
  const summary = { msg: 'vector-indexer batch', ...stats, ms: Date.now() - started };
  if (stats.edgesSkipped || stats.patchesSkipped) console.warn(JSON.stringify(summary));
  else console.log(JSON.stringify(summary));
}

/** Read a map item straight from the store. `state.get` would also record the
 *  read as attention: a write billed at the item's full size (~38 KB a shard,
 *  again on `gsi-type`) for a platform read that isn't attention at all. */
async function peekMap(store: StateStore, scope: string, key: string): Promise<{ value: unknown; version: string } | null> {
  const rec = await store.get(scope, key);
  return rec ? { value: rec.value, version: rec.version || contentHash(rec.value) } : null;
}

/** Read-patch-write `_home/embed2d`'s coords for the keys this batch touched,
 *  using its persisted PCA basis. CAS'd on the read version, and RETRIED on a
 *  lost race (re-read fresh, re-apply this batch's delta, up to
 *  {@link PATCH_ATTEMPTS}) — the original silent-no-op-on-conflict design
 *  converged for a trickle of writes but diverged under exactly the load that
 *  matters: the 2026-07-12 ADR-0081 bulk backfill (155 docs × 4 concurrent
 *  workers → hundreds of stream batches racing this one fact) lost nearly
 *  every patch, and ~800+ renderable facts silently accumulated with no
 *  coordinate — rendering as the fixed-radius fallback ring in the home
 *  graph (the "cylinder halo" incident). Optimistic-concurrency retry makes
 *  a storm converge: each loser re-reads the winner's fact and reapplies
 *  only its own delta on top. Exported (like {@link planStreamWork}) so the
 *  logic is unit-testable against a plain `StateStore`, without AWS. */
const PATCH_ATTEMPTS = 4;

export async function patchProjection(
  store: StateStore,
  scope: string,
  puts: Array<{ key: string; vector: number[] }>,
  removes: string[],
): Promise<void> {
  const state = createObservedState(store);
  const entry = await peekMap(store, scope, LAYOUT_KEY);
  if (!entry) return; // no map yet — the first `workspace.project` creates one
  const mv = entry.value as Partial<LayoutManifest> & Partial<ProjectionFact>;
  if (!mv?.basis || !mv?.norm) return; // pre-basis projection — needs a fresh `project()` first
  const basis = mv.basis, norm = mv.norm;

  // Sharded atlas (ADR-0082): group this batch's deltas by shard and patch
  // each shard independently — contention and payload both divide by the
  // shard count vs the old whole-monolith read-modify-write.
  if (typeof mv.shards === 'number' && mv.shards > 0) {
    const byShard = new Map<number, { puts: Array<{ key: string; xyz: [number, number, number] }>; removes: string[] }>();
    const bucket = (i: number) => {
      let b = byShard.get(i);
      if (!b) byShard.set(i, (b = { puts: [], removes: [] }));
      return b;
    };
    for (const { key, vector } of puts) bucket(layoutShardOf(key, mv.shards)).puts.push({ key, xyz: projectVector(vector, basis, norm) });
    for (const key of removes) bucket(layoutShardOf(key, mv.shards)).removes.push(key);
    for (const [i, delta] of byShard) await patchShard(store, state, scope, layoutShardKey(i), delta);
    return;
  }

  // Legacy monolith (pre-migration window): the original whole-fact CAS+retry.
  for (let attempt = 0; attempt < PATCH_ATTEMPTS; attempt++) {
    const cur = attempt === 0 ? entry : await peekMap(store, scope, LAYOUT_KEY);
    if (!cur) return;
    const fact = cur.value as ProjectionFact;
    if (!fact?.basis || !fact?.norm) return;
    let changed = false;
    const coords = { ...fact.coords };
    for (const { key, vector } of puts) {
      coords[key] = projectVector(vector, fact.basis, fact.norm);
      changed = true;
    }
    for (const key of removes) {
      if (key in coords) {
        delete coords[key];
        changed = true;
      }
    }
    if (!changed) return;
    try {
      await state.put({
        scope,
        key: LAYOUT_KEY,
        value: { ...fact, coords, count: Object.keys(coords).length },
        via: 'vector-indexer',
        type: 'graph-layout',
        ifVersion: cur.version,
      });
      return;
    } catch (err) {
      // Only a lost CAS race earns a retry; anything else propagates to the
      // caller's best-effort warn. The final lost race propagates too — a
      // dropped patch should be VISIBLE in the logs now, not silent.
      if (!(err instanceof StatePreconditionError) || attempt === PATCH_ATTEMPTS - 1) throw err;
      // Small jitter so N stream batches don't re-collide in lockstep.
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 160));
    }
  }
}

/** ADR-0092 Inc 2 (incremental lane): patch `_home/embed2d.pub` for the keys
 *  this batch touched. Coverage is tested against the PATTERNS STORED ON the
 *  `.pub` fact itself (A2) — no slice scan on the hot path; a pattern change
 *  refreshes them via {@link rebuildPublicProjection}. A missing `.pub`
 *  (project() never ran / nothing public yet) or a basis-less manifest is a
 *  silent skip, exactly like {@link patchProjection}. Exported for tests. */
export async function patchPublicProjection(
  store: StateStore,
  scope: string,
  puts: Array<{ key: string; vector: number[] }>,
  removes: string[],
): Promise<void> {
  const state = createObservedState(store);
  const manifest = await peekMap(store, scope, LAYOUT_KEY);
  const mv = manifest?.value as (Partial<LayoutManifest> & Partial<ProjectionFact>) | undefined;
  if (!mv?.basis || !mv?.norm) return; // no basis → nothing to project on
  const basis = mv.basis, norm = mv.norm;
  for (let attempt = 0; attempt < PATCH_ATTEMPTS; attempt++) {
    const cur = await peekMap(store, scope, PUB_LAYOUT_KEY);
    if (!cur) return; // project()/rebuild creates it; until then there is no public artifact
    const pub = cur.value as PublicLayout;
    const patterns = Array.isArray(pub?.patterns) ? pub.patterns : [];
    const coords = { ...(pub?.coords ?? {}) };
    let changed = false;
    for (const { key, vector } of puts) {
      if (!patterns.some((p) => publicPatternCovers(p, key))) continue; // the write-time boundary
      coords[key] = projectVector(vector, basis, norm);
      changed = true;
    }
    for (const key of removes) {
      if (key in coords) {
        delete coords[key];
        changed = true;
      }
    }
    if (!changed) return;
    try {
      await state.put({
        scope,
        key: PUB_LAYOUT_KEY,
        value: { ...pub, patterns, coords, count: Object.keys(coords).length },
        via: 'vector-indexer',
        type: 'graph-layout-public',
        ifVersion: cur.version,
      });
      return;
    } catch (err) {
      if (!(err instanceof StatePreconditionError) || attempt === PATCH_ATTEMPTS - 1) throw err;
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 160));
    }
  }
}

/** ADR-0092 A3 (rebuild lane): recompute `_home/embed2d.pub` wholesale — merge
 *  the existing layout atlas's coords (shards, or the legacy monolith), read
 *  the scope's CURRENT `_public/` patterns, filter, write. No re-projection
 *  (the coords already exist) and no CAS (complete state — last writer
 *  converges; a racing incremental patch is re-derived next batch). Called on
 *  any `_public/` share/unshare seen on the stream. Exported for tests. */
export async function rebuildPublicProjection(store: StateStore, scope: string): Promise<void> {
  const state = createObservedState(store);
  const manifest = await peekMap(store, scope, LAYOUT_KEY);
  const mv = manifest?.value as (Partial<LayoutManifest> & Partial<ProjectionFact>) | undefined;
  if (!mv) return; // no atlas yet → nothing to filter into a public view
  const coords: Record<string, [number, number, number]> = {};
  if (typeof mv.shards === 'number' && mv.shards > 0) {
    for (let i = 0; i < mv.shards; i++) {
      const shard = await peekMap(store, scope, layoutShardKey(i));
      const sc = (shard?.value as LayoutShard | undefined)?.coords;
      if (sc) Object.assign(coords, sc);
    }
  } else if (mv.coords) {
    Object.assign(coords, mv.coords);
  }
  // The current public patterns — the `_public/<pattern>` reflections
  // (`share {to:"public"}` writes them; `unshare` supersedes). Read via the
  // TYPE index (every reflection is written `type:"public-share"`), never a
  // whole-slice `store.list`: this Lambda is memory-sized for stream batches,
  // and materializing thousands of full fact values here (doc-block corpus,
  // layout shards) is exactly the kind of load that killed the first live
  // rebuild silently (2026-07-22 validation: probe embedded + atlas patched,
  // rebuild never wrote).
  const records = await store.listByType(scope, 'public-share');
  const patterns = records
    .filter((r) => r.key.startsWith('_public/') && !r.superseded)
    .map((r) => ((r.value as { pattern?: string } | null)?.pattern ?? r.key.slice('_public/'.length)));
  const value = publicLayout(coords, patterns, new Date().toISOString());
  await state.put({ scope, key: PUB_LAYOUT_KEY, value, via: 'vector-indexer', type: 'graph-layout-public' });
}

/** CAS+retry read-modify-write of ONE coord shard. A shard that doesn't
 *  exist yet (created between full project() runs) starts empty. */
async function patchShard(
  store: StateStore,
  state: ReturnType<typeof createObservedState>,
  scope: string,
  shardKey: string,
  delta: { puts: Array<{ key: string; xyz: [number, number, number] }>; removes: string[] },
): Promise<void> {
  for (let attempt = 0; attempt < PATCH_ATTEMPTS; attempt++) {
    const cur = await peekMap(store, scope, shardKey);
    const coords: Record<string, [number, number, number]> = { ...((cur?.value as LayoutShard | undefined)?.coords ?? {}) };
    let changed = false;
    for (const p of delta.puts) {
      coords[p.key] = p.xyz;
      changed = true;
    }
    for (const key of delta.removes) {
      if (key in coords) {
        delete coords[key];
        changed = true;
      }
    }
    if (!changed) return;
    try {
      await state.put({
        scope,
        key: shardKey,
        value: { coords },
        via: 'vector-indexer',
        type: 'graph-layout-shard',
        ...(cur ? { ifVersion: cur.version } : { ifAbsent: true }),
      });
      return;
    } catch (err) {
      if (!(err instanceof StatePreconditionError) || attempt === PATCH_ATTEMPTS - 1) throw err;
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 160));
    }
  }
}
