/**
 * jev · lab experiment 12, round 4 — learning the answer form of an intermediate question.
 *
 * Round 3 showed that changing "which one?" (a choice) into "which ones?" (a set) — a change
 * a teacher made — fixed most ambiguity failures. Round 4 asks whether the system can find
 * that change itself from failures, and whether it then uses it on independently written
 * cases in a domain it has never seen ("Can this producer change ship?").
 *
 * The learner is given generic building blocks, never a diagnosis:
 *   ref     the question "which of these does the answer depend on?" — asked as a CHOICE
 *           (a distribution over the mentions) or as a SET (one membership noul each)
 *   sought  "what is the question asking for — plan, expectation, or what is actually the case?"
 *           — as a choice or a set
 *   combine COMMIT to the likeliest reading, or require every plausible reading to AGREE
 *   checks  per-record checks from round 3's genome (entity, certainty, superseded, relevant)
 *
 * Everything Jev is asked is asked once, for the union of what any configuration could need
 * (`gather`); a configuration is then a pure function of those answers (`decideWith`), so the
 * learner can search configurations without paying again. Wording is domain-neutral and was
 * fixed before the transfer cases were written.
 */
import type { Answers, Questions } from './types';
import { UNRES, CONFL, PEOPLE, type Case as Case3, type Deps } from './etree';

export interface Case4 {
  id: string;
  base: string;
  domain: string;
  family?: string;
  variant: string;
  question: string;
  records: Array<{ id: string; text: string }>;
  /** the plain answers on offer; unresolved and conflicting are always added. */
  options: string[];
  /** every named thing in the records, as a tagger would give it. */
  mentions: string[];
  gold: string;
}

/** Round-3 cases in round-4 form: values become options; mentions add the people a tagger would find. */
export function fromRound3(cs: Case3[]): Case4[] {
  return cs.map((c) => ({
    id: c.id,
    base: c.base,
    domain: c.domain,
    variant: c.variant,
    question: c.question,
    records: c.records,
    options: c.values,
    mentions: [...new Set([...c.entities, ...PEOPLE.filter((p) => c.question.includes(p) || c.records.some((r) => r.text.includes(p)))])].sort(),
    gold: c.gold,
  }));
}

type Modality = 'plan' | 'expectation' | 'observation';
const MODAL4: Record<Modality, string> = {
  plan: 'what was scheduled, planned, booked or ordered in advance',
  expectation: 'what was expected or forecast beforehand',
  observation: 'what actually happened or is actually the case, as recorded at or after the time',
};
const MODALS = Object.keys(MODAL4) as Modality[];
export type CheckId = 'entity' | 'certainty' | 'superseded' | 'relevant';
export const CHECKS: CheckId[] = ['entity', 'certainty', 'superseded', 'relevant'];

/** Everything Jev said about one case, for every configuration. */
export interface Gathered {
  refChoice: Record<string, number>;
  refSet: Record<string, number>;
  soughtChoice: Record<string, number>;
  soughtSet: Record<string, number>;
  /** key `${ref}|${sought}` → per record: does it bear, and which answer does it support. */
  rows: Record<string, Array<{ id: string; bears: number; answer: string; pa: number }>>;
  /** key `${recordId}|${check}` → how far the record survives the check. */
  checks: Record<string, number>;
  /** for cost accounting: per-record items asked under each reading. */
  items: number;
}

export interface Config {
  ref: 'choice' | 'set';
  sought: 'choice' | 'set';
  combine: 'commit' | 'agree';
  checks: CheckId[];
}
export const SEED: Config = { ref: 'choice', sought: 'choice', combine: 'commit', checks: [] };
export const PLAUSIBLE = 0.25;
const recordsOf = (c: Case4) => Object.fromEntries(c.records.map((r) => [r.id, r.text]));
const top = (p: Record<string, number>) => Object.entries(p).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];

