/**
 * Email the other reader when a loan moves, through parc.land's mail service.
 *
 * Shelved sends a username and one line. It never sees an address: the mail
 * service looks up the reader's verified one, or sends nothing.
 */
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import type { BorrowRequest } from '../shared/types';
import { conversation, type Side } from '../shared/loans';
import { ensureProfile, wantsLoanEmails } from './social';

let bus: EventBridgeClient | null = null;

/** What to tell the reader who did not act, or null if it can wait. */
export function noticeLine(request: BorrowRequest, actor: Side, who: string, what: 'step' | 'message'): string | null {
  const book = `“${request.title.slice(0, 80)}”`;
  const gift = request.kind === 'pass';
  if (what === 'message') {
    const reader: Side = actor === 'owner' ? 'requester' : 'owner';
    // Only the first message they have not seen: one email, not one per line.
    const unseen = conversation(request).filter((m) => m.from === actor && m.at > (request.seen?.[reader] ?? ''));
    return unseen.length === 1 ? `${who} sent you a message about ${book}` : null;
  }
  switch (request.status) {
    case 'pending': return `${who} would like ${gift ? 'to have' : 'to borrow'} ${book}`;
    case 'accepted': return `${who} said yes to ${book}. Arrange the handover`;
    case 'declined': return `${who} said no to ${book} this time`;
    // Taking back a question nobody answered is not news. It was also a way to
    // use up everyone's emails for the day.
    case 'cancelled': return request.acceptedAt ? `${who} called off ${book}` : null;
    case 'shipped': return `${who} has posted ${book}`;
    case 'delivered': return actor === 'owner' ? `${who} says you now have ${book}` : `${who} now has ${book}`;
    case 'returned': return `${who} says ${book} is back with you. Please confirm`;
    case 'completed': return gift ? (actor === 'owner' ? `${who} has handed you ${book}. It’s on your shelf now` : `${who} has picked up ${book}`) : `${who} confirmed ${book} is back home`;
  }
}

/** Never fails the action it follows: the loan has already moved. */
export async function notifyOther(caller: string, request: BorrowRequest, what: 'step' | 'message' = 'step'): Promise<void> {
  try {
    const actor: Side = request.ownerId === caller ? 'owner' : 'requester';
    const user = actor === 'owner' ? request.requesterId : request.ownerId;
    if (!(await wantsLoanEmails(user))) return;
    const { displayName } = await ensureProfile(caller);
    const line = noticeLine(request, actor, displayName === 'A reader' ? `@${caller}` : `${displayName} (@${caller})`, what);
    if (!line) return;
    bus ??= new EventBridgeClient({});
    const out = await bus.send(new PutEventsCommand({ Entries: [{
      EventBusName: process.env.EVENT_BUS_NAME,
      Source: process.env.SERVICE_NAME,
      DetailType: 'mail.notice.requested',
      Detail: JSON.stringify({ id: `${request.id}:${request.updatedAt}`, user, line }),
    }] }));
    if (out.FailedEntryCount) throw new Error(out.Entries?.[0]?.ErrorMessage ?? 'the event was not accepted');
  } catch (err) {
    console.error('[shelved] could not send a loan email', (err as Error).message);
  }
}
