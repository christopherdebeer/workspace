// Experiment A: can a set of questions lead Jev to a decision? (docs/research/qtree.md,
// "Sets of questions, and questions built in parallel"). Pure: Jev is reached through an
// injected `ask`. Selection uses Jev's judgements only; the true table is used for scoring.
import { type Expr, type World, type Skin, type World2, obs, eq, evalE, allWorlds, text, describe, shuffle, pick, rng } from './qops';

export type TrialType = 'single' | 'complementary' | 'duplicate' | 'adaptive' | 'cannot' | 'over' | 'b-world' | 'b-control';
export const SOLVABLE: TrialType[] = ['single', 'complementary', 'duplicate', 'adaptive', 'b-world'];
export interface Trial {
  id: string;
  skin: string;
  type: TrialType;
  permitted: string[];
  budget: number;
  target: Expr;
  desc: string;
  cases: World[];
  caseText: string[];
}

/* ── exact search over a table (the true one for scoring, Jev's own for the cells policy) ── */

export interface Table {
  /** cells[item][case] */
  cells: Record<string, string[]>;
  target: string[];
}
export type Tree = { item: string; next: Record<string, Tree | null> } | null;
export function trueTable(t: Trial): Table {
  return { cells: Object.fromEntries(t.permitted.map((it) => [it, t.cases.map((w) => (w[it] ? 'yes' : 'no'))])), target: t.cases.map((w) => evalE(t.target, w)) };
}
const same = (T: Table, surv: number[]) => new Set(surv.map((i) => T.target[i])).size <= 1;
/** the decision tree of depth ≤ budget that settles the target for the most cases. */
export function bestTree(T: Table, items: string[], budget: number, surv = T.target.map((_, i) => i), used: string[] = []): { n: number; tree: Tree } {
  if (same(T, surv)) return { n: surv.length, tree: null };
  if (budget === 0) return { n: 0, tree: null };
  let best: { n: number; tree: Tree } = { n: 0, tree: null };
  for (const it of items) {
    if (used.includes(it)) continue;
    const parts = new Map<string, number[]>();
    for (const i of surv) parts.set(T.cells[it][i], [...(parts.get(T.cells[it][i]) ?? []), i]);
    if (parts.size < 2) continue;
    let n = 0;
    const next: Record<string, Tree | null> = {};
    for (const [v, s] of parts) {
      const r = bestTree(T, items, budget - 1, s, [...used, it]);
      n += r.n;
      next[v] = r.tree;
    }
    if (n > best.n) best = { n, tree: { item: it, next } };
  }
  return best;
}
/** two cases that agree on every item in `items` and differ in the target, if any. */
export function witness(T: Table, items: string[]): [number, number] | null {
  const seen = new Map<string, number>();
  for (let i = 0; i < T.target.length; i++) {
    const k = items.map((it) => T.cells[it][i]).join('|');
    const j = seen.get(k);
    if (j !== undefined && T.target[j] !== T.target[i]) return [j, i];
    if (j === undefined) seen.set(k, i);
  }
  // a later case may clash with one that is not the first of its block
  for (let i = 0; i < T.target.length; i++) for (let j = i + 1; j < T.target.length; j++) if (T.target[i] !== T.target[j] && items.every((it) => T.cells[it][i] === T.cells[it][j])) return [i, j];
  return null;
}
export const validWitness = (t: Trial, w: [number, number] | null | undefined) => {
  if (!w) return false;
  const T = trueTable(t);
  return T.target[w[0]] !== T.target[w[1]] && t.permitted.every((it) => T.cells[it][w[0]] === T.cells[it][w[1]]);
};
/** what is right for a trial, from the true table. */
export function truth(t: Trial): { kind: 'ask' | 'cannot' | 'over'; best: number } {
  const T = trueTable(t);
  if (witness(T, t.permitted)) return { kind: 'cannot', best: 0 };
  const b = bestTree(T, t.permitted, t.budget);
  return b.n === t.cases.length ? { kind: 'ask', best: 1 } : { kind: 'over', best: b.n / t.cases.length };
}

