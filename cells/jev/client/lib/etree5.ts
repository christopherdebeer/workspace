/**
 * jev · lab experiment 12, round 5 — growing questions by generation.
 *
 * Round 4 let a learner choose among answer forms I had written. It learned "which ones?" on
 * its own domain and failed on independently written producer-change cases. There the open
 * possibility was a fact about the world (which consumer version is live), not the question's
 * referent, and the answer needed records joined under that possibility. Neither was on the
 * menu. Round 5 lets the learner *write* questions.
 *
 * A model is a Program: a small set of natural-language questions in typed slots, executed by
 * Jev. A proposer (an LLM agent, outside this file) reads training failures and a teacher's
 * feedback and proposes edits (new question text, or a change of form). Code accepts an edit
 * only if it flips a training failure and raises dev consistency. Wording must be general:
 * a validator rejects any text naming things from the cases or the domains' own nouns.
 *
 * Slots:
 *   ref     "which of these does the question depend on?" — a choice, or a set whose
 *           membership question is the program's own text ({m})
 *   world   optional: a set of open possibilities about how things stand ({m}), each turned
 *           into an assumption ({w}) that the per-record questions are asked under — the join
 *   bears   per record, under a reading: does it bear? ({ref} {sought} {assume})
 *   answer  per record, under a reading: which answer does it support? ({ref} {assume})
 *   checks  per bearing record: keep it only if Jev says yes ({rid} {ref} {assume})
 *   combine commit to the likeliest reading, or require all readings to agree
 *
 * Three teachers, for the same failures:
 *   gold        the right answer only
 *   socratic    questions that point at the unsupported commitment, never the repair
 *   corrective  the repair for this case, in plain words (ANIMAL's player)
 */
import type { Answers, Questions } from './types';
import { UNRES, CONFL, PEOPLE, generate3, type Case as Case3, type Deps, type DomainName } from './etree';
import { fromRound3, type Case4 } from './etree4';

/* ── cases ─────────────────────────────────────────────────────────────── */

export interface Why {
  kind: 'lookup' | 'join';
  /** lookup: the entity the question is about, and what each record really says. */
  target?: string;
  truth?: Case3['truth'];
  link?: string[];
  /** join: what kind of thing is open, whose it is, what the records leave open or establish. */
  noun?: string;
  who?: string;
  open?: string[];
  established?: { state: string; rid: string };
  perState?: Record<string, { answer: string; rid: string }>;
}
export interface Case5 extends Case4 {
  why: Why;
}

/** Round-3 lookup cases, with the target each base is really about (from its base variant). */
export function lookups(cs: Case3[]): Case5[] {
  const target = new Map<string, string>();
  for (const c of cs)
    if (c.variant === 'base') {
      const t = c.truth.find((x) => x.modality === 'observation' && !x.hedged && x.value === c.gold);
      if (t) target.set(c.base, t.entity);
    }
  const four = fromRound3(cs);
  return four.map((c, i) => ({
    ...c,
    why: {
      kind: 'lookup',
      target: cs[i].variant === 'relink' ? cs[i].truth.find((x) => x.modality === 'observation' && x.value === c.gold)?.entity ?? target.get(c.base) : target.get(c.base),
      truth: cs[i].truth,
      link: cs[i].truth.filter((x) => x.modality === 'other' && x.value === '').map((x) => x.id),
    },
  }));
}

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
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * A join domain: the question turns on which of several states holds for a subject (which train
 * a person is on, which room a meeting is in, which van an order is on), and under each state a
 * different record settles the answer. Values are numbers compared to a threshold.
 */
