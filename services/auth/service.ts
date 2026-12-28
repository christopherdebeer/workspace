/**
 * Auth primitive service — WebAuthn passkeys + OAuth 2.1 + scoped tokens.
 *
 * Ported from c15r/mcp-auth. Exposes:
 *   - Commands (direct invoke / `/auth/<command>`): validateToken, mintToken,
 *     listTokens, revokeToken — `validateToken` is the bridge the edge/peers use
 *     to turn a bearer token into the `x-auth-user` / `x-auth-scopes` identity
 *     the platform runtime already understands.
 *   - Raw HTTP routes: `/.well-known/*`, `/oauth/*`, `/webauthn/*`, `/auth/device*`.
 */
import { isCellOrigin } from '../../platform/runtime/cell-hosts';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  defineService,
  ServiceContext,
  ServiceHttpRequest,
  ServiceHttpResponse,
  requireUser,
  getOptional,
  intersectScopes,
  grantScopesOf,
  hasGrantScope,
} from '../../platform/runtime';
import { AuthStore, chainDepth, type ActClaim } from './store';
import { createMemoryStore } from './memory-store';
import { createDynamoStore } from './dynamo-store';
import {
  OAuthConfig,
  handlePRM,
  handleASMetadata,
  handleDCR,
  handleConsent,
  handleGrantableScopes,
  handleToken,
  handleRevoke,
  handleDeviceInit,
  handleDeviceInfo,
  handleDeviceApprove,
  handleRefreshSession,
  validateBearer,
  performTokenExchange,
  frameAncestors,
} from './oauth';
import {
  WebAuthnConfig,
  handleRegisterOptions,
  handleRegisterVerify,
  handleAuthOptions,
  handleAuthVerify,
  handleRecoverOptions,
  handleRecoverVerify,
} from './webauthn';
import { handleEmailStart, handleEmailConfirm, handleEmailStatus, handleRecoverStart, startEmailVerification, handleMailApprovePeek, handleMailApprove } from './email';

// In production a DynamoDB table is provisioned; locally/in tests fall back to
// an in-memory store so the cell runs without AWS.
const store: AuthStore = getOptional('TABLE_NAME')
  ? createDynamoStore(getOptional('TABLE_NAME')!)
  : createMemoryStore();

const SERVER_NAME = getOptional('AUTH_SERVER_NAME') ?? 'workspace';

const OAUTH_CONFIG: OAuthConfig = {
  serverName: SERVER_NAME,
  serverDescription: 'Platform auth primitive',
  docsUrl: getOptional('AUTH_DOCS_URL'),
  scopesSupported: (
    getOptional('AUTH_SCOPES') ?? 'workspace:read workspace:write workspace:admin'
  ).split(/\s+/).filter(Boolean),
  // 0 / negative => non-expiring tokens (no refresh). Default 1h.
  tokenExpirySecs: getOptional('AUTH_TOKEN_EXPIRY_SECS')
    ? Number(getOptional('AUTH_TOKEN_EXPIRY_SECS'))
    : 3600,
  // Refresh tokens outlive access tokens (short access + long refresh keeps MCP
  // clients connected without re-consent). Default 30d.
  refreshExpirySecs: getOptional('AUTH_REFRESH_EXPIRY_SECS')
    ? Number(getOptional('AUTH_REFRESH_EXPIRY_SECS'))
    : undefined,
  // Admin-gated scopes (default `platform:`) may only be granted to these users.
  adminUsernames: (getOptional('AUTH_ADMIN_USERNAMES') ?? '').split(/[\s,]+/).filter(Boolean),
  adminScopePrefixes: (getOptional('AUTH_ADMIN_SCOPE_PREFIXES') ?? 'platform:').split(/[\s,]+/).filter(Boolean),
};

