import {
  HYPS, REPLAYS, KINDS, flips, uniform, normalise, posterior, gain, chooseReplay, diagnose, top, rank, fitCal, applyCal,
  makeCase, stream, heldout, trap, rng, candidate, procedure, episodeText, fileCase, recall, reading, parts,
  type Bank, type Seeds, type Episode, type Hyp,
} from '../cells/jev/client/lib/inquiry';

const inst = (k: string, i: number, d = false) => ({
  label: `the ${k} thing ${i}`, run1: `${k}${i} was one way`, run2: `${k}${i} was the other way`,
  live: [`${k}${i} live a`, `${k}${i} live b`], inert: [`${k}${i} inert a`, `${k}${i} inert b`],
  ...(d ? { defeat: [`${k}${i} defeat a`, `${k}${i} defeat b`] } : {}),
});
const bank = (id: string): Bank => ({
  id, setting: `A ${id} process`, good: 'it went well', bad: 'it went badly',
  order: [0, 1, 2, 3].map((i) => inst('order', i, true)), start: [0, 1, 2, 3].map((i) => inst('start', i)), item: [0, 1, 2, 3].map((i) => inst('item', i)),
  joint: { order_start: [0, 1, 2, 3].map((i) => [`os${i} a`, `os${i} b`]), order_item: [0, 1, 2, 3].map((i) => [`oi${i} a`, `oi${i} b`]), start_item: [0, 1, 2, 3].map((i) => [`si${i} a`, `si${i} b`]) },
  unrecorded: ['u a', 'u b', 'u c'],
});
const banks = ['a', 'b', 'c', 'd'].map(bank);
const seeds = Object.fromEntries(KINDS.map((k) => [k, { question: `q ${k}`, prompted: 'p', how: 'h', changed: 'c', waste: 'w' }])) as Seeds;

describe('the world', () => {
  test('a replay flips exactly when every causal difference is put back', () => {
    expect(flips('order', ['order'])).toBe(true);
    expect(flips('order', ['start', 'item'])).toBe(false);
    expect(flips('order+start', ['order'])).toBe(false);
    expect(flips('order+start', ['order', 'start'])).toBe(true);
    expect(flips('order+start', ['order', 'start', 'item'])).toBe(true);
    for (const S of REPLAYS) expect(flips('none', S)).toBe(false);
  });
  test('the seven replays tell the seven explanations apart', () => {
    const sigs = HYPS.map((h) => REPLAYS.map((S) => (flips(h, S) ? 1 : 0)).join(''));
    expect(new Set(sigs).size).toBe(7);
  });
});

describe('the search', () => {
  test('posterior rules out what the replays contradict', () => {
    const p = posterior(uniform(), [{ S: ['order', 'start'], flip: true }]);
    expect(p.item).toBe(0);
    expect(p.none).toBe(0);
    expect(p.order).toBeCloseTo(1 / 3);
    expect(p['order+start']).toBeCloseTo(1 / 3);
  });
  test('gain is zero for a replay whose result is already known', () => {
    const p = posterior(uniform(), [{ S: ['order'], flip: true }]);
    expect(top(p)).toBe('order');
    for (const S of REPLAYS) expect(gain(p, S)).toBeCloseTo(0);
    expect(chooseReplay(p)).toBeNull();
  });
  test('a confident, correct reading needs no replay; a confident wrong one is wrong', () => {
    for (const h of HYPS) {
      const d = diagnose(normalise({ [h]: 0.98 }), h);
      expect(d.result).toBe('right');
      expect(d.replays.length).toBe(0);
    }
    expect(diagnose(normalise({ order: 0.98 }), 'start').result).toBe('wrong');
  });
  test('with no reading, two replays settle only some cases, and never wrongly', () => {
    const rs = HYPS.map((h) => diagnose(uniform(), h));
    expect(rs.every((r) => r.result !== 'wrong')).toBe(true);
    expect(rs.some((r) => r.result === 'right')).toBe(true);
    expect(rs.some((r) => r.result === 'unresolved')).toBe(true);
    expect(rs.every((r) => r.replays.length <= 2)).toBe(true);
  });
  test('seven replays always settle it, whatever the reading, when it does not stop early', () => {
    for (const h of HYPS) for (const g of HYPS) expect(diagnose(normalise({ [g]: 0.6 }), h, { budget: 7, stopAt: 1.01 }).result).toBe('right');
  });
  test('a reading that leans the right way saves replays', () => {
    const lean = diagnose(normalise({ start: 0.7, order: 0.2 }), 'start');
    expect(lean.result).toBe('right');
    expect(rank(normalise({ start: 0.7, order: 0.2 }), 'start')).toBe(1);
  });
});

