/**
 * Workspace EventBridge handlers (ADR-0044 Inc 5): tending, the machine tick,
 * the organ substrate-write path, the reaction reactor, cell-lifecycle and
 * cell-data projections. (The async reindex worker lives with search/vectors
 * in commands-search.ts.)
 */
import {
  ServiceContext,
  type Identity,
  type ObservedState,
  type StateStore,
  TYPE_BIAS_KEY,
  learnTypePriors,
  reconcileDegrees,
  suggestionCandidates,
  inferIngestionType,
  type IngestionConfig,
} from '../../platform/runtime';
import type { EventBridgeHandler, FactTimer } from '../../platform/runtime';
import { createServiceClient } from '../../platform/runtime/service-client';
import { createDeclarativeActions, ACTIONS_PREFIX, ActionInvokeError, type ActionDefinition } from './actions';
import { createRegisteredViews, VIEWS_PREFIX, type ViewDefinition } from './views';
import {
  createSubscriptions,
  SUBSCRIPTIONS_PREFIX,
  matches as subscriptionMatches,
  resolveParams,
  parseCellTarget,
  mintsRunToken,
  type SubscriptionDefinition,
} from './subscriptions';
import { GROUPS_NS, PUBLIC_NS } from './grants';
import { type DepsBuilder, typeRulesFor } from './shared';
import { TOOL_DESCRIPTORS } from './descriptors';

/** A tending pass distilled into a written report — the audit fact. */
export interface TendReport {
  at: string;
  scope: string;
  /** UNCAPPED totals — real counts, so consecutive audits show trend. */
  stale: number;
  unlinked: number;
  dangling: number;
  /** Old facts recognised as settled (earned standing / authored structure) and
   *  deliberately not flagged — age alone is not rot. */
  settled: number;
  /** Ratification candidates: inferred `similarTo` pairs no authored edge connects (ADR-0032). */
  suggestions: number;
  staleSample: Array<{ key: string; updatedAt: string; type: string | null }>;
  unlinkedSample: string[];
  danglingSample: Array<{ from: string; rel: string; to: string; reason: string }>;
  suggestionsSample: Array<{ from: string; to: string }>;
  /** The prior audit's `at`, when one existed — the delta's baseline. */
  previousAt?: string | null;
  /** Count movement since the prior audit. A zero delta over a non-zero backlog
   *  is CHRONIC debt — the signal an Assess node needs to stop calling a frozen
   *  backlog "healthy". */
  delta?: { stale: number; unlinked: number; dangling: number; suggestions: number } | null;
  /** What this pass re-learned about which TYPES the slice actually opens
   *  (ADR-0094 Inc 1): how many types now carry a non-neutral prior, and the
   *  five most demoted — the types occupying the corpus that nobody chooses. */
  typeBias?: { types: number; sample: Record<string, number> };
  /** Degree-counter reconcile (2026-08-02): how many facts' `degW` drifted
   *  from the edge items and were patched this pass. */
  degrees?: { patched: number; facts: number; edges: number };
}

/**
 * One tending pass (the legacy workspace's signature loop, on this substrate):
 * read `attention()` — the just-in-time cron — and write what it surfaced as
 * a `tending/latest` audit fact, so every observer (home, boards, agents)
 * sees the substrate's health as state.
 */
/**
 * Re-learn `_index/type-bias` from the slice's own deliberate-read record
 * (ADR-0094 Inc 1) and persist it. Best-effort: a failed learn must never fail
 * the tending pass, and an absent bias just means today's ranking is yesterday's.
 *
 * Written through the RAW store like the recall digest — no seq, no trajectory,
 * no touch. A derived index is not a fact the owner authored, and a bias that
 * counted as attention would be measuring itself.
 */
async function relearnTypeBias(
  scope: string,
  store: Pick<StateStore, 'list' | 'get' | 'put'>,
): Promise<{ types: number; sample: Record<string, number> } | null> {
  try {
    const records = await store.list(scope);
    const typePriors = learnTypePriors(records);
    if (!Object.keys(typePriors).length) return null;
    const now = new Date().toISOString();
    const prev = await store.get(scope, TYPE_BIAS_KEY);
    await store.put({
      scope,
      key: TYPE_BIAS_KEY,
      value: { typePriors, at: now, observedFacts: records.length },
      revision: (prev?.revision ?? 0) + 1,
      seq: prev?.seq ?? 0,
      firstSeq: prev?.firstSeq ?? 0,
      writer: 'platform/type-bias',
      via: 'tend:type-bias',
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      writers: ['platform/type-bias'],
      superseded: false,
      supersededBy: null,
      type: null,
      tags: [],
      timerExpiresAt: null,
      timerEffect: null,
    });
    // The most-demoted few, for the audit trail — what the slice stopped choosing.
    const sample = Object.fromEntries(
      Object.entries(typePriors)
        .sort((a, b) => a[1] - b[1])
        .slice(0, 5),
    );
    return { types: Object.keys(typePriors).length, sample };
  } catch {
    return null;
  }
}

export async function runTend(
  state: ObservedState,
  scope: string,
  ctx: ServiceContext,
  via: string,
  writer: { user?: string; scopes: string[] },
  store?: Pick<StateStore, 'listEdges' | 'get' | 'list' | 'put'>,
): Promise<TendReport> {
  const att = await state.attention(scope, { typeRules: await typeRulesFor(ctx) });
  // Reconcile the denormalized weighted-degree counters against the edge
  // items (2026-08-02 cost review) — the daily repair for the cache that let
  // ranked reads stop scanning every edge. Best-effort like the type-bias
  // learner; also the one-time backfill on its first run.
  let degrees: { patched: number; facts: number; edges: number } | null = null;
  if (store && 'setDegree' in store) {
    try {
      degrees = await reconcileDegrees(store as Pick<StateStore, 'list' | 'listEdges' | 'setDegree'>, scope);
    } catch (err) {
      ctx.logger.warn('degree reconcile failed', { scope, error: (err as Error).message });
    }
  }
  // Re-learn the per-type salience bias from what the slice actually opened
  // (ADR-0094 Inc 1). Tending is already the "look at the whole slice" pass, so
  // this is one extra fold over records it would otherwise scan for nothing.
  const learned = store ? await relearnTypeBias(scope, store) : null;
  // ADR-0032: surface ratification candidates as part of standing health — the
  // inferred `similarTo` pairs a person/grant might want to promote to a typed edge.
  const candidates = store ? suggestionCandidates(await store.listEdges(scope)) : [];
  // The prior audit is the trend baseline; read it store-side so the comparison
  // itself doesn't register as attention on the fact.
  const prevRec = store?.get ? await store.get(scope, 'tending/latest') : null;
  const prev = prevRec && !prevRec.superseded ? (prevRec.value as Partial<TendReport>) : null;
  const report: TendReport = {
    at: new Date().toISOString(),
    scope,
    stale: att.staleTotal,
    unlinked: att.unlinkedTotal,
    dangling: att.danglingTotal,
    settled: att.settled,
    suggestions: candidates.length,
    staleSample: att.stale.slice(0, 5),
    unlinkedSample: att.unlinked.slice(0, 5),
    danglingSample: att.dangling.slice(0, 3),
    suggestionsSample: candidates.slice(0, 5).map((c) => ({ from: c.from, to: c.to })),
    ...(learned ? { typeBias: learned } : {}),
    ...(degrees ? { degrees } : {}),
    previousAt: typeof prev?.at === 'string' ? prev.at : null,
    delta:
      prev && typeof prev.stale === 'number'
        ? {
            stale: att.staleTotal - prev.stale,
            unlinked: att.unlinkedTotal - (prev.unlinked ?? 0),
            dangling: att.danglingTotal - (prev.dangling ?? 0),
            suggestions: candidates.length - (prev.suggestions ?? 0),
          }
        : null,
  };
  const entry = await state.put(
    { scope, key: 'tending/latest', value: report, via: `tend:${via}`, type: 'audit', tags: ['tending'] },
    writer,
  );
  // A tending pass is a fact change like any other — the FactFanout stream
  // consumer announces it, so reactions (e.g. a tending machine's trigger) fire.
  await ctx.events.emit('workspace.tended', {
    scope,
    stale: report.stale,
    unlinked: report.unlinked,
    dangling: report.dangling,
  });
  ctx.logger.info('workspace tended', { scope, via, stale: report.stale, unlinked: report.unlinked, dangling: report.dangling });

  // ADR-0052 / ADR-0085 Inc 1: tier-1 verbs are capability facts too —
  // reconciled by the tend pass (the repair organ), so the fact floor covers
  // the whole tier-1 surface without a deploy-time seam. Best-effort, like
  // suggestions: a reconcile failure must not fail the audit.
  try {
    await reconcileTierOneCapabilities(ctx, state, scope);
  } catch (err) {
    ctx.logger.warn('tier-1 capability reconcile failed', { scope, error: (err as Error).message });
  }
  return report;
}

