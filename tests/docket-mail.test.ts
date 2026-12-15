import { triage, redact, extractEntities, platformOf, maskDigits } from '../cells/docket/shared/mail';
import { plan, type Channel, type Supplier, type Account } from '../cells/docket/lib/desk';

jest.mock('../cells/docket/lib/store', () => ({
  NS: 'docket', put: jest.fn(), get: jest.fn(), list: jest.fn(), nowIso: () => 't', newId: () => 'gen',
}));

const m = (from: string, subject: string, text = '', extra = {}) => ({ from: { address: from }, subject, text, sesMessageId: 'SES-1', ...extra });
const at = '2026-12-14T00:00:00Z';

describe('docket mail triage', () => {
  it('treats sign-in codes as security: masked subject, no excerpt, forwarded', () => {
    const t = triage(m('security@facebookmail.com', '482913 is your Facebook confirmation code', 'Your code is 482913. https://fb.com/x?token=abc'), 'platform');
    expect(t).toMatchObject({ category: 'security', security: true, forward: true, platform: 'meta' });
    expect(t.subject).not.toContain('482913');
    expect(t.excerpt).toBeUndefined();
  });
  it('catches password resets and new-login alerts on any channel', () => {
    expect(triage(m('noreply@shopify.com', 'Reset your password'), 'platform').security).toBe(true);
    expect(triage(m('ops@supplier.cn', 'New login to your portal'), 'supplier').security).toBe(true);
  });
  it('treats TikTok for Business code mail as security', () => {
    const t = triage(m('no-reply@ads-service.tiktok.com', 'TikTok for Business Verification help', 'Dear customer, Here is the code you requested to access your TikTok for Business Account. Enter the code 482913.'), 'platform');
    expect(t).toMatchObject({ security: true, forward: true });
  });
  it('masks stray digit codes in ordinary excerpts', () => {
    expect(triage(m('x@acme.com', 'Hello', 'ref 482913 thanks'), 'supplier').excerpt).toBe('ref •••••• thanks');
  });
  it('ranks a restricted ad account critical and forwards it', () => {
    const t = triage(m('advertise-noreply@support.facebook.com', 'Your ad account has been restricted', 'We restricted your ad account because...'), 'platform');
    expect(t).toMatchObject({ category: 'account-restricted', severity: 'critical', forward: true, platform: 'meta' });
  });
  it('classifies ad rejection, failed payment and receipts', () => {
    expect(triage(m('x@facebookmail.com', 'Your ad was rejected'), 'platform').category).toBe('ad-rejected');
    expect(triage(m('x@facebookmail.com', 'Payment failed for ad account 123'), 'platform').category).toBe('billing-failed');
    expect(triage(m('x@facebookmail.com', 'Your Meta ads receipt'), 'platform')).toMatchObject({ category: 'billing-receipt', severity: 'info', forward: false });
  });
  it('classifies supplier delays with lead time and shipments with tracking', () => {
    const d = triage(m('sales@acme-tools.com', 'Order #10442 delayed', 'Revised lead time is 9 business days.'), 'supplier');
    expect(d).toMatchObject({ category: 'delayed', severity: 'high' });
    expect(d.entities).toMatchObject({ orderIds: ['10442'], leadTimeDays: 9 });
    const s = triage(m('sales@acme-tools.com', 'Your order has shipped', 'Carrier: DHL. Tracking number: JD014600006281133345'), 'supplier');
    expect(s.category).toBe('shipped');
    expect(s.entities).toMatchObject({ carrier: 'dhl', tracking: ['JD014600006281133345'] });
  });
  it('a stranger cannot raise high severity on a supplier channel', () => {
    expect(triage(m('who@random.biz', 'URGENT: product discontinued', '', { sender: 'stranger' }), 'supplier').severity).toBe('normal');
  });
  it('redacts links to hosts, emails and phone numbers', () => {
    const r = redact('Call +44 20 7946 0958 or mail jo@buyer.com, see https://track.example.com/a?b=c');
    expect(r).toBe('Call [phone] or mail [email], see [link: track.example.com]');
    expect(maskDigits('code 1234')).toBe('code ••••');
  });
  it('maps subdomains to platforms', () => {
    expect(platformOf('mail.shopify.com')).toBe('shopify');
    expect(platformOf('acme.com')).toBeUndefined();
  });
  it('extracts amounts', () => {
    expect(extractEntities('Total due: $1,240.50').amounts).toEqual(['$1,240.50']);
  });
});

describe('docket mail plan', () => {
  const supplier: Supplier = { id: 'acme', name: 'Acme', domains: ['@acme-tools.com'], products: [], baselineLeadTimeDays: 5, status: 'active', createdAt: at, updatedAt: at };
  const account: Account = { id: 'meta-ads', platform: 'meta', label: 'Ads', channel: 'calm-otter-1a2b', status: 'planned', createdAt: at, updatedAt: at };
  const platformCh: Channel = { local: 'calm-otter-1a2b', address: 'calm-otter-1a2b@parc.land', purpose: 'platform', label: 'platforms', createdAt: at, updatedAt: at };

  it('matches a supplier by domain and flags lead-time drift', () => {
    const p = plan(m('sales@eu.acme-tools.com', 'Shipment delayed', 'now 9 days'), null, 'quiet-heron-7f3k', [supplier], [], at);
    expect(p.event).toMatchObject({ id: 'ses-1', purpose: 'supplier', supplierId: 'acme', status: 'open' });
    expect(p.supplier).toMatchObject({ lastLeadTimeDays: 9, status: 'attention' });
  });
  it('a receipt activates a planned account and is auto-acknowledged', () => {
    const p = plan(m('x@facebookmail.com', 'Your receipt'), platformCh, 'calm-otter-1a2b', [], [account], at);
    expect(p.account?.status).toBe('active');
    expect(p.event.status).toBe('ack');
  });
  it('picks the account on the sender\'s platform when accounts share an address', () => {
    const ig: Account = { ...account, id: 'instagram', platform: 'instagram', status: 'active' };
    expect(plan(m('no-reply@mail.instagram.com', 'Your post was removed'), platformCh, 'calm-otter-1a2b', [], [account, ig], at).event.accountId).toBe('instagram');
    expect(plan(m('x@facebookmail.com', 'Your receipt'), platformCh, 'calm-otter-1a2b', [], [account, ig], at).event.accountId).toBe('meta-ads');
  });
  it('leaves mail from a platform with no account unassigned', () => {
    const ig: Account = { ...account, id: 'instagram', platform: 'instagram', status: 'active' };
    expect(plan(m('no-reply@ads-service.tiktok.com', 'Your code'), platformCh, 'calm-otter-1a2b', [], [ig], at).event.accountId).toBeUndefined();
  });
  it('a restriction puts the account in attention; a security code does not', () => {
    expect(plan(m('x@facebookmail.com', 'Ad account disabled'), platformCh, 'calm-otter-1a2b', [], [{ ...account, status: 'active' }], at).account?.status).toBe('attention');
    const sec = plan(m('x@facebookmail.com', '123456 is your code'), platformCh, 'calm-otter-1a2b', [], [{ ...account, status: 'active' }], at);
    expect(sec.account?.status).toBe('active');
    expect(sec).toMatchObject({ forward: true, event: { security: true, status: 'open', forwarded: true } });
    expect(JSON.stringify(sec.event)).not.toContain('123456');
  });
});
