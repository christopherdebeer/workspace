/**
 * ADR-0101 phase 3: intake modes (owner/screen/open), SPF-aligned identity,
 * stranger caps, the hold queue and approval release, vanity claims, cell-bound
 * addresses, and the workspace calling a cell's onMail.
 */
import type { S3, EventBridge, SES } from 'aws-sdk';
import { __setSes } from '../services/mail/ses';
import { deliverMessage, sha256, type EmailMessage } from '../services/mail/deliver';
import { createMemoryMailStore } from '../services/mail/store';
import { receive, STRANGER_CAPS, MAX_MESSAGE_BYTES, type ReceiveDeps } from '../services/mail/receive';
import { fromAligned, strangerAuthenticated } from '../services/mail/address';
import type { SesReceiptEvent } from '../services/mail/inbound';
import { __setLambda } from '../platform/runtime/service-client';
import { __setEventBridge } from '../platform/runtime/events';
import { createMailReceivedHandler } from '../services/workspace/handlers';
import { createMemoryGrantStore } from '../services/workspace/grants';
import { createObservedState, createMemoryStateStore } from '../platform/runtime';
import type { ServiceContext } from '../platform/runtime';

process.env.MAIL_DOMAIN = 'parc.land';
process.env.SERVICE_NAME = 'mail';
process.env.MAIL_BUCKET = 'mail-bucket';
process.env.MAIL_ADMIN_USERNAMES = 'c15r';
process.env.EVENT_BUS_NAME = 'bus';
process.env.SERVICE_REGISTRY = JSON.stringify({ cells: 'cells-fn' });

import { handler, __setMailStore, __setMailS3 } from '../services/mail/service';

const raw = (from = 'Bob <bob@example.org>', body = 'hello from bob') =>
  Buffer.from([`From: ${from}`, 'To: x@parc.land', 'Subject: hi', 'MIME-Version: 1.0', 'Content-Type: text/plain', '', body].join('\r\n'));

const sesEvent = (local: string, v: Record<string, string>, id = 'm1', source = 'bounce@example.org'): SesReceiptEvent => ({
  Records: [
    {
      eventSource: 'aws:ses',
      ses: {
        mail: { messageId: id, source, destination: [`${local}@parc.land`], commonHeaders: { subject: 'hi' } },
        receipt: {
          recipients: [`${local}@parc.land`],
          spamVerdict: { status: 'PASS' },
          virusVerdict: { status: 'PASS' },
          ...(v.spf ? { spfVerdict: { status: v.spf } } : {}),
          ...(v.dkim ? { dkimVerdict: { status: v.dkim } } : {}),
          ...(v.dmarc ? { dmarcVerdict: { status: v.dmarc } } : {}),
        },
      },
    },
  ],
});

const STRANGER = { spf: 'PASS', dkim: 'PASS', dmarc: 'GRAY' };

function depsFor(store: ReturnType<typeof createMemoryMailStore>, message: Buffer, objects: Record<string, string> = {}) {
  const emitted: Array<Record<string, unknown>> = [];
  const raws: Array<{ source: string; to: string[]; raw: string }> = [];
  const notices: Array<{ to: string; subject: string; text: string }> = [];
  const deps: ReceiveDeps = {
    store,
    domain: 'parc.land',
    getRaw: async () => message,
    putObject: async (k, b) => void (objects[k] = b.toString()),
    emit: async (_t, d) => void emitted.push(d),
    log: () => {},
    linkOrigin: 'https://parc.land',
    systemFrom: 'parc.land <no-reply@parc.land>',
    sendRaw: async (source, to, raw) => (raws.push({ source, to, raw: raw.toString() }), 'id'),
    sendSystemMail: async (to, m) => (notices.push({ to, subject: m.subject, text: m.text }), 'id'),
    getObject: async (k) => Buffer.from(objects[k] ?? ''),
    callCell: async () => {},
  };
  return { deps, emitted, objects, raws, notices };
}

