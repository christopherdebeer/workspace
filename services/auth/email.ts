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
import type { ServiceContext, ServiceHttpRequest, ServiceHttpResponse } from '../../platform/runtime';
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

/** POST /auth/email/start {sessionId, email} — mail a verification link to a signed-in user. */
export async function handleEmailStart(
  req: ServiceHttpRequest,
  ctx: ServiceContext,
  store: AuthStore,
  mailer: Mailer = platformMailer,
): Promise<ServiceHttpResponse> {
  const { sessionId, email } = req.json<{ sessionId?: string; email?: string }>();
  const session = sessionId ? await store.validateSession(sessionId) : null;
  if (!session) return json({ error: 'Sign in first' }, 401);
  const user = await store.getUserById(session.userId);
  if (!user) return json({ error: 'Sign in first' }, 401);
  const e = normaliseEmail(email ?? '');
  if (!EMAIL_RE.test(e) || e.length > 254) return json({ error: 'That doesn’t look like an email address' }, 400);
  if (user.email === e) return json({ ok: true, alreadyVerified: true });
  const holder = await store.getUserByEmail(e);
  if (holder && holder.id !== user.id) return json({ error: 'That address is already used by another account' }, 409);

  const token = generateToken('ev');
  await store.saveOneTimeToken(sha256(token), { purpose: 'email-verify', userId: user.id, email: e, expiresAt: isoIn(EMAIL_VERIFY_TTL_MS) });
  const link = `${publicOrigin(req)}/auth/email/verify?t=${encodeURIComponent(token)}`;
  const sent = await mailer(ctx, e, 'verify', { link, user: user.username, expiresMinutes: EMAIL_VERIFY_TTL_MS / 60000 });
  if (!sent.ok) return json({ error: sent.error === 'rate_limited' ? 'Too many emails — try again in an hour' : 'Couldn’t send the email right now' }, 503);
  return json({ ok: true, sent: true });
}

function page(title: string, message: string, status = 200): ServiceHttpResponse {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
  return {
    statusCode: status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
    body:
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>` +
      `<body style="font-family:-apple-system,Segoe UI,sans-serif;max-width:480px;margin:15vh auto;padding:0 24px;color:#1d2a20">` +
      `<h1 style="font-size:22px">${esc(title)}</h1><p>${esc(message)}</p><p><a href="/">Go to parc.land</a></p></body></html>`,
  };
}

/** GET /auth/email/verify?t= — consume the link and bind the address. */
export async function handleEmailVerify(req: ServiceHttpRequest, ctx: ServiceContext, store: AuthStore): Promise<ServiceHttpResponse> {
  const token = req.query.t;
  const rec = token ? await store.consumeOneTimeToken(sha256(token), 'email-verify') : null;
  if (!rec) return page('Link expired', 'This verification link has expired or was already used. Ask for a new one from your account.', 400);
  const ok = await store.setVerifiedEmail(rec.userId, rec.email);
  if (!ok) return page('Address in use', 'That address is already verified on another account.', 409);
  await ctx.events.emit('auth.email.verified', { userId: rec.userId });
  return page('Email confirmed', `${rec.email} is now your recovery address. If you lose your passkeys you can recover your account with it.`);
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
