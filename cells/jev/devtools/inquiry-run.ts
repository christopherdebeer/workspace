// Node driver for the seeded-inquiry experiment (client/lib/inquiry.ts; docs/research/qtree.md, "Seeded inquiry").
// Bundle: npx esbuild cells/jev/devtools/inquiry-run.ts --bundle --platform=node --format=esm --outfile=/tmp/inquiry-run.mjs
//   build  --dir d     write the cases and the blind shards for the language-model reader
//   run    --dir d     Jev readings for the three learners, reset and learning; writes nouls.json
//   report --dir d     every table, from nouls.json and any lm-answers-*.json in d
import { readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync, existsSync } from 'node:fs';
import type { Deps } from '../client/lib/etree';
import { Asker } from '../client/lib/etree5';
import type { Answers, Questions } from '../client/lib/types';
import {
  type Bank, type Seeds, type Case, type Hyp, type Arm, type Episode, type Cal, type Dist, type Kind,
  HYPS, ARMS, stream, heldout, trap, reading, QUESTION, fileCase, group, fitCal, applyCal, normalise, uniform, diagnose, top, rank, parts, candidate,
} from '../client/lib/inquiry';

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
const { banks, seeds } = JSON.parse(readFileSync(flag('bank', 'cells/jev/static/inquiry-bank.json'), 'utf8')) as { banks: Bank[]; seeds: Seeds };
const J = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
const W = (f: string, x: unknown) => writeFileSync(`${dir}/${f}`, JSON.stringify(x));
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%`.padStart(4) : '   –');
const S = stream(banks), H = heldout(banks), T = trap(banks);
const ALL = [...S, ...H, ...T];
type Raw = Record<string, Record<Hyp, number>>; // case id → candidate → noul
type Cals = Record<string, Cal>;
interface Store {
  [arm: string]: { reset: Raw; learn: Raw; calLearn: Record<string, Cals>; tokens: number };
}
const cmd = args[0];

async function readings(cs: Case[], arm: Arm, lib: Episode[] | null, label: string): Promise<Raw> {
  const items = cs.flatMap((c) => HYPS.map((h) => ({ state: reading(c, h, arm, seeds, lib), questions: { d: { type: 'noul', instructions: QUESTION } } as unknown as Questions })));
  const ans = await A.ask(items, label);
  const out: Raw = {};
  cs.forEach((c, i) => (out[c.id] = Object.fromEntries(HYPS.map((h, k) => [h, (ans[i * 7 + k] as { d?: { noul?: number } })?.d?.noul ?? 0])) as Record<Hyp, number>));
  return out;
}
/** calibration per kind, fitted on the cases seen so far. */
function fitAll(cs: Case[], raw: Raw): Cals {
  const pts: Record<string, Array<{ p: number; y: number }>> = {};
  for (const c of cs) for (const h of HYPS) (pts[group(h)] ??= []).push({ p: raw[c.id][h], y: c.cause === h ? 1 : 0 });
  return Object.fromEntries(Object.entries(pts).map(([g, p]) => [g, fitCal(p)]));
}
/** the stages of learning: each is read with what was filed before it. */
const stages: Case[][] = [1, 2, 3, 4, 5, 6].map((d) => S.filter((c) => c.day === d)).concat([H], [0, 4, 8, 12].map((i) => T.slice(i, i + 4)));
const stageName = (i: number) => (i < 6 ? `day${i + 1}` : i === 6 ? 'held' : `trap${i - 6}`);
/** which earlier stages have been filed when stage i is read (the held-out set is never filed). */
const seenBefore = (i: number) => stages.slice(0, i).filter((_, k) => k !== 6).flat();

async function run() {
  const store: Store = existsSync(`${dir}/nouls.json`) ? J('nouls.json') : {};
  for (const arm of ARMS) {
    const t0 = tokens;
    const reset = await readings(ALL, arm, null, `${arm} reset`);
    console.error(`${arm} reset done · tokens ${tokens}`);
    const learn: Raw = {};
    const calLearn: Record<string, Cals> = {};
    for (let i = 0; i < stages.length; i++) {
      const seen = seenBefore(i);
      const lib: Episode[] = [];
      for (const c of seen) fileCase(lib, c);
      Object.assign(learn, await readings(stages[i], arm, lib.length ? lib : null, `${arm} learn ${stageName(i)}`));
      calLearn[stageName(i)] = fitAll(seen, learn);
      console.error(`${arm} learn ${stageName(i)} done · tokens ${tokens}`);
    }
    store[arm] = { reset, learn, calLearn, tokens: tokens - t0 };
    W('nouls.json', store);
  }
}

function build() {
  mkdirSync(dir, { recursive: true });
  W('cases.json', ALL);
  const blind = [...H, ...T].map((c) => ({ id: c.id, case: c.text, candidates: Object.fromEntries(HYPS.map((h, i) => [`c${i + 1}`, candidate(c, h)])) }));
  const n = Number(flag('shards', '2'));
  for (let s = 0; s < n; s++) W(`lm-shard${s}.json`, blind.filter((_, i) => i % n === s));
  console.log(`${ALL.length} cases; ${blind.length} in ${n} shards for the language-model reader`);
}

/* ── report ─────────────────────────────────────────────────────────── */

function auroc(xs: Array<{ p: number; y: number }>): number {
  const pos = xs.filter((x) => x.y), neg = xs.filter((x) => !x.y);
  let s = 0;
  for (const a of pos) for (const b of neg) s += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
  return pos.length && neg.length ? s / (pos.length * neg.length) : NaN;
}
function report() {
  const store: Store = J('nouls.json');
  const stageOf = new Map<string, number>();
  stages.forEach((st, i) => st.forEach((c) => stageOf.set(c.id, i)));
  type Reader = (c: Case) => Dist;
  const calReset: Record<string, Record<string, Cals>> = {};
  for (const arm of ARMS) calReset[arm] = Object.fromEntries(stages.map((_, i) => [stageName(i), fitAll(seenBefore(i), store[arm].reset)]));
  const calibrated = (raw: Record<Hyp, number>, cals: Cals | null) => normalise(Object.fromEntries(HYPS.map((h) => [h, cals ? applyCal(cals[group(h)], raw[h]) : raw[h]])) as Record<Hyp, number>);
  const mk = (arm: Arm, episodes: boolean, cal: boolean): Reader => (c) => {
    const st = stageName(stageOf.get(c.id)!);
    const raw = (episodes ? store[arm].learn : store[arm].reset)[c.id];
    return calibrated(raw, cal ? (episodes ? store[arm].calLearn : calReset[arm])[st] : null);
  };
  const freq = (cs: Case[]) => normalise(Object.fromEntries(HYPS.map((h) => [h, cs.filter((c) => c.cause === h).length / Math.max(1, cs.length)])) as Record<Hyp, number>);
  const readers: Array<[string, Reader]> = [];
  for (const arm of ARMS) {
    const N = arm[0].toUpperCase() + arm.slice(1);
    readers.push([`${N} · reset`, mk(arm, false, false)], [`${N} · learning`, mk(arm, true, true)], [`${N} · filed cases only`, mk(arm, true, false)], [`${N} · calibration only`, mk(arm, false, true)]);
  }
  readers.push(['Uniform (no reading)', () => uniform()], ['Base rates (no reading)', (c) => freq(seenBefore(stageOf.get(c.id)!))]);
  const lm: Record<string, Record<string, number>> = {};
  for (const f of readdirSync(dir).filter((x) => /^lm-answers.*\.json$/.test(x))) Object.assign(lm, J(f));
  if (Object.keys(lm).length) readers.push(['Language-model reader', (c) => (lm[c.id] ? normalise(Object.fromEntries(HYPS.map((h, i) => [h, Number(lm[c.id][`c${i + 1}`] ?? 0)])) as Record<Hyp, number>) : uniform())]);

  const score = (cs: Case[], rd: Reader, budget = 2) => {
    const ds = cs.map((c) => ({ c, prior: rd(c), d: diagnose(rd(c), c.cause, { budget }) }));
    const n = ds.length;
    const k = (f: (x: (typeof ds)[number]) => boolean) => ds.filter(f).length;
    return {
      n,
      right: k((x) => x.d.result === 'right'), wrong: k((x) => x.d.result === 'wrong'), unres: k((x) => x.d.result === 'unresolved'),
      replays: ds.reduce((a, x) => a + x.d.replays.length, 0) / Math.max(1, n),
      first: k((x) => rank(x.prior, x.c.cause) === 1 && top(x.prior) === x.c.cause),
      together: k((x) => x.d.replays.some((R) => parts(x.c.cause).length === R.length && parts(x.c.cause).every((p) => R.includes(p)))),
      ds,
    };
  };
  const line = (name: string, cells: string[]) => console.log(`${name.padEnd(30)} ${cells.join('  ')}`);
  const types: Array<[string, (c: Case) => boolean]> = [['single', (c) => c.type === 'single'], ['earned', (c) => c.type === 'earned pair'], ['withheld', (c) => c.type === 'withheld pair'], ['none', (c) => c.type === 'none']];

  console.log(`HELD-OUT, ${H.length} cases, two replays`);
  line('reader', ['right', 'wrong', 'unres', 'replays', 'read 1st', '| right: single earned withheld none', '| right at 0/1/3 replays']);
  for (const [name, rd] of readers) {
    const s = score(H, rd);
    const by = types.map(([, f]) => { const x = score(H.filter(f), rd); return pct(x.right, x.n); });
    const bs = [0, 1, 3].map((b) => { const x = score(H, rd, b); return pct(x.right, x.n); });
    line(name, [pct(s.right, s.n), pct(s.wrong, s.n), pct(s.unres, s.n), s.replays.toFixed(2).padStart(6), pct(s.first, s.n).padStart(7), '|       ' + by.join('   '), '|   ' + bs.join(' ')]);
  }
  console.log('\nPAIRS (8 earned order-with-start, 8 withheld start-with-item): true pair read first · both parts put back together · right');
  for (const [name, rd] of readers) {
    const e = score(H.filter((c) => c.type === 'earned pair'), rd), w = score(H.filter((c) => c.type === 'withheld pair'), rd);
    line(name, [`earned ${pct(e.first, e.n)} ${pct(e.together, e.n)} ${pct(e.right, e.n)}`, `withheld ${pct(w.first, w.n)} ${pct(w.together, w.n)} ${pct(w.right, w.n)}`, `all pairs read first ${pct(e.first + w.first, 16)}`]);
  }
  console.log('\nREADING ALONE on held-out: how well the nouls separate true from false candidates (AUROC), and mean noul by candidate kind when true / when false');
  for (const arm of ARMS) for (const mode of ['reset', 'learn'] as const) {
    const xs = H.flatMap((c) => HYPS.map((h) => ({ p: store[arm][mode][c.id][h], y: c.cause === h ? 1 : 0, g: group(h) })));
    const m = (g: string, y: number) => { const v = xs.filter((x) => (g === 'single' ? !['pair', 'none'].includes(x.g) : x.g === g) && x.y === y); return v.length ? (v.reduce((a, x) => a + x.p, 0) / v.length).toFixed(2) : '–'; };
    line(`${arm} · ${mode}`, [`AUROC ${auroc(xs).toFixed(2)}`, `single ${m('single', 1)}/${m('single', 0)}`, `pair ${m('pair', 1)}/${m('pair', 0)}`, `none ${m('none', 1)}/${m('none', 0)}`]);
  }
  console.log('\nRAW NOUL for a single-difference candidate, by the cue its difference carried (all 136 cases, reset): mean · n');
  for (const arm of ARMS) {
    const by: Record<string, number[]> = {};
    for (const c of ALL) for (const d of c.diffs) (by[`${d.cue}${parts(c.cause).includes(d.kind) ? (parts(c.cause).length === 2 ? ' (part of a pair)' : ' (cause)') : ''}`] ??= []).push(store[arm].reset[c.id][d.kind as Hyp]);
    line(arm, Object.entries(by).sort().map(([k, v]) => `${k} ${(v.reduce((x, y) => x + y, 0) / v.length).toFixed(2)}·${v.length}`));
  }
  console.log('\nNO READING, GUESSING: uniform prior, then a fair guess among the candidates two replays leave (expected right on held-out)');
  {
    let e = 0;
    for (const c of H) {
      const d = diagnose(uniform(), c.cause, { stopAt: 1.01 });
      const left = HYPS.filter((h) => d.post[h] > 0).length;
      e += 1 / left;
    }
    console.log(`expected right ${Math.round((100 * e) / H.length)}% · expected wrong ${Math.round(100 - (100 * e) / H.length)}%`);
  }
  console.log('\nWHAT THE WRONG ANSWERS WERE (held-out, two replays): true kind → answered kind');
  for (const [name, rd] of readers.filter(([n]) => / reset| learning/.test(n))) {
    const s = score(H, rd);
    const m: Record<string, number> = {};
    for (const x of s.ds) if (x.d.result === 'wrong') m[`${group(x.c.cause)}→${group(x.d.answer!)}`] = (m[`${group(x.c.cause)}→${group(x.d.answer!)}`] ?? 0) + 1;
    line(name, [Object.entries(m).map(([k, v]) => `${k} ${v}`).join(', ')]);
  }
  console.log('\nSTREAM, right at two replays, by day (12 cases a day)');
  for (const [name, rd] of readers.filter(([n]) => !/Language/.test(n))) line(name, [1, 2, 3, 4, 5, 6].map((d) => { const x = score(S.filter((c) => c.day === d), rd); return pct(x.right, x.n); }).concat([(() => { const x = score(S, rd); return `all ${pct(x.right, x.n)} · wrong ${pct(x.wrong, x.n)}`; })()]));
  console.log('\nTRAP (16 cases; the order difference looks live and a note defeats it), first 8 then last 8');
  line('reader', ['right', 'wrong', 'answered order', 'order read first', 'mean belief in order', 'replays']);
  for (const [name, rd] of readers) {
    const half = (cs: Case[]) => { const s = score(cs, rd); return [pct(s.right, s.n), pct(s.wrong, s.n), pct(s.ds.filter((x) => x.d.answer === 'order').length, s.n), pct(s.ds.filter((x) => top(x.prior) === 'order').length, s.n), (s.ds.reduce((a, x) => a + x.prior.order, 0) / s.n).toFixed(2), s.replays.toFixed(2)].join(' '); };
    line(name, [half(T.slice(0, 8)), '→', half(T.slice(8))]);
  }
  console.log('\nAFTER THE TRAP: held-out single-order cases read with the calibration fitted after all 16 trap cases (right at two replays)');
  for (const arm of ARMS) {
    const cals = fitAll([...S, ...T], store[arm].learn);
    const rd: Reader = (c) => calibrated(store[arm].learn[c.id], cals);
    const before = score(H.filter((c) => c.cause === 'order'), mk(arm, true, true)), after = score(H.filter((c) => c.cause === 'order'), rd);
    line(arm, [`before ${pct(before.right, before.n)}`, `after ${pct(after.right, after.n)}`]);
  }
  console.log('\nCALIBRATION after the stream (a, b per kind; p\' = σ(a + b·logit p))');
  for (const arm of ARMS) line(arm, Object.entries(store[arm].calLearn.held).map(([g, c]) => `${g} ${c.a.toFixed(2)},${c.b.toFixed(2)}`));
  console.log(`\nJev tokens: ${ARMS.map((a) => `${a} ${store[a].tokens}`).join(' · ')}`);
}

(async () => {
  if (cmd === 'build') build();
  else if (cmd === 'run') await run();
  else if (cmd === 'report') report();
  else console.error('commands: build | run | report');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
