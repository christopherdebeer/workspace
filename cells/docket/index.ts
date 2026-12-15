/* ---------------------------------------------------------------------------
 * @c15r/docket — commerce experimentation lab.
 *
 * Not a store: an instrument for running the smallest experiments that move
 * belief about one inequality — cost to acquire a customer < contribution per
 * order. Hypotheses, candidate products (with computed unit economics),
 * experiments (with kill/success criteria derived from those economics) and
 * observations are substrate facts in the owner's slice, so they federate into
 * workspace.query / $graph and any agent can drive the loop via tools.
 *
 * Keys (all under `docket/`):
 *   docket/hyp/<id>             docket-hypothesis
 *   docket/product/<id>         docket-product
 *   docket/exp/<id>             docket-experiment
 *   docket/obs/<exp>/<id>       docket-observation  (keyEdge partOf → exp)
 *
 * Writes go out on the organ path (async). Reads use the IAM-scoped reader.
 * The page at `/` is a kernel surface: a public shell (no data) that signs in
 * and calls the same tools; the calculator works offline from shared/econ.
 * ------------------------------------------------------------------------- */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS, toolCall } from './lib/tools';
import { OWNER } from './lib/store';
import { landingRoute } from './lib/landing';

const read = (rel: string): string => readFileSync(join(__dirname, rel), 'utf8');
const json = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Pure tools any caller may use; everything touching the slice is owner-only. */
const PUBLIC_TOOLS = new Set(['unit_economics', 'playbooks']);

export const handler = async (event: {
  rawPath?: string;
  rawQueryString?: string;
  requestContext?: { http?: { method?: string } };
  headers?: Record<string, string | undefined>;
  body?: string;
}) => {
  const method = event.requestContext?.http?.method ?? 'GET';
  const path = event.rawPath ?? '/';
  const caller = event.headers?.['x-cell-caller'] ?? 'anonymous';

  // Waitlist pages: public reads at /w/*, anonymous form posts at /_public/w/*.
  if (path.startsWith('/w/') || path.startsWith('/_public/')) {
    try {
      const r = await landingRoute(method, path, event.rawQueryString ?? '', event.body);
      if (r) return r;
    } catch (err) {
      return json(500, { error: (err as Error).message });
    }
  }

  if (method === 'GET' && path === '/_tools') return json(200, { tools: TOOLS });

  if (method === 'POST' && path.startsWith('/_tools/')) {
    const name = path.slice('/_tools/'.length);
    if (!PUBLIC_TOOLS.has(name) && caller !== OWNER) return json(403, { error: 'docket is owner-only' });
    let args: Record<string, unknown> = {};
    try {
      args = event.body ? (JSON.parse(event.body) as Record<string, unknown>) : {};
    } catch {
      return json(400, { error: 'invalid JSON body' });
    }
    try {
      const { statusCode, body } = await toolCall(name, args);
      return json(statusCode, body);
    } catch (err) {
      return json(500, { error: (err as Error).message });
    }
  }

  if (method === 'GET' || method === 'HEAD') {
    try {
      if (path === '/' || path === '') {
        return { statusCode: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: read('static/index.html') };
      }
      if (path === '/app.js') {
        return { statusCode: 200, headers: { 'content-type': 'application/javascript; charset=utf-8' }, body: read('app.js') };
      }
    } catch (err) {
      return json(404, { error: (err as Error).message });
    }
  }
  return json(404, { error: `no route for ${method} ${path}` });
};
