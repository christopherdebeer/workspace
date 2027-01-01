import { Construct } from 'constructs';
import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import type * as acm from 'aws-cdk-lib/aws-certificatemanager';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import { HttpServiceCell } from './http-service-cell';
import { PLATFORM_NODE_RUNTIME } from './runtime';

/**
 * How long CloudFront waits for an origin response.
 *
 * CloudFront's default is **30 seconds**, and nothing set it — so every
 * deliberate Lambda timeout increase behind this edge was invisible from
 * outside it. The workspace cell was raised 15s → 60s → 120s and the gateway to
 * 150s, each time to stop a slow batch surfacing as a 5xx, while the edge went
 * on hanging up at 30. The caller sees `HTTP 504`, which reads like the origin
 * died rather than like CloudFront stopped waiting for it.
 *
 * What that cost, measured 2026-07-29: `@c15r/lit`'s markdown ingestion calls
 * back through this edge for `workspace.ingest`, and on a slice this size each
 * put recomputes salience. Both reactions were failing continuously —
 * `_reaction-errors/lit-decompose-chunk` at revision 507,
 * `_reaction-errors/lit-decompose-markdown` at 267, both `gateway HTTP 504`,
 * both still firing. Every document too large for one ingest chunk had been
 * stalling at `done: 0` with its continuation baton left live. ADR-0083's
 * chunking could not help: a chunk is still one synchronous call through a 30s
 * edge.
 *
 * 60s is the ceiling CloudFront allows without a service-quota increase, so it
 * is the most the edge can be told to wait; it still sits under the gateway's
 * 150s and the workspace's 120s, which is the correct ordering (the edge should
 * give up last, not first). Raising it is not the whole answer — a batch that
 * needs more than a minute is too big, which is why `INGEST_CHUNK` came down
 * alongside this — but a 30s edge in front of a 150s service is simply a
 * misconfiguration.
 */
const ORIGIN_READ_TIMEOUT = cdk.Duration.seconds(60);

/**
 * Lambda@Edge (origin-request) source. CloudFront OAC signs origin requests with
 * SigV4, but for an IAM-protected Function URL it does NOT hash the request body
 * for POST/PUT/PATCH — it expects an `x-amz-content-sha256` header, and Lambda
 * rejects unsigned payloads. So every POST 403s. This runs just before OAC
 * signing, hashes the (unmodified) body, and sets that header so the signature
 * covers the payload. GET/HEAD/etc. pass through (OAC already signs empty
 * bodies). Note: origin-request includeBody caps the body at 1 MB.
 *
 * Async, not callback-style: Node 24 dropped callback handlers, and one here would
 * fail every request to the platform. `tests/edge-functions.test.ts` runs both sources.
 */
export const ORIGIN_SIGNER_SRC = `'use strict';
const crypto = require('crypto');
exports.handler = async (event) => {
  const request = event.Records[0].cf.request;
  // OAC SigV4-signs the origin request and OVERWRITES the viewer's Authorization
  // header with its signature — clobbering bearer tokens (MCP/OAuth resources).
  // Preserve the viewer's Authorization in a side header the origin reads instead.
  const auth = request.headers['authorization'];
  if (auth && auth.length) {
    request.headers['x-forwarded-authorization'] = [
      { key: 'X-Forwarded-Authorization', value: auth[0].value },
    ];
  }
  const m = request.method;
  if (m !== 'POST' && m !== 'PUT' && m !== 'PATCH' && m !== 'DELETE') {
    return request;
  }
  const body = request.body || {};
  const buf = body.data
    ? Buffer.from(body.data, body.encoding === 'base64' ? 'base64' : 'utf8')
    : Buffer.alloc(0);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  request.headers['x-amz-content-sha256'] = [{ key: 'x-amz-content-sha256', value: hash }];
  return request;
};
`;

/**
 * Lambda@Edge (origin-response) source. Lambda Function URLs remap
 * `WWW-Authenticate` to `x-amzn-remapped-www-authenticate`; this renames it back
 * so RFC 9728 / MCP clients see the literal header on a 401. (A CloudFront
 * Function can't — that response header is read-only there.)
 */
