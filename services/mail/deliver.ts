/**
 * Delivering an admitted message (ADR-0101 §3b), shared by receipt and by
 * release from the hold queue:
 *
 *   cell-bound address → the cell's `onMail` gets the parsed message and
 *                        decides what (if anything) to keep, plus any
 *                        destinations the address lists beside it (none by
 *                        default). If onMail replies {forward: true} the
 *                        message is also forwarded to the owner. If onMail
 *                        fails and there is no fact destination, the message
 *                        is written as a fact anyway, marked `cellError`.
 *   destinations (combinable):
 *     forward → a rebuilt copy to the owner's verified email, From
 *               "<sender> via parc.land" <local@domain>, Reply-To a one-off
 *               `<local>+r-<token>@domain`. The owner's reply to that address
 *               is relayed to the sender from <local>@domain (relayReply), so
 *               the owner's own address never reaches them.
 *     fact    → `mail.received` → the workspace writes mail/in/<local>/<id>
 *
 * Also the held-mail notice: for a forwarding address in screen mode, the
 * owner gets a short mail from no-reply@ with a link that asks for a passkey
 * sign-in before approving the sender (auth's /auth/mail/approve).
 */
import { createHash, randomBytes } from 'crypto';
import { destinationsOf, type AddressRecord } from './address';
import type { MailStore, ThreadRecord } from './store';
import { composeRaw, viaName, forwardBanner, type RelayAttachment } from './relay';
import { renderTemplate, type RenderedMail } from './templates';

export const THREAD_DAYS = 180;
export const FORWARD_CAPS = { perOwnerPerHour: 200, repliesPerOwnerPerHour: 100 };
/** Attachments beyond this total are left out of a forwarded copy (SES's raw limit is 10 MB after encoding). */
export const FORWARD_ATTACHMENT_BYTES = 7 * 1024 * 1024;

/**
 * Image attachments passed INLINE to a cell's onMail (base64 `content` on the
 * attachment entry), so a cell can keep a supplier's product photo without a
 * read path into the mail bucket. Only these types, and only up to this many
 * bytes in total (the cell call is a synchronous invoke, capped at 6 MB);
 * larger or other attachments stay references.
 */
export const CELL_INLINE_IMAGE_TYPES = /^image\/(jpeg|pjpeg|png|webp)$/i;
export const CELL_INLINE_IMAGE_BYTES = 3 * 1024 * 1024;

/** The message as a cell receives it: small image attachments carry their bytes. */
export async function withInlineImages(value: EmailMessage, deps: Pick<DeliverDeps, 'getObject' | 'log'>): Promise<EmailMessage & { attachments: Array<EmailMessage['attachments'][number] & { content?: string }> }> {
  let budget = CELL_INLINE_IMAGE_BYTES;
  const attachments: Array<EmailMessage['attachments'][number] & { content?: string }> = [];
  for (const a of value.attachments) {
    if (!CELL_INLINE_IMAGE_TYPES.test(a.type || '') || !a.ref || a.size > budget) { attachments.push(a); continue; }
    try {
      const bytes = await deps.getObject(a.ref);
      if (bytes.length > budget) { attachments.push(a); continue; }
      budget -= bytes.length;
      attachments.push({ ...a, content: bytes.toString('base64') });
    } catch (err) {
      deps.log({ msg: 'cell: image attachment unreadable, passed as a reference', ref: a.ref, error: (err as Error).message });
      attachments.push(a);
    }
  }
  return { ...value, attachments };
}

/** What the message carries; matches the `email` fact value. */
export interface EmailMessage {
  from: { address: string; name?: string };
  to: string;
  tag?: string;
  subject: string;
  date?: string;
  receivedAt: string;
  text: string;
  textTruncated?: boolean;
  htmlRef?: string;
  attachments: Array<{ name: string; type: string; size: number; ref: string }>;
  messageId?: string;
  inReplyTo?: string;
  sesMessageId: string;
  verdicts: Record<string, string | undefined>;
  sender: 'owner' | 'allowed' | 'stranger';
  /** Set on the fact written because the address's cell could not take the message. */
  cellError?: string;
}

/** Parsed parts already in memory at receipt (saves re-reading S3). */
export interface MessageParts {
  html?: string;
  attachments?: RelayAttachment[];
}

export interface DeliverDeps {
  store: MailStore;
  domain: string;
  /** Origin for links in system mail (the held notice). */
  linkOrigin: string;
  systemFrom: string;
  emit: (detailType: string, detail: Record<string, unknown>) => Promise<void>;
  sendRaw: (source: string, to: string[], raw: Buffer) => Promise<string>;
  sendSystemMail: (to: string, mail: RenderedMail) => Promise<string>;
  getObject: (key: string) => Promise<Buffer>;
  /** Calls the cell's onMail tool as the owner; resolves to the tool's reply body. */
  callCell: (cellId: string, owner: string, args: Record<string, unknown>) => Promise<unknown>;
  log: (record: Record<string, unknown>) => void;
  now?: () => Date;
}

