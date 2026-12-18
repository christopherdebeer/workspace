import type { Landing } from './landing';
import type { ExperimentCurrency } from '../shared/fx';
/** Fact shapes + lifecycles + the seed programme for @c15r/docket. */
import type { Criterion, EconInput, EconResult, Evaluation } from '../shared/econ';
import type { Whitespace, WhitespaceScore } from '../shared/whitespace';

export const HYP_TX: Record<string, string[]> = {
  open: ['testing', 'parked'],
  testing: ['supported', 'refuted', 'inconclusive', 'open'],
  supported: ['testing'],
  refuted: ['testing'],
  inconclusive: ['testing', 'parked'],
  parked: ['open'],
};
export const EXP_TX: Record<string, string[]> = {
  planned: ['running', 'cancelled'],
  running: ['paused', 'done', 'killed'],
  paused: ['running', 'done', 'killed'],
  done: ['running'],
  killed: ['running'],
  cancelled: ['planned'],
};

export interface Hypothesis {
  id: string;
  title: string;
  statement: string;
  /** The observable that would move belief, and the bar it must clear. */
  metric?: string;
  threshold?: string;
  cheapestTest?: string;
  status: string;
  verdictNote?: string;
  experiments?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  sourceUrl?: string;
  supplier?: string;
  category?: string;
  /** Raw demand signals by source, e.g. { googleTrends: 72, tiktokTopAds: 'rising' }. */
  signals?: Record<string, unknown>;
  econInput: EconInput;
  econ: EconResult;
  notes?: string;
  status: 'candidate' | 'testing' | 'rejected' | 'live';
  /** Ad-whitespace profile + its computed score (see shared/whitespace). */
  whitespace?: Whitespace;
  whitespaceScore?: WhitespaceScore;
  /** Buyer-facing waitlist page copy (lib/landing); a page exists only when published. */
  landing?: Landing;
  /** Where it would actually come from, at what quoted cost (replaces the econ estimate when applied). */
  sourcing?: Sourcing;
  createdAt: string;
  updatedAt: string;
}

/** An amount as quoted, with its USD value at the rate on the day it was recorded. */
export interface Money {
  amount: number;
  currency: string;
  usd: number;
  usdPerUnit: number;
  rateDate: string;
}

export interface Sourcing {
  /** A desk supplier (docket/supplier/<id>). */
  supplierId?: string;
  listingUrl?: string;
  sku?: string;
  variant?: string;
  moq?: number;
  unitCost?: Money;
  shipping?: { cost?: Money; method?: string; daysMin?: number; daysMax?: number; to?: string };
  /** Where the quote came from (a desk event id, a mail subject, a chat). */
  quoteRef?: string;
  quotedAt?: string;
  notes?: string;
  /** The econ estimate this quote replaced, kept for H4 (modelled vs realised). */
  estimateWas?: { productCost: number; shippingCost?: number };
  updatedAt: string;
}

export type Level = 'L0' | 'L1' | 'L2' | 'L3';

export interface Experiment {
  id: string;
  title: string;
  hypothesis?: string;
  products?: string[];
  level: Level;
  channel?: string;
  design?: string;
  variants?: string[];
  /** In USD, like every criterion. */
  budgetCap?: number;
  /** The ad account's currency and the rate pinned at launch (shared/fx). */
  currency?: ExperimentCurrency;
  /** Target countries (ISO 3166 alpha-2): which benchmarks the results compare with. */
  markets?: string[];
  kill: Criterion[];
  success: Criterion[];
  status: string;
  lastEvaluation?: Pick<Evaluation, 'decision' | 'reasons' | 'budgetUsed'> & { at: string; metrics: Evaluation['metrics'] };
  learnings?: string;
  createdAt: string;
  updatedAt: string;
}

