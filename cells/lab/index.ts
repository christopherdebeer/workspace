import {control} from './rushes-control';
import {goldbergPrivate} from './rushes-goldberg';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { EXPERIMENTS, type Experiment } from './experiments';
import { frontPage, type Poster } from './front';
import { HEAD, esc } from './look';
import { markdown } from './md';
import { noteOf, notePage, notesPage, toNotes, type Note } from './notes';
import { shareTags, urlTag, type Cards } from './share';
import { probe } from './client/squishy-lab/probes';
import { truthmineApi } from './truthmine-api';
import { thingsApi } from './things-api';
import { observeApi } from './things-observe-api';

/**
 * `@c15r/lab` — 3D and GL experiments, one cell.
 *
 * The Lambda answers three things and nothing else:
 *
 *   /            the front page (front.ts): every experiment, to be found and seen running
 *   /<id>        that experiment's page as it is now, with what a link to it is shown with (share.ts), or a redirect to
 *                the cell it is, the query kept; /<id>/readme, a redirect to its README;
 *                /<id>/notes, its research notes as pages (notes.ts)
 *   /~/…         a miss in the public namespace (ADR-0095): the file is in this package, so it is
 *                written to the namespace and returned — and never asked of this Lambda again
 *
 * Everything under `/~/` is named by its content's hash — the bundle (`/~/a/<hash>.js`), each
 * experiment's page (`/~/e/<id>/<hash>/`), each README (`/~/r/<id>/<hash>/`), an experiment's
 * assets (`static/<id>/*`, at `/~/a/<id>/<hash>/<file>`; the page gets the folder as
 * `{{assets}}`) — so it is immutable:
 * a deploy makes new names, old pages keep working, and nothing ever needs invalidating. Opening
 * an experiment costs no compute at all once its files have been asked for once.
 *
 * git truth: cells/lab/ (README.md).
 */

type Obj = { body: Buffer; type: string };

const here = (rel: string) => join(__dirname, rel);
const hash = (b: Buffer | string) => createHash('sha256').update(b).digest('hex').slice(0, 16);

const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2', ttf: 'font/ttf', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', mp3: 'audio/mpeg', mp4: 'video/mp4', m4s: 'video/iso.segment', m3u8: 'application/vnd.apple.mpegurl', pdf: 'application/pdf', json: 'application/json', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', bin: 'application/octet-stream' };
// Only SIMCAP release assets opt in to ZIP and placement downloads.
const typeOf = (f: string) => /^SIMCAP-R\d+[A-Z]?-[\w-]+\.zip$/.test(f) ? 'application/zip'
  : /^SIMCAP-R\d+[A-Z]?-[\w-]+\.csv$/.test(f) ? 'text/csv; charset=utf-8'
  : TYPES[f.split('.').pop() ?? ''];

/**
 * Nothing is read until it is asked for. The static files are hundreds of MB (the films' frames and streams), and a
 * cold Lambda at 512 MB has about a third of a CPU: reading and hashing all of them before answering anything took
 * longer than its 10 s, so every request timed out and no instance ever got warm. So the bundle is hashed once, an
 * experiment is hashed the first time it is asked for (its own folder only), and a file's bytes are read only when
 * that file itself is asked for, and not kept.
 */
let appObj: { path: string; body: Buffer } | null = null;
function app(): { path: string; body: Buffer } {
  if (!appObj) { const body = readFileSync(here('app.js')); appObj = { path: `/~/a/${hash(body)}.js`, body }; }
  return appObj;
}

/** An experiment as this deploy has it: its hashed assets folder (`/~/a/<id>/<hash>/`, or empty) and the files in it,
 * its page, and (built when asked for) its README. */
interface Entry { e: Experiment; assets: string; files: Set<string>; page: { path: string; body: Buffer }; readme?: { path: string; body: Buffer } | null }
// Large archived JSON may ship as .json.gz; the public filename, bytes and content hash stay stable.
function assetBytes(id: string, name: string): Buffer {
  const file = here(`static/${id}/${name}`);
  if (name.endsWith('.json') && !existsSync(file)) return gunzipSync(readFileSync(file + '.gz'));
  // The R1 and R3A projects are stored as base64 to allow chunked source writes. Hash and serve the decoded ZIP.
  if (id === 'simcap' && (name === 'SIMCAP-R1-KiCad.zip' || name === 'SIMCAP-R3A-KiCad.zip') && !existsSync(file)) return Buffer.from(readFileSync(file + '.b64', 'ascii'), 'base64');
  return readFileSync(file);
}
/** What this deploy publishes rather than packages (publish.json → the platform copies those source files into the
 * public namespace, and lists them here): an experiment whose folder is published is served from `/~/static/<id>/`,
 * by the CDN straight from S3, and none of its files is in this package. */
