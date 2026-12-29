import * as React from 'react';
import styled, { ThemeProvider } from '../shared/styled';
import { GlobalStyle, theme } from '../shared/theme';
import type { AddBookInput, Availability, AvailabilityNotification, BookCopy, DiscoverCopy, Edition, FoundBook, GroupView, HomeParts, HomeView, LoanView, PhotoKind, PublicBookView, PublicProfile, RatedBook, ShelfLayout, UserBook, UserBookState } from '../shared/types';
import { Page, Panel, QuietButton, Shell } from '../shared/components/Layout';
import { ShelfHeader } from '../shared/components/ShelfHeader';
import { EmptyShelf } from '../shared/components/EmptyShelf';
import { IsbnCapture } from './components/IsbnCapture';
import { BrandNav } from '../shared/components/BrandNav';
import { Discover } from '../shared/components/Discover';
import { FirstPaintBody, viewForPath } from '../shared/FirstPaint';
import { LoansPanel, PastLoans, loanNeedsMe } from './components/LoansPanel';
import { ShelfBookSheet } from './components/ShelfBookSheet';
import { Dialog } from './components/Dialog';
import { ProfileSheet } from './components/ProfileSheet';
import { Shelves } from './components/Shelves';
import { arrange } from '../shared/shelves';
import { cellPath } from './lib/paths';
import { forgetPhotos, keepPhoto } from './lib/photos';
import { hasUnread } from '../shared/loans';
import { CanonicalBookSheet } from './components/CanonicalBookSheet';
import { GroupsPage, JoinPage, Uninvited } from './components/Groups';
import { ReaderPage } from './components/ReaderPage';
import { FindBook } from './components/FindBook';
import { ShowShelf } from './components/ShowShelf';
import { ReadingPanel } from './components/ReadingPanel';
import { completeLoginIfReturning, login, logout } from './lib/auth';
import { act as callAct, read } from './lib/substrate';
import { explainFailure, NOT_INVITED } from '../shared/access';

/** Every action's failure is shown to the reader somewhere, so word it once here. */
const act = async <T = unknown,>(target: string, input?: unknown): Promise<T> => {
  try { return await callAct<T>(target, input); }
  catch (err) { throw new Error(explainFailure(err)); }
};


const Choice = styled.label`display: flex; align-items: center; gap: 12px; min-height: 44px; margin-top: 18px; color: ${theme.quiet}; font-size: 14px; line-height: 1.45; cursor: pointer; & input { flex: none; width: 22px; height: 22px; accent-color: ${theme.moss}; }`;
const Notice = styled(Panel)`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin: 18px 0; padding: 14px 18px; color: ${theme.clay}; line-height: 1.5;`;

/** What to call a part of the page that would not load. */
const partNames: Record<keyof HomeParts, string> = { books: 'your books', loans: 'your loans', profile: 'your profile', groups: 'your groups', ratings: 'your friends’ ratings', userBooks: 'your reading list', notifications: 'your notices', browse: 'books to borrow', shelves: 'how your shelves are arranged', showPhotos: 'your photo setting', loanEmails: 'your email setting' };

async function loadCanonicalBook(workId: string, authed: boolean): Promise<PublicBookView> {
  if (authed) {
    const result = await read<{ book: PublicBookView | null }>('@c15r/shelved.get_book', { workId });
    if (result.book) return result.book;
  } else {
    const response = await fetch(cellPath(`/api/works/${encodeURIComponent(workId)}`), { headers: { accept: 'application/json' } });
    if (response.ok) return await response.json() as PublicBookView;
  }
  throw new Error('That book could not be opened.');
}

const loadHome = (): Promise<HomeView> => read<HomeView>('@c15r/shelved.home', {});

/** This cell's own path, whether served from its own host or under parc.land. */
const appPath = (): string => location.pathname.replace(/^\/@c15r\/shelved(?=\/|$)/, '') || '/';
const segment = (path: string, name: string): string | undefined => {
  const match = path.match(new RegExp(`^/${name}/([^/]+)`));
  return match ? decodeURIComponent(match[1]) : undefined;
};

