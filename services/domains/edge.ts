/**
 * The two outside systems the domains service touches — CloudFront (distribution
 * tenants, managed certificates) and DNS — behind one small interface, so the
 * service logic is tested without either. The SDK loads lazily.
 */
import { promises as dns } from 'node:dns';
import * as tls from 'node:tls';
import type { DnsAnswers } from './host';

export interface TenantView {
  id: string;
  distributionId?: string;
  etag?: string;
  enabled: boolean;
  /** CloudFront's own status for the tenant (e.g. InProgress, Deployed). */
  status?: string;
  domains: { domain: string; status?: string }[];
  /** The certificate the tenant itself presents (Customizations.Certificate). */
  certificateArn?: string;
}

export interface CertView {
  arn?: string;
  status?: string;
  validation?: { domain?: string; redirectFrom?: string; redirectTo?: string }[];
}

export interface Edge {
  lookup(host: string, endpoint: string): Promise<DnsAnswers>;
  createTenant(input: { name: string; host: string; label: string; distributionId: string }): Promise<TenantView>;
  getTenant(id: string): Promise<TenantView | undefined>;
  findTenantByDomain(host: string): Promise<TenantView | undefined>;
  certificate(id: string): Promise<CertView | undefined>;
  /** Point the tenant at a certificate, keeping every other tenant setting. */
  attachCertificate(id: string, arn: string): Promise<void>;
  /** Hand the tenant to another distribution, keeping its domain and certificate. */
  moveTenant(id: string, distributionId: string): Promise<void>;
  /** The DNS names on the certificate the edge actually presents for `host` (SNI). */
  presentedNames(host: string): Promise<string[]>;
  disableTenant(id: string): Promise<void>;
  deleteTenant(id: string): Promise<void>;
}

export class EdgeError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

const quiet = async <T>(p: Promise<T>): Promise<T | []> => p.catch(() => [] as []);

type CfModule = typeof import('@aws-sdk/client-cloudfront');
let cf: { mod: CfModule; client: InstanceType<CfModule['CloudFrontClient']> } | undefined;
function cloudfront() {
  if (!cf) {
    const mod = require('@aws-sdk/client-cloudfront') as CfModule;
    // CloudFront is global; its control plane lives in us-east-1.
    cf = { mod, client: new mod.CloudFrontClient({ region: 'us-east-1' }) };
  }
  return cf;
}

const errName = (e: unknown) => (e as { name?: string }).name ?? '';