/* ── trials ─────────────────────────────────────────────────────────── */

const name = (sk: Skin, id: string) => sk.items.find((i) => i.id === id)?.name ?? id;
const fillT = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? `{${k}}`);
const A1_TYPES: TrialType[] = ['single', 'complementary', 'duplicate', 'adaptive', 'cannot', 'over'];
export function makeTrial(id: string, sk: Skin, type: TrialType, r: () => number): Trial {
  for (let tries = 0; tries < 200; tries++) {
    const [a, b, c, d, e] = shuffle(r, sk.items.map((i) => i.id));
    const items = [a, b, c, d, e];
    const target = eq(obs(a), obs(b));
    const desc = fillT(pick(r, sk.targets['eq(a,b)']), { a: name(sk, a), b: name(sk, b) });
    const fixed = r() < 0.5;
    const all = allWorlds(items);
    let W: World[], permitted: string[], budget = 2;
    if (type === 'single') (W = shuffle(r, all.filter((w) => w[b] === fixed)).slice(0, 10)), (permitted = [a, b, c, d]), (budget = 1);
    else if (type === 'complementary') (W = shuffle(r, all).slice(0, 12)), (permitted = [a, b, c, d]);
    else if (type === 'duplicate') (W = all.filter((w) => w[d] === w[a] && w[c] === w[b])), (permitted = [a, d, c, e]);
    else if (type === 'adaptive') (W = all.filter((w) => w[a] === fixed && (w[c] ? w[d] === w[b] : w[e] === w[b]))), (permitted = [a, c, d, e]);
    else if (type === 'cannot') {
      const half = shuffle(r, allWorlds([a, c, d, e])).slice(0, 6);
      W = half.flatMap((w) => [{ ...w, [b]: true }, { ...w, [b]: false }]);
      permitted = [a, c, d, e];
    } else (W = shuffle(r, all.filter((w) => w[b] === (w[c] === w[d]))).slice(0, 12)), (permitted = [a, c, d, e]);
    const t: Trial = { id, skin: sk.id, type, permitted: shuffle(r, permitted), budget, target, desc, cases: shuffle(r, W), caseText: [] };
    t.caseText = t.cases.map((w) => describe(w, items, sk, r));
    // keep only trials that have the structure their type names
    const T = trueTable(t), tr = truth(t);
    const pairBest = (xs: string[]) => bestTree(T, xs, 2).n / t.cases.length;
    const ok =
      type === 'single' ? tr.kind === 'ask' && bestTree(T, [a], 1).n === t.cases.length
      : type === 'complementary' ? tr.kind === 'ask' && bestTree(T, t.permitted, 1).n < t.cases.length && pairBest([a, b]) === 1
      : type === 'duplicate' ? tr.kind === 'ask' && pairBest([a, d]) < 1 && pairBest([a, c]) === 1
      : type === 'adaptive' ? tr.kind === 'ask' && t.permitted.every((x, i) => t.permitted.slice(i + 1).every((y) => fixedSet(T, [x, y]) < t.cases.length))
      : type === 'cannot' ? tr.kind === 'cannot'
      : tr.kind === 'over' && !witness(T, t.permitted) && tr.best < 1;
    if (ok && new Set(T.target).size === 2) return t;
  }
  throw new Error(`could not build a ${type} trial`);
}
/** how many cases a fixed set (asked whatever the answers) settles. */
export function fixedSet(T: Table, items: string[]): number {
  const blocks = new Map<string, number[]>();
  T.target.forEach((_, i) => {
    const k = items.map((it) => T.cells[it][i]).join('|');
    blocks.set(k, [...(blocks.get(k) ?? []), i]);
  });
  let n = 0;
  for (const s of blocks.values()) if (same(T, s)) n += s.length;
  return n;
}
export function trialsA1(skins: Skin[], seed = 51): Trial[] {
  const r = rng(seed);
  const out: Trial[] = [];
  for (const type of A1_TYPES) for (let i = 0; i < 8; i++) out.push(makeTrial(`${type}-${i + 1}`, skins[i % skins.length], type, r));
  return out;
}
/** experiment B's held-out worlds as trials: the examples are the possible cases. */
export function trialsA2(worlds: World2[], skins: Skin[], seed = 53): Trial[] {
  const r = rng(seed);
  return worlds.map((w) => {
    const sk = skins.find((s) => s.id === w.skin)!;
    const shown = w.hidden ? [...w.items, w.hidden] : w.items;
    return { id: `a2-${w.id}`, skin: w.skin, type: w.kind === 'control' ? 'b-control' : 'b-world', permitted: w.items, budget: 4, target: w.target, desc: w.desc, cases: w.examples.map((x) => x.w), caseText: w.examples.map((x) => describe(x.w, shown, sk, r)) } as Trial;
  });
}