/** The opening programme: one hypothesis per lever, each with its cheapest test. */
export const SEED_HYPOTHESES: Array<Pick<Hypothesis, 'id' | 'title' | 'statement' | 'metric' | 'threshold' | 'cheapestTest'>> = [
  {
    id: 'h0-core',
    title: 'Core inequality holds for some product',
    statement: 'There exists a product/channel pair where blended CPA < contribution per order (pre-ads) at small scale.',
    metric: 'profit per order = contribution − CPA',
    threshold: '> 0 over ≥ 20 real orders',
    cheapestTest: 'L0 model to shortlist, L1 smoke tests to estimate CPC/CTR, L2 real sale on the survivor.',
  },
  {
    id: 'h1-signals',
    title: 'Trend signals predict ad engagement',
    statement: 'Products ranked by public trend signals (TikTok Creative Center, Google Trends, Amazon Movers, Reddit) earn higher CTR than low-ranked ones under identical ad treatment.',
    metric: 'Spearman ρ between signal rank and observed CTR',
    threshold: 'ρ ≥ 0.5 across ≥ 8 products',
    cheapestTest: 'Rank 8–10 products, run identical-format ads at equal small budgets, compare CTR.',
  },
  {
    id: 'h2-creative',
    title: 'Creative explains more variance than product',
    statement: 'Varying ad creative on one product produces a wider CTR spread than varying products under one creative format.',
    metric: 'CTR range (or variance) across creatives vs across products',
    threshold: 'creative spread > product spread',
    cheapestTest: '1 product × 5 creatives vs 5 products × 1 creative format, equal spend per cell.',
  },
  {
    id: 'h3-ai-creative',
    title: 'AI-generated creative is cost-competitive',
    statement: 'AI-generated video/image ads achieve CPC within 20% of (or better than) supplier/UGC-style footage.',
    metric: 'CPC ratio AI ÷ baseline',
    threshold: '≤ 1.2',
    cheapestTest: 'A/B within one ad set: AI vs supplier creative, same product and audience.',
  },
  {
    id: 'h4-hidden-costs',
    title: 'Unit economics survive hidden costs',
    statement: 'After refunds, chargebacks, duties, payment fees and support time, realised contribution per order is within 25% of the L0 model.',
    metric: 'realised ÷ modelled contribution',
    threshold: '≥ 0.75 over ≥ 20 orders',
    cheapestTest: 'One product end-to-end, capped at 20–50 orders; log every cost.',
  },
  {
    id: 'h5-agent-loop',
    title: 'An agent can run the loop with human-gated spend',
    statement: 'An agent can take a product from discovery → page → creative → launch → evaluate → kill/scale, with the human only approving spend, in < 30 min of human time per product.',
    metric: 'human minutes per product tested; decision agreement with human',
    threshold: '< 30 min and ≥ 80% agreement',
    cheapestTest: 'Run the next 5 L1 tests through the agent and log human interventions.',
  },
  {
    id: 'h6-organic',
    title: 'Organic short-form can substitute for paid at small scale',
    statement: 'Fresh short-form accounts posting the same creatives reach enough people to produce signups at a lower effective cost than paid.',
    metric: 'signups per hour of effort vs paid cost per signup',
    threshold: 'organic effective cost < paid cost per signup',
    cheapestTest: 'Post the L1 creatives organically for 2 weeks alongside the paid test.',
  },
  {
    id: 'h7-whitespace',
    title: 'Unadvertised products outperform on engagement',
    statement: 'Products that are sold online but (for legacy reasons) not advertised, shown to a modelled audience that has never seen an offer for them, earn higher CTR and signup rate than the benchmark for advertised products.',
    metric: 'CTR and signup rate vs benchmark (Meta ecom CTR ~1.0–1.7%)',
    threshold: 'median CTR ≥ 2% and signup rate ≥ 8% across ≥ 4 whitespace products',
    cheapestTest: 'L1 smoke tests on the top-scored whitespace products, equal budgets, one creative angle each written for the modelled audience.',
  },
  {
    id: 'h8-legacy-cpm',
    title: 'Legacy-buyer audiences are cheaper to reach',
    statement: 'The audiences that buy from legacy channels (older, rural, trade) deliver materially lower CPM than a broad-targeted ecom baseline.',
    metric: 'CPM of modelled audience ÷ baseline CPM (broad, same country)',
    threshold: '≤ 0.7',
    cheapestTest: 'Pair each L1 whitespace ad set with a broad-targeted control ad set at equal budget; compare CPM.',
  },
];

