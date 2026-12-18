// Node driver for experiment 11 (client/lib/qtree.ts) — the teacher's bench.
// Bundle like the other devtools (README), e.g.
//   npx esbuild cells/jev/devtools/qtree-run.ts --bundle --platform=node --format=esm --outfile=/tmp/qtree-run.mjs
// Auth as scripts/cell-sync.mjs: PARC_TOKEN, or a token JSON at PARC_TOKEN_FILE (default /tmp/parc-token.json).
//
//   node qtree-run.mjs <store> train <n> [--batch 6] [--eval 120]   prequential over the next n stream items
//   node qtree-run.mjs <store> eval <n>                               held-out, frozen tree
//   node qtree-run.mjs <store> ask "<query>"
//   node qtree-run.mjs <store> brief                                  the teacher's brief (JSON)
//   node qtree-run.mjs <store> ops <file.json> [--by teacher]         apply typed edit ops
//   node qtree-run.mjs <store> reset
//   node qtree-run.mjs <store> flat [--bare] [--out items.json]       baseline: ONE choice over every label leaf's
//                                                                     candidates + (none), same gate, held-out intents
//   eval also takes --items <file> to dump per-item outcomes (for paired comparisons)
//
// <store> is `cell:<name>` (the jev cell's qtree_* tools — the copy the lab page shows)
// or a local JSON path (before the cell has the tools, or for a throwaway branch).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { seedTree, train, evaluate, infer, applyOps, teacherBrief, size, norm, leaves, type Tree, type Deps, type Seen, type Op, type Origin } from '../client/lib/qtree';
import type { Answers, Questions } from '../client/lib/types';

declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(n: number): never };

const [store, cmd, ...rest] = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : dflt;
};
const token = process.env.PARC_TOKEN ?? JSON.parse(readFileSync(process.env.PARC_TOKEN_FILE ?? '/tmp/parc-token.json', 'utf8')).access_token;

let tokens = 0;
async function call<T>(tool: string, input: Record<string, unknown>, kind: 'act' | 'read' = 'act'): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://parc.land/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: kind, arguments: { target: `@c15r/jev.${tool}`, input } } }),
    });
    const rpc = (await res.json()) as { result?: { content?: Array<{ text?: string }>; isError?: boolean } };
    const text = rpc.result?.content?.[0]?.text ?? '';
    let body: T & { error?: string; usage?: { input_tokens?: number } };
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text } as T & { error: string };
    }
    if (rpc.result?.isError || body.error) {
      if (attempt < 3 && /HTTP 5\d\d|timeout|ECONN|429/i.test(text)) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw new Error(`${tool}: ${text.slice(0, 300)}`);
    }
    tokens += body.usage?.input_tokens ?? 0;
    return body;
  }
}

const deps: Deps = {
  decide: async (state, questions) => (await call<{ answers: Answers }>('decide', { state, questions })).answers,
  async decideMany(items: Array<{ state: unknown; questions: Questions }>) {
    // decide_many caps at 200 items; keep envelopes small like the page does.
    const out: Array<Answers | null> = new Array(items.length).fill(null);
    const groups: number[][] = [];
    for (let i = 0; i < items.length; i += 40) groups.push(items.slice(i, i + 40).map((_, k) => i + k));
    await Promise.all(
      groups.map(async (g) => {
        const r = await call<{ results: Array<{ id: number; answers?: Answers }> }>('decide_many', { items: g.map((i) => ({ id: i, ...items[i] })), concurrency: 24 });
        for (const x of r.results ?? []) if (x.answers) out[x.id] = x.answers;
      }),
    );
    return out;
  },
};

