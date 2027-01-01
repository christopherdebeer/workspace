/**
 * cell-docs — the projector of ADR-0102. A landed deploy brings the index of the
 * cell's markdown up to date in the owner's slice: one `cell-doc` per file, one
 * `cell-doc-section` per section, writing only what changed.
 *
 *   cell.deployed ─▶ createCellLifecycleHandler ─▶ workspace.celldocs.requested
 *                                                        │  ▲ (more to do)
 *                                                        ▼  │
 *                                                  one bounded pass
 *
 * It runs on its own event so that a slow or failed pass cannot delay the cell's
 * pointer, its deploy fact or its capabilities.
 *
 * A PASS CARRIES NO CURSOR. It compares the tree with a manifest of what was
 * projected, does a bounded amount, records it, and asks for another pass if
 * anything is left. So a pass that dies is simply run again, and every pass aims
 * at the cell's LATEST deploy whatever the event that woke it said: a late event
 * for an older deploy can neither roll a note back nor revive a removed one.
 */
import type { EventBridgeHandler, Identity, ServiceContext } from '../../platform/runtime';
import { createServiceClient } from '../../platform/runtime/service-client';
import type { DepsBuilder } from './shared';
import {
  CELL_DOC_SECTION_TYPE,
  CELL_DOC_TYPE,
  SPLITTER_VERSION,
  cellDocKey,
  diffSections,
  planCellDoc,
  resolveLinks,
  type SectionRef,
} from './cell-docs-plan';

export const CELL_DOCS_EVENT = 'workspace.celldocs.requested';
/** Rollout list, `{ cells: ["lab"] }`: only these are projected. ADR-0102 increment 2 removes it. */
export const CELL_DOCS_CONFIG_KEY = '_config/cell-docs';
export const cellDocsManifestKey = (cellId: string): string => `_index/cell-docs/${cellId}`;

/** Fact writes per pass, checked between documents. Writes are sequential on purpose:
 *  a slice shares one partition, and a bulk load must not starve everyone else in it. */
const PASS_MAX_WRITES = 200;
const PASS_MAX_MS = 45_000;
/** Outlives the function's 120 s timeout, so an expired lease means its holder is dead. */
const LEASE_MS = 150_000;
const READ_BATCH_BYTES = 1_000_000;
const READ_BATCH_FILES = 16;

const WRITER: Identity = { user: 'platform/cells', scopes: [] };
const VIA = 'cells:docs';

/** What has been projected, per path: the content version and the splitter that cut it. */
interface Manifest {
  cell: string;
  deploy: string;
  docs: Record<string, string>;
}

interface CellDocValue {
  sections?: SectionRef[];
}

interface DocListing {
  docs: Array<{ path: string; version: string; bytes: number }> | null;
}
interface DocRead {
  docs: Array<{ path: string; version: string; content: string; truncated?: boolean }> | null;
}

