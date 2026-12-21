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

import { CLOUDS_GLSL, FRONTS_GLSL } from './weather';

export const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform mat4 uVP;
uniform float uTime, uWind, uShadowPass, uPixK, uCamH;
uniform vec2 uWindDir;
// how much the plants cover the ground here (1 dense … toward 0 bare earth): a texel at each corner of the tiles in
// view, between them as between a tile's corners
uniform sampler2D uCover;
uniform vec4 uCoverO;    // the first tile's corner (x, y), a tile's size, and 0
uniform vec2 uCoverN;    // corners across and up
float coverAt(vec2 p) { return texture(uCover, ((p - uCoverO.xy) / uCoverO.z + .5) / uCoverN).r; }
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
  b *= 1.15 / (.55 + .45 * pl.w);
  // (a finger moves a stem aside by a few centimetres, not over: the lean carries a low part by its angle, a high one
  // only so far, its stem curving; each part keeps its distance from the root)
  float th = min(length(b), 1.3), off = .075 * tanh(sin(th) * z / .075);
  off = min(off, z * .95);
  vec2 dir = b / max(length(b), 1e-5);
  return vec3(dir * off, sqrt(max(z * z - off * off, 0.)) - z);
}
vec3 sway(vec4 pl, float z) {
  float h = clamp(z / .5, 0., 1.6), k = h * h / pl.w;
  vec3 fr = frontsAt(pl.xy);
  vec2 w = windAt(pl.xy, fr);
  float f = 1.5 / sqrt(pl.w) + .7, o = sin(uTime * f + pl.z);
  // (behind a gust front each plant rocks at its own pace, dying away)
  w += uWindDir * fr.y * smoothstep(0., .5, fr.z) * exp(-fr.z * .8) * sin(fr.z * f * 1.15) * .28;
  vec2 d = (w * (.72 + .28 * o) + vec2(-w.y, w.x) * .16 * sin(uTime * f * 1.63 + pl.z * 2.1)) * k * .055
         + vec2(sin(uTime * f * .71 + pl.z), cos(uTime * f * .93 + pl.z * 1.3)) * k * .0035;
  return vec3(d, -dot(d, d) / (2. * max(z, .02))) + touched(pl, z);
}
vec2 swayTilt(vec4 pl, float z) { return (sway(pl, z + .01).xy - sway(pl, z).xy) / .01; }
// a flower head's age, from its seed: x how open (a few still opening, .45 … .85), y how far past its best (a few: 0 … 1)
vec2 headState(float seed) { float s = hash11(seed * 53.1 + 1.7); return vec2(s < .13 ? .45 + s * 3. : 1., smoothstep(.85, 1., s)); }
// world metres per pixel at height z (the camera looks straight down)
float pixAt(float z) { return uPixK * max(uCamH - z, .05); }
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
uniform vec3 uSun, uEye;
uniform sampler2DShadow uShadow;
uniform mat4 uLightVP;
uniform float uExposure, uShadowTexel;
uniform float uOpen;     // how far out of the plants' shade a surface stands (a rock's: it holds them off)
float shadowAt(vec3 wp, vec3 n) {
  vec4 s = uLightVP * vec4(wp + n * .0012 + uSun * .0015, 1.);
  vec3 c = s.xyz / s.w * .5 + .5;
  if (any(lessThan(c, vec3(0))) || any(greaterThan(c, vec3(1)))) return 1.;
  float t = uShadowTexel, z = c.z - .0006, sh = 0.;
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
  return uLinear > .5 ? c : grade(c);
}
// gloss: a waxy sheen; trans: light through a thin leaf or petal
// The light in a meadow is mostly light that has been through or off leaves: a shadow cast by a leaf is lit green by
// the light coming through it, and deep in the plants the light is green, bounced between them. A thin leaf or petal
// lit from behind glows with its own colour.
vec3 shade(vec3 alb, vec3 n, vec3 wp, float gloss, float trans) {
  vec3 V = normalize(uEye - wp);
  if (dot(n, V) < 0.) n = -n;
  float sh = shadowAt(wp, n), ao = canopy(wp), nl = dot(n, uSun);
  // (under a cloud, its shadow cast along the sun: a tenth of the sun gets through, and the sky, lit by the cloud,
  // is brighter, greyer)
  float sunny = sunlitAt(wp.xy - uSun.xy / uSun.z * wp.z);
  vec3 sun = vec3(1., .92, .77) * 3.3 * mix(.1, 1., sunny), sky = mix(vec3(.62, .67, .74) * 1.05, vec3(.44, .6, .86) * .62, sunny);
  vec3 leafy = vec3(.2, .34, .08) * mix(.45, 1., sunny);
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(n, H), 0.), 36.) * gloss, fres = pow(1. - max(dot(n, V), 0.), 4.) * .15;
  vec3 through = sun * leafy * .2;                        // (sunlight that has come through one leaf)
  vec3 direct = sun * sh + through * (1. - sh);
  float wrap = max(nl + .25, 0.) / 1.25;                  // (a thin, soft thing lit a little round its edge)
  vec3 lit = alb * (sky * (.55 + .45 * n.z) * ao
                  + direct * (mix(max(nl, 0.), wrap, trans * .3) * mix(.35, 1., ao))
                  + leafy * .42 * (1. - ao) * mix(.6, 1., n.z * .5 + .5));   // (bounced between the plants)
  lit += alb * alb * sun * max(-nl, 0.) * trans * 1.2 * sh * mix(.3, 1., ao);   // (lit from behind: its colour, deeper)
  return lit + sun * spec * sh * ao * .22 + sky * fres * ao;
}
`;

/** blades: grass, needles, stems. a quadratic curve, a strip of 7 segments */
export const BLADE_VS = HEAD + `
in vec2 aV;      // x: along (0 … 1), y: across (-1 … 1)
in vec4 aR, aM, aT, aC, aP;
out vec3 vW, vN, vCol; out float vS, vSide, vSeed, vAlpha, vGust; flat out float vKind;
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
  float taper = kind < .5 ? 1. - pow(s, 1.6) * .96 : kind < 1.5 ? 1. - .35 * s : 1. - s * s * .9;
  float w = aR.w * taper, px = pixAt(P.z) * .8;
  // (a blade thinner than a pixel is drawn a pixel wide and that much fainter: its coverage)
  vAlpha = clamp(w / px, .15, 1.);
  P += side * aV.y * max(w, px) * .5;
  vec3 n = normalize(cross(side, tg));
  if (n.z < 0.) n = -n;
  if (kind > .5 && kind < 1.5) n = normalize(n * sqrt(1. - aV.y * aV.y * .85) + side * aV.y * .9);
  // (a gust front bending it over: its paler side, and the light on it, show, more the higher up)
  vGust = frontsAt(aP.xy).x * smoothstep(.0, .2, P.z) / sqrt(aP.w);
  vW = P; vN = n; vCol = aC.rgb; vS = s; vSide = aV.y; vSeed = aT.w; vKind = kind;
  gl_Position = uVP * vec4(P, 1.);
}`;

export const BLADE_FS = HEAD + LIGHT + `
in vec3 vW, vN, vCol; in float vS, vSide, vSeed, vAlpha, vGust; flat in float vKind;
out vec4 o;
void main() {
  if (uShadowPass > .5) { if (vAlpha < .45) discard; o = vec4(1); return; }
  vec3 alb = vCol;
  if (vKind < .5) {
    alb *= mix(.82, 1.12, 1. - abs(vSide));                                    // midrib
    alb = mix(alb, vec3(.32, .27, .1), smoothstep(.8, 1., vS) * step(.6, vSeed) * .6);   // a dry tip
    alb *= mix(.5, 1., smoothstep(0., .4, vS));
  } else if (vKind > 1.5) alb *= mix(.8, 1.15, vS);
  alb = mix(alb, alb * 1.5 + vec3(.03, .04, .02), clamp(vGust, 0., 1.) * .6);
  vec3 c = shade(alb, normalize(vN), vW, vKind > .5 && vKind < 1.5 ? .2 : .55, .6);
  o = vec4(tonemap(c), vAlpha);
}`;

/** leaves: a bent card, 4 × 3 cells, its outline and veins drawn here */
export const LEAF_VS = HEAD + `
in vec2 aV;      // x: along (0 … 1), y: across (-.5 … .5)
in vec4 aA, aB, aC, aP;
out vec3 vW, vN, vCol; out vec2 vUV; out float vGust; flat out float vKind; flat out float vSeed;
// the leaf's surface at mesh point q, before the wind
vec3 leafAt(vec2 q, vec3 f, vec3 rt, vec3 up, float kind) {
  float u = kind > .5 && kind < 1.5 ? q.x - .5 : q.x, v = q.y * (kind > 1.5 ? .4 : 1.);
  float rr = kind > .5 && kind < 1.5 ? length(vec2(u, v)) : u;
  return aA.xyz + (f * u + rt * v + up * (-aB.z * rr * rr + aB.w * abs(v))) * aB.y;
}
vec3 leafSway(vec3 P) { return P + sway(aP, P.z); }
void main() {
  float kind = floor(aC.w), az = aA.w, el = aB.x, len = aB.y, curl = aB.z, fold = aB.w;
  vec3 f = vec3(cos(az) * cos(el), sin(az) * cos(el), sin(el));
  vec3 rt = normalize(cross(f, vec3(0, 0, 1))), up = cross(rt, f);
  float u = kind > .5 && kind < 1.5 ? aV.x - .5 : aV.x, v = aV.y * (kind > 1.5 ? .4 : 1.);
  vec3 P = leafAt(aV, f, rt, up, kind);
  float dA = kind > .5 && kind < 1.5 ? -2. * curl * u : -2. * curl * u, dC = fold * sign(v) - (kind > .5 && kind < 1.5 ? 2. * curl * v : 0.);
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
  vW = P; vN = n; vCol = aC.rgb; vUV = vec2(u, v / (kind > 1.5 ? .4 : 1.)); vKind = kind; vSeed = fract(aC.w);
  gl_Position = uVP * vec4(P, 1.);
}`;

export const LEAF_FS = HEAD + LIGHT + `
in vec3 vW, vN, vCol; in vec2 vUV; in float vGust; flat in float vKind; flat in float vSeed;
out vec4 o;
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
void main() {
  vec2 p = vUV; float d, vein = 0., mark = 0.;
  if (vKind < .5) {          // clover leaflet: obcordate, notched at the tip, a pale chevron
    float lobes = smin(length(p - vec2(.6, .19)) - .3, length(p - vec2(.6, -.19)) - .3, .04);
    d = max(lobes, abs(p.y) - p.x * .95);
    vein = 1. - smoothstep(0., .018, abs(p.y));
    mark = (1. - smoothstep(.015, .05, abs(p.x - .38 - abs(p.y) * .9))) * step(.35, vSeed);
  } else if (vKind < 1.5) {  // lobed: seven shallow lobes, a notch where the stalk meets it, toothed
    float r = length(p), a = atan(p.y, p.x);
    float R = .47 * (.8 + .2 * pow(abs(cos(a * 3.5)), .7)) + .006 * sin(a * 70.);
    R *= .72 + .28 * smoothstep(.05, .55, abs(abs(a) - 3.14159));
    d = r - R;
    vein = (1. - smoothstep(0., .01 + .02 * r, abs(sin(a * 3.5)) * r)) * smoothstep(.02, .08, r);
  } else {                   // lance: pointed, a midrib and side veins
    float w = .5 * pow(max(sin(3.14159 * clamp(p.x, 0., 1.)), 0.), .8) * (1. - .35 * p.x);
    d = max(abs(p.y) - w, max(-p.x, p.x - 1.));
    vein = max(1. - smoothstep(0., .03, abs(p.y)), (1. - smoothstep(0., .05, abs(fract((p.x - abs(p.y) * .8) * 7.) - .5))) * .5);
  }
  float aa = max(fwidth(d), 1e-4), alpha = clamp(.5 - d / aa, 0., 1.);
  if (uShadowPass > .5) { if (alpha < .5) discard; o = vec4(1); return; }
  if (alpha < .02) discard;
  vec3 alb = vCol * mix(1., 1.3, vein * .7) * (.8 + .3 * vSeed) * (vKind > .5 && vKind < 1.5 ? .75 + .25 * smoothstep(.0, .5, length(p)) : 1.);
  alb = mix(alb, vec3(.42, .55, .32), mark * .55);
  alb = mix(alb, alb * 1.4 + vec3(.035, .045, .03), clamp(vGust, 0., 1.) * .55);   // (turned over by a gust: the underside)
  vec3 c = shade(alb, normalize(vN), vW, .7, .7);
  o = vec4(tonemap(c), alpha);
}`;

/** flowers: a disc (a 5 × 5 grid, cupped), drawn petal by petal */
/** the flower heads' petals, shared by the card that draws a small head and the petals that draw a near one */
export const PETAL_GLSL = `
// (a head near enough to be uPetalPx pixels across, of a kind big enough, is drawn with its own petals; uLodPx: the
// main camera's metres per pixel a metre away, in both passes. Higher up it takes more pixels, so fewer are drawn so,
// each head going over to its card at its own height as the camera rises: none all at once)
uniform float uLodPx, uPetalPx;
bool petalled(float sp, float size, float z) { return (sp < 2.5 || sp > 4.5) && 2. * size / (uLodPx * max(uCamH - z, .05)) >= uPetalPx; }
// species: how many petals, their shape, half-width, the disc's radius, layers of petals (head radii)
void speciesOf(float sp, out float n, out float shape, out float W, out float D, out float layers) {
  n = 8.; shape = 0.; W = .37; D = .19; layers = 1.;
  if (sp > .5 && sp < 1.5) { n = 6.; shape = 1.; W = .36; D = .2; }
  else if (sp > 1.5 && sp < 2.5) { n = 15.; shape = 2.; W = .16; D = .3; layers = 2.; }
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
  float jit = (hash11(id) - .5) * .3 * sector;
  L = (1. - .2 * hash11(id * 1.7 + 3.)) * sc * (1. + lopK * cos(kk * sector - lop)) * age.x * (1. - age.y * .3 * hash11(id * 2.9));
  w = W * (.85 + .3 * hash11(id * 2.3));
  phi = kk * sector + jit - rot;
  ord = hash11(id * 3.7) + (layers > 1.5 ? (1. - l) : 0.);
  return !(l >= layers || (hash11(id * 6.7) < age.y * .3 && n < 10.));
}
// the petals near head point p (radius r, angle a): for each, how far outside it p is (negative: inside), its order,
// where p is along it (0 base … 1 tip) and across it (in half-widths of the kind), its id. How many
int petalField(vec2 p, float r, float a, float sp, float seed, out float dist[6], out float ord[6], out float ts[6], out float cs[6], out float ids[6]) {
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  vec2 age = headState(seed);
  float sector = 6.2831853 / n; int m = 0;
  for (float l = 0.; l < 2.; l++) {
    if (l >= layers) break;
    float k0 = floor((a + l * sector * .5) / sector + .5);
    for (float j = -1.; j <= 1.; j++) {
      float id, phi, L, w, o, ll;
      bool here = petalOf(mod(k0 + j, n) + l * n, sp, seed, id, phi, L, w, o, ll);
      float da = a - phi, along = r * cos(da), across = r * sin(da);
      float d = here ? bite(petalD(along, across, L, w, shape, hash11(id * 4.9)), along, across, L, w, id, age) : 1.;
      dist[m] = d; ord[m] = o; ts[m] = along / L; cs[m] = across / W; ids[m] = id; m++;
    }
  }
  return m;
}
// a head's cup (how its petals rise, × r²: a head still opening rises round it), and how high its disc is domed
float cupOf(float sp, float seed) {
  float cup = sp < .5 ? .18 : sp < 1.5 ? .25 : sp < 2.5 ? .05 : sp > 5.5 ? -.08 : .15;
  return cup + (1. - headState(seed).x) * .9;
}
// a near petal's own shape: how high its surface is over the head's plane at s along it, c across (head radii). A
// shallow saucer of cosmos, their broad petals rippling; a scarlet's crumpled bowl; golden rays arching over at the
// tips; chamomile's turned down; a purple star. Edges rolled up a little, each petal tilted its own way, stacked in
// their order; drooping past their best
float petalZ(float s, float c, float L, float w, float id, float ord, float sp, vec2 age, float cup) {
  float t = s / L, x = c / w, r2 = s * s + c * c;
  float tilt = hash11(id * 7.3) - .5, droop = age.y * (.4 + .9 * hash11(id * 2.9));
  float curl = .05, over = -.03, wave = .01, z0 = 0.;
  if (sp < .5) { curl = .06; over = .05; wave = .03; z0 = .03 * abs(x) * w * smoothstep(.05, .5, t); }   // (and a shallow crease down the middle)
  else if (sp < 1.5) { curl = .1; over = -.04; wave = .02; }
  else if (sp < 2.5) { curl = .04; over = .12; wave = 0.; }
  else if (sp > 5.5) { curl = .02; over = .3; wave = 0.; }
  float z = cup * r2 + ord * .016 + tilt * .12 * s;
  z += curl * x * x * smoothstep(0., .6, t) * w * 2.;
  z -= over * t * t * L;
  z += wave * sin(x * 2.2 + t * 5. + id) * smoothstep(.2, 1., t);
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

/** how a petal and a disc look, at a point on them */
export const LOOKS_GLSL = `
// a fine line at each whole value of v (veins), fading out as the lines close up to under a pixel apart
float lines(float v, float w) {
  float f = fwidth(v), d = abs(fract(v + .5) - .5);
  return (1. - smoothstep(w - f, w + f, d)) * clamp(1.4 - f * 2.2, 0., 1.);
}
// how much of a detail of period one in v can be seen (1 when it spans a few pixels, 0 under one)
float seen(float v) { return clamp(1.6 - fwidth(v) * 3., 0., 1.); }
// how far into the shade of the petals lying on it this one is
float contactOf(int k, float dist[6], float ord[6], int m) {
  float c = 1.;
  for (int i = 0; i < 6; i++) { if (i >= m || i == k) continue; if (ord[i] > ord[k] && dist[i] > 0.) c = min(c, smoothstep(0., .07, dist[i])); }
  return c;
}
// a petal's look at p: bt along it (0 at its base, 1 at its tip), bc across (-1 … 1), bk its id
void petalLook(vec2 p, float r, float bt, float bc, float bk, float contact, float sp, float shape, float D, vec2 age, float geo, out vec3 nl, out vec3 alb) {
    // a petal: cupped toward its tip, edges curling, streaked; deeper at its base. Opening, it rises toward the centre;
    // past its best, it droops back (some more than others) and curls at the edges
    // (geo: a petal with its own shape, its cup and curl and droop in its surface: here only what is finer, in its own
    // frame, along it and across)
    vec2 rad = mix(p / max(r, 1e-4), vec2(1, 0), geo), perp = vec2(-rad.y, rad.x);
    float tilt = hash11(bk * 7.3) - .5, droop = age.y * (.4 + .9 * hash11(bk * 2.9));
    nl = normalize(vec3((rad * (.5 * (bt - .3) + tilt * .25 - (1. - age.x) * 1.6 + droop * bt) + perp * (bc * -.3 * (1. + 2. * age.y) + tilt * .3)) * (1. - geo), 1.));
    // veins running out from the base, fanning as the petal widens, in a shallow pleat each; a fine grain along them
    float nv = shape < .5 ? 4.5 : shape < 1.5 ? 5. : shape < 2.5 ? 1.6 : 2.5;
    float vv = bc * nv / mix(.4, 1., clamp(bt, 0., 1.)) + hash11(bk * 9.1);
    vv += (vnoise(vec2(vv * .8 + bk, bt * 3.5)) - .5) * .45;   // (veins wander a little)
    float vein = lines(vv, .07) * smoothstep(.0, .15, bt), sub = lines(vv * 2. + .5, .05) * .5 * smoothstep(.2, .5, bt);
    float pleat = sin(vv * 6.2831853) * seen(vv) * (.5 + .5 * hash11(floor(vv) + bk));
    nl = normalize(nl + vec3(perp * pleat * .07, 0.));
    // (a broad petal is fluted, a ridge or two running out along each side of it; a cosmos's edges are ruffled toward
    // the tip, rising and falling)
    if (shape < 1.5) {
      float fk = smoothstep(.08, .5, bt), flute = cos(bc * 4.7 + hash11(bk * 4.3) * 1.5) * fk;
      nl = normalize(nl + vec3(perp * flute * .2, 0.));
      if (sp < .5) {
        float ruf = sin(bt * 19. + bk * 3.7 + bc * 2.) * smoothstep(.45, 1., abs(bc)) * smoothstep(.3, .85, bt) * seen(bt * 3.);
        nl = normalize(nl + vec3(rad * ruf * .35, 0.));
      }
    }
    float grain = mix(1., .96 + .08 * vnoise(vec2(vv * 3., bt * 14. + bk)), seen(vv * 3.) * seen(bt * 14.));
    // (a scarlet's petals are crumpled like tissue, out of the bud: creases running out from the base, catching the
    // light and losing it)
    float crumple = 0.;
    if (sp > .5 && sp < 1.5) {
      vec2 cq = vec2(bt * 4.5 + bk * 3.1, bc * 2.6 + bk) * 1.6;
      float c1 = vnoise(cq), c2 = vnoise(cq + vec2(5.2, 1.3)), c3 = vnoise(cq * 2.3 + 3.7), k = seen(cq.x) * smoothstep(.05, .3, bt);
      nl = normalize(nl + vec3((rad * (c1 - .5) * .8 + perp * ((c2 - .5) * 1.1 + (c3 - .5) * .5)) * k, 0.));
      crumple = (c2 - .5) * k;
    }
    float streak = (.96 + .03 * pleat) * grain * (1. - .16 * vein - .08 * sub) * (.93 + .14 * vnoise(vec2(vv * .9, bt * 2. + bk)));
    alb = vCol * streak * (.86 + .26 * hash11(bk * 5.1)) * mix(.45, 1., contact);
    alb *= 1. - .18 * smoothstep(.75, 1., abs(bc)) * (1. - bt * .5);   // thinner, darker edges
    // (the veins a deeper shade of the petal's colour; a white petal's barely)
    alb = mix(alb, alb * alb * 1.6, (vein * .45 + sub * .2) * (1. - smoothstep(.6, .85, min(alb.r, min(alb.g, alb.b)))));
    alb *= 1. + crumple * .25;
    // (a white petal is not paper-white: it is thin, and lets much of the light through)
    alb *= mix(1., .8, smoothstep(.55, .9, min(alb.r, min(alb.g, alb.b))));
    if (sp < .5) alb = mix(alb * alb * 1.4, alb, smoothstep(.0, .35, bt));                        // cosmos: a deeper eye (white stays white)
    if (sp > 1.5 && sp < 2.5) alb = mix(alb * vec3(1., .6, .35), alb, smoothstep(.0, .45, bt)); // golden: orange to the base
    if (sp > 4.5 && sp < 5.5) alb = mix(vec3(.85, .8, .95), alb, smoothstep(.0, .3, bt));      // purple: pale throat
    alb *= mix(.62, 1., smoothstep(D, D + .2, r));   // in the disc's shade
    // (past its best: paler, papery, browning from the tips and edges; opening, a deeper colour)
    float lum = dot(alb, vec3(.3, .59, .11));
    alb = mix(alb, vec3(lum) * vec3(1.05, .97, .82), age.y * .45);
    alb = mix(alb, vec3(.3, .2, .09) * (.8 + .4 * hash11(bk * 3.3)), age.y * smoothstep(.55, 1., max(abs(bc), bt * .9)) * .75);
    alb *= mix(.82, 1., age.x);
}
// the disc's look at p
void discLook(vec2 p, float r, float a, float sp, float D, float geo, out vec3 nl, out vec3 alb) {
    // the disc: domed, packed with florets on the sunflower's lattice: 13 spirals one way and 21 the other, on equal-area
    // coordinates (angle, radius²), so each floret has the same room. The outer florets are open, five-lobed stars with
    // a dark tube of anthers; the inner ones are closed buds. (Fading to their average as they shrink under a pixel.)
    float q = r / D, s2 = q * q, th = a / 6.2831853;
    float A = sp < .5 || (sp > .5 && sp < 1.5) ? 4. : sp > 1.5 && sp < 2.5 ? 5. : sp > 5.5 ? 6. : 3., N = 13. * A + 21. * A;
    vec2 uv = vec2(13. * th + A * s2, 21. * th - A * s2), cell = floor(uv + .5), f = uv - cell;
    // (the floret's own offset, back in the disc's plane, in floret radii)
    float dth = (A * f.x + A * f.y) / N, ds = (21. * f.x - 13. * f.y) / N, fr = sqrt(1. / N);
    vec2 rad = p / max(r, 1e-4), perp = vec2(-rad.y, rad.x);
    vec2 lp = (rad * ds / (2. * max(q, .08)) + perp * 6.2831853 * q * dth) / fr;
    float h = hash12(cell + vSeed * 13.);
    // (each floret a little off its place in the lattice, and of its own size: a mound of them, not a pattern)
    lp += (vec2(hash12(cell + 1.3), hash12(cell + 5.9)) - .5) * .45;
    float fl = length(lp) / (.85 + .3 * hash12(cell + 9.2)), det = seen(uv.x) * smoothstep(.1, .25, q);
    float open = smoothstep(.45, .8, q + (h - .5) * .2);
    float star = .64 + .08 * cos(5. * atan(lp.y, lp.x) + h * 6.28) * open;
    float bump = sqrt(max(1. - fl * fl / (star * star * 1.3), 0.));
    nl = normalize(vec3(p / D * .7 * q * (1. - geo), 1.));
    nl = normalize(nl + vec3(lp / max(fl, 1e-3) * (1. - bump) * 1.3, 0.) * det);
    // (no two florets stand quite alike: each leans a little its own way)
    nl = normalize(nl + vec3(vec2(hash12(cell + 3.1) - .5, hash12(cell + 7.7) - .5) * .5 * det, 0.));
    vec3 avg = vCol2 * .85;
    vec3 flo = vCol2 * mix(1.05, .78, open * smoothstep(.0, .35, 1. - fl)) * (.88 + .24 * h);
    if (sp < .5) flo = mix(flo, mix(vec3(.45, .25, .04), vec3(.05, .035, .02), step(.4, h)), open * smoothstep(.32, .08, fl)); // cosmos: the anther tube, black-tipped in many
    if (sp > .5 && sp < 1.5) flo = mix(flo, vec3(.9, .78, .25), step(.82, h) * smoothstep(.6, .2, fl) * smoothstep(.5, .8, q)); // scarlet: pollen
    if (sp > 1.5 && sp < 2.5) flo = mix(flo, vec3(.35, .15, .04), open * smoothstep(.3, .0, fl));                          // golden: dark tubes
    if (sp > 5.5 || (sp > 1.5 && sp < 2.5) || sp < .5) flo = mix(flo, flo * vec3(.85, 1., .55), smoothstep(.3, .0, q) * .5); // buds greener at the heart
    flo *= mix(.35, 1., smoothstep(1.1, .5, fl / star)) * mix(.78, 1.08, bump);   // the dark between florets; each a little rounded
    alb = mix(avg, flo, det);
    if (sp > .5 && sp < 1.5) alb = mix(alb, vec3(.85, .75, .2), smoothstep(.75, .95, q) * .35);
    if (sp > 2.5 && sp < 3.5) alb = mix(vec3(.95, .95, .9), alb, smoothstep(.75, .55, q));      // forget-me-not: a white ring
    alb *= mix(.75, 1., smoothstep(.0, .35, q)) * (1. - .3 * smoothstep(.8, 1., q));
}
`;

export const FLOWER_VS = HEAD + PETAL_GLSL + `
in vec2 aV;      // -1 … 1
in vec4 aA, aB, aC, aD, aP;
out vec3 vW, vN, vT1, vT2, vCol, vCol2; out vec2 vUV; flat out float vSpecies; flat out float vSeed; flat out float vDepth;
void main() {
  if (petalled(aC.w, aA.w, aA.z)) { gl_Position = vec4(2, 2, 2, 1); return; }   // (drawn with its own petals)
  float sp = aC.w, size = aA.w;
  float cup = sp < .5 ? .18 : sp < 1.5 ? .25 : sp < 2.5 ? .05 : sp > 5.5 ? -.08 : .15;
  cup += (1. - headState(aD.w).x) * .9;   // (a head still opening: its petals rise round it)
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
  vec3 P = aA.xyz + sway(aP, aA.z) + (e1 * aV.x + e2 * aV.y) * size + n * r2 * cup * size;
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
void main() {
  vec2 p = vUV; float r = length(p), a = atan(p.y, p.x), sp = vSpecies;
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  vec2 age = headState(vSeed);
  // (each petal has an order: where petals overlap, the higher lies on top and shades the one under it)
  float dist[6], ord[6], ts[6], cs[6], ids[6];
  int m = petalField(p, r, a, sp, vSeed, dist, ord, ts, cs, ids);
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
  if (alpha < .02) discard;
  gl_FragDepth = vDepth;
  float wDisc = clamp(.5 - discD / aa, 0., 1.);
  // (all three looks are worked out everywhere, then blended: they take derivatives (fwidth), which mean nothing in a
  // branch some neighbouring pixels skip)
  int und = under >= 0 ? under : pick;
  float wTop = under >= 0 ? clamp(.5 - dist[pick] / aa, 0., 1.) : 1.;
  vec3 n1, a1, n2, a2, n3, a3;
  petalLook(p, r, ts[pick], cs[pick], ids[pick], contactOf(pick, dist, ord, m), sp, shape, D, age, 0., n1, a1);
  petalLook(p, r, ts[und], cs[und], ids[und], contactOf(und, dist, ord, m), sp, shape, D, age, 0., n2, a2);
  discLook(p, r, a, sp, D, 0., n3, a3);
  a3 = mix(a3, a3 * vec3(.75, .58, .38), age.y * .6);   // (an old head's disc browning as its seeds set)
  vec3 nl = mix(mix(n2, n1, wTop), n3, wDisc), alb = mix(mix(a2, a1, wTop), a3, wDisc);
  float gloss = mix(.2, .1, wDisc), trans = mix(.8, 0., wDisc);
  nl = normalize(nl);
  vec3 N = normalize(vN), wn = normalize(vT1 * nl.x + vT2 * nl.y + N * nl.z);
  vec3 c = shade(alb, wn, vW, gloss, trans);
  o = vec4(tonemap(c), alpha);
}`;

/** a near head's own petals: each petal a curved strip of 5 × 4 cells, shaped to its petal (its outline cut in the
 *  fragment shader, the same as the card's), and the disc a domed fan. One mesh for every head: the disc's 65 vertices,
 *  then 30 petals of 30 (a head with fewer draws fewer) */
export const PETAL_VS = HEAD + PETAL_GLSL + `
in vec2 aV;      // a petal's grid point (along 0 … 1, across -1 … 1); the disc's, a point in the unit disc
in vec4 aA, aB, aC, aD, aP;
out vec3 vW, vN, vT1, vT2; out vec2 vUV, vST;
flat out vec3 vCol, vCol2; flat out vec4 vPet; flat out float vSpecies, vSeed;
// (the head's own frame: where a point of it is, for (u, v) on the petal k, or on the disc if k < 0)
vec3 headPoint(float k, vec2 uv, float sp, float seed, float cup, out vec2 hp, out vec2 st) {
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  vec2 age = headState(seed);
  if (k < 0.) { hp = uv * D * 1.05; st = vec2(0); return vec3(hp, discZ(length(hp), sp, D, cup)); }
  float id, phi, L, w, ord, l;
  petalOf(k, sp, seed, id, phi, L, w, ord, l);
  float s0 = .02, s1 = petalReach(L, w, shape) + .02, s = mix(s0, s1, uv.x);
  // (each row as wide as the outline gets between the rows either side: the strip's edge, straight between rows, then
  // holds it)
  float ds = (s1 - s0) / 5., hw = 0.;
  for (float j = -1.; j <= 1.01; j += .5) hw = max(hw, petalHalf(clamp(s + j * ds, s0, s1), L, w, shape));
  hw = hw * 1.05 + .03;
  float c = uv.y * hw;
  vec2 ax = vec2(cos(phi), sin(phi)), pe = vec2(-ax.y, ax.x);
  hp = ax * s + pe * c; st = vec2(s, c);
  return vec3(hp, petalZ(s, c, L, w, id, ord, sp, age, cup));
}
void main() {
  float sp = aC.w, size = aA.w, seed = aD.w;
  if (!petalled(sp, size, aA.z)) { gl_Position = vec4(2, 2, 2, 1); return; }   // (a card draws it)
  float n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  float vid = float(gl_VertexID), k = vid < 65. ? -1. : floor((vid - 65.) / 30.);
  float id = -1., phi, L = 1., w = 1., ord = 0., l;
  if (k >= 0. && (k >= n * layers || !petalOf(k, sp, seed, id, phi, L, w, ord, l))) { gl_Position = vec4(2, 2, 2, 1); return; }   // (none, or fallen)
  float cup = cupOf(sp, seed);
  vec2 hp, st, h2, s2;
  vec3 q = headPoint(k, aV, sp, seed, cup, hp, st);
  // (the surface's tangents, a small step along each of the grid's directions)
  float e = .02;
  vec3 du = headPoint(k, aV + vec2(e, 0), sp, seed, cup, h2, s2) - headPoint(k, aV - vec2(e, 0), sp, seed, cup, h2, s2);
  vec3 dv = headPoint(k, aV + vec2(0, e), sp, seed, cup, h2, s2) - headPoint(k, aV - vec2(0, e), sp, seed, cup, h2, s2);
  if (k < 0. && length(aV) < .01) { du = vec3(1, 0, 0); dv = vec3(0, 1, 0); }
  // (the head's frame, leant with its stem as the card's)
  vec2 t = swayTilt(aP, aA.z);
  vec3 nh = normalize(aB.xyz + vec3(t * .9, 0.));
  vec3 t1 = normalize(cross(nh, abs(nh.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t2 = cross(nh, t1);
  float c = cos(aB.w), s = sin(aB.w);
  vec3 e1 = t1 * c + t2 * s, e2 = cross(nh, e1);
  mat3 F = mat3(e1, e2, nh);
  vec3 P = aA.xyz + sway(aP, aA.z) + F * q * size;
  vec3 T1 = normalize(F * du), T2 = normalize(F * dv), N = normalize(cross(T1, T2));
  if (dot(N, nh) < 0.) N = -N;
  vW = P; vN = N; vT1 = T1; vT2 = normalize(cross(N, T1)); vUV = hp; vST = st;
  vCol = aC.rgb; vCol2 = aD.rgb; vSpecies = sp; vSeed = seed; vPet = vec4(id, L, w, ord);
  gl_Position = uVP * vec4(P, 1.);
}`;

export const PETAL_FS = HEAD + LIGHT + `
in vec3 vW, vN, vT1, vT2; in vec2 vUV, vST;
flat in vec3 vCol, vCol2; flat in vec4 vPet; flat in float vSpecies, vSeed;
out vec4 o;
` + PETAL_GLSL + LOOKS_GLSL + `
void main() {
  float sp = vSpecies, n, shape, W, D, layers; speciesOf(sp, n, shape, W, D, layers);
  vec2 age = headState(vSeed), p = vUV;
  float r = length(p), a = atan(p.y, p.x);
  bool disc = vPet.x < 0.;
  float id = vPet.x, L = vPet.y, w = vPet.z, me = vPet.w;
  // (its outline, as the card's)
  float d = disc ? r - D : bite(petalD(vST.x, vST.y, L, w, shape, hash11(id * 4.9)), vST.x, vST.y, L, w, id, age);
  float alpha = clamp(.5 - d / max(fwidth(d), 1e-5), 0., 1.);
  if (uShadowPass > .5) { if (alpha < .5) discard; o = vec4(1); return; }
  if (alpha < .02) discard;
  // (the shade of the petals lying on this one, near their edges)
  float dist[6], ord[6], ts[6], cs[6], ids[6];
  int m = petalField(p, r, a, sp, vSeed, dist, ord, ts, cs, ids);
  float contact = 1.;
  for (int i = 0; i < 6; i++) { if (i >= m) break; if (abs(ids[i] - id) > .5 && ord[i] > me && dist[i] > 0.) contact = min(contact, smoothstep(0., .07, dist[i])); }
  vec3 n1, a1, n3, a3;
  petalLook(p, r, vST.x / L, vST.y / W, id, contact, sp, shape, D, age, 1., n1, a1);
  discLook(p, r, a, sp, D, 1., n3, a3);
  a3 = mix(a3, a3 * vec3(.75, .58, .38), age.y * .6);
  vec3 nl = disc ? n3 : n1, alb = disc ? a3 : a1;
  vec3 N = normalize(vN), T1 = normalize(vT1), T2 = normalize(vT2);
  // (the disc's look is in the head's plane; its mesh's tangents are along x and y of it, so the same)
  vec3 wn = normalize(T1 * nl.x + T2 * nl.y + N * nl.z);
  // (a petal seen from beneath: paler, duller)
  if (!disc && dot(N, uEye - vW) < 0.) alb *= .8;
  vec3 c = shade(alb, wn, vW, disc ? .1 : .2, disc ? 0. : .8);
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
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec2 p = vW.xy;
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
  vec3 c = shade(alb, vec3(0, 0, 1), vW, .05, 0.);
  o = vec4(tonemap(c), 1.);
}`;

/** the whole frame */
export const FRAME_VS = `#version 300 es
in vec2 aV; out vec2 vP;
void main() { vP = aV; gl_Position = vec4(aV, 0., 1.); }`;

/** depth of field: each pixel gathers the frame round it on a disc (a golden-angle spiral, turned a little from pixel
 *  to pixel), each sample counting if its own blur reaches this far; one behind this pixel only as far as this pixel's
 *  own blur (so what is sharp in front keeps its edge). Read from the frame's mipmaps, coarser the wider the disc, so a
 *  wide blur is smooth with few samples. It is the light that is blurred, and then graded, so a bright petal out of focus
 *  stays bright */
export const DOF_FS = `#version 300 es
precision highp float;
uniform sampler2D uCol, uDep;
uniform vec2 uPx;                   // a pixel, in texture units
uniform float uNear, uFar, uFocus;  // the camera's planes; how far it is focused (m)
uniform float uLinear;              // 1: what it reads is light, to be graded here
uniform float uK, uMax;             // blur (px) per dioptre out of focus; the widest anywhere (px)
in vec2 vP; out vec4 o;
` + GRADE + `
float dist(vec2 uv) { float z = texture(uDep, uv).r * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(float d) { return min(uK * abs(1. / d - 1. / uFocus), uMax); }
void main() {
  vec2 uv = vP * .5 + .5;
  float dc = dist(uv), cc = coc(dc);
  vec3 sum = texture(uCol, uv).rgb * .03; float ws = .03;
  // (the samples evenly out from the middle, each counting for the ring it stands for: enough of them near by that an
  // edge only a little soft is smooth too)
  float lod = log2(max(1., uMax * .32)), turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
  for (int i = 0; i < 24; i++) {
    float t = (float(i) + .5) / 24., r = t * uMax, a = float(i) * 2.39996 + turn;
    vec2 su = uv + vec2(cos(a), sin(a)) * r * uPx;
    float ds = dist(su), cs = coc(ds), c = ds > dc ? min(cs, cc) : cs;
    float w = clamp(c - r + 1., 0., 1.) * t;
    sum += textureLod(uCol, su, min(lod, log2(max(1., c * .32)))).rgb * w; ws += w;
  }
  sum /= ws;
  o = vec4(uLinear > .5 ? grade(sum) : sum, 1.);
}`;

/** life (life.ts): an insect or a seed, a card lying flat, its body, wings and down drawn here. Forward is +x. On a
 *  flower it rides the flower's sway; its depth is its middle's, so it lies wholly on the flower it sits on */
export const LIFE_VS = HEAD + `
in vec2 aV;
in vec4 aA, aB, aC, aP;
out vec3 vW; out vec2 vUV; flat out float vKind, vWing, vSeed, vDepth; flat out vec2 vF;
void main() {
  vec3 c = mix(aA.xyz, aC.xyz + sway(aP, aC.z), aB.z);
  vec2 f = vec2(cos(aA.w), sin(aA.w)), l = vec2(-f.y, f.x);
  float S = aB.x > 2.5 && aB.x < 5.5 ? 1.25 : 1.;     // (a butterfly's wings reach past its card)
  vec3 P = c + vec3((f * aV.x + l * aV.y) * aB.w * S, 0.);
  vec4 cc = uVP * vec4(c + vec3(0, 0, .003 + aB.w * aB.z), 1.);   // (on a flower: above all of its disc, domed and tilted)
  vDepth = cc.z / cc.w * .5 + .5;
  vW = P; vUV = aV * S; vKind = aB.x; vWing = aB.y; vSeed = aC.w; vF = f;
  gl_Position = uVP * vec4(P, 1.);
}`;

export const LIFE_FS = HEAD + LIGHT + `
in vec3 vW; in vec2 vUV; flat in float vKind, vWing, vSeed, vDepth; flat in vec2 vF;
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
  float f = vnoise(vec2(th * dens, rr * 7.) + seed), f2 = vnoise(vec2(th * dens * .2, rr * 2.) + seed * 3.);
  float e = (rr - 1.) * min(r.x, r.y) - len * (.65 * f2 + .35 * f);
  // (on top, the hairs lie back along it, out a little at its sides)
  vec2 lie = vec2(d.y * (1. + .3 * abs(d.x)) * dens * .4, d.x * 3.);
  float fl = vnoise(lie + seed), fw = fwidth(lie.x);
  return vec2(cover(e), mix(mix(fl, f, smoothstep(.75, 1., rr)), .5, clamp(fw - .5, 0., 1.)));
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
    if (!flying) {
      float dl = min(min(segD(m, vec2(.32, .1), vec2(.4, .27)), segD(m, vec2(.4, .27), vec2(.52, .33))),
                 min(min(segD(m, vec2(.22, .14), vec2(.24, .38)), segD(m, vec2(.24, .38), vec2(.1, .52))),
                     min(segD(m, vec2(.1, .14), vec2(-.1, .38)), segD(m, vec2(-.1, .38), vec2(-.42, .46)))));
      float hl = vnoise(m * 160.);
      over(col, nl, a, dark * (1.6 + 1.2 * hl), vec3(0, 0, 1), cover(dl - (hover ? .012 : bumble ? .02 : .015) - .006 * hl));
      if (!hover) {   // (pollen packed on the hind legs)
        float dp = ell(m, vec2(-.2, .41), vec2(.09, .06)) - .03 * hl;
        over(col, nl, a, srgb(vec3(.85, .6, .15)) * (.8 + .4 * hl), dome(m, vec2(-.2, .41), vec2(.09, .06)), cover(dp) * (honey ? 1. : .7) * step(.4, hash11(vSeed * 91.)));
      }
    }
    // (abdomen: its segments, each its own colour, a band of hair at its front)
    vec2 ca = vec2(-.3, 0), ra = bumble ? vec2(.44, .31) : hover ? vec2(.46, .2) : vec2(.42, .22);
    vec2 fa = furOf(q, ca, ra, bumble ? .09 : hover ? .012 : .04, bumble ? 90. : 140., vSeed * 7.);
    // (along it, its bands curving round its sides, their edges ragged with the hair)
    float yy = q.y / ra.y, t = clamp((ca.x + ra.x - q.x) / (2. * ra.x) - .06 * yy * yy + (fa.y - .5) * (bumble ? .06 : .02), 0., 1.);
    float sg = t * (hover ? 4. : 5.5), si = floor(sg), sf = fract(sg);
    vec3 cab;
    if (bumble) cab = t < .2 ? vec3(.05) : t < .4 ? vec3(.86, .66, .18) : t < .66 ? vec3(.05) : vec3(.9, .88, .8);
    else if (hover) {
      cab = (si < .5 || sf > .75 || (si > .5 && sf > .3 && sf < .4) || t > .9) ? vec3(.06, .045, .02) : vec3(.92, .62, .1);
      if (si < .5 && m.y > .09) cab = vec3(.8, .55, .12);
    } else {
      cab = mix(vec3(.64, .42, .14), vec3(.24, .15, .07), smoothstep(1.5, 3.5, si));
      cab = mix(cab, vec3(.12, .08, .04), smoothstep(.72, .9, sf));
      cab = mix(cab, vec3(.72, .6, .42), smoothstep(.3, .1, sf) * step(.5, si) * .45 * (.5 + fa.y));
    }
    cab = srgb(cab) * mix(.7, 1.25, fa.y);
    over(col, nl, a, cab, dome(q, ca, ra), fa.x);
    // (thorax)
    vec2 ct = vec2(.17, 0), rt = bumble ? vec2(.22, .25) : hover ? vec2(.2, .19) : vec2(.2, .2);
    vec2 ft = furOf(q, ct, rt, bumble ? .08 : hover ? .01 : .05, bumble ? 90. : 120., vSeed * 11.);
    vec3 cth = bumble ? (q.x > .25 + .06 * pow(q.y / rt.y, 2.) + (ft.y - .5) * .05 ? vec3(.86, .66, .18) : vec3(.05)) : hover ? mix(vec3(.2, .16, .07), vec3(.5, .42, .2), smoothstep(.1, .17, m.y) + .5 * smoothstep(.03, .0, abs(m.y - .05))) : vec3(.58, .45, .27);
    over(col, nl, a, srgb(cth) * mix(.7, 1.25, ft.y), dome(q, ct, rt), ft.x);
    // (head: a bee's eyes long at its sides, a hoverfly's huge, red-brown, meeting on top)
    vec2 ch = vec2(.47, 0), rh = hover ? vec2(.14, .2) : vec2(.13, .17);
    vec2 fh = furOf(q, ch, rh, hover ? .005 : .025, 120., vSeed * 5.);
    over(col, nl, a, srgb(hover ? vec3(.5, .4, .2) : bumble ? vec3(.06) : vec3(.3, .22, .12)) * mix(.7, 1.2, fh.y), dome(q, ch, rh), fh.x);
    vec2 ec = hover ? vec2(.47, .1) : vec2(.47, .12), re = hover ? vec2(.13, .11) : vec2(.1, .055);
    float de = ell(m, ec, re);
    vec2 fc = m * 420.; float facet = smoothstep(.15, .45, length(fract(fc + vec2(.5 * floor(fc.y), 0.)) - .5));
    facet = mix(facet, .5, clamp(fwidth(fc.x) - .4, 0., 1.));
    vec3 eye = (hover ? vec3(.42, .13, .05) : vec3(.07, .06, .05)) * (.8 + .35 * facet);
    over(col, nl, a, srgb(eye), dome(m, ec, re), cover(de));
    float eyes = cover(de);
    // (antennae: a bee's bent at the elbow; a hoverfly's short)
    float dan = hover ? segD(m, vec2(.6, .02), vec2(.68, .05)) - .012
                      : min(segD(m, vec2(.58, .035), vec2(.7, .07)), segD(m, vec2(.7, .07), vec2(.8, .2))) - .012;
    over(col, nl, a, dark * 1.4, vec3(0, 0, 1), cover(dan));
    float body = a;
    // (the wings)
    if (flying) {
      float dw = ell(m, vec2(.08, .44), vec2(.3, .4));
      float aw = cover(dw) * .2 * (1. - .6 * length((m - vec2(.08, .44)) / vec2(.3, .4)));
      over(col, nl, a, vec3(.6, .63, .65), vec3(0, 0, 1), aw);
    } else {
      float sp = hover ? .62 : bumble ? .42 : .2;
      vec3 tint = srgb(bumble ? vec3(.42, .34, .26) : hover ? vec3(.82, .83, .85) : vec3(.74, .71, .66));
      float mem = bumble ? .26 : hover ? .08 : .12;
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
    gloss = blue ? .35 : .12; trans = white ? .5 : .3;
    int L0 = white ? 0 : blue ? 2 : 4;
    vec2 sunC = vec2(dot(uSun.xy, vF), dot(uSun.xy, vec2(-vF.y, vF.x)) * side);   // (the sun, as this wing lies)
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
        c = mix(vec3(.27, .5, .82), vec3(.47, .54, .92), smoothstep(.08, .5, r));
        c = mix(c, vec3(.56, .6, .95), smoothstep(.45, .85, r) * .8);
        // (mauve-grey between the veins, where the blue does not catch the light)
        c = mix(c, vec3(.5, .47, .6), smoothstep(.02, .07, vn) * smoothstep(.22, .6, n1 + .3 * (h2 - .5)) * smoothstep(.2, .45, r) * (fore ? .8 : .4));
        c = mix(c, vec3(.66, .8, .98), smoothstep(.012, .001, vn) * (.6 * smoothstep(.75, .1, r) + .15));   // (pale, bright veins)
        c = mix(c, vec3(.13, .2, .36), DUST(.75 * exp(-r * 7.) * (.3 + 1.2 * h2)) * .7);                    // (dark at the root)
        // (the hindwing's front, brown where the forewing lies over it; both brown at the edge, dark dots along it)
        if (!fore) c = mix(c, vec3(.42, .35, .36), DUST(smoothstep(.2, .1, deep + (n1 - .5) * .05) * front) * .85);
        c = mix(c, vec3(.16, .13, .2), DUST(smoothstep(.012, -.012, spot) * (fore ? .45 : .8)));
        float line = smoothstep(.026, .008, deep + (n2 - .5) * .012 - .01 * smoothstep(.03, 0., vn)) * mix(1., fore ? .35 : 1., front);
        c = mix(c, vec3(.4, .31, .3), DUST(line));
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
    vec3 hair = white ? vec3(.68, .69, .64) : blue ? vec3(.5, .68, .85) : vec3(.6, .53, .42);
    vec3 skin = white ? vec3(.16, .17, .17) : blue ? vec3(.12, .22, .34) : vec3(.15, .14, .12);
    // (abdomen: segments, its hairs lying back)
    float ry = (copper ? .078 : .066) * (1. - .35 * smoothstep(-.1, -.42, q.x));
    vec2 hb = vec2(q.y * 240., q.x * 30.);
    float fb = vnoise(hb + vSeed * 20.), fb2 = vnoise(hb * .25 + 5.);
    float dab = ell(q, vec2(-.12, 0), vec2(.29, ry)) - .12 * fb2 - .1 * fb;
    float seg = smoothstep(.1, 0., abs(fract((q.x + .5) / .07) - .5) - .4);
    // (dark along its back, the hairs paler and longer at its sides)
    float eb = smoothstep(copper ? -.25 : -.45, .08, dab);
    vec3 cab = mix(skin, hair, clamp(.04 + .4 * fb * fb2 + .55 * eb * (.3 + fb), 0., 1.)); cab = mix(cab, hair * .8, seg * (copper ? .4 : .15));
    col *= 1. - .35 * smoothstep(.1, 0., ell(q, vec2(0, 0), vec2(.46, .11)));   // (the body's shade on the wings by it)
    over(col, nl, a, srgb(cab), dome(q, vec2(-.12, 0), vec2(.3, ry * 1.3)), cover(dab));
    // (thorax: long hairs out from its front)
    vec2 tc = vec2(.24, 0), td = q - tc - vec2(.45, 0);
    float th = atan(td.y, -td.x), tr = length(td);
    float ft = vnoise(vec2(th * 160., tr * 18.) + vSeed * 30.), ft2 = vnoise(vec2(th * 30., tr * 5.));
    float dth = ell(q, tc, vec2(.155, .102)) - .18 * ft2 - .06 * ft;
    float et = smoothstep(-.4, .08, dth);
    vec3 cth = mix(skin, hair, clamp((blue ? .2 : .06) + .25 * ft + .6 * et * (.3 + ft), 0., 1.));
    if (!blue) cth = mix(cth, vec3(.66, .6, .4), smoothstep(.3, .4, q.x) * .5 * (.5 + ft));   // (a yellowish collar)
    over(col, nl, a, srgb(cth), dome(q, tc, vec2(.18, .125)), cover(dth));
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
    over(col, nl, a, srgb(mix(skin, hair, .6 * fb)), vec3(0, 0, 1), cover(dpl) * .95);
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
    trans = mix(trans, 0., cover(min(min(dab, dth), dhd)));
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
  if (uShadowPass > .5) { if (a < .5 || k > 5.5) discard; gl_FragDepth = gl_FragCoord.z; o = vec4(1); return; }
  if (a < .02) discard;
  gl_FragDepth = vDepth;
  vec2 l = vec2(-vF.y, vF.x);
  vec3 wn = normalize(vec3(vF * nl.x + l * nl.y, nl.z));
  vec3 c = shade(col, wn, vW, gloss, trans);
  o = vec4(tonemap(c), min(1., a * 1.03));   // (so what is solid is wholly so: coverage from alpha leaves holes below 1)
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
in vec3 aV;              // a point on the unit sphere
in vec4 aA, aB, aC;      // (x, y, z of its middle, turn), (half-axes a, b, c, seed), (lichen, moss, tint, height)
out vec3 vW, vN, vO; out float vHollow; flat out vec4 vC; flat out float vSeed;
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
// the rock's radius toward d (unit): lumps, cut by its faces (x), and how far that is above its lumps' mean (y)
vec2 rockR(vec3 d, float s) {
  vec3 o = vec3(s * 17.3, s * 31.7, s * 7.1);
  float lump = (vnoise3(d * 1.5 + o) - .5) * .5 + (vnoise3(d * 3.7 + o * 1.3) - .5) * .16 + (vnoise3(d * 9. + o) - .5) * .04;
  float r = 1. + lump;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    vec3 n = normalize(vec3(hash11(s * 13.1 + fi * 1.7) - .5, hash11(s * 7.7 + fi * 3.1) - .5, hash11(s * 5.3 + fi * 2.3) - .3));
    float c = dot(d, n);
    if (c > .05) r = smin(r, (.66 + .22 * hash11(s * 3.9 + fi * 5.7)) / c, .035);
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
  vW = P; vN = vec3(R * n.xy, n.z); vO = O; vHollow = -rr.y; vC = aC; vSeed = s;
  gl_Position = uVP * vec4(P, 1.);
}`;
export const ROCK_FS = HEAD + LIGHT + ROCK_SHAPE + `
in vec3 vW, vN, vO; in float vHollow; flat in vec4 vC; flat in float vSeed;
out vec4 o;
float fbm(vec3 p) { return vnoise3(p) * .5 + vnoise3(p * 2.03 + 1.7) * .3 + vnoise3(p * 4.1 + 3.1) * .2; }
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec3 q = vO + vSeed * 13.7, n = normalize(vN);
  float px = pixAt(vW.z);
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
