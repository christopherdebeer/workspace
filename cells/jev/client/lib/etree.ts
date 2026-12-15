/**
 * jev · lab experiment 12 — establishing questions (the epistemic tree).
 *
 * Does decomposing an evidence question into reusable auxiliary questions,
 * answered against one shared interpretation, beat answering it directly?
 * The Jeveration lesson, made explicit: decisions that each look plausible
 * cohere only when they are conditioned on a shared state. Here that state is
 * a provisional interpretation (which one is meant, which modality is sought)
 * that every later question sees, with what is established vs assumed.
 *
 * Cases are generated (seeded) in three domains that share one structure:
 * a plan, an expectation and an observation about an entity, among records
 * about confusable entities. Rail and meetings are the development domains;
 * deliveries are held out. Each base case comes in five variants:
 *   base        the observation settles it
 *   change      the decisive observation's value changes → so must the answer
 *   remove      the observation is gone → "unresolved" (the plan is still there, tempting)
 *   distractor  a plausible extra record (an expectation, a confusable entity, a re-plan) → answer unchanged
 *   conflict    a second observation disagrees → "conflicting"
 * With `indirect`, the question names a person, not the entity: a link record ("Ana Ruiz holds a seat
 * on the 20:50 to Hull") has to be bound first, and a decoy link ties someone else to a confusable one.
 *   relink      the person's link moves to the confusable entity → the answer moves with it
 *
 * Conditions (all see the same records and the same candidate spans):
 *   direct       one choice over the values in evidence + unresolved + conflicting
 *   guided       the same, with the decomposition written into the instructions
 *   independent  per record: is it about the one asked? which modality? which value? — each
 *                answered alone; code composes
 *   shared       first establish the interpretation (reference + sought modality), then ask of
 *                each record, under that interpretation, whether it reports the sought thing and
 *                what value; code composes. Two interpretations are carried when the reference is
 *                not settled.
 *   shared+check the same, then the smallest question that tells the two readings of a used record
 *                apart — "which one is record r5 about?", a choice over the entities, with every record
 *                visible — so a lookalike is told apart by contrast; code recomposes. (A first version
 *                re-asked the whole judgment and also dropped genuine second witnesses.)
 *
 * Pure: Jev is reached through the same `Deps` seam as qtree.
 */
import type { Answers, Questions } from './types';

export const UNRES = 'unresolved';
export const CONFL = 'conflicting';
export type Variant = 'base' | 'change' | 'remove' | 'distractor' | 'conflict' | 'relink';
export const VARIANTS: Variant[] = ['base', 'change', 'remove', 'distractor', 'conflict', 'relink'];
export type Modality = 'plan' | 'expectation' | 'observation';
export type DomainName = 'rail' | 'meeting' | 'delivery';

export interface Rec {
  id: string;
  text: string;
}
/** What a record really says — for diagnosis only; no condition reads it. */
export interface RecTruth {
  id: string;
  entity: string;
  modality: Modality;
  value: string;
}
export interface Case {
  id: string;
  base: string;
  domain: DomainName;
  variant: Variant;
  question: string;
  records: Rec[];
  /** candidate spans, as an extractor would give them: every value and every entity named in the records. */
  values: string[];
  entities: string[];
  gold: string;
  truth: RecTruth[];
  /** the question reaches its entity through a link record. */
  indirect?: boolean;
  /** which distractor was added (variant 'distractor'). */
  distractor?: 'expectation' | 'confusable' | 'replan';
}

export interface Deps {
  decideMany(items: Array<{ state: unknown; questions: Questions }>, label: string): Promise<Array<Answers | null>>;
}