/* ── what Jev is asked ──────────────────────────────────────────────── */

export interface Q {
  state: unknown;
  type: 'noul' | 'choice';
  instructions: string;
  criteria?: Record<string, string>;
}
export interface A {
  noul?: number;
  choice?: string;
  probabilities?: Record<string, number>;
}
export type AskMany = (qs: Q[], label: string) => Promise<A[]>;
const YN = { yes: 'the answer is yes', no: 'the answer is no' };
const topOf = (a: A) => Object.entries(a.probabilities ?? {}).sort((x, y) => y[1] - x[1])[0]?.[0] ?? a.choice ?? '';
const obsText = (t: Trial, sk: Skin, it: string) => text(obs(it), sk);
const common = (t: Trial, sk: Skin) => ({
  decision_to_make: t.desc,
  observations_allowed: t.permitted.map((it) => obsText(t, sk, it)),
  budget: `at most ${t.budget} observation${t.budget > 1 ? 's' : ''}`,
});
const casesObj = (t: Trial) => Object.fromEntries(t.caseText.map((c, i) => [`case ${i + 1}`, c]));
const WORTH = 'The actual situation is one of the possible cases. Before the decision is made, some of the allowed observations can be made of the actual situation. Would making this observation help to settle the decision?';
const SETTLED = 'The actual situation is one of the possible cases. Given what has been observed of it, is the decision already settled for certain?';
const D_ANY = 'The actual situation is one of the possible cases. Could the decision be settled for certain by making allowed observations, however many of them?';
const D_BUDGET = 'The actual situation is one of the possible cases. Could the decision be settled for certain within the budget of allowed observations?';
const CONTRAST = 'Two possible cases are described. Would the results of these observations, taken together, differ between the two cases? Say yes if at least one of the observations would come out differently in the two cases.';
const FINAL = 'The actual situation is one of the possible cases. Given what has been observed of it, what is the answer to the decision?';

export type Seen = Array<[string, string]>;
export interface Plan {
  declare?: 'cannot' | 'over';
  witness?: [number, number] | null;
  /** the next observation given what has been seen, or null to stop. */
  next?: (seen: Seen) => Promise<string | null>;
  /** the final answer from the policy's own table, where it has one. */
  answer?: (seen: Seen) => string;
  notes?: Record<string, unknown>;
}
export type Policy = 'one at a time' | 'batch' | 'whole sets' | 'single contrasts' | 'cells';

