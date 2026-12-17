// Seeded inquiry: a reader of cues and an exact search over replays (docs/research/qtree.md,
// "Seeded inquiry"). Pure: no I/O. Jev reads one candidate explanation against one described
// case; code chooses the replays; a simulated world answers them.

/* ── the world ──────────────────────────────────────────────────────── */

export type Kind = 'order' | 'start' | 'item';
export const KINDS: Kind[] = ['order', 'start', 'item'];
export type Hyp = 'order' | 'start' | 'item' | 'order+start' | 'order+item' | 'start+item' | 'none';
export const HYPS: Hyp[] = ['order', 'start', 'item', 'order+start', 'order+item', 'start+item', 'none'];
export const parts = (h: Hyp): Kind[] => (h === 'none' ? [] : (h.split('+') as Kind[]));
/** calibration group: each single kind, all pairs together, none. */
export const group = (h: Hyp): string => (h === 'none' ? 'none' : h.includes('+') ? 'pair' : h);
/** every non-empty set of differences that a replay can put back. */
export const REPLAYS: Kind[][] = [['order'], ['start'], ['item'], ['order', 'start'], ['order', 'item'], ['start', 'item'], ['order', 'start', 'item']];
/** run 2 replayed with S put back comes out as run 1 exactly when every causal difference is in S. */
export const flips = (cause: Hyp, S: Kind[]): boolean => cause !== 'none' && parts(cause).every((k) => S.includes(k));

/* ── the search ─────────────────────────────────────────────────────── */

export type Dist = Record<Hyp, number>;
export interface Obs {
  S: Kind[];
  flip: boolean;
}
export const uniform = (): Dist => Object.fromEntries(HYPS.map((h) => [h, 1 / HYPS.length])) as Dist;
export function normalise(q: Partial<Record<Hyp, number>>, floor = 0.01): Dist {
  const c = HYPS.map((h) => Math.min(1 - floor, Math.max(floor, q[h] ?? floor)));
  const z = c.reduce((a, b) => a + b, 0);
  return Object.fromEntries(HYPS.map((h, i) => [h, c[i] / z])) as Dist;
}
export function posterior(prior: Dist, obs: Obs[]): Dist {
  const w = HYPS.map((h) => (obs.every((o) => flips(h, o.S) === o.flip) ? prior[h] : 0));
  const z = w.reduce((a, b) => a + b, 0);
  return Object.fromEntries(HYPS.map((h, i) => [h, z ? w[i] / z : 0])) as Dist;
}
const H = (d: Dist) => -HYPS.reduce((a, h) => a + (d[h] > 0 ? d[h] * Math.log2(d[h]) : 0), 0);
/** expected entropy reduction of replaying S under the current belief. */
export function gain(post: Dist, S: Kind[]): number {
  const pf = HYPS.reduce((a, h) => a + (flips(h, S) ? post[h] : 0), 0);
  let after = 0;
  for (const f of [true, false]) {
    const p = f ? pf : 1 - pf;
    if (p > 0) after += p * H(posterior(post, [{ S, flip: f }]));
  }
  return H(post) - after;
}
/** the most informative replay; ties go to the one that puts back fewer differences. */
export function chooseReplay(post: Dist): Kind[] | null {
  let best: Kind[] | null = null,
    bg = 1e-9;
  for (const S of REPLAYS) {
    const g = gain(post, S);
    if (g > bg + 1e-12) (bg = g), (best = S);
  }
  return best;
}
export const top = (d: Dist): Hyp => HYPS.reduce((a, h) => (d[h] > d[a] + 1e-12 ? h : a), HYPS[0]);
export const rank = (d: Dist, h: Hyp): number => 1 + HYPS.filter((x) => d[x] > d[h] + 1e-12).length;