const B32 = '0123456789abcdefghjkmnpqrstvwxyz';
export const newToken = (n = 20): string => [...randomBytes(n)].map((b) => B32[b & 31]).join('');
export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
export const inboxKey = (local: string, id: string): string => `mail/in/${local}/${id}`;
export const heldKey = (local: string, id: string): string => `mail/held/${local}/${id}`;
export const REPLY_TAG = 'r-';

const epochOf = (d: Date): number => Math.floor(d.getTime() / 1000);

/** The `mail.received` detail that makes the workspace write an `email` fact. */
export function factDetail(row: Pick<AddressRecord, 'local' | 'owner'>, id: string, value: EmailMessage): Record<string, unknown> {
  return { owner: row.owner, key: inboxKey(row.local, id), value, tags: ['email', 'untrusted'], address: row.local };
}

export async function deliverMessage(
  row: AddressRecord,
  id: string,
  value: EmailMessage,
  deps: DeliverDeps,
  parts: MessageParts = {},
): Promise<string[]> {
  const address = `${row.local}@${deps.domain}`;
  const dests = destinationsOf(row);
  const done: string[] = [];
  for (const dest of dests) {
    if (dest === 'cell') {
      // Not retried (a retry would re-run every destination). A message the
      // cell could not take is never lost: without a `fact` destination it is
      // written as a fact anyway, marked with the cell's error.
      try {
        const reply = await deps.callCell(row.cellId!, row.owner!, { address, message: await withInlineImages(value, deps) });
        done.push('cell');
        // Shape only (never values: a reply may echo mail content).
        const shape = reply && typeof reply === 'object' ? Object.keys(reply as object).slice(0, 12) : typeof reply;
        deps.log({ msg: 'onMail replied', cellId: row.cellId, shape, forward: typeof (reply as { forward?: unknown } | null)?.forward });
        // The cell decides: a reply of {forward: true} also sends this message
        // to the owner's verified email (mail a human must see that the cell
        // should not keep, e.g. a sign-in code on a cell-managed account).
        if ((reply as { forward?: unknown } | null)?.forward === true && !dests.includes('forward')) {
          if (await forwardToOwner(row, value, deps, parts)) done.push('forward');
        }
      } catch (err) {
        const error = (err as Error).message;
        deps.log({ msg: 'onMail delivery failed', cellId: row.cellId, error });
        if (!dests.includes('fact')) {
          await deps.emit('mail.received', factDetail(row, id, { ...value, cellError: error.slice(0, 500) }));
          done.push('fact');
        }
      }
    } else if (dest === 'fact') {
      await deps.emit('mail.received', factDetail(row, id, value));
      done.push('fact');
    } else if (dest === 'forward') {
      if (await forwardToOwner(row, value, deps, parts)) done.push('forward');
    }
  }
  return done;
}

/**
 * The forwarded copy's parts. A part that cannot be read back (a stored body
 * or attachment gone or unreadable) is left out rather than losing the whole
 * forward: the text body always goes, and a code in it must reach the owner.
 */
async function loadParts(value: EmailMessage, deps: DeliverDeps, parts: MessageParts): Promise<{ html?: string; attachments: RelayAttachment[]; omitted: string[] }> {
  let html = parts.html;
  if (html === undefined && value.htmlRef) {
    try {
      html = (await deps.getObject(value.htmlRef)).toString('utf8');
    } catch (err) {
      deps.log({ msg: 'forward: html body unreadable, sending text only', ref: value.htmlRef, error: (err as Error).message });
    }
  }
  const total = value.attachments.reduce((n, a) => n + (a.size || 0), 0);
  if (total > FORWARD_ATTACHMENT_BYTES) return { html, attachments: [], omitted: value.attachments.map((a) => a.name) };
  if (parts.attachments) return { html, attachments: parts.attachments, omitted: [] };
  const attachments: RelayAttachment[] = [];
  const omitted: string[] = [];
  for (const a of value.attachments) {
    try {
      attachments.push({ filename: a.name, contentType: a.type, content: await deps.getObject(a.ref) });
    } catch (err) {
      omitted.push(a.name);
      deps.log({ msg: 'forward: attachment unreadable, left out', ref: a.ref, error: (err as Error).message });
    }
  }
  return { html, attachments, omitted };
}

