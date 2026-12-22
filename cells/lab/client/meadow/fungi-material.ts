import { HEAD, LIGHT } from './shaders';

/** What fungi are made of (fungi.ts): drawn with the wood's vertex shader. vGrain: out from the middle, round, and which
 *  flesh it is (the whole part) of what individual (the fraction). */
export const FUNGI_FS = HEAD + LIGHT + `
in vec3 vW, vN, vGrain;
out vec4 o;
float fine(vec2 p) { return mix(vnoise(p), .5, smoothstep(.4, 1.4, max(fwidth(p.x), fwidth(p.y)))); }
// one zone of a turkey tail
vec3 zone(float id, float tone) {
  float h = hash12(vec2(id, floor(tone * 40.)) + 3.);
  vec3 warm = h < .3 ? vec3(.155,.066,.03) : h < .55 ? vec3(.33,.19,.085) : h < .8 ? vec3(.062,.043,.034) : vec3(.4,.29,.17);
  vec3 cool = h < .35 ? vec3(.125,.14,.165) : h < .6 ? vec3(.21,.165,.125) : h < .8 ? vec3(.05,.047,.052) : vec3(.3,.27,.23);
  return mix(warm, cool, step(.62, tone));
}
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  float kind = floor(vGrain.z), tone = clamp((fract(vGrain.z) - .05) / .9, 0., 1.), q = vGrain.x, a = vGrain.y * 6.2831853;
  vec3 n = normalize(vN), alb; float gloss = .05, trans = .25;
  if (kind < .5) {
    float wob = .035 * (vnoise(vec2(vGrain.y * 9., tone * 50.)) - .5) + .014 * (fine(vec2(vGrain.y * 40., q * 6. + tone * 20.)) - .5);
    float z = (q + wob) * (6.5 + 3. * tone), w = fwidth(z), f = fract(z), e = max(w, .16);
    alb = mix(zone(floor(z), tone), zone(floor(z) + 1., tone), smoothstep(1. - e, 1., f));
    alb = mix(alb, vec3(.19,.135,.085), smoothstep(.45, 1.3, w));
    // (velvet: fibres running out, some zones silkier than others)
    alb *= .74 + .52 * fine(vec2(vGrain.y * 150., q * 9.));
    alb = mix(alb, vec3(.36,.22,.1), smoothstep(.76, .86, q + wob) * .8);
    alb = mix(alb, vec3(.68,.61,.48), smoothstep(.9 + .05 * tone, .985, q + wob * 1.3) * (.55 + .45 * hash12(vec2(tone * 90., 2.))));
    alb = mix(alb, vec3(.085,.115,.04), (1. - smoothstep(.1, .42, q)) * .6 * smoothstep(.25, .6, tone));
    gloss = .1; trans = .12;
  } else if (kind < 1.5) { alb = vec3(.56,.49,.37) * (.85 + .3 * fine(vW.xy * 2600.)); trans = .2; }
  else if (kind < 2.5) {
    alb = mix(vec3(.3,.085,.02), vec3(.5,.31,.06), smoothstep(.05, .7 + .35 * tone, q + .12 * (fine(vec2(cos(a), sin(a)) * q * 5. + tone * 30.) - .5)));
    alb = mix(alb, vec3(.47,.43,.16), smoothstep(.66, .95, q) * .8);
    // (scraps of the veil at the edge, and rain-darkened in places)
    alb *= 1. - .4 * smoothstep(.9, 1., q) * vnoise(vec2(vGrain.y * 19., tone * 70.));
    alb *= .8 + .4 * vnoise(vec2(cos(a), sin(a)) * q * 2.2 + tone * 60.);
    alb *= .86 + .28 * fine(vec2(vGrain.y * 46., q * 5.));
    gloss = .22; trans = .45;
  } else if (kind < 3.5) { float g = mix(.5 + .5 * cos(a * 44.), .5, smoothstep(.8, 3., fwidth(a) * 44.)); alb = mix(vec3(.2,.2,.055), vec3(.5,.48,.16), g); trans = .5; }
  else if (kind < 4.5) { alb = mix(vec3(.24,.1,.035), vec3(.6,.5,.15), smoothstep(.0, .6, q)) * (.85 + .3 * fine(vec2(vGrain.y * 24., q * 14.))); trans = .35; }
  else if (kind < 5.5) {
    float g = mix(.5 + .5 * cos(a * 26.), .5, smoothstep(.8, 3., fwidth(a) * 26.)) * smoothstep(.25, .75, q);
    alb = mix(vec3(.2,.14,.1), vec3(.47,.39,.31), smoothstep(.1, 1., q)) * (1. - .34 * g);
    gloss = .16; trans = .6;
  } else { alb = mix(vec3(.24,.17,.12), vec3(.56,.5,.42), smoothstep(0., .7, q)); trans = .5; }
  o = vec4(tonemap(shade(alb, n, vW, gloss, trans)), 1.);
}`;
