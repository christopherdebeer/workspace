import { readFileSync } from 'node:fs';
import {
  obs, eq, count, any, all, group, allWorlds, sig, partition, settlesS, equivalentS, informativeS, constant,
  legal, fit, correct, size, key, template, applyPromo, promote, held, givenPromos, text, form,
  instances, diagItems, stream, heldout, runRandom, runEnum, runGreedy, runJev, rng, evalE, SHAPES,
  type Skin, type Promo, type Ask1,
  runJevParallel, runRandomParallel, semKey, promote2, held2, retired, recordUse, promoText2, pairsToSplit, subst, type Promo2,
} from '../cells/jev/client/lib/qops';

const skins = (JSON.parse(readFileSync('cells/jev/static/qops-skins.json', 'utf8')) as { skins: Skin[] }).skins;
const W = allWorlds(['x', 'y']); // 00 01 10 11
const A = sig(obs('x'), W), D = sig(obs('y'), W), B = sig(count(obs('x'), obs('y')), W), C = sig(eq(obs('x'), obs('y')), W);

describe('the oracle on the four-world example', () => {
  test('seven yes/no distinctions; exactly three pairs identify every world', () => {
    const parts = new Set<string>();
    for (let m = 1; m < 15; m++) parts.add(partition(W.map((_, i) => String((m >> i) & 1))));
    expect(parts.size).toBe(7);
    const P = [...parts].map((p) => p.split(''));
    let pairs = 0;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (new Set(W.map((_, k) => P[i][k] + P[j][k])).size === 4) pairs++;
    expect(pairs).toBe(3);
  });
  test('count settles equal, not the reverse; the two symbols settle count only jointly', () => {
    expect(settlesS([B], C)).toBe(true);
    expect(settlesS([C], B)).toBe(false);
    expect(settlesS([A], B)).toBe(false);
    expect(settlesS([D], B)).toBe(false);
    expect(settlesS([A, D], B)).toBe(true);
  });
  test('for two non-constant yes/no questions, settling is symmetric', () => {
    const qs = [obs('x'), obs('y'), eq(obs('x'), obs('y')), any(obs('x'), obs('y')), all(obs('x'), obs('y'))].map((e) => sig(e, W));
    for (const p of qs) for (const q of qs) expect(settlesS([p], q)).toBe(settlesS([q], p));
  });
  test('after count = 1 the first symbol is informative about the second; after 0 or 2 nothing is', () => {
    const surv = (v: string) => W.map((_, i) => i).filter((i) => B[i] === v);
    expect(informativeS(A, D, surv('1'))).toBe(true);
    expect(informativeS(A, D, surv('0'))).toBe(false);
    expect(informativeS(A, D, surv('2'))).toBe(false);
  });
});

describe('grammar', () => {
  test('size counts edits; templates round-trip', () => {
    const e = eq(any(obs('a'), obs('b')), obs('c'));
    expect(size(e)).toBe(3);
    const { tpl, k } = template(e);
    expect(k).toBe(3);
    const p: Promo = { id: 'P1', tpl, k, uses: 1, contexts: [], born: 0 };
    expect(key(applyPromo(p, [obs('a'), obs('b'), obs('c')]))).toBe(key(e));
  });
  test('legal edits are typed and never duplicate the vocabulary', () => {
    const V = ['a', 'b', 'c'].map(obs);
    const L = legal(V);
    expect(L.compare.length).toBe(3);
    expect(L.count.length).toBe(4);
    expect(L.group.length).toBe(0);
    expect(L.restrict.length).toBe(6);
    const L2 = legal([...V, count(obs('a'), obs('b'))]);
    expect(L2.group.length).toBe(3);
    expect(L2.count.some((e) => key(e) === key(count(obs('a'), obs('b'))))).toBe(false);
  });
  test('every catalogue form has a natural wording in every skin', () => {
    for (const sk of skins) for (const I of instances([sk])) for (const c of I.cat) expect(form(c.e)).not.toBeNull();
    expect(text(eq(obs(skins[0].items[0].id), obs(skins[0].items[1].id)), skins[0])).not.toContain('{');
  });
});

