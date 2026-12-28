/**
 * The mouse's shaders: its skin (with its eyes, nose and ears), its tubes (shins, feet, tail), and its coat, three ways:
 *  - `strands`: each hair a thin curved ribbon, turned to face you;
 *  - `shells`: the skin drawn again and again, each a little further out, with holes between the hairs;
 *  - `sdf`: the outermost of those alone, and in each pixel a ray marched down among the hairs.
 * All three grow from the same skin, lie the same way, and are lit by the same function.
 */
import { HEAD, LIGHT } from '../shaders';
import { BONES } from './shape';

const SHAPE = `
// a hair's shape: at s along it (0 root … 1 tip), how far it has gone along the skin, and out from it, in its own
// lengths, standing so much (0 flat … 1). It leaves the skin steeply and lies over
vec2 hairAt(float s, float stand) { return vec2(s * (.52 + .4 * s) * (1. - .45 * stand), s * (.42 + .85 * stand) * (1. - .42 * s)); }
vec2 hairWay(float s, float stand) { return vec2((.52 + .8 * s) * (1. - .45 * stand), (.42 + .85 * stand) * (1. - .84 * s)); }
`;
const BONE = SHAPE + `
uniform mat4 uBone[${BONES}];
mat4 boneOf(vec3 b, vec2 w) { return uBone[int(b.x + .5)] * w.x + uBone[int(b.y + .5)] * w.y + uBone[int(b.z + .5)] * (1. - w.x - w.y); }
`;
const COAT = LIGHT + `
// what colour a hair is, so far along it (0 … 1): grey at its root, russet, a paler band, and on the longer guard hairs a
// dark tip; underneath, white over the same grey. h: its own luck; kind: shape.ts HAIR
vec3 hairColour(float s, float h, float white, float guard) {
  vec3 back = mix(vec3(.045, .036, .032), mix(vec3(.36, .125, .025), vec3(.47, .19, .042), h), smoothstep(.12, .5, s));
  back = mix(back, vec3(.66, .38, .13), smoothstep(.5, .78, s) * (.35 + .5 * h));
  back = mix(back, vec3(.035, .024, .017), guard * smoothstep(.52, .8, s));
  vec3 under = mix(vec3(.09, .08, .075), vec3(.76, .72, .63) * (.85 + .2 * h), smoothstep(.08, .42, s));
  return mix(back, under, white);
}
// light on hair: n, which way the skin under it faces; t, along the hair; out: how far out in the coat (0 at the skin …
// 1). A hair is lit all round, so by how far across it the light comes; its shine lies across the coat in two bands, a
// white one toward its root, a coloured one toward its tip; and with the sun behind it, its edge glows
vec3 fur(vec3 alb, vec3 n, vec3 t, vec3 wp, float out1, float h) {
  vec3 V = normalize(uEye - wp);
  float sh = shadowAt(wp + n * .001, n), can = canopy(wp), ao = mix(.22, 1., out1 * out1), nl = dot(n, uSun), sunny = sunlitAt(wp.xy - uSun.xy / uSun.z * wp.z);
  vec3 sun = uSunC * mix(.1, 1., sunny), sky = mix(uCloudC, uSkyC, sunny), leafy = uLeafC * mix(.45, 1., sunny);
  vec3 direct = sun * sh + sun * leafy * .2 * (1. - sh);
  float tl = dot(t, uSun), across = sqrt(max(0., 1. - tl * tl)), wrap = clamp((nl + .4) / 1.4, 0., 1.);
  vec3 lit = alb * (sky * (.55 + .45 * n.z) * can * ao + direct * across * wrap * wrap * mix(.45, 1., ao) * mix(.35, 1., can) + leafy * .42 * (1. - can) * mix(.6, 1., n.z * .5 + .5) * ao);
  lit += alb * sun * vec3(.17, .135, .09) * mix(.12, .62, can) * (.5 - .5 * n.z) * ao;   // (off the ground)
  vec3 H = normalize(uSun + V); float shift = (h - .5) * .22;
  float a = dot(normalize(t + n * (.10 + shift)), H), b = dot(normalize(t - n * (.16 - shift)), H);
  vec3 shine = vec3(.10) * pow(max(0., 1. - a * a), 45.) + alb * .5 * pow(max(0., 1. - b * b), 14.);
  lit += direct * shine * smoothstep(-.1, .3, nl) * ao * mix(.3, 1., can);
  float rim = pow(1. - max(dot(n, V), 0.), 3.);
  lit += (alb * .8 + alb * alb) * sun * sh * rim * max(0., .25 - dot(V, uSun)) * out1 * 1.5;
  lit += sky * rim * can * .05 * out1;
  if (uHaze.y > 0.) lit = mix(lit, beyond(-V), smoothstep(uHaze.x, uHaze.y, deep(wp)));
  return lit;
}
`;

