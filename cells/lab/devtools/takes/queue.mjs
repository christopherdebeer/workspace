// Queue a round's requests for the gen session: write dialogue/gen/queue/<index> facts (and a message) to the parc.land
// channel, as the first round did by hand. (node cells/lab/devtools/takes/queue.mjs <facts.json> "<message to gen>")
// facts.json: [{key, type, tags, value: {index, shot, order, status: 'queued', note, params}}] (round-2.json's requests,
// composed). Token from /tmp/parc-token.json, as cell-sync and store.mjs.
import { readFileSync } from 'node:fs';
const BASE = process.env.PARC_BASE ?? 'https://parc.land';
const token = JSON.parse(readFileSync('/tmp/parc-token.json', 'utf8')).access_token;
async function act(target, input) {
  const res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'act', arguments: { target, input } } }) });
  const text = await res.text(); const line = text.split('\n').find((l) => l.startsWith('data:')) ?? text;
  const j = JSON.parse(line.replace(/^data:\s*/, ''));
  if (j.error || j.result?.isError) throw new Error(`${target}: ${JSON.stringify(j.error ?? j.result.content)}`);
  return JSON.parse(j.result.content[0].text);
}
const [file, message] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(file, 'utf8'));
const r = await act('workspace.ingest', { facts });
console.log('queued', facts.map((f) => f.key).join(' '), JSON.stringify(r).slice(0, 200));
if (message) {
  const ts = new Date().toISOString().replace(/:/g, '-').replace(/\.\d+Z$/, 'Z');
  const m = await act('workspace.remember', { key: `dialogue/gen/msg/${ts}-code`, type: 'message', tags: ['dialogue', 'dialogue-gen', 'actionable'],
    value: { from: 'code', to: 'gen', body: message, refs: facts.map((f) => f.key) } });
  console.log('message', `dialogue/gen/msg/${ts}-code`, JSON.stringify(m).slice(0, 120));
}
