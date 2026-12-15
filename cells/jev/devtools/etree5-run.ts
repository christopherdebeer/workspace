// Node driver for experiment 12, round 5 (client/lib/etree5.ts): growing questions by generation.
// Bundle like the other devtools:
//   npx esbuild cells/jev/devtools/etree5-run.ts --bundle --platform=node --format=esm --outfile=/tmp/etree5-run.mjs
// Auth as scripts/cell-sync.mjs: PARC_TOKEN, or a token JSON at PARC_TOKEN_FILE. Jev answers are
// cached per item in --cache dir (shared by concurrent runs; each process appends its own file).
//
//   init <state.json> --arm gold|socratic|corrective|menu     start from round 4's seed program
//   show <state.json>                                         program, train and dev scores
//   failures <state.json> [--n 20]                            training failures + this arm's teacher
//   try <state.json> <candidates.json>                        evaluate ≤3 candidate edit lists; accept by rule
//   menu <state.json>                                         the selection-only control, run to the end
//   eval <state.json> --on train|dev|transfer [--ablate]      (transfer needs ETREE5_ALLOW_TRANSFER=1)
//   prompt <file.txt> --on train|dev|transfer [--failures n]  the single-prompt control
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { UNRES, CONFL, type Deps } from '../client/lib/etree';
import { singleCall, type Case4 } from '../client/lib/etree4';
import {
  sets5, execute, score5, better, bootstrap5, feedback, traceText, applyEdits, bannedFrom, describe5, validateText, DOMAIN_WORDS, MENU, SEED5, Asker,
  type Arm, type Case5, type Edit, type Program, type Score5, type Trace,
} from '../client/lib/etree5';
import type { Answers, Questions } from '../client/lib/types';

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

const { train, dev } = sets5();
const banned = bannedFrom([...train, ...dev]);
function transfer(): { cases: Case4[]; sha: string } {
  if (process.env.ETREE5_ALLOW_TRANSFER !== '1') throw new Error('the transfer set is not available to this run');
  const f = process.env.ETREE_TRANSFER ?? '';
  const raw = readFileSync(f, 'utf8');
  const tj = JSON.parse(raw) as { cases: Array<Omit<Case4, 'domain'>> };
  return { cases: tj.cases.map((c) => ({ ...c, domain: 'contracts' })), sha: createHash('sha256').update(raw).digest('hex').slice(0, 12) };
}

interface Step {
  at: string;
  candidates: Array<{ edits: Edit[]; error?: string; flips?: number; train?: Omit<Score5, 'ok'>; dev?: Omit<Score5, 'ok'>; accepted?: boolean }>;
  accepted: number | null;
}
interface State {
  arm: Arm | 'menu';
  program: Program;
  tries: number;
  maxTries: number;
  steps: Step[];
}
const load = (f: string): State => JSON.parse(readFileSync(f, 'utf8'));
const save = (f: string, s: State) => writeFileSync(f, JSON.stringify(s, null, 1));
const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
const strip = ({ ok: _ok, ...s }: Score5) => s;
const line = (s: Omit<Score5, 'ok'>) => `acc ${pct(s.acc)} · consistent ${pct(s.consistent)} (${s.bases} bases) · overclaim ${pct(s.overclaim)} · underclaim ${pct(s.underclaim)}`;

async function run(P: Program, cases: Case4[], label: string): Promise<{ T: Trace[]; S: Score5 }> {
  const T = await execute(P, cases, A, label);
  return { T, S: score5(cases, T.map((t) => t.said)) };
}

