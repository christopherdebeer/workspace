/** Who to go with, down among the plants: a row of names along the bottom of the screen, and the way back up. */
const CSS = `
#level { position: fixed; z-index: 5; left: 0; right: 0; bottom: max(10px, env(safe-area-inset-bottom)); display: flex; justify-content: center; gap: 2px; pointer-events: none; }
#level div { display: flex; max-width: calc(100vw - 16px); overflow-x: auto; scrollbar-width: none; border-radius: 22px; background: rgba(13,18,11,.6); box-shadow: 0 0 0 .5px rgba(233,239,227,.16); pointer-events: auto; }
#level button { flex: none; min-height: 44px; padding: 0 9px; border: 0; background: none; color: #e9efe3; font: inherit; font-size: 14px; opacity: .62; cursor: pointer; }
#level button.on { opacity: 1; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; }
#level button:first-child { padding-left: 16px; } #level button:last-child { padding-right: 16px; }
#level button:focus-visible { outline: 1px solid #e9efe3; outline-offset: -5px; border-radius: 20px; }
body.down #hint { bottom: calc(max(10px, env(safe-area-inset-bottom)) + 58px); }`;
export function createLevelBar(names: string[], pick: (name: string) => void, leave: () => void, enter: () => void) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const bar = document.createElement('nav'), row = document.createElement('div'); bar.id = 'level'; bar.setAttribute('aria-label', 'Who to go with');
  const button = (text: string, act: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', act); row.append(b); return b; };
  const up = button('↑ above', () => (up.dataset.up ? enter : leave)());
  const who = names.map((n) => ({ n, b: button(n, () => pick(n)) }));
  bar.append(row); document.body.append(bar);
  return {
    /** who it is with (null: nobody, seen from above) */
    show(name: string | null) {
      for (const w of who) { w.b.classList.toggle('on', w.n === name); w.b.hidden = name === null; w.b.setAttribute('aria-pressed', String(w.n === name)); }
      up.textContent = name === null ? '↓ down among the plants' : '↑ above'; if (name === null) up.dataset.up = '1'; else delete up.dataset.up;
      document.body.classList.toggle('down', name !== null);
    },
  };
}
