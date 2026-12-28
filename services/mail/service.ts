/**
 * Mail service (ADR-0101) — phase 1.
 *
 * Routeless backend, like forge: no CloudFront behaviour, Function URL IAM-locked,
 * and `httpCommandGuard` hides every command from HTTP. The only callers are
 * allow-listed peers (direct invoke) and SES (receipt notifications).
 *
 * Commands (peers; the gateway forwards the caller's identity for the tools):
 *   sendSystem {to, template, vars}  platform mail from no-reply@ (auth: verify,
 *                                    recovery, sign-in links; notices). Rate-limited.
 *   resolveAddress {local}           the row behind a local part
 *   mint {label?}                    tool: a new readable inbox address for the caller
 *   addresses {}                     tool: the caller's addresses
 *   retire {address}                 tool: retire one (a tombstone, never reused)
 *   allow {address, senders}         tool: who besides you may mail it
 *   intake {address, mode}           tool: owner | screen | open (ADR-0101 §3a)
 *   approve {address, sender}        tool: allow a sender and release their held mail
 *   claim {local}                    tool: your username's address (c15r@parc.land)
 *   grantVanity {local, owner}       tool (admins): grant a vanity address
 *   mint {label?, cell?}             tool: a cell-bound address delivers to its onMail
 *   deliver {address, to}            tool: destinations — forward and/or fact (ADR-0101 §3b)
 *   peekApproval / approveByToken    auth's held-mail approval page (peers only)
 *
 * `mail.notice.requested` (source cell-<id>, listed cells only) mails one of the
 * cell's users at their verified address (notices.ts, ADR-0101 §4a).
 *
 * Events: `auth.email.verified` (source auth) keeps each owner's verified email,
 * the default sender. Inbound SES receipts are parsed and announced as
 * `mail.received`; the workspace writes the fact (receive.ts).
 */
import {
  defineService,
  UnknownCommandError,
  getOptional,
  type ServiceContext,
  type FunctionUrlEvent,
  type CommandEnvelope,
} from '../../platform/runtime';
import {
  normaliseLocal,
  mintLocalPart,
  normaliseSenderRule,
  senderMatches,
  vanityRefusal,
  intakeOf,
  destinationsOf,
  INTAKE_MODES,
  DESTINATIONS,
  type Destination,
  type AddressRecord,
  type IntakeMode,
} from './address';
import { requireUser } from '../../platform/runtime';
import { receive } from './receive';
import { deliverMessage, heldKey, sha256, type DeliverDeps, type EmailMessage } from './deliver';
import { createServiceClient } from '../../platform/runtime/service-client';
import type { S3 } from 'aws-sdk';
import { createDynamoMailStore, createMemoryMailStore, type MailStore } from './store';
import { renderTemplate, TemplateError, type SystemTemplate, type TemplateVars } from './templates';
import { sendMail, sendRaw } from './ses';
import { isSesReceiptEvent, type SesReceiptEvent } from './inbound';
import { isSnsEvent, renderAlarm, type SnsEvent } from './alarms';
import { createEvents } from '../../platform/runtime';
import { noticeCells, sendNotice } from './notices';

let store: MailStore = getOptional('TABLE_NAME') ? createDynamoMailStore(getOptional('TABLE_NAME')!) : createMemoryMailStore();
export function __setMailStore(s: MailStore): void {
  store = s;
  seeded = false;
}

let seeded = false;
async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  await store.seed(new Date().toISOString());
  seeded = true;
}

const domain = (): string => (getOptional('MAIL_DOMAIN') ?? 'parc.land').toLowerCase();
const systemFrom = (): string => getOptional('MAIL_SYSTEM_FROM') ?? `parc.land <no-reply@${domain()}>`;
const linkOrigin = (): string => new URL(getOptional('MAIL_LINK_ORIGIN') ?? `https://${domain()}`).origin;

/** Per-recipient and platform-wide caps on system mail. */
export const LIMITS = { perRecipientPerHour: 5, perHourTotal: 500 };

