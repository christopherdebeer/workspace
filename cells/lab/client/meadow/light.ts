/**
 * The light over the meadow: the time of day, and how the picture is exposed. (How much of the sun gets through is the
 * weather's: weather.ts.)
 *
 * - **Time of day**, in hours round the clock. First light is a little after four, blue and rose, before there is a sun.
 *   It comes up to the right about half past five, pale gold, and goes over by way of noon, high and white, to the
 *   quarter of the sky the flowers are turned to, up and to the left. Golden hour is at half past seven, dusk from nine
 *   to ten; then the night, darker and bluer. From each to the next it goes over smoothly.
 * - **A day by itself**: from first light to dark in ten minutes or so, slowest while the light is changing, and the
 *   night gone in a few seconds (`later`).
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
// (first light: no sun yet; day breaking, a rose glow where it will come up; the sun just up; the morning; noon; the dead of night)
const FIRST: Light = {
  dir: norm([.42 * 1.9, .5 * 1.7, 1]), sun: [.42, .29, .36], soft: 3,
  sky: [.17, .21, .37], cloud: [.19, .21, .31], leafy: [.025, .045, .035], open: 2.9, adapt: .1, key: .7,
};
const BREAK: Light = {
  dir: norm([.42 * 2.6, .5 * 2.2, 1]), sun: [.95, .5, .46], soft: 2.6,
  sky: [.2, .235, .39], cloud: [.27, .27, .34], leafy: [.05, .07, .04], open: 2.15, adapt: .3, key: .55,
};
const SUNUP: Light = {
  dir: norm([.42 * 2.5, .5 * 2.2, 1]), sun: [4.2, 2.3, 1.15], soft: 1.7,
  sky: [.29, .32, .44], cloud: [.6, .56, .56], leafy: [.2, .24, .06], open: 1.35, adapt: .7, key: .25,
};
const MORNING: Light = {
  dir: norm([.42 * 1.45, .5 * 1.4, 1]), sun: [3.6, 2.95, 2.15], soft: 1.2,
  sky: [.28, .36, .51], cloud: [.65, .67, .71], leafy: [.2, .32, .075], open: 1.06, adapt: .95, key: .05,
};
const NOON: Light = { ...DAY, dir: norm([.02, .5, 1.1]) };
const NIGHT: Light = {
  dir: norm([0, .5 * 1.5, 1]), sun: [.17, .19, .3], soft: 3,
  sky: [.1, .15, .32], cloud: [.12, .15, .26], leafy: [.012, .03, .028], open: 3.5, adapt: .1, key: .8,
};
/** the named times, and when they are */
export const TIMES: Record<string, number> = { dawn: 5, day: 14, golden: 19.5, dusk: 21 };
const AT: [number, Light][] = [[4.2, FIRST], [5, BREAK], [6.2, SUNUP], [8.6, MORNING], [11.8, NOON], [14, DAY], [15, DAY], [19.5, GOLDEN], [21, DUSK], [22, DUSK], [25, NIGHT], [28.2, FIRST]];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: RGB, b: RGB, k: number): RGB => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** the light at this hour */
export function lightAt(hour: number): Light {
  if (hour < AT[0][0]) hour += 24;
  let i = 0; while (i < AT.length - 2 && hour > AT[i + 1][0]) i++;
  const [h0, a] = AT[i], [h1, b] = AT[i + 1], t = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0))), k = t * t * (3 - 2 * t);
  if (k === 0) return a;
  if (k === 1) return b;
  const n = (f: 'soft' | 'open' | 'adapt' | 'key') => mix(a[f], b[f], k), c = (f: 'sun' | 'sky' | 'cloud' | 'leafy') => mix3(a[f], b[f], k);
  return { dir: norm(mix3(a.dir, b.dir, k)), sun: c('sun'), sky: c('sky'), cloud: c('cloud'), leafy: c('leafy'), soft: n('soft'), open: n('open'), adapt: n('adapt'), key: n('key') };
}
/** the day the hours can be set in: first light, and the last of it */
export const DAWN = 4, DARK = 22;
/** how slowly the day goes by at an hour (1: about half a minute an hour, of a ten-minute day) */
const PACE: [number, number][] = [[0, .06], [3.7, .06], [4.2, 1.5], [7.5, 1.5], [9.5, .6], [16.5, .6], [18, 1.35], [21.3, 1.35], [22.3, .06], [24, .06]];
const paceAt = (h: number) => { let i = 0; while (h > PACE[i + 1][0]) i++; const [a, p] = PACE[i], [b, q] = PACE[i + 1]; return mix(p, q, (h - a) / (b - a)); };
let whole = 0; for (let h = DAWN; h < DARK; h += .01) whole += paceAt(h) * .01;
/** the hour `dt` seconds after `hour`, from DAWN to DARK taking so many minutes (0 … 24, round and round) */
export const later = (hour: number, dt: number, minutes: number) => minutes > 0 ? (hour + dt / (minutes * 60) * whole / paceAt(hour)) % 24 : hour;
/** a time asked for: its name, or an hour */
export const hourOf = (q: string | null) => q && q in TIMES ? TIMES[q] : q && Number.isFinite(Number(q)) ? Math.max(DAWN, Math.min(DARK, Number(q))) : TIMES.day;
/** an exposure asked for: `eye`, `flowers`, or so many stops brighter (or, below 0, darker); [key (null: the hour's), stops] */
export const exposureOf = (q: string | null): [number | null, number] =>
  q === 'eye' ? [0, 0] : q === 'flowers' ? [1, 0] : q && Number.isFinite(Number(q)) ? [null, Math.max(-4, Math.min(3, Number(q)))] : [null, 0];
