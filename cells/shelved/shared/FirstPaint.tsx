/**
 * What the page looks like before any data has arrived.
 *
 * The server renders exactly this, and the client renders exactly this until
 * its first load resolves — which is what makes hydration clean. It is not a
 * skeleton: these are the REAL components, given empty data and inert
 * handlers. React does not serialise event handlers, so a no-op `onClick`
 * produces byte-identical markup to the live one.
 *
 * They are told they are PENDING, though, which the first cut got wrong. Empty
 * data reused the empty states, so a shelf that had not loaded and a shelf with
 * nothing on it looked the same — and the copy asserts the second ("No books in
 * this category yet") at the moment we know least. A reader with books was
 * briefly told, in confident prose, that they had none. Same shapes, different
 * filling: rails and panels hold placeholders and say what is happening.
 *
 * Deliberately NOT personalised. Nothing here depends on who is asking, so the
 * response is identical for every visitor and safe to cache at the edge — the
 * alternative, server-rendering the caller's own shelf, makes every page
 * private and one mis-set cache header away from showing one reader's books to
 * the next. Personal content arrives on the client, a beat later, where it
 * belongs.
 */
import * as React from 'react';
import { ThemeProvider } from './styled';
import { GlobalStyle, theme } from './theme';
import { Page, Shell } from './components/Layout';
import { BrandNav } from './components/BrandNav';
import { Discover } from './components/Discover';
import { ShelfHeader } from './components/ShelfHeader';
import { EmptyShelf } from './components/EmptyShelf';

export type ShelvedView = 'discover' | 'shelf' | 'groups';

/** The view a path lands on, resolved the same way on both sides of the wire. */
export function viewForPath(pathname: string): ShelvedView {
  if (pathname === '/shelf') return 'shelf';
  if (/^\/(groups|join|readers?)(\/|$)/.test(pathname)) return 'groups';
  return 'discover';
}

const noop = (): void => undefined;
const noopAsync = async (): Promise<void> => undefined;

/**
 * The part inside the app frame. Split out because `App` renders its own
 * `ThemeProvider / GlobalStyle / Page / Shell / BrandNav` and would otherwise
 * nest a second copy — which is precisely the markup difference hydration
 * complains about. App renders this body inside its frame; the server renders
 * `FirstPaint`, which is the same body inside an identical frame.
 */
export function FirstPaintBody({ view }: { view: ShelvedView }): React.JSX.Element {
  if (view === 'shelf') {
    return (
      <>
        <ShelfHeader onAdd={noop} />
        <EmptyShelf authed={false} pending />
      </>
    );
  }
  // Groups are private, so there is nothing to draw of them until we know who
  // is looking; the front page's frame says the same thing for both.
  return <Discover books={[]} ratings={[]} grouped="none" authed={false} pending onSignIn={noop} onAdd={noop} onGroups={noop} onOpenBook={noop} onViewReader={noop} onLookupIsbn={noopAsync} />;
}

/** The whole page as the server sends it. Must match `App`'s first render. */
export function FirstPaint({ view }: { view: ShelvedView }): React.JSX.Element {
  return (
    <ThemeProvider theme={theme}>
      <GlobalStyle />
      <Page>
        <Shell>
          <BrandNav
            view={view}
            authed={false}
            onBrowse={noop}
            onShelf={noop}
            onGroups={noop}
            onSignIn={noop}
          />
          <FirstPaintBody view={view} />
        </Shell>
      </Page>
    </ThemeProvider>
  );
}
