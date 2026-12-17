/**
 * Mail triage for @c15r/docket — pure, so it is testable and runs anywhere.
 *
 * Docket mints parc.land addresses (ADR-0101) and gives them to the outside
 * world as the contact/login email of platform accounts (ad accounts,
 * storefront, payments) and as the order/notification address with suppliers.
 * Every message arrives at the cell's onMail. This module decides what kind
 * of message it is and what of it Docket may keep.
 *
 * The rule that shapes everything here: mail is untrusted input, and an
 * account's email inbox is that account's master key. So
 *   - security mail (sign-in codes, password resets, email verification,
 *     new-login alerts) is never stored beyond its subject line with digits
 *     masked; it is forwarded to the owner's own inbox, where a human uses it;
 *   - everything else keeps an excerpt with links reduced to their host,
 *     email addresses and phone numbers masked, capped in length;
 *   - nothing here acts: classification proposes, a human disposes.
 */

export type Purpose = 'supplier' | 'platform';
export type Severity = 'critical' | 'high' | 'normal' | 'info';

export type Category =
  // either channel
  | 'security' | 'other'
  // platform accounts
  | 'account-restricted' | 'ad-rejected' | 'billing-failed' | 'billing-receipt' | 'spend-limit' | 'delivery-issue' | 'policy-notice'
  // suppliers
  | 'order-confirmed' | 'shipped' | 'delayed' | 'stock' | 'price-change' | 'invoice';

export interface MailIn {
  from: { address: string; name?: string };
  to?: string;
  subject: string;
  text: string;
  receivedAt?: string;
  sesMessageId?: string;
  messageId?: string;
  /** content: base64 bytes, present only for image attachments the mail service passes inline. */
  attachments?: Array<{ name: string; type: string; size: number; ref?: string; content?: string }>;
  verdicts?: Record<string, string | undefined>;
  sender?: 'owner' | 'allowed' | 'stranger';
}

export interface Entities {
  orderIds?: string[];
  tracking?: string[];
  carrier?: string;
  leadTimeDays?: number;
  amounts?: string[];
}

export interface Triage {
  category: Category;
  severity: Severity;
  security: boolean;
  /** Which platform sent it, from the sender's domain. */
  platform?: string;
  senderDomain: string;
  /** Safe to store: digits masked for security mail. */
  subject: string;
  /** Safe to store; absent for security mail. */
  excerpt?: string;
  entities: Entities;
  /** A suggestion for the human, never executed. */
  proposedAction?: string;
  /** Ask the mail service to forward the original to the owner. */
  forward: boolean;
}

export const PLATFORM_DOMAINS: Record<string, string> = {
  'facebookmail.com': 'meta', 'meta.com': 'meta', 'fb.com': 'meta', 'facebook.com': 'meta', 'instagram.com': 'instagram',
  'tiktok.com': 'tiktok', 'tiktokglobalshop.com': 'tiktok', 'bytedance.com': 'tiktok',
  'google.com': 'google', 'accounts.google.com': 'google',
  'shopify.com': 'shopify', 'stripe.com': 'stripe', 'paypal.com': 'paypal', 'paypal.co.uk': 'paypal',
  'amazon.com': 'amazon', 'amazon.co.uk': 'amazon', 'etsy.com': 'etsy', 'ebay.com': 'ebay',
};

export const domainOf = (addr: string): string => (addr.split('@')[1] ?? '').toLowerCase().trim();

/** The platform for a sender domain, matching subdomains (mail.shopify.com → shopify). */
export function platformOf(domain: string): string | undefined {
  const parts = domain.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const hit = PLATFORM_DOMAINS[parts.slice(i).join('.')];
    if (hit) return hit;
  }
  return undefined;
}

/** True when a sender domain is, or is a subdomain of, one of `domains` ('@x.com' or 'x.com'). */
export function domainMatches(domain: string, domains: string[]): boolean {
  return domains.some((d) => {
    const want = d.replace(/^@/, '').toLowerCase();
    return domain === want || domain.endsWith(`.${want}`);
  });
}

