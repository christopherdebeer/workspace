/**
 * Email on auth (ADR-0101 phase 1b): verify an address for a signed-in user,
 * and recover an account by email (add a new passkey to the existing user).
 *
 * Mail goes out through the platform `mail` service (`mail.sendSystem`, peers
 * only). Tokens are single-use, short-lived, and stored only as sha256.
 * `/auth/recover/start` answers the same way whether or not the address is
 * known, so it can't be used to discover accounts.
 *
 * The passkey half of recovery (`handleRecoverOptions` / `handleRecoverVerify`)
 * lives in webauthn.ts beside the other ceremonies.
 */
import { withIdentity, type ServiceContext, type ServiceHttpRequest, type ServiceHttpResponse } from '../../platform/runtime';
import {
  AuthStore,
  EMAIL_RE,
  EMAIL_VERIFY_TTL_MS,
  RECOVER_TTL_MS,
  generateToken,
  isoIn,
  normaliseEmail,
  sha256,
} from './store';

export type MailTemplate = 'verify' | 'recovery';
export type Mailer = (
  ctx: ServiceContext,
  to: string,
  template: MailTemplate,
  vars: { link: string; user?: string; expiresMinutes?: number },
) => Promise<{ ok: boolean; error?: string }>;

/** Default mailer: the platform mail service. Absent (no mail domain) ⇒ mail_unavailable. */
export const platformMailer: Mailer = async (ctx, to, template, vars) => {
  try {
    return await ctx.serviceClient('mail').command<{ ok: boolean; error?: string }>('sendSystem', { to, template, vars });
  } catch (err) {
    ctx.logger.warn('mail.sendSystem failed', { error: (err as Error).message });
    return { ok: false, error: 'mail_unavailable' };
  }
};

function json(body: unknown, status = 200): ServiceHttpResponse {
  return { statusCode: status, headers: { 'cache-control': 'no-store' }, body };
}

/** The public origin links point at (PUBLIC_BASE_URL across the OAC hop). */
export function publicOrigin(req: ServiceHttpRequest): string {
  const base = process.env.PUBLIC_BASE_URL;
  return new URL(base ?? req.url).origin;
}

export type StartResult = { ok: true; sent?: boolean; alreadyVerified?: boolean } | { ok: false; status: number; error: string };

/**
 * Mail a verification link for `email` to the account `userId`. Shared by the
 * signup page (`POST /auth/email/start`) and the `auth.startEmailVerification`
 * tool. Sending binds nothing: the link opens a page that requires a passkey
 * sign-in AS THIS ACCOUNT before the address is bound (`/auth/email/confirm`),
 * so a token holder can't attach their own inbox and then "recover" the account.
 */
export async function startEmailVerification(
  ctx: ServiceContext,
  store: AuthStore,
  userId: string,
  email: string,
  origin: string,
  mailer: Mailer = platformMailer,
): Promise<StartResult> {
  const user = await store.getUserById(userId);
  if (!user) return { ok: false, status: 401, error: 'Sign in first' };
  const e = normaliseEmail(email ?? '');
  if (!EMAIL_RE.test(e) || e.length > 254) return { ok: false, status: 400, error: 'That doesn’t look like an email address' };
  if (user.email === e) {
    // Re-assert it on the bus (idempotent): lets peers that keep a copy (the
    // mail service's sender allow-list) catch up with addresses verified
    // before they listened.
    await ctx.events.emit('auth.email.verified', { userId: user.id, username: user.username, email: e });
    return { ok: true, alreadyVerified: true };
  }
  const holder = await store.getUserByEmail(e);
  if (holder && holder.id !== user.id) return { ok: false, status: 409, error: 'That address is already used by another account' };

  const token = generateToken('ev');
  await store.saveOneTimeToken(sha256(token), { purpose: 'email-verify', userId: user.id, email: e, expiresAt: isoIn(EMAIL_VERIFY_TTL_MS) });
  const link = `${origin}/auth/email/verify?t=${encodeURIComponent(token)}`;
  const sent = await mailer(ctx, e, 'verify', { link, user: user.username, expiresMinutes: EMAIL_VERIFY_TTL_MS / 60000 });
  if (!sent.ok) return { ok: false, status: 503, error: sent.error === 'rate_limited' ? 'Too many emails — try again in an hour' : 'Couldn’t send the email right now' };
  return { ok: true, sent: true };
}

/** POST /auth/email/start {sessionId, email} — the signup page's call. */
export async function handleEmailStart(
  req: ServiceHttpRequest,
  ctx: ServiceContext,
  store: AuthStore,
  mailer: Mailer = platformMailer,
): Promise<ServiceHttpResponse> {
  const { sessionId, email } = req.json<{ sessionId?: string; email?: string }>();
  const session = sessionId ? await store.validateSession(sessionId) : null;
  if (!session) return json({ error: 'Sign in first' }, 401);
  const r = await startEmailVerification(ctx, store, session.userId, email ?? '', publicOrigin(req), mailer);
  return r.ok ? json(r) : json({ error: r.error }, r.status);
}

/**
 * POST /auth/email/confirm {token, sessionId} — the verification page, after a
 * passkey sign-in. Binds the address only if the signed-in account is the one
 * the link was issued for. The token is single-use.
 */