/** its skin, eyes, nose, ears */
export const SKIN_VS = HEAD + BONE + `
in vec3 aP, aN, aLay, aC, aB; in vec2 aW;     // aC: how long its hair is, how white (1 … ; 2 an ear, 3 an eye, 4 its nose), how curved it is
out vec3 vW, vN, vP; out vec2 vC;
void main() { mat4 m = boneOf(aB, aW); vec4 w = m * vec4(aP, 1.); vW = w.xyz; vN = mat3(m) * aN; vP = aP; vC = aC.xy; gl_Position = uVP * w; }`;
export const SKIN_FS = HEAD + COAT + `
in vec3 vW, vN, vP; in vec2 vC; out vec4 o;
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec3 n = normalize(vN), V = normalize(uEye - vW), c;
  if (vC.y < 1.5) c = fur(mix(vec3(.06, .042, .032), vec3(.16, .14, .12), clamp(vC.y, 0., 1.)), n, normalize(cross(n, vec3(.3, .9, .1))), vW, .55, .5);
  else if (vC.y < 2.5) {
    // (its ears: thin, pink within, the light coming through them, veined)
    float vein = smoothstep(.5, .62, vnoise(vP.yz * 9. + vP.x * 5.)) * .25;
    c = shade(mix(vec3(.46, .25, .17), vec3(.36, .13, .09), vein), n, vW, .12, 1.);
  } else if (vC.y < 3.5) {
    // (its eyes: near black, wet: the sky and the sun in them, the dark ground below)
    vec3 r = reflect(-V, n); float f = .025 + .5 * pow(1. - max(dot(n, V), 0.), 5.), sunny = sunlitAt(vW.xy), can = canopy(vW + vec3(0, 0, .03));
    vec3 room = mix(vec3(.03, .05, .015) * uSunC, uSkyC * mix(.35, 1., can), smoothstep(.15, .75, r.z + .2 * (vnoise(r.xy * 5.) - .5)));
    c = vec3(.008, .006, .005) * uSkyC + room * f + uSunC * sunny * (pow(max(dot(r, uSun), 0.), 700.) * 6. + pow(max(dot(r, uSun), 0.), 60.) * .06) * mix(.35, 1., shadowAt(vW, n));
  } else c = shade(vec3(.42, .17, .13) * (.8 + .4 * vnoise(vP.yz * 60.)), n, vW, .5, .4);
  o = vec4(tonemap(c), 1.);
}`;

export const TUBE_VS = HEAD + `
in vec2 aV;      // along it (0 … 1), round it (radians)
in vec4 aA, aB1, aC1, aD;     // (rig.ts TUBE)
out vec3 vW, vN; out vec2 vU; flat out vec2 vK;
void main() {
  vec3 a = aA.xyz, b = vec3(aA.w, aB1.xy), c = vec3(aB1.zw, aC1.x), d = aC1.yzw; float s = aV.x, q = 1. - s;
  vec3 P = q*q*q*a + 3.*q*q*s*b + 3.*q*s*s*c + s*s*s*d, t = normalize(3.*q*q*(b-a) + 6.*q*s*(c-b) + 3.*s*s*(d-c) + 1e-7);
  vec3 x = normalize(cross(t, abs(t.z) > .9 ? vec3(1, 0, 0) : vec3(0, 0, 1))), y = cross(x, t), n = x * cos(aV.y) + y * sin(aV.y);
  float r = mix(aD.x, aD.y, s) * (aD.z > .5 && aD.z < 1.5 && s > .999 ? .35 : 1.);
  vW = P + n * r; vN = n; vU = vec2(aD.z > 1.5 ? aD.w + s : s, aV.y); vK = aD.zw;
  gl_Position = uVP * vec4(vW, 1.);
}`;
export const TUBE_FS = HEAD + COAT + `
in vec3 vW, vN; in vec2 vU; flat in vec2 vK; out vec4 o;
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec3 n = normalize(vN), c;
  if (vK.x < .5) { float f = vnoise(vec2(vU.y * 9., vU.x * 5.)); c = fur(mix(vec3(.30, .14, .05), vec3(.55, .33, .17), f) * mix(1., .9, vU.x), n, normalize(cross(n, vec3(.2, .95, .1))), vW, .8, f); }
  else if (vK.x < 1.5) c = shade(vec3(.52, .27, .20) * (.86 + .28 * vnoise(vU * vec2(9., 3.))), n, vW, .2, .45);
  else {
    // (its tail: ringed with small scales, brown above, paler below, a few hairs lying along it)
    float ring = abs(fract(vU.x * 9.) - .5) * 2.;
    vec3 k = mix(vec3(.34, .20, .13), vec3(.16, .085, .05), smoothstep(-.3, .6, n.z));
    c = shade(k * (.7 + .4 * smoothstep(0., .5, ring)) * (.8 + .4 * vnoise(vec2(vU.y * 5., vU.x * 30.))), n, vW, .3, .2);
  }
  o = vec4(tonemap(c), 1.);
}`;

