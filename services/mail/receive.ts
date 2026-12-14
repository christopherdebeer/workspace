/**
 * Inbound delivery (ADR-0101 §3, phase 2). For each SES receipt:
 *   1. resolve recipients (inbound.ts) — spam/virus dropped, unknown/retired refused
 *   2. parse the raw message SES stored at raw/<messageId>
 *   3. owner-only intake: the header From must pass DMARC and be the owner's
 *      verified account email or on the address's allow-list
 *   4. HTML body and attachments go to S3; the fact carries refs, not bytes
 *   5. emit `mail.received` — the workspace writes the `email` fact in the
 *      owner's slice (source-pinned route; mail never touches the substrate)
 *
 * Mail bodies are untrusted input that agents will read: the fact is tagged
 * `untrusted` and carries the verdicts.
 */
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import { senderMatches } from './address';
import type { MailStore } from './store';
import { summariseInbound, type SesReceiptEvent, type Disposition } from './inbound';

export const TEXT_CAP = 64 * 1024;
export const MAX_ATTACHMENTS = 20;

export interface ReceiveDeps {
  store: MailStore;
  domain: string;
  getRaw: (key: string) => Promise<Buffer>;
  putObject: (key: string, body: Buffer | string, contentType: string) => Promise<void>;
  emit: (detailType: string, detail: Record<string, unknown>) => Promise<void>;
  log: (record: Record<string, unknown>) => void;
}

export type FinalDisposition = Disposition | 'refused_sender' | 'unauthenticated_sender';

export interface EmailFactValue {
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
}

const firstAddress = (a: AddressObject | AddressObject[] | undefined): { address: string; name?: string } | undefined => {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return v?.address ? { address: v.address.toLowerCase(), ...(v.name ? { name: v.name } : {}) } : undefined;
};

const safeName = (n: string): string => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 100) || 'attachment';

export async function receive(event: SesReceiptEvent, deps: ReceiveDeps): Promise<Array<{ recipient: string; disposition: FinalDisposition; key?: string }>> {
  const results: Array<{ recipient: string; disposition: FinalDisposition; key?: string }> = [];
  const summaries = await summariseInbound(event, deps.domain, (l) => deps.store.getAddress(l));

  for (const s of summaries) {
    const deliverable = s.outcomes.filter((o) => o.disposition === 'deliver');
    for (const o of s.outcomes) if (o.disposition !== 'deliver') results.push({ recipient: o.recipient, disposition: o.disposition });
    if (!deliverable.length) continue;

    const parsed: ParsedMail = await simpleParser(await deps.getRaw(`raw/${s.messageId}`));
    const from = firstAddress(parsed.from);
    // DMARC aligns the header From with an authenticated domain; without a
    // PASS the From is just a string anyone can write.
    const authenticated = s.verdicts.dmarc === 'PASS' && !!from;

    let stored: Pick<EmailFactValue, 'htmlRef' | 'attachments'> | undefined;
    for (const o of deliverable) {
      const row = await deps.store.getAddress(o.local!);
      if (!authenticated) {
        results.push({ recipient: o.recipient, disposition: 'unauthenticated_sender' });
        continue;
      }
      const ownerEmail = await deps.store.getOwnerEmail(o.owner!);
      const rules = [...(ownerEmail ? [ownerEmail] : []), ...(row?.allowSenders ?? [])];
      if (!senderMatches(from!.address, rules)) {
        results.push({ recipient: o.recipient, disposition: 'refused_sender' });
        continue;
      }

      // Store bodies/attachments once per message, however many addresses it reached.
      if (!stored) {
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
      }

      // mailparser renders HTML-only mail to text; never assume a text part (psst's bug).
      const fullText = parsed.text ?? '';
      const value: EmailFactValue = {
        from: from!,
        to: o.recipient.toLowerCase(),
        ...(o.tag ? { tag: o.tag } : {}),
        subject: parsed.subject ?? '(no subject)',
        ...(parsed.date ? { date: parsed.date.toISOString() } : {}),
        receivedAt: new Date().toISOString(),
        text: fullText.slice(0, TEXT_CAP),
        ...(fullText.length > TEXT_CAP ? { textTruncated: true } : {}),
        ...stored,
        ...(parsed.messageId ? { messageId: parsed.messageId } : {}),
        ...(typeof parsed.inReplyTo === 'string' ? { inReplyTo: parsed.inReplyTo } : {}),
        sesMessageId: s.messageId,
        verdicts: s.verdicts,
      };
      const key = `mail/in/${o.local}/${s.messageId}`;
      await deps.emit('mail.received', { owner: o.owner, key, value, tags: ['email', 'untrusted'] });
      results.push({ recipient: o.recipient, disposition: 'deliver', key });
    }
  }
  deps.log({ msg: 'inbound', results: results.map((r) => ({ ...r, recipient: r.recipient.split('@')[0] })) });
  return results;
}
