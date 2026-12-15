// Node driver for experiment 12 (client/lib/etree.ts): run the four conditions over the generated
// cases and print the comparison. Bundle like the other devtools (README), e.g.
//   npx esbuild cells/jev/devtools/etree-run.ts --bundle --platform=node --format=esm --outfile=/tmp/etree-run.mjs
// Auth as scripts/cell-sync.mjs: PARC_TOKEN, or a token JSON at PARC_TOKEN_FILE (default /tmp/parc-token.json).
//
//   node etree-run.mjs [--indirect] [--bases 30]  (rounds 1-2)
//   node etree-run.mjs --v3 [--bases 10]                          (round 3: harder evidence, links 0/1/2)
//   node etree-run.mjs --grow [--bases 10] [--test-seed 777001]   (grow checks on rail+meeting, test everywhere)
//   common: [--seed n] [--domains rail,meeting,delivery] [--conds direct,guided,independent,shared] [--out run.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { generate, generate3, run, score, summarise, sharedBase, askChecks, conclude, grow, CONDITIONS, CONDITIONS3, GENOME_IDS, VARIANTS, type Case, type CheckId, type Condition, type DomainName, type Deps, type Scored, type Verdict } from '../client/lib/etree';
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

function table(title: string, cases: Case[], all: Record<string, { rows: Scored[]; tokens: number; calls: number }>) {
  const pct = (x: number | undefined) => (x === undefined ? '    —' : `${Math.round(x * 100)}%`.padStart(5));
  const vs = VARIANTS.filter((v) => cases.some((c) => c.variant === v));
  const groups = [...new Set(cases.map((c) => c.domain))];
  console.log(`\n${title}`);
  console.log(`condition     domain     acc ${vs.map((v) => v.slice(0, 5).padStart(5)).join(' ')}  consist overclm undrclm  tok/case calls`);
  for (const [c, r] of Object.entries(all))
    for (const dn of [...groups, 'all']) {
      const s = summarise(r.rows.filter((x) => dn === 'all' || x.domain === dn));
      console.log(
        `${c.padEnd(13).slice(0, 13)} ${dn.padEnd(9)} ${pct(s.acc)} ${vs.map((v) => pct(s.byVariant[v])).join(' ')}  ${pct(s.consistent).padStart(7)} ${pct(s.overclaim).padStart(7)} ${pct(s.underclaim).padStart(7)}  ${String(Math.round(r.tokens / cases.length)).padStart(8)} ${String(r.calls).padStart(5)}`,
      );
    }
}

async function conditions(cases: Case[], conds: Condition[], extra: Record<string, CheckId[]> = {}) {
  const all: Record<string, { rows: Scored[]; tokens: number; calls: number; verdicts: Verdict[] }> = {};
  for (const c of conds) {
    const t0 = tokens;
    const vs = await run(c, cases, deps);
    all[c] = { rows: score(cases, vs), tokens: tokens - t0, calls: vs[0]?.calls ?? 0, verdicts: vs };
    console.error(`${c}: ${all[c].tokens} tokens`);
  }
  if (Object.keys(extra).length) {
    // Pipelines with chosen checks share one base and one check cache.
    const t0 = tokens;
    const bases = await sharedBase(cases, deps, { refSet: args.includes('--refset') });
    const tBase = tokens - t0;
    const need = [...new Set(Object.values(extra).flat())];
    const cache = await askChecks(cases, bases, need, deps);
    const tChecks = tokens - t0 - tBase;
    for (const [name, checks] of Object.entries(extra)) {
      const vs = cases.map((c, i) => conclude(c, bases[i], checks, cache, i));
      // Tokens: the base plus each chosen check's share of the check calls.
      const share = need.length ? checks.length / need.length : 0;
      all[name] = { rows: score(cases, vs), tokens: Math.round(tBase + tChecks * share), calls: vs[0]?.calls ?? 0, verdicts: vs };
    }
  }
  return all;
}

async function main() {
  const v3 = args.includes('--v3') || args.includes('--grow');
  const domains = flag('domains', 'rail,meeting,delivery').split(',') as DomainName[];
  const seed = Number(flag('seed', v3 ? '20261216' : '20261215'));
  const bases = Number(flag('bases', v3 ? '10' : '30'));
  const out = flag('out', '');

  if (args.includes('--grow')) {
    // Grow on the development domains (one seed), test on every domain at a fresh seed.
    const testSeed = flag('test-seed', '777001');
    const train = generate3(seed, bases, ['rail', 'meeting']);
    const test = generate3(Number(testSeed), bases, domains);
    console.error(`grow: ${train.length} training cases, ${test.length} test cases`);
    const t0 = tokens;
    const refSet = args.includes('--refset');
    const tb = await sharedBase(train, deps, { refSet });
    const cache = await askChecks(train, tb, GENOME_IDS, deps);
    const g = grow(train, tb, cache, { minGain: Number(flag('min-gain', '2')) });
    const r1 = (x: number) => Math.round(x * 1000) / 10;
    console.log(`\ngrowth on ${train.length} training cases (${tokens - t0} tokens):`);
    for (const [k, st] of g.steps.entries())
      console.log(`  step ${k}: acc ${r1(st.acc)}% consistent ${r1(st.consistent)}% → ${st.chose ?? 'stop'}\n    ${st.tried.map((t) => `${t.id}: flips ${t.flips}, acc ${r1(t.acc)}%, cons ${r1(t.consistent)}%${t.accepted ? ' ✓' : ''}`).join('\n    ')}`);
    console.log(`  grown checks: [${g.checks.join(', ')}]`);
    const conds = flag('conds', 'direct,guided,guided+,independent').split(',').filter(Boolean) as Condition[];
    const all = await conditions(test, conds, { shared: [], 'shared+entity': ['entity'], grown: g.checks });
    table(`held-out test (seed ${testSeed}; delivery never seen in growth)`, test, all);
    // Remaining failures of the grown pipeline, for a teacher.
    const fails = all.grown.rows.map((r, i) => ({ r, v: all.grown.verdicts[i], c: test[i] })).filter((x) => !x.r.ok);
    console.log(`\ngrown pipeline failures: ${fails.length}`);
    for (const f of fails.slice(0, 10)) console.log(`  ${f.c.id}: gold ${f.c.gold}, said ${f.v.said} | ${(f.v.established ?? []).join(' · ')}`);
    if (out) writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), growth: g, train: train.length, test, results: all }));
  } else {
    const conds = flag('conds', (v3 ? CONDITIONS3 : CONDITIONS).join(',')).split(',') as Condition[];
    const cases = v3 ? generate3(seed, bases, domains) : generate(seed, bases, domains, { indirect: args.includes('--indirect') });
    const all = await conditions(cases, conds);
    table(`${cases.length} cases`, cases, all);
    if (out) writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), cases, results: all }));
  }
  console.error(`tokens this run: ${tokens} ($${(tokens * 0.042e-6).toFixed(4)})`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