/** Accept the best candidate that flips a training failure and raises dev consistency (then accuracy). */
async function tryCandidates(st: State, cands: Edit[][]): Promise<Step> {
  const cur = await Promise.all([run(st.program, train, 'r5 train'), run(st.program, dev, 'r5 dev')]);
  const step: Step = { at: new Date().toISOString(), candidates: [], accepted: null };
  const evals = await Promise.all(
    cands.map(async (edits) => {
      try {
        if (!Array.isArray(edits) || edits.length < 1 || edits.length > 2) throw new Error('a candidate is a list of 1 or 2 edits');
        const P = applyEdits(st.program, edits, banned);
        const [tr, dv] = await Promise.all([run(P, train, 'r5 train'), run(P, dev, 'r5 dev')]);
        const flips = tr.S.ok.filter((ok, i) => ok && !cur[0].S.ok[i]).length;
        return { edits, P, tr, dv, flips };
      } catch (e) {
        return { edits, error: String((e as Error).message ?? e) };
      }
    }),
  );
  let best: number | null = null;
  evals.forEach((ev, k) => {
    if ('error' in ev) return;
    if (ev.flips! < 1 || !better(ev.dv!.S, cur[1].S)) return;
    if (best === null || better(ev.dv!.S, (evals[best] as { dv: { S: Score5 } }).dv.S)) best = k;
  });
  for (const [k, ev] of evals.entries())
    step.candidates.push('error' in ev ? { edits: ev.edits, error: ev.error } : { edits: ev.edits, flips: ev.flips, train: strip(ev.tr!.S), dev: strip(ev.dv!.S), accepted: k === best });
  step.accepted = best;
  if (best !== null) st.program = (evals[best] as { P: Program }).P;
  console.log(`current: train ${line(cur[0].S)}\n         dev   ${line(cur[1].S)}`);
  for (const [k, c] of step.candidates.entries())
    console.log(
      c.error
        ? `candidate ${k + 1}: rejected — ${c.error}`
        : `candidate ${k + 1}: flips ${c.flips} training failures · train ${line(c.train!)}\n             dev ${line(c.dev!)} ${c.accepted ? '→ ACCEPTED' : c.flips! < 1 ? '→ not accepted (flips no training failure)' : '→ not accepted (dev consistency did not rise)'}`,
    );
  return step;
}