/**
 * Playbooks: default experiment designs per level. `criteria(econ)` derives
 * kill/success bars from a product's economics so the thresholds are tied to
 * the inequality, not to folklore.
 */
export interface Playbook {
  level: Level;
  name: string;
  design: string;
  defaultBudget: number;
  ethics: string;
  criteria: (econ?: EconResult, assumedCvr?: number) => { kill: Criterion[]; success: Criterion[] };
}

export const PLAYBOOKS: Record<Level, Playbook> = {
  L0: {
    level: 'L0',
    name: 'Desk model',
    design: 'Model unit economics and demand signals for a shortlist. No spend. Output: products whose break-even CPC at a conservative CVR is achievable in the target channel.',
    defaultBudget: 0,
    ethics: 'n/a',
    criteria: () => ({ kill: [], success: [] }),
  },
  L1: {
    level: 'L1',
    name: 'Demand smoke test',
    design: 'Paid or organic traffic to a product page whose CTA leads to an honest "not yet available — join the waitlist / get notified" step. Measures CTR, CPC, signup rate. No payment taken.',
    defaultBudget: 100,
    ethics: 'Never take payment for a product you will not ship. Say plainly it is not yet available. Respect ad-platform landing-page policies and consent for email capture.',
    criteria: (econ, assumedCvr = 0.015) => {
      const maxCpc = econ && econ.contribution > 0 ? Math.round(econ.contribution * assumedCvr * 1000) / 1000 : undefined;
      const kill: Criterion[] = [
        { metric: 'ctr', op: '<', value: 0.008, minImpressions: 3000, label: 'CTR < 0.8% after 3k impressions' },
      ];
      if (maxCpc) kill.push({ metric: 'cpc', op: '>', value: maxCpc * 1.5, minClicks: 30, label: `CPC > 1.5× break-even (${maxCpc}) after 30 clicks` });
      const success: Criterion[] = [
        { metric: 'ctr', op: '>=', value: 0.015, minImpressions: 3000, label: 'CTR ≥ 1.5%' },
        { metric: 'signupRate', op: '>=', value: 0.05, minClicks: 100, label: 'signup rate ≥ 5% of clicks' },
      ];
      if (maxCpc) success.push({ metric: 'cpc', op: '<=', value: maxCpc, minClicks: 30, label: `CPC ≤ break-even ${maxCpc} at ${assumedCvr * 100}% CVR` });
      return { kill, success };
    },
  },
  L2: {
    level: 'L2',
    name: 'Real sale, capped',
    design: 'Live checkout with a real supplier for one product; cap at 20–50 orders. Log every cost (refunds, support, shipping delays) to test H4.',
    defaultBudget: 500,
    ethics: 'State real delivery times. Honour refund rights (UK/EU 14-day cooling-off). No fake scarcity or fake reviews.',
    criteria: (econ) => {
      const cpaBar = econ && econ.contribution > 0 ? econ.contribution : undefined;
      const kill: Criterion[] = [
        { metric: 'orders', op: '<', value: 1, minSpend: cpaBar ? cpaBar * 3 : 150, label: 'no order after 3× break-even CPA spent' },
      ];
      const success: Criterion[] = [
        { metric: 'profit', op: '>', value: 0, minSpend: 100, label: 'cumulative profit > 0' },
        { metric: 'orders', op: '>=', value: 20, label: '≥ 20 orders' },
      ];
      if (cpaBar) kill.push({ metric: 'cpa', op: '>', value: cpaBar * 1.5, minSpend: cpaBar * 5, label: `CPA > 1.5× break-even (${cpaBar})` });
      return { kill, success };
    },
  },
  L3: {
    level: 'L3',
    name: 'Automated loop',
    design: 'Agent runs discovery → page → creative → launch → evaluate → decide; human approves spend only. Measure human minutes and decision agreement (H5).',
    defaultBudget: 300,
    ethics: 'Human approval for every spend change. Agent never publishes claims it cannot substantiate.',
    criteria: () => ({ kill: [], success: [] }),
  },
};