/**
 * ADR-0085 Inc 1: reconcile the TIER-1 capability facts — `_caps/workspace.*`,
 * `_caps/auth.*`, `_caps/cells.*` — closing the coverage gap the ADR measured
 * live (80 capability facts vs 121 catalog targets: dynamic-cell tools project
 * on deploy, but only workspace's tier-1 verbs had a writer; auth and cells
 * were never materialized, so the fact floor lied by two whole services).
 *
 * workspace's verbs come from its own static descriptors; auth/cells answer
 * `describeTools` over the same seam the gateway's catalog aggregates
 * (`workspace.allow(auth|cells)` already grants the calls). Diff-only writes:
 * an unchanged verb costs nothing (no revision churn, no re-embed). DEPRECATED
 * aliases are skipped AND retired if previously projected — an embeddable
 * capability fact steering goal-matching toward a superseded verb is worse
 * than none. Verbs a provider stops advertising retire the same way
 * (supersede, mirroring the dynamic-cell reconciler).
 */
async function reconcileTierOneCapabilities(ctx: ServiceContext, state: ObservedState, scope: string): Promise<void> {
  const capWriter: Identity = { user: 'platform/cells', scopes: [] };
  // First sentence, abbreviation-aware (membrane wave 1, F8): the naive
  // first-period regex cut summaries at "e.g." — `workspace.link`'s embedded
  // text became "…in your slice (e." — mangling both readability and the
  // embedding that intent-routed discovery ranks on. A terminator only ends
  // the sentence when it isn't a known abbreviation and is followed by a
  // space/end (so "v3.2", "tar.gz", "docs/x.md" don't terminate either).
  const firstSentence = (text: string): string => {
    const re = /[.!?]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const head = text.slice(0, m.index + 1);
      if (/\b(?:e\.g|i\.e|etc|vs|cf)\.$/i.test(head)) continue;
      const next = text[m.index + 1];
      if (next !== undefined && next !== ' ' && next !== '\n') continue;
      return head.trim();
    }
    return text.slice(0, 240).trim();
  };

  // Provider → advertised tools. A provider whose discovery fails contributes
  // nothing this pass — and is EXCLUDED from retirement (absence of evidence).
  const providers: Array<{ cell: string; tools: Array<{ name: string; description: string; kind: 'read' | 'act' }> }> = [
    { cell: 'workspace', tools: TOOL_DESCRIPTORS.map((d) => ({ name: d.name, description: d.description, kind: d.kind })) },
  ];
  for (const cell of ['auth', 'cells'] as const) {
    try {
      const res = await ctx
        .serviceClient(cell)
        .command<{ tools?: Array<{ name?: string; description?: string; kind?: string }> }>('describeTools', {});
      providers.push({
        cell,
        tools: (res?.tools ?? [])
          .filter((t): t is { name: string; description?: string; kind?: string } => typeof t.name === 'string' && !!t.name)
          .map((t) => ({ name: t.name, description: t.description ?? `${cell}.${t.name}`, kind: t.kind === 'read' ? 'read' : 'act' })),
      });
    } catch (err) {
      ctx.logger.warn('tier-1 capability discovery failed', { cell, error: (err as Error).message });
    }
  }

  for (const p of providers) {
    const prefix = `_caps/${p.cell}.`;
    const existing = await state.query(scope, { prefix, limit: 200 }, capWriter);
    const summaries = new Map(existing.entries.map((e) => [e.key, (e.value as { summary?: string } | null)?.summary]));
    const live = p.tools.filter((t) => !/^DEPRECATED\b/.test(t.description));
    const wanted = new Set(live.map((t) => `${prefix}${t.name}`));
    for (const t of live) {
      const key = `${prefix}${t.name}`;
      const summary = firstSentence(t.description);
      if (summaries.get(key) === summary) continue;
      await state.put(
        {
          scope,
          key,
          value: {
            target: `${p.cell}.${t.name}`,
            name: `${p.cell}.${t.name}`,
            kind: t.kind,
            summary,
            cell: p.cell,
            schemaRef: `$catalog resolve: ${p.cell}.${t.name}`,
          },
          via: 'tend:capabilities',
          type: 'capability',
          tags: ['capability'],
        },
        capWriter,
      );
    }
    for (const stale of existing.entries) {
      if (!wanted.has(stale.key)) await state.supersede(scope, stale.key, null, capWriter);
    }
  }
}

/**
 * ADR-0085 Inc 0: the usage→salience wire. The gateway announces every
 * successful dispatch as `capability.invoked`; apply it as ONE actor-classed
 * counter bump on the target's `_caps/<target>` fact (ADR-0050 — a read-kind
 * verb feeds attention, an act-kind verb velocity, both standing: the same
 * signal semantics facts earn from get/put). An absent fact no-ops inside
 * recordTouch's conditional update, so un-projected targets cost nothing.
 *
 * This is the increment that makes ADR-0085's thesis literally true: before
 * it, every capability fact sat inert at standing:0 — "capabilities rise
 * through salience" with nothing to rise on. After it, the verbs you actually
 * drive accrue standing and float into recall's focus band; the long tail
 * elides. Salience becomes a usage-frequency prior over your own toolset.
 */
