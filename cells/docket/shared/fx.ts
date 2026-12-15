/**
 * Currency handling — pure, no I/O.
 *
 * Docket's economics, criteria and write-ups are in USD (the base), because the
 * literature and most benchmarks are. Ad platforms bill in the ACCOUNT currency
 * (Doc de Plume's Meta account is GBP and cannot change). So:
 *
 * - An experiment PINS one rate at launch (`usdPerUnit`: USD per 1 unit of the
 *   account currency). Its kill/success thresholds are judged in USD at that
 *   rate, so a test's verdict never flips because sterling moved mid-test, and
 *   `localPlan` gives the platform-facing figures (budget cap, CPC ceilings) in
 *   the account currency.
 * - Every observation records the money it reports in its own currency plus
 *   that day's rate, so research figures can be stated at observed rates, and
 *   the raw platform numbers stay exactly what was charged.
 */
import type { Criterion, MetricName, Observation } from './econ';

export const BASE = 'USD';

export interface ExperimentCurrency {
  /** The ad account's billing currency, ISO 4217 (e.g. GBP). */
  account: string;
  /** USD per 1 unit of `account` at launch (GBP→USD ≈ 1.29). */
  usdPerUnit: number;
  /** The rate's own date (a reference rate's business day). */
  rateDate: string;
  source: string;
  pinnedAt: string;
}

/** Money-valued metrics: these convert; counts and ratios do not. */
export const MONEY_METRICS: ReadonlySet<MetricName> = new Set(['spend', 'revenue', 'cpc', 'cpm', 'cpa', 'costPerSignup', 'profit']);
const MONEY_FIELDS = ['spend', 'revenue'] as const;

export const validCurrency = (c: unknown): c is string => typeof c === 'string' && /^[A-Z]{3}$/.test(c);
const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;

/** The currency an observation's money is in (legacy observations are USD). */
export const currencyOf = (o: Observation): string => o.currency ?? BASE;

export type RateMode = 'pinned' | 'observed';

export interface Conversion {
  observations: Observation[];
  /** Observations whose money could not be converted (no usable rate): left out. */
  unconverted: number;
  warnings: string[];
}

/**
 * Convert observations' money into USD. `pinned` uses the experiment's launch
 * rate (for verdicts); `observed` uses each observation's own rate, falling back
 * to the pinned one. Observations with no usable rate are dropped and counted,
 * never silently mixed in at 1:1.
 */
export function toBase(obs: Observation[], mode: RateMode, pin?: ExperimentCurrency): Conversion {
  const out: Observation[] = [];
  const warnings = new Set<string>();
  let unconverted = 0;
  for (const o of obs) {
    const cur = currencyOf(o);
    if (cur === BASE) {
      out.push(o);
      continue;
    }
    let rate: number | undefined;
    if (mode === 'pinned') {
      if (pin && pin.account === cur) rate = pin.usdPerUnit;
      else if (o.usdPerUnit) {
        rate = o.usdPerUnit;
        warnings.add(`no pinned ${cur} rate; used each observation's own rate`);
      }
    } else {
      rate = o.usdPerUnit ?? (pin && pin.account === cur ? pin.usdPerUnit : undefined);
      if (!o.usdPerUnit && rate) warnings.add(`some ${cur} observations had no rate of their own; used the pinned rate`);
    }
    if (!rate) {
      unconverted++;
      warnings.add(`${cur} observations without any rate were left out`);
      continue;
    }
    const c: Observation = { ...o, currency: BASE };
    for (const f of MONEY_FIELDS) if (typeof o[f] === 'number') c[f] = round(o[f]! * rate, 4);
    out.push(c);
  }
  return { observations: out, unconverted, warnings: [...warnings] };
}

/** Observations as charged, restricted to one currency (for the platform's view). */
export const inCurrency = (obs: Observation[], cur: string): Observation[] => obs.filter((o) => currencyOf(o) === cur);

/** A USD criterion restated in the account currency (thresholds and minSpend). */
export function criterionToLocal(c: Criterion, pin: ExperimentCurrency): Criterion & { currency?: string } {
  const out: Criterion & { currency?: string } = { ...c };
  if (MONEY_METRICS.has(c.metric)) {
    out.value = round(c.value / pin.usdPerUnit, 4);
    out.currency = pin.account;
  }
  if (c.minSpend) out.minSpend = round(c.minSpend / pin.usdPerUnit, 2);
  return out;
}

/** Everything the person setting up the ad account needs, in its own currency. */
export function localPlan(e: { budgetCap?: number; kill: Criterion[]; success: Criterion[] }, pin: ExperimentCurrency) {
  return {
    currency: pin.account,
    rate: { usdPerUnit: pin.usdPerUnit, unitPerUsd: round(1 / pin.usdPerUnit, 6), date: pin.rateDate, source: pin.source },
    budgetCap: typeof e.budgetCap === 'number' ? round(e.budgetCap / pin.usdPerUnit, 2) : undefined,
    kill: e.kill.map((c) => criterionToLocal(c, pin)),
    success: e.success.map((c) => criterionToLocal(c, pin)),
  };
}