let version: string | undefined;
async function load(): Promise<Tree> {
  if (store.startsWith('cell:')) {
    const r = await call<{ exists: boolean; tree?: Tree; version?: string }>('qtree_get', { name: store.slice(5), whole: true }, 'read');
    version = r.version;
    return r.exists && r.tree ? r.tree : seedTree(store.slice(5));
  }
  return existsSync(store) ? (JSON.parse(readFileSync(store, 'utf8')) as Tree) : seedTree('local');
}
async function save(t: Tree, note: string) {
  if (store.startsWith('cell:')) {
    const r = await call<{ version: string; bytes: number }>('qtree_put', { name: store.slice(5), tree: t, ifVersion: version, note });
    version = r.version;
    console.error(`saved ${store} ${r.version} (${r.bytes} B gz) — ${note}`);
  } else writeFileSync(store, JSON.stringify(t));
}

interface StreamItem {
  q: string;
  task: 'qa' | 'intent';
  y: string[];
}
const streamFile = process.env.QTREE_STREAM ?? new URL('../static/qtree-stream.json', import.meta.url).pathname;
const toSeen = (x: StreamItem): Seen => ({ q: x.q, y: x.y, out: x.task === 'qa' ? 'answer' : 'label' });

async function main() {
  const t = await load();
  if (cmd === 'train') {
    const stream = JSON.parse(readFileSync(streamFile, 'utf8')) as { train: StreamItem[]; test: StreamItem[] };
    const n = Number(rest[0] ?? 60);
    const from = t.cursor ?? 0;
    const slice = stream.train.slice(from, from + n).map(toSeen);
    let ok = 0;
    let k = 0;
    await train(t, slice, deps, {
      batch: Number(flag('batch', '6')),
      window: Number(flag('window', '30')),
      tokens: () => tokens,
      onStep: (s) => {
        t.cursor = (t.cursor ?? 0) + 1;
        k++;
        if (s.correct) ok++;
        if (process.env.VERBOSE) console.error(`${s.correct ? '✓' : '✗'} ${s.ex.q.slice(0, 60)} → ${s.inf.out}:${s.inf.said} ${s.correct ? '' : `≠ ${s.ex.y[0]}`} ${s.did.join(',')}`);
      },
      onSplit: (r) => console.error(`split ${r.node}: ${r.ok ? `by ${r.chose} → ${r.children?.length}` : `refused — ${r.reason}`} | ${r.gains.slice(0, 4).map((g) => `${g.id} ${g.gain}b×${g.decisive}`).join(' · ')}`),
      onBatch: async (tt) => {
        if (k % 60 < 6) console.error(`step ${tt.step} · window acc ${tt.curve.at(-1) ? Math.round(tt.curve.at(-1)!.acc * 100) : '—'}% · ${JSON.stringify(size(tt))} · ${tokens} tokens`);
        if (k % 120 < 6) await save(tt, `train → step ${tt.step}`);
      },
    });
    console.error(`trained ${k}: prequential ${ok}/${k} · ${tokens} tokens ($${(tokens * 0.042e-6).toFixed(4)})`);
    const ne = Number(flag('eval', '0'));
    if (ne) {
      const tok0 = tokens;
      const run = await evaluate(t, stream.test.slice(0, ne).map(toSeen), deps, { tokens: () => tokens });
      console.error(`held-out ${ne}: ${Math.round(run.acc * 100)}% ${JSON.stringify(run.accBy)} · ${Math.round((tokens - tok0) / ne)} tok/q`);
    }
    await save(t, `train → step ${t.step}`);
    console.log(JSON.stringify({ step: t.step, size: size(t), curve: t.curve.slice(-6), lastEval: t.evals.at(-1) }, null, 1));
  } else if (cmd === 'eval') {
    const stream = JSON.parse(readFileSync(streamFile, 'utf8')) as { test: StreamItem[] };
    const n = Number(rest[0] ?? 120);
    const per: Array<{ q: string; y: string[]; ok: boolean; out: string; said?: string; p: number; why?: string }> = [];
    const run = await evaluate(t, stream.test.slice(0, n).map(toSeen), deps, {
      tokens: () => tokens,
      onItem: (ex, inf, ok) => (per.push({ q: ex.q, y: ex.y, ok, out: inf.out, said: inf.said, p: inf.p, why: inf.why }), process.env.VERBOSE) && console.error(`${ok ? '✓' : '✗'} ${ex.q.slice(0, 60)} → ${inf.out}:${inf.said} ${ok ? '' : `≠ ${ex.y[0]}`} (${inf.why ?? ''})`),
    });
    if (flag('items', '')) writeFileSync(flag('items', ''), JSON.stringify(per));
    await save(t, `eval @ step ${t.step}`);
    console.log(JSON.stringify(run, null, 1));
  } else if (cmd === 'flat') {
    // The control for "does the hierarchy buy anything?": the tree's own label vocabulary and
    // descriptions (or bare names with --bare) as a single flat choice, no routing.
    const stream = JSON.parse(readFileSync(streamFile, 'utf8')) as { test: StreamItem[] };
    const crit: Record<string, string | null> = {};
    for (const l of leaves(t)) {
      if (l.leaf?.kind !== 'pick' || l.leaf.out !== 'label') continue;
      for (const [c, d] of Object.entries(l.leaf.candidates)) crit[c] = rest.includes('--bare') ? null : (crit[c] ?? d ?? null);
    }
    const NONE = '(none)';
    crit[NONE] = 'none of these';
    const labels = Object.keys(crit).length - 1;
    if (labels > 254) throw new Error(`${labels} labels — over one choice's limit`);
    const items = stream.test.filter((x) => x.task === 'intent');
    const question: Questions = { pick: { type: 'choice', instructions: 'Which of these intents does the message express? Choose "(none)" if none fits.', criteria: crit } as Questions[string] };
    const tok0 = tokens;
    const t0 = Date.now();
    const res = await deps.decideMany(items.map((x) => ({ state: { query: x.q }, questions: question })), 'flat');
    const gate = t.params.gate;
    const per = items.map((x, i) => {
      const probs = (res[i]?.pick?.probabilities ?? {}) as Record<string, number>;
      const [top, p] = Object.entries(probs).filter(([c]) => c !== NONE).sort((a, b) => b[1] - a[1])[0] ?? [NONE, 0];
      const abstain = (probs[NONE] ?? 0) >= p || p < gate;
      const oos = x.y[0] === 'oos';
      const ok = oos ? abstain : !abstain && x.y.some((y) => norm(y) === norm(top));
      return { q: x.q, y: x.y, ok, out: abstain ? 'abstain' : 'label', said: abstain ? undefined : top, p };
    });
    const by = (f: (r: (typeof per)[number]) => boolean) => { const r = per.filter(f); return { n: r.length, acc: r.filter((x) => x.ok).length / r.length }; };
    if (flag('out', '')) writeFileSync(flag('out', ''), JSON.stringify(per));
    console.log(JSON.stringify({ labels, bare: rest.includes('--bare'), label: by((r) => r.y[0] !== 'oos'), oos: by((r) => r.y[0] === 'oos'), tokensPerQ: Math.round((tokens - tok0) / items.length), ms: Date.now() - t0 }, null, 1));
    return;
  } else if (cmd === 'ask') {
    console.log(JSON.stringify(await infer(t, rest.join(' '), deps), null, 1));
  } else if (cmd === 'brief') {
    console.log(JSON.stringify(teacherBrief(t), null, 1));
  } else if (cmd === 'ops') {
    const parsed = JSON.parse(readFileSync(rest[0], 'utf8')) as Op[] | { ops: Op[] };
    const ops = Array.isArray(parsed) ? parsed : parsed.ops;
    const rs = await applyOps(t, ops, deps, flag('by', 'teacher') as Origin);
    for (const r of rs) console.error(`${r.ok ? '✓' : '✗'} ${r.op}: ${r.detail}`);
    await save(t, `${flag('by', 'teacher')} ops ×${ops.length}`);
  } else if (cmd === 'reset') {
    const fresh = seedTree(t.name);
    fresh.taught = t.taught;
    await save(fresh, 'reset to seed');
  } else {
    console.error('commands: train <n> | eval <n> | ask <q> | brief | ops <file> | reset');
    process.exit(2);
  }
  console.error(`tokens this run: ${tokens} ($${(tokens * 0.042e-6).toFixed(4)})`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
