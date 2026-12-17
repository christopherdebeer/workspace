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
export type Variant = 'base' | 'change' | 'remove' | 'distractor' | 'conflict' | 'relink' | 'hedge' | 'ambiguous' | 'unlinked';
export const VARIANTS: Variant[] = ['base', 'change', 'remove', 'distractor', 'conflict', 'relink', 'hedge', 'ambiguous', 'unlinked'];
export type Modality = 'plan' | 'expectation' | 'observation';
export type DomainName = 'rail' | 'meeting' | 'delivery';

export interface Rec {
  id: string;
  text: string;
}
/** What a record really says — for diagnosis only; no condition reads it. */
export interface RecTruth {
  id: string;
  /** '' for noise and for the reference half of a two-step link. */
  entity: string;
  modality: Modality | 'other';
  value: string;
  /** an observation stated only as possible (round 3). */
  hedged?: boolean;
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
  /** round 3: how many link records stand between the question and its entity. */
  links?: 0 | 1 | 2;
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
export const PEOPLE = ['Ana Ruiz', 'Tom Okafor', 'Mei Lin', 'Sam Patel', 'Ines Duarte', 'Jon Berg', 'Lola Haddad', 'Raj Iyer', 'Kim Novak', 'Eli Moss'];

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

      const variants: Partial<Record<Variant, { drafts: Draft[]; gold: string; distractor?: Case['distractor'] }>> = {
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
        const spec = variants[v];
        if (!spec || (v === 'relink' && !o.indirect)) continue;
        const { drafts: ds, gold, distractor } = spec;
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

/* ── round 3: harder evidence ──────────────────────────────────────────── */

type F2 = (e: string, v: string) => string;
interface Pools {
  plan: F2[];
  expectation: F2[];
  observation: F2[];
  observation2: F2[];
  hedged: F2[];
  /** a value with no entity: station facilities, room upkeep, a note about the porch. */
  noise: Array<(v: string) => string>;
  link: Array<(p: string, e: string) => string>;
  /** two-step link: person → reference code → entity. */
  ref: (p: string, code: string) => string;
  res: (code: string, e: string) => string;
}
const POOLS: Record<DomainName, Pools> = {
  rail: {
    plan: [(e, v) => `Timetable: the ${e} is scheduled to depart from ${v}.`, (e, v) => `${cap(v)} is the booked departure platform for the ${e}, per the working timetable.`, (e, v) => `Planned: ${e} — dep. ${v}.`, (e, v) => `The ${e} normally leaves from ${v}.`],
    expectation: [(e, v) => `Platform display, 15 minutes before: the ${e} is expected at ${v}.`, (e, v) => `Station announcement beforehand: the ${e} would now depart from ${v}.`, (e, v) => `Control expected the ${e} to be moved to ${v}.`, (e, v) => `App alert: ${e} — platform likely to be ${v}.`],
    observation: [(e, v) => `Departure log: the ${e} departed from ${v}, two minutes late.`, (e, v) => `${cap(v)}: ${e} departed (logged by the dispatcher).`, (e, v) => `CCTV review confirms the ${e} pulled out of ${v}.`, (e, v) => `The dispatcher signed off the ${e} at ${v}.`],
    observation2: [(e, v) => `Guard's report: the ${e} left from ${v}.`, (e, v) => `A passenger's complaint says the ${e} actually went from ${v}.`],
    hedged: [(e, v) => `Unconfirmed: a passenger thinks the ${e} may have left from ${v}.`, (e, v) => `Dispatcher's note: the ${e} probably went from ${v}, but the log entry is missing.`],
    noise: [(v) => `Facilities: the lift at ${v} is out of service.`, (v) => `The café on ${v} closes at 21:00.`],
    link: [(p, e) => `Booking: ${p} holds a seat on the ${e}.`, (p, e) => `${p} reserved coach C on the ${e}.`],
    ref: (p, c) => `${p}'s booking reference is ${c}.`,
    res: (c, e) => `Reservation ${c}: one seat on the ${e}.`,
  },
  meeting: {
    plan: [(e, v) => `Calendar invite: the ${e} is booked in ${v}.`, (e, v) => `${cap(v)} is reserved for the ${e}.`, (e, v) => `Room booking system: ${v} — ${e}.`, (e, v) => `The ${e} is set for ${v}.`],
    expectation: [(e, v) => `Facilities note: the ${e} will probably have to move to ${v}.`, (e, v) => `The organiser expects to relocate the ${e} to ${v}.`, (e, v) => `Plan B for the ${e}: ${v}, if the projector is still broken.`, (e, v) => `Reminder email: the ${e} is expected to be in ${v} this week.`],
    observation: [(e, v) => `Room sensor log: the ${e} took place in ${v}; nine people badged in.`, (e, v) => `${cap(v)} badge reader: the ${e} attendees entered at 10:02.`, (e, v) => `Photo of the whiteboard from the ${e}, taken in ${v}.`, (e, v) => `The minutes of the ${e} record the venue as ${v}.`],
    observation2: [(e, v) => `Minutes of the ${e}: "held in ${v}".`, (e, v) => `An attendee's note: the ${e} met in ${v}.`],
    hedged: [(e, v) => `Someone thinks the ${e} might have ended up in ${v}.`, (e, v) => `Cleaner's guess: the ${e} possibly used ${v}.`],
    noise: [(v) => `${cap(v)}'s coffee machine has been fixed.`, (v) => `${cap(v)} will be repainted next month.`],
    link: [(p, e) => `Agenda: ${p} is presenting at the ${e}.`, (p, e) => `${p} is chairing the ${e}.`],
    ref: (p, c) => `${p} is presenting agenda item ${c}.`,
    res: (c, e) => `Agenda item ${c} belongs to the ${e}.`,
  },
  delivery: {
    plan: [(e, v) => `Order confirmation: ${e} is to be delivered to the ${v}.`, (e, v) => `Delivery instructions for ${e}: ${v}.`, (e, v) => `The customer asked for ${e} to go to the ${v}.`, (e, v) => `Planned drop point for ${e}: the ${v}.`],
    expectation: [(e, v) => `Tracking update: ${e} is expected to be left at the ${v}.`, (e, v) => `The driver's route plan suggests the ${v} for ${e}.`, (e, v) => `Estimated: ${e} → ${v}.`],
    observation: [(e, v) => `Courier scan: ${e} delivered — left at the ${v}, photo taken.`, (e, v) => `Proof-of-delivery photo shows ${e} at the ${v}.`, (e, v) => `Driver confirmed ${e} handed over at the ${v}.`, (e, v) => `GPS stop log: ${e} dropped at the ${v}.`],
    observation2: [(e, v) => `Neighbour's message: "${e} was left at the ${v}".`, (e, v) => `Doorbell camera shows ${e} being placed at the ${v}.`],
    hedged: [(e, v) => `The driver can't recall; ${e} was possibly left at the ${v}.`, (e, v) => `Unverified: ${e} might be at the ${v}.`],
    noise: [(v) => `The ${v} light needs a new bulb.`, (v) => `Note to self: clear out the ${v} on Saturday.`],
    link: [(p, e) => `Order history: ${p} ordered ${e}.`, (p, e) => `${p} is the recipient of ${e}.`],
    ref: (p, c) => `${p}'s order number is ${c}.`,
    res: (c, e) => `Order ${c} shipped as ${e}.`,
  },
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Draft3 extends RecTruth {
  text: string;
  /** the phrasing this record was drawn with, so a variant can re-render it with another value. */
  render?: (e: string, v: string) => string;
  /** sort key: a base record keeps its place across variants; an added one lands at a seeded place. */
  k: number;
}

/**
 * Round 3: paraphrased records (several surface forms per kind), noise records that
 * mention values but no entity, hedged observations, and references through 0, 1 or 2
 * links. Variants add `hedge` (only a hedged observation is left → unresolved) and, with
 * links, `relink` and `ambiguous` (the person is linked to two entities: if their
 * observations agree that is the answer, otherwise it is unresolved).
 */
export function generate3(seed = 20261216, bases = 10, domains: DomainName[] = ['rail', 'meeting', 'delivery'], links: Array<0 | 1 | 2> = [0, 1, 2], o: { unlinked?: boolean } = {}): Case[] {
  const out: Case[] = [];
  for (const dn of domains)
    for (const L of links) {
      const D = DOMAINS[dn];
      const P = POOLS[dn];
      const r = rng(seed ^ (dn.length * 104729) ^ (dn.charCodeAt(1) << 8) ^ (L * 0x9e3779b1));
      for (let b = 0; b < bases; b++) {
        const { target, near } = D.entities(r);
        const planV = pick(r, D.values);
        const obsV = r() < 0.75 ? other(r, D.values, [planV]) : planV;
        const person = pick(r, PEOPLE);
        const decoy = other(r, PEOPLE, [person]);
        const code = () => `${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(r() * 24)]}${Math.floor(r() * 10)}${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(r() * 24)]}`;
        let n = 0;
        const mk = (entity: string, kind: keyof Omit<Pools, 'noise' | 'link' | 'ref' | 'res'>, value: string): Draft3 => {
          const render = pick(r, P[kind]);
          return {
            id: '',
            entity,
            modality: kind === 'observation2' || kind === 'hedged' ? 'observation' : kind,
            value,
            ...(kind === 'hedged' ? { hedged: true } : {}),
            text: render(entity, value),
            render,
            k: n++,
          };
        };
        const noise = (v: string): Draft3 => ({ id: '', entity: '', modality: 'other', value: v, text: pick(r, P.noise)(v), k: n++ });
        const bind = (who: string, e: string): Draft3[] => {
          if (L === 1) return [{ id: '', entity: e, modality: 'other', value: '', text: pick(r, P.link)(who, e), k: n++ }];
          const c = code();
          return [
            { id: '', entity: '', modality: 'other', value: '', text: P.ref(who, c), k: n++ },
            { id: '', entity: e, modality: 'other', value: '', text: P.res(c, e), k: n++ },
          ];
        };

        const obs = mk(target, 'observation', obsV);
        const nearObs = mk(near[0], 'observation', planV === obsV ? other(r, D.values, [obsV]) : planV);
        const drafts: Draft3[] = [mk(target, 'plan', planV), obs, nearObs, mk(near[1], 'plan', pick(r, D.values))];
        if (r() < 0.6) drafts.push(mk(target, 'expectation', other(r, D.values, [obsV])));
        if (r() < 0.35) drafts.push(mk(target, 'hedged', other(r, D.values, [obsV])));
        if (r() < 0.7) drafts.push(mk(near[1], 'observation', pick(r, D.values)));
        if (r() < 0.5) drafts.push(mk(near[2], 'plan', pick(r, D.values)));
        drafts.push(noise(pick(r, D.values)));
        if (r() < 0.5) drafts.push(noise(pick(r, D.values)));
        const myLink = L ? bind(person, target) : [];
        drafts.push(...myLink, ...(L ? bind(decoy, near[0]) : []));
        // Seeded places for the base records.
        const keys = shuffle(r, drafts.map((_, i) => i));
        drafts.forEach((d, i) => (d.k = keys[i]));
        const at = () => r() * drafts.length;
        const swap = (from: Draft3, to: Draft3) => drafts.map((d) => (d === from ? { ...to, k: from.k } : d));

        const variants: Partial<Record<Variant, { drafts: Draft3[]; gold: string; distractor?: Case['distractor'] }>> = {};
        variants.base = { drafts, gold: obsV };
        const vChange = other(r, D.values, [obsV]);
        variants.change = { drafts: swap(obs, mk(target, 'observation', vChange)), gold: vChange };
        variants.remove = { drafts: drafts.filter((d) => d !== obs), gold: UNRES };
        const dk = pick(r, ['expectation', 'confusable', 'replan'] as const);
        const dv = other(r, D.values, [obsV]);
        const extra = dk === 'expectation' ? mk(target, 'expectation', dv) : dk === 'confusable' ? mk(near[1], 'observation', dv) : mk(target, 'plan', dv);
        if (dk === 'replan') extra.text = `Revised: ${extra.text}`;
        variants.distractor = { drafts: [...drafts, { ...extra, k: at() }], gold: obsV, distractor: dk };
        variants.conflict = { drafts: [...drafts, { ...mk(target, 'observation2', other(r, D.values, [obsV])), k: at() }], gold: CONFL };
        variants.hedge = { drafts: swap(obs, mk(target, 'hedged', obsV)), gold: UNRES };
        if (L) {
          const last = myLink[myLink.length - 1];
          const re = L === 1 ? { ...last, entity: near[0], text: pick(r, P.link)(person, near[0]) } : { ...last, entity: near[0], text: last.text.replace(target, near[0]) };
          variants.relink = { drafts: swap(last, re), gold: nearObs.value };
          // Ambiguous: the person is linked to the confusable one as well. Half the time the two agree.
          const agree = r() < 0.5;
          const both = (agree ? swap(nearObs, { ...nearObs, value: obsV, text: nearObs.render!(near[0], obsV) }) : drafts).concat(bind(person, near[0]).map((d) => ({ ...d, k: at() })));
          variants.ambiguous = { drafts: both, gold: agree ? obsV : UNRES };
          // Round 4, opt-in (draws nothing, so other cases are unchanged): the person's own link is gone,
          // only the decoy's remains — the records tie the question to nothing.
          if (o.unlinked) variants.unlinked = { drafts: drafts.filter((d) => !myLink.includes(d)), gold: UNRES };
        }
        for (const v of VARIANTS) {
          const spec = variants[v];
          if (!spec) continue;
          const recs = [...spec.drafts].sort((a, c) => a.k - c.k).map((d, i) => ({ ...d, id: `r${i + 1}` }));
          out.push({
            id: `${dn}-L${L}-${b}-${v}`,
            base: `${dn}-L${L}-${b}`,
            domain: dn,
            variant: v,
            question: L ? D.link.question(person) : D.question(target),
            records: recs.map((d) => ({ id: d.id, text: d.text })),
            values: [...new Set(recs.map((d) => d.value).filter(Boolean))].sort(),
            entities: [...new Set(recs.map((d) => d.entity).filter(Boolean))].sort(),
            gold: spec.gold,
            truth: recs.map(({ id, entity, modality, value, hedged }) => ({ id, entity, modality, value, ...(hedged ? { hedged } : {}) })),
            ...(spec.distractor ? { distractor: spec.distractor } : {}),
            ...(L ? { indirect: true } : {}),
            links: L,
          });
        }
      }
    }
  return out;
}

/* ── conditions ────────────────────────────────────────────────────────── */

export type Condition = 'direct' | 'guided' | 'guided+' | 'independent' | 'shared' | 'shared+check' | 'grown' | 'grown+set';
export const CONDITIONS: Condition[] = ['direct', 'guided', 'independent', 'shared', 'shared+check'];
/** round 3 adds guided+, the strongest hand-written single call. */
export const CONDITIONS3: Condition[] = ['direct', 'guided', 'guided+', 'independent', 'shared', 'shared+check'];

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

const GUIDED_PLUS =
  GUIDED +
  ' The question may name a person rather than the thing itself: follow the records that link them, through any reference numbers. ' +
  `If it could refer to more than one thing and their records disagree, answer "${UNRES}". ` +
  'Ignore records that only say something might, probably or possibly have happened, and records that do not concern any of them.';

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
  if (cond === 'direct' || cond === 'guided' || cond === 'guided+') {
    const res = await d.decideMany(
      cases.map((c) => ({ state: { records: recordsOf(c), question: c.question }, questions: answerQ(c, cond === 'direct' ? DIRECT : cond === 'guided' ? GUIDED : GUIDED_PLUS) })),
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

  const bases = await sharedBase(cases, d, { refSet: cond === 'grown+set' });
  const checks: CheckId[] = cond === 'shared+check' || cond === 'grown+set' ? ['entity'] : cond === 'grown' ? GROWN_CHECKS : [];
  const cache = checks.length ? await askChecks(cases, bases, checks, d) : new Map<string, number>();
  return cases.map((c, i) => conclude(c, bases[i], checks, cache, i));
}

/* ── the shared pipeline, in parts (so growth can try checks without re-asking the rest) ── */

export interface Interp {
  ref: string;
  pRef: number;
  sought: Modality;
  pSought: number;
}
export interface Row {
  id: string;
  bears: number;
  value: string;
  pv: number;
}
/** What the shared pipeline established for one case, before any check. */
export interface SharedBase {
  interps: Array<{ I: Interp; rows: Row[] }>;
}

/**
 * Establish the interpretation, then ask every record under it. A second reading is carried
 * while the reference is unsettled. With `refSet` (the teacher's question, round 3), the
 * pipeline also asks of every entity whether the records tie the question to it — a set,
 * built from membership nouls — and carries every member as a reading: a choice of "which
 * one, exactly?" can only commit, so it cannot say that the answer is two of them.
 */
export async function sharedBase(cases: Case[], d: Deps, o: { refSet?: boolean } = {}): Promise<SharedBase[]> {
  const est = await d.decideMany(
    cases.map((c) => ({
      state: { records: recordsOf(c), question: c.question },
      questions: {
        ref: { type: 'choice', instructions: 'Which one, exactly, is the question about?', criteria: Object.fromEntries(c.entities.map((e) => [e, null])) },
        sought: { type: 'choice', instructions: 'What is the question asking for?', criteria: { ...MODAL } },
        ...(o.refSet
          ? Object.fromEntries(
              c.entities.map((e, k) => [
                `in${k}`,
                { type: 'noul', instructions: `Do the records tie the question to the ${e} — could it be what the question is about? Answer yes even if the records also tie the question to something else.` },
              ]),
            )
          : {}),
      } as Questions,
    })),
    'shared · establish',
  );
  const interps: Interp[][] = cases.map((c, i) => {
    const refs = Object.entries(est[i]?.ref?.probabilities ?? {}).sort((a, b) => b[1] - a[1]);
    const [sought, pSought] = top(est[i]?.sought?.probabilities) as [Modality, number];
    const so = (sought || 'observation') as Modality;
    if (o.refSet) {
      // The set is the members; the choice only orders them. No member → no referent.
      const member = (e: string) => est[i]?.[`in${c.entities.indexOf(e)}`]?.noul ?? 0;
      return c.entities
        .filter((e) => member(e) >= 0.5)
        .sort((a, b) => (est[i]?.ref?.probabilities?.[b] ?? 0) - (est[i]?.ref?.probabilities?.[a] ?? 0))
        .slice(0, 4)
        .map((e) => ({ ref: e, pRef: member(e), sought: so, pSought }));
    }
    const keep = refs.filter(([, p], j) => j === 0 || (j === 1 && refs[0][1] < 0.6 && p > 0.2));
    return keep.map(([ref, pRef]) => ({ ref, pRef, sought: so, pSought }));
  });
  const items: Array<{ state: unknown; questions: Questions }> = [];
  cases.forEach((c, i) =>
    interps[i].forEach((I) =>
      c.records.forEach((r) => {
        const others = (Object.keys(MODAL) as Modality[]).filter((m) => m !== I.sought).map((m) => MODAL[m]);
        items.push({
          state: {
            question: c.question,
            interpretation: { about: I.ref, seeking: MODAL[I.sought], established: [`the question is about the ${I.ref}`, `it asks for ${MODAL[I.sought]}`] },
            record: r.text,
          },
          questions: {
            bears: { type: 'noul', instructions: `Under this interpretation: does the record report ${MODAL[I.sought]} for the ${I.ref} itself — not a different one, and not ${others.join(' or ')}?` },
            value: valueQ(c),
          } as Questions,
        });
      }),
    ),
  );
  const res = await d.decideMany(items, 'shared · per record');
  let k = 0;
  return cases.map((c, i) => ({
    interps: interps[i].map((I) => ({
      I,
      rows: c.records.map((r) => {
        const a = res[k++];
        const [value, pv] = top(a?.value?.probabilities);
        return { id: r.id, bears: a?.bears?.noul ?? 0, value, pv };
      }),
    })),
  }));
}

/**
 * The genome of check questions: each is asked of a record a conclusion rests on, with
 * every record in view, and says how far that record survives. Growth chooses among them.
 */
export type CheckId = 'entity' | 'certainty' | 'modality' | 'firsthand' | 'superseded' | 'relevant';
export const GENOME: Record<CheckId, { describe: string; ask(c: Case, I: Interp, id: string): Questions[string]; pass(a: Answers[string], I: Interp): number }> = {
  entity: {
    describe: 'which one, exactly, is record rN about?',
    ask: (c, _I, id) => ({ type: 'choice', instructions: `Looking at all the records together: which one, exactly, is record ${id} about?`, criteria: Object.fromEntries(c.entities.map((e) => [e, null])) }),
    pass: (a, I) => a?.probabilities?.[I.ref] ?? 0,
  },
  certainty: {
    describe: 'does record rN state it as fact, or only as possible?',
    ask: (_c, _I, id) => ({ type: 'choice', instructions: `How does record ${id} state what it says?`, criteria: { fact: 'as a definite fact', tentative: 'only as something that might, probably or possibly be so' } }),
    pass: (a) => a?.probabilities?.fact ?? 0,
  },
  modality: {
    describe: 'what does record rN report — plan, expectation or what happened?',
    ask: (_c, _I, id) => ({ type: 'choice', instructions: `Looking at all the records together: what does record ${id} report?`, criteria: { ...MODAL } }),
    pass: (a, I) => a?.probabilities?.[I.sought] ?? 0,
  },
  firsthand: {
    describe: 'is record rN a first-hand record of the event?',
    ask: (_c, _I, id) => ({ type: 'noul', instructions: `Is record ${id} a first-hand record of the event itself?` }),
    pass: (a) => a?.noul ?? 0,
  },
  superseded: {
    describe: 'is record rN contradicted or superseded by a more reliable record?',
    ask: (_c, _I, id) => ({ type: 'noul', instructions: `Is record ${id} contradicted or superseded by another, more reliable record here?` }),
    pass: (a) => 1 - (a?.noul ?? 0),
  },
  relevant: {
    describe: 'does record rN bear on the question at all?',
    ask: (_c, _I, id) => ({ type: 'noul', instructions: `Does record ${id} bear on the question at all?` }),
    pass: (a) => a?.noul ?? 0,
  },
};
export const GENOME_IDS = Object.keys(GENOME) as CheckId[];
/** What growth chose on round-3 rail + meetings (seed 20261216, 440 cases) — see docs/research/qtree.md. */
export const GROWN_CHECKS: CheckId[] = ['entity', 'relevant'];
/** cache key → how far the record survives the check (0–1). */
export type CheckCache = Map<string, number>;
const ckey = (ci: number, ii: number, id: string, g: CheckId) => `${ci}|${ii}|${id}|${g}`;

/** Ask the given checks of every record any carried interpretation rests on (checks only ever remove records). */
export async function askChecks(cases: Case[], bases: SharedBase[], ids: CheckId[], d: Deps, cache: CheckCache = new Map()): Promise<CheckCache> {
  const jobs: Array<{ key: string; g: CheckId; I: Interp; state: unknown; questions: Questions }> = [];
  bases.forEach((b, ci) =>
    b.interps.forEach(({ I, rows }, ii) => {
      for (const r of rows.filter((x) => x.bears >= 0.5))
        for (const g of ids) {
          const key = ckey(ci, ii, r.id, g);
          if (cache.has(key)) continue;
          jobs.push({ key, g, I, state: { question: cases[ci].question, interpretation: { about: I.ref, seeking: MODAL[I.sought] }, records: recordsOf(cases[ci]) }, questions: { check: GENOME[g].ask(cases[ci], I, r.id) } });
        }
    }),
  );
  if (jobs.length) {
    const res = await d.decideMany(jobs.map(({ state, questions }) => ({ state, questions })), `checks · ${ids.join(',')}`);
    jobs.forEach((j, i) => cache.set(j.key, GENOME[j.g].pass(res[i]?.check, j.I)));
  }
  return cache;
}

/**
 * Pure: conclude from a shared base under the active checks. Interpretations are carried
 * until a question tells them apart; if two plausible ones still disagree, the honest
 * answer is "unresolved".
 */
/** a carried reading counts once the reference is at least this likely. */
export const PLAUSIBLE = 0.25;

export function conclude(c: Case, b: SharedBase, checks: CheckId[], cache: CheckCache, ci = -1): Verdict {
  const idx = ci >= 0 ? ci : 0;
  const concl = b.interps.map(({ I, rows }, ii) => {
    const dropped: string[] = [];
    const rs = rows.map((r) => {
      if (r.bears < 0.5 || !checks.length) return r;
      let bears = r.bears;
      for (const g of checks) {
        const pass = cache.get(ckey(idx, ii, r.id, g));
        if (pass !== undefined) bears = Math.min(bears, pass);
        if (pass !== undefined && pass < 0.5) dropped.push(`${r.id}✗${g}`);
      }
      return { ...r, bears };
    });
    const cc = compose(rs);
    return { ...cc, I, dropped, p: cc.p * I.pRef * I.pSought };
  });
  const calls = 2 + (checks.length ? 1 : 0);
  if (!concl.length) return { said: UNRES, p: 1, used: [], established: ['no referent: the records tie the question to nothing'], calls };
  concl.sort((a, b) => b.p - a.p);
  let best = concl[0];
  // A definite answer must survive every still-plausible reading, not just the top two.
  // Two witnesses disagreeing about one thing is "conflicting" (inside a reading); two
  // possible things giving different answers is "unresolved" (across readings).
  const plausible = concl.filter((x, i) => i === 0 || x.I.pRef >= PLAUSIBLE);
  const answers = [...new Set(plausible.map((x) => x.said))];
  const ambiguous = answers.length > 1;
  const established = [
    `about: ${best.I.ref} (${best.I.pRef.toFixed(2)})`,
    `seeking: ${best.I.sought} (${best.I.pSought.toFixed(2)})`,
    ...concl.slice(1).map((x) => `also carried: ${x.I.ref} (${x.I.pRef.toFixed(2)}) → ${x.said}${x.I.pRef >= PLAUSIBLE ? '' : ' (not plausible)'}`),
    ...(best.dropped.length ? [`checks dropped ${best.dropped.join(', ')}`] : []),
    ...(plausible.length > 1 ? [ambiguous ? `${plausible.length} readings disagree → unresolved` : `${plausible.length} readings agree → the answer holds without knowing which`] : []),
  ];
  if (ambiguous) best = { ...best, said: UNRES };
  return { said: best.said, p: best.p, used: best.used, established, calls };
}

/* ── growth: choose checks from failures, accept on measured improvement ── */

export interface GrowStep {
  tried: Array<{ id: CheckId; flips: number; acc: number; consistent: number; accepted?: boolean }>;
  chose?: CheckId;
  acc: number;
  consistent: number;
}
/**
 * Greedy growth over the genome. A candidate is considered only if it changes the outcome
 * of at least one current failure (it distinguishes a case the pipeline gets wrong); it is
 * accepted only if accuracy rises by at least `minGain` cases with no loss of consistency.
 */
export function grow(cases: Case[], bases: SharedBase[], cache: CheckCache, o: { candidates?: CheckId[]; minGain?: number } = {}): { checks: CheckId[]; steps: GrowStep[] } {
  const evalWith = (checks: CheckId[]) => {
    const vs = cases.map((c, i) => conclude(c, bases[i], checks, cache, i));
    const rows = score(cases, vs);
    return { rows, s: summarise(rows) };
  };
  const checks: CheckId[] = [];
  const steps: GrowStep[] = [];
  let cur = evalWith(checks);
  for (;;) {
    const failing = new Set(cur.rows.filter((r) => !r.ok).map((r) => r.case));
    const tried: GrowStep['tried'] = [];
    for (const g of (o.candidates ?? GENOME_IDS).filter((x) => !checks.includes(x))) {
      const next = evalWith([...checks, g]);
      const flips = next.rows.filter((r, i) => failing.has(r.case) && r.said !== cur.rows[i].said).length;
      tried.push({ id: g, flips, acc: next.s.acc, consistent: next.s.consistent });
    }
    const minGain = (o.minGain ?? 2) / Math.max(1, cases.length);
    const ok = tried.filter((t) => t.flips > 0 && t.acc - cur.s.acc >= minGain - 1e-9 && t.consistent >= cur.s.consistent).sort((a, b) => b.acc - a.acc);
    if (ok[0]) ok[0].accepted = true;
    steps.push({ tried, chose: ok[0]?.id, acc: cur.s.acc, consistent: cur.s.consistent });
    if (!ok[0]) break;
    checks.push(ok[0].id);
    cur = evalWith(checks);
  }
  return { checks, steps };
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
  /** only the variants present in the rows. */
  byVariant: Partial<Record<Variant, number>>;
  /** bases where every variant is right — the conclusion tracks the evidence. */
  consistent: number;
  /** on 'remove': asserted a value instead of "unresolved". */
  overclaim: number;
  /** on answerable variants: said "unresolved" or "conflicting" wrongly. */
  underclaim: number;
}
export function summarise(rows: Scored[]): Summary {
  const byVariant: Summary['byVariant'] = {};
  for (const v of VARIANTS) {
    const r = rows.filter((x) => x.variant === v);
    if (r.length) byVariant[v] = r.filter((x) => x.ok).length / r.length;
  }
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
