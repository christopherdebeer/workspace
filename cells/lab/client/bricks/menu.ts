/**
 * What you see first: the builds you've kept, in a row, over a picture of one. Before you've chosen, that's the demo; tap a
 * build and it's that, as it stands, to look round. Then it can be opened, named or thrown away; or begin a new one.
 */
import { press } from '../blocks/bar';
import type { Kept } from './shelf';

export interface Goes {
  list(): Kept[];
  face(id: string): string | null;
  /** show this one behind it all (null: the demo) */
  choose(id: string | null): void;
  /** go and build: on the one that's chosen, or from nothing */
  open(): void; fresh(): void;
  rename(id: string, name: string): void; drop(id: string): void;
  /** what the demo is */
  about: string;
}
const many = (n: number) => `${n.toLocaleString('en-GB')} brick${n === 1 ? '' : 's'}`;
/** when that was, as you'd say it */
export function when(at: number, now = Date.now()): string {
  const day = (t: number) => { const d = new Date(t); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 864e5); }, ago = day(now) - day(at), d = new Date(at);
  return ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : ago < 7 ? d.toLocaleDateString('en-GB', { weekday: 'long' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
}

export class Menu {
  up = false; chosen: string | null = null;
  private q = <T extends HTMLElement>(s: string) => this.el.querySelector<T>(s)!; private sure = 0;
  constructor(private el: HTMLElement, private goes: Goes) {
    const name = this.q<HTMLInputElement>('#name'), keep = () => { if (this.chosen) { goes.rename(this.chosen, name.value); this.fill(); } };
    name.addEventListener('change', keep); name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); e.stopPropagation(); });
    press(this.q('#fresh'), () => goes.fresh()); press(this.q('#open'), () => goes.open());
    // (twice, to be sure: a build is a lot to lose)
    press(this.q('#drop'), () => { const now = performance.now(); if (now - this.sure > 3000) { this.sure = now; this.q('#drop').textContent = 'sure?'; setTimeout(() => this.calm(), 3000); return; } const id = this.chosen!; this.calm(); goes.drop(id); this.pick(null); });
  }
  private calm() { this.sure = -1e9; this.q('#drop').textContent = 'delete'; }
  /** up it comes, with this one chosen (it's what's showing already) */
  show(chosen: string | null) { this.up = true; this.chosen = chosen; document.body.classList.add('in-menu'); this.fill(); this.q('.card.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }
  away() { this.up = false; this.calm(); (document.activeElement as HTMLElement | null)?.blur?.(); document.body.classList.remove('in-menu'); }
  pick(id: string | null) { if (id === this.chosen && id) return this.goes.open(); this.calm(); this.chosen = id; this.fill(); this.goes.choose(id); }
  /** how much of the page it takes, above and below */
  get room(): [number, number] { return [this.q('header').getBoundingClientRect().bottom, innerHeight - this.q('.below').getBoundingClientRect().top]; }
  fill() {
    const list = this.goes.list(), on = list.find((b) => b.id === this.chosen), row = this.q('#shelf'), name = this.q<HTMLInputElement>('#name'); this.el.classList.toggle('one', !!on); this.el.classList.toggle('none', !list.length);
    if (on && document.activeElement !== name) name.value = on.name; this.q('#about').textContent = on ? `${many(on.count)} · ${when(on.at)}` : this.goes.about;
    const had = new Map([...row.children].map((c) => [(c as HTMLElement).dataset.id, c as HTMLElement]));
    row.replaceChildren(...list.map((b) => {
      let c = had.get(b.id); if (!c) { c = document.createElement('button'); c.className = 'card'; c.dataset.id = b.id; c.innerHTML = '<i></i><span></span>'; press(c, () => this.pick(b.id)); }
      const f = this.goes.face(b.id), i = c.firstElementChild as HTMLElement; i.style.backgroundImage = f ? `url(${f})` : ''; c.lastElementChild!.textContent = b.name; c.classList.toggle('on', b === on); c.setAttribute('aria-pressed', String(b === on)); c.setAttribute('aria-label', `${b.name}, ${many(b.count)}`); return c;
    }));
  }
}
