/**
 * The meadow's leaves, sculpted once and read ever after, as its petals are (blooms.ts): each kind's leaf (two of it,
 * and their mirror images) drawn on the GPU into maps as the page opens, in more detail than could be worked out for
 * every pixel of every frame.
 *
 * A map lies along the leaf (0 at its stalk, 1 at its tip) and across its card. It holds the leaf's surface (its folds,
 * its veins and the panels quilted between them, as slopes), its outline (a distance) and how much of it is there (for
 * when it is too far off to have an outline), and how it is coloured: its veins, its pale markings, its tone, and how
 * near its margin a point is.
 */

/** leaf kinds. Clover's leaflet; lobed (lady's mantle: pleated, scalloped); lance; plantain (ribbed from end to end);
 *  dandelion (jagged, its teeth pointing back); toothed (a strawberry's leaflet); feather (yarrow); thread (cosmos) */
export const CLOVER = 0, LOBED = 1, LANCE = 2, PLANTAIN = 3, DANDELION = 4, TOOTHED = 5, FEATHER = 6, THREAD = 7;
export const LEAF_KINDS = 8, LEAF_SORTS = 2, LEAF_MAP: [number, number] = [512, 256];
/** how wide each kind's card is, in its lengths */
export const LEAF_WIDTH = [.96, 1, .4, .54, .36, .86, .42, .7];

/** (needs nothing) a kind's card's width; and the maps' reading */
export const LEAF_WIDTH_GLSL = `
float leafWidth(float k) { return ${LEAF_WIDTH.slice(0, -1).map((w, k) => `k < ${k}.5 ? ${w.toFixed(2)} : `).join('')}${LEAF_WIDTH[LEAF_KINDS - 1].toFixed(2)}; }
`;

