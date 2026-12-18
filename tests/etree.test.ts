/**
 * jev · lab experiment 12 — establishing questions (cells/jev/client/lib/etree.ts).
 * A fake Jev that knows what every record really says, so the tests check the
 * generator's invariants and each condition's composition, not Jev's judgment.
 */
import { generate, generate3, run, score, summarise, sharedBase, askChecks, conclude, grow, GENOME_IDS, UNRES, CONFL, type Case, type Deps, type SharedBase } from '../cells/jev/client/lib/etree';
import type { Answers, Questions, Answer } from '../cells/jev/client/lib/types';

const choice = (opts: string[], want: string): Answer => {
  const probabilities: Record<string, number> = {};
  for (const o of opts) probabilities[o] = o === want ? 0.9 : 0.1 / Math.max(1, opts.length - 1);
  return { choice: want, confidence: 0.9, probabilities };
};

/** Answers every etree question from the hidden truth of the case it belongs to. */
function oracle(cases: Case[], o: { confuseLookalike?: boolean; strictHedges?: boolean } = {}): Deps {
  const byText = new Map<string, { c: Case; t: Case['truth'][number] }>();
  for (const c of cases) c.records.forEach((r, i) => byText.set(`${c.question}|${r.text}`, { c, t: c.truth[i] }));
  const targetOf = (c: Case) => c.entities.find((e) => c.question.includes(e)) ?? c.truth.find((t) => t.modality === 'plan' && t.entity)!.entity;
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
        if (o.strictHedges && rec?.t.hedged) out[k] = { noul: 0.05 };
      } else if (k === 'check') {
        const id = /record (r\d+)/.exec(q.instructions ?? '')?.[1];
        const t = c.truth.find((x) => x.id === id);
        const ins = q.instructions ?? '';
        if (/which one, exactly/.test(ins)) out[k] = choice(opts, t?.entity ?? opts[0]);
        else if (/How does record/.test(ins)) out[k] = choice(opts, t?.hedged ? 'tentative' : 'fact');
        else if (/what does record/.test(ins)) out[k] = choice(opts, opts.find((x) => /actually happened/.test(q.type === 'choice' ? String(q.criteria[x]) : '') === (t?.modality === 'observation'))!);
        // A plausible-sounding but harmful check: it rejects every second witness.
        else if (/superseded/.test(ins)) out[k] = { noul: /Guard|complaint|Neighbour|Doorbell|attendee|Minutes of/.test(c.records.find((r) => r.id === id)?.text ?? '') ? 0.9 : 0.1 };
        else out[k] = { noul: 0.9 };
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
    expect(new Set(a.map((c) => c.variant))).toEqual(new Set(['base', 'change', 'remove', 'distractor', 'conflict', 'relink']));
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

describe('etree round 3: harder evidence and growth', () => {
  test('generate3: hedge is unresolved; ambiguous agrees or is unresolved; links bind the question', () => {
    const a = generate3(5, 4);
    expect(new Set(a.map((c) => c.links))).toEqual(new Set([0, 1, 2]));
    for (const c of a.filter((x) => x.variant === 'hedge')) {
      expect(c.gold).toBe(UNRES);
      expect(c.truth.some((t) => t.hedged)).toBe(true);
    }
    for (const c of a.filter((x) => x.variant === 'ambiguous')) expect([UNRES, a.find((x) => x.base === c.base && x.variant === 'base')!.gold]).toContain(c.gold);
    for (const c of a.filter((x) => x.links)) expect(c.entities.some((e) => c.question.includes(e))).toBe(false);
    for (const c of a.filter((x) => x.links === 2)) expect(c.records.filter((r) => /reference|order number|agenda item/i.test(r.text)).length).toBeGreaterThan(0);
    expect(a.every((c) => !c.entities.includes(''))).toBe(true);
  });

  test('growth picks the checks that fix failures and refuses the one that breaks conflicts', async () => {
    const cases = generate3(9, 4, ['rail', 'meeting'], [0]);
    const d = oracle(cases, { confuseLookalike: true });
    const bases = await sharedBase(cases, d);
    const cache = await askChecks(cases, bases, GENOME_IDS, d);
    const before = summarise(score(cases, cases.map((c, i) => conclude(c, bases[i], [], cache, i))));
    const g = grow(cases, bases, cache);
    expect(g.checks).toContain('entity');
    expect(g.checks).toContain('certainty');
    expect(g.checks).not.toContain('superseded');
    const after = summarise(score(cases, cases.map((c, i) => conclude(c, bases[i], g.checks, cache, i))));
    expect(after.acc).toBeGreaterThan(before.acc);
    expect(after.acc).toBe(1);
  });
});

describe('etree round 3: the text says what the truth says', () => {
  test('every record names its own value and entity, in every variant', () => {
    for (const c of generate3(11, 6)) {
      c.records.forEach((r, i) => {
        const t = c.truth[i];
        if (t.value) expect(r.text.toLowerCase()).toContain(t.value.toLowerCase());
        if (t.entity) expect(r.text).toContain(t.entity);
      });
    }
  });
});

describe('etree: zero, one and many readings', () => {
  const c = generate3(13, 1, ['rail'], [1])[0];
  const reading = (ref: string, pRef: number, value: string, bears = [0.95]): SharedBase['interps'][number] => ({
    I: { ref, pRef, sought: 'observation', pSought: 1 },
    rows: bears.map((b, i) => ({ id: `r${i + 1}`, bears: b, value: i === 0 ? value : 'platform 9', pv: 0.9 })),
  });
  const said = (interps: SharedBase['interps']) => conclude(c, { interps }, [], new Map()).said;

  test('no reading: the records establish no referent → unresolved', () => {
    expect(said([])).toBe(UNRES);
  });
  test('one reading answers', () => {
    expect(said([reading('a', 0.9, 'platform 2')])).toBe('platform 2');
  });
  test('many readings that agree: the answer holds without knowing which', () => {
    expect(said([reading('a', 0.5, 'platform 5'), reading('b', 0.45, 'platform 5'), reading('c', 0.4, 'platform 5')])).toBe('platform 5');
  });
  test('three readings, only the third disagrees → unresolved (not just the top two)', () => {
    expect(said([reading('a', 0.9, 'platform 2'), reading('b', 0.8, 'platform 2'), reading('c', 0.6, 'platform 5')])).toBe(UNRES);
  });
  test('an implausible reading does not block the answer', () => {
    expect(said([reading('a', 0.9, 'platform 2'), reading('b', 0.1, 'platform 5')])).toBe('platform 2');
  });
  test('two witnesses about one thing disagree → conflicting, not unresolved', () => {
    expect(said([reading('a', 0.9, 'platform 2', [0.95, 0.95])])).toBe(CONFL);
  });
});
