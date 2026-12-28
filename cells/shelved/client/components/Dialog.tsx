import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';

const Backdrop = styled.div`position: fixed; inset: 0; z-index: 30; display: grid; place-items: end center; background: rgba(40,33,29,.5);`;
const Sheet = styled.section`width: min(100%, 660px); max-height: 92svh; overflow: auto; overscroll-behavior: contain; padding: 14px 18px max(22px, env(safe-area-inset-bottom)); border-radius: 22px 22px 0 0; background: ${theme.paperRaised}; box-shadow: 0 -20px 60px rgba(0,0,0,.24); &:focus { outline: none; }`;
const Head = styled.div`position: sticky; top: -14px; z-index: 3; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 -18px 8px; padding: 4px 18px; background: ${theme.paperRaised};`;
const Title = styled.h2`margin: 0; font: 600 25px/1.1 ${theme.serif};`;
const Close = styled.button`width: 44px; height: 44px; margin: 0 -8px 0 auto; border: 0; background: none; color: ${theme.ink}; font-size: 28px; line-height: 1; cursor: pointer;`;

/**
 * Every pop-up: Escape and the backdrop close it, focus moves in and comes back
 * out, and the page behind stays still.
 *
 * Not a native modal `<dialog>`: that sits in the browser's top layer, above
 * the kernel's sign-in sheet, which can open from in here.
 */
export function Dialog({ label, title, onClose, children }: { label: string; title?: string; onClose: () => void; children: React.ReactNode }): React.JSX.Element {
  const ref = React.useRef<HTMLElement>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    const sheet = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheet.focus({ preventScroll: true });
    const key = (event: KeyboardEvent): void => {
      const active = document.activeElement;
      // Something else has the reader's attention, such as the sign-in sheet.
      if (active && active !== document.body && !sheet.contains(active)) return;
      if (event.key === 'Escape') { close.current(); return; }
      if (event.key !== 'Tab') return;
      const stops = Array.from(sheet.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href]'))
        // What is folded away cannot take focus, though its own heading can.
        .filter((el) => !(el as HTMLButtonElement).disabled && (el.tagName === 'SUMMARY' || !el.closest('details:not([open])')));
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (!stops.length || (active !== edge && active !== sheet && sheet.contains(active))) return;
      if (active === sheet && !event.shiftKey) return;
      event.preventDefault();
      (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <Backdrop onMouseDown={(event: React.MouseEvent) => { if (event.target === event.currentTarget) onClose(); }}>
      <Sheet ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <Head>{title ? <Title>{title}</Title> : null}<Close onClick={onClose} aria-label="Close">×</Close></Head>
        {children}
      </Sheet>
    </Backdrop>
  );
}
