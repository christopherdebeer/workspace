/**
 * Storefront hosts (ADR-0096 amendment A1): host rules, the claim → verify →
 * live → release flow against a fake edge, and the multi-tenant distribution.
 */
process.env.SERVICE_NAME = 'domains';
process.env.CELL_DOMAIN = 'on.parc.land';
process.env.STOREFRONT_ROUTING_ENDPOINT = 'd123.cloudfront.net';
process.env.STOREFRONT_DISTRIBUTION_ID = 'DSTORE';
process.env.CELL_HOST_DISTRIBUTION_ID = 'DWHOLE';
process.env.DOMAINS_ADMIN_USERNAMES = 'c15r';
process.env.SERVICE_REGISTRY = JSON.stringify({ cells: 'cells-fn' });

import { App, Stack } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import { covers, normaliseHost, isReserved, tenantName, cellLabel, parseCellRef, pointsAt, dnsInstructions } from '../services/domains/host';
import { createMemoryDomainStore } from '../services/domains/store';
import { EdgeError, type Edge, type TenantView, type CertView } from '../services/domains/edge';
import { handler, __setDomainStore, __setEdge } from '../services/domains/service';
import { __setLambda } from '../platform/runtime/service-client';
import { CellHostDistribution, StorefrontDistribution, STOREFRONT_CLOSED_PREFIX } from '../platform/infra/storefront';

describe('storefront host rules', () => {
  it('normalises and rejects bad hosts', () => {
    expect(normaliseHost(' https://Shop.Example.COM./path ')).toEqual({ host: 'shop.example.com' });
    expect(normaliseHost('localhost')).toEqual({ error: 'invalid_host' });
    expect(normaliseHost('1.2.3.4')).toEqual({ error: 'ip_not_allowed' });
    expect(normaliseHost('*.example.com')).toEqual({ error: 'wildcard_not_allowed' });
    expect(normaliseHost('-bad.example.com')).toEqual({ error: 'invalid_host' });
    expect(normaliseHost(42)).toEqual({ error: 'host_required' });
  });
  it('reserves platform names', () => {
    expect(isReserved('parc.land')).toBe(true);
    expect(isReserved('docket.parc.land')).toBe(true);
    expect(isReserved('x.cloudfront.net')).toBe(true);
    expect(isReserved('notparc.land')).toBe(false);
  });
  it('derives tenant names and cell labels', () => {
    expect(tenantName('shop.example.com')).toBe('sf-shop.example.com');
    expect(cellLabel('c15r', 'docket')).toBe('c15r-docket');
    expect(cellLabel('c-15r', 'docket')).toBeNull();
    expect(parseCellRef('@c15r/docket', 'c15r')).toEqual({ owner: 'c15r', name: 'docket' });
    expect(parseCellRef('@alice/docket', 'c15r')).toEqual({ error: 'not_your_cell' });
  });
  it('accepts a CNAME to the endpoint or an overlapping ALIAS, nothing else', () => {
    expect(pointsAt('d123.cloudfront.net', { cname: ['D123.cloudfront.net.'], a: [], endpointA: [] })).toBe('cname');
    expect(pointsAt('d123.cloudfront.net', { cname: [], a: ['1.1.1.1', '2.2.2.2'], endpointA: ['2.2.2.2'] })).toBe('alias');
    expect(pointsAt('d123.cloudfront.net', { cname: ['other.net'], a: ['9.9.9.9'], endpointA: ['2.2.2.2'] })).toBeNull();
  });
  it('checks certificate coverage like TLS does', () => {
    expect(covers(['docketshop.parc.land'], 'docketshop.parc.land')).toBe(true);
    expect(covers(['*.parc.land'], 'docketshop.parc.land')).toBe(true);
    expect(covers(['*.on.parc.land'], 'docketshop.parc.land')).toBe(false);
    expect(covers(['*.parc.land'], 'a.b.parc.land')).toBe(false);
  });
  it('tells a bare domain to use ALIAS', () => {
    expect(dnsInstructions('docdeplume.com', 'd123.cloudfront.net').record).toBe('ALIAS');
    expect(dnsInstructions('shop.docdeplume.com', 'd123.cloudfront.net').record).toBe('CNAME');
  });
});

