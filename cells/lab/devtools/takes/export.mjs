// Snapshot the generation channel's facts from parc.land (dialogue/gen/*: protocol, board, queue, verdicts, messages)
// into channel.json beside this file: the durable record the takes ledger is backfilled from.
// (node cells/lab/devtools/takes/export.mjs; token from /tmp/parc-token.json)
import { readFileSync, writeFileSync } from 'node:fs';
const BASE = process.env.PARC_BASE ?? 'https://parc.land';
const token = JSON.parse(readFileSync('/tmp/parc-token.json', 'utf8')).access_token;
async function read(target, input) {
  const res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'read', arguments: { target, input } } }) });
  const text = await res.text(); const line = text.split('\n').find((l) => l.startsWith('data:')) ?? text;
  const j = JSON.parse(line.replace(/^data:\s*/, '')); if (j.error || j.result?.isError) throw new Error(JSON.stringify(j.error ?? j.result.content));
  return JSON.parse(j.result.content[0].text);
}
const keys = []; let cursor;
do { const r = await read('workspace.query', { prefix: 'dialogue/gen/', shape: 'refs', limit: 50, ...(cursor ? { cursor } : {}) }); keys.push(...r.entries.map((e) => e.key)); cursor = r.nextCursor; } while (cursor);
const facts = {};
for (const k of keys.sort()) { const f = await read('workspace.peek', { key: k }); facts[k] = { value: f.value, updatedAt: f._meta.updatedAt, revision: f._meta.revision, writers: f._meta.writers }; }
writeFileSync(new URL('./channel.json', import.meta.url), JSON.stringify({ exportedAt: new Date().toISOString(), count: keys.length, facts }, null, 1) + '\n');
console.log(keys.length, 'facts');
