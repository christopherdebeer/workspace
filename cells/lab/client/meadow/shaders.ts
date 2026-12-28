/**
 * The meadow's shaders (WebGL2). One shared head: the wind, the sway, and the light.
 *
 * The wind is one field over the ground: a steady push along its direction, with gusts that travel with it (value
 * noise moving downwind) and a little cross-wind. A touch is another (brush.ts): the plants' lean where a finger has
 * been, springing back. A plant bends as one:
 * what is at height z is moved by the wind at the plant's own root, scaled by (z / 0.5 m)² over its stiffness, and it
 * rocks about that push at its own rate. So a head stays on its stem, a leaflet on its sprig, and the ground stays put.
 *
 * Light: a high sun (shadow-mapped), a hemisphere of sky, and the canopy: the deeper in the meadow, the less light
 * reaches it (the dark between the plants). Clouds drift over (weather.ts): under one, little of the sun and more of
 * a greyer sky. Tone: a filmic curve, the blacks lifted a little and greenish, then sRGB.
 */

import { LEAF_MAP, LEAF_SORTS, LEAF_WIDTH_GLSL } from './leaves';
import { BLOOMS_GLSL } from './blooms';
import { DAY_GLSL } from './day';
import { CLOUDS_GLSL, FRONTS_GLSL } from './weather';

