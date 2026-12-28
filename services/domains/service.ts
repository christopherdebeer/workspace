/**
 * Domains service — storefront hosts for cells (ADR-0096 amendment A1).
 *
 * Routeless backend like mail: no CloudFront behaviour of its own, Function URL
 * IAM-locked, every command hidden from HTTP. The gateway forwards the caller's
 * identity for the tools.
 *
 * A storefront host is a domain the owner controls (docdeplume.com), attached
 * as a CloudFront DISTRIBUTION TENANT of the shared storefront distribution
 * (platform/infra/storefront.ts). The tenant's `cell` parameter is the cell-host
 * label `<owner>-<name>`, so its origin is that cell's own `*.on.parc.land` host:
 * the storefront is a thin, path-limited window onto a cell origin that already
 * exists, with its own CloudFront-managed certificate. Only the storefront paths
 * (/w/*, /_public/*) are served; everything else answers 404 at the cell.
 *
 * Flow, all self-service and no deploy:
 *   claim {host, cell}   reserve the host for your cell; returns the DNS record to add
 *   verify {host}        once DNS points at the routing endpoint: create the tenant
 *                        and its managed certificate; afterwards, report progress
 *   domains {}           your storefront hosts and their state
 *   release {host}       detach (disable, then delete the tenant) and free the name
 *
 * The few names in CELL_HOSTS (amendment A2) are the exception: they serve the
 * whole cell, from a second distribution. `verify` moves a tenant between the two.
 *
 * Proof of control is the DNS record itself: the tenant is only created once the
 * host resolves to the routing endpoint, and the managed certificate is only
 * issued if CloudFront can answer its HTTP challenge on that host.
 */
import {
  defineService,
  UnknownCommandError,
  getOptional,
  requireUser,
  type ServiceContext,
} from '../../platform/runtime';
import { cellAtHost } from '../../platform/runtime/cell-hosts';
import {
  normaliseHost,
  isReserved,
  tenantName,
  cellLabel,
  parseCellRef,
  pointsAt,
  dnsInstructions,
  covers,
  type DomainRecord,
} from './host';
import { createDynamoDomainStore, createMemoryDomainStore, type DomainStore } from './store';
import { createAwsEdge, EdgeError, type Edge } from './edge';

/** The paths a storefront host serves; mirrored by the distribution's behaviours. */
export const STOREFRONT_PATHS = ['/w/*', '/_public/*'];
const MAX_PER_OWNER = 5;

let store: DomainStore = getOptional('TABLE_NAME') ? createDynamoDomainStore(getOptional('TABLE_NAME')!) : createMemoryDomainStore();
let edge: Edge | undefined;
export function __setDomainStore(s: DomainStore): void {
  store = s;
}
export function __setEdge(e: Edge | undefined): void {
  edge = e;
}

const endpoint = (): string => getOptional('STOREFRONT_ROUTING_ENDPOINT') ?? '';
const cellDomain = (): string => getOptional('CELL_DOMAIN') ?? 'on.parc.land';
const admins = (): string[] => (getOptional('DOMAINS_ADMIN_USERNAMES') ?? '').split(/[\s,]+/).filter(Boolean);
function getEdge(): Edge {
  if (edge) return edge;
  const connectionGroupId = getOptional('STOREFRONT_CONNECTION_GROUP_ID');
  if (!connectionGroupId || !endpoint()) throw new Error('storefronts_not_configured');
  edge = createAwsEdge({ connectionGroupId });
  return edge;
}

/** A name in CELL_HOSTS serves its whole cell (amendment A2); any other, the storefront paths. */
const isWhole = (host: string): boolean => cellAtHost(host) !== null;
function distributionFor(host: string): string {
  const id = getOptional(isWhole(host) ? 'CELL_HOST_DISTRIBUTION_ID' : 'STOREFRONT_DISTRIBUTION_ID');
  if (!id) throw new Error('storefronts_not_configured');
  return id;
}

const now = () => new Date().toISOString();

function view(r: DomainRecord) {
  const done = r.state === 'live';
  return {
    host: r.host,
    cell: r.cell,
    state: r.state,
    ...(r.certificate ? { certificate: r.certificate } : {}),
    ...(r.detail ? { detail: r.detail } : {}),
    ...(done ? { url: `https://${r.host}/` } : { dns: dnsInstructions(r.host, endpoint()) }),
    serves: isWhole(r.host) ? ['/*'] : STOREFRONT_PATHS,
    origin: `https://${r.label}.${cellDomain()}`,
    updatedAt: r.updatedAt,
  };
}