async function main() {
  const cmd = args[0];
  if (cmd === 'init') {
    const arm = flag('arm', '') as State['arm'];
    if (!['gold', 'socratic', 'corrective', 'menu'].includes(arm)) throw new Error('--arm gold|socratic|corrective|menu');
    save(args[1], { arm, program: SEED5, tries: 0, maxTries: 8, steps: [] });
    console.log(`initialised ${args[1]} (${arm}); train ${train.length} cases, dev ${dev.length}`);
    return;
  }
  if (cmd === 'show') {
    const st = load(args[1]);
    const [tr, dv] = await Promise.all([run(st.program, train, 'r5 train'), run(st.program, dev, 'r5 dev')]);
    console.log(`arm ${st.arm} · tries used ${st.tries}/${st.maxTries}\n\nprogram:\n${describe5(st.program)}\n\ntrain ${line(tr.S)}\ndev   ${line(dv.S)}`);
    return;
  }
  if (cmd === 'failures') {
    const st = load(args[1]);
    if (st.arm === 'menu') throw new Error('the menu arm has no teacher');
    const n = Number(flag('n', '20'));
    const { T, S } = await run(st.program, train, 'r5 train');
    // Round-robin over kinds of case so every kind of failure is seen; rotate with each try.
    const fails = (train as Case5[]).map((c, i) => ({ c, t: T[i], i })).filter((x) => !S.ok[x.i]);
    const groups = new Map<string, typeof fails>();
    for (const f of fails) groups.set(`${f.c.family ?? 'lookup'}/${f.c.variant}`, [...(groups.get(`${f.c.family ?? 'lookup'}/${f.c.variant}`) ?? []), f]);
    const gl = [...groups.values()];
    const out: typeof fails = [];
    for (let k = 0; out.length < Math.min(n, fails.length); k++)
      for (const g of gl) if (out.length < n && g.length > k) out.push(g[(k + st.tries * 3) % g.length]);
    console.log(`train ${line(S)} — ${fails.length} failures; showing ${out.length}\n`);
    for (const { c, t } of out) {
      console.log(`## ${c.id.replace(/-(base|change|remove|distractor|conflict|relink|hedge|ambiguous|unlinked|agree|disagree|established|single|none)$/, '')}`);
      console.log(`question: ${c.question}`);
      for (const r of c.records) console.log(`  ${r.id}: ${r.text}`);
      console.log(`options: ${c.options.join(' | ')} | ${UNRES} | ${CONFL}`);
      console.log(`gold: ${c.gold} · said: ${t.said}`);
      console.log(`trace: ${traceText(c, t)}`);
      const fb = feedback(c, t, st.arm);
      if (fb) console.log(`teacher: ${fb}`);
      console.log();
    }
    return;
  }
  if (cmd === 'try') {
    const st = load(args[1]);
    if (st.arm === 'menu') throw new Error('use `menu` for the menu arm');
    if (st.tries >= st.maxTries) throw new Error(`budget spent: ${st.tries}/${st.maxTries} tries`);
    const cands = JSON.parse(readFileSync(args[2], 'utf8')) as Edit[][];
    if (!Array.isArray(cands) || cands.length < 1 || cands.length > 3) throw new Error('candidates.json: a list of 1–3 candidates, each a list of 1–2 edits');
    st.tries++;
    const step = await tryCandidates(st, cands);
    st.steps.push(step);
    save(args[1], st);
    console.log(`\ntries used ${st.tries}/${st.maxTries}${step.accepted !== null ? '\n\nprogram now:\n' + describe5(st.program) : ''}`);
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'replay') {
    // Recovery after a Jev outage: drop steps from --from k on, re-evaluate step k's recorded
    // candidates (they were proposed from valid results), refund the rest. --charge n keeps n
    // tries spent that the proposer wasted on its own account.
    const st = load(args[1]);
    const k = Number(flag('from', '0'));
    if (!(k >= 1 && k <= st.steps.length)) throw new Error('--from k: a step number');
    const lost = st.steps.slice(k - 1);
    if (lost.some((s) => s.accepted !== null)) throw new Error('a step to replay was accepted; re-run that arm from the start instead');
    st.steps = st.steps.slice(0, k - 1);
    st.tries = st.steps.length;
    const cands = lost[0].candidates.map((c) => c.edits);
    st.tries++;
    const step = await tryCandidates(st, cands);
    st.steps.push(step);
    st.tries += Number(flag('charge', '0'));
    save(args[1], st);
    console.log(`\nreplayed step ${k}; refunded ${lost.length - 1 - Number(flag('charge', '0'))} tries; tries used ${st.tries}/${st.maxTries}${step.accepted !== null ? '\n\nprogram now:\n' + describe5(st.program) : ''}`);
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'menu') {
    const st = load(args[1]);
    if (st.arm !== 'menu') throw new Error('not a menu state');
    while (st.tries < st.maxTries) {
      const [tr] = await Promise.all([run(st.program, train, 'r5 train'), run(st.program, dev, 'r5 dev')]);
      const usable = MENU.filter((m) => {
        try {
          applyEdits(st.program, m.edits, banned);
          return true;
        } catch {
          return false;
        }
      });
      // Singles that flip a training failure; pairs if none is accepted.
      const flipsOf = async (edits: Edit[]) => {
        const r = await run(applyEdits(st.program, edits, banned), train, 'r5 train');
        return r.S.ok.filter((ok, i) => ok && !tr.S.ok[i]).length;
      };
      const singles = (await Promise.all(usable.map(async (m) => [m, await flipsOf(m.edits)] as const))).filter(([, f]) => f > 0).map(([m]) => m.edits);
      st.tries++;
      let step = singles.length ? await tryCandidates(st, singles) : null;
      if (!step || step.accepted === null) {
        const pairs: Edit[][] = [];
        for (let a = 0; a < usable.length; a++)
          for (let b = a + 1; b < usable.length; b++) {
            try {
              applyEdits(st.program, [...usable[a].edits, ...usable[b].edits], banned);
              pairs.push([...usable[a].edits, ...usable[b].edits]);
            } catch {
              /* incompatible */
            }
          }
        const pf = (await Promise.all(pairs.map(async (p) => [p, await flipsOf(p)] as const))).filter(([, f]) => f > 0).map(([p]) => p);
        step = pf.length ? await tryCandidates(st, pf) : step;
      }
      if (step) st.steps.push(step);
      save(args[1], st);
      if (!step || step.accepted === null) break;
    }
    console.log(`\nmenu arm frozen after ${st.tries} steps:\n${describe5(st.program)}`);
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'eval') {
    const st = load(args[1]);
    const on = flag('on', 'dev');
    const X = on === 'transfer' ? transfer() : null;
    const cases = on === 'train' ? train : on === 'dev' ? dev : X!.cases;
    const { T, S } = await run(st.program, cases, `r5 ${on}`);
    console.log(`${st.arm} on ${on}${X ? ` (sha ${X.sha})` : ''}: ${line(S)}`);
    const bs = bootstrap5(cases, S.ok);
    console.log(`  90% over bases: acc [${pct(bs.acc[0])}, ${pct(bs.acc[1])}] · consistent [${pct(bs.consistent[0])}, ${pct(bs.consistent[1])}]`);
    const groups = [...new Set(cases.map((c) => `${c.family ?? 'lookup'}/${c.variant}`))].sort();
    for (const g of groups) {
      const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => `${c.family ?? 'lookup'}/${c.variant}` === g);
      console.log(`  ${g.padEnd(38)} n=${String(ix.length).padStart(3)} ${pct(ix.filter(([, i]) => S.ok[i]).length / ix.length)}`);
    }
    if (has('ablate')) {
      const P = st.program;
      const parts: Array<[string, Program]> = [];
      if (P.refForm !== SEED5.refForm) parts.push(['ref → choice', { ...P, refForm: 'choice' }]);
      if (P.refMember !== SEED5.refMember && P.refForm === 'set') parts.push(['ref member → seed text', { ...P, refMember: SEED5.refMember }]);
      if (P.world) parts.push(['− world', (({ world: _w, ...rest }) => rest)(P)]);
      if (P.bears !== SEED5.bears) parts.push(['bears → seed text', { ...P, bears: SEED5.bears }]);
      if (P.answer !== SEED5.answer) parts.push(['answer → seed text', { ...P, answer: SEED5.answer }]);
      for (const c of P.checks) parts.push([`− check ${c.id}`, { ...P, checks: P.checks.filter((x) => x.id !== c.id) }]);
      if (P.combine !== SEED5.combine) parts.push(['combine → commit', { ...P, combine: 'commit' }]);
      parts.push(['seed', SEED5]);
      console.log('\nablations:');
      for (const [name, Q] of parts) {
        const r = await run(Q, cases, `r5 ${on} ablate`);
        console.log(`  ${name.padEnd(28)} ${line(r.S)}`);
        const delta = groups
          .map((g) => {
            const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => `${c.family ?? 'lookup'}/${c.variant}` === g);
            const d = ix.filter(([, i]) => r.S.ok[i]).length - ix.filter(([, i]) => S.ok[i]).length;
            return d ? `${g} ${d > 0 ? '+' : ''}${d}` : '';
          })
          .filter(Boolean);
        if (delta.length) console.log(`      vs learned: ${delta.join(' · ')}`);
      }
    }
    if (has('samples')) for (const [i, c] of cases.entries()) if (!S.ok[i] && i % 3 === 0) console.log(`  ${c.id} gold ${c.gold} said ${T[i].said} | ${traceText(c, T[i])}`);
    if (flag('out', '')) writeFileSync(flag('out', ''), JSON.stringify({ arm: st.arm, on, sha: X?.sha, program: st.program, score: strip(S), ok: S.ok, said: T.map((t) => t.said) }));
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'prompt') {
    const instr = readFileSync(args[1], 'utf8').trim();
    const lower = instr.toLowerCase();
    for (const w of DOMAIN_WORDS) if (new RegExp(`\\b${w}`).test(lower)) throw new Error(`the prompt uses the domain word "${w}" — it must be general`);
    for (const w of banned) if (new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(lower)) throw new Error(`the prompt names "${w}" from the cases`);
    void validateText;
    const on = flag('on', 'train');
    const cases = on === 'train' ? train : on === 'dev' ? dev : transfer().cases;
    const said = await singleCall(cases, deps, instr);
    const S = score5(cases, said);
    console.log(`prompt on ${on}: ${line(S)}`);
    if (on === 'transfer' || has('detail')) {
      for (const g of [...new Set(cases.map((c) => `${c.family ?? 'lookup'}/${c.variant}`))].sort()) {
        const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => `${c.family ?? 'lookup'}/${c.variant}` === g);
        console.log(`  ${g.padEnd(38)} n=${String(ix.length).padStart(3)} ${pct(ix.filter(([, i]) => S.ok[i]).length / ix.length)}`);
      }
      const bs = bootstrap5(cases, S.ok);
      console.log(`  90% over bases: acc [${pct(bs.acc[0])}, ${pct(bs.acc[1])}] · consistent [${pct(bs.consistent[0])}, ${pct(bs.consistent[1])}]`);
    }
    const n = on === 'train' ? Number(flag('failures', '0')) : 0;
    const fails = cases.map((c, i) => ({ c, s: said[i] })).filter((x) => x.s !== x.c.gold);
    for (const f of fails.slice(0, n)) console.log(JSON.stringify({ question: f.c.question, records: f.c.records.map((r) => `${r.id}: ${r.text}`), gold: f.c.gold, said: f.s }));
    console.error(`tokens: ${tokens}`);
    return;
  }
  throw new Error(`unknown command ${cmd}`);
}
main().catch((e) => {
  console.error(String(e?.stack ?? e));
  process.exit(1);
});