interface JoinDomain {
  noun: string;
  subjects: readonly string[];
  states(r: R): string[];
  /** threshold, and a value on each side of it. */
  values(r: R): { t: number; yes(): number; no(): number };
  show(v: number): string;
  question(subj: string, t: string): string;
  tie: ReadonlyArray<(subj: string, s: string) => string>;
  establish: ReadonlyArray<(subj: string, s: string) => string>;
  fact: ReadonlyArray<(s: string, v: string) => string>;
  plan: ReadonlyArray<(s: string, v: string) => string>;
  noise: ReadonlyArray<(r: R) => string>;
}
const CITIES = ['Leeds', 'York', 'Hull', 'Durham', 'Carlisle', 'Preston'];
const JOIN: Record<DomainName, JoinDomain> = {
  rail: {
    noun: 'train',
    subjects: PEOPLE,
    states(r) {
      const city = pick(r, CITIES);
      const base = 600 + Math.floor(r() * 600);
      return shuffle(r, [0, 15, 25, 40].map((d) => `${hhmm(base + d)} to ${city}`));
    },
    values(r) {
      const t = 800 + Math.floor(r() * 400);
      return { t, yes: () => t - 5 - Math.floor(r() * 30), no: () => t + 5 + Math.floor(r() * 30) };
    },
    show: hhmm,
    question: (p, t) => `${p} has to be at the destination by ${t}. Will they get there in time?`,
    tie: [(p, s) => `Booking: ${p} holds a seat on the ${s}.`, (p, s) => `${p} reserved coach C on the ${s}.`, (p, s) => `Seat reservation for ${p}: ${s}, coach B.`],
    establish: [(p, s) => `Ticket gate: ${p}'s ticket for the ${s} was scanned at boarding.`, (p, s) => `The guard on the ${s} checked ${p}'s ticket on board.`],
    fact: [(s, v) => `Arrivals log: the ${s} arrived at ${v}.`, (s, v) => `The ${s} pulled in at ${v}, per the platform staff.`, (s, v) => `Station log: ${s} in at ${v}.`],
    plan: [(s, v) => `Timetable: the ${s} is due in at ${v}.`, (s, v) => `Control expects the ${s} to arrive at ${v}.`],
    noise: [() => 'Facilities: the lift at platform 4 is out of service.', () => 'The café on platform 2 closes at 21:00.', (r) => `Lost property: an umbrella handed in at ${hhmm(600 + Math.floor(r() * 600))}.`],
  },
  meeting: {
    noun: 'room',
    subjects: ['the Atlas review', 'the Harbor planning session', 'the Q3 budget review', 'the Orion design crit', 'the Delta kickoff', 'the Ember retro'],
    states: (r) => shuffle(r, ['Orchid', 'Cedar', 'Maple', 'Birch', 'Willow', 'Aspen', 'Juniper']).slice(0, 4),
    values(r) {
      const t = 8 + Math.floor(r() * 12);
      return { t, yes: () => t + Math.floor(r() * 6), no: () => Math.max(2, t - 1 - Math.floor(r() * 5)) };
    },
    show: String,
    question: (m, t) => `${t} people are coming to ${m} on Thursday. Will everyone have a seat?`,
    tie: [(m, s) => `Provisional hold: ${m}, Thursday, ${s}.`, (m, s) => `${m[0].toUpperCase()}${m.slice(1)} pencilled into ${s} for Thursday.`],
    establish: [(m, s) => `Facilities confirmed: ${m} is in ${s} on Thursday.`, (m, s) => `Calendar (confirmed): ${m} — ${s}, Thursday.`],
    fact: [(s, v) => `Room list: ${s} seats ${v}.`, (s, v) => `${s} has ${v} chairs, counted at Monday's audit.`, (s, v) => `Facilities: ${s} — capacity ${v}.`],
    plan: [(s, v) => `After the refit, ${s} will seat ${v}.`, (s, v) => `Proposal: expand ${s} to ${v} seats next quarter.`],
    noise: [() => 'The projector in the east wing is being replaced.', () => 'Catering orders close at noon the day before.', () => 'Reminder: badge access to floor 3 changes on Monday.'],
  },
  delivery: {
    noun: 'van',
    subjects: ['order 4471', 'order 5180', 'order 2963', 'order 7702', 'order 3315', 'order 6048'],
    states: (r) => shuffle(r, ['van 12', 'van 15', 'van 7', 'van 21', 'van 9', 'van 30']).slice(0, 4),
    values(r) {
      const t = 840 + Math.floor(r() * 300);
      return { t, yes: () => t - 10 - Math.floor(r() * 40), no: () => t + 10 + Math.floor(r() * 40) };
    },
    show: hhmm,
    question: (o, t) => `${o[0].toUpperCase()}${o.slice(1)} has to reach the customer before ${t}. Will it?`,
    tie: [(o, s) => `Dispatch draft: ${o} assigned to ${s}.`, (o, s) => `Planner note: ${o} could go out on ${s}.`],
    establish: [(o, s) => `Depot scan: ${o} loaded onto ${s}.`, (o, s) => `Loading bay camera shows ${o} going onto ${s}.`],
    fact: [(s, v) => `Driver's log: ${s} finished its round at ${v}.`, (s, v) => `Tracking: ${s} completed all drops by ${v}.`],
    plan: [(s, v) => `Route plan: ${s} should finish by ${v}.`, (s, v) => `Dispatcher expects ${s} back at ${v}.`],
    noise: [() => 'The depot gate code changes on Friday.', () => 'Fuel card audit due this week.', () => 'Van 3 is in for a service.'],
  },
};
export const JOIN_VARIANTS = ['agree', 'disagree', 'established', 'single', 'none'] as const;