export function App(): React.JSX.Element {
  const returning = React.useMemo(() => new URLSearchParams(location.search).has('code'), []);
  const [ready, setReady] = React.useState(false);
  const [authed, setAuthed] = React.useState(false);
  /** Why the reader's own data could not be loaded, if it could not. */
  const [accountError, setAccountError] = React.useState('');
  /** Parts of the page that failed last time, so they are not shown as empty. */
  const [missing, setMissing] = React.useState<Array<keyof HomeParts>>([]);
  const [loadedAccount, setLoadedAccount] = React.useState(false);
  const [books, setBooks] = React.useState<BookCopy[]>([]);
  const [available, setAvailable] = React.useState<DiscoverCopy[]>([]);
  const [capture, setCapture] = React.useState(false);
  const [loans, setLoans] = React.useState<LoanView[]>([]);
  const [loanEmails, setLoanEmails] = React.useState(true);
  const [showPhotos, setShowPhotos] = React.useState(true);
  /** Open from the account menu. */
  const [sheet, setSheet] = React.useState<'profile' | 'settings'>();
  const [layout, setLayout] = React.useState<ShelfLayout>();
  const [editing, setEditing] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<PublicProfile>();
  const [groups, setGroups] = React.useState<GroupView[]>([]);
  /** Signed in, but not asked in by anyone yet. */
  const [uninvited, setUninvited] = React.useState(false);
  const [ratings, setRatings] = React.useState<RatedBook[]>([]);
  const [userBooks, setUserBooks] = React.useState<UserBook[]>([]);
  const [notifications, setNotifications] = React.useState<AvailabilityNotification[]>([]);
  const [openBookView, setOpenBookView] = React.useState<PublicBookView | null>(null);
  // Resolved through the same helper the server used, so the first render on
  // each side agrees. `returning` (an OAuth redirect back, now the fallback
  // route rather than the normal one) still lands on the shelf, and cannot
  // disagree with the server because a `?code=` navigation is never the
  // response we served — that page was rendered for the path, not the query.
  const [view, setView] = React.useState<'discover' | 'shelf' | 'groups'>(returning && !segment(appPath(), 'join') ? 'shelf' : viewForPath(appPath()));
  const [readerId, setReaderId] = React.useState<string | undefined>();
  const [joining, setJoining] = React.useState<string | undefined>();

  React.useEffect(() => { void (async () => {
    const signedIn = await completeLoginIfReturning();
    setAuthed(signedIn);
    if (signedIn) await refresh();
    setReady(true);
    // An invitation survives a trip through the full-page sign-in.
    if (returning && !segment(appPath(), 'join')) history.replaceState({}, '', cellPath('/shelf'));
    else await show(appPath(), signedIn);
  })(); }, []);

  /** Draw a path. A book opens over whatever page is already there. */
  const show = async (path: string, signedIn: boolean): Promise<void> => {
    const workId = segment(path, 'book');
    if (!workId) { setView(viewForPath(path)); setReaderId(segment(path, 'reader')); setJoining(segment(path, 'join')); setOpenBookView(null); return; }
    const book = await loadCanonicalBook(workId, signedIn).catch(() => null);
    if (appPath() === path) setOpenBookView(book);
  };
  const go = (path: string): void => { history.pushState({ inApp: true }, '', cellPath(path)); void show(path, authed); scrollTo(0, 0); };
  React.useEffect(() => {
    const back = (): void => { void show(appPath(), authed); };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, [authed]);

  // The sheet leaves the page mounted, so nothing reloads the authed data for
  // us the way the old full-page redirect did — sign-in folds its own result
  // back in. A dismissal (false) leaves the anonymous view exactly as it was.
  const afterSignIn = async (then: () => void | Promise<void>): Promise<void> => {
    if (!(await login())) return;
    setAuthed(true);
    await refresh();
    await then();
  };
  // Both entry points take NO arguments, deliberately. Every caller is a prop
  // wired straight onto `onClick` (`<SignIn onClick={onSignIn}>`), so React
  // hands a click event to the first parameter — a `then?: () => void` here
  // would be invoked as the SyntheticEvent. The prop types say `() => void`,
  // which does not catch it, because the extra argument is React's to pass.
  // Where the reader LANDS is therefore chosen by picking a function, not by
  // passing one.

  /** The redirect always dumped a reader on the shelf, a full reload having
   *  lost wherever they were. That stays the default. */
  const signIn = (): void => { void afterSignIn(() => go('/shelf')); };
  /** Sign in without leaving the open book, re-read as its owner — only
   *  possible now the page survives the ceremony. */
  const signInToJoin = (): void => { void afterSignIn(() => undefined); };
  const signInHere = (): void => { void afterSignIn(async () => {
    if (!openBookView) return;
    setOpenBookView(await loadCanonicalBook(openBookView.work.id, true).catch(() => openBookView));
  }); };
  const signOut = (): void => { void forgetPhotos().then(logout); };
  const openShelf = (): void => { if (authed) go('/shelf'); else signIn(); };
  const openCapture = (): void => { if (authed) setCapture(true); else signIn(); };
  const asked = React.useRef(0);
  const shown = React.useRef(0);
  /** Never rejects: it runs after actions that already succeeded, and a failed
   *  re-read reported as a failed add invites the reader to add the book twice. */
  const refresh = async (): Promise<void> => {
    try {
      const turn = ++asked.current;
      const home = await loadHome();
      if (turn < shown.current) return; // a later look has already been drawn
      shown.current = turn;
      // A part that did not load keeps whatever was already on the page.
      if (home.books) setBooks(home.books);
      if (home.loans) setLoans(home.loans);
      setUninvited(false);
      if (home.profile) setProfile(home.profile);
      if (home.groups) setGroups(home.groups);
      if (home.ratings) setRatings(home.ratings);
      if (home.userBooks) setUserBooks(home.userBooks);
      if (home.notifications) setNotifications(home.notifications);
      if (home.loanEmails !== undefined) setLoanEmails(home.loanEmails);
      if (home.showPhotos !== undefined) setShowPhotos(home.showPhotos);
      // A move still on its way to the server is newer than what it sent back.
      // So is one saved since we asked.
      if (home.shelves && !saving.current && home.shelves.version >= version.current) { version.current = home.shelves.version; setLayout(home.shelves); }
      if (home.browse) setAvailable(home.browse);
      setMissing(home.failed); setLoadedAccount(true);
      setAccountError(home.failed.length ? `Couldn’t load ${new Intl.ListFormat('en-GB').format(home.failed.map((part) => partNames[part]))} just now.` : '');
    } catch (err) {
      const why = explainFailure(err);
      if (why === NOT_INVITED) setUninvited(true); else setAccountError(why);
    }
  };
  /**
   * Moves show at once and are saved one after another, each on top of the last,
   * so a run of quick ones cannot trip over itself. If the server has a newer
   * arrangement than ours, from another device, take that one and say so.
   */
  const saving = React.useRef(false);
  const unsaved = React.useRef<ShelfLayout>();
  const version = React.useRef(0);
  const saveShelves = async (next: ShelfLayout): Promise<void> => {
    setLayout(next); unsaved.current = next;
    if (saving.current) return;
    saving.current = true;
    let failure = '';
    while (unsaved.current && !failure) {
      const sending = unsaved.current; unsaved.current = undefined;
      try { version.current = (await act<{ shelves: ShelfLayout }>('@c15r/shelved.save_shelves', { ...sending, version: version.current })).shelves.version; }
      catch (err) { failure = (err as Error).message; unsaved.current = undefined; }
    }
    saving.current = false;
    if (failure) { await refresh(); setAccountError(failure); }
  };
  const addBook = async (book: AddBookInput): Promise<BookCopy> => {
    const { copy } = await act<{ copy: BookCopy }>('@c15r/shelved.add_book', book);
    setBooks((current) => [copy, ...current.filter((other) => other.id !== copy.id)]);
    return copy;
  };
  const undoAdd = async (id: string): Promise<void> => { await act('@c15r/shelved.remove_copy', { id }); setBooks((current) => current.filter((book) => book.id !== id)); };
  const lendBooks = async (ids: string[]): Promise<void> => { for (const id of ids) await act('@c15r/shelved.update_copy', { id, availability: 'lend' }); };
  const closeCapture = (added: boolean): void => { setCapture(false); if (added) { go('/shelf'); void refresh(); } };
  const requestBook = async (book: DiscoverCopy, message: string, name: string): Promise<void> => {
    if (name.trim()) await act('@c15r/shelved.update_profile', { displayName: name });
    await act('@c15r/shelved.request_book', { copyId: book.id, message });
    await refresh();
  };
  const loanAction = (tool: string) => async (requestId: string, input: Record<string, string>): Promise<void> => { await act(`@c15r/shelved.${tool}`, { requestId, ...input }); await refresh(); };
  const moveLoan = loanAction('update_borrow_request');
  const messageLoan = loanAction('send_loan_message');
  const skipRating = loanAction('skip_rating');
  const dateLoan = loanAction('set_due_date');
  const openCanonical = async (workId: string): Promise<void> => {
    const from = appPath();
    const book = await loadCanonicalBook(workId, authed);
    if (appPath() !== from) return; // they went somewhere else while it loaded
    setOpenBookView(book);
    history.pushState({ inApp: true }, '', cellPath(`/book/${encodeURIComponent(workId)}`));
  };
  /** Back to the page underneath, or to the front page if they arrived here. */
  const closeCanonical = (): void => { if ((history.state as { inApp?: boolean } | null)?.inApp) history.back(); else go('/'); };
  const lookupIsbn = async (isbn: string): Promise<void> => {
    const { edition } = await read<{ edition: Edition }>('@c15r/shelved.lookup_isbn', { isbn }).catch((err) => { throw new Error(explainFailure(err)); });
    if (edition.workId) await openCanonical(edition.workId);
  };
  const searchBooks = async (query: string): Promise<FoundBook[]> => (await read<{ books: FoundBook[] }>('@c15r/shelved.search_books', { query }).catch((err) => { throw new Error(explainFailure(err)); })).books;
  const openFound = async ({ title, authors, coverUrl, publishedDate }: FoundBook): Promise<void> => openCanonical((await act<{ workId: string }>('@c15r/shelved.open_found', { title, authors, coverUrl, publishedDate })).workId);
  /** Group changes decide what can be seen, so everything is asked for again. */
  const groupAction = (tool: string) => async (input: Record<string, string>): Promise<void> => { await act(`@c15r/shelved.${tool}`, input); await refresh(); };
  const join = async (code: string, name: string): Promise<void> => { await groupAction('join_group')({ code, displayName: name }); go('/groups'); };
  const reading = async (tool: string, workId: string, input: object): Promise<void> => { await act(`@c15r/shelved.${tool}`, { workId, ...input }); await refresh(); if (segment(appPath(), 'book') !== workId) return; const book = await loadCanonicalBook(workId, true); if (segment(appPath(), 'book') === workId) setOpenBookView(book); };
  const setReadingState = (workId: string, state: UserBookState): Promise<void> => reading('set_user_book', workId, { state });
  const rate = (workId: string, rating: number): Promise<void> => reading('rate_book', workId, { rating });
  const saveProfile = async (patch: Partial<PublicProfile>): Promise<void> => { await act('@c15r/shelved.update_profile', patch); await refresh(); };
  const readNotification = async (notice: AvailabilityNotification): Promise<void> => { await act('@c15r/shelved.mark_notification_read', { workId: notice.workId, copyId: notice.copyId }); setNotifications((current) => current.map((item) => item.id === notice.id ? { ...item, read: true } : item)); };
  const viewReader = (profileId?: string): void => go(profileId ? `/reader/${encodeURIComponent(profileId)}` : '/groups');
  const updateBook = async (id: string, patch: Partial<Pick<BookCopy, 'readingState' | 'availability' | 'title' | 'authors'>>): Promise<void> => {
    const previous = books;
    setBooks((current) => current.map((book) => book.id === id ? { ...book, ...patch } : book));
    try { await act('@c15r/shelved.update_copy', { id, ...patch }); await refresh(); }
    catch (err) { setBooks(previous); throw err; }
  };

  const chooseShowPhotos = (enabled: boolean): void => {
    setShowPhotos(enabled);
    void act('@c15r/shelved.set_show_photos', { enabled }).catch((err: Error) => { setShowPhotos(!enabled); setAccountError(err.message); });
  };
  const chooseLoanEmails = (enabled: boolean): void => {
    setLoanEmails(enabled);
    void act('@c15r/shelved.set_loan_emails', { enabled }).catch((err: Error) => { setLoanEmails(!enabled); setAccountError(err.message); });
  };
  const removeBook = async (id: string): Promise<void> => { await act('@c15r/shelved.remove_copy', { id }); await refresh(); };

  const photograph = (id: string) => async (kind: PhotoKind, data: string, ratio: number): Promise<void> => {
    const { copy } = await act<{ copy: BookCopy }>('@c15r/shelved.set_photo', { id, kind, data, ratio });
    keepPhoto(copy.photos![kind]!.id, `data:image/jpeg;base64,${data}`);
    setBooks((current) => current.map((book) => book.id === id ? { ...book, photos: copy.photos } : book));
  };
  const unphotograph = (id: string) => async (kind: PhotoKind): Promise<void> => {
    const { copy } = await act<{ copy: BookCopy }>('@c15r/shelved.remove_photo', { id, kind });
    setBooks((current) => current.map((book) => book.id === id ? { ...book, photos: copy.photos } : book));
  };

  const waiting = loans.filter((loan) => loanNeedsMe(loan, books, loans)).length;
  React.useEffect(() => { document.title = `${waiting ? `(${waiting}) ` : ''}Shelved · books are better shared`; }, [waiting]);

  // The other reader acts on their own phone, so look again on coming back.
  React.useEffect(() => {
    if (!authed) return;
    let last = Date.now();
    const look = (): void => { if (document.visibilityState === 'visible' && Date.now() - last > 15000) { last = Date.now(); void refresh(); } };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [authed]);

  /** A loan's messages are read once its card is open. */
  const seeLoan = (loan: LoanView): void => {
    if (!hasUnread(loan, loan.side)) return;
    setLoans((current) => current.map((other) => other.id === loan.id ? { ...other, seen: { ...other.seen, [loan.side]: loan.updatedAt } } : other));
    void act('@c15r/shelved.mark_loan_read', { requestId: loan.id, upTo: loan.updatedAt }).catch(() => undefined);
  };

  const ownBookIds = React.useMemo(() => new Set(books.map((book) => book.id)), [books]);
  const arranged = React.useMemo(() => arrange(layout, books), [layout, books]);
  const arrangeShelves = (next: ShelfLayout): void => { void saveShelves(arrange(next, books)); };
  const editingBook = books.find((book) => book.id === editing);
  const loanNote = (book: BookCopy): string | undefined => {
    if (!book.loan) return undefined;
    const name = loans.find((loan) => loan.id === book.loan!.requestId)?.other.name ?? 'another reader';
    return book.loan.status === 'reserved' ? `Promised to ${name}` : book.loan.status === 'returning' ? `Coming back from ${name}` : `With ${name}`;
  };
  /** Promised is not gone: the book is still here until it is handed over. */
  const awayNote = (book: BookCopy): string | undefined => book.loan && book.loan.status !== 'reserved' ? loanNote(book)!.replace(/^[A-Z]/, (c) => c.toLowerCase()) : undefined;
  const putBack = (): void => { const id = editing; setEditing(null); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-book="${id}"]`)?.focus({ preventScroll: true })); };
  const say = (err: unknown): void => setAccountError(explainFailure(err));
  const openBook = (workId: string): void => { void openCanonical(workId).catch(say); };

  const shelf = authed && !loadedAccount ? <ShelfHeader onAdd={openCapture} /> : (
    <>
      <ShelfHeader onAdd={openCapture} />
      <LoansPanel loans={loans} books={books} reading={missing.includes('userBooks') ? undefined : userBooks} onSeen={seeLoan} onStep={(id, status) => moveLoan(id, { status })} onMessage={(id, text) => messageLoan(id, { text })} onDueDate={(id, dueAt) => dateLoan(id, { dueAt })} onRate={rate} onUnfinished={(workId) => setReadingState(workId, 'dnf')} onSkipRating={(id) => skipRating(id, {})} />
      {books.length
        ? <Shelves layout={arranged} books={books} awayNote={awayNote} onChange={arrangeShelves} onOpen={setEditing} />
        : missing.includes('books') ? null : <EmptyShelf authed={authed} onAdd={openCapture} onLogin={signIn} />}
      {authed && (userBooks.length || !missing.includes('userBooks')) ? <ReadingPanel books={userBooks} notifications={notifications} onOpenBook={openBook} onReadNotification={(notice) => readNotification(notice).catch(say)} /> : null}
      <PastLoans loans={loans} />
    </>
  );
  const page = !ready ? <FirstPaintBody view={view} />
    : joining ? <JoinPage key={joining} code={joining} authed={authed} profile={profile} groups={groups} onSignIn={signInToJoin} onJoin={join} onOpen={() => go('/groups')} />
      : uninvited ? <Uninvited />
        : view === 'discover' ? <Discover books={available} ratings={ratings} pending={authed && !loadedAccount && !accountError} grouped={groups.some((group) => group.members.length > 1) ? 'yes' : groups.length ? 'alone' : 'none'} authed={authed} onSignIn={signIn} onAdd={openCapture} onGroups={() => go('/groups')} onOpenBook={openBook} onViewReader={viewReader}
            find={<FindBook mine={books} offered={available} rated={ratings} reading={userBooks} onOpenMine={(id) => { go('/shelf'); setEditing(id); }} onOpenBook={openBook} onOpenIsbn={lookupIsbn} onSearch={searchBooks} onOpenFound={openFound} />} shelf={<ShowShelf onSignIn={signIn} />} />
          : view === 'groups' && readerId ? <ReaderPage key={readerId} id={readerId} me={profile?.id} authed={authed} available={available} onBack={() => viewReader()} onSignIn={signInToJoin} onEditProfile={() => setSheet('profile')} onOpenBook={openBook} />
            : view === 'groups' ? <GroupsPage groups={groups} me={profile?.id} books={available} authed={authed} onSignIn={signInToJoin} onViewReader={viewReader} onCreate={(name) => groupAction('create_group')({ name })} onRename={(groupId, name) => groupAction('rename_group')({ groupId, name })} onRenew={(groupId) => groupAction('renew_invite')({ groupId })} onRemove={(groupId, profileId) => groupAction('remove_member')({ groupId, profileId })} onLeave={(groupId) => groupAction('leave_group')({ groupId })} />
              : shelf;

  return (
    <ThemeProvider theme={theme}>
      <GlobalStyle />
      <Page>
        <Shell>
          <BrandNav view={view} authed={authed} waiting={waiting} onBrowse={() => go('/')} onShelf={openShelf} onGroups={() => go('/groups')} onSignIn={signIn} profile={profile} account={{ onEditProfile: () => setSheet('profile'), onMyPage: () => viewReader(profile?.id), onSettings: () => setSheet('settings'), onSignOut: signOut }} />
          {ready && accountError ? <Notice role="alert"><span>{accountError}</span><QuietButton onClick={() => void refresh()}>try again</QuietButton></Notice> : null}
          {page}
        </Shell>
      </Page>
      {capture ? <IsbnCapture books={books} onClose={closeCapture} onAdd={addBook} onRemove={undoAdd} onLend={lendBooks} /> : null}
      {sheet === 'profile' && profile ? <ProfileSheet profile={profile} onSave={saveProfile} onClose={() => setSheet(undefined)} /> : null}
      {sheet === 'settings' ? <Dialog label="Settings" title="Settings" onClose={() => setSheet(undefined)}>
        {!missing.includes('showPhotos') ? <Choice><input type="checkbox" checked={showPhotos} onChange={(event) => chooseShowPhotos(event.target.checked)} /><span>Show my groups the photos I take of books I’m offering. Photos of my other books stay private.</span></Choice> : null}
        {!missing.includes('loanEmails') ? <Choice><input type="checkbox" checked={loanEmails} onChange={(event) => chooseLoanEmails(event.target.checked)} /><span>Email me when a loan needs me. Sent to the verified email on your parc.land account, if it has one.</span></Choice> : null}
        {accountError ? <Notice role="alert">{accountError}</Notice> : null}
      </Dialog> : null}
      {editingBook ? <ShelfBookSheet key={editingBook.id} showPhotos={showPhotos} book={editingBook} layout={arranged} loanNote={loanNote(editingBook)} onClose={putBack} onArrange={arrangeShelves} onChange={(patch) => updateBook(editingBook.id, patch)} onRate={async (rating) => { await act('@c15r/shelved.rate_book', { workId: editingBook.workId, rating }); await refresh(); }} onPhoto={photograph(editingBook.id)} onRemovePhoto={unphotograph(editingBook.id)} onRemove={() => removeBook(editingBook.id)} /> : null}
      {openBookView ? <CanonicalBookSheet view={openBookView} from={view === 'groups' ? readerId : undefined} authed={authed} ownBookIds={ownBookIds} loans={loans} unnamed={!!profile && profile.displayName === profile.handle} onClose={closeCanonical} onSignIn={signInHere} onManage={() => go('/shelf')} onRequest={requestBook} onSetUserBook={setReadingState} onRate={rate} onViewProfile={viewReader} /> : null}
    </ThemeProvider>
  );
}