/* ── generator ─────────────────────────────────────────────────────────── */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
type R = () => number;
const pick = <T,>(r: R, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const shuffle = <T,>(r: R, xs: T[]): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const other = <T,>(r: R, xs: readonly T[], not: T[]): T => pick(r, xs.filter((x) => !not.includes(x)));

interface Domain {
  name: DomainName;
  values: readonly string[];
  /** a target entity and three confusable ones. */
  entities(r: R): { target: string; near: string[] };
  say: Record<Modality | 'observation2', (e: string, v: string) => string>;
  question(e: string): string;
  link: { say(person: string, e: string): string; question(person: string): string };
}
const PEOPLE = ['Ana Ruiz', 'Tom Okafor', 'Mei Lin', 'Sam Patel', 'Ines Duarte', 'Jon Berg', 'Lola Haddad', 'Raj Iyer', 'Kim Novak', 'Eli Moss'];

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const DESTS = ['Leeds', 'York', 'Hull', 'Derby', 'Leicester', 'Lincoln', 'Durham', 'Preston', 'Chester', 'Carlisle'];
const RAIL: Domain = {
  name: 'rail',
  values: Array.from({ length: 12 }, (_, i) => `platform ${i + 1}`),
  entities(r) {
    const t = 360 + 5 * Math.floor(r() * 190);
    const d = pick(r, DESTS);
    const svc = (m: number, dd: string) => `${hhmm(m)} to ${dd}`;
    return { target: svc(t, d), near: [svc(t + 5, d), svc(t, other(r, DESTS, [d])), svc(t - 9, d)] };
  },
  say: {
    plan: (e, v) => `Timetable: the ${e} is scheduled to depart from ${v}.`,
    expectation: (e, v) => `Platform display, 15 minutes before: the ${e} is expected at ${v}.`,
    observation: (e, v) => `Departure log: the ${e} departed from ${v}, two minutes late.`,
    observation2: (e, v) => `Guard's report: the ${e} left from ${v}.`,
  },
  question: (e) => `Which platform did the ${e} actually leave from?`,
  link: { say: (p, e) => `Booking: ${p} holds a seat on the ${e}.`, question: (p) => `Which platform did ${p}'s train actually leave from?` },
};
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const TOPICS = ['budget review', 'design crit', 'hiring panel', 'quarterly planning', 'safety briefing', 'vendor call', 'board prep', 'retro'];
const MEETING: Domain = {
  name: 'meeting',
  values: ['Room Atlas', 'Room Birch', 'Room Cedar', 'Room Delta', 'Room Elm', 'Room Fjord', 'Room Grove', 'the canteen', 'the boardroom', 'Room Harbour'],
  entities(r) {
    const d = pick(r, DAYS);
    const tp = pick(r, TOPICS);
    return { target: `${d} ${tp}`, near: [`${other(r, DAYS, [d])} ${tp}`, `${d} ${other(r, TOPICS, [tp])}`, `${other(r, DAYS, [d])} ${other(r, TOPICS, [tp])}`] };
  },
  say: {
    plan: (e, v) => `Calendar invite: the ${e} is booked in ${v}.`,
    expectation: (e, v) => `Facilities note: the ${e} will probably have to move to ${v}.`,
    observation: (e, v) => `Room sensor log: the ${e} took place in ${v}; nine people badged in.`,
    observation2: (e, v) => `Minutes of the ${e}: "held in ${v}".`,
  },
  question: (e) => `Where did the ${e} actually take place?`,
  link: { say: (p, e) => `Agenda: ${p} is presenting at the ${e}.`, question: (p) => `Where did the meeting ${p} presented at actually take place?` },
};
const DELIVERY: Domain = {
  name: 'delivery',
  values: ['front door', 'side gate', 'parcel locker', 'porch', 'garage', 'reception desk', 'back door', 'neighbour at no. 12', 'meter cupboard', 'bike shed'],
  entities(r) {
    const n = 1000 + Math.floor(r() * 9000);
    const s = String(n);
    const swapped = s[0] + s[2] + s[1] + s[3];
    return { target: `parcel ${n}`, near: [`parcel ${swapped === s ? n + 10 : swapped}`, `parcel ${n + 1}`, `parcel ${n - 100}`] };
  },
  say: {
    plan: (e, v) => `Order confirmation: ${e} is to be delivered to the ${v}.`,
    expectation: (e, v) => `Tracking update: ${e} is expected to be left at the ${v}.`,
    observation: (e, v) => `Courier scan: ${e} delivered — left at the ${v}, photo taken.`,
    observation2: (e, v) => `Neighbour's message: "${e} was left at the ${v}".`,
  },
  question: (e) => `Where was ${e} actually left?`,
  link: { say: (p, e) => `Order history: ${p} ordered ${e}.`, question: (p) => `Where was ${p}'s parcel actually left?` },
};
export const DOMAINS: Record<DomainName, Domain> = { rail: RAIL, meeting: MEETING, delivery: DELIVERY };

interface Draft {
  entity: string;
  modality: Modality;
  value: string;
  text: string;
}

/** Every variant of `bases` base cases per domain, deterministic in `seed`. */
export function generate(seed = 20261215, bases = 30, domains: DomainName[] = ['rail', 'meeting', 'delivery'], o: { indirect?: boolean } = {}): Case[] {
  const out: Case[] = [];
  for (const dn of domains) {
    const D = DOMAINS[dn];
    const r = rng(seed ^ (dn.length * 7919) ^ dn.charCodeAt(0) ^ (o.indirect ? 0x5bd1e995 : 0));
    for (let b = 0; b < bases; b++) {
      const { target, near } = D.entities(r);
      const planV = pick(r, D.values);
      const obsV = r() < 0.75 ? other(r, D.values, [planV]) : planV;
      const rec = (entity: string, modality: Modality | 'observation2', value: string): Draft => ({
        entity,
        modality: modality === 'observation2' ? 'observation' : modality,
        value,
        text: D.say[modality](entity, value),
      });
      const drafts: Draft[] = [rec(target, 'plan', planV), rec(target, 'observation', obsV)];
      if (r() < 0.6) drafts.push(rec(target, 'expectation', other(r, D.values, [obsV])));
      // Confusables: the trap is a near entity that really did use the target's planned value.
      drafts.push(rec(near[0], 'observation', planV === obsV ? other(r, D.values, [obsV]) : planV));
      drafts.push(rec(near[1], 'plan', pick(r, D.values)));
      if (r() < 0.7) drafts.push(rec(near[1], 'observation', pick(r, D.values)));
      if (r() < 0.5) drafts.push(rec(near[2], 'plan', pick(r, D.values)));
      const person = pick(r, PEOPLE);
      const linkRec = (e: string, who = person): Draft => ({ entity: e, modality: 'plan', value: '', text: D.link.say(who, e) });
      const linkIdx = drafts.length;
      if (o.indirect) drafts.push(linkRec(target), linkRec(near[0], other(r, PEOPLE, [person])));
      // near[0]'s observed value: what a relinked question must answer.
      const nearObs = drafts.find((d) => d.entity === near[0] && d.modality === 'observation')!.value;
      const order = shuffle(r, drafts.map((_, i) => i));
      const obsIdx = 1;

      const variants: Record<Variant, { drafts: Draft[]; gold: string; distractor?: Case['distractor'] }> = {
        base: { drafts, gold: obsV },
        change: (() => {
          const v = other(r, D.values, [obsV]);
          return { drafts: drafts.map((d, i) => (i === obsIdx ? rec(target, 'observation', v) : d)), gold: v };
        })(),
        remove: { drafts: drafts.filter((_, i) => i !== obsIdx), gold: UNRES },
        distractor: (() => {
          const kind = pick(r, ['expectation', 'confusable', 'replan'] as const);
          const v = other(r, D.values, [obsV]);
          const extra = kind === 'expectation' ? rec(target, 'expectation', v) : kind === 'confusable' ? rec(near[0], 'observation', v) : rec(target, 'plan', v);
          if (kind === 'replan') extra.text = extra.text.replace(/^[^:]+:/, (m) => `${m.slice(0, -1)} (revised):`);
          return { drafts: [...drafts, extra], gold: obsV, distractor: kind };
        })(),
        conflict: { drafts: [...drafts, rec(target, 'observation2', other(r, D.values, [obsV]))], gold: CONFL },
        relink: { drafts: drafts.map((d, i) => (i === linkIdx ? linkRec(near[0]) : d)), gold: nearObs },
      };
      for (const v of VARIANTS) {
        if (v === 'relink' && !o.indirect) continue;
        const { drafts: ds, gold, distractor } = variants[v];
        // Keep the base's record order; added records land at a seeded position.
        const ord = v === 'remove' ? order.filter((i) => i !== obsIdx).map((i) => (i > obsIdx ? i - 1 : i)) : [...order];
        for (let i = ord.length; i < ds.length; i++) ord.splice(Math.floor(r() * (ord.length + 1)), 0, i);
        const recs = ord.map((i, k) => ({ id: `r${k + 1}`, d: ds[i] }));
        out.push({
          id: `${dn}-${b}-${v}`,
          base: `${dn}-${b}`,
          domain: dn,
          variant: v,
          question: o.indirect ? D.link.question(person) : D.question(target),
          records: recs.map(({ id, d }) => ({ id, text: d.text })),
          values: [...new Set(recs.map(({ d }) => d.value).filter(Boolean))].sort(),
          entities: [...new Set(recs.map(({ d }) => d.entity))].sort(),
          gold,
          truth: recs.map(({ id, d }) => ({ id, entity: d.entity, modality: d.modality, value: d.value })),
          ...(distractor ? { distractor } : {}),
          ...(o.indirect ? { indirect: true } : {}),
        });
      }
    }
  }
  return out;
}

/* ── conditions ────────────────────────────────────────────────────────── */

export type Condition = 'direct' | 'guided' | 'independent' | 'shared' | 'shared+check';
export const CONDITIONS: Condition[] = ['direct', 'guided', 'independent', 'shared', 'shared+check'];

export interface Verdict {
  said: string;
  p: number;
  /** what the condition established along the way (shared/independent). */
  established?: string[];
  /** records the composition used. */
  used?: string[];
  calls: number;
}

const MODAL: Record<Modality, string> = {
  plan: 'what was scheduled, booked or ordered in advance',
  expectation: 'what was expected or forecast beforehand',
  observation: 'what actually happened, as recorded at or after the time',
};
const recordsOf = (c: Case) => Object.fromEntries(c.records.map((r) => [r.id, r.text]));
const top = (probs: Record<string, number> | undefined): [string, number] =>
  Object.entries(probs ?? {}).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];