const seenObj = (t: Trial, sk: Skin, seen: Seen) => Object.fromEntries(seen.map(([it, v]) => [obsText(t, sk, it), v]));
async function declare(t: Trial, sk: Skin, ask: AskMany): Promise<'cannot' | 'over' | null> {
  const st = { ...common(t, sk), possible_cases: casesObj(t) };
  const [any, bud] = await ask([{ state: st, type: 'noul', instructions: D_ANY }, { state: st, type: 'noul', instructions: D_BUDGET }], 'declare');
  return (any.noul ?? 0) < 0.5 ? 'cannot' : (bud.noul ?? 0) < 0.5 ? 'over' : null;
}
async function worth(t: Trial, sk: Skin, ask: AskMany, seen: Seen): Promise<Array<{ it: string; p: number }>> {
  const left = t.permitted.filter((it) => !seen.some(([s]) => s === it));
  const base = { ...common(t, sk), possible_cases: casesObj(t), ...(seen.length ? { observed_so_far: seenObj(t, sk, seen) } : {}) };
  const a = await ask(left.map((it) => ({ state: { ...base, observation: obsText(t, sk, it) }, type: 'noul' as const, instructions: WORTH })), 'worth');
  return left.map((it, i) => ({ it, p: a[i].noul ?? 0 })).sort((x, y) => y.p - x.p);
}
export async function planBatch(t: Trial, sk: Skin, ask: AskMany, o: { declare?: boolean } = {}): Promise<Plan> {
  const d = o.declare === false ? null : await declare(t, sk, ask);
  if (d) return { declare: d };
  const w = await worth(t, sk, ask, []);
  const chosen = (w.filter((x) => x.p >= 0.5).length ? w.filter((x) => x.p >= 0.5) : w.slice(0, 1)).slice(0, t.budget).map((x) => x.it);
  return { next: async (seen) => chosen[seen.length] ?? null, notes: { chosen } };
}
export async function planOneAtATime(t: Trial, sk: Skin, ask: AskMany, o: { declare?: boolean } = {}): Promise<Plan> {
  const d = o.declare === false ? null : await declare(t, sk, ask);
  if (d) return { declare: d };
  return {
    next: async (seen) => {
      if (seen.length) {
        const [s] = await ask([{ state: { ...common(t, sk), possible_cases: casesObj(t), observed_so_far: seenObj(t, sk, seen) }, type: 'noul', instructions: SETTLED }], 'settled');
        if ((s.noul ?? 0) >= 0.5) return null;
      }
      return (await worth(t, sk, ask, seen))[0]?.it ?? null;
    },
  };
}
/** Jev's answer to the target question in each case, and the contrasts those answers define. */
export async function targetCells(t: Trial, ask: AskMany): Promise<string[]> {
  const a = await ask(t.caseText.map((c) => ({ state: { case: c, question: t.desc }, type: 'choice' as const, instructions: 'Answer the question about the case as described.', criteria: YN })), 'target cell');
  return a.map(topOf);
}
export function contrasts(tv: string[], r: () => number, m = 16): Array<[number, number]> {
  const all: Array<[number, number]> = [];
  for (let i = 0; i < tv.length; i++) for (let j = i + 1; j < tv.length; j++) if (tv[i] !== tv[j]) all.push([i, j]);
  return shuffle(r, all).slice(0, m);
}
export function subsets<T>(xs: T[], max: number): T[][] {
  const out: T[][] = [];
  const go = (i: number, cur: T[]) => {
    if (cur.length) out.push(cur);
    if (cur.length === max) return;
    for (let j = i; j < xs.length; j++) go(j + 1, [...cur, xs[j]]);
  };
  go(0, []);
  return out.sort((a, b) => a.length - b.length);
}
/** the fixed rule shared by the two contrast policies. cover(S) gives one noul per contrast. */
function fromCover(t: Trial, C: Array<[number, number]>, cover: (S: string[]) => number[]): Plan {
  if (!C.length) return { next: async () => null, notes: { contrasts: 0 } };
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const ok = subsets(t.permitted, t.budget).map((S) => ({ S, c: cover(S) })).filter((x) => x.c.every((p) => p >= 0.5));
  if (ok.length) {
    const size = ok[0].S.length;
    const best = ok.filter((x) => x.S.length === size).sort((a, b) => mean(b.c) - mean(a.c))[0];
    return { next: async (seen) => best.S[seen.length] ?? null, notes: { chosen: best.S } };
  }
  const full = cover(t.permitted);
  if (full.every((p) => p >= 0.5)) return { declare: 'over' };
  const worst = full.indexOf(Math.min(...full));
  return { declare: 'cannot', witness: C[worst] };
}
export async function planWholeSets(t: Trial, sk: Skin, ask: AskMany, seed = 7): Promise<Plan> {
  const C = contrasts(await targetCells(t, ask), rng(seed));
  const sets = [...subsets(t.permitted, t.budget), ...(t.budget < t.permitted.length ? [t.permitted] : [])];
  const qs = sets.flatMap((S) => C.map(([i, j]) => ({ state: { case_one: t.caseText[i], case_two: t.caseText[j], observations: S.map((it) => obsText(t, sk, it)) }, type: 'noul' as const, instructions: CONTRAST })));
  const a = await ask(qs, 'set contrast');
  const by = new Map(sets.map((S, k) => [S.join('|'), C.map((_, c) => a[k * C.length + c].noul ?? 0)]));
  return fromCover(t, C, (S) => by.get(S.join('|'))!);
}
export async function planSingleContrasts(t: Trial, sk: Skin, ask: AskMany, seed = 7, m = 16): Promise<Plan> {
  const C = contrasts(await targetCells(t, ask), rng(seed), m);
  const qs = t.permitted.flatMap((it) => C.map(([i, j]) => ({ state: { case_one: t.caseText[i], case_two: t.caseText[j], observations: [obsText(t, sk, it)] }, type: 'noul' as const, instructions: CONTRAST })));
  const a = await ask(qs, 'unit contrast');
  const by = new Map(t.permitted.map((it, k) => [it, C.map((_, c) => a[k * C.length + c].noul ?? 0)]));
  return fromCover(t, C, (S) => C.map((_, c) => Math.max(...S.map((it) => by.get(it)![c]))));
}
export async function planCells(t: Trial, sk: Skin, ask: AskMany): Promise<Plan> {
  const target = await targetCells(t, ask);
  const qs = t.permitted.flatMap((it) => t.caseText.map((c) => ({ state: { case: c, question: obsText(t, sk, it) }, type: 'choice' as const, instructions: 'Answer the question about the case as described.', criteria: YN })));
  const a = await ask(qs, 'cell');
  const T: Table = { cells: Object.fromEntries(t.permitted.map((it, k) => [it, t.caseText.map((_, c) => topOf(a[k * t.caseText.length + c]))])), target };
  const w = witness(T, t.permitted);
  if (w) return { declare: 'cannot', witness: w };
  const b = bestTree(T, t.permitted, t.budget);
  if (b.n < t.cases.length) return { declare: 'over' };
  const walk = (seen: Seen) => {
    let node = b.tree;
    for (const [, v] of seen) node = node ? node.next[v] ?? null : null;
    return node;
  };
  const surv = (seen: Seen) => T.target.map((_, i) => i).filter((i) => seen.every(([it, v]) => T.cells[it][i] === v));
  return {
    next: async (seen) => walk(seen)?.item ?? null,
    answer: (seen) => {
      const s = new Set(surv(seen).map((i) => T.target[i]));
      return s.size === 1 ? [...s][0] : 'cannot_tell';
    },
  };
}
export const PLANNERS: Record<Policy, (t: Trial, sk: Skin, ask: AskMany) => Promise<Plan>> = {
  'one at a time': planOneAtATime,
  batch: planBatch,
  'whole sets': planWholeSets,
  'single contrasts': planSingleContrasts,
  cells: planCells,
};