async function forwardToOwner(row: AddressRecord, value: EmailMessage, deps: DeliverDeps, parts: MessageParts): Promise<boolean> {
  const now = (deps.now ?? (() => new Date()))();
  const owner = row.owner!;
  const ownerEmail = await deps.store.getOwnerEmail(owner);
  if (!ownerEmail) {
    deps.log({ msg: 'forward skipped: owner has no verified email', owner, local: row.local });
    return false;
  }
  if ((await deps.store.bump(`FWD#${owner}#${now.toISOString().slice(0, 13)}`, epochOf(now) + 7200)) > FORWARD_CAPS.perOwnerPerHour) {
    deps.log({ msg: 'forward skipped: hourly cap', owner, local: row.local });
    return false;
  }
  const address = `${row.local}@${deps.domain}`;
  const token = newToken();
  const thread: ThreadRecord = {
    token,
    owner,
    local: row.local,
    counterpart: value.from.address,
    subject: value.subject,
    ...(value.messageId ? { messageId: value.messageId } : {}),
    createdAt: now.toISOString(),
    ttl: epochOf(now) + THREAD_DAYS * 86400,
  };
  await deps.store.putThread(thread);

  const { html, attachments, omitted } = await loadParts(value, deps, parts);
  const fromLabel = value.from.name ? `${value.from.name} <${value.from.address}>` : value.from.address;
  const banner = forwardBanner(fromLabel, address);
  const note = omitted.length ? `\n\n[parc.land] Attachments not forwarded (too large or unreadable): ${omitted.join(', ')}` : '';
  const raw = await composeRaw({
    from: { name: viaName(value.from), address },
    to: ownerEmail,
    replyTo: `${row.local}+${REPLY_TAG}${token}@${deps.domain}`,
    subject: value.subject,
    text: `${banner.text}${value.text}${value.textTruncated ? '\n…' : ''}${note}`,
    ...(html ? { html: banner.html + html } : {}),
    attachments,
    headers: { 'X-Parc-Original-From': value.from.address, 'X-Parc-Address': address },
  });
  await deps.sendRaw(address, [ownerEmail], raw);
  deps.log({ msg: 'forwarded', owner, local: row.local });
  return true;
}

/** Drop our forwarding banner from the quoted text of a reply (it's addressed to the owner, not the sender). */
export const stripBanner = (text: string): string => text.replace(/^[> ]*\[parc\.land\] From .*(?:\r?\n)?/gm, '');

/** The owner's reply on a thread, relayed to the original sender from the parc.land address. */
export async function relayReply(
  thread: ThreadRecord,
  reply: { subject: string; text?: string; html?: string; attachments: RelayAttachment[] },
  deps: DeliverDeps,
): Promise<boolean> {
  const now = (deps.now ?? (() => new Date()))();
  if ((await deps.store.bump(`RPL#${thread.owner}#${now.toISOString().slice(0, 13)}`, epochOf(now) + 7200)) > FORWARD_CAPS.repliesPerOwnerPerHour) {
    deps.log({ msg: 'reply refused: hourly cap', owner: thread.owner });
    return false;
  }
  const address = `${thread.local}@${deps.domain}`;
  const raw = await composeRaw({
    from: { address },
    to: thread.counterpart,
    subject: reply.subject || `Re: ${thread.subject}`,
    ...(reply.text !== undefined ? { text: stripBanner(reply.text) } : {}),
    ...(reply.html ? { html: reply.html } : {}),
    attachments: reply.attachments,
    ...(thread.messageId ? { inReplyTo: thread.messageId, references: [thread.messageId] } : {}),
  });
  await deps.sendRaw(address, [thread.counterpart], raw);
  deps.log({ msg: 'reply relayed', owner: thread.owner, local: thread.local });
  return true;
}

/**
 * Tell the owner a forwarding address is holding a stranger's mail: at most
 * one notice per sender per address per day. The link carries a one-off token
 * (stored only as its hash) that auth's approval page redeems after a passkey
 * sign-in as the owner.
 */
export async function sendHeldNotice(row: AddressRecord, sender: string, heldSubject: string, holdDays: number, deps: DeliverDeps): Promise<boolean> {
  const now = (deps.now ?? (() => new Date()))();
  const owner = row.owner!;
  const ownerEmail = await deps.store.getOwnerEmail(owner);
  if (!ownerEmail) return false;
  if ((await deps.store.bump(`HN#${row.local}#${sender}#${now.toISOString().slice(0, 10)}`, epochOf(now) + 2 * 86400)) > 1) return false;
  const token = newToken(24);
  await deps.store.putApproval(sha256(token), { owner, local: row.local, sender, ttl: epochOf(now) + holdDays * 86400 });
  const mail = renderTemplate(
    'held',
    { link: `${deps.linkOrigin}/auth/mail/approve?t=${token}`, address: `${row.local}@${deps.domain}`, sender, heldSubject, expiresDays: holdDays },
    deps.linkOrigin,
  );
  await deps.sendSystemMail(ownerEmail, mail);
  deps.log({ msg: 'held notice sent', owner, local: row.local });
  return true;
}
