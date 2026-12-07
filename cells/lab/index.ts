import {control} from './rushes-control';
import {goldbergPrivate} from './rushes-goldberg';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { EXPERIMENTS, groups, type Experiment } from './experiments';
import { markdown } from './md';
import { probe } from './client/squishy-lab/probes';
import { truthmineApi } from './truthmine-api';
import { thingsApi } from './things-api';
import { observeApi } from './things-observe-api';

/**
 * `@c15r/lab` — 3D and GL experiments, one cell.
 *
 * The Lambda answers three things and nothing else:
 *
 *   /            the index: every experiment, grouped, each running live in its card (only those
 *                in view), with its README and presets
 *   /<id>        a redirect to that experiment's page as it is now (the query kept, so a shared
 *                `/mistwood?seed=…` opens where it was left); /<id>/readme, to its README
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
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** What this deploy publishes: each file at its hashed path, and where each experiment's page and README are. */
interface Built {
  objects: Map<string, Obj>;
  pageOf: Map<string, string>;
  readmeOf: Map<string, string>;
  /** each experiment's hashed assets folder (`/~/a/<id>/<hash>/`), or empty */
  assetsOf: Map<string, string>;
  index: string;
}
let built: Built | null = null;

function build(): Built {
  if (built) return built;
  const objects = new Map<string, Obj>();
  const html = (body: string) => Buffer.from(body);
  const app = readFileSync(here('app.js'));
  const appPath = `/~/a/${hash(app)}.js`;
  objects.set(appPath, { body: app, type: 'application/javascript; charset=utf-8' });
  const pageOf = new Map<string, string>();
  const readmeOf = new Map<string, string>();
  const assetsOf = new Map<string, string>();
  const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2', ttf: 'font/ttf', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', mp3: 'audio/mpeg', mp4: 'video/mp4', m4s: 'video/iso.segment', m3u8: 'application/vnd.apple.mpegurl', pdf: 'application/pdf', json: 'application/json', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', bin: 'application/octet-stream' };
  for (const e of EXPERIMENTS) {
    // (the experiment's assets, if it has a folder of them: one hash for the set)
    let assets = '';
    const dir = here(`static/${e.id}`);
    if (existsSync(dir)) {
      const files = readdirSync(dir).filter((f) => TYPES[f.split('.').pop() ?? '']).sort().map((f) => [f, readFileSync(join(dir, f))] as const);
      assets = `/~/a/${e.id}/${hash(Buffer.concat(files.map(([, b]) => b)))}/`;
      for (const [f, b] of files) objects.set(assets + f, { body: b, type: TYPES[f.split('.').pop()!] });
    }
    assetsOf.set(e.id, assets);
    // (its address shown as the stable `/<id>?…`, not the hashed path it was served from: a reload
    // then asks for the experiment as it is now, not this deploy's copy forever)
    const stable = `<script>history.replaceState(null, '', '/${e.id}' + location.search + location.hash)</script>`;
    const page = html(
      readFileSync(here(e.page), 'utf8')
        .replace('{{app}}', appPath)
        .replace(/\{\{assets\}\}/g, assets)
        .replace('{{readme}}', `/${e.id}/readme`)
        .replace('<head>', `<head>\n${stable}`),
    );
    const p = `/~/e/${e.id}/${hash(page)}/`;
    objects.set(p, { body: page, type: 'text/html; charset=utf-8' });
    pageOf.set(e.id, p);
  }
  for (const e of EXPERIMENTS) {
    if (!existsSync(here(e.readme))) continue;
    // (its pictures, the whole set, if it registers views: static/<id>/views.json, written by views.mjs)
    const vj = here(`static/${e.id}/views.json`), views = existsSync(vj) ? (JSON.parse(readFileSync(vj, 'utf8')) as ViewGroup[]) : [];
    const doc = html(readmePage(e, readFileSync(here(e.readme), 'utf8'), pageOf.get(e.id)!, assetsOf.get(e.id) ?? '', views));
    const p = `/~/r/${e.id}/${hash(doc)}/`;
    objects.set(p, { body: doc, type: 'text/html; charset=utf-8' });
    readmeOf.set(e.id, p);
  }
  built = { objects, pageOf, readmeOf, assetsOf, index: '' };
  built.index = indexPage(built);
  return built;
}