/** a hair (or a whisker): a ribbon of four pieces */
export const STRAND_VS = HEAD + BONE + `
uniform float uWide;     // how much wider each is drawn, with fewer of them
uniform vec3 uSunWay;
uniform float uSniff;    // its whiskers, swept back and forward as it sniffs (−1 … 1)
in vec2 aV;
in vec4 aA, aB, aC, aD;  // (shape.ts HAIR)
out vec3 vW, vN, vT; out vec4 vH; out float vA; flat out float vKind;   // vH: along it, its luck, how white, a guard hair
void main() {
  float s = aV.x, kind = aC.w, whisker = kind > 3.5 && kind < 4.5 ? 1. : 0.;
  vec3 b = floor(mod(vec3(aD.x, aD.x / 16., aD.x / 256.) + .01, 16.)); mat4 m = boneOf(b, aD.yz); mat3 r = mat3(m);
  float size = length(r[0]); vec3 n = r * aB.xyz / size, lay = r * aC.xyz / size, root = (m * vec4(aA.xyz, 1.)).xyz; float L = aA.w * size;
  vec2 q = hairAt(s, aD.w), w = hairWay(s, aD.w);
  vec3 P = root + L * (lay * q.x + n * q.y), t = normalize(lay * w.x + n * w.y);
  if (whisker > .5) { lay = normalize(lay + r[0] / size * uSniff * .32); P = root + L * (lay * s + n * .2 * s * s); t = normalize(lay + n * .4 * s); }
  vec3 look = uShadowPass > .5 ? uSunWay : normalize(uEye - P), side = cross(t, look); side = length(side) < 1e-3 ? n : normalize(side);
  // (thinner than a pixel, drawn a pixel wide and as faint as it is thin)
  float wide = (whisker > .5 ? .000085 * (1.05 - s) : (kind > 4.5 ? .00007 : .000105) * uWide * (1. - .8 * s * s)), px = pixAt(P) * .75;
  vA = clamp(wide / px, .12, 1.); P += side * aV.y * max(wide, px) * .5;
  vW = P; vN = n; vT = t; vKind = kind; vH = vec4(s, aB.w, kind < 1.5 ? kind : kind > 4.5 ? .35 : 0., kind > 1.5 && kind < 3.5 ? 1. : 0.);
  gl_Position = uVP * vec4(P, 1.);
}`;
export const STRAND_FS = HEAD + COAT + `
in vec3 vW, vN, vT; in vec4 vH; in float vA; flat in float vKind; out vec4 o;
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec3 alb = vKind > 3.5 && vKind < 4.5 ? mix(vec3(.05, .04, .035), vec3(.5, .46, .4), smoothstep(.2, .9, vH.x)) : hairColour(vH.x, vH.y, vH.z, vH.w);
  o = vec4(tonemap(fur(alb, normalize(vN), normalize(vT), vW, vKind > 3.5 ? 1. : vH.x, vH.y)), vA);
}`;

/** the hairs seen as dots where a layer of the coat cuts them: each in a cell of its own. p: where on the skin (cm), n:
 *  which way it faces; out: how far from the nearest hair's middle, in cells; its luck; how long it is (of the coat's) */
