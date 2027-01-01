/**
 * The colours, laid out to choose from: a sheet over the buttons, eight across, and any other you care to mix. It stays up
 * while you try a few; touching the build puts it away.
 */
import { press } from '../blocks/bar';
import { COLOURS, SHEET, anyColour, hexOf, isAny, nameOf } from './colours';

export interface Paints {
  /** the colour that's marked, or null (they come as they come); and those mixed for what's built already */
  now(): { colour: number | null; mixed: number[]; free: boolean };
  choose(colour: number | null): void;
  opened(): void;
}
export class Sheet {
  private el: HTMLElement;
  constructor(private button: HTMLElement, private p: Paints) {
    this.el = document.createElement('div'); this.el.id = 'paints'; this.el.hidden = true; this.el.setAttribute('role', 'group'); this.el.setAttribute('aria-label', 'colours'); button.parentElement!.before(this.el);
    const top = document.createElement('div'); top.className = 'top';
    top.innerHTML = '<button id="as-it-comes">any, as they come</button><label id="mix">mix your own<input type="color" value="#3a9a8f" aria-label="mix your own colour"></label>'; this.el.append(top);
    const grid = document.createElement('div'); grid.className = 'grid'; this.el.append(grid); for (const k of SHEET) grid.append(this.swatch(k));
    const own = document.createElement('div'); own.className = 'grid own'; this.el.append(own);
    press(top.querySelector('#as-it-comes'), () => { p.choose(null); this.show(); });
    const mix = top.querySelector('input')!; mix.addEventListener('input', () => { p.choose(anyColour(mix.value)); this.show(); });
    button.setAttribute('aria-expanded', 'false'); press(button, () => (this.up ? this.away() : this.open()));
  }
  get up() { return !this.el.hidden; }
  private swatch(k: number) {
    const b = document.createElement('button'); b.dataset.k = String(k); b.style.background = hexOf(k); b.title = nameOf(k); b.setAttribute('aria-label', nameOf(k));
    press(b, () => { this.p.choose(k); this.show(); }); return b;
  }
  open() { this.el.hidden = false; this.button.setAttribute('aria-expanded', 'true'); this.show(); this.p.opened(); }
  away() { if (this.el.hidden) return; this.el.hidden = true; this.button.setAttribute('aria-expanded', 'false'); }
  /** which one it is now, and any you've mixed */
  show() {
    const { colour, mixed, free } = this.p.now(), own = this.el.querySelector('.own')!; if (this.el.hidden) return;
    const want = mixed.slice(0, 8); if (colour !== null && isAny(colour) && !want.includes(colour)) want.unshift(colour);
    if (want.join() !== [...own.children].map((b) => (b as HTMLElement).dataset.k).join()) own.replaceChildren(...want.slice(0, 8).map((k) => this.swatch(k)));
    this.el.querySelectorAll<HTMLElement>('.grid button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.k) === colour)));
    const any = this.el.querySelector<HTMLElement>('#as-it-comes')!; any.hidden = !free; any.setAttribute('aria-pressed', String(colour === null));
  }
}
export const many = COLOURS.length;
