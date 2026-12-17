/**
 * publish.ts — source files a cell serves from its public namespace instead of its package.
 *
 * A deploy ships `static/` inside the Lambda's zip, and a zip has a hard ceiling (250 MiB unzipped). Large media
 * does not need to be there: a cell with a public namespace (ADR-0095) already has a CDN-fronted S3 prefix that is
 * served with no compute in the path. So a cell may declare, in `publish.json` at its source root,
 *
 *   { "paths": ["static/dialogue/"], "except": ["static/dialogue/views.json"] }
 *
 * (`except`: files, or folders ending in `/`, under a published path that stay in the package, for what the
 * cell's own server code reads from disk.)
 *
 * and every source file under those prefixes is, at deploy:
 *   - left out of the package, and
 *   - copied, server-side, to `public/@<owner>/<cell>/~/<its source path>`, i.e. served at `/~/<its source path>`
 *     on the cell's host (`/@<owner>/<cell>/~/<path>` on the platform host).
 *
 * The files stay ordinary source files: listed, read, written, diffed and snapshotted by the file tools, pulled and
 * pushed by cell-sync, exactly as before. Only where they are served from changes. The package gets
 * `published.json` ({ base, cacheControl, files: { path: version } }) so the cell's own code knows what is out there.
 *
 * A copy is skipped when the object already carries the same source version (metadata `source-version`), so a
 * redeploy costs one HEAD per published file. Published objects are revalidated after `PUBLISH_CACHE_CONTROL`'s
 * max-age (the namespace's cache policy lets an object's own cache-control govern), so a changed file is seen
 * within minutes under the same name. A file removed from the source is NOT removed from the namespace: old pages
 * may still name it.
 */
import { mapLimit } from './source-text';
import { copyObjectAs, headObjectMeta } from './provisioner';

export const PUBLISH_FILE = 'publish.json';
export const PUBLISHED_MANIFEST = 'published.json';
export const PUBLISH_CACHE_CONTROL = 'public, max-age=300';
const VERSION_META = 'source-version';

/** What `publish.json` declares: folders (each ending in `/`) to publish, and paths under them kept in the package. */
export interface PublishDecl {
  paths: string[];
  except: string[];
}

const inside = (p: unknown, folder: boolean): string => {
  if (typeof p !== 'string') throw new Error(`${PUBLISH_FILE} must be { "paths": ["<folder>/", …], "except"?: ["<path>", …] }`);
  let clean = p.trim().replace(/^\.?\/+/, '');
  if (folder) clean = clean.replace(/\/*$/, '/');
  if (!clean || clean === '/' || clean.split('/').some((seg) => seg === '..' || seg === '.')) {
    throw new Error(`${PUBLISH_FILE}: "${p}" is not a ${folder ? 'folder' : 'path'} inside the cell`);
  }
  return clean;
};

/** Parse `publish.json` (absent: nothing published). Throws on a malformed file. */
export function publishDecl(raw: string | undefined | null): PublishDecl {
  if (raw == null) return { paths: [], except: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${PUBLISH_FILE} is not valid JSON`);
  }
  const { paths, except = [] } = (parsed ?? {}) as { paths?: unknown; except?: unknown };
  if (!Array.isArray(paths) || !Array.isArray(except)) {
    throw new Error(`${PUBLISH_FILE} must be { "paths": ["<folder>/", …], "except"?: ["<path>", …] }`);
  }
  return { paths: paths.map((p) => inside(p, true)), except: except.map((p) => inside(p, false)) };
}

const under = (path: string, p: string): boolean => (p.endsWith('/') ? path.startsWith(p) : path === p);
export const isPublished = (path: string, d: PublishDecl): boolean =>
  d.paths.some((p) => path.startsWith(p)) && !d.except.some((p) => under(path, p));

/** One source file to publish: where its bytes are now (an immutable blob, or the live source object). */
export interface PublishSource {
  path: string;
  version: string;
  fromKey: string;
  contentType: string;
}

export interface PublishResult {
  files: number;
  copied: number;
  unchanged: number;
}

/** Copy each source into `<namespace>/<path>`, skipping any whose published copy already has its version. */
export async function publishSources(bucket: string, namespace: string, sources: PublishSource[]): Promise<PublishResult> {
  let copied = 0, unchanged = 0;
  await mapLimit(sources, 16, async (s) => {
    const toKey = `${namespace}/${s.path}`;
    const head = await headObjectMeta(bucket, toKey);
    if (head && head.metadata[VERSION_META] === s.version && head.contentType === s.contentType && head.cacheControl === PUBLISH_CACHE_CONTROL) {
      unchanged++;
      return;
    }
    await copyObjectAs(bucket, s.fromKey, toKey, { contentType: s.contentType, cacheControl: PUBLISH_CACHE_CONTROL, metadata: { [VERSION_META]: s.version } });
    copied++;
  });
  return { files: sources.length, copied, unchanged };
}

/** What the package carries so the cell knows what it publishes. */
export function publishedManifest(sources: PublishSource[]): string {
  const files: Record<string, string> = {};
  for (const s of [...sources].sort((a, b) => (a.path < b.path ? -1 : 1))) files[s.path] = s.version;
  return JSON.stringify({ base: '/~/', cacheControl: PUBLISH_CACHE_CONTROL, files });
}
