// Add or refresh named dialogue/gen/queue facts in channel.json (the full export.mjs reads every fact one by one;
// this reads only the ones asked for). (node cells/lab/devtools/takes/export-queue.mjs <index...>)
import { readFileSync, writeFileSync } from 'node:fs';
const token = JSON.parse(readFileSync('/tmp/parc-token.json', 'utf8')).access_token;
async function peek(key) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 20000);
  const res = await fetch('https://parc.land/mcp', { signal: ac.signal, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read', arguments: { target: 'workspace.peek', input: { key } } } }) });
  const t = await res.text(); clearTimeout(tm); const l = t.split('\n').find((x) => x.startsWith('data:')) ?? t;
  return JSON.parse(JSON.parse(l.replace(/^data:\s*/, '')).result.content[0].text);
}
const path = new URL('./channel.json', import.meta.url), doc = JSON.parse(readFileSync(path, 'utf8'));
for (const i of process.argv.slice(2)) {
  const key = `dialogue/gen/queue/${String(i).padStart(4, '0')}`, f = await peek(key);
  doc.facts[key] = { value: f.value, updatedAt: f._meta.updatedAt, revision: f._meta.revision, writers: f._meta.writers };
}
doc.count = Object.keys(doc.facts).length; doc.queueRefreshedAt = new Date().toISOString();
writeFileSync(path, JSON.stringify(doc, null, 1) + '\n');
console.log(doc.count, 'facts');