export const WWW_AUTH_FIX_SRC = `'use strict';
exports.handler = async (event) => {
  const response = event.Records[0].cf.response;
  const h = response.headers;
  const remapped = h['x-amzn-remapped-www-authenticate'];
  if (remapped && remapped.length) {
    h['www-authenticate'] = [{ key: 'WWW-Authenticate', value: remapped[0].value }];
    delete h['x-amzn-remapped-www-authenticate'];
  }
  return response;
};
`;

/**
 * The path pattern for a cell's public namespace (ADR-0095). Two wildcards:
 * one for `@<owner>/<cell>`, one for the object path under `~/`.
 */
export const PUBLIC_NS_PATTERN = '/@*/~/*';

/**
 * The same namespace as seen from a cell's OWN host
 * (`<owner>-<name>.<cellDomain>`), where the URI carries no owner/name prefix —
 * the host-rewrite function adds it after the behaviour has been chosen.
 */
export const CELL_HOST_NS_PATTERN = '/~/*';

/**
 * Cache policy for the public namespace. The cache key is the PATH ALONE — no
 * query strings, no headers, no cookies — because everything a public object is
 * addressed by lives in its path (that is what makes it an object). Version is
 * in the path too (`~/osm/v1/…`), so a shape change is a new key rather than an
 * invalidation.
 *
 * `minTtl: 0` lets a filled object's own `cache-control` govern, and the year
 * ceiling lets it say `immutable` and be believed.
 */
function publicNamespaceCachePolicy(scope: Construct): cloudfront.CachePolicy {
  return new cloudfront.CachePolicy(scope, 'PublicNamespaceCache', {
    comment: 'Cell public namespace: path-keyed, origin-governed TTL',
    minTtl: cdk.Duration.seconds(0),
    defaultTtl: cdk.Duration.days(1),
    maxTtl: cdk.Duration.days(365),
    queryStringBehavior: cloudfront.CacheQueryStringBehavior.none(),
    headerBehavior: cloudfront.CacheHeaderBehavior.none(),
    cookieBehavior: cloudfront.CacheCookieBehavior.none(),
    enableAcceptEncodingGzip: true,
    enableAcceptEncodingBrotli: true,
  });
}

export interface ServiceRouterProps {
  /** All cells to expose. Their manifest routes become CloudFront behaviours. */
  cells: HttpServiceCell[];
  /**
   * Cell that handles unmatched paths. Defaults to the first cell. In a fuller
   * deployment this would be a static-site/frontend origin.
   */
  defaultCell?: HttpServiceCell;
  /**
   * Custom alternate domain names (CNAMEs) for the distribution, e.g.
   * ["app.parc.land"]. Requires `certificate`.
   */
  domainNames?: string[];
  /** ACM certificate (must be in us-east-1) covering `domainNames`. */
  certificate?: acm.ICertificate;

  // ── cell-origin isolation (docs/cell-origin-isolation.md) ──
  // An OPTIONAL second distribution that serves user cells from their own
  // per-cell subdomain (`<owner>-<name>.on.parc.land`), so each cell is a
  // distinct browser origin and cannot read the shell's localStorage/cookie.
  // Additive: unset ⇒ nothing changes; set ⇒ a separate distribution is created
  // and the existing apex one is untouched.
  /** The cell that routes `/@<owner>/<name>` requests (i.e. `dispatch`). */
  cellHostRouter?: HttpServiceCell;
  /** Wildcard alternate domain(s) for the cell distribution, e.g. ["*.on.parc.land"]. */
  cellDomainNames?: string[];
  /** ACM cert (us-east-1) covering `cellDomainNames`. */
  cellCertificate?: acm.ICertificate;

