// Node driver for experiment A: sets of questions (client/lib/qsets.ts; docs/research/qtree.md).
// Bundle: npx esbuild cells/jev/devtools/qsets-run.ts --bundle --platform=node --format=esm --outfile=/tmp/qsets-run.mjs
//   run    --dir d     A1 (48 built trials) and A2 (experiment B's held-out worlds), every Jev policy
//   report --dir d     tables from results.json
import { readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync, existsSync } from 'node:fs';
import type { Deps } from '../client/lib/etree';
import { Asker } from '../client/lib/etree5';
import type { Answers, Questions } from '../client/lib/types';
import { type Skin, heldout } from '../client/lib/qops';
import { type Trial, type Policy, type Q, type A as Ans, type AskMany, type Score, type TrialType, trialsA1, trialsA2, PLANNERS, POSTHOC, run, oraclePlan, perfectContrastPlan, randomSetCredit, truth, SOLVABLE } from '../client/lib/qsets';

declare const process: { argv: string[]; env: Record<string, string | undefined>; pid: number; exit(n: number): never };
const args = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const has = (name: string) => args.includes(`--${name}`);
const token = process.env.PARC_TOKEN ?? JSON.parse(readFileSync(process.env.PARC_TOKEN_FILE ?? '/tmp/parc-token.json', 'utf8')).access_token;

let tokens = 0;
async function call<T>(tool: string, input: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let text = '';
    try {
      const res = await fetch('https://parc.land/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'act', arguments: { target: `@c15r/jev.${tool}`, input } } }),
      });
      const rpc = (await res.json()) as { result?: { content?: Array<{ text?: string }>; isError?: boolean } };
      text = rpc.result?.content?.[0]?.text ?? '';
      let body: T & { error?: string; usage?: { input_tokens?: number } };
      try {
        body = JSON.parse(text);
      } catch {
        body = { error: text } as T & { error: string };
      }
      if (rpc.result?.isError || body.error) throw new Error(text);
      tokens += body.usage?.input_tokens ?? 0;
      return body;
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      if (attempt < 5 && /HTTP 5\d\d|timeout|ECONN|429|fetch failed|socket|JSON/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
        continue;
      }
      throw new Error(`${tool}: ${msg.slice(0, 300)}`);
    }
  }
}
const deps: Deps = {
  async decideMany(items: Array<{ state: unknown; questions: Questions }>) {
    const out: Array<Answers | null> = new Array(items.length).fill(null);
    const groups: number[][] = [];
    for (let i = 0; i < items.length; i += 40) groups.push(items.slice(i, i + 40).map((_, k) => i + k));
    for (let g = 0; g < groups.length; g += 4)
      await Promise.all(
        groups.slice(g, g + 4).map(async (grp) => {
          // Per-item errors: rate limits and server errors are retried with backoff; anything else
          // (e.g. HTTP 402, out of credit) stops the run — scored as silence it reads as "no" to
          // every question, which is how round 5's first run lost tries.
          let todo = grp;
          for (let attempt = 0; todo.length; attempt++) {
            const r = await call<{ results: Array<{ id: number; answers?: Answers; error?: string }> }>('decide_many', { items: todo.map((i) => ({ id: i, ...items[i] })), concurrency: 12 });
            const failed: number[] = [];
            for (const x of r.results ?? []) {
              if (x.answers && !x.error) out[x.id] = x.answers;
              else if (attempt < 6 && /429|HTTP 5\d\d|timeout|ECONN/i.test(x.error ?? '')) failed.push(x.id);
              else throw new Error(`Jev item failed: ${x.error ?? 'no answers'}`);
            }
            const missing = todo.filter((i) => !out[i] && !failed.includes(i));
            if (missing.length) throw new Error('Jev item failed: no result returned');
            todo = failed;
            if (todo.length) await new Promise((res) => setTimeout(res, 4000 * 2 ** attempt + Math.random() * 2000));
          }
        }),
      );
    return out;
  },
};

// Item cache shared across processes.
const cacheDir = flag('cache', '/tmp/etree5-cache');
mkdirSync(cacheDir, { recursive: true });
const cache = new Map<string, Answers>();
for (const f of readdirSync(cacheDir).filter((f) => f.endsWith('.jsonl')))
  for (const line of readFileSync(`${cacheDir}/${f}`, 'utf8').split('\n'))
    if (line) {
      try {
        const [k, a] = JSON.parse(line);
        cache.set(k, a);
      } catch {
        /* torn line from a concurrent writer */
      }
    }