describe('sender authentication', () => {
  it('aligns on DMARC pass, or SPF alignment where there is no DMARC policy', () => {
    expect(fromAligned('a@example.org', 'x@other.com', { dmarc: 'PASS' })).toBe(true);
    expect(fromAligned('a@example.org', 'bounce@mail.example.org', { dmarc: 'GRAY', spf: 'PASS' })).toBe(true);
    expect(fromAligned('a@example.org', 'bounce@sendgrid.net', { dmarc: 'GRAY', spf: 'PASS' })).toBe(false);
    expect(fromAligned('a@example.org', 'a@example.org', { dmarc: 'FAIL', spf: 'PASS' })).toBe(false);
  });
  it('lets a stranger in on SPF or DKIM unless DMARC fails', () => {
    expect(strangerAuthenticated({ spf: 'PASS', dmarc: 'GRAY' })).toBe(true);
    expect(strangerAuthenticated({ dkim: 'PASS' })).toBe(true);
    expect(strangerAuthenticated({ spf: 'FAIL', dkim: 'FAIL' })).toBe(false);
    expect(strangerAuthenticated({ spf: 'PASS', dkim: 'PASS', dmarc: 'FAIL' })).toBe(false);
  });
});

describe('intake modes', () => {
  let store: ReturnType<typeof createMemoryMailStore>;
  beforeEach(async () => {
    store = createMemoryMailStore();
    await store.seed('t');
    await store.claimAddress({ local: 'quiet-heron-7f3k', kind: 'random', state: 'active', owner: 'c15r', createdAt: 't' });
    await store.claimAddress({ local: 'c15r', kind: 'vanity', state: 'active', owner: 'c15r', createdAt: 't' });
    await store.setOwnerEmail('c15r', 'me@gmail.com');
  });

  it('owner mode (minted default) refuses an authenticated stranger', async () => {
    const { deps, emitted } = depsFor(store, raw());
    expect((await receive(sesEvent('quiet-heron-7f3k', STRANGER), deps))[0].disposition).toBe('refused_sender');
    expect(emitted).toEqual([]);
  });

  it('screen mode on a forwarding address (vanity default) holds a stranger and mails the owner a notice, no fact', async () => {
    const { deps, emitted, objects, notices, raws } = depsFor(store, raw());
    const [r] = await receive(sesEvent('c15r', STRANGER), deps);
    expect(r).toEqual({ recipient: 'c15r@parc.land', disposition: 'held', key: 'mail/held/c15r/m1' });
    expect(objects['held/m1/c15r.json']).toBeTruthy();
    expect(await store.listHeld('c15r')).toHaveLength(1);
    expect(emitted).toEqual([]);
    expect(raws).toEqual([]);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ to: 'me@gmail.com', subject: 'Held mail for c15r@parc.land' });
    expect(notices[0].text).toMatch(/bob@example\.org/);
    expect(notices[0].text).toMatch(/https:\/\/parc\.land\/auth\/mail\/approve\?t=[0-9a-z]{24}/);
    // At most one notice per sender per address per day.
    const again = depsFor(store, raw());
    await receive(sesEvent('c15r', STRANGER, 'm2'), again.deps);
    expect(again.notices).toEqual([]);
  });

  it('screen mode on a fact address holds a stranger as a held fact without the body', async () => {
    await store.updateAddress('c15r', { deliver: ['fact'] });
    const { deps, emitted, objects } = depsFor(store, raw());
    const [r] = await receive(sesEvent('c15r', STRANGER), deps);
    expect(r).toEqual({ recipient: 'c15r@parc.land', disposition: 'held', key: 'mail/held/c15r/m1' });
    expect(JSON.parse(objects['held/m1/c15r.json'])).toMatchObject({ text: expect.stringContaining('hello from bob'), sender: 'stranger' });
    expect(await store.listHeld('c15r')).toEqual([expect.objectContaining({ id: 'm1', sender: 'bob@example.org', owner: 'c15r' })]);
    const v = emitted[0].value as Record<string, unknown>;
    expect(v).toMatchObject({ held: true, from: { address: 'bob@example.org' }, subject: 'hi', preview: 'hello from bob' });
    expect(v.text).toBeUndefined();
    expect(emitted[0].tags).toEqual(['email', 'held', 'untrusted']);
    expect(emitted[0].expiresInMs).toBe(30 * 86400 * 1000);
  });

  it('screen mode still delivers the owner straight through (forwarded, no fact)', async () => {
    const { deps, emitted, raws } = depsFor(store, raw('me@gmail.com'));
    expect((await receive(sesEvent('c15r', { dmarc: 'PASS', spf: 'PASS' }), deps))[0]).toMatchObject({ disposition: 'deliver', delivered: ['forward'] });
    expect(emitted).toEqual([]);
    expect(raws).toHaveLength(1);
    expect(raws[0].source).toBe('c15r@parc.land');
  });

  it('an allow-listed sender without DMARC gets in through SPF alignment', async () => {
    await store.updateAddress('quiet-heron-7f3k', { allowSenders: ['@example.org'] });
    const { deps, emitted } = depsFor(store, raw());
    expect((await receive(sesEvent('quiet-heron-7f3k', { spf: 'PASS', dmarc: 'GRAY' }, 'm1', 'bounce@mail.example.org'), deps))[0].disposition).toBe('deliver');
    expect((emitted[0].value as { sender: string }).sender).toBe('allowed');
  });

  it('a forged allow-listed From (unaligned) is treated as a stranger, not as allowed', async () => {
    await store.updateAddress('quiet-heron-7f3k', { allowSenders: ['@example.org'] });
    const { deps } = depsFor(store, raw());
    expect((await receive(sesEvent('quiet-heron-7f3k', { spf: 'PASS', dmarc: 'GRAY' }, 'm1', 'spam@elsewhere.net'), deps))[0].disposition).toBe('unauthenticated_sender');
  });

  it('open mode delivers authenticated strangers, drops unauthenticated ones, and caps per sender', async () => {
    await store.updateAddress('quiet-heron-7f3k', { intake: 'open' });
    let run = depsFor(store, raw());
    expect((await receive(sesEvent('quiet-heron-7f3k', STRANGER), run.deps))[0].disposition).toBe('deliver');
    expect((run.emitted[0].value as { sender: string }).sender).toBe('stranger');
    run = depsFor(store, raw());
    expect((await receive(sesEvent('quiet-heron-7f3k', { spf: 'FAIL', dkim: 'FAIL' }), run.deps))[0].disposition).toBe('unauthenticated_sender');
    for (let i = 1; i < STRANGER_CAPS.perSenderPerHour; i++) await receive(sesEvent('quiet-heron-7f3k', STRANGER, `m${i + 1}`), depsFor(store, raw()).deps);
    run = depsFor(store, raw());
    expect((await receive(sesEvent('quiet-heron-7f3k', STRANGER, 'over'), run.deps))[0].disposition).toBe('rate_limited');
    expect(run.emitted).toEqual([]);
  });

  it('drops messages over the size cap unparsed', async () => {
    const { deps, emitted } = depsFor(store, Buffer.alloc(MAX_MESSAGE_BYTES + 1));
    expect((await receive(sesEvent('c15r', STRANGER), deps))[0].disposition).toBe('too_large');
    expect(emitted).toEqual([]);
  });
});

