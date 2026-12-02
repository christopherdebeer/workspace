/**
 * The sheet beside the film: everything the production sheet holds, verbatim. This shot (every
 * column of its row, its generation step, the Bible entries that name it, and what the blockout
 * adds), the whole shot list (tap a shot to go to it), the generation plan, the Bible, the
 * references and the 2009 script.
 */
import { BIBLE, GENERATION, REFERENCES, SCRIPT, SHOT_LIST } from './sheet';
import { SHOTS, STARTS } from './shots';
import { CAMS } from './world';
import { REVISED, REVISIONS, revisionsFor, type Revision } from './revisions';
import { takesView } from './takesview';

export type Tab = 'shot' | 'takes' | 'list' | 'gen' | 'bible' | 'refs' | 'script' | 'rev';
export const TABS: [Tab, string][] = [['shot', 'This shot'], ['takes', 'Takes'], ['list', 'Shot list'], ['gen', 'Generation'], ['bible', 'Bible'], ['refs', 'References'], ['script', 'Script'], ['rev', 'Revisions']];

function h(tag: string, cls = '', text = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** text with any [words](https://…) made a link, everything else plain */
function rich(text: string): HTMLElement {
  const span = h('span');
  const re = /\[([^\]]+)\]\((https?:[^)\s]+)\)/g;
  let at = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    span.append(text.slice(at, m.index));
    const a = h('a', '', m[1]) as HTMLAnchorElement;
    a.href = m[2]; a.target = '_blank'; a.rel = 'noopener';
    span.append(a);
    at = m.index + m[0].length;
  }
  span.append(text.slice(at));
  return span;
}

/** the shot numbers a sentence names: "shot 22", "Shots 3, 14 and 24" */
function named(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\b[Ss]hots? (\d+(?:(?:, | and )\d+)*)/g)) for (const d of m[1].match(/\d+/g) ?? []) out.push(Number(d));
  return out;
}

function fields(rows: [string, string | number | null | undefined][]): HTMLElement {
  const dl = h('dl');
  for (const [k, v] of rows) {
    if (v === undefined) continue;
    dl.append(h('dt', '', k));
    const dd = h('dd');
    dd.append(rich(v === null || v === '' ? '—' : String(v)));
    dl.append(dd);
  }
  return dl;
}

const f2 = (v: number[]) => v.map((x) => x.toFixed(2)).join(', ');

