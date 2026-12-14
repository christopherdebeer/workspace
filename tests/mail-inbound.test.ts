/**
 * ADR-0101 phase 2: inbox-address tools (mint/addresses/retire/allow), the
 * owner's verified email arriving from auth, owner-only inbound intake
 * (DMARC + sender allow-list), and the workspace writing the `email` fact.
 */
import { createMemoryMailStore } from '../services/mail/store';
import { receive, TEXT_CAP, type ReceiveDeps } from '../services/mail/receive';
import { senderMatches, normaliseSenderRule, isRandomShape } from '../services/mail/address';
import type { SesReceiptEvent } from '../services/mail/inbound';
import { createMailReceivedHandler, createWorkspaceCommands } from '../services/workspace/handlers';
import { createMemoryGrantStore } from '../services/workspace/grants';
import { createObservedState, createMemoryStateStore } from '../platform/runtime';
import type { ServiceContext } from '../platform/runtime';

process.env.MAIL_DOMAIN = 'parc.land';
process.env.SERVICE_NAME = 'mail';

import { handler, __setMailStore, MAX_ACTIVE_PER_OWNER } from '../services/mail/service';

const raw = (o: { from?: string; to?: string; subject?: string; body?: string; html?: string; attach?: boolean }) => {
  const head = [`From: ${o.from ?? 'Chris <me@gmail.com>'}`, `To: ${o.to ?? 'quiet-heron-7f3k@parc.land'}`, `Subject: ${o.subject ?? 'hello'}`, 'Message-ID: <abc@gmail.com>', 'MIME-Version: 1.0'];
  if (o.html) return Buffer.from([...head, 'Content-Type: text/html; charset=utf-8', '', o.html].join('\r\n'));
  if (o.attach) {
    return Buffer.from(
      [...head, 'Content-Type: multipart/mixed; boundary="b"', '', '--b', 'Content-Type: text/plain', '', o.body ?? 'see attached', '--b',
        'Content-Type: text/plain; name="notes.txt"', 'Content-Disposition: attachment; filename="notes.txt"', '', 'attached words', '--b--', ''].join('\r\n'),
    );
  }
  return Buffer.from([...head, 'Content-Type: text/plain; charset=utf-8', '', o.body ?? 'hi there'].join('\r\n'));
};

const sesEvent = (recipients: string[], dmarc = 'PASS', id = 'm1'): SesReceiptEvent => ({
  Records: [
    {
      eventSource: 'aws:ses',
      ses: {
        mail: { messageId: id, source: 'me@gmail.com', destination: recipients, commonHeaders: { subject: 'hello' } },
        receipt: { recipients, spamVerdict: { status: 'PASS' }, virusVerdict: { status: 'PASS' }, dmarcVerdict: { status: dmarc } },
      },
    },
  ],
});

function depsFor(store: ReturnType<typeof createMemoryMailStore>, message: Buffer) {
  const puts: Record<string, string> = {};
  const emitted: Array<{ type: string; detail: Record<string, unknown> }> = [];
  const deps: ReceiveDeps = {
    store,
    domain: 'parc.land',
    getRaw: async (k) => {
      expect(k.startsWith('raw/')).toBe(true);
      return message;
    },
    putObject: async (k, b) => void (puts[k] = b.toString()),
    emit: async (type, detail) => void emitted.push({ type, detail }),
    log: () => {},
    linkOrigin: 'https://parc.land',
    systemFrom: 'parc.land <no-reply@parc.land>',
    sendRaw: async () => 'sent',
    sendSystemMail: async () => 'sent',
    getObject: async (k) => Buffer.from(puts[k] ?? ''),
    callCell: async () => {},
  };
  return { deps, puts, emitted };
}

describe('sender rules', () => {
  it('normalises exact addresses and @domains, refuses junk', () => {
    expect(normaliseSenderRule(' Me@Gmail.com ')).toBe('me@gmail.com');
    expect(normaliseSenderRule('@Example.org')).toBe('@example.org');
    expect(normaliseSenderRule('nope')).toBeNull();
  });
  it('matches exact and domain rules only', () => {
    expect(senderMatches('me@gmail.com', ['me@gmail.com'])).toBe(true);
    expect(senderMatches('x@example.org', ['@example.org'])).toBe(true);
    expect(senderMatches('x@evil-example.org', ['@example.org'])).toBe(false);
    expect(senderMatches('you@gmail.com', ['me@gmail.com'])).toBe(false);
  });
});