// ─── the look: raw, pixel, minimal — a monospace page, a pixel face for names, hairlines, no
// rounding, no shadow; the experiments themselves the only images
const HEAD = (title: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Silkscreen&display=swap" rel="stylesheet">
<style>
  :root { --paper: #f1f0eb; --ink: #121211; --soft: #6e6d67; --rule: #121211; --faint: #d9d8d1; }
  @media (prefers-color-scheme: dark) { :root { --paper: #0f0f0e; --ink: #e9e7e0; --soft: #8d8b84; --rule: #e9e7e0; --faint: #262624; } }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 13px/1.6 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    padding: max(18px, env(safe-area-inset-top)) 16px max(32px, env(safe-area-inset-bottom)); }
  a { color: inherit; text-underline-offset: 3px; }
  .px { font-family: "Silkscreen", ui-monospace, monospace; font-weight: normal; letter-spacing: .02em; }
  .bar { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; border-bottom: 1px solid var(--rule); padding-bottom: 8px; }
  .bar a { text-decoration: none; }
  .bar a:hover { background: var(--ink); color: var(--paper); }
  .muted { color: var(--soft); }
</style>`;

function card(e: Experiment, b: Built): string {
  const page = b.pageOf.get(e.id)!;
  const readme = b.readmeOf.get(e.id);
  // (each preset a toggle: it shows that configuration in the card's live preview; `open` goes to whichever is chosen,
  // the experiment as it is when none is)
  const presets = e.presets.map((s) => `<button type="button" class="preset" aria-pressed="false" data-preview="${esc(page)}?preview${s.query ? `&amp;${esc(s.query)}` : ''}" data-open="${esc(page)}${s.query ? `?${esc(s.query)}` : ''}">${esc(s.label)}</button>`).join('');
  return `<article class="card" data-preview="${esc(page)}?${esc(e.preview)}" data-open="${esc(page)}">
  <a class="live" href="${page}" aria-label="${esc(e.title)}"><iframe data-src="${page}?${esc(e.preview)}" title="${esc(e.title)} (preview)" tabindex="-1" aria-hidden="true"></iframe><span class="idle px">${esc(e.title)}</span></a>
  <div class="meta">
    <div class="name"><a class="px" href="${page}">${esc(e.title)}</a>${(e.tags ?? []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}${readme ? `<a href="${readme}">readme</a>` : ''}</div>
    <p class="muted">${esc(e.blurb)}</p>
    ${presets ? `<div class="presets" role="group" aria-label="${esc(e.title)} previews">${presets}</div>` : ''}
    <a class="open" href="${page}">open <span class="chosen"></span>&rarr;</a>
  </div>
</article>`;
}

function indexPage(b: Built): string {
  const body = groups()
    .map((g) => `<section><h2 class="px">${esc(g.name)} <span class="muted">${g.experiments.length}</span></h2><div class="grid">${g.experiments.map((e) => card(e, b)).join('')}</div></section>`)
    .join('');
  return `${HEAD('Lab')}
<style>
  header, section { max-width: 1180px; margin: 0 auto; }
  h1 { font-size: 22px; margin: 0; }
  section { margin-top: 26px; }
  h2 { font-size: 13px; margin: 0 0 12px; text-transform: uppercase; }
  .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); }
  .card { border: 1px solid var(--rule); display: flex; flex-direction: column; }
  .live { position: relative; display: block; aspect-ratio: 4 / 5; overflow: hidden; background: var(--faint); border-bottom: 1px solid var(--rule); }
  .live iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; pointer-events: none; image-rendering: pixelated; }
  .live .idle { position: absolute; inset: 0; display: grid; place-items: center; color: var(--soft); font-size: 12px; }
  .live.on .idle { display: none; }
  .meta { padding: 10px 10px 12px; }
  .name { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .name .px { font-size: 15px; text-decoration: none; }
  .meta p { margin: 4px 0 8px; }
  .tag { font: 10px ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; border: 1px solid currentColor; border-radius: 8px; padding: 0 5px; margin-left: 6px; opacity: .6; }
  .presets { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
  .preset { font: inherit; font-size: 12px; color: var(--ink); background: none; border: 1px solid var(--rule); padding: 2px 6px; cursor: pointer; white-space: nowrap; }
  .preset:hover { border-color: var(--ink); }
  .preset[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
  .preset:focus-visible, .open:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
  .open { display: inline-block; text-decoration: none; border: 1px solid var(--ink); padding: 2px 8px; }
  .open:hover, .name a:hover { background: var(--ink); color: var(--paper); }
  .open .chosen:not(:empty)::after { content: ' '; }
</style>
</head>
<body>
<header class="bar"><h1 class="px">Lab</h1><span class="muted">3d / gl experiments · ${EXPERIMENTS.length}</span></header>
${body}
<script>
  // each preview is the experiment itself, running — so only those in view run (a phone allows
  // only a few GL contexts at once): started as one comes into view, stopped a little after it goes
  const frames = [...document.querySelectorAll('.live iframe')];
  const stop = new Map();
  const io = new IntersectionObserver((seen) => {
    for (const s of seen) {
      const f = s.target;
      clearTimeout(stop.get(f));
      if (s.isIntersecting) {
        if (!f.src) { f.src = f.dataset.src; f.parentElement.classList.add('on'); }
      } else if (f.src) {
        stop.set(f, setTimeout(() => { f.removeAttribute('src'); f.parentElement.classList.remove('on'); }, 3000));
      }
    }
  }, { rootMargin: '120px' });
  frames.forEach((f) => io.observe(f));
  // (a preset shows its configuration in the card's preview, and is what open opens; chosen again, back to the card's own)
  document.querySelectorAll('.card').forEach((card) => {
    const frame = card.querySelector('.live iframe'), live = card.querySelector('.live'), open = card.querySelector('.open'), chosen = card.querySelector('.chosen');
    const show = (b) => {
      card.querySelectorAll('.preset').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const src = b ? b.dataset.preview : card.dataset.preview, href = b ? b.dataset.open : card.dataset.open;
      frame.dataset.src = src;
      if (frame.getAttribute('src')) frame.src = src;
      live.href = href; open.href = href; chosen.textContent = b ? b.textContent : '';
    };
    card.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => show(b.getAttribute('aria-pressed') === 'true' ? null : b)));
  });
</script>
</body>
</html>`;
}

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
  const doc = markdown(src, { resolve: (p) => (assets && p.startsWith(`${e.id}/`) ? assets + p.slice(e.id.length + 1) : p) });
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
    const b = build();
    // (the lab's probes, one route for them all: client/squishy-lab/probes.ts)
    const pr = probe(path);
    if (pr) return text(pr.status, 'application/json; charset=utf-8', JSON.stringify(pr.body), 'no-store');
    if (path === '/' || path === '/index.html') return text(200, 'text/html; charset=utf-8', b.index, 'no-cache');
    if (path.startsWith('/~/')) {
      const o = b.objects.get(path);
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
    // (/<id>/a/<file>: one of its assets as it is now, a stable address for what the hashed one moves to each deploy)
    const as = /^\/([^/]+)\/a\/([\w.-]+)$/.exec(path);
    if (as && b.assetsOf.get(as[1]) && b.objects.has(b.assetsOf.get(as[1]) + as[2])) return { statusCode: 302, headers: { location: b.assetsOf.get(as[1])! + as[2], 'cache-control': 'no-store' }, body: '' };
    // (/<id>/readme: its README as it is now)
    const rd = /^\/([^/]+)\/readme\/?$/.exec(path);
    if (rd && b.readmeOf.has(rd[1])) return { statusCode: 302, headers: { location: b.readmeOf.get(rd[1])!, 'cache-control': 'no-store' }, body: '' };
    const id = path.replace(/^\/|\/$/g, '');
    const page = b.pageOf.get(id);
    if (page) {
      const q = event.rawQueryString ? `?${event.rawQueryString}` : '';
      return { statusCode: 302, headers: { location: `${page}${q}`, 'cache-control': 'no-store' }, body: '' };
    }
  } catch (err) {
    return text(500, 'text/plain; charset=utf-8', `lab: ${(err as Error).message}`, 'no-store');
  }
  return text(404, 'text/plain; charset=utf-8', 'not in this lab — the experiments are at /', 'no-store');
};
