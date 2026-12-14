/**
 * Ad-whitespace model — products that are for sale online but (for legacy
 * reasons) are rarely or never advertised, with an audience we can model.
 *
 * The score is a weighted GEOMETRIC mean of 0–5 ratings, so one zero sinks a
 * candidate: an unreachable audience or no supplier can't be averaged away.
 * Economics, when known, is derived from the product's unit economics rather
 * than guessed; audience reach (from Meta's reach estimate), when known,
 * bounds targetability.
 *
 * Note the mechanism we're betting on: Meta's auction prices the *person*,
 * not the product category, so whitespace mostly buys CTR/CVR (no competing
 * offer, novelty to the audience), not cheap CPM. Cheap CPM is a separate
 * bet on the audience itself (e.g. older, rural). Both are tested separately.
 */
import type { EconResult } from './econ';

export interface Ratings {
  demand: number;
  supply: number;
  adWhitespace: number;
  targetability: number;
  economics: number;
  /** 5 = high risk (compliance, fitment, fragility, IP). */
  risk: number;
}

export interface Audience {
  who?: string;
  ageBand?: string;
  ageMin?: number;
  ageMax?: number;
  genderSkew?: string;
  lifeStage?: string;
  geography?: string;
  countries?: string[];
  whereTheyGather?: string;
  /** Interest names to resolve to Meta ids (meta_targeting search adinterest). */
  metaInterestProxies?: string[];
  /** Resolved interests: [{ id, name, audienceSize? }]. */
  metaInterests?: Array<{ id: string; name: string; audienceSize?: number }>;
  /** Meta reach estimate for the spec, when measured. */
  reach?: { lower: number; upper: number; at: string };
}

export interface Whitespace {
  ratings: Ratings;
  whyUnmarketed?: string;
  sellers?: Array<{ name: string; url?: string; type?: string; notes?: string }>;
  adSaturationEvidence?: string;
  audience?: Audience;
  complianceFlags?: string[];
  creativeAngle?: string;
  sources?: string[];
  /** Manual or measured ad-library check, the stronger evidence than proxies. */
  adLibraryCheck?: { activeAds: number; source: string; at: string };
}

export const WEIGHTS: Record<keyof Ratings, number> = {
  demand: 1,
  supply: 1,
  adWhitespace: 1.5,
  targetability: 1.25,
  economics: 1,
  risk: 1,
};

const clamp = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(5, v)) : 0);

/** Economics rating from the max CPC a product can afford at a given CVR. */
export function economicsRating(econ: EconResult, cvr = 0.015): number {
  const maxCpc = Math.max(econ.contribution, 0) * cvr;
  if (maxCpc >= 1.5) return 5;
  if (maxCpc >= 1.0) return 4;
  if (maxCpc >= 0.6) return 3;
  if (maxCpc >= 0.3) return 2;
  if (maxCpc > 0) return 1;
  return 0;
}

export interface WhitespaceScore {
  score: number; // 0–100
  effective: Ratings;
  gates: string[];
  adjustments: string[];
}

// Gate only on restricted CATEGORIES. Advice like "no health claims" or
// "avoid low-vision claims" is guidance for creative, not a gate.
const RESTRICTED = /\b(meta[- ]restricted|restricted category|prohibited|weapons?|ammo|ammunition|tobacco|vape|supplements?|adult content|alcohol)\b/i;
const ADVICE = /^\s*(no|not|avoid|don't|do not|never|keep)\b|\bnot (a )?meta-restricted/i;

export function whitespaceScore(w: Whitespace, econ?: EconResult, cvr = 0.015): WhitespaceScore {
  const r = w.ratings ?? ({} as Ratings);
  const eff: Ratings = {
    demand: clamp(r.demand),
    supply: clamp(r.supply),
    adWhitespace: clamp(r.adWhitespace),
    targetability: clamp(r.targetability),
    economics: clamp(r.economics),
    risk: clamp(r.risk),
  };
  const adjustments: string[] = [];
  const gates: string[] = [];

  if (econ) {
    const e = economicsRating(econ, cvr);
    if (e !== eff.economics) adjustments.push(`economics ${eff.economics} → ${e} (max CPC at ${cvr * 100}% CVR = ${(Math.max(econ.contribution, 0) * cvr).toFixed(2)})`);
    eff.economics = e;
  }
  const reach = w.audience?.reach;
  if (reach) {
    if (reach.upper < 50_000) {
      if (eff.targetability > 2) adjustments.push(`targetability capped at 2: reach ≤ ${reach.upper} is too small for Meta delivery to learn`);
      eff.targetability = Math.min(eff.targetability, 2);
    } else if (reach.lower > 50_000_000) {
      if (eff.targetability > 3) adjustments.push('targetability capped at 3: reach > 50M is not a niche handle');
      eff.targetability = Math.min(eff.targetability, 3);
    }
  }
  if (w.adLibraryCheck) {
    const n = w.adLibraryCheck.activeAds;
    const measured = n === 0 ? 5 : n <= 3 ? 4 : n <= 10 ? 3 : n <= 30 ? 2 : 1;
    if (measured !== eff.adWhitespace) adjustments.push(`adWhitespace ${eff.adWhitespace} → ${measured} (ad library: ${n} active ads)`);
    eff.adWhitespace = measured;
  }
  // A flag that says a category is NOT restricted ("Not Meta-restricted") must not gate.
  const flagged = (w.complianceFlags ?? []).filter((f) => RESTRICTED.test(f) && !ADVICE.test(f));
  if (flagged.length) gates.push(`compliance: ${flagged.join('; ')}`);
  if (econ && econ.contribution <= 0) gates.push('economics: negative contribution before ads');

  // Weighted geometric mean over (rating + 0.5)/5.5 so a zero is heavily
  // penalised but not a hard NaN; risk is inverted.
  const parts: Array<[number, number]> = [
    [eff.demand, WEIGHTS.demand],
    [eff.supply, WEIGHTS.supply],
    [eff.adWhitespace, WEIGHTS.adWhitespace],
    [eff.targetability, WEIGHTS.targetability],
    [eff.economics, WEIGHTS.economics],
    [5 - eff.risk, WEIGHTS.risk],
  ];
  const wsum = parts.reduce((s, [, wt]) => s + wt, 0);
  const logMean = parts.reduce((s, [v, wt]) => s + wt * Math.log((v + 0.5) / 5.5), 0) / wsum;
  let score = Math.round(Math.exp(logMean) * 100);
  if (gates.length) score = Math.min(score, 10);
  return { score, effective: eff, gates, adjustments };
}

/**
 * Draft a Meta targeting spec from an audience. Resolved interest ids are
 * used when present; otherwise the spec carries the proxy names under
 * `_unresolved` for resolution via meta_targeting search (type adinterest).
 * Meta caps age at 65 (65 = "65+").
 */
export function draftTargetingSpec(a: Audience): Record<string, unknown> {
  const spec: Record<string, unknown> = {
    geo_locations: { countries: a.countries?.length ? a.countries : ['US'] },
  };
  if (a.ageMin) spec.age_min = Math.max(18, Math.min(65, a.ageMin));
  if (a.ageMax) spec.age_max = Math.max(18, Math.min(65, a.ageMax));
  if (a.metaInterests?.length) {
    spec.flexible_spec = [{ interests: a.metaInterests.map((i) => ({ id: i.id, name: i.name })) }];
  } else if (a.metaInterestProxies?.length) {
    spec._unresolved = { interests: a.metaInterestProxies };
  }
  return spec;
}