export function createCapabilityTouchHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx, meta) => {
    if (meta.source !== 'gateway') {
      ctx.logger.warn('capability.invoked from unexpected source refused', { source: meta.source });
      return;
    }
    const scope = typeof detail.scope === 'string' ? detail.scope : '';
    const target = typeof detail.target === 'string' ? detail.target : '';
    if (!scope || !target) return;
    const { state } = build(ctx);
    // Re-derive the embodiment class from the gateway's stamp; anything
    // unrecognised falls back to name-classification inside actorOf.
    const actor = detail.actor === 'human' || detail.actor === 'agent' || detail.actor === 'platform' ? detail.actor : undefined;
    const participant = typeof detail.participant === 'string' && detail.participant ? detail.participant : undefined;
    const identity: Identity = { user: scope, scopes: [], ...(actor ? { actor } : {}), ...(participant ? { participant } : {}) };
    await state.touch(scope, `_caps/${target}`, identity, detail.kind === 'act' ? 'write' : 'read');

    // ADR-0086 Inc 2: PRESENCE. A participant-keyed dispatch refreshes the
    // participant's `_presence/<key>` fact — a 15-minute delete-at-expiry
    // lease, so absence needs no reaper (a lapsed lease IS the signal). The
    // ambient frame (whoami) reads these to answer "who is here, holding
    // what". Throttled: an update within 5 minutes carrying the same target
    // is skipped — a presence write per dispatch would be write noise.
    // Best-effort, like the touch: presence must never fail the event.
    if (participant) {
      try {
        const pKey = `_presence/${participant}`;
        const prev = await state.get(scope, pKey); // identity-less read: a platform peek, weightless (ADR-0050)
        const prevVal = prev?.value as { lastTarget?: string } | null;
        const fresh = !!prev && Date.parse(prev._meta.updatedAt) > Date.now() - 5 * 60_000 && prevVal?.lastTarget === target;
        if (!fresh) {
          await state.put(
            {
              scope,
              key: pKey,
              value: { participant, actor: actor ?? 'agent', lastTarget: target, kind: detail.kind === 'act' ? 'act' : 'read' },
              via: 'presence:capability-invoked',
              type: 'presence',
              tags: ['presence'],
              timer: { ms: 15 * 60_000, effect: 'delete' },
            },
            identity,
          );
        }
      } catch (err) {
        ctx.logger.warn('presence refresh failed', { scope, participant, error: (err as Error).message });
      }
    }
  };
}

/** The scheduled tend: an EventBridge cron delivers `workspace.tend.requested`. */
export function createTendHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx) => {
    const scopes = Array.isArray(detail.scopes) ? (detail.scopes as string[]) : [];
    if (!scopes.length) {
      ctx.logger.warn('tend requested without scopes');
      return;
    }
    const { state, store } = build(ctx);
    for (const scope of scopes) {
      await runTend(state, scope, ctx, 'schedule', { user: 'platform/tend', scopes: [] }, store);
    }
  };
}

/**
 * The scheduled machine tick: an EventBridge cron delivers `machine.tick.requested`.
 * It resumes WAITING machine runs whose `wait`-rail deadline has passed — the
 * autonomous half of the `wait` primitive (the driven half is calling `step`). A
 * due run is bumped back to `running`, which re-fires the machine's `step`
 * subscription; the stepper then re-reads the elapsed `waitUntil`, clears it, and
 * advances past the wait. Coarse (cron-granular) by design; a per-run delayed
 * trigger (EventBridge Scheduler) is the precision upgrade.
 */
/**
 * A run that has sat in a live status with no revision for this long is not in
 * flight — it is leaked. Reactive runs park like this when a model delivery
 * hard-fails outside the onError hook (the 2026-07 billing outage left runs
 * "running" for days); driven runs leak when the driver forgets to close
 * (ADR-0065's production finding). 12h is far beyond any legitimate step (model
 * steps take minutes; driven routines run daily) while comfortably inside the
 * next day's observation pass, so a leaked run can never miscount as live
 * backlog for more than one cycle. `waiting` runs are exempt — they carry their
 * own deadline (waitUntil), which the resume sweep above owns.
 */
const STALE_RUN_MS = 12 * 3600 * 1000;

export function createMachineTickHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx) => {
    const scopes = Array.isArray(detail.scopes) ? (detail.scopes as string[]) : [];
    if (!scopes.length) {
      ctx.logger.warn('machine tick requested without scopes');
      return;
    }
    const { state } = build(ctx);
    const nowMs = Date.now();
    const identity: Identity = { user: 'platform/machine-tick', scopes: [] };
    for (const scope of scopes) {
      const { entries } = await state.query(scope, { type: 'machine-run', limit: 500 });
      for (const e of entries) {
        const v = (e.value ?? {}) as { status?: string; waitUntil?: string };
        if (e._meta.superseded) continue;
        if (v.status === 'waiting' && typeof v.waitUntil === 'string') {
          const due = Date.parse(v.waitUntil);
          if (!Number.isFinite(due) || due > nowMs) continue; // deadline not reached yet
          // The FactFanout stream consumer announces this write (with the run's
          // REAL revision — a long run past a subscription's maxDepth no longer
          // sneaks past the loop bound on a `revision: 0` hand emit).
          await state.put({ scope, key: e.key, value: { ...v, status: 'running' }, via: 'machine.tick', type: 'machine-run', tags: e._meta.tags }, identity);
          ctx.logger.info('machine tick resumed waiting run', { scope, key: e.key, waitUntil: v.waitUntil });
          continue;
        }
        // The reaper: fail-fast for leaked runs (honest bookkeeping — the same
        // close the tending driver performed by hand on the stuck 2026-07 runs).
        // The write preserves the run's fields (mode/text/trace survive) and
        // emits fact.written, so a reactive run with a catch rail still gets its
        // recovery routing; without one the run reads `failed`, not `running`.
        if (v.status === 'running' || v.status === 'sectioning' || v.status === 'voting') {
          const updated = Date.parse(e._meta.updatedAt ?? '');
          if (!Number.isFinite(updated) || nowMs - updated < STALE_RUN_MS) continue;
          await state.put(
            { scope, key: e.key, value: { ...v, status: 'failed', reason: `stale: no progress since ${e._meta.updatedAt}`, via: 'tick!!stale' }, via: 'machine.tick', type: 'machine-run', tags: e._meta.tags },
            identity,
          );
          ctx.logger.info('machine tick reaped stale run', { scope, key: e.key, status: v.status, updatedAt: e._meta.updatedAt });
        }
      }
    }
  };
}

/**
 * The organ-to-reef write path: a dynamic cell emits a
 * `substrate.write.requested` event, and the workspace applies it as a fact
 * in the cell **owner's** slice with the cell as the attested writer.
 *
 * Trust model: the event's `source` is IAM-attested — each cell's role policy
 * pins `events:PutEvents` to `events:source = cell-<cellId>`, so a cell
 * cannot speak as anyone but itself. The owner is resolved through the cells
 * registry (never trusted from the event body), and the write flows through
 * the same observed-state primitive as every other write (provenance,
 * revision, trajectory). Organs may not write the declared vocabulary.
 */