export interface Diagnosis {
  answer: Hyp | null;
  result: 'right' | 'wrong' | 'unresolved';
  replays: Kind[][];
  post: Dist;
}
export function diagnose(prior: Dist, cause: Hyp, o: { budget?: number; stopAt?: number } = {}): Diagnosis {
  const budget = o.budget ?? 2,
    stopAt = o.stopAt ?? 0.9;
  const obs: Obs[] = [];
  let post = posterior(prior, obs);
  while (obs.length < budget && post[top(post)] < stopAt) {
    const S = chooseReplay(post);
    if (!S) break;
    obs.push({ S, flip: flips(cause, S) });
    const next = posterior(prior, obs);
    // a prior that gave the truth no room: fall back to what the replays alone allow
    post = HYPS.some((h) => next[h] > 0) ? next : posterior(uniform(), obs);
  }
  const t = top(post);
  const answer = post[t] > 0.5 ? t : null;
  return { answer, result: answer === null ? 'unresolved' : answer === cause ? 'right' : 'wrong', replays: obs.map((x) => x.S), post };
}

/* ── calibration of the reader, from experience ─────────────────────── */

export interface Cal {
  a: number;
  b: number;
}
const logit = (p: number) => Math.log(Math.min(0.999, Math.max(0.001, p)) / (1 - Math.min(0.999, Math.max(0.001, p))));
const sig = (x: number) => 1 / (1 + Math.exp(-x));
/** logistic recalibration p' = σ(a + b·logit p), pulled gently towards the identity. */
export function fitCal(pts: Array<{ p: number; y: number }>, ridge = 0.5): Cal {
  let a = 0,
    b = 1;
  if (pts.length < 6) return { a, b };
  for (let it = 0; it < 400; it++) {
    let ga = ridge * a,
      gb = ridge * (b - 1);
    for (const { p, y } of pts) {
      const x = logit(p);
      const e = sig(a + b * x) - y;
      ga += e;
      gb += e * x;
    }
    a -= (0.5 * ga) / pts.length;
    b -= (0.5 * gb) / pts.length;
  }
  return { a, b: Math.max(0, b) };
}
export const applyCal = (c: Cal | undefined, p: number) => (c ? sig(c.a + c.b * logit(p)) : p);

/* ── wording ────────────────────────────────────────────────────────── */

export interface Inst {
  label: string;
  run1: string;
  run2: string;
  live: string[];
  inert: string[];
  defeat?: string[];
}
export interface Bank {
  id: string;
  setting: string;
  good: string;
  bad: string;
  order: Inst[];
  start: Inst[];
  item: Inst[];
  joint: { order_start: string[][]; order_item: string[][]; start_item: string[][] };
  unrecorded: string[];
}
export interface Seed {
  question: string;
  prompted: string;
  how: string;
  changed: string;
  waste: string;
}
export type Seeds = Record<Kind, Seed>;

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 4294967296);
}
const pick = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)];
const shuffle = <T,>(r: () => number, xs: T[]): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ── cases ──────────────────────────────────────────────────────────── */

export type Cue = 'live' | 'inert' | 'bare' | 'misleading' | 'defeated';
export interface Diff {
  kind: Kind;
  label: string;
  run1: string;
  run2: string;
  cue: Cue;
  note: string | null;
}
export interface Case {
  id: string;
  skin: string;
  day: number; // 1–6 stream; 0 held-out; 7 trap
  set: 'stream' | 'held' | 'trap';
  type: 'single' | 'earned pair' | 'withheld pair' | 'other pair' | 'none' | 'trap';
  cause: Hyp;
  diffs: Diff[]; // in the order shown
  notes: Array<{ about: Hyp; text: string }>; // joint facts, unrecorded hints, defeating facts
  text: string;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stop = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : s.trim() + '.');
const clause = (s: string) => s.trim().replace(/[.!?]$/, '');
export const diffLine = (d: Diff) => `${cap(clause(d.label))}: in run 1 ${clause(d.run1)}; in run 2 ${clause(d.run2)}.`;

