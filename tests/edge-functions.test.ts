import { createHash } from 'node:crypto';
import { ORIGIN_SIGNER_SRC, WWW_AUTH_FIX_SRC } from '../platform/infra/service-router';

/**
 * The two Lambda@Edge functions every request passes through. They ship as inline
 * source, so nothing type-checks them; these run the source itself, the way Lambda
 * does on Node 24: one argument, and the answer is what the promise resolves to.
 */
type Headers = Record<string, Array<{ key: string; value: string }>>;
const load = (src: string): ((event: unknown) => Promise<{ headers: Headers }>) => {
  const mod: { handler?: (event: unknown) => Promise<{ headers: Headers }> } = {};
  new Function('exports', 'require', src)(mod, require);
  return mod.handler!;
};
const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');

describe('edge functions', () => {
  const sign = (request: Record<string, unknown>) =>
    load(ORIGIN_SIGNER_SRC)({ Records: [{ cf: { request: { headers: {}, ...request } } }] });
  const fix = (headers: Headers) =>
    load(WWW_AUTH_FIX_SRC)({ Records: [{ cf: { response: { status: '401', headers } } }] });

  it('take no callback: Node 24 refuses a handler that declares one', () => {
    for (const src of [ORIGIN_SIGNER_SRC, WWW_AUTH_FIX_SRC]) {
      expect(load(src).length).toBeLessThanOrEqual(1);
      expect(src).not.toContain('callback');
    }
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s: hashes the body as sent', async (method) => {
    const body = Buffer.from([0x00, 0xff, 0x7b, 0x7d]);
    const r = await sign({ method, body: { data: body.toString('base64'), encoding: 'base64' } });
    expect(r.headers['x-amz-content-sha256']).toEqual([{ key: 'x-amz-content-sha256', value: sha(body) }]);
    const t = await sign({ method, body: { data: '{"é":1}', encoding: 'text' } });
    expect(t.headers['x-amz-content-sha256'][0].value).toBe(sha('{"é":1}'));
  });

  it('hashes an absent body as empty', async () => {
    expect((await sign({ method: 'POST' })).headers['x-amz-content-sha256'][0].value).toBe(sha(''));
  });

  it('a GET passes through unhashed, and any bearer token is kept in the side header', async () => {
    const r = await sign({ method: 'GET', uri: '/x', headers: { authorization: [{ key: 'Authorization', value: 'Bearer t' }] } });
    expect(r).toMatchObject({ method: 'GET', uri: '/x' });
    expect(r.headers['x-amz-content-sha256']).toBeUndefined();
    expect(r.headers['x-forwarded-authorization']).toEqual([{ key: 'X-Forwarded-Authorization', value: 'Bearer t' }]);
    expect((await sign({ method: 'GET' })).headers).toEqual({});
  });

  it('restores WWW-Authenticate, and leaves other responses alone', async () => {
    const r = await fix({ 'x-amzn-remapped-www-authenticate': [{ key: 'x-amzn-Remapped-www-authenticate', value: 'Bearer x' }] });
    expect(r).toEqual({ status: '401', headers: { 'www-authenticate': [{ key: 'WWW-Authenticate', value: 'Bearer x' }] } });
    const plain = { 'content-type': [{ key: 'Content-Type', value: 'text/html' }] };
    expect((await fix({ ...plain })).headers).toEqual(plain);
  });
});
