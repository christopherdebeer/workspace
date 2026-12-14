/**
 * Inbound mail (ADR-0101 §3, §3a, §3b). For each SES receipt:
 *   1. resolve recipients (inbound.ts) — spam/virus dropped, unknown/retired refused
 *   2. parse the raw message SES stored at raw/<messageId> (size-capped)
 *   3. a reply on a forwarded thread (`<local>+r-<token>@`) from the owner is
 *      relayed to the original sender; any other mail to a reply address is dropped
 *   4. intake, per address mode:
 *        known sender (aligned From: the owner's verified email or the
 *        allow-list) → delivered, in every mode
 *        owner  → anyone else dropped
 *        screen → an authenticated stranger is HELD: parsed value parked in
 *                 S3; a `mail/held/…` fact (fact or cell addresses) and/or a
 *                 notice mail to the owner (forwarding addresses)
 *        open   → an authenticated stranger is delivered, within caps
 *   5. delivery (deliver.ts): the cell's onMail, or forward and/or fact
 *
 * Refused mail is dropped, never bounced: a bounce to a forged sender is
 * backscatter. Mail is untrusted input: facts are tagged `untrusted`.
 */
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import { senderMatches, fromAligned, strangerAuthenticated, intakeOf, destinationsOf, type IntakeMode } from './address';
import {
  deliverMessage,
  relayReply,
  sendHeldNotice,
  heldKey,
  REPLY_TAG,
  type DeliverDeps,
  type EmailMessage,
  type MessageParts,
} from './deliver';
import { summariseInbound, type SesReceiptEvent, type Disposition } from './inbound';

export const TEXT_CAP = 64 * 1024;
export const MAX_ATTACHMENTS = 20;
export const MAX_MESSAGE_BYTES = 10 * 1024 * 1024;
export const HOLD_DAYS = 30;
/** Caps on mail from strangers (screen and open); known senders aren't counted. */
export const STRANGER_CAPS = { perAddressPerDay: 200, perSenderPerHour: 20 };

export interface ReceiveDeps extends DeliverDeps {
  getRaw: (key: string) => Promise<Buffer>;
  putObject: (key: string, body: Buffer | string, contentType: string) => Promise<void>;
}

export type FinalDisposition =
  | Disposition
  | 'refused_sender'
  | 'unauthenticated_sender'
  | 'held'
  | 'rate_limited'
  | 'too_large'
  | 'replied'
  | 'refused_reply';

/** How the sender got in: the owner, an allow-list rule, or a stranger (open mode / released from screen). */
export type SenderStatus = EmailMessage['sender'];
/** The parsed message: the `email` fact value, and what a cell's onMail receives. */
export type EmailFactValue = EmailMessage;

/** What a held fact shows: enough to decide on the sender, no full body. */
export interface HeldFactValue {
  held: true;
  from: { address: string; name?: string };
  to: string;
  subject: string;
  preview: string;
  receivedAt: string;
  expiresAt: string;
  attachments: number;
  sesMessageId: string;
  approve: string;
}

export interface ReceiveResult {
  recipient: string;
  disposition: FinalDisposition;
  key?: string;
  delivered?: string[];
}

const firstAddress = (a: AddressObject | AddressObject[] | undefined): { address: string; name?: string } | undefined => {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return v?.address ? { address: v.address.toLowerCase(), ...(v.name ? { name: v.name } : {}) } : undefined;
};

const safeName = (n: string): string => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 100) || 'attachment';

export const heldRef = (local: string, id: string): string => `held/${id}/${local}.json`;

