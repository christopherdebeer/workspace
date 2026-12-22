/**
 * The weather over the meadow: clouds drifting across the sun. The same field is worked out here and on the GPU
 * (shaders.ts: sunlitAt), so the page knows how much sun the middle of the screen has, and the eye can adjust to it.
 *
 * - Clouds: a noise about 7 m across, drifting in the wind of the upper air (its own direction, not the meadow's),
 *   thresholded by how much of the sky is covered; a cloud's shadow has a soft edge, a hand or two across.
 * - Under a cloud the sun is mostly gone (about a tenth of it gets through), and the sky, lit by the cloud, is a
 *   little brighter and cooler.
 * - The eye adjusts: the exposure rises under a cloud over a couple of seconds, and falls again in the sun.
 *
 * And gust fronts: now and then a front of stronger wind sweeps across the meadow downwind, faster than the wind's own
 * eddies (2 m/s), its line wandering. As it passes the plants are pushed over all together (a wave running through
 * them, their paler sides catching the light) and then rock behind it, each at its own pace, as it eases off over a
 * couple of seconds. A front comes along every 7 seconds or so, but some are missing and each is patchy along its
 * length. One can be sent as well (a double tap): it sets off just upwind of the screen.
 */
// (the GPU's hashes and value noise, shaders.ts hash11, hash12 and vnoise; hash11 in single precision)
const f32 = Math.fround, fract = (x: number) => x - Math.floor(x);
export function hash11(p: number) { p = f32(fract(f32(p * .1031))); p = f32(p * f32(p + 33.33)); p = f32(p * f32(p + p)); return fract(p); }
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
/** the clouds' drift (noise units a second: about 0.15 m/s, so a shadow's edge takes the best part of ten seconds to
 *  cross the screen), from the upper left to the lower right of the screen, and where they start (a visit opens in the
 *  sun) */
const DRIFT: [number, number] = [.0183, -.011], START: [number, number] = [23.9, 13.3], SCALE = .14;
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

/** gust fronts: how fast they travel (m/s) and how often one may come (s) */
export const FRONT_C = 2, FRONT_P = 7;
/** how far a front's line is held back (m) at `c` metres across the wind, at time t: it wanders */
export const frontWarp = (c: number, time: number) => 1.1 * Math.sin(c * .29 + time * .043) + .55 * Math.sin(c * .77 - time * .061 + 1.3);
// (a crest as it arrives, then a push easing off)
const frontPush = (t: number) => smooth(0, .3, t) * (.4 * Math.exp(-t * 1.6) + .6 * Math.exp(-t * .5));
/** a gust front's wind at ground point (x, y): [how hard it pushes now (0 …), how hard the last front hit, how long
 *  ago (s)]. `gust`: one sent ([when, where its front set off along the wind (m), how strong]; strength 0: none) */
export function frontsAt(x: number, y: number, time: number, d: [number, number], wind: number, gust: [number, number, number]): [number, number, number] {
  const s = x * d[0] + y * d[1], c = -x * d[1] + y * d[0];
  const warp = frontWarp(c, time);
  const u = time - (s + warp) / FRONT_C, n = Math.floor(u / FRONT_P), tau = u - n * FRONT_P;
  const a = smooth(.1, .5, hash11(n * 7.31 + 2)) * (.35 + .65 * smooth(-.5, .5, Math.sin(c * .45 + n * 2.3) * .6 + Math.sin(c * 1.13 + n * 5.9) * .4)) * wind;
  const r: [number, number, number] = [a * frontPush(tau), a, tau];
  if (gust[2] > 0) {
    const tg = time - gust[0] - (s + warp - gust[1]) / FRONT_C;
    if (tg > 0 && tg < 12) { const pg = gust[2] * frontPush(tg); if (pg > r[0]) { r[1] = gust[2]; r[2] = tg; } r[0] += pg; }
  }
  return r;
}
/** how far the wind has a plant's part at height z moved aside just now (m): shaders.ts sway's rule, less the touch.
 *  `pl`: where it is rooted (x, y), its phase, how stiff */
export function swayAt(pl: ArrayLike<number>, z: number, time: number, d: [number, number], wind: number, gust: [number, number, number]): [number, number] {
  const [x, y, ph, stiff] = [pl[0], pl[1], pl[2], pl[3]], fr = frontsAt(x, y, time, d, wind, gust);
  const qx = x * 1.3 - d[0] * time * .5, qy = y * 1.3 - d[1] * time * .5;
  const g = smooth(.05, 1.1, vnoise(qx, qy) * .6 + vnoise(qx * 2.7 + 7.3, qy * 2.7 + 7.3) * .4), c = (vnoise(qx * 1.1 + 19, qy * 1.1 + 19) - .5) * .8;
  const f = 1.5 / Math.sqrt(stiff) + .7, h = Math.min(1.6, Math.max(0, z / .5)), k = h * h / stiff;
  const along = (.2 + 1.25 * g) * wind, push = fr[0] * 1.5 + fr[1] * smooth(0, .5, fr[2]) * Math.exp(-fr[2] * .8) * Math.sin(fr[2] * f * 1.15) * .28;
  const wx = (d[0] - d[1] * c) * along + d[0] * push, wy = (d[1] + d[0] * c) * along + d[1] * push;
  const o = .72 + .28 * Math.sin(time * f + ph), e = .16 * Math.sin(time * f * 1.63 + ph * 2.1);
  return [(wx * o - wy * e) * k * .055 + Math.sin(time * f * .71 + ph) * k * .0035, (wy * o + wx * e) * k * .055 + Math.cos(time * f * .93 + ph * 1.3) * k * .0035];
}
/** the GLSL of the same (needs HEAD's hash11, uTime, uWind, uWindDir) */
export const FRONTS_GLSL = `
uniform vec4 uGust;      // a gust sent: when (s), where its front set off (metres along the wind), how strong (0: none), 0
float frontPush(float t) { return smoothstep(0., .3, t) * (.4 * exp(-t * 1.6) + .6 * exp(-t * .5)); }
vec3 frontsAt(vec2 p) {
  vec2 d = uWindDir; float s = dot(p, d), c = dot(p, vec2(-d.y, d.x));
  float warp = 1.1 * sin(c * .29 + uTime * .043) + .55 * sin(c * .77 - uTime * .061 + 1.3);
  float u = uTime - (s + warp) / ${FRONT_C.toFixed(1)}, n = floor(u / ${FRONT_P.toFixed(1)}), tau = u - n * ${FRONT_P.toFixed(1)};
  float a = smoothstep(.1, .5, hash11(n * 7.31 + 2.)) * (.35 + .65 * smoothstep(-.5, .5, sin(c * .45 + n * 2.3) * .6 + sin(c * 1.13 + n * 5.9) * .4)) * uWind;
  vec3 r = vec3(a * frontPush(tau), a, tau);
  if (uGust.z > 0.) {
    float tg = uTime - uGust.x - (s + warp - uGust.y) / ${FRONT_C.toFixed(1)};
    if (tg > 0. && tg < 12.) { float pg = uGust.z * frontPush(tg); if (pg > r.x) r.yz = vec2(uGust.z, tg); r.x += pg; }
  }
  return r;
}
`;
