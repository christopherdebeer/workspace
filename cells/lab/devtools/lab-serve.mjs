// The whole lab, served here as the cell serves it: its own handler (index.ts), the client bundle, static/.
//   node cells/lab/devtools/lab-serve.mjs [port]        (or import { serveLab } from a test or a tool)
// Built into a folder of its own under the system's temp, with static/ linked in, so nothing is left in the cell to sync.
import http from 'node:http';
import { mkdtempSync, symlinkSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const CELL = join(fileURLToPath(import.meta.url), '../..');
/** `client: false` leaves the experiments' bundle out (an empty script): the index alone, up at once. */
export async function serveLab({ port = 0, client = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lab-serve-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(join(CELL, 'static'), join(dir, 'static')); symlinkSync(join(CELL, '../../node_modules'), join(dir, 'node_modules'));
  await Promise.all([
    build({ entryPoints: [join(CELL, 'index.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: join(dir, 'index.cjs'), external: ['@aws-sdk/*'], logLevel: 'error' }),
    client ? build({ entryPoints: [join(CELL, 'client/main.ts')], bundle: true, format: 'esm', target: 'es2020', minify: true, outfile: join(dir, 'app.js'), logLevel: 'error' }) : writeFileSync(join(dir, 'app.js'), ''),
  ]);
  const { handler } = createRequire(import.meta.url)(join(dir, 'index.cjs'));
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const r = await handler({ rawPath: decodeURIComponent(u.pathname), rawQueryString: u.search.slice(1), headers: req.headers, requestContext: { http: { method: req.method } } });
    res.writeHead(r.statusCode, r.headers); res.end(r.isBase64Encoded ? Buffer.from(r.body, 'base64') : r.body);
  });
  await new Promise((ok) => srv.listen(port, ok));
  const close = () => { srv.closeAllConnections?.(); srv.close(); rmSync(dir, { recursive: true, force: true }); };
  return { url: `http://localhost:${srv.address().port}`, close };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lab = await serveLab({ port: Number(process.argv[2]) || 8790 });
  console.log(lab.url);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { lab.close(); process.exit(0); });
}
