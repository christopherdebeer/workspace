// Node driver for experiment 12, round 6 (client/lib/etree6.ts): the representation check.
// Bundle: npx esbuild cells/jev/devtools/etree6-run.ts --bundle --platform=node --format=esm --outfile=/tmp/etree6-run.mjs
//   terms <suite.json>...                      each term alone on contrast cases, by term and domain
//   run --on train|dev|transfer [--ablate] [--accounts file] [--out file]
//                                              (transfer needs ETREE5_ALLOW_TRANSFER=1 and ETREE_TRANSFER)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { UNRES, CONFL, type Deps } from '../client/lib/etree';
import type { Case4 } from '../client/lib/etree4';
import { sets5, score5, bootstrap5, Asker } from '../client/lib/etree5';
import { run6, judgeTerms, accountText, FULL, TERM, type Options6, type TermCase, type Account } from '../client/lib/etree6';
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
function transfer(): { cases: Case4[]; sha: string } {
  if (process.env.ETREE5_ALLOW_TRANSFER !== '1') throw new Error('the transfer set is not available to this run');
  const raw = readFileSync(process.env.ETREE_TRANSFER ?? '', 'utf8');
  const tj = JSON.parse(raw) as { cases: Array<Omit<Case4, 'domain'>> };
  return { cases: tj.cases.map((c) => ({ ...c, domain: 'contracts' })), sha: createHash('sha256').update(raw).digest('hex').slice(0, 12) };
}

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
const line = (s: ReturnType<typeof score5>) => `acc ${pct(s.acc)} · consistent ${pct(s.consistent)} (${s.bases} bases) · overclaim ${pct(s.overclaim)} · underclaim ${pct(s.underclaim)}`;
const fam = (c: Case4) => `${c.family ?? 'lookup'}/${c.variant}`;