let publishedFiles: Record<string, string> | null = null;
function published(): Record<string, string> {
  if (!publishedFiles) {
    const f = here('published.json');
    publishedFiles = existsSync(f) ? ((JSON.parse(readFileSync(f, 'utf8')) as { files?: Record<string, string> }).files ?? {}) : {};
  }
  return publishedFiles;
}
const entries = new Map<string, Entry>();
const byId = new Map(EXPERIMENTS.map((e) => [e.id, e]));

function entry(id: string): Entry | null {
  const known = entries.get(id);
  if (known) return known;
  const e = byId.get(id);
  if (!e) return null;
  // (a cell of its own: its page is wherever it is, and nothing of it is here but, perhaps, its README)
  if (!e.page) { const out: Entry = { e, assets: '', files: new Set(), page: { path: `${e.at}/`, body: Buffer.alloc(0) } }; entries.set(id, out); return out; }
  // (the experiment's assets, if it has a folder of them: one hash for the set, the files in name order, streamed
  // through it a file at a time: the same hash as the files joined, so addresses already stored stay the same)
  let assets = '';
  const files = new Set<string>();
  const dir = here(`static/${e.id}`), prefix = `static/${e.id}/`;
  const pub = Object.keys(published()).filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length));
  if (pub.length) {
    // (published: not hashed by this deploy; the platform names each copy by its source version and the CDN
    // revalidates within minutes, so a changed file is seen under the same name)
    for (const f of pub) files.add(f);
    assets = `/~/${prefix}`;
  } else if (existsSync(dir)) {
    const names = [...new Set(readdirSync(dir).map(f => id === 'simcap' && (f === 'SIMCAP-R1-KiCad.zip.b64' || f === 'SIMCAP-R3A-KiCad.zip.b64') ? f.slice(0, -4) : f.endsWith('.json.gz') ? f.slice(0, -3) : f).filter(f => typeOf(f)))].sort();
    const h = createHash('sha256');
    for (const f of names) { h.update(assetBytes(id, f)); files.add(f); }
    assets = `/~/a/${e.id}/${h.digest('hex').slice(0, 16)}/`;
  }
  // (its address shown as the stable `/<id>?…`, not the hashed path it was served from: a reload
  // then asks for the experiment as it is now, not this deploy's copy forever)
  const stable = `<script>history.replaceState(null, '', '/${e.id}' + location.search + location.hash)</script>`;
  const body = Buffer.from(
    readFileSync(here(e.page), 'utf8')
      .replace('{{app}}', app().path)
      .replace(/\{\{assets\}\}/g, assets)
      .replace('{{readme}}', `/${e.id}/readme`)
      .replace('<head>', `<head>\n${stable}`)
      .replace('</title>', () => `</title>\n${shareTags({ path: `/${e.id}`, title: e.title, line: e.line, about: e.blurb, card: cardOf(e.id) })}`),
  );
  const made: Entry = { e, assets, files, page: { path: `/~/e/${e.id}/${hash(body)}/`, body } };
  entries.set(id, made);
  return made;
}

function readmeOf(n: Entry): { path: string; body: Buffer } | null {
  if (n.readme !== undefined) return n.readme;
  const e = n.e;
  if (!e.readme || !hasReadme(e)) return (n.readme = null);
  // (its pictures, the whole set, if it registers views: static/<id>/views.json, written by views.mjs)
  const vj = here(`static/${e.id}/views.json`), views = existsSync(vj) ? (JSON.parse(readFileSync(vj, 'utf8')) as ViewGroup[]) : [];
  const body = Buffer.from(readmePage(e, readFileSync(here(e.readme), 'utf8'), n.page.path, n.assets, views));
  return (n.readme = { path: `/~/r/${e.id}/${hash(body)}/`, body });
}

/** an experiment's notes: read once, all of them (they are small, and the list needs every one's title) */
const noteList = new Map<string, Note[]>();
function notesOf(n: Entry): Note[] {
  let l = noteList.get(n.e.id);
  if (!l) noteList.set(n.e.id, (l = [...n.files].filter((f) => f.endsWith('.md')).map((f) => noteOf(f, assetBytes(n.e.id, f).toString('utf8')))));
  return l;
}