async function ownRecord(input: { host?: unknown }, owner: string): Promise<DomainRecord> {
  const n = normaliseHost(input?.host);
  if ('error' in n) throw new Error(n.error);
  const r = await store.get(n.host);
  if (!r || r.owner !== owner) throw new Error('not_found');
  return r;
}

async function claim(input: { host?: unknown; cell?: unknown }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const n = normaliseHost(input?.host);
  if ('error' in n) throw new Error(n.error);
  if (isReserved(n.host) && !admins().includes(owner)) throw new Error('reserved_host');
  const ref = parseCellRef(input?.cell, owner);
  if ('error' in ref) throw new Error(ref.error);
  const listed = cellAtHost(n.host);
  if (listed && (listed.owner !== ref.owner || listed.name !== ref.name)) throw new Error('host_belongs_to_another_cell');
  const label = cellLabel(ref.owner, ref.name);
  if (!label) throw new Error('cell_name_not_addressable');
  const cell = (await ctx.serviceClient('cells').command('resolveCell', { owner: ref.owner, name: ref.name })) as { cellId?: string; owner?: string } | null;
  if (!cell?.cellId || cell.owner !== owner) throw new Error('cell_not_found');

  const existing = await store.get(n.host);
  if (existing) {
    if (existing.owner !== owner) throw new Error('taken');
    if (existing.cellId !== cell.cellId) throw new Error('already_claimed_for_another_cell: release it first');
    return verify({ host: n.host }, ctx);
  }
  if ((await store.listByOwner(owner)).length >= MAX_PER_OWNER) throw new Error('too_many_domains');
  const t = now();
  const rec: DomainRecord = { host: n.host, owner, cell: `@${ref.owner}/${ref.name}`, cellId: cell.cellId, label, state: 'awaiting_dns', createdAt: t, updatedAt: t };
  if (!(await store.claim(rec))) throw new Error('taken');
  ctx.logger.info('storefront claimed', { host: rec.host, cell: rec.cell });
  return verify({ host: n.host }, ctx);
}

/** Advance a claim as far as it can go right now, and say where it stands. */
async function verify(input: { host?: unknown }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const r = await ownRecord(input, owner);
  const e = getEdge();

  if (r.state === 'awaiting_dns' || r.state === 'failed') {
    const answers = await e.lookup(r.host, endpoint());
    const how = pointsAt(endpoint(), answers);
    if (!how) {
      r.state = 'awaiting_dns';
      r.detail = `DNS for ${r.host} does not point at ${endpoint()} yet (it can take a while to propagate). Add the record below, then run domains.verify again.`;
      r.updatedAt = now();
      await store.put(r);
      return view(r);
    }
    try {
      // Idempotent across retries: a tenant from an earlier half-finished verify is reused.
      const t = (await e.findTenantByDomain(r.host)) ?? (await e.createTenant({ name: tenantName(r.host), host: r.host, label: r.label, distributionId: distributionFor(r.host) }));
      r.tenantId = t.id;
      r.state = 'provisioning';
      r.detail = `DNS verified (${how}). CloudFront is issuing a certificate for ${r.host}; this usually takes minutes, occasionally longer. Run domains.verify to check.`;
    } catch (err) {
      r.state = 'failed';
      r.detail = err instanceof EdgeError ? err.message : `Could not attach ${r.host}: ${(err as Error).message}`;
      ctx.logger.error('storefront attach failed', { host: r.host, error: (err as Error).message });
    }
    r.updatedAt = now();
    await store.put(r);
    return view(r);
  }

  if ((r.state === 'provisioning' || r.state === 'live') && r.tenantId) {
    const [t, cert] = await Promise.all([e.getTenant(r.tenantId), e.certificate(r.tenantId)]);
    if (!t) {
      r.state = 'failed';
      r.detail = 'The CloudFront tenant for this host no longer exists. Run domains.verify to recreate it.';
      r.tenantId = undefined;
    } else if (t.distributionId && t.distributionId !== distributionFor(r.host)) {
      // Attached before the host was listed in CELL_HOSTS (or since it was taken off).
      try {
        await e.moveTenant(r.tenantId, distributionFor(r.host));
        r.state = 'provisioning';
        r.detail = `Switching ${r.host} to serve ${isWhole(r.host) ? 'the whole cell' : 'the storefront paths only'}; the edge picks it up within minutes. Run domains.verify to check.`;
      } catch (err) {
        r.detail = `Could not switch what ${r.host} serves: ${(err as Error).message}. It still works as before; release and claim it again to switch.`;
        ctx.logger.error('storefront move failed', { host: r.host, error: (err as Error).message });
      }
    } else if (t.status === 'InProgress' && isWhole(r.host)) {
      r.state = 'provisioning';
      r.detail = 'CloudFront is still rolling out the last change. Run domains.verify again shortly.';
    } else {
      r.certificate = cert?.status;
      const domainActive = t.domains.some((d) => d.domain === r.host && d.status === 'active');
      if (cert?.status === 'issued' && cert.arn && t.certificateArn !== cert.arn) {
        // Issued is not attached: the tenant keeps presenting the distribution's
        // certificate until it is told to use its own (measured on the first host).
        await e.attachCertificate(r.tenantId, cert.arn);
        r.state = 'provisioning';
        r.detail = 'Certificate issued and now attached to the domain; the edge picks it up within minutes. Run domains.verify to check.';
      } else if (cert?.status === 'issued' && domainActive) {
        // Live means a real handshake on the host presents a certificate for it.
        const names = await e.presentedNames(r.host);
        if (covers(names, r.host)) {
          r.state = 'live';
          r.detail = undefined;
        } else {
          r.state = 'provisioning';
          r.detail = `Certificate issued and attached; the edge still presents ${names.length ? names.join(', ') : 'no certificate'} for ${r.host}. Run domains.verify again shortly.`;
        }
      } else if (cert && ['failed', 'validation-timed-out', 'revoked', 'expired'].includes(cert.status ?? '')) {
        r.state = 'failed';
        r.detail = `Certificate ${cert.status}. Check the DNS record still points at ${endpoint()}, then release and claim again.`;
      } else {
        r.state = 'provisioning';
        r.detail = `Certificate ${cert?.status ?? 'requested'}; domain ${t.domains.find((d) => d.domain === r.host)?.status ?? 'pending'}.`;
      }
    }
    r.updatedAt = now();
    await store.put(r);
  }
  return view(r);
}