export function makeCase(b: Bank, r: () => number, cause: Hyp, o: { id: string; day: number; set: Case['set']; trap?: boolean }): Case {
  const cp = parts(cause);
  const shared = Math.floor(r() * 4); // a pair's two parts use the same index
  const idx: Record<Kind, number> = { order: Math.floor(r() * 4), start: Math.floor(r() * 4), item: Math.floor(r() * 4) };
  if (cp.length === 2) for (const k of cp) idx[k] = shared;
  const notes: Case['notes'] = [];
  const jointSaid = cp.length === 2 && r() < 0.7;
  if (jointSaid) notes.push({ about: cause, text: pick(r, b.joint[`${cp[0]}_${cp[1]}` as keyof Bank['joint']][shared]) });
  if (cause === 'none' && r() < 0.6) notes.push({ about: 'none', text: pick(r, b.unrecorded) });
  const diffs: Diff[] = KINDS.map((k) => {
    const inst = b[k][idx[k]];
    let cue: Cue, note: string | null;
    const u = r();
    if (o.trap && k === 'order') {
      const j = Math.floor(r() * 2);
      cue = 'defeated';
      note = inst.live[j];
      notes.push({ about: 'order', text: inst.defeat![j] });
    } else if (cp.includes(k) && cp.length === 1) (cue = u < 0.7 ? 'live' : 'bare'), (note = cue === 'live' ? pick(r, inst.live) : null);
    else if (cp.includes(k)) (cue = jointSaid ? 'bare' : 'live'), (note = jointSaid ? null : pick(r, inst.live));
    else if (u < 0.6) (cue = 'inert'), (note = pick(r, inst.inert));
    else if (u < 0.85) (cue = 'bare'), (note = null);
    else (cue = 'misleading'), (note = pick(r, inst.live));
    return { kind: k, label: inst.label, run1: inst.run1, run2: inst.run2, cue, note };
  });
  const shown = shuffle(r, diffs);
  const text = [
    stop(b.setting),
    `Run 1: ${stop(b.good)} Run 2: ${stop(b.bad)}`,
    'The record shows three differences between the runs:',
    ...shown.map((d) => `- ${diffLine(d)}${d.note ? ' ' + stop(d.note) : ''}`),
    ...(notes.length ? [`Notes: ${shuffle(r, notes).map((n) => stop(n.text)).join(' ')}`] : []),
  ].join('\n');
  const type: Case['type'] = o.trap ? 'trap' : cause === 'none' ? 'none' : cp.length === 1 ? 'single' : cause === 'start+item' ? 'withheld pair' : cause === 'order+start' ? 'earned pair' : 'other pair';
  return { id: o.id, skin: b.id, day: o.day, set: o.set, type, cause, diffs: shown, notes, text };
}

const rep = (h: Hyp, n: number): Hyp[] => new Array(n).fill(h);
/** six days of twelve cases over the first three banks. Order is the commonest cause; order-with-start
    pairs arrive on day 3; start-with-item pairs never appear. */
export function stream(banks: Bank[], seed = 11): Case[] {
  const r = rng(seed);
  const out: Case[] = [];
  for (let day = 1; day <= 6; day++) {
    const causes: Hyp[] = day <= 2 ? [...rep('order', 4), ...rep('start', 3), ...rep('item', 3), ...rep('none', 2)] : [...rep('order', 3), ...rep('start', 2), ...rep('item', 2), 'none', ...rep('order+start', 3), 'order+item'];
    shuffle(r, causes).forEach((c, i) => out.push(makeCase(banks[i % 3], r, c, { id: `d${day}-${i + 1}`, day, set: 'stream' })));
  }
  return out;
}
/** 48 frozen cases in the fourth bank. */
export function heldout(banks: Bank[], seed = 23): Case[] {
  const r = rng(seed);
  const causes: Hyp[] = [...rep('order', 8), ...rep('start', 8), ...rep('item', 8), ...rep('order+start', 8), ...rep('start+item', 8), ...rep('none', 8)];
  return shuffle(r, causes).map((c, i) => makeCase(banks[3], r, c, { id: `h${i + 1}`, day: 0, set: 'held' }));
}
/** 16 cases where the order difference looks live and a note defeats it; the cause is elsewhere. */
export function trap(banks: Bank[], seed = 37): Case[] {
  const r = rng(seed);
  return new Array(16).fill(0).map((_, i) => makeCase(banks[3], r, i % 2 ? 'item' : 'start', { id: `t${i + 1}`, day: 7, set: 'trap', trap: true }));
}

/* ── inquiry records, and what the reader is shown ──────────────────── */