describe('diagnostic items', () => {
  const I = instances(skins.slice(0, 3));
  const items = diagItems(I);
  test('gold labels follow from the instance worlds', () => {
    expect(items.length).toBeGreaterThan(300);
    const by = new Map(I.map((x) => [x.id, x]));
    for (const it of items) {
      const X = by.get(it.inst)!;
      const s = it.qs.map((q) => X.cat[q.i].s);
      for (const x of s) expect(constant(x)).toBe(false);
      if (it.rel === 'equivalent') expect(equivalentS(s[0], s[1])).toBe(it.gold[0] === 'yes');
      if (it.rel === 'settles') expect(settlesS([s[0]], s[1])).toBe(it.gold[0] === 'yes');
      if (it.rel === 'joint') expect(settlesS([s[0], s[1]], s[2])).toBe(it.gold[0] === 'yes');
    }
  });
  test('each relation has both labels, and counterexample pairs flip', () => {
    for (const rel of ['equivalent', 'settles', 'joint']) expect(new Set(items.filter((i) => i.rel === rel).map((i) => i.gold[0])).size).toBe(2);
    expect(new Set(items.filter((i) => i.rel === 'next').map((i) => i.cat)).size).toBe(3);
    const pairs = new Map<string, string[]>();
    for (const it of items.filter((i) => i.pair)) pairs.set(it.pair!, [...(pairs.get(it.pair!) ?? []), it.gold[0]]);
    expect(pairs.size).toBeGreaterThan(5);
    for (const g of pairs.values()) expect(new Set(g).size).toBe(2);
  });
});

describe('building worlds', () => {
  const S = stream(skins), H = heldout(skins);
  test('stream and held-out sets have the planned make-up', () => {
    expect(S.length).toBe(48);
    expect(S.filter((w) => w.kind === 'control').length).toBe(6);
    expect(H.length).toBe(30);
    expect(H.filter((w) => w.kind === 'control').length).toBe(6);
    expect(H.filter((w) => w.kind === 'seen').every((w) => w.skin === skins[3].id)).toBe(true);
    expect(S.every((w) => w.skin !== skins[3].id)).toBe(true);
  });
  test('solvable worlds: the target fits its own examples and is correct; controls cannot be fitted', () => {
    for (const w of [...S, ...H]) {
      expect(w.desc).not.toContain('{');
      const clash = w.examples.some((a) => w.examples.some((b) => a !== b && w.items.every((i) => a.w[i] === b.w[i]) && a.t !== b.t));
      expect(clash).toBe(w.kind === 'control');
      if (w.kind !== 'control') {
        const m = fit(w.target, w.examples)!;
        expect(m).not.toBeNull();
        expect(correct(w.target, m, w)).toBe(true);
        expect(new Set(w.examples.map((e) => e.t)).size).toBe(new Set(allWorlds(w.items).map((x) => evalE(w.target, x))).size);
      }
    }
  });
  test('a perfect solver would promote at-least-one over two', () => {
    const P = givenPromos(S);
    expect(P.length).toBe(4);
    expect(P.map((p) => key(p.tpl))).toContain(key(template(any(obs('a'), obs('b'))).tpl));
  });
  test('promotion keeps the most used', () => {
    const store = new Map<string, Promo>();
    promote(store, SHAPES['eq(any(a,b),c)']([obs('a'), obs('b'), obs('c')]), 'd1', 0);
    promote(store, SHAPES['eq(any(a,b),any(c,d))'](['a', 'b', 'c', 'd'].map(obs)), 'd2', 1);
    expect(held(store)[0].uses).toBe(2);
    expect(key(held(store)[0].tpl)).toBe(key(template(any(obs('a'), obs('b'))).tpl));
  });
  test('baselines run; enumeration finds one-edit targets', () => {
    const w = S.find((x) => x.shape === 'eq(a,b)' && x.kind !== 'control')!;
    const en = runEnum(w, rng(1));
    expect(['right', 'wrong']).toContain(en.result); // a wrong one-edit question can fit the examples by chance
    expect(en.tests).toBeLessThanOrEqual(80);
    expect(['right', 'wrong', 'unresolved']).toContain(runRandom(w, [], rng(1)).result);
    expect(runGreedy(w).tests).toBeGreaterThan(0);
  });
  test('the Jev-guided builder makes only closed decisions and solves with a scripted chooser', async () => {
    const w = S.find((x) => x.shape === 'eq(a,b)' && x.kind !== 'control')!;
    const sk = skins.find((s) => s.id === w.skin)!;
    const want = [0, 1].map((i) => `o${w.items.indexOf((w.target as { a: { item: string }; b: { item: string } })[i ? 'b' : 'a'].item) + 1}`);
    let n = 0;
    const ask: Ask1 = async (_s, q, label) => {
      expect(q.type === 'noul' || Object.keys(q.criteria ?? {}).length > 0).toBe(true);
      if (label === 'operation') return { probabilities: { compare: 1 } };
      if (label === 'operand') return { probabilities: { [want[n++]]: 1 } };
      return { noul: 1 };
    };
    const r = await runJev(w, sk, [], ask, { described: true });
    expect(r.result).toBe('right');
    expect(r.edits).toBe(1);
    expect(r.calls).toBe(3);
  });
});