const SECURITY = new RegExp([
  'verification code', 'security code', 'confirmation code', 'login code', 'sign[- ]?in code', 'one[- ]time (pass)?code', '\\botp\\b', 'passcode',
  'reset (your )?password', 'password reset', 'change (your )?password', 'recover (your )?account', 'account recovery',
  'confirm (your )?email', 'verify (your )?(email|account|identity)', 'confirm (your )?(account|identity)',
  'new (sign[- ]?in|login|device)', '(sign[- ]?in|login) (attempt|alert)', 'unusual (sign[- ]?in|login|activity)',
  'two[- ]factor', '\\b2fa\\b', 'magic link', 'is your .{0,20}code', 'code (is|:)\\s*\\d{4,8}',
  'code you requested', '(enter|use) (this|the) code', 'your code', '\\bverification\\b', 'access your .{0,40}account',
].join('|'), 'i');

type Rule = { category: Category; severity: Severity; test: RegExp; action?: string };

const PLATFORM_RULES: Rule[] = [
  { category: 'account-restricted', severity: 'critical', test: /\b(account|ad account|page|business|shop|store)\b.{0,40}\b(restricted|disabled|suspended|deactivated|closed|on hold|frozen|limited)\b|\b(restricted|disabled|suspended)\b.{0,30}\b(account|advertising)\b/i,
    action: 'Pause all experiments on this platform and review the notice in the platform UI; do not appeal from mail links.' },
  { category: 'billing-failed', severity: 'high', test: /\b(payment|charge|card)\b.{0,30}\b(failed|declined|unsuccessful|couldn'?t be processed|was not processed)\b|\b(failed|declined) (payment|charge)\b|\boutstanding balance\b/i,
    action: 'Delivery will stop: check the payment method in the platform UI.' },
  { category: 'ad-rejected', severity: 'high', test: /\b(ad|ads|creative|listing|product)\b.{0,40}\b(rejected|disapproved|not approved|doesn'?t (comply|follow)|removed|taken down)\b/i,
    action: 'Note which experiment variant is affected; revise the creative or log the experiment as blocked.' },
  { category: 'spend-limit', severity: 'normal', test: /\b(spending limit|account spending|budget)\b.{0,30}\b(reached|hit|exceeded|nearly)\b|\breached (your|its) (spending )?limit\b/i,
    action: 'Spend stopped at the cap: compare against the experiment budgetCap before raising anything.' },
  { category: 'delivery-issue', severity: 'normal', test: /\b(learning limited|not delivering|limited delivery|delivery (issue|error)|low delivery)\b/i },
  { category: 'billing-receipt', severity: 'info', test: /\b(receipt|invoice|payment (received|confirmation)|you were charged|billing summary|statement)\b/i },
  { category: 'policy-notice', severity: 'normal', test: /\b(policy|policies|terms)\b.{0,30}\b(update|change|violation|warning)\b/i },
];

const SUPPLIER_RULES: Rule[] = [
  { category: 'delayed', severity: 'high', test: /\b(delay(ed)?|back[- ]?order(ed)?|postponed|late shipment|revised (eta|delivery)|lead time)\b/i,
    action: 'Lead time moved: check open orders and experiment promises (shipping copy) for this supplier.' },
  { category: 'stock', severity: 'high', test: /\b(out of stock|sold out|discontinued|no longer available|restock(ed)?|low stock|stock update)\b/i,
    action: 'Check which products rely on this SKU; pause or swap before taking more orders.' },
  { category: 'price-change', severity: 'normal', test: /\b(price (increase|change|update|adjustment)|new (price|pricing)|surcharge)\b/i,
    action: 'Re-run unit economics for the affected products (update_product).' },
  { category: 'shipped', severity: 'info', test: /\b(shipped|dispatched|has been sent|on its way|tracking (number|no\.?|code)|out for delivery|in transit)\b/i },
  { category: 'invoice', severity: 'info', test: /\b(invoice|proforma|payment (due|request)|bill)\b/i },
  { category: 'order-confirmed', severity: 'info', test: /\b(order (received|confirmed|confirmation|placed|accepted)|thank you for your order|po (received|confirmed))\b/i },
];

const CARRIERS = /\b(ups|usps|fedex|dhl|royal mail|parcelforce|dpd|evri|hermes|yodel|gls|canada post|australia post|yunexpress|4px|cainiao|china post|ems)\b/i;

export function extractEntities(text: string): Entities {
  const e: Entities = {};
  const uniq = (xs: string[]) => [...new Set(xs)].slice(0, 10);
  const orders = [...text.matchAll(/\b(?:order|po|purchase order)\s*(?:no\.?|number|#|:)?\s*#?\s*([A-Z0-9][A-Z0-9-]{3,24})\b/gi)].map((m) => m[1])
    .filter((x) => /\d/.test(x));
  const hashes = [...text.matchAll(/#(\d{4,12})\b/g)].map((m) => m[1]);
  if (orders.length + hashes.length) e.orderIds = uniq([...orders, ...hashes]);
  const tracking = [
    ...[...text.matchAll(/\b(1Z[0-9A-Z]{16})\b/g)].map((m) => m[1]), // UPS
    ...[...text.matchAll(/\b([A-Z]{2}\d{9}[A-Z]{2})\b/g)].map((m) => m[1]), // UPU S10 (postal)
    ...[...text.matchAll(/\btracking\s*(?:number|no\.?|code|#|id)?\s*[:#]?\s*([A-Z0-9]{10,30})\b/gi)].map((m) => m[1]),
  ].filter((x) => /\d/.test(x));
  if (tracking.length) e.tracking = uniq(tracking);
  const carrier = text.match(CARRIERS);
  if (carrier) e.carrier = carrier[1].toLowerCase();
  const lead = text.match(/\b(\d{1,3})\s*(?:-\s*\d{1,3}\s*)?(?:business |working )?days?\b/i);
  if (lead) e.leadTimeDays = Number(lead[1]);
  const amounts = [...text.matchAll(/(?:[$£€]\s?\d[\d,]*(?:\.\d{2})?|\b\d[\d,]*(?:\.\d{2})?\s?(?:USD|GBP|EUR)\b)/g)].map((m) => m[0].trim());
  if (amounts.length) e.amounts = uniq(amounts);
  return e;
}

/** Make text safe to keep: links to their host, emails/phones masked, whitespace folded, capped. */
export function redact(text: string, max = 600): string {
  let s = text
    .replace(/https?:\/\/([^\s/?#>)"']+)[^\s>)"']*/gi, (_m, host: string) => `[link: ${host.toLowerCase()}]`)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(?<![A-Z0-9])\+?\d[\d\s().-]{8,}\d(?![A-Z0-9])/gi, (m) => (m.replace(/\D/g, '').length >= 10 ? '[phone]' : m))
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > max) s = `${s.slice(0, max - 1)}…`;
  return s;
}

/** Subject lines of security mail can carry the code itself ("123456 is your code"). */
export const maskDigits = (s: string): string => s.replace(/\d{4,}/g, (m) => '•'.repeat(m.length));

export function triage(msg: MailIn, purpose: Purpose): Triage {
  const senderDomain = domainOf(msg.from.address);
  const platform = platformOf(senderDomain);
  const hay = `${msg.subject}\n${msg.text}`;

  if (SECURITY.test(hay)) {
    return {
      category: 'security', severity: 'high', security: true, platform, senderDomain,
      subject: maskDigits(redact(msg.subject, 160)), entities: {}, forward: true,
      proposedAction: 'Forwarded to your own inbox; Docket kept only this line. If you did not trigger it, secure the account.',
    };
  }

  const rules = purpose === 'platform' ? PLATFORM_RULES : SUPPLIER_RULES;
  // Subject first: it is the sender's own summary; the body is noisier.
  const rule = rules.find((r) => r.test.test(msg.subject)) ?? rules.find((r) => r.test.test(msg.text));
  const category: Category = rule?.category ?? 'other';
  // A stranger on a supplier channel never outranks normal: it may be anyone.
  let severity: Severity = rule?.severity ?? 'info';
  if (msg.sender === 'stranger' && (severity === 'critical' || severity === 'high')) severity = 'normal';
  return {
    category, severity, security: false, platform, senderDomain,
    subject: redact(msg.subject, 200),
    // Belt and braces: a code the classifier missed is masked here too.
    excerpt: redact(msg.text).replace(/\b\d{4,8}\b/g, (m) => '•'.repeat(m.length)),
    entities: extractEntities(hay),
    proposedAction: rule?.action,
    // Critical platform mail also goes to a human inbox: Docket's view of it
    // is a summary, and an account in trouble should not wait on a dashboard.
    forward: severity === 'critical',
  };
}