async function domains(_input: unknown, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  return { domains: (await store.listByOwner(owner)).map(view), routingEndpoint: endpoint() || undefined };
}

async function release(input: { host?: unknown }, ctx: ServiceContext) {
  const owner = requireUser(ctx.identity);
  const r = await ownRecord(input, owner);
  if (r.tenantId) {
    const e = getEdge();
    const t = await e.getTenant(r.tenantId);
    if (t) {
      if (t.enabled) await e.disableTenant(r.tenantId);
      try {
        await e.deleteTenant(r.tenantId);
      } catch (err) {
        if (err instanceof EdgeError && err.code === 'not_yet_disabled') {
          r.state = 'releasing';
          r.detail = err.message;
          r.updatedAt = now();
          await store.put(r);
          return { released: false, ...view(r) };
        }
        throw err;
      }
    }
  }
  await store.remove(r);
  ctx.logger.info('storefront released', { host: r.host });
  return { released: true, host: r.host, note: `You can now remove the DNS record for ${r.host}.` };
}

function describeTools() {
  const hostProp = { type: 'string', description: 'The storefront hostname, e.g. shop.example.com' };
  return {
    tools: [
      {
        name: 'claim',
        description:
          "Attach a domain you control to one of your public cells as its storefront: buyers reach the cell's /w/* pages and /_public/* forms at https://<host>/… with a CloudFront-managed certificate. Returns the DNS record to add (CNAME, or ALIAS for a bare domain); once it resolves, run domains.verify. Other paths on the host answer 404, so the cell's own app is never served there.",
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: {
          type: 'object',
          properties: { host: hostProp, cell: { type: 'string', description: 'Your cell, as its name or @you/name' } },
          required: ['host', 'cell'],
          additionalProperties: false,
        },
      },
      {
        name: 'verify',
        description: "Check a claimed storefront host and move it forward: when its DNS points at the routing endpoint, attach it and request its certificate; afterwards report the certificate and domain status until it is live.",
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: { type: 'object', properties: { host: hostProp }, required: ['host'], additionalProperties: false },
      },
      {
        name: 'domains',
        description: 'Your storefront hosts, the cell each serves, and their state (awaiting_dns, provisioning, live, failed, releasing).',
        scope: 'read:workspace',
        kind: 'read' as const,
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      },
      {
        name: 'release',
        description: 'Detach a storefront host from its cell and free the name. Disabling takes a few minutes at CloudFront; if it is not finished, run release again.',
        scope: 'write:workspace',
        kind: 'act' as const,
        inputSchema: { type: 'object', properties: { host: hostProp }, required: ['host'], additionalProperties: false },
      },
    ],
  };
}

export const handler = defineService({
  name: 'domains',
  commands: { claim, verify, domains, release, describeTools: () => describeTools() },
  // Nothing here is for the public HTTP route: peers invoke directly (IAM).
  httpCommandGuard: (command) => {
    throw new UnknownCommandError(command);
  },
});
