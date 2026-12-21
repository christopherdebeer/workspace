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

export const LIGHT = CLOUDS_GLSL + `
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
float canopy(vec3 wp) { float k = smoothstep(.0, .5, wp.z); return mix(1., mix(.1, 1., k * k * (1.6 - .6 * k)), coverAt(wp.xy) * (1. - uOpen)); }
vec3 tonemap(vec3 c) {
  c *= uExposure;
  c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, .9);   // (a little less saturated than the paint: air, glare)
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = vec3(.0016, .0028, .0017) + c * .996;                  // (the blacks lifted a little, and greenish: a print)
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}
// gloss: a waxy sheen; trans: light through a thin leaf or petal
// The light in a meadow is mostly light that has been through or off leaves: a shadow cast by a leaf is lit green by
// the light coming through it, and deep in the plants the light is green, bounced between them. A thin leaf or petal
// lit from behind glows with its own colour.
vec3 shade(vec3 alb, vec3 n, vec3 wp, float gloss, float trans) {
  vec3 V = normalize(uEye - wp);
  if (dot(n, V) < 0.) n = -n;
  float sh = shadowAt(wp, n), ao = canopy(wp), nl = dot(n, uSun);
  // (under a cloud, its shadow cast along the sun: a seventh of the sun gets through, and the sky, lit by the cloud,
  // is brighter, greyer)
  float sunny = sunlitAt(wp.xy - uSun.xy / uSun.z * wp.z);
  vec3 sun = vec3(1., .95, .86) * 2.5 * mix(.14, 1., sunny), sky = mix(vec3(.6, .66, .74) * .95, vec3(.5, .62, .8) * .58, sunny);
  vec3 leafy = vec3(.2, .34, .08) * mix(.45, 1., sunny);
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(n, H), 0.), 36.) * gloss, fres = pow(1. - max(dot(n, V), 0.), 4.) * .15;
  vec3 through = sun * leafy * .17;                       // (sunlight that has come through one leaf)
  vec3 direct = sun * sh + through * (1. - sh);
  float wrap = max(nl + .25, 0.) / 1.25;                  // (a thin, soft thing lit a little round its edge)
  vec3 lit = alb * (sky * (.55 + .45 * n.z) * ao
                  + direct * (mix(max(nl, 0.), wrap, trans * .5) * mix(.35, 1., ao))
                  + leafy * .26 * (1. - ao) * mix(.6, 1., n.z * .5 + .5));   // (bounced between the plants)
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
export const FLOWER_VS = HEAD + `
in vec2 aV;      // -1 … 1
in vec4 aA, aB, aC, aD, aP;
out vec3 vW, vN, vT1, vT2, vCol, vCol2; out vec2 vUV; flat out float vSpecies; flat out float vSeed; flat out float vDepth;
void main() {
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
// a fine line at each whole value of v (veins), fading out as the lines close up to under a pixel apart
float lines(float v, float w) {
  float f = fwidth(v), d = abs(fract(v + .5) - .5);
  return (1. - smoothstep(w - f, w + f, d)) * clamp(1.4 - f * 2.2, 0., 1.);
}
// how much of a detail of period one in v can be seen (1 when it spans a few pixels, 0 under one)
float seen(float v) { return clamp(1.6 - fwidth(v) * 3., 0., 1.); }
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
// how far into the shade of the petals lying on it this one is
float contactOf(int k, float dist[6], float ord[6], int m) {
  float c = 1.;
  for (int i = 0; i < 6; i++) { if (i >= m || i == k) continue; if (ord[i] > ord[k] && dist[i] > 0.) c = min(c, smoothstep(0., .07, dist[i])); }
  return c;
}
// a petal's look at p: bt along it (0 at its base, 1 at its tip), bc across (-1 … 1), bk its id
void petalLook(vec2 p, float r, float bt, float bc, float bk, float contact, float sp, float shape, float D, vec2 age, out vec3 nl, out vec3 alb) {
    // a petal: cupped toward its tip, edges curling, streaked; deeper at its base. Opening, it rises toward the centre;
    // past its best, it droops back (some more than others) and curls at the edges
    vec2 rad = p / max(r, 1e-4), perp = vec2(-rad.y, rad.x);
    float tilt = hash11(bk * 7.3) - .5, droop = age.y * (.4 + .9 * hash11(bk * 2.9));
    nl = normalize(vec3(rad * (.5 * (bt - .3) + tilt * .25 - (1. - age.x) * 1.6 + droop * bt) + perp * (bc * -.3 * (1. + 2. * age.y) + tilt * .3), 1.));
    // veins running out from the base, fanning as the petal widens, in a shallow pleat each; a fine grain along them
    float nv = shape < .5 ? 4.5 : shape < 1.5 ? 5. : shape < 2.5 ? 1.6 : 2.5;
    float vv = bc * nv / mix(.4, 1., clamp(bt, 0., 1.)) + hash11(bk * 9.1);
    vv += (vnoise(vec2(vv * .8 + bk, bt * 3.5)) - .5) * .45;   // (veins wander a little)
    float vein = lines(vv, .07) * smoothstep(.0, .15, bt), sub = lines(vv * 2. + .5, .05) * .5 * smoothstep(.2, .5, bt);
    float pleat = sin(vv * 6.2831853) * seen(vv) * (.5 + .5 * hash11(floor(vv) + bk));
    nl = normalize(nl + vec3(perp * pleat * .07, 0.));
    float grain = mix(1., .96 + .08 * vnoise(vec2(vv * 3., bt * 14. + bk)), seen(vv * 3.) * seen(bt * 14.));
    float streak = (.96 + .03 * pleat) * grain * (1. - .1 * vein - .05 * sub);
    alb = vCol * streak * (.86 + .26 * hash11(bk * 5.1)) * mix(.45, 1., contact);
    alb *= 1. - .18 * smoothstep(.75, 1., abs(bc)) * (1. - bt * .5);   // thinner, darker edges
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
void discLook(vec2 p, float r, float a, float sp, float D, out vec3 nl, out vec3 alb) {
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
    float fl = length(lp), det = seen(uv.x) * smoothstep(.1, .25, q), h = hash12(cell + vSeed * 13.);
    float open = smoothstep(.45, .8, q + (h - .5) * .2);
    float star = .62 + .2 * cos(5. * atan(lp.y, lp.x) + h * 6.28) * open;
    float bump = sqrt(max(1. - fl * fl / (star * star * 1.3), 0.));
    nl = normalize(vec3(p / D * .7 * q, 1.));
    nl = normalize(nl + vec3(lp / max(fl, 1e-3) * (1. - bump) * .9, 0.) * det);
    vec3 avg = vCol2 * .85;
    vec3 flo = vCol2 * mix(1.05, .78, open * smoothstep(.0, .35, 1. - fl)) * (.88 + .24 * h);
    if (sp < .5) flo = mix(flo, mix(vec3(.75, .4, .05), vec3(.35, .18, .03), smoothstep(.3, .0, fl)), open * smoothstep(.32, .05, fl)); // cosmos: the anther tube
    if (sp > .5 && sp < 1.5) flo = mix(flo, vec3(.9, .78, .25), step(.82, h) * smoothstep(.6, .2, fl) * smoothstep(.5, .8, q)); // scarlet: pollen
    if (sp > 1.5 && sp < 2.5) flo = mix(flo, vec3(.35, .15, .04), open * smoothstep(.3, .0, fl));                          // golden: dark tubes
    if (sp > 5.5 || (sp > 1.5 && sp < 2.5) || sp < .5) flo = mix(flo, flo * vec3(.85, 1., .55), smoothstep(.3, .0, q) * .5); // buds greener at the heart
    flo *= mix(.35, 1., smoothstep(1.05, .55, fl / star));   // the dark between florets
    alb = mix(avg, flo, det);
    if (sp > .5 && sp < 1.5) alb = mix(alb, vec3(.85, .75, .2), smoothstep(.75, .95, q) * .35);
    if (sp > 2.5 && sp < 3.5) alb = mix(vec3(.95, .95, .9), alb, smoothstep(.75, .55, q));      // forget-me-not: a white ring
    alb *= mix(.75, 1., smoothstep(.0, .35, q)) * (1. - .3 * smoothstep(.8, 1., q));
}
void main() {
  vec2 p = vUV; float r = length(p), a = atan(p.y, p.x), sp = vSpecies;
  // species: petals, shape, half-width, disc radius, layers
  float n = 8., shape = 0., W = .37, D = .19, layers = 1.;
  if (sp > .5 && sp < 1.5) { n = 6.; shape = 1.; W = .36; D = .2; }
  else if (sp > 1.5 && sp < 2.5) { n = 15.; shape = 2.; W = .16; D = .3; layers = 2.; }
  else if (sp > 2.5 && sp < 3.5) { n = 5.; shape = 1.; W = .38; D = .2; }
  else if (sp > 3.5 && sp < 4.5) { n = 5.; shape = 1.; W = .36; D = .22; }
  else if (sp > 4.5 && sp < 5.5) { n = 5.; shape = 3.; W = .34; D = .13; }
  else if (sp > 5.5) { n = 13.; shape = 2.; W = .12; D = .34; }
  // (each petal has an order: where petals overlap, the higher lies on top and shades the one under it)
  vec2 age = headState(vSeed);
  // (no head is quite regular: one side's petals a little longer than the other's)
  float lop = hash11(vSeed * 31.) * 6.2831853, lopK = .05 + .1 * hash11(vSeed * 37.);
  float sector = 6.2831853 / n, best = 1e9, bt = 0., bc = 0., bk = 0., top = -1.;
  float dist[6], ord[6], ts[6], cs[6], ids[6]; int m = 0;
  for (float l = 0.; l < 2.; l++) {
    if (l >= layers) break;
    float rot = l * sector * .5, sc = 1. - l * .12;
    float k0 = floor((a + rot) / sector + .5);
    for (float j = -1.; j <= 1.; j++) {
      float k = k0 + j, id = mod(k, n) + l * 31. + vSeed * 97.;
      float jit = (hash11(id) - .5) * .3 * sector, L = (1. - .2 * hash11(id * 1.7 + 3.)) * sc;
      L *= (1. + lopK * cos(k * sector - lop)) * age.x * (1. - age.y * .3 * hash11(id * 2.9));
      float da = a + rot - k * sector - jit, along = r * cos(da), across = r * sin(da), w = W * (.85 + .3 * hash11(id * 2.3));
      float d = petalD(along, across, L, w, shape, hash11(id * 4.9));
      // (a bite out of the odd petal's edge, more as it ages; past its best, one may have fallen)
      float hb = hash11(id * 8.3);
      if (hb < .07 + .3 * age.y) { float s = hb > (.035 + .15 * age.y) ? 1. : -1.; d = max(d, w * (.22 + .25 * hash11(id * 5.7)) - length(vec2(along - L * (.4 + .45 * hash11(id * 6.1)), across - s * w * .95))); }
      if (hash11(id * 6.7) < age.y * .3 && n < 10.) d = 1.;
      dist[m] = d; ord[m] = hash11(id * 3.7) + (layers > 1.5 ? (1. - l) : 0.); ts[m] = along / L; cs[m] = across / W; ids[m] = id; m++;
      best = min(best, d);
    }
  }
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
  petalLook(p, r, ts[pick], cs[pick], ids[pick], contactOf(pick, dist, ord, m), sp, shape, D, age, n1, a1);
  petalLook(p, r, ts[und], cs[und], ids[und], contactOf(und, dist, ord, m), sp, shape, D, age, n2, a2);
  discLook(p, r, a, sp, D, n3, a3);
  a3 = mix(a3, a3 * vec3(.75, .58, .38), age.y * .6);   // (an old head's disc browning as its seeds set)
  vec3 nl = mix(mix(n2, n1, wTop), n3, wDisc), alb = mix(mix(a2, a1, wTop), a3, wDisc);
  float gloss = mix(.2, .1, wDisc), trans = mix(.8, 0., wDisc);
  nl = normalize(nl);
  vec3 N = normalize(vN), wn = normalize(vT1 * nl.x + vT2 * nl.y + N * nl.z);
  vec3 c = shade(alb, wn, vW, gloss, trans);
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

/** a soft vignette, multiplied over the frame */
export const VIGNETTE_VS = `#version 300 es
in vec2 aV; out vec2 vP;
void main() { vP = aV; gl_Position = vec4(aV, 0., 1.); }`;
export const VIGNETTE_FS = `#version 300 es
precision mediump float;
in vec2 vP; uniform vec2 uAspect; out vec4 o;
void main() { vec2 q = vP * uAspect; float v = 1. - .42 * smoothstep(.45, 1.5, length(q)); o = vec4(v, v, v, 1.); }`;

/** depth of field: each pixel gathers the frame round it on a disc (a golden-angle spiral, turned a little from pixel
 *  to pixel), each sample counting if its own blur reaches this far; one behind this pixel only as far as this pixel's
 *  own blur (so what is sharp in front keeps its edge). Read from the frame's mipmaps, coarser the wider the disc, so a
 *  wide blur is smooth with few samples */
export const DOF_FS = `#version 300 es
precision highp float;
uniform sampler2D uCol, uDep;
uniform vec2 uPx;                   // a pixel, in texture units
uniform float uNear, uFar, uFocus;  // the camera's planes; how far it is focused (m)
uniform float uK, uMax;             // blur (px) per dioptre out of focus; the widest anywhere (px)
in vec2 vP; out vec4 o;
float dist(vec2 uv) { float z = texture(uDep, uv).r * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(float d) { return min(uK * abs(1. / d - 1. / uFocus), uMax); }
void main() {
  vec2 uv = vP * .5 + .5;
  float dc = dist(uv), cc = coc(dc);
  vec3 sum = texture(uCol, uv).rgb; float ws = 1.;
  float lod = log2(max(1., uMax * .32)), turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
  for (int i = 0; i < 24; i++) {
    float t = (float(i) + .5) / 24., r = sqrt(t) * uMax, a = float(i) * 2.39996 + turn;
    vec2 su = uv + vec2(cos(a), sin(a)) * r * uPx;
    float ds = dist(su), cs = coc(ds), c = ds > dc ? min(cs, cc) : cs;
    float w = clamp(c - r + 1., 0., 1.);
    sum += textureLod(uCol, su, min(lod, log2(max(1., c * .32)))).rgb * w; ws += w;
  }
  o = vec4(sum / ws, 1.);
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
  vec3 P = c + vec3((f * aV.x + l * aV.y) * aB.w, 0.);
  vec4 cc = uVP * vec4(c + vec3(0, 0, .003), 1.);
  vDepth = cc.z / cc.w * .5 + .5;
  vW = P; vUV = aV; vKind = aB.x; vWing = aB.y; vSeed = aC.w; vF = f;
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
void main() {
  vec2 q = vUV; float k = vKind;
  vec3 col = vec3(0), nl = vec3(0, 0, 1); float a = 0., gloss = .3, trans = 0.;
  float grain = vnoise(q * 38. + vSeed * 50.);
  if (k < 2.5) {
    // ── bees and hoverflies: wings (a blur flying; folded over the back, or held out, sitting), then the body ──
    bool hover = k > 1.5, bumble = k > .5 && k < 1.5, flying = vWing > .5;
    vec2 m = vec2(q.x, abs(q.y));
    float dw;
    if (flying) dw = ell(m, vec2(.08, .44), vec2(.3, .4));
    else if (hover) dw = ell(rot(m - vec2(-.08, .3), -.55), vec2(0), vec2(.42, .14));
    else dw = ell(rot(m - vec2(-.2, .1), -.18), vec2(0), vec2(.42, .12));
    float aw = cover(dw) * (flying ? .22 * (1. - .6 * length((m - vec2(.08, .44)) / vec2(.3, .4))) : .42);
    float vein = flying ? 0. : smoothstep(.03, 0., abs(fract((m.x + m.y * .4) * 6.) - .5) * .17);
    col = vec3(.6, .63, .65) * (1. - .3 * vein); a = aw; gloss = .9; trans = .7;
    vec2 ra = bumble ? vec2(.42, .3) : hover ? vec2(.46, .17) : vec2(.4, .21), rt = bumble ? vec2(.22, .25) : vec2(.2, .19);
    vec2 ca = vec2(-.3, 0), ct = vec2(.17, 0), ch = vec2(.5, 0), rh = hover ? vec2(.13, .19) : vec2(.13, .15);
    float fuzz = (grain - .5) * (bumble ? .16 : .08);
    float da = ell(q, ca, ra) + fuzz, dt = ell(q, ct, rt) + fuzz, dh = ell(q, ch, rh);
    vec3 cab, cth, chd = vec3(.035, .028, .02);
    float band = fract((q.x - ca.x + ra.x) / (2. * ra.x) * (bumble ? 3. : hover ? 4. : 5.));
    if (bumble) {
      cab = q.x < -.58 ? vec3(.75, .72, .62) : band > .45 && band < .8 && q.x > -.3 ? vec3(.7, .52, .12) : vec3(.022, .02, .018);
      cth = q.x > .25 ? vec3(.68, .5, .11) : vec3(.022, .02, .018);
    } else if (hover) {
      cab = (band > .2 && band < .45 && abs(q.y) > .03) ? vec3(.75, .55, .08) : vec3(.025, .02, .012);
      cth = vec3(.07, .06, .03); chd = vec3(.03, .025, .015);
    } else {
      cab = band > .55 ? vec3(.035, .022, .01) : vec3(.42, .24, .06);
      cth = vec3(.16, .11, .05);
    }
    cab *= .85 + .3 * grain; cth *= .85 + .3 * grain;
    over(col, nl, a, cab, dome(q, ca, ra), cover(da));
    over(col, nl, a, cth, dome(q, ct, rt), cover(dt));
    // (eyes: a bee's at the sides of its head; a hoverfly's huge, red-brown, meeting on top)
    vec3 eye = hover ? vec3(.22, .06, .025) : vec3(.02, .017, .014);
    float de = hover ? ell(vec2(q.x, abs(q.y)), vec2(.5, .08), vec2(.12, .12)) : ell(vec2(q.x, abs(q.y)), vec2(.52, .09), vec2(.08, .06));
    over(col, nl, a, mix(chd, eye, cover(de)), dome(q, ch, rh), cover(dh));
    // (folded wings lie over the back)
    if (!flying) { float wv = cover(dw) * .22; col = mix(col, vec3(.7, .73, .76), wv) * (1. - .35 * vein * cover(dw)); }
    else col = mix(col, vec3(.85, .88, .9), aw * step(0., -min(min(da, dt), dh)) * .5);
    gloss = mix(gloss, bumble ? .15 : .35, step(-.01, -min(min(da, dt), dh)));
    trans = mix(trans, 0., step(-.01, -min(min(da, dt), dh)));
  } else if (k < 5.5) {
    // ── a butterfly: two wings a side, raised by the wing angle (seen from above, narrower as they rise), then the
    // body and antennae ──
    float ang = vWing, cy = max(cos(ang), .05), side = sign(q.y);
    vec2 w = vec2(q.x, abs(q.y) / cy);
    vec2 u1 = normalize(vec2(.5, 1.)), u2 = normalize(vec2(-.55, 1.));
    vec2 p1 = w - vec2(.16, .5), p2 = w - vec2(-.2, .36);
    float d1 = length(vec2(dot(p1, u1), dot(p1, vec2(-u1.y, u1.x))) / vec2(.56, .3)) - 1.;
    float d2 = length(vec2(dot(p2, u2), dot(p2, vec2(-u2.y, u2.x))) / vec2(.42, .31)) - 1.;
    d1 = max(d1, -w.y + .02); d2 = max(d2, -w.y + .02);
    float wd = min(d1, d2), fore = step(d1, d2);
    vec3 wc;
    if (k < 3.5) {        // a white: cream, the forewing's tip dark, a spot or two
      wc = vec3(.95, .94, .86) * mix(.92, 1., smoothstep(.0, .4, w.y));
      wc = mix(wc, vec3(.2, .2, .2), fore * smoothstep(.22, .34, dot(p1, u1)) * .9);
      wc = mix(wc, vec3(.18), fore * smoothstep(.07, .05, length(w - vec2(.2, .58))));
      wc = mix(wc, vec3(.9, .9, .7), (1. - fore) * smoothstep(.3, .0, w.y) * .4);
    } else if (k < 4.5) { // a blue: violet blue, dusky toward the body, a dark edge and a white fringe
      wc = mix(vec3(.25, .28, .5), vec3(.45, .58, .98), smoothstep(.0, .5, w.y));
      wc = mix(wc, vec3(.12, .12, .16), smoothstep(-.18, -.06, wd));
      wc = mix(wc, vec3(.92), smoothstep(-.05, -.01, wd));
    } else {              // a copper: the forewings orange spotted black, edged brown; the hindwings brown, an orange band
      vec2 g = w * 7.; vec2 gi = floor(g);
      float spot = step(.62, hash12(gi + 3.)) * smoothstep(.35, .2, length(fract(g) - .5));
      wc = fore > .5 ? mix(mix(vec3(.95, .5, .1), vec3(.06, .04, .03), spot * step(-.75, -abs(d1))), vec3(.25, .14, .07), smoothstep(-.2, -.1, d1))
                     : mix(vec3(.22, .13, .07), vec3(.95, .48, .1), smoothstep(-.22, -.16, d2) * smoothstep(-.03, -.08, d2));
    }
    wc *= .9 + .2 * grain;
    float aw = cover(wd / max(cy, .3));
    vec3 wn = normalize(vec3(0., -side * sin(ang), cos(ang)));
    col = wc; nl = wn; a = aw; gloss = .15; trans = .6;
    float db = ell(q, vec2(0, 0), vec2(.44, .065)), dh = ell(q, vec2(.47, 0), vec2(.08, .08));
    vec2 ant = vec2(q.x - .5, abs(q.y)), dir = normalize(vec2(1., .45));
    float along = dot(ant, dir), da = abs(dot(ant, vec2(-dir.y, dir.x)));
    float antd = along > 0. && along < .45 ? da - .012 : 1., club = length(ant - dir * .45) - .03;
    over(col, nl, a, vec3(.09, .08, .07) * (.8 + .4 * grain), dome(q, vec2(0), vec2(.44, .065)), cover(min(db, dh)));
    over(col, nl, a, vec3(.08), vec3(0, 0, 1), cover(min(antd, club)) * .9);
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
  o = vec4(tonemap(c), a);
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
