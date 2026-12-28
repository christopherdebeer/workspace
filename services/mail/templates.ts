/**
 * System mail templates (ADR-0101 §8): the messages the platform itself sends
 * from `no-reply@` — address verification, account recovery, sign-in links,
 * plain notices. Every template renders both text and HTML; values are
 * HTML-escaped and links must be https on the platform's own origin.
 */

export type SystemTemplate = 'verify' | 'recovery' | 'signin' | 'notice' | 'held';

export interface TemplateVars {
  /** Absolute https link the recipient should follow (verify/recovery/signin). */
  link?: string;
  /** Username the message concerns, when known. */
  user?: string;
  /** Minutes until the link expires. */
  expiresMinutes?: number;
  /** notice only. */
  subject?: string;
  body?: string;
  /** held only: the parc.land address, the held sender and their (untrusted) subject. */
  address?: string;
  sender?: string;
  heldSubject?: string;
  expiresDays?: number;
}

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

export class TemplateError extends Error {}

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** A link must be https and on the platform origin, so a caller can't make no-reply@ deliver phishing. */
export function checkLink(link: string | undefined, allowedOrigin: string): string {
  if (!link) throw new TemplateError('link_required');
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new TemplateError('link_invalid');
  }
  if (url.protocol !== 'https:' || url.origin !== allowedOrigin) throw new TemplateError('link_off_origin');
  return url.toString();
}

export function layout(title: string, paragraphs: string[], action?: { label: string; href: string }): string {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join('');
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.href)}" style="background:#2f5d3a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(action.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;color:#666">Or paste this link into your browser:<br>${escapeHtml(action.href)}</p>`
    : '';
  return (
    `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;color:#1d2a20;max-width:520px;margin:0 auto;padding:24px">` +
    `<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>${ps}${button}` +
    `<p style="margin:32px 0 0;font-size:12px;color:#888">parc.land · this mailbox doesn't accept replies.</p>` +
    `</body></html>`
  );
}

export const footer = '\n\n--\nparc.land · this mailbox doesn\'t accept replies.';
const expiry = (m?: number): string => (m ? ` The link expires in ${m} minutes.` : '');

export function renderTemplate(template: SystemTemplate, vars: TemplateVars, allowedOrigin: string): RenderedMail {
  const who = vars.user ? `, ${vars.user}` : '';
  switch (template) {
    case 'verify': {
      const link = checkLink(vars.link, allowedOrigin);
      const lines = [`Hi${who}. Confirm this email address for your parc.land account.${expiry(vars.expiresMinutes)}`, "If you didn't ask for this, ignore this message."];
      return {
        subject: 'Confirm your email for parc.land',
        text: `${lines[0]}\n\n${link}\n\n${lines[1]}${footer}`,
        html: layout('Confirm your email', lines, { label: 'Confirm email', href: link }),
      };
    }
    case 'recovery': {
      const link = checkLink(vars.link, allowedOrigin);
      const lines = [
        `Hi${who}. Someone asked to recover your parc.land account. Follow the link to add a new passkey.${expiry(vars.expiresMinutes)}`,
        "If it wasn't you, ignore this message: nothing changes unless the link is used.",
      ];
      return {
        subject: 'Recover your parc.land account',
        text: `${lines[0]}\n\n${link}\n\n${lines[1]}${footer}`,
        html: layout('Recover your account', lines, { label: 'Recover account', href: link }),
      };
    }
    case 'signin': {
      const link = checkLink(vars.link, allowedOrigin);
      const lines = [`Hi${who}. Here's your sign-in link for parc.land.${expiry(vars.expiresMinutes)}`, "If you didn't ask for this, ignore this message."];
      return {
        subject: 'Your parc.land sign-in link',
        text: `${lines[0]}\n\n${link}\n\n${lines[1]}${footer}`,
        html: layout('Sign in to parc.land', lines, { label: 'Sign in', href: link }),
      };
    }
    case 'notice': {
      if (!vars.subject || !vars.body) throw new TemplateError('subject_and_body_required');
      if (vars.subject.length > 200 || vars.body.length > 10_000) throw new TemplateError('too_long');
      const paragraphs = vars.body.split(/\n{2,}/);
      return { subject: vars.subject, text: `${vars.body}${footer}`, html: layout(vars.subject, paragraphs) };
    }
    case 'held': {
      // The sender and subject are a stranger's words: escaped by layout, kept
      // out of our Subject line, and clipped.
      const link = checkLink(vars.link, allowedOrigin);
      if (!vars.address || !vars.sender) throw new TemplateError('address_and_sender_required');
      const subj = (vars.heldSubject ?? '').replace(/\s+/g, ' ').slice(0, 120);
      const lines = [
        `${vars.sender} sent mail to ${vars.address}. You haven't approved this sender, so it's being held${vars.expiresDays ? ` for ${vars.expiresDays} days` : ''}.`,
        ...(subj ? [`Subject: ${subj}`] : []),
        'Approve the sender to release this message and let their future mail through. Ignore this to let it expire.',
      ];
      return {
        subject: `Held mail for ${vars.address}`,
        text: `${lines.join('\n\n')}\n\n${link}${footer}`,
        html: layout('Mail held for your approval', lines, { label: 'Review and approve', href: link }),
      };
    }
    default:
      throw new TemplateError('unknown_template');
  }
}
