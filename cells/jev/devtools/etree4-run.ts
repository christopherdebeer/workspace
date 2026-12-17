// Node driver for experiment 12, round 4 (client/lib/etree4.ts): learn the answer form of the
// intermediate questions on generated cases, freeze it, and test transfer on independently
// written producer/consumer cases (static/etree-transfer.json). Bundle like the other devtools:
//   npx esbuild cells/jev/devtools/etree4-run.ts --bundle --platform=node --format=esm --outfile=/tmp/etree4-run.mjs
// Auth as scripts/cell-sync.mjs: PARC_TOKEN, or a token JSON at PARC_TOKEN_FILE.
//
//   node etree4-run.mjs [--cache dir] [--bases 8] [--prompt file.txt]...
//     gathers (or loads) Jev's answers for train / dev / transfer, learns, and reports.
//   node etree4-run.mjs gather          (train + dev only, before the transfer set exists)
//   node etree4-run.mjs prompt <file.txt> [--on train|dev|transfer] [--failures n]
//     the single-call control with the given instructions; prints its failures (for a reviser).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { generate3, UNRES, CONFL, type Deps } from '../client/lib/etree';
import { fromRound3, gather, learn, scoreWith, decideWith, bootstrap, singleCall, describe, SEED, type Membership, type Case4, type Config, type Gathered } from '../client/lib/etree4';
import type { Answers, Questions } from '../client/lib/types';

declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(n: number): never };
const args = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const flags = (name: string) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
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

const transferFile = process.env.ETREE_TRANSFER ?? new URL('../static/etree-transfer.json', import.meta.url).pathname;
function sets(bases: number) {
  const train = fromRound3(generate3(20261216, bases, ['rail', 'meeting'], [0, 1, 2], { unlinked: true }));
  const dev = fromRound3(generate3(777001, bases, ['rail', 'meeting', 'delivery'], [0, 1, 2], { unlinked: true }));
  const raw = existsSync(transferFile) ? readFileSync(transferFile, 'utf8') : '{"cases":[]}';
  const tj = JSON.parse(raw) as { cases: Array<Omit<Case4, 'domain'> & { family: string }> };
  const transfer: Case4[] = tj.cases.map((c) => ({ ...c, domain: 'contracts' }));
  return { train, dev, transfer, transferSha: createHash('sha256').update(raw).digest('hex').slice(0, 12) };
}

async function cached(name: string, cases: Case4[], dir: string): Promise<{ G: Gathered[]; tokens: number }> {
  const f = `${dir}/${name}.json`;
  if (existsSync(f)) {
    const j = JSON.parse(readFileSync(f, 'utf8')) as { ids: string[]; G: Gathered[]; tokens: number };
    if (j.ids.join() === cases.map((c) => c.id).join()) return { G: j.G, tokens: j.tokens };
  }
  const t0 = tokens;
  const G = await gather(cases, deps, (p) => console.error(`${name}: ${p}`), flag('membership', 'depends') as Membership);
  writeFileSync(f, JSON.stringify({ ids: cases.map((c) => c.id), G, tokens: tokens - t0 }));
  return { G, tokens: tokens - t0 };
}

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
function line(name: string, cases: Case4[], G: Gathered[], cfg: Config) {
  const s = scoreWith(cases, G, cfg);
  return `${name.padEnd(34).slice(0, 34)} ${pct(s.acc)} ${pct(s.consistent)} (${s.bases} bases) ${pct(s.overclaim)} ${pct(s.underclaim)}  readings ${s.readings.toFixed(1)}`;
}
function singleLine(name: string, cases: Case4[], said: string[]) {
  const ok = cases.map((c, i) => said[i] === c.gold);
  const bases = [...new Set(cases.map((c) => c.base))];
  const cons = bases.filter((b) => cases.every((c, i) => c.base !== b || ok[i])).length / bases.length;
  const gu = cases.map((c, i) => [c, i] as const).filter(([c]) => c.gold === UNRES);
  const ga = cases.map((c, i) => [c, i] as const).filter(([c]) => c.gold !== UNRES && c.gold !== CONFL);
  const over = gu.filter(([, i]) => ![UNRES, CONFL].includes(said[i])).length / Math.max(1, gu.length);
  const under = ga.filter(([, i]) => [UNRES, CONFL].includes(said[i])).length / Math.max(1, ga.length);
  return `${name.padEnd(34).slice(0, 34)} ${pct(ok.filter(Boolean).length / cases.length)} ${pct(cons)} (${bases.length} bases) ${pct(over)} ${pct(under)}  1 call`;
}