describe('calibration', () => {
  test('an over-eager reader is pulled down, a faithful one left alone', () => {
    const eager = fitCal(new Array(40).fill(0).map((_, i) => ({ p: 0.9, y: i % 4 === 0 ? 1 : 0 })));
    expect(applyCal(eager, 0.9)).toBeLessThan(0.5);
    const fair = fitCal(new Array(40).fill(0).map((_, i) => ({ p: i % 2 ? 0.8 : 0.2, y: i % 2 ? (i % 10 === 1 ? 0 : 1) : i % 10 === 0 ? 1 : 0 })));
    expect(applyCal(fair, 0.8)).toBeGreaterThan(0.6);
    expect(applyCal(fair, 0.2)).toBeLessThan(0.4);
    expect(applyCal(undefined, 0.3)).toBe(0.3);
  });
});

describe('cases', () => {
  const S = stream(banks), Hd = heldout(banks), T = trap(banks);
  test('the stream, held-out and trap sets have the registered make-up', () => {
    expect(S.length).toBe(72);
    expect(S.filter((c) => c.cause === 'start+item').length).toBe(0);
    expect(S.filter((c) => c.day <= 2 && parts(c.cause).length === 2).length).toBe(0);
    expect(S.filter((c) => c.cause === 'order+start').length).toBe(12);
    expect(new Set(S.map((c) => c.skin))).toEqual(new Set(['a', 'b', 'c']));
    const n = (t: string) => Hd.filter((c) => c.type === t).length;
    expect([Hd.length, n('single'), n('earned pair'), n('withheld pair'), n('none')]).toEqual([48, 24, 8, 8, 8]);
    expect(Hd.every((c) => c.skin === 'd')).toBe(true);
    expect(T.length).toBe(16);
  });
  test('cues follow the cause: a cause is never called inert, a trap order is defeated', () => {
    for (const c of [...S, ...Hd]) {
      for (const d of c.diffs) {
        if (parts(c.cause).includes(d.kind)) expect(['live', 'bare']).toContain(d.cue);
        else expect(['inert', 'bare', 'misleading']).toContain(d.cue);
      }
      expect(c.diffs.map((d) => d.kind).sort()).toEqual(['item', 'order', 'start']);
    }
    for (const c of T) {
      const o = c.diffs.find((d) => d.kind === 'order')!;
      expect(o.cue).toBe('defeated');
      expect(c.notes.some((x) => x.about === 'order' && /defeat/.test(x.text))).toBe(true);
      expect(c.cause === 'start' || c.cause === 'item').toBe(true);
    }
  });
  test('the case text never states the cause', () => {
    for (const c of [...S, ...Hd, ...T]) expect(/cause|responsible|explanation/i.test(c.text)).toBe(false);
  });
  test('a pair with a joint note uses matching instances', () => {
    const c = makeCase(banks[0], rng(5), 'order+start', { id: 'x', day: 1, set: 'stream' });
    const o = c.diffs.find((d) => d.kind === 'order')!, s = c.diffs.find((d) => d.kind === 'start')!;
    expect(o.label.slice(-1)).toBe(s.label.slice(-1));
  });
});

describe('records', () => {
  const c = makeCase(banks[0], rng(9), 'order', { id: 'x', day: 1, set: 'stream' });
  test('candidates and procedures name the case’s own differences', () => {
    expect(candidate(c, 'order')).toMatch(/the order thing/i);
    expect(candidate(c, 'order+item')).toMatch(/only in combination/);
    expect(procedure(c, 'none')).toMatch(/every recorded difference/);
    expect(procedure(c, 'start')).toMatch(/put back as in run 1/);
  });
  test('filing and recall keep the two most recent each way, and pairs borrow from pairs', () => {
    const lib: Episode[] = [];
    for (const x of stream(banks).filter((y) => y.day <= 4)) fileCase(lib, x);
    const r = recall(lib, 'order')!;
    expect(r.was.length).toBe(2);
    expect(r.wasNot.length).toBe(2);
    const w = recall(lib, 'start+item')!; // never the cause on the stream
    expect(w.was.length).toBeGreaterThan(0);
    expect(recall([], 'order')).toBeNull();
    expect(episodeText(c, 'order')).toMatch(/order thing/);
  });
  test('only the inquiry record differs between learners, and only for what the teacher named', () => {
    type Rec = { case: string; inquiry: { test: string; teachers_question?: string; teachers_worked_example?: { waste: string }; composed_from_teachers_examples?: unknown[] } };
    const u = reading(c, 'order', 'unaided', seeds, null) as unknown as Rec, k = reading(c, 'order', 'catalogue', seeds, null) as unknown as Rec, w = reading(c, 'order', 'worked', seeds, null) as unknown as Rec;
    expect(u.case).toBe(k.case);
    expect(Object.keys(u.inquiry)).toEqual(['test']);
    expect(k.inquiry.teachers_question).toBe('q order');
    expect(w.inquiry.teachers_worked_example!.waste).toBe('w');
    for (const h of ['none', 'order+start'] as Hyp[]) expect(reading(c, h, 'catalogue', seeds, null)).toEqual(reading(c, h, 'unaided', seeds, null));
    expect((reading(c, 'order+start', 'worked', seeds, null) as unknown as Rec).inquiry.composed_from_teachers_examples!.length).toBe(2);
    expect((reading(c, 'none', 'worked', seeds, null) as unknown as Rec).inquiry).toEqual({ test: procedure(c, 'none') });
  });
});