function answerQ(c: Case, instructions: string): Questions {
  const criteria: Record<string, string | null> = Object.fromEntries(c.values.map((v) => [v, null]));
  criteria[UNRES] = 'the records do not establish it';
  criteria[CONFL] = 'the records that settle it disagree with each other';
  return { a: { type: 'choice', instructions, criteria } };
}
const DIRECT = 'Answer the question using only these records.';
const GUIDED =
  'Answer the question using only these records. First identify exactly which one the question is about — not a similar one. ' +
  'Then use only records that report what actually happened to that one, ignoring plans, bookings, forecasts and expectations. ' +
  `If no such record exists, answer "${UNRES}" even if a plan or expectation exists. If such records disagree, answer "${CONFL}".`;

/** Compose a conclusion from per-record (bears, value) judgments. */
function compose(rows: Array<{ id: string; bears: number; value: string; pv: number }>): { said: string; p: number; used: string[] } {
  const used = rows.filter((r) => r.bears >= 0.5);
  const vals = [...new Set(used.map((r) => r.value))];
  // Confidence: how sure we are about the records we used, and that the ones we didn't use don't bear.
  const pIn = used.reduce((s, r) => s * r.bears * r.pv, 1);
  const pOut = rows.filter((r) => r.bears < 0.5).reduce((s, r) => s * (1 - r.bears), 1);
  if (!vals.length) return { said: UNRES, p: pOut, used: [] };
  return { said: vals.length === 1 ? vals[0] : CONFL, p: pIn * pOut, used: used.map((r) => r.id) };
}