describe('domains service', () => {
  const store = createMemoryDomainStore();
  let pointed = false;
  let tenant: TenantView | undefined;
  let cert: CertView | undefined;
  let presented: string[] = ['*.on.parc.land'];
  const calls: string[] = [];
  const edge: Edge = {
    lookup: async () => (pointed ? { cname: ['d123.cloudfront.net'], a: [], endpointA: [] } : { cname: [], a: [], endpointA: [] }),
    createTenant: async ({ name, host, label, distributionId }) => {
      calls.push(`create ${name} ${host} ${label}`);
      tenant = { id: 'T1', distributionId, enabled: true, domains: [{ domain: host, status: 'inactive' }] };
      return tenant;
    },
    getTenant: async () => tenant,
    findTenantByDomain: async () => tenant,
    certificate: async () => cert,
    attachCertificate: async (_id, arn) => {
      calls.push(`attach ${arn}`);
      if (tenant) tenant.certificateArn = arn;
    },
    moveTenant: async (_id, distributionId) => {
      calls.push(`move ${distributionId}`);
      if (tenant) Object.assign(tenant, { distributionId, status: 'InProgress' });
    },
    presentedNames: async () => presented,
    disableTenant: async () => {
      calls.push('disable');
      if (tenant) tenant.enabled = false;
    },
    deleteTenant: async () => {
      calls.push('delete');
      tenant = undefined;
    },
  };
  const cells: Record<string, { cellId: string; owner: string }> = { 'c15r/docket': { cellId: 'docket-cb48dfe5', owner: 'c15r' }, 'c15r/shelved': { cellId: 'shelved-0cd7e846', owner: 'c15r' } };
  beforeAll(() => {
    __setDomainStore(store);
    __setEdge(edge);
    __setLambda({
      invoke: (p: { FunctionName: string; Payload: string }) => {
        const env = JSON.parse(p.Payload) as { __command: string; payload: { owner: string; name: string } };
        const result = env.__command === 'resolveCell' ? (cells[`${env.payload.owner}/${env.payload.name}`] ?? null) : null;
        return { promise: async () => ({ Payload: JSON.stringify({ ok: true, result }) }) };
      },
    } as unknown as Parameters<typeof __setLambda>[0]);
  });
  afterAll(() => {
    __setLambda(undefined);
    __setEdge(undefined);
  });
  type Res = { ok: boolean; result?: Record<string, unknown>; error?: string };
  const call = (command: string, payload: unknown, user = 'c15r') =>
    handler({ __command: command, payload, user, scopes: ['write:workspace'] }) as Promise<Res>;

  it('refuses other owners\' cells, reserved names and unknown cells', async () => {
    expect((await call('claim', { host: 'shop.example.com', cell: '@alice/docket' })).error).toMatch(/not_your_cell/);
    expect((await call('claim', { host: 'x.parc.land', cell: 'docket' }, 'bob')).error).toMatch(/reserved_host/);
    expect((await call('claim', { host: 'shop.example.com', cell: 'nope' })).error).toMatch(/cell_not_found/);
  });

  it('claims, waits for DNS, attaches, goes live, and releases', async () => {
    const c = await call('claim', { host: 'Shop.Example.com', cell: 'docket' });
    expect(c.ok).toBe(true);
    expect(c.result).toMatchObject({ host: 'shop.example.com', cell: '@c15r/docket', state: 'awaiting_dns', origin: 'https://c15r-docket.on.parc.land' });
    expect(c.result?.dns).toMatchObject({ record: 'CNAME', value: 'd123.cloudfront.net' });
    expect(calls).toHaveLength(0);

    // Someone else cannot take it.
    expect((await call('claim', { host: 'shop.example.com', cell: 'docket' }, 'bob')).error).toMatch(/cell_not_found|taken/);

    pointed = true;
    const v = await call('verify', { host: 'shop.example.com' });
    expect(v.result).toMatchObject({ state: 'provisioning' });
    expect(calls).toEqual(['create sf-shop.example.com shop.example.com c15r-docket']);

    cert = { status: 'pending-validation' };
    expect((await call('verify', { host: 'shop.example.com' })).result).toMatchObject({ state: 'provisioning', certificate: 'pending-validation' });

    // Issued is not attached: verify attaches it, and is not live until the edge presents it.
    cert = { status: 'issued', arn: 'arn:cert/1' };
    tenant!.domains[0].status = 'active';
    tenant!.status = 'Deployed';
    expect((await call('verify', { host: 'shop.example.com' })).result).toMatchObject({ state: 'provisioning' });
    expect(calls).toContain('attach arn:cert/1');
    expect((await call('verify', { host: 'shop.example.com' })).result).toMatchObject({ state: 'provisioning', detail: expect.stringContaining('*.on.parc.land') });
    presented = ['shop.example.com'];
    const live = await call('verify', { host: 'shop.example.com' });
    expect(live.result).toMatchObject({ state: 'live', url: 'https://shop.example.com/' });
    expect(calls.filter((c) => c.startsWith('attach'))).toHaveLength(1);

    expect(((await call('domains', {})).result?.domains as unknown[]).length).toBe(1);
    expect((await call('verify', { host: 'shop.example.com' }, 'bob')).error).toMatch(/not_found/);

    const r = await call('release', { host: 'shop.example.com' });
    expect(r.result).toMatchObject({ released: true });
    expect(calls.slice(-2)).toEqual(['disable', 'delete']);
    expect(store.rows.size).toBe(0);
  });

  it('records an attach failure and retries from it', async () => {
    pointed = true;
    const orig = edge.createTenant;
    edge.createTenant = async () => {
      throw new EdgeError('host_in_use_elsewhere', 'already attached elsewhere');
    };
    tenant = undefined;
    const f = await call('claim', { host: 'shop2.example.com', cell: 'docket' });
    expect(f.result).toMatchObject({ state: 'failed', detail: 'already attached elsewhere' });
    edge.createTenant = orig;
    expect((await call('verify', { host: 'shop2.example.com' })).result).toMatchObject({ state: 'provisioning' });
    await call('release', { host: 'shop2.example.com' });
  });

  it('keeps a half-released host when CloudFront has not finished disabling', async () => {
    pointed = true;
    await call('claim', { host: 'shop3.example.com', cell: 'docket' });
    const origDelete = edge.deleteTenant;
    edge.deleteTenant = async () => {
      throw new EdgeError('not_yet_disabled', 'still disabling');
    };
    const r = await call('release', { host: 'shop3.example.com' });
    expect(r.result).toMatchObject({ released: false, state: 'releasing' });
    edge.deleteTenant = origDelete;
    expect((await call('release', { host: 'shop3.example.com' })).result).toMatchObject({ released: true });
  });

  it('moves a listed host to the whole-cell distribution, keeping its certificate', async () => {
    pointed = true;
    calls.length = 0;
    expect((await call('claim', { host: 'shelved.parc.land', cell: 'docket' })).error).toMatch(/host_belongs_to_another_cell/);
    // As it stands before this shipped: live on the storefront paths.
    tenant = { id: 'T9', distributionId: 'DSTORE', enabled: true, status: 'Deployed', certificateArn: 'arn:cert/9', domains: [{ domain: 'shelved.parc.land', status: 'active' }] };
    cert = { status: 'issued', arn: 'arn:cert/9' };
    presented = ['shelved.parc.land'];
    await call('claim', { host: 'shelved.parc.land', cell: 'shelved' });
    const orig = edge.moveTenant;
    edge.moveTenant = async () => { throw new Error('refused'); };
    expect((await call('verify', { host: 'shelved.parc.land' })).result?.detail).toMatch(/refused.*still works as before/);
    edge.moveTenant = orig;
    expect((await call('verify', { host: 'shelved.parc.land' })).result).toMatchObject({ state: 'provisioning' });
    expect((await call('verify', { host: 'shelved.parc.land' })).result).toMatchObject({ state: 'provisioning', detail: expect.stringContaining('rolling out') });
    tenant!.status = 'Deployed';
    expect((await call('verify', { host: 'shelved.parc.land' })).result).toMatchObject({ state: 'live', serves: ['/*'] });
    expect(calls).toEqual(['move DWHOLE']);
    await call('release', { host: 'shelved.parc.land' });
  });

  it('describes its tools for the gateway', async () => {
    const d = await handler({ __command: 'describeTools', payload: {} });
    expect(((d as Res).result?.tools as Array<{ name: string }>).map((t) => t.name)).toEqual(['claim', 'verify', 'domains', 'release']);
  });
});

