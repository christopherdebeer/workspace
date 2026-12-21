/**
 * The weather over the meadow: clouds drifting across the sun. The same field is worked out here and on the GPU
 * (shaders.ts: sunlitAt), so the page knows how much sun the middle of the screen has, and the eye can adjust to it.
 *
 * - Clouds: a noise about 7 m across, drifting in the wind of the upper air (its own direction, not the meadow's),
 *   thresholded by how much of the sky is covered; a cloud's shadow has a soft edge, a hand or two across.
 * - Under a cloud the sun is mostly gone (about a seventh of it gets through), and the sky, lit by the cloud, is a
 *   little brighter and cooler.
 * - The eye adjusts: the exposure rises under a cloud over a couple of seconds, and falls again in the sun.
 */
// (the GPU's hash and value noise, shaders.ts hash12 and vnoise)
const fract = (x: number) => x - Math.floor(x);
export function hash12(x: number, y: number) {
  let a = fract(x * .1031), b = fract(y * .1031), c = fract(x * .1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d;
  return fract((a + b) * c);
}
export function vnoise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash12(i, j), b = hash12(i + 1, j), c = hash12(i, j + 1), d = hash12(i + 1, j + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** how much of the sky is covered, by name */
export const WEATHER: Record<string, number> = { clear: 0, fair: .32, cloudy: .55, overcast: 1 };
/** the clouds' drift (noise units a second: about 0.9 m/s), from the upper left to the lower right of the screen, and
 *  where they start (a visit opens in the sun) */
const DRIFT: [number, number] = [.11, -.066], START: [number, number] = [23.9, 13.3], SCALE = .14;
/** where the clouds are at time t: the offset of their noise */
export const cloudsAt = (t: number): [number, number] => [START[0] - DRIFT[0] * t, START[1] - DRIFT[1] * t];
/** how much sun reaches ground point (x, y) (1 full … about 0 under a cloud's middle), the clouds at offset o, the
 *  sky covered `cover` */
export function sunlitAt(x: number, y: number, o: [number, number], cover: number) {
  if (cover <= 0) return 1;
  if (cover >= 1) return 0;
  const qx = x * SCALE + o[0], qy = y * SCALE + o[1];
  const n = vnoise(qx, qy) * .55 + vnoise(qx * 2.1 + 3.7, qy * 2.1 + 3.7) * .3 + vnoise(qx * 4.3 + 9.1, qy * 4.3 + 9.1) * .15;
  const thr = .5 - (cover - .5) * .45;
  return 1 - smooth(thr - .025, thr + .025, n);
}
/** the GLSL of the same (needs HEAD's vnoise) */
export const CLOUDS_GLSL = `
uniform vec4 uCloud;     // the clouds' offset (x, y), how much of the sky is covered, 0
float sunlitAt(vec2 p) {
  float cover = uCloud.z;
  if (cover <= 0.) return 1.;
  if (cover >= 1.) return 0.;
  vec2 q = p * ${SCALE} + uCloud.xy;
  float n = vnoise(q) * .55 + vnoise(q * 2.1 + 3.7) * .3 + vnoise(q * 4.3 + 9.1) * .15;
  float thr = .5 - (cover - .5) * .45;
  return 1. - smoothstep(thr - .025, thr + .025, n);
}
`;