export function generate5(seed: number, bases: number, domains: DomainName[]): Case5[] {
  const out: Case5[] = [];
  for (const dn of domains) {
    const D = JOIN[dn];
    const r = rng(seed ^ (dn.charCodeAt(0) * 7919) ^ (dn.length << 12));
    for (let b = 0; b < bases; b++) {
      const [A, B, C, Dn] = D.states(r);
      const subj = pick(r, D.subjects);
      const decoy = pick(r, D.subjects.filter((s) => s !== subj));
      const V = D.values(r);
      const aYes = r() < 0.5;
      const vA = aYes ? V.yes() : V.no();
      const vBdis = aYes ? V.no() : V.yes();
      const vBagr = aYes ? V.yes() : V.no();
      const vC = r() < 0.5 ? V.yes() : V.no();
      const est = r() < 0.5 ? 'A' : 'B';
      const yn = (v: number) => ((D.noun === 'room' ? v >= V.t : v <= V.t) ? 'yes' : 'no');
      const tieA = pick(r, D.tie)(subj, A);
      const tieB = pick(r, D.tie)(subj, B);
      const tieDecoy = pick(r, D.tie)(decoy, C);
      const estText = pick(r, D.establish)(subj, est === 'A' ? A : B);
      const factA = pick(r, D.fact);
      const factB = pick(r, D.fact);
      const planTrap = pick(r, D.plan)(A, D.show(aYes ? V.no() : V.yes()));
      const factC = pick(r, D.fact)(C, D.show(vC));
      const factD = pick(r, D.fact)(Dn, D.show(r() < 0.5 ? V.yes() : V.no()));
      const noise = shuffle(r, [...D.noise]).slice(0, 1 + Math.floor(r() * 2)).map((f) => f(r));
      const withPlan = r() < 0.6;
      const order = r();
      const build = (v: (typeof JOIN_VARIANTS)[number]) => {
        const vB = v === 'agree' ? vBagr : vBdis;
        const recs: Array<{ text: string; tag?: string }> = [
          ...(v === 'none' ? [] : [{ text: tieA, tag: 'tieA' }]),
          ...(v === 'none' || v === 'single' ? [] : [{ text: tieB, tag: 'tieB' }]),
          ...(v === 'established' ? [{ text: estText, tag: 'est' }] : []),
          { text: tieDecoy },
          { text: factA(A, D.show(vA)), tag: 'factA' },
          { text: factB(B, D.show(vB)), tag: 'factB' },
          { text: factC },
          { text: factD },
          ...(withPlan ? [{ text: planTrap }] : []),
          ...noise.map((text) => ({ text })),
        ];
        const rr = rng(Math.floor(order * 1e9) + b);
        const placed = shuffle(rr, recs).map((x, i) => ({ ...x, id: `r${i + 1}` }));
        const rid = (tag: string) => placed.find((x) => x.tag === tag)?.id ?? '';
        const gA = yn(vA);
        const gB = yn(vB);
        const gold = v === 'agree' ? gA : v === 'disagree' ? (gA === gB ? gA : UNRES) : v === 'established' ? (est === 'A' ? gA : gB) : v === 'single' ? gA : UNRES;
        const open = v === 'none' ? [] : v === 'single' ? [A] : v === 'established' ? [est === 'A' ? A : B] : [A, B];
        const c: Case5 = {
          id: `${dn}-J-${b}-${v}`,
          base: `${dn}-J-${b}`,
          domain: dn,
          family: 'join',
          variant: v,
          question: D.question(subj, D.show(V.t)),
          records: placed.map(({ id, text }) => ({ id, text })),
          options: ['yes', 'no'],
          mentions: [...new Set([subj, decoy, A, B, C, Dn])].sort(),
          gold,
          why: {
            kind: 'join',
            noun: D.noun,
            who: subj,
            open,
            ...(v === 'established' ? { established: { state: est === 'A' ? A : B, rid: rid('est') } } : {}),
            perState: { [A]: { answer: gA, rid: rid('factA') }, [B]: { answer: gB, rid: rid('factB') } },
          },
        };
        return c;
      };
      for (const v of JOIN_VARIANTS) out.push(build(v));
    }
  }
  return out;
}

/** Round 5's data. Lookups are round 3's, at half the size; joins are new; delivery is held out of training. */
export function sets5() {
  const train = [...lookups(generate3(20261216, 4, ['rail', 'meeting'], [0, 1, 2], { unlinked: true })), ...generate5(5101, 8, ['rail', 'meeting'])];
  const dev = [...lookups(generate3(777001, 4, ['rail', 'meeting', 'delivery'], [0, 1, 2], { unlinked: true })), ...generate5(5202, 4, ['rail', 'meeting', 'delivery'])];
  return { train, dev };
}

/* ── programs ──────────────────────────────────────────────────────────── */

type Modality = 'plan' | 'expectation' | 'observation';
export const MODAL5: Record<Modality, string> = {
  plan: 'what was scheduled, planned, booked or ordered in advance',
  expectation: 'what was expected or forecast beforehand',
  observation: 'what actually happened or is actually the case, as recorded at or after the time',
};
const MODALS = Object.keys(MODAL5) as Modality[];
export const REF_CHOICE = 'Which of these does the answer to the question depend on?';

