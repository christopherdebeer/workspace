/**
 * cell-docs-plan — the pure half of ADR-0102: a markdown file into the document
 * fact and section facts that index it, and the difference between two versions
 * of it. No I/O; `cell-docs.ts` gathers and writes.
 *
 * Sections are keyed by HEADING, not by position. Lit's blocks are numbered, so
 * inserting one renumbers and rewrites every block after it; here an insertion
 * is one write, and a renamed heading is one key retired in favour of another.
 */
import { contentHash } from '../../platform/runtime/content-hash';

/** Bump when a change here should re-project documents whose bytes did not move. */
export const SPLITTER_VERSION = 1;
/** Kept under the embedder's 8,000-character cap, with room for the title. */
export const SECTION_MAX_CHARS = 7000;
const SUMMARY_MAX = 240;
const OUTLINE_MAX = 1500;
/** Slug of whatever comes before the first heading under the document's title. */
export const TOP = '_top';

export const CELL_DOC_TYPE = 'cell-doc';
export const CELL_DOC_SECTION_TYPE = 'cell-doc-section';

export const cellDocPrefix = (cellId: string): string => `file/cells/${cellId}/src/`;
export const cellDocKey = (cellId: string, path: string): string => `${cellDocPrefix(cellId)}${path}`;

/** What the document fact remembers of each section it wrote, for the next diff. */
export interface SectionRef {
  /** Key tail under the document: a heading slug, `<slug>/2` for a continuation. */
  slug: string;
  heading: string;
  /** Hash of the whole section fact's text (title and content). */
  sha: string;
  /** Hash of the text below the heading: how a renamed section is recognised. */
  body: string;
}

export interface Section extends SectionRef {
  title: string;
  content: string;
}

export interface PlannedDoc {
  title: string;
  summary: string;
  outline: string;
  /** Link targets as written (path or URL, no anchor); resolved by the caller. */
  links: string[];
  sections: Section[];
}

/** A heading's slug. Same rule as the lab's own pages (`cells/lab/md.ts`), so `#<slug>` opens there too. */
export const slugOf = (heading: string): string =>
  heading.toLowerCase().replace(/`/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);

/** Inline markdown down to its words. */
const plain = (md: string): string =>
  md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** A `chart` fence is numbers for a renderer. Keep what it says, drop the series. */
function chartWords(body: string): string {
  try {
    const c = JSON.parse(body) as Record<string, unknown>;
    const words = [c.title, c.note].filter((v): v is string => typeof v === 'string' && !!v.trim());
    return words.length ? `(Chart: ${words.join('. ')})` : '(Chart)';
  } catch {
    return '(Chart)';
  }
}

interface RawSection {
  level: number;
  heading: string;
  body: string;
}

/** Split at headings of level 1–3 outside code fences; deeper headings stay in the text. */
function splitRaw(md: string): RawSection[] {
  const out: RawSection[] = [{ level: 0, heading: '', body: '' }];
  let fence: { mark: string; chart: boolean; lines: string[] } | null = null;
  const add = (line: string): void => {
    out[out.length - 1].body += `${line}\n`;
  };
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      const closes = !!close && close[1][0] === fence.mark[0] && close[1].length >= fence.mark.length;
      if (fence.chart) {
        if (closes) add(chartWords(fence.lines.join('\n')));
        else fence.lines.push(line);
      } else add(line);
      if (closes) fence = null;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
    if (open) {
      fence = { mark: open[1], chart: open[2] === 'chart', lines: [] };
      if (!fence.chart) add(line);
      continue;
    }
    const h = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) out.push({ level: h[1].length, heading: plain(h[2]), body: '' });
    else add(line);
  }
  // An unclosed chart fence still says something; don't lose it.
  if (fence?.chart) add(chartWords(fence.lines.join('\n')));
  return out.map((s) => ({ ...s, body: s.body.trim() }));
}

/** Cut long text at paragraph breaks, then lines, then anywhere: never over `max`. */
export function splitLong(text: string, max = SECTION_MAX_CHARS): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = '';
  const flush = (): void => {
    if (cur.trim()) out.push(cur.trim());
    cur = '';
  };
  const take = (piece: string, sep: string, finer: ((p: string) => void) | null): void => {
    if (piece.length > max) {
      flush();
      if (finer) return finer(piece);
      for (let i = 0; i < piece.length; i += max) out.push(piece.slice(i, i + max));
      return;
    }
    if (cur && cur.length + sep.length + piece.length > max) flush();
    cur += (cur ? sep : '') + piece;
  };
  const byLine = (para: string): void => {
    for (const line of para.split('\n')) take(line, '\n', null);
    flush();
  };
  for (const para of text.split(/\n{2,}/)) take(para, '\n\n', byLine);
  flush();
  return out;
}

const FINDING = /^(in short|summary|results?\b|what (it|this) (found|shows)|findings|the answer|established)/i;

/** One line on what the note says: its summary or result section if it has one, else its opening. */
function summaryOf(raw: RawSection[]): string {
  const best = raw.find((s) => FINDING.test(s.heading) && s.body) ?? raw.find((s) => s.body);
  if (!best) return '';
  let fenced = false;
  for (const line of best.body.split(/\n{2,}|\n(?=\s*[-*] )/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || /^\s*([|#>]|!\[|```|~~~|\(Chart|(Created|Date):)/.test(line)) continue;
    const t = plain(line.replace(/^\s*[-*] /, ''));
    if (t.length > 30) return t.length > SUMMARY_MAX ? `${t.slice(0, SUMMARY_MAX).replace(/\s+\S*$/, '')} …` : t;
  }
  return '';
}

