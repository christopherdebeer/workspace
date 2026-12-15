/**
 * Mail addresses (ADR-0101 §1). The local part of an address carries NO
 * identity: who owns `quiet-heron-7f3k@parc.land` is answered by one lookup in
 * the mail table, whatever the address looks like. Nothing parses an owner or
 * a cell out of a local part (the lesson of ADR-0096, where nine places split
 * the `<owner>-<name>` host label and a vanity host broke every one).
 *
 * Four kinds share one namespace, kept apart by shape and by seeded rows:
 *   random   — `word-word-xxxx`, minted for cells and inboxes
 *   vanity   — admin-granted readable names (`drive`, `alice`); may never
 *              match the random shape, so the two can't collide
 *   system   — platform senders (`no-reply`)
 *   reserved — RFC 2142 role names and the like; never resolve to anyone
 *
 * Retired addresses are tombstones: never reassigned, so mail meant for a past
 * owner (a recovery link, above all) can't reach a new one.
 */
import { randomInt } from 'crypto';
import { USERNAME_SHAPE, isReservedUsername } from '../../platform/runtime/usernames';

export type AddressKind = 'random' | 'vanity' | 'system' | 'reserved';
export type AddressState = 'active' | 'retired';

/**
 * Who may mail an address (ADR-0101 §3a). Set by the owner, never by a cell.
 *   owner  — the owner's verified email + the allow-list (default for minted addresses)
 *   screen — strangers are held (`mail/held/…`) until the owner approves the sender
 *            (default for vanity addresses)
 *   open   — any authenticated sender, within per-address and per-sender caps
 */
export type IntakeMode = 'owner' | 'screen' | 'open';
export const INTAKE_MODES: readonly IntakeMode[] = ['owner', 'screen', 'open'];
export const defaultIntake = (kind: AddressKind): IntakeMode => (kind === 'vanity' ? 'screen' : 'owner');
export const intakeOf = (r: AddressRecord): IntakeMode => r.intake ?? defaultIntake(r.kind);

/**
 * Where an admitted message goes (ADR-0101 §3b), for addresses not bound to a
 * cell. Combinable. A cell-bound address goes to the cell's `onMail` only, and
 * the cell decides whether anything is kept.
 *   forward — resent to the owner's verified email, From `… via parc.land`,
 *             Reply-To a one-off parc.land reply address (the owner's own
 *             address never reaches the sender)
 *   fact    — an `email` fact at mail/in/<local>/<id>
 */
export type Destination = 'forward' | 'fact';
export const DESTINATIONS: readonly Destination[] = ['forward', 'fact'];
export const defaultDeliver = (kind: AddressKind): Destination[] => (kind === 'vanity' ? ['forward'] : ['fact']);
export const deliverOf = (r: AddressRecord): Destination[] => (r.deliver?.length ? r.deliver : defaultDeliver(r.kind));
/**
 * Every destination of an address. A cell-bound address always goes to its
 * cell, plus whatever it lists (none by default): `fact` keeps a durable copy
 * beside the cell's own handling, `forward` sends it on to the owner.
 */
export const destinationsOf = (r: AddressRecord): Array<Destination | 'cell'> =>
  r.cellId ? ['cell', ...(r.deliver ?? [])] : deliverOf(r);

export interface AddressRecord {
  local: string;
  kind: AddressKind;
  state: AddressState;
  /** The owning user (slice). Absent for system/reserved rows. */
  owner?: string;
  /** The cell the address delivers to; absent ⇒ the owner's inbox. */
  cellId?: string;
  label?: string;
  /** Admin who granted a vanity address. */
  grantedBy?: string;
  createdAt: string;
  retiredAt?: string;
  /**
   * Extra senders this address accepts beyond the owner's verified email:
   * exact addresses (`a@b.com`) or whole domains (`@b.com`). Edited only by the
   * owner (`mail.allow`); kept in the mail table, never in the slice, so
   * nothing written to the slice can widen intake.
   */
  allowSenders?: string[];
  /** Absent ⇒ `defaultIntake(kind)`. */
  intake?: IntakeMode;
  /** Absent or empty ⇒ `defaultDeliver(kind)`. On a cell-bound address: extra destinations beside the cell (default none). */
  deliver?: Destination[];
}