const mine = `${cacheDir}/${process.pid}-${Date.now()}.jsonl`;
const A = new Asker(deps, cache, (k, a) => appendFileSync(mine, JSON.stringify([k, a]) + '\n'));



const dir = flag('dir', '.');
const skins = (JSON.parse(readFileSync(flag('skins', 'cells/jev/static/qops-skins.json'), 'utf8')) as { skins: Skin[] }).skins;
const J = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
const W = (f: string, x: unknown) => writeFileSync(`${dir}/${f}`, JSON.stringify(x));
const pct = (x: number) => `${Math.round(100 * x)}%`.padStart(4);
const A1 = trialsA1(skins), A2 = trialsA2(heldout(skins), skins);
const skinOf = (t: Trial) => skins.find((s) => s.id === t.skin)!;
const POL: Policy[] = ['one at a time', 'batch', 'whole sets', 'single contrasts', 'cells'];
interface Row extends Score {
  calls: number;
  witness?: [number, number] | null;
  notes?: Record<string, unknown>;
}
type Results = Record<string, Record<string, Row>>; // trial → policy → row

async function runAll(file = 'results.json', planners: Record<string, (t: Trial, sk: Skin, ask: AskMany) => Promise<import('../client/lib/qsets').Plan>> = PLANNERS) {
  mkdirSync(dir, { recursive: true });
  const res: Results = existsSync(`${dir}/${file}`) ? J(file) : {};
  const todo: Array<[Trial, string]> = [];
  for (const t of [...A1, ...A2]) for (const p of Object.keys(planners)) if (!(t.id.startsWith('a2-') && p === 'whole sets') && !res[t.id]?.[p]) todo.push([t, p]);
  let done = 0;
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async ([t, p]) => {
        let calls = 0;
        const ask: AskMany = async (qs: Q[], label: string) => {
          calls += qs.length;
          const a = await A.ask(qs.map((q) => ({ state: q.state, questions: { d: { type: q.type, instructions: q.instructions, ...(q.criteria ? { criteria: q.criteria } : {}) } } as unknown as Questions })), `${p}:${label}`);
          return a.map((x) => ((x as { d?: Ans }).d ?? {}) as Ans);
        };
        const plan = await planners[p](t, skinOf(t), ask);
        const s = await run(t, skinOf(t), plan, ask);
        (res[t.id] ??= {})[p] = { ...s, calls, witness: plan.witness, notes: plan.notes };
      }),
    );
    done += Math.min(6, todo.length - i);
    W(file, res);
    console.error(`${done}/${todo.length} · tokens ${tokens}`);
  }
  W('trials.json', [...A1, ...A2]);
  console.error(`done · tokens ${tokens}`);
}

