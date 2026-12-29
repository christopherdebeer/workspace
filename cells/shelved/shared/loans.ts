/**
 * What can happen next to a request, and who may do it.
 *
 * The server enforces this table and the page draws its buttons from it, so a
 * step cannot exist on one side only. That gap is how accepted loans got stuck:
 * the server knew how to finish one and the page had no button for it.
 */
import type { BorrowRequest, Loan, LoanMessage, LoanView, UserBook } from './types';

export type Side = 'owner' | 'requester';
type Status = BorrowRequest['status'];
type Step = { to: Status; by: Side | 'either'; kind?: Loan['kind'] };

export const TRANSITIONS: Partial<Record<Status, Step[]>> = {
  pending: [
    { to: 'accepted', by: 'owner' },
    { to: 'declined', by: 'owner' },
    { to: 'cancelled', by: 'requester' },
  ],
  // Handed over in person: either reader can say so. For a book passed on, that
  // is the end. Recallable until then, because plans change.
  accepted: [
    { to: 'delivered', by: 'either', kind: 'lend' },
    { to: 'completed', by: 'either', kind: 'pass' },
    { to: 'cancelled', by: 'either' },
  ],
  // Only the owner can say a lent book is home, since that offers it again.
  delivered: [
    { to: 'returned', by: 'requester', kind: 'lend' },
    { to: 'completed', by: 'owner', kind: 'lend' },
    { to: 'completed', by: 'either', kind: 'pass' },
  ],
  returned: [{ to: 'completed', by: 'owner' }],
};

export const stepsFrom = (status: Status, kind: Loan['kind']): Step[] =>
  (TRANSITIONS[status] ?? []).filter((step) => !step.kind || step.kind === kind);

export const isOpen = (status: Status): boolean => !!TRANSITIONS[status];

/** The steps to offer one reader. */
export const stepsFor = (request: BorrowRequest, side: Side): Status[] =>
  stepsFrom(request.status, request.kind ?? 'lend')
    .filter((step) => step.by === 'either' || step.by === side)
    .map((step) => step.to);

/** Everything said on a request, the opening note included. */
export const conversation = (request: BorrowRequest): LoanMessage[] => [
  ...(request.message ? [{ from: 'requester' as const, text: request.message, at: request.createdAt }] : []),
  ...(request.messages ?? []),
];

export const hasUnread = (request: BorrowRequest, side: Side): boolean =>
  isOpen(request.status) && conversation(request).some((m) => m.from !== side && m.at > (request.seen?.[side] ?? ''));

export const isOverdue = (request: BorrowRequest, today: string): boolean =>
  request.status === 'delivered' && !!request.dueAt && request.dueAt < today;

/** Is it this reader's move? What the "Needs you" list and its badge count. */
export function needs(request: BorrowRequest, side: Side, today: string): boolean {
  if (hasUnread(request, side)) return true;
  if (request.status === 'accepted') return true; // both have a handover to arrange
  if (side === 'owner') return request.status === 'pending' || request.status === 'returned';
  return isOverdue(request, today);
}

const givenBack = (loan: LoanView): boolean =>
  loan.side === 'requester' && loan.kind !== 'pass' && (loan.status === 'returned' || loan.status === 'completed');

/**
 * Borrowed books to ask the reader about: given back, and nothing said of them
 * yet. Once per book, by its latest loan, so that borrowing it again starts
 * afresh and "not now" is not undone by an older loan of the same book.
 */
export function toRate(loans: LoanView[], reading: UserBook[]): LoanView[] {
  const life = new Map(reading.map((book) => [book.workId, book]));
  const latest = new Map<string, LoanView>();
  for (const loan of loans) {
    if (loan.side !== 'requester' || !loan.workId) continue;
    const other = latest.get(loan.workId);
    if (!other || loan.createdAt > other.createdAt) latest.set(loan.workId, loan);
  }
  return [...latest.values()].filter((loan) => givenBack(loan) && !loan.unasked && !life.get(loan.workId!)?.rating && life.get(loan.workId!)?.state !== 'dnf');
}