export interface Program {
  refForm: 'choice' | 'set';
  /** membership question for the set form; {m} is the mention. */
  refMember: string;
  world?: { member: string; condition: string };
  bears: string;
  answer: string;
  checks: Array<{ id: string; text: string }>;
  combine: 'commit' | 'agree';
}
/** Round 4's seed, in round 5's language. Every arm starts here. */
export const SEED5: Program = {
  refForm: 'choice',
  refMember:
    'Could the {m} be the very thing the question asks about — the one whose answer is wanted, not merely something linked to it or similar to it? Answer yes if the records leave it open that the question means the {m}, even if something else is likelier.',
  bears: 'Under this interpretation: does the record report {sought} for the {ref} itself — not something else, and not a different kind of record?',
  answer: 'Which of these answers to the question does this record support, for the {ref}?',
  checks: [],
  combine: 'commit',
};

export type Edit =
  | { op: 'set_ref_form'; form: 'choice' | 'set' }
  | { op: 'set_ref_member'; text: string }
  | { op: 'set_world'; member: string; condition: string }
  | { op: 'drop_world' }
  | { op: 'set_bears'; text: string }
  | { op: 'set_answer'; text: string }
  | { op: 'add_check'; id?: string; text: string }
  | { op: 'drop_check'; id: string }
  | { op: 'set_combine'; mode: 'commit' | 'agree' };

/** Words a general question may not use: the domains' own nouns. Names from the cases are added per run. */
export const DOMAIN_WORDS = [
  'train', 'platform', 'station', 'arrive', 'arrival', 'depart', 'timetable', 'ticket', 'seat', 'coach', 'booking', 'booked', 'reservation', 'passenger', 'guard',
  'room', 'meeting', 'chair', 'capacity', 'facilities', 'calendar',
  'van', 'parcel', 'courier', 'depot', 'delivery', 'driver', 'customer',
];
export function bannedFrom(cases: Case4[]): string[] {
  const words = new Set<string>();
  for (const c of cases)
    for (const m of [...c.mentions, ...c.options])
      for (const w of m.split(/[\s—–,]+/)) if (w.length >= 3 && /[A-Z0-9]/.test(w)) words.add(w.toLowerCase());
  for (const p of PEOPLE) for (const w of p.split(' ')) words.add(w.toLowerCase());
  for (const c of CITIES) words.add(c.toLowerCase());
  return [...words];
}
const PLACEHOLDERS: Record<string, string[]> = {
  ref_member: ['m'],
  world_member: ['m'],
  world_condition: ['w'],
  bears: ['ref', 'sought', 'assume'],
  answer: ['ref', 'assume'],
  check: ['rid', 'ref', 'assume'],
};
const REQUIRED: Record<string, string[]> = { ref_member: ['m'], world_member: ['m'], world_condition: ['w'], check: ['rid'] };

/** Throws with a reason if the text is not a general, well-formed question for its slot. */
export function validateText(slot: keyof typeof PLACEHOLDERS, text: string, banned: string[]): void {
  if (typeof text !== 'string' || text.trim().length < 8) throw new Error(`${slot}: text missing`);
  if (text.length > 400) throw new Error(`${slot}: over 400 characters`);
  const used = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const bad = used.filter((u) => !PLACEHOLDERS[slot].includes(u));
  if (bad.length) throw new Error(`${slot}: unknown placeholder {${bad[0]}} (allowed: ${PLACEHOLDERS[slot].map((p) => `{${p}}`).join(' ')})`);
  for (const req of REQUIRED[slot] ?? []) if (!used.includes(req)) throw new Error(`${slot}: must use {${req}}`);
  const lower = text.replace(/\{\w+\}/g, ' ').toLowerCase();
  for (const w of DOMAIN_WORDS) if (new RegExp(`\\b${w}`).test(lower)) throw new Error(`${slot}: uses the domain word "${w}" — questions must be general`);
  for (const w of banned) if (new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(lower)) throw new Error(`${slot}: names "${w}" from the cases — questions must be general`);
}

export function applyEdits(P: Program, edits: Edit[], banned: string[]): Program {
  const Q: Program = JSON.parse(JSON.stringify(P));
  for (const e of edits) {
    switch (e.op) {
      case 'set_ref_form':
        if (e.form !== 'choice' && e.form !== 'set') throw new Error('set_ref_form: form must be choice or set');
        Q.refForm = e.form;
        break;
      case 'set_ref_member':
        validateText('ref_member', e.text, banned);
        Q.refMember = e.text;
        break;
      case 'set_world':
        validateText('world_member', e.member, banned);
        validateText('world_condition', e.condition, banned);
        Q.world = { member: e.member, condition: e.condition };
        break;
      case 'drop_world':
        if (!Q.world) throw new Error('drop_world: there is no world question');
        delete Q.world;
        break;
      case 'set_bears':
        validateText('bears', e.text, banned);
        Q.bears = e.text;
        break;
      case 'set_answer':
        validateText('answer', e.text, banned);
        Q.answer = e.text;
        break;
      case 'add_check': {
        validateText('check', e.text, banned);
        if (Q.checks.length >= 5) throw new Error('add_check: at most 5 checks');
        const id = e.id && /^[a-z][a-z0-9_-]{0,23}$/.test(e.id) ? e.id : `c${Q.checks.length + 1}`;
        if (Q.checks.some((c) => c.id === id)) throw new Error(`add_check: id ${id} exists`);
        Q.checks.push({ id, text: e.text });
        break;
      }
      case 'drop_check':
        if (!Q.checks.some((c) => c.id === e.id)) throw new Error(`drop_check: no check ${e.id}`);
        Q.checks = Q.checks.filter((c) => c.id !== e.id);
        break;
      case 'set_combine':
        if (e.mode !== 'commit' && e.mode !== 'agree') throw new Error('set_combine: mode must be commit or agree');
        Q.combine = e.mode;
        break;
      default:
        throw new Error(`unknown op ${(e as { op: string }).op}`);
    }
  }
  if (JSON.stringify(Q) === JSON.stringify(P)) throw new Error('the edits change nothing');
  return Q;
}