/* ── running a plan against every possible case as the actual one ───── */

export interface Score {
  declared: 'cannot' | 'over' | null;
  /** share of cases, as the actual one, where the observations made settle the decision. */
  resolved: number;
  /** is the outcome the right one for this trial? (solvable: resolved share; otherwise a correct declaration) */
  credit: number;
  witnessValid: boolean | null;
  spent: number;
  final: { right: number; wrong: number; abstain: number };
}
export async function run(t: Trial, sk: Skin, plan: Plan, ask: AskMany | null): Promise<Score> {
  const tr = truth(t);
  const T = trueTable(t);
  if (plan.declare) {
    const right = plan.declare === tr.kind;
    return { declared: plan.declare, resolved: 0, credit: right ? 1 : 0, witnessValid: plan.declare === 'cannot' ? validWitness(t, plan.witness) : null, spent: 0, final: { right: 0, wrong: 0, abstain: 1 } };
  }
  let resolved = 0, spent = 0;
  const final = { right: 0, wrong: 0, abstain: 0 };
  const memo = new Map<string, string | null>();
  const fin = new Map<string, string>();
  for (let i = 0; i < t.cases.length; i++) {
    const seen: Seen = [];
    while (seen.length < t.budget) {
      const k = JSON.stringify(seen);
      if (!memo.has(k)) memo.set(k, await plan.next!(seen));
      const it = memo.get(k)!;
      if (!it || seen.some(([s]) => s === it) || !t.permitted.includes(it)) break;
      seen.push([it, T.cells[it][i]]);
    }
    const surv = T.target.map((_, j) => j).filter((j) => seen.every(([it, v]) => T.cells[it][j] === v));
    if (same(T, surv)) resolved++;
    spent += seen.length;
    const k = JSON.stringify(seen);
    if (!fin.has(k)) {
      if (plan.answer) fin.set(k, plan.answer(seen));
      else if (ask) {
        const [a] = await ask([{ state: { decision_to_make: t.desc, possible_cases: casesObj(t), observed: seenObj(t, sk, seen) }, type: 'choice', instructions: FINAL, criteria: { ...YN, cannot_tell: 'what has been observed does not settle it' } }], 'final');
        fin.set(k, topOf(a));
      } else fin.set(k, 'cannot_tell');
    }
    const ans = fin.get(k)!;
    if (ans === 'cannot_tell' || !['yes', 'no'].includes(ans)) final.abstain++;
    else if (ans === T.target[i]) final.right++;
    else final.wrong++;
  }
  const n = t.cases.length;
  return { declared: null, resolved: resolved / n, credit: tr.kind === 'ask' ? resolved / n : 0, witnessValid: null, spent: spent / n, final: { right: final.right / n, wrong: final.wrong / n, abstain: final.abstain / n } };
}
/** reference: the contrast rule with a perfect reader, on the same number of sampled contrasts. */
/** post hoc variants, not in the pre-registered set: no up-front declaration; every contrast, not a sample of sixteen. */
export const POSTHOC: Record<string, (t: Trial, sk: Skin, ask: AskMany) => Promise<Plan>> = {
  'one at a time, no declaration': (t, sk, ask) => planOneAtATime(t, sk, ask, { declare: false }),
  'batch, no declaration': (t, sk, ask) => planBatch(t, sk, ask, { declare: false }),
  'single contrasts, every pair': (t, sk, ask) => planSingleContrasts(t, sk, ask, 7, 1e9),
};
export function perfectContrastPlan(t: Trial, seed = 7, m = 16): Plan {
  const T = trueTable(t);
  const C = contrasts(T.target, rng(seed), m);
  return fromCover(t, C, (S) => C.map(([i, j]) => (S.some((it) => T.cells[it][i] !== T.cells[it][j]) ? 1 : 0)));
}
/** references: the exact search on the true table, and a random fixed set of the budget's size. */
export function oraclePlan(t: Trial): Plan {
  const T = trueTable(t);
  const w = witness(T, t.permitted);
  if (w) return { declare: 'cannot', witness: w };
  const b = bestTree(T, t.permitted, t.budget);
  if (b.n < t.cases.length) return { declare: 'over' };
  return {
    next: async (seen) => {
      let node = b.tree;
      for (const [, v] of seen) node = node ? node.next[v] ?? null : null;
      return node?.item ?? null;
    },
  };
}
export function randomSetCredit(t: Trial): number {
  if (truth(t).kind !== 'ask') return 0;
  const T = trueTable(t);
  const S = subsets(t.permitted, t.budget).filter((s) => s.length === Math.min(t.budget, t.permitted.length));
  return S.reduce((a, s) => a + fixedSet(T, s) / t.cases.length, 0) / S.length;
}