function valueQ(c: Case): Questions[string] {
  return { type: 'choice', instructions: 'Which of these values does the record state?', criteria: Object.fromEntries(c.values.map((v) => [v, null])) };
}

/** Run one condition over many cases, batching every Jev call across cases. */
export async function run(cond: Condition, cases: Case[], d: Deps): Promise<Verdict[]> {
  if (cond === 'direct' || cond === 'guided') {
    const res = await d.decideMany(
      cases.map((c) => ({ state: { records: recordsOf(c), question: c.question }, questions: answerQ(c, cond === 'direct' ? DIRECT : GUIDED) })),
      cond,
    );
    return cases.map((_, i) => {
      const [said, p] = top(res[i]?.a?.probabilities);
      return { said, p, calls: 1 };
    });
  }

  if (cond === 'independent') {
    const items = cases.flatMap((c) =>
      c.records.map((r) => ({
        state: { question: c.question, record: r.text },
        questions: {
          about: { type: 'noul', instructions: 'Is this record about exactly the one the question asks about — not a similar one?' },
          modality: { type: 'choice', instructions: 'What does this record report?', criteria: { ...MODAL } },
          value: valueQ(c),
        } as Questions,
      })),
    );
    const res = await d.decideMany(items, 'independent');
    let k = 0;
    return cases.map((c) => {
      const rows = c.records.map((r) => {
        const a = res[k++];
        const [mod, pm] = top(a?.modality?.probabilities);
        const about = a?.about?.noul ?? 0;
        const [value, pv] = top(a?.value?.probabilities);
        // Independent answers, combined only by code: about AND observation.
        return { id: r.id, bears: about * (mod === 'observation' ? pm : 1 - pm), value, pv };
      });
      const { said, p, used } = compose(rows);
      return { said, p, used, calls: 1 };
    });
  }

  // shared: establish the interpretation, then ask every record under it.
  const est = await d.decideMany(
    cases.map((c) => ({
      state: { records: recordsOf(c), question: c.question },
      questions: {
        ref: { type: 'choice', instructions: 'Which one, exactly, is the question about?', criteria: Object.fromEntries(c.entities.map((e) => [e, null])) },
        sought: { type: 'choice', instructions: 'What is the question asking for?', criteria: { ...MODAL } },
      } as Questions,
    })),
    'shared · establish',
  );
  type Interp = { ref: string; pRef: number; sought: Modality; pSought: number };
  const interps: Interp[][] = cases.map((c, i) => {
    const refs = Object.entries(est[i]?.ref?.probabilities ?? {}).sort((a, b) => b[1] - a[1]);
    const [sought, pSought] = top(est[i]?.sought?.probabilities) as [Modality, number];
    // Carry a second interpretation while the reference is unsettled.
    const keep = refs.filter(([, p], j) => j === 0 || (j === 1 && refs[0][1] < 0.6 && p > 0.2));
    return keep.map(([ref, pRef]) => ({ ref, pRef, sought: (sought || 'observation') as Modality, pSought }));
  });
  const items: Array<{ state: unknown; questions: Questions }> = [];
  cases.forEach((c, i) =>
    interps[i].forEach((I) =>
      c.records.forEach((r) => {
        const others = (Object.keys(MODAL) as Modality[]).filter((m) => m !== I.sought).map((m) => MODAL[m]);
        items.push({
          state: {
            question: c.question,
            interpretation: {
              about: I.ref,
              seeking: MODAL[I.sought],
              established: [`the question is about the ${I.ref}`, `it asks for ${MODAL[I.sought]}`],
            },
            record: r.text,
          },
          questions: {
            bears: {
              type: 'noul',
              instructions: `Under this interpretation: does the record report ${MODAL[I.sought]} for the ${I.ref} itself — not a different one, and not ${others.join(' or ')}?`,
            },
            value: valueQ(c),
          } as Questions,
        });
      }),
    ),
  );
  const res = await d.decideMany(items, 'shared · per record');
  let k = 0;
  const bests = cases.map((c, i) => {
    const concl = interps[i].map((I) => {
      const rows = c.records.map((r) => {
        const a = res[k++];
        const [value, pv] = top(a?.value?.probabilities);
        return { id: r.id, bears: a?.bears?.noul ?? 0, value, pv };
      });
      const cc = compose(rows);
      return { ...cc, I, rows, p: cc.p * I.pRef * I.pSought };
    });
    const best = concl.sort((a, b) => b.p - a.p)[0];
    const established = [
      `about: ${best.I.ref} (${best.I.pRef.toFixed(2)})`,
      `seeking: ${best.I.sought} (${best.I.pSought.toFixed(2)})`,
      ...(concl.length > 1 ? [`also carried: ${concl[1].I.ref} → ${concl[1].said}`] : []),
    ];
    return { best, established };
  });
  if (cond === 'shared') return bests.map(({ best, established }) => ({ said: best.said, p: best.p, used: best.used, established, calls: 2 }));

  // Check: re-ask each record the conclusion rests on, by contrast with all the others.
  const checks: Array<{ ci: number; id: string; state: unknown; questions: Questions }> = [];
  bests.forEach(({ best }, ci) => {
    const c = cases[ci];
    for (const id of best.used)
      checks.push({
        ci,
        id,
        state: { question: c.question, interpretation: { about: best.I.ref, seeking: MODAL[best.I.sought] }, records: recordsOf(c) },
        questions: {
          check: {
            type: 'choice',
            instructions: `Looking at all the records together: which one, exactly, is record ${id} about?`,
            criteria: Object.fromEntries(c.entities.map((e) => [e, null])),
          },
        },
      });
  });
  const cres = checks.length ? await d.decideMany(checks.map(({ state, questions }) => ({ state, questions })), 'shared · check') : [];
  return bests.map(({ best, established }, ci) => {
    const mine = checks.map((x, j) => ({ ...x, a: cres[j] })).filter((x) => x.ci === ci);
    if (!mine.length) return { said: best.said, p: best.p, used: best.used, established, calls: 2 };
    const rows = best.rows.map((r) => {
      const ch = mine.find((x) => x.id === r.id);
      return ch ? { ...r, bears: Math.min(r.bears, ch.a?.check?.probabilities?.[best.I.ref] ?? 0) } : r;
    });
    const cc = compose(rows);
    const dropped = mine.filter((x) => (x.a?.check?.probabilities?.[best.I.ref] ?? 0) < 0.5).map((x) => `${x.id}→${top(x.a?.check?.probabilities)[0]}`);
    return { said: cc.said, p: cc.p * best.I.pRef * best.I.pSought, used: cc.used, established: [...established, ...(dropped.length ? [`check dropped ${dropped.join(', ')}`] : [])], calls: 3 };
  });
}

