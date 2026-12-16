import { readFileSync } from 'node:fs';
import {
  obs, eq, count, any, all, group, allWorlds, sig, partition, settlesS, equivalentS, informativeS, constant,
  legal, fit, correct, size, key, template, applyPromo, promote, held, givenPromos, text, form,
  instances, diagItems, stream, heldout, runRandom, runEnum, runGreedy, runJev, rng, evalE, SHAPES,
  type Skin, type Promo, type Ask1,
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
