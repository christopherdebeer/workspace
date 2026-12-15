/**
 * jev · lab experiment 12, round 6 — the representation check.
 *
 * Rounds 4–5 tried to learn question programs before showing that any program could solve the
 * transfer cases. Round 6 writes one by hand from a small typed vocabulary (after Astra's
 * proposal) and tests it on the frozen transfer set. No learning.
 *
 * Terms (Jev makes each judgment; code composes them):
 *   modality       per record: plan / expectation / observation / none
 *   supersedes     per record: which other record here corrects, replaces or retracts it, if any
 *   still_possible per mention: one of the competing alternatives the answer turns on, still possible?
 *   answer_if      under one alternative (or none), from the labelled, unsuperseded records: the answer
 *   would_change   code: do the conditional answers differ?
 *
 * The output is an answer and an account: the open alternatives and what follows under each.
 */
import type { Questions } from './types';
import { UNRES, CONFL } from './etree';
import type { Case4 } from './etree4';
import type { Asker } from './etree5';

export type Kind = 'plan' | 'expectation' | 'observation' | 'none';
export const KINDS: Record<Kind, string> = {
  plan: 'something scheduled, planned, booked or ordered in advance',
  expectation: 'something expected or forecast beforehand',
  observation: 'what actually happened or is actually the case, recorded at or after the time',
  none: 'none of these (a policy, a description of how something works, an unrelated remark)',
};

/* ── the terms: one Jev question each, fixed wording ─────────────────── */

export const TERM = {
  modality: (rid: string) => `What kind of claim does record ${rid} make?`,
  supersedes: (rid: string) =>
    `Is record ${rid} explicitly corrected, replaced or retracted by another record here? If so, which one; if not, none. A record that merely disagrees, guesses or expects something different does not count.`,
  still_possible: (m: string) =>
    `Is the ${m} one of the competing alternatives that the answer to the question turns on — something that may or may not be what actually holds, such that the answer could differ depending on whether it is — and do the records still leave it possible? Answer no if it is merely mentioned, or if the records rule it out.`,
  answer_if: (assume: string | undefined, labelled: boolean) =>
    (assume ? `Suppose that the ${assume} is what actually holds. ` : '') +
    `Using only these records${labelled ? ', each labelled with the kind of claim it makes,' : ''} answer the question. Count plans and expectations as evidence only if the question asks what was planned or expected; otherwise only reports of what actually happened or is actually the case settle it. Combine records where the answer needs more than one. Answer "${UNRES}" if the records do not establish the answer, and "${CONFL}" if first-hand records disagree about the same thing.`,
};

const recs = (rs: Array<{ id: string; text: string }>) => Object.fromEntries(rs.map((r) => [r.id, r.text]));
const top = (p: Record<string, number> | undefined) => Object.entries(p ?? {}).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
const answerQ = (options: string[], assume: string | undefined, labelled: boolean) => ({
  type: 'choice' as const,
  instructions: TERM.answer_if(assume, labelled),
  criteria: { ...Object.fromEntries(options.map((o) => [o, null])), [UNRES]: 'the records do not establish it', [CONFL]: 'first-hand records disagree about it' },
});

/* ── composition ────────────────────────────────────────────────────── */

export interface Options6 {
  modality: boolean;
  supersedes: boolean;
  still_possible: boolean;
  /** false: commit to the likeliest alternative instead of checking whether the answer would change. */
  would_change: boolean;
  /** post-hoc diagnostic: ask supersedes and still_possible one judgment per item, as the term suites do. */
  separate?: boolean;
}
export const FULL: Options6 = { modality: true, supersedes: true, still_possible: true, would_change: true };

export interface Account {
  said: string;
  /** the open alternatives and the answer under each; empty when nothing was open. */
  alternatives: Array<{ alt: string; p: number; answer: string }>;
  /** would_change: did the conditional answers differ? */
  open: boolean;
  dropped: Array<{ id: string; by: string }>;
  kinds: Record<string, Kind>;
}

