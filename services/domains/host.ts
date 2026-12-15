/**
 * Pure rules for storefront hosts (ADR-0096 amendment A1). No SDK, no I/O.
 */

/** Hostnames the platform itself serves or reserves; never a tenant's. */
export const RESERVED_SUFFIXES = ['parc.land', 'cloudfront.net', 'amazonaws.com', 'on.aws'];

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Lower-cased, trailing-dot-free hostname, or an error code. */
export function normaliseHost(raw: unknown): { host: string } | { error: string } {
  if (typeof raw !== 'string') return { error: 'host_required' };
  const h = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
  if (!h) return { error: 'host_required' };
  if (h.length > 253) return { error: 'host_too_long' };
  if (/^[\d.]+$/.test(h) || h.includes(':')) return { error: 'ip_not_allowed' };
  if (h.startsWith('*.')) return { error: 'wildcard_not_allowed' };
  const labels = h.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return { error: 'invalid_host' };
  if (!/^[a-z]{2,63}$|^xn--[a-z0-9-]+$/.test(labels[labels.length - 1])) return { error: 'invalid_tld' };
  return { host: h };
}

/** True when `host` is (under) a platform-reserved name. */
export const isReserved = (host: string): boolean =>
  RESERVED_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));

/** A bare registrable apex (two labels, e.g. docdeplume.com) needs ALIAS/ANAME, not CNAME. */
export const isApexLike = (host: string): boolean => host.split('.').length === 2;

/**
 * Distribution-tenant name: [a-zA-Z0-9][a-zA-Z0-9-.]{1,126}[a-zA-Z0-9]. Prefixed
 * so tenants are recognisable in the console, and deterministic so a retry finds
 * the same tenant instead of minting a second one.
 */
export const tenantName = (host: string): string => `sf-${host}`.slice(0, 128).replace(/[^a-zA-Z0-9]+$/, '');

/** The cell-host label a storefront forwards to: `<owner>-<name>`. */
export function cellLabel(owner: string, name: string): string | null {
  if (!/^[a-z0-9]+$/.test(owner)) return null;
  if (!/^[a-z0-9][a-z0-9-]{0,61}$/.test(name)) return null;
  const label = `${owner}-${name}`;
  return label.length <= 63 ? label : null;
}

/** Parse "@owner/name" or "name" against the caller. */
export function parseCellRef(ref: unknown, caller: string): { owner: string; name: string } | { error: string } {
  if (typeof ref !== 'string' || !ref.trim()) return { error: 'cell_required' };
  const m = ref.trim().match(/^@([^/]+)\/(.+)$/);
  const owner = m ? m[1] : caller;
  const name = (m ? m[2] : ref.trim()).toLowerCase();
  if (owner !== caller) return { error: 'not_your_cell' };
  return { owner, name };
}

export interface DnsAnswers {
  cname: string[];
  a: string[];
  endpointA: string[];
}

/**
 * Is `host` pointed at the routing endpoint? A CNAME naming it, or (for an apex
 * behind an ALIAS/ANAME record) A records that overlap the endpoint's. The
 * overlap test is a heuristic — CloudFront answers vary by resolver — so a miss
 * is "not yet", never a refusal.
 */
export function pointsAt(endpoint: string, dns: DnsAnswers): 'cname' | 'alias' | null {
  const e = endpoint.toLowerCase().replace(/\.$/, '');
  if (dns.cname.some((c) => c.toLowerCase().replace(/\.$/, '') === e)) return 'cname';
  if (dns.a.length && dns.a.some((ip) => dns.endpointA.includes(ip))) return 'alias';
  return null;
}

export type DomainState = 'awaiting_dns' | 'provisioning' | 'live' | 'failed' | 'releasing';

export interface DomainRecord {
  host: string;
  owner: string;
  cell: string;
  cellId: string;
  /** `<owner>-<name>`: the tenant's `cell` parameter. */
  label: string;
  state: DomainState;
  tenantId?: string;
  certificate?: string;
  detail?: string;
  createdAt: string;
  updatedAt: string;
}

/** What the owner has to do at their DNS provider, in plain words. */
export function dnsInstructions(host: string, endpoint: string) {
  return isApexLike(host)
    ? {
        record: 'ALIAS',
        name: host,
        value: endpoint,
        note: `${host} is a bare domain, which cannot hold a CNAME. Add an ALIAS (or ANAME / CNAME-flattening) record to ${endpoint} if your DNS provider supports it; otherwise use www.${host} as the shop address and redirect the bare domain to it.`,
      }
    : { record: 'CNAME', name: host, value: endpoint, note: `Add a CNAME record for ${host} pointing to ${endpoint}.` };
}

/** Does a certificate name list cover `host` (exact, or a one-label wildcard)? */
export function covers(names: string[], host: string): boolean {
  return names.some((n) => {
    const x = n.toLowerCase();
    if (x === host) return true;
    if (!x.startsWith('*.')) return false;
    const rest = host.slice(host.indexOf('.') + 1);
    return host.includes('.') && x.slice(2) === rest;
  });
}