/** The readings a configuration carries: [value, weight]. A set may be empty — no referent. */
function readings(form: 'choice' | 'set', choice: Record<string, number>, set: Record<string, number>): Array<[string, number]> {
  if (form === 'set') return Object.entries(set).filter(([, p]) => p >= 0.5).sort((a, b) => (choice[b[0]] ?? 0) - (choice[a[0]] ?? 0)).slice(0, 4);
  const sorted = Object.entries(choice).sort((a, b) => b[1] - a[1]);
  return sorted.filter(([, p], i) => i === 0 || p >= PLAUSIBLE).slice(0, 4);
}

/** Ask Jev everything any configuration could need, batched across cases. */
/**
 * How a mention's membership in the reference set is asked. 'depends' is the
 * pre-registered round-4 wording; on dev it said yes to everything in the
 * reference chain (the person, near-miss services), so 'candidate' (round 4b)
 * asks whether the mention could be the thing the question is about.
 */
export const MEMBERSHIP = {
  depends: (m: string) => `Does the answer to the question depend on the ${m} — do the records tie the question to it? Answer yes even if they also tie it to something else.`,
  candidate: (m: string) =>
    `Could the ${m} be the very thing the question asks about — the one whose answer is wanted, not merely something linked to it or similar to it? Answer yes if the records leave it open that the question means the ${m}, even if something else is likelier.`,
} as const;
export type Membership = keyof typeof MEMBERSHIP;

export async function gather(cases: Case4[], d: Deps, onPhase?: (s: string) => void, membership: Membership = 'depends'): Promise<Gathered[]> {
  onPhase?.('establish');
  const est = await d.decideMany(
    cases.map((c) => ({
      state: { records: recordsOf(c), question: c.question },
      questions: {
        ref: { type: 'choice', instructions: 'Which of these does the answer to the question depend on?', criteria: Object.fromEntries(c.mentions.map((m) => [m, null])) },
        ...Object.fromEntries(
          c.mentions.map((m, k) => [`in${k}`, { type: 'noul', instructions: MEMBERSHIP[membership](m) }]),
        ),
        sought: { type: 'choice', instructions: 'What is the question asking for?', criteria: { ...MODAL4 } },
        ...Object.fromEntries(MODALS.map((m) => [`s_${m}`, { type: 'noul', instructions: `Is the question asking for ${MODAL4[m]}?` }])),
      } as Questions,
    })),
    'r4 · establish',
  );
  const g: Gathered[] = cases.map((c, i) => ({
    refChoice: { ...(est[i]?.ref?.probabilities ?? {}) },
    refSet: Object.fromEntries(c.mentions.map((m, k) => [m, est[i]?.[`in${k}`]?.noul ?? 0])),
    soughtChoice: { ...(est[i]?.sought?.probabilities ?? {}) },
    soughtSet: Object.fromEntries(MODALS.map((m) => [m, est[i]?.[`s_${m}`]?.noul ?? 0])),
    rows: {},
    checks: {},
    items: 0,
  }));

  // Every reading any configuration could carry.
  onPhase?.('per record');
  const jobs: Array<{ ci: number; key: string; rid: string; state: unknown; questions: Questions }> = [];
  cases.forEach((c, ci) => {
    const G = g[ci];
    const refs = new Set([...readings('choice', G.refChoice, G.refSet), ...readings('set', G.refChoice, G.refSet)].map(([r]) => r));
    const soughts = new Set([...readings('choice', G.soughtChoice, G.soughtSet), ...readings('set', G.soughtChoice, G.soughtSet)].map(([s]) => s));
    for (const ref of refs)
      for (const so of soughts) {
        const key = `${ref}|${so}`;
        G.rows[key] = [];
        for (const r of c.records) {
          G.items++;
          jobs.push({
            ci,
            key,
            rid: r.id,
            state: { question: c.question, interpretation: { about: ref, seeking: MODAL4[so as Modality] ?? so }, record: r.text },
            questions: {
              bears: { type: 'noul', instructions: `Under this interpretation: does the record report ${MODAL4[so as Modality] ?? so} for the ${ref} itself — not something else, and not a different kind of record?` },
              answer: { type: 'choice', instructions: `Which of these answers to the question does this record support, for the ${ref}?`, criteria: Object.fromEntries(c.options.map((o) => [o, null])) },
            } as Questions,
          });
        }
      }
  });
  const res = await d.decideMany(jobs.map(({ state, questions }) => ({ state, questions })), 'r4 · per record');
  jobs.forEach((j, i) => {
    const [answer, pa] = top(res[i]?.answer?.probabilities ?? {});
    g[j.ci].rows[j.key].push({ id: j.rid, bears: res[i]?.bears?.noul ?? 0, answer, pa });
  });

  // Checks depend on the record, not the reading: ask each bearing record once, all checks in one item.
  onPhase?.('checks');
  const cj: Array<{ ci: number; rid: string; state: unknown; questions: Questions }> = [];
  cases.forEach((c, ci) => {
    const bearing = new Set(Object.values(g[ci].rows).flatMap((rs) => rs.filter((r) => r.bears >= 0.5).map((r) => r.id)));
    for (const rid of bearing)
      cj.push({
        ci,
        rid,
        state: { question: c.question, records: recordsOf(c) },
        questions: {
          entity: { type: 'choice', instructions: `Looking at all the records together: which one, exactly, is record ${rid} about?`, criteria: Object.fromEntries(c.mentions.map((m) => [m, null])) },
          certainty: { type: 'choice', instructions: `How does record ${rid} state what it says?`, criteria: { fact: 'as a definite fact', tentative: 'only as something that might, probably or possibly be so' } },
          superseded: { type: 'noul', instructions: `Is record ${rid} explicitly corrected or superseded by a later record here?` },
          relevant: { type: 'noul', instructions: `Does record ${rid} bear on the question at all?` },
        } as Questions,
      });
  });
  const cres = await d.decideMany(cj.map(({ state, questions }) => ({ state, questions })), 'r4 · checks');
  cj.forEach((j, i) => {
    const a = cres[i];
    const G = g[j.ci];
    for (const [m, p] of Object.entries(a?.entity?.probabilities ?? {})) G.checks[`${j.rid}|entity=${m}`] = p;
    G.checks[`${j.rid}|certainty`] = a?.certainty?.probabilities?.fact ?? 0;
    G.checks[`${j.rid}|superseded`] = 1 - (a?.superseded?.noul ?? 0);
    G.checks[`${j.rid}|relevant`] = a?.relevant?.noul ?? 0;
  });
  return g;
}