export function createSubstrateWriteHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx, meta) => {
    if (!meta.source.startsWith('cell-')) {
      ctx.logger.warn('substrate write from non-cell source refused', { source: meta.source });
      return;
    }
    const cellId = meta.source.slice('cell-'.length);
    const key = detail.key;
    if (typeof key !== 'string' || !key) {
      ctx.logger.warn('substrate write without a key refused', { source: meta.source });
      return;
    }
    if (key.startsWith(GROUPS_NS) || key.startsWith(PUBLIC_NS)) {
      // Sharing/visibility authority (who-can-see) is the caller's, never an
      // organ's — these stay refused on the organ path.
      ctx.logger.warn('substrate write to sharing namespace refused', { source: meta.source, key });
      return;
    }
    const resolved = (await ctx.serviceClient('cells').command('resolveCell', { cellId })) as {
      owner?: string;
      name?: string;
    } | null;
    if (!resolved?.owner) {
      ctx.logger.warn('substrate write from unknown cell refused', { cellId });
      return;
    }
    const scope = resolved.owner;
    const writerAddress = `@${resolved.owner}/${resolved.name ?? cellId}`;
    const identity: Identity = { user: writerAddress, scopes: [] };
    const { state } = build(ctx);

    // The supersede verb on the organ path: a cell-attested agent retires an
    // ORGANIC fact in the owner's slice (history is kept — reversible, not a
    // delete). Vocabulary (`_`-prefixed) stays managed via the registries, so
    // organ supersede is refused there, the mirror of the put-path rule.
    if (detail.op === 'supersede') {
      // The no-code vocabulary a cell SEEDS via the put path (actions/views/
      // subscriptions) it may also RETIRE here, through the same registries — so a
      // re-definition can clean up the rails/branches it dropped, the symmetric
      // counterpart to seeding. Other `_`-prefixed vocabulary (_types, _renderers,
      // sharing) stays managed elsewhere, so organ supersede there is still refused.
      try {
        if (key.startsWith(ACTIONS_PREFIX)) {
          await createDeclarativeActions(state).remove(scope, key.slice(ACTIONS_PREFIX.length), identity);
        } else if (key.startsWith(SUBSCRIPTIONS_PREFIX)) {
          await createSubscriptions(state).remove(scope, key.slice(SUBSCRIPTIONS_PREFIX.length), identity);
        } else if (key.startsWith(VIEWS_PREFIX)) {
          await createRegisteredViews(state).remove(scope, key.slice(VIEWS_PREFIX.length), identity);
        } else if (key.startsWith('_')) {
          ctx.logger.warn('organ supersede of vocabulary refused', { cell: writerAddress, key });
          return;
        } else {
          await state.supersede(scope, key, null, identity, {});
        }
      } catch (err) {
        ctx.logger.warn('organ supersede refused', { cell: writerAddress, key, error: (err as Error).message });
        return;
      }
      ctx.logger.info('substrate supersede applied for organ', { cell: writerAddress, scope, key });
      return;
    }

    // A cell may seed its own **cell-required** vocabulary — declared actions
    // and views, the same category as the `_renderers/*` it already seeds and
    // exactly the "two kinds of seeding" discipline (cell-required vs. organic).
    // These route through the same validated registries as caller registration
    // (still type-checked and contested-detected), attributed to the cell and
    // tagged `cell-required` so they read as program — versioned with the cell,
    // refreshed on redeploy — not organic, caller-authored vocabulary.
    try {
      if (key.startsWith(ACTIONS_PREFIX)) {
        const def = { ...(detail.value as ActionDefinition), id: key.slice(ACTIONS_PREFIX.length) };
        const tags = [...new Set(['cell-required', ...(Array.isArray(detail.tags) ? (detail.tags as string[]) : [])])];
        const result = await createDeclarativeActions(state).register(scope, def, identity, { via: writerAddress, tags });
        if (result.contested.length) {
          ctx.logger.warn('organ action contests existing targets', { cell: writerAddress, action: def.id, contested: result.contested });
        }
      } else if (key.startsWith(VIEWS_PREFIX)) {
        const def = { ...(detail.value as ViewDefinition), id: key.slice(VIEWS_PREFIX.length) };
        const tags = [...new Set(['cell-required', ...(Array.isArray(detail.tags) ? (detail.tags as string[]) : [])])];
        await createRegisteredViews(state).register(scope, def, identity, { via: writerAddress, tags });
      } else if (key.startsWith(SUBSCRIPTIONS_PREFIX)) {
        const def = { ...(detail.value as SubscriptionDefinition), id: key.slice(SUBSCRIPTIONS_PREFIX.length) };
        const tags = [...new Set(['cell-required', ...(Array.isArray(detail.tags) ? (detail.tags as string[]) : [])])];
        await createSubscriptions(state).register(scope, def, identity, { via: writerAddress, tags });
      } else {
        await state.put(
          {
            scope,
            key,
            value: detail.value,
            via: typeof detail.via === 'string' ? detail.via : writerAddress,
            type: typeof detail.type === 'string' ? detail.type : undefined,
            tags: Array.isArray(detail.tags) ? (detail.tags as string[]) : undefined,
            // A cell may declare its OWN coordination facts ephemeral. The
            // delete-effect timer is how everything else on the substrate says
            // "this is exhaust, not content" — it keeps the fact out of the
            // vector index, drops any vector already under the key, prunes its
            // inferred kinship, and excludes it from suggestions/contested. That
            // whole chain was unreachable from a cell, because this path silently
            // dropped `timer` while honouring `type`/`tags`/`via` (measured: 97
            // live `decompose-run/*` continuation batons, each carrying a WHOLE
            // document in `value.content`, embedded and edged like knowledge —
            // one read centrality 0.63, out-scoring most real facts). Organs must
            // be able to say a baton is a baton. Malformed timers are rejected by
            // `resolveTimer` inside `put` and land in the catch below, like any
            // other refused organ write.
            timer: (detail.timer as FactTimer | undefined) ?? undefined,
          },
          identity,
        );
      }
    } catch (err) {
      // Validation/contested failures must not crash the event consumer.
      ctx.logger.warn('organ substrate write refused', { cell: writerAddress, key, error: (err as Error).message });
      return;
    }

    const entry = await state.get(scope, key);
    const revision = entry?._meta.revision ?? 1;
    ctx.logger.info('substrate write applied for organ', { cell: writerAddress, scope, key, revision });
  };
}

/**
 * The reaction reactor: the generic tier-1 half of "machines react to the
 * substrate". Every fact change is announced as `workspace.fact.written` by the
 * FactFanout DynamoDB-stream consumer (the one physical origin — no write path
 * can forget it); this handler loads the changed fact, finds the slice's
 * matching `_subscriptions/*`, and invokes each one's declared action with
 * params templated from the event.
 *
 * Reactions invoke *declared actions*, so the action's own `if` guard decides
 * whether it actually fires (an auto-rail action whose `from` ≠ the run's node
 * fails the precondition — an expected no-op). A write that does fire reappears
 * on the stream, so the next rail reacts in turn — a bounded fixpoint (capped
 * by the triggering fact's revision vs. the subscription's maxDepth, and the
 * revision rides the stream image, so no event-carried depth is needed).
 *
 * A subscription either `invoke`s a declared action (in-process, the bounded
 * default) or `deliver`s to a cell tool — called AS the slice owner — for
 * reactions that need a cell's capabilities (e.g. a model deciding an agent
 * rail, then writing the decision back, which re-triggers the deterministic
 * rails). Nothing here knows about machines: the same primitive lets any cell
 * react to captures, claims, tending reports, etc.
 */