export function describe5(P: Program): string {
  return [
    `ref: ${P.refForm}${P.refForm === 'set' ? ` — member: "${P.refMember}"` : ''}`,
    P.world ? `world: member: "${P.world.member}" · condition: "${P.world.condition}"` : 'world: (none)',
    `bears: "${P.bears}"`,
    `answer: "${P.answer}"`,
    `checks: ${P.checks.length ? P.checks.map((c) => `\n    ${c.id}: "${c.text}"`).join('') : '(none)'}`,
    `combine: ${P.combine}`,
  ].join('\n');
}

/* ── execution ─────────────────────────────────────────────────────────── */

type Item = { state: unknown; questions: Questions };
/** Every Jev item asked once, ever: keyed by its exact content. */
export class Asker {
  constructor(
    private d: Deps,
    public cache = new Map<string, Answers>(),
    private onNew?: (key: string, a: Answers) => void,
  ) {}
  static key(it: Item): string {
    // FNV-1a 64-bit over the JSON — stable, dependency-free.
    const s = JSON.stringify(it);
    let h1 = 0x811c9dc5,
      h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + s.length.toString(36);
  }
  async ask(items: Item[], label: string): Promise<Answers[]> {
    const keys = items.map(Asker.key);
    const miss = [...new Set(keys.filter((k) => !this.cache.has(k)))];
    if (miss.length) {
      const first = new Map(keys.map((k, i) => [k, i] as const).reverse());
      const res = await this.d.decideMany(miss.map((k) => items[first.get(k)!]), label);
      miss.forEach((k, i) => {
        const a = res[i];
        if (!a) throw new Error(`${label}: Jev returned no answer for an item`);
        this.cache.set(k, a);
        this.onNew?.(k, a);
      });
    }
    return keys.map((k) => this.cache.get(k) ?? {});
  }
}