const EMAIL = /^[^\s@<>()",;:]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

export interface SendSystemInput {
  to: string;
  template: SystemTemplate;
  vars?: TemplateVars;
}
export interface SendSystemOutput {
  ok: boolean;
  messageId?: string;
  error?: string;
}

async function sendSystem(input: SendSystemInput, ctx: ServiceContext): Promise<SendSystemOutput> {
  const to = (input?.to ?? '').trim().toLowerCase();
  if (!EMAIL.test(to) || to.length > 254) return { ok: false, error: 'invalid_recipient' };
  // Never mail the platform's own domain from no-reply@ (no loops into our own intake).
  if (to.endsWith(`@${domain()}`)) return { ok: false, error: 'own_domain_recipient' };

  let rendered;
  try {
    rendered = renderTemplate(input.template, input.vars ?? {}, linkOrigin());
  } catch (err) {
    if (err instanceof TemplateError) return { ok: false, error: err.message };
    throw err;
  }

  await ensureSeeded();
  const hour = Math.floor(Date.now() / 3_600_000);
  const ttl = (hour + 2) * 3600;
  if ((await store.bump(`sys:${to}:${hour}`, ttl)) > LIMITS.perRecipientPerHour) return { ok: false, error: 'rate_limited' };
  if ((await store.bump(`sys:*:${hour}`, ttl)) > LIMITS.perHourTotal) return { ok: false, error: 'rate_limited' };

  const messageId = await sendMail({ from: systemFrom(), to, ...rendered, configurationSet: getOptional('MAIL_CONFIGURATION_SET') });
  ctx.logger.info('system mail sent', { template: input.template, messageId, recipientDomain: to.split('@')[1] });
  return { ok: true, messageId };
}

async function resolveAddress(input: { local: string }): Promise<AddressRecord | null> {
  await ensureSeeded();
  return (await store.getAddress(normaliseLocal(input?.local ?? '').base)) ?? null;
}


// ─── Address tools (phase 2) ─────────────────────────────────────────

export const MAX_ACTIVE_PER_OWNER = 50;
export const MAX_ALLOW_RULES = 50;

const asAddress = (local: string): string => `${local}@${domain()}`;
const view = (r: AddressRecord) => ({
  address: asAddress(r.local),
  kind: r.kind,
  state: r.state,
  ...(r.label ? { label: r.label } : {}),
  ...(r.cellId ? { cellId: r.cellId } : {}),
  allowSenders: r.allowSenders ?? [],
  intake: intakeOf(r),
  deliver: destinationsOf(r),
  createdAt: r.createdAt,
  ...(r.retiredAt ? { retiredAt: r.retiredAt } : {}),
});

/** The caller's row for `address` (full address or local part), or throw. */
async function ownedRow(address: string | undefined, owner: string): Promise<AddressRecord> {
  const raw = (address ?? '').trim().toLowerCase();
  const at = raw.lastIndexOf('@');
  if (at >= 0 && raw.slice(at + 1) !== domain()) throw new Error('not_found');
  const { base } = normaliseLocal(at >= 0 ? raw.slice(0, at) : raw);
  const row = base ? await store.getAddress(base) : undefined;
  if (!row || row.owner !== owner) throw new Error('not_found');
  return row;
}

/** The caller's own cell named `name` → its cellId (via cells.resolveCell), or throw. */
async function ownCellId(name: string, owner: string, ctx: ServiceContext): Promise<string> {
  const n = name.trim().replace(/^@[^/]+\//, '');
  if (!n) throw new Error('cell_required');
  const cell = (await ctx.serviceClient('cells').command('resolveCell', { owner, name: n })) as { cellId?: string; owner?: string } | null;
  if (!cell?.cellId || cell.owner !== owner) throw new Error('cell_not_found');
  return cell.cellId;
}

async function mint(input: { label?: string; cell?: string }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  await ensureSeeded();
  const label = typeof input?.label === 'string' ? input.label.trim().slice(0, 80) : undefined;
  const cellId = typeof input?.cell === 'string' && input.cell ? await ownCellId(input.cell, owner, ctx) : undefined;
  const active = (await store.listAddresses(owner)).filter((r) => r.state === 'active').length;
  if (active >= MAX_ACTIVE_PER_OWNER) throw new Error('too_many_addresses');
  for (let i = 0; i < 8; i++) {
    const rec: AddressRecord = {
      local: mintLocalPart(),
      kind: 'random',
      state: 'active',
      owner,
      ...(cellId ? { cellId } : {}),
      ...(label ? { label } : {}),
      createdAt: new Date().toISOString(),
    };
    if (await store.claimAddress(rec)) {
      ctx.logger.info('address minted', { owner, local: rec.local });
      return view(rec);
    }
  }
  throw new Error('mint_failed');
}

async function addresses(_input: unknown, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const ownerEmail = await store.getOwnerEmail(owner);
  return { addresses: (await store.listAddresses(owner)).map(view), defaultSender: ownerEmail ?? null };
}

async function retire(input: { address?: string }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const row = await ownedRow(input?.address, owner);
  if (row.state === 'retired') return view(row);
  const retiredAt = new Date().toISOString();
  await store.updateAddress(row.local, { state: 'retired', retiredAt });
  return view({ ...row, state: 'retired', retiredAt });
}

async function allow(input: { address?: string; senders?: string[] }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const row = await ownedRow(input?.address, owner);
  if (!Array.isArray(input?.senders)) throw new Error('senders_required');
  const rules: string[] = [];
  for (const s of input.senders) {
    const r = typeof s === 'string' ? normaliseSenderRule(s) : null;
    if (!r) throw new Error(`invalid_sender: ${String(s)}`);
    if (!rules.includes(r)) rules.push(r);
  }
  if (rules.length > MAX_ALLOW_RULES) throw new Error('too_many_senders');
  await store.updateAddress(row.local, { allowSenders: rules });
  return view({ ...row, allowSenders: rules });
}

async function intake(input: { address?: string; mode?: string }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const row = await ownedRow(input?.address, owner);
  const mode = input?.mode as IntakeMode;
  if (!INTAKE_MODES.includes(mode)) throw new Error(`invalid_mode: use ${INTAKE_MODES.join(' | ')}`);
  await store.updateAddress(row.local, { intake: mode });
  return view({ ...row, intake: mode });
}

/**
 * Allow a sender (exact address or @domain) on an address and release any of
 * their held mail into the slice (and the bound cell's onMail).
 */
async function approve(input: { address?: string; sender?: string }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const row = await ownedRow(input?.address, owner);
  return approveSender(row, owner, input?.sender, ctx);
}

async function approveSender(row: AddressRecord, owner: string, sender: string | undefined, ctx: ServiceContext) {
  const rule = typeof sender === 'string' ? normaliseSenderRule(sender) : null;
  if (!rule) throw new Error('invalid_sender');
  const rules = row.allowSenders ?? [];
  if (!rules.includes(rule)) {
    if (rules.length >= MAX_ALLOW_RULES) throw new Error('too_many_senders');
    rules.push(rule);
    await store.updateAddress(row.local, { allowSenders: rules });
  }
  let released = 0;
  const deps = deliverDeps((t, d) => ctx.events.emit(t, d), ctx.config.registry);
  for (const h of await store.listHeld(row.local)) {
    if (h.owner !== owner || !senderMatches(h.sender, [rule])) continue;
    const value = { ...(JSON.parse(String(await deps.getObject(h.ref))) as EmailMessage), sender: 'allowed' as const };
    await deliverMessage(row, h.id, value, deps);
    // Retire the held fact if there is one (a no-op for forward-only addresses).
    await ctx.events.emit('mail.held.released', { owner, key: heldKey(row.local, h.id) });
    await store.deleteHeld(row.local, h.receivedAt, h.id);
    released++;
  }
  ctx.logger.info('sender approved', { owner, local: row.local, released });
  return { ...view({ ...row, allowSenders: rules }), released };
}

async function deliver(input: { address?: string; to?: string[] }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const row = await ownedRow(input?.address, owner);
  // A cell-bound address always goes to its cell; `to` lists what goes beside it
  // ('cell' may be included and is implied; empty means the cell alone).
  const to = Array.isArray(input?.to) ? [...new Set(input.to)].filter((d) => !(row.cellId && d === 'cell')) : [];
  if ((!row.cellId && !to.length) || !to.every((d): d is Destination => (DESTINATIONS as readonly string[]).includes(d))) {
    throw new Error(`invalid_destinations: use one or both of ${DESTINATIONS.join(', ')}${row.cellId ? " beside 'cell'" : ''}`);
  }
  if (to.includes('forward') && !(await store.getOwnerEmail(owner))) throw new Error('no_verified_email: add a recovery email to your account first');
  await store.updateAddress(row.local, { deliver: to });
  return view({ ...row, deliver: to });
}

/** auth's approval page: what a held-mail link is for (token-gated, no sign-in yet). */
async function peekApproval(input: { token?: string }) {
  const rec = input?.token ? await store.getApproval(sha256(input.token)) : undefined;
  if (!rec) return null;
  return { address: `${rec.local}@${domain()}`, sender: rec.sender };
}

/** auth's approval page, after a passkey sign-in: the session user must own the link. */
async function approveByToken(input: { token?: string }, ctx: ServiceContext) {
  const user = requireUser(ctx.identity);
  const hash = input?.token ? sha256(input.token) : '';
  const rec = hash ? await store.getApproval(hash) : undefined;
  if (!rec) throw new Error('link_expired');
  if (rec.owner !== user) throw new Error('wrong_account');
  const row = await store.getAddress(rec.local);
  if (!row || row.owner !== user || row.state !== 'active') throw new Error('address_gone');
  const res = await approveSender(row, user, rec.sender, ctx);
  await store.deleteApproval(hash);
  return { address: res.address, sender: rec.sender, released: res.released };
}

async function claimVanity(local: string, owner: string, grantedBy: string, label?: string) {
  await ensureSeeded();
  const l = local.trim().toLowerCase();
  const refusal = vanityRefusal(l, owner);
  if (refusal) throw new Error(refusal);
  const existing = await store.getAddress(l);
  if (existing) {
    // Idempotent for the holder; a tombstone or anyone else's row always wins.
    if (existing.owner === owner && existing.state === 'active') return view(existing);
    throw new Error('taken');
  }
  const rec: AddressRecord = { local: l, kind: 'vanity', state: 'active', owner, grantedBy, ...(label ? { label } : {}), createdAt: new Date().toISOString() };
  if (!(await store.claimAddress(rec))) throw new Error('taken');
  return view(rec);
}

/** Your username's address is yours to claim; anything else needs an admin grant. */
async function claim(input: { local?: string }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const local = (input?.local ?? owner).trim().toLowerCase();
  if (local !== owner.toLowerCase()) throw new Error('only_your_username: ask an admin for other vanity names');
  return claimVanity(local, owner, 'self');
}

const admins = (): string[] => (getOptional('MAIL_ADMIN_USERNAMES') ?? '').split(/[\s,]+/).filter(Boolean);

async function grantVanity(input: { local?: string; owner?: string; label?: string }, ctx: ServiceContext) {
  const caller = requireUser(ctx.identity);
  if (!admins().includes(caller)) throw new Error('admin_only');
  if (!input?.local || !input?.owner) throw new Error('local_and_owner_required');
  const label = typeof input.label === 'string' ? input.label.trim().slice(0, 80) : undefined;
  return claimVanity(input.local, input.owner.trim(), caller, label);
}

function describeTools() {
  const addressProp = { type: 'string', description: 'The address (e.g. quiet-heron-7f3k@parc.land) or its local part' };
  return {
    tools: [
      {
        name: 'addresses',
        description: 'Your parc.land email addresses (inbox addresses that turn mail into `email` facts at mail/in/<local>/…), with state and who may send to each. By default only your verified account email can mail them.',
        scope: 'read:workspace',
        kind: 'read' as const,
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      },
      {
        name: 'mint',
        description: 'Create a new readable parc.land address (e.g. quiet-heron-7f3k@parc.land). By default mail to it from an allowed sender lands in your workspace as an `email` fact (untrusted content) at mail/in/<local>/<id>; change that with mail.deliver, or bind it to a cell.',
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: {
            label: { type: 'string', description: 'What the address is for' },
            cell: { type: 'string', description: "Bind the address to one of your cells (its name). Mail is then passed to the cell's `onMail` tool as {address, message: {from, to, subject, text, attachments, verdicts, sender, …}}; nothing is stored unless the cell stores it." },
          },
          additionalProperties: false,
        },
      },
      {
        name: 'intake',
        description:
          "Set who may mail an address. 'owner' (default for minted addresses): only your verified email and the allow-list. 'screen' (default for vanity addresses): strangers who pass SPF or DKIM are held as `mail/held/<local>/<id>` facts for 30 days until you approve the sender. 'open': strangers who pass SPF or DKIM are delivered, capped at 200 a day per address and 20 an hour per sender. Spam and viruses are always dropped.",
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { address: addressProp, mode: { type: 'string', enum: [...INTAKE_MODES] } },
          required: ['address', 'mode'],
          additionalProperties: false,
        },
      },
      {
        name: 'deliver',
        description:
          "Choose where an address's mail goes: 'forward' (to your verified email, from '<sender> via parc.land'; your replies go back through parc.land so your own address stays private) and/or 'fact' (an `email` fact at mail/in/<local>/<id>). Vanity addresses default to forward, minted ones to fact. Cell-bound addresses always go to the cell's onMail; `to` adds destinations beside it (e.g. ['fact'] for a durable copy; [] for the cell alone). If the cell fails and there is no fact destination, the message is written as a fact anyway, marked with the cell's error.",
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { address: addressProp, to: { type: 'array', items: { type: 'string', enum: [...DESTINATIONS] } } },
          required: ['address', 'to'],
          additionalProperties: false,
        },
      },
      {
        name: 'approve',
        description: "Approve a sender ('a@b.com' or '@b.com') on an address: adds it to the allow-list and releases their held mail into mail/in/ (and the bound cell's onMail).",
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { address: addressProp, sender: { type: 'string' } },
          required: ['address', 'sender'],
          additionalProperties: false,
        },
      },
      {
        name: 'claim',
        description: 'Claim your username address (<username>@parc.land). It starts in screen intake: strangers are held for your approval. Other vanity names are granted by an admin.',
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: { type: 'object', properties: { local: { type: 'string', description: 'Your username (default)' } }, additionalProperties: false },
      },
      {
        name: 'grantVanity',
        description: "Admins: grant a vanity address to a user. Plain alphanumeric names are held for the user with that username (unless the platform reserves it); names with '.' or '-' are free.",
        scope: 'platform:admin',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { local: { type: 'string' }, owner: { type: 'string' }, label: { type: 'string' } },
          required: ['local', 'owner'],
          additionalProperties: false,
        },
      },
      {
        name: 'retire',
        description: 'Retire one of your addresses. Mail to it then bounces; the address is never reissued to anyone.',
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: { type: 'object', properties: { address: addressProp }, required: ['address'], additionalProperties: false },
      },
      {
        name: 'allow',
        description: "Set who besides your verified account email may mail an address: exact addresses ('a@b.com') or whole domains ('@b.com'). Replaces the list; [] resets to you only. A listed sender's From must be authenticated (DMARC pass, or SPF aligned where the domain has no DMARC policy).",
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { address: addressProp, senders: { type: 'array', items: { type: 'string' } } },
          required: ['address', 'senders'],
          additionalProperties: false,
        },
      },
    ],
  };
}

