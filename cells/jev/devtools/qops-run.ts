// Node driver for the reopened programme: operations on questions (client/lib/qops.ts).
// Bundle: npx esbuild cells/jev/devtools/qops-run.ts --bundle --platform=node --format=esm --outfile=/tmp/qops-run.mjs
//   diag-build --dir d            build the diagnostic items and the blind shards for the language-model control
//   diag-jev --dir d              Jev direct and Jev compose on the diagnostic items
//   diag-score --dir d            per-relation tables for every arm present in d
//   o2 --dir d                    outcome 2: every Jev arm and the code baselines; writes the language-model shards
//   o2-llm --dir d                score the language model's one-go constructions
import { readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync, existsSync } from 'node:fs';
import type { Deps } from '../client/lib/etree';
import { Asker } from '../client/lib/etree5';
import type { Answers, Questions } from '../client/lib/types';
import {
  type Skin, type Instance, type DiagItem, type World2, type Promo, type Expr, type Outcome, type Ask1, type JevRun,
  instances, diagItems, DIAG_PROMPT, text, answers, NA, settlesS, equivalentS, informativeS, constant,
  stream, heldout, held, promote, givenPromos, promoText, runJev, runRandom, runEnum, runGreedy, rng,
  obs, fit, correct, key, size, legal, evalE, form, leaves,
  type Promo2, type ParRun, runJevParallel, runRandomParallel, promote2, held2, recordUse, promoText2, retired, subs,
} from '../client/lib/qops';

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
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%`.padStart(4) : '   –');
const J = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
const W = (f: string, x: unknown) => writeFileSync(`${dir}/${f}`, JSON.stringify(x));

/* ── outcome 1 ──────────────────────────────────────────────────────── */

interface Rendered {
  id: string;
  rel: string;
  situations: Record<string, string>;
  A?: string;
  B?: string;
  C?: string;
  target?: string;
  known?: Array<{ question: string; answer: string }>;
  options?: Record<string, string>;
}
function diag() {
  const I = instances(skins.slice(0, 3));
  const items = diagItems(I);
  const by = new Map(I.map((x) => [x.id, x]));
  const sk = (i: Instance) => skins.find((s) => s.id === i.skin)!;
  const q = (X: Instance, r: { i: number; p: number }) => text(X.cat[r.i].e, sk(X), r.p);
  const render = (it: DiagItem): Rendered => {
    const X = by.get(it.inst)!;
    const situations = Object.fromEntries(X.sit.map((s, i) => [`s${i + 1}`, s]));
    if (it.rel === 'next')
      return {
        id: it.id, rel: it.rel, situations, target: q(X, it.target!), known: it.known!.map((k) => ({ question: q(X, k), answer: k.a === NA ? 'not applicable' : k.a })),
        options: { ...Object.fromEntries(it.qs.map((r, i) => [`q${i + 1}`, q(X, r)])), settled: 'none is needed: the target is already settled by what is known', none: 'none of these could change what we can conclude about the target' },
      };
    const [a, b, c] = it.qs.map((r) => q(X, r));
    return { id: it.id, rel: it.rel, situations, A: a, B: b, ...(c ? { C: c } : {}) };
  };
  return { I, items, by, sk, q, render };
}
const lab = (a: string) => (a === NA ? 'not applicable' : a);

async function main() {
  const cmd = args[0];
  mkdirSync(dir, { recursive: true });
  if (cmd === 'diag-build') {
    const D = diag();
    const R = D.items.map(D.render);
    W('diag-items.json', D.items);
    const r = rng(11);
    const order = D.items.map((_, i) => i).sort(() => r() - 0.5);
    const n = Number(flag('shards', '4'));
    for (let s = 0; s < n; s++) {
      const ix = order.filter((_, k) => k % n === s);
      W(`llm-diag-shard${s}.json`, { instructions: DIAG_PROMPT, note: 'For rel equivalent/settles/joint answer "yes" or "no". For rel next answer with one option key.', items: ix.map((i) => R[i]) });
    }
    const cats = new Map<string, number>();
    for (const it of D.items) cats.set(`${it.rel} / ${it.cat}`, (cats.get(`${it.rel} / ${it.cat}`) ?? 0) + 1);
    console.log(`${D.items.length} items over ${D.I.length} instances`);
    for (const [k, v] of [...cats].sort()) console.log(`  ${k.padEnd(34)} ${v}`);
    return;
  }
  if (cmd === 'diag-jev') {
    const D = diag();
    const R = D.items.map(D.render);
    // direct: one judgment per item
    const res = await A.ask(
      R.map((x) => {
        if (x.rel === 'next') return { state: { situations: x.situations, target_question: x.target, already_known: x.known }, questions: { j: { type: 'choice', instructions: DIAG_PROMPT.next, criteria: x.options! } } as Questions };
        return { state: { situations: x.situations, question_A: x.A, question_B: x.B, ...(x.C ? { question_C: x.C } : {}) }, questions: { j: { type: 'noul', instructions: DIAG_PROMPT[x.rel as 'settles'] } } as Questions };
      }),
      'diag · direct',
    );
    const top = (p?: Record<string, number>) => Object.entries(p ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    W('jev-direct.json', Object.fromEntries(D.items.map((it, i) => [it.id, it.rel === 'next' ? top(res[i]?.j?.probabilities as Record<string, number>) : (res[i]?.j?.noul ?? 0) >= 0.5 ? 'yes' : 'no'])));
    console.error(`direct done · tokens ${tokens}`);
    // compose: Jev answers each question on each situation alone; code computes the relation
    const need = new Map<string, { X: Instance; i: number; p: number }>();
    for (const it of D.items) for (const r of [...it.qs, ...(it.known ?? []), ...(it.target ? [it.target] : [])]) need.set(`${it.inst}|${r.i}|${r.p}`, { X: D.by.get(it.inst)!, i: r.i, p: r.p });
    const jobs = [...need].flatMap(([k, v]) => v.X.sit.map((s, w) => ({ k, w, s, q: D.q(v.X, v), opts: answers(v.X.cat[v.i].e).map(lab) })));
    const ans = await A.ask(jobs.map((j) => ({ state: { situation: j.s }, questions: { a: { type: 'choice', instructions: j.q, criteria: Object.fromEntries(j.opts.map((o) => [o, null])) } } as Questions })), 'diag · compose');
    const table = new Map<string, string[]>();
    jobs.forEach((j, n) => {
      const t = table.get(j.k) ?? [];
      t[j.w] = top(ans[n]?.a?.probabilities as Record<string, number>);
      table.set(j.k, t);
    });
    let cells = 0, right = 0;
    const byForm: Record<string, [number, number]> = {};
    for (const [k, v] of need)
      table.get(k)!.forEach((a, w) => {
        const okc = a === lab(v.X.cat[v.i].s[w]);
        cells++;
        right += okc ? 1 : 0;
        const f = `${form(v.X.cat[v.i].e)?.t} over ${v.X.items.length >= 3 && leaves(v.X.cat[v.i].e).length === 3 ? 3 : leaves(v.X.cat[v.i].e).length}`;
        (byForm[f] ??= [0, 0])[1]++;
        byForm[f][0] += okc ? 1 : 0;
      });
    for (const [f, [a, b]] of Object.entries(byForm).sort()) console.log(`  ${f.padEnd(22)} ${a}/${b} ${pct(a, b)}`);
    const S = (it: DiagItem, r: { i: number; p: number }) => table.get(`${it.inst}|${r.i}|${r.p}`)!;
    W('jev-compose.json', {
      cells, right,
      answers: Object.fromEntries(D.items.map((it) => {
        const s = it.qs.map((r) => S(it, r));
        if (it.rel === 'equivalent') return [it.id, equivalentS(s[0], s[1]) ? 'yes' : 'no'];
        if (it.rel === 'settles') return [it.id, settlesS([s[0]], s[1]) ? 'yes' : 'no'];
        if (it.rel === 'joint') return [it.id, settlesS([s[0], s[1]], s[2]) ? 'yes' : 'no'];
        const k = it.known![0];
        const t = S(it, it.target!);
        const surv = S(it, k).map((a, w) => [a, w] as const).filter(([a]) => a === lab(k.a)).map(([, w]) => w);
        if (new Set(surv.map((w) => t[w])).size <= 1) return [it.id, 'settled'];
        const good = s.findIndex((c) => informativeS(c, t, surv));
        return [it.id, good >= 0 ? `q${good + 1}` : 'none'];
      })),
    });
    console.log(`compose: Jev answered ${right}/${cells} single question-on-situation cells as the oracle does (${pct(right, cells).trim()})`);
    console.error(`tokens ${tokens}`);
    return;
  }
  if (cmd === 'diag-score') {
    const D = diag();
    const arms: Record<string, Record<string, string>> = {};
    if (existsSync(`${dir}/jev-direct.json`)) arms['Jev direct'] = J('jev-direct.json');
    if (existsSync(`${dir}/jev-compose.json`)) arms['Jev compose'] = J('jev-compose.json').answers;
    const llm: Record<string, string> = {};
    for (const f of readdirSync(dir).filter((f) => /^llm-diag-answers.*\.json$/.test(f))) Object.assign(llm, J(f));
    if (Object.keys(llm).length) arms['Language model'] = llm;
    // lexical: word overlap for equivalence at its best threshold; majority class elsewhere
    const R = new Map(D.items.map((it) => [it.id, D.render(it)]));
    const jac = (a: string, b: string) => {
      const x = new Set(a.toLowerCase().match(/[a-z0-9]+/g)), y = new Set(b.toLowerCase().match(/[a-z0-9]+/g));
      return [...x].filter((w) => y.has(w)).length / new Set([...x, ...y]).size;
    };
    const eqI = D.items.filter((i) => i.rel === 'equivalent');
    let bestT = 0, bestA = 0;
    for (let t = 0; t <= 1; t += 0.02) {
      const a = eqI.filter((i) => (jac(R.get(i.id)!.A!, R.get(i.id)!.B!) >= t ? 'yes' : 'no') === i.gold[0]).length;
      if (a > bestA) (bestA = a), (bestT = t);
    }
    const maj = (rel: string) => {
      const c = new Map<string, number>();
      for (const i of D.items.filter((x) => x.rel === rel)) c.set(i.gold[0], (c.get(i.gold[0]) ?? 0) + 1);
      return [...c].sort((a, b) => b[1] - a[1])[0][0];
    };
    arms.Lexical = Object.fromEntries(D.items.map((i) => [i.id, i.rel === 'equivalent' ? (jac(R.get(i.id)!.A!, R.get(i.id)!.B!) >= bestT ? 'yes' : 'no') : maj(i.rel)]));
    const names = Object.keys(arms);
    const ok = (arm: string, it: DiagItem) => it.gold.includes(arms[arm][it.id]);
    console.log(`${'relation / category'.padEnd(36)} ${'n'.padStart(4)}  ${names.map((n) => n.padStart(15)).join('')}`);
    const groups = [...new Set(D.items.map((i) => `${i.rel} / ${i.cat}`))].sort();
    for (const rel of ['equivalent', 'settles', 'joint', 'next']) {
      const all = D.items.filter((i) => i.rel === rel);
      console.log(`${rel.toUpperCase().padEnd(36)} ${String(all.length).padStart(4)}  ${names.map((n) => pct(all.filter((i) => ok(n, i)).length, all.length).padStart(15)).join('')}`);
      for (const g of groups.filter((g) => g.startsWith(rel + ' /'))) {
        const ix = D.items.filter((i) => `${i.rel} / ${i.cat}` === g);
        console.log(`  ${g.split(' / ')[1].padEnd(34)} ${String(ix.length).padStart(4)}  ${names.map((n) => pct(ix.filter((i) => ok(n, i)).length, ix.length).padStart(15)).join('')}`);
      }
    }
    const pairs = [...new Set(D.items.filter((i) => i.pair).map((i) => i.pair!))];
    console.log(`${'counterexample pairs, both right'.padEnd(36)} ${String(pairs.length).padStart(4)}  ${names.map((n) => pct(pairs.filter((p) => D.items.filter((i) => i.pair === p).every((i) => ok(n, i))).length, pairs.length).padStart(15)).join('')}`);
    const neg = D.items.filter((i) => (i.rel === 'settles' || i.rel === 'joint') && i.gold[0] === 'no');
    console.log(`${'false refinements (said yes, is no)'.padEnd(36)} ${String(neg.length).padStart(4)}  ${names.map((n) => `${neg.filter((i) => arms[n][i.id] === 'yes').length}`.padStart(15)).join('')}`);
    const missing = names.map((n) => `${n}: ${D.items.filter((i) => !(i.id in arms[n])).length}`).join(' · ');
    console.log(`unanswered — ${missing}; lexical threshold ${bestT.toFixed(2)}`);
    if (existsSync(`${dir}/jev-compose.json`)) console.log(`compose cell accuracy: ${J('jev-compose.json').right}/${J('jev-compose.json').cells}`);
    return;
  }

  /* ── outcome 2 ────────────────────────────────────────────────────── */
  const S = stream(skins), H = heldout(skins);
  const skinOf = (w: World2) => skins.find((s) => s.id === w.skin)!;
  const spec = (w: World2, described: boolean) => ({
    id: w.id,
    target: described ? w.desc : '(not described: only its value in the example cases is known)',
    observations: Object.fromEntries(w.items.map((it, i) => [`o${i + 1}`, text(obs(it), skinOf(w))])),
    examples: w.examples.map((x) => ({ ...Object.fromEntries(w.items.map((it, k) => [`o${k + 1}`, x.w[it] ? 'yes' : 'no'])), target: x.t })),
  });
  if (cmd === 'o2') {
    const norepeat = args.includes('--norepeat');
    const ask: Ask1 = async (state, q, label) => ((await A.ask([{ state, questions: { d: q } as Questions }], label))[0].d ?? {}) as never;
    const pool = async <T,>(xs: T[], n: number, f: (x: T) => Promise<unknown>) => {
      for (let i = 0; i < xs.length; i += n) await Promise.all(xs.slice(i, i + n).map(f));
    };
    const out: Record<string, Record<string, Outcome & Partial<JevRun>>> = {};
    const put = (arm: string, w: World2, r: Outcome) => ((out[arm] ??= {})[w.id] = { ...r, solution: undefined, ...(r.solution ? { built: key(r.solution) } : {}) } as never);
    const log: string[] = [];
    // Jev, learning: vocabulary changes only between days
    const store = new Map<string, Promo>();
    let clock = 0;
    for (let d = 1; d <= 6; d++) {
      const P = held(store);
      log.push(`day ${d}: holds ${P.length ? P.map((p) => `${p.id} [${key(p.tpl)}] uses ${p.uses}`).join('; ') : 'nothing'}`);
      const day = S.filter((w) => w.day === d);
      const res = new Map<string, JevRun>();
      await pool(day, 8, async (w) => void res.set(w.id, await runJev(w, skinOf(w), P, ask, { described: true, norepeat })));
      for (const w of day) {
        const r = res.get(w.id)!;
        put('jev-learn stream', w, r);
        if (r.solution) promote(store, r.solution, w.desc, clock++);
      }
      console.error(`jev-learn day ${d} done · tokens ${tokens}`);
    }
    const learned = held(store);
    log.push(`after day 6: holds ${learned.map((p) => `${p.id} [${key(p.tpl)}] uses ${p.uses}`).join('; ') || 'nothing'}`);
    const given = givenPromos(S);
    log.push(`given: ${given.map((p) => `${p.id} [${key(p.tpl)}] uses ${p.uses}`).join('; ')}`);
    await pool(S, 8, async (w) => put('jev-reset stream', w, await runJev(w, skinOf(w), [], ask, { described: true, norepeat })));
    console.error(`jev-reset stream done · tokens ${tokens}`);
    for (const described of [true, false]) {
      const tag = described ? 'described' : 'examples only';
      for (const [arm, P] of [['jev-learn', learned], ['jev-reset', []], ['jev-given', given]] as Array<[string, Promo[]]>) {
        await pool(H, 8, async (w) => put(`${arm} · ${tag}`, w, await runJev(w, skinOf(w), P, ask, { described, norepeat })));
        console.error(`${arm} · ${tag} done · tokens ${tokens}`);
      }
    }
    // code baselines
    const seeds = 20;
    const base: Record<string, Record<string, Outcome[]>> = { random: {}, enum: {}, greedy: {} };
    for (let s = 0; s < seeds; s++) {
      const r = rng(100 + s);
      const st = new Map<string, Promo>();
      let c = 0;
      for (let d = 1; d <= 6; d++) {
        const P = held(st);
        for (const w of S.filter((x) => x.day === d)) {
          const o = runRandom(w, P, r);
          (base.random[w.id] ??= []).push(o);
          if (o.solution) promote(st, o.solution, w.desc, c++);
        }
      }
      const P = held(st);
      for (const w of H) (base.random[w.id] ??= []).push(runRandom(w, P, r));
      for (const w of [...S, ...H]) (base.enum[w.id] ??= []).push(runEnum(w, rng(500 + s)));
    }
    for (const w of [...S, ...H]) base.greedy[w.id] = [runGreedy(w)];
    W('o2-results.json', { jev: out, base: Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([id, os]) => [id, os.map((o) => ({ result: o.result, edits: o.edits, tests: o.tests, built: o.solution ? key(o.solution) : undefined }))]))])), log, promos: { learned: learned.map((p) => ({ id: p.id, tpl: key(p.tpl), uses: p.uses, text: promoText(p) })), given: given.map((p) => ({ id: p.id, tpl: key(p.tpl), uses: p.uses, text: promoText(p) })) } });
    // language-model shards: write the whole construction in one go
    const jobs = [...H.map((w) => ({ ...spec(w, true), id: `${w.id}|d` })), ...H.map((w) => ({ ...spec(w, false), id: `${w.id}|x` }))];
    const r = rng(21);
    const order = jobs.map((_, i) => i).sort(() => r() - 0.5);
    for (let s = 0; s < 3; s++) W(`llm-o2-shard${s}.json`, { worlds: order.filter((_, k) => k % 3 === s).map((i) => jobs[i]) });
    console.log(log.join('\n'));
    console.error(`tokens ${tokens}`);
    return report(S, H);
  }
  if (cmd === 'o2-report') return report(S, H);
  /* ── experiment B: parallel construction ─────────────────────────── */
  if (cmd === 'b') {
    const ask: Ask1 = async (state, q, label) => ((await A.ask([{ state, questions: { d: q } as Questions }], label))[0].d ?? {}) as never;
    const pool = async <T,>(xs: T[], n: number, f: (x: T) => Promise<unknown>) => {
      for (let i = 0; i < xs.length; i += n) await Promise.all(xs.slice(i, i + n).map(f));
    };
    const out: Record<string, Record<string, unknown>> = existsSync(`${dir}/b-results.json`) ? J('b-results.json').jev : {};
    const slim = (r: Outcome & Partial<ParRun>) => ({ ...r, solution: undefined, ...(r.solution ? { built: key(r.solution), leaves: leaves(r.solution).length } : {}) });
    const put = (arm: string, w: World2, r: Outcome) => ((out[arm] ??= {})[w.id] = slim(r));
    const log: string[] = [];
    const store = new Map<string, Promo2>();
    let clock = 0;
    const show = (P: Promo2[]) => P.map((p) => `${p.id} [${key(p.tpl)}] uses ${p.uses} tried ${p.tried} helped ${p.helped}`).join('; ') || 'nothing';
    const neglect = (P: Promo2[]) => (round: number) => (round % 3 === 0 && P.length ? [...P].sort((x, y) => (store.get(x.sem)?.tried ?? 0) - (store.get(y.sem)?.tried ?? 0) || x.id.localeCompare(y.id))[0].id : null);
    for (let d = 1; d <= 6; d++) {
      const P = held2(store);
      log.push(`day ${d}: holds ${show(P)}`);
      const day = S.filter((w) => w.day === d);
      const res = new Map<string, ParRun>();
      await pool(day, 8, async (w) => void res.set(w.id, await runJevParallel(w, skinOf(w), P, ask, { neglected: neglect(P) })));
      for (const w of day) {
        const r = res.get(w.id)!;
        put('parallel retained stream', w, r);
        recordUse(store, P, r, w.desc);
        if (r.solution) promote2(store, r.solution, w.desc, clock++);
      }
      console.error(`retained day ${d} done · tokens ${tokens}`);
    }
    const learned = held2(store);
    log.push(`after day 6: holds ${show(learned)}`);
    log.push(`retired: ${[...store.values()].filter(retired).map((p) => `[${key(p.tpl)}] tried ${p.tried} helped ${p.helped}`).join('; ') || 'none'}`);
    const given = givenPromos(S);
    await pool(S, 8, async (w) => put('parallel reset stream', w, await runJevParallel(w, skinOf(w), [], ask)));
    console.error(`reset stream done · tokens ${tokens}`);
    for (const [arm, P, ng] of [['parallel retained', learned, neglect(learned)], ['parallel reset', [], undefined], ['parallel given', given, undefined]] as Array<[string, Promo[], ((r: number) => string | null) | undefined]>) {
      await pool(H, 8, async (w) => put(`${arm} held`, w, await runJevParallel(w, skinOf(w), P, ask, { neglected: ng })));
      console.error(`${arm} held done · tokens ${tokens}`);
      W('b-results.json', { jev: out });
    }
    await pool(H, 8, async (w) => put('sequential reset held', w, await runJev(w, skinOf(w), [], ask, { described: true, budget: 24, norepeat: true })));
    console.error(`sequential held done · tokens ${tokens}`);
    const seeds = 20;
    const base: Record<string, Record<string, unknown[]>> = { randomParallel: {}, random24: {}, enum24: {}, enum80: {} };
    for (let sd = 0; sd < seeds; sd++)
      for (const w of [...S, ...H]) {
        (base.randomParallel[w.id] ??= []).push(slim(runRandomParallel(w, rng(900 + sd * 131 + w.id.length))));
        (base.random24[w.id] ??= []).push(slim(runRandom(w, [], rng(300 + sd), 24)));
        (base.enum24[w.id] ??= []).push(slim(runEnum(w, rng(500 + sd), 24)));
        (base.enum80[w.id] ??= []).push(slim(runEnum(w, rng(500 + sd), 80)));
      }
    W('b-results.json', { jev: out, base, log, tokens, promos: { learned: learned.map((p) => ({ id: p.id, tpl: key(p.tpl), k: p.k, uses: p.uses, tried: p.tried, helped: p.helped, text: promoText2(p) })), given: given.map((p) => ({ id: p.id, tpl: key(p.tpl), uses: p.uses })) } });
    console.log(log.join('\n'));
    return;
  }
  if (cmd === 'b-diag') {
    // Post hoc, no Jev: where does the parallel builder lose a solvable world? By the target's own decomposition.
    const R = J('b-results.json') as { jev: Record<string, Record<string, { result: string; proposals?: Array<{ e: string }>; trace?: string[] }>> };
    const split = (t: string, ch: string) => { const out: string[] = []; let d = 0, cur = ''; for (const c of t) { if (c === '(') d++; if (c === ')') d--; if (c === ch && d === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
    const parse = (t: string): Expr => {
      const i = t.indexOf('(');
      if (i < 0) return obs(t);
      const op = t.slice(0, i), inner = t.slice(i + 1, -1);
      if (op === 'eq') { const [a, b] = split(inner, ',').map(parse); return { op: 'eq', a, b }; }
      if (op === 'count') return { op: 'count', xs: split(inner, ',').map(parse) };
      const [x, y] = split(inner, '|');
      return op === 'group' ? { op: 'group', x: parse(x), set: y.split(',') } : { op: 'restrict', x: parse(x), c: parse(y) };
    };
    const all = (items: string[]) => Array.from({ length: 1 << items.length }, (_, m) => Object.fromEntries(items.map((it, k) => [it, !!((m >> k) & 1)])));
    const part = (e: Expr, Wd: Array<Record<string, boolean>>) => { const m = new Map<string, number>(); return Wd.map((w) => { const v = evalE(e, w); if (!m.has(v)) m.set(v, m.size); return m.get(v); }).join(''); };
    for (const arm of ['parallel reset', 'parallel retained', 'parallel given']) {
      const tally: Record<string, number> = {};
      let n = 0;
      for (const w of [...S, ...H]) {
        if (w.kind === 'control' || (arm === 'parallel given' && w.day)) continue;
        const o = R.jev[`${arm} ${w.day ? 'stream' : 'held'}`]?.[w.id];
        if (!o || o.result === 'right') continue;
        n++;
        const Wd = all(w.items);
        const need = subs(w.target).filter((e) => key(e) !== key(w.target)).map((e) => part(e, Wd));
        const built = new Set((o.proposals ?? []).map((p) => part(parse(p.e), Wd)));
        const kept = new Set((o.trace ?? []).flatMap((t) => [...t.matchAll(/→(\S+) \[\d+ kept\]/g)].map((m) => part(parse(m[1]), Wd))));
        const whole = built.has(part(w.target, Wd));
        const k = o.result === 'stopped' ? 'stopped by Jev' : o.result === 'wrong' ? 'fitted the examples with the wrong question' : whole ? 'built the target (should not happen)' : !need.length ? 'one-step target never proposed' : need.every((x) => kept.has(x)) ? 'every part built and kept; the last join never proposed' : need.every((x) => built.has(x)) ? 'every part built; one was not kept' : need.some((x) => built.has(x)) ? 'some parts built, not all' : 'no part of the target ever built';
        tally[k] = (tally[k] ?? 0) + 1;
      }
      console.log(`${arm}: ${n} solvable worlds not solved (stream and held-out)`);
      for (const [k, v] of Object.entries(tally).sort((a, b) => b[1] - a[1])) console.log(`   ${String(v).padStart(3)}  ${k}`);
    }
    return;
  }
  if (cmd === 'b-report') {
    const R = J('b-results.json') as { jev: Record<string, Record<string, Outcome & { calls?: number; built?: string; leaves?: number; proposals?: Array<{ op: string; p: number; e: string; explore?: boolean }>; trace?: string[] }>>; base: Record<string, Record<string, Array<Outcome & { leaves?: number }>>>; log: string[]; promos: { learned: Array<Record<string, unknown>> } };
    const solv = H.filter((w) => w.kind !== 'control'), ctl = H.filter((w) => w.kind === 'control');
    type F = (w: World2) => Array<{ result: string; tests?: number; leaves?: number }>;
    const rate = (ws: World2[], f: F, res: string) => { let a = 0, b = 0; for (const w of ws) for (const o of f(w)) (b++, (a += o.result === res ? 1 : 0)); return pct(a, b); };
    const meanOf = (ws: World2[], f: F, g: (o: { result: string; tests?: number; leaves?: number }, w: World2) => number | null) => { const v: number[] = []; for (const w of ws) for (const o of f(w)) { const x = g(o, w); if (x !== null) v.push(x); } return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '–'; };
    // runEnum tests every one-edit question before it looks at the cap; an answer found after the budget does not count.
    const cut = (xs: Array<Outcome & { leaves?: number }>, b: number) => xs.map((o) => (o.tests > b ? { result: 'unresolved', tests: b } : o));
    const rows: Array<[string, F]> = [
      ['Jev parallel, retained', (w) => [R.jev['parallel retained held'][w.id]]], ['Jev parallel, reset', (w) => [R.jev['parallel reset held'][w.id]]], ['Jev parallel, given', (w) => [R.jev['parallel given held'][w.id]]],
      ['Jev sequential, reset', (w) => [R.jev['sequential reset held'][w.id]]],
      ['Random proposals, same selection', (w) => R.base.randomParallel[w.id]], ['Random edits, 24', (w) => R.base.random24[w.id]], ['Enumeration, 24 tests', (w) => cut(R.base.enum24[w.id], 24)], ['Enumeration, 80 tests', (w) => cut(R.base.enum80[w.id], 80)],
    ];
    console.log(`HELD-OUT, ${solv.length} solvable worlds and ${ctl.length} controls, 24 tests`);
    console.log(`${'arm'.padEnd(34)} right wrong unres  stop | seen parts  new | controls stopped | tests used · extra observations in right answers`);
    for (const [name, f] of rows)
      console.log(`${name.padEnd(34)} ${rate(solv, f, 'right')}  ${rate(solv, f, 'wrong')}  ${rate(solv, f, 'unresolved')}  ${rate(solv, f, 'stopped')} | ${['seen', 'parts', 'new'].map((k) => rate(solv.filter((w) => w.kind === k), f, 'right')).join('  ')} | ${rate(ctl, f, 'stopped')}             | ${meanOf(solv, f, (o) => o.tests ?? null)} · ${meanOf(solv, f, (o, w) => (o.result === 'right' && o.leaves !== undefined ? o.leaves - leaves(w.target).length : null))}`);
    console.log(`\nSTREAM, right by day (7 solvable worlds a day)`);
    const sr: Array<[string, F]> = [['Jev parallel, retained', (w) => [R.jev['parallel retained stream'][w.id]]], ['Jev parallel, reset', (w) => [R.jev['parallel reset stream'][w.id]]], ['Random proposals, same selection', (w) => R.base.randomParallel[w.id]], ['Enumeration, 24 tests', (w) => cut(R.base.enum24[w.id], 24)]];
    for (const [name, f] of sr) console.log(`${name.padEnd(34)} ${[1, 2, 3, 4, 5, 6].map((d) => rate(S.filter((w) => w.day === d && w.kind !== 'control'), f, 'right')).join(' ')}   all ${rate(S.filter((w) => w.kind !== 'control'), f, 'right')} · wrong ${rate(S.filter((w) => w.kind !== 'control'), f, 'wrong')} · controls stopped ${rate(S.filter((w) => w.kind === 'control'), f, 'stopped')}`);
    console.log(`\nBY TARGET SIZE (edits in the target), right — stream and held-out solvable together`);
    const allS = [...S, ...H].filter((w) => w.kind !== 'control');
    const sizes = [...new Set(allS.map((w) => size(w.target)))].sort();
    const jr = (arm: string): F => (w) => [R.jev[`${arm} ${w.day ? 'stream' : 'held'}`][w.id]];
    for (const [name, f] of [['Jev parallel, retained', jr('parallel retained')], ['Jev parallel, reset', jr('parallel reset')], ['Random proposals, same selection', (w: World2) => R.base.randomParallel[w.id]]] as Array<[string, F]>)
      console.log(`${name.padEnd(34)} ${sizes.map((z) => `${z}: ${rate(allS.filter((w) => size(w.target) === z), f, 'right')} (n=${allS.filter((w) => size(w.target) === z).length})`).join(' · ')}`);
    console.log(`\nSTOPS: on controls (justified: two examples clash) and on solvable worlds (false stops), stream and held-out together`);
    for (const arm of ['parallel retained', 'parallel reset']) {
      const all = [...S, ...H];
      const st = (ws: World2[]) => ws.filter((w) => R.jev[`${arm} ${w.day ? 'stream' : 'held'}`][w.id].result === 'stopped').length;
      console.log(`${arm.padEnd(34)} controls stopped ${st(all.filter((w) => w.kind === 'control'))}/${all.filter((w) => w.kind === 'control').length} · false stops ${st(all.filter((w) => w.kind !== 'control'))}/${all.filter((w) => w.kind !== 'control').length}`);
    }
    console.log(`\nEXPECTATION AGAINST OUTCOME: Jev's probability for an operation when it was proposed, and how often what it built was part of the answer (all parallel arms)`);
    const agg: Record<string, { n: number; p: number; hit: number }> = {};
    for (const [arm, ws] of Object.entries(R.jev)) {
      if (!arm.startsWith('parallel')) continue;
      for (const o of Object.values(ws)) {
        const ans = new Set<string>();
        if (o.built) { const stack = [o.built]; ans.add(o.built); void stack; }
        for (const pr of o.proposals ?? []) {
          const k = /^P\d/.test(pr.op) ? (arm.includes('given') ? 'given operation' : pr.explore ? 'held operation (neglected slot)' : 'held operation') : pr.op;
          const a = (agg[k] ??= { n: 0, p: 0, hit: 0 });
          a.n++; a.p += pr.p; a.hit += o.built && (o.built === pr.e || o.built.includes(pr.e)) ? 1 : 0;
        }
      }
    }
    for (const [k, a] of Object.entries(agg)) console.log(`${k.padEnd(34)} proposed ${String(a.n).padStart(4)} · mean probability ${(a.p / a.n).toFixed(2)} · part of the answer ${pct(a.hit, a.n)}`);
    const calls = (arm: string) => Object.values(R.jev[arm]).reduce((a, o) => a + (o.calls ?? 0), 0);
    console.log(`\nJev calls: ${Object.keys(R.jev).map((a) => `${a} ${calls(a)} (${Math.round(calls(a) / Object.keys(R.jev[a]).length)} a world)`).join(' · ')}`);
    console.log(`\nVOCABULARY\n${R.log.join('\n')}`);
    return;
  }

  throw new Error(`unknown command ${cmd}`);

  function parseLLM(x: unknown, w: World2): Expr | 'stop' | null {
    const go = (e: any): Expr | null => {
      if (!e || typeof e !== 'object') return null;
      if (e.op === 'obs') { const i = Number(String(e.item).replace(/^o/, '')) - 1; return w.items[i] ? obs(w.items[i]) : null; }
      if (e.op === 'eq') { const a = go(e.a), b = go(e.b); return a && b && answers(a).join() === answers(b).join() ? { op: 'eq', a, b } : null; }
      if (e.op === 'count') { const xs = (e.xs ?? []).map(go); return xs.length >= 2 && xs.length <= 3 && xs.every((v: Expr | null) => v && answers(v).join() === 'yes,no') ? { op: 'count', xs } : null; }
      if (e.op === 'group') { const v = go(e.x); return v && Array.isArray(e.set) && e.set.every((s: unknown) => answers(v).includes(String(s))) ? { op: 'group', x: v, set: e.set.map(String) } : null; }
      if (e.op === 'restrict') { const v = go(e.x), c = go(e.c); return v && c && answers(c).join() === 'yes,no' ? { op: 'restrict', x: v, c } : null; }
      return null;
    };
    if ((x as any)?.op === 'stop') return 'stop';
    return go(x);
  }
  function report(S: World2[], H: World2[]) {
    const R = J('o2-results.json') as { jev: Record<string, Record<string, Outcome & { calls?: number; built?: string }>>; base: Record<string, Record<string, Array<Outcome & { built?: string }>>> };
    const solv = H.filter((w) => w.kind !== 'control'), ctl = H.filter((w) => w.kind === 'control');
    const rows: Array<[string, (w: World2) => Array<{ result: string; edits: number; tests: number }>]> = [];
    for (const arm of Object.keys(R.jev).filter((a) => a.includes('·'))) rows.push([`Jev ${arm.replace('jev-', '')}`, (w) => [R.jev[arm][w.id]]]);
    rows.push(['Random, 8 edits', (w) => R.base.random[w.id]]);
    rows.push(['Enumeration, 8 tests', (w) => R.base.enum[w.id].map((o) => (o.tests <= 8 ? o : { ...o, result: 'unresolved' }))]);
    rows.push(['Enumeration, 80 tests', (w) => R.base.enum[w.id].map((o) => (o.tests <= 80 ? o : { ...o, result: 'unresolved' }))]);
    rows.push(['Enumeration, 4000 tests', (w) => R.base.enum[w.id]]);
    rows.push(['Greedy (all edits tested)', (w) => R.base.greedy[w.id]]);
    const llm: Record<string, unknown> = {};
    for (const f of readdirSync(dir).filter((f) => /^llm-o2-answers.*\.json$/.test(f))) Object.assign(llm, J(f));
    const llmOut = (w: World2, tag: string) => {
      const e = parseLLM(llm[`${w.id}|${tag}`], w);
      if (e === 'stop') return { result: 'stopped', edits: 0, tests: 0 };
      if (!e) return { result: 'unresolved', edits: 0, tests: 0 };
      const m = fit(e, w.examples);
      return { result: !m ? 'unresolved' : correct(e, m, w) ? 'right' : 'wrong', edits: size(e), tests: 1 };
    };
    if (Object.keys(llm).length) (rows.push(['Language model · described', (w) => [llmOut(w, 'd')]]), rows.push(['Language model · examples only', (w) => [llmOut(w, 'x')]]));
    const rate = (ws: World2[], f: (w: World2) => Array<{ result: string }>, res: string) => {
      let a = 0, b = 0;
      for (const w of ws) for (const o of f(w)) (b++, (a += o.result === res ? 1 : 0));
      return pct(a, b);
    };
    console.log(`\nHELD-OUT, ${solv.length} solvable worlds and ${ctl.length} controls`);
    console.log(`${'arm'.padEnd(34)} right wrong unres  stop | seen parts  new | controls stopped`);
    for (const [name, f] of rows)
      console.log(`${name.padEnd(34)} ${rate(solv, f, 'right')}  ${rate(solv, f, 'wrong')}  ${rate(solv, f, 'unresolved')}  ${rate(solv, f, 'stopped')} | ${['seen', 'parts', 'new'].map((k) => rate(solv.filter((w) => w.kind === k), f, 'right')).join('  ')} | ${rate(ctl, f, 'stopped')}`);
    console.log(`\nSTREAM, right by day (7 solvable worlds a day)`);
    const sr: Array<[string, (w: World2) => Array<{ result: string }>]> = [['Jev learn', (w) => [R.jev['jev-learn stream'][w.id]]], ['Jev reset', (w) => [R.jev['jev-reset stream'][w.id]]], ['Random', (w) => R.base.random[w.id]], ['Enumeration, 8 tests', (w) => R.base.enum[w.id].map((o) => (o.tests <= 8 ? o : { ...o, result: 'unresolved' }))], ['Greedy', (w) => R.base.greedy[w.id]]];
    for (const [name, f] of sr) console.log(`${name.padEnd(22)} ${[1, 2, 3, 4, 5, 6].map((d) => rate(S.filter((w) => w.day === d && w.kind !== 'control'), f, 'right')).join(' ')}   all ${rate(S.filter((w) => w.kind !== 'control'), f, 'right')} · wrong ${rate(S.filter((w) => w.kind !== 'control'), f, 'wrong')} · controls stopped ${rate(S.filter((w) => w.kind === 'control'), f, 'stopped')}`);
    console.log(`\nBY TARGET SIZE (edits in the target), right — stream and held-out solvable together`);
    const allS = [...S, ...H].filter((w) => w.kind !== 'control');
    const sizes = [...new Set(allS.map((w) => size(w.target)))].sort();
    const jr = (arm: string, hs: string) => (w: World2) => [w.day ? R.jev[`${arm} stream`][w.id] : R.jev[`${arm} · ${hs}`][w.id]];
    for (const [name, f] of [['Jev learn', jr('jev-learn', 'described')], ['Jev reset', jr('jev-reset', 'described')], ['Random', (w: World2) => R.base.random[w.id]], ['Greedy', (w: World2) => R.base.greedy[w.id]]] as Array<[string, (w: World2) => Array<{ result: string }>]>)
      console.log(`${name.padEnd(22)} ${sizes.map((s) => `${s} edits: ${rate(allS.filter((w) => size(w.target) === s), f, 'right')} (n=${allS.filter((w) => size(w.target) === s).length})`).join(' · ')}`);
    const calls = (arm: string) => Object.values(R.jev[arm]).reduce((a, o) => a + (o.calls ?? 0), 0);
    console.log(`\nJev calls: ${Object.keys(R.jev).map((a) => `${a} ${calls(a)}`).join(' · ')}`);
    const gt = (w: World2) => R.base.greedy[w.id][0].tests;
    console.log(`Greedy tests per world: mean ${Math.round([...S, ...H].reduce((a, w) => a + gt(w), 0) / (S.length + H.length))}`);
  }
}
main().catch((e) => {
  console.error(String(e?.stack ?? e));
  process.exit(1);
});
