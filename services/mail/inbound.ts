/**
 * Inbound receipt (ADR-0101 §3). SES stores the raw message at
 * `raw/<messageId>` in the mail bucket, then invokes the mail Lambda with the
 * receipt notification below. Phase 1 resolves the recipient and logs a
 * summary; writing `email` facts into the slice arrives in phase 2. The rule
 * set isn't active until then, so in practice nothing arrives yet.
 */
import { normaliseLocal, type AddressRecord } from './address';

type Verdict = { status?: string };

export interface SesReceiptEvent {
  Records: Array<{
    eventSource: 'aws:ses';
    ses: {
      mail: {
        messageId: string;
        source: string;
        destination: string[];
        commonHeaders?: { from?: string[]; subject?: string; date?: string };
      };
      receipt: {
        recipients: string[];
        spamVerdict?: Verdict;
        virusVerdict?: Verdict;
        spfVerdict?: Verdict;
        dkimVerdict?: Verdict;
        dmarcVerdict?: Verdict;
      };
    };
  }>;
}

export function isSesReceiptEvent(event: unknown): event is SesReceiptEvent {
  const recs = (event as { Records?: Array<{ eventSource?: string }> })?.Records;
  return Array.isArray(recs) && recs.length > 0 && recs[0]?.eventSource === 'aws:ses';
}

export type Disposition = 'deliver' | 'drop_spam' | 'drop_virus' | 'no_such_address' | 'not_deliverable' | 'other_domain';

export interface RecipientOutcome {
  recipient: string;
  local?: string;
  tag?: string;
  disposition: Disposition;
  owner?: string;
  cellId?: string;
}

export interface InboundSummary {
  messageId: string;
  from?: string;
  /** SMTP envelope sender (MAIL FROM), what SPF checked. */
  envelope?: string;
  subject?: string;
  verdicts: Record<string, string | undefined>;
  outcomes: RecipientOutcome[];
}

export async function summariseInbound(
  event: SesReceiptEvent,
  domain: string,
  lookup: (local: string) => Promise<AddressRecord | undefined>,
): Promise<InboundSummary[]> {
  const out: InboundSummary[] = [];
  for (const rec of event.Records) {
    const { mail, receipt } = rec.ses;
    const verdicts = {
      spam: receipt.spamVerdict?.status,
      virus: receipt.virusVerdict?.status,
      spf: receipt.spfVerdict?.status,
      dkim: receipt.dkimVerdict?.status,
      dmarc: receipt.dmarcVerdict?.status,
    };
    const outcomes: RecipientOutcome[] = [];
    for (const recipient of receipt.recipients) {
      const at = recipient.lastIndexOf('@');
      const rDomain = recipient.slice(at + 1).toLowerCase();
      if (at < 0 || rDomain !== domain) {
        outcomes.push({ recipient, disposition: 'other_domain' });
        continue;
      }
      const { base, tag } = normaliseLocal(recipient.slice(0, at));
      if (verdicts.virus === 'FAIL') {
        outcomes.push({ recipient, local: base, tag, disposition: 'drop_virus' });
        continue;
      }
      if (verdicts.spam === 'FAIL') {
        outcomes.push({ recipient, local: base, tag, disposition: 'drop_spam' });
        continue;
      }
      const row = await lookup(base);
      if (!row) outcomes.push({ recipient, local: base, tag, disposition: 'no_such_address' });
      else if (row.state !== 'active' || row.kind === 'system' || row.kind === 'reserved' || !row.owner)
        outcomes.push({ recipient, local: base, tag, disposition: 'not_deliverable' });
      else outcomes.push({ recipient, local: base, tag, disposition: 'deliver', owner: row.owner, cellId: row.cellId });
    }
    out.push({ messageId: mail.messageId, envelope: mail.source, from: mail.commonHeaders?.from?.[0] ?? mail.source, subject: mail.commonHeaders?.subject, verdicts, outcomes });
  }
  return out;
}
