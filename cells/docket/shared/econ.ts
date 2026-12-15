/**
 * Docket economics — pure, dependency-free, shared by the server tools and
 * the browser calculator. Everything here answers one inequality:
 *
 *     cost to acquire a customer  <  contribution per order
 *
 * Money is in whatever single currency the caller uses; rates are fractions
 * (0.029, not 2.9).
 */

export interface EconInput {
  /** Gross price the customer pays (incl. VAT if you charge it). */
  price: number;
  /** Supplier product cost per unit. */
  productCost: number;
  /** Shipping cost per order paid to the supplier/carrier. */
  shippingCost?: number;
  /** Import duty / tariff as a fraction of product cost. */
  dutyRate?: number;
  /** Other per-order variable cost (packaging, app per-order fees, insurance). */
  otherPerOrder?: number;
  /** VAT/sales tax included in `price` that you remit (0 if not registered). */
  vatRate?: number;
  /** Payment processing: percentage and fixed fee per order. */
  paymentPct?: number;
  paymentFixed?: number;
  /** Fraction of orders fully refunded (goods rarely recovered when shipped direct from supplier). */
  refundRate?: number;
  /** Fraction of orders that become chargebacks, and the fee per chargeback. */
  chargebackRate?: number;
  chargebackFee?: number;
  /** Acquisition assumptions (optional): cost per click and click→order conversion. */
  cpc?: number;
  cvr?: number;
  /** Alternatively CPM + CTR (cpc is derived when cpc is absent). */
  cpm?: number;
  ctr?: number;
}

export const ECON_DEFAULTS = {
  shippingCost: 0,
  dutyRate: 0,
  otherPerOrder: 0,
  vatRate: 0,
  paymentPct: 0.029,
  paymentFixed: 0.3,
  refundRate: 0.05,
  chargebackRate: 0.005,
  chargebackFee: 15,
};