  // ── the cell public namespace (ADR-0095) ──
  /**
   * The bucket holding cells' public namespaces (the control plane's code
   * bucket). When set — together with `cellHostRouter` — a request under
   * `/@<owner>/<cell>/~/<path>` is served from `s3://<bucket>/public/<path>`
   * with the cell as the FALLBACK origin, so a cache hit costs one CloudFront
   * request and one S3 GET and never wakes a Lambda. Unset ⇒ nothing changes
   * and `~/` paths route like any other.
   */
  publicNamespaceBucket?: s3.IBucket;
}

/**
 * Viewer-request CloudFront Function (cell distribution only): rewrite the
 * per-cell host `<owner>-<name>.<…>` to the `/@<owner>/<name>` path the
 * `dispatch` cell already understands — so host-isolated cells reuse the exact
 * path-routing with no backend change. The owner label must not contain `-`
 * (cell names may); split on the FIRST hyphen. A label with no hyphen is left
 * untouched.
 */
const CELL_HOST_REWRITE_SRC = `function handler(event) {
  var req = event.request;
  var host = (req.headers.host && req.headers.host.value) || '';
  var label = host.split('.')[0];
  var i = label.indexOf('-');
  if (i > 0) {
    var prefix = '/@' + label.substring(0, i) + '/' + label.substring(i + 1);
    // Idempotent: assets reference the cell's apex path (/@owner/name/app.js), so
    // skip the prepend when the URI is already this cell's path — otherwise it
    // double-prefixes and 404s (the cell's own /app.js, /style.css, …).
    if (req.uri !== prefix && req.uri.indexOf(prefix + '/') !== 0) {
      req.uri = prefix + req.uri;
    }
  }
  return req;
}`;

/**
 * The apex→subdomain cutover (docs/cell-origin-isolation.md §5.7). On the apex
 * distribution's `/@<owner>/<name>` behaviour, redirect **navigations** (a
 * top-level document, or a cell page loaded in an iframe/frame) to the cell's own
 * subdomain, so a cell's interactive page — the place its `app.js` runs — only
 * ever executes on its own origin and can never read the shell's localStorage or
 * cookie. Sub-resources (app.js, css, images, XHR) and absent `Sec-Fetch-Dest`
 * (non-browser clients) pass straight through, so nothing else changes.
 */
const CELL_APEX_REDIRECT_SRC = (cellDomain: string): string => `function handler(event) {
  var req = event.request;
  var dest = req.headers['sec-fetch-dest'];
  // Only navigational loads of the cell page move origin; everything else stays.
  if (!dest || (dest.value !== 'document' && dest.value !== 'iframe' && dest.value !== 'frame')) return req;
  var m = req.uri.match(/^\\/@([a-z0-9]+)\\/([^/]+)(\\/.*)?$/);
  if (!m) return req;
  var rest = m[3] || '/';
  var qs = '';
  for (var k in req.querystring) { qs += (qs ? '&' : '?') + k + (req.querystring[k].value !== '' ? '=' + req.querystring[k].value : ''); }
  return {
    statusCode: 302,
    statusDescription: 'Found',
    headers: { location: { value: 'https://' + m[1] + '-' + m[2] + '.' + ${JSON.stringify(cellDomain)} + rest + qs } },
  };
}`;

/**
 * The single public ingress: one CloudFront distribution that path-routes to
 * each service cell's Function URL. The router stays intentionally "dumb" — it
 * does TLS, caching, and path routing, but holds no business logic. Its
 * behaviours are generated from service manifests, so adding a service needs no
 * router edits beyond passing the new cell in.
 */