export async function handleEmailConfirm(req: ServiceHttpRequest, ctx: ServiceContext, store: AuthStore): Promise<ServiceHttpResponse> {
  const { token, sessionId } = req.json<{ token?: string; sessionId?: string }>();
  const session = sessionId ? await store.validateSession(sessionId) : null;
  if (!session) return json({ error: 'Sign in first' }, 401);
  const hash = token ? sha256(token) : '';
  const peek = hash ? await store.peekOneTimeToken(hash, 'email-verify') : null;
  if (!peek) return json({ error: 'This verification link has expired or was already used. Ask for a new one.' }, 400);
  if (peek.userId !== session.userId) return json({ error: 'This link is for a different account. Sign in with that account’s passkey.' }, 403);
  const rec = await store.consumeOneTimeToken(hash, 'email-verify');
  if (!rec) return json({ error: 'This verification link has expired or was already used. Ask for a new one.' }, 400);
  const ok = await store.setVerifiedEmail(rec.userId, rec.email);
  if (!ok) return json({ error: 'That address is already verified on another account.' }, 409);
  const user = await store.getUserById(rec.userId);
  await ctx.events.emit('auth.email.verified', { userId: rec.userId, username: user?.username, email: rec.email });
  return json({ ok: true, email: rec.email });
}

/** POST /auth/recover/start {email} — always the same answer; mails a link only to a verified address. */
export async function handleRecoverStart(
  req: ServiceHttpRequest,
  ctx: ServiceContext,
  store: AuthStore,
  mailer: Mailer = platformMailer,
): Promise<ServiceHttpResponse> {
  const { email } = req.json<{ email?: string }>();
  const e = normaliseEmail(email ?? '');
  const answer = json({ ok: true, message: 'If that address belongs to an account, a recovery link is on its way.' });
  if (!EMAIL_RE.test(e)) return answer;
  const user = await store.getUserByEmail(e);
  if (!user || user.email !== e || !user.email_verified_at) return answer;
  const token = generateToken('rc');
  await store.saveOneTimeToken(sha256(token), { purpose: 'recover', userId: user.id, email: e, expiresAt: isoIn(RECOVER_TTL_MS) });
  const link = `${publicOrigin(req)}/auth/recover?t=${encodeURIComponent(token)}`;
  const sent = await mailer(ctx, e, 'recovery', { link, user: user.username, expiresMinutes: RECOVER_TTL_MS / 60000 });
  if (!sent.ok) ctx.logger.warn('recovery mail not sent', { error: sent.error });
  return answer;
}

/** POST /auth/email/status {sessionId} — the signed-in user's recovery address, if any. */
export async function handleEmailStatus(req: ServiceHttpRequest, store: AuthStore): Promise<ServiceHttpResponse> {
  const { sessionId } = req.json<{ sessionId?: string }>();
  const session = sessionId ? await store.validateSession(sessionId) : null;
  if (!session) return json({ error: 'Sign in first' }, 401);
  const user = await store.getUserById(session.userId);
  if (!user) return json({ error: 'Sign in first' }, 401);
  return json({ email: user.email ?? null, verifiedAt: user.email_verified_at ?? null });
}

// ─── Held-mail approval (ADR-0101 §3b) ───────────────────────────────
// A forwarding parc.land address in screen mode mails its owner a notice with
// /auth/mail/approve?t=…; the page shows who is waiting (token-gated), then
// approves only after a passkey sign-in as the address owner. The token lives
// in the mail service (hashed); auth only proves who is asking.

/** POST /auth/mail/approve/peek {token} — the address and sender a link approves. */
export async function handleMailApprovePeek(req: ServiceHttpRequest, ctx: ServiceContext): Promise<ServiceHttpResponse> {
  const { token } = req.json<{ token?: string }>();
  if (!token) return json({ error: 'Missing link token' }, 400);
  try {
    const res = await ctx.serviceClient('mail').command<{ address: string; sender: string } | null>('peekApproval', { token });
    return res ? json(res) : json({ error: 'This link has expired or was already used.' }, 400);
  } catch (err) {
    ctx.logger.warn('mail.peekApproval failed', { error: (err as Error).message });
    return json({ error: 'Mail is unavailable right now.' }, 503);
  }
}

/** POST /auth/mail/approve {token, sessionId} — approve as the signed-in user. */
export async function handleMailApprove(req: ServiceHttpRequest, ctx: ServiceContext, store: AuthStore): Promise<ServiceHttpResponse> {
  const { token, sessionId } = req.json<{ token?: string; sessionId?: string }>();
  const session = sessionId ? await store.validateSession(sessionId) : null;
  if (!session) return json({ error: 'Sign in first' }, 401);
  const user = await store.getUserById(session.userId);
  if (!user?.username || !token) return json({ error: 'Sign in first' }, 401);
  try {
    const res = await withIdentity(ctx, { user: user.username, scopes: [] })
      .serviceClient('mail')
      .command<{ address: string; sender: string; released: number }>('approveByToken', { token });
    return json({ ok: true, ...res });
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.includes('wrong_account')) return json({ error: 'This link is for a different account. Sign in with that account’s passkey.' }, 403);
    if (msg.includes('link_expired') || msg.includes('address_gone')) return json({ error: 'This link has expired or was already used.' }, 400);
    ctx.logger.warn('mail.approveByToken failed', { error: msg });
    return json({ error: 'Could not approve the sender.' }, 500);
  }
}