export interface EconResult {
  /** Expected values per order placed (refunds/chargebacks folded in). */
  netRevenue: number;
  landedCost: number;
  paymentFees: number;
  refundLoss: number;
  chargebackLoss: number;
  /** Contribution per order BEFORE acquisition cost = break-even CPA. */
  contribution: number;
  contributionMargin: number;
  breakEvenCPA: number;
  /** Ad spend ROAS (gross revenue / spend) needed to break even. */
  breakEvenROAS: number;
  /** Present when cpc (or cpm+ctr) and cvr are given. */
  acquisition?: {
    cpc: number;
    cvr: number;
    cpa: number;
    profitPerOrder: number;
    roas: number;
    /** Highest CPC that still breaks even at this cvr. */
    maxCPC: number;
    /** Lowest cvr that still breaks even at this cpc. */
    minCVR: number;
    /** Ad spend to get one order, and spend to see N orders (for budget sizing). */
    spendFor10Orders: number;
  };
  verdict: 'viable' | 'marginal' | 'unviable' | 'no-acquisition-data';
  notes: string[];
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const round = (v: number, dp = 4): number => Math.round(v * 10 ** dp) / 10 ** dp;

export function unitEconomics(input: EconInput): EconResult {
  const price = num(input.price, NaN);
  const productCost = num(input.productCost, NaN);
  if (!(price > 0) || !(productCost >= 0)) throw new Error('price (>0) and productCost (>=0) are required');
  const d = ECON_DEFAULTS;
  const shipping = num(input.shippingCost, d.shippingCost);
  const duty = num(input.dutyRate, d.dutyRate);
  const other = num(input.otherPerOrder, d.otherPerOrder);
  const vat = num(input.vatRate, d.vatRate);
  const payPct = num(input.paymentPct, d.paymentPct);
  const payFixed = num(input.paymentFixed, d.paymentFixed);
  const refund = num(input.refundRate, d.refundRate);
  const cbRate = num(input.chargebackRate, d.chargebackRate);
  const cbFee = num(input.chargebackFee, d.chargebackFee);

  const exVat = price / (1 + vat);
  // Every order is fulfilled (cost incurred) and processed (fee not returned);
  // refunded and charged-back orders lose their revenue; chargebacks add a fee.
  const landedCost = productCost * (1 + duty) + shipping + other;
  const paymentFees = price * payPct + payFixed;
  const refundLoss = exVat * refund;
  const chargebackLoss = cbRate * (exVat + cbFee);
  const netRevenue = exVat - refundLoss - chargebackLoss;
  const contribution = netRevenue - landedCost - paymentFees;
  const notes: string[] = [];

  const res: EconResult = {
    netRevenue: round(netRevenue, 2),
    landedCost: round(landedCost, 2),
    paymentFees: round(paymentFees, 2),
    refundLoss: round(refundLoss, 2),
    chargebackLoss: round(chargebackLoss, 2),
    contribution: round(contribution, 2),
    contributionMargin: round(contribution / price),
    breakEvenCPA: round(Math.max(contribution, 0), 2),
    breakEvenROAS: contribution > 0 ? round(price / contribution, 2) : Infinity,
    verdict: 'no-acquisition-data',
    notes,
  };

  if (contribution <= 0) {
    notes.push('Negative contribution before any ad spend — no acquisition cost can make this work.');
    res.verdict = 'unviable';
  }
  if (price / Math.max(landedCost, 0.01) < 2.5) {
    notes.push(`Price is ${round(price / Math.max(landedCost, 0.01), 2)}× landed cost; paid-traffic e-commerce usually needs ≳3×.`);
  }

  let cpc = num(input.cpc, NaN);
  const cvr = num(input.cvr, NaN);
  if (!(cpc > 0) && num(input.cpm, 0) > 0 && num(input.ctr, 0) > 0) {
    cpc = num(input.cpm, 0) / 1000 / num(input.ctr, 1);
  }
  if (cpc > 0 && cvr > 0) {
    const cpa = cpc / cvr;
    const profit = contribution - cpa;
    res.acquisition = {
      cpc: round(cpc, 3),
      cvr: round(cvr),
      cpa: round(cpa, 2),
      profitPerOrder: round(profit, 2),
      roas: round(price / cpa, 2),
      maxCPC: round(Math.max(contribution, 0) * cvr, 3),
      minCVR: contribution > 0 ? round(cpc / contribution) : Infinity,
      spendFor10Orders: round(cpa * 10, 2),
    };
    if (contribution > 0) {
      const headroom = profit / contribution;
      res.verdict = headroom >= 0.25 ? 'viable' : headroom >= 0 ? 'marginal' : 'unviable';
      if (res.verdict !== 'viable') {
        notes.push(`At cvr ${round(cvr * 100, 2)}% you can pay at most ${round(Math.max(contribution, 0) * cvr, 3)} per click.`);
      }
    }
  }
  return res;
}

/** Sensitivity grid: profit per order across a range of CPCs × CVRs. */
export function sensitivity(input: EconInput, cpcs: number[], cvrs: number[]): Array<{ cpc: number; cvr: number; profit: number }> {
  const base = unitEconomics({ ...input, cpc: undefined, cvr: undefined, cpm: undefined, ctr: undefined });
  const out: Array<{ cpc: number; cvr: number; profit: number }> = [];
  for (const cpc of cpcs) for (const cvr of cvrs) out.push({ cpc, cvr, profit: round(base.contribution - cpc / cvr, 2) });
  return out;
}

/** Wilson score interval (95%) for a binomial rate — "do we have enough data yet?" */
export function wilson(successes: number, trials: number, z = 1.96): { rate: number; low: number; high: number } {
  if (!(trials > 0)) return { rate: 0, low: 0, high: 1 };
  const p = successes / trials;
  const z2 = z * z;
  const denom = 1 + z2 / trials;
  const centre = (p + z2 / (2 * trials)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / trials + z2 / (4 * trials * trials))) / denom;
  return { rate: round(p, 5), low: round(Math.max(0, centre - half), 5), high: round(Math.min(1, centre + half), 5) };
}

/* ── experiment evaluation ─────────────────────────────────────────── */

export interface Observation {
  at: string;
  channel?: string;
  variant?: string;
  impressions?: number;
  clicks?: number;
  spend?: number;
  sessions?: number;
  addToCart?: number;
  signups?: number;
  orders?: number;
  revenue?: number;
  note?: string;
  /** ISO 4217 currency of `spend`/`revenue` as reported by the platform (default USD). */
  currency?: string;
  /** USD per 1 unit of `currency` on the observation's day, with its source. */
  usdPerUnit?: number;
  fxSource?: string;
}

export type MetricName =
  | 'impressions' | 'clicks' | 'spend' | 'sessions' | 'addToCart' | 'signups' | 'orders' | 'revenue'
  | 'ctr' | 'cpc' | 'cpm' | 'cvr' | 'signupRate' | 'atcRate' | 'cpa' | 'costPerSignup' | 'roas' | 'profit';

export interface Criterion {
  metric: MetricName;
  op: '<' | '<=' | '>' | '>=';
  value: number;
  /** Don't judge until at least this much has been spent (or impressions/clicks reached). */
  minSpend?: number;
  minClicks?: number;
  minImpressions?: number;
  label?: string;
}

export interface Metrics {
  impressions: number; clicks: number; spend: number; sessions: number; addToCart: number;
  signups: number; orders: number; revenue: number;
  ctr: number | null; cpc: number | null; cpm: number | null; cvr: number | null;
  signupRate: number | null; atcRate: number | null; cpa: number | null; costPerSignup: number | null;
  roas: number | null; profit: number | null;
  ctrCI: { low: number; high: number } | null;
  cvrCI: { low: number; high: number } | null;
}