export class ServiceRouter extends Construct {
  readonly distribution: cloudfront.Distribution;
  /** The cell-namespace distribution (`*.on.parc.land`), when configured. */
  readonly cellDistribution?: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: ServiceRouterProps) {
    super(scope, id);

    if (props.cells.length === 0) {
      throw new Error('ServiceRouter requires at least one cell');
    }
    const defaultCell = props.defaultCell ?? props.cells[0];

    // One shared Origin Access Control: CloudFront signs every origin request
    // with SigV4 so the IAM-protected Function URLs accept it. CDK auto-adds the
    // matching `lambda:InvokeFunctionUrl` permission, scoped to this distribution.
    const oac = new cloudfront.FunctionUrlOriginAccessControl(this, 'Oac', {
      signing: cloudfront.Signing.SIGV4_ALWAYS,
    });

    // Build one origin per cell and reuse it across that cell's behaviours, so a
    // cell that owns several routes does not get duplicate origins/permissions.
    const originByCell = new Map<HttpServiceCell, cloudfront.IOrigin>(
      props.cells.map((cell) => [
        cell,
        origins.FunctionUrlOrigin.withOriginAccessControl(cell.functionUrl, {
          originAccessControl: oac,
          readTimeout: ORIGIN_READ_TIMEOUT,
        }),
      ]),
    );

    // Shared role for the edge functions: assumable by both Lambda and
    // Lambda@Edge, basic execution (logs) only. Keeps the original construct id
    // ('OriginSignerRole') so it isn't replaced/deleted — the existing replicated
    // body-signer still references it, and Lambda@Edge replicas linger for hours.
    const edgeRole = new iam.Role(this, 'OriginSignerRole', {
      assumedBy: new iam.CompositePrincipal(
        new iam.ServicePrincipal('lambda.amazonaws.com'),
        new iam.ServicePrincipal('edgelambda.amazonaws.com'),
      ),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    // Origin-request Lambda@Edge that injects `x-amz-content-sha256` so OAC's
    // SigV4 signature covers the body (without it, every POST/PUT 403s). Lives in
    // us-east-1 (this stack), so a plain Function + version suffices — no
    // cross-region EdgeFunction needed.
    const originSigner = new lambda.Function(this, 'OriginSigner', {
      runtime: PLATFORM_NODE_RUNTIME,
      handler: 'index.handler',
      code: lambda.Code.fromInline(ORIGIN_SIGNER_SRC),
      timeout: cdk.Duration.seconds(5),
      memorySize: 128,
      role: edgeRole,
    });

    // Origin-response Lambda@Edge that restores the `WWW-Authenticate` header.
    // Lambda Function URLs remap a denylist of response headers by prefixing
    // `x-amzn-remapped-` — including `WWW-Authenticate` — and RFC 9728 / MCP
    // clients read the literal header to discover the auth server from a 401.
    // A CloudFront Function can't do this (that header is read-only there), so
    // it must be Lambda@Edge. (New construct id: the previous attempt used a
    // CloudFront Function under id 'RestoreWwwAuthenticate'; CFN can't change a
    // resource's type in place, so this gets a distinct id.)
    const wwwAuthFix = new lambda.Function(this, 'WwwAuthEdge', {
      runtime: PLATFORM_NODE_RUNTIME,
      handler: 'index.handler',
      code: lambda.Code.fromInline(WWW_AUTH_FIX_SRC),
      timeout: cdk.Duration.seconds(5),
      memorySize: 128,
      role: edgeRole,
    });

    // Function URL origins must not receive the viewer Host header (SigV4 signs
    // the origin host), so forward everything except Host. Dynamic APIs are not
    // cached. The edge functions run on every behaviour so POST signing and the
    // WWW-Authenticate fix apply platform-wide.
    const behaviorFor = (cell: HttpServiceCell): cloudfront.BehaviorOptions => ({
      origin: originByCell.get(cell)!,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
      edgeLambdas: [
        {
          functionVersion: originSigner.currentVersion,
          eventType: cloudfront.LambdaEdgeEventType.ORIGIN_REQUEST,
          includeBody: true,
        },
        {
          functionVersion: wwwAuthFix.currentVersion,
          eventType: cloudfront.LambdaEdgeEventType.ORIGIN_RESPONSE,
        },
      ],
    });

    // The apex→subdomain redirect (cell-origin isolation §5.7): when a cell
    // namespace is configured, the dispatch `/@*` behaviour bounces navigations
    // to the cell's own origin. Built once, attached only to that behaviour.
    const cellDomain = props.cellDomainNames?.[0]?.replace(/^\*\./, '');
    const cellRedirect =
      props.cellHostRouter && cellDomain
        ? new cloudfront.Function(this, 'CellApexRedirect', {
            code: cloudfront.FunctionCode.fromInline(CELL_APEX_REDIRECT_SRC(cellDomain)),
            runtime: cloudfront.FunctionRuntime.JS_2_0,
            comment: 'Redirect apex /@owner/name navigations to the cell subdomain',
          })
        : undefined;

    const additionalBehaviors: Record<string, cloudfront.BehaviorOptions> = {};

    // ── the cell public namespace (ADR-0095) ──
    // `/@<owner>/<cell>/~/<path>` is served from S3 with the cell as the
    // FALLBACK origin: a hit is one CloudFront request and one S3 GET, a miss
    // falls through to the cell, which computes the object, writes it, and
    // returns the body. Every later request for that key is a hit.
    //
    // INSERTED FIRST, deliberately. CloudFront picks a behaviour by DECLARATION
    // ORDER, not by specificity, and CDK emits `additionalBehaviors` in key
    // insertion order — so registering this after dispatch's `/@*` would let
    // `/@*` swallow every `~/` path. The failure is silent: it keeps working,
    // through the Lambda, forever. `tests/public-namespace.test.ts` asserts the
    // ordering so it cannot regress.
    const nsCache = props.publicNamespaceBucket ? publicNamespaceCachePolicy(this) : undefined;
    const nsBehavior = (id: string, fn?: cloudfront.Function): cloudfront.BehaviorOptions => ({
      origin: new origins.OriginGroup({
        // `originPath` is per-origin, which is the trick that keeps this
        // small: S3 sees `/public` + the URI, so the object key is
        // byte-identical to the request path and NOTHING has to rewrite
        // anything. The fallback gets the URI untouched, which is exactly
        // what dispatch already routes on.
        primaryOrigin: origins.S3BucketOrigin.withOriginAccessControl(props.publicNamespaceBucket!, {
          originPath: '/public',
          originId: id,
        }),
        fallbackOrigin: originByCell.get(props.cellHostRouter!)!,
        // OAC without `s3:ListBucket` answers a missing key with 403, not
        // 404. Take both — one of them IS the cache miss.
        fallbackStatusCodes: [403, 404],
      }),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      // Origin failover only covers GET/HEAD/OPTIONS, so the primitive is
      // read-only by construction — which is the right constraint for a
      // namespace whose misses are compute.
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
      cachePolicy: nsCache,
      compress: true,
      // NO edge lambdas. The two above exist for the Function-URL auth path
      // (body hashing for SigV4, un-mangling WWW-Authenticate); a static read
      // needs neither, and leaving them off is what makes a hit actually free
      // rather than nearly free.
      ...(fn ? { functionAssociations: [{ function: fn, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }] } : {}),
    });

    if (props.publicNamespaceBucket && props.cellHostRouter) {
      if (!originByCell.get(props.cellHostRouter)) {
        throw new Error('publicNamespaceBucket requires cellHostRouter to be one of `cells`');
      }
      additionalBehaviors[PUBLIC_NS_PATTERN] = nsBehavior('PublicNamespaceApex');
    }

    for (const cell of props.cells) {
      for (const route of cell.manifest.routes) {
        if (cell === defaultCell && route === '/*') continue;
        const base = behaviorFor(cell);
        additionalBehaviors[route] =
          cellRedirect && cell === props.cellHostRouter
            ? { ...base, functionAssociations: [{ function: cellRedirect, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }] }
            : base;
      }
    }

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      defaultBehavior: behaviorFor(defaultCell),
      additionalBehaviors,
      domainNames: props.domainNames,
      certificate: props.certificate,
      comment: 'Serverless multi-project platform router',
      // NEVER CACHE A FAILURE. CloudFront caches error responses for 10s by
      // default, which is harmless in front of the (uncached) service
      // behaviours and actively wrong in front of the public namespace: a cell
      // whose upstream is briefly down returns 503, and a cached 503 turns
      // somebody else's bad minute into ours, for everyone, until it expires.
      // Zeroed for the 5xx range only — a 404 is a real answer and may cache.
      errorResponses: [500, 502, 503, 504].map((httpStatus) => ({
        httpStatus,
        ttl: cdk.Duration.seconds(0),
      })),
    });

    new cdk.CfnOutput(this, 'DistributionDomain', {
      value: this.distribution.distributionDomainName,
      description: 'Public CloudFront domain for the platform',
    });

    // ── cell-namespace distribution (host-isolated user cells) ──
    // Additive and self-contained: a separate distribution for `*.on.parc.land`
    // that rewrites the per-cell host to `/@<owner>/<name>` (the CloudFront
    // Function above) and forwards to `dispatch`, reusing the OAC + body-signer.
    // The existing apex distribution is untouched. Cells served here are a
    // distinct origin — the security goal — so their *clients* must derive owner
    // from the host (a follow-up); SSR already uses the cell's CELL_OWNER env.
    if (props.cellHostRouter && props.cellDomainNames?.length && props.cellCertificate) {
      const cellOrigin = origins.FunctionUrlOrigin.withOriginAccessControl(props.cellHostRouter.functionUrl, {
        originAccessControl: oac,
        readTimeout: ORIGIN_READ_TIMEOUT,
      });
      const hostRewrite = new cloudfront.Function(this, 'CellHostRewrite', {
        code: cloudfront.FunctionCode.fromInline(CELL_HOST_REWRITE_SRC),
        runtime: cloudfront.FunctionRuntime.JS_2_0,
        comment: 'Rewrite <owner>-<name>.<domain> to /@<owner>/<name> for dispatch',
      });
      // The public namespace HERE TOO, and this is the one that matters: a
      // navigation to `/@<owner>/<name>` on the apex 302s to this distribution
      // (cell-origin isolation §5.7), so a cell's own client is served from
      // `<owner>-<name>.<domain>` and every relative fetch it makes lands here.
      // Adding the behaviour only to the apex would have left the actual users
      // of the primitive on the uncached path — working, but through the Lambda,
      // every time. Verified live before deploying: `GET parc.land/@c15r/drive`
      // with `sec-fetch-dest: document` answers `302 → c15r-drive.on.parc.land`.
      //
      // The pattern is `/~/*` because a cell host has no `/@owner/name` prefix
      // in the URI — CloudFront matches the behaviour on the ORIGINAL path and
      // only then runs the viewer-request function that prepends it. So the
      // rewrite still happens, and S3 is asked for the same key the apex would
      // have asked for.
      const cellNsBehaviors: Record<string, cloudfront.BehaviorOptions> = {};
      if (props.publicNamespaceBucket) {
        cellNsBehaviors[CELL_HOST_NS_PATTERN] = nsBehavior('PublicNamespaceCellHost', hostRewrite);
      }
      this.cellDistribution = new cloudfront.Distribution(this, 'CellDistribution', {
        additionalBehaviors: cellNsBehaviors,
        errorResponses: [500, 502, 503, 504].map((httpStatus) => ({
          httpStatus,
          ttl: cdk.Duration.seconds(0),
        })),
        defaultBehavior: {
          origin: cellOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: [
            { function: hostRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
          ],
          edgeLambdas: [
            { functionVersion: originSigner.currentVersion, eventType: cloudfront.LambdaEdgeEventType.ORIGIN_REQUEST, includeBody: true },
            { functionVersion: wwwAuthFix.currentVersion, eventType: cloudfront.LambdaEdgeEventType.ORIGIN_RESPONSE },
          ],
        },
        domainNames: props.cellDomainNames,
        certificate: props.cellCertificate,
        comment: 'Cell-namespace router (host-isolated user cells)',
      });
      new cdk.CfnOutput(this, 'CellDistributionDomain', {
        value: this.cellDistribution.distributionDomainName,
        description: 'CloudFront domain for the cell namespace (point *.on.parc.land here)',
      });
    }
  }
}
