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
import { normaliseLocal, mintLocalPart, normaliseSenderRule, type AddressRecord } from './address';
import { requireUser } from '../../platform/runtime';
import { receive } from './receive';
import type { S3 } from 'aws-sdk';
import { createDynamoMailStore, createMemoryMailStore, type MailStore } from './store';
import { renderTemplate, TemplateError, type SystemTemplate, type TemplateVars } from './templates';
import { sendMail } from './ses';
import { isSesReceiptEvent, type SesReceiptEvent } from './inbound';
import { createEvents } from '../../platform/runtime';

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

async function mint(input: { label?: string }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  await ensureSeeded();
  const label = typeof input?.label === 'string' ? input.label.trim().slice(0, 80) : undefined;
  const active = (await store.listAddresses(owner)).filter((r) => r.state === 'active').length;
  if (active >= MAX_ACTIVE_PER_OWNER) throw new Error('too_many_addresses');
  for (let i = 0; i < 8; i++) {
    const rec: AddressRecord = {
      local: mintLocalPart(),
      kind: 'random',
      state: 'active',
      owner,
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
        description: 'Create a new readable parc.land inbox address (e.g. quiet-heron-7f3k@parc.land). Mail to it from an allowed sender lands in your workspace as an `email` fact (untrusted content) at mail/in/<local>/<id>. Subscribe to that prefix to react.',
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: { type: 'object', properties: { label: { type: 'string', description: 'What the address is for' } }, additionalProperties: false },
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
        description: "Set who besides your verified account email may mail an address: exact addresses ('a@b.com') or whole domains ('@b.com'). Replaces the list; [] resets to you only. Senders must pass DMARC.",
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

const base = defineService({
  name: 'mail',
  commands: { sendSystem, resolveAddress, mint, addresses, retire, allow, describeTools: () => describeTools() },
  events: { emits: ['mail.received'], handles: { 'auth.email.verified': onEmailVerified } },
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

export async function onInbound(event: SesReceiptEvent) {
  await ensureSeeded();
  const bucket = getOptional('MAIL_BUCKET') ?? '';
  const events = createEvents({ source: 'mail', busName: getOptional('EVENT_BUS_NAME') ?? '', correlationId: event.Records[0]?.ses.mail.messageId ?? 'inbound' });
  return receive(event, {
    store,
    domain: domain(),
    getRaw: async (key) => (await getS3().getObject({ Bucket: bucket, Key: key }).promise()).Body as Buffer,
    putObject: async (key, body, contentType) => {
      await getS3().putObject({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }).promise();
    },
    emit: (t, d) => events.emit(t, d),
    log: (r) => console.log(JSON.stringify({ level: 'info', service: 'mail', ...r })),
  });
}

export async function handler(event: FunctionUrlEvent | CommandEnvelope | SesReceiptEvent): Promise<unknown> {
  if (isSesReceiptEvent(event)) {
    await onInbound(event);
    return;
  }
  return base(event as FunctionUrlEvent | CommandEnvelope);
}