export const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform mat4 uVP;
uniform float uTime, uWind, uShadowPass, uPixK;
uniform vec3 uEye, uFwd;    // the camera: where it is, which way it looks (in the sun's pass too)
uniform vec2 uWindDir;
// how much the plants cover the ground here (1 dense … toward 0 bare earth): a texel at each corner of the tiles in
// view, between them as between a tile's corners
uniform sampler2D uCover;
uniform vec4 uCoverO;    // the first tile's corner (x, y), a tile's size, and 0
uniform vec2 uCoverN;    // corners across and up
#ifdef MEADOW_TRACK
uniform sampler2D uTrack;
uniform vec4 uTrackRect;
vec3 trackAt(vec2 p) { return texture(uTrack, (p-uTrackRect.xy)/uTrackRect.zw).rgb; }
#endif
float coverAt(vec2 p) {
  float cover = texture(uCover, ((p - uCoverO.xy) / uCoverO.z + .5) / uCoverN).r;
#ifdef MEADOW_TRACK
  cover *= 1. - .88 * smoothstep(.49,.94,trackAt(p).r);
#endif
  return cover;
}
// (on the way to the plainer meshes, from a little before the camera is high enough for them: each fine vertex moved
// toward where the plainer mesh has it, so they take over with nothing seen to change. 0 fine … 1 as the plain)
uniform float uMorph;
float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
${FRONTS_GLSL}
// the wind at ground point p, its gust fronts fr (frontsAt) with it
vec2 windAt(vec2 p, vec3 fr) {
  vec2 d = uWindDir, q = p * 1.3 - d * uTime * .5;
  float g = smoothstep(.05, 1.1, vnoise(q) * .6 + vnoise(q * 2.7 + 7.3) * .4);
  vec2 c = vec2(-d.y, d.x) * (vnoise(q * 1.1 + 19.) - .5) * .8;
  vec2 w = (d + c) * (.2 + 1.25 * g) * uWind + d * fr.x * 1.5;
  return w;
}
// the meadow's memory of being touched (brush.ts): how far the plants are leant at a root (radians) and how fast
uniform sampler2D uField;
uniform vec3 uFieldO;    // the ground it covers: its corner (x, y) and its size
vec4 fieldAt(vec2 p) { vec2 t = (p - uFieldO.xy) / uFieldO.z; return any(lessThan(t, vec2(0))) || any(greaterThan(t, vec2(1))) ? vec4(0) : texture(uField, t); }
// a plant leant by a touch: about its root, by the field's lean there, softer plants further, the softest a little
// behind it (so a heavy head swings after the stem that carries it)
uniform vec4 uFinger;    // where a finger is brushing now (x, y), its reach, how hard (0: none)
uniform vec4 uPart; uniform float uPartR;    // down among the plants: from the eye to what it looks at, and how wide a way is parted between them
vec3 touched(vec4 pl, float z) {
  if (pl.w > 6.) return vec3(0);   // (rooted in a rock: not leant)
  vec4 f = fieldAt(pl.xy);
  vec2 b = f.xy - f.zw * (.12 / pl.w);
  // (right under the finger, each plant pushed out from it to its rim, from its own root: the grid is coarser)
  vec2 r = pl.xy - uFinger.xy; float d = length(r), R = uFinger.z;
  if (uFinger.w > 0. && d < R * 1.4) {
    vec2 push = r / max(d, 1e-4) * .85 * sqrt(max(1. - d / R, 0.)) * uFinger.w;
    b = mix(b, push, smoothstep(R * 1.4, R * .7, d) * min(uFinger.w * 1.5, 1.));
  }
  if (uPartR > 0.) {
    vec2 ab = uPart.zw - uPart.xy, q = pl.xy - uPart.xy; q -= ab * clamp(dot(q, ab) / max(dot(ab, ab), 1e-8), 0., .85);
    float e = length(q); if (e < uPartR) b += q / max(e, 1e-5) * .9 * sqrt(1. - e / uPartR);
  }
  b *= 1.15 / (.55 + .45 * pl.w);
  // (a finger moves a stem aside by a few centimetres, not over: the lean carries a low part by its angle, a high one
  // only so far, its stem curving; each part keeps its distance from the root)
  float th = min(length(b), 1.3), off = .075 * tanh(sin(th) * z / .075);
  off = min(off, z * .95);
  vec2 dir = b / max(length(b), 1e-5);
  return vec3(dir * off, sqrt(max(z * z - off * off, 0.)) - z);
}
// a flower bent by an insect's weight (life.ts loads): its plant's root (x, y), how far a head half a metre up goes
uniform vec4 uLoad[12]; uniform highp int uLoads;
vec2 loadHere = vec2(0); bool loadKnown = false;   // (looked up once a vertex: it is all of one plant)
vec3 sway(vec4 pl, float z) {
  float h = clamp(z / .5, 0., 1.6), k = h * h / pl.w;
  vec3 fr = frontsAt(pl.xy);
  vec2 w = windAt(pl.xy, fr);
  float f = 1.5 / sqrt(pl.w) + .7, o = sin(uTime * f + pl.z);
  // (behind a gust front each plant rocks at its own pace, dying away)
  w += uWindDir * fr.y * smoothstep(0., .5, fr.z) * exp(-fr.z * .8) * sin(fr.z * f * 1.15) * .28;
  vec2 d = (w * (.72 + .28 * o) + vec2(-w.y, w.x) * .16 * sin(uTime * f * 1.63 + pl.z * 2.1)) * k * .055
         + vec2(sin(uTime * f * .71 + pl.z), cos(uTime * f * .93 + pl.z * 1.3)) * k * .0035;
  if (!loadKnown) { loadKnown = true; for (int i = 0; i < uLoads; i++) { vec2 r = abs(pl.xy - uLoad[i].xy); if (r.x + r.y < 1e-5) loadHere = uLoad[i].zw; } }
  d += loadHere * h * h;
  return vec3(d, -dot(d, d) / (2. * max(z, .02))) + touched(pl, z);
}
vec2 swayTilt(vec4 pl, float z) { return (sway(pl, z + .01).xy - sway(pl, z).xy) / .01; }
// a flower head's age, from its seed: x how open (a few still opening, .45 … .85), y how far past its best (a few: 0 … 1)
vec2 headState(float seed) { float s = hash11(seed * 53.1 + 1.7); return vec2(s < .13 ? .45 + s * 3. : 1., smoothstep(.85, 1., s)); }
${DAY_GLSL}
// how deep in the view a point is (m), and the world metres per pixel there
float deep(vec3 P) { return max(dot(P - uEye, uFwd), .003); }
float pixAt(vec3 P) { return uPixK * deep(P); }
`;

/** the print: light to what the screen shows (a filmic curve, a lens's slight falling off toward the corners) */
const GRADE = `
vec3 grade(vec3 c) {
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = vec3(.0016, .0028, .0017) + c * .996;                  // (the blacks lifted a little, and greenish: a print)
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}
`;
export const LIGHT = CLOUDS_GLSL + GRADE + `
uniform vec3 uSun;
uniform vec3 uSunC, uSkyC, uCloudC, uLeafC;   // the hour's light (light.ts): the sun's, the sky's clear and clouded, the leaves'
uniform float uKey, uSoft;    // what it is exposed for (0 the eye … 1 the flowers); how soft the shadows' edges are
uniform vec4 uHaze;           // tilted: from how deep to how deep the meadow goes over into what is beyond it (0, 0: no), the shade beyond the sun's map; down among the plants, how far off it stands from what it looks at (m; 0: it is not)
uniform sampler2DShadow uShadow;
uniform mat4 uLightVP;
uniform float uExposure, uShadowTexel, uShadowBias;
uniform float uOpen;     // how far out of the plants' shade a surface stands (a rock's: it holds them off)
float shadowAt(vec3 wp, vec3 n) {
  vec4 s = uLightVP * vec4(wp + n * .0012 + uSun * .0015, 1.);
  vec3 c = s.xyz / s.w * .5 + .5;
  if (any(lessThan(c, vec3(0))) || any(greaterThan(c, vec3(1)))) return uHaze.z;
  float t = uShadowTexel * uSoft, z = c.z - uShadowBias, sh = 0.;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) sh += texture(uShadow, vec3(c.xy + vec2(i, j) * t * 1.3, z));
  return sh / 9.;
}
// the light the canopy lets down to height z (where the plants are thin, nearly all of it)
float canopy(vec3 wp) { float k = smoothstep(.0, .5, wp.z); return mix(1., mix(.16, 1., k * (1.5 - .5 * k * k)), coverAt(wp.xy) * (1. - uOpen)); }
uniform vec4 uLens;      // 1 / the frame's width and height (px), then its shape (the longer side over the shorter)
uniform float uLinear;   // 1: give the light itself, to be blurred as light before it is graded (depth of field)
vec3 tonemap(vec3 c) {
  c *= uExposure * (1. - .22 * smoothstep(.55, 1.6, length((gl_FragCoord.xy * uLens.xy * 2. - 1.) * uLens.zw)));
  // (a touch less saturated than the paint: air, glare. The brightest held back, whole, so a white petal in the sun
  // keeps its veins and a pink one its pink; before its edges are smoothed, or the bright side would win them)
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, .97) / (1. + .55 * l);
  // (metered for the flowers: what is darker than a petal in the light falls away toward black, a green first. By its
  // strongest colour, not its brightness, or a blue flower would go with the leaves)
  if (uKey > 0.) { float m = max(max(c.r, c.g * .8), c.b); c *= mix(1., pow(clamp(m / .42, .02, 1.), 1.25), uKey); }
  return uLinear > .5 ? c : grade(c);
}
// down among the plants, what is close in front of the eye is left out, not to stand between it and what it looks at
uniform vec4 uOn;    // (it: its middle, and how far round it is kept in sight)
float opened(vec3 wp) {
  if (uHaze.w <= 0.) return 1.;
  vec3 w = wp - uEye, l = uOn.xyz - uEye; float k = dot(w, l) / dot(l, l);
  float off = length(w - l * k) / max(k, .05);    // (how far from the line of sight, as wide as it would be at the creature)
  float way = smoothstep(uOn.w * .75, uOn.w * 1.35, off);
  return smoothstep(.2, .45, k) * max(way, smoothstep(.72, .86, k));
}
// what is beyond the meadow, along rd, tilted: the far side of it, out of focus, up to the trees, with the sky through them
vec3 beyond(vec3 rd) {
  vec2 a = vec2(atan(rd.x, rd.y), rd.z);
  float g = vnoise(a * vec2(5., 9.) + 3.) * .6 + vnoise(a * vec2(13., 21.) + 8.) * .4, up = smoothstep(-.12, .3, rd.z);
  vec3 light = uSunC * .3 + uSkyC + uLeafC * .4, c = mix(vec3(.018, .042, .014), vec3(.105, .15, .032), smoothstep(.28, .74, g)) * light;
  c = mix(c, vec3(.022, .045, .02) * light, up * .8 * smoothstep(.2, .6, g + up * .3));
  if (uHaze.w > 0.) {
    // (from down there: the soft tops of the far plants, and over them the sky, with clouds)
    float top = .2 + .22 * (vnoise(vec2(a.x * 3., 2.)) - .5) + .1 * (vnoise(vec2(a.x * 11., 5.)) - .5), cl = 0.;
    vec2 q = rd.xy / max(rd.z + .12, .1); cl = smoothstep(.42, .8, vnoise(q * .8 + 3.) * .65 + vnoise(q * 2.1 + 9.) * .35);
    vec3 blue = mix(uSkyC * 1.5 + uSunC * .1, uSkyC * vec3(.8, 1., 1.25), smoothstep(0., .8, rd.z)), sky = mix(blue, uCloudC * 1.1 + uSunC * .22, cl * .75);
    sky += uSunC * (.35 * pow(max(dot(rd, uSun), 0.), 24.) + .1 * pow(max(dot(rd, uSun), 0.), 4.));
    return mix(c * 1.25 + uSkyC * .05, sky, smoothstep(top - .09, top + .1, rd.z));
  }
  // (the sky between the leaves: round soft discs, as a lens makes of points of light far out of focus)
  for (int k = 0; k < 2; k++) {
    vec2 q = a * (k == 0 ? 7. : 11.) + float(k) * 5.3, i = floor(q), d = fract(q) - .5; float h = hash12(i + 2.7);
    d += (vec2(hash12(i + 9.1), hash12(i + 4.3)) - .5) * .3;
    float R = .16 + .16 * hash12(i + 6.6);
    c += (uSunC * .07 + uSkyC * .5) * step(.62, h) * smoothstep(R, R * .86, length(d)) * smoothstep(-.06, .12, rd.z) * (.3 + h * .5);
  }
  return c;
}
// gloss: a waxy sheen; trans: light through a thin leaf or petal
// The light in a meadow is mostly light that has been through or off leaves: a shadow cast by a leaf is lit green by
// the light coming through it, and deep in the plants the light is green, bounced between them. A thin leaf or petal
// lit from behind glows with its own colour.
// petal: a petal is thinner than a leaf, and what shades it is mostly another petal: a good part of the sun comes through
// that, and some of the light off the sunlit green below comes up through this one, so in the shade it is soft, not slate
bool lying = false;    // (the soil: its lumps have no other side to see, and are flat to the sun's map)
vec3 shade(vec3 alb, vec3 n, vec3 wp, float gloss, float trans, float petal) {
  vec3 V = normalize(uEye - wp);
  if (dot(n, V) < 0. && !lying) n = -n;
  // (a thin leaf seen from its dark side is lit through: what counts is what shades its other side, not itself)
  float nl = dot(n, uSun), sh = shadowAt(wp, lying ? vec3(0, 0, 1) : uHaze.w > 0. && nl < 0. && trans > .3 ? -n : n), ao = canopy(wp);
  // (under a cloud, its shadow cast along the sun: a tenth of the sun gets through, and the sky, lit by the cloud,
  // is brighter, greyer)
  float sunny = sunlitAt(wp.xy - uSun.xy / uSun.z * wp.z);
  vec3 sun = uSunC * mix(.1, 1., sunny), sky = mix(uCloudC, uSkyC, sunny);
  vec3 leafy = uLeafC * mix(.45, 1., sunny);
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(n, H), 0.), 36.) * gloss, fres = pow(1. - max(dot(n, V), 0.), 4.) * .15;
  vec3 through = sun * mix(leafy * .2, vec3(.14, .142, .148), petal);   // (sunlight that has come through one leaf, or petal)
  vec3 direct = sun * sh + through * (1. - sh);
  float wrap = max(nl + .25, 0.) / 1.25;                  // (a thin, soft thing lit a little round its edge)
  vec3 lit = alb * (sky * (.55 + .45 * n.z) * ao
                  + direct * (mix(max(nl, 0.), wrap, trans * .3) * mix(.35, 1., ao))
                  + leafy * .42 * (1. - ao) * mix(.6, 1., n.z * .5 + .5));   // (bounced between the plants)
  if (uHaze.w > 0.) lit += alb * sun * vec3(.5, .62, .2) * max(-nl, 0.) * trans * sh * mix(.4, 1., ao);
  lit += alb * alb * sun * max(-nl, 0.) * trans * 1.2 * sh * mix(.3, 1., ao);   // (lit from behind: its colour, deeper)
  lit += alb * (sky * .3 + leafy * .35) * petal * trans * ao;
  lit += sun * spec * sh * ao * .22 + sky * fres * ao;
  if (uHaze.y > 0.) lit = mix(lit, beyond(-V), smoothstep(uHaze.x, uHaze.y, deep(wp)));
  return lit;
}
vec3 shade(vec3 alb, vec3 n, vec3 wp, float gloss, float trans) { return shade(alb, n, wp, gloss, trans, 0.); }
`;

/** blades: grass, needles, stems. a quadratic curve, a strip of 7 segments */
export const BLADE_VS = HEAD + `
in vec2 aV;      // x: along (0 … 1), y: across (-1 … 1)
in vec4 aR, aM, aT, aC, aP;
out vec3 vW, vN, vT, vCol; out float vS, vSide, vSeed, vAlpha, vGust; flat out float vKind;
vec3 along(float s) { vec3 P = (1. - s) * (1. - s) * aR.xyz + 2. * s * (1. - s) * aM.xyz + s * s * aT.xyz; return P + sway(aP, P.z); }
void main() {
  float s = aV.x, kind = aM.w;
  vec3 R = aR.xyz, M = aM.xyz, T = aT.xyz;
  vec3 P = along(s);
  vec3 tg = 2. * (1. - s) * (M - R) + 2. * s * (T - M);
  // (the plain strip has 3 segments: between its knots it is straight)
  if (uMorph > 0.) { float c = s * 3., c0 = min(floor(c + 1e-4), 2.); P = mix(P, mix(along(c0 / 3.), along((c0 + 1.) / 3.), c - c0), uMorph); }
  tg = normalize(tg + vec3(swayTilt(aP, P.z), 0.) * tg.z + 1e-6);
  vec3 side = cross(tg, vec3(0, 0, 1));
  side = length(side) < 1e-3 ? vec3(1, 0, 0) : normalize(side);
  // (a blade of grass twists a little along its length, its own way)
  if (kind < .5) { float tw = (fract(aT.w * 7.3) - .5) * 2.6 * s; side = side * cos(tw) + cross(side, tg) * sin(tw); }
  float taper = kind < .5 ? 1. - pow(s, 1.6) * .96 : kind < 1.5 ? 1.3 - .75 * s + .12 * s * s : 1. - s * s * .9;
  float w = aR.w * taper, px = pixAt(P) * .8;
  // (a blade thinner than a pixel is drawn a pixel wide and that much fainter: its coverage)
  vAlpha = clamp(w / px, .15, 1.);
  P += side * aV.y * max(w, px) * .5;
  vec3 n = normalize(cross(side, tg));
  if (n.z < 0.) n = -n;
  if (kind > .5 && kind < 1.5) n = normalize(n * sqrt(1. - aV.y * aV.y * .85) + side * aV.y * .9);
  // (a gust front bending it over: its paler side, and the light on it, show, more the higher up)
  vGust = frontsAt(aP.xy).x * smoothstep(.0, .2, P.z) / sqrt(aP.w);
  vW = P; vN = n; vT = side; vCol = aC.rgb; vS = s; vSide = aV.y; vSeed = aT.w; vKind = kind;
  gl_Position = uVP * vec4(P, 1.);
}`;

export const BLADE_FS = HEAD + LIGHT + `
in vec3 vW, vN, vT, vCol; in float vS, vSide, vSeed, vAlpha, vGust; flat in float vKind;
out vec4 o;
void main() {
  if (uShadowPass > .5) { if (vAlpha < .45) discard; o = vec4(1); return; }
  float open1 = opened(vW); if (open1 < .02) discard;
  vec3 alb = vCol;
  vec3 n = normalize(vN);
  if (vKind < .5) {
    // (folded along its middle, each half taking the light its own way; ribbed; paler at its foot, some dried from the
    // tip, a few right through)
    float wide = 2. / max(fwidth(vSide), 1e-3), near = smoothstep(3., 10., wide), h = fract(vSeed * 13.7), dry = h > .9 ? 1. : 0.;
    n = normalize(n - vT * (clamp(vSide * 3., -1., 1.) * .42 - sin(vSide * 15.) * .16 * smoothstep(12., 30., wide)) * near);
    alb *= mix(1., mix(1.3, .92, smoothstep(0., .16, abs(vSide))), near) * mix(1., .9 + .2 * smoothstep(-.6, .6, sin(vSide * 15.)), smoothstep(12., 30., wide));
    alb = mix(alb, vec3(.36, .29, .11), max(dry * .85, smoothstep(.72, 1., vS) * step(.55, h) * .75));
    alb = mix(alb * mix(.55, 1., smoothstep(0., .4, vS)), vec3(.2, .22, .08), .35 * (1. - smoothstep(0., .22, vS)));
  } else if (vKind > 1.5) alb *= mix(.8, 1.15, vS);
  else {
    // (a stem: darker toward its foot, and on some plants flushed red there; paler and fresher at the top; ribbed and a
    // little mottled, seen close, and downy at its edges, where the light catches)
    float wide = 2. / max(fwidth(vSide), 1e-3), h = fract(vSeed * 13.7);
    alb *= mix(.62, 1.22, smoothstep(0., .9, vS)) * (.86 + .28 * vnoise(vec2(vS * 23., vSeed * 91.)));
    alb = mix(alb, vec3(.2, .06, .05), smoothstep(.5, 1., h) * .42 * (1. - smoothstep(.05, .75, vS)));
    alb *= 1. + (.16 * sin(vSide * 11. + vSeed * 40.)) * smoothstep(5., 14., wide);
    alb = mix(alb, alb * 1.3 + vec3(.05, .06, .035), pow(abs(vSide), 5.) * .7 * smoothstep(3., 9., wide));
  }
  alb = mix(alb, alb * 1.5 + vec3(.03, .04, .02), clamp(vGust, 0., 1.) * .6);
  vec3 c = shade(alb, n, vW, vKind > .5 && vKind < 1.5 ? .2 : .6, .6);
  o = vec4(tonemap(c), vAlpha * open1);
}`;

/** leaves: a bent card, 4 × 3 cells, its outline and veins drawn here */
export const LEAF_VS = HEAD + LEAF_WIDTH_GLSL + `
in vec2 aV;      // x: along (0 … 1), y: across (-.5 … .5)
in vec4 aA, aB, aC, aP;
out vec3 vW, vN, vT1, vT2, vCol; out vec2 vUV; out float vGust; flat out float vKind; flat out float vSeed; flat out vec2 vPlant;
// (no two from one map quite alike: how wide it is, how far it bends to one side, how much it twists)
vec3 its;
// the leaf's surface at mesh point q, before the wind
vec3 leafAt(vec2 q, vec3 f, vec3 rt, vec3 up, float kind) {
  float u = kind > .5 && kind < 1.5 ? q.x - .5 : q.x, v = q.y * leafWidth(kind) * its.x;
  float rr = kind > .5 && kind < 1.5 ? length(vec2(u, v)) : u;
  return aA.xyz + (f * u + rt * (v + its.y * u * u) + up * (-aB.z * rr * rr + aB.w * abs(v) + its.z * u * v)) * aB.y;
}
vec3 leafSway(vec3 P) { return P + sway(aP, P.z); }
void main() {
  float kind = floor(aC.w), az = aA.w, el = aB.x, len = aB.y, curl = aB.z, fold = aB.w;
  vec3 f = vec3(cos(az) * cos(el), sin(az) * cos(el), sin(el));
  vec3 rt = normalize(cross(f, vec3(0, 0, 1))), up = cross(rt, f);
  float sd = fract(aC.w), round = kind < .5 || (kind > .5 && kind < 1.5) || (kind > 4.5 && kind < 5.5) ? 1. : 0.;
  its = vec3(mix(.76, .86, round) + mix(.48, .28, round) * hash11(sd * 311. + kind), (hash11(sd * 127. + 3.) - .5) * mix(.62, .12, round), (hash11(sd * 211. + 6.) - .5) * mix(1.5, .5, round));
  float u = kind > .5 && kind < 1.5 ? aV.x - .5 : aV.x, v = aV.y * leafWidth(kind) * its.x;
  vec3 P = leafAt(aV, f, rt, up, kind);
  float dA = -2. * curl * u + its.z * v, dC = fold * sign(v) + its.z * u - (kind > .5 && kind < 1.5 ? 2. * curl * v : 0.);
  vec3 n = normalize(up - f * dA - rt * dC);
  vec2 t = swayTilt(aP, P.z);
  P = leafSway(P);
  // (the plain card is 2 × 1 cells, each cut corner to corner: where it would have this point)
  if (uMorph > 0.) {
    float cu = aV.x * 2., ci = min(floor(cu + 1e-4), 1.), fu = cu - ci, fv = aV.y + .5, x0 = ci * .5;
    vec3 A = leafSway(leafAt(vec2(x0, -.5), f, rt, up, kind)), C = leafSway(leafAt(vec2(x0 + .5, .5), f, rt, up, kind));
    vec3 Pc = fu >= fv ? A * (1. - fu) + leafSway(leafAt(vec2(x0 + .5, -.5), f, rt, up, kind)) * (fu - fv) + C * fv
                       : A * (1. - fv) + C * fu + leafSway(leafAt(vec2(x0, .5), f, rt, up, kind)) * (fv - fu);
    P = mix(P, Pc, uMorph);
  }
  vGust = frontsAt(aP.xy).x * smoothstep(.0, .15, P.z) / sqrt(aP.w);
  vW = P; vN = n; vPlant = vec2(hash12(floor(aP.xy * 4096.)), vnoise(aP.xy * 2.3 + 40.)); vT1 = normalize(f + up * dA + rt * 2. * its.y * u); vT2 = cross(vT1, n); vCol = aC.rgb; vUV = aV; vKind = kind; vSeed = fract(aC.w);
  gl_Position = uVP * vec4(P, 1.);
}`;

export const LEAF_FS = HEAD + LIGHT + `
uniform mediump sampler2DArray uLeafA, uLeafB;   // (leaves.ts)
in vec3 vW, vN, vT1, vT2, vCol; in vec2 vUV; in float vGust; flat in float vKind; flat in float vSeed; flat in vec2 vPlant;   // (vPlant: the plant's own luck, and its patch's)
out vec4 o;
void main() {
  // (which leaf it is: one of its kind's two, or its mirror image; and its own luck)
  float h1 = hash11(vSeed * 91.7 + vKind), h2 = hash11(vSeed * 57.3 + 4.), h3 = hash11(vSeed * 173.1 + 9.), flip = h1 < .5 ? -1. : 1.;
  vec3 at = vec3(vUV.x, vUV.y * flip + .5, vKind * ${LEAF_SORTS}. + floor(h2 * ${LEAF_SORTS}.));
  vec4 A = texture(uLeafA, at);
  // (its outline, close; too far off to have one, how much of it is there)
  vec2 px = fwidth(at.xy) * vec2(${LEAF_MAP[0]}., ${LEAF_MAP[1]}.); float far = smoothstep(1.2, 3., max(px.x, px.y));
  float a = A.a;
  if (h3 > .9 && vKind != 3. && vKind < 5.5) {   // (one in ten or so nibbled)
    // (from its edge in: bites run together)
    vec2 c = vec2(.3 + .5 * h2, flip * (.36 + .1 * hash11(vSeed * 31.))); a = min(a, .5 + (length((vUV - c) * vec2(1., .85)) - .06 - .12 * hash11(vSeed * 71.) + .07 * (vnoise(vUV * 17. + vSeed * 50.) - .5)) * 8.);
  }
  float alpha = mix(clamp((a - .5) / max(fwidth(a), 1e-3) + .5, 0., 1.), min(A.b, smoothstep(.2, .5, a) + step(5.5, vKind)), far);
  if (uShadowPass > .5) { if (alpha < .5) discard; o = vec4(1); return; }
  alpha *= opened(vW);
  if (alpha < .02) discard;
  vec4 B = texture(uLeafB, at); vec2 sl = (A.xy * 2. - 1.) * vec2(1., flip);
  vec3 alb = vCol * (.62 + .76 * B.b) * (.82 + .36 * h2);
  alb = mix(alb, alb * 1.25 + vec3(.03, .05, .012), B.r * .75);                  // (veins paler)
  // (the clover's arch, the same on every leaf of a plant and much alike through a patch, which is mostly one plant
  // creeping: bold in a few, faint in more, none in about half, and high or low on the leaflet; the dandelion's rib,
  // flushed at its foot)
  float bold = .6, mk = B.g;
  if (vKind < .5) {
    vec2 g = vec2((vPlant.x - .5) * .26, 0.); mk = textureGrad(uLeafB, at + vec3(g, 0.), dFdx(at.xy), dFdy(at.xy)).g * smoothstep(0., .12, B.a);
    bold = smoothstep(.45, .8, vPlant.y * .75 + vPlant.x * .35) * (.35 + .4 * vPlant.x);
  }
  alb = mix(alb, vKind > 3.5 && vKind < 4.5 ? mix(vec3(.3, .1, .07), vec3(.36, .42, .16), smoothstep(.05, .5, vUV.x)) : alb * .5 + vec3(.13, .22, .1), mk * bold);
  // (growing old: from the tip, or from one side, in blotches between the veins, which keep their green longest; the
  // furthest gone yellow right through, and browning where it began)
  if (vKind < 5.5 && h1 > .9) {
    float old = (h1 - .9) * 10., way = (h2 - .5) * 3.6; vec2 p = vec2(vUV.x - .5, vUV.y * flip);
    float d = dot(p, vec2(cos(way), sin(way))) + (vnoise(p * 7. + vSeed * 60.) - .5) * .55 + (B.b - .5) * .7 + (1. - B.a) * .12 - B.r * .22, at_ = .62 - 1.25 * old;
    alb = mix(alb, mix(vec3(.3, .31, .05), vec3(.36, .31, .07), h3) * (.55 + .8 * B.b), smoothstep(at_, at_ + .3, d) * .85);
    alb = mix(alb, vec3(.15, .085, .035) * (.6 + .8 * B.b), smoothstep(at_ + .5, at_ + .72, d) * .85);
  }
  alb = mix(alb, alb * 1.4 + vec3(.035, .045, .03), clamp(vGust, 0., 1.) * .55);   // (turned over by a gust: the underside)
  vec3 n = normalize(normalize(vN) - vT1 * sl.x * 1.15 - vT2 * sl.y * 1.15);
  vec3 c = shade(alb, n, vW, vKind > 2.5 && vKind < 3.5 ? 1.1 : (vKind > .5 && vKind < 1.5) || (vKind > 4.5 && vKind < 5.5) ? .3 : .7, .7);
  o = vec4(tonemap(c), alpha);
}`;

/** flowers: a disc (a 5 × 5 grid, cupped), drawn petal by petal */
/** the flower heads' petals, shared by the card that draws a small head and the petals that draw a near one */
export const PETAL_GLSL = `
// (a head near enough to be uPetalPx pixels across, of a kind big enough, is drawn with its own petals; uLodPx: the
// main camera's metres per pixel a metre away, in both passes. Higher up it takes more pixels, so fewer are drawn so,
// each head going over to its card at its own height as the camera rises: none all at once)
uniform float uLodPx, uPetalPx;
bool petalled(float sp, float size, vec3 P) { return (sp < 2.5 || sp > 4.5) && 2. * size / (uLodPx * deep(P)) >= uPetalPx; }
// species: how many petals, their shape, half-width, the disc's radius, layers of petals (head radii)
void speciesOf(float sp, out float n, out float shape, out float W, out float D, out float layers) {
  n = 8.; shape = 0.; W = .33; D = .19; layers = 1.;
  if (sp > .5 && sp < 1.5) { n = 6.; shape = 1.; W = .36; D = .2; }
  else if (sp > 1.5 && sp < 2.5) { n = 15.; shape = 2.; W = .135; D = .3; layers = 2.; }
  else if (sp > 2.5 && sp < 3.5) { n = 5.; shape = 1.; W = .38; D = .2; }
  else if (sp > 3.5 && sp < 4.5) { n = 5.; shape = 1.; W = .36; D = .22; }
  else if (sp > 4.5 && sp < 5.5) { n = 5.; shape = 3.; W = .34; D = .13; }
  else if (sp > 5.5) { n = 13.; shape = 2.; W = .12; D = .34; }
}
// petal shapes: 0 obovate with a toothed tip, 1 round, 2 strap, 3 pointed
float petalD(float along, float across, float L, float W, float shape, float tv) {
  float t = clamp(along / L, 0., 1.), d;
  if (shape < .5) {
    // a wedge from a narrow base, widest near the tip, the tip cut in three teeth
    float w = (W * pow(t, .85) * sqrt(max(1. - pow(t, 9.), 0.)) + .015) * (1. + .035 * sin(t * 19. + tv * 40.));
    float x = across / W;
    d = max(abs(across) - w, along - (L - (.05 + .05 * tv) * (.5 - .5 * cos(x * 9.4 + .3 * sin(tv * 17.))) - .012 * (.5 - .5 * cos(x * 18.8))));
  } else if (shape < 1.5) d = length(vec2(along - .56 * L, across)) - W;
  else if (shape < 2.5) {
    float w = W * smoothstep(-.02, .3, t) * sqrt(max(1. - pow(t, 10.), 0.));
    d = max(abs(across) - w, along - (L - .05 * (.5 - .5 * cos(across / W * 9.4))));
  } else {
    float w = W * pow(max(sin(3.14159 * t), 0.), .65) * (1. - .25 * t);
    d = max(abs(across) - w, along - L);
  }
  return max(d, -along + .02);
}
// a bite out of the odd petal's edge, more as it ages
float bite(float d, float along, float across, float L, float w, float id, vec2 age) {
  float hb = hash11(id * 8.3);
  if (hb < .07 + .3 * age.y) { float s = hb > (.035 + .15 * age.y) ? 1. : -1.; d = max(d, w * (.22 + .25 * hash11(id * 5.7)) - length(vec2(along - L * (.4 + .45 * hash11(id * 6.1)), across - s * w * .95))); }
  return d;
}
// petal k of a head (0 … n × layers - 1): its id, the angle it points at, length, half-width, order (where petals
// overlap the higher lies on top), layer; false if it has fallen. (No head is quite regular: one side's petals a little
// longer than the other's)
bool petalOf(float k, float sp, float seed, out float id, out float phi, out float L, out float w, out float ord, out float l) {
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  l = floor(k / n);
  float kk = k - l * n, sector = 6.2831853 / n, rot = l * sector * .5, sc = 1. - l * .12;
  vec2 age = headState(seed);
  float lop = hash11(seed * 31.) * 6.2831853, lopK = .05 + .1 * hash11(seed * 37.);
  id = kk + l * 31. + seed * 97.;
  float jit = (hash11(id) - .5) * .42 * sector;
  L = (1. - .26 * hash11(id * 1.7 + 3.)) * sc * (1. + lopK * cos(kk * sector - lop)) * age.x * (1. - age.y * .3 * hash11(id * 2.9));
  w = W * (.82 + .36 * hash11(id * 2.3));
  phi = kk * sector + jit - rot;
  ord = hash11(id * 3.7) + (layers > 1.5 ? (1. - l) : 0.);
  return !(l >= layers || (hash11(id * 6.7) < age.y * .3 && n < 10.));
}
// the petals near head point p (radius r, angle a): for each, how far outside it p is (negative: inside), its order,
// where p is along it (0 base … 1 tip) and across it (in its half-widths), its id, the angle it points at. How many
int petalField(vec2 p, float r, float a, float sp, float seed, out float dist[6], out float ord[6], out float ts[6], out float cs[6], out float ids[6], out float ph[6]) {
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  vec2 age = headState(seed);
  // (their order: petalOf's, as the modelled ones lie; the front row over the back)
  float sector = 6.2831853 / n; int m = 0;
  for (float l = 0.; l < 2.; l++) {
    if (l >= layers) break;
    float k0 = floor((a + l * sector * .5) / sector + .5);
    for (float j = -1.; j <= 1.; j++) {
      float id, phi, L, w, o, ll;
      bool here = petalOf(mod(k0 + j, n) + l * n, sp, seed, id, phi, L, w, o, ll);
      float da = a - phi, along = r * cos(da), across = r * sin(da);
      float d = here ? bite(petalD(along, across, L, w, shape, hash11(id * 4.9)), along, across, L, w, id, age) : 1.;
      dist[m] = d; ord[m] = o; ts[m] = along / L; cs[m] = across / w; ids[m] = id; ph[m] = phi; m++;
    }
  }
  return m;
}
// a head's cup (how its petals rise, × r²: a head still opening rises round it), and how high its disc is domed
float cupOf(float sp, float seed) {
  // (no two heads open quite alike: some shallow bowls, some flat, a few turned back)
  float cup = sp < .5 ? .16 : sp < 1.5 ? .25 : sp < 2.5 ? .05 : sp > 5.5 ? -.08 : .15;
  return cup + (hash11(seed * 23.3) - .5) * (sp < 1.5 ? .3 : .16) + (1. - headState(seed).x) * .9;
}
// how steeply a petal rises from the head's plane (its own angle: whichever lies higher in the order rises more, so
// where two overlap one is clear of the other), and how far it is rolled about its length
vec2 pitchOf(float id, float sp) {
  float k = sp < .5 ? .62 : sp < 1.5 ? .5 : sp < 2.5 ? .3 : sp > 5.5 ? .34 : .4;
  return vec2((hash11(id * 3.7) - .5) * k, (hash11(id * 7.3) - .5) * (sp < .5 ? .5 : .4));
}
// a near petal as its head shuts: folded up about its foot (the chamomile's, down), more toward its tip, and wrapped
// round the ones within. p: along, across, up (head radii)
vec3 folded(vec3 p, float sp, float D, float shut, float L, float id) {
  if (shut <= 0.) return p;
  float foot = D * .75, t = clamp((p.x - foot) / L, 0., 1.), k = hash11(id * 9.1) - .5;
  float a = shut * (sp > 5.5 ? -(.95 + .4 * t + .3 * k) : 1.12 + .42 * t + .16 * k), c = cos(a), s = sin(a), u = p.x - foot, z = p.z * (1. - .6 * shut);
  return vec3(foot + u * c - z * s - shut * p.y * p.y * (sp > 5.5 ? .3 : 1.3), p.y * (1. - .12 * shut), u * s + z * c);
}
// a near petal's own shape: how high its surface is over the head's plane at s along it, c across (head radii). A
// shallow saucer of cosmos, their broad petals rippling; a scarlet's crumpled bowl; golden rays arching over at the
// tips; chamomile's turned down; a purple star. Edges rolled up a little, each petal tilted its own way, stacked in
// their order; drooping past their best
float petalZ(float s, float c, float L, float w, float id, float ord, float sp, vec2 age, float cup) {
  float t = s / L, x = c / w, r2 = s * s + c * c;
  float droop = age.y * (.4 + .9 * hash11(id * 2.9)); vec2 pitch = pitchOf(id, sp);
  float curl = .05, over = -.03, wave = .01, z0 = 0., twist = (hash11(id * 9.7) - .5) * .16;
  if (sp < .5) { curl = .07; over = .07; wave = .035; z0 = .05 * abs(x) * w * smoothstep(.05, .5, t); }   // (and a shallow crease down the middle)
  else if (sp < 1.5) { curl = .12; over = -.04; wave = .03; }
  else if (sp < 2.5) { curl = -.05; over = .14; wave = .006; }
  else if (sp > 5.5) { curl = -.04; over = .3; wave = 0.; }
  // (each at its own angle, the ones higher in the order from a little higher at their base; a second row wholly under
  // the first)
  float z = cup * r2 + pitch.x * s + pitch.x * .12 - pitch.y * c * smoothstep(0., .25, t) - (ord < 0. ? .05 + .14 * t : 0.);
  z += (curl + (hash11(id * 4.3) - .6) * (sp < .5 ? .34 : .2)) * x * x * smoothstep(0., .6, t) * w * 2.;
  z -= (over + (sp < .5 ? .2 : .1) * hash11(id * 5.9)) * t * t * t * L;
  z += (wave * sin(x * 2.2 + t * 5. + id) + twist * x * w) * smoothstep(.45, 1., t);
  z -= droop * .35 * t * t;
  return z + z0;
}
// the disc: domed (chamomile's high), standing a little proud of the petals round it
float discZ(float r, float sp, float D, float cup) {
  float dome = sp < .5 ? .35 : sp < 1.5 ? .3 : sp < 2.5 ? .4 : sp > 5.5 ? .75 : .2, q = clamp(r / D, 0., 1.);
  return cup * r * r + .05 + dome * D * pow(1. - q * q, sp > 5.5 ? .7 : 1.);
}
// the outline's half-width at s along a petal (head radii), from its shape (petalD's), and how far along it reaches
float petalHalf(float s, float L, float W, float shape) {
  float t = s / L;
  if (shape < .5) return W * pow(clamp(t, 0., 1.), .85) * sqrt(max(1. - pow(clamp(t, 0., 1.), 9.), 0.)) + .015;
  if (shape < 1.5) { float u = s - .56 * L; return u < 0. ? W : sqrt(max(W * W - u * u, 0.)); }   // (as wide as it gets, back to the base: the round outline turns too quickly there for a straight edge)
  if (shape < 2.5) return W * smoothstep(-.02, .3, t) * sqrt(max(1. - pow(clamp(t, 0., 1.), 10.), 0.));
  return W * pow(max(sin(3.14159 * clamp(t, 0., 1.)), 0.), .65) * (1. - .25 * t);
}
float petalReach(float L, float W, float shape) { return shape > .5 && shape < 1.5 ? .56 * L + W : L * 1.06; }
`;

/** how a petal and a disc look, at a point on them: read from their maps (blooms.ts), coloured, aged */
export const LOOKS_GLSL = BLOOMS_GLSL + `
// how far into the shade of the petals lying on it this one is
float contactOf(int k, float dist[6], float ord[6], int m) {
  float c = 1.;
  for (int i = 0; i < 6; i++) { if (i >= m || i == k) continue; if (ord[i] > ord[k] && dist[i] > 0.) c = min(c, smoothstep(-.03, .2, dist[i])); }
  return c;
}
// a petal's look: bt along it (0 at its base, 1 at its tip), bc across (-1 … 1), dx and dy how those change from pixel
// to pixel; r how far from the head's middle (radii); bk its id. Gives its slope (along, across), its colour, how thin
// it is
void petalLook(float bt, float bc, vec2 dx, vec2 dy, float r, float bk, float contact, float sp, float D, vec2 age, out vec2 slope, out vec3 alb, out float thin) {
    float flip; vec3 at = petalAt(bt, bc, sp, bk, flip);
    vec2 k = vec2(1. / 1.12, flip / 2.3);
    vec4 A = textureGrad(uPetalA, at, dx * k, dy * k), B = textureGrad(uPetalB, at, dx * k, dy * k);
    slope = (A.xy * 2. - 1.) * vec2(1., flip);
    float tone = B.r * 2., deep = B.g, pale = B.b; thin = B.a;
    vec3 col = vCol * (.82 + .3 * hash11(bk * 5.1));
    float white = smoothstep(.6, .85, min(col.r, min(col.g, col.b)));
    // (the deeper hue each kind runs to at its base and along its veins, and the paler at its rim)
    vec3 dk = col * col * 1.25, lt = mix(col, vec3(1., .97, .92), .22);
    if (sp < .5) dk = mix(col * vec3(.72, .3, .5), vec3(.62, .66, .4), white);              // cosmos: a crimson eye (a white one's greenish)
    else if (sp < 1.5) { dk = mix(col * vec3(.55, .25, .25), vec3(.02, .008, .012), smoothstep(.34, .2, bt)); lt = mix(col, vec3(1., .45, .25), .25); }   // scarlet: a black blotch
    else if (sp < 2.5) { dk = col * vec3(.9, .5, .22); lt = mix(col, vec3(1., .86, .4), .35); }   // golden: orange to the base
    else if (sp < 3.5) { dk = mix(col * col * 1.4, vec3(.85, .86, .9), smoothstep(.3, .2, bt)); lt = mix(col, vec3(.6, .75, 1.), .25); }
    else if (sp < 4.5) dk = vec3(.62, .68, .42);
    else if (sp < 5.5) { dk = mix(col * vec3(.6, .45, .75), vec3(.8, .74, .92), smoothstep(.3, .08, bt)); lt = mix(col, vec3(.72, .6, 1.), .3); }   // purple: a pale throat
    else dk = vec3(.66, .68, .42);
    alb = mix(mix(col, dk, deep * mix(1., .55, white)), lt, pale) * tone;
    // (a white petal is not paper-white: it is thin, and lets much of the light through)
    // (shaded by the petal over it, the light there has come through that one: deeper, not greyer)
    alb *= mix(1., .84, white) * mix(mix(vec3(.27), col / max(max(col.r, col.g), max(col.b, .05)), .24), vec3(1.), contact);
    alb *= mix(.55, 1., smoothstep(D * .9, D + .22, r));   // in the disc's shade
    // (past its best: paler, papery, browning from the tips and edges, first along its veins; opening, a deeper colour)
    float lum = dot(alb, vec3(.3, .59, .11));
    alb = mix(alb, vec3(lum) * vec3(1.05, .97, .82), age.y * .45);
    alb = mix(alb, vec3(.3, .2, .09) * (.6 + .5 * tone), age.y * smoothstep(.55, 1., max(abs(bc), bt * .9) + .3 * (1. - tone)) * .8);
    alb *= mix(.82, 1., age.x);
}
// the disc's look at p (head radii): its slope, colour, cover (its florets reach a little past its edge)
void discLook(vec2 p, vec2 dx, vec2 dy, float sp, float D, float seed, out vec2 slope, out vec3 alb, out float on) {
    float c = cos(seed * 43.), s = sin(seed * 43.), k = .5 / (1.35 * D); mat2 M = mat2(c, s, -s, c);
    vec3 at = vec3(M * p * k + .5, sp);
    vec4 A = textureGrad(uDiscA, at, M * dx * k, M * dy * k), B = textureGrad(uDiscB, at, M * dx * k, M * dy * k);
    slope = (A.xy * 2. - 1.) * M; on = A.a;   // (turned back)
    alb = B.rgb * B.rgb * mix(.3, 1., B.a) / max(on, .25);
    alb *= mix(vec3(1.), vCol2 / max(dot(vCol2, vec3(.3, .59, .11)), .02) * dot(alb, vec3(.3, .59, .11)) / max(alb, vec3(.02)), sp > .5 && sp < 1.5 ? 0. : .15) * (.85 + .3 * hash11(seed * 7.));
}
`;

export const FLOWER_VS = HEAD + PETAL_GLSL + `
in vec2 aV;      // -1 … 1
in vec4 aA, aB, aC, aD, aP;
out vec3 vW, vN, vT1, vT2, vCol, vCol2; out vec2 vUV; flat out float vSpecies; flat out float vSeed; flat out float vDepth;
void main() {
  if (petalled(aC.w, aA.w, aA.xyz)) { gl_Position = vec4(2, 2, 2, 1); return; }   // (drawn with its own petals)
  float sp = aC.w, size = aA.w;
  float cup = cupOf(sp, aD.w);   // (a head still opening: its petals rise round it)
  vec2 t = swayTilt(aP, aA.z);
  vec3 n = normalize(aB.xyz + vec3(t * .9, 0.));
  vec3 t1 = normalize(cross(n, abs(n.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t2 = cross(n, t1);
  float c = cos(aB.w), s = sin(aB.w);
  vec3 e1 = t1 * c + t2 * s, e2 = cross(n, e1);
  float r2 = dot(aV, aV);
  // (the plain disc is 2 × 2 cells, each cut corner to corner: its cup is straight between them)
  if (uMorph > 0.) {
    vec2 g = aV + 1., ci = min(floor(g + 1e-4), vec2(1)), fq = g - ci, o = ci - 1.;
    float rc = fq.x >= fq.y ? dot(o, o) * (1. - fq.x) + dot(o + vec2(1, 0), o + vec2(1, 0)) * (fq.x - fq.y) + dot(o + 1., o + 1.) * fq.y
                            : dot(o, o) * (1. - fq.y) + dot(o + 1., o + 1.) * fq.x + dot(o + vec2(0, 1), o + vec2(0, 1)) * (fq.y - fq.x);
    r2 = mix(r2, rc, uMorph);
  }
  // (shut, it is drawn in and stands up; the chamomile's rays hang: seen from over it, foreshortened, in the fragment shader)
  float shut = shutOf(sp, aD.w), in_ = 1. - (sp > 5.5 ? 0. : .62) * shut;
  vec3 P = aA.xyz + sway(aP, aA.z) + ((e1 * aV.x + e2 * aV.y) * in_ + n * (r2 * (cup + shut * (sp > 5.5 ? -.4 : .75)))) * size;
  vW = P; vN = n; vT1 = e1; vT2 = e2; vUV = aV; vCol = aC.rgb; vCol2 = aD.rgb; vSpecies = sp; vSeed = aD.w;
  // (one depth for the whole head, its centre's, a hair higher or lower by the head: where two heads overlap, one lies
  // wholly on the other, never cutting through it petal by petal)
  vec4 cc = uVP * vec4(aA.xyz + sway(aP, aA.z) + vec3(0, 0, aD.w * .004), 1.);
  vDepth = cc.z / cc.w * .5 + .5;
  gl_Position = uVP * vec4(P, 1.);
}`;

export const FLOWER_FS = HEAD + LIGHT + `
in vec3 vW, vN, vT1, vT2, vCol, vCol2; in vec2 vUV; flat in float vSpecies; flat in float vSeed; flat in float vDepth;
out vec4 o;
` + PETAL_GLSL + LOOKS_GLSL + `
// a petal of a card: its look, and its surface (cupped toward its tip, its edges curling. Opening, it rises toward the
// centre; past its best, it droops back, some more than others)
void cardLook(vec2 p, float r, vec2 px, vec2 py, float bt, float bc, float phi, float id, float contact, float sp, float W, float D, vec2 age, out vec3 nl, out vec3 alb, out float thin) {
  vec2 ax = vec2(cos(phi), sin(phi)), pe = vec2(-ax.y, ax.x), s;
  petalLook(bt, bc, vec2(dot(px, ax), dot(px, pe) / W), vec2(dot(py, ax), dot(py, pe) / W), r, id, contact, sp, D, age, s, alb, thin);
  float droop = age.y * (.4 + .9 * hash11(id * 2.9)); vec2 pitch = pitchOf(id, sp);
  s += vec2(.5 * (bt - .3) - pitch.x * 1.3 - (1. - age.x) * 1.6 + droop * bt, bc * -.3 * (1. + 2. * age.y) + pitch.y * 1.3);
  nl = normalize(vec3(ax * s.x + pe * s.y, 1.));
}
void main() {
  vec2 p = vUV; float r = length(p), a = atan(p.y, p.x), sp = vSpecies;
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  if (sp > 5.5 && r > D) { p *= (D + (r - D) / (1. - .8 * shutOf(sp, vSeed))) / r; r = length(p); }   // (its rays hanging)
  vec2 age = headState(vSeed);
  // (each petal has an order: where petals overlap, the higher lies on top and shades the one under it)
  float dist[6], ord[6], ts[6], cs[6], ids[6], ph[6];
  int m = petalField(p, r, a, sp, vSeed, dist, ord, ts, cs, ids, ph);
  float best = 1e9; for (int i = 0; i < 6; i++) { if (i >= m) break; best = min(best, dist[i]); }
  // (the petal on top here: the highest in the order of those that reach here, counting those reaching within half a
  // pixel, so where one petal lies on another its edge is smoothed into the one under it; and the one under it)
  float aa = max(fwidth(r), 1e-4);
  int pick = -1, under = -1, near = 0;
  for (int i = 0; i < 6; i++) { if (i >= m) break;
    if (dist[i] < dist[near]) near = i;
    if (dist[i] < aa * .5 && (pick < 0 || ord[i] > ord[pick])) pick = i; }
  if (pick < 0) pick = near;
  for (int i = 0; i < 6; i++) { if (i >= m || i == pick) continue; if (dist[i] < 0. && (under < 0 || ord[i] > ord[under])) under = i; }
  float discD = r - D, d = min(best, discD);
  float alpha = clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.);
  if (uShadowPass > .5) { if (alpha < .5) discard; gl_FragDepth = gl_FragCoord.z; o = vec4(1); return; }
  alpha *= opened(vW);
  if (alpha < .02) discard;
  gl_FragDepth = vDepth;
  float wDisc = clamp(.5 - discD / aa, 0., 1.);
  // (all three looks are worked out everywhere, then blended, their maps read with the head's own steps from pixel to
  // pixel: from one petal to the next their places in the map jump)
  int und = under >= 0 ? under : pick;
  float wTop = under >= 0 ? clamp(.5 - dist[pick] / aa, 0., 1.) : 1.;
  vec2 px = dFdx(p), py = dFdy(p);
  vec3 n1, a1, n2, a2, n3, a3; float t1, t2;
  cardLook(p, r, px, py, ts[pick], cs[pick], ph[pick], ids[pick], contactOf(pick, dist, ord, m), sp, W, D, age, n1, a1, t1);
  cardLook(p, r, px, py, ts[und], cs[und], ph[und], ids[und], contactOf(und, dist, ord, m), sp, W, D, age, n2, a2, t2);
  vec2 s3; float on;
  discLook(p, px, py, sp, D, vSeed, s3, a3, on);
  n3 = normalize(vec3(p / D * .7 * min(r / D, 1.) + s3, 1.));
  wDisc = max(wDisc, on);
  a3 = mix(a3, a3 * vec3(.75, .58, .38), age.y * .6);   // (an old head's disc browning as its seeds set)
  vec3 nl = mix(mix(n2, n1, wTop), n3, wDisc), alb = mix(mix(a2, a1, wTop), a3, wDisc);
  float gloss = mix(.2, .1, wDisc), trans = mix(.45 + .7 * mix(t2, t1, wTop), .1, wDisc);
  nl = normalize(nl);
  vec3 N = normalize(vN), wn = normalize(vT1 * nl.x + vT2 * nl.y + N * nl.z);
  vec3 c = shade(alb, wn, vW, gloss, trans, 1. - wDisc);
  o = vec4(tonemap(c), alpha);
}`;

/** a near head's own petals: each petal a curved strip of 5 × 4 cells, shaped to its petal (its outline cut in the
 *  fragment shader, the same as the card's), and the disc a domed fan. One mesh for every head: the disc's 65 vertices,
 *  then 30 petals of 30 (a head with fewer draws fewer) */
export const PETAL_VS = HEAD + PETAL_GLSL + `
in vec2 aV;      // a petal's grid point (along 0 … 1, across -1 … 1); the disc's, a point in the unit disc
in vec4 aA, aB, aC, aD, aP;
out vec3 vW, vN, vT1, vT2; out vec2 vUV, vST;
flat out vec3 vCol, vCol2; flat out vec4 vPet, vBy0, vBy1; flat out float vSpecies, vSeed;   // (vBy: the petal either side, if it lies over this one: how far round from it, its length, half-width; 0 none)
void main() {
  vBy0 = vBy1 = vec4(0);
  float sp = aC.w, size = aA.w, seed = aD.w;
  if (!petalled(sp, size, aA.xyz)) { gl_Position = vec4(2, 2, 2, 1); return; }   // (a card draws it)
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  float vid = float(gl_VertexID), k = vid < 65. ? -1. : floor((vid - 65.) / 30.);
  float id = -1., phi, L = 1., w = 1., ord = 0., l;
  if (k >= 0. && (k >= n * layers || !petalOf(k, sp, seed, id, phi, L, w, ord, l))) { gl_Position = vec4(2, 2, 2, 1); return; }   // (none, or fallen)
  if (k >= 0.) for (float j = -1.; j <= 1.; j += 2.) {
    float i2, p2, L2, w2, o2, l2; bool here = petalOf(mod(k - l * n + j, n) + l * n, sp, seed, i2, p2, L2, w2, o2, l2);
    vec4 by = vec4(mod(p2 - phi + 3.14159, 6.2831853) - 3.14159, L2, w2, here && o2 > ord ? 1. : 0.);
    if (j < 0.) vBy0 = by; else vBy1 = by;
  }
  float cup = cupOf(sp, seed), e = .01;
  vec2 hp, st = vec2(0); vec3 q, du, dv;     // (where it is on the head, in its radii, and the surface's two tangents there)
  if (k < 0.) {
    hp = aV * D * 1.35; float z = discZ(length(hp), sp, D, cup);
    q = vec3(hp, z);
    du = vec3(1, 0, (discZ(length(hp + vec2(e, 0)), sp, D, cup) - z) / e); dv = vec3(0, 1, (discZ(length(hp + vec2(0, e)), sp, D, cup) - z) / e);
    if (length(aV) < .01) { du = vec3(1, 0, 0); dv = vec3(0, 1, 0); }
    if (sp < 5.5) q.xy *= 1. - .34 * shutOf(sp, seed);   // (drawn in within the shut petals)
  } else {
    vec2 age = headState(seed); float row = l > .5 ? -1. : 1.;
    float s0 = .02, s1 = petalReach(L, w, shape) + .02, s = mix(s0, s1, aV.x);
    // (each row as wide as the outline gets between the rows either side: the strip's edge, straight between rows, then
    // holds it)
    float ds = (s1 - s0) / 5., hw = 0.;
    for (float j = -1.; j <= 1.01; j += .5) hw = max(hw, petalHalf(clamp(s + j * ds, s0, s1), L, w, shape));
    hw = hw * 1.05 + .03;
    float c = aV.y * hw, z = petalZ(s, c, L, w, id, row, sp, age, cup);
    vec2 ax = vec2(cos(phi), sin(phi)), pe = vec2(-ax.y, ax.x);
    hp = ax * s + pe * c; st = vec2(s, c);
    float shut = shutOf(sp, seed);
    vec3 f0 = folded(vec3(s, c, z), sp, D, shut, L, id), fs = (folded(vec3(s + e, c, petalZ(s + e, c, L, w, id, row, sp, age, cup)), sp, D, shut, L, id) - f0) / e, fc = (folded(vec3(s, c + e, petalZ(s, c + e, L, w, id, row, sp, age, cup)), sp, D, shut, L, id) - f0) / e;
    q = vec3(ax * f0.x + pe * f0.y, f0.z); du = vec3(ax * fs.x + pe * fs.y, fs.z); dv = vec3(ax * fc.x + pe * fc.y, fc.z);
  }
  // (the head's frame, leant with its stem as the card's)
  vec2 t = swayTilt(aP, aA.z);
  vec3 nh = normalize(aB.xyz + vec3(t * .9, 0.));
  vec3 t1 = normalize(cross(nh, abs(nh.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t2 = cross(nh, t1);
  float c = cos(aB.w), s = sin(aB.w);
  vec3 e1 = t1 * c + t2 * s, e2 = cross(nh, e1);
  mat3 F = mat3(e1, e2, nh);
  vec3 P = aA.xyz + sway(aP, aA.z) + F * q * size;
  vec3 T1 = normalize(F * du), T2 = normalize(F * dv), N = normalize(cross(T1, T2));
  if (k < 0. && dot(N, nh) < 0.) N = -N;   // (a petal's upper side stays its upper side, folded over or not)
  vW = P; vN = N; vT1 = T1; vT2 = normalize(cross(N, T1)); vUV = hp; vST = st;
  vCol = aC.rgb; vCol2 = aD.rgb; vSpecies = sp; vSeed = seed; vPet = vec4(k < 0. ? -1. : id, L, w, l);
  gl_Position = uVP * vec4(P, 1.);
}`;

export const PETAL_FS = HEAD + LIGHT + `
in vec3 vW, vN, vT1, vT2; in vec2 vUV, vST;
flat in vec3 vCol, vCol2; flat in vec4 vPet, vBy0, vBy1; flat in float vSpecies, vSeed;
out vec4 o;
` + PETAL_GLSL + LOOKS_GLSL + `
// how far into the shade of the petal beside it, where that one lies over it (at this petal's s along, c across)
float underOf(vec4 by, vec2 st, float shape) {
  if (by.w < .5) return 1.;
  float a = by.x, s = st.x * cos(a) + st.y * sin(a), c = -st.x * sin(a) + st.y * cos(a);
  float d = max(abs(c) - petalHalf(s, by.y, by.z, shape), s - petalReach(by.y, by.z, shape));
  return smoothstep(-.03, .2, d) * .55 + .45 * smoothstep(0., .05, d);
}
void main() {
  float sp = vSpecies, n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  vec2 age = headState(vSeed), p = vUV, sl; float r = length(p), alpha, thin = 0.; vec3 alb;
  bool disc = vPet.x < 0.;     // (the whole of a triangle is one or the other)
  if (disc) {
    discLook(p, dFdx(p), dFdy(p), sp, D, vSeed, sl, alb, alpha);
    alpha = clamp((alpha - .5) / max(fwidth(alpha), .02) + .5, 0., 1.);
    if (uShadowPass > .5) { if (alpha < .5) discard; o = vec4(1); return; }
    alpha *= opened(vW); if (alpha < .02) discard;
    alb = mix(alb, alb * vec3(.75, .58, .38), age.y * .6);
  } else {
    float id = vPet.x, L = vPet.y, w = vPet.z, back = vPet.w, bt = vST.x / L, bc = vST.y / w, flip;
    // (its outline, from its map, and what has been bitten out of it)
    float d = bite(petalEdge(texture(uPetalA, petalAt(bt, bc, sp, id, flip)).a), vST.x, vST.y, L, w, id, age);
    alpha = clamp(.5 - d / max(fwidth(d), 1e-5), 0., 1.);
    if (uShadowPass > .5) { if (alpha < .5) discard; o = vec4(1); return; }
    alpha *= opened(vW); if (alpha < .02) discard;
    // (the shade between petals: where its neighbour's edge lies over it, and a back one under the front row)
    float contact = min(underOf(vBy0, vST, shape), underOf(vBy1, vST, shape));
    if (back > .5) contact *= mix(.3, 1., smoothstep(.6, 1.05, bt));
    vec2 q = vec2(bt, bc);
    petalLook(bt, bc, dFdx(q), dFdy(q), r, id, contact, sp, D, age, sl, alb, thin);
  }
  vec3 N = normalize(vN), T1 = normalize(vT1), T2 = normalize(vT2);
  // (the disc's look is in the head's plane; its mesh's tangents are along x and y of it, so the same)
  vec3 wn = normalize(T1 * sl.x + T2 * sl.y + N * sqrt(max(1. - dot(sl, sl), .04)));
  // (a petal seen from beneath: paler, duller)
  if (!disc && dot(N, uEye - vW) < 0.) alb *= .8;
  vec3 c = shade(alb, wn, vW, disc ? .15 : .3, disc ? .1 : .45 + .7 * thin, disc ? 0. : 1.);
  o = vec4(tonemap(c), alpha);
}`;

/** the ground under it all: dark soil, crumbs of litter */
export const GROUND_VS = HEAD + `
in vec2 aV;
uniform vec4 uBounds;
out vec3 vW;
void main() { vW = vec3(mix(uBounds.xy, uBounds.zw, aV * .5 + .5), 0.); gl_Position = uVP * vec4(vW, 1.); }`;
export const GROUND_FS = HEAD + LIGHT + `
in vec3 vW; out vec4 o;
uniform vec4 uStands;    // where a mouse stands (x, y), which way it faces, and whether there is one: the dark under it
// the soil, close to: crumbs and grains, how high (0 … 1)
float soil(vec2 p) { float c = vnoise(p * 210.), g = vnoise(p * 640. + 7.); return .55 * smoothstep(.3, .75, c) + .3 * smoothstep(.35, .7, g) + .15 * vnoise(p * 1900.); }
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec2 p = vW.xy; vec3 up = vec3(0, 0, 1);
  float n = vnoise(p * 30.) * .5 + vnoise(p * 90.) * .3 + vnoise(p * 300.) * .2;
  vec3 alb = mix(vec3(.035, .028, .02), vec3(.09, .075, .045), n);
  alb = mix(alb, vec3(.06, .1, .03), smoothstep(.55, .8, vnoise(p * 14. + 5.)));   // moss
  // bare earth, where the plants are thin: dry, paler, crumbed, with grit and the odd pebble, dead stalks
  float bare = 1. - smoothstep(.15, .75, coverAt(p));
  vec3 dry = mix(vec3(.085, .066, .046), vec3(.16, .125, .085), n) * (.85 + .3 * vnoise(p * 600.));
  vec2 g = p * 70.; vec2 gi = floor(g), gf = fract(g) - .5 + (vec2(hash12(gi), hash12(gi + 7.)) - .5) * .5;
  float peb = step(.86, hash12(gi + 3.)) * smoothstep(.32, .22, length(gf));
  dry = mix(dry, vec3(.26, .24, .21) * (.7 + .5 * hash12(gi + 9.)), peb);
  float stalk = smoothstep(.04, .0, abs(fract(dot(p, vec2(.8, .6)) * 23. + vnoise(p * 9.) * 3.) - .5)) * step(.7, vnoise(p * 11. + 2.));
  dry = mix(dry, vec3(.24, .19, .1), stalk * .6);
  alb = mix(alb, dry, bare);
#ifdef MEADOW_TRACK
  vec3 path = trackAt(p);
  if (path.r > .005) {
    float exposed = smoothstep(.49,.94,path.r + .22*(vnoise(p*19.)-.5) + .10*(n-.5));
    vec3 earth = mix(vec3(.154,.108,.064),vec3(.054,.042,.032),smoothstep(.28,.78,path.b));
    earth *= .76 + .35*n + .19*vnoise(p*210.);
    // Irregular, embedded chips. The dark downhill edge and light lip give each a face at close range.
    vec2 q = p*51., tile = floor(q);
    vec2 delta = fract(q)-.5-(vec2(hash12(tile+7.),hash12(tile+18.))-.5)*.37;
    float turn = hash12(tile+4.)*6.283, cs = cos(turn), sn = sin(turn);
    vec2 local = mat2(cs,sn,-sn,cs)*delta;
    float scale = mix(.14,.40,hash12(tile+2.));
    vec2 chip = local*vec2(1.,mix(1.12,2.35,path.g))/scale;
    float outline = max(max(abs(chip.x)*.86+.36*abs(chip.y),abs(chip.y)),.70*chip.x-.81*chip.y);
    float aa = max(.035,fwidth(outline));
    float amount = smoothstep(.51,.83,hash12(tile+23.) + .19*(vnoise(p*7.)-.5));
    float face = amount*(1.-smoothstep(.76-aa,.85+aa,outline));
    float lip = .9 + .28*clamp(-chip.y,-1.,1.);
    vec3 mineral = mix(vec3(.35,.302,.249),vec3(.098,.123,.141),path.g);
    earth *= 1. - .27*amount*(1.-smoothstep(.90,1.25+aa,outline));
    earth = mix(earth, mineral * lip * (.65+.54*hash12(tile-7.)),face);
    alb = mix(alb,earth,exposed);
  }
#endif
  if (uHaze.w > 0.) {
    // (its lumps, lit; and the grit standing up out of it, round)
    float fade = smoothstep(.0022, .0004, pixAt(vW)), e = .0007, h = soil(p); vec2 d = vec2(soil(p + vec2(e, 0.)), soil(p + vec2(0., e))) - h;
    up.xy -= d * 2.1 * fade; alb *= mix(1., .5 + .85 * h, fade);
    lying = true;
    up.xy += gf * 3.2 * peb * bare; alb *= mix(1., .75 + .5 * vnoise(p * 1300.), peb * bare * fade); up = normalize(up);
  }
  vec3 c = shade(alb, up, vW, .05, 0.);
  if (uStands.w > 0.) { vec2 q = vW.xy - uStands.xy; float cs = cos(uStands.z), sn = sin(uStands.z); q = vec2(q.x * cs + q.y * sn, q.y * cs - q.x * sn) / vec2(.029, .016); c *= 1. - .62 * uStands.w * exp(-dot(q, q) * 1.1); }
  o = vec4(tonemap(c), 1.);
}`;

/** what lies beyond the meadow, tilted: the whole frame, behind everything */
export const BEYOND_VS = HEAD + `
in vec2 aV; uniform vec3 uRight, uUp; out vec3 vR;   // (uRight, uUp: across and up the view, to its edge, a metre away)
void main() { vR = uFwd + uRight * aV.x + uUp * aV.y; gl_Position = vec4(aV, 1., 1.); }`;
export const BEYOND_FS = HEAD + LIGHT + `
in vec3 vR; out vec4 o;
void main() { o = vec4(tonemap(beyond(normalize(vR))), 1.); }`;

/** the whole frame */
export const FRAME_VS = `#version 300 es
in vec2 aV; out vec2 vP;
void main() { vP = aV; gl_Position = vec4(aV, 0., 1.); }`;

/** depth of field, in four small passes. The light is blurred, and then graded, so a bright petal out of focus stays
 *  bright. A blur's radius (coc) is signed: behind the focus above 0, in front of it below. No pixel's samples are turned
 *  from its neighbour's: a pattern like that shows as a screen of dots.
 *
 *  1. DOF_HALF: the frame at half size, each pixel's blur beside its colour. A pixel by a sharp edge takes the smallest
 *     blur near it, so a sharp petal's colour is not spread into what is behind it as a halo.
 *  2. DOF_TILE: the widest blur in front of the focus in each 16 × 16 of those: how far a pixel must look for it.
 *  3. DOF_GATHER: what is behind, gathered over the pixel's own blur; and what is in front, spread over whatever it
 *     reaches, with how much of the pixel it covers.
 *  4. DOF_FS: put together at full size. A blur of a pixel or three is gathered from the full frame. */
const DOF_COMMON = `#version 300 es
precision highp float;
uniform sampler2D uCol, uDep;
uniform vec2 uPx;                   // a pixel of the frame, in texture units
uniform float uNear, uFar, uFocus;  // the camera's planes; how far it is focused (m)
uniform float uK, uMax;             // blur (px of the frame) per dioptre out of focus; the widest anywhere (px)
in vec2 vP;
float dist(vec2 uv) { float z = texture(uDep, uv).r * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(float d) { return clamp(uK * (1. / uFocus - 1. / d), -uMax, uMax); }
float cocOf(float a) { return (a * 2. - 1.) * uMax; }
// the i-th of n points spread evenly over a disc
vec2 onDisc(float i, float n) { float a = i * 2.39996; return vec2(cos(a), sin(a)) * sqrt((i + .5) / n); }
`;
export const DOF_HALF_FS = DOF_COMMON + `
out vec4 o;
void main() {
  vec2 uv = vP * .5 + .5; vec3 sum = vec3(0); float ws = 0., far = uMax, near = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 at = uv + (vec2(i & 1, i >> 1) - .5) * uPx; float c = coc(dist(at)), w = .02 + min(abs(c), 4.);
    sum += texture(uCol, at).rgb * w; ws += w; far = min(far, c); near = min(near, c);
  }
  for (int i = 0; i < 4; i++) far = min(far, abs(coc(dist(uv + (i < 2 ? vec2(float(i) * 3. - 1.5, .5) : vec2(.5, float(i) * 3. - 7.5)) * uPx))));
  o = vec4(sum / ws, (near < -.5 ? near : max(far, 0.)) / uMax * .5 + .5);
}`;
export const DOF_TILE_FS = DOF_COMMON + `
uniform sampler2D uHalf;
out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 16, top = textureSize(uHalf, 0) - 1; float a = .5;
  for (int y = 0; y < 16; y += 2) for (int x = 0; x < 16; x += 2) a = min(a, texelFetch(uHalf, min(at + ivec2(x + ((y >> 1) & 1), y), top), 0).a);
  o = vec4(-cocOf(a) / uMax, 0., 0., 1.);
}`;
export const DOF_GATHER_FS = DOF_COMMON + `
uniform sampler2D uHalf, uTile;
layout(location = 0) out vec4 oBack; layout(location = 1) out vec4 oFront;
void main() {
  vec2 uv = vP * .5 + .5; vec4 me = texture(uHalf, uv); float c = cocOf(me.a);
  float R = 0.; ivec2 t = ivec2(gl_FragCoord.xy) / 16, top = textureSize(uTile, 0) - 1;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) R = max(R, texelFetch(uTile, clamp(t + ivec2(x, y), ivec2(0), top), 0).r);
  R *= uMax;
  // (behind: over its own blur; under something in front of the focus, what lies behind that, to be seen through its edge)
  float rb = c >= 0. ? c : max(-c, 2.) * 1.3; vec3 back = me.rgb * .02; float wb = .02;
  if (rb > 1.) for (int i = 0; i < 32; i++) {
    vec2 q = onDisc(float(i), 32.) * rb; vec4 s = texture(uHalf, uv + q * uPx); float cs = cocOf(s.a), r = length(q);
    float w = c >= 0. ? clamp(min(cs, c) - r + 2., 0., 2.) * .5 : clamp((cs - c) / (abs(c) + .5) - .3, 0., 1.);
    back += s.rgb * w; wb += w;
  }
  float ok = clamp(abs(c) * .5, .01, 1.); oBack = vec4(back / wb * ok, ok);
  // (in front: each sample's light spread evenly over its own disc, so how much of this pixel it covers adds up)
  vec4 f = vec4(0);
  if (R > 1.5) for (int i = 0; i < 40; i++) {
    vec2 q = onDisc(float(i), 40.) * R; vec4 s = texture(uHalf, uv + q * uPx); float cs = -cocOf(s.a);
    float w = clamp((cs - length(q) + 2.) * .5, 0., 1.) * smoothstep(1.5, 3.5, cs) * R * R / (40. * max(cs * cs, 1.));
    f += vec4(s.rgb, 1.) * w;
  }
  oFront = f.a > 0. ? vec4(f.rgb / f.a, 1.) * min(f.a, 1.) : vec4(0);
}`;
export const DOF_FS = DOF_COMMON + `
uniform sampler2D uBack, uFront;
uniform float uLinear;              // 1: what it reads is light, to be graded here
out vec4 o;
` + GRADE + `
// (read a little spread, by the gaps between a wide blur's samples: h px)
vec4 soft(sampler2D t, vec2 uv, float h) {
  vec4 s = vec4(0);
  for (int i = 0; i < 8; i++) { float a = float(i) * .7854 + .39; s += texture(t, uv + vec2(cos(a), sin(a)) * ((i & 1) == 0 ? h : h * .5) * uPx); }
  return s * .125;
}
void main() {
  vec2 uv = vP * .5 + .5; vec3 me = texture(uCol, uv).rgb, c3 = me; float d = dist(uv), c = coc(d), ac = abs(c);
  if (ac > .4) {
    // (a small blur, from the full frame)
    float wide = smoothstep(2.5, 4.5, ac), rs = min(ac, 4.5);
    if (wide < 1.) {
      vec3 sum = me; float ws = 1.;
      for (int i = 0; i < 12; i++) {
        vec2 q = onDisc(float(i), 12.) * rs; vec2 su = uv + q * uPx; float cs = coc(dist(su));
        float w = clamp((cs > c ? min(abs(cs), ac) : abs(cs)) - length(q) + 1., 0., 1.);
        sum += texture(uCol, su).rgb * w; ws += w;
      }
      c3 = sum / ws;
    }
    vec4 b = soft(uBack, uv, max(2., ac * .17)); c3 = mix(c3, b.rgb / max(b.a, 1e-4), wide);
    // (a pixel on a sharp edge is part petal, part what is behind it, but has only the depth of one: how much is petal,
    // from its colour between those either side, so the edge stays smooth against the blur)
    if (c > 1.) for (int i = 0; i < 4; i++) {
      vec2 e = (i < 2 ? vec2(float(i) * 2. - 1., 0.) : vec2(0., float(i) * 2. - 5.)) * uPx; float cs = abs(coc(dist(uv + e)));
      if (cs < min(1., c * .5)) {
        vec3 S = texture(uCol, uv + e * 1.5).rgb, B = texture(uCol, uv - e * 1.5).rgb, D = S - B;
        c3 = mix(c3, S, clamp(dot(me - B, D) / max(dot(D, D), 1e-5), 0., 1.)); break;
      }
    }
  }
  vec4 f = soft(uFront, uv, max(2., uMax * .1)); c3 = c3 * (1. - f.a) + f.rgb;
  o = vec4(uLinear > .5 ? grade(c3) : c3, 1.);
}`;

/** life (life.ts): an insect or a seed, a card lying flat, its body, wings and down drawn here. Forward is +x. On a
 *  flower it rides the flower's sway; its depth is its middle's, so it lies wholly on the flower it sits on */
export const LIFE_VS = HEAD + `
in vec2 aV;
in vec4 aA, aB, aC, aP, aD;
out vec3 vW; out vec2 vUV; flat out float vKind, vWing, vSeed, vDepth, vOn, vGone; flat out vec3 vF, vL; flat out vec2 vDo;
void main() {
  vec3 c = aA.xyz + sway(aP, aA.z) * aB.z;
  // (its own plane: as the flower's head lies, leaning with it, or as it leans in the air)
  vec2 lean = aC.xy + swayTilt(aP, aA.z) * .9 * aB.z; lean *= min(1., .8 / max(length(lean), 1e-4));
  vec3 n = vec3(lean, sqrt(1. - dot(lean, lean))), f = vec3(cos(aA.w), sin(aA.w), 0.);
  f = normalize(f - n * dot(f, n)); vec3 l = cross(n, f);
  float S = aB.x > 2.5 && aB.x < 5.5 ? 1.25 : 1.;     // (a butterfly's wings reach past its card)
  vec3 P = c - n * aD.z +   // (aD.z: coming to where its model stands, as it gives way to it)
    (f * aV.x + l * aV.y) * aB.w * S;
  vec4 cc = uVP * vec4(c - uFwd * (.003 + aB.w * aB.z), 1.);   // (on a flower: above all of its disc, domed and tilted)
  vDepth = cc.z / cc.w * .5 + .5;
  vW = P; vUV = aV * S; vKind = aB.x; vWing = aB.y; vSeed = aC.w; vF = f; vL = l; vOn = aB.z; vDo = vec2(aC.z, aD.x); vGone = aD.y;
  gl_Position = uVP * vec4(P, 1.);
}`;

export const LIFE_FS = HEAD + LIGHT + `
in vec3 vW; in vec2 vUV; flat in float vKind, vWing, vSeed, vDepth, vOn, vGone; flat in vec3 vF, vL; flat in vec2 vDo;   // (vDo: its legs' place in their stride; how much it is feeding; vGone: how far it has given way to its model, close to: insect-study/lod.ts)
out vec4 o;
// an ellipse's distance (roughly, in its own radii) and the dome over it
float ell(vec2 q, vec2 c, vec2 r) { return length((q - c) / r) - 1.; }
vec3 dome(vec2 q, vec2 c, vec2 r) { vec2 d = (q - c) / r; return normalize(vec3(d * .9 / r * min(r.x, r.y), sqrt(max(1. - dot(d, d), .05)))); }
float cover(float d) { return clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.); }
vec2 rot(vec2 q, float a) { float c = cos(a), s = sin(a); return vec2(c * q.x - s * q.y, s * q.x + c * q.y); }
// over: lays a layer (its colour, normal, alpha) on what is under it
void over(inout vec3 col, inout vec3 nl, inout float a, vec3 c2, vec3 n2, float a2) { col = mix(col, c2, a2); nl = normalize(mix(nl, n2, a2)); a = a2 + a * (1. - a2); }
// (colours given as seen, sRGB: the light here is linear)
vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
// fur over an ellipse at c, radii r: hairs len long out from its middle, dens of them round it. Gives its cover (a
// hairy edge) and the strands' light (0 … 1)
vec2 furOf(vec2 q, vec2 c, vec2 r, float len, float dens, float seed) {
  vec2 d = (q - c) / r; float th = atan(d.y, d.x), rr = length(d);
  float f = vnoise(vec2(th * dens * 1.7, rr * 5.) + seed), f2 = vnoise(vec2(th * dens * .3, rr * 2.) + seed * 3.);
  float e0 = (rr - 1.) * min(r.x, r.y), e = e0 - len * (.45 * f2 + .55 * f);
  // (on top, the hairs lie back along it, out a little at its sides)
  vec2 lie = vec2(d.y * (1. + .3 * abs(d.x)) * dens * .4, d.x * 3.);
  float fl = vnoise(lie + seed), fw = fwidth(lie.x);
  // (each hair thins away toward its tip)
  return vec2(cover(e) * mix(1., .35, smoothstep(.1, 1., e0 / len)), mix(mix(fl, f, smoothstep(.75, 1., rr)), .5, clamp(fw - .5, 0., 1.)));
}
// a limb from a to b, thinning from wa to wb (its half-width)
float limb(vec2 p, vec2 a, vec2 b, float wa, float wb) { vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return length(p - a - d * t) - mix(wa, wb, t); }
// a leg, on one side: hip, knee, ankle, and the foot's tip beyond; w its thickness. Walking, the feet swing back and
// forth in turn, three planted while three move (ph: where this one is in its stride); in the air they are drawn up
// under it (tuck)
float legAt(vec2 p, vec2 hip, vec2 knee, vec2 foot, float w, float ph, float tuck) {
  vec2 sw = vec2(.075 * sin(ph), -.03 * max(cos(ph), 0.)) * (1. - tuck);
  foot = mix(foot + sw, vec2(hip.x - .3 * (.55 - hip.x), hip.y + .1), tuck); knee = mix(knee + sw * .5, hip + vec2(-.02, .1), tuck);
  vec2 d = normalize(foot - knee), toe = foot + (d + vec2(d.x > 0. ? .5 : -.5, 0.)) * .05;
  return min(min(limb(p, hip, knee, w * 1.5, w * 1.15), limb(p, knee, foot, w * 1.05, w * .7)), limb(p, foot, toe, w * .55, w * .3));
}
// a bee's or fly's wing from root, pointing along ang, length L, width W: its edge distance (card units), how far
// along it (0 root … 1 tip) and across (-1 its back edge … 1 its front)
vec3 beeWing(vec2 p, vec2 root, float ang, float L, float W) {
  vec2 d = rot(p - root, -ang), e = vec2(d.x / L * 2. - 1., -d.y / W);
  return vec3((length(e) - 1.) * W, d.x / L, e.y);
}
// its veins: P along (card units) and across (-1 … 1); a few cells near the front, the dark stigma
float beeVeins(vec2 P, float L, bool fore) {
  float v = 0., W = fore ? .18 : .13, px = fwidth(P.x) + fwidth(P.y) * W;
  for (int i = 0; i < 13; i++) {
    vec4 s = fore ? vec4[13](vec4(0, .82, .62, .8), vec4(0, .45, .45, .45), vec4(.45, .45, .62, .8), vec4(.62, .8, .88, .5), vec4(.45, .45, .88, .5),
                             vec4(0, .05, .42, .1), vec4(.42, .1, .45, .45), vec4(.42, .1, .72, .05), vec4(.56, .47, .6, .08), vec4(.68, .48, .72, .06),
                             vec4(0, -.4, .5, -.35), vec4(.42, .1, .5, -.35), vec4(.5, -.35, .7, .05))[i]
                  : vec4[13](vec4(0, .6, .55, .55), vec4(0, 0, .4, 0), vec4(.4, 0, .55, .55), vec4(0, -.45, .45, -.4), vec4(-9), vec4(-9), vec4(-9), vec4(-9),
                             vec4(-9), vec4(-9), vec4(-9), vec4(-9), vec4(-9))[i];
    vec2 A = s.xy * vec2(L, W), B = s.zw * vec2(L, W);
    v = max(v, (1. - smoothstep(.0045, .0045 + px, segD(vec2(P.x, P.y * W), A, B))) * clamp(.0045 / px + .3, .3, 1.));
  }
  if (fore) v = max(v, smoothstep(.02, .0, length((vec2(P.x, P.y * W) - vec2(.6 * L, .78 * W)) / vec2(2.5, 1.)) - .012));   // (the stigma)
  return v;
}
// a butterfly's wing map L (wings.ts) at w (the card's units): the distances to its outline (below 0 inside) and to its
// nearest vein, how far along the outline the nearest point of it is, the distance to its nearest dark spot
uniform highp sampler2DArray uWings;
uniform vec4 uWingBox[6], uWingMark[6];   // (a map's corner, side, outline's length; its outer edge from and to, its root)
vec4 wingAt(vec2 w, int L) {
  vec2 uv = (w - uWingBox[L].xy) / uWingBox[L].z, c = clamp(uv, 0., 1.);
  vec4 t = textureLod(uWings, vec3(c, float(L)), 0.);
  t.x += length(uv - c) * uWingBox[L].z;
  return t;
}
void main() {
  vec2 q = vUV; float k = vKind;
  vec3 col = vec3(0), nl = vec3(0, 0, 1); float a = 0., gloss = .3, trans = 0.;
  float grain = vnoise(q * 38. + vSeed * 50.);
  if (k < 2.5) {
    // ── bees and hoverflies: the legs under it all, then the abdomen in its bands, the thorax and head in fur, the
    // eyes, the antennae; over them the wings, clear with their veins (folded over the back, or held out, sitting;
    // a blur, flying) ──
    bool hover = k > 1.5, bumble = k > .5 && k < 1.5, honey = k < .5, flying = vWing > .5;
    vec2 m = vec2(q.x, abs(q.y));
    vec3 dark = srgb(bumble ? vec3(.05, .045, .04) : hover ? vec3(.06, .05, .03) : vec3(.1, .07, .04));
    {
      // (each leg out of step with the one before it and the one across from it; let down again as it comes in to land)
      float side = q.y < 0. ? 3.14159 : 0., tuck = flying ? 1. - vOn : 0., g = vDo.x + side, lw = hover ? .0085 : bumble ? .015 : .0115;
      float hl = vnoise(m * vec2(190., 150.)), fr = vnoise(m * 40.);
      float d1 = legAt(m, vec2(.3, .1), vec2(.43, .25), vec2(.55, .34), lw, g, tuck), d2 = legAt(m, vec2(.2, .13), vec2(.25, .33), vec2(.2, .54), lw, g + 3.14159, tuck),
            d3 = legAt(m, vec2(.08, .13), vec2(-.08, .34), vec2(-.36, .47), lw * 1.15, g, tuck);
      float dl = min(d1, min(d2, d3)) - (hover ? .001 : .005) * hl;
      vec3 legC = honey ? srgb(vec3(.2, .12, .06)) : hover ? srgb(vec3(.42, .27, .1)) : dark;
      over(col, nl, a, legC * (.8 + 1.1 * hl * fr + .5 * smoothstep(-.004, -.012, dl)), vec3(0, 0, 1), cover(dl));
      if (!hover) {   // (pollen packed on the hind legs)
        vec2 pc = mix(vec2(-.21, .41), vec2(-.03, .25), tuck);
        float dp = ell(m, pc, vec2(.07, .042)) - .3 * vnoise(m * 60.);
        over(col, nl, a, srgb(vec3(.72, .45, .13)) * (.55 + .5 * vnoise(m * 90.)), dome(m, pc, vec2(.1, .065)), cover(dp) * step(.4, hash11(vSeed * 91.)));
      }
    }
    // (abdomen: its segments, each its own colour, a band of hair at its front)
    vec2 ca = vec2(-.3, 0), ra = bumble ? vec2(.44, .31) : hover ? vec2(.46, .2) : vec2(.42, .22);
    vec2 fa = furOf(q, ca, ra, bumble ? .085 : hover ? .012 : .035, bumble ? 100. : 130., vSeed * 7.);
    // (along it, its bands curving round its sides, their edges ragged with the hair)
    float yy = q.y / ra.y, t = clamp((ca.x + ra.x - q.x) / (2. * ra.x) - .06 * yy * yy + (fa.y - .5) * (bumble ? .06 : .02), 0., 1.);
    float sg = t * (hover ? 4.6 : 5.5), si = floor(sg), sf = fract(sg);
    vec3 cab;
    if (bumble) { float b = (fa.y - .5) * .1; cab = mix(vec3(.055, .05, .045), vec3(.74, .55, .2), smoothstep(.17, .23, t + b) * smoothstep(.44, .38, t - b)); cab = mix(cab, vec3(.82, .8, .73), smoothstep(.64, .71, t + b)); }
    else if (hover) {
      // (as its solid model has it: two spots, then two bands, each plate's hind edge yellow)
      float band = smoothstep(.16, .24, sf) * smoothstep(.64, .56, sf) * step(.5, si);
      if (si < 1.5) band *= smoothstep(.015, .035, m.y);
      if (si > 3.5) band *= smoothstep(.05, .09, m.y);
      cab = mix(vec3(.09, .07, .045), vec3(.86, .61, .13), max(band, .6 * smoothstep(.9, .95, sf) * step(.5, si)));
    } else {
      cab = mix(vec3(.66, .38, .14), vec3(.24, .15, .07), smoothstep(1.5, 3.5, si));
      cab = mix(cab, vec3(.12, .08, .04), smoothstep(.72, .9, sf));
      cab = mix(cab, vec3(.72, .6, .42), smoothstep(.3, .1, sf) * step(.5, si) * .45 * (.5 + fa.y));
    }
    cab = srgb(cab) * mix(.7, 1.25, fa.y);
    over(col, nl, a, cab, dome(q, ca, ra), fa.x);
    // (thorax)
    vec2 ct = vec2(.17, 0), rt = bumble ? vec2(.22, .25) : hover ? vec2(.2, .19) : vec2(.2, .2);
    vec2 ft = furOf(q, ct, rt, bumble ? .08 : hover ? .012 : .05, bumble ? 100. : 120., vSeed * 11.);
    vec3 cth = bumble ? (q.x > .25 + .06 * pow(q.y / rt.y, 2.) + (ft.y - .5) * .09 ? vec3(.74, .55, .2) : vec3(.055, .05, .045)) : hover ? mix(vec3(.2, .16, .07), vec3(.5, .42, .2), smoothstep(.1, .17, m.y) + .5 * smoothstep(.03, .0, abs(m.y - .05))) : vec3(.52, .37, .19);
    over(col, nl, a, srgb(cth) * mix(.7, 1.25, ft.y), dome(q, ct, rt), ft.x);
    // (feeding, its head nods to the florets, and its tongue goes down into them)
    float nod = vDo.y * (.5 + .5 * sin(uTime * 5.3 + vSeed * 40.)) * .035;
    if (vDo.y > .01) over(col, nl, a, srgb(hover ? vec3(.3, .2, .12) : vec3(.25, .12, .06)), vec3(0, 0, 1), cover(limb(q, vec2(.55, 0.), vec2(.62 + .1 * vDo.y - nod, .015), .016, .008)) * vDo.y);
    // (head: a bee's eyes long at its sides, a hoverfly's huge, red-brown, meeting on top)
    vec2 ch = vec2(.47 - nod, 0), rh = hover ? vec2(.14, .2) : vec2(.13, .17);
    vec2 fh = furOf(q, ch, rh, hover ? .005 : .025, 120., vSeed * 5.);
    over(col, nl, a, srgb(hover ? vec3(.5, .4, .2) : bumble ? vec3(.06) : vec3(.18, .13, .085)) * mix(.7, 1.2, fh.y), dome(q, ch, rh), fh.x);
    vec2 ec = hover ? vec2(.47 - nod, .1) : vec2(.47 - nod, .12), re = hover ? vec2(.13, .11) : vec2(.1, .055);
    float de = ell(m, ec, re);
    vec2 fc = m * 420.; float facet = smoothstep(.15, .45, length(fract(fc + vec2(.5 * floor(fc.y), 0.)) - .5));
    facet = mix(facet, .5, clamp(fwidth(fc.x) - .4, 0., 1.));
    vec3 eye = (hover ? vec3(.31, .12, .07) : vec3(.07, .06, .05)) * (.8 + .35 * facet);
    over(col, nl, a, srgb(eye), dome(m, ec, re), cover(de));
    float eyes = cover(de);
    // (antennae: a bee's bent at the elbow; a hoverfly's short)
    vec2 ma = m + vec2(nod, 0.); float fe = .03 * sin(uTime * 3.1 + vSeed * 60. + (q.y < 0. ? 1.9 : 0.));   // (each feeling about)
    float dan = hover ? limb(ma, vec2(.6, .02), vec2(.67, .05), .011, .008)
                      : min(limb(ma, vec2(.58, .035), vec2(.7, .075 + fe * .4), .009, .008), limb(ma, vec2(.7, .075 + fe * .4), vec2(.8 + fe, .2 + fe), .0105, .0085));
    over(col, nl, a, dark * 1.4, vec3(0, 0, 1), cover(dan));
    float body = a;
    // (the wings)
    if (flying) {
      // (beating too fast to see: a fan swept about its root, thickest where the wing turns at either end of its
      // stroke, thin between, a glint across it; it shimmers as beats and frames fall in and out of step)
      vec2 w = m - vec2(.2, .1); float R = length(w), th = atan(w.x, w.y), L = hover ? .82 : .8;
      float sw = .85 + .08 * sin(uTime * 41. + vSeed * 30.), e = (th + .18) / sw, body_ = step(0., w.y);
      float reach = L * (1. - .1 * e * e), in_ = smoothstep(reach + .02, reach - .06, R) * smoothstep(.02, .16, R) * smoothstep(1.04, .9, abs(e)) * body_;
      float turnE = exp(-pow((abs(e) - .84) / .13, 2.)), glint = exp(-pow((e - .35 * sin(uTime * 23. + vSeed * 50.)) / .12, 2.));
      over(col, nl, a, mix(srgb(bumble ? vec3(.5, .45, .4) : vec3(.78, .79, .8)), vec3(.8), glint * .5), vec3(0, 0, 1), in_ * (.1 + .17 * turnE + .12 * glint) * (.75 + .25 * smoothstep(.2, .8, R / L)));
    } else {
      float sp = hover ? .62 : bumble ? .42 : .2;
      vec3 tint = srgb(bumble ? vec3(.5, .42, .33) : hover ? vec3(.82, .83, .85) : vec3(.74, .71, .66));
      float mem = bumble ? .17 : hover ? .08 : .12;
      for (int i = 0; i < 2; i++) {
        bool fore = i == 1;
        vec3 w = fore ? beeWing(m, vec2(.22, .1), 3.1416 - sp, hover ? .82 : .8, hover ? .2 : .18)
                      : beeWing(m, vec2(.14, .1), 3.1416 - sp - .12, .56, .13);
        float inw = cover(w.x);
        vec2 P = vec2(w.y * (fore ? .8 : .56), w.z);
        float vn = beeVeins(P, fore ? .8 : .56, fore) * inw;
        float irid = vnoise(P * vec2(9., 3.) + vSeed * 9.);
        vec3 wc = mix(tint, tint * vec3(1.1 + .2 * sin(irid * 9.), 1., 1.1 + .2 * cos(irid * 9.)), .5);
        wc = mix(wc, srgb(vec3(.22, .16, .1)), vn);
        float aw = max(inw * mem, vn * (hover ? .35 : .6)) + smoothstep(.0, -.004, w.x) * smoothstep(-.012, -.004, w.x) * .12 * inw;
        over(col, nl, a, wc, vec3(0, 0, 1), aw);
      }
    }
    gloss = mix(mix(.6, .12, body), .9, step(body, a - .001)) ;
    gloss = max(gloss, eyes * .8) + (hover ? .3 : 0.) * body;
    trans = mix(.7, 0., body);
  } else if (k < 5.5) {
    // ── a butterfly: each side a hindwing and the forewing over it (wings.ts: their maps), raised by the wing angle
    // (seen from above, narrower as they rise), painted scale by scale; then the body, furred, and the antennae ──
    float ang = vWing, cy = max(cos(ang), .05), side = sign(q.y);
    bool white = k < 3.5, blue = k > 3.5 && k < 4.5, copper = k > 4.5;
    vec2 w = vec2(q.x, abs(q.y) / cy);
    float px = max(fwidth(w.x), fwidth(q.y));
    gloss = blue ? .16 : .12; trans = white ? .5 : .3;
    vec3 hair = white ? vec3(.7, .7, .66) : blue ? vec3(.6, .66, .76) : vec3(.6, .53, .42);
    vec3 skin = white ? vec3(.16, .17, .17) : blue ? vec3(.15, .16, .2) : vec3(.15, .14, .12);
    // (its front feet, holding on: under the wings)
    {
      vec2 m = vec2(q.x, abs(q.y)); float g = vDo.x + (q.y < 0. ? 3.14159 : 0.), tk = 1. - vOn;
      float dl = min(legAt(m, vec2(.33, .05), vec2(.43, .13), vec2(.56, .15), .0065, g, tk), legAt(m, vec2(.27, .07), vec2(.38, .22), vec2(.46, .3), .0065, g + 3.14159, tk));
      over(col, nl, a, srgb(mix(skin, hair, .12)), vec3(0, 0, 1), cover(dl) * vOn);
    }
    int L0 = white ? 0 : blue ? 2 : 4;
    vec2 sunC = vec2(dot(uSun, vF), dot(uSun, vL) * side);   // (the sun, as this wing lies)
    for (int i = 0; i < 2; i++) {
      bool fore = i == 1;
      int L = L0 + (fore ? 0 : 1);
      vec4 T = wingAt(w, L), mk = uWingMark[L];
      float d = T.x, u = T.z, len = uWingBox[L].w;
      vec2 p = w - mk.zw; float r = length(p), ph = atan(p.y, p.x);
      // (how far this is the outer edge's part, the front edge's, the inner edge's)
      float front = smoothstep(mk.x - .1, mk.x - .25, u), inner = smoothstep(mk.y + .1, mk.y + .3, u), outer = (1. - front) * (1. - inner);
      // (the fringe: longest along the outer edge; the wing itself ends where it begins)
      float frw = (white ? .013 : blue ? .046 : .03) * mix(1., fore ? .3 : .8, front) * mix(1., .75, inner);
      float dm = d + frw, deep = -dm;                                       // (deep: how far in from the wing's own edge)
      // (hairs and streaks run out from the root; the scales lie in rows across them, each its own shade)
      float h1 = mix(vnoise(vec2(ph * 95., r * 5.) + float(L) * 7.), .5, clamp(px * 95. / max(r, .1) - .4, 0., 1.));
      float h2 = vnoise(vec2(ph * 26., r * 2.5) + float(L) * 3.), n1 = vnoise(p * 9. + float(L)), n2 = vnoise(p * 34. + float(L) * 5.);
      vec2 sc = rot(p, fore ? -.95 : -2.2) / vec2(.0064, .0048); sc.x += .5 * floor(sc.y);
      vec2 ci = floor(sc), cf = fract(sc).yx;
      float fine = clamp(1.6 - px / .0048 * 1.5, 0., 1.), h = hash12(ci + float(L) * 17.), hb = hash12(ci * 1.7 + 5.);
      // (dust: dark scales lying thickly or thinly: whole scales near, their average far)
      #define DUST(x) mix(clamp(x, 0., 1.), smoothstep(h, h + .15, (x) * 1.15), fine)
      float vn = T.y, vein = 1. - smoothstep(.0035 - px * .5, .0035 + px, vn);
      vein *= clamp(.007 / px, 0., 1.) * smoothstep(0., .02, deep);
      float spot = T.w + (n2 - .5) * .016;
      vec3 c, fr;
      if (white) {
        c = mix(fore ? vec3(.93, .935, .925) : vec3(.93, .925, .865), vec3(.93, .91, .8), .5 * smoothstep(.09, .0, deep));
        // (grey dust at the root, streaming out along the veins, bluish; the tip and the spots, thinning at their edges)
        float dust = (fore ? 1.05 : .8) * exp(-r * (fore ? 3.6 : 5.)) * (.35 + 1.1 * h2) + .05 * smoothstep(.75, .2, r);
        dust += .3 * smoothstep(.05, 0., vn) * smoothstep(.6, .15, r);
        c = mix(c, vec3(.4, .42, .45), DUST(dust) * .8);
        c = mix(c, vec3(.33, .29, .29), DUST(smoothstep(.035, -.03, spot) * (fore ? .97 : .75)) * .93);
        if (fore) c = mix(c, vec3(.74, .69, .52), front * smoothstep(.028, .004, deep) * .8);          // (the front edge tan)
        c = mix(c, vec3(.74, .73, .64), vein * .75);
        fr = vec3(.93, .92, .87);
      } else if (blue) {
        c = mix(vec3(.27, .43, .74), vec3(.41, .45, .88), smoothstep(.08, .5, r));
        c = mix(c, vec3(.46, .5, .92), smoothstep(.45, .85, r) * .8);
        // (mauve-grey between the veins, where the blue does not catch the light)
        c = mix(c, vec3(.5, .47, .6), smoothstep(.02, .07, vn) * smoothstep(.22, .6, n1 + .3 * (h2 - .5)) * smoothstep(.2, .45, r) * (fore ? .8 : .4));
        c = mix(c, vec3(.62, .69, .97), smoothstep(.012, .001, vn) * (.6 * smoothstep(.75, .1, r) + .15));   // (pale, bright veins)
        c = mix(c, vec3(.13, .2, .36), DUST(.75 * exp(-r * 7.) * (.3 + 1.2 * h2)) * .7);                    // (dark at the root)
        // (the hindwing's front, brown where the forewing lies over it; both brown at the edge, dark dots along it)
        if (!fore) c = mix(c, vec3(.42, .35, .36), DUST(smoothstep(.2, .1, deep + (n1 - .5) * .05) * front) * .85);
        c = mix(c, vec3(.16, .13, .2), DUST(smoothstep(.012, -.012, spot) * (fore ? .45 : .8)));
        float line = smoothstep(.026, .008, deep + (n2 - .5) * .012 - .01 * smoothstep(.03, 0., vn)) * mix(1., fore ? .35 : 1., front);
        c = mix(c, vec3(.24, .2, .23), DUST(line));
        fr = vec3(.99, .985, .97);
      } else {
        vec3 brown = mix(vec3(.3, .245, .22), vec3(.43, .36, .31), h1 * .6 + .4 * n1);
        if (fore) {
          c = mix(vec3(.92, .42, .04), vec3(.84, .31, .02), .7 * smoothstep(.55, .1, r) + .3 * n1);
          c = mix(c, vec3(.4, .27, .17), DUST(.9 * exp(-r * 4.2) * (.3 + h2) + .2 * inner * smoothstep(.14, .02, deep)));
          c = mix(c, vec3(.55, .25, .08), vein * .65);
          float edge = max(outer * smoothstep(.135, .1, deep + (n2 - .5) * .03 - .02 * smoothstep(.03, 0., vn)), smoothstep(.045, .02, deep + (n2 - .5) * .012));
          c = mix(c, brown * .82, DUST(edge * 1.05));
        } else {
          c = brown;
          c = mix(c, vec3(.2, .16, .15), smoothstep(.4, .75, h2) * .45);                                   // (dark and pale streaks, out from the root)
          // (an orange flush at the cell; the orange band, notched at both sides)
          float flush = smoothstep(.16, .03, length((w - vec2(.0, .36)) * vec2(1., .8)));
          c = mix(c, vec3(.72, .36, .13), flush * .65 * (.5 + .7 * h1));
          float band = smoothstep(mk.y + .04, mk.y - .02, u);
          float taper = .135 * smoothstep(mk.x - .02, mk.x + .3, u);
          band *= smoothstep(.02, .06, taper) * smoothstep(.022, .035, deep) * smoothstep(.012, -.012, deep - .035 - taper + .02 * smoothstep(.03, 0., vn));
          c = mix(c, vec3(.9, .36, .05), DUST(band * 1.05));
          c = mix(c, c * .75, vein * .6);
        }
        c = mix(c, vec3(.07, .05, .045), DUST(smoothstep(.012, -.012, spot) * 1.05));
        fr = mix(vec3(.45, .38, .33), vec3(.8, .75, .69), smoothstep(.0, .6, dm / frw));
      }
      // (each scale: its own shade, lit at its tip; and the wing not flat: it dips between the veins, which stand up)
      c *= mix(1., (.9 + .2 * hb) * mix(.94, 1.05, cf.y), fine);
      vec2 o1 = sunC * .012;
      float lie = clamp(wingAt(w - o1, L).y, 0., .05) - clamp(wingAt(w + o1, L).y, 0., .05);
      c *= 1. + clamp(lie * (white ? 7. : 5.), -.16, .12);
      // (long hairs over the root, and along the inner edge by the body)
      vec3 hairC = white ? vec3(.62, .66, .68) : blue ? vec3(.38, .6, .85) : vec3(.55, .48, .42);
      float hairy = max(smoothstep(.3, .06, r), fore ? 0. : inner * smoothstep(.16, .02, deep) * .8) * smoothstep(.52, .8, h1);
      c = mix(c, hairC, hairy * (white ? .5 : .65));
      // (the fringe: hairs out past the edge, uneven)
      float s1 = mix(vnoise(vec2(u * 260. + 40. * dm, 1.5)), .5, clamp(px * 200. - .5, 0., 1.)), s2 = vnoise(vec2(u * 90., 7.5));
      float in1 = cover(dm + (s1 - .5) * .008);
      vec3 cw = mix(fr * (.8 + .3 * s1) * mix(.85, 1.05, clamp(dm / frw, 0., 1.)), c, in1);
      float aw = max(in1, cover(d + frw * (.75 * s1 + .2 * s2 - .1)) * mix(1., .55 + .5 * s1, clamp(dm / frw, 0., 1.)));
      aw = min(aw, 1.) * step(d, .045);
      // (a little arched, front to back and out; the forewing's shade on the hindwing)
      vec3 wn = normalize(vec3(.1 * (fore ? 1. : -1.) * (.5 - r), -side * (sin(ang) + (r - .5) * .18), cos(ang)));
      if (fore) col *= 1. - .45 * smoothstep(.07, -.01, d) * a;
      over(col, nl, a, srgb(cw), wn, aw);
    }
    // ── the body: thorax and abdomen in fur, the head and its eyes, the palps; the antennae ──
    // (feeding, its tongue is uncurled down to the florets, dabbing from one to the next)
    if (vDo.y > .01) {
      float dab = .035 * sin(uTime * 2.3 + vSeed * 30.) * vDo.y, L = .42 * vDo.y;
      vec2 k = vec2(.5 + L * .55, dab * .3 + .03), e = vec2(.5 + L, dab);
      over(col, nl, a, srgb(vec3(.12, .08, .06)), vec3(0, 0, 1), cover(min(limb(q, vec2(.48, 0.), k, .01, .008), limb(q, k, e, .008, .005))));
    }
    // (abdomen: slim, in segments, each with a paler hind edge, its short hairs lying back)
    float ry = (copper ? .066 : .054) * (1. - .45 * smoothstep(-.1, -.42, q.x)) * (1. - .2 * smoothstep(-.02, .1, q.x));
    vec2 ab = vec2(-.12, 0), abr = vec2(.29, ry);
    vec2 fab = furOf(q, ab, abr, .012, 110., vSeed * 20.);
    float sgm = fract((q.x + .5) / .062 + .25 * pow(q.y / ry, 2.)), edge = abs(q.y) / ry;
    vec3 cab = mix(skin, hair, clamp(.1 + .28 * fab.y + .6 * smoothstep(.35, 1., edge), 0., 1.)) * mix(.75, 1.1, fab.y);
    cab = mix(cab, hair * .9, smoothstep(.25, .02, sgm) * .35) * mix(.72, 1., smoothstep(0., .18, 1. - sgm));
    col *= 1. - .35 * smoothstep(.1, 0., ell(q, vec2(0, 0), vec2(.46, .1)));   // (the body's shade on the wings by it)
    over(col, nl, a, srgb(cab), dome(q, ab, vec2(.3, ry * 1.1)), fab.x);
    // (thorax: long soft hairs lying back over it, longest at its sides; darker down the middle of its back)
    vec2 tc = vec2(.23, 0), trr = vec2(.13, .08);
    vec2 fth = furOf(q, tc, trr, .042, 90., vSeed * 30.);
    float ft = fth.y, ft2 = vnoise(q * 30. + vSeed * 9.);
    vec3 cth = mix(skin, hair, clamp(.12 + .5 * ft + .5 * smoothstep(.25, 1., abs(q.y) / trr.y) - .25 * smoothstep(.03, .0, abs(q.y)), 0., 1.)) * mix(.7, 1.12, ft);
    if (!blue) cth = mix(cth, vec3(.66, .6, .4), smoothstep(.3, .36, q.x) * .4 * (.5 + ft));   // (a yellowish collar)
    over(col, nl, a, srgb(cth), dome(q, tc, vec2(.17, .115)), fth.x);
    // (head, the eyes at its sides with their facets, the hairy palps in front)
    vec2 hc = vec2(.44, 0);
    float dhd = ell(q, hc, vec2(.062, .06)) - .05 * ft2;
    over(col, nl, a, srgb(mix(skin, hair, .3 * ft)), dome(q, hc, vec2(.062, .06)), cover(dhd));
    vec2 ec = vec2(.455, .045), em = vec2(q.x, abs(q.y));
    float de = ell(em, ec, vec2(.036, .029));
    vec2 fc = em * 260.; float facet = smoothstep(.2, .45, length(fract(fc + vec2(.5 * floor(fc.y), 0.)) - .5));
    facet = mix(facet, .5, clamp(fwidth(fc.x) - .4, 0., 1.));
    vec3 eye = (white ? vec3(.36, .38, .3) : blue ? vec3(.12, .11, .1) : vec3(.18, .12, .08)) * (.8 + .3 * facet);
    if (white) eye *= mix(.65, 1., smoothstep(.25, .45, vnoise(em * 120.)));
    over(col, nl, a, srgb(eye), dome(em, ec, vec2(.036, .029)), cover(de));
    float dpl = ell(em, vec2(.515, .013), vec2(.045, .013)) - .1 * ft;
    over(col, nl, a, srgb(mix(skin, hair, .6 * ft)), vec3(0, 0, 1), cover(dpl) * .95);
    // (antennae: a thin stalk ringed black and white, a club at its end)
    vec2 an = vec2(q.x - .48, abs(q.y) - .025), dir = normalize(vec2(1., .5));
    float along = dot(an, dir), across = abs(dot(an, vec2(-dir.y, dir.x))), L = .52;
    float stalk = along > 0. && along < L ? across - .0045 : 1.;
    float club = length(vec2((along - L) / 3.4, across)) - .0125;
    float ring = step(.5, fract(along * 52.));
    ring = mix(ring, .5, clamp(fwidth(along * 52.) * 2. - .5, 0., 1.));
    vec3 cant = club < 0. ? (copper ? vec3(.12, .07, .04) : vec3(.07)) * (along > L + .03 ? 1.6 : 1.) : mix(vec3(.06), vec3(.75), ring * (white || blue ? .9 : .5));
    over(col, nl, a, srgb(cant), vec3(0, 0, 1), cover(min(stalk, club)) * .95);
    gloss = mix(gloss, .55, cover(de));
    trans = mix(trans, 0., max(max(fab.x, fth.x), cover(dhd))); gloss = mix(gloss, .03, max(fab.x, fth.x) * (1. - cover(de)));
  } else {
    // ── a seed under its down: fine rays from the middle, a fringe of fluff, the seed's stalk a dot ──
    float r = length(q), ang = atan(q.y, q.x) + vSeed * 6.283, N = 28.;
    float s = ang * N / 6.2831853, f = fwidth(s);
    float ray = (1. - smoothstep(.0, .06 + f, abs(fract(s) - .5))) ;
    ray = mix(.3, ray, clamp(1.5 - f * 2.5, 0., 1.));   // (rays closer than pixels: their average)
    float disc = smoothstep(.95, .75, r) * smoothstep(.06, .14, r);
    a = ray * disc * mix(.55, .9, smoothstep(.5, .9, r)) + smoothstep(.1, .05, r) * .9;
    col = mix(vec3(.96, .95, .92), vec3(.35, .3, .22), smoothstep(.12, .05, r));
    gloss = .1; trans = .9;
  }
  if (uShadowPass > .5) { if (a < .5 || k > 5.5 || vGone > .01) discard; gl_FragDepth = gl_FragCoord.z; o = vec4(1); return; }
  if (a < .02) discard;
  gl_FragDepth = vDepth;
  vec3 wn = normalize(vF * nl.x + vL * nl.y + cross(vF, vL) * nl.z);
  vec3 c = shade(col, wn, vW, gloss, trans);
  o = vec4(tonemap(c), min(1., a * 1.03) * (1. - vGone));   // (so what is solid is wholly so: coverage from alpha leaves holes below 1)
}`;

/** rocks (rocks.ts): a sphere of points pushed out to the rock's shape (lumps, and a few faces with rounded edges),
 *  stretched to its half-axes, turned, half sunk; lichen, moss, grain and cracks drawn here */
const ROCK_SHAPE = `
float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
`;
export const ROCK_VS = HEAD + ROCK_SHAPE + `
in float aStone;
in vec3 aV;              // a point on the unit sphere
in vec4 aA, aB, aC;      // (x, y, z of its middle, turn), (half-axes a, b, c, seed), (lichen, moss, tint, height)
out vec3 vW, vN, vO; out float vHollow, vBed; flat out vec4 vC; flat out float vSeed, vStone;
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
// the rock's radius toward d (unit): lumps, cut by its faces (x), and how far that is above its lumps' mean (y)
vec2 rockR(vec3 d, float s) {
  vec3 o = vec3(s * 17.3, s * 31.7, s * 7.1);
  float lump = (vnoise3(d * 1.5 + o) - .5) * .5 + (vnoise3(d * 3.7 + o * 1.3) - .5) * .16 + (vnoise3(d * 9. + o) - .5) * .04;
  if (aStone > 1.5) {
    float bed = max(.01,abs(d.z-.32*d.x+.11*d.y));
    float edge = max(.01,abs(.21*d.x+d.y)), joint = max(.01,.83*d.x-.63*d.y);
    float grain = .11*lump;
    float outline = min(min((.87+grain)/max(.01,abs(d.x+.12*d.y)),
      (.99+grain)/max(.01,abs(.65*d.x+.72*d.y))),(.85+.07*s+grain)/edge);
    float foot = smin(outline,(.31+grain)/bed,.045);
    float middle = smin(min(outline,(.84+grain)/joint),(.51+grain)/bed,.04);
    float crown = smin(min(min(outline,(.69+grain)/joint),(.77+grain)/edge),(.72+grain)/bed,.04);
    return vec2(max(foot,max(middle,crown)),lump);
  }
  float r = 1. + lump;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    vec3 n = normalize(vec3(hash11(s * 13.1 + fi * 1.7) - .5, hash11(s * 7.7 + fi * 3.1) - .5, hash11(s * 5.3 + fi * 2.3) - .3));
    float c = dot(d, n);
    if (c > .05) r = smin(r, (.66 + .22 * hash11(s * 3.9 + fi * 5.7)) / c, .035);
  }
  if (aStone > .5) {
    if (aB.x < .15) {
      float fracture = (.70 + .08*s) / max(.01, abs(.83*d.x - .38*d.y + .36*d.z));
      r = smin(r, fracture, .022);
    } else r = mix(r, 1.+lump, .35);
  }
  return vec2(r, lump);
}
void main() {
  vec3 d = normalize(aV), t1 = normalize(cross(d, abs(d.z) < .9 ? vec3(0, 0, 1) : vec3(1, 0, 0))), t2 = cross(d, t1);
  float s = aB.w, e = .02;
  vec2 rr = rockR(d, s);
  vec3 S = d * rr.x, S1 = normalize(d + t1 * e), S2 = normalize(d + t2 * e);
  S1 *= rockR(S1, s).x; S2 *= rockR(S2, s).x;
  vec3 n = normalize(cross(S1 - S, S2 - S));
  if (dot(n, d) < 0.) n = -n;
  vec3 ax = aB.xyz, O = S * ax;
  n = normalize(n / ax);
  float cs = cos(aA.w), sn = sin(aA.w);
  mat2 R = mat2(cs, sn, -sn, cs);
  vec3 P = vec3(aA.xy + R * O.xy, aA.z + O.z);
  vW = P; vN = vec3(R * n.xy, n.z); vO = O; vHollow = -rr.y; vC = aC; vSeed = s; vStone = aStone;
  vBed = ax.z * (S.z - .32*S.x + .11*S.y);
  gl_Position = uVP * vec4(P, 1.);
}`;
export const ROCK_FS = HEAD + LIGHT + ROCK_SHAPE + `
in vec3 vW, vN, vO; in float vHollow, vBed; flat in vec4 vC; flat in float vSeed, vStone;
out vec4 o;
float fbm(vec3 p) { return vnoise3(p) * .5 + vnoise3(p * 2.03 + 1.7) * .3 + vnoise3(p * 4.1 + 3.1) * .2; }
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec3 q = vO + vSeed * 13.7, n = normalize(vN);
  float px = pixAt(vW);
  // (relief: a weathered, pitted face, the finer fading out when finer than a pixel)
  float f1 = 1. - smoothstep(.004, .02, px), f2 = 1. - smoothstep(.001, .005, px);
  const float E = .015;
  float h0 = fbm(q * 30.), h1 = vnoise3(q * 140.);
  vec3 g = (vec3(fbm(q * 30. + vec3(E, 0, 0)), fbm(q * 30. + vec3(0, E, 0)), fbm(q * 30. + vec3(0, 0, E))) - h0) / E * f1 * .09
         + (vec3(vnoise3(q * 140. + vec3(E, 0, 0)), vnoise3(q * 140. + vec3(0, E, 0)), vnoise3(q * 140. + vec3(0, 0, E))) - h1) / E * f2 * .03;
  n = normalize(n - (g - n * dot(g, n)));
  // the stone: grey, a little warm or cool, blotched and streaked, with fine grains and the odd crack
  float b1 = fbm(q * 6.), b2 = vnoise3(q * 23.);
  vec3 alb = mix(vec3(.055, .052, .047), vec3(.13, .126, .116), b1 * .75 + b2 * .25) * mix(vec3(1.07, 1., .9), vec3(.93, .98, 1.06), vC.z);
  float gr = vnoise3(q * 700.), f3 = 1. - smoothstep(.0007, .003, px);
  alb *= 1. + ((smoothstep(.72, .8, gr) * .25 - smoothstep(.3, .22, gr) * .2)) * f3;
  float crack = (1. - smoothstep(.0, .018 + px * 3., abs(vnoise3(q * 9.) - .5))) * smoothstep(.55, .75, vnoise3(q * 2.1 + 4.));
  alb *= 1. - crack * .35;
  if (vStone > 1.5) {
    // Parallel cleavage surfaces weather pale above and run out in darker seams around a broken edge.
    float layer = vBed * 129. + .27 * fbm(q * 19.) + .2 * vSeed;
    float planes = abs(fract(layer + .5) - .5);
    float seam = (1. - smoothstep(.035,.15+fwidth(layer),planes)) * (1.-smoothstep(.22,.75,fwidth(layer)));
    float flake = fbm(vec3(q.xy*63.,vBed*260.));
    vec3 slate = mix(vec3(.039,.052,.065),vec3(.125,.151,.158),smoothstep(.25,.76,b1*.5+flake*.5));
    vec2 slateUV = vec2(q.x + .24*q.y,q.y - .3*q.x);
    float joint = abs(vnoise(slateUV*vec2(16.,5.)+.32*vnoise(slateUV*45.))-.51);
    slate *= 1.-.40*(1.-smoothstep(.004,.019+px*7.,joint))*smoothstep(.39,.68,b2);
    alb = slate * (1. - seam*(.64-.36*max(n.z,0.))) * (.86+.24*b2);
    alb += vec3(.045,.048,.05) * smoothstep(.58,.74,flake)*max(n.z,0.);
  } else if (vStone > .5) {
    // Feldspar, clear quartz and dark mica occur at different grain sizes; their average survives at distance.
    float warp = vnoise3(q*42.);
    float feldspar = vnoise3(q*138.+warp), quartz = vnoise3(q*215.-warp), mica = vnoise3(q*320.+warp);
    float resolved = 1.-smoothstep(.0014,.007,px);
    vec3 granite = mix(vec3(.143,.126,.107),vec3(.27,.248,.224),b1);
    granite = mix(granite,vec3(.345,.261,.222),smoothstep(.50,.70,feldspar)*resolved);
    granite = mix(granite,vec3(.45,.432,.38),smoothstep(.54,.76,quartz)*resolved);
    granite = mix(granite,vec3(.031,.032,.029),smoothstep(.61,.79,mica)*resolved);
    alb = granite * (1.-.46*crack) * (.80+.36*b2);
  }
  // (darker in its hollows, the hollows where the moss starts)
  float hol = smoothstep(-.02, .12, vHollow + (h0 - .5) * .1);
  alb *= 1. - hol * .3;
  // lichen: crusts in rounded patches, mostly on its top and sunny side: grey-green, some orange, black dots
  float up = smoothstep(-.1, .7, n.z) * (.6 + .4 * smoothstep(-.3, .5, dot(n.xy, uSun.xy)));
  // (each crust a rough disc, 1 to 5 cm, growing out from its middle: a paler rim, a darker, cracked middle; where
  // they are thick they run into each other)
  float lich = 0., ring = 0., which = 0.;
  vec3 cq = q * 30., ci = floor(cq);
  for (int k = 0; k < 8; k++) {
    vec3 cc = ci + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1) - .5 + vec3(hash13(ci + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1)), hash13(ci + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1) + 7.), hash13(ci + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1) + 13.));
    float rad = .25 + .55 * hash13(cc * 1.7), dd = length(cq - cc) / rad + (vnoise3(cq * 4.) - .5) * .35;
    float here = step(.82 - vC.x * .3, hash13(cc * 2.3 + 5.)) * (1. - smoothstep(.92, 1., dd));
    if (here > lich) { lich = here; ring = smoothstep(.55, .9, dd); which = hash13(cc * 3.1 + 2.); }
  }
  lich *= up * (1. - hol) * smoothstep(.4, .6, fbm(q * 4.) + vC.x * .2);
  vec3 lc = which > .9 ? vec3(.26, .14, .02) : which > .45 ? vec3(.13, .145, .1) : vec3(.17, .17, .14);
  lc *= (.7 + .6 * vnoise3(q * 220.)) * mix(.8, 1.15, ring);
  alb = mix(alb, lc, lich * .7);
  alb = mix(alb, vec3(.025, .024, .02), smoothstep(.8, .84, vnoise3(q * 55. + 7.)) * up * vC.x * .85);
  // moss: in its hollows, round its foot, and on its shaded side; velvety, more where it is damp
  float shadeSide = smoothstep(.1, -.6, dot(n.xy, uSun.xy)) * (1. - smoothstep(.5, .9, n.z));
  float m = vC.y * (smoothstep(min(.06, vC.w * .3), .0, vW.z) * .9 + shadeSide * .5 + hol * .8) * smoothstep(.3, .6, fbm(q * 18. + 1.) + .2);
  m = clamp(m, 0., 1.) * (1. - lich);
  float mm = smoothstep(.25, .55, m);
  // (moss: a pile of tiny shoots, their tips catching the light, the gaps between them dark)
  float tuft = mix(.6, .35 + 1.3 * smoothstep(.35, .8, vnoise3(q * 600.)), f3) * (.6 + .8 * vnoise3(q * 160.));
  alb = mix(alb, vec3(.024, .044, .011) * tuft, mm);
  n = normalize(n + (vec3(vnoise3(q * 300.), vnoise3(q * 300. + 4.), 0.) - .5) * mm * f2 * 1.2);
  // (soil splashed up its foot)
  alb = mix(alb, vec3(.045, .036, .026), smoothstep(min(.025, vC.w * .2), .0, vW.z) * .75);
  vec3 c = shade(alb, n, vW, .12 * (1. - mm) * (1. - lich), mm * .15);
  o = vec4(tonemap(c), 1.);
}`;