export interface Decision {
  said: string;
  /** readings carried, with what each concluded. */
  readings: Array<{ ref: string; sought: string; w: number; said: string }>;
  note?: string;
}

/** Pure: what a configuration concludes from what Jev said. */
export function decideWith(c: Case4, G: Gathered, cfg: Config): Decision {
  const refs = readings(cfg.ref, G.refChoice, G.refSet);
  const soughts = readings(cfg.sought, G.soughtChoice, G.soughtSet);
  if (!refs.length) return { said: UNRES, readings: [], note: 'no referent' };
  if (!soughts.length) return { said: UNRES, readings: [], note: 'nothing sought' };
  const out: Decision['readings'] = [];
  for (const [ref, wr] of refs)
    for (const [so, ws] of soughts) {
      const rows = G.rows[`${ref}|${so}`] ?? [];
      const used = rows.filter((r) => {
        if (r.bears < 0.5) return false;
        for (const ck of cfg.checks) {
          const pass = ck === 'entity' ? G.checks[`${r.id}|entity=${ref}`] : G.checks[`${r.id}|${ck}`];
          if (pass !== undefined && pass < 0.5) return false;
        }
        return true;
      });
      const answers = [...new Set(used.map((r) => r.answer))];
      out.push({ ref, sought: so, w: wr * ws, said: answers.length === 0 ? UNRES : answers.length === 1 ? answers[0] : CONFL });
    }
  out.sort((a, b) => b.w - a.w);
  if (cfg.combine === 'commit') return { said: out[0].said, readings: out };
  const said = [...new Set(out.map((x) => x.said))];
  return { said: said.length === 1 ? said[0] : UNRES, readings: out, note: out.length > 1 ? (said.length === 1 ? `${out.length} readings agree` : `${out.length} readings disagree`) : undefined };
}