export function createAwsEdge(cfg: { connectionGroupId: string }): Edge {
  const view = (t: import('@aws-sdk/client-cloudfront').DistributionTenant | undefined, etag?: string): TenantView | undefined =>
    t?.Id
      ? {
          id: t.Id,
          distributionId: t.DistributionId,
          etag,
          enabled: Boolean(t.Enabled),
          status: t.Status,
          domains: (t.Domains ?? []).map((d) => ({ domain: d.Domain ?? '', status: d.Status })),
          certificateArn: t.Customizations?.Certificate?.Arn,
        }
      : undefined;
  /** Update replaces the tenant's settings, so send them all back but for the change. */
  const update = async (id: string, change: { certificateArn?: string; distributionId?: string }): Promise<void> => {
    const { mod, client } = cloudfront();
    const cur = await client.send(new mod.GetDistributionTenantCommand({ Identifier: id }));
    const t = cur.DistributionTenant;
    if (!t) throw new EdgeError('tenant_missing', 'The tenant no longer exists.');
    await client.send(
      new mod.UpdateDistributionTenantCommand({
        Id: id,
        IfMatch: cur.ETag,
        DistributionId: change.distributionId ?? t.DistributionId,
        Domains: (t.Domains ?? []).map((d) => ({ Domain: d.Domain })),
        Parameters: t.Parameters,
        ConnectionGroupId: t.ConnectionGroupId,
        Enabled: t.Enabled,
        Customizations: change.certificateArn ? { ...(t.Customizations ?? {}), Certificate: { Arn: change.certificateArn } } : t.Customizations,
      }),
    );
  };
  return {
    async lookup(host, endpoint) {
      const [cname, a, endpointA] = await Promise.all([quiet(dns.resolveCname(host)), quiet(dns.resolve4(host)), quiet(dns.resolve4(endpoint))]);
      return { cname, a, endpointA };
    },
    async createTenant({ name, host, label, distributionId }) {
      const { mod, client } = cloudfront();
      try {
        const r = await client.send(
          new mod.CreateDistributionTenantCommand({
            DistributionId: distributionId,
            Name: name,
            Domains: [{ Domain: host }],
            Parameters: [{ Name: 'cell', Value: label }],
            ConnectionGroupId: cfg.connectionGroupId,
            ManagedCertificateRequest: { ValidationTokenHost: 'cloudfront', PrimaryDomainName: host },
            Enabled: true,
          }),
        );
        return view(r.DistributionTenant, r.ETag)!;
      } catch (e) {
        if (errName(e) === 'CNAMEAlreadyExists') throw new EdgeError('host_in_use_elsewhere', `${host} is already attached to another CloudFront distribution.`);
        throw e;
      }
    },
    async getTenant(id) {
      const { mod, client } = cloudfront();
      try {
        const r = await client.send(new mod.GetDistributionTenantCommand({ Identifier: id }));
        return view(r.DistributionTenant, r.ETag);
      } catch (e) {
        if (errName(e) === 'EntityNotFound') return undefined;
        throw e;
      }
    },
    async findTenantByDomain(host) {
      const { mod, client } = cloudfront();
      try {
        const r = await client.send(new mod.GetDistributionTenantByDomainCommand({ Domain: host }));
        return view(r.DistributionTenant, r.ETag);
      } catch (e) {
        if (errName(e) === 'EntityNotFound') return undefined;
        throw e;
      }
    },
    async certificate(id) {
      const { mod, client } = cloudfront();
      try {
        const r = await client.send(new mod.GetManagedCertificateDetailsCommand({ Identifier: id }));
        const d = r.ManagedCertificateDetails;
        return d
          ? {
              arn: d.CertificateArn,
              status: d.CertificateStatus,
              validation: (d.ValidationTokenDetails ?? []).map((v) => ({ domain: v.Domain, redirectFrom: v.RedirectFrom, redirectTo: v.RedirectTo })),
            }
          : undefined;
      } catch (e) {
        if (errName(e) === 'EntityNotFound') return undefined;
        throw e;
      }
    },
    attachCertificate: (id, arn) => update(id, { certificateArn: arn }),
    moveTenant: (id, distributionId) => update(id, { distributionId }),
    presentedNames(host) {
      return new Promise((resolve) => {
        const sock = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 8000 }, () => {
          const alt = sock.getPeerCertificate()?.subjectaltname ?? '';
          sock.end();
          resolve(alt.split(',').map((x) => x.trim().replace(/^DNS:/, '')).filter(Boolean));
        });
        sock.on('error', () => resolve([]));
        sock.on('timeout', () => (sock.destroy(), resolve([])));
      });
    },
    async disableTenant(id) {
      const { mod, client } = cloudfront();
      const cur = await client.send(new mod.GetDistributionTenantCommand({ Identifier: id }));
      if (!cur.DistributionTenant?.Enabled) return;
      await client.send(new mod.UpdateDistributionTenantCommand({ Id: id, IfMatch: cur.ETag, Enabled: false }));
    },
    async deleteTenant(id) {
      const { mod, client } = cloudfront();
      const cur = await client.send(new mod.GetDistributionTenantCommand({ Identifier: id }));
      try {
        await client.send(new mod.DeleteDistributionTenantCommand({ Id: id, IfMatch: cur.ETag }));
      } catch (e) {
        if (errName(e) === 'ResourceNotDisabled') throw new EdgeError('not_yet_disabled', 'The tenant is still being disabled; run release again in a few minutes.');
        throw e;
      }
    },
  };
}
