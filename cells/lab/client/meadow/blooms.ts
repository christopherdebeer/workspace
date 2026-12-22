/**
 * The flowers' petals and centres, sculpted once and read ever after: each kind's petal (two of it, and their mirror
 * images) and each kind's centre are drawn, in far more detail than could be worked out for every pixel of every frame,
 * into maps the flowers are then painted from. On the GPU, as the page opens.
 *
 * - A petal's map lies along it (0 at its base, 1 at its tip) and across it (-1 … 1, its half-widths): its surface (the
 *   folds and veins, as slopes), its outline (a distance), and how it is coloured (tone, how much of the deeper hue, how
 *   much paler, how thin).
 * - A centre's map is seen from above, out to 1.35 of its radius: its florets, each a bud or an open star with its
 *   tube of anthers and their pollen, on the sunflower's spiral; or a poppy's pod with its ring of stamens.
 */

/** the maps' sizes, and how many petals of each kind */
export const PETAL_MAP: [number, number] = [512, 256], DISC_MAP = 512, KINDS_N = 7, SORTS = 2;

/** reading them (needs hash11). uPetalA: slope along and across, height, outline; uPetalB: tone, deep, pale, thin.
 *  uDiscA: slope x and y, height, cover; uDiscB: colour (its square root), openness to the sky */
export const BLOOMS_GLSL = `
uniform mediump sampler2DArray uPetalA, uPetalB, uDiscA, uDiscB;
// (where in a petal's map: t along it, x across it in half-widths; one of its sorts, or its mirror image)
vec3 petalAt(float t, float x, float sp, float id, out float flip) {
  flip = hash11(id * 13.7) < .5 ? -1. : 1.;
  return vec3((t + .03) / 1.12, x * flip / 2.3 + .5, sp * ${SORTS}. + floor(hash11(id * 11.3) * ${SORTS}.));
}
// (its outline: how far outside, in petal lengths, about)
float petalEdge(float a) { return (.5 - a) * .2; }
`;

export const BAKE_VS = `#version 300 es
in vec2 aV; out vec2 vP;
void main() { vP = aV; gl_Position = vec4(aV, 0., 1.); }`;