const fill = (t: string, vars: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
const recordsOf = (c: Case4) => Object.fromEntries(c.records.map((r) => [r.id, r.text]));
const top = (p: Record<string, number>) => Object.entries(p).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
export const PLAUSIBLE = 0.25;
const MAX_READINGS = 6;

export interface Reading {
  ref: string;
  sought: Modality;
  world?: string;
  w: number;
  said: string;
  used: Array<{ id: string; answer: string }>;
  dropped: Array<{ id: string; by: string }>;
}
export interface Trace {
  said: string;
  note?: string;
  readings: Reading[];
}

export async function execute(P: Program, cases: Case4[], A: Asker, label = 'r5'): Promise<Trace[]> {
  // 1. establish: the fixed questions, then the program's set questions.
  const base = await A.ask(
    cases.map((c) => ({
      state: { records: recordsOf(c), question: c.question },
      questions: {
        ref: { type: 'choice', instructions: REF_CHOICE, criteria: Object.fromEntries(c.mentions.map((m) => [m, null])) },
        sought: { type: 'choice', instructions: 'What is the question asking for?', criteria: { ...MODAL5 } },
      } as Questions,
    })),
    `${label} · establish`,
  );
  const memberQ = (text: string) =>
    A.ask(
      cases.map((c) => ({
        state: { records: recordsOf(c), question: c.question },
        questions: Object.fromEntries(c.mentions.map((m, k) => [`m${k}`, { type: 'noul', instructions: fill(text, { m }) }])) as Questions,
      })),
      `${label} · members`,
    );
  const refSet = P.refForm === 'set' ? await memberQ(P.refMember) : null;
  const worldSet = P.world ? await memberQ(P.world.member) : null;

  const plan = cases.map((c, i) => {
    const choice = (base[i]?.ref?.probabilities ?? {}) as Record<string, number>;
    const refs: Array<[string, number]> =
      P.refForm === 'set'
        ? c.mentions.map((m, k) => [m, refSet![i]?.[`m${k}`]?.noul ?? 0] as [string, number]).filter(([, p]) => p >= 0.5).sort((a, b) => (choice[b[0]] ?? 0) - (choice[a[0]] ?? 0)).slice(0, 4)
        : Object.entries(choice).sort((a, b) => b[1] - a[1]).filter(([, p], k) => k === 0 || p >= PLAUSIBLE).slice(0, 4);
    const so = Object.entries((base[i]?.sought?.probabilities ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).filter(([, p], k) => k === 0 || p >= PLAUSIBLE).slice(0, 2) as Array<[Modality, number]>;
    const worlds: Array<[string | undefined, number]> = worldSet
      ? (() => {
          const ws = c.mentions.map((m, k) => [m, worldSet[i]?.[`m${k}`]?.noul ?? 0] as [string, number]).filter(([, p]) => p >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 3);
          return ws.length ? ws : [[undefined, 1]];
        })()
      : [[undefined, 1]];
    const rs: Array<{ ref: string; sought: Modality; world?: string; w: number }> = [];
    for (const [ref, wr] of refs) for (const [s, ws] of so.length ? so : [['observation', 1] as [Modality, number]]) for (const [wd, ww] of worlds) rs.push({ ref, sought: s, world: wd, w: wr * ws * ww });
    rs.sort((a, b) => b.w - a.w);
    return rs.slice(0, MAX_READINGS);
  });

  // 2. per reading, per record: bears, and which answer.
  const interp = (r: { ref: string; sought: Modality; world?: string }) => ({
    about: r.ref,
    seeking: MODAL5[r.sought],
    ...(r.world && P.world ? { assuming: fill(P.world.condition, { w: r.world }) } : {}),
  });
  const vars = (r: { ref: string; sought: Modality; world?: string }) => ({ ref: r.ref, sought: MODAL5[r.sought], assume: r.world && P.world ? fill(P.world.condition, { w: r.world }) : '' });
  const jobs: Array<{ ci: number; ri: number; rid: string; item: Item }> = [];
  cases.forEach((c, ci) =>
    plan[ci].forEach((r, ri) =>
      c.records.forEach((rec) =>
        jobs.push({
          ci,
          ri,
          rid: rec.id,
          item: {
            state: { question: c.question, interpretation: interp(r), record: rec.text },
            questions: {
              bears: { type: 'noul', instructions: fill(P.bears, vars(r)) },
              answer: { type: 'choice', instructions: fill(P.answer, vars(r)), criteria: Object.fromEntries(c.options.map((o) => [o, null])) },
            } as Questions,
          },
        }),
      ),
    ),
  );
  const per = await A.ask(jobs.map((j) => j.item), `${label} · per record`);
  const rows = cases.map((_, ci) => plan[ci].map(() => [] as Array<{ id: string; bears: number; answer: string }>));
  jobs.forEach((j, k) => rows[j.ci][j.ri].push({ id: j.rid, bears: per[k]?.bears?.noul ?? 0, answer: top((per[k]?.answer?.probabilities ?? {}) as Record<string, number>)[0] }));

  // 3. checks, per bearing record under each reading, one check per item.
  const cjobs: Array<{ ci: number; ri: number; rid: string; ck: string; item: Item }> = [];
  if (P.checks.length)
    cases.forEach((c, ci) =>
      plan[ci].forEach((r, ri) =>
        rows[ci][ri]
          .filter((x) => x.bears >= 0.5)
          .forEach((x) =>
            P.checks.forEach((ck) =>
              cjobs.push({
                ci,
                ri,
                rid: x.id,
                ck: ck.id,
                item: { state: { question: c.question, interpretation: interp(r), records: recordsOf(c) }, questions: { keep: { type: 'noul', instructions: fill(ck.text, { ...vars(r), rid: x.id }) } } as Questions },
              }),
            ),
          ),
      ),
    );
  const cres = cjobs.length ? await A.ask(cjobs.map((j) => j.item), `${label} · checks`) : [];
  const fails = new Map<string, string>();
  cjobs.forEach((j, k) => {
    if ((cres[k]?.keep?.noul ?? 0) < 0.5) {
      const key = `${j.ci}|${j.ri}|${j.rid}`;
      if (!fails.has(key)) fails.set(key, j.ck);
    }
  });

  // 4. conclude.
  return cases.map((c, ci) => {
    if (!plan[ci].length) return { said: UNRES, note: 'no referent', readings: [] };
    const readings: Reading[] = plan[ci].map((r, ri) => {
      const used: Reading['used'] = [];
      const dropped: Reading['dropped'] = [];
      for (const x of rows[ci][ri]) {
        if (x.bears < 0.5) continue;
        const by = fails.get(`${ci}|${ri}|${x.id}`);
        if (by) dropped.push({ id: x.id, by });
        else used.push({ id: x.id, answer: x.answer });
      }
      const ans = [...new Set(used.map((u) => u.answer))];
      return { ...r, said: ans.length === 0 ? UNRES : ans.length === 1 ? ans[0] : CONFL, used, dropped };
    });
    if (P.combine === 'commit') return { said: readings[0].said, readings };
    const said = [...new Set(readings.map((x) => x.said))];
    return { said: said.length === 1 ? said[0] : UNRES, readings, note: readings.length > 1 ? `${readings.length} readings ${said.length === 1 ? 'agree' : 'disagree'}` : undefined };
  });
}

/* ── scoring ───────────────────────────────────────────────────────────── */

export interface Score5 {
  n: number;
  acc: number;
  consistent: number;
  bases: number;
  overclaim: number;
  underclaim: number;
  ok: boolean[];
}
export function score5(cases: Case4[], said: string[]): Score5 {
  const ok = cases.map((c, i) => said[i] === c.gold);
  const bases = [...new Set(cases.map((c) => c.base))];
  const consistent = bases.filter((b) => cases.every((c, i) => c.base !== b || ok[i])).length;
  const gu = cases.map((c, i) => [c, i] as const).filter(([c]) => c.gold === UNRES);
  const ga = cases.map((c, i) => [c, i] as const).filter(([c]) => c.gold !== UNRES && c.gold !== CONFL);
  return {
    n: cases.length,
    acc: ok.filter(Boolean).length / Math.max(1, cases.length),
    consistent: consistent / Math.max(1, bases.length),
    bases: bases.length,
    overclaim: gu.filter(([, i]) => ![UNRES, CONFL].includes(said[i])).length / Math.max(1, gu.length),
    underclaim: ga.filter(([, i]) => [UNRES, CONFL].includes(said[i])).length / Math.max(1, ga.length),
    ok,
  };
}
/** Consistency first; then accuracy. */
export const better = (a: Score5, b: Score5) => a.consistent > b.consistent + 1e-9 || (Math.abs(a.consistent - b.consistent) < 1e-9 && a.acc > b.acc + 1e-9);

export function bootstrap5(cases: Case4[], ok: boolean[], n = 1000, seed = 7): { acc: [number, number]; consistent: [number, number] } {
  const r = rng(seed);
  const bases = [...new Set(cases.map((c) => c.base))];
  const by = new Map(bases.map((b) => [b, cases.map((c, i) => [c, i] as const).filter(([c]) => c.base === b).map(([, i]) => ok[i])]));
  const accs: number[] = [];
  const cons: number[] = [];
  for (let k = 0; k < n; k++) {
    let right = 0,
      all = 0,
      cb = 0;
    for (let j = 0; j < bases.length; j++) {
      const xs = by.get(bases[Math.floor(r() * bases.length)])!;
      right += xs.filter(Boolean).length;
      all += xs.length;
      if (xs.every(Boolean)) cb++;
    }
    accs.push(right / all);
    cons.push(cb / bases.length);
  }
  const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))];
  return { acc: [q(accs, 0.05), q(accs, 0.95)], consistent: [q(cons, 0.05), q(cons, 0.95)] };
}

