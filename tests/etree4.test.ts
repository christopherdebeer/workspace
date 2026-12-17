/**
 * jev · lab experiment 12, round 4 (cells/jev/client/lib/etree4.ts): configurations are pure
 * functions of what Jev said, and the learner finds a form only when failures call for it.
 */
import { decideWith, learn, scoreWith, SEED, type Case4, type Gathered, type Config } from '../cells/jev/client/lib/etree4';
import { UNRES, CONFL } from '../cells/jev/client/lib/etree';

/** A case where the question ties to `linked` (with choice weights), each reading concluding `answers[i]`. */
function mk(id: string, base: string, linked: Array<[string, number]>, answers: string[], gold: string): { c: Case4; G: Gathered } {
  const c: Case4 = { id, base, domain: 't', variant: id, question: 'q', records: linked.map((_, i) => ({ id: `r${i + 1}`, text: 't' })), options: ['A', 'B'], mentions: linked.map(([m]) => m), gold };
  const rows: Gathered['rows'] = {};
  linked.forEach(([m], i) => {
    rows[`${m}|observation`] = linked.map((_, j) => ({ id: `r${j + 1}`, bears: j === i ? 0.95 : 0.05, answer: answers[i], pa: 0.9 }));
  });
  return {
    c,
    G: {
      refChoice: Object.fromEntries(linked),
      refSet: Object.fromEntries(linked.map(([m]) => [m, 0.9])),
      soughtChoice: { observation: 0.95, plan: 0.03, expectation: 0.02 },
      soughtSet: { observation: 0.9, plan: 0.1, expectation: 0.1 },
      rows,
      checks: {},
      items: 0,
    },
  };
}
const SET_AGREE: Config = { ref: 'set', sought: 'choice', combine: 'agree', checks: [] };

describe('etree4: configurations decide', () => {
  test('choice + commit takes the likeliest reading', () => {
    const { c, G } = mk('a', 'b', [['x', 0.8], ['y', 0.2]], ['A', 'B'], 'A');
    expect(decideWith(c, G, SEED).said).toBe('A');
  });
  test('set + agree: readings that agree answer; readings that differ are unresolved', () => {
    const agree = mk('a', 'b', [['x', 0.7], ['y', 0.3]], ['A', 'A'], 'A');
    const differ = mk('a', 'b', [['x', 0.7], ['y', 0.3]], ['A', 'B'], UNRES);
    expect(decideWith(agree.c, agree.G, SET_AGREE).said).toBe('A');
    expect(decideWith(differ.c, differ.G, SET_AGREE).said).toBe(UNRES);
    expect(decideWith(differ.c, differ.G, SEED).said).toBe('A');
  });
  test('an empty set means no referent', () => {
    const { c, G } = mk('a', 'b', [['x', 0.9]], ['A'], UNRES);
    G.refSet = { x: 0.1 };
    expect(decideWith(c, G, SET_AGREE).said).toBe(UNRES);
  });
  test('two bearing records disagreeing inside one reading are conflicting', () => {
    const { c, G } = mk('a', 'b', [['x', 0.9]], ['A'], CONFL);
    G.rows['x|observation'].push({ id: 'r9', bears: 0.9, answer: 'B', pa: 0.9 });
    expect(decideWith(c, G, SEED).said).toBe(CONFL);
  });
});

describe('etree4: the learner', () => {
  // Ambiguous cases where the choice is very sure of one reading (so "agree" over the choice cannot see the other).
  const data = (n: number, tag: string) => {
    const xs = Array.from({ length: n }, (_, k) => [
      mk(`${tag}${k}a`, `${tag}${k}`, [['x', 0.9], ['y', 0.1]], ['A', 'B'], UNRES),
      mk(`${tag}${k}b`, `${tag}${k}`, [['x', 0.9], ['y', 0.1]], ['A', 'A'], 'A'),
      mk(`${tag}${k}c`, `${tag}${k}`, [['x', 0.95]], ['B'], 'B'),
    ]).flat();
    return { cases: xs.map((x) => x.c), G: xs.map((x) => x.G) };
  };
  test('finds set + agree from failures, though neither edit alone flips one', () => {
    const train = data(4, 't');
    const dev = data(4, 'd');
    expect(scoreWith(dev.cases, dev.G, SEED).consistent).toBe(0);
    const L = learn(train, dev);
    expect(L.cfg.ref).toBe('set');
    expect(L.cfg.combine).toBe('agree');
    expect(scoreWith(dev.cases, dev.G, L.cfg).consistent).toBe(1);
  });
  test('without ambiguity in the failures, it learns nothing', () => {
    const plain = (tag: string) => {
      const xs = [0, 1, 2].map((k) => mk(`${tag}${k}`, `${tag}${k}`, [['x', 0.95]], ['B'], 'B'));
      return { cases: xs.map((x) => x.c), G: xs.map((x) => x.G) };
    };
    expect(learn(plain('t'), plain('d')).cfg).toEqual(SEED);
  });
});