export const BAKE_FS = `#version 300 es
precision highp float;
uniform vec3 uMake;     // 0 a petal, 1 a centre; the kind; which of its sorts
in vec2 vP;
layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB;
float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= .5; } return s; }
float gauss(float x) { return exp(-x * x); }

// ── a petal ──
float sp, sd;
// (its outline's half-width at t, in half-widths; and its veins' spread, which goes on to the tip)
float widthAt(float t) {
  float c = clamp(t, 0., 1.);
  if (sp < .5) return pow(c, .85) * sqrt(max(1. - pow(c, 9.), 0.));
  if (sp < 1.5 || (sp > 2.5 && sp < 4.5)) return 1.;
  if (sp < 2.5 || sp > 5.5) return smoothstep(-.02, .3, t) * sqrt(max(1. - pow(c, 10.), 0.));
  return pow(max(sin(3.14159 * c), 0.), .65) * (1. - .25 * c);
}
float spreadAt(float t) {
  float c = clamp(t, 0., 1.);
  if (sp < .5) return .12 + .88 * pow(c, .85);
  if (sp < 1.5 || (sp > 2.5 && sp < 4.5)) return .22 + .85 * smoothstep(-.05, .75, c);
  if (sp < 2.5 || sp > 5.5) return .3 + .7 * smoothstep(-.02, .45, c);
  return .15 + .9 * pow(max(sin(3.14159 * min(c, .62)), 0.), .8);
}
// (outside the petal: more than 0, about in petal lengths)
float outlineAt(float t, float x) {
  float W = sp < .5 ? .33 : sp < 1.5 ? .36 : sp < 2.5 ? .135 : sp < 3.5 ? .38 : sp < 4.5 ? .36 : sp < 5.5 ? .34 : .12;
  float wob = (vnoise(vec2(t * 5. + sd * 7., sign(x) * 3. + sd)) - .5) * .09 + (vnoise(vec2(t * 17. + sd * 3., sign(x) * 5. + sd)) - .5) * .035;
  if (sp > .5 && sp < 1.5 || sp > 2.5 && sp < 4.5) {
    // round: a broad fan, its rim waved, a dip at the tip in some
    vec2 c = vec2(t - .56, x * W); float a = atan(c.y, c.x);
    float rim = (vnoise(vec2(a * 2.2 + 9., sd * 3.)) * .045 + vnoise(vec2(a * 7. + 30., sd)) * (sp < 1.5 ? .03 : .008)) + .05 * hash11(sd * 3.1) * gauss(a * 4.);
    float d = length(c) - W + rim * (sp < 1.5 ? 1. : .8);
    if (sp < 1.5 && t < .56) d = abs(x) * W - W * pow(max(sin(1.5708 * clamp(t / .56, 0., 1.)), 0.), .6) * (.97 + wob);   // (a scarlet's narrowing to its base, under the stamens)
    return d;
  }
  float side = (abs(x) - widthAt(t) * (.955 + wob)) * W;
  float tip;
  if (sp < 5.5 && sp > 4.5) tip = t - 1.;
  else {
    // (the tip: rounded shoulders, and two or three notches of no one depth, each running on as a fold down the petal)
    float n1 = -.42 + .2 * hash11(sd * 5.3), n2 = .2 + .3 * hash11(sd * 6.7);
    float notch = (.035 + .05 * hash11(sd * 7.9)) * gauss((x - n1) / .13) + (.03 + .06 * hash11(sd * 8.3)) * gauss((x - n2) / .15);
    if (sp < .5) notch += .025 * gauss((x - .78) / .1) + .03 * gauss((x + .82) / .1);
    if (sp > 5.5) notch *= .45;
    tip = t - (1. - notch - .07 * x * x - .012 * vnoise(vec2(x * 9., sd * 4.)));
  }
  return max(side, tip);
}
// its surface: how high (head radii), and how deep in a fold or on a vein (0 … 1)
float surface(float t, float x, out float fold, out float vein) {
  float y = x / spreadAt(t), a = abs(y), h = 0.;
  // (the veins and folds wander together, and are not all alike)
  float bend = (fbm(vec2(t * 2.2, y * 1.3) + sd * 5.) - .5) * .32;
  float u = y + bend * smoothstep(0., .5, t);
  fold = 0.; vein = 0.;
  float n = sp < .5 ? 3.2 : sp < 1.5 ? 4. : sp < 2.5 ? 2.1 : sp < 4.5 ? 2.2 : sp < 5.5 ? 2.4 : 1.3;
  float v = u * n + .5 * hash11(sd * 2.1), vi = floor(v), vf = fract(v) - .5;
  float strong = .35 + .65 * hash11(vi * 3.7 + sd * 11.), fade = smoothstep(.02, .25, t) * (1. - .55 * smoothstep(.75, 1., t));
  // broad folds: rounded between, creased where they meet
  float crease = 1. - smoothstep(0., .5, .5 - abs(vf));
  float soft = .5 + .5 * cos(vf * 6.28318);
  float A = sp < .5 ? .019 : sp < 1.5 ? .012 : sp < 2.5 ? .017 : sp < 4.5 ? .008 : sp < 5.5 ? .02 : .016;
  h += A * strong * fade * soft;
  fold = pow(crease, 3.) * strong * fade;
  // the veins: finer, two or three to a fold, forking toward the tip
  float k = n * 3.2, fork = smoothstep(.35, .8, t);
  float v2 = u * k + (vnoise(vec2(u * k * .6, t * 3.) + sd) - .5) * .7, d2 = abs(fract(v2) - .5) * 2.;
  float v3 = u * k * 2. + (vnoise(vec2(u * k, t * 5.) + sd * 2.) - .5) * .8, d3 = abs(fract(v3) - .5) * 2.;
  float w2 = .4 + .6 * hash11(floor(v2) + sd * 3.);
  float l2 = smoothstep(.72, 1., d2) * w2, l3 = smoothstep(.7, 1., d3) * fork * .7;
  vein = max(l2, l3) * smoothstep(0., .12, t);
  h -= (l2 * .0035 + l3 * .002) * (sp < 4.5 && sp > 2.5 ? .8 : 1.);
  // (finer and shallower toward the base, where they draw together)
  h *= mix(.25, 1., clamp(spreadAt(t) * 1.1, 0., 1.));
  // the skin's own grain: long cells, running along
  h += smoothstep(.1, .8, spreadAt(t)) * ((vnoise(vec2(t * 60., y * 90.) + sd * 9.) - .5) * .0011 + (vnoise(vec2(t * 22., y * 42.)) - .5) * .0016);
  // no petal is flat: slow swells
  h += (fbm(vec2(t * 2.6 + sd * 3., x * 1.1 + 4.)) - .5) * (sp < .5 ? .1 : sp < 1.5 ? .05 : sp < 2.5 ? .045 : .035);
  if (sp < .5) h += .018 * sin(t * 13. + sd * 9. + y * 2.) * smoothstep(.5, 1., a) * smoothstep(.3, .8, t);   // cosmos: ruffled edges
  if (sp > .5 && sp < 1.5) {
    // scarlet: crumpled like tissue out of the bud: sharp-ridged creases, running out and crossing
    vec2 q = vec2(t * 2.4 + sd * 4., u * 2.8); q += (vec2(fbm(q * 1.3), fbm(q * 1.3 + 7.)) - .5) * .9;
    float r1 = 1. - abs(2. * vnoise(q * vec2(1., 1.7)) - 1.), r2 = 1. - abs(2. * vnoise(q * vec2(2.2, 4.) + 5.) - 1.), r3 = 1. - abs(2. * vnoise(q * vec2(5., 9.) + 9.) - 1.);
    h += (r1 * r1 * .042 + r2 * r2 * .02 + r3 * r3 * .006) * smoothstep(.05, .4, t);
    fold = max(fold * .4, (1. - r2) * .35 * smoothstep(.1, .4, t));
  }
  if (sp > 4.5 && sp < 5.5) h -= .03 * gauss(y / .1) * (1. - t * .6);    // purple: a keel down the middle
  return h;
}
void petal() {
  float t = (vP.x * .5 + .5) * 1.12 - .03, x = vP.y * 1.15;
  float W = sp < .5 ? .33 : sp < 1.5 ? .36 : sp < 2.5 ? .135 : sp < 3.5 ? .38 : sp < 4.5 ? .36 : sp < 5.5 ? .34 : .12;
  float f, v, f1, v1, e = .002, ex = .0075;   // (slopes over about a texel either way, or a crease comes out in steps)
  float h = surface(t, x, f, v);
  float ht = surface(t + e, x, f1, v1) - surface(t - e, x, f1, v1), hx = surface(t, x + ex, f1, v1) - surface(t, x - ex, f1, v1);
  vec2 s = -vec2(ht / e, hx / (ex * W)) * .5;
  s /= sqrt(1. + dot(s, s));
  float d = outlineAt(t, x);
  oA = vec4(s * .5 + .5, clamp(h * 6. + .5, 0., 1.), clamp(.5 - d / .2, 0., 1.));
  float y = x / spreadAt(t);
  float mott = fbm(vec2(t * 5., y * 3.) + sd * 6.), fine = vnoise(vec2(t * 40., y * 60.) + sd);
  float tone = .9 + .22 * (mott - .5) + .07 * (fine - .5) - .2 * f - .1 * v;
  // (deeper: at the base, running up the veins and folds in tongues; and along the veins a little everywhere)
  float reach = sp < .5 ? .2 : sp < 1.5 ? .2 : sp < 2.5 ? .4 : sp < 4.5 ? .16 : .22;
  float tongue = reach * (.6 + .8 * v + .5 * (vnoise(vec2(y * 7., sd * 3.)) - .3));
  float deep = max(1. - smoothstep(tongue * .35, tongue * 1.25 + .03, t), v * .3 + f * .28);
  float pale = smoothstep(.55, 1.05, t) * (.35 + .65 * mott) * .8 + .5 * smoothstep(-.035, -.004, d);
  float thin = .5 + .4 * smoothstep(.1, .7, t) - .35 * max(v, f * .8);
  oB = vec4(tone * .5, clamp(deep, 0., 1.), clamp(pale, 0., 1.), clamp(thin, 0., 1.));
}

// ── a centre, from above ──
// (what is on top here so far: its height, slope, colour, whether anything is)
float topZ; vec3 topN, topC; float topOn;
void put(float z, vec3 n, vec3 c) { if (z > topZ) { topZ = z; topN = n; topC = c; topOn = 1.; } }
// a rod from a to b, leaning up from za to zb, r thick, its end round
void rod(vec2 q, vec2 a, vec2 b, float za, float zb, float r, vec3 c0, vec3 c1, float tip) {
  vec2 ba = b - a; float l = length(ba), s = clamp(dot(q - a, ba) / (l * l), 0., 1.); vec2 o = q - a - ba * s; float d = length(o), rr = r * mix(1., 1. + tip, smoothstep(.72, .86, s));
  if (d < rr) { float k = sqrt(1. - d * d / (rr * rr)); vec3 n = normalize(vec3(o / rr - ba / l * .25, k)); put(mix(za, zb, s) + rr * k, n, mix(c0, c1, smoothstep(.62, .8, s))); }
}
// a ball, squashed
void ball(vec2 q, vec2 c, float r, float z, float hgt, vec3 col) { vec2 o = q - c; float d = length(o) / r; if (d < 1.) { float k = sqrt(1. - d * d); put(z + hgt * k, normalize(vec3(o / r, k * 1.1)), col); } }
void centre() {
  vec2 q = vP * 1.35; float r = length(q), a = atan(q.y, q.x);
  topZ = -1.; topN = vec3(0, 0, 1); topC = vec3(0); topOn = 0.;
  float grit = vnoise(q * 70.), dust = vnoise(q * 130. + 5.);
  if (sp > .5 && sp < 1.5) {
    // scarlet: a poppy's pod, its cap rayed, in a ring of dark stamens, their anthers dusted
    for (int i = 0; i < 110; i++) {
      float f = float(i), h1 = hash11(f * 1.37 + 3.), h2 = hash11(f * 2.91 + 5.), h3 = hash11(f * 4.7 + 1.);
      float th = f * 2.39996 + (h1 - .5) * .5, R = .62 + .66 * sqrt(h2);
      vec2 o = vec2(cos(th), sin(th)), side = vec2(-o.y, o.x), e = o * R + side * (h3 - .5) * .16;
      if (length(q - o * .8) > .75) continue;
      float z = .1 + .5 * h3 * (1.5 - R);
      rod(q, o * .3, e, 0., z, .011, vec3(.05, .02, .045), vec3(.07, .03, .06), 0.);
      vec2 an = normalize(o + side * (h1 - .5) * 2.4) * .042;
      vec3 pol = mix(vec3(.06, .045, .06), vec3(.62, .5, .24), smoothstep(.45, .75, grit * .6 + dust * .4 + h2 * .25));
      rod(q, e - an, e + an, z + .02, z + .03, .034, pol, pol, 0.);
    }
    if (r < .46) {
      float ray = cos(a * 10.), k = sqrt(max(1. - r * r / .2116, 0.)), edge = smoothstep(.4, .46, r + .02 * ray);
      vec3 pod = mix(vec3(.17, .24, .09), vec3(.05, .035, .05), smoothstep(.35, .85, ray) * smoothstep(.03, .1, r)) * (.8 + .4 * grit);
      put(.55 + .22 * k - edge * .1, normalize(vec3(q * 1.1 + vec2(-q.y, q.x) / max(r, .05) * sin(a * 10.) * .35 * smoothstep(.05, .2, r), k + .35)), pod);
    }
    if (r < .8) put(-.5, vec3(0, 0, 1), vec3(.025, .012, .02));
  } else if (sp > 4.5 && sp < 5.5) {
    // purple: five stamens laid out round a pale style, forked in three
    for (int i = 0; i < 5; i++) { float th = float(i) * 1.25664 + .3; vec2 o = vec2(cos(th), sin(th)); rod(q, o * .15, o * (.95 + .2 * hash11(float(i))), .1, .22, .1, vec3(.75, .72, .6), vec3(.85, .7, .3) * (.7 + .5 * grit), .35); }
    for (int i = 0; i < 3; i++) { float th = float(i) * 2.0944 + 1.; vec2 o = vec2(cos(th), sin(th)); rod(q, vec2(0), o * .42, .6, .62, .1, vec3(.85, .85, .7), vec3(.95, .93, .82), .1); }
    if (r < 1.02) put(-.5, normalize(vec3(-q * .5, 1.)), mix(vec3(.25, .4, .12), vec3(.75, .7, .85), smoothstep(.2, .9, r)));
  } else if (sp > 2.5 && sp < 4.5) {
    // the little ones: a raised ring of five swellings round a small dark throat
    bool blue = sp < 3.5; float five = .5 + .5 * cos(a * 5.);
    float ring = gauss((r - .5) / (.2 + .05 * five));
    float hh = ring * (.5 + .22 * five);
    vec3 eye = blue ? mix(vec3(.88, .62, .06), vec3(.95, .8, .2), five) : mix(vec3(.55, .6, .2), vec3(.75, .74, .35), five);
    eye *= .8 + .35 * grit;
    vec3 c = mix(blue ? vec3(.92, .92, .88) : vec3(.8, .83, .7), eye, smoothstep(.12, .45, ring));
    c = mix(vec3(.1, .1, .02), c, smoothstep(.1, .24, r));
    if (r < 1.) put(hh, normalize(vec3(q / max(r, .02) * (r - .5) * ring * 5. + vec2(-q.y, q.x) * sin(a * 5.) * ring * .8, 1.)), c);
    if (!blue) for (int i = 0; i < 5; i++) { float th = float(i) * 1.25664 + .6; vec2 o = vec2(cos(th), sin(th)); rod(q, o * .3, o * 1.05, .3, .55, .035, vec3(.8, .85, .7), vec3(.8, .85, .7), 0.); ball(q, o * 1.08, .11, .55, .1, vec3(.8, .7, .35) * (.7 + .5 * grit)); }
  } else {
    // the daisies' kind: florets on the sunflower's spiral, opening from the rim inward
    bool gold = sp < 2.5 && sp > 1.5, cham = sp > 5.5, cos_ = sp < .5;
    float N = gold ? 130. : cham ? 170. : 80., R = 1. / sqrt(N);
    vec3 bud = gold ? vec3(.42, .15, .025) : cham ? vec3(.82, .52, .03) : vec3(.78, .46, .03);
    vec3 heart = gold ? vec3(.3, .2, .035) : cham ? vec3(.62, .52, .06) : vec3(.55, .42, .05);
    vec3 lobe = gold ? vec3(.8, .32, .03) : cham ? vec3(.92, .64, .05) : vec3(.95, .6, .05);
    vec3 tube = gold ? vec3(.13, .035, .012) : cham ? vec3(.75, .45, .03) : vec3(.09, .035, .02);
    vec3 pollen = gold ? vec3(.95, .55, .06) : cham ? vec3(.95, .7, .1) : vec3(.98, .68, .08);
    for (float i = 0.; i < N; i++) {
      float qq = sqrt((i + .5) / N), h1 = hash11(i * 1.7 + 2.), h2 = hash11(i * 3.1 + 7.), h3 = hash11(i * 5.3 + 4.);
      float th = i * 2.39996; vec2 o = vec2(cos(th), sin(th)), c = o * qq * .97 + (vec2(h1, h2) - .5) * R * .35;
      if (dot(q - c, q - c) > R * R * 12.) continue;
      float open = smoothstep(.42, .68, qq + (h3 - .5) * .22);
      if (cham) open *= .55;
      vec3 bc = mix(heart, bud, smoothstep(.05, .5, qq)) * (.78 + .44 * h1);
      // a bud: a little dome with five seams
      vec2 l = q - c; float la = atan(l.y, l.x) + h2 * 6.28, ld = length(l) / (R * (.92 - .25 * open));
      if (ld < 1.) { float k = sqrt(1. - ld * ld), seam = pow(abs(cos(la * 2.5)), .5); put(R * (1. + .8 * k) * (.8 + .3 * h1), normalize(vec3(l / R * 1.1, k * .8 + .15)), bc * mix(.45, 1.1, seam * .7 + .3 * k)); }
      if (open > .3) {
        // open: five lobes turned back, and out of them the anthers' tube, dark, leaning out, its end thick with pollen
        float lr = R * (.55 + .85 * pow(abs(cos(la * 2.5)), 1.6)) * open, dl = length(l) / max(lr, 1e-3);
        if (dl < 1.) put(R * (1.9 - .5 * dl * dl), normalize(vec3(l / R * .7, .9)), lobe * (.7 + .4 * h2) * mix(.7, 1.1, dl));
        vec2 e = c + (o * (.55 + .8 * h1) + vec2(-o.y, o.x) * (h3 - .5) * 1.1) * R * (cham ? .8 : 1.15) * open;
        vec3 pc = pollen * (.6 + .65 * smoothstep(.25, .75, grit));
        rod(q, c, e, R * 1.9, R * (2.6 + 1.6 * h2), R * (cham ? .3 : .33), tube, pc, .55);
        // (its two styles, curled out over the pollen, in some)
        if (h3 > .55 && !cham) { vec2 s1 = vec2(-o.y, o.x) * R * .6; rod(q, e, e + o * R * .35 + s1, R * 4.2, R * 4.4, R * .11, pollen, lobe, 0.); rod(q, e, e + o * R * .35 - s1, R * 4.2, R * 4.4, R * .11, pollen, lobe, 0.); }
      }
    }
    if (r < .99) put(-R, vec3(0, 0, 1), bud * .18);
    // (loose pollen, spilt)
    if (topOn > .5 && !cham) topC = mix(topC, pollen, step(.8, dust) * smoothstep(.45, .8, r) * .55);
    topZ = topZ / (R * 4.4);
  }
  float sky = smoothstep(-.35, .75, topZ);
  oA = vec4(topN.xy * .5 + .5, clamp(topZ * .5 + .5, 0., 1.), topOn);
  oB = vec4(sqrt(clamp(topC, 0., 1.)), .22 + .78 * sky);
}
void main() {
  sp = uMake.y; sd = uMake.z * 1.7 + sp * 3.1 + 1.3;
  if (uMake.x < .5) petal(); else centre();
}`;