/** what a `/~/…` path names in this deploy, or null */
function object(path: string): Obj | null {
  const a = app();
  if (path === a.path) return { body: a.body, type: 'application/javascript; charset=utf-8' };
  // (a poster: the one its list has now)
  const p = /^\/~\/p\/([\w-]+)\/([0-9a-f]{16})\.jpg$/.exec(path);
  if (p) return posters()[p[1]]?.hash === p[2] ? { body: readFileSync(here(`static/posters/${p[1]}.jpg`)), type: 'image/jpeg' } : null;
  // (the picture a link to it is shown with)
  const c = /^\/~\/c\/([\w-]+)\/([0-9a-f]{16})\.jpg$/.exec(path);
  if (c) return path === cardOf(c[1]) ? { body: readFileSync(here(`static/cards/${c[1]}.jpg`)), type: 'image/jpeg' } : null;
  const m = /^\/~\/([aer])\/([^/]+)\/([0-9a-f]{16})\/(.*)$/.exec(path);
  if (!m) return null;
  const n = entry(m[2]);
  if (!n) return null;
  const [, kind, , , rest] = m;
  if (kind === 'e') return path === n.page.path ? { body: n.page.body, type: 'text/html; charset=utf-8' } : null;
  if (kind === 'r') { const r = readmeOf(n); return r && path === r.path ? { body: r.body, type: 'text/html; charset=utf-8' } : null; }
  if (!n.assets || !path.startsWith(n.assets) || !n.files.has(rest)) return null;
  return { body: assetBytes(n.e.id, rest), type: typeOf(rest) };
}

let indexHtml = '';

/** the experiments' pictures (posters.mjs), each with its hash: so the index hashes nothing, and answers at once */
let posterList: Record<string, Poster> | null = null;
function posters(): Record<string, Poster> {
  const f = here('static/posters/posters.json');
  return (posterList ??= existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Record<string, Poster>) : {});
}
let cardList: Cards | null = null;
/** the address of the picture a link to this is shown with (`lab`: to the front page), if there is one */
function cardOf(id: string): string | undefined {
  const f = here('static/cards/cards.json');
  cardList ??= existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Cards) : {};
  return cardList[id] ? `/~/c/${id}/${cardList[id]}.jpg` : undefined;
}
/** its README is here, or (a cell of its own) nowhere */
const hasReadme = (e: Experiment) => !!e.readme && existsSync(here(e.readme));

interface ViewGroup { group: string; views: Array<{ name: string; title: string; caption: string; file: string }> }
/** the whole set of an experiment's pictures, apart from its prose: an overlay, opened by a button (or `#pictures`) */
function picturesOf(views: ViewGroup[], assets: string): { button: string; dialog: string } {
  const n = views.reduce((a, g) => a + g.views.length, 0);
  if (!n || !assets) return { button: '', dialog: '' };
  const groups = views.map((g) => `${g.group ? `<h3>${esc(g.group)}</h3>` : ''}<div class="gallery">${g.views.map((v) => `<figure id="v-${esc(v.name)}"><a href="${assets}${esc(v.file)}" target="_blank" rel="noopener"><img src="${assets}${esc(v.file)}" alt="${esc(v.title)}" loading="lazy"></a><figcaption><strong>${esc(v.title)}</strong>${v.caption ? `: ${esc(v.caption)}` : ''}</figcaption></figure>`).join('')}</div>`).join('');
  return {
    button: `<button class="pics" type="button" onclick="document.getElementById('pictures').showModal()">pictures · ${n}</button>`,
    dialog: `<dialog id="pictures"><header><b>Every picture (${n})</b><button type="button" onclick="this.closest('dialog').close()">close ✕</button></header>${groups}</dialog>
<script>(function(){var d=document.getElementById('pictures');if(location.hash==='#pictures')d.showModal();d.addEventListener('click',function(e){if(e.target===d)d.close();});})()</script>`,
  };
}

function readmePage(e: Experiment, src: string, page: string, assets: string, views: ViewGroup[] = []): string {
  const pics = picturesOf(views, assets);
  // (its pictures are relative to it, `<id>/…` as in the repo: here, its deployed assets)
  const doc = markdown(src, { resolve: (p) => (assets && p.startsWith(`${e.id}/`) ? assets + p.slice(e.id.length + 1) : p),
    ...(e.notes ? { link: toNotes(e.id, (f) => existsSync(here(`static/${e.id}/${f}.md`))) } : {}) });
  const toc = doc.headings.filter((h) => h.level === 2).map((h) => `<a href="#${h.id}">${esc(h.text.replace(/`/g, ''))}</a>`).join('');
  return `${HEAD(`${doc.title || e.title} — readme`)}
