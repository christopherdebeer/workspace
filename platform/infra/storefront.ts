import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import type * as acm from 'aws-cdk-lib/aws-certificatemanager';
import { Construct } from 'constructs';

/**
 * Storefront hosts (ADR-0096 amendment A1): a MULTI-TENANT CloudFront
 * distribution whose tenants are customer domains, each a thin, path-limited
 * window onto one cell's existing origin.
 *
 * - Each tenant carries one parameter, `cell` = `<owner>-<name>`, and the origin
 *   is `{{cell}}.<cellDomain>` — the cell's own host on the cell distribution.
 *   That host already rewrites to `/@owner/name`, signs bodies for the Function
 *   URL and serves the right certificate, so this distribution needs no edge
 *   code at all: no Lambda@Edge, no CloudFront Function, no key-value store.
 * - Only `/w/*` (pages) and `/_public/*` (anonymous form posts) reach the cell
 *   as-is. Every other path goes to the same host under a closed prefix the cell
 *   does not serve, so it answers 404: the owner's app, `/_tools` and OAuth are
 *   never reachable on a storefront host.
 * - Tenants and their CloudFront-managed certificates are created at runtime by
 *   the `domains` service; this construct only provides the distribution and a
 *   connection group (the routing endpoint customers point DNS at).
 */
export interface StorefrontProps {
  /** The cell namespace, e.g. "on.parc.land". */
  cellDomain: string;
  /**
   * A certificate for the distribution itself (us-east-1). Tenants present their
   * own managed certificates; this one only satisfies CloudFront, which rejects a
   * tenant-only distribution with no viewer certificate ("configured for SNI and
   * the minimum SSL protocol version is specified as SSLv3" — measured on the
   * first deploy). The cell wildcard is reused: it is never served for a tenant
   * domain, it just sets SNI + TLS 1.2 as the floor.
   */
  certificate: acm.ICertificate;
}

/** Paths that reach the cell unchanged. Order matters only for readability. */
export const STOREFRONT_OPEN_PATHS = ['/w/*', '/_public/*'] as const;
/** Prefix prepended to every other path, so the cell answers 404 for it. */
export const STOREFRONT_CLOSED_PREFIX = '/_storefront-closed';

// AWS managed policies (stable, documented ids).
const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const ALL_VIEWER_EXCEPT_HOST_HEADER = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';

export class StorefrontDistribution extends Construct {
  readonly distribution: cloudfront.CfnDistribution;
  readonly connectionGroup: cloudfront.CfnConnectionGroup;

  constructor(scope: Construct, id: string, props: StorefrontProps) {
    super(scope, id);
    const originDomain = `{{cell}}.${props.cellDomain}`;
    const custom = {
      originProtocolPolicy: 'https-only',
      originSslProtocols: ['TLSv1.2'],
      originReadTimeout: 30,
    };
    const behaviour = (targetOriginId: string) => ({
      targetOriginId,
      viewerProtocolPolicy: 'redirect-to-https',
      allowedMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'POST', 'DELETE'],
      cachedMethods: ['GET', 'HEAD'],
      cachePolicyId: CACHING_DISABLED,
      originRequestPolicyId: ALL_VIEWER_EXCEPT_HOST_HEADER,
      compress: true,
    });

    this.connectionGroup = new cloudfront.CfnConnectionGroup(this, 'ConnectionGroup', {
      name: `${cdk.Stack.of(this).stackName}-storefront`.slice(0, 64),
      ipv6Enabled: true,
      enabled: true,
    });

    this.distribution = new cloudfront.CfnDistribution(this, 'Distribution', {
      distributionConfig: {
        enabled: true,
        comment: 'Storefront hosts: customer domains onto cell storefront paths (tenants)',
        connectionMode: 'tenant-only',
        httpVersion: 'http2and3',
        viewerCertificate: {
          acmCertificateArn: props.certificate.certificateArn,
          sslSupportMethod: 'sni-only',
          minimumProtocolVersion: 'TLSv1.2_2021',
        },
        tenantConfig: {
          parameterDefinitions: [
            { name: 'cell', definition: { stringSchema: { required: true, comment: 'Cell host label <owner>-<name>' } } },
          ],
        },
        origins: [
          { id: 'cell', domainName: originDomain, customOriginConfig: custom },
          { id: 'closed', domainName: originDomain, originPath: STOREFRONT_CLOSED_PREFIX, customOriginConfig: custom },
        ],
        defaultCacheBehavior: behaviour('closed'),
        cacheBehaviors: STOREFRONT_OPEN_PATHS.map((pathPattern) => ({ pathPattern, ...behaviour('cell') })),
        // Never cache a failure (same reasoning as the platform router).
        customErrorResponses: [500, 502, 503, 504].map((errorCode) => ({ errorCode, errorCachingMinTtl: 0 })),
      },
    });

    new cdk.CfnOutput(this, 'StorefrontRoutingEndpoint', {
      value: this.connectionGroup.attrRoutingEndpoint,
      description: 'Storefront hosts point DNS (CNAME / ALIAS) here',
    });
  }
}