/** an empty stack of `n` maps, w × h, read with mipmaps */
export function mapArray(gl: WebGL2RenderingContext, w: number, h: number, n: number) {
  const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h, n);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
  // (seen aslant, as petals mostly are, they would blur without it)
  const an = gl.getExtension('EXT_texture_filter_anisotropic');
  if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  return t;
}

/** makes the maps: [petals' A and B, centres' A and B] */
export function bakeBlooms(gl: WebGL2RenderingContext, prog: WebGLProgram, quad: () => void): WebGLTexture[] {
  const mk = (w: number, h: number, n: number) => mapArray(gl, w, h, n);
  const [pw, ph] = PETAL_MAP, fb = gl.createFramebuffer()!;
  const pA = mk(pw, ph, KINDS_N * SORTS), pB = mk(pw, ph, KINDS_N * SORTS), dA = mk(DISC_MAP, DISC_MAP, KINDS_N), dB = mk(DISC_MAP, DISC_MAP, KINDS_N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.useProgram(prog); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  const at = gl.getUniformLocation(prog, 'uMake');
  const draw = (a: WebGLTexture, b: WebGLTexture, layer: number, w: number, h: number, make: [number, number, number]) => {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, a, 0, layer); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, b, 0, layer);
    gl.viewport(0, 0, w, h); gl.uniform3f(at, ...make); quad();
  };
  for (let k = 0; k < KINDS_N; k++) {
    for (let s = 0; s < SORTS; s++) draw(pA, pB, k * SORTS + s, pw, ph, [0, k, s]);
    draw(dA, dB, k, DISC_MAP, DISC_MAP, [1, k, 0]);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  for (const t of [pA, pB, dA, dB]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  return [pA, pB, dA, dB];
}

/** makes a stack of pairs of maps, one for each of `makes` (what the program is told of each) */
export function bakePairs(gl: WebGL2RenderingContext, prog: WebGLProgram, quad: () => void, [w, h]: [number, number], makes: [number, number, number][]): [WebGLTexture, WebGLTexture] {
  const a = mapArray(gl, w, h, makes.length), b = mapArray(gl, w, h, makes.length), fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.useProgram(prog); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, w, h);
  makes.forEach((m, k) => {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, a, 0, k); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, b, 0, k);
    gl.uniform3f(gl.getUniformLocation(prog, 'uMake'), ...m); quad();
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  for (const t of [a, b]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  return [a, b];
}
