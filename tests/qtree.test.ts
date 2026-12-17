/**
 * jev · lab experiment 05 — the question-tree model's pure core
 * (cells/jev/client/lib/qtree.ts), driven by a fake Jev that knows each
 * query's facets. Tests the growth mechanics, not Jev's judgment.
 */
import {
  seedTree,
  infer,
  learn,
  split,
  train,
  evaluate,
  applyOps,
  infoGain,
  norm,
  matches,
  size,
  teacherBrief,
  type Deps,
  type Seen,
  type Tree,
  type PickLeaf,
} from '../cells/jev/client/lib/qtree';
import type { Answers, Questions, Answer } from '../cells/jev/client/lib/types';

interface Truth {
  out: 'answer' | 'label';
  target: string;
  /** genome question id → option the fake Jev answers. */
  facets: Record<string, string>;
}

/** A fake Jev: routes by facets, picks the target when offered, verifies it. */
function fakeJev(truth: Map<string, Truth>): Deps & { calls: number } {
  const answerOne = (q: string, questions: Questions): Answers => {
    const tr = truth.get(q);
    const out: Answers = {};
    for (const [name, qq] of Object.entries(questions)) {
      if (qq.type === 'noul') {
        const said = /^Is "(.*)" EXACTLY/.exec(qq.instructions ?? '')?.[1] ?? '';
        out[name] = { noul: tr && norm(said) === norm(tr.target) ? 0.95 : 0.1 };
        continue;
      }
      if (qq.type !== 'choice') continue;
      const opts = Object.keys(qq.criteria);
      const want =
        name === 'pick'
          ? opts.find((o) => tr && norm(o) === norm(tr.target)) ?? '(none)'
          : name === 'route'
            ? opts.find((o) => tr && (Object.values(tr.facets).includes(o) || (o === 'fact question' && tr.out === 'answer') || (o === 'assistant request' && tr.out === 'label'))) ?? '(none)'
            : tr?.facets[name] ?? opts[0];
      const probabilities: Record<string, number> = {};
      for (const o of opts) probabilities[o] = o === want ? 0.9 : 0.1 / Math.max(1, opts.length - 1);
      const a: Answer = { choice: want, confidence: 0.9, probabilities };
      out[name] = a;
    }
    return out;
  };
  const queryOf = (state: unknown): string => {
    const s = state as { query?: string; question?: string };
    return s.query ?? s.question ?? '';
  };
  const deps = {
    calls: 0,
    async decide(state: unknown, questions: Questions): Promise<Answers> {
      deps.calls++;
      return answerOne(queryOf(state), questions);
    },
    async decideMany(items: Array<{ state: unknown; questions: Questions }>): Promise<Array<Answers | null>> {
      deps.calls++;
      return items.map((it) => answerOne(queryOf(it.state), it.questions));
    },
  };
  return deps;
}

const AREAS = ['money', 'travel', 'car', 'home'];
function intentStream(nIntents: number, perIntent: number): { stream: Seen[]; truth: Map<string, Truth> } {
  const truth = new Map<string, Truth>();
  const stream: Seen[] = [];
  for (let i = 0; i < nIntents; i++) {
    for (let k = 0; k < perIntent; k++) {
      const q = `request ${k} for intent ${i}`;
      const area = AREAS[i % AREAS.length];
      truth.set(q, { out: 'label', target: `intent_${i}`, facets: { life_area: area, speech: 'command', object: 'other' } });
      stream.push({ q, y: [`intent_${i}`], out: 'label' });
    }
  }
  // interleave so every intent appears early
  stream.sort((a, b) => Number(/request (\d+)/.exec(a.q)?.[1]) - Number(/request (\d+)/.exec(b.q)?.[1]));
  return { stream, truth };
}

describe('qtree: answer normalisation', () => {
  test('TriviaQA-style norm drops case, punctuation and articles', () => {
    expect(norm('The  Beatles!')).toBe('beatles');
    expect(matches('Richard II', ['richard ii', 'king richard ii'])).toBe(true);
    expect(matches('', ['x'])).toBe(false);
  });
});

describe('qtree: information gain', () => {
  test('a decisive question that separates targets earns its bits; a coin flip earns none', () => {
    const ys = ['a', 'a', 'b', 'b'];
    const crisp = infoGain([{ x: 1 }, { x: 1 }, { y: 1 }, { y: 1 }], ys);
    const flip = infoGain(ys.map(() => ({ x: 0.5, y: 0.5 })), ys);
    expect(crisp.gain).toBeCloseTo(1, 5);
    expect(flip.gain).toBeCloseTo(0, 5);
    expect(crisp.decisive).toBe(1);
  });
});