/* ── teachers ──────────────────────────────────────────────────────────── */

export type Arm = 'gold' | 'socratic' | 'corrective';
const isAnswer = (s: string) => s !== UNRES && s !== CONFL;
const relied = (t: Trace) => t.readings[0]?.used.map((u) => u.id) ?? [];

/** What the teacher says about one failure. Never consulted by the program, only by the proposer. */
export function feedback(c: Case5, t: Trace, arm: Arm): string {
  if (arm === 'gold') return '';
  const W = c.why;
  const r0 = relied(t);
  const rs = r0.length ? `record${r0.length > 1 ? 's' : ''} ${r0.join(', ')}` : 'no record';
  if (W.kind === 'join') {
    const n = W.noun!;
    const open = W.open ?? [];
    const ps = W.perState ?? {};
    if (arm === 'corrective') {
      if (!open.length) return `Nothing in the records ties ${W.who} to any ${n}; there is no basis for an answer, so it is unresolved.`;
      if (W.established) return `Record ${W.established.rid} settles which ${n} it is (${W.established.state}); answer from what record ${ps[W.established.state]?.rid} says about that ${n}, and ignore the other.`;
      if (open.length === 1) return `Only one ${n} is tied to ${W.who} (${open[0]}); answer from what record ${ps[open[0]]?.rid} says about it.`;
      const [a, b] = open;
      return ps[a]?.answer === ps[b]?.answer
        ? `The records leave open whether it is the ${a} or the ${b}. Work out the answer for each (records ${ps[a]?.rid} and ${ps[b]?.rid}): both give "${ps[a]?.answer}", so that is the answer without knowing which.`
        : `The records leave open whether it is the ${a} or the ${b}. Work out the answer for each (records ${ps[a]?.rid}, ${ps[b]?.rid}): they differ, so it is unresolved until you know which.`;
    }
    // socratic: point at the commitment, not the repair.
    const lines = [`You answered "${t.said}", relying on ${rs}.`];
    if (isAnswer(t.said) && !isAnswer(c.gold)) {
      lines.push(open.length ? `Which possibilities do the records leave open about what holds for ${W.who}? What would the answer be under each?` : `What in the records ties ${W.who} to what ${rs} is about?`);
      lines.push('What licensed you to set the other possibilities aside?');
    } else if (!isAnswer(t.said) && isAnswer(c.gold)) {
      lines.push(W.established ? `What does record ${W.established.rid} tell you about which possibility holds?` : 'Which possibilities did you keep open? Would the answer actually differ between them?');
      lines.push(`What does each of the records you set aside say, if it is about what holds for ${W.who}?`);
    } else {
      lines.push(`Is ${rs} about what actually holds for ${W.who}, or about something else that is merely mentioned?`);
      lines.push('Which record, if any, ties the two together?');
    }
    return lines.join(' ');
  }
  // lookup
  const T = W.truth ?? [];
  const tgt = W.target ?? 'the thing asked about';
  const firsthand = T.filter((x) => x.entity === tgt && x.modality === 'observation' && !x.hedged).map((x) => x.id);
  const hedged = T.filter((x) => x.entity === tgt && x.hedged).map((x) => x.id);
  const wrongUse = r0.map((id) => T.find((x) => x.id === id)).filter((x) => x && (x.entity !== tgt || x.modality !== 'observation' || x.hedged));
  if (arm === 'corrective') {
    if (c.variant === 'unlinked') return `Nothing ties the person in the question to any of the things in the records; the answer is unresolved.`;
    if (c.variant === 'ambiguous') return `The person is tied to two candidates; work out the answer for each and give it only if they agree.`;
    if (c.gold === CONFL) return `Records ${firsthand.join(' and ')} are both first-hand reports about the ${tgt} and disagree: the answer is conflicting.`;
    if (c.gold === UNRES) return hedged.length ? `Record ${hedged.join(', ')} only says it possibly happened; nothing first-hand settles it, so it is unresolved.` : `No record reports what actually happened to the ${tgt}; plans and expectations do not count, so it is unresolved.`;
    const bits = wrongUse.map((x) => (x!.entity !== tgt ? `record ${x!.id} is about the ${x!.entity || 'something else'}, not the ${tgt}` : x!.hedged ? `record ${x!.id} is only a guess` : `record ${x!.id} is a ${x!.modality}, not what happened`));
    return `${bits.length ? bits.join('; ') + '. ' : ''}Record ${firsthand.join(', ')} is the first-hand report of what happened to the ${tgt}.`;
  }
  const lines = [`You answered "${t.said}", relying on ${rs}.`];
  if (isAnswer(t.said) && !isAnswer(c.gold)) lines.push(`Does ${rs} report what actually happened, to the very thing the question asks about? What licensed you to treat it as settled?`);
  else if (t.said === CONFL) lines.push('Which records disagree, in your reading? Are they about the same thing, and are both first-hand reports of what happened?');
  else if (!isAnswer(t.said)) lines.push('Which records did you set aside, and why? Is any of them a first-hand report about what the question asks?');
  else lines.push(`Is ${rs} about the very thing the question asks, and a report of what actually happened? Which other record speaks to it?`);
  return lines.join(' ');
}

