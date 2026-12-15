/**
 * jev · lab experiment 12 — establishing questions (cells/jev/client/lib/etree.ts).
 * A fake Jev that knows what every record really says, so the tests check the
 * generator's invariants and each condition's composition, not Jev's judgment.
 */
import { generate, run, score, summarise, UNRES, CONFL, VARIANTS, type Case, type Deps } from '../cells/jev/client/lib/etree';
import type { Answers, Questions, Answer } from '../cells/jev/client/lib/types';

const choice = (opts: string[], want: string): Answer => {
  const probabilities: Record<string, number> = {};
  for (const o of opts) probabilities[o] = o === want ? 0.9 : 0.1 / Math.max(1, opts.length - 1);
  return { choice: want, confidence: 0.9, probabilities };
};

/** Answers every etree question from the hidden truth of the case it belongs to. */
function oracle(cases: Case[], o: { confuseLookalike?: boolean } = {}): Deps {
  const byText = new Map<string, { c: Case; t: Case['truth'][number] }>();
  for (const c of cases) c.records.forEach((r, i) => byText.set(`${c.question}|${r.text}`, { c, t: c.truth[i] }));
  const targetOf = (c: Case) => c.truth.find((t) => t.value === '' && c.question.includes(c.records[c.truth.indexOf(t)].text.split(' ')[1]))?.entity ?? c.entities.find((e) => c.question.includes(e))!;
  const answer = (state: Record<string, unknown>, qs: Questions): Answers => {
    const question = state.question as string;
    const rec = typeof state.record === 'string' ? byText.get(`${question}|${state.record}`) : undefined;
    const c = rec?.c ?? cases.find((x) => x.question === question && JSON.stringify(Object.values((state.records as Record<string, string>) ?? {})) === JSON.stringify(x.records.map((r) => r.text)))!;
    const target = targetOf(c);
    const out: Answers = {};
    for (const [k, q] of Object.entries(qs)) {
      const opts = q.type === 'choice' ? Object.keys(q.criteria) : [];
      if (k === 'a') out[k] = choice(opts, c.gold);
      else if (k === 'ref') out[k] = choice(opts, target);
      else if (k === 'sought') out[k] = choice(opts, opts.find((x) => /actually happened/.test(q.type === 'choice' ? String(q.criteria[x]) : ''))!);
      else if (k === 'about') out[k] = { noul: rec && rec.t.entity === target ? 0.95 : 0.05 };
      else if (k === 'modality') out[k] = choice(opts, rec?.t.modality ?? 'plan');
      else if (k === 'value') out[k] = choice(opts, rec?.t.value || opts[0]);
      else if (k === 'bears') {
        const lookalike = o.confuseLookalike && rec?.t.modality === 'observation' && rec.t.entity !== target;
        out[k] = { noul: rec && ((rec.t.entity === target && rec.t.modality === 'observation') || lookalike) ? 0.95 : 0.05 };
      } else if (k === 'check') {
        const id = /record (r\d+)/.exec(q.instructions ?? '')?.[1];
        const t = c.truth.find((x) => x.id === id);
        out[k] = choice(opts, t?.entity ?? opts[0]);
      }
    }
    return out;
  };
  return { decideMany: async (items) => items.map((it) => answer(it.state as Record<string, unknown>, it.questions)) };
}

describe('etree: generator', () => {
  test('is deterministic and gives every base all its variants with the right gold', () => {
    const a = generate(1, 4);
    expect(generate(1, 4)).toEqual(a);
    expect(a).toHaveLength(3 * 4 * 5);
    for (const c of a.filter((x) => x.variant === 'remove')) expect(c.gold).toBe(UNRES);
    for (const c of a.filter((x) => x.variant === 'conflict')) expect(c.gold).toBe(CONFL);
    for (const c of a.filter((x) => x.variant === 'distractor')) {
      const b = a.find((x) => x.base === c.base && x.variant === 'base')!;
      expect(c.gold).toBe(b.gold);
      expect(c.records).toHaveLength(b.records.length + 1);
    }
    for (const c of a.filter((x) => x.variant === 'change')) expect(c.gold).not.toBe(a.find((x) => x.base === c.base && x.variant === 'base')!.gold);
  });

  test('indirect cases name a person, bind through a link record, and relink moves the answer', () => {
    const a = generate(2, 3, ['rail'], { indirect: true });
    expect(new Set(a.map((c) => c.variant))).toEqual(new Set(VARIANTS));
    for (const c of a) expect(c.entities.some((e) => c.question.includes(e))).toBe(false);
    const base = a.find((c) => c.variant === 'base')!;
    const re = a.find((c) => c.base === base.base && c.variant === 'relink')!;
    expect(re.gold).not.toBe(base.gold);
    expect(re.records.some((r) => r.text.startsWith('Booking:'))).toBe(true);
  });
});

describe('etree: conditions compose what they establish', () => {
  // Direct-reference cases: the oracle can read the target off the question.
  const cases = generate(3, 3);

  test('with perfect judgments, every condition gets every variant right', async () => {
    for (const cond of ['direct', 'independent', 'shared', 'shared+check'] as const) {
      const rows = score(cases, await run(cond, cases, oracle(cases)));
      expect(summarise(rows).acc).toBe(1);
    }
  });

  test('a lookalike counted as bearing turns answers into "conflicting"; the check question undoes it', async () => {
    const d = oracle(cases, { confuseLookalike: true });
    const shared = summarise(score(cases, await run('shared', cases, d)));
    const checked = summarise(score(cases, await run('shared+check', cases, d)));
    expect(shared.acc).toBeLessThan(1);
    expect(checked.acc).toBe(1);
    expect(checked.consistent).toBe(1);
  });

  test('summary counts overclaim on removed support', () => {
    const c = cases.filter((x) => x.variant === 'remove');
    const s = summarise(score(c, c.map(() => ({ said: 'platform 1', p: 0.9, calls: 1 }))));
    expect(s.overclaim).toBe(1);
    expect(s.acc).toBe(0);
  });
});