<style>
  .bar, main { max-width: 74ch; margin: 0 auto; }
  main { padding-top: 6px; }
  h1 { font-size: 26px; margin: 22px 0 6px; }
  h2 { font-family: "Silkscreen", ui-monospace, monospace; font-weight: normal; font-size: 15px; margin: 34px 0 8px; padding-top: 10px; border-top: 1px solid var(--rule); }
  h2::before { content: "§ "; color: var(--soft); }
  h3, h4 { font-size: 13px; margin: 22px 0 6px; text-transform: uppercase; letter-spacing: .06em; }
  p, li { max-width: 74ch; }
  ul, ol { padding-left: 2.2ch; }
  li { margin: 2px 0; }
  li::marker { color: var(--soft); }
  code { background: var(--faint); padding: 0 .3ch; }
  pre { border: 1px solid var(--rule); padding: 10px; overflow-x: auto; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; margin: 10px 0; display: block; overflow-x: auto; }
  th, td { border: 1px solid var(--rule); padding: 3px 8px; text-align: left; vertical-align: top; }
  hr { border: 0; border-top: 1px dashed var(--soft); margin: 24px 0; }
  img { max-width: 100%; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin: 12px 0; }
  .gallery figure { margin: 0; }
  .gallery img { width: 100%; display: block; border: 1px solid var(--rule); }
  .gallery figcaption { font-size: 11px; line-height: 1.35; margin-top: 4px; color: var(--soft); }
  button.pics { font: inherit; background: none; border: 1px solid var(--rule); padding: 1px 8px; cursor: pointer; color: var(--ink); }
  button.pics:hover { border-color: var(--ink); }
  dialog#pictures { width: min(1100px, 96vw); max-height: 92vh; padding: 0 18px 18px; border: 1px solid var(--rule); background: var(--paper); color: var(--ink); }
  dialog#pictures::backdrop { background: rgba(0,0,0,.45); }
  dialog#pictures header { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center; padding: 12px 0 8px; background: inherit; border-bottom: 1px solid var(--rule); z-index: 1; }
  dialog#pictures header button { font: inherit; background: none; border: 1px solid var(--rule); padding: 1px 8px; cursor: pointer; color: inherit; }
  dialog#pictures .gallery { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); }
  nav.toc { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 10px 0 0; }
  nav.toc a { color: var(--soft); text-decoration: none; }
  nav.toc a:hover { color: var(--ink); }
