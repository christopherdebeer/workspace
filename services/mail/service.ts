/**
 * Mail service (ADR-0101) — phase 1.
 *
 * Routeless backend, like forge: no CloudFront behaviour, Function URL IAM-locked,
 * and `httpCommandGuard` hides every command from HTTP. The only callers are
 * allow-listed peers (direct invoke) and SES (receipt notifications).
 *
 * Commands:
 *   sendSystem {to, template, vars}  platform mail from no-reply@ (auth: verify,
 *                                    recovery, sign-in links; notices). Rate-limited
 *                                    per recipient and overall.
 *   resolveAddress {local}           the row behind a local part (diagnostics, peers)
 *
 * Inbound: SES receipt events are summarised and logged (phase 2 writes facts).
 */
import {
  defineService,
  UnknownCommandError,
  getOptional,
  type ServiceContext,
  type FunctionUrlEvent,
  type CommandEnvelope,
} from '../../platform/runtime';
import { normaliseLocal, type AddressRecord } from './address';
import { createDynamoMailStore, createMemoryMailStore, type MailStore } from './store';
import { renderTemplate, TemplateError, type SystemTemplate, type TemplateVars } from './templates';
import { sendMail } from './ses';
import { isSesReceiptEvent, summariseInbound, type SesReceiptEvent, type InboundSummary } from './inbound';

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

const base = defineService({
  name: 'mail',
  commands: { sendSystem, resolveAddress },
  // Nothing here is for the public HTTP route: peers invoke directly (IAM).
  httpCommandGuard: (command) => {
    throw new UnknownCommandError(command);
  },
});

export async function onInbound(event: SesReceiptEvent): Promise<InboundSummary[]> {
  await ensureSeeded();
  const summaries = await summariseInbound(event, domain(), (l) => store.getAddress(l));
  for (const s of summaries) {
    // Log no bodies and no full sender address: verdicts, dispositions, domains.
    console.log(
      JSON.stringify({
        level: 'info',
        service: 'mail',
        msg: 'inbound',
        messageId: s.messageId,
        senderDomain: s.from?.split('@').pop()?.replace(/>$/, ''),
        verdicts: s.verdicts,
        outcomes: s.outcomes.map(({ local, tag, disposition, owner, cellId }) => ({ local, tag, disposition, owner, cellId })),
      }),
    );
  }
  return summaries;
}

export async function handler(event: FunctionUrlEvent | CommandEnvelope | SesReceiptEvent): Promise<unknown> {
  if (isSesReceiptEvent(event)) {
    await onInbound(event);
    return;
  }
  return base(event as FunctionUrlEvent | CommandEnvelope);
}