async function main() {
  const cmd = args[0];
  if (cmd === 'terms') {
    const cs: TermCase[] = args.slice(1).filter((a) => a.endsWith('.json')).flatMap((f) => (JSON.parse(readFileSync(f, 'utf8')) as { cases: TermCase[] }).cases);
    const r = await judgeTerms(cs, A);
    const keys = [...new Set(cs.map((c) => `${c.term}|${c.domain}`))].sort();
    console.log('term            domain        n    ok   pairs both right');
    for (const k of keys) {
      const ix = cs.map((c, i) => [c, i] as const).filter(([c]) => `${c.term}|${c.domain}` === k);
      const pairs = new Map<string, boolean[]>();
      for (const [c, i] of ix) {
        const p = c.id.replace(/[ab]$/, '');
        pairs.set(p, [...(pairs.get(p) ?? []), r[i].ok]);
      }
      const both = [...pairs.values()].filter((v) => v.length === 2 && v.every(Boolean)).length;
      const [t, d] = k.split('|');
      console.log(`${t.padEnd(15)} ${d.padEnd(12)} ${String(ix.length).padStart(3)} ${pct(ix.filter(([, i]) => r[i].ok).length / ix.length)}   ${both}/${pairs.size}`);
    }
    if (has('misses')) for (const [i, c] of cs.entries()) if (!r[i].ok) console.log(`  miss ${c.id} expected ${String(c.expected)} said ${r[i].said}`);
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'run') {
    const on = flag('on', 'dev');
    const X = on === 'transfer' ? transfer() : null;
    const cases = on === 'train' ? train : on === 'dev' ? dev : X!.cases;
    const show = async (name: string, o: Options6, base?: boolean[]) => {
      const acc = await run6(cases, A, o, `r6 ${on}`);
      const S = score5(cases, acc.map((a) => a.said));
      console.log(`${name.padEnd(22)} ${line(S)}`);
      if (base) {
        const groups = [...new Set(cases.map(fam))].sort();
        const d = groups
          .map((g) => {
            const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => fam(c) === g);
            const n = ix.filter(([, i]) => S.ok[i]).length - ix.filter(([, i]) => base[i]).length;
            return n ? `${g} ${n > 0 ? '+' : ''}${n}` : '';
          })
          .filter(Boolean);
        if (d.length) console.log(`      vs full: ${d.join(' · ')}`);
      }
      return { acc, S };
    };
    const F = await show(`full${has('separate') ? ' (separate)' : ''} on ${on}${X ? ` (${X.sha})` : ''}`, { ...FULL, separate: has('separate') });
    const bs = bootstrap5(cases, F.S.ok);
    console.log(`  90% over bases: acc [${pct(bs.acc[0])}, ${pct(bs.acc[1])}] · consistent [${pct(bs.consistent[0])}, ${pct(bs.consistent[1])}]`);
    for (const g of [...new Set(cases.map(fam))].sort()) {
      const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => fam(c) === g);
      console.log(`  ${g.padEnd(38)} n=${String(ix.length).padStart(3)} ${pct(ix.filter(([, i]) => F.S.ok[i]).length / ix.length)}`);
    }
    const gu = cases.map((c, i) => [c, i] as const).filter(([c]) => c.gold === UNRES);
    const named = gu.filter(([, i]) => F.acc[i].said === UNRES && F.acc[i].open && F.acc[i].alternatives.length >= 2).length;
    console.log(`  account: of ${gu.length} gold-unresolved cases, ${named} said unresolved and named ≥2 alternatives whose answers differ`);
    if (has('ablate')) {
      console.log('\nablations:');
      for (const [n, o] of [
        ['− still_possible', { ...FULL, still_possible: false }],
        ['− supersedes', { ...FULL, supersedes: false }],
        ['− modality labels', { ...FULL, modality: false }],
        ['− would_change (commit)', { ...FULL, would_change: false }],
      ] as Array<[string, Options6]>)
        await show(n, o, F.S.ok);
    }
    if (flag('accounts', '')) writeFileSync(flag('accounts', ''), cases.map((c, i) => JSON.stringify({ id: c.id, question: c.question, gold: c.gold, said: F.acc[i].said, account: accountText(F.acc[i]), alternatives: F.acc[i].alternatives, dropped: F.acc[i].dropped })).join('\n') + '\n');
    if (has('samples')) for (const [i, c] of cases.entries()) if (!F.S.ok[i]) console.log(`  ${c.id} gold ${c.gold} | ${accountText(F.acc[i])}`);
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'meta') {
    // The meta-question: one Jev choice over kind × mention candidates (built by the caller).
    const C = JSON.parse(readFileSync(args[1], 'utf8')) as Array<{ id: string; question: string; records: Array<{ id: string; text: string }>; candidates: Array<{ id: string; text: string }> }>;
    const res = await A.ask(
      C.map((c) => ({
        state: { question: c.question, records: Object.fromEntries(c.records.map((r) => [r.id, r.text])) },
        questions: {
          meta: {
            type: 'choice',
            instructions: 'Which of these questions, if answered from the records, would do most to settle the answer to the question?',
            criteria: Object.fromEntries(c.candidates.map((x) => [x.id, x.text])),
          },
        } as Questions,
      })),
      'meta',
    );
    writeFileSync(flag('out', 'meta-picks.json'), JSON.stringify(C.map((c, i) => ({ id: c.id, ranked: Object.entries((res[i]?.meta?.probabilities ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 10) }))));
    console.error(`tokens: ${tokens}`);
    return;
  }
  if (cmd === 'followup') {
    // Part 2 of the meta check: ask the chosen candidates, then compose one final answer.
    //   followup --cands candidates.json --picks meta-picks.json --gold gold.json [--out f]
    const X = transfer();
    const cases = X.cases;
    const C = new Map((JSON.parse(readFileSync(flag('cands', ''), 'utf8')) as Array<{ id: string; candidates: Array<{ id: string; text: string }> }>).map((c) => [c.id, c]));
    const P = new Map((JSON.parse(readFileSync(flag('picks', ''), 'utf8')) as Array<{ id: string; ranked: Array<[string, number]> }>).map((p) => [p.id, p.ranked.map((r) => r[0])]));
    const G = new Map((JSON.parse(readFileSync(flag('gold', ''), 'utf8')) as Array<{ id: string; decisive: string[] }>).map((g) => [g.id, g.decisive]));
    const NE = 'not established by the records';
    const OPTS: Record<string, (c: Case4) => string[]> = {
      current: (c) => [...c.mentions, NE],
      completed: () => ['yes', 'no (it failed, was cancelled, rolled back, or was only planned)', NE],
      corrected: () => ['yes', 'no'],
      property: () => ['it accepts, permits or tolerates it', 'it rejects, forbids or breaks on it', 'it is unrelated to it', NE],
      applies: () => ['yes', 'no', NE],
      agree: () => ['they agree', 'they disagree', 'fewer than two first-hand records about it'],
    };
    const arms: Record<string, (c: Case4) => string[]> = {
      plain: () => [],
      'meta-top1': (c) => P.get(c.id)!.slice(0, 1),
      'meta-top3': (c) => P.get(c.id)!.slice(0, 3),
      'oracle-3': (c) => {
        const d = G.get(c.id) ?? [];
        if (!d.length) return P.get(c.id)!.slice(0, 3);
        const ranked = P.get(c.id)!.filter((x) => d.includes(x));
        return [...ranked, ...d.filter((x) => !ranked.includes(x))].slice(0, 3);
      },
    };
    // Every distinct (case, candidate) is asked once and shared across arms.
    const need = [...new Set(cases.flatMap((c) => Object.values(arms).flatMap((f) => f(c).map((q) => `${c.id}|${q}`))))];
    const byId = new Map(cases.map((c) => [c.id, c]));
    const sub = await A.ask(
      need.map((k) => {
        const [cid, q] = k.split('|');
        const c = byId.get(cid)!;
        const text = C.get(cid)!.candidates.find((x) => x.id === q)!.text;
        return {
          state: { question: c.question, records: recs(c.records) },
          questions: { f: { type: 'choice', instructions: `Answer from these records only: ${text}`, criteria: Object.fromEntries(OPTS[q.split(':')[0]](c).map((o) => [o, null])) } } as Questions,
        };
      }),
      'followup · ask',
    );
    const finding = new Map(need.map((k, i) => [k, topOf(sub[i]?.f?.probabilities as Record<string, number>)]));
    const out: Record<string, unknown> = {};
    for (const [name, pick] of Object.entries(arms)) {
      const res = await A.ask(
        cases.map((c) => {
          const fs = pick(c).map((q) => `${C.get(c.id)!.candidates.find((x) => x.id === q)!.text} → ${finding.get(`${c.id}|${q}`)}`);
          return {
            state: { question: c.question, records: recs(c.records), ...(fs.length ? { findings: fs } : {}) },
            questions: {
              a: {
                type: 'choice',
                instructions: TERM.answer_if(undefined, false) + (fs.length ? ' The findings were each answered from these same records; use them where they bear on the question.' : ''),
                criteria: { ...Object.fromEntries(c.options.map((o) => [o, null])), [UNRES]: 'the records do not establish it', [CONFL]: 'first-hand records disagree about it' },
              },
            } as Questions,
          };
        }),
        `followup · ${name}`,
      );
      const said = res.map((r) => topOf(r?.a?.probabilities as Record<string, number>));
      const S = score5(cases, said);
      const bs = bootstrap5(cases, S.ok);
      console.log(`${name.padEnd(10)} ${line(S)}  [consistent 90%: ${pct(bs.consistent[0])}–${pct(bs.consistent[1])}]`);
      const fams = [...new Set(cases.map((c) => c.family ?? 'lookup'))].sort();
      console.log('           ' + fams.map((f) => { const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => (c.family ?? 'lookup') === f); return `${f} ${pct(ix.filter(([, i]) => S.ok[i]).length / ix.length)}`; }).join(' · '));
      out[name] = { said, ok: S.ok, probs: res.map((r) => Object.entries((r?.a?.probabilities ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 3)) };
      if (has('wc') && (name === 'meta-top3' || name === 'oracle-3')) {
        // Part 3: an open `current:X` finding names the dimension; Jev names its values; answer_if
        // under each; would_change in code.
        // --wc-always (post-hoc): branch on the first chosen current:X whatever its finding said.
        const trig = cases.map((c) => pick(c).find((q) => q.startsWith('current:') && (has('wc-always') || finding.get(`${c.id}|${q}`) === NE)));
        const ti = cases.map((_, i) => i).filter((i) => trig[i]);
        const possR = await A.ask(
          ti.map((i) => {
            const c = cases[i], X = trig[i]!.slice('current:'.length);
            return {
              state: { question: c.question, records: recs(c.records) },
              questions: Object.fromEntries(c.mentions.filter((m) => m !== X).map((m, k) => [`p${k}`, { type: 'noul', instructions: `Could the ${m} be the version or state of the ${X} that actually holds now, given the records?` }])) as Questions,
            };
          }),
          `wc ${name} · values`,
        );
        // --values code (post-hoc): the values of X are version-like mentions (a digit), bare or prefixed by X's
        // base name; no Jev judgment. Base name = X up to its first space or colon.
        const codeVals = (i: number) => {
          const X = trig[i]!.slice(8), base = X.split(/[ :]/)[0];
          const vs = cases[i].mentions.filter((m) => m !== X && /\d/.test(m) && (m.startsWith(base + ' ') || /^v?\d[\w.-]*$/.test(m)));
          // bare "4.2" and "svc 4.2" are one value
          return vs.filter((m) => !vs.some((o) => o !== m && o.endsWith(' ' + m))).slice(0, 4);
        };
        const alts = new Map(ti.map((i, k) => {
          if (flag('values', '') === 'code') return [i, codeVals(i)];
          const ms = cases[i].mentions.filter((m) => m !== trig[i]!.slice(8));
          return [i, ms.map((m, j) => [m, possR[k]?.[`p${j}`]?.noul ?? 0] as [string, number]).filter(([, p]) => p >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m]) => m)];
        }));
        if (has('prune')) {
          // --prune (post-hoc): Jev judges, per named value, whether the records still leave it possible.
          const pj = [...alts].flatMap(([i, vs]) => (vs.length >= 2 ? vs.map((v) => ({ i, v })) : []));
          const pr = await A.ask(
            pj.map(({ i, v }) => ({
              state: { question: cases[i].question, records: recs(cases[i].records) },
              questions: { j: { type: 'noul', instructions: `Do the records still leave it possible that ${v} is the version or state of the ${trig[i]!.slice(8)} that actually holds now? Answer no only if the records rule it out, for example because a later change to another version completed, or a change to this one failed or was rolled back.` } } as Questions,
            })),
            `wc ${name} · prune`,
          );
          for (const i of new Set(pj.map((x) => x.i))) alts.set(i, pj.map((x, k) => ({ ...x, p: pr[k]?.j?.noul ?? 0 })).filter((x) => x.i === i && x.p >= 0.5).map((x) => x.v));
        }
        const jobs = ti.filter((i) => alts.get(i)!.length >= 2).flatMap((i) => alts.get(i)!.map((m) => ({ i, m })));
        const ansR = await A.ask(
          jobs.map(({ i, m }) => {
            const c = cases[i], X = trig[i]!.slice(8);
            const fs = pick(c).filter((q) => q !== trig[i] && !(has('wc-always') && q.startsWith('current:'))).map((q) => `${C.get(c.id)!.candidates.find((x) => x.id === q)!.text} → ${finding.get(`${c.id}|${q}`)}`);
            return {
              state: { question: c.question, records: recs(c.records), assumption: `the ${m} is the version or state of the ${X} that actually holds now`, ...(fs.length ? { findings: fs } : {}) },
              questions: {
                a: {
                  type: 'choice',
                  instructions: `Suppose that the ${m} is the version or state of the ${X} that actually holds now. ` + TERM.answer_if(undefined, false) + (fs.length ? ' The findings were each answered from these same records; use them where they bear on the question.' : ''),
                  criteria: { ...Object.fromEntries(c.options.map((o) => [o, null])), [UNRES]: 'the records do not establish it', [CONFL]: 'first-hand records disagree about it' },
                },
              } as Questions,
            };
          }),
          `wc ${name} · answer_if`,
        );
        const said2 = [...said];
        const acct: Record<string, unknown> = {};
        for (const i of new Set(jobs.map((j) => j.i))) {
          const as = jobs.map((j, k) => ({ j, a: topOf(ansR[k]?.a?.probabilities as Record<string, number>) })).filter((x) => x.j.i === i);
          const set = [...new Set(as.map((x) => x.a))];
          said2[i] = set.length > 1 ? UNRES : set[0];
          acct[cases[i].id] = { X: trig[i], under: as.map((x) => [x.j.m, x.a]) };
        }
        const S2 = score5(cases, said2);
        const bs2 = bootstrap5(cases, S2.ok);
        console.log(`${(name + '+wc').padEnd(10)} ${line(S2)}  [consistent 90%: ${pct(bs2.consistent[0])}–${pct(bs2.consistent[1])}]`);
        console.log(`           triggered ${ti.length} · branched ${new Set(jobs.map((j) => j.i)).size} · changed ${said2.filter((s, i) => s !== said[i]).length} · wins ${S2.ok.filter((x, i) => x && !S.ok[i]).length} · losses ${S2.ok.filter((x, i) => !x && S.ok[i]).length}`);
        for (const g of [...new Set(cases.map((c) => `${c.family}/${c.variant}`))].sort()) {
          const ix = cases.map((c, i) => [c, i] as const).filter(([c]) => `${c.family}/${c.variant}` === g);
          if (ix.length > 2) console.log(`           ${g.padEnd(34)} ${ix.filter(([, i]) => S.ok[i]).length} → ${ix.filter(([, i]) => S2.ok[i]).length} / ${ix.length}`);
        }
        out[name + '+wc'] = { said: said2, ok: S2.ok, accounts: acct, alts: Object.fromEntries([...alts].map(([i, a]) => [cases[i].id, a])) };
      }
    }
    const base = (out.plain as { ok: boolean[] }).ok;
    for (const n of Object.keys(arms).filter((n) => n !== 'plain')) {
      const ok = (out[n] as { ok: boolean[] }).ok;
      console.log(`${n} vs plain: wins ${ok.filter((x, i) => x && !base[i]).length} · losses ${ok.filter((x, i) => !x && base[i]).length}`);
    }
    out.findings = Object.fromEntries(finding);
    writeFileSync(flag('out', 'followup.json'), JSON.stringify(out));
    console.error(`tokens: ${tokens} · sha ${X.sha}`);
    return;
  }
  throw new Error(`unknown command ${cmd}`);
}
const recs = (rs: Array<{ id: string; text: string }>) => Object.fromEntries(rs.map((r) => [r.id, r.text]));
const topOf = (p: Record<string, number> | undefined) => Object.entries(p ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
main().catch((e) => {
  console.error(String(e?.stack ?? e));
  process.exit(1);
});
