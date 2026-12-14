/**
 * ADR-0101 phase 1: readable addresses, the vanity policy, system templates,
 * sendSystem (rate limits, HTTP-hidden) and inbound recipient resolution.
 */
import type { SES } from 'aws-sdk';
import {
  mintLocalPart,
  isRandomShape,
  normaliseLocal,
  vanityRefusal,
  ADJECTIVES,
  NOUNS,
  RESERVED_LOCALS,
  SYSTEM_LOCALS,
} from '../services/mail/address';
import { renderTemplate, TemplateError } from '../services/mail/templates';
import { createMemoryMailStore } from '../services/mail/store';
import { __setSes } from '../services/mail/ses';
import { summariseInbound, isSesReceiptEvent, type SesReceiptEvent } from '../services/mail/inbound';

process.env.MAIL_DOMAIN = 'parc.land';
process.env.MAIL_LINK_ORIGIN = 'https://parc.land';
process.env.SERVICE_NAME = 'mail';

// Imported after env is set.
import { handler, __setMailStore, LIMITS } from '../services/mail/service';

describe('readable random addresses', () => {
  it('mints word-word-xxxx with the random shape', () => {
    for (let i = 0; i < 200; i++) {
      const l = mintLocalPart();
      expect(isRandomShape(l)).toBe(true);
      const [a, n] = l.split('-');
      expect(ADJECTIVES).toContain(a);
      expect(NOUNS).toContain(n);
    }
  });
  it('word lists have no duplicates and no overlap with each other', () => {
    expect(new Set(ADJECTIVES).size).toBe(ADJECTIVES.length);
    expect(new Set(NOUNS).size).toBe(NOUNS.length);
    expect(ADJECTIVES.filter((w) => (NOUNS as readonly string[]).includes(w))).toEqual([]);
  });
  it('normalises case and strips a +tag', () => {
    expect(normaliseLocal('Quiet-Heron-7F3K+abc')).toEqual({ base: 'quiet-heron-7f3k', tag: 'abc' });
    expect(normaliseLocal('drive')).toEqual({ base: 'drive' });
  });
});

describe('vanity policy', () => {
  it('allows your own username and names that can never be usernames', () => {
    expect(vanityRefusal('c15r', 'c15r')).toBeNull();
    expect(vanityRefusal('first.last', 'bob')).toBeNull();
    expect(vanityRefusal('drive-box', 'c15r')).toBeNull();
  });
  it("holds plain names for the user who has or will register them, unless auth reserves the username", () => {
    expect(vanityRefusal('alice', 'bob')).toBe('username_owned');
    expect(vanityRefusal('drive', 'c15r')).toBe('username_owned');
    expect(vanityRefusal('team', 'c15r')).toBeNull(); // a reserved username: nobody can ever register it
  });
  it('refuses reserved names, the random shape and bad shapes', () => {
    expect(vanityRefusal('postmaster', 'c15r')).toBe('reserved');
    expect(vanityRefusal('no-reply', 'c15r')).toBe('reserved');
    expect(vanityRefusal('quiet-heron-7f3k', 'c15r')).toBe('random_shape');
    expect(vanityRefusal('-x', 'c15r')).toBe('invalid_shape');
    expect(vanityRefusal('a..b', 'c15r')).toBe('invalid_shape');
    expect(vanityRefusal('x'.repeat(40), 'c15r')).toBe('invalid_shape');
  });
});

describe('system templates', () => {
  it('renders text + html with the link and escapes values', () => {
    const r = renderTemplate('recovery', { link: 'https://parc.land/auth/recover?t=1', user: '<b>c15r</b>', expiresMinutes: 15 }, 'https://parc.land');
    expect(r.subject).toMatch(/Recover/);
    expect(r.text).toContain('https://parc.land/auth/recover?t=1');
    expect(r.html).toContain('&lt;b&gt;c15r&lt;/b&gt;');
    expect(r.html).not.toContain('<b>c15r</b>');
  });
  it('refuses off-origin and non-https links', () => {
    expect(() => renderTemplate('verify', { link: 'https://evil.example/x' }, 'https://parc.land')).toThrow(TemplateError);
    expect(() => renderTemplate('signin', { link: 'http://parc.land/x' }, 'https://parc.land')).toThrow(TemplateError);
    expect(() => renderTemplate('verify', {}, 'https://parc.land')).toThrow(TemplateError);
  });
});