const div = (a: number, b: number): number | null => (b > 0 ? round(a / b, 5) : null);

/** Aggregate observations. `contribution` (per order, pre-ads) enables profit. */
export function aggregate(obs: Observation[], contribution?: number): Metrics {
  const s = { impressions: 0, clicks: 0, spend: 0, sessions: 0, addToCart: 0, signups: 0, orders: 0, revenue: 0 };
  for (const o of obs) {
    for (const k of Object.keys(s) as Array<keyof typeof s>) s[k] += num(o[k], 0);
  }
  const visits = s.sessions || s.clicks;
  const ctrCI = s.impressions > 0 ? wilson(s.clicks, s.impressions) : null;
  const cvrCI = visits > 0 ? wilson(s.orders, visits) : null;
  return {
    ...s,
    spend: round(s.spend, 2),
    revenue: round(s.revenue, 2),
    ctr: div(s.clicks, s.impressions),
    cpc: div(s.spend, s.clicks),
    cpm: s.impressions > 0 ? round((s.spend / s.impressions) * 1000, 3) : null,
    cvr: div(s.orders, visits),
    signupRate: div(s.signups, visits),
    atcRate: div(s.addToCart, visits),
    cpa: div(s.spend, s.orders),
    costPerSignup: div(s.spend, s.signups),
    roas: div(s.revenue, s.spend),
    profit: typeof contribution === 'number' ? round(s.orders * contribution - s.spend, 2) : null,
    ctrCI: ctrCI ? { low: ctrCI.low, high: ctrCI.high } : null,
    cvrCI: cvrCI ? { low: cvrCI.low, high: cvrCI.high } : null,
  };
}

export type CriterionState = 'met' | 'not-met' | 'insufficient-data';

export function check(c: Criterion, m: Metrics): CriterionState {
  if (c.minSpend && m.spend < c.minSpend) return 'insufficient-data';
  if (c.minClicks && m.clicks < c.minClicks) return 'insufficient-data';
  if (c.minImpressions && m.impressions < c.minImpressions) return 'insufficient-data';
  const v = m[c.metric];
  if (typeof v !== 'number') return 'insufficient-data';
  const ok = c.op === '<' ? v < c.value : c.op === '<=' ? v <= c.value : c.op === '>' ? v > c.value : v >= c.value;
  return ok ? 'met' : 'not-met';
}

export interface Evaluation {
  metrics: Metrics;
  kill: Array<{ criterion: Criterion; state: CriterionState }>;
  success: Array<{ criterion: Criterion; state: CriterionState }>;
  budgetUsed: number | null;
  decision: 'kill' | 'scale' | 'continue' | 'stop-budget';
  reasons: string[];
}

/**
 * Decide: any kill criterion met → kill. All success criteria met → scale.
 * Budget cap reached without either → stop-budget (inconclusive). Else continue.
 */
export function evaluate(
  obs: Observation[],
  opts: { kill?: Criterion[]; success?: Criterion[]; budgetCap?: number; contribution?: number },
): Evaluation {
  const metrics = aggregate(obs, opts.contribution);
  const kill = (opts.kill ?? []).map((criterion) => ({ criterion, state: check(criterion, metrics) }));
  const success = (opts.success ?? []).map((criterion) => ({ criterion, state: check(criterion, metrics) }));
  const reasons: string[] = [];
  const label = (c: Criterion) => c.label ?? `${c.metric} ${c.op} ${c.value}`;
  let decision: Evaluation['decision'] = 'continue';
  const fired = kill.filter((k) => k.state === 'met');
  if (fired.length) {
    decision = 'kill';
    reasons.push(...fired.map((k) => `kill: ${label(k.criterion)}`));
  } else if (success.length && success.every((s) => s.state === 'met')) {
    decision = 'scale';
    reasons.push(...success.map((s) => `success: ${label(s.criterion)}`));
  } else if (opts.budgetCap && metrics.spend >= opts.budgetCap) {
    decision = 'stop-budget';
    reasons.push(`budget cap ${opts.budgetCap} reached (${metrics.spend}) without a decisive signal`);
  } else {
    const pending = [...kill, ...success].filter((x) => x.state === 'insufficient-data').map((x) => label(x.criterion));
    if (pending.length) reasons.push(`waiting on data: ${pending.join('; ')}`);
  }
  return {
    metrics,
    kill,
    success,
    budgetUsed: opts.budgetCap ? round(metrics.spend / opts.budgetCap, 3) : null,
    decision,
    reasons,
  };
}