describe('mail service: claim, grant, intake, approve, cell-bound mint', () => {
  const store = createMemoryMailStore();
  const objects: Record<string, string> = {};
  const busEvents: Array<{ DetailType: string; Source: string; Detail: Record<string, unknown> }> = [];
  const cells: Record<string, { cellId: string; owner: string }> = { 'c15r/inbox-bot': { cellId: 'inbox-bot-1234', owner: 'c15r' } };

  const sesRaw: Array<{ Source: string; Destinations: string[]; Data: string }> = [];
  beforeAll(async () => {
    __setMailStore(store);
    await store.setOwnerEmail('c15r', 'me@gmail.com');
    __setSes({
      sendRawEmail: (p: { Source: string; Destinations: string[]; RawMessage: { Data: Buffer } }) => ({
        promise: async () => (sesRaw.push({ Source: p.Source, Destinations: p.Destinations, Data: p.RawMessage.Data.toString() }), { MessageId: 'x' }),
      }),
      sendEmail: () => ({ promise: async () => ({ MessageId: 'y' }) }),
    } as unknown as SES);
    __setMailS3({
      getObject: ({ Key }: { Key: string }) => ({ promise: async () => ({ Body: Buffer.from(objects[Key]) }) }),
      putObject: ({ Key, Body }: { Key: string; Body: string }) => ({ promise: async () => void (objects[Key] = String(Body)) }),
    } as unknown as S3);
    __setEventBridge({
      putEvents: ({ Entries }: { Entries: Array<{ DetailType: string; Source: string; Detail: string }> }) => ({
        promise: async () => {
          for (const e of Entries) busEvents.push({ DetailType: e.DetailType, Source: e.Source, Detail: JSON.parse(e.Detail) });
          return {};
        },
      }),
    } as unknown as EventBridge);
    __setLambda({
      invoke: (p: { FunctionName: string; Payload: string }) => {
        const env = JSON.parse(p.Payload) as { __command: string; payload: { owner: string; name: string } };
        const result = p.FunctionName === 'cells-fn' && env.__command === 'resolveCell' ? (cells[`${env.payload.owner}/${env.payload.name}`] ?? null) : null;
        return { promise: async () => ({ Payload: JSON.stringify({ ok: true, result }) }) };
      },
    } as unknown as Parameters<typeof __setLambda>[0]);
  });
  afterAll(() => {
    __setLambda(undefined);
    __setEventBridge(undefined);
    __setSes(undefined);
  });

  const call = (command: string, payload: unknown, user = 'c15r') =>
    handler({ __command: command, payload, user, scopes: ['write:workspace'] }) as Promise<{ ok: boolean; result?: Record<string, unknown>; error?: string }>;

  it('claims your own username address, starting in screen; idempotent; nothing else', async () => {
    const res = await call('claim', {});
    expect(res.result).toMatchObject({ address: 'c15r@parc.land', kind: 'vanity', intake: 'screen' });
    expect((await call('claim', { local: 'c15r' })).ok).toBe(true);
    expect((await call('claim', { local: 'alice' })).ok).toBe(false);
    expect((await call('claim', {}, 'alice')).result).toMatchObject({ address: 'alice@parc.land' });
    expect((await call('claim', { local: 'postmaster' }, 'postmaster')).ok).toBe(false);
  });

  it('grants vanity names for admins only, and never another user’s username', async () => {
    expect((await call('grantVanity', { local: 'drive-box', owner: 'bob' }, 'mallory')).ok).toBe(false);
    expect((await call('grantVanity', { local: 'drive-box', owner: 'bob' })).result).toMatchObject({ address: 'drive-box@parc.land', kind: 'vanity' });
    expect((await call('grantVanity', { local: 'bob', owner: 'c15r' })).ok).toBe(false);
    expect((await call('grantVanity', { local: 'drive-box', owner: 'c15r' })).ok).toBe(false); // taken
  });

  it('sets intake modes on your own addresses only', async () => {
    expect((await call('intake', { address: 'c15r@parc.land', mode: 'open' })).result).toMatchObject({ intake: 'open' });
    expect((await call('intake', { address: 'c15r@parc.land', mode: 'everyone' })).ok).toBe(false);
    expect((await call('intake', { address: 'c15r@parc.land', mode: 'owner' }, 'alice')).ok).toBe(false);
    await call('intake', { address: 'c15r@parc.land', mode: 'screen' });
  });

  const heldValue = (from: string, id: string) => ({ from: { address: from }, to: 'c15r@parc.land', subject: 's', receivedAt: 't', text: 'b', attachments: [], sesMessageId: id, verdicts: {}, sender: 'stranger' });
  const hold = async (id: string, from: string) => {
    objects[`held/${id}/c15r.json`] = JSON.stringify(heldValue(from, id));
    await store.putHeld({ local: 'c15r', id, sender: from, owner: 'c15r', ref: `held/${id}/c15r.json`, receivedAt: `2026-12-14T00:00:${id.padStart(2, '0').slice(-2)}Z`, ttl: Math.floor(Date.now() / 1000) + 3600 });
  };

  it('approve allows the sender and releases their held mail (and only theirs) to the address destinations', async () => {
    await hold('h1', 'bob@example.org');
    await hold('h2', 'eve@spam.biz');
    const res = await call('approve', { address: 'c15r', sender: '@example.org' });
    expect(res.result).toMatchObject({ released: 1, allowSenders: ['@example.org'], deliver: ['forward'] });
    // c15r@ forwards by default: the release is a forward, plus retiring any held fact.
    expect(busEvents).toEqual([expect.objectContaining({ DetailType: 'mail.held.released', Source: 'mail', Detail: expect.objectContaining({ owner: 'c15r', key: 'mail/held/c15r/h1' }) })]);
    expect(sesRaw).toHaveLength(1);
    expect(sesRaw[0]).toMatchObject({ Source: 'c15r@parc.land', Destinations: ['me@gmail.com'] });
    expect(sesRaw[0].Data).toMatch(/bob@example\.org via parc\.land/);
    expect(sesRaw[0].Data).toMatch(/Reply-To: c15r\+r-[0-9a-z]{20}@parc\.land/);
    expect((await store.listHeld('c15r')).map((h) => h.id)).toEqual(['h2']);
  });

  it('sets destinations on non-cell addresses: forward and/or fact', async () => {
    expect((await call('deliver', { address: 'c15r', to: ['forward', 'fact'] })).result).toMatchObject({ deliver: ['forward', 'fact'] });
    expect((await call('deliver', { address: 'c15r', to: ['fax'] })).ok).toBe(false);
    expect((await call('deliver', { address: 'c15r', to: [] })).ok).toBe(false);
    expect((await call('deliver', { address: 'alice', to: ['forward'] }, 'alice')).ok).toBe(false); // alice has no verified email
    await call('deliver', { address: 'c15r', to: ['forward'] });
  });

  it('on a cell-bound address, deliver sets what goes beside the cell', async () => {
    await store.claimAddress({ local: 'tidy-otter-1111', kind: 'random', state: 'active', owner: 'c15r', cellId: 'bot-1', createdAt: 't' });
    expect((await call('addresses', {})).result.addresses).toEqual(expect.arrayContaining([expect.objectContaining({ address: 'tidy-otter-1111@parc.land', deliver: ['cell'] })]));
    expect((await call('deliver', { address: 'tidy-otter-1111', to: ['cell', 'fact'] })).result).toMatchObject({ deliver: ['cell', 'fact'] });
    expect((await call('deliver', { address: 'tidy-otter-1111', to: [] })).result).toMatchObject({ deliver: ['cell'] });
  });

  it('a held-mail link is peeked without sign-in and redeemed only by the owner', async () => {
    await hold('h3', 'carol@friends.net');
    await store.putApproval(sha256('tok-1'), { owner: 'c15r', local: 'c15r', sender: 'carol@friends.net', ttl: Math.floor(Date.now() / 1000) + 3600 });
    const peek = (await handler({ __command: 'peekApproval', payload: { token: 'tok-1' } })) as { result: unknown };
    expect(peek.result).toEqual({ address: 'c15r@parc.land', sender: 'carol@friends.net' });
    expect(((await handler({ __command: 'peekApproval', payload: { token: 'nope' } })) as { result: unknown }).result).toBeNull();
    const wrong = await call('approveByToken', { token: 'tok-1' }, 'mallory');
    expect(wrong.ok).toBe(false);
    expect(wrong.error).toMatch(/wrong_account/);
    const ok = await call('approveByToken', { token: 'tok-1' });
    expect(ok.result).toMatchObject({ address: 'c15r@parc.land', sender: 'carol@friends.net', released: 1 });
    expect((await call('approveByToken', { token: 'tok-1' })).error).toMatch(/link_expired/); // single use
  });

  it('binds a minted address to your own cell only', async () => {
    expect((await call('mint', { cell: 'inbox-bot' })).result).toMatchObject({ cellId: 'inbox-bot-1234', intake: 'owner' });
    expect((await call('mint', { cell: 'inbox-bot' }, 'mallory')).ok).toBe(false);
    expect((await call('mint', { cell: 'nope' })).ok).toBe(false);
  });
});

