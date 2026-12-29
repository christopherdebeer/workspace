import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { FirstPaint, viewForPath } from './shared/FirstPaint';
import { collectStyles } from './shared/styled';
import type { AddBookInput, Availability, BookCopy, BorrowRequest, HomeParts, HomeView, PhotoKind, ReadingState, UserBookState } from './shared/types';
import { getShelves, saveShelves } from './lib/shelves';
import { addBook, declineWaiting, getPhotos, listBooks, listBorrowRequests, listLoans, markLoanRead, removeBook, removePhoto, requestBook, sendLoanMessage, setDueDate, setPhoto, skipRating, updateBook, updateBorrowRequest } from './lib/store';
import { cleanBook, toIsbn } from './shared/books';
import { lookupIsbn, searchBooks } from './lib/isbn';
import { browseFor, ensureProfile, ensureWork, getPublicBook, getReader, listNotifications, listUserBooks, markNotificationRead, rateBook, ratingsFor, setLoanEmails, setShowPhotos, setUserBook, showsPhotos, updateProfile, wantsLoanEmails } from './lib/social';
import { createGroup, isReader, joinGroup, leaveGroup, listGroups, previewInvite, removeMember, renameGroup, renewInvite } from './lib/groups';
import { notifyOther } from './lib/notify';