export async function receive(event: SesReceiptEvent, deps: ReceiveDeps): Promise<ReceiveResult[]> {
  const now = deps.now ?? (() => new Date());
  const results: ReceiveResult[] = [];
  const summaries = await summariseInbound(event, deps.domain, (l) => deps.store.getAddress(l));

  for (const s of summaries) {
    const deliverable = s.outcomes.filter((o) => o.disposition === 'deliver');
    for (const o of s.outcomes) if (o.disposition !== 'deliver') results.push({ recipient: o.recipient, disposition: o.disposition });
    if (!deliverable.length) continue;

    const raw = await deps.getRaw(`raw/${s.messageId}`);
    if (raw.length > MAX_MESSAGE_BYTES) {
      for (const o of deliverable) results.push({ recipient: o.recipient, disposition: 'too_large' });
      continue;
    }
    const parsed: ParsedMail = await simpleParser(raw);
    const from = firstAddress(parsed.from);
    const aligned = !!from && fromAligned(from.address, s.envelope, s.verdicts);
    const stranger = !!from && strangerAuthenticated(s.verdicts);

    const inMemory: MessageParts = {
      ...(typeof parsed.html === 'string' && parsed.html ? { html: parsed.html } : {}),
      attachments: parsed.attachments.slice(0, MAX_ATTACHMENTS).map((a, i) => ({
        filename: a.filename ?? `attachment-${i + 1}`,
        contentType: a.contentType || 'application/octet-stream',
        content: a.content,
      })),
    };

    let stored: Pick<EmailFactValue, 'htmlRef' | 'attachments'> | undefined;
    const storeParts = async () => {
      if (stored) return stored;
      const attachments: EmailFactValue['attachments'] = [];
      for (const [i, a] of parsed.attachments.slice(0, MAX_ATTACHMENTS).entries()) {
        const name = a.filename ?? `attachment-${i + 1}`;
        const ref = `attachments/${s.messageId}/${i + 1}-${safeName(name)}`;
        await deps.putObject(ref, a.content, a.contentType || 'application/octet-stream');
        attachments.push({ name, type: a.contentType, size: a.size, ref });
      }
      let htmlRef: string | undefined;
      if (typeof parsed.html === 'string' && parsed.html) {
        htmlRef = `bodies/${s.messageId}.html`;
        await deps.putObject(htmlRef, parsed.html, 'text/html; charset=utf-8');
      }
      stored = { attachments, ...(htmlRef ? { htmlRef } : {}) };
      return stored;
    };
    const buildValue = async (recipient: string, tag: string | undefined, sender: SenderStatus): Promise<EmailFactValue> => {
      // mailparser renders HTML-only mail to text; never assume a text part (psst's bug).
      const fullText = parsed.text ?? '';
      return {
        from: from!,
        to: recipient.toLowerCase(),
        ...(tag ? { tag } : {}),
        subject: parsed.subject ?? '(no subject)',
        ...(parsed.date ? { date: parsed.date.toISOString() } : {}),
        receivedAt: now().toISOString(),
        text: fullText.slice(0, TEXT_CAP),
        ...(fullText.length > TEXT_CAP ? { textTruncated: true } : {}),
        ...(await storeParts()),
        ...(parsed.messageId ? { messageId: parsed.messageId } : {}),
        ...(typeof parsed.inReplyTo === 'string' ? { inReplyTo: parsed.inReplyTo } : {}),
        sesMessageId: s.messageId,
        verdicts: s.verdicts,
        sender,
      };
    };

    for (const o of deliverable) {
      const row = await deps.store.getAddress(o.local!);
      if (!row || !from) {
        results.push({ recipient: o.recipient, disposition: 'unauthenticated_sender' });
        continue;
      }
      const mode: IntakeMode = intakeOf(row);

      // A reply on a forwarded thread: only the owner, authenticated, may use it.
      if (o.tag?.startsWith(REPLY_TAG)) {
        const thread = await deps.store.getThread(o.tag.slice(REPLY_TAG.length));
        const ownerEmail = await deps.store.getOwnerEmail(o.owner!);
        const ok = !!thread && thread.local === row.local && thread.owner === row.owner && aligned && !!ownerEmail && senderMatches(from.address, [ownerEmail]);
        if (!ok) {
          results.push({ recipient: o.recipient, disposition: 'refused_reply' });
          continue;
        }
        const sent = await relayReply(
          thread!,
          { subject: parsed.subject ?? '', ...(parsed.text !== undefined ? { text: parsed.text } : {}), ...(inMemory.html ? { html: inMemory.html } : {}), attachments: inMemory.attachments ?? [] },
          deps,
        );
        results.push({ recipient: o.recipient, disposition: sent ? 'replied' : 'rate_limited' });
        continue;
      }

      // Known senders: identity matters, so the From must be aligned.
      if (aligned) {
        const ownerEmail = await deps.store.getOwnerEmail(o.owner!);
        const status: SenderStatus | undefined =
          ownerEmail && senderMatches(from.address, [ownerEmail]) ? 'owner' : senderMatches(from.address, row.allowSenders ?? []) ? 'allowed' : undefined;
        if (status) {
          const value = await buildValue(o.recipient, o.tag, status);
          const delivered = await deliverMessage(row, s.messageId, value, deps, inMemory);
          results.push({ recipient: o.recipient, disposition: 'deliver', delivered });
          continue;
        }
      }

      if (mode === 'owner') {
        results.push({ recipient: o.recipient, disposition: aligned ? 'refused_sender' : 'unauthenticated_sender' });
        continue;
      }
      if (!stranger) {
        results.push({ recipient: o.recipient, disposition: 'unauthenticated_sender' });
        continue;
      }
      // Strangers are capped per address per day and per sender per hour.
      const t = now();
      const day = t.toISOString().slice(0, 10);
      const hour = t.toISOString().slice(0, 13);
      const epoch = Math.floor(t.getTime() / 1000);
      const perAddress = await deps.store.bump(`IN#${row.local}#${day}`, epoch + 2 * 86400);
      const perSender = await deps.store.bump(`INS#${row.local}#${from.address}#${hour}`, epoch + 7200);
      if (perAddress > STRANGER_CAPS.perAddressPerDay || perSender > STRANGER_CAPS.perSenderPerHour) {
        results.push({ recipient: o.recipient, disposition: 'rate_limited' });
        continue;
      }

      const value = await buildValue(o.recipient, o.tag, 'stranger');
      if (mode === 'open') {
        const delivered = await deliverMessage(row, s.messageId, value, deps, inMemory);
        results.push({ recipient: o.recipient, disposition: 'deliver', delivered });
        continue;
      }

      // screen: park the parsed value, show the owner just enough to decide.
      const ref = heldRef(row.local, s.messageId);
      const ttl = epoch + HOLD_DAYS * 86400;
      await deps.putObject(ref, JSON.stringify(value), 'application/json');
      await deps.store.putHeld({ local: row.local, id: s.messageId, sender: from.address, owner: row.owner!, ...(row.cellId ? { cellId: row.cellId } : {}), ref, receivedAt: value.receivedAt, ttl });
      const held: HeldFactValue = {
        held: true,
        from,
        to: value.to,
        subject: value.subject,
        preview: value.text.replace(/\s+/g, ' ').trim().slice(0, 280),
        receivedAt: value.receivedAt,
        expiresAt: new Date(ttl * 1000).toISOString(),
        attachments: value.attachments.length,
        sesMessageId: s.messageId,
        approve: `mail.approve {address: "${row.local}@${deps.domain}", sender: "${from.address}"}`,
      };
      const key = heldKey(row.local, s.messageId);
      // Where the owner hears about it: a held fact for fact and cell
      // addresses, a notice mail for forwarding ones (both when both).
      const dests = destinationsOf(row);
      if (dests.includes('cell') || dests.includes('fact')) {
        await deps.emit('mail.received', {
          owner: row.owner,
          key,
          value: held,
          tags: ['email', 'held', 'untrusted'],
          address: row.local,
          expiresInMs: HOLD_DAYS * 86400 * 1000,
        });
      }
      if (dests.includes('forward')) await sendHeldNotice(row, from.address, value.subject, HOLD_DAYS, deps);
      results.push({ recipient: o.recipient, disposition: 'held', key });
    }
  }
  deps.log({ msg: 'inbound', results: results.map((r) => ({ ...r, recipient: r.recipient.split('@')[0] })) });
  return results;
}
