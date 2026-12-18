/** Docket currency handling: USD criteria, GBP ad account, pinned vs observed rates. */
import { toBase, localPlan, criterionToLocal, inCurrency, validCurrency, type ExperimentCurrency } from '../cells/docket/shared/fx';
import { evaluate, type Criterion, type Observation } from '../cells/docket/shared/econ';

const pin: ExperimentCurrency = { account: 'GBP', usdPerUnit: 1.25, rateDate: '2026-12-14', source: 'test', pinnedAt: 't' };
const kill: Criterion[] = [{ metric: 'cpc', op: '>', value: 1.5, minClicks: 30, label: 'CPC > $1.50' }, { metric: 'ctr', op: '<', value: 0.008, minImpressions: 3000 }];
const success: Criterion[] = [{ metric: 'cpc', op: '<=', value: 1.0, minClicks: 30 }, { metric: 'spend', op: '>=', value: 10, minSpend: 5 }];

describe('docket fx', () => {
  it('validates ISO codes', () => {
    expect(validCurrency('GBP')).toBe(true);
    expect(validCurrency('gbp')).toBe(false);
  });

  it('restates money thresholds and the budget cap in the account currency, leaving ratios alone', () => {
    const p = localPlan({ budgetCap: 120, kill, success }, pin);
    expect(p.budgetCap).toBe(96);
    expect(p.kill[0]).toMatchObject({ metric: 'cpc', value: 1.2, currency: 'GBP' });
    expect(p.kill[1]).toEqual(kill[1]);
    expect(criterionToLocal(success[1], pin)).toMatchObject({ value: 8, minSpend: 4, currency: 'GBP' });
    expect(p.rate.unitPerUsd).toBe(0.8);
  });

  const gbp = (spend: number, clicks: number, usdPerUnit?: number): Observation => ({ at: '2026-12-16T00:00:00Z', impressions: 4000, clicks, spend, currency: 'GBP', ...(usdPerUnit ? { usdPerUnit } : {}) });

  it('judges verdicts at the pinned rate, so a currency move cannot flip them', () => {
    // £1.18 per click = $1.475 at the pinned 1.25: under the $1.50 kill line.
    const obs = [gbp(47.2, 40, 1.4)];
    const atPin = evaluate(toBase(obs, 'pinned', pin).observations, { kill });
    expect(atPin.metrics.cpc).toBeCloseTo(1.475, 3);
    expect(atPin.decision).toBe('continue');
    // At the day's 1.40 the same spend reads $1.652: research view only.
    expect(evaluate(toBase(obs, 'observed', pin).observations, {}).metrics.cpc).toBeCloseTo(1.652, 3);
  });

  it('keeps the as-charged view in the account currency', () => {
    const obs = [gbp(10, 10, 1.3), { at: 'x', spend: 5, clicks: 5 }];
    expect(evaluate(inCurrency(obs, 'GBP'), {}).metrics).toMatchObject({ spend: 10, clicks: 10 });
  });

  it('never mixes unconverted money in at 1:1', () => {
    const r = toBase([gbp(10, 10), { at: 'x', spend: 5, clicks: 5 }], 'pinned', undefined);
    expect(r.unconverted).toBe(1);
    expect(r.observations).toHaveLength(1);
    expect(r.warnings.join(' ')).toMatch(/left out/);
  });

  it('falls back to an observation’s own rate when nothing is pinned, and says so', () => {
    const r = toBase([gbp(10, 10, 1.3)], 'pinned', undefined);
    expect(r.observations[0].spend).toBe(13);
    expect(r.warnings[0]).toMatch(/no pinned GBP rate/);
  });

  it('treats legacy observations without a currency as USD', () => {
    expect(toBase([{ at: 'x', spend: 7 }], 'pinned', pin).observations[0].spend).toBe(7);
  });
});