export type CellDelivery = (
  target: { owner: string; name: string; tool: string },
  args: Record<string, unknown>,
  asUser: string,
  ctx: ServiceContext,
) => Promise<void>;

/** Default delivery: call cells.callCellTool as the slice owner (a trusted peer). */
const deliverViaCells: CellDelivery = async (target, args, asUser, ctx) => {
  const cells = createServiceClient({ registry: ctx.config.registry, user: asUser })('cells');
  await cells.command('callCellTool', { owner: target.owner, name: target.name, tool: target.tool, args });
};

export function createFactReactionHandler(build: DepsBuilder, deliver: CellDelivery = deliverViaCells): EventBridgeHandler {
  return async (detail, ctx) => {
    const scope = typeof detail.scope === 'string' ? detail.scope : '';
    const key = typeof detail.key === 'string' ? detail.key : '';
    const revision = typeof detail.revision === 'number' ? detail.revision : 0;
    // Never react to vocabulary/system writes (subscriptions, actions, tending…).
    if (!scope || !key || key.startsWith('_')) return;

    const { state } = build(ctx);
    const subs = await createSubscriptions(state).list(scope);
    if (!subs.length) return;

    const entry = await state.get(scope, key);
    if (!entry || entry._meta.superseded) return;
    const fact = { key, value: entry.value, type: entry._meta.type ?? undefined, meta: entry._meta };

    const hits = subs.filter((s) => subscriptionMatches(s, fact));
    if (!hits.length) return;

    const actions = createDeclarativeActions(state);
    const identity: Identity = { user: 'platform/reaction', scopes: [] };

    // Dead-letter a swallowed reaction failure as an OBSERVABLE fact, so a silently
    // broken reaction (e.g. an invoke that throws before writing) surfaces in the
    // substrate — not just a buried CloudWatch `warn`. Keyed `_reaction-errors/<id>`:
    // the `_` prefix means the reactor skips it (line above), and we write via
    // state.put without emitting `workspace.fact.written`, so there is no loop.
    // Best-effort: the error path must never throw. Latest-error-per-subscription
    // (overwrite) keeps it bounded.
    const recordReactionError = async (subId: string, kind: 'invoke' | 'deliver', target: string, err: unknown): Promise<void> => {
      try {
        await state.put(
          {
            scope,
            key: `_reaction-errors/${subId}`,
            value: { subscription: subId, kind, target, key, error: (err as Error)?.message ?? String(err), at: new Date().toISOString() },
            via: 'platform/reaction',
            type: 'reaction-error',
            tags: ['reaction-error'],
          },
          identity,
        );
      } catch {
        /* best-effort — a dead-letter write must never break the reactor */
      }
    };
    for (const sub of hits) {
      if (revision > (sub.maxDepth ?? 50)) {
        ctx.logger.warn('reaction skipped: depth cap', { scope, key, revision, subscription: sub.id });
        continue;
      }
      const params = resolveParams(sub, key, scope, entry.value);

      if (sub.deliver) {
        // Cross-cell reaction: hand the event to a cell tool as the slice owner.
        const target = parseCellTarget(sub.deliver);
        if (!target) {
          ctx.logger.warn('reaction skipped: bad deliver address', { scope, subscription: sub.id, deliver: sub.deliver });
          continue;
        }
        // Grants-to-principals (machine.md §9 Increment 3): when delivering to a
        // models agent that carries `grants` (a machine rail's tool scope), mint a
        // per-run token FOR the owner scoped to those grants and hand it to the
        // agent, so it can call REAL tools (workspace.link, @owner/cell.tool) — not
        // just the bespoke substrate_* wrappers. The agent still bounds writes to
        // the rail's key-patterns cell-side.
        let deliverParams = params;
        const grants = (params as Record<string, unknown>).grants as { read?: unknown; write?: unknown } | undefined;
        // Mint a per-run token for a models AGENT (work/decide), a run CODE step
        // (ADR-0026 work-code rail), or a type-manager REACTION (ADR-0081 —
        // e.g. @c15r/lit's decomposeMarkdown, delivered a scoped principal so
        // it can write doc/doc-block facts + edges back through the gateway
        // instead of needing direct substrate write IAM). The token rides in
        // as `token`.
        // system1: the ADR-0098 always-on perception organ, owner-approved 2026-09-25.
        // Only the owner's own cells: see mintsRunToken.
        if (grants && mintsRunToken(target, scope)) {
          const scopes: string[] = [];
          if (grants.read) scopes.push('workspace:read');
          if (grants.write) scopes.push('workspace:write');
          if (scopes.length) {
            try {
              // ADR-0024: name the spawned agent as the delegation actor, so the
              // facts it writes stamp `agent:<cell>.<tool>` as writer (leaf act)
              // instead of re-flattening to the owner.
              const minted = await ctx
                .serviceClient('auth')
                .command<{ token?: string }>('mintTokenFor', {
                  owner: scope,
                  scope: scopes.join(' '),
                  expiresInSec: 900,
                  actor: `agent:${target.name}.${target.tool}`,
                });
              if (minted?.token) deliverParams = { ...params, token: minted.token };
            } catch (err) {
              ctx.logger.warn('per-run agent token mint failed; agent runs substrate-only', { scope, subscription: sub.id, error: (err as Error).message });
            }
          }
        }
        try {
          await deliver(target, deliverParams, scope, ctx);
          ctx.logger.info('reaction delivered', { scope, key, subscription: sub.id, deliver: sub.deliver });
        } catch (err) {
          ctx.logger.warn('reaction deliver failed', { scope, subscription: sub.id, deliver: sub.deliver, error: (err as Error).message });
          await recordReactionError(sub.id, 'deliver', sub.deliver, err);
        }
        continue;
      }

      try {
        const result = await actions.invoke(scope, sub.invoke as string, params, identity);
        // The reaction's writes reappear on the DynamoDB stream, so the
        // FactFanout consumer announces them and the next rail reacts — the
        // chain no longer needs (and must not have) a hand re-emit, which
        // would double-fire every downstream subscription.
        ctx.logger.info('reaction fired', { scope, key, subscription: sub.id, invoke: sub.invoke, writes: result.writes.length });
      } catch (err) {
        // A failed `if`/`enabled` guard is the expected no-op (the rail whose
        // `from` ≠ the current node). Anything else is a real fault.
        if (err instanceof ActionInvokeError && (err.code === 'precondition_failed' || err.code === 'action_disabled')) continue;
        ctx.logger.warn('reaction invoke failed', { scope, subscription: sub.id, invoke: sub.invoke, error: (err as Error).message });
        await recordReactionError(sub.id, 'invoke', sub.invoke as string, err);
      }
    }
  };
}