export async function run6(cases: Case4[], A: Asker, o: Options6 = FULL, label = 'r6'): Promise<Account[]> {
  // 1–3: modality, supersedes, still_possible — three items per case, independent of each other
  // (or, with `separate`, one item per record / per mention for the latter two).
  if (o.separate) return run6sep(cases, A, o, label);
  const [mod, sup, poss] = await Promise.all([
    o.modality
      ? A.ask(
          cases.map((c) => ({
            state: { records: recs(c.records) },
            questions: Object.fromEntries(c.records.map((r) => [`k_${r.id}`, { type: 'choice', instructions: TERM.modality(r.id), criteria: { ...KINDS } }])) as Questions,
          })),
          `${label} · modality`,
        )
      : Promise.resolve(null),
    o.supersedes
      ? A.ask(
          cases.map((c) => ({
            state: { records: recs(c.records) },
            questions: Object.fromEntries(
              c.records.map((r) => [`s_${r.id}`, { type: 'choice', instructions: TERM.supersedes(r.id), criteria: { none: null, ...Object.fromEntries(c.records.filter((x) => x.id !== r.id).map((x) => [x.id, null])) } }]),
            ) as Questions,
          })),
          `${label} · supersedes`,
        )
      : Promise.resolve(null),
    o.still_possible
      ? A.ask(
          cases.map((c) => ({
            state: { question: c.question, records: recs(c.records) },
            questions: Object.fromEntries(c.mentions.map((m, k) => [`p${k}`, { type: 'noul', instructions: TERM.still_possible(m) }])) as Questions,
          })),
          `${label} · still_possible`,
        )
      : Promise.resolve(null),
  ]);

  // 4: answer_if under each alternative (or once, with none), over labelled, unsuperseded records.
  const prep = cases.map((c, i) => {
    const kinds: Record<string, Kind> = {};
    if (mod) for (const r of c.records) kinds[r.id] = (top(mod[i]?.[`k_${r.id}`]?.probabilities as Record<string, number>)[0] || 'none') as Kind;
    const dropped: Account['dropped'] = [];
    if (sup)
      for (const r of c.records) {
        const [by, p] = top(sup[i]?.[`s_${r.id}`]?.probabilities as Record<string, number>);
        if (by && by !== 'none' && p >= 0.5) dropped.push({ id: r.id, by });
      }
    const kept = c.records.filter((r) => !dropped.some((d) => d.id === r.id));
    const shown = Object.fromEntries(kept.map((r) => [r.id, o.modality ? `[${kinds[r.id]}] ${r.text}` : r.text]));
    const alts = poss
      ? c.mentions
          .map((m, k) => [m, poss[i]?.[`p${k}`]?.noul ?? 0] as [string, number])
          .filter(([, p]) => p >= 0.5)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
      : [];
    return { kinds, dropped, shown, alts };
  });
  const jobs: Array<{ ci: number; alt?: string; p: number }> = [];
  prep.forEach((x, ci) => (x.alts.length ? x.alts.forEach(([alt, p]) => jobs.push({ ci, alt, p })) : jobs.push({ ci, p: 1 })));
  const ans = await A.ask(
    jobs.map((j) => ({
      state: { question: cases[j.ci].question, records: prep[j.ci].shown, ...(j.alt ? { assumption: `the ${j.alt} is what actually holds` } : {}) },
      questions: { a: answerQ(cases[j.ci].options, j.alt, o.modality) } as Questions,
    })),
    `${label} · answer_if`,
  );

  // 5: would_change — code.
  return cases.map((_, ci) => {
    const mine = jobs.map((j, k) => ({ j, a: top(ans[k]?.a?.probabilities as Record<string, number>)[0] })).filter((x) => x.j.ci === ci);
    const alternatives = mine.filter((x) => x.j.alt).map((x) => ({ alt: x.j.alt!, p: x.j.p, answer: x.a }));
    const answers = [...new Set(mine.map((x) => x.a))];
    const open = answers.length > 1;
    const said = !o.would_change ? mine[0].a : open ? UNRES : answers[0];
    return { said, alternatives, open, dropped: prep[ci].dropped, kinds: prep[ci].kinds };
  });
}

