/** Which moments in a loan are worth an email, and to whom. */
const events: any[] = [];
let settings: Record<string, boolean> = {};
let fail = false;
jest.mock('@aws-sdk/client-eventbridge', () => ({
  EventBridgeClient: class { async send(c: any) { if (fail) throw new Error('down'); events.push(JSON.parse(c.input.Entries[0].Detail)); return { FailedEntryCount: 0 }; } },
  PutEventsCommand: class { constructor(public input: any) {} },
}), { virtual: true });
jest.mock('../cells/shelved/lib/social', () => ({
  ensureProfile: async (u: string) => ({ displayName: u === 'c15r' ? 'Chris' : 'A reader' }),
  wantsLoanEmails: async (u: string) => settings[u] !== false,
}));
import { noticeLine, notifyOther } from '../cells/shelved/lib/notify';

const request = { id: 'r1', copyId: 'c', title: 'Emma', ownerId: 'c15r', requesterId: 'emily', status: 'pending', kind: 'lend', deliveryMethod: 'local', createdAt: '1', updatedAt: '2' } as any;
beforeEach(() => { events.length = 0; settings = {}; fail = false; });

it('tells the owner who asked, and the borrower the answer', async () => {
  await notifyOther('emily', request);
  await notifyOther('c15r', { ...request, status: 'accepted', updatedAt: '3' });
  expect(events).toEqual([
    { id: 'r1:2', user: 'c15r', line: '@emily would like to borrow “Emma”' },
    { id: 'r1:3', user: 'emily', line: 'Chris (@c15r) said yes to “Emma”. Arrange the handover' },
  ]);
});
it('says something sensible for every step', () => {
  for (const status of ['pending', 'accepted', 'declined', 'cancelled', 'shipped', 'delivered', 'returned', 'completed']) for (const kind of ['lend', 'pass']) for (const side of ['owner', 'requester'] as const)
    expect(noticeLine({ ...request, status, kind, acceptedAt: '2' }, side, 'X', 'step')).toMatch(/X.*“Emma”|“Emma”.*X/);
});
it('does not email about a question taken back before it was answered', () => {
  expect(noticeLine({ ...request, status: 'cancelled' }, 'requester', 'X', 'step')).toBeNull();
});
it('emails once for a run of messages, and again after they have been read', () => {
  const m = (at: string, from = 'owner') => ({ from, text: 'hi', at });
  const line = (messages: any[], seen?: any) => noticeLine({ ...request, status: 'accepted', messages, seen }, 'owner', 'X', 'message');
  expect(line([m('3')])).toContain('sent you a message');
  expect(line([m('3'), m('4')])).toBeNull();
  expect(line([m('3'), m('4')], { requester: '3' })).toContain('sent you a message');
  expect(line([m('3')])).not.toContain('hi');
});
it('respects the switch, and never breaks the loan if email fails', async () => {
  settings = { c15r: false };
  await notifyOther('emily', request);
  expect(events).toEqual([]);
  settings = {}; fail = true;
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(notifyOther('emily', request)).resolves.toBeUndefined();
  quiet.mockRestore();
});