interface Target {
  version: string;
  treeVersion?: string;
  name: string;
  address: string;
  deleted: boolean;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function targetOf(pointer: Record<string, unknown> | undefined): Target | null {
  if (!pointer) return null;
  return {
    version: str(pointer.version),
    treeVersion: str(pointer.treeVersion) || undefined,
    name: str(pointer.name),
    address: str(pointer.address),
    deleted: pointer.status === 'DELETED',
  };
}

function listed(config: unknown, cellId: string, t: Target): boolean {
  const cells = (config as { cells?: unknown } | undefined)?.cells;
  return Array.isArray(cells) && cells.some((c) => c === cellId || c === t.name || c === t.address);
}

const stamp = (version: string): string => `${SPLITTER_VERSION}:${version}`;

export interface CellDocsPass {
  docs: number;
  written: number;
  retired: number;
  remaining: number;
}

export function createCellDocsHandler(build: DepsBuilder): EventBridgeHandler {
  return async (detail, ctx, meta) => {
    if (meta.source !== 'workspace') {
      ctx.logger.warn('cell docs request from unexpected source refused', { source: meta.source });
      return;
    }
    const cellId = str(detail.cellId);
    const owner = str(detail.owner);
    if (!cellId || !owner) {
      ctx.logger.warn('cell docs request missing cellId/owner refused', {});
      return;
    }
    const { state } = build(ctx);
    const readTarget = async (): Promise<Target | null> =>
      targetOf((await state.get(owner, `cells/${cellId}`))?.value as Record<string, unknown> | undefined);

    const target = await readTarget();
    if (!target) return;
    const on = !target.deleted && listed((await state.get(owner, CELL_DOCS_CONFIG_KEY))?.value, cellId, target);
    const manifestKey = cellDocsManifestKey(cellId);
    if (!on) {
      const m = await state.get(owner, manifestKey);
      if (!m || m._meta.superseded) return; // never projected, or already retired
    }

    // One pass at a time per cell. A pass that finds the lease taken can leave:
    // the holder looks for a newer deploy after it lets go.
    const pass = typeof detail.pass === 'number' ? detail.pass : 1;
    const leaseKey = `lease/cell-docs/${cellId}`;
    const holder = `${target.version || 'deleted'}/${pass}`;
    const lease = { value: { holder }, via: VIA, type: 'lease', tags: ['lease'] };
    try {
      await state.put({ scope: owner, key: leaseKey, ...lease, ifAbsent: true, timer: { ms: LEASE_MS, effect: 'delete' } }, WRITER);
    } catch (err) {
      if ((err as { name?: string }).name !== 'StatePreconditionError') throw err;
      const held = (await state.get(owner, leaseKey))?.value as { holder?: string } | undefined;
      // The same pass again is this pass's own retry after a crash: carry on with it.
      if (held?.holder !== holder) {
        ctx.logger.info('cell docs pass already running — left to it', { cellId, holder: held?.holder });
        return;
      }
    }

    let done: CellDocsPass;
    try {
      done = await runPass(state, ctx, { cellId, owner, target, on, manifestKey });
    } finally {
      await state.put({ scope: owner, key: leaseKey, ...lease, timer: { at: new Date(Date.now() - 1000).toISOString(), effect: 'delete' } }, WRITER);
    }
    ctx.logger.info('cell docs projected (ADR-0102)', { cellId, deploy: target.version, pass, ...done });

    const now = await readTarget();
    const moved = !!now && (now.version !== target.version || now.deleted !== target.deleted);
    if (moved || done.remaining) await ctx.events.emit(CELL_DOCS_EVENT, { cellId, owner, pass: moved ? 1 : pass + 1 });
  };
}

async function runPass(
  state: ReturnType<DepsBuilder>['state'],
  ctx: ServiceContext,
  job: { cellId: string; owner: string; target: Target; on: boolean; manifestKey: string },
): Promise<CellDocsPass> {
  const { cellId, owner, target, on, manifestKey } = job;
  const started = Date.now();
  const out: CellDocsPass = { docs: 0, written: 0, retired: 0, remaining: 0 };
  const spent = (): boolean => out.written + out.retired >= PASS_MAX_WRITES || Date.now() - started >= PASS_MAX_MS;

  const entry = await state.get(owner, manifestKey);
  const live = entry && !entry._meta.superseded ? (entry.value as Manifest) : undefined;
  const known: Record<string, string> = { ...(live?.docs ?? {}) };

  const asOwner = createServiceClient({ registry: ctx.config.registry, correlationId: ctx.correlationId, user: owner });
  const sourceDocs = <T>(paths?: string[]): Promise<T> =>
    asOwner('cells').command<T>('sourceDocs', { cellId, treeVersion: target.treeVersion, ...(paths ? { paths } : {}) });

  let tree: NonNullable<DocListing['docs']> = [];
  if (on) {
    const res = target.treeVersion ? await sourceDocs<DocListing>() : { docs: null };
    if (!res.docs) {
      ctx.logger.warn('cell docs: the deployed tree has no snapshot — index left as it was', { cellId, deploy: target.version });
      return out;
    }
    tree = res.docs;
  }
  const wanted = new Map(tree.map((d) => [d.path, d.version]));
  const paths = [...wanted.keys()];

  const fact = async (path: string): Promise<{ sections: SectionRef[]; live: boolean } | null> => {
    const key = cellDocKey(cellId, path);
    const e = (await state.getMany(owner, [key]))[key];
    return e ? { sections: (e.value as CellDocValue).sections ?? [], live: !e._meta.superseded } : null;
  };
  const retire = async (key: string, by: string | null): Promise<void> => {
    await state.supersede(owner, key, by, WRITER, by ? { migrateLinks: true } : {});
    out.retired++;
  };
  const save = async (): Promise<void> => {
    const docs = Object.fromEntries(Object.entries(known).sort(([a], [b]) => (a < b ? -1 : 1)));
    if (!Object.keys(docs).length) {
      if (live) await state.supersede(owner, manifestKey, null, WRITER);
      return;
    }
    const value: Manifest = { cell: `cells/${cellId}`, deploy: target.version, docs };
    if (live && JSON.stringify(live) === JSON.stringify(value)) return;
    // A redeploy that touched no docs is not news: leave the manifest alone.
    if (live && JSON.stringify(live.docs) === JSON.stringify(docs)) return;
    await state.put({ scope: owner, key: manifestKey, value, via: VIA, type: 'cell-docs-manifest', tags: [] }, WRITER);
  };

  const changed = tree.filter((d) => known[d.path] !== stamp(d.version));
  const gone = Object.keys(known).filter((p) => !wanted.has(p));
  let i = 0;
  let g = 0;
  try {
    let full = false;
    while (i < changed.length && !full && !spent()) {
      const batch: string[] = [];
      let bytes = 0;
      for (const d of changed.slice(i, i + READ_BATCH_FILES)) {
        if (batch.length && bytes + d.bytes > READ_BATCH_BYTES) break;
        batch.push(d.path);
        bytes += d.bytes;
      }
      const read = new Map(((await sourceDocs<DocRead>(batch)).docs ?? []).map((d) => [d.path, d]));
      for (const path of batch) {
        if (spent()) break;
        const src = read.get(path);
        if (!src) throw new Error(`cell docs: ${path} is in the deployed tree but could not be read`);
        const plan = planCellDoc(path, src.content);
        const key = cellDocKey(cellId, path);
        const prior = await fact(path);
        // A superseded document we have no record of projecting was retired with its
        // sections; they all need writing again. One we do know was superseded by hand.
        const before = prior && (prior.live || known[path]) ? prior.sections : [];
        const diff = diffSections(before, plan.sections);
        // A document is never left half written, so one larger than what is left of
        // the budget waits for a pass of its own.
        full = out.written > 0 && out.written + diff.write.length > PASS_MAX_WRITES;
        if (full) break;
        for (const s of diff.write) {
          await state.put(
            {
              scope: owner,
              key: `${key}/${s.slug}`,
              value: { title: s.title, content: s.content, doc: key, slug: s.slug, sha: s.sha },
              via: VIA,
              type: CELL_DOC_SECTION_TYPE,
              tags: ['cell-doc-section', `cell:${target.name}`],
            },
            WRITER,
          );
          out.written++;
        }
        for (const r of diff.retire) await retire(`${key}/${r.slug}`, r.by ? `${key}/${r.by}` : null);
        // LAST, so a document that was cut short is not mistaken for finished.
        await state.put(
          {
            scope: owner,
            key,
            value: {
              title: plan.title,
              summary: plan.summary,
              outline: plan.outline,
              path,
              cell: `cells/${cellId}`,
              contentVersion: src.version,
              deploy: target.version,
              bytes: tree.find((d) => d.path === path)?.bytes ?? src.content.length,
              ...(src.truncated ? { truncated: true } : {}),
              references: resolveLinks(path, plan.links, paths).map((p) => cellDocKey(cellId, p)),
              sections: plan.sections.map(({ slug, heading, sha, body }) => ({ slug, heading, sha, body })),
            },
            via: VIA,
            type: CELL_DOC_TYPE,
            tags: ['cell-doc', `cell:${target.name}`],
          },
          WRITER,
        );
        out.written++;
        out.docs++;
        known[path] = stamp(src.version);
        i++;
      }
    }

    // Removals wait until every arrival is written, so a moved file has somewhere to point.
    const at = new Map([...wanted].map(([p, v]) => [stamp(v), p]));
    while (i === changed.length && g < gone.length && !spent()) {
      const path = gone[g];
      const key = cellDocKey(cellId, path);
      const prior = await fact(path);
      const movedTo = at.get(known[path]);
      const to = movedTo ? cellDocKey(cellId, movedTo) : null;
      const arrived = new Set(movedTo ? (await fact(movedTo))?.sections.map((s) => s.slug) : []);
      for (const s of prior?.sections ?? []) await retire(`${key}/${s.slug}`, to && arrived.has(s.slug) ? `${to}/${s.slug}` : null);
      if (prior) await retire(key, to);
      delete known[path];
      out.docs++;
      g++;
    }
  } finally {
    // Kept even when a write failed: what was finished need not be done again.
    await save();
  }
  out.remaining = changed.length - i + (gone.length - g);
  return out;
}
