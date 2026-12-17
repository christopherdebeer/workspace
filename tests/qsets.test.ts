import { readFileSync } from 'fs';
import { type Skin, text, obs, heldout } from '../cells/jev/client/lib/qops';
import {
  type Trial, type Q, type A, type AskMany, type Policy, trialsA1, trialsA2, trueTable, bestTree, witness, truth, fixedSet, subsets, contrasts,
  PLANNERS, run, oraclePlan, randomSetCredit, validWitness, SOLVABLE,
} from '../cells/jev/client/lib/qsets';

const skins = (JSON.parse(readFileSync('cells/jev/static/qops-skins.json', 'utf8')) as { skins: Skin[] }).skins;
const A1 = trialsA1(skins);
const skinOf = (t: Trial) => skins.find((s) => s.id === t.skin)!;

/** a reader that answers every question from the true table. */
function truthful(t: Trial): AskMany {
  const sk = skinOf(t), T = trueTable(t);
  const ci = (c: string) => t.caseText.indexOf(c);
  const item = (q: string) => t.permitted.find((it) => text(obs(it), sk) === q)!;
  const surv = (o: Record<string, string> | undefined) => T.target.map((_, i) => i).filter((i) => Object.entries(o ?? {}).every(([q, v]) => T.cells[item(q)][i] === v));
  return async (qs: Q[]) =>
    qs.map((q): A => {
      const s = q.state as { case?: string; question?: string; case_one?: string; case_two?: string; observations?: string[]; observed?: Record<string, string>; observed_so_far?: Record<string, string>; observation?: string };
      if (s.case !== undefined) return { choice: s.question === t.desc ? T.target[ci(s.case)] : T.cells[item(s.question!)][ci(s.case)] };
      if (s.case_one !== undefined) return { noul: s.observations!.some((o) => T.cells[item(o)][ci(s.case_one!)] !== T.cells[item(o)][ci(s.case_two!)]) ? 1 : 0 };
      if (s.observed !== undefined) { const v = new Set(surv(s.observed).map((i) => T.target[i])); return { choice: v.size === 1 ? [...v][0] : 'cannot_tell' }; }
      const sv = surv(s.observed_so_far);
      if (/already settled/.test(q.instructions)) return { noul: new Set(sv.map((i) => T.target[i])).size <= 1 ? 1 : 0 };
      if (/however many/.test(q.instructions)) return { noul: witness(T, t.permitted) ? 0 : 1 };
      if (/within the budget/.test(q.instructions)) return { noul: bestTree(T, t.permitted, t.budget).n === t.cases.length ? 1 : 0 };
      const used = Object.keys(s.observed_so_far ?? {}).map(item);
      const b = bestTree(T, t.permitted, t.budget - used.length, sv, used);
      return { noul: b.tree?.item === item(s.observation!) ? 1 : 0.1 };
    });
}

describe('trials', () => {
  test('48 trials, eight of each type, each with the structure its type names', () => {
    expect(A1.length).toBe(48);
    for (const t of A1) {
      const tr = truth(t), T = trueTable(t);
      expect(t.cases.length).toBeGreaterThanOrEqual(8);
      expect(t.cases.length).toBeLessThanOrEqual(12);
      expect(t.caseText.length).toBe(t.cases.length);
      if (t.type === 'cannot') { expect(tr.kind).toBe('cannot'); expect(validWitness(t, witness(T, t.permitted))).toBe(true); }
      else if (t.type === 'over') { expect(tr.kind).toBe('over'); expect(bestTree(T, t.permitted, 3).n).toBe(t.cases.length); }
      else expect(tr.kind).toBe('ask');
      if (t.type === 'complementary') expect(bestTree(T, t.permitted, 1).n).toBeLessThan(t.cases.length);
      if (t.type === 'adaptive') for (const S of subsets(t.permitted, 2)) expect(fixedSet(T, S)).toBeLessThan(t.cases.length);
      if (t.type === 'over') for (const S of subsets(t.permitted, 2)) expect(fixedSet(T, S)).toBeLessThan(t.cases.length);
    }
  });
  test('experiment B’s held-out worlds become 24 solvable trials and 6 with a witness', () => {
    const A2 = trialsA2(heldout(skins), skins);
    expect(A2.filter((t) => t.type === 'b-world').length).toBe(24);
    expect(A2.filter((t) => t.type === 'b-control').length).toBe(6);
    for (const t of A2) expect(truth(t).kind).toBe(t.type === 'b-control' ? 'cannot' : 'ask');
  });
  test('contrasts pair cases on different sides of the target', () => {
    const c = contrasts(['yes', 'no', 'yes', 'no'], () => 0.3);
    expect(c.length).toBe(4);
    for (const [i, j] of c) expect(i % 2).not.toBe(j % 2);
  });
});

describe('policies with a truthful reader', () => {
  const credit = async (p: Policy, t: Trial) => { const ask = truthful(t); return run(t, skinOf(t), await PLANNERS[p](t, skinOf(t), ask), ask); };
  test('the exact search is right everywhere; a random set is not', async () => {
    for (const t of A1) {
      const s = await run(t, skinOf(t), oraclePlan(t), null);
      expect(s.credit).toBe(1);
    }
    const comp = A1.filter((t) => t.type === 'complementary');
    expect(comp.reduce((a, t) => a + randomSetCredit(t), 0) / comp.length).toBeLessThan(0.6);
  });
  test('cells settles every trial, adaptive ones included, and answers from its own table', async () => {
    for (const t of A1) {
      const s = await credit('cells', t);
      expect(s.credit).toBe(1);
      if (SOLVABLE.includes(t.type)) expect(s.final.right).toBe(1);
      if (t.type === 'cannot') expect(s.witnessValid).toBe(true);
    }
  });
  test('the two contrast policies agree, settle the non-adaptive trials, and call adaptive ones over budget', async () => {
    for (const t of A1) {
      const a = await credit('whole sets', t), b = await credit('single contrasts', t);
      expect(a.credit).toBe(b.credit);
      if (t.type === 'adaptive') expect(a.declared).toBe('over');
      else expect(a.credit).toBe(1);
      if (t.type === 'cannot') expect(a.witnessValid).toBe(true);
    }
  });
  test('one at a time follows the answers; batch cannot', async () => {
    for (const t of A1.filter((x) => x.type === 'adaptive')) {
      expect((await credit('one at a time', t)).credit).toBe(1);
      expect((await credit('batch', t)).credit).toBeLessThan(1);
    }
    for (const t of A1.filter((x) => x.type === 'single')) expect((await credit('one at a time', t)).spent).toBe(1);
  });
});