describe('experiment B: parallel construction', () => {
  const S2 = stream(skins);
  const skinFor = (id: string) => skins.find((s) => s.id === id)!;
  test('a scripted chooser solves a one-edit target in the first round, with no keep judgement', async () => {
    const w = S2.find((x) => x.shape === 'eq(a,b)' && x.kind !== 'control')!;
    const t = w.target as { a: { item: string }; b: { item: string } };
    const want = [t.a.item, t.b.item].map((it) => `o${w.items.indexOf(it) + 1}`);
    const labels: string[] = [];
    const ask: Ask1 = async (s, q, label) => {
      labels.push(label);
      const chosen = ((s as { operands_chosen?: string[] }).operands_chosen ?? []).length;
      if (label === 'operation') return { probabilities: { compare: 0.7, count: 0.2, stop: 0.1 } };
      const opts = Object.keys(q.criteria ?? {});
      return { probabilities: Object.fromEntries(opts.map((k) => [k, k === want[chosen] ? 0.8 : k === want[1 - chosen] ? 0.15 : 0.01])) };
    };
    const r = await runJevParallel(w, skinFor(w.skin), [], ask);
    expect(r.result).toBe('right');
    expect(r.tests).toBeLessThanOrEqual(4);
    expect(labels).not.toContain('keep');
    expect(r.proposals.length).toBe(r.tests);
    expect(new Set(r.proposals.map((x) => x.e)).size).toBe(r.proposals.length);
  });
  test('it stops when stop is the most probable operation, and never tests more than its budget', async () => {
    const w = S2.find((x) => x.kind !== 'control' && x.shape === 'eq(any(a,b),any(c,d))')!;
    const stop: Ask1 = async () => ({ probabilities: { stop: 0.9, compare: 0.1 } });
    expect((await runJevParallel(w, skinFor(w.skin), [], stop)).result).toBe('stopped');
    const flat: Ask1 = async (_s, q) => ({ probabilities: Object.fromEntries(Object.keys(q.criteria ?? {}).map((k, i) => [k, k === 'stop' ? 0 : 1 / (i + 2)])) });
    const r = await runJevParallel(w, skinFor(w.skin), [], flat, { tests: 12 });
    expect(r.tests).toBeLessThanOrEqual(12);
    expect(['right', 'wrong', 'unresolved']).toContain(r.result);
    expect(pairsToSplit(w.examples)).toBeGreaterThan(0);
  });
  test('random proposals with the same selection stay within budget', () => {
    for (const w of S2.slice(0, 12)) {
      const o = runRandomParallel(w, rng(3));
      expect(o.tests).toBeLessThanOrEqual(24);
      expect(['right', 'wrong', 'unresolved']).toContain(o.result);
    }
  });
  test('constructions with the same meaning merge; ones that do not pay are retired', () => {
    const h = (i: number) => obs(`#${i}`);
    expect(semKey(any(h(0), h(1)), 2)).toBe(semKey(any(h(1), h(0)), 2));
    expect(semKey(any(h(0), h(1)), 2)).not.toBe(semKey(all(h(0), h(1)), 2));
    expect(semKey(eq(h(2), any(h(0), h(1))), 3)).toBe(semKey(eq(any(h(1), h(2)), h(0)), 3));
    const store = new Map<string, Promo2>();
    promote2(store, eq(any(obs('p'), obs('q')), obs('r')), 'first', 0);
    promote2(store, eq(obs('x'), any(obs('z'), obs('y'))), 'second', 1);
    expect(store.size).toBe(2); // at-least-one, and a third matches at-least-one
    const H0 = held2(store);
    expect(H0[0].uses).toBe(2);
    expect(promoText2(H0[0])).toMatch(/It needs \d observations\./);
    const p = H0[0];
    const run = { result: 'unresolved', edits: 0, tests: 4, calls: 0, trace: [], proposals: [{ op: p.id, p: 0.5, e: 'x' }] };
    for (let i = 0; i < 4; i++) recordUse(store, H0, run, `case ${i}`);
    expect(store.get(p.sem)!.tried).toBe(4);
    expect(retired(store.get(p.sem)!)).toBe(true);
    expect(held2(store).some((x) => x.sem === p.sem)).toBe(false);
    expect(store.get(p.sem)!.notOn.length).toBe(3);
    expect(key(subst(p.tpl, { '#0': obs('a'), '#1': obs('b'), '#2': obs('c') }))).toContain('a');
  });
});
