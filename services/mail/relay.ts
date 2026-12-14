/**
 * Composing relayed mail (ADR-0101 §3b): a forwarded copy to the owner, and
 * the owner's reply relayed back to the original sender. Both are rebuilt
 * from parsed parts, never passed through: nothing from the owner's mail
 * client (their real address, Received lines, signatures in headers) reaches
 * the counterpart, and SES only sends as the platform domain anyway.
 */
import MailComposer from 'nodemailer/lib/mail-composer';

export interface RelayAttachment {
  filename: string;
  contentType: string;
  content: Buffer;
}

export interface ComposeInput {
  from: { name?: string; address: string };
  to: string;
  replyTo?: string;
  subject: string;
  text?: string;
  html?: string;
  attachments?: RelayAttachment[];
  inReplyTo?: string;
  references?: string[];
  headers?: Record<string, string>;
}

export function composeRaw(input: ComposeInput): Promise<Buffer> {
  const composer = new MailComposer({
    from: input.from.name ? { name: input.from.name, address: input.from.address } : input.from.address,
    to: input.to,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    subject: input.subject,
    ...(input.text !== undefined ? { text: input.text } : {}),
    ...(input.html ? { html: input.html } : {}),
    attachments: (input.attachments ?? []).map((a) => ({ filename: a.filename, contentType: a.contentType, content: a.content })),
    ...(input.inReplyTo ? { inReplyTo: input.inReplyTo } : {}),
    ...(input.references?.length ? { references: input.references } : {}),
    headers: input.headers ?? {},
  });
  return new Promise((resolve, reject) => composer.compile().build((err, msg) => (err ? reject(err) : resolve(msg))));
}

/** The display name on a forwarded copy: who really sent it, and that it came via parc.land. */
export function viaName(from: { name?: string; address: string }): string {
  const who = from.name && from.name.toLowerCase() !== from.address ? `${from.name} (${from.address})` : from.address;
  return `${who.replace(/["\r\n]/g, '').slice(0, 120)} via parc.land`;
}

/** A one-line banner at the top of a forwarded copy. */
export function forwardBanner(from: string, address: string): { text: string; html: string } {
  const text = `[parc.land] From ${from} to ${address}. Replying goes back through parc.land; your address stays private.\n\n`;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
  const html = `<div style="font:12px -apple-system,Segoe UI,sans-serif;color:#555;border-bottom:1px solid #ddd;padding:6px 0;margin:0 0 12px">parc.land · from ${esc(from)} to ${esc(address)} · replying goes back through parc.land; your address stays private</div>`;
  return { text, html };
}
