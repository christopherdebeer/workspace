/**
 * What the hour, the cloud and the wind do to what lives in the meadow: when each flower shuts, and when each insect is
 * about. (The light itself is light.ts, the clouds and gusts weather.ts, what the insects do about it life.ts.)
 *
 * - **Flowers:** the golden and the scarlet ones fold their petals up as the sun goes, and part fold them under a sky
 *   all cloud, as poppies, marigolds and pimpernels do. The chamomile lets its white rays hang down round the disc. The
 *   purple stars draw in a little. Cosmos, forget-me-nots and the white sprays stay open. No two heads at the same moment.
 * - **Insects:** butterflies go first, and are few under cloud or in a wind; then the hoverflies, then the honeybees. A
 *   bumblebee, which can warm itself, works on into the dusk.
 */
import { hash11, smooth } from './weather';

const f32 = Math.fround;
/** each flower (cosmos, scarlet, golden, forget-me-not, floret, purple, chamomile): the hour it begins to shut, how
 *  long that takes, how far it goes, and how far under a sky all cloud */
const SHUTS: [number, number, number, number][] = [[30, 1, 0, 0], [18.7, 1.3, 1, .4], [18.5, 1.4, 1, .28], [30, 1, 0, 0], [30, 1, 0, 0], [19.6, 1.5, .4, 0], [19.2, 1.4, 1, .15]];
/** how early or late a head is beside others of its kind (-.5 … .5 of an hour): its own */
export const lateOf = (seed: number) => hash11(f32(f32(seed * 71.3) + 4.1)) - .5;
/** how far shut a head is (0 open … 1), `late`: lateOf its seed */
export function shutOf(sp: number, late: number, hour: number, cover: number) {
  const s = SHUTS[sp]; if (!s || !s[2]) return 0;
  return Math.max(s[2] * smooth(s[0], s[0] + s[1], hour - late), s[3] * smooth(.7, 1, cover) * (1 - .5 * late));
}
/** the GLSL of the same (needs hash11) */
export const DAY_GLSL = `
uniform vec2 uDay;       // the hour, how much of the sky is covered
float shutOf(float sp, float seed) {
  vec4 s = ${SHUTS.map((s, i) => `${i < SHUTS.length - 1 ? `sp < ${i}.5 ? ` : ''}vec4(${s.map((v) => v.toFixed(2)).join(', ')})`).join(' : ')};
  if (s.z == 0.) return 0.;
  float late = hash11(seed * 71.3 + 4.1) - .5;
  return max(s.z * smoothstep(s.x, s.x + s.y, uDay.x - late), s.w * smoothstep(.7, 1., uDay.y) * (1. - .5 * late));
}
`;

/** each insect (bee, bumblebee, hoverfly, and the butterflies as one): when it begins to stop and has stopped; what a
 *  sky all cloud leaves of it; the wind that begins to keep it in, and that keeps it in; how much that leaves */
const HOURS: [number, number, number, number, number, number][] = [[18.8, 20.4, .7, 1.6, 3, .25], [20.2, 21.6, .95, 1.9, 3, .5], [18.4, 20, .5, 1.4, 2.6, 0], [18, 19.6, .25, 1.2, 2.4, 0]];
/** how many of an insect are about (1 all … 0 none), of those there are flowers for */
export function about(kind: number, hour: number, cover: number, wind: number) {
  const [from, to, dull, breeze, gale, left] = HOURS[Math.min(kind, 3)];
  return (1 - smooth(from, to, hour)) * (1 - (1 - dull) * smooth(.6, 1, cover)) * (1 - (1 - left) * smooth(breeze, gale, wind));
}
/** when an insect goes to sleep, if it sleeps out here (`k`: 0 … 1, its own) */
export const bedtime = (kind: number, k: number) => HOURS[Math.min(kind, 3)][1] - .3 + .6 * k;
/** how much warmth is left in the sun at this hour */
export const warmth = (hour: number) => 1 - smooth(19.2, 20.4, hour);