export const LEAF_BAKE_FS = `#version 300 es
precision highp float;
uniform vec3 uMake;     // the kind; which of its sorts; its card's width
in vec2 vP;
layout(location = 0) out vec4 oA;   // slope along and across, cover, outline
layout(location = 1) out vec4 oB;   // vein, pale marking, tone, how far in from the margin
float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= .5; } return s; }
float gauss(float x) { return exp(-x * x); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
// (one that thins, from wa thick to wb)
float twig(vec2 p, vec2 a, vec2 b, float wa, float wb) { vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return length(p - a - d * t) - mix(wa, wb, t); }
float kind, sd;

// how far outside the leaf (less than 0: inside), in its lengths
float oval(vec2 q, float c, float w, float taper) {   // (round toward the tip from c on, narrowing to the stalk before it)
  if (q.x > c) return length(vec2(q.x - c, q.y * (1. - c) / w)) - (1. - c);
  return (abs(q.y) - w * pow(max(sin(1.5708 * max(q.x, 0.) / c), 0.), taper)) * .8;
}
float along(vec2 q, float lean) { return q.x - abs(q.y) * lean; }   // (where a side vein leaves the midrib, for a point on it)
float outline(vec2 q) {
  float y = abs(q.y), sdy = sd + (q.y < 0. ? 5. : 0.), wob = (vnoise(vec2(q.x * 5., sdy)) - .5);
  if (kind < .5) return oval(vec2(q.x / .97, q.y), .56, .44, .72) + .045 * gauss(q.y / .055) * smoothstep(.7, 1., q.x) + wob * .02 + .003 * sin(along(q, .5) * 150.);
  if (kind < 1.5) {
    vec2 p = q - vec2(.5, 0); float r = length(p), a = atan(p.y, p.x), lobe = abs(cos(a * 4.5));
    float tooth = abs(fract(a * 9.55) - .5) * 2.;
    float R = .475 * (.8 + .17 * pow(lobe, .55) + .03 * tooth) * (1. - .04 * wob);
    return r - R * mix(.12, 1., smoothstep(.0, .34, abs(abs(a) - 3.14159)));
  }
  if (kind < 2.5) return (y - .165 * pow(max(sin(3.14159 * pow(clamp(q.x, 0., 1.), .85)), 0.), .8) * (1. + wob * .16)) * .9;
  if (kind < 3.5) {
    float w = .235 * pow(max(sin(3.14159 * clamp((q.x - .1) / .9, 0., 1.)), 0.), .72);
    return (y - max(w * (1. + wob * .2), .026 * step(q.x, .4) * step(0., q.x))) * .85;
  }
  if (kind < 4.5) {
    // (its teeth lean back toward the stalk, broad at the root, each its own size; the tip a broad arrowhead)
    float s = q.x + y * .75, k = s * 6.5 + sdy * .37, f = fract(k), big = .65 + .5 * hash11(floor(k) + sdy);
    float env = .16 * smoothstep(-.02, .75, q.x) * big, tooth = pow(1. - f, 1.1) * smoothstep(0., .1, f);
    float w = .012 + .02 * q.x + env * tooth, tip = .15 * pow(max(sin(3.14159 * clamp((1.02 - q.x) / .5, 0., 1.)), 0.), .8);
    w = mix(w, max(tip, w * .5), smoothstep(.68, .78, s));
    return (y - w) * .6;
  }
  if (kind < 5.5) {
    float t = fract(along(q, .55) * 10. + .15), tooth = smoothstep(0., .75, t) * (1. - smoothstep(.75, 1., t));
    return oval(vec2(q.x / .96, q.y), .52, .385, .62) - .03 * tooth * smoothstep(.22, .4, q.x) + wob * .015;
  }
  if (kind < 6.5) {
    // (feather: side leaflets, no two the same length or quite evenly set, curving on toward the tip, each cut again)
    float d = max(y - .0052 * (1.35 - q.x), max(-q.x, q.x - .97)); vec2 p = vec2(q.x, y);
    for (float i = 0.; i < 18.; i++) {
      float h = hash11(i * 2.7 + sdy * 3.), g = hash11(i * 5.1 + sdy * 7. + 2.), x = .05 + .051 * i + .026 * (h - .5);
      float L = .2 * pow(max(sin(3.14159 * pow(x, .8)), 0.), .7) * (.66 + .6 * g), a = mix(1.3, .7, x) + (h - .5) * .35;
      vec2 b = vec2(x, 0), k = b + vec2(cos(a + .22), sin(a + .22)) * L * .5, e = k + vec2(cos(a - .22), sin(a - .22)) * L * .5;
      if (length(p - k) > L * .85 + .02) continue;
      d = min(d, min(twig(p, b, k, .0044, .0036), twig(p, k, e, .0036, .0014)));
      for (float j = 0.; j < 5.; j++) {
        float t = .22 + .17 * j + .06 * (hash11(j * 3.3 + i + sdy) - .5), l = L * .3 * (1.15 - t * .75) * (.6 + .7 * hash11(j + i * 7. + sdy * 2.)) + .006, u = a + (t < .5 ? .22 : -.22);
        vec2 m = t < .5 ? mix(b, k, t * 2.) : mix(k, e, t * 2. - 1.);
        d = min(d, min(twig(p, m, m + vec2(cos(u + .7), sin(u + .7)) * l, .0042, .0018), twig(p, m, m + vec2(cos(u - .75), sin(u - .75)) * l, .0042, .0018)));
      }
    }
    return d;
  }
  // (thread: branches that curve as they go, unevenly set, each forked and some forked again)
  float d = max(y - .0075 * (1.12 - q.x), max(-q.x, q.x - .9)); vec2 p = vec2(q.x, y);
  for (float i = 0.; i < 7.; i++) {
    float h = hash11(i * 3.1 + sdy), g = hash11(i + sdy * 2.), a = .5 + .5 * h, L = (.37 - .036 * i) * (.65 + .6 * g), way = (hash11(i * 7.7 + sdy) - .35) * .6;
    vec2 b = vec2(.15 + .115 * i + .07 * g, 0), k = b + vec2(cos(a), sin(a)) * L * .5, e = k + vec2(cos(a - way), sin(a - way)) * L * .5;
    d = min(d, min(twig(p, b, k, .0066, .0048), twig(p, k, e, .0048, .0014)));
    for (float j = 0.; j < 3.; j++) {
      float u = hash11(j * 2.3 + i * 5. + sdy), l = L * (.52 - .13 * j) * (.6 + .7 * u), t = (mod(i + j, 2.) < .5 ? .55 : -.5) * (.8 + .5 * u); vec2 m = j < 1. ? mix(b, k, .55 + .4 * u) : mix(k, e, .28 * j - .1 + .2 * u), f = m + vec2(cos(a + t), sin(a + t)) * l;
      d = min(d, twig(p, m, f, .005, .0014));
      if (u > .4) { vec2 c = mix(m, f, .5); d = min(d, twig(p, c, c + vec2(cos(a - t * .5), sin(a - t * .5)) * l * .5, .0038, .0012)); }
    }
  }
  return d;
}

// the leaf's surface: its height; and, by the way, its veins and its marking
float vein, mark;
// (side veins off a midrib, and the panels between them, puffed up: N to a leaf, leaning on toward the tip, curving)
float pinnate(vec2 q, float N, float lean, float curve, float puff, float w) {
  float y = abs(q.y), s = (along(q, lean) + curve * y * y) * N + (vnoise(q * 9. + sd) - .5) * .35 + (q.y < 0. ? .5 : 0.), f = abs(fract(s) - .5) * 2.;
  float fine = abs(fract(y * N * 1.6 + vnoise(vec2(floor(s), sd)) * 3. + s * .4) - .5) * 2.;   // (the little veins across from one to the next)
  vein = max(smoothstep(1. - w, 1., f) * .75, smoothstep(.86, 1., fine) * .22);
  vein = max(vein, gauss(q.y / .011));
  return puff * (1. - f * f * f) * smoothstep(0., .05, y) - puff * .25 * smoothstep(.8, 1., fine) - .012 * gauss(q.y / .022);
}
float surface(vec2 q) {
  float y = abs(q.y); vein = 0.; mark = 0.;
  float wave = (vnoise(q * 3.3 + sd * 3.) - .5) * .05;
  if (kind < .5) {
    // (the pale mark: an arch, its point toward the tip, sharp outside, fading inside, combed by the veins)
    float s = q.x + y * .42 + y * y * .6 - .6 + (vnoise(vec2(q.y * 14., sd)) - .5) * .03;
    mark = smoothstep(.016, -.01, s) * smoothstep(-.17, -.03, s) * (.75 + .45 * vnoise(vec2(along(q, .5) * 40., sd)));
    float h = pinnate(q, 15., .5, .25, .0026, .22); vein *= .6; return h + wave * .8 + .05 * y;
  }
  if (kind < 1.5) {
    vec2 p = q - vec2(.5, 0); float r = length(p), a = atan(p.y, p.x), c = abs(cos(a * 4.5)), side = r * abs(sin(a * 4.5)) / 4.5;
    float f = abs(fract((r - side * 1.1) * 15.) - .5) * 2.;
    vein = max(gauss(side / (.004 + .004 * (1. - r))), smoothstep(.75, 1., f) * .4 * smoothstep(.08, .2, r));
    mark = gauss(r / .05) * .5;
    return r * .17 * pow(c, .7) - .006 * gauss(side / .009) + .004 * (1. - f * f) * smoothstep(.1, .3, r) + wave * .5;
  }
  if (kind < 2.5) return pinnate(q, 9., .9, 1.2, .0065, .2) + .012 * sin(q.x * 26. + sd) * y / .16 + wave * .5;
  if (kind < 3.5) {
    // (ribs from end to end, bowed with the outline; between them it is troughed and a little puckered)
    float w = max(.235 * pow(max(sin(3.14159 * clamp((q.x - .1) / .9, 0., 1.)), 0.), .72), .03), k = q.y / w * 3.1, f = abs(k - floor(k + .5)) * 2.;
    vein = smoothstep(.22, .0, f) * .9; mark = vein * .3 + smoothstep(.2, .0, q.x) * .7;
    return .034 * w / .235 * sqrt(f) + .007 * vnoise(vec2(q.x * 26., k * 1.4 + sd)) * f + wave;
  }
  if (kind < 4.5) { float h = pinnate(q, 7., -.3, 0., .006, .12); float rib = gauss(q.y / (.017 * (1.25 - q.x))); mark = rib; vein *= .6; return h + .012 * rib + (vnoise(q * 11. + sd) - .5) * .022 + wave; }
  if (kind < 5.5) return pinnate(q, 10., .55, .1, .0115, .2) + wave * .9;
  return 0.;
}
void main() {
  kind = uMake.x; sd = uMake.y * 1.7 + kind * 3.1 + 1.3;
  vec2 q = vec2(vP.x * .5 + .5, vP.y * .5 * uMake.z);
  float d = outline(q), e = .0024, hx, hy;
  if (kind > 5.5) {   // (round in section)
    hx = outline(q + vec2(e, 0)) - outline(q - vec2(e, 0)); hy = outline(q + vec2(0, e)) - outline(q - vec2(0, e));
    vec2 g = vec2(hx, hy) / (2. * e) * smoothstep(-.007, 0., d) * -.8;
    oA = vec4(clamp(g * .5 + .5, 0., 1.), smoothstep(.0015, -.0015, d), clamp(.5 - d * 8., 0., 1.));
    oB = vec4(0., 0., .5, 1.); return;
  }
  hx = surface(q + vec2(e, 0)) - surface(q - vec2(e, 0)); hy = surface(q + vec2(0, e)) - surface(q - vec2(0, e));
  surface(q);
  float tone = .5 + (fbm(q * 7. + sd * 5.) - .47) * .75 + (vnoise(q * 90.) - .5) * .12;
  oA = vec4(clamp(vec2(hx, hy) / (2. * e) * .5 + .5, 0., 1.), smoothstep(.0015, -.0015, d), clamp(.5 - d * 8., 0., 1.));
  oB = vec4(clamp(vein, 0., 1.), clamp(mark, 0., 1.), clamp(tone, 0., 1.), clamp(-d * 7., 0., 1.));
}`;