describe('sendSystem', () => {
  const sent: SES.SendEmailRequest[] = [];
  beforeEach(() => {
    sent.length = 0;
    __setMailStore(createMemoryMailStore());
    __setSes({
      sendEmail: (req: SES.SendEmailRequest) => {
        sent.push(req);
        return { promise: async () => ({ MessageId: `m-${sent.length}` }) };
      },
    } as unknown as SES);
  });
  const invoke = (payload: unknown) => handler({ __command: 'sendSystem', payload }) as Promise<{ ok: boolean; result: { ok: boolean; messageId?: string; error?: string } }>;

  it('sends from no-reply@ to one recipient', async () => {
    const res = await invoke({ to: 'Someone@Example.com', template: 'verify', vars: { link: 'https://parc.land/v?t=x' } });
    expect(res.result).toEqual({ ok: true, messageId: 'm-1' });
    expect(sent[0].Source).toBe('parc.land <no-reply@parc.land>');
    expect(sent[0].Destination.ToAddresses).toEqual(['someone@example.com']);
  });
  it('refuses bad recipients, its own domain, and off-origin links without sending', async () => {
    expect((await invoke({ to: 'nope', template: 'verify', vars: { link: 'https://parc.land/v' } })).result.error).toBe('invalid_recipient');
    expect((await invoke({ to: 'x@parc.land', template: 'verify', vars: { link: 'https://parc.land/v' } })).result.error).toBe('own_domain_recipient');
    expect((await invoke({ to: 'a@example.com', template: 'verify', vars: { link: 'https://evil.example/v' } })).result.error).toBe('link_off_origin');
    expect(sent).toHaveLength(0);
  });
  it('rate-limits per recipient per hour', async () => {
    for (let i = 0; i < LIMITS.perRecipientPerHour; i++) {
      expect((await invoke({ to: 'a@example.com', template: 'signin', vars: { link: 'https://parc.land/s' } })).result.ok).toBe(true);
    }
    expect((await invoke({ to: 'a@example.com', template: 'signin', vars: { link: 'https://parc.land/s' } })).result.error).toBe('rate_limited');
    expect((await invoke({ to: 'b@example.com', template: 'signin', vars: { link: 'https://parc.land/s' } })).result.ok).toBe(true);
  });
  it('is hidden from the public HTTP route', async () => {
    const res = (await handler({
      rawPath: '/mail/sendSystem',
      requestContext: { http: { method: 'POST', path: '/mail/sendSystem' } },
      headers: { host: 'x' },
      body: JSON.stringify({ to: 'a@example.com', template: 'notice', vars: { subject: 's', body: 'b' } }),
    })) as { statusCode: number };
    expect(res.statusCode).toBe(404);
    expect(sent).toHaveLength(0);
  });
  it('seeds system and reserved rows so they resolve as non-deliverable', async () => {
    const res = (await handler({ __command: 'resolveAddress', payload: { local: 'PostMaster' } })) as { result: { kind: string } };
    expect(res.result.kind).toBe('reserved');
    const nr = (await handler({ __command: 'resolveAddress', payload: { local: SYSTEM_LOCALS[0] } })) as { result: { kind: string } };
    expect(nr.result.kind).toBe('system');
    expect(RESERVED_LOCALS.length).toBeGreaterThan(10);
  });
});

describe('inbound resolution', () => {
  const event = (recipients: string[], verdicts: Partial<Record<'spam' | 'virus', string>> = {}): SesReceiptEvent => ({
    Records: [
      {
        eventSource: 'aws:ses',
        ses: {
          mail: { messageId: 'mid', source: 'a@example.com', destination: recipients, commonHeaders: { subject: 'hi' } },
          receipt: { recipients, spamVerdict: { status: verdicts.spam ?? 'PASS' }, virusVerdict: { status: verdicts.virus ?? 'PASS' } },
        },
      },
    ],
  });
  const store = createMemoryMailStore();
  beforeAll(async () => {
    await store.seed('t');
    await store.claimAddress({ local: 'quiet-heron-7f3k', kind: 'random', state: 'active', owner: 'c15r', cellId: 'lit-1234', createdAt: 't' });
    await store.claimAddress({ local: 'gone-fox-0000', kind: 'random', state: 'retired', owner: 'c15r', createdAt: 't' });
  });
  const lookup = (l: string) => store.getAddress(l);

  it('recognises SES receipt events', () => {
    expect(isSesReceiptEvent(event(['x@parc.land']))).toBe(true);
    expect(isSesReceiptEvent({ __command: 'x', payload: {} })).toBe(false);
  });
  it('delivers live addresses (with +tag) and refuses tombstones, reserved and unknown', async () => {
    const [s] = await summariseInbound(
      event(['Quiet-Heron-7f3k+t1@parc.land', 'gone-fox-0000@parc.land', 'postmaster@parc.land', 'who@parc.land', 'x@other.org']),
      'parc.land',
      lookup,
    );
    expect(s.outcomes.map((o) => o.disposition)).toEqual(['deliver', 'not_deliverable', 'not_deliverable', 'no_such_address', 'other_domain']);
    expect(s.outcomes[0]).toMatchObject({ owner: 'c15r', cellId: 'lit-1234', tag: 't1' });
  });
  it('drops spam and viruses before lookup', async () => {
    const [s] = await summariseInbound(event(['quiet-heron-7f3k@parc.land'], { virus: 'FAIL' }), 'parc.land', lookup);
    expect(s.outcomes[0].disposition).toBe('drop_virus');
  });
});
