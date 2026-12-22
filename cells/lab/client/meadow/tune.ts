/**
 * The panel under the page's name: tap "meadow" for the hour, the exposure, the tilt and the sound, tap it again to put it away.
 * (`?tune` opens with it.) What is set is kept in the address, to share or go back to.
 */
export interface Knob {
  /** its name in the address, and on the panel */
  key: string; label: string;
  min: number; max: number; step: number;
  /** where it is, and where it goes back to */
  value: number; home: number;
  say: (v: number) => string;
  set: (v: number) => void;
  /** places along it with a name: tapped, it goes there */
  marks?: [string, number][];
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag); e.className = cls; e.textContent = text; return e;
};

export function createTune(knobs: Knob[], opts: { open: boolean; below?: HTMLElement | null }) {
  const button = document.getElementById('title') as HTMLButtonElement | null;
  const panel = el('div', 'tune'), back = el('button', 'tune-back', 'as it was');
  panel.id = 'tune'; panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', 'Time, light, tilt and sound');
  back.type = 'button';
  const keep = (edit: (q: URLSearchParams) => void) => {
    const q = new URLSearchParams(location.search); edit(q);
    const s = q.toString().replace(/=(?=&|$)/g, '');
    history.replaceState(null, '', location.pathname + (s && `?${s}`));
  };
  const rows = knobs.map((k) => {
    const row = el('div', 'tune-row'), label = el('label', '', k.label), out = el('output'), input = el('input');
    label.htmlFor = input.id = `tune-${k.key}`; out.htmlFor.add(input.id);
    Object.assign(input, { type: 'range', min: String(k.min), max: String(k.max), step: String(k.step) });
    input.value = String(k.value);
    row.append(label, out, input);
    const marks = (k.marks ?? []).map(([name, at]) => {
      const b = el('button', '', name); b.type = 'button';
      b.addEventListener('click', () => go(at));
      return { b, at };
    });
    if (marks.length) { const m = el('div', 'tune-marks'); m.append(...marks.map((x) => x.b)); row.append(m); }
    const show = () => {
      const v = Number(input.value), t = (v - k.min) / (k.max - k.min);
      out.textContent = k.say(v); input.setAttribute('aria-valuetext', k.say(v)); input.style.setProperty('--at', `calc(${t * 100}% + ${8 - t * 16}px)`);
      for (const { b, at } of marks) b.classList.toggle('on', Math.abs(v - at) < k.step / 2);
      back.classList.toggle('on', rows?.some((r) => r.moved()) ?? false);
    };
    const go = (v: number) => {
      input.value = String(v); k.set(Number(input.value)); show();
      keep((q) => moved() ? q.set(k.key, input.value) : q.delete(k.key));
    };
    const moved = () => Math.abs(Number(input.value) - k.home) > k.step / 2;
    input.addEventListener('input', () => go(Number(input.value)));
    panel.append(row);
    return { show, moved, home: () => go(k.home) };
  });
  panel.append(back);
  back.addEventListener('click', () => { for (const r of rows) r.home(); });
  for (const r of rows) r.show();

  let open = false;
  const toggle = (on = !open) => {
    open = on;
    if (on && opts.below && !opts.below.hidden) panel.style.top = `${opts.below.getBoundingClientRect().bottom + 8}px`;
    panel.classList.toggle('open', on); panel.inert = !on; button?.setAttribute('aria-expanded', String(on));
    if (!on && new URLSearchParams(location.search).has('tune')) keep((q) => q.delete('tune'));
  };
  panel.inert = true;
  document.body.append(panel);
  button?.setAttribute('aria-controls', panel.id);
  button?.addEventListener('click', () => toggle());
  window.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') { toggle(false); button?.focus(); e.stopImmediatePropagation(); } }, true);
  if (opts.open) toggle(true);
  return { toggle };
}