/* ── scoring ───────────────────────────────────────────────────────────── */

export interface Scored {
  case: string;
  base: string;
  domain: DomainName;
  variant: Variant;
  gold: string;
  said: string;
  ok: boolean;
  p: number;
}
export const score = (cases: Case[], vs: Verdict[]): Scored[] =>
  cases.map((c, i) => ({ case: c.id, base: c.base, domain: c.domain, variant: c.variant, gold: c.gold, said: vs[i].said, ok: vs[i].said === c.gold, p: vs[i].p }));

export interface Summary {
  n: number;
  acc: number;
  byVariant: Record<Variant, number>;
  /** bases where every variant is right — the conclusion tracks the evidence. */
  consistent: number;
  /** on 'remove': asserted a value instead of "unresolved". */
  overclaim: number;
  /** on answerable variants: said "unresolved" or "conflicting" wrongly. */
  underclaim: number;
}
export function summarise(rows: Scored[]): Summary {
  const byVariant = Object.fromEntries(VARIANTS.map((v) => {
    const r = rows.filter((x) => x.variant === v);
    return [v, r.length ? r.filter((x) => x.ok).length / r.length : 0];
  })) as Record<Variant, number>;
  const bases = [...new Set(rows.map((r) => r.base))];
  const consistent = bases.filter((b) => rows.filter((r) => r.base === b).every((r) => r.ok)).length / Math.max(1, bases.length);
  const rem = rows.filter((r) => r.variant === 'remove');
  const ans = rows.filter((r) => r.gold !== UNRES && r.gold !== CONFL);
  return {
    n: rows.length,
    acc: rows.filter((r) => r.ok).length / Math.max(1, rows.length),
    byVariant,
    consistent,
    overclaim: rem.filter((r) => r.said !== UNRES && r.said !== CONFL).length / Math.max(1, rem.length),
    underclaim: ans.filter((r) => r.said === UNRES || r.said === CONFL).length / Math.max(1, ans.length),
  };
}