async function onEmailVerified(detail: Record<string, unknown>, ctx: ServiceContext, meta: { source: string }): Promise<void> {
  if (meta.source !== 'auth') {
    ctx.logger.warn('auth.email.verified from non-auth source refused', { source: meta.source });
    return;
  }
  const username = typeof detail.username === 'string' ? detail.username : '';
  const email = typeof detail.email === 'string' ? detail.email.trim().toLowerCase() : '';
  if (!username || !email) return;
  await store.setOwnerEmail(username, email);
  ctx.logger.info('owner email recorded', { owner: username, domain: email.split('@')[1] });
}

/** A listed cell telling one of its users something is waiting (notices.ts). */
async function onNoticeRequested(detail: Record<string, unknown>, ctx: ServiceContext, meta: { source: string }): Promise<void> {
  await ensureSeeded();
  const outcome = await sendNotice(detail, meta.source, {
    store,
    cells: noticeCells(getOptional('MAIL_NOTICE_CELLS')),
    now: Date.now(),
    send: (to, mail) => sendMail({ from: systemFrom(), to, ...mail, configurationSet: getOptional('MAIL_CONFIGURATION_SET') }),
  });
  ctx.logger.info('cell notice', { source: meta.source, outcome });
}

const base = defineService({
  name: 'mail',
  commands: {
    sendSystem,
    resolveAddress,
    mint,
    addresses,
    retire,
    allow,
    intake,
    approve,
    deliver,
    claim,
    grantVanity,
    peekApproval,
    approveByToken,
    describeTools: () => describeTools(),
  },
  events: { emits: ['mail.received', 'mail.held.released'], handles: { 'auth.email.verified': onEmailVerified, 'mail.notice.requested': onNoticeRequested } },
  // Nothing here is for the public HTTP route: peers invoke directly (IAM).
  httpCommandGuard: (command) => {
    throw new UnknownCommandError(command);
  },
});