async function report() {
  const res: Results = J('results.json');
  const ref: Record<string, Record<string, Score>> = {};
  for (const t of [...A1, ...A2]) {
    ref[t.id] = { 'exact search, true table': await run(t, skinOf(t), oraclePlan(t), null), 'contrast rule, perfect reader': await run(t, skinOf(t), perfectContrastPlan(t), null) };
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  const line = (name: string, cells: string[]) => console.log(`${name.padEnd(32)} ${cells.join('  ')}`);
  const table = (title: string, T: Trial[], types: TrialType[], pols: Policy[]) => {
    console.log(`\n${title}`);
    line('policy', [...types.map((x) => x.slice(0, 9).padStart(9)), '| solvable', 'declare ok', '| obs spent', 'Jev calls']);
    const rows: Array<[string, (t: Trial) => Score | undefined, ((t: Trial) => number) | null]> = [
      ...pols.map((p): [string, (t: Trial) => Score | undefined, (t: Trial) => number] => [p, (t) => res[t.id]?.[p], (t) => res[t.id]?.[p]?.calls ?? 0]),
      ['contrast rule, perfect reader', (t) => ref[t.id]['contrast rule, perfect reader'], null],
      ['exact search, true table', (t) => ref[t.id]['exact search, true table'], null],
    ];
    for (const [name, get, calls] of rows) {
      const by = types.map((ty) => mean(T.filter((t) => t.type === ty).map((t) => get(t)?.credit ?? 0)));
      const solv = T.filter((t) => SOLVABLE.includes(t.type)), decl = T.filter((t) => !SOLVABLE.includes(t.type));
      line(name, [...by.map((x) => pct(x).padStart(9)), '|   ' + pct(mean(solv.map((t) => get(t)?.credit ?? 0))), '     ' + (decl.length ? pct(mean(decl.map((t) => get(t)?.credit ?? 0))) : '   –'), '|    ' + mean(solv.map((t) => get(t)?.spent ?? 0)).toFixed(2), calls ? String(Math.round(mean(T.map(calls)))).padStart(8) : '']);
    }
    line('random set of the budget’s size', types.map((ty) => pct(mean(T.filter((t) => t.type === ty).map(randomSetCredit))).padStart(9)));
    console.log('declarations made (cannot / over), false declarations on solvable trials, valid witnesses among "cannot know" trials');
    for (const p of pols) {
      const g = (f: (t: Trial, r: Row) => boolean) => T.filter((t) => res[t.id]?.[p] && f(t, res[t.id][p])).length;
      const cn = T.filter((t) => truth(t).kind === 'cannot').length;
      line(p, [`cannot ${g((_, r) => r.declared === 'cannot')}`, `over ${g((_, r) => r.declared === 'over')}`, `false on solvable ${g((t, r) => SOLVABLE.includes(t.type) && !!r.declared)}/${T.filter((t) => SOLVABLE.includes(t.type)).length}`, `valid witness ${g((t, r) => truth(t).kind === 'cannot' && r.witnessValid === true)}/${cn}`]);
    }
    console.log('final answer from the observations made, solvable trials (right / wrong / says it cannot tell)');
    for (const p of pols) {
      const solv = T.filter((t) => SOLVABLE.includes(t.type) && res[t.id]?.[p]);
      line(p, [pct(mean(solv.map((t) => res[t.id][p].final.right))), pct(mean(solv.map((t) => res[t.id][p].final.wrong))), pct(mean(solv.map((t) => res[t.id][p].final.abstain)))]);
    }
  };
  table('A1: 48 built trials (credit: share of cases settled, or a correct declaration)', A1, ['single', 'complementary', 'duplicate', 'adaptive', 'cannot', 'over'], POL);
  table('A2: experiment B’s held-out worlds (24 solvable, 6 with no answer), budget four', A2, ['b-world', 'b-control'], POL.filter((p) => p !== 'whole sets'));
  console.log('\nA2 by policy: worlds where the observations chosen settle every case');
  for (const p of POL.filter((x) => x !== 'whole sets')) line(p, [`${A2.filter((t) => t.type === 'b-world' && res[t.id]?.[p]?.credit === 1).length}/24 fully settled`, `mean observations ${mean(A2.filter((t) => t.type === 'b-world').map((t) => res[t.id]?.[p]?.spent ?? 0)).toFixed(2)}`]);
  if (existsSync(`${dir}/posthoc.json`)) {
    const ph: Results = J('posthoc.json');
    for (const t of [...A1, ...A2]) {
      Object.assign((res[t.id] ??= {}), ph[t.id] ?? {});
      ref[t.id]['contrast rule, perfect reader'] = await run(t, skinOf(t), perfectContrastPlan(t, 7, 1e9), null);
    }
    const PH = Object.keys(POSTHOC) as Policy[];
    console.log('\n\nPOST HOC (not pre-registered). The "contrast rule, perfect reader" rows below use every contrast.');
    table('A1 post hoc', A1, ['single', 'complementary', 'duplicate', 'adaptive', 'cannot', 'over'], PH);
    table('A2 post hoc', A2, ['b-world', 'b-control'], PH);
    for (const p of PH) line(p, [`${A2.filter((t) => t.type === 'b-world' && res[t.id]?.[p]?.credit === 1).length}/24 fully settled on A2`]);
  }
  console.log('\nA1 what was chosen on complementary and duplicate trials');
  for (const p of ['batch', 'whole sets', 'single contrasts'] as Policy[]) for (const ty of ['complementary', 'duplicate'] as TrialType[]) line(`${p} · ${ty}`, [A1.filter((t) => t.type === ty).map((t) => { const r = res[t.id]?.[p]; return r?.declared ? `(${r.declared})` : `${((r?.notes?.chosen as string[]) ?? []).length}obs:${pct(r?.credit ?? 0).trim()}`; }).join(' ')]);
}

(async () => {
  if (args[0] === 'run') await runAll();
  else if (args[0] === 'posthoc') await runAll('posthoc.json', POSTHOC);
  else if (args[0] === 'report') await report();
  else console.error('commands: run | report');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