async function main() {
  const dir = flag('cache', '/tmp/etree4-cache');
  mkdirSync(dir, { recursive: true });
  const { train, dev, transfer, transferSha } = sets(Number(flag('bases', '8')));

  if (args[0] === 'prompt') {
    const instr = readFileSync(args[1], 'utf8').trim();
    const on = flag('on', 'train');
    const cases = on === 'train' ? train : on === 'dev' ? dev : transfer;
    const said = await singleCall(cases, deps, instr);
    console.log(singleLine(`prompt on ${on}`, cases, said));
    const n = Number(flag('failures', '0'));
    const fails = cases.map((c, i) => ({ c, s: said[i] })).filter((x) => x.s !== x.c.gold);
    for (const f of fails.slice(0, n)) console.log(JSON.stringify({ id: f.c.id, question: f.c.question, records: f.c.records.map((r) => `${r.id}: ${r.text}`), gold: f.c.gold, said: f.s }));
    console.error(`tokens: ${tokens}`);
    return;
  }

  console.log(`train ${train.length} · dev ${dev.length} · transfer ${transfer.length} (sha ${transferSha})`);
  const T = await cached('train', train, dir);
  const D = await cached('dev', dev, dir);
  if (args[0] === 'gather') {
    console.log(`gathered: train ${T.tokens} · dev ${D.tokens} tokens`);
    return;
  }
  const X = await cached('transfer', transfer, dir);
  console.log(`gather tokens: train ${T.tokens} · dev ${D.tokens} · transfer ${X.tokens}`);

  // Learn on train (proposals) + dev (acceptance); freeze.
  const L = learn({ cases: train, G: T.G }, { cases: dev, G: D.G });
  console.log('\nlearning (an edit is proposed only if it flips a training failure; accepted only if dev consistency rises):');
  for (const [k, st] of L.steps.entries()) {
    console.log(`  step ${k}: ${describe(st.cfg)} — train ${pct(st.train.acc)} / ${pct(st.train.consistent)} · dev ${pct(st.dev.acc)} / ${pct(st.dev.consistent)}`);
    for (const t of st.tried.filter((x) => x.flips > 0)) console.log(`      ${t.accepted ? '✓' : ' '} ${t.edit.padEnd(26)} flips ${String(t.flips).padStart(3)} → dev ${pct(t.dev.acc)} / ${pct(t.dev.consistent)}`);
  }
  const cfg = L.cfg;
  console.log(`  frozen: ${describe(cfg)}`);

  const variants: Array<[string, Config]> = [
    ['seed (choice, commit)', SEED],
    ['learned', cfg],
    ['learned − set (ref → choice)', { ...cfg, ref: 'choice' }],
    ['learned − agree (→ commit)', { ...cfg, combine: 'commit' }],
    ['learned − both', { ...cfg, ref: 'choice', combine: 'commit' }],
    ['learned − checks', { ...cfg, checks: [] }],
  ];
  const singles: Array<[string, string]> = [
    ['direct', 'Answer the question using only these records.'],
    ...flags('prompt').map((f, i): [string, string] => [`prompt ${i + 1} (${f.split('/').pop()})`, readFileSync(f, 'utf8').trim()]),
  ];
  for (const [name, cases, G] of [
    ['dev (generated, fresh seed)', dev, D.G],
    [`transfer (independent, ${transferSha})`, transfer, X.G],
  ] as Array<[string, Case4[], Gathered[]]>) {
    console.log(`\n${name}: ${''.padEnd(14)}  acc consist          over under`);
    for (const [n, c] of variants) console.log('  ' + line(n, cases, G, c));
    for (const [n, instr] of singles) {
      const said = await singleCall(cases, deps, instr);
      console.log('  ' + singleLine(n, cases, said));
    }
  }

  // Transfer detail: by family and variant, with intervals.
  console.log('\ntransfer by family/variant (learned vs seed vs learned−set vs learned−agree):');
  const groups = [...new Set(transfer.map((c) => `${(c as Case4 & { family?: string }).family}/${c.variant}`))].sort();
  for (const g of groups) {
    const ix = transfer.map((c, i) => (`${c.family}/${c.variant}` === g ? i : -1)).filter((i) => i >= 0);
    const acc = (cf: Config) => pct(scoreWith(transfer, X.G, cf, ix).acc);
    console.log(`  ${g.padEnd(36)} n=${String(ix.length).padStart(3)}  ${acc(cfg)} ${acc(SEED)} ${acc({ ...cfg, ref: 'choice' })} ${acc({ ...cfg, combine: 'commit' })}`);
  }
  const bs = bootstrap(transfer, X.G, cfg);
  const bs0 = bootstrap(transfer, X.G, SEED);
  console.log(`\n90% intervals over transfer bases — learned: acc [${bs.acc.map(pct).join(',')}] consistent [${bs.consistent.map(pct).join(',')}] · seed: acc [${bs0.acc.map(pct).join(',')}] consistent [${bs0.consistent.map(pct).join(',')}]`);

  // Sample efficiency: learn from k transfer bases (as both proposal and acceptance set), evaluate on the rest.
  console.log('\nsample efficiency on transfer (mean over 6 draws; consistency on held-out bases):');
  const tb = [...new Set(transfer.map((c) => c.base))];
  for (const k of [0, 2, 4, 8]) {
    const r: Record<string, number[]> = { seed: [], frozen: [] };
    for (let draw = 0; draw < 6; draw++) {
      let s = 31 * (draw + 1) + k;
      const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
      const pickB = new Set([...tb].sort(() => rnd() - 0.5).slice(0, k));
      const inK = transfer.map((c, i) => (pickB.has(c.base) ? i : -1)).filter((i) => i >= 0);
      const rest = transfer.map((c, i) => (pickB.has(c.base) ? -1 : i)).filter((i) => i >= 0);
      const kc = { cases: inK.map((i) => transfer[i]), G: inK.map((i) => X.G[i]) };
      for (const [name, start] of [['seed', SEED], ['frozen', cfg]] as Array<[string, Config]>) {
        const got = k ? learn(kc, kc, start).cfg : start;
        r[name].push(scoreWith(transfer, X.G, got, rest).consistent);
      }
    }
    const m = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    console.log(`  k=${k}: from seed ${pct(m(r.seed))} · from frozen ${pct(m(r.frozen))}`);
  }

  // A few transfer decisions, for reading.
  console.log('\nsample transfer decisions (learned):');
  for (const i of transfer.map((_, i) => i).filter((i) => transfer[i].family === 'can-ship').slice(0, 5)) {
    const d = decideWith(transfer[i], X.G[i], cfg);
    console.log(`  ${transfer[i].id} gold ${transfer[i].gold} said ${d.said} | ${d.readings.map((x) => `${x.ref}→${x.said}`).join('; ')}${d.note ? ` (${d.note})` : ''}`);
  }
  if (flag('out', '')) writeFileSync(flag('out', ''), JSON.stringify({ transferSha, learned: cfg, steps: L.steps.map((s) => ({ cfg: s.cfg, train: s.train, dev: s.dev, tried: s.tried })) }));
  console.error(`tokens this run: ${tokens} ($${(tokens * 0.042e-6).toFixed(4)})`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