export function mountPanel(root: HTMLElement, seek: (t: number) => void) {
  const head = h('div', 'head'), body = h('div', 'body');
  const close = h('button', 'close', 'Close');
  root.append(head, body);
  let tab: Tab = 'shot', current = -1, isOpen = false;
  const tabBtns = new Map<Tab, HTMLElement>();
  for (const [k, label] of TABS) {
    const b = h('button', '', label);
    b.onclick = () => show(k);
    tabBtns.set(k, b); head.append(b);
  }
  head.append(close);
  close.onclick = () => hide();

  const views = new Map<Tab, HTMLElement>();
  const listCards: HTMLElement[] = [];

  function shotView(i: number): HTMLElement {
    const s = SHOTS[i], r = s.row, v = h('div');
    v.append(h('h3', '', `Shot ${r.n} of ${SHOT_LIST.length}`));
    // (what the blockout changes in it first: the row below stays as the sheet has it)
    const revs = revisionsFor(r.n);
    if (revs.length) {
      v.append(h('h4', '', 'Revised by the blockout'));
      for (const x of revs) v.append(revCard(x, false));
      v.append(h('h4', '', 'The sheet’s row'));
    }
    v.append(fields([
      ['Setup', r.setup], ['Camera', r.camera], ['Secs', r.secs], ['Pass', r.pass], ['From', r.from],
      ['Shot?', r.done ? 'Yes' : 'Not yet'], ['What we see', r.see], ['Dialogue / sound', r.says], ['Notes', r.notes],
    ]));
    const gen = GENERATION.rows.find((g) => g.step === `Shot ${r.n}`) ?? (r.pass === 5 ? GENERATION.rows.find((g) => g.step === 'Rest') : undefined);
    if (gen) {
      v.append(h('h4', '', `Generation: ${gen.step}`));
      v.append(fields([['Pass', gen.pass], ['Item', gen.item], ['Builds on', gen.buildsOn], ['Notes', gen.notes], ['Done', gen.done ? 'Yes' : 'Not yet']]));
    }
    const bible = BIBLE.rows.filter((b) => named(`${b.description} ${b.continuity} ${b.avoid}`).includes(r.n));
    if (bible.length) {
      v.append(h('h4', '', 'Bible entries that name this shot'));
      v.append(fields(bible.map((b) => [b.element, b.continuity] as [string, string])));
    }
    if (s.cam !== 'BLACK') {
      const c = CAMS[s.cam];
      v.append(h('h4', '', 'In the blockout, not in the sheet'));
      v.append(fields([
        ['Lens', s.mm === s.bibleMm ? `${s.mm}mm (the Bible's rule for ${s.size.toLowerCase()})` : `${s.mm}mm (revised; the Bible's rule gives ${s.bibleMm}mm)`],
        ['Camera', s.camera === r.camera ? undefined : `${s.camera} (revised)`],
        ['Secs', s.secs === r.secs ? undefined : `${s.secs} (revised)`],
        ['Camera at', `${f2(c.eye)} m`], ['Looking at', `${f2(c.target)} m`],
        ['Axes', '+x the direction of travel, +y up, +z William’s window'],
      ]));
    }
    return v;
  }

  function revCard(x: Revision, full: boolean): HTMLElement {
    const card = h('div', 'card');
    card.append(h('h4', '', x.title));
    const rows: [string, string][] = [['Sheet', x.was], ['Blockout', x.now], ['Why', x.why]];
    if (full) rows.unshift(['Shots', x.shots.join(', ')]);
    card.append(fields(rows));
    if (full) {
      const go = h('p', 'go', `Go to shot ${x.shots[x.shots.length - 1]}`);
      go.onclick = () => seek(STARTS[x.shots[x.shots.length - 1] - 1] + 0.001);
      card.append(go);
    }
    return card;
  }

  function revView(): HTMLElement {
    const v = h('div');
    v.append(h('p', 'lead', REVISED
      ? 'What the blockout changes in the sheet, and what it measured. The film is playing these; Revised, at the top, plays the sheet as written.'
      : 'What the blockout would change in the sheet. The film is playing the sheet as written; As written, at the top, plays these.'));
    for (const x of REVISIONS) v.append(revCard(x, true));
    return v;
  }

  function listView(): HTMLElement {
    const v = h('div');
    v.append(h('p', 'lead', 'Every column of the Shot list. Tap a shot to go to it.'));
    SHOT_LIST.forEach((r, i) => {
      const card = h('div', 'card');
      const t = h('h4', 'go', `${r.n} · ${r.setup} · ${r.camera || 'post'} · ${r.secs}s`);
      t.onclick = () => seek(STARTS[i] + 0.001);
      card.append(t, fields([['Pass', r.pass], ['From', r.from], ['Shot?', r.done ? 'Yes' : 'Not yet'], ['What we see', r.see], ['Dialogue / sound', r.says], ['Notes', r.notes]]));
      listCards.push(card); v.append(card);
    });
    return v;
  }

  function genView(): HTMLElement {
    const v = h('div');
    v.append(h('p', 'lead', GENERATION.motto));
    for (const g of GENERATION.rows) {
      const card = h('div', 'card');
      card.append(h('h4', '', `${g.step} · pass ${g.pass} · ${g.item}`), fields([['Builds on', g.buildsOn], ['Notes', g.notes], ['Done', g.done ? 'Yes' : 'Not yet']]));
      v.append(card);
    }
    return v;
  }

  function bibleView(): HTMLElement {
    const v = h('div');
    v.append(h('p', 'lead', BIBLE.lead));
    for (const b of BIBLE.rows) {
      const card = h('div', 'card');
      card.append(h('h4', '', `${b.element} · ${b.type}`), fields([['Description', b.description], ['Continuity', b.continuity], ['Avoid', b.avoid]]));
      v.append(card);
    }
    return v;
  }

  function refsView(): HTMLElement {
    const v = h('div');
    for (const r of REFERENCES) {
      const card = h('div', 'card');
      card.append(h('h4', '', `${r.film} · ${r.year}`), fields([['Use', r.use], ['What it shares', r.shares], ['Where to look', r.where]]));
      v.append(card);
    }
    return v;
  }

  function scriptView(): HTMLElement {
    const v = h('div');
    v.append(h('pre', 'script', SCRIPT));
    return v;
  }

  function render() {
    for (const [k, b] of tabBtns) b.classList.toggle('on', k === tab);
    let v = views.get(tab);
    if (tab === 'shot') { v = shotView(Math.max(0, current)); views.set('shot', v); }
    else if (tab === 'takes') { v = takesView(SHOTS[Math.max(0, current)].row.n); views.set('takes', v); }
    else if (!v) {
      v = tab === 'list' ? listView() : tab === 'gen' ? genView() : tab === 'bible' ? bibleView() : tab === 'refs' ? refsView() : tab === 'rev' ? revView() : scriptView();
      views.set(tab, v);
    }
    body.replaceChildren(v);
    if (tab === 'list') mark(true);
    else body.scrollTop = 0;
  }
  function mark(scroll: boolean) {
    listCards.forEach((c, k) => c.classList.toggle('on', k === current));
    if (scroll && listCards[current]) listCards[current].scrollIntoView({ block: 'center' });
  }
  function show(t: Tab = tab) { tab = t; isOpen = true; root.hidden = false; document.body.classList.add('sheet-open'); render(); }
  function hide() { isOpen = false; root.hidden = true; document.body.classList.remove('sheet-open'); }

  return {
    show, hide,
    toggle: () => (isOpen ? hide() : show()),
    get open() { return isOpen; },
    /** the film moved to shot i */
    update(i: number) {
      if (i === current) return;
      const first = current < 0;
      current = i;
      if (!isOpen) return;
      if (tab === 'shot' || tab === 'takes') render();
      else if (tab === 'list') mark(first);
    },
  };
}