const readAsset = (path: string): string => readFileSync(join(__dirname, path), 'utf8');
const response = (statusCode: number, body: unknown, contentType = 'application/json', headers: Record<string, string> = {}) => ({ statusCode, headers: { 'content-type': contentType, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const jsonBody = (raw?: string): Record<string, unknown> => { try { return raw ? JSON.parse(raw) as Record<string, unknown> : {}; } catch { throw new Error('invalid JSON body'); } };

/**
 * The page, with its first paint already drawn.
 *
 * Shelved used to serve a bare shell whose only content was the word "opening
 * your shelf…", so every visitor got a blank cream page until the bundle
 * parsed, ran, and made two round trips. The layout does not depend on any of
 * that: the nav, the hero and the section frames are the same for everyone
 * before any data exists, so they can be in the HTML.
 *
 * `data-ssr="1"` is the client's signal to `hydrateRoot` rather than
 * `createRoot` (client/main.tsx), which needs the markup here to match its
 * first render exactly — hence both sides rendering the same `FirstPaint`.
 * If the render throws, fall back to the plain shell: a slow page is a much
 * smaller failure than a 500, and the client can still do all of this itself.
 */
function renderPage(path: string): string {
  const shell = readAsset('static/index.html');
  try {
    const markup = renderToString(createElement(FirstPaint, { view: viewForPath(path) }));
    return shell
      .replace('<!-- styled -->', `<style data-shelved-ssr="1">${collectStyles()}</style>`)
      .replace('<div id="app"><p class="boot">opening your shelf…</p></div>', `<div id="app" data-ssr="1">${markup}</div>`);
  } catch (err) {
    console.warn('[shelved ssr] falling back to the shell', (err as Error).message);
    return shell;
  }
}
const authedCaller = (event: Event): string | null => { const caller = event.headers?.['x-cell-caller']; return caller && caller !== 'anonymous' ? caller : null; };

type Event = { rawPath?: string; requestContext?: { http?: { method?: string } }; headers?: Record<string, string | undefined>; body?: string };
type Args = Record<string, unknown>;
const readingStates: ReadingState[] = ['unread', 'reading', 'read', 'want', 'dnf'];
const photoKinds: PhotoKind[] = ['spine', 'cover'];
const availabilities: Availability[] = ['private', 'ask', 'lend', 'pass'];
// The schema and the handler check used to carry separate copies of this, so
// widening the tool left the handler still rejecting the new values.
const requestTransitions: BorrowRequest['status'][] = ['accepted', 'declined', 'cancelled', 'delivered', 'returned', 'completed'];

const TOOLS = [
  { name: 'home', kind: 'read', description: 'Everything the caller’s own page shows, in one call: their books, how those stand on their shelves, loans (with the other reader, messages and return date), profile, groups with their members, reading list, notices, books to browse, and what people in their groups have read and rated.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_books', kind: 'read', description: 'List the authenticated caller’s physical book copies.', inputSchema: { type: 'object', properties: {} } },
  { name: 'browse_available', kind: 'read', description: 'Browse what people in the caller’s groups are offering to lend or pass on, best matches for the caller first.', inputSchema: { type: 'object', properties: { limit: { type: 'number' } } } },
  { name: 'list_borrow_requests', kind: 'read', description: 'List the authenticated caller’s incoming and outgoing borrow requests.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_groups', kind: 'read', description: 'The caller’s groups and who is in them. People see each other’s books only if they share a group. `code` ends the invite link, /join/<code>.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_reader', kind: 'read', description: 'Open the page of someone in one of the caller’s groups: their profile, the books they offer as they stand on their shelves, and the books they have rated.', inputSchema: { type: 'object', properties: { profileId: { type: 'string' } }, required: ['profileId'] } },
  { name: 'create_group', kind: 'act', description: 'Start a private group. Everyone in it sees the books the others offer.', inputSchema: { type: 'object', properties: { name: { type: 'string', maxLength: 60 } }, required: ['name'] } },
  { name: 'join_group', kind: 'act', description: 'Join a group with the code from its invite link. This is also how someone new gets into Shelved.', inputSchema: { type: 'object', properties: { code: { type: 'string' }, displayName: { type: 'string', maxLength: 60 } }, required: ['code'] } },
  { name: 'leave_group', kind: 'act', description: 'Leave a group. If the caller runs it, whoever joined first takes over; the last one out closes it.', inputSchema: { type: 'object', properties: { groupId: { type: 'string' } }, required: ['groupId'] } },
  { name: 'rename_group', kind: 'act', description: 'Rename a group the caller runs.', inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, name: { type: 'string', maxLength: 60 } }, required: ['groupId', 'name'] } },
  { name: 'renew_invite', kind: 'act', description: 'Replace the invite link of a group the caller runs. The old link stops working.', inputSchema: { type: 'object', properties: { groupId: { type: 'string' } }, required: ['groupId'] } },
  { name: 'remove_member', kind: 'act', description: 'Remove someone from a group the caller runs. Its invite link is replaced too.', inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, profileId: { type: 'string' } }, required: ['groupId', 'profileId'] } },
  { name: 'get_book', kind: 'read', description: 'Open a canonical book with the copies on offer in the caller’s groups, the ratings people there gave it, and the caller’s reading state and rating.', inputSchema: { type: 'object', properties: { workId: { type: 'string' } }, required: ['workId'] } },
  { name: 'list_user_books', kind: 'read', description: 'List the caller’s want, reading, read, and DNF books independently of ownership.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_notifications', kind: 'read', description: 'List availability notifications for wanted books.', inputSchema: { type: 'object', properties: {} } },
  { name: 'lookup_isbn', kind: 'read', description: 'Resolve an ISBN to canonical edition metadata, backed by the cell’s edition cache.', inputSchema: { type: 'object', properties: { isbn: { type: 'string' } }, required: ['isbn'] } },
  { name: 'search_books', kind: 'read', description: 'Find books by title or author in the public catalogues, to add with add_book. Results carry no ISBN, since the edition is not known.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'add_book', kind: 'act', description: 'Add one physical copy to the authenticated caller’s shelf. Leave `isbn` out for a book that has none. Covers are kept only from Open Library or Google Books.', inputSchema: { type: 'object', properties: { isbn: { type: 'string' }, title: { type: 'string' }, authors: { type: 'array', items: { type: 'string' } }, coverUrl: { type: 'string' }, publisher: { type: 'string' }, publishedDate: { type: 'string' }, genres: { type: 'array', items: { type: 'string' } }, pages: { type: 'number' }, readingState: { type: 'string', enum: readingStates }, availability: { type: 'string', enum: availabilities }, condition: { type: 'string', enum: ['new', 'very-good', 'good', 'fair'] }, note: { type: 'string' } }, required: ['title'] } },
  { name: 'update_copy', kind: 'act', description: 'Change a copy’s availability, condition, note, or edition metadata, or where the caller is with the book.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, authors: { type: 'array', items: { type: 'string' } }, coverUrl: { type: 'string' }, genres: { type: 'array', items: { type: 'string' } }, readingState: { type: 'string', enum: readingStates }, availability: { type: 'string', enum: availabilities }, condition: { type: 'string', enum: ['new', 'very-good', 'good', 'fair'] }, note: { type: 'string' } }, required: ['id'] } },
  { name: 'remove_copy', kind: 'act', description: 'Remove one copy from the authenticated caller’s shelf.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'get_photos', kind: 'read', description: 'Photos of copies, as base64 JPEGs: the caller’s own, or of copies on offer in their groups. Up to 8 at a time; which exist is in each book’s `photos`.', inputSchema: { type: 'object', properties: { photos: { type: 'array', maxItems: 8, items: { type: 'object', properties: { copyId: { type: 'string' }, kind: { type: 'string', enum: photoKinds } }, required: ['copyId', 'kind'] } } }, required: ['photos'] } },
  { name: 'set_photo', kind: 'act', description: 'Keep the caller’s own photo of a copy’s spine or cover, cropped straight, as a base64 JPEG of at most 200,000 characters. People in the caller’s groups can see it while the copy is on offer, unless the caller has turned that off with set_show_photos. `ratio` is width over height.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, kind: { type: 'string', enum: photoKinds }, data: { type: 'string' }, ratio: { type: 'number' } }, required: ['id', 'kind', 'data', 'ratio'] } },
  { name: 'set_show_photos', kind: 'act', description: 'Choose whether people in the caller’s groups see their photos of the copies they are offering. On unless turned off. Photos of private copies are never shown.', inputSchema: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'] } },
  { name: 'remove_photo', kind: 'act', description: 'Delete the caller’s photo of a copy’s spine or cover.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, kind: { type: 'string', enum: photoKinds } }, required: ['id', 'kind'] } },
  { name: 'save_shelves', kind: 'act', description: 'Arrange the caller’s own shelves: named shelves with copy ids in order, and which books face out or lie flat. Private to them. Replaces the whole arrangement, so read `home` first and send back its `version`.', inputSchema: { type: 'object', properties: { version: { type: 'number' }, shelves: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, books: { type: 'array', items: { type: 'string' } } }, required: ['id', 'name', 'books'] } }, pose: { type: 'object', additionalProperties: { type: 'string', enum: ['face', 'flat'] } } }, required: ['version', 'shelves'] } },
  { name: 'request_book', kind: 'act', description: 'Ask someone in one of the caller’s groups to borrow or receive a copy they are offering.', inputSchema: { type: 'object', properties: { copyId: { type: 'string' }, message: { type: 'string' } }, required: ['copyId'] } },
  { name: 'update_borrow_request', kind: 'act', description: 'Move a borrow request along: accept, decline, cancel, or mark it delivered (handed over), returned or completed. The owner completes a loan when the book is home.', inputSchema: { type: 'object', properties: { requestId: { type: 'string' }, status: { type: 'string', enum: requestTransitions } }, required: ['requestId', 'status'] } },
  { name: 'send_loan_message', kind: 'act', description: 'Send a message to the other reader on an open request, for example to arrange a handover.', inputSchema: { type: 'object', properties: { requestId: { type: 'string' }, text: { type: 'string', maxLength: 500 } }, required: ['requestId', 'text'] } },
  { name: 'mark_loan_read', kind: 'act', description: 'Mark the messages on one request as seen by the caller. `upTo` is its `updatedAt` as last read, so that anything newer stays unread.', inputSchema: { type: 'object', properties: { requestId: { type: 'string' }, upTo: { type: 'string' } }, required: ['requestId'] } },
  { name: 'set_due_date', kind: 'act', description: 'Owner only: set the day a lent book should come back (YYYY-MM-DD), or clear it with an empty string.', inputSchema: { type: 'object', properties: { requestId: { type: 'string' }, dueAt: { type: 'string' } }, required: ['requestId', 'dueAt'] } },
  { name: 'set_loan_emails', kind: 'act', description: 'Turn emails about the caller’s own loans on or off. They go to the verified email on their parc.land account.', inputSchema: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'] } },
  { name: 'update_profile', kind: 'act', description: 'Update the caller’s profile, which people in their groups see. Fields left out are kept; an empty one is cleared. Their handle is their parc.land username and cannot be changed.', inputSchema: { type: 'object', properties: { displayName: { type: 'string' }, bio: { type: 'string' }, location: { type: 'string' }, favouriteGenres: { type: 'array', items: { type: 'string' } } } } },
  { name: 'open_found', kind: 'act', description: 'Open one of search_books’ results: gives its workId, for get_book, set_user_book or rate_book, starting the book’s page if nobody has yet. A page that exists is never changed.', inputSchema: { type: 'object', properties: { title: { type: 'string' }, authors: { type: 'array', items: { type: 'string' } }, coverUrl: { type: 'string' }, publishedDate: { type: 'string' } }, required: ['title'] } },
  { name: 'set_user_book', kind: 'act', description: 'Set where the caller is with a book: unread, want, reading, read, or DNF. One state per book, shown on every copy they own; wanting also watches for availability.', inputSchema: { type: 'object', properties: { workId: { type: 'string' }, state: { type: 'string', enum: readingStates } }, required: ['workId', 'state'] } },
  { name: 'list_ratings', kind: 'read', description: 'Books people in the caller’s groups have read and rated out of five, best first, with who gave what. Nobody need be offering them.', inputSchema: { type: 'object', properties: {} } },
  { name: 'rate_book', kind: 'act', description: 'Rate a book the caller has read, 1 to 5, or 0 to take the rating back. Marks it read. People in the caller’s groups see the rating.', inputSchema: { type: 'object', properties: { workId: { type: 'string' }, rating: { type: 'integer', minimum: 0, maximum: 5 } }, required: ['workId', 'rating'] } },
  { name: 'skip_rating', kind: 'act', description: 'Stop asking the caller what they made of a book they borrowed and gave back. The owner is not told.', inputSchema: { type: 'object', properties: { requestId: { type: 'string' } }, required: ['requestId'] } },
  { name: 'mark_notification_read', kind: 'act', description: 'Mark one availability notification read.', inputSchema: { type: 'object', properties: { workId: { type: 'string' }, copyId: { type: 'string' } }, required: ['workId', 'copyId'] } },
];

function validAdd(args: Args): AddBookInput {
  const { title, authors = [], ...book } = cleanBook(args);
  // Plenty of books have no ISBN: old ones, small presses, a child's own.
  const isbn = args.isbn ? toIsbn(args.isbn) : '';
  if (isbn === undefined || !title) throw Object.assign(new Error(title ? 'that ISBN is not valid; leave it out if the book has none' : 'a title is required'), { statusCode: 400 });
  const readingState = readingStates.includes(args.readingState as ReadingState) ? args.readingState as ReadingState : 'unread';
  const availability = availabilities.includes(args.availability as Availability) ? args.availability as Availability : 'private';
  return { ...book, isbn, title, authors, readingState, availability };
}

/**
 * Everything the reader's page shows. The parts are independent, so one that
 * cannot load is left out and named rather than taking the shelf down with it.
 */
async function homeFor(caller: string): Promise<HomeView> {
  const parts: { [K in keyof HomeParts]: Promise<HomeParts[K]> } = {
    books: listBooks(caller), loans: listLoans(caller), profile: ensureProfile(caller), groups: listGroups(caller), ratings: ratingsFor(caller), userBooks: listUserBooks(caller),
    notifications: listNotifications(caller), browse: browseFor(caller), shelves: getShelves(caller), loanEmails: wantsLoanEmails(caller), showPhotos: showsPhotos(caller),
  };
  const names = Object.keys(parts) as Array<keyof HomeParts>;
  const settled = await Promise.allSettled(Object.values(parts));
  const failed = names.filter((name, i) => {
    const result = settled[i];
    if (result.status === 'rejected') console.error('[shelved] home could not load', name, (result.reason as Error).message);
    return result.status === 'rejected';
  });
  if (failed.length === names.length) throw (settled[0] as PromiseRejectedResult).reason;
  return { ...Object.fromEntries(settled.flatMap((result, i) => result.status === 'fulfilled' ? [[names[i], result.value]] : [])), failed };
}

/** Say no for the owner to anyone still asking for a book that has gone. */
async function tellWaiting(ownerId: string, copyId: string): Promise<void> {
  for (const request of await declineWaiting(ownerId, copyId)) await notifyOther(ownerId, request);
}

async function tool(name: string, caller: string, args: Args): Promise<unknown> {
  if (name === 'join_group') return { group: await joinGroup(caller, args.code, typeof args.displayName === 'string' ? args.displayName : undefined) };
  if (!(await isReader(caller))) throw Object.assign(new Error('Shelved is by invitation. Ask someone who uses it for a link to their group.'), { statusCode: 403 });
  if (name === 'home') return homeFor(caller);
  if (name === 'list_groups') return { groups: await listGroups(caller) };
  if (name === 'get_reader') return { reader: await getReader(String(args.profileId ?? ''), caller) };
  if (name === 'create_group') return { group: await createGroup(caller, args.name) };
  if (name === 'rename_group') return { group: await renameGroup(caller, String(args.groupId ?? ''), args.name) };
  if (name === 'renew_invite') return { group: await renewInvite(caller, String(args.groupId ?? '')) };
  if (name === 'remove_member') return { group: await removeMember(caller, String(args.groupId ?? ''), String(args.profileId ?? '')) };
  if (name === 'leave_group') { await leaveGroup(caller, String(args.groupId ?? '')); return { left: true }; }
  if (name === 'send_loan_message') { const request = await sendLoanMessage(caller, String(args.requestId ?? ''), String(args.text ?? '')); await notifyOther(caller, request, 'message'); return { request }; }
  if (name === 'set_show_photos') { if (typeof args.enabled !== 'boolean') throw new Error('enabled is required'); await setShowPhotos(caller, args.enabled); return { showPhotos: args.enabled }; }
  if (name === 'set_loan_emails') { if (typeof args.enabled !== 'boolean') throw new Error('enabled is required'); await setLoanEmails(caller, args.enabled); return { loanEmails: args.enabled }; }
  if (name === 'mark_loan_read') return { request: await markLoanRead(caller, String(args.requestId ?? ''), typeof args.upTo === 'string' ? args.upTo : undefined) };
  if (name === 'set_due_date') return { request: await setDueDate(caller, String(args.requestId ?? ''), String(args.dueAt ?? '')) };
  if (name === 'list_books') { const books = await listBooks(caller); return { books, count: books.length }; }
  if (name === 'browse_available') { const all = await browseFor(caller); const books = all.slice(0, Math.max(1, Number(args.limit) || 200)); return { books, count: books.length, total: all.length }; }
  if (name === 'list_borrow_requests') return await listBorrowRequests(caller);
  if (name === 'get_book') return { book: await getPublicBook(String(args.workId ?? ''), caller) };
  if (name === 'list_user_books') return { books: await listUserBooks(caller) };
  if (name === 'list_notifications') return { notifications: await listNotifications(caller) };
  if (name === 'lookup_isbn') return { edition: await lookupIsbn(args.isbn) };
  if (name === 'search_books') return { books: await searchBooks(args.query) };
  if (name === 'open_found') { const { title, authors = [], coverUrl, publishedDate } = cleanBook(args); if (!title) throw new Error('title is required'); return { workId: (await ensureWork({ isbn: '', title, authors, coverUrl, publishedDate })).id }; }
  if (name === 'add_book') return { copy: await addBook(caller, validAdd(args)) };
  if (name === 'update_copy') {
    const id = typeof args.id === 'string' ? args.id : '';
    if (!id) throw new Error('id is required');
    const patch: Partial<BookCopy> = {};
    if (readingStates.includes(args.readingState as ReadingState)) patch.readingState = args.readingState as ReadingState;
    if (availabilities.includes(args.availability as Availability)) patch.availability = args.availability as Availability;
    Object.assign(patch, cleanBook(args));
    const copy = await updateBook(caller, id, patch); if (!copy) throw Object.assign(new Error('copy not found'), { statusCode: 404 }); return { copy };
  }
  if (name === 'get_photos') {
    const wanted = (Array.isArray(args.photos) ? args.photos as Args[] : []).filter((p) => typeof p?.copyId === 'string' && photoKinds.includes(p.kind as PhotoKind)).slice(0, 8);
    return { photos: await getPhotos(caller, wanted as Array<{ copyId: string; kind: PhotoKind }>) };
  }
  if (name === 'set_photo' || name === 'remove_photo') {
    const id = String(args.id ?? ''); const kind = args.kind as PhotoKind;
    if (!id || !photoKinds.includes(kind)) throw new Error('id and kind are required');
    return { copy: name === 'set_photo' ? await setPhoto(caller, id, kind, String(args.data ?? ''), Number(args.ratio)) : await removePhoto(caller, id, kind) };
  }
  if (name === 'save_shelves') return { shelves: await saveShelves(caller, args) };
  if (name === 'remove_copy') { const id = typeof args.id === 'string' ? args.id : ''; const removed = id ? await removeBook(caller, id) : false; if (removed) await tellWaiting(caller, id); return { removed }; }
  if (name === 'request_book') { const copyId = typeof args.copyId === 'string' ? args.copyId : ''; if (!copyId) throw new Error('copyId is required'); const request = await requestBook(caller, copyId, typeof args.message === 'string' ? args.message : undefined); await notifyOther(caller, request); return { request }; }
  if (name === 'update_borrow_request') { const requestId = typeof args.requestId === 'string' ? args.requestId : ''; const status = args.status; if (!requestId || !requestTransitions.includes(status as BorrowRequest['status'])) throw new Error(`requestId and one of ${requestTransitions.join(', ')} are required`); const request = await updateBorrowRequest(caller, requestId, status as BorrowRequest['status']); await notifyOther(caller, request); if (request.kind === 'pass' && request.status === 'completed') await tellWaiting(request.ownerId, request.copyId); return { request }; }
  if (name === 'update_profile') return { profile: await updateProfile(caller, { displayName: typeof args.displayName === 'string' ? args.displayName : undefined, bio: typeof args.bio === 'string' ? args.bio : undefined, location: typeof args.location === 'string' ? args.location : undefined, favouriteGenres: Array.isArray(args.favouriteGenres) ? args.favouriteGenres.filter((value): value is string => typeof value === 'string') : undefined }) };
  if (name === 'set_user_book') { const state = args.state as UserBookState; if (!readingStates.includes(state)) throw new Error('a valid reading state is required'); return { book: await setUserBook(caller, String(args.workId ?? ''), state) }; }
  if (name === 'list_ratings') return { books: await ratingsFor(caller) };
  if (name === 'rate_book') return { book: await rateBook(caller, String(args.workId ?? ''), typeof args.rating === 'number' ? args.rating : NaN) };
  if (name === 'skip_rating') { await skipRating(caller, String(args.requestId ?? '')); return { skipped: true }; }
  if (name === 'mark_notification_read') { await markNotificationRead(caller, String(args.workId ?? ''), String(args.copyId ?? '')); return { read: true }; }
  throw Object.assign(new Error(`unknown tool ${name}`), { statusCode: 404 });
}

export const handler = async (event: Event) => {
  const method = event.requestContext?.http?.method ?? 'GET';
  const path = event.rawPath ?? '/';
  const caller = authedCaller(event);
  try {
    if (method === 'GET' && path === '/_tools') return response(200, { tools: TOOLS });
    if (method === 'POST' && path.startsWith('/_tools/')) {
      if (!caller) return response(401, { error: 'sign in through parc.land' });
      const out = await tool(path.slice('/_tools/'.length), caller, jsonBody(event.body));
      return response(200, out);
    }
    if (method === 'GET' && path === '/app.js') return response(200, readAsset('app.js'), 'application/javascript; charset=utf-8', { 'access-control-allow-origin': '*' });
    if (path.startsWith('/api/')) {
      const inviteMatch = path.match(/^\/api\/invites\/([^/]+)$/);
      if (method === 'GET' && inviteMatch) return response(200, await previewInvite(inviteMatch[1]), 'application/json', { 'cache-control': 'private, no-store' });
      const workMatch = path.match(/^\/api\/works\/([^/]+)$/);
      if (method === 'GET' && workMatch) { const book = await getPublicBook(workMatch[1]); return response(book ? 200 : 404, book ?? { error: 'book not found' }, 'application/json', { 'cache-control': 'public, max-age=30' }); }
      if (!caller) return response(401, { error: 'sign in through parc.land' });
      if (method === 'GET' && path === '/api/books') return response(200, await tool('list_books', caller, {}));
      if (method === 'POST' && path === '/api/books') return response(201, await tool('add_book', caller, jsonBody(event.body)));
      const match = path.match(/^\/api\/books\/([^/]+)$/);
      if (match && method === 'PATCH') return response(200, await tool('update_copy', caller, { ...jsonBody(event.body), id: match[1] }));
      if (match && method === 'DELETE') return response(200, await tool('remove_copy', caller, { id: match[1] }));
      return response(404, { error: `no API route for ${method} ${path}` });
    }
    if (method === 'GET' && (path === '/' || path === '' || path === '/shelf' || path === '/groups' || path === '/readers' || path.startsWith('/join/') || path.startsWith('/book/') || path.startsWith('/reader/'))) {
      return response(200, renderPage(path || '/'), 'text/html; charset=utf-8');
    }
    return response(404, { error: `no route for ${method} ${path}` });
  } catch (err) {
    const status = typeof (err as { statusCode?: unknown }).statusCode === 'number' ? (err as { statusCode: number }).statusCode : /required|invalid/i.test((err as Error).message) ? 400 : 500;
    // Being told no is not a fault here, nor is a book catalogue being down (503),
    // and faults are what raise the alarm.
    if (status >= 500 && status !== 503) console.error('[shelved]', method, path, err); else console.warn('[shelved]', method, path, status, (err as Error).message);
    return response(status, { error: (err as Error).message });
  }
};