/* ── scoring ───────────────────────────────────────────────────────────── */

export interface Score {
  n: number;
  acc: number;
  /** bases where every variant is right. */
  consistent: number;
  bases: number;
  /** asserted an answer where gold is unresolved. */
  overclaim: number;
  /** said unresolved/conflicting where gold is an answer. */
  underclaim: number;
  /** per-case reading count — the cost driver. */
  readings: number;
}
export function scoreWith(cases: Case4[], G: Gathered[], cfg: Config, idx?: number[]): Score & { ok: boolean[] } {
  const ix = idx ?? cases.map((_, i) => i);
  const ok: boolean[] = [];
  let reads = 0;
  for (const i of ix) {
    const d = decideWith(cases[i], G[i], cfg);
    ok.push(d.said === cases[i].gold);
    reads += Math.max(1, d.readings.length);
  }
  const bases = [...new Set(ix.map((i) => cases[i].base))];
  const consistent = bases.filter((b) => ix.every((i, k) => cases[i].base !== b || ok[k])).length;
  const unres = ix.map((i, k) => [cases[i], ok[k]] as const);
  const goldU = unres.filter(([c]) => c.gold === UNRES);
  const goldA = unres.filter(([c]) => c.gold !== UNRES && c.gold !== CONFL);
  const said = (i: number) => decideWith(cases[i], G[i], cfg).said;
  return {
    ok,
    n: ix.length,
    acc: ok.filter(Boolean).length / Math.max(1, ix.length),
    consistent: consistent / Math.max(1, bases.length),
    bases: bases.length,
    overclaim: goldU.filter(([c, k]) => !k && ![UNRES, CONFL].includes(said(cases.indexOf(c)))).length / Math.max(1, goldU.length),
    underclaim: goldA.filter(([c]) => [UNRES, CONFL].includes(said(cases.indexOf(c)))).length / Math.max(1, goldA.length),
    readings: reads / Math.max(1, ix.length),
  };
}

/** Bootstrap over base cases (siblings share evidence): a 90% interval for consistency and accuracy. */
export function bootstrap(cases: Case4[], G: Gathered[], cfg: Config, n = 1000, seed = 7): { acc: [number, number]; consistent: [number, number] } {
  const bases = [...new Set(cases.map((c) => c.base))];
  const byBase = new Map(bases.map((b) => [b, cases.map((c, i) => (c.base === b ? i : -1)).filter((i) => i >= 0)]));
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const accs: number[] = [];
  const cons: number[] = [];
  const okAll = scoreWith(cases, G, cfg).ok;
  for (let k = 0; k < n; k++) {
    let right = 0;
    let tot = 0;
    let cb = 0;
    for (let j = 0; j < bases.length; j++) {
      const ix = byBase.get(bases[Math.floor(rnd() * bases.length)])!;
      const r = ix.filter((i) => okAll[i]).length;
      right += r;
      tot += ix.length;
      if (r === ix.length) cb++;
    }
    accs.push(right / tot);
    cons.push(cb / bases.length);
  }
  const q = (xs: number[], p: number) => xs.sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))];
  return { acc: [q(accs, 0.05), q(accs, 0.95)], consistent: [q(cons, 0.05), q(cons, 0.95)] };
}

/* ── the learner ───────────────────────────────────────────────────────── */

export type Edit = { kind: 'ref' | 'sought' | 'combine' } | { kind: 'add' | 'drop'; check: CheckId };
const label = (e: Edit) => ('check' in e ? `${e.kind} ${e.check}` : e.kind === 'combine' ? 'combine: commit ↔ agree' : `${e.kind}: choice ↔ set`);
function apply(cfg: Config, e: Edit): Config {
  if (e.kind === 'ref') return { ...cfg, ref: cfg.ref === 'choice' ? 'set' : 'choice' };
  if (e.kind === 'sought') return { ...cfg, sought: cfg.sought === 'choice' ? 'set' : 'choice' };
  if (e.kind === 'combine') return { ...cfg, combine: cfg.combine === 'commit' ? 'agree' : 'commit' };
  if (e.kind === 'add') return { ...cfg, checks: [...cfg.checks, e.check] };
  return { ...cfg, checks: cfg.checks.filter((c) => !('check' in e) || c !== e.check) };
}
function edits(cfg: Config): Edit[] {
  return [
    { kind: 'ref' },
    { kind: 'sought' },
    { kind: 'combine' },
    ...CHECKS.filter((c) => !cfg.checks.includes(c)).map((check) => ({ kind: 'add' as const, check })),
    ...cfg.checks.map((check) => ({ kind: 'drop' as const, check })),
  ];
}

