/** ADR-0101 §4a: a listed cell can tell its own user something, and nothing more. */
import { createMemoryMailStore } from '../services/mail/store';
import { NOTICE_LIMITS, noticeCells, plainLine, renderNotice, sendNotice } from '../services/mail/notices';

const cells = noticeCells('{"shelved-1":{"name":"Shelved","url":"https://c15r-shelved.on.parc.land/shelf"}}');
const setup = async () => {
  const store = createMemoryMailStore();
  await store.setOwnerEmail('emily', 'emily@example.com');
  const sent: Array<{ to: string; subject: string; text: string; html: string }> = [];
  const go = (detail: Record<string, unknown>, source = 'cell-shelved-1') =>
    sendNotice(detail, source, { store, cells, now: 0, send: async (to, mail) => { sent.push({ to, ...mail }); } });
  return { sent, go };
};
const notice = { id: 'r1', user: 'emily', line: 'Chris (@c15r) said yes to “Emma”' };

describe('cell notices', () => {
  it('goes to the verified address, with the platform’s link and not the cell’s', async () => {
    const { sent, go } = await setup();
    expect(await go({ ...notice, to: 'other@example.com', url: 'https://evil.example' })).toBe('sent');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'emily@example.com', subject: 'Shelved: Chris (@c15r) said yes to “Emma”' });
    expect(sent[0].text).toContain('https://c15r-shelved.on.parc.land/shelf');
    expect(JSON.stringify(sent)).not.toMatch(/evil|other@/);
  });
  it.each(['cell-other-2', 'cell-shelved-12', 'shelved-1', 'cell-constructor', 'cell-'])('refuses %s', async (source) => {
    const { sent, go } = await setup();
    expect(await go(notice, source)).toBe('cell_not_allowed');
    expect(sent).toEqual([]);
  });
  it('sends nothing without a verified address, or twice for one event', async () => {
    const { sent, go } = await setup();
    expect(await go({ ...notice, user: 'nobody' })).toBe('no_verified_email');
    expect([await go({ ...notice, id: 'r2' }), await go({ ...notice, id: 'r2' })]).toEqual(['sent', 'duplicate']);
    expect(sent).toHaveLength(1);
  });
  it('stops at the daily limit', async () => {
    const { sent, go } = await setup();
    for (let i = 0; i <= NOTICE_LIMITS.perRecipientPerDay; i++) await go({ ...notice, id: `n${i}` });
    expect(sent).toHaveLength(NOTICE_LIMITS.perRecipientPerDay);
  });
  it('cannot smuggle a header or a link through a name or a title', () => {
    const line = plainLine('Eve\r\nBcc: x@y.com https://evil.com/a www.evil.co.uk “Pages & Co.”');
    expect(line).not.toMatch(/[\r\n]|:\/\/|\w\.\w/);
    expect(line).toContain('“Pages & Co.”');
    expect(renderNotice(cells['shelved-1'], '<b>x</b>').html).not.toContain('<b>x');
  });
  it('treats a broken setting as no cells', () => expect(noticeCells('{')).toEqual({}));
});