async function run6sep(cases: Case4[], A: Asker, o: Options6, label: string): Promise<Account[]> {
  const supJobs = cases.flatMap((c, ci) => c.records.map((r) => ({ ci, rid: r.id })));
  const possJobs = cases.flatMap((c, ci) => c.mentions.map((m, k) => ({ ci, k })));
  const [supA, possA] = await Promise.all([
    A.ask(
      supJobs.map(({ ci, rid }) => ({
        state: { records: recs(cases[ci].records) },
        questions: { j: { type: 'choice', instructions: TERM.supersedes(rid), criteria: { none: null, ...Object.fromEntries(cases[ci].records.filter((x) => x.id !== rid).map((x) => [x.id, null])) } } } as Questions,
      })),
      `${label} · supersedes (separate)`,
    ),
    A.ask(
      possJobs.map(({ ci, k }) => ({ state: { question: cases[ci].question, records: recs(cases[ci].records) }, questions: { j: { type: 'noul', instructions: TERM.still_possible(cases[ci].mentions[k]) } } as Questions })),
      `${label} · still_possible (separate)`,
    ),
  ]);
  // Re-express as the batched shapes and reuse the composition.
  const sup = cases.map((_, ci) => Object.fromEntries(supJobs.map((j, i) => [j, i] as const).filter(([j]) => j.ci === ci).map(([j, i]) => [`s_${j.rid}`, supA[i]?.j])));
  const poss = cases.map((_, ci) => Object.fromEntries(possJobs.map((j, i) => [j, i] as const).filter(([j]) => j.ci === ci).map(([j, i]) => [`p${j.k}`, possA[i]?.j])));
  const stub: Asker = {
    ask: async (items: Array<{ state: unknown; questions: Questions }>, l: string) => {
      const q = Object.keys(items[0]?.questions ?? {})[0] ?? '';
      if (q.startsWith('s_')) return sup as never;
      if (q.startsWith('p')) return poss as never;
      return A.ask(items, l);
    },
  } as unknown as Asker;
  return run6(cases, stub, { ...o, separate: false }, label);
}

export function accountText(a: Account): string {
  const alts = a.alternatives.length ? a.alternatives.map((x) => `if ${x.alt}: ${x.answer}`).join('; ') : 'nothing open';
  return `${a.said}${a.open ? ' — open: ' : ' — '}${alts}${a.dropped.length ? ` · superseded ${a.dropped.map((d) => `${d.id}←${d.by}`).join(' ')}` : ''}`;
}

/* ── term suites: each judgment alone, on contrast cases ────────────── */

export type TermCase =
  | { term: 'modality'; id: string; domain: string; records: Array<{ id: string; text: string }>; target: string; expected: Kind }
  | { term: 'supersedes'; id: string; domain: string; records: Array<{ id: string; text: string }>; target: string; expected: string }
  | { term: 'still_possible'; id: string; domain: string; question: string; records: Array<{ id: string; text: string }>; candidate: string; expected: boolean }
  | { term: 'answer_if'; id: string; domain: string; question: string; records: Array<{ id: string; text: string }>; options: string[]; assume: string; expected: string };

export async function judgeTerms(cs: TermCase[], A: Asker): Promise<Array<{ said: string; ok: boolean }>> {
  const res = await A.ask(
    cs.map((c) => {
      switch (c.term) {
        case 'modality':
          return { state: { records: recs(c.records) }, questions: { j: { type: 'choice', instructions: TERM.modality(c.target), criteria: { ...KINDS } } } as Questions };
        case 'supersedes':
          return {
            state: { records: recs(c.records) },
            questions: { j: { type: 'choice', instructions: TERM.supersedes(c.target), criteria: { none: null, ...Object.fromEntries(c.records.filter((x) => x.id !== c.target).map((x) => [x.id, null])) } } } as Questions,
          };
        case 'still_possible':
          return { state: { question: c.question, records: recs(c.records) }, questions: { j: { type: 'noul', instructions: TERM.still_possible(c.candidate) } } as Questions };
        case 'answer_if':
          return { state: { question: c.question, records: recs(c.records), assumption: `the ${c.assume} is what actually holds` }, questions: { j: answerQ(c.options, c.assume, false) } as Questions };
      }
    }),
    'r6 · terms',
  );
  return cs.map((c, i) => {
    const said = c.term === 'still_possible' ? String((res[i]?.j?.noul ?? 0) >= 0.5) : top(res[i]?.j?.probabilities as Record<string, number>)[0];
    return { said, ok: said === String(c.expected) };
  });
}