describe('qtree: bootstrap and code growth', () => {
  test('the seed is one solve leaf; a first label creates a typed branch and memoises it', async () => {
    const t = seedTree();
    expect(size(t)).toEqual({ nodes: 1, leaves: 1, candidates: 0 });
    const truth = new Map<string, Truth>([['block my card', { out: 'label', target: 'freeze_account', facets: {} }]]);
    const d = fakeJev(truth);
    const ex: Seen = { q: 'block my card', y: ['freeze_account'], out: 'label' };
    const inf = await infer(t, ex.q, d);
    expect(inf.escaped).toBe(true);
    expect(inf.out).toBe('abstain');
    const l = await learn(t, ex, inf, d);
    expect(l.correct).toBe(false);
    expect(l.did).toEqual(['kind', 'memo']);
    const branch = t.nodes[t.nodes[t.root].children[0]];
    expect(branch.out).toBe('label');
    expect((branch.leaf as PickLeaf).candidates).toHaveProperty('freeze_account');
    // Asked again, the tree now answers it.
    const again = await infer(t, ex.q, d);
    expect(again.said).toBe('freeze_account');
    expect(again.escaped).toBe(false);
  });

  test('abstaining is correct only for out-of-scope targets', async () => {
    const t = seedTree();
    const d = fakeJev(new Map());
    const inf = await infer(t, 'what is the meaning of mosquitoes', d);
    const l = await learn(t, { q: 'what is the meaning of mosquitoes', y: ['oos'], out: 'label' }, inf, d);
    expect(l.correct).toBe(true);
  });

  test('a leaf past maxCand splits by the genome question with the most gain, and keeps recall', async () => {
    const { stream, truth } = intentStream(20, 2);
    const t = seedTree('t', { maxCand: 12 });
    const d = fakeJev(truth);
    const logs = await train(t, stream, d, { batch: 4, window: 10 });
    expect(logs).toHaveLength(40);
    const branch = t.nodes[t.nodes[t.root].children[0]];
    expect(branch.genome).toBe('life_area');
    expect(branch.children.length).toBe(AREAS.length);
    expect(t.edits.some((e) => e.by === 'code:split')).toBe(true);
    // second pass over the same queries: the grown tree knows every one
    const run = await evaluate(t, stream, d);
    expect(run.acc).toBe(1);
    expect(t.curve.length).toBeGreaterThan(0);
  });

  test('a split with no informative genome question is refused and left as residue', async () => {
    const { stream, truth } = intentStream(14, 1);
    for (const v of truth.values()) v.facets = { life_area: 'money', speech: 'command', object: 'other' };
    const t = seedTree('t', { maxCand: 100 });
    const d = fakeJev(truth);
    await train(t, stream, d, { batch: 7, window: 7 });
    const id = t.nodes[t.root].children[0];
    const r = await split(t, id, d);
    expect(r.ok).toBe(false);
    expect(t.residue.some((x) => x.kind === 'split-failed')).toBe(true);
  });
});

describe('qtree: the teacher', () => {
  async function grown(): Promise<{ t: Tree; d: Deps }> {
    const { stream, truth } = intentStream(4, 1);
    truth.set('capital of france', { out: 'answer', target: 'paris', facets: { ans_type: 'place' } });
    const t = seedTree();
    const d = fakeJev(truth);
    await train(t, stream, d, { batch: 2, window: 4 });
    return { t, d };
  }

  test('ops add a vocabulary leaf the code could not invent, and the tree uses it', async () => {
    const { t, d } = await grown();
    const before = await infer(t, 'capital of france', d);
    expect(before.escaped).toBe(true);
    const id = `n${t.seq}`; // the id add_child will mint
    const res = await applyOps(
      t,
      [
        { op: 'add_child', parent: t.root, key: 'fact question', describe: 'a factual question', leaf: { kind: 'pick', out: 'answer', candidates: {} } },
        { op: 'add_candidates', node: id, candidates: ['paris', 'rome', 'berlin'] },
      ],
      d,
    );
    expect(res.every((r) => r.ok)).toBe(true);
    const after = await infer(t, 'capital of france', d);
    expect(after.said).toBe('paris');
    expect(after.out).toBe('answer');
  });

  test('bad ops fail alone and leave the tree usable', async () => {
    const { t, d } = await grown();
    const rev = t.rev;
    const res = await applyOps(t, [{ op: 'set_describe', node: 'nope', describe: 'x' }, { op: 'set_params', params: { gate: 0.4 } }], d);
    expect(res[0].ok).toBe(false);
    expect(res[1].ok).toBe(true);
    expect(t.params.gate).toBe(0.4);
    expect(t.rev).toBe(rev + 1);
  });

  test('a failing op is rolled back whole, and the round is kept exactly', async () => {
    const { t, d } = await grown();
    const leaf = Object.values(t.nodes).find((n) => n.leaf?.kind === 'pick')!;
    const before = Object.keys((leaf.leaf as PickLeaf).candidates).length;
    const many = Array.from({ length: 300 }, (_, i) => `c${i}`);
    const res = await applyOps(t, [{ op: 'add_candidates', node: leaf.id, candidates: many }], d);
    expect(res[0].ok).toBe(false);
    expect(Object.keys((t.nodes[leaf.id].leaf as PickLeaf).candidates).length).toBe(before);
    expect(t.rounds?.at(-1)?.ops).toEqual([{ op: 'add_candidates', node: leaf.id, candidates: many }]);
    expect(t.rounds?.at(-1)?.results[0].ok).toBe(false);
  });

  test('a solve answer goes through the gate, and evaluation keeps per-item outcomes', async () => {
    const t = seedTree();
    const d = { ...fakeJev(new Map()), solve: async () => ({ text: 'maybe', p: 0.05 }) };
    const inf = await infer(t, 'who wrote it', d);
    expect(inf.out).toBe('abstain');
    expect(inf.why).toBe('solve-low');
    const run = await evaluate(t, [{ q: 'who wrote it', y: ['someone'], out: 'answer' }], d);
    expect(run.items).toEqual([[0, 'abstain', 0.05, 'answer']]);
  });

  test('the brief carries shape and residue but no memories', async () => {
    const { t } = await grown();
    const b = teacherBrief(t);
    expect(JSON.stringify(b)).not.toContain('"seen"');
    expect(b.size.nodes).toBeGreaterThan(1);
    expect(b.ops.length).toBeGreaterThan(5);
  });
});