describe('inbound intake', () => {
  let store: ReturnType<typeof createMemoryMailStore>;
  beforeEach(async () => {
    store = createMemoryMailStore();
    await store.seed('t');
    await store.claimAddress({ local: 'quiet-heron-7f3k', kind: 'random', state: 'active', owner: 'c15r', createdAt: 't' });
    await store.setOwnerEmail('c15r', 'me@gmail.com');
  });

  it("delivers the owner's own DMARC-passing mail as mail.received", async () => {
    const { deps, emitted } = depsFor(store, raw({ body: 'buy milk' }));
    const res = await receive(sesEvent(['quiet-heron-7f3k+todo@parc.land']), deps);
    expect(res).toEqual([{ recipient: 'quiet-heron-7f3k+todo@parc.land', disposition: 'deliver', delivered: ['fact'] }]);
    expect(emitted[0].detail.key).toBe('mail/in/quiet-heron-7f3k/m1');
    expect(emitted).toHaveLength(1);
    const d = emitted[0].detail as { owner: string; tags: string[]; value: { from: { address: string; name?: string }; text: string; tag?: string; subject: string; verdicts: { dmarc: string } } };
    expect(emitted[0].type).toBe('mail.received');
    expect(d.owner).toBe('c15r');
    expect(d.tags).toEqual(['email', 'untrusted']);
    expect(d.value).toMatchObject({ from: { address: 'me@gmail.com', name: 'Chris' }, subject: 'hello', tag: 'todo' });
    expect(d.value.text.trim()).toBe('buy milk');
    expect(d.value.verdicts.dmarc).toBe('PASS');
  });

  it('refuses mail without a DMARC pass, even from the owner', async () => {
    const { deps, emitted } = depsFor(store, raw({}));
    const res = await receive(sesEvent(['quiet-heron-7f3k@parc.land'], 'FAIL'), deps);
    expect(res[0].disposition).toBe('unauthenticated_sender');
    expect(emitted).toEqual([]);
  });

  it('refuses strangers until allowed, then accepts them', async () => {
    const stranger = raw({ from: 'bob@example.org' });
    let run = depsFor(store, stranger);
    expect((await receive(sesEvent(['quiet-heron-7f3k@parc.land']), run.deps))[0].disposition).toBe('refused_sender');
    expect(run.emitted).toEqual([]);
    await store.updateAddress('quiet-heron-7f3k', { allowSenders: ['@example.org'] });
    run = depsFor(store, stranger);
    expect((await receive(sesEvent(['quiet-heron-7f3k@parc.land']), run.deps))[0].disposition).toBe('deliver');
  });

  it('renders HTML-only mail to text and stores the HTML by reference', async () => {
    const { deps, emitted, puts } = depsFor(store, raw({ html: '<p>Hello <b>world</b></p>' }));
    await receive(sesEvent(['quiet-heron-7f3k@parc.land']), deps);
    const v = emitted[0].detail.value as { text: string; htmlRef: string };
    expect(v.text).toContain('Hello');
    expect(v.text).toContain('world');
    expect(v.htmlRef).toBe('bodies/m1.html');
    expect(puts['bodies/m1.html']).toContain('<b>world</b>');
  });

  it('stores attachments in S3 and puts refs, not bytes, on the fact', async () => {
    const { deps, emitted, puts } = depsFor(store, raw({ attach: true }));
    await receive(sesEvent(['quiet-heron-7f3k@parc.land']), deps);
    const v = emitted[0].detail.value as { attachments: Array<{ name: string; ref: string }> };
    expect(v.attachments).toEqual([expect.objectContaining({ name: 'notes.txt', ref: 'attachments/m1/1-notes.txt' })]);
    expect(puts['attachments/m1/1-notes.txt']).toBe('attached words');
  });

  it('caps the text it carries', async () => {
    const { deps, emitted } = depsFor(store, raw({ body: 'x'.repeat(TEXT_CAP + 500) }));
    await receive(sesEvent(['quiet-heron-7f3k@parc.land']), deps);
    const v = emitted[0].detail.value as { text: string; textTruncated?: boolean };
    expect(v.text.length).toBe(TEXT_CAP);
    expect(v.textTruncated).toBe(true);
  });

  it('never parses mail for unknown or retired addresses', async () => {
    await store.updateAddress('quiet-heron-7f3k', { state: 'retired', retiredAt: 't' });
    const { deps, emitted } = depsFor(store, Buffer.from('not even mime'));
    deps.getRaw = async () => {
      throw new Error('should not fetch');
    };
    const res = await receive(sesEvent(['quiet-heron-7f3k@parc.land', 'who@parc.land']), deps);
    expect(res.map((r) => r.disposition)).toEqual(['not_deliverable', 'no_such_address']);
    expect(emitted).toEqual([]);
  });
});