/** The substrate pointer a cell lifecycle projects to: `cells/<cellId>`. */
interface CellPointer {
  cellId: string;
  name: string;
  address: string;
  public?: boolean;
  description?: string | null;
  status: string;
  version?: string;
  files?: string[];
  clientEntry?: string | null;
  staticFiles?: string[];
  /** Source edited since the last deploy. */
  dirty?: boolean;
  /** ADR-0099: the source tree live now (tree:<hash>). */
  treeVersion?: string;
  /** ADR-0099: key of the latest `cell-deploy` fact — the head of the deploy chain. */
  lastDeploy?: string;
  deployedAt?: string;
}

/** The value of a `cells/<id>/deploy/<version>` fact (ADR-0099): one landed deploy, append-only. */
export interface CellDeployFact {
  cellId: string;
  cell: string;
  name: string;
  version: string;
  deployedAt: string;
  treeVersion?: string;
  previousTreeVersion?: string;
  /** The deploy fact this one replaced as live — also a `supersedes` edge. */
  previous?: string;
  by?: string;
  actor?: string;
  participant?: string;
  description?: string;
  source?: string;
  changes?: {
    added: string[];
    modified: string[];
    removed: string[];
    counts: { added: number; modified: number; removed: number };
    truncated?: boolean;
  };
  /** Mechanical one-liner (always present): the description, else the change counts. */
  summary: string;
}

/** Key of a cell's deploy fact. Version is the deploy's `Date.now()` string, so keys sort by time. */
export const cellDeployKey = (cellId: string, version: string): string => `cells/${cellId}/deploy/${version}`;

/** Pure: build a deploy fact from a `cell.deployed` detail + the prior pointer (ADR-0099). */
export function cellDeployFactOf(detail: Record<string, unknown>, base: { cellId: string; name: string; address: string }, prior?: CellPointer): CellDeployFact | null {
  const version = typeof detail.version === 'string' ? detail.version : '';
  if (!version) return null;
  const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
  const note = (detail.note && typeof detail.note === 'object' ? detail.note : {}) as Record<string, unknown>;
  const changes = detail.changes && typeof detail.changes === 'object' ? (detail.changes as CellDeployFact['changes']) : undefined;
  const description = str(note.description);
  const c = changes?.counts;
  const counted = c ? [c.added && `+${c.added}`, c.modified && `~${c.modified}`, c.removed && `-${c.removed}`].filter(Boolean).join(' ') : '';
  const summary = description
    ? description.split('\n')[0].slice(0, 200)
    : c
      ? counted
        ? `${base.name}: ${counted} file${c.added + c.modified + c.removed === 1 ? '' : 's'}${changes?.modified.length ? ` (${[...(changes.added ?? []), ...changes.modified].slice(0, 3).join(', ')})` : ''}`
        : `${base.name}: redeploy, no source change`
      : `${base.name}: deploy ${version}`;
  const previous = prior?.lastDeploy && prior.lastDeploy !== cellDeployKey(base.cellId, version) ? prior.lastDeploy : undefined;
  const fact: CellDeployFact = {
    cellId: base.cellId,
    cell: base.address,
    name: base.name,
    version,
    deployedAt: str(detail.deployedAt) ?? new Date().toISOString(),
    summary,
  };
  const opt: Partial<CellDeployFact> = {
    treeVersion: str(detail.treeVersion),
    previousTreeVersion: str(detail.previousTreeVersion) ?? prior?.treeVersion,
    previous,
    by: str(note.by),
    actor: str(note.actor),
    participant: str(note.participant),
    description,
    source: str(note.source),
    changes,
  };
  for (const [k, v] of Object.entries(opt)) if (v !== undefined) (fact as unknown as Record<string, unknown>)[k] = v;
  return fact;
}

/**
 * Platform reflected in the substrate: the cells service announces lifecycle
 * events (create / files changed / deployed / delete), and the workspace
 * projects each cell into a `cells/<cellId>` pointer fact (type `cell`) in the
 * owner's slice — so cells are queryable, linkable, and placeable on boards
 * like any other fact.
 *
 * Trust model: the rule pins `source` to the cells service (platform code),
 * which resolved `owner` from its registry — unlike `substrate.write.requested`
 * the detail is first-party, so it is taken as-is.
 */