describe('workspace: held facts and their release', () => {
  const state = createObservedState(createMemoryStateStore());
  const grants = createMemoryGrantStore();
  const handle = createMailReceivedHandler(() => ({ state, grants }));
  const ctx = {
    identity: { scopes: [] },
    config: {},
    events: { emit: async () => {} },
    logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
  } as unknown as ServiceContext;

  it('writes held facts with an expiry timer', async () => {
    await handle({ owner: 'c15r', key: 'mail/held/c15r/h1', value: { held: true, subject: 's' }, tags: ['email', 'held', 'untrusted'], expiresInMs: 1000 }, ctx, { source: 'mail', detailType: 'mail.received' });
    const f = await state.get('c15r', 'mail/held/c15r/h1');
    expect(f?._meta.type).toBe('email');
    expect(f?._meta.timer).toBeTruthy();
  });

  it('mail.held.released retires the held fact; only from mail, only held keys', async () => {
    await handle({ owner: 'c15r', key: 'mail/held/c15r/h1' }, ctx, { source: 'cell-evil', detailType: 'mail.held.released' });
    expect((await state.get('c15r', 'mail/held/c15r/h1'))?._meta.superseded).toBe(false);
    await handle({ owner: 'c15r', key: 'notes/x' }, ctx, { source: 'mail', detailType: 'mail.held.released' });
    await handle({ owner: 'c15r', key: 'mail/held/c15r/h1' }, ctx, { source: 'mail', detailType: 'mail.held.released' });
    expect((await state.get('c15r', 'mail/held/c15r/h1'))?._meta.superseded).toBe(true);
  });
});

