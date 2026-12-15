// Node driver for experiment 12 (client/lib/etree.ts): run the four conditions over the generated
// cases and print the comparison. Bundle like the other devtools (README), e.g.
//   npx esbuild cells/jev/devtools/etree-run.ts --bundle --platform=node --format=esm --outfile=/tmp/etree-run.mjs
// Auth as scripts/cell-sync.mjs: PARC_TOKEN, or a token JSON at PARC_TOKEN_FILE (default /tmp/parc-token.json).
//
//   node etree-run.mjs [--indirect] [--bases 30] [--domains rail,meeting,delivery] [--conds direct,guided,independent,shared] [--out run.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { generate, run, score, summarise, CONDITIONS, type Condition, type DomainName, type Deps, type Scored } from '../client/lib/etree';
import type { Answers, Questions } from '../client/lib/types';

declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(n: number): never };
const args = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const token = process.env.PARC_TOKEN ?? JSON.parse(readFileSync(process.env.PARC_TOKEN_FILE ?? '/tmp/parc-token.json', 'utf8')).access_token;

let tokens = 0;
async function call<T>(tool: string, input: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://parc.land/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'act', arguments: { target: `@c15r/jev.${tool}`, input } } }),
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
      if (attempt < 4 && /HTTP 5\d\d|timeout|ECONN|429/i.test(text)) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      throw new Error(`${tool}: ${text.slice(0, 300)}`);
    }
    tokens += body.usage?.input_tokens ?? 0;
    return body;
  }
}
const deps: Deps = {
  async decideMany(items: Array<{ state: unknown; questions: Questions }>) {
    const out: Array<Answers | null> = new Array(items.length).fill(null);
    const groups: number[][] = [];
    for (let i = 0; i < items.length; i += 40) groups.push(items.slice(i, i + 40).map((_, k) => i + k));
    // A few groups at a time: decide_many already fans out inside the cell.
    for (let g = 0; g < groups.length; g += 6)
      await Promise.all(
        groups.slice(g, g + 6).map(async (grp) => {
          const r = await call<{ results: Array<{ id: number; answers?: Answers }> }>('decide_many', { items: grp.map((i) => ({ id: i, ...items[i] })), concurrency: 24 });
          for (const x of r.results ?? []) if (x.answers) out[x.id] = x.answers;
        }),
      );
    return out;
  },
};

async function main() {
  const domains = flag('domains', 'rail,meeting,delivery').split(',') as DomainName[];
  const conds = flag('conds', CONDITIONS.join(',')).split(',') as Condition[];
  const cases = generate(Number(flag('seed', '20261215')), Number(flag('bases', '30')), domains, { indirect: args.includes('--indirect') });
  const all: Record<string, { rows: Scored[]; tokens: number; calls: number; established?: string[][] }> = {};
  for (const c of conds) {
    const t0 = tokens;
    const vs = await run(c, cases, deps);
    all[c] = { rows: score(cases, vs), tokens: tokens - t0, calls: vs[0]?.calls ?? 0, established: vs.map((v) => v.established ?? []) };
    console.error(`${c}: ${all[c].tokens} tokens`);
  }
  const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
  console.log('condition    domain    acc  base change remove distr confl relnk  consistent overclaim underclaim  tok/case calls');
  for (const c of conds)
    for (const dn of [...domains, 'all'] as Array<DomainName | 'all'>) {
      const rows = all[c].rows.filter((r) => dn === 'all' || r.domain === dn);
      const s = summarise(rows);
      const b = s.byVariant;
      console.log(
        `${c.padEnd(12).slice(0, 12)} ${dn.padEnd(8)} ${pct(s.acc)} ${pct(b.base)} ${pct(b.change)} ${pct(b.remove)} ${pct(b.distractor)} ${pct(b.conflict)} ${args.includes('--indirect') ? pct(b.relink) : '    —'}  ${pct(s.consistent).padStart(10)} ${pct(s.overclaim).padStart(9)} ${pct(s.underclaim).padStart(10)}  ${String(Math.round(all[c].tokens / cases.length)).padStart(8)} ${String(all[c].calls).padStart(5)}`,
      );
    }
  if (flag('out', '')) writeFileSync(flag('out', ''), JSON.stringify({ at: new Date().toISOString(), cases, results: all }));
  console.error(`tokens this run: ${tokens} ($${(tokens * 0.042e-6).toFixed(4)})`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
