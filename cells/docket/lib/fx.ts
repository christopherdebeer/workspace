/**
 * Exchange rates: ECB reference rates via frankfurter.dev (free, no key; one
 * rate per business day, weekends and holidays resolve to the prior business
 * day). Used to pin an experiment's launch rate and to stamp each observation.
 */
import { validCurrency } from '../shared/fx';

export const FX_SOURCE = 'ECB reference rate (frankfurter.dev)';

/** USD per 1 unit of `from` on `date` (YYYY-MM-DD, default latest). */
export async function usdPerUnit(from: string, date?: string): Promise<{ usdPerUnit: number; rateDate: string; source: string }> {
  if (!validCurrency(from)) throw new Error(`bad currency ${from}`);
  if (from === 'USD') return { usdPerUnit: 1, rateDate: date ?? new Date().toISOString().slice(0, 10), source: 'identity' };
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : 'latest';
  const res = await fetch(`https://api.frankfurter.dev/v1/${day}?from=${from}&to=USD`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`rate lookup failed (${res.status})`);
  const body = (await res.json()) as { date?: string; rates?: { USD?: number } };
  const rate = body.rates?.USD;
  if (typeof rate !== 'number' || !(rate > 0)) throw new Error('rate lookup returned no USD rate');
  return { usdPerUnit: rate, rateDate: body.date ?? day, source: FX_SOURCE };
}
