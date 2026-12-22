/**
 * What the hour, the cloud and the wind do to what lives in the meadow: when each flower shuts, and when each insect is
 * about. (The light itself is light.ts, the clouds and gusts weather.ts, what the insects do about it life.ts.)
 *
 * - **Flowers:** the golden and the scarlet ones fold their petals up as the sun goes, and part fold them under a sky
 *   all cloud, as poppies, marigolds and pimpernels do. The chamomile lets its white rays hang down round the disc. The
 *   purple stars draw in a little. Cosmos, forget-me-nots and the white sprays stay open. In the morning they open
 *   again, the scarlet first, the golden once the sun is well up. No two heads at the same moment.
 * - **Insects:** butterflies go first, and are few under cloud or in a wind; then the hoverflies, then the honeybees. A
 *   bumblebee, which can warm itself, works on into the dusk, and is the first out in the morning; butterflies come last.
 */
import { hash11, smooth } from './weather';

const f32 = Math.fround;
/** each flower (cosmos, scarlet, golden, forget-me-not, floret, purple, chamomile): the hour it begins to shut, how
 *  long that takes, how far it goes, and how far under a sky all cloud; and the hour it begins to open, and how long that takes */
const NEVER: [number, number, number, number] = [30, 1, 0, 0];
const SHUTS = [NEVER, [18.7, 1.3, 1, .4], [18.5, 1.4, 1, .28], NEVER, NEVER, [19.6, 1.5, .4, 0], [19.2, 1.4, 1, .15]];
const OPENS = [[0, 1], [5.6, 1.5], [6.8, 1.9], [0, 1], [0, 1], [5.4, 1.2], [6, 1.6]];
/** how early or late a head is beside others of its kind (-.5 … .5 of an hour): its own */
export const lateOf = (seed: number) => hash11(f32(f32(seed * 71.3) + 4.1)) - .5;
/** how far shut a head is (0 open … 1) at an hour (0 … 24), `late`: lateOf its seed */
export function shutOf(sp: number, late: number, hour: number, cover: number) {
  const s = SHUTS[sp]; if (!s || !s[2]) return 0;
  const o = OPENS[sp];
  return Math.max(s[2] * Math.max(smooth(s[0], s[0] + s[1], hour - late), 1 - smooth(o[0], o[0] + o[1], hour - late)), s[3] * smooth(.7, 1, cover) * (1 - .5 * late));
}
/** the GLSL of the same (needs hash11) */
export const DAY_GLSL = `
uniform vec2 uDay;       // the hour, how much of the sky is covered
float shutOf(float sp, float seed) {
  vec4 s = ${SHUTS.map((s, i) => `${i < SHUTS.length - 1 ? `sp < ${i}.5 ? ` : ''}vec4(${s.map((v) => v.toFixed(2)).join(', ')})`).join(' : ')};
  if (s.z == 0.) return 0.;
  vec2 a = ${OPENS.map((s, i) => `${i < OPENS.length - 1 ? `sp < ${i}.5 ? ` : ''}vec2(${s.map((v) => v.toFixed(2)).join(', ')})`).join(' : ')};
  float late = hash11(seed * 71.3 + 4.1) - .5;
  return max(s.z * max(smoothstep(s.x, s.x + s.y, uDay.x - late), 1. - smoothstep(a.x, a.x + a.y, uDay.x - late)), s.w * smoothstep(.7, 1., uDay.y) * (1. - .5 * late));
}
`;

/** each insect (bee, bumblebee, hoverfly, and the butterflies as one): when it begins to stop and has stopped; when the first are out in the morning, and all of them; what a
 *  sky all cloud leaves of it; the wind that begins to keep it in, and that keeps it in; how much that leaves */
const HOURS: number[][] = [[18.8, 20.4, 6.6, 8.4, .7, 1.6, 3, .25], [20.2, 21.6, 5.1, 6.4, .95, 1.9, 3, .5], [18.4, 20, 7, 8.8, .5, 1.4, 2.6, 0], [18, 19.6, 7.8, 9.4, .25, 1.2, 2.4, 0]];
/** how many of an insect are about (1 all … 0 none), of those there are flowers for */
export function about(kind: number, hour: number, cover: number, wind: number) {
  const [from, to, first, all, dull, breeze, gale, left] = HOURS[Math.min(kind, 3)];
  return (1 - smooth(from, to, hour)) * smooth(first, all, hour) * (1 - (1 - dull) * smooth(.6, 1, cover)) * (1 - (1 - left) * smooth(breeze, gale, wind));
}
/** whether an insect that sleeps out here is asleep (`k`: 0 … 1, its own); a butterfly wakes before the sun has warmed it, and
 *  sits waiting for that */
export const abed = (kind: number, k: number, hour: number) => { const h = HOURS[Math.min(kind, 3)]; return hour > h[1] - .3 + .6 * k || hour < h[2] - .7 + .6 * k; };
/** how much warmth is left in the sun at this hour */
export const warmth = (hour: number) => smooth(6.6, 8.6, hour) * (1 - smooth(19.2, 20.4, hour));