describe('storefront distribution', () => {
  const stack = new Stack(new App(), 'S', { env: { account: '111111111111', region: 'us-east-1' } });
  new StorefrontDistribution(stack, 'Storefront', {
    cellDomain: 'on.parc.land',
    certificate: acm.Certificate.fromCertificateArn(stack, 'C', 'arn:aws:acm:us-east-1:111111111111:certificate/x'),
  });
  const t = Template.fromStack(stack);

  it('is a tenant-only distribution parameterised by the cell label', () => {
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        ConnectionMode: 'tenant-only',
        TenantConfig: { ParameterDefinitions: [Match.objectLike({ Name: 'cell', Definition: { StringSchema: Match.objectLike({ Required: true }) } })] },
        Origins: [
          Match.objectLike({ Id: 'cell', DomainName: '{{cell}}.on.parc.land' }),
          Match.objectLike({ Id: 'closed', DomainName: '{{cell}}.on.parc.land', OriginPath: STOREFRONT_CLOSED_PREFIX }),
        ],
      }),
    });
    t.resourceCountIs('AWS::CloudFront::ConnectionGroup', 1);
    // CloudFront rejects a tenant-only distribution without one (SSLv3 default).
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({ ViewerCertificate: { AcmCertificateArn: Match.anyValue(), SslSupportMethod: 'sni-only', MinimumProtocolVersion: 'TLSv1.2_2021' } }),
    });
  });

  it('opens only the storefront paths; everything else goes to the closed origin', () => {
    const [dist] = Object.values(t.findResources('AWS::CloudFront::Distribution')) as Array<{ Properties: { DistributionConfig: Record<string, unknown> } }>;
    const cfg = dist.Properties.DistributionConfig as {
      DefaultCacheBehavior: { TargetOriginId: string };
      CacheBehaviors: Array<{ PathPattern: string; TargetOriginId: string }>;
      ViewerCertificate?: unknown;
    };
    expect(cfg.DefaultCacheBehavior.TargetOriginId).toBe('closed');
    expect(cfg.CacheBehaviors.map((b) => [b.PathPattern, b.TargetOriginId])).toEqual([
      ['/w/*', 'cell'],
      ['/_public/*', 'cell'],
    ]);
    // No edge code on a multi-tenant distribution: nothing to be unsupported.
    expect(JSON.stringify(cfg)).not.toMatch(/LambdaFunctionAssociations|FunctionAssociations/);
  });
});

describe('whole-cell distribution', () => {
  it('sends every path to the cell, on the storefront’s connection group', () => {
    const stack = new Stack(new App(), 'S', { env: { account: '111111111111', region: 'us-east-1' } });
    new CellHostDistribution(stack, 'CellHosts', { cellDomain: 'on.parc.land', certificate: acm.Certificate.fromCertificateArn(stack, 'C', 'arn:aws:acm:us-east-1:111111111111:certificate/x') });
    const t = Template.fromStack(stack);
    t.resourceCountIs('AWS::CloudFront::ConnectionGroup', 0);
    const [dist] = Object.values(t.findResources('AWS::CloudFront::Distribution')) as Array<{ Properties: { DistributionConfig: any } }>;
    const cfg = dist.Properties.DistributionConfig;
    expect(cfg.DefaultCacheBehavior.TargetOriginId).toBe('cell');
    expect(cfg.CacheBehaviors).toBeUndefined();
    expect(cfg.Origins).toEqual([expect.objectContaining({ Id: 'cell', DomainName: '{{cell}}.on.parc.land' })]);
  });
});
