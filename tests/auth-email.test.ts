/**
 * ADR-0101 phase 1b: recovery email on auth. Verify an address for a signed-in
 * user; recover by email without revealing which addresses have accounts.
 * (The passkey half of recovery lives in webauthn.ts, which unit tests don't
 * load; its token rules are the store's, covered here.)
 */
import { createMemoryStore } from '../services/auth/memory-store';
import { sha256, isoIn } from '../services/auth/store';
import { handleEmailStart, handleEmailConfirm, handleRecoverStart, handleEmailStatus, startEmailVerification, handleMailApprove, type Mailer } from '../services/auth/email';
import { __setLambda } from '../platform/runtime/service-client';
import type { ServiceContext, ServiceHttpRequest } from '../platform/runtime';

function makeReq(opts: { method?: string; path: string; body?: unknown; query?: Record<string, string> }): ServiceHttpRequest {
  const raw = opts.body === undefined ? undefined : JSON.stringify(opts.body);
  const query = opts.query ?? {};
  return {
    method: opts.method ?? 'POST',
    path: opts.path,
    headers: { 'content-type': 'application/json' },
    query,
    rawBody: raw,
    url: `https://parc.land${opts.path}`,
    json<T = unknown>(): T {
      return JSON.parse(raw ?? '{}') as T;
    },
    text(): string {
      return raw ?? '';
    },
  };
}

interface Sent {
  to: string;
  template: string;
  link: string;
}

function setup() {
  const store = createMemoryStore();
  const sent: Sent[] = [];
  const emitted: string[] = [];
  const mailer: Mailer = async (_ctx, to, template, vars) => {
    sent.push({ to, template, link: vars.link });
    return { ok: true };
  };
  const ctx = {
    events: { emit: async (t: string) => void emitted.push(t) },
    logger: { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined },
  } as unknown as ServiceContext;
  return { store, sent, emitted, mailer, ctx };
}

const tokenOf = (link: string): string => new URL(link).searchParams.get('t') ?? '';

describe('email verification', () => {
  beforeEach(() => {
    process.env.PUBLIC_BASE_URL = 'https://parc.land';
  });

  it('mails a link; the address binds only after a passkey sign-in as the same account (once)', async () => {
    const { store, sent, emitted, mailer, ctx } = setup();
    await store.createUser('u1', 'alice');
    const sessionId = await store.createSession('u1');

    const res = await handleEmailStart(makeReq({ path: '/auth/email/start', body: { sessionId, email: ' Alice@Example.COM ' } }), ctx, store, mailer);
    expect(res.statusCode).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'alice@example.com', template: 'verify' });
    expect(sent[0].link.startsWith('https://parc.land/auth/email/verify?t=')).toBe(true);
    // Sending binds nothing.
    expect((await store.getUserById('u1'))?.email ?? null).toBeNull();

    const token = tokenOf(sent[0].link);
    const later = await store.createSession('u1'); // the passkey sign-in on the link page
    const ok = await handleEmailConfirm(makeReq({ path: '/auth/email/confirm', body: { token, sessionId: later } }), ctx, store);
    expect(ok.statusCode ?? 200).toBe(200);
    expect((await store.getUserById('u1'))?.email).toBe('alice@example.com');
    expect((await store.getUserByEmail('ALICE@example.com'))?.id).toBe('u1');
    expect(emitted).toContain('auth.email.verified');

    const again = await handleEmailConfirm(makeReq({ path: '/auth/email/confirm', body: { token, sessionId: later } }), ctx, store);
    expect(again.statusCode).toBe(400);

    const status = await handleEmailStatus(makeReq({ path: '/auth/email/status', body: { sessionId } }), store);
    expect(status.body).toMatchObject({ email: 'alice@example.com' });
  });

  it("a token holder can't bind their inbox: confirming needs the account's own passkey session", async () => {
    const { store, sent, mailer, ctx } = setup();
    await store.createUser('u1', 'victim');
    await store.createUser('u2', 'attacker');
    // e.g. via the auth.startEmailVerification tool with a leaked token for u1
    const r = await startEmailVerification(ctx, store, 'u1', 'attacker@evil.example', 'https://parc.land', mailer);
    expect(r.ok).toBe(true);
    const token = tokenOf(sent[0].link);
    // The attacker has the inbox, but only their own passkey.
    const attackerSession = await store.createSession('u2');
    const res = await handleEmailConfirm(makeReq({ path: '/auth/email/confirm', body: { token, sessionId: attackerSession } }), ctx, store);
    expect(res.statusCode).toBe(403);
    const noSession = await handleEmailConfirm(makeReq({ path: '/auth/email/confirm', body: { token } }), ctx, store);
    expect(noSession.statusCode).toBe(401);
    expect((await store.getUserById('u1'))?.email ?? null).toBeNull();
    // The refused attempts didn't burn the link for the real owner.
    expect(await store.peekOneTimeToken(sha256(token), 'email-verify')).not.toBeNull();
  });

  it('requires a session and a plausible address', async () => {
    const { store, sent, mailer, ctx } = setup();
    await store.createUser('u1', 'alice');
    const sessionId = await store.createSession('u1');
    expect((await handleEmailStart(makeReq({ path: '/x', body: { email: 'a@example.com' } }), ctx, store, mailer)).statusCode).toBe(401);
    expect((await handleEmailStart(makeReq({ path: '/x', body: { sessionId, email: 'nope' } }), ctx, store, mailer)).statusCode).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("won't bind an address another account has verified", async () => {
    const { store, mailer, ctx } = setup();
    await store.createUser('u1', 'alice');
    await store.createUser('u2', 'bob');
    expect(await store.setVerifiedEmail('u1', 'shared@example.com')).toBe(true);
    const sessionId = await store.createSession('u2');
    const res = await handleEmailStart(makeReq({ path: '/x', body: { sessionId, email: 'shared@example.com' } }), ctx, store, mailer);
    expect(res.statusCode).toBe(409);
    expect(await store.setVerifiedEmail('u2', 'shared@example.com')).toBe(false);
  });

  it('changing address releases the old one', async () => {
    const { store } = setup();
    await store.createUser('u1', 'alice');
    await store.setVerifiedEmail('u1', 'old@example.com');
    await store.setVerifiedEmail('u1', 'new@example.com');
    expect(await store.getUserByEmail('old@example.com')).toBeNull();
    expect((await store.getUserByEmail('new@example.com'))?.id).toBe('u1');
  });

  it('reports a send failure without binding anything', async () => {
    const { store, ctx } = setup();
    await store.createUser('u1', 'alice');
    const sessionId = await store.createSession('u1');
    const failing: Mailer = async () => ({ ok: false, error: 'rate_limited' });
    const res = await handleEmailStart(makeReq({ path: '/x', body: { sessionId, email: 'a@example.com' } }), ctx, store, failing);
    expect(res.statusCode).toBe(503);
    expect((await store.getUserById('u1'))?.email ?? null).toBeNull();
  });
});

