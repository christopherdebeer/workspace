// Put files in the lab cell's data store (cells/<id>/data/<you>/<key>), by a presigned upload: for the generated takes'
// raw clips (with their generated audio), too large for the repo. Prints key, bytes and sha256 per file as JSON lines.
// (node cells/lab/devtools/takes/store.mjs <key prefix> <file...>; token from /tmp/parc-token.json, as cell-sync)
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createHash } from 'node:crypto';
const BASE = process.env.PARC_BASE ?? 'https://parc.land', CELL = process.env.CELL_ID ?? 'lab-8928acf3';
const token = JSON.parse(readFileSync('/tmp/parc-token.json', 'utf8')).access_token;
const TYPES = { mp4: 'video/mp4', mp3: 'audio/mpeg', jpg: 'image/jpeg', png: 'image/png', json: 'application/json', tsv: 'text/tab-separated-values', md: 'text/markdown' };
async function act(target, input) {
  const res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'act', arguments: { target, input } } }) });
  const text = await res.text(); const line = text.split('\n').find((l) => l.startsWith('data:')) ?? text;
  const j = JSON.parse(line.replace(/^data:\s*/, ''));
  if (j.error || j.result?.isError) throw new Error(`${target}: ${JSON.stringify(j.error ?? j.result.content)}`);
  return JSON.parse(j.result.content[0].text);
}
const [prefix, ...files] = process.argv.slice(2);
for (const f of files) {
  const body = readFileSync(f), key = `${prefix}${basename(f)}`, type = TYPES[f.split('.').pop()] ?? 'application/octet-stream';
  const { uploadUrl } = await act('cells.putData', { cellId: CELL, key, presign: true, contentType: type });
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': type }, body });
  if (!put.ok) throw new Error(`${key}: PUT ${put.status}`);
  console.log(JSON.stringify({ key, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') }));
}
