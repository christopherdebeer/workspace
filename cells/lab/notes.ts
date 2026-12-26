import { CHART_CSS, CHART_JS, chart } from './chart';
import type { Experiment } from './experiments';
import { HEAD, esc } from './look';
import { markdown } from './md';

/**
 * An experiment's research notes as pages: every markdown file in its assets folder (`static/<id>/*.md`).
 *
 *   /<id>/notes          the list, newest first, under what stands now (`standing.md`)
 *   /<id>/notes/<name>   one note, its charts drawn (chart.ts), its pictures in it, its links to other notes kept here
 *   /<id>/a/<name>.md    the same note as it was written: the address to give to a program
 *
 * A dated note is named `YYYY-MM-DD-….md`; any other name is a living document, listed first. `standing.md`, if there is
 * one, is what the list opens with.
 */
export interface Note { name: string; title: string; date: string; line: string; charts: number }
const STANDING = 'standing';

const text = (md: string) => md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim();
/** What a note found, for the list: the first words of its summary, result or status section, or of the note itself. */
function lineOf(src: string): string {
  const parts = src.split(/^## /m), best = parts.slice(1).find((p) => /^(in short|summary|result|what (it|this) (found|shows)|findings|the answer|established)/i.test(p)) ?? parts[0];
  const body = best.split('\n').slice(1).filter((l) => l.trim() && !/^\s*[|#>`]|^\s*!\[/.test(l) && !/^\d{1,2} \w+ 20\d\d ·|^(Created|Date):/.test(l)).map((l) => text(l.replace(/^\s*[-*] /, '')));
  const s = body.find((l) => l.length > 30) ?? '';
  return s.length > 190 ? `${s.slice(0, 190).replace(/\s+\S*$/, '')} …` : s;
}
export function noteOf(file: string, src: string): Note {
  const name = file.replace(/\.md$/, ''), title = text(/^# (.+)$/m.exec(src)?.[1] ?? name).replace(/\s*(·|—)\s*(\d{1,2} \w+ 20\d\d|20\d\d-\d\d-\d\d)$/, '').replace(/^\w+ \d+, 20\d\d · /, '');
  return { name, title, date: /^\d{4}-\d\d-\d\d/.exec(name)?.[0] ?? '', line: lineOf(src), charts: (src.match(/^```chart/gm) ?? []).length + new Set([...src.matchAll(/\]\((\S+?\.(?:png|jpg))\)/g)].map((m) => m[1])).size };
}
const byDate = (a: Note, b: Note) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name < b.name ? -1 : 1);
const day = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Kept up to date');

const CSS = `<style>
  .bar, main { max-width: 74ch; margin: 0 auto; } main { padding-top: 6px; }
  h1 { font-size: 22px; line-height: 1.3; margin: 20px 0 6px; } h2 { font-size: 15px; margin: 32px 0 8px; padding-top: 10px; border-top: 1px solid var(--rule); } h3, h4 { font-size: 13px; margin: 22px 0 6px; }
  ul, ol { padding-left: 2.2ch; } li { margin: 4px 0; } li::marker { color: var(--soft); }
  p, li, td { overflow-wrap: anywhere; } code { background: var(--faint); padding: 0 .3ch; }
  pre { border: 1px solid var(--rule); padding: 10px; overflow-x: auto; } pre code { background: none; padding: 0; }
  table { border-collapse: collapse; margin: 10px 0; display: block; overflow-x: auto; } th, td { border: 1px solid var(--faint); padding: 4px 8px; text-align: left; vertical-align: top; min-width: 5ch; } td { font-variant-numeric: tabular-nums; } td, th { overflow-wrap: normal; }
  img { max-width: 100%; height: auto; background: #fff; } .gallery { display: grid; gap: 12px; margin: 14px 0; } .gallery figure { margin: 0; } .gallery figcaption { font-size: 11px; color: var(--soft); }
  nav.toc { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 10px 0 0; font-size: 12px; } nav.toc a { color: var(--soft); }
  .ends { display: flex; justify-content: space-between; gap: 16px; border-top: 1px solid var(--rule); margin-top: 34px; padding-top: 10px; font-size: 12px; } .ends a { max-width: 48%; }
  .list { list-style: none; padding: 0; } .list li { margin: 0; border-top: 1px solid var(--faint); } .list a { display: block; padding: 10px 0; text-decoration: none; } .list a:hover b { text-decoration: underline; } .list span { display: block; color: var(--soft); font-size: 12px; } .list small { color: var(--soft); }
  #find { font: inherit; font-size: 16px; width: 100%; padding: 8px 10px; color: inherit; background: none; border: 1px solid var(--rule); border-radius: 0; margin: 8px 0; }
${CHART_CSS}</style>
</head>`;

/** a link to one of this experiment's notes, as written, made a link to its page */
export const toNotes = (id: string, has: (name: string) => boolean) => (href: string) => {
  const m = new RegExp(`^(?:/${id}/a/|\\./)?([\\w.-]+)\\.md(#.*)?$`).exec(href);
  return m && has(m[1]) ? `/${id}/notes/${m[1]}${m[2] ?? ''}` : href;
};
/** a note's source as a page's body */
function render(id: string, src: string, has: (name: string) => boolean) {
  return markdown(src, { link: toNotes(id, has), resolve: (p) => (/^[\w.-]+$/.test(p) ? `/${id}/a/${p}` : p), fence: (w, body) => (w === 'chart' ? chart(body) : null) });
}

export function notePage(e: Experiment, note: Note, src: string, all: Note[]): string {
  const doc = render(e.id, src, (n) => all.some((x) => x.name === n));
  // (pictures it only links to are shown too, at its end)
  const shown = new Set([...src.matchAll(/!\[[^\]]*\]\((\S+?)\)/g)].map((m) => m[1]));
  const linked = new Map([...src.matchAll(/(?<!!)\[([^\]]+)\]\((\/[\w/.-]+\.(?:png|jpg))\)/g)].filter((m) => !shown.has(m[2])).map((m) => [m[2], m[1]]));
  const order = all.filter((n) => n.date).sort(byDate), i = order.findIndex((n) => n.name === note.name), older = i < 0 ? undefined : order[i + 1], newer = i < 0 ? undefined : order[i - 1];
  const toc = doc.headings.filter((h) => h.level === 2).map((h) => `<a href="#${h.id}">${esc(h.text.replace(/`/g, ''))}</a>`).join('');
  return `${HEAD(`${note.title} · ${e.title}`)}
${CSS}
<body>
<header class="bar"><a class="px" href="/${e.id}/notes">&larr; notes</a><a href="/${e.id}/a/${esc(note.name)}.md">as written</a><a href="/${e.id}">open &rarr;</a></header>
<main>
${toc ? `<nav class="toc">${toc}</nav>` : ''}
${doc.html}
${linked.size ? `<h2>Pictures</h2><div class="gallery">${[...linked].map(([p, alt]) => `<figure><a href="${esc(p)}"><img src="${esc(p)}" alt="${esc(text(alt))}" loading="lazy"></a><figcaption>${esc(text(alt))}</figcaption></figure>`).join('')}</div>` : ''}
<nav class="ends">${older ? `<a href="/${e.id}/notes/${esc(older.name)}">&larr; ${esc(older.title)}</a>` : '<span></span>'}${newer ? `<a href="/${e.id}/notes/${esc(newer.name)}">${esc(newer.title)} &rarr;</a>` : ''}</nav>
</main>
<script>${CHART_JS}</script>
</body>
</html>`;
}

export function notesPage(e: Experiment, all: Note[], standing?: string): string {
  const list = all.filter((n) => n.name !== STANDING).sort((a, b) => (!a.date !== !b.date ? (a.date ? 1 : -1) : byDate(a, b)));
  const days = [...new Set(list.map((n) => n.date))];
  const item = (n: Note) => `<li><a href="/${e.id}/notes/${esc(n.name)}"><b>${esc(n.title)}</b>${n.charts ? ` <small>· ${n.charts === 1 ? 'a figure' : `${n.charts} figures`}</small>` : ''}${n.line ? `<span>${esc(n.line)}</span>` : ''}</a></li>`;
  const top = standing ? render(e.id, standing, (n) => all.some((x) => x.name === n)).html : `<h1>${esc(e.title)}: research notes</h1>`;
  return `${HEAD(`Research notes · ${e.title}`)}
${CSS}
<body>
<header class="bar"><a class="px" href="/">&larr; lab</a><a href="/${e.id}">open ${esc(e.title.split(' ·')[0])} &rarr;</a></header>
<main>
${top}
<h2>All notes (${list.length})</h2>
<input id="find" type="search" placeholder="find a note" aria-label="Find a note">
${days.map((d) => `<section class="day"><h3>${day(d)}</h3><ul class="list">${list.filter((n) => n.date === d).map(item).join('')}</ul></section>`).join('\n')}
</main>
<script>${CHART_JS}
const f = document.getElementById('find'), go = () => { const w = f.value.toLowerCase().split(/\\s+/).filter(Boolean);
  for (const s of document.querySelectorAll('.day')) { let any = false; for (const li of s.querySelectorAll('li')) { const on = w.every((x) => li.textContent.toLowerCase().includes(x)); li.hidden = !on; any = any || on; } s.hidden = !any; } };
f.addEventListener('input', go); go();</script>
</body>
</html>`;
}
