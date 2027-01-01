import * as lambda from 'aws-cdk-lib/aws-lambda';

/**
 * The Node.js runtime of every function the platform bundles.
 *
 * 24, from 20 (2027-01-01): AWS deprecated 20 in April 2026 and the SDK v3, which our
 * installs take unpinned, drops it in January 2027. Not 22: Lambda blocks updates to it
 * on the same day as 20 (31 August 2027). 24 is supported to April 2028.
 *
 * 24 has no callback-style handlers. The two Lambda@Edge functions in
 * `service-router.ts` still are, so they stay on 20 until they are moved on their own:
 * every request passes through them. Dynamic cells take theirs from `cell-template.ts`.
 */
export const PLATFORM_NODE_RUNTIME = lambda.Runtime.NODEJS_24_X;