describe('recovery by email', () => {
  beforeEach(() => {
    process.env.PUBLIC_BASE_URL = 'https://parc.land';
  });

  it('answers identically for known and unknown addresses, mailing only the verified one', async () => {
    const { store, sent, mailer, ctx } = setup();
    await store.createUser('u1', 'alice');
    await store.setVerifiedEmail('u1', 'alice@example.com');

    const known = await handleRecoverStart(makeReq({ path: '/auth/recover/start', body: { email: 'Alice@example.com' } }), ctx, store, mailer);
    const unknown = await handleRecoverStart(makeReq({ path: '/auth/recover/start', body: { email: 'who@example.com' } }), ctx, store, mailer);
    const junk = await handleRecoverStart(makeReq({ path: '/auth/recover/start', body: { email: 'junk' } }), ctx, store, mailer);
    expect(known).toEqual(unknown);
    expect(known).toEqual(junk);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'alice@example.com', template: 'recovery' });
    expect(sent[0].link.startsWith('https://parc.land/auth/recover?t=')).toBe(true);

    // The mailed token is a single-use recover token for alice.
    const hash = sha256(tokenOf(sent[0].link));
    expect((await store.peekOneTimeToken(hash, 'recover'))?.userId).toBe('u1');
    expect(await store.peekOneTimeToken(hash, 'email-verify')).toBeNull();
    expect((await store.consumeOneTimeToken(hash, 'recover'))?.userId).toBe('u1');
    expect(await store.consumeOneTimeToken(hash, 'recover')).toBeNull();
  });

  it('expired tokens are refused', async () => {
    const { store } = setup();
    await store.saveOneTimeToken('h', { purpose: 'recover', userId: 'u1', email: 'a@example.com', expiresAt: isoIn(-1000) });
    expect(await store.peekOneTimeToken('h', 'recover')).toBeNull();
    expect(await store.consumeOneTimeToken('h', 'recover')).toBeNull();
  });
});

describe('held-mail approval (ADR-0101 §3b)', () => {
  afterEach(() => __setLambda(undefined));

  it('needs a session, and calls mail.approveByToken as the signed-in user', async () => {
    const { store } = setup();
    await store.createUser('u1', 'c15r');
    const calls: Array<{ command: string; user?: string; payload: unknown }> = [];
    __setLambda({
      invoke: (p: { Payload: string }) => {
        const env = JSON.parse(p.Payload) as { __command: string; user?: string; payload: unknown };
        calls.push({ command: env.__command, user: env.user, payload: env.payload });
        return { promise: async () => ({ Payload: JSON.stringify({ ok: true, result: { address: 'c15r@parc.land', sender: 'bob@example.org', released: 2 } }) }) };
      },
    } as unknown as Parameters<typeof __setLambda>[0]);
    const ctx = {
      config: { registry: { mail: 'mail-fn' } },
      identity: { scopes: [] },
      events: { emit: async () => undefined },
      logger: { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined },
    } as unknown as ServiceContext;

    const anon = await handleMailApprove(makeReq({ path: '/auth/mail/approve', body: { token: 't' } }), ctx, store);
    expect(anon.statusCode).toBe(401);
    expect(calls).toEqual([]);

    const sessionId = await store.createSession('u1');
    const ok = await handleMailApprove(makeReq({ path: '/auth/mail/approve', body: { token: 't', sessionId } }), ctx, store);
    expect(ok.statusCode ?? 200).toBe(200);
    expect(calls).toEqual([{ command: 'approveByToken', user: 'c15r', payload: { token: 't' } }]);
  });
});
