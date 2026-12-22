import { HEAD, LIGHT } from './shaders';

export const WOOD_VS = HEAD + `
in vec3 aV, aNormal, aGrain;
out vec3 vW, vN, vGrain;
void main() {
  vW = aV; vN = aNormal; vGrain = aGrain;
  gl_Position = uVP * vec4(aV, 1.);
}`;

export const WOOD_FS = HEAD + LIGHT + `
in vec3 vW, vN, vGrain;
out vec4 o;
// Average subpixel fibres into the bark at walking distance.
float grain(vec2 uv) {
  float px = max(fwidth(uv.x), fwidth(uv.y));
  return mix(vnoise(uv), .5, smoothstep(.42, 1.6, px));
}
void main() {
  if (uShadowPass > .5) { o = vec4(1); return; }
  vec2 uv = vGrain.xy;
  vec3 n = normalize(vN), alb;
  // (moss on the bark's upper side: where it has spread, and its tufts)
  vec2 mp = vec2(uv.y, uv.x*.27) + vW.x*.5;
  float up = smoothstep(-.05,.8,n.z), tuft = .6*grain(mp*430.) + .4*grain(mp*1100.), mound = vnoise(mp*95.);
  float moss = smoothstep(.49,.57, vnoise(mp*15.+4.)*.6 + vnoise(mp*55.)*.24 + .14*tuft + .12*up - .07)*up*float(vGrain.z<.5);
  if (vGrain.z > .5 && vGrain.z < 1.5) {
    vec2 p = uv - vec2(.16,-.11);
    float radius = length(p * vec2(.98,1.08));
    float knots = grain(uv * 3.7), phase = radius * 10. + knots*.7 + .2*grain(uv*11.);
    float rings = smoothstep(.45,.94,fract(phase)) * (1.-smoothstep(.18,.7,fwidth(phase)));
    float fibre = grain(uv * vec2(118.,31.) + knots*4.);
    float pores = smoothstep(.62,.8,grain(uv*155.+vec2(knots*2.,0.)));
    float torn = grain(vec2(uv.x*69.+3.4*grain(uv*9.),uv.y*19.));
    rings *= .35 + .65*grain(uv*vec2(14.,9.));

    float cracks = 0.;
    for (int i = 0; i < 5; i++) {
      float angle = float(i)*2.39+.65, s = sin(angle), c = cos(angle);
      float along = dot(p, vec2(c,s)), off = abs(dot(p,vec2(-s,c))+.014*sin(along*14.+angle));
      float width = .001 + .012*smoothstep(.25,1.,along);
      cracks = max(cracks, smoothstep(.27+.14*sin(angle),.74,along)*(1.-smoothstep(width,width+max(.004,fwidth(off)),off)));
    }
    alb = mix(vec3(.175,.112,.068), vec3(.46,.335,.205), .12 + .44*fibre + .34*torn) * (1.-.24*rings) * (1.-.76*cracks) * (1.-.35*pores);
    alb *= 1.-.32*smoothstep(.89,1.,length(uv));
  } else {
    float a = uv.x*6.2831853;
    vec2 around = vec2(cos(a),sin(a));
    float bends = grain(around*2.6 + vec2(uv.y*6.,.7)) + .23*sin(uv.y*27.+a*3.);
    float u = uv.x + .036*bends;
    // Elongated, interlocking bark plates. The narrow gaps catch a shadow and a lip of light.
    vec2 bark = vec2(u*42., uv.y*25.);
    bark += vec2(.42*grain(vec2(u*85.,uv.y*74.)),.36*grain(vec2(u*64.,uv.y*95.)));
    vec2 cell = floor(bark), subcell = fract(bark);
    float first = 5., second = 5., tone = .5;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 offset = vec2(i,j), id = cell + offset;
      id.x = mod(id.x,42.);
      vec2 site = offset + .16 + .68*vec2(hash12(id+11.),hash12(id+37.));
      vec2 delta = site - subcell;
      float d = dot(delta,delta);
      if (d<first) {second=first;first=d;tone=hash12(id+6.);}
      else second=min(second,d);
    }
    float edge = sqrt(second)-sqrt(first);
    float filterWidth = min(.55,max(fwidth(bark.x),fwidth(bark.y)));
    float fissure = (1.-smoothstep(.035,.107+filterWidth,edge))*(1.-filterWidth);
    float fibre = grain(vec2(u*390.,uv.y*155.)+bends*3.);
    float flake = grain(vec2(u*115.,uv.y*190.)), dust = grain(vW.xy*940. + vW.z*695.);
    float pale = grain(around*5. + vec2(uv.y*10.,uv.y*2.));
    alb = mix(vec3(.082,.057,.039), vec3(.235,.207,.17), .15+.4*tone+.38*flake);
    alb *= (.67+.45*fibre+.24*dust)*(1.-.65*fissure);
    float lichen = smoothstep(.59,.76,pale*.55+flake*.23+dust*.22);
    alb = mix(alb,vec3(.265,.28,.20)*(.65+.52*dust),lichen*.77);
    // Pale cambium shows through the missing bark just under the lifted ribbon.
    float exposed = float(vGrain.z < .5) * (1.-smoothstep(.14,.23,abs(a - 2.38 + .05*sin(uv.y*80.)))) *
                    (1.-smoothstep(.085,.16,uv.y + .012*sin(a*32.)));
    if (vGrain.z > 1.5 && vGrain.z < 2.5) exposed = 1.;
    alb = mix(alb,mix(vec3(.155,.086,.044),vec3(.42,.295,.166),.25+.72*fibre),exposed);
    vec3 dx = dFdx(vW), dy = dFdy(vW);
    vec3 t = cross(dy,n), b = cross(n,dx);
    float det = dot(dx,t), relief = mix(-.00048*fissure+.00027*flake+.00015*fibre, .0011*tuft+.0022*mound, moss);
    vec3 grad = (dFdx(relief)*t + dFdy(relief)*b)*sign(det);
    // (held to a slope of about one: a crack a pixel wide would tip the normal right over, and dot the bark with black)
    vec3 slope = grad/max(abs(det),1e-10)*(1.-.8*exposed)*smoothstep(.04,.35,abs(dot(n,normalize(uEye-vW))));
    n = normalize(n - slope/(1.+1.2*length(slope)));
  }
  // Long down: the torn face has gone grey, and moss has the top of it.
  if (vGrain.z > .5 && vGrain.z < 2.5) alb = mix(alb, vec3(dot(alb,vec3(.3,.5,.2)))*vec3(.98,.93,.84), .62)*.72;
  alb = mix(alb, mix(vec3(.018,.034,.008),vec3(.12,.17,.032),clamp(.1+.75*tuft*(.35+1.1*mound),0.,1.)), moss*.94);
  o = vec4(tonemap(shade(alb,n,vW,.07*(1.-moss),.2*moss)),1.);
}`;