let s3: S3 | undefined;
export function __setMailS3(stub: S3 | undefined): void {
  s3 = stub;
}
function getS3(): S3 {
  if (!s3) {
    const AWS = require('aws-sdk') as typeof import('aws-sdk');
    s3 = new AWS.S3();
  }
  return s3;
}

const bucket = (): string => getOptional('MAIL_BUCKET') ?? '';
const registryFromEnv = (): Record<string, string> => {
  try {
    return JSON.parse(getOptional('SERVICE_REGISTRY') ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};
const logJson = (r: Record<string, unknown>) => console.log(JSON.stringify({ level: 'info', service: 'mail', ...r }));

/** Delivery's side effects, wired to SES, S3, the bus and cells. */
function deliverDeps(emit: DeliverDeps['emit'], registry: Record<string, string>): DeliverDeps {
  return {
    store,
    domain: domain(),
    linkOrigin: linkOrigin(),
    systemFrom: systemFrom(),
    emit,
    sendRaw: (source, to, raw) => sendRaw(source, to, raw, getOptional('MAIL_RELAY_CONFIGURATION_SET')),
    sendSystemMail: (to, mail) => sendMail({ from: systemFrom(), to, ...mail, configurationSet: getOptional('MAIL_CONFIGURATION_SET') }),
    getObject: async (key) => (await getS3().getObject({ Bucket: bucket(), Key: key }).promise()).Body as Buffer,
    callCell: (cellId, owner, args) =>
      createServiceClient({ registry, user: owner })('cells').command('callCellTool', { cellId, tool: 'onMail', args }),
    log: logJson,
  };
}

export async function onInbound(event: SesReceiptEvent) {
  await ensureSeeded();
  const events = createEvents({ source: 'mail', busName: getOptional('EVENT_BUS_NAME') ?? '', correlationId: event.Records[0]?.ses.mail.messageId ?? 'inbound' });
  return receive(event, {
    ...deliverDeps((t, d) => events.emit(t, d), registryFromEnv()),
    getRaw: async (key) => (await getS3().getObject({ Bucket: bucket(), Key: key }).promise()).Body as Buffer,
    putObject: async (key, body, contentType) => {
      await getS3().putObject({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }).promise();
    },
  });
}

/** Platform alarm topic → a notice to every admin's verified email. */
export async function onAlarm(event: SnsEvent): Promise<number> {
  await ensureSeeded();
  const topic = getOptional('ALARM_TOPIC_ARN');
  const to = [...new Set((await Promise.all(admins().map((u) => store.getOwnerEmail(u)))).filter((e): e is string => !!e))];
  let sent = 0;
  for (const r of event.Records) {
    if (!topic || r.Sns.TopicArn !== topic) {
      logJson({ level: 'warn', msg: 'alarm from an unexpected topic ignored', topic: r.Sns.TopicArn });
      continue;
    }
    const notice = renderAlarm(r.Sns.Subject, r.Sns.Message);
    if (!notice) continue;
    if (!to.length) logJson({ level: 'error', msg: 'alarm not mailed: no admin has a verified email', subject: notice.subject });
    for (const addr of to) {
      const rendered = renderTemplate('notice', notice, linkOrigin());
      await sendMail({ from: systemFrom(), to: addr, ...rendered, configurationSet: getOptional('MAIL_CONFIGURATION_SET') });
      sent++;
    }
    logJson({ level: 'info', msg: 'alarm mailed', subject: notice.subject, recipients: to.length });
  }
  return sent;
}

export async function handler(event: FunctionUrlEvent | CommandEnvelope | SesReceiptEvent | SnsEvent): Promise<unknown> {
  if (isSesReceiptEvent(event)) {
    await onInbound(event);
    return;
  }
  if (isSnsEvent(event)) {
    await onAlarm(event);
    return;
  }
  return base(event as FunctionUrlEvent | CommandEnvelope);
}