const SENDER_RULE = /^(?:[^\s@<>()",;:]+@|@)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

/** Normalise and validate an allow-list entry: `a@b.com` or `@b.com`. */
export function normaliseSenderRule(rule: string): string | null {
  const r = rule.trim().toLowerCase();
  return SENDER_RULE.test(r) && r.length <= 254 ? r : null;
}

const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1).toLowerCase();

/**
 * Is the header From really the sender's? DMARC PASS says so. Where the
 * sender's domain publishes no DMARC policy (GRAY/none), fall back to SPF
 * alignment: SPF passed for the envelope sender and its domain is the From
 * domain (or a subdomain of it). An explicit DMARC FAIL is never aligned.
 */
export function fromAligned(from: string, envelope: string | undefined, verdicts: Record<string, string | undefined>): boolean {
  if (verdicts.dmarc === 'PASS') return true;
  if (verdicts.dmarc === 'FAIL' || verdicts.spf !== 'PASS' || !envelope) return false;
  const f = domainOf(from);
  const e = domainOf(envelope);
  return e === f || e.endsWith(`.${f}`);
}

/**
 * The bar for a stranger (screen/open): some authentication passed (SPF or
 * DKIM) and DMARC didn't explicitly fail. Identity isn't claimed, only that
 * this isn't trivially forged junk.
 */
export function strangerAuthenticated(verdicts: Record<string, string | undefined>): boolean {
  return verdicts.dmarc !== 'FAIL' && (verdicts.spf === 'PASS' || verdicts.dkim === 'PASS');
}

/** Does `sender` (a bare address) match any rule? */
export function senderMatches(sender: string, rules: string[]): boolean {
  const s = sender.trim().toLowerCase();
  const domain = s.slice(s.lastIndexOf('@'));
  return rules.some((r) => (r.startsWith('@') ? r === domain : r === s));
}

/** Park/nature-themed words for readable IDs: short, unambiguous, inoffensive. */
export const ADJECTIVES = [
  'amber', 'ashen', 'autumn', 'barley', 'birch', 'bracken', 'breezy', 'brisk',
  'calm', 'cedar', 'clover', 'coastal', 'copper', 'crisp', 'dappled', 'dewy',
  'dusky', 'early', 'elder', 'fern', 'foggy', 'gentle', 'golden', 'grassy',
  'hazel', 'hidden', 'hollow', 'honey', 'idle', 'ivy', 'juniper', 'leafy',
  'linden', 'lofty', 'lucky', 'maple', 'meadow', 'misty', 'mossy', 'nimble',
  'oaken', 'pebbly', 'pine', 'quiet', 'rainy', 'rowan', 'rustic', 'sandy',
  'shady', 'silver', 'sleepy', 'snowy', 'sorrel', 'sunny', 'tawny', 'thistle',
  'tidal', 'twilight', 'velvet', 'verdant', 'willow', 'windy', 'wild', 'woody',
] as const;

export const NOUNS = [
  'acorn', 'alder', 'badger', 'beacon', 'beech', 'bench', 'bluebell', 'bridge',
  'brook', 'burrow', 'canopy', 'cove', 'crane', 'creek', 'dell', 'dove',
  'falcon', 'fawn', 'finch', 'fox', 'gate', 'glade', 'grove', 'hare',
  'heath', 'hedge', 'heron', 'hill', 'kestrel', 'lantern', 'lark', 'lawn',
  'marsh', 'mole', 'orchard', 'otter', 'owl', 'path', 'pavilion', 'pond',
  'poplar', 'puffin', 'quail', 'rabbit', 'reed', 'ridge', 'river', 'robin',
  'sparrow', 'spring', 'squirrel', 'stag', 'stone', 'stream', 'swallow', 'swan',
  'thicket', 'thrush', 'trail', 'vale', 'warbler', 'wren', 'yarrow', 'yew',
] as const;

/** Crockford-style base32, lowercase, minus i/l/o/u (no look-alikes). */
export const SUFFIX_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const SUFFIX_LENGTH = 4;

const RANDOM_SHAPE = /^[a-z]+-[a-z]+-[0-9a-hjkmnp-tv-z]{4}$/;

/** Does a local part have the random-ID shape (whether or not it was minted)? */
export function isRandomShape(local: string): boolean {
  return RANDOM_SHAPE.test(local);
}

export type Rng = (maxExclusive: number) => number;
const cryptoRng: Rng = (max) => randomInt(max);

/** Mint a candidate random local part. The caller still claims it atomically. */
export function mintLocalPart(rng: Rng = cryptoRng): string {
  const adj = ADJECTIVES[rng(ADJECTIVES.length)];
  const noun = NOUNS[rng(NOUNS.length)];
  let suffix = '';
  for (let i = 0; i < SUFFIX_LENGTH; i++) suffix += SUFFIX_ALPHABET[rng(SUFFIX_ALPHABET.length)];
  return `${adj}-${noun}-${suffix}`;
}

/** Platform senders. `no-reply` sends auth mail (signup, recovery). */
export const SYSTEM_LOCALS = ['no-reply'] as const;

/** Never resolve to a user or cell: RFC 2142 roles plus names that would mislead. */
export const RESERVED_LOCALS = [
  'abuse', 'accounts', 'admin', 'administrator', 'auth', 'billing', 'bounce',
  'dmarc', 'help', 'hostmaster', 'info', 'mail', 'mailer-daemon', 'noreply',
  'postmaster', 'root', 'security', 'support', 'webmaster', 'www',
] as const;

/** The rows seeded on first use so no grant or mint can take these names. */
export function seedRecords(now: string): AddressRecord[] {
  return [
    ...SYSTEM_LOCALS.map((local) => ({ local, kind: 'system' as const, state: 'active' as const, createdAt: now })),
    ...RESERVED_LOCALS.map((local) => ({ local, kind: 'reserved' as const, state: 'active' as const, createdAt: now })),
  ];
}

const SEEDED = new Set<string>([...SYSTEM_LOCALS, ...RESERVED_LOCALS]);

/** Normalise a local part for lookup: lowercase, strip a `+tag` sub-address. */
export function normaliseLocal(local: string): { base: string; tag?: string } {
  const lower = local.trim().toLowerCase();
  const plus = lower.indexOf('+');
  return plus < 0 ? { base: lower } : { base: lower.slice(0, plus), tag: lower.slice(plus + 1) || undefined };
}

const VANITY_SHAPE = /^[a-z0-9](?:[a-z0-9.-]{0,30}[a-z0-9])?$/;

/**
 * May `local` be granted as a vanity address to `owner`? Pure policy; the
 * caller still claims the row atomically (an existing row — live or tombstone
 * — always wins). Rules:
 *   - plain shape (letters, digits, inner dots/hyphens, ≤32 chars)
 *   - never the random-ID shape (keeps the namespaces disjoint)
 *   - never a system/reserved name
 *   - a username's local part belongs to that user alone. Usernames are
 *     `[a-z0-9]+`, so any such name is held for the user who has (or will
 *     register) it, unless auth reserves it as a username nobody can register.
 *     Names with a dot or hyphen can never be usernames. No lookup into auth.
 */
export function vanityRefusal(local: string, owner: string): string | null {
  const l = local.toLowerCase();
  if (!VANITY_SHAPE.test(l) || l.includes('..')) return 'invalid_shape';
  if (isRandomShape(l)) return 'random_shape';
  if (SEEDED.has(l)) return 'reserved';
  if (l !== owner.toLowerCase() && USERNAME_SHAPE.test(l) && !isReservedUsername(l)) return 'username_owned';
  return null;
}
