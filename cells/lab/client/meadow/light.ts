/**
 * The light over the meadow: the time of day, and how the picture is exposed. (How much of the sun gets through is the
 * weather's: weather.ts.)
 *
 * - **Time of day**, in hours: full day until three in the afternoon, golden hour at half past seven, dusk from nine;
 *   between them it goes over smoothly from one to the next. The sun comes down in the quarter of the sky it stands in,
 *   which the flowers are turned to, and its light yellows. At dusk it is below the horizon: what is left is the sky,
 *   and a soft glow from where it went down.
 * - **Exposure**: `key` is what it is metered for. 0, the eye's way: it opens up in a dim light until the leaves can be
 *   seen. 1, for the flowers: they are set right, and what is darker than they are is let fall toward black. `stops`
 *   makes it brighter or darker than that.
 */
export type RGB = [number, number, number];
export interface Light {
  /** toward the sun (unit), its light, and how soft its shadows' edges are (1: a clear day's) */
  dir: RGB; sun: RGB; soft: number;
  /** the sky's light, clear and under cloud, and the light come through and off the leaves */
  sky: RGB; cloud: RGB; leafy: RGB;
  /** what the exposure is multiplied by for so much light, and how much of its rise under a cloud is wanted (none when
   *  there is no sun for the cloud to hide) */
  open: number; adapt: number;
  /** what it is metered for, unless asked: 0 the eye, 1 the flowers */
  key: number;
}
const norm = (v: number[]): RGB => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const DAY: Light = {
  dir: norm([-.42, .5, 1]), sun: [3.3, .92 * 3.3, .77 * 3.3], soft: 1,
  sky: [.44 * .62, .6 * .62, .86 * .62], cloud: [.62 * 1.05, .67 * 1.05, .74 * 1.05], leafy: [.2, .34, .08], open: 1, adapt: 1, key: 0,
};
const GOLDEN: Light = {
  dir: norm([-.42 * 2.4, .5 * 2.4, 1]), sun: [4.6, 2.35, .78], soft: 1.5,
  sky: [.27, .27, .36], cloud: [.62, .54, .5], leafy: [.24, .23, .045], open: 1.3, adapt: .8, key: .3,
};
const DUSK: Light = {
  dir: norm([-.42 * 1.9, .5 * 1.9, 1]), sun: [.34, .3, .42], soft: 3,
  sky: [.15, .21, .4], cloud: [.17, .21, .33], leafy: [.02, .045, .035], open: 3.1, adapt: .1, key: .85,
};
/** the named times, and when they are */
export const TIMES: Record<string, number> = { day: 14, golden: 19.5, dusk: 21 };
const AT: [number, Light][] = [[15, DAY], [19.5, GOLDEN], [21, DUSK]];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: RGB, b: RGB, k: number): RGB => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** the light at this hour */
export function lightAt(hour: number): Light {
  let i = 0; while (i < AT.length - 2 && hour > AT[i + 1][0]) i++;
  const [h0, a] = AT[i], [h1, b] = AT[i + 1], t = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0))), k = t * t * (3 - 2 * t);
  if (k === 0) return a;
  if (k === 1) return b;
  const n = (f: 'soft' | 'open' | 'adapt' | 'key') => mix(a[f], b[f], k), c = (f: 'sun' | 'sky' | 'cloud' | 'leafy') => mix3(a[f], b[f], k);
  return { dir: norm(mix3(a.dir, b.dir, k)), sun: c('sun'), sky: c('sky'), cloud: c('cloud'), leafy: c('leafy'), soft: n('soft'), open: n('open'), adapt: n('adapt'), key: n('key') };
}
/** a time asked for: its name, or an hour (day before 15, dusk after 21) */
export const hourOf = (q: string | null) => q && q in TIMES ? TIMES[q] : q && Number.isFinite(Number(q)) ? Math.max(12, Math.min(22, Number(q))) : TIMES.day;
/** an exposure asked for: `eye`, `flowers`, or so many stops brighter (or, below 0, darker); [key (null: the hour's), stops] */
export const exposureOf = (q: string | null): [number | null, number] =>
  q === 'eye' ? [0, 0] : q === 'flowers' ? [1, 0] : q && Number.isFinite(Number(q)) ? [null, Math.max(-4, Math.min(3, Number(q)))] : [null, 0];
