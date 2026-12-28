/**
 * Notices from cells (ADR-0101 §4a): a named cell may tell one of its own users
 * that something is waiting for them.
 *
 * A cell supplies a username and one line of text. It never learns the address,
 * and it chooses neither the sender nor the link: those come from this service
 * and from the platform stack. A cell that is not listed there sends nothing.
 */
import type { MailStore } from './store';
import { layout, footer, type RenderedMail } from './templates';

export interface NoticeCell {
  /** Shown as who the notice is from. */
  name: string;
  /** Where "Open" goes. Set by the platform, never by the event. */
  url: string;
}

/** Counted apart from system mail, so notices can't use up account recovery's allowance. */
export const NOTICE_LIMITS = { perRecipientPerDay: 10, perCellPerDay: 200 };

/** `MAIL_NOTICE_CELLS`: {"<cellId>": {name, url}}. Anything malformed means no cells. */
export function noticeCells(raw: string | undefined): Record<string, NoticeCell> {
  try {
    return JSON.parse(raw ?? '{}') as Record<string, NoticeCell>;
  } catch {
    return {};
  }
}

/**
 * One plain line. It can hold another person's words (a name, a book title), so
 * nothing in it may break out of a header or be turned into a link by a mail app.
 */
export function plainLine(raw: unknown): string {
  return (typeof raw === 'string' ? raw : '')
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(/:\/\//g, ' ')
    .replace(/([\p{L}\p{N}])[.。．]+(?=[\p{L}\p{N}])/gu, '$1. ')
    .trim()
    .slice(0, 180);
}

export function renderNotice(cell: NoticeCell, line: string): RenderedMail {
  const why = `You're getting this because you use ${cell.name} on parc.land. You can turn these emails off there.`;
  return {
    subject: `${cell.name}: ${line}`,
    text: `${line}\n\n${cell.url}\n\n${why}${footer}`,
    html: layout(line, [why], { label: `Open ${cell.name}`, href: cell.url }),
  };
}

export type NoticeOutcome = 'sent' | 'cell_not_allowed' | 'invalid' | 'duplicate' | 'no_verified_email' | 'rate_limited';

export async function sendNotice(
  detail: Record<string, unknown>,
  source: string,
  deps: { store: MailStore; cells: Record<string, NoticeCell>; now: number; send(to: string, mail: RenderedMail): Promise<unknown> },
): Promise<NoticeOutcome> {
  const cellId = source.startsWith('cell-') ? source.slice('cell-'.length) : '';
  const cell = Object.prototype.hasOwnProperty.call(deps.cells, cellId) ? deps.cells[cellId] : undefined;
  if (!cell) return 'cell_not_allowed';
  const user = typeof detail.user === 'string' ? detail.user : '';
  const id = typeof detail.id === 'string' ? detail.id.slice(0, 200) : '';
  const line = plainLine(detail.line);
  if (!user || !id || !line) return 'invalid';

  const day = Math.floor(deps.now / 86_400_000);
  const ttl = (day + 2) * 86_400;
  // The bus can deliver an event twice. A missed notice beats a repeated one.
  if ((await deps.store.bump(`notice:${cellId}:id:${id}`, ttl)) > 1) return 'duplicate';
  const to = await deps.store.getOwnerEmail(user);
  if (!to) return 'no_verified_email';
  if ((await deps.store.bump(`notice:${cellId}:to:${user}:${day}`, ttl)) > NOTICE_LIMITS.perRecipientPerDay) return 'rate_limited';
  if ((await deps.store.bump(`notice:${cellId}:*:${day}`, ttl)) > NOTICE_LIMITS.perCellPerDay) return 'rate_limited';
  await deps.send(to, renderNotice(cell, line));
  return 'sent';
}
