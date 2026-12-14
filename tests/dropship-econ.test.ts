import { unitEconomics, evaluate, wilson, aggregate, sensitivity } from '../cells/dropship/shared/econ';
import { PLAYBOOKS, HYP_TX, EXP_TX, SEED_HYPOTHESES } from '../cells/dropship/lib/model';

describe('dropship unit economics', () => {
  it('computes contribution, break-even CPA/ROAS and acquisition maths', () => {
    // $35 item, $8 + $4 ship, 10% duty → landed 12.8; fees 35*.029+.3 = 1.315;
    // refund 5% of 35 = 1.75; chargeback .005*(35+15) = .25.
    const r = unitEconomics({ price: 35, productCost: 8, shippingCost: 4, dutyRate: 0.1, cpc: 1.2, cvr: 0.015 });
    expect(r.landedCost).toBeCloseTo(12.8, 2);
    expect(r.paymentFees).toBeCloseTo(1.32, 2);
    expect(r.contribution).toBeCloseTo(35 - 1.75 - 0.25 - 12.8 - 1.315, 1);
    expect(r.breakEvenCPA).toBe(r.contribution);
    expect(r.breakEvenROAS).toBeCloseTo(35 / r.contribution, 1);
    expect(r.acquisition?.cpa).toBeCloseTo(80, 2);
    expect(r.acquisition?.maxCPC).toBeCloseTo(r.contribution * 0.015, 2);
    expect(r.verdict).toBe('unviable'); // the research's core warning: CPA ≈ 4× contribution
  });

  it('handles VAT and flags thin price multiples', () => {
    const r = unitEconomics({ price: 24, productCost: 9, shippingCost: 3, vatRate: 0.2 });
    expect(r.netRevenue).toBeLessThan(20);
    expect(r.notes.some((n) => n.includes('landed cost'))).toBe(true);
    expect(r.verdict).toBe('no-acquisition-data');
  });

  it('derives cpc from cpm+ctr and calls a healthy product viable', () => {
    const r = unitEconomics({ price: 80, productCost: 10, shippingCost: 5, cpm: 12, ctr: 0.015, cvr: 0.03 });
    expect(r.acquisition?.cpc).toBeCloseTo(0.8, 3);
    expect(r.verdict).toBe('viable');
  });

  it('rejects missing price', () => {
    expect(() => unitEconomics({ price: 0, productCost: 1 })).toThrow();
  });

  it('sensitivity grid spans cpc × cvr', () => {
    const g = sensitivity({ price: 50, productCost: 10 }, [0.5, 1], [0.01, 0.02]);
    expect(g).toHaveLength(4);
    expect(g[0].profit).toBeLessThan(g[1].profit);
  });
});

describe('dropship experiment evaluation', () => {
  const obs = [
    { at: '2026-12-01', impressions: 2000, clicks: 30, spend: 30, signups: 2 },
    { at: '2026-12-02', impressions: 2000, clicks: 34, spend: 34, signups: 4 },
  ];

  it('aggregates with intervals', () => {
    const m = aggregate(obs, 20);
    expect(m.clicks).toBe(64);
    expect(m.ctr).toBeCloseTo(0.016, 3);
    expect(m.cpc).toBeCloseTo(1, 3);
    expect(m.ctrCI!.low).toBeLessThan(0.016);
    expect(m.profit).toBe(-64);
  });

  it('waits when criteria lack data, kills when a kill fires, scales when all success met', () => {
    const wait = evaluate(obs.slice(0, 1), { kill: [{ metric: 'ctr', op: '<', value: 0.008, minImpressions: 3000 }] });
    expect(wait.decision).toBe('continue');
    expect(wait.reasons[0]).toMatch(/waiting/);

    const kill = evaluate(obs, { kill: [{ metric: 'cpc', op: '>', value: 0.5, minClicks: 30 }] });
    expect(kill.decision).toBe('kill');

    const scale = evaluate(obs, { success: [{ metric: 'ctr', op: '>=', value: 0.015 }] });
    expect(scale.decision).toBe('scale');

    const budget = evaluate(obs, { success: [{ metric: 'orders', op: '>=', value: 5 }], budgetCap: 60 });
    expect(budget.decision).toBe('stop-budget');
  });

  it('wilson interval is sane', () => {
    const w = wilson(15, 1000);
    expect(w.low).toBeGreaterThan(0.008);
    expect(w.high).toBeLessThan(0.025);
    expect(wilson(0, 0)).toEqual({ rate: 0, low: 0, high: 1 });
  });
});