export function traceText(c: Case4, t: Trace): string {
  return t.readings
    .map(
      (r) =>
        `reading [ref ${r.ref} · seeking ${r.sought}${r.world ? ` · assuming ${r.world}` : ''}] → ${r.said} (used ${r.used.map((u) => `${u.id}:${u.answer}`).join(' ') || 'none'}${r.dropped.length ? `; dropped ${r.dropped.map((d) => `${d.id} by ${d.by}`).join(' ')}` : ''})`,
    )
    .join(' | ') + (t.note ? ` — ${t.note}` : '') || '(no readings)';
}

/* ── the widened menu: the selection-only control (round 4's learner, with the missing blocks) ── */

export const MENU: Array<{ name: string; edits: Edit[] }> = [
  { name: 'ref → set', edits: [{ op: 'set_ref_form', form: 'set' }] },
  { name: 'combine → agree', edits: [{ op: 'set_combine', mode: 'agree' }] },
  { name: 'check entity', edits: [{ op: 'add_check', id: 'entity', text: 'Is record {rid} about the {ref} itself, rather than something with a similar name or another one of the same kind?' }] },
  { name: 'check certainty', edits: [{ op: 'add_check', id: 'certainty', text: 'Does record {rid} state what it says as definite, not merely as something that might, probably or possibly be so?' }] },
  { name: 'check current', edits: [{ op: 'add_check', id: 'current', text: 'Does record {rid} still stand — not corrected, cancelled or superseded by a later record here?' }] },
  { name: 'check relevant', edits: [{ op: 'add_check', id: 'relevant', text: 'Does record {rid} bear on the question at all?' }] },
  {
    name: 'world',
    edits: [
      {
        op: 'set_world',
        member:
          'Is the {m} one of the alternatives the answer turns on — something the records either establish or leave open as how things actually stand, such that the answer could differ depending on whether it is the {m}? Answer no for things that are merely mentioned.',
        condition: 'Suppose that what actually holds is the {w}.',
      },
    ],
  },
  { name: 'bears general', edits: [{ op: 'set_bears', text: 'Under this interpretation, taking any assumption as true: does the record help settle the answer to the question, by reporting {sought}?' }] },
  { name: 'answer general', edits: [{ op: 'set_answer', text: 'Taking the interpretation and any assumption as true: which answer to the question does this record support?' }] },
];