export function createCellLifecycleHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx, meta) => {
    if (meta.source !== 'cells') {
      ctx.logger.warn('cell lifecycle event from unexpected source refused', { source: meta.source });
      return;
    }
    const cellId = typeof detail.cellId === 'string' ? detail.cellId : '';
    const owner = typeof detail.owner === 'string' ? detail.owner : '';
    if (!cellId || !owner) {
      ctx.logger.warn('cell lifecycle event missing cellId/owner refused', { detailType: meta.detailType });
      return;
    }
    const { state } = build(ctx);
    const key = `cells/${cellId}`;
    const writer: Identity = { user: 'platform/cells', scopes: [] };
    const prior = (await state.get(owner, key))?.value as CellPointer | undefined;
    const name = typeof detail.name === 'string' ? detail.name : prior?.name ?? cellId;
    const base: CellPointer = {
      ...(prior && typeof prior === 'object' ? prior : undefined),
      cellId,
      name,
      address: typeof detail.address === 'string' ? detail.address : prior?.address ?? `@${owner}/${name}`,
      status: prior?.status ?? 'ACTIVE',
    };
    if (typeof detail.public === 'boolean') base.public = detail.public;

    let value: CellPointer;
    switch (meta.detailType) {
      case 'cell.create.requested':
        value = { ...base, status: 'CREATING', description: (detail.description as string | null | undefined) ?? null };
        break;
      case 'cell.deployed': {
        const version = typeof detail.version === 'string' ? detail.version : undefined;
        value = {
          ...base,
          status: 'ACTIVE',
          version,
          files: Array.isArray(detail.files) ? (detail.files as string[]) : base.files,
          clientEntry: (detail.clientEntry as string | null | undefined) ?? null,
          staticFiles: Array.isArray(detail.staticFiles) ? (detail.staticFiles as string[]) : [],
          dirty: false,
          ...(typeof detail.treeVersion === 'string' ? { treeVersion: detail.treeVersion } : {}),
          ...(version ? { lastDeploy: cellDeployKey(cellId, version) } : {}),
          ...(typeof detail.deployedAt === 'string' ? { deployedAt: detail.deployedAt } : {}),
        };
        break;
      }
      case 'cell.files.changed': {
        const paths = Array.isArray(detail.paths) ? (detail.paths as string[]) : [];
        const files = new Set(base.files ?? []);
        for (const p of paths) {
          if (detail.op === 'delete') files.delete(p);
          else files.add(p);
        }
        const sorted = Array.from(files).sort();
        // ADR-0099: an edit that neither changes the file set nor flips `dirty`
        // is not news — skip the write. Iteration used to rewrite the pointer on
        // every save (drive: ~45k revisions carrying no history); the deploy
        // facts are where iteration is recorded now.
        const priorFiles = [...(prior?.files ?? [])].sort();
        if (prior?.dirty === true && sorted.length === priorFiles.length && sorted.every((f, i) => f === priorFiles[i])) return;
        value = { ...base, files: sorted, dirty: true };
        break;
      }
      case 'cell.delete.requested':
        value = { ...base, status: 'DELETED' };
        break;
      default:
        ctx.logger.warn('unhandled cell lifecycle event', { detailType: meta.detailType });
        return;
    }

    const entry = await state.put(
      { scope: owner, key, value, via: `cells:${meta.detailType}`, type: 'cell', tags: ['cell'] },
      writer,
    );
    ctx.logger.info('cell lifecycle projected', { scope: owner, key, status: value.status, revision: entry._meta.revision });

    // ADR-0027 Inc 3: on deploy, project a `file`-typed SOURCE MANIFEST so a cell's
    // src/ tree is a queryable fact (`query type=file prefix="cells/"`) and linkable
    // — "any file is a fact". A listing, not per-file (those stay in S3, read on
    // demand via cells.readFile). undefined fields are stripped at the write (fix #1).
    if (meta.detailType === 'cell.deployed') {
      const manifestKey = `cells/${cellId}/source-manifest`;
      const manifest = {
        path: `cells/${cellId}/src/`,
        contentType: 'application/vnd.parc.cell-source-manifest+json',
        cell: base.address,
        files: Array.isArray(detail.files) ? (detail.files as string[]) : value.files ?? [],
        version: typeof detail.version === 'string' ? detail.version : undefined,
        clientEntry: (detail.clientEntry as string | null | undefined) ?? null,
        source: 'cells:deployed',
      };
      await state.put(
        { scope: owner, key: manifestKey, value: manifest, via: 'cells:deployed', type: 'file', tags: ['file', 'cell-source'] },
        writer,
      );

      // ADR-0099: the deploy itself as a durable, append-only fact — who, why,
      // where from, what changed — linked into the cell's deploy chain. The
      // pointer above is current state; these are its history.
      const deployFact = cellDeployFactOf(detail, base, prior);
      if (deployFact) {
        const deployKey = cellDeployKey(cellId, deployFact.version);
        try {
          await state.put(
            {
              scope: owner,
              key: deployKey,
              value: deployFact,
              via: 'cells:deployed',
              type: 'cell-deploy',
              tags: ['cell-deploy', `cell:${base.name}`],
            },
            writer,
          );
          await state.link(owner, deployKey, 'deployOf', key, null, writer);
          if (deployFact.previous) await state.link(owner, deployKey, 'supersedes', deployFact.previous, null, writer);
        } catch (err) {
          ctx.logger.warn('deploy fact projection failed (pointer already written)', { cellId, error: (err as Error).message });
        }
      }
    }

    // ADR-0052: capabilities are facts. On deploy, project each tool the cell
    // advertises into a `_caps/@owner/name.tool` capability fact — embeddable
    // (so goal-conditioned recall can surface "what can I DO about X"), typed,
    // regenerable (superseded on undeploy/delete, rewritten each deploy). The
    // tool list comes from `cells.describeCellTools` for THIS cell, invoked as
    // the owner (the event is first-party; the owner sees all their own tools).
    // Best-effort: a discovery failure must not poison the lifecycle event.
    if (meta.detailType === 'cell.deployed' || meta.detailType === 'cell.delete.requested') {
      try {
        await projectCapabilityFacts(ctx, state, {
          cellId,
          owner,
          address: base.address,
          deleted: meta.detailType === 'cell.delete.requested',
        });
      } catch (err) {
        ctx.logger.warn('capability projection failed (cell fact already written)', { cellId, error: (err as Error).message });
      }
    }
  };
}

/** The value shape of a `capability` fact (ADR-0052). */
interface CapabilityFact {
  /** The dotted invoke address (`@owner/name.tool`) — what you pass to act/read. */
  target: string;
  /** Duplicates `target` so the embedder's text fields pick the address up. */
  name: string;
  kind: 'read' | 'act';
  /** One-line summary (the tool's description) — the embeddable meaning. */
  summary: string;
  cell: string;
  /** Where the full input schema lives — resolve the target via `$catalog`. */
  schemaRef: string;
}

/**
 * Reconcile a cell's `_caps/*` capability facts to its advertised tools
 * (ADR-0052): write one fact per tool, supersede the stale ones (a removed
 * tool, or every tool on delete). Keys are `_caps/<address>.<tool>` — system
 * namespace (excluded from tending) but explicitly embeddable (`vectors.ts`
 * carves `_caps/` out), so relevance can match a goal to a tool.
 */