// ─── React authorize/consent SPA (built from client/main.tsx by esbuild) ─────
const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer' };
const JS_HEADERS = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300' };
const SHELL = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light"><title>authorize · ${SERVER_NAME}</title>
<style>html,body{margin:0;background:#f3edde}</style></head>
<body><div id="root"></div><script src="/auth/app.js"></script></body></html>`;

let appJsCache: string | undefined;
function appJs(): string {
  if (appJsCache === undefined) {
    try {
      appJsCache = readFileSync(join(__dirname, 'app.js'), 'utf8');
    } catch {
      appJsCache = 'console.error("auth client bundle (app.js) not found");';
    }
  }
  return appJsCache;
}
const shell = (): ServiceHttpResponse => ({
  statusCode: 200,
  headers: { ...HTML_HEADERS, 'content-security-policy': frameAncestors() },
  body: SHELL,
});

const WEBAUTHN_CONFIG: WebAuthnConfig = {
  rpName: SERVER_NAME,
  rpId: getOptional('WEBAUTHN_RP_ID'),
};

// ─── Commands ────────────────────────────────────────────────────

interface ValidateTokenInput {
  token: string;
}
async function validateToken(input: ValidateTokenInput) {
  if (!input?.token) return null;
  return validateBearer(input.token, store);
}

/**
 * Edge silent-refresh: the dispatch tier calls this on a top-level navigation when
 * the access cookie is missing/expired but a `parc_refresh` cookie is present. It
 * rotates a fresh access+refresh pair and returns the identity + the Set-Cookie
 * strings dispatch re-primes the browser with — keeping a long-grant session alive
 * across navigations/tab-closes without a passkey round-trip. Self-authorizing (the
 * refresh token is the credential), like validateToken.
 */
async function refreshSession(input: { refreshToken?: string }) {
  if (!input?.refreshToken) return null;
  return handleRefreshSession(input.refreshToken, store, OAUTH_CONFIG);
}

/**
 * The caller's stable account id (UUID). The exposed principal
 * (`ctx.identity.user`) is the human username (so addresses/scopes are readable),
 * but token storage stays keyed by the durable account id — so resolve back here.
 * Falls back to the principal if it can't be resolved to an account.
 */
async function callerAccountId(ctx: ServiceContext): Promise<string> {
  const principal = requireUser(ctx.identity);
  const account = await store.getUserByUsername(principal);
  return account?.id ?? principal;
}

interface MintTokenInput {
  scope: string;
  label?: string;
  expiresInSec?: number;
  withRefresh?: boolean;
}
async function mintToken(input: MintTokenInput, ctx: ServiceContext) {
  const userId = await callerAccountId(ctx);
  if (!input?.scope?.trim()) throw new Error('A `scope` for the token is required');
  // The minter's own token is the ceiling: a minted token carries the
  // intersection of what was asked and what the minter's credential holds —
  // narrow, never widen (docs/scope-grants.md §3). Callers whose identity
  // arrives without scopes (no PEP on the path) cannot mint at all.
  const requested = input.scope.split(/[\s,]+/).filter(Boolean);
  // The ceiling is the minter's GRANT, not its (possibly narrowed) session focus —
  // a minted credential may carry anything the human consented to, regardless of
  // how the current session has temporarily reduced its effective scope.
  const ceiling = grantScopesOf(ctx.identity);
  const effective = intersectScopes(requested, ceiling);
  if (!effective.length) {
    throw new Error(
      `scope_denied: none of the requested scopes (${requested.join(' ')}) are within your token's ceiling (${
        ceiling.join(' ') || 'none'
      }). A token can only narrow, never widen.`,
    );
  }
  const scope = effective.join(' ');
  const result = await store.mintToken({
    userId,
    scope,
    label: input.label,
    expiresInSec: input.expiresInSec,
    withRefresh: input.withRefresh,
  });
  await ctx.events.emit('auth.token.minted', { userId, id: result.id, scope });
  // Echo the effective scope so the minter sees what the narrowing produced.
  return { ...result, scope };
}

interface ExchangeTokenInput {
  /** The parent token VALUE (the credential being delegated from). */
  from: string;
  scope: string;
  /** The child actor's name — what writer stamps will read (e.g. "agent:researcher").
   *  Defaults to the label, else a token-id-derived handle. */
  actor?: string;
  label?: string;
  expiresInSec?: number;
}
/**
 * RFC 8693-style token exchange (ADR-0024): mint a CHILD credential from a
 * presented parent token. The child's scope clamps to
 * min(requested, parent's grant) — delegation only ever attenuates, reusing
 * the same intersectScopes clamp as mintToken — and the child carries a
 * delegation chain (`act`): its own actor name, nested over the parent's
 * chain. Multi-hop attribution becomes a structural property of the token:
 * every hop appends, none is erased, and the workspace writer stamp reads the
 * LEAF (see platform/runtime/state.ts). Depth-bounded and loop-guarded — the
 * ADR's two open questions, answered conservatively.
 *
 * Self-authorizing like validateToken: the presented parent token IS the
 * credential, so an agent holding only its own token (no session identity)
 * can spawn a scoped sub-agent.
 */
async function exchangeToken(input: ExchangeTokenInput, ctx: ServiceContext) {
  // The one exchange implementation lives in oauth.ts (performTokenExchange),
  // shared with the /oauth/token RFC 8693 grant so the two surfaces cannot
  // drift; this command wraps it with the event + log the gateway vocabulary
  // expects.
  const result = await performTokenExchange(store, input);
  await ctx.events.emit('auth.token.exchanged', {
    id: result.id,
    parent: result.parentTokenId,
    actor: result.actor,
    scope: result.scope,
    depth: chainDepth(result.act),
  });
  ctx.logger.info('token exchanged (delegation)', { parent: result.parentTokenId, child: result.id, actor: result.actor, depth: chainDepth(result.act) });
  return { id: result.id, token: result.token, scope: result.scope, act: result.act, expiresAt: result.expiresAt };
}

interface MintTokenForInput {
  owner: string;
  scope: string;
  expiresInSec?: number;
  label?: string;
  /** ADR-0024: the spawned agent's name. When set, the token carries a depth-1
   *  delegation chain ({sub: actor}) so the agent's writes stamp the AGENT as
   *  writer instead of re-flattening to the owner — authorization still anchors
   *  to the owner (the subject). */
  actor?: string;
}
/**
 * Grants-to-principals (machine.md §9 Increment 3): a per-run token minted FOR an
 * owner by a trusted tier-1 caller — the workspace reactor (via `allow(auth)`) —
 * when it spawns an agent for a machine rail. The `scope` is the rail's declared
 * scope, *authored by the owner* (a machine the owner defined), so a cell can hand
 * its spawned agent a real, expiring, scoped credential without a user being
 * present. NOT gateway-exposed (absent from `describeTools`) — only direct,
 * IAM-allowed service invokes reach it, so an external caller cannot mint for
 * someone else. Single-user note: full per-key token scoping (vs the rail's
 * key-patterns enforced cell-side by the agent) is a follow-up hardening.
 */
async function mintTokenFor(input: MintTokenForInput, ctx: ServiceContext) {
  if (!input?.owner?.trim() || !input?.scope?.trim()) throw new Error('owner and scope are required');
  const account = await store.getUserByUsername(input.owner);
  const userId = account?.id ?? input.owner;
  const scope = input.scope.split(/[\s,]+/).filter(Boolean).join(' ');
  // ADR-0024: a named actor makes this a delegated credential — the reactor
  // spawning an agent for a rail is a delegation hop even though no parent
  // token exists on the path (the reactor is IAM-trusted platform code), so
  // the chain starts here at depth 1 and the writer stamp reads the agent.
  const actor = input.actor?.trim();
  const act: ActClaim | undefined = actor && actor !== input.owner ? { sub: actor } : undefined;
  const result = await store.mintToken({
    userId,
    scope,
    label: input.label ?? actor ?? `machine-agent:${input.owner}`,
    expiresInSec: input.expiresInSec ?? 900,
    ...(act ? { act } : {}),
  });
  await ctx.events.emit('auth.token.minted', { userId, id: result.id, scope });
  ctx.logger.info('minted per-run agent token', { owner: input.owner, scope, id: result.id, ...(actor ? { actor } : {}) });
  return { ...result, scope, ...(act ? { act } : {}) };
}

/**
 * Recovery email for the caller's account (ADR-0101 phase 1b). Mails a link;
 * nothing is bound until the inbox owner follows it AND signs in with this
 * account's passkey, so a token holder can't redirect recovery to their inbox.
 */
async function startEmailVerificationCmd(input: { email?: string }, ctx: ServiceContext) {
  const userId = await callerAccountId(ctx);
  const origin = new URL(process.env.PUBLIC_BASE_URL ?? 'https://parc.land').origin;
  const r = await startEmailVerification(ctx, store, userId, input?.email ?? '', origin);
  if (!r.ok) throw new Error(r.error);
  return r;
}

async function emailStatus(_input: unknown, ctx: ServiceContext) {
  const user = await store.getUserById(await callerAccountId(ctx));
  return { email: user?.email ?? null, verifiedAt: user?.email_verified_at ?? null };
}

async function listTokens(_input: unknown, ctx: ServiceContext) {
  return store.listUserTokens(await callerAccountId(ctx));
}

/** The gateway-facing read: active credentials, newest first. */
async function tokens(_input: unknown, ctx: ServiceContext) {
  const all = await store.listUserTokens(await callerAccountId(ctx));
  return { tokens: all };
}

interface UpdateTokenInput {
  tokenId: string;
  label?: string;
  scope?: string;
  expiresInSec?: number | null;
}
/**
 * Steward a token you own (token-as-principal, docs/token-as-principal-plan.md):
 * relabel, re-scope, and/or re-horizon it. `scope` is clamped to your own standing
 * (effective = requested ∩ your grant — narrow-only, exactly like mintToken), and
 * re-scoping resets the token's effective focus to the new grant. Lets a connected
 * client's credential be upgraded/downgraded over its life without re-minting.
 */
async function updateToken(input: UpdateTokenInput, ctx: ServiceContext) {
  const userId = await callerAccountId(ctx);
  if (!input?.tokenId) throw new Error('tokenId is required');
  let scope: string | undefined;
  if (typeof input.scope === 'string' && input.scope.trim()) {
    const requested = input.scope.split(/[\s,]+/).filter(Boolean);
    const ceiling = grantScopesOf(ctx.identity);
    const effective = intersectScopes(requested, ceiling);
    if (!effective.length) {
      throw new Error(
        `scope_denied: none of the requested scopes (${requested.join(' ')}) are within your ceiling (${ceiling.join(' ') || 'none'}). A token can only narrow, never widen.`,
      );
    }
    scope = effective.join(' ');
  }
  const summary = await store.updateToken(input.tokenId, userId, {
    label: input.label,
    scope,
    expiresInSec: input.expiresInSec ?? undefined,
  });
  if (!summary) return { updated: false };
  await ctx.events.emit('auth.token.updated', { userId, id: input.tokenId, ...(scope ? { scope } : {}) });
  return { updated: true, token: summary };
}

interface RevokeTokenInput {
  tokenId: string;
}
async function revokeToken(input: RevokeTokenInput, ctx: ServiceContext) {
  const userId = await callerAccountId(ctx);
  const ok = await store.revokeToken(input.tokenId, userId);
  if (ok) await ctx.events.emit('auth.token.revoked', { userId, id: input.tokenId });
  return { revoked: ok };
}

// ─── Incremental authorization: a session's mutable effective scope ──────────
// The token's grant is the ceiling (set at consent); the session's *effective*
// scope is a mutable subset of it, so a session can start minimal and widen on
// demand without re-consent (docs/capability-consent.md). `scope` reports both;
// `focusScope` narrows ("reduced"); `requestScope` widens back up to the ceiling.

/** The session's effective scope + its grant ceiling. */
function scopeView(_input: unknown, ctx: ServiceContext): { effective: string[]; grant: string[] } {
  requireUser(ctx.identity);
  return { effective: ctx.identity.scopes, grant: grantScopesOf(ctx.identity) };
}

interface ScopeInput {
  scopes: string[];
}

/** Narrow the session to a minimal effective set (within the grant) — "start minimal". */
async function focusScope(input: ScopeInput, ctx: ServiceContext): Promise<{ effective: string[]; grant: string[] }> {
  requireUser(ctx.identity);
  const tokenId = ctx.identity.tokenId;
  if (!tokenId) throw new Error('focusScope needs a bearer-authenticated session (no token id on this identity)');
  const requested = (input?.scopes ?? []).filter(Boolean);
  if (!requested.length) throw new Error('`scopes` (a non-empty array) is required');
  const grant = grantScopesOf(ctx.identity);
  const effective = intersectScopes(requested, grant); // can only narrow within the ceiling
  await store.setEffectiveScope(tokenId, await callerAccountId(ctx), effective.join(' '));
  await ctx.events.emit('auth.scope.focused', { tokenId, effective });
  return { effective, grant };
}

/**
 * Widen the session's effective scope toward `scopes`, clamped to the grant
 * ceiling — the self-serve half of incremental authorization (the `scope_offer`
 * the gateway raises points here). Scopes outside the ceiling come back in
 * `denied`: those need human re-consent (the `scope_denied` elevation path), not
 * a self-serve widen.
 */
async function requestScope(
  input: ScopeInput,
  ctx: ServiceContext,
): Promise<{ effective: string[]; grant: string[]; granted: boolean; denied: string[] }> {
  requireUser(ctx.identity);
  const tokenId = ctx.identity.tokenId;
  if (!tokenId) throw new Error('requestScope needs a bearer-authenticated session (no token id on this identity)');
  const requested = (input?.scopes ?? []).filter(Boolean);
  if (!requested.length) throw new Error('`scopes` (a non-empty array) is required');
  const grant = grantScopesOf(ctx.identity);
  const denied = requested.filter((s) => !hasGrantScope(ctx.identity, s));
  // Union the current focus with the requested-within-ceiling, then re-clamp to grant.
  const widened = intersectScopes([...ctx.identity.scopes, ...requested.filter((s) => hasGrantScope(ctx.identity, s))], grant);
  await store.setEffectiveScope(tokenId, await callerAccountId(ctx), widened.join(' '));
  await ctx.events.emit('auth.scope.requested', { tokenId, effective: widened, denied });
  return { effective: widened, grant, granted: denied.length === 0, denied };
}

// ─── Principal-adopted goals (ADR-0074): a token's posture ────────────────────
// Scope says what a principal MAY touch; posture says what it is FOR. A posture
// {goal, lens, salience} rides the token record (like effectiveScope), is
// threaded into the identity by validateToken, and the workspace read path
// resolves its defaults through it (defaults ← config ← PRINCIPAL ← lens ←
// override). Auth stores it opaquely — goal may be a workspace fact key
// (`goal/<id>`, the @c15r/tasks vocabulary) or free text; interpretation is the
// reader's. Default-inert: a token with no posture behaves exactly as today.

interface AdoptGoalInput {
  /** The token to posture — defaults to the calling session's own token. An
   *  explicit id lets a minter posture a child principal it owns (delegation
   *  attenuates attention, ADR-0024/0025 reassessment). */
  tokenId?: string;
  /** A workspace `goal/<id>` fact key (preferred — graph-visible) or free text. */
  goal?: string;
  /** A salience lens name to apply to every read (open vocabulary — the reader
   *  validates; unknown names are ignored, never fatal). */
  lens?: string;
  /** A partial salience-weights override (numeric map, e.g. {rewardWeight: 0.1}). */
  salience?: Record<string, number>;
}
async function adoptGoal(input: AdoptGoalInput, ctx: ServiceContext) {
  requireUser(ctx.identity);
  const tokenId = input?.tokenId ?? ctx.identity.tokenId;
  if (!tokenId) throw new Error('adoptGoal needs a bearer-authenticated session (no token id on this identity) or an explicit tokenId');
  if (!input?.goal?.trim() && !input?.lens?.trim() && !input?.salience) {
    throw new Error('A posture needs at least one of `goal`, `lens`, or `salience`');
  }
  const posture = {
    ...(input.goal?.trim() ? { goal: input.goal.trim() } : {}),
    ...(input.lens?.trim() ? { lens: input.lens.trim() } : {}),
    ...(input.salience ? { salience: input.salience } : {}),
    adoptedAt: new Date().toISOString(),
  };
  const ok = await store.setPosture(tokenId, await callerAccountId(ctx), posture);
  if (!ok) return { adopted: false };
  await ctx.events.emit('auth.goal.adopted', { tokenId, ...posture });
  return { adopted: true, tokenId, posture };
}

interface DropGoalInput {
  tokenId?: string;
}
async function dropGoal(input: DropGoalInput | undefined, ctx: ServiceContext) {
  requireUser(ctx.identity);
  const tokenId = input?.tokenId ?? ctx.identity.tokenId;
  if (!tokenId) throw new Error('dropGoal needs a bearer-authenticated session (no token id on this identity) or an explicit tokenId');
  const ok = await store.setPosture(tokenId, await callerAccountId(ctx), null);
  if (ok) await ctx.events.emit('auth.goal.dropped', { tokenId });
  return { dropped: ok };
}

/**
 * The gateway provider contract: the small token-management vocabulary
 * (`auth.tokens` / `auth.mintToken` / `auth.revokeToken`). auth stays an
 * infrastructure cell, but credentials are user-facing state — the standing
 * management plane home and agents share (docs/scope-grants.md §4/§6).
 */
function describeTools() {
  return {
    tools: [
      {
        name: 'emailStatus',
        description: "Your account's recovery email (verified address, or null) — the address a 'Lost your passkey?' recovery link goes to.",
        scope: null,
        kind: 'read' as const,
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        resultSchema: {
          type: 'object',
          properties: { email: { type: ['string', 'null'] }, verifiedAt: { type: ['string', 'null'] } },
        },
      },
      {
        name: 'startEmailVerification',
        description:
          "Set your account's recovery email: mails a confirmation link to the address. Nothing changes until the inbox owner opens the link and signs in with this account's passkey, so this can't redirect recovery to someone else's inbox. Links expire in 30 minutes.",
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { email: { type: 'string', description: 'The address to verify' } },
          required: ['email'],
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: { ok: { type: 'boolean' }, sent: { type: 'boolean' }, alreadyVerified: { type: 'boolean' } },
        },
      },
      {
        name: 'tokens',
        description:
          'List your credentials: id, scope, label, client, expiry, revoked. The standing view behind the identity shell — revoke anything you do not recognise.',
        scope: null,
        kind: 'read' as const,
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        resultSchema: {
          type: 'object',
          properties: {
            tokens: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  scope: { type: 'string' },
                  label: { type: ['string', 'null'] },
                  clientId: { type: ['string', 'null'] },
                  revoked: { type: 'boolean' },
                  expiresAt: { type: ['string', 'null'] },
                  createdAt: { type: 'string' },
                },
              },
            },
          },
        },
      },
      {
        name: 'mintToken',
        description:
          'Mint a bearer token narrowed to ≤ your own standing (effective scope = requested ∩ yours — a token can only narrow, never widen). Use for long-lived, narrow-scope credentials: webhooks, collectors, one cell. Label it so the list stays legible.',
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: {
            scope: { type: 'string', description: 'Space-separated scopes to request (intersected with yours)' },
            label: { type: 'string', description: 'What this credential is for' },
            expiresInSec: { type: 'number', description: 'Lifetime in seconds (omit for the default; ≤0 = non-expiring)' },
            withRefresh: { type: 'boolean', description: 'Also mint a refresh token' },
          },
          required: ['scope'],
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            token: { type: 'string', description: 'The bearer value — shown once, store it now' },
            scope: { type: 'string', description: 'The effective (narrowed) scope' },
            expiresAt: { type: ['string', 'null'] },
          },
        },
      },
      {
        name: 'exchangeToken',
        description:
          'RFC 8693 token exchange (ADR-0024): mint a CHILD credential from a parent token you hold, for a sub-agent. Scope clamps to min(requested, parent grant) — delegation only attenuates — and the child carries a delegation chain (`act`): actor, acting for …, acting for the subject. Writer stamps on facts written with the child read the LEAF actor, so multi-hop work stays attributable. Depth-bounded (8) and loop-guarded.',
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: {
            from: { type: 'string', description: 'The parent token VALUE being delegated from' },
            scope: { type: 'string', description: 'Requested scopes (intersected with the parent grant)' },
            actor: { type: 'string', description: 'The child actor\'s name — what writer stamps will read (e.g. "agent:researcher")' },
            label: { type: 'string', description: 'Credential label (defaults to the actor name)' },
            expiresInSec: { type: 'number', description: 'Lifetime in seconds (default 3600)' },
          },
          required: ['from', 'scope'],
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            token: { type: 'string', description: 'The child bearer value — shown once' },
            scope: { type: 'string', description: 'The effective (attenuated) scope' },
            act: { type: 'object', description: 'The delegation chain the child carries ({sub, act?})' },
            expiresAt: { type: ['string', 'null'] },
          },
        },
      },
      {
        name: 'updateToken',
        description:
          'Steward a token you own: relabel, re-scope (clamped to your own standing — narrow-only, like mintToken; re-scoping resets the token to its new grant), and/or re-horizon its expiry. The edit/upgrade half of token-as-principal — change a connected client\'s credential over its life without re-minting.',
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: {
            tokenId: { type: 'string', description: 'The token id (from auth.tokens)' },
            label: { type: 'string', description: 'Rename the credential' },
            scope: { type: 'string', description: 'New space-separated scope (intersected with your ceiling)' },
            expiresInSec: { type: ['number', 'null'], description: 'New lifetime in seconds (≤0/null = non-expiring)' },
          },
          required: ['tokenId'],
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: {
            updated: { type: 'boolean' },
            token: { type: 'object', description: 'The updated token summary (when updated)' },
          },
        },
      },
      {
        name: 'revokeToken',
        description: 'Revoke one of your tokens by id (from auth.tokens). Idempotent.',
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { tokenId: { type: 'string' } },
          required: ['tokenId'],
          additionalProperties: false,
        },
        resultSchema: { type: 'object', properties: { revoked: { type: 'boolean' } } },
      },
      {
        name: 'scope',
        description:
          "Your session's effective scope (what's enforced right now) and its grant ceiling (what you consented to). Incremental authorization: the effective set can be narrowed and widened within the ceiling without re-consent.",
        scope: null,
        kind: 'read' as const,
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        resultSchema: {
          type: 'object',
          properties: {
            effective: { type: 'array', items: { type: 'string' }, description: 'Scopes enforced now' },
            grant: { type: 'array', items: { type: 'string' }, description: 'The token ceiling (consented)' },
          },
        },
      },
      {
        name: 'focusScope',
        description:
          'Narrow your session to a minimal effective scope (a subset of your grant) — start minimal, widen on demand. Shrinks blast radius without minting a new token. Reversible via requestScope.',
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { scopes: { type: 'array', items: { type: 'string' }, description: 'The scopes to keep active (intersected with your grant)' } },
          required: ['scopes'],
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: { effective: { type: 'array', items: { type: 'string' } }, grant: { type: 'array', items: { type: 'string' } } },
        },
      },
      {
        name: 'adoptGoal',
        description:
          "Adopt a goal as your session's posture (ADR-0074): every workspace read then resolves through it — the goal becomes the standing relevance bias, the lens/salience the standing weights — without passing text/lens per call. `goal` is ideally a workspace `goal/<id>` fact key (the @c15r/tasks vocabulary — graph-visible, project-linked); free text works for purposes not yet filed. Posture biases RANKING only, never membership: scope is untouched, and a caller's per-call args always win. Drop with auth.dropGoal. With tokenId, posture a child token you minted — delegation attenuates attention, not just scope. One level finer (ADR-0086 Inc 4): a PARTICIPANT (`as` key) adopts its own posture by remembering `_posture/<participant>` {goal?, lens?, salience?} in the workspace — dispatches carrying that `as` read through it, overriding this token posture.",
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: {
            tokenId: { type: 'string', description: 'Token to posture (default: your own session token)' },
            goal: { type: 'string', description: 'A goal/<id> fact key (preferred) or free text' },
            lens: { type: 'string', description: 'A salience lens name (recent·connected·durable·active)' },
            salience: { type: 'object', description: 'Partial salience weights, e.g. {"rewardWeight": 0.1}' },
          },
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: {
            adopted: { type: 'boolean' },
            tokenId: { type: 'string' },
            posture: { type: 'object', description: 'The stored posture {goal?, lens?, salience?, adoptedAt}' },
          },
        },
      },
      {
        name: 'dropGoal',
        description: 'Release your session\'s adopted posture (or a child token\'s, with tokenId) — reads return to unbiased defaults. Idempotent.',
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { tokenId: { type: 'string', description: 'Token to clear (default: your own session token)' } },
          additionalProperties: false,
        },
        resultSchema: { type: 'object', properties: { dropped: { type: 'boolean' } } },
      },
      {
        name: 'requestScope',
        description:
          "Widen your session's effective scope toward the requested scopes, up to your grant ceiling — the self-serve answer to a `scope_offer`. No re-consent. Scopes outside your grant come back in `denied` (those need your human to re-consent / mint a wider token).",
        scope: null,
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { scopes: { type: 'array', items: { type: 'string' }, description: 'The scopes to activate (clamped to your grant)' } },
          required: ['scopes'],
          additionalProperties: false,
        },
        resultSchema: {
          type: 'object',
          properties: {
            effective: { type: 'array', items: { type: 'string' } },
            grant: { type: 'array', items: { type: 'string' } },
            granted: { type: 'boolean', description: 'True when every requested scope is now effective' },
            denied: { type: 'array', items: { type: 'string' }, description: 'Requested scopes outside your grant — need re-consent' },
          },
        },
      },
    ],
  };
}

// ─── Service ─────────────────────────────────────────────────────

// CORS for host-isolated cells: a cell origin (`*.<cellDomain>`) fetches the apex
// /oauth/register + /oauth/token cross-origin during its sign-in. Reflect only
// https origins under CELL_DOMAIN_SUFFIX (our domain) or listed in CELL_HOSTS;
// credentialless (no cookie).
function authCors(req: ServiceHttpRequest): Record<string, string> {
  const suffix = process.env.CELL_DOMAIN_SUFFIX;
  if (!suffix) return {};
  const origin = req.headers['origin'] ?? req.headers['Origin'];
  if (!isCellOrigin(origin, suffix)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '600',
    vary: 'Origin',
  };
}
const cors = (req: ServiceHttpRequest, res: ServiceHttpResponse): ServiceHttpResponse => ({
  ...res,
  headers: { ...(res.headers ?? {}), ...authCors(req) },
});
const corsPreflight = (req: ServiceHttpRequest): ServiceHttpResponse => ({ statusCode: 204, headers: authCors(req), body: '' });

export const handler = defineService({
  name: 'auth',
  commands: {
    validateToken,
    refreshSession,
    mintToken,
    mintTokenFor,
    exchangeToken,
    listTokens,
    tokens,
    updateToken,
    revokeToken,
    scope: scopeView,
    focusScope,
    requestScope,
    adoptGoal,
    dropGoal,
    startEmailVerification: startEmailVerificationCmd,
    emailStatus,
    describeTools: () => describeTools(),
  },
  events: { emits: ['auth.user.registered', 'auth.user.recovered', 'auth.email.verified', 'auth.token.minted', 'auth.token.exchanged', 'auth.token.revoked', 'auth.scope.focused', 'auth.scope.requested', 'auth.goal.adopted', 'auth.goal.dropped'] },
  http: [
    { method: 'GET', path: '/.well-known/oauth-protected-resource', handler: (req) => handlePRM(req, OAUTH_CONFIG) },
    // RFC 9728 / MCP 2025-06-18: clients construct the PRM URL by inserting the
    // well-known path before the resource path (resource `…/mcp` →
    // `…/.well-known/oauth-protected-resource/mcp`). Serve those too, not just
    // the bare path, or strict clients (Claude.ai) 404 on discovery.
    { method: 'GET', path: '/.well-known/oauth-protected-resource/*', handler: (req) => handlePRM(req, OAUTH_CONFIG) },
    { method: 'GET', path: '/.well-known/oauth-authorization-server', handler: (req) => handleASMetadata(req, OAUTH_CONFIG) },

    // React authorize/consent SPA shell + its bundle (served under /auth/* which
    // this cell owns, so it doesn't collide with the home cell's /app.js).
    { method: 'GET', path: '/oauth/authorize', handler: shell },
    { method: 'GET', path: '/auth/device', handler: shell },
    // Recovery link target: the SPA reads `t` and runs the recovery ceremony.
    { method: 'GET', path: '/auth/recover', handler: shell },
    { method: 'GET', path: '/auth/app.js', handler: () => ({ statusCode: 200, headers: JS_HEADERS, body: appJs() }) },

    // /oauth/register + /oauth/token are fetched cross-origin by host-isolated
    // cells, so they carry CORS + answer the preflight (the cell-host redirect
    // makes handleToken cap the scope — see oauth.ts cellCeiling).
    { method: 'POST', path: '/oauth/register', handler: async (req) => cors(req, await handleDCR(req, store)) },
    { method: 'OPTIONS', path: '/oauth/register', handler: corsPreflight },
    { method: 'POST', path: '/oauth/consent', handler: (req) => handleConsent(req, store, OAUTH_CONFIG) },
    { method: 'POST', path: '/oauth/token', handler: async (req) => cors(req, await handleToken(req, store, OAUTH_CONFIG)) },
    { method: 'OPTIONS', path: '/oauth/token', handler: corsPreflight },
    { method: 'POST', path: '/oauth/revoke', handler: (req) => handleRevoke(req, store) },
    { method: 'POST', path: '/auth/grantable', handler: (req) => handleGrantableScopes(req, store, OAUTH_CONFIG) },

    { method: 'POST', path: '/webauthn/register/options', handler: (req) => handleRegisterOptions(req, store, WEBAUTHN_CONFIG) },
    { method: 'POST', path: '/webauthn/register/verify', handler: (req, ctx) => handleRegisterVerify(req, ctx, store, WEBAUTHN_CONFIG) },
    { method: 'POST', path: '/webauthn/authenticate/options', handler: (req) => handleAuthOptions(req, store, WEBAUTHN_CONFIG) },
    { method: 'POST', path: '/webauthn/authenticate/verify', handler: (req) => handleAuthVerify(req, store, WEBAUTHN_CONFIG) },

    // Email (ADR-0101 phase 1b): verify a recovery address; recover by email.
    { method: 'POST', path: '/auth/email/start', handler: (req, ctx) => handleEmailStart(req, ctx, store) },
    { method: 'POST', path: '/auth/email/status', handler: (req) => handleEmailStatus(req, store) },
    // The verification link opens the SPA, which signs in with a passkey and then confirms.
    { method: 'GET', path: '/auth/email/verify', handler: shell },
    { method: 'POST', path: '/auth/email/confirm', handler: (req, ctx) => handleEmailConfirm(req, ctx, store) },
    { method: 'POST', path: '/auth/recover/start', handler: (req, ctx) => handleRecoverStart(req, ctx, store) },
    // Held-mail approval links (ADR-0101 §3b): the SPA peeks, signs in with a passkey, then approves.
    { method: 'GET', path: '/auth/mail/approve', handler: shell },
    { method: 'POST', path: '/auth/mail/approve/peek', handler: (req, ctx) => handleMailApprovePeek(req, ctx) },
    { method: 'POST', path: '/auth/mail/approve', handler: (req, ctx) => handleMailApprove(req, ctx, store) },
    { method: 'POST', path: '/webauthn/recover/options', handler: (req) => handleRecoverOptions(req, store, WEBAUTHN_CONFIG) },
    { method: 'POST', path: '/webauthn/recover/verify', handler: (req, ctx) => handleRecoverVerify(req, ctx, store, WEBAUTHN_CONFIG) },

    { method: 'POST', path: '/auth/device', handler: (req) => handleDeviceInit(req, store) },
    { method: 'POST', path: '/auth/device/info', handler: (req) => handleDeviceInfo(req, store) },
    { method: 'POST', path: '/auth/device/approve', handler: (req) => handleDeviceApprove(req, store) },
  ],
});

export default handler;