</style>
</head>
<body>
<header class="bar"><a class="px" href="/">&larr; lab</a>${pics.button}<a href="/${e.id}">open ${esc(e.title.toLowerCase())} &rarr;</a></header>
<main>
${toc ? `<nav class="toc">${toc}</nav>` : ''}
${doc.html}
</main>
${pics.dialog}
</body>
</html>`;
}

/** Write a file into this cell's public namespace (the key is the request path; ADR-0095). */
async function publish(path: string, o: Obj): Promise<void> {
  const bucket = process.env.CELL_PUBLIC_BUCKET;
  if (!bucket) return; // no namespace: serve, don't store
  try {
    // @ts-expect-error resolved at runtime by the Lambda image, not at build
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
    await new S3Client({}).send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: `${process.env.CELL_PUBLIC_PREFIX ?? ''}${path.slice(2)}`,
        Body: o.body,
        ContentType: o.type,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  } catch {
    // (unstored is only slower: the next ask comes here again)
  }
}

const text = (statusCode: number, type: string, body: string, cache: string) => ({
  statusCode,
  headers: { 'content-type': type, 'cache-control': cache },
  body,
});

/** A Lambda's response is at most 6 MB: the bundle (every experiment, ~7 MB) is over it, so on its first ask after a
 * deploy the response failed and the page didn't load, though the file had been stored and loaded fine from then on.
 * Whatever large is returned is gzipped: ~7 MB of script is ~2 MB. Always, not by the asker's Accept-Encoding: the CDN
 * in front doesn't pass that on to this Lambda (so asking it left the response whole, and failing), and every browser
 * takes gzip. */
const MAX_PLAIN = 1_000_000;

export const handler = async (event: { rawPath?: string; rawQueryString?: string; headers?: Record<string, string | undefined>; requestContext?: {http?: {method?: string}}; body?: string; isBase64Encoded?: boolean }) => {
  const path = (event.rawPath ?? '/').replace(/^\/@[^/]+\/lab(?=\/|$)/, '') || '/';
  if(path==='/rushes/control')return control(event);
  if(path.startsWith('/rushes/goldberg/'))return goldbergPrivate(event,path.slice('/rushes/goldberg/'.length));
  if (path.startsWith('/things/observe/')) return observeApi(event, path.split('/')[3] || '');
  if (path === '/things/api' || path.startsWith('/things/api/')) return thingsApi(event, path.split('/')[3] || '');
  if (path === '/truthmine/api' || path.startsWith('/truthmine/api/')) return truthmineApi(event, path.split('/')[3]);
  try {
    // (the lab's probes, one route for them all: client/squishy-lab/probes.ts)
    const pr = probe(path);
    if (pr) return text(pr.status, 'application/json; charset=utf-8', JSON.stringify(pr.body), 'no-store');
    if (path === '/' || path === '/index.html') return text(200, 'text/html; charset=utf-8', indexHtml || (indexHtml = frontPage(posters(), hasReadme, cardOf('lab'))), 'no-cache');
    if (path.startsWith('/~/')) {
      const o = object(path);
      if (!o) return text(404, 'text/plain; charset=utf-8', 'not in this lab', 'no-store');
      await publish(path, o);
      const binary = !o.type.startsWith('text/') && !o.type.startsWith('application/javascript');
      if (!binary && o.body.length > MAX_PLAIN) {
        return {
          statusCode: 200,
          headers: { 'content-type': o.type, 'content-encoding': 'gzip', vary: 'accept-encoding', 'cache-control': 'public, max-age=31536000, immutable' },
          body: gzipSync(o.body).toString('base64'),
          isBase64Encoded: true,
        };
      }
      return {
        statusCode: 200,
        headers: { 'content-type': o.type, 'cache-control': 'public, max-age=31536000, immutable' },
        body: binary ? o.body.toString('base64') : o.body.toString('utf8'),
        ...(binary ? { isBase64Encoded: true } : {}),
      };
    }
    const go = (location: string) => ({ statusCode: 302, headers: { location, 'cache-control': 'no-store' }, body: '' });
    // (/<id>/a/<file>: one of its assets as it is now, a stable address for what the hashed one moves to each deploy)
    const as = /^\/([^/]+)\/a\/([\w.-]+)$/.exec(path);
    if (as) { const n = entry(as[1]); if (n?.assets && n.files.has(as[2])) return go(n.assets + as[2]); }
    // (/<id>/readme: its README as it is now)
    const rd = /^\/([^/]+)\/readme\/?$/.exec(path);
    if (rd) { const n = entry(rd[1]), r = n && readmeOf(n); if (r) return go(r.path); }
    // (/<id>/notes and /<id>/notes/<name>: here and not by a redirect, so the address is one to share)
    const nt = /^\/([^/]+)\/notes(?:\/([\w.-]+))?\/?$/.exec(path), ne = nt && entry(nt[1]);
    if (ne?.e.notes) {
      const all = notesOf(ne), src = (name: string) => assetBytes(ne.e.id, `${name}.md`).toString('utf8'), one = all.find((x) => x.name === nt![2]);
      if (!nt![2]) return text(200, 'text/html; charset=utf-8', notesPage(ne.e, all, ne.files.has('standing.md') ? src('standing') : undefined), 'no-cache');
      if (one) return text(200, 'text/html; charset=utf-8', notePage(ne.e, one, src(one.name), all), 'no-cache');
    }
    const n = entry(path.replace(/^\/|\/$/g, ''));
    if (n && !n.e.page) return go(`${n.page.path}${event.rawQueryString ? `?${event.rawQueryString}` : ''}`);
    // (its page, here and not by a redirect: see urlTag. It says it is at the address asked for, so a link to one
    // particular meadow is shown, and opens, as that one)
    if (n) return text(200, 'text/html; charset=utf-8', n.page.body.toString('utf8').replace(urlTag(`/${n.e.id}`), () => urlTag(`/${n.e.id}`, event.rawQueryString)), 'no-cache');
  } catch (err) {
    return text(500, 'text/plain; charset=utf-8', `lab: ${(err as Error).message}`, 'no-store');
  }
  return text(404, 'text/plain; charset=utf-8', 'not in this lab — the experiments are at /', 'no-store');
};