describe('cell delivery and reply relay', () => {
  let store: ReturnType<typeof createMemoryMailStore>;
  beforeEach(async () => {
    store = createMemoryMailStore();
    await store.seed('t');
    await store.claimAddress({ local: 'c15r', kind: 'vanity', state: 'active', owner: 'c15r', createdAt: 't', allowSenders: ['@example.org'] });
    await store.claimAddress({ local: 'tidy-otter-0000', kind: 'random', state: 'active', owner: 'c15r', cellId: 'bot-1', createdAt: 't' });
    await store.setOwnerEmail('c15r', 'me@gmail.com');
  });

  it("a cell-bound address hands the parsed message to the cell's onMail and writes nothing", async () => {
    const calls: Array<{ cellId: string; owner: string; args: Record<string, unknown> }> = [];
    const { deps, emitted, raws } = depsFor(store, raw('me@gmail.com', 'order #42'));
    deps.callCell = async (cellId, owner, args) => void calls.push({ cellId, owner, args });
    const [r] = await receive(sesEvent('tidy-otter-0000', { dmarc: 'PASS' }), deps);
    expect(r).toMatchObject({ disposition: 'deliver', delivered: ['cell'] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ cellId: 'bot-1', owner: 'c15r', args: { address: 'tidy-otter-0000@parc.land' } });
    expect((calls[0].args.message as EmailMessage).text).toContain('order #42');
    expect(emitted).toEqual([]);
    expect(raws).toEqual([]);
  });

  it('a cell that replies {forward: true} also gets the message forwarded to the owner', async () => {
    const { deps, emitted, raws } = depsFor(store, raw('me@gmail.com', 'your code is 123456'));
    deps.callCell = async () => ({ ok: true, forward: true });
    const [r] = await receive(sesEvent('tidy-otter-0000', { dmarc: 'PASS' }), deps);
    expect(r).toMatchObject({ disposition: 'deliver', delivered: ['cell', 'forward'] });
    expect(raws).toHaveLength(1);
    expect(emitted).toEqual([]);
  });

  it('a {forward: true} reply on an address that already forwards sends one copy', async () => {
    await store.updateAddress('tidy-otter-0000', { deliver: ['forward'] });
    const { deps, raws } = depsFor(store, raw('me@gmail.com'));
    deps.callCell = async () => ({ ok: true, forward: true });
    const [r] = await receive(sesEvent('tidy-otter-0000', { dmarc: 'PASS' }), deps);
    expect(r).toMatchObject({ delivered: ['cell', 'forward'] });
    expect(raws).toHaveLength(1);
  });

  it('still forwards (text only) when a stored body cannot be read back, as for released held mail', async () => {
    const { deps, raws } = depsFor(store, raw('me@gmail.com'));
    deps.callCell = async () => ({ forward: true });
    deps.getObject = async () => {
      throw new Error('AccessDenied');
    };
    const row = (await store.getAddress('tidy-otter-0000'))!;
    const value = { from: { address: 'no-reply@ads-service.tiktok.com' }, to: 'x', subject: 'code', receivedAt: 't', text: 'code 123456', htmlRef: 'bodies/m1.html', attachments: [{ name: 'a.pdf', type: 'application/pdf', size: 10, ref: 'attachments/m1/1-a.pdf' }], sesMessageId: 'm1', verdicts: {}, sender: 'allowed' as const };
    expect(await deliverMessage(row, 'm1', value, deps)).toEqual(['cell', 'forward']);
    expect(raws).toHaveLength(1);
    expect(raws[0].raw).toContain('123456');
    expect(raws[0].raw).toContain('a.pdf');
  });

  it('any other onMail reply forwards nothing', async () => {
    const { deps, raws } = depsFor(store, raw('me@gmail.com'));
    deps.callCell = async () => ({ ok: true, forward: 'yes' });
    const [r] = await receive(sesEvent('tidy-otter-0000', { dmarc: 'PASS' }), deps);
    expect(r).toMatchObject({ delivered: ['cell'] });
    expect(raws).toEqual([]);
  });

  const msg: EmailMessage = { from: { address: 'me@gmail.com' }, to: 'x', subject: 's', receivedAt: 't', text: '', attachments: [], sesMessageId: 'm1', verdicts: {}, sender: 'owner' };

  it("a failing onMail never loses the message: it's written as a fact marked with the cell's error", async () => {
    const { deps, emitted } = depsFor(store, raw('me@gmail.com'));
    deps.callCell = async () => {
      throw new Error('no onMail');
    };
    const row = (await store.getAddress('tidy-otter-0000'))!;
    expect(await deliverMessage(row, 'm1', msg, deps)).toEqual(['fact']);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ key: 'mail/in/tidy-otter-0000/m1', value: { cellError: 'no onMail' } });
  });

  it("a cell-bound address can keep a durable fact beside the cell's handling", async () => {
    const calls: string[] = [];
    const { deps, emitted } = depsFor(store, raw('me@gmail.com'));
    deps.callCell = async (cellId) => void calls.push(cellId);
    await store.updateAddress('tidy-otter-0000', { deliver: ['fact'] });
    const row = (await store.getAddress('tidy-otter-0000'))!;
    expect(await deliverMessage(row, 'm1', msg, deps)).toEqual(['cell', 'fact']);
    expect(calls).toEqual(['bot-1']);
    expect(emitted).toHaveLength(1);
    expect((emitted[0].value as EmailMessage).cellError).toBeUndefined();

    // ...and when the cell fails, the fact it already writes is the only copy (no duplicate).
    const failing = depsFor(store, raw('me@gmail.com'));
    failing.deps.callCell = async () => {
      throw new Error('boom');
    };
    expect(await deliverMessage(row, 'm2', msg, failing.deps)).toEqual(['fact']);
    expect(failing.emitted).toHaveLength(1);
  });

  it("relays the owner's reply to the original sender from the parc.land address, never leaking the owner's address", async () => {
    // Bob writes to c15r@ (allowed) → forwarded to Gmail with a reply token.
    const first = depsFor(store, raw('Bob <bob@example.org>'));
    await receive(sesEvent('c15r', { dmarc: 'PASS' }), first.deps);
    expect(first.raws).toHaveLength(1);
    const token = [...store.threads.keys()][0];
    expect(first.raws[0].raw).toContain(`c15r+r-${token}@parc.land`);

    // The owner replies from Gmail to the reply address.
    const replyBody = 'Thanks Bob!\n\n> [parc.land] From Bob <bob@example.org> to c15r@parc.land. Replying goes back through parc.land; your address stays private.\n> hello from bob';
    const reply = depsFor(store, raw('Chris <me@gmail.com>', replyBody));
    const [r] = await receive(sesEvent(`c15r+r-${token}`, { dmarc: 'PASS' }, 'm2', 'me@gmail.com'), reply.deps);
    expect(r.disposition).toBe('replied');
    expect(reply.raws).toHaveLength(1);
    expect(reply.raws[0]).toMatchObject({ source: 'c15r@parc.land', to: ['bob@example.org'] });
    expect(reply.raws[0].raw).toMatch(/^From: c15r@parc\.land/m);
    expect(reply.raws[0].raw).not.toMatch(/gmail\.com/i);
    expect(reply.raws[0].raw).not.toContain('[parc.land] From');
    expect(reply.raws[0].raw).toContain('Thanks Bob!');
  });

  it('refuses anyone but the authenticated owner on a reply address, and unknown tokens', async () => {
    const first = depsFor(store, raw('Bob <bob@example.org>'));
    await receive(sesEvent('c15r', { dmarc: 'PASS' }), first.deps);
    const token = [...store.threads.keys()][0];
    const stranger = depsFor(store, raw('Bob <bob@example.org>'));
    expect((await receive(sesEvent(`c15r+r-${token}`, { dmarc: 'PASS' }, 'm3'), stranger.deps))[0].disposition).toBe('refused_reply');
    const spoof = depsFor(store, raw('me@gmail.com'));
    expect((await receive(sesEvent(`c15r+r-${token}`, { dmarc: 'FAIL', spf: 'PASS' }, 'm4'), spoof.deps))[0].disposition).toBe('refused_reply');
    const unknown = depsFor(store, raw('me@gmail.com'));
    expect((await receive(sesEvent('c15r+r-nosuchtoken', { dmarc: 'PASS' }, 'm5'), unknown.deps))[0].disposition).toBe('refused_reply');
    expect([...stranger.raws, ...spoof.raws, ...unknown.raws]).toEqual([]);
  });
});