async function projectCapabilityFacts(
  ctx: ServiceContext,
  state: ObservedState,
  cell: { cellId: string; owner: string; address: string; deleted: boolean },
): Promise<void> {
  const writer: Identity = { user: 'platform/cells', scopes: [] };
  const addr = cell.address.replace(/^\//, ''); // `@owner/name`
  const prefix = `_caps/${addr}.`;

  // The cell's advertised tools (empty on delete — everything supersedes).
  let tools: Array<{ tool: string; description: string; kind: 'read' | 'act' }> = [];
  if (!cell.deleted) {
    // Invoke as the OWNER: `describeCellTools` filters visibility per caller,
    // and the owner sees all of their own cell's tools. The event is
    // first-party (source pinned to the cells service), so this is not a
    // caller-supplied identity.
    const asOwner = createServiceClient({ registry: ctx.config.registry, correlationId: ctx.correlationId, user: cell.owner });
    const res = await asOwner('cells').command<{ tools?: Array<{ tool?: string; description?: string; kind?: string }> }>(
      'describeCellTools',
      { cellId: cell.cellId },
    );
    tools = (res?.tools ?? [])
      .filter((t): t is { tool: string; description?: string; kind?: string } => typeof t.tool === 'string' && !!t.tool)
      .map((t) => ({ tool: t.tool, description: t.description ?? `${addr} · ${t.tool}`, kind: t.kind === 'read' ? 'read' : 'act' as const }));
  }

  const existing = await state.query(cell.owner, { prefix }, writer);
  const wanted = new Set(tools.map((t) => `${prefix}${t.tool}`));

  for (const t of tools) {
    const key = `${prefix}${t.tool}`;
    const value: CapabilityFact = {
      target: `${addr}.${t.tool}`,
      name: `${addr}.${t.tool}`,
      kind: t.kind,
      summary: t.description,
      cell: addr,
      schemaRef: `$catalog resolve: ${addr}.${t.tool}`,
    };
    await state.put(
      { scope: cell.owner, key, value, via: 'cells:capability', type: 'capability', tags: ['capability'] },
      writer,
    );
  }
  for (const stale of existing.entries) {
    if (!wanted.has(stale.key)) await state.supersede(cell.owner, stale.key, null, writer);
  }
  ctx.logger.info('capabilities projected (ADR-0052)', {
    cell: addr,
    written: tools.length,
    retired: existing.entries.filter((e) => !wanted.has(e.key)).length,
  });
}

/**
 * ADR-0027 Inc 2: mirror a cell DATA blob into a `file` fact when `cells.putData`
 * writes one (`cell.data.changed`). The fact lands in the UPLOADING user's slice
 * (their file), keyed `file/cells/<cellId>/data/<key>`, as a thin pointer (s3Key +
 * metadata, never the bytes). Makes blobs queryable/linkable/shareable. NB: presigned
 * direct-to-S3 uploads bypass the handler, so they aren't mirrored — capturing those
 * needs an S3→EventBridge rule (deferred; documented in ADR-0027).
 */
export function createDataFileMirrorHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx, meta) => {
    if (meta.source !== 'cells') {
      ctx.logger.warn('cell.data.changed from unexpected source refused', { source: meta.source });
      return;
    }
    const cellId = typeof detail.cellId === 'string' ? detail.cellId : '';
    const user = typeof detail.user === 'string' ? detail.user : '';
    const key = typeof detail.key === 'string' ? detail.key : '';
    if (!cellId || !user || !key) {
      ctx.logger.warn('cell.data.changed missing cellId/user/key refused', {});
      return;
    }
    const { state } = build(ctx);
    const writer: Identity = { user: 'platform/cells', scopes: [] };
    const factKey = `file/cells/${cellId}/data/${key}`;
    const s3Key = `cells/${cellId}/data/${user}/${key}`;
    // A delete-op retires the mirrored file fact (cells.deleteData).
    if (detail.op === 'delete') {
      const existing = await state.get(user, factKey);
      if (existing && !existing._meta.superseded) {
        await state.supersede(user, factKey, null, writer, {});
        ctx.logger.info('cell data file-fact retired', { scope: user, key: factKey });
      }
      return;
    }
    const contentType = typeof detail.contentType === 'string' ? detail.contentType : 'application/octet-stream';
    const value = {
      path: s3Key,
      s3Key,
      contentType,
      bytes: typeof detail.bytes === 'number' ? detail.bytes : undefined,
      url: typeof detail.url === 'string' ? detail.url : undefined,
      cell: typeof detail.name === 'string' && typeof detail.owner === 'string' ? `@${detail.owner}/${detail.name}` : undefined,
      // ADR-0030 (blob text extraction): a small TEXT blob carries a bounded preview
      // on the event (putData) — inline it as `content` so the fact is full-text
      // searchable (embeddableText prefers `content`). Binary/large blobs omit it and
      // stay thin pointers (ADR-0027 §1).
      content: typeof detail.content === 'string' ? detail.content : undefined,
      source: 'cells.putData',
    };
    // ADR-0081: infer the fact's type from the blob's name/content-type instead
    // of stamping every upload `file` — a `_config/ingestion` override (best-effort,
    // same "config, not code" precedent as `_config/typography`) can extend the
    // built-in table without a deploy.
    const ingestionConfig = (await state.get(user, '_config/ingestion', writer).catch(() => null))?.value as IngestionConfig | undefined;
    const inferredType = inferIngestionType(key, contentType, ingestionConfig ?? null);
    await state.put(
      { scope: user, key: factKey, value, via: 'cells:data', type: inferredType, tags: ['file', 'cell-data'] },
      writer,
    );
    ctx.logger.info('cell data mirrored to file fact', { scope: user, key: factKey });
  };
}

// Cell-declared types are stored canonically on the cell *registry* (global,
// see `cells.describeTypes`), not projected per-slice — so the vocabulary is
// readable by every user and the anonymous landing. A user's own `_types/<type>`
// facts still act as personal overrides (the gateway's `$types` merges them on
// top). See docs/type-vocabulary.md.

/** Calls a cell's `onMail` as the slice owner (the reaction-delivery precedent). */
export type MailCellDelivery = (cellId: string, args: Record<string, unknown>, asUser: string, ctx: ServiceContext) => Promise<void>;

const deliverMailViaCells: MailCellDelivery = async (cellId, args, asUser, ctx) => {
  const cells = createServiceClient({ registry: ctx.config.registry, user: asUser })('cells');
  await cells.command('callCellTool', { cellId, tool: 'onMail', args });
};

/**
 * ADR-0101: inbound mail lands as an `email` fact in the address owner's
 * slice. The mail service has already applied the address's intake policy and
 * parsed the message; trust derives from the IAM-attested `source` (only the
 * mail function may emit as `mail`). The content is the outside world's, so it
 * is tagged `untrusted`.
 *
 *   mail/in/<local>/<id>   delivered mail. If the address is bound to a cell,
 *                          the cell's `onMail` tool is called (as the owner,
 *                          after checking the cell is the owner's) with the
 *                          fact key — never the body; the cell reads the fact.
 *                          `releases` retires the held fact it came from.
 *   mail/held/<local>/<id> a screened stranger's message awaiting approval;
 *                          deleted by timer when the hold expires.
 */
export function createMailReceivedHandler(build: DepsBuilder, deliver: MailCellDelivery = deliverMailViaCells): EventBridgeHandler {
  return async (detail, ctx, meta) => {
    if (meta.source !== 'mail') {
      ctx.logger.warn('mail.received from non-mail source refused', { source: meta.source });
      return;
    }
    const owner = typeof detail.owner === 'string' ? detail.owner : '';
    const key = typeof detail.key === 'string' ? detail.key : '';
    const value = detail.value;
    const isHeld = key.startsWith('mail/held/');
    if (!owner || !(key.startsWith('mail/in/') || isHeld) || !value || typeof value !== 'object') {
      ctx.logger.warn('mail.received malformed, refused', { owner, key });
      return;
    }
    const tags = Array.isArray(detail.tags) ? detail.tags.filter((t): t is string => typeof t === 'string') : ['email', 'untrusted'];
    const { state } = build(ctx);
    const writer: Identity = { user: 'platform/mail', scopes: [] };
    const holdMs = typeof detail.expiresInMs === 'number' && detail.expiresInMs > 0 ? detail.expiresInMs : undefined;
    await state.put(
      { scope: owner, key, value, via: 'platform/mail', type: 'email', tags, ...(isHeld && holdMs ? { timer: { ms: holdMs, effect: 'delete' as const } } : {}) },
      writer,
    );
    ctx.logger.info('inbound mail written', { scope: owner, key });

    const releases = typeof detail.releases === 'string' && detail.releases.startsWith('mail/held/') ? detail.releases : undefined;
    if (releases) {
      const prior = await state.get(owner, releases);
      if (prior && !prior._meta.superseded) await state.supersede(owner, releases, null, writer, {});
    }

    const cellId = typeof detail.cellId === 'string' ? detail.cellId : '';
    if (isHeld || !cellId) return;
    // Best-effort: the fact is the record; a cell without onMail, or failing,
    // must not make the bus retry (and re-deliver) the whole message.
    try {
      const cell = (await ctx.serviceClient('cells').command('resolveCell', { cellId })) as { owner?: string } | null;
      if (cell?.owner !== owner) {
        ctx.logger.warn('mail for a cell the owner does not hold, not delivered', { cellId });
        return;
      }
      const v = value as { from?: { address?: string }; subject?: string; sender?: string };
      await deliver(cellId, { key, address: detail.address, from: v.from?.address, subject: v.subject, sender: v.sender }, owner, ctx);
      ctx.logger.info('mail delivered to cell onMail', { cellId, key });
    } catch (err) {
      ctx.logger.warn('onMail delivery failed', { cellId, key, error: (err as Error).message });
    }
  };
}
