/**
 * ADR-0101 phase 3: intake modes (owner/screen/open), SPF-aligned identity,
 * stranger caps, the hold queue and approval release, vanity claims, cell-bound
 * addresses, and the workspace calling a cell's onMail.
 */
import type { S3, EventBridge } from 'aws-sdk';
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
  const deps: ReceiveDeps = {
    store,
    domain: 'parc.land',
    getRaw: async () => message,
    putObject: async (k, b) => void (objects[k] = b.toString()),
    emit: async (_t, d) => void emitted.push(d),
    log: () => {},
  };
  return { deps, emitted, objects };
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

  it('screen mode (vanity default) holds a stranger: S3 park, held row, held fact without the body', async () => {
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

  it('screen mode still delivers the owner straight through', async () => {
    const { deps, emitted } = depsFor(store, raw('me@gmail.com'));
    expect((await receive(sesEvent('c15r', { dmarc: 'PASS', spf: 'PASS' }), deps))[0].disposition).toBe('deliver');
    expect((emitted[0].value as { sender: string }).sender).toBe('owner');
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

  beforeAll(() => {
    __setMailStore(store);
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
  });

  const call = (command: string, payload: unknown, user = 'c15r') =>
    handler({ __command: command, payload, user, scopes: ['write:workspace'] }) as Promise<{ ok: boolean; result?: Record<string, unknown>; error?: { message: string } }>;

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

  it('approve allows the sender and releases their held mail (and only theirs)', async () => {
    const value = (from: string, id: string) => ({ from: { address: from }, to: 'c15r@parc.land', subject: 's', receivedAt: 't', text: 'b', attachments: [], sesMessageId: id, verdicts: {}, sender: 'stranger' });
    for (const [id, from] of [['h1', 'bob@example.org'], ['h2', 'eve@spam.biz']] as const) {
      objects[`held/${id}/c15r.json`] = JSON.stringify(value(from, id));
      await store.putHeld({ local: 'c15r', id, sender: from, owner: 'c15r', ref: `held/${id}/c15r.json`, receivedAt: `2026-12-14T00:00:0${id[1]}Z`, ttl: Math.floor(Date.now() / 1000) + 3600 });
    }
    const res = await call('approve', { address: 'c15r', sender: '@example.org' });
    expect(res.result).toMatchObject({ released: 1, allowSenders: ['@example.org'] });
    expect(busEvents).toEqual([
      expect.objectContaining({
        DetailType: 'mail.received',
        Source: 'mail',
        Detail: expect.objectContaining({ owner: 'c15r', key: 'mail/in/c15r/h1', releases: 'mail/held/c15r/h1', value: expect.objectContaining({ sender: 'allowed' }) }),
      }),
    ]);
    expect((await store.listHeld('c15r')).map((h) => h.id)).toEqual(['h2']);
  });

  it('binds a minted address to your own cell only', async () => {
    expect((await call('mint', { cell: 'inbox-bot' })).result).toMatchObject({ cellId: 'inbox-bot-1234', intake: 'owner' });
    expect((await call('mint', { cell: 'inbox-bot' }, 'mallory')).ok).toBe(false);
    expect((await call('mint', { cell: 'nope' })).ok).toBe(false);
  });
});

describe('workspace: held facts, release, onMail', () => {
  const state = createObservedState(createMemoryStateStore());
  const grants = createMemoryGrantStore();
  const delivered: Array<{ cellId: string; args: Record<string, unknown>; asUser: string }> = [];
  const handle = createMailReceivedHandler(() => ({ state, grants }), async (cellId, args, asUser) => void delivered.push({ cellId, args, asUser }));
  const ctx = {
    identity: { scopes: [] },
    config: {},
    events: { emit: async () => {} },
    logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
    serviceClient: () => ({ command: async (_c: string, p: { cellId: string }) => ({ cellId: p.cellId, owner: p.cellId === 'mine-1' ? 'c15r' : 'someone-else' }) }),
  } as unknown as ServiceContext;
  const meta = { source: 'mail', detailType: 'mail.received' };

  it('writes held facts with an expiry timer and no delivery', async () => {
    await handle({ owner: 'c15r', key: 'mail/held/c15r/h1', value: { held: true, subject: 's' }, tags: ['email', 'held', 'untrusted'], expiresInMs: 1000, cellId: 'mine-1' }, ctx, meta);
    const f = await state.get('c15r', 'mail/held/c15r/h1');
    expect(f?._meta.type).toBe('email');
    expect(f?._meta.timer).toBeTruthy();
    expect(delivered).toEqual([]);
  });

  it('a release writes mail/in, retires the held fact, and calls the cell’s onMail with the key only', async () => {
    await handle(
      { owner: 'c15r', key: 'mail/in/c15r/h1', value: { from: { address: 'bob@example.org' }, subject: 's', text: 'secret body', sender: 'allowed' }, releases: 'mail/held/c15r/h1', address: 'c15r', cellId: 'mine-1' },
      ctx,
      meta,
    );
    expect((await state.get('c15r', 'mail/held/c15r/h1'))?._meta.superseded).toBe(true);
    expect(delivered).toEqual([{ cellId: 'mine-1', asUser: 'c15r', args: { key: 'mail/in/c15r/h1', address: 'c15r', from: 'bob@example.org', subject: 's', sender: 'allowed' } }]);
    expect(JSON.stringify(delivered)).not.toContain('secret body');
  });

  it("never delivers to a cell the owner doesn't hold", async () => {
    delivered.length = 0;
    await handle({ owner: 'c15r', key: 'mail/in/x/m9', value: { subject: 's' }, cellId: 'theirs-1' }, ctx, meta);
    expect(await state.get('c15r', 'mail/in/x/m9')).toBeTruthy();
    expect(delivered).toEqual([]);
  });
});