export interface LearnStep {
  cfg: Config;
  train: Score;
  dev: Score;
  tried: Array<{ edit: string; flips: number; dev: Score; accepted?: boolean }>;
}
type Move = { label: string; to: Config };
/**
 * Greedy, one edit at a time. An edit is proposed only if it flips at least one current
 * failure on the training cases; it is accepted only if it raises whole-case consistency on
 * the separate development cases (ties: accuracy, then fewer readings).
 */
export function learn(train: { cases: Case4[]; G: Gathered[] }, dev: { cases: Case4[]; G: Gathered[] }, start: Config = SEED, maxSteps = 8): { cfg: Config; steps: LearnStep[] } {
  let cfg = start;
  const steps: LearnStep[] = [];
  const better = (a: Score, b: Score) => a.consistent - b.consistent || a.acc - b.acc || b.readings - a.readings;
  for (let k = 0; k < maxSteps; k++) {
    const tr = scoreWith(train.cases, train.G, cfg);
    const dv = scoreWith(dev.cases, dev.G, cfg);
    const tried: LearnStep['tried'] = [];
    // Single edits first; only if none is accepted, pairs (two forms can pay only together).
    const singles: Move[] = edits(cfg).map((e) => ({ label: label(e), to: apply(cfg, e) }));
    const pairs: Move[] = edits(cfg).flatMap((e, i) => edits(cfg).slice(i + 1).map((f) => ({ label: `${label(e)} + ${label(f)}`, to: apply(apply(cfg, e), f) })));
    let chosen: Move | undefined;
    for (const moves of [singles, pairs]) {
      const here: Array<LearnStep['tried'][number] & { to: Config }> = [];
      for (const m of moves) {
        const tn = scoreWith(train.cases, train.G, m.to);
        const flips = tn.ok.filter((o, i) => o && !tr.ok[i]).length;
        here.push({ edit: m.label, flips, dev: scoreWith(dev.cases, dev.G, m.to), to: m.to });
      }
      const ok = here.filter((t) => t.flips > 0 && t.dev.consistent > dv.consistent + 1e-9).sort((a, b) => better(b.dev, a.dev));
      if (ok[0]) ok[0].accepted = true;
      tried.push(...here.map(({ to: _to, ...t }) => t));
      if (ok[0]) {
        chosen = { label: ok[0].edit, to: ok[0].to };
        break;
      }
    }
    steps.push({ cfg, train: tr, dev: dv, tried });
    if (!chosen) break;
    cfg = chosen.to;
  }
  return { cfg, steps };
}
export const describe = (cfg: Config) => `ref: ${cfg.ref} · sought: ${cfg.sought} · combine: ${cfg.combine} · checks: [${cfg.checks.join(', ')}]`;

/** Single-call controls on round-4 cases (for the transfer comparison). */
export async function singleCall(cases: Case4[], d: Deps, instructions: string): Promise<string[]> {
  const res = await d.decideMany(
    cases.map((c) => ({
      state: { records: recordsOf(c), question: c.question },
      questions: {
        a: {
          type: 'choice',
          instructions,
          criteria: { ...Object.fromEntries(c.options.map((o) => [o, null])), [UNRES]: 'the records do not establish it', [CONFL]: 'the records that settle it disagree with each other' },
        },
      } as Questions,
    })),
    'r4 · single call',
  );
  return cases.map((_, i) => top((res[i]?.a?.probabilities ?? {}) as Record<string, number>)[0]);
}
export type { Answers };