/** Folders that say where a file is kept, not what it is about. */
const PLUMBING = new Set(['static', 'docs', 'src', 'devtools', 'notes', 'client', 'lib']);

/** The document's title, led by its folder when that names the subject ("simcap · Bet 16"). */
function titleOf(path: string, raw: RawSection[]): string {
  const segs = path.split('/');
  const file = segs[segs.length - 1].replace(/\.md$/i, '');
  const title = raw.find((s) => s.level === 1)?.heading || file.replace(/[-_]+/g, ' ');
  const folder = segs.length > 1 ? segs[segs.length - 2] : '';
  const known = !folder || PLUMBING.has(folder) || title.toLowerCase().includes(folder.toLowerCase());
  return known ? title : `${folder} · ${title}`;
}

/** Every link to a markdown file, as written, without its anchor. */
function linksOf(md: string): string[] {
  const out = new Set<string>();
  for (const m of md.matchAll(/\]\(\s*<?([^)\s>]+)/g)) {
    const href = m[1].split('#')[0];
    if (/\.md$/i.test(href) && !/^[a-z][a-z0-9+.-]*:/i.test(href)) out.add(href);
  }
  return [...out];
}

/** A markdown file as the facts that index it. Deterministic: same bytes, same plan. */
export function planCellDoc(path: string, md: string): PlannedDoc {
  const raw = splitRaw(md);
  const docTitle = titleOf(path, raw);
  const used = new Set<string>();
  const unique = (slug: string): string => {
    let s = slug;
    for (let n = 2; used.has(s); n++) s = `${slug}-${n}`;
    used.add(s);
    return s;
  };
  const sections: Section[] = [];
  const headings: string[] = [];
  const trail: string[] = [];
  let titled = false;
  for (const s of raw) {
    const isTitle = s.level === 1 && !titled;
    if (isTitle) titled = true;
    if (s.level > 0 && !isTitle) {
      trail.length = s.level - 1;
      trail[s.level - 1] = s.heading;
      headings.push(s.heading);
    } else trail.length = 0;
    // A heading with nothing under it is a label: it lives on in its children's titles.
    if (!s.body) continue;
    const slug = unique(s.level === 0 || isTitle ? TOP : slugOf(s.heading) || 'section');
    const title = [docTitle, ...trail.filter(Boolean)].join(' › ');
    splitLong(s.body).forEach((content, i) => {
      sections.push({
        slug: i ? `${slug}/${i + 1}` : slug,
        heading: s.level === 0 || isTitle ? '' : s.heading,
        title,
        content,
        sha: contentHash(`${title}\n${content}`),
        body: contentHash(content),
      });
    });
  }
  const outline = headings.join(' · ');
  return {
    title: docTitle,
    summary: summaryOf(raw),
    outline: outline.length > OUTLINE_MAX ? `${outline.slice(0, OUTLINE_MAX)} …` : outline,
    links: linksOf(md),
    sections,
  };
}

export interface SectionDiff {
  write: Section[];
  /** Sections gone from the document; `by` is where the same text lives now, if it does. */
  retire: Array<{ slug: string; by: string | null }>;
}

/** What turns the sections last written into the sections wanted now. */
export function diffSections(before: SectionRef[], after: Section[]): SectionDiff {
  const had = new Map(before.map((s) => [s.slug, s]));
  const want = new Map(after.map((s) => [s.slug, s]));
  const arrivals = after.filter((s) => !had.has(s.slug));
  const claimed = new Set<string>();
  return {
    write: after.filter((s) => had.get(s.slug)?.sha !== s.sha),
    retire: before
      .filter((s) => !want.has(s.slug))
      .map((s) => {
        const to = arrivals.find((a) => a.body === s.body && !claimed.has(a.slug));
        if (to) claimed.add(to.slug);
        return { slug: s.slug, by: to?.slug ?? null };
      }),
  };
}

/**
 * The captured documents a document links to. Relative links resolve against its
 * folder. A rooted link is a route of the cell's own site (`/simcap/a/x.md`) whose
 * mapping only the cell knows, so it counts only when one document has that name.
 */
export function resolveLinks(from: string, links: string[], paths: string[]): string[] {
  const all = new Set(paths);
  const byName = new Map<string, string[]>();
  for (const p of paths) {
    const name = p.slice(p.lastIndexOf('/') + 1);
    byName.set(name, [...(byName.get(name) ?? []), p]);
  }
  const out = new Set<string>();
  for (const href of links) {
    let to: string | undefined;
    if (href.startsWith('/')) {
      const named = byName.get(href.slice(href.lastIndexOf('/') + 1)) ?? [];
      if (named.length === 1) to = named[0];
    } else {
      const segs = from.split('/').slice(0, -1);
      for (const s of href.split('/')) {
        if (s === '..') segs.pop();
        else if (s && s !== '.') segs.push(s);
      }
      if (all.has(segs.join('/'))) to = segs.join('/');
    }
    if (to && to !== from) out.add(to);
  }
  return [...out].sort();
}