const CELLS = `
uniform float uCells;    // hairs to a centimetre
vec3 hash33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 hairNear(vec3 p, vec3 n) {
  vec3 q = p * uCells, i = floor(q), h = hash33(i + 57.), d = fract(q) - .5 - (h - .5) * .5; d -= n * dot(d, n);
  return vec3(length(d), h.x, .62 + .38 * h.y);
}
float whiteAt(float white, float h) { return step(.15 + .7 * h, white); }
`;
export const SHELL_VS = HEAD + BONE + `
uniform float uLayers; uniform vec3 uSunWay;
in vec3 aP, aN, aLay, aC, aB; in vec2 aW;
out vec3 vW, vN, vT, vP, vR, vL; out vec4 vC; out float vS;    // vP: where on the skin; vR: which way it is seen, at rest; vC: length, white, curved, a pixel (cells)
void main() {
  float s = uLayers > .5 ? (float(gl_InstanceID) + 1.) / uLayers : 1.; mat4 m = boneOf(aB, aW); mat3 r = mat3(m); float size = length(r[0]);
  vec2 q = hairAt(s, .45), w = hairWay(s, .45);
  vec3 P = (m * vec4(aP + aC.x * (aLay * q.x + aN * q.y), 1.)).xyz;
  if (aC.y > 1.5) P = vec3(0);
  vW = P; vN = r * aN / size; vT = r * (aLay * w.x + aN * w.y) / size; vP = aP; vL = aLay; vS = s; vR = transpose(r) * (uShadowPass > .5 ? uSunWay * -1. : P - uEye) / size;
  vC = vec4(aC.xyz, pixAt(P) / size);
  gl_Position = aC.y > 1.5 ? vec4(0, 0, 9, 1) : uVP * vec4(P, 1.);
}`;
export const SHELL_FS = HEAD + COAT + CELLS + `
in vec3 vW, vN, vT, vP, vR, vL; in vec4 vC; in float vS; out vec4 o;
void main() {
  vec3 n = normalize(vN), h = hairNear(vP, normalize(cross(dFdx(vP), dFdy(vP)) + 1e-9)); float s = vS / h.z, r = .46 * (1. - .75 * s * s), aa = max(vC.w * uCells, .02);
  if (s > 1.) discard;
  float a = clamp((r - h.x) / aa + .5, 0., 1.);
  if (uShadowPass > .5) { if (a < .5) discard; o = vec4(1); return; }
  if (a < .03) discard;
  float guard = step(.84, h.y);
  o = vec4(tonemap(fur(hairColour(s, fract(h.y * 7.3), whiteAt(vC.y, fract(h.y * 3.1)), guard), n, normalize(vT), vW, s, fract(h.y * 7.3))), a);
}`;
/** the ray: from the coat's outside down to the skin, the coat curved as the skin is, so at the mouse's edge it may pass
 *  between the hairs and out again */
export const SDF_FS = HEAD + SHAPE + COAT + CELLS + `
uniform float uSteps;
in vec3 vW, vN, vT, vP, vR, vL; in vec4 vC; in float vS; out vec4 o;
void main() {
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP)) + 1e-9), rd = normalize(vR); if (dot(n, rd) > 0.) n = -n;
  vec3 lay = normalize(vL - n * dot(vL, n)); vec2 top = hairAt(1., .45); float H = vC.x * top.y, down = dot(rd, n), bend = clamp(vC.z * .5, .15, 3.) * (1. - down * down);
  vec3 along = rd - n * down; float aa = max(vC.w * uCells, .02);
  // (how far the ray goes before the skin, or before it comes out again)
  float D = down * down - 2. * bend * H, reach = D > 0. ? (-down - sqrt(D)) / bend : -2. * down / bend; reach = min(reach, vC.x * 2.2);
  float t = 0., step1 = reach / uSteps, jitter = hash12(gl_FragCoord.xy); vec4 got = vec4(0); float gs = 0., gt = 0.;
  for (float i = 0.; i < uSteps; i++) {
    t = (i + jitter) * step1; float y = 1. + (down * t + .5 * bend * t * t) / H;
    if (y > 1.02 && i > 0.) break;
    // (how far along a hair is at this height)
    float k = clamp(y, 0., 1.) * top.y, B = .42 + .85 * .45, s = (1. - sqrt(max(0., 1. - 4. * .42 * k / B))) / (2. * .42);
    vec3 h = hairNear(vP + along * t + lay * vC.x * (top.x - hairAt(s, .45).x), n); float ss = s / h.z;
    if (ss > 1.) continue;
    float a = clamp((.46 * (1. - .75 * ss * ss) - h.x) / aa + .5, 0., 1.);
    if (a > .4) { got = vec4(h, 1.); gs = ss; gt = t; break; }
  }
  if (got.w < .5) discard;
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec3 wn = normalize(vN); vec2 w = hairWay(gs, .45); float guard = step(.84, got.y), size = length(vT) / length(hairWay(1., .45));
  vec3 P = vW + normalize(vW - uEye) * gt * .01;
  o = vec4(tonemap(fur(hairColour(gs, fract(got.y * 7.3), whiteAt(vC.y, fract(got.y * 3.1)), guard), wn, normalize(vT + wn * (w.y - hairWay(1., .45).y)), P, gs, fract(got.y * 7.3))), 1.);
}`;