describe('dropship playbooks + lifecycles', () => {
  it('L1 criteria tie the CPC bar to product economics', () => {
    const econ = unitEconomics({ price: 60, productCost: 12, shippingCost: 5 });
    const { kill, success } = PLAYBOOKS.L1.criteria(econ, 0.015);
    const bar = success.find((c) => c.metric === 'cpc')!;
    expect(bar.value).toBeCloseTo(econ.contribution * 0.015, 2);
    expect(kill.find((c) => c.metric === 'cpc')!.value).toBeCloseTo(bar.value * 1.5, 2);
  });

  it('every lifecycle target is a known state, seed ids are unique', () => {
    for (const tx of [HYP_TX, EXP_TX]) for (const tos of Object.values(tx)) for (const t of tos) expect(tx[t]).toBeDefined();
    expect(new Set(SEED_HYPOTHESES.map((h) => h.id)).size).toBe(SEED_HYPOTHESES.length);
  });
});

import { whitespaceScore, economicsRating, draftTargetingSpec } from '../cells/dropship/shared/whitespace';

describe('dropship whitespace scoring', () => {
  const ratings = { demand: 4, supply: 4, adWhitespace: 5, targetability: 4, economics: 4, risk: 1 };

  it('scores a strong candidate high and a zero sinks it', () => {
    const strong = whitespaceScore({ ratings });
    expect(strong.score).toBeGreaterThan(75);
    const noSupply = whitespaceScore({ ratings: { ...ratings, supply: 0 } });
    expect(noSupply.score).toBeLessThan(strong.score * 0.75);
  });

  it('derives economics from unit economics and gates negative contribution', () => {
    const rich = unitEconomics({ price: 120, productCost: 15, shippingCost: 8 });
    expect(economicsRating(rich)).toBeGreaterThanOrEqual(4);
    const poor = unitEconomics({ price: 10, productCost: 9, shippingCost: 4 });
    const s = whitespaceScore({ ratings }, poor);
    expect(s.effective.economics).toBe(0);
    expect(s.gates.join()).toMatch(/negative contribution/);
    expect(s.score).toBeLessThanOrEqual(10);
  });

  it('caps targetability on tiny or huge reach and lets ad-library counts override proxies', () => {
    const tiny = whitespaceScore({ ratings, audience: { reach: { lower: 1000, upper: 20000, at: 'x' } } });
    expect(tiny.effective.targetability).toBe(2);
    const huge = whitespaceScore({ ratings, audience: { reach: { lower: 9e7, upper: 1e8, at: 'x' } } });
    expect(huge.effective.targetability).toBe(3);
    const crowded = whitespaceScore({ ratings, adLibraryCheck: { activeAds: 40, source: 'meta', at: 'x' } });
    expect(crowded.effective.adWhitespace).toBe(1);
  });

  it('gates restricted categories', () => {
    expect(whitespaceScore({ ratings, complianceFlags: ['Meta restricted: weapons'] }).score).toBeLessThanOrEqual(10);
    expect(whitespaceScore({ ratings, complianceFlags: ['Not Meta-restricted', 'Not a Meta-restricted category', 'No raw-milk health claims', 'Avoid any skin-health claims (Meta health policy)'] }).gates).toEqual([]);
  });

  it('drafts a targeting spec with Meta age bounds', () => {
    const spec = draftTargetingSpec({ ageMin: 50, ageMax: 80, countries: ['GB'], metaInterestProxies: ['Beekeeping'] });
    expect(spec.age_max).toBe(65);
    expect(spec.geo_locations).toEqual({ countries: ['GB'] });
    expect(spec._unresolved).toEqual({ interests: ['Beekeeping'] });
  });
});