describe('address tools', () => {
  const store = createMemoryMailStore();
  beforeAll(() => __setMailStore(store));
  const call = (command: string, payload: unknown, user: string | null = 'c15r') =>
    handler({ __command: command, payload, ...(user ? { user, scopes: ['write:workspace'] } : {}) }) as Promise<{ ok: boolean; result?: Record<string, unknown>; error?: { message: string } }>;

  it('mints a readable address for the caller and lists it', async () => {
    const res = await call('mint', { label: 'receipts' });
    expect(res.ok).toBe(true);
    const address = res.result!.address as string;
    expect(address.endsWith('@parc.land')).toBe(true);
    expect(isRandomShape(address.split('@')[0])).toBe(true);
    expect(res.result).toMatchObject({ kind: 'random', state: 'active', label: 'receipts', allowSenders: [] });
    const list = await call('addresses', {});
    expect((list.result!.addresses as Array<{ address: string }>).map((a) => a.address)).toContain(address);
  });

  it('requires a signed-in caller', async () => {
    expect((await call('mint', {}, null)).ok).toBe(false);
  });

  it("allows senders and retires only the caller's own addresses", async () => {
    const { result } = await call('mint', {});
    const address = result!.address as string;
    expect((await call('allow', { address, senders: ['@Example.org', 'a@b.com'] })).result).toMatchObject({ allowSenders: ['@example.org', 'a@b.com'] });
    expect((await call('allow', { address, senders: ['junk'] })).ok).toBe(false);
    expect((await call('retire', { address }, 'mallory')).ok).toBe(false);
    expect((await call('retire', { address: address.split('@')[0] })).result).toMatchObject({ state: 'retired' });
    expect((await store.getAddress(address.split('@')[0]))?.state).toBe('retired');
  });

  it('caps active addresses per owner', async () => {
    for (let i = 0; i < MAX_ACTIVE_PER_OWNER; i++) await call('mint', {}, 'hoarder');
    const res = await call('mint', {}, 'hoarder');
    expect(res.ok).toBe(false);
  });

  it('describes its tools with workspace scopes', async () => {
    const res = (await handler({ __command: 'describeTools', payload: {} })) as { result: { tools: Array<{ name: string; scope: string }> } };
    expect(res.result.tools.map((t) => t.name).sort()).toEqual(['addresses', 'allow', 'approve', 'claim', 'deliver', 'grantVanity', 'intake', 'mint', 'retire']);
    expect(res.result.tools.find((t) => t.name === 'mint')?.scope).toBe('write:workspace');
  });

  it("records the owner's verified email from auth only", async () => {
    await handler({ source: 'cell-evil', 'detail-type': 'auth.email.verified', detail: { username: 'c15r', email: 'evil@x.com' } } as never);
    expect(await store.getOwnerEmail('c15r')).toBeUndefined();
    await handler({ source: 'auth', 'detail-type': 'auth.email.verified', detail: { userId: 'u', username: 'c15r', email: 'Me@Gmail.com' } } as never);
    expect(await store.getOwnerEmail('c15r')).toBe('me@gmail.com');
  });
});

describe('workspace: mail.received → email fact', () => {
  const sstore = createMemoryStateStore();
  const state = createObservedState(sstore);
  const grants = createMemoryGrantStore();
  const handle = createMailReceivedHandler(() => ({ state, grants }));
  const ctx = {
    identity: { scopes: [] },
    config: {},
    events: { emit: async () => {} },
    logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
  } as unknown as ServiceContext;
  const detail = { owner: 'c15r', key: 'mail/in/quiet-heron-7f3k/m1', value: { subject: 'hello', text: 'buy milk' }, tags: ['email', 'untrusted'] };

  it('writes the fact in the owner slice, typed email and tagged untrusted', async () => {
    await handle(detail, ctx, { source: 'mail', detailType: 'mail.received' });
    const f = await state.get('c15r', 'mail/in/quiet-heron-7f3k/m1');
    expect(f?.value).toEqual({ subject: 'hello', text: 'buy milk' });
    expect(f?._meta.type).toBe('email');
    expect(f?._meta.tags).toEqual(['email', 'untrusted']);
    const peek = await createWorkspaceCommands(() => ({ state, grants })).peek({ key: 'mail/in/quiet-heron-7f3k/m1' }, { ...ctx, identity: { user: 'c15r', scopes: ['workspace:read'] } } as ServiceContext);
    expect(peek?.value).toBeTruthy();
  });

  it('refuses any other source and keys outside mail/in/', async () => {
    await handle({ ...detail, key: 'mail/in/x/forged' }, ctx, { source: 'cell-evil', detailType: 'mail.received' });
    await handle({ ...detail, key: 'notes/forged' }, ctx, { source: 'mail', detailType: 'mail.received' });
    expect(await state.get('c15r', 'mail/in/x/forged')).toBeFalsy();
    expect(await state.get('c15r', 'notes/forged')).toBeFalsy();
  });
});