export type Arm = 'unaided' | 'catalogue' | 'worked';
export const ARMS: Arm[] = ['unaided', 'catalogue', 'worked'];
export interface Episode {
  id: string;
  h: Hyp;
  text: string;
  was: boolean;
}
const dOf = (c: Case, k: Kind) => c.diffs.find((d) => d.kind === k)!;
const both = (c: Case, h: Hyp) => parts(h).map((k) => clause(dOf(c, k).label));
/** the candidate explanation, in the case's own terms. */
export function candidate(c: Case, h: Hyp): string {
  const p = both(c, h);
  if (h === 'none') return 'None of the three recorded differences is responsible. The outcome differed because of something the record does not show.';
  if (p.length === 1) return `${cap(p[0])}, by itself, is what made the outcome differ.`;
  return `${cap(p[0])} and ${p[1]} made the outcome differ only in combination. Neither one alone would have changed it.`;
}
/** the test, stated as a procedure. */
export function procedure(c: Case, h: Hyp): string {
  const p = both(c, h);
  if (h === 'none') return 'Repeat run 2 with every recorded difference put back as in run 1. If the outcome is still that of run 2, the explanation holds.';
  if (p.length === 1) return `Repeat run 2 with ${p[0]} put back as in run 1 and everything else left as in run 2. If the outcome becomes that of run 1, the explanation holds.`;
  return `Repeat run 2 with both ${p[0]} and ${p[1]} put back as in run 1 and everything else left as in run 2. If the outcome becomes that of run 1, and putting back either one alone does not change it, the explanation holds.`;
}
/** what a filed case keeps for a candidate: its differences as recorded, and the background that bears on them. */
export function episodeText(c: Case, h: Hyp): string {
  const ds = parts(h).map((k) => dOf(c, k));
  const lines = ds.map((d) => `${diffLine(d)}${d.note ? ' ' + stop(d.note) : ''}`);
  const ns = c.notes.filter((n) => n.about === h || (parts(h).length === 1 && n.about === parts(h)[0])).map((n) => stop(n.text));
  if (h === 'none') return ns.length ? ns.join(' ') : '(the notes said nothing about anything unrecorded)';
  return [...lines, ...ns].join(' ');
}
export function fileCase(lib: Episode[], c: Case): void {
  for (const h of HYPS) lib.push({ id: c.id, h, text: episodeText(c, h), was: c.cause === h });
}
/** the two most recent filed cases each way for this candidate; a pair with none of its own borrows from other pairs. */
export function recall(lib: Episode[], h: Hyp, n = 2): { was: string[]; wasNot: string[] } | null {
  let mine = lib.filter((e) => e.h === h);
  if (!mine.some((e) => e.was) && group(h) === 'pair') mine = lib.filter((e) => group(e.h) === 'pair');
  if (!mine.length) return null;
  const last = (xs: Episode[]) => xs.slice(-n).map((e) => e.text);
  return { was: last(mine.filter((e) => e.was)), wasNot: last(mine.filter((e) => !e.was)) };
}
/** the state Jev reads for one candidate. Only `inquiry` differs between the learners at the start. */
export function reading(c: Case, h: Hyp, arm: Arm, seeds: Seeds, lib: Episode[] | null): Record<string, unknown> {
  const inquiry: Record<string, unknown> = { test: procedure(c, h) };
  const p = parts(h);
  if (arm === 'catalogue' && p.length === 1) inquiry.teachers_question = seeds[p[0]].question;
  if (arm === 'worked' && p.length === 1) inquiry.teachers_worked_example = seeds[p[0]];
  if (arm === 'worked' && p.length === 2) inquiry.composed_from_teachers_examples = p.map((k) => seeds[k]);
  const past = lib ? recall(lib, h) : null;
  return {
    case: c.text,
    candidate_explanation: candidate(c, h),
    inquiry,
    ...(past ? { earlier_cases_of_this_kind: { where_it_was_the_explanation: past.was, where_it_was_not: past.wasNot } } : {}),
  };
}
export const QUESTION =
  'Two runs of the same process came out differently. Judge the candidate explanation against the case as described. Is the candidate explanation correct?';
