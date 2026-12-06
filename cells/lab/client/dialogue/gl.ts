/**
 * A small WebGL2 renderer for blocked-out geometry: instanced boxes (centre, size, yaw, colour,
 * how much each glows), lines for cameras and overlays, and a stencil for the windows so the
 * carriage can be seen reflected in them, faintly, as night glass does.
 *
 * The same boxes also draw as conditioning passes (`Pass`): depth (inverse, between two fixed
 * distances), normals (camera space), flat colours (the object IDs; their colours are the caller's),
 * and line art (white faces, black edges).
 */
import type { M4, V3 } from './m';
import type { Mesh } from './meshes';

export type Tag = 'int' | 'ceil' | 'glass' | 'ext' | 'fig' | 'mark';
/** a box (centre, size, yaw), or with `mesh` an instance of that mesh at the centre and yaw, `s` then its bounds (for
 * what the CPU tests: occlusion, rays) */
export interface Box { c: V3; s: V3; yaw: number; col: V3; e: number; tag: Tag; side?: number; mesh?: string; /** a full orientation (unit quaternion x, y, z, w), in place of `yaw`: a rig's bones */ q?: Q; /** a mesh instance's origin (c is then its bounds' centre) */ at?: V3; /** the observation (its slot) this surface prefers, where that one saw it */ own?: number }
export type Q = [number, number, number, number];
/** a box's orientation as a quaternion: its own, or its yaw about +y */
export const quatOf = (b: Box): Q => b.q ?? [0, Math.sin(b.yaw / 2), 0, Math.cos(b.yaw / 2)];
/** rotate v by the unit quaternion q (and by its inverse with inv) */
export function qrot(q: Q, v: V3, inv = false): V3 {
  const x = inv ? -q[0] : q[0], y = inv ? -q[1] : q[1], z = inv ? -q[2] : q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
const origin = (b: Box): V3 => (b.mesh && b.at ? b.at : b.c);
export interface Rect { x: number; y: number; w: number; h: number }
/** how the boxes are drawn: lit (the blockout), or as a conditioning pass */
/** (projected and coverage: the generated photographs put back onto the carriage, and what they reach: projections.ts) */
export type Pass = 'beauty' | 'depth' | 'normal' | 'ids' | 'lines' | 'pose' | 'projected' | 'coverage' | 'sources';
/** the depth pass's encoding: grey = (1/d - 1/far) / (1/near - 1/far), d metres along the camera's axis; the range
 * is chosen per picture (`depthRange` in main.ts) and this is its default */
export const DEPTH_RANGE: [number, number] = [0.6, 12];

const BOX_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec3 ic; layout(location=3) in vec3 isz; layout(location=4) in vec4 iq; layout(location=5) in vec4 icol;
layout(location=6) in float iown;
uniform mat4 vp; out vec3 vN; out vec3 vW; out vec4 vC; flat out float vOwn;
vec3 qr(vec4 q, vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
void main(){
  vec3 r=qr(iq, p*isz);
  vec3 m=n*sign(isz); vec3 w=ic+r; vN=qr(iq, m); vW=w; vC=icol; vOwn=iown;
  gl_Position=vp*vec4(w,1.);
}`;
const BOX_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec4 vC; uniform vec3 eye; uniform float fogD; uniform vec3 fogC; uniform float gain;
uniform int mode; uniform mat4 view; uniform vec2 dr; out vec4 o;
void main(){
  vec3 N=normalize(vN);
  if(mode==1){ float d=-(view*vec4(vW,1.)).z; float g=(1./max(d,1e-3)-1./dr.y)/(1./dr.x-1./dr.y); o=vec4(vec3(clamp(g,0.,1.)),1.); return; }
  if(mode==2){ vec3 n=normalize((view*vec4(N,0.)).xyz); o=vec4(n*.5+.5,1.); return; }
  if(mode==3){ o=vec4(vC.rgb,1.); return; }
  vec3 L=normalize(vec3(.35,1.,.25));
  float sh=.36+.40*max(dot(N,L),0.)+.18*(N.y*.5+.5)+.05*abs(N.x);
  vec3 col=mix(vC.rgb*sh, vC.rgb, vC.a);
  float f=1.-exp(-length(vW-eye)*fogD);
  col=mix(col, fogC, clamp(f,0.,1.));
  o=vec4(col*gain,1.);
}`;
// (observations projected back, up to SLOTS at once: each fragment looks itself up in each photograph's camera, and takes
// the photograph that saw it most squarely and from nearest (facing it, unobstructed); where none saw it, dim
// stripes say so. A mirrored fragment, in the window glass, looks up where it really is.)
/** photographs bound at once: each takes two texture units (the picture, its camera's depth), WebGL2 promises 16 */
export const SLOTS = 6;
const SL = [...Array(SLOTS).keys()];
const PROJ_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec4 vC; flat in float vOwn;
uniform vec3 ${SL.map((i) => `sc${i}`).join(', ')};
uniform mat4 ${SL.map((i) => `src${i}`).join(', ')}; uniform vec3 ${SL.map((i) => `se${i}`).join(', ')};
uniform sampler2D ${SL.map((i) => `img${i}, dep${i}`).join(', ')}; uniform int nObs, rides;
uniform float mz; uniform float gain; uniform vec3 eye; uniform float fogD; uniform vec3 fogC; uniform int cov; uniform int pick; out vec4 o;
vec3 viewP; vec3 viewDir;
float look(mat4 src, vec3 se, sampler2D dep, sampler2D img, vec3 P, vec3 N, out vec2 uv){
  vec4 c=src*vec4(P+N*0.006,1.);
  vec3 ndc=c.xyz/c.w; uv=ndc.xy*.5+.5; float d=ndc.z*.5+.5;
  if(!(c.w>0.&&uv.x>=0.&&uv.x<=1.&&uv.y>=0.&&uv.y<=1.)) return 0.;
  vec3 v=se-P; float dist=length(v), f=dot(N,v/dist);
  if(f<=0.||d>texture(dep,uv).r+0.0004) return 0.;
  // (a photograph's people are cut out of it (alpha 0): there it saw a man, not the set, and says nothing)
  if(texture(img,vec2(uv.x,1.-uv.y)).a<.5) return 0.;
  // (pick 1: the photograph whose line of sight is nearest the camera's own; pick 0: the squarest and nearest)
  if(pick==1) return 1e-3+pow(.5+.5*dot(v/dist,viewDir),8.)*f;
  return f/max(dist,.3);
}
void main(){
  vec3 N=normalize(vN), P=vW;
  // (the camera's line of sight to this point; for a reflection, from where the mirrored camera would be)
  vec3 E=eye; if(mz!=0.) E.z=2.*mz-E.z;
  if(mz!=0.){ P.z=2.*mz-P.z; N.z=-N.z; }
  viewDir=normalize(E-P);
  vec2 ${SL.map((i) => `u${i}`).join(',')}; float ${SL.map((i) => `w${i}=0.`).join(',')};
${SL.map((i) => `  ${i ? `if(nObs>${i}) ` : ''}w${i}=look(src${i},se${i},dep${i},img${i},P,N,u${i});`).join('\n')}
  // (a photograph that rides with the platform paints only the outside, and there wins: the station moves past the
  // train, and the photograph with it; the rest paint the carriage, and the outside only where it doesn't reach)
  bool ext=vOwn<-1.5; float wr=0.;
${SL.map((i) => `  if(((rides>>${i})&1)==1) wr+=w${i};`).join('\n')}
${SL.map((i) => `  if(((rides>>${i})&1)==1){ if(!ext) w${i}=0.; } else if(ext&&wr>0.) w${i}=0.;`).join('\n')}
  float best=${SL.slice(1).reduce((acc, i) => `max(${acc},w${i})`, 'w0')};
  // (a surface with a preferred photograph takes it wherever that one saw it, whoever saw it better)
  int own=int(vOwn+.5);
  if(vOwn>=0.){ float wo=${SL.slice(0, -1).map((i) => `own==${i}?w${i}:`).join('')}w${SLOTS - 1}; if(wo>0.) best=wo; }
  bool seen=best>0.;
  if(cov==1){ o=vec4(vec3(seen?1.:.12)*gain,1.); return; }
  if(cov==2){ o=vec4((!seen?vec3(.12):${SL.slice(0, -1).map((i) => `best==w${i}?sc${i}:`).join('')}sc${SLOTS - 1})*gain,1.); return; }
  vec3 col;
  if(!seen){
    vec3 L=normalize(vec3(.35,1.,.25)); float sh=.36+.40*max(dot(N,L),0.)+.18*(N.y*.5+.5);
    float st=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/16.));
    col=vC.rgb*sh*mix(.22,.34,st)+vec3(.0,.012,.03);
  }
${SL.map((i) => `  ${i ? 'else ' : ''}${i < SLOTS - 1 ? `if(best==w${i}) ` : ''}col=texture(img${i},vec2(u${i}.x,1.-u${i}.y)).rgb;`).join('\n').replace(/^  if\(best==w0\)/, '  else if(best==w0)')}
  float f=1.-exp(-length(vW-eye)*fogD);
  col=mix(col,fogC,clamp(f,0.,1.));
  o=vec4(col*gain,1.);
}`;
// (an actor card: a cutout drawn straight into clip space at one depth, its corners where the registration put them)
const CARD_VS = `#version 300 es
layout(location=0) in vec4 p; out vec2 vUv;
void main(){ vUv=p.zw; gl_Position=vec4(p.xy,0.,1.); }`;
const CARD_FS = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D tex; uniform float gain; uniform float depth; uniform int add; out vec4 o;
void main(){ vec4 c=texture(tex,vUv); if(c.a<.04) discard; gl_FragDepth=depth; o=add==1?vec4(c.rgb*c.a*gain,1.):vec4(c.rgb,c.a); }`;
// (a relief card: the same card as a grid. Each point is where the flat card is placed as the shot's own camera
// sees it at this moment, taken out along that camera's ray to the eyes' depth plus its depth relative to the eyes
// (rd-<card>.png), then drawn through the camera as it is now: identical to the flat card from the shot's camera,
// with its own depth for occlusion and its own parallax once the camera moves. The placement stays the flat card's,
// registered every frame; only the shape is added: research.md, 2c.)
const RELIEF_VS = `#version 300 es
layout(location=0) in vec2 uv; layout(location=1) in float dz;
uniform vec2 c0, c1, c2, c3; uniform vec3 eye, fw, rt, up; uniform vec2 tan2; uniform float hd, k; uniform mat4 vp;
uniform vec3 piv, pax, tpiv; uniform vec2 yr, tyr; uniform float yaw, pitch, tyaw;
out vec2 vUv;
vec3 rot(vec3 v, vec3 a, float t){ float c=cos(t), s=sin(t); return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c); }
void main(){
  vec2 xy=mix(mix(c0,c1,uv.x),mix(c3,c2,uv.x),uv.y);              // where the card is placed, seen from the shot's camera
  vec3 P=eye+(fw+xy.x*tan2.x*rt+xy.y*tan2.y*up)*(hd+dz*k);         // out along that camera's ray, to the eyes' depth and its shape
  float tw=smoothstep(tyr.x,tyr.y,P.y);                            // the trunk, twisting on the hips about the spine: none at the
  P=tpiv+rot(P-tpiv,vec3(0.,1.,0.),tyaw*tw);                        // hips, all of it at the shoulders and above (bag, strap, arm)
  float w=smoothstep(yr.x,yr.y,P.y);                               // the head (above the collar), turning on the neck
  vec3 d=rot(rot(P-piv,vec3(0.,1.,0.),yaw*w),pax,pitch*w); P=piv+d;
  vUv=uv; gl_Position=vp*vec4(P,1.);                               // seen from wherever the camera is now
}`;
// (with face controls (devtools/relief/controls.py, morph.py): up to three references of the same face, each with a
// map, the flow to it and its region's mask, and a weight. Inside each region the card and the reference are warped
// toward each other and dissolved: a blink, a mouth shape, eyes that turn, all from pixels the references hold)
const RELIEF_FS = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D tex, ci0, ci1, ci2, cm0, cm1, cm2, cut; uniform int add, useCut; uniform float gain, cw0, cw1, cw2; uniform vec2 csz; out vec4 o;
vec2 F0, F1, F2; float t0, t1, t2;
void ctl(sampler2D m, float w, out vec2 F, out float t){ F=vec2(0.); t=0.; if(w<=0.) return; vec4 c=texture(m,vUv); F=(c.rg*255.-128.)/4./csz; t=clamp(w*c.b,0.,1.); }
void main(){
  float a=texture(tex,vUv).a;
  if(a<.04) discard;
  if(useCut==1&&texture(cut,vUv).r>.5) discard;                     // (where the canonical head plays him: its footprint on the card)
  ctl(cm0,cw0,F0,t0); ctl(cm1,cw1,F1,t1); ctl(cm2,cw2,F2,t2);
  vec3 c=texture(tex,vUv-t0*F0-t1*F1-t2*F2).rgb;
  if(t0>0.) c=mix(c,texture(ci0,vUv+(1.-t0)*F0).rgb,t0);
  if(t1>0.) c=mix(c,texture(ci1,vUv+(1.-t1)*F1).rgb,t1);
  if(t2>0.) c=mix(c,texture(ci2,vUv+(1.-t2)*F2).rgb,t2);
  o=add==1?vec4(c*a*gain,1.):vec4(c,a);
}`;
// (the canonical actor: a mesh in head space, its model matrix from the performance; the card where it saw, clay where
// it didn't; passes: photographic, clay, confidence (green: seen, magenta: unobserved), and the wireframe over clay)
/** observation slots on the actor (register.py): uvs two to an attribute, weights four to one */
// (11, not 12: with the card, the lens, the blink, the smile and the mouth that's 16 textures in one pass, the most
// many phones allow (iPhones among them); a 12th slot made 17 and the shader failed to link there)
export const ACTOR_OBS = 11;
const UVLOC = [5, 6, 7, 8, 11, 12], WLOC = [9, 13, 14];
const ACTOR_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 uv; layout(location=3) in float conf; layout(location=4) in float reg; layout(location=10) in vec2 lid;
${UVLOC.map((l, i) => `layout(location=${l}) in vec4 uvp${i};`).join(' ')} ${WLOC.map((l, i) => `layout(location=${l}) in vec4 ow${i};`).join(' ')}
uniform mat4 vp, model, modelRest; uniform int twist; uniform vec3 eyeL, eyeR, mouthC, cornerL, cornerR; uniform float gaze, lidFollow, blink, smileGeo; uniform vec4 cardX, cardY;
out vec3 vN, vW, vE, vCen; out vec2 vUv, vLens, vBl, vSm; out float vC, vR, vLw, vSmW; ${UVLOC.map((_, i) => `out vec4 vUvp${i};`).join(' ')} ${WLOC.map((_, i) => `out vec4 vOw${i};`).join(' ')}
// (the eye's mechanism, eyes.py: the upper lid turns with the globe about its centre, + up)
vec3 rx(vec3 d, float a){ return vec3(d.x, d.y*cos(a)+d.z*sin(a), -d.y*sin(a)+d.z*cos(a)); }
void main(){
  vec3 c=p.x>0.?eyeL:eyeR; vec3 q=p, nn=n;
  if(lid.x>0.){ float a=gaze*lidFollow*lid.x; q=c+rx(p-c,a); nn=rx(n,a); }
  vLens=vec2(dot(cardX,vec4(q,1.)),dot(cardY,vec4(q,1.)));            // (the lid's own picture, where it is before a blink moves it)
  if(lid.x>0.&&blink>0.){ float b=-blink*.5*(gaze*lidFollow+.35)*lid.x; q=c+rx(q-c,b); nn=rx(nn,b); }   // (a blink: the lid partly down over the globe; the rest is the blink card's picture)
  vBl=vec2(dot(cardX,vec4(q,1.)),dot(cardY,vec4(q,1.)));
  // (a smile (devtools/actor/smile.py): the mouth's corners drawn up, out and a little back, fading over 2 cm; the smile
  // card's picture where each point now is, round the mouth and up the cheeks)
  vSmW=(1.-smoothstep(.035,.055,distance(q.xy,mouthC.xy)))*step(mouthC.z-.045,q.z)*step(.5,1.-step(3.5,reg));
  if(smileGeo>0.){ float fr=1.-smoothstep(.006,.022,distance(q,cornerR)), fl=1.-smoothstep(.006,.022,distance(q,cornerL));
    q+=smileGeo*(max(fr,fl)*vec3(0.,.0025,-.001)+vec3(.0012*(fl-fr),0.,0.))*step(mouthC.z-.03,q.z); }
  vSm=vec2(dot(cardX,vec4(q,1.)),dot(cardY,vec4(q,1.)));
  // (the neck, 7m: where the head turns on a body that stays (a card's collar), the turn fades in up the neck, nothing at
  // its base (15.5 cm below the eyes, the collar) to all of it just under the chin (12.5 cm below): the neck twists instead of the
  // whole head swinging rigidly and uncovering what's behind the collar)
  float tw=twist>0?smoothstep(-.155,-.125,q.y):1.;
  vec4 w=mix(modelRest*vec4(q,1.),model*vec4(q,1.),tw); vW=w.xyz; vN=mix(mat3(modelRest)*nn,mat3(model)*nn,tw); vE=q-c; vCen=c; vLw=lid.y;
  vUv=uv; ${UVLOC.map((_, i) => `vUvp${i}=uvp${i};`).join(' ')} ${WLOC.map((_, i) => `vOw${i}=ow${i};`).join(' ')} vC=conf; vR=reg; gl_Position=vp*w; }`;
// (each observation: its texture by its uv, weighted by its weight and its own cutout)
const OBS_ACC = Array.from({ length: ACTOR_OBS }, (_, k) => {
  const uvx = `vUvp${k >> 1}.${k & 1 ? 'zw' : 'xy'}`, wx = `vOw${k >> 2}.${'xyzw'[k & 3]}`;
  return `if(nobs>${k}){ vec4 a=texture(ot${k},${uvx}); float w=${wx}*a.a; acc+=a.rgb*w; wsum+=w; if(w>bw){ bw=w; bi=${k}; } }`;
}).join('\n    ');
const ACTOR_FS = `#version 300 es
precision highp float; in vec3 vN, vW, vE, vCen; in vec2 vUv, vLens, vBl, vSm; in float vC, vR, vLw, vSmW; ${UVLOC.map((_, i) => `in vec4 vUvp${i};`).join(' ')} ${WLOC.map((_, i) => `in vec4 vOw${i};`).join(' ')} uniform sampler2D tex, lens, blinkTex, smileTex, mouthTex, ${Array.from({ length: ACTOR_OBS }, (_, k) => `ot${k}`).join(', ')}; uniform int mode, nobs, hasLens, hasBlink, hasSmile, hasFill; uniform vec3 eye, fillSkin, fillEar, fillHair; uniform float flag, gaze, gazeYaw, gazeLens, blink, smile, mouthW; uniform vec4 smileRect, smileCell; uniform vec4 cardX, cardY; out vec4 o;
vec3 rx(vec3 d, float a){ return vec3(d.x, d.y*cos(a)+d.z*sin(a), -d.y*sin(a)+d.z*cos(a)); }
vec3 ry(vec3 d, float a){ return vec3(d.x*cos(a)+d.z*sin(a), d.y, -d.x*sin(a)+d.z*cos(a)); }
vec2 card(vec3 q){ return vec2(dot(cardX,vec4(q,1.)),dot(cardY,vec4(q,1.))); }
void main(){
  vec3 N=normalize(vN), V=normalize(eye-vW); if(dot(N,V)<0.) N=-N;
  vec3 L=normalize(vec3(.35,.8,.45)); float sh=.32+.55*max(dot(N,L),0.)+.13*max(dot(N,V),0.);
  vec3 clay=(vR>2.5?vec3(.62,.58,.54):vR>1.5?vec3(.74,.70,.67):vec3(.72,.70,.68))*sh;
  if(mode==1||mode==3){ o=vec4(mode==3?clay*.9:clay,1.); return; }
  float wo=nobs>0?${WLOC.map((_, i) => `dot(vOw${i},vec4(1.))`).join('+')}:0.;
  if(mode==2){ o=vec4(vC>.05?mix(vec3(.15,.35,.15),vec3(.3,.95,.35),vC)*sh:wo>.05?mix(vec3(.15,.2,.4),vec3(.3,.5,1.),clamp(wo,0.,1.))*sh:vec3(.85,.25,.8)*sh,1.); return; }   // (green the card, blue the observations, magenta neither)
  if(mode==4){ float d=length(eye-vW); float g=(1./d-1./1.6)/(1./.3-1./1.6); o=vec4(vec3(clamp(g,0.,1.)),1.); return; }   // (depth: light near, the plates' encoding, 0.3–1.6 m)
  if(mode==5){ o=vec4(N*.5+.5,1.); return; }                                                                            // (normals, world space)
  if(mode==6){ vec3 m=vR>3.5?vec3(.92,.92,.9):vR>2.5?vec3(.32,.22,.16):vR>1.5?vec3(.86,.55,.5):vec3(.85,.68,.56); o=vec4(m*sh,1.); return; }   // (flat materials: skin, ear, hair, eye; no photograph)
  vec4 tc=texture(tex,vUv); float k=smoothstep(.05,.45,vC)*smoothstep(.4,.8,tc.a);   // (the card's cutout edge is unseen too)
  // (the eyes, eyes.py: off the reading gaze, the lens card round them, sampled where each point now is; on the globe,
  // the lens card's eye turned from its gaze to this one, so the iris moves on the globe)
  float t=hasLens>0?clamp(max(gaze,abs(gazeYaw)*.6)/gazeLens,0.,1.):0.;
  if(t>0.&&vLw>0.){
    vec2 lu=vR>3.5?card(vCen+rx(ry(vE,-gazeYaw),gazeLens-gaze)):vLens;   // (the globe turned back by its yaw, then from this gaze to the lens card's)
    vec4 lc=texture(lens,lu); float m=(vR>3.5?smoothstep(0.,.12,t):t)*vLw*smoothstep(.4,.8,lc.a);
    tc.rgb=mix(tc.rgb,lc.rgb,m); k=max(k,m);
  }
  // (a blink: the card's blink control (the same framing, his eyes closed) round the eye, where each point now is)
  if(hasBlink>0&&blink>0.&&vLw>0.){ vec4 bc=texture(blinkTex,vBl); float m=blink*vLw*smoothstep(.4,.8,bc.a); tc.rgb=mix(tc.rgb,bc.rgb,m); k=max(k,m); }
  // (a smile: the smile card (the identity card edited in place round the mouth) where each point now is)
  // (or, as a patch, one frame of a take registered into the card (an atlas of the mouth's rectangle, smileCell: columns,
  // rows, the frame's cell; smileRect: the rectangle in card uv))
  if(hasSmile>0&&smile>0.&&vSmW>0.){
    vec2 su=vSm; float inR=1.;
    if(smileRect.z>0.){ vec2 l=(vSm-smileRect.xy)/smileRect.zw; inR=step(0.,l.x)*step(l.x,1.)*step(0.,l.y)*step(l.y,1.);
      float c=mod(smileCell.z,smileCell.x), r=floor(smileCell.z/smileCell.x); su=(vec2(c,r)+clamp(l,0.,1.))/smileCell.xy; }
    vec4 sc=texture(smileTex,su); float m=smile*vSmW*inR*smoothstep(.4,.8,sc.a); tc.rgb=mix(tc.rgb,sc.rgb,m); k=max(k,m); }
  // (speech: his mouth card for the syllable (the identity card edited in place: ex, sorry), over the smile)
  if(hasSmile>0&&mouthW>0.&&vSmW>0.){ vec4 mc=texture(mouthTex,vSm); float m=mouthW*vSmW*smoothstep(.4,.8,mc.a); tc.rgb=mix(tc.rgb,mc.rgb,m); k=max(k,m); }
  // (the observations where the card's confidence fails, each by its weight and its own cutout)
  vec3 acc=tc.rgb*k; float wsum=k; float bw=k; int bi=-1;   // (the strongest source: -1 the card)
  {
    ${OBS_ACC}
  }
  if(mode==7){   // (which photograph paints each point: the card green, each observation its own hue, nothing magenta)
    vec3 pal[12]=vec3[12](vec3(.95,.55,.1),vec3(.2,.6,1.),vec3(.95,.85,.2),vec3(.6,.3,.9),vec3(.1,.85,.85),vec3(.9,.3,.3),vec3(.5,.8,.3),vec3(.9,.5,.8),vec3(.6,.6,.6),vec3(.3,.3,.9),vec3(.8,.7,.5),vec3(.4,.9,.6));
    vec3 c=wsum<.05?vec3(.85,.25,.8):bi<0?vec3(.25,.8,.3):pal[bi]; o=vec4(c*sh,1.); return;
  }
  // (where no photograph paints: the part's own colour (head.json fill, from the card), lightly shaded; the flag shows magenta)
  vec3 part=vR>3.5?vec3(.9):vR>2.5?fillHair:vR>1.5?fillEar:fillSkin;
  vec3 un=flag>.5?clay*vec3(1.,.55,1.):hasFill>0?part*(.75+.45*(sh-.55)):clay;
  o=vec4(wsum>1e-3?mix(un,acc/wsum,clamp(wsum,0.,1.)):un,1.);
}`;
const LINE_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 c; uniform mat4 vp; out vec3 vc;
void main(){ vc=c; gl_Position=vp*vec4(p,1.); }`;
const LINE_FS = `#version 300 es
precision mediump float; in vec3 vc; out vec4 o; void main(){ o=vec4(vc,1.); }`;

/** the camera a relief is made from, its head's small motion, and the whole of one to draw (drawRelief) */
/** an actor's eyes this frame (eyes.py): the gaze off reading (radians, + up) and to the side (`yaw`, + his left), the lens card and its gaze, how far the
 * upper lid follows, the eyes' centres in head space and the card's affine camera (head metres → card uv) */
export type ActorEyes = { gaze: number; yaw?: number; blink?: number; blinkTex?: string; smile?: number; smileTex?: string; mouth?: { centre: V3; left: V3; right: V3 }; mouthTex?: string; mouthW?: number; patch?: { tex: string; rect: [number, number, number, number]; cols: number; rows: number; cell: number; w: number }; gazeLens: number; lidFollow: number; lensTex: string; left: V3; right: V3; cardAffine: [number[], number[]] };
export type ReliefRef = { eye: V3; fw: V3; rt: V3; up: V3; tan2: [number, number] };
export type ReliefHead = { pivot: V3; axis: V3; rise: [number, number]; yaw: number; pitch: number;
  /** the trunk's twist on the hips: about the vertical through `at`, faded in from the hips' height to the shoulders' */
  trunk?: { at: V3; rise: [number, number]; yaw: number } };
/** a face's controls this frame: up to three references (their image's and map's card ids) and weights 0–1, and the
 * card's size in pixels (the maps' flow is in its pixels) */
export type ReliefMorph = { size: [number, number]; controls: { img: string; map: string; w: number }[] };
export type Relief = { corners: [number, number][]; ref: ReliefRef; hd: number; k: number; head: ReliefHead; morph?: ReliefMorph;
  /** a mask on the card (a card id) cut out of it: where the canonical head is drawn instead */
  cut?: string };
const STILL_HEAD: ReliefHead = { pivot: [0, 0, 0], axis: [1, 0, 0], rise: [1e3, 1e3 + 1], yaw: 0, pitch: 0 };

function compile(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
    return sh;
  };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? 'link');
  return pr;
}

function cube(): Float32Array {
  // six faces, two triangles each, position + normal, counter-clockwise from outside
  const f: number[] = [];
  const face = (n: V3, u: V3, v: V3) => {
    const c = (a: number, b: number): number[] => [n[0] * .5 + u[0] * a + v[0] * b, n[1] * .5 + u[1] * a + v[1] * b, n[2] * .5 + u[2] * a + v[2] * b, ...n];
    f.push(...c(-.5, -.5), ...c(.5, -.5), ...c(.5, .5), ...c(-.5, -.5), ...c(.5, .5), ...c(-.5, .5));
  };
  face([1, 0, 0], [0, 0, -1], [0, 1, 0]); face([-1, 0, 0], [0, 0, 1], [0, 1, 0]);
  face([0, 1, 0], [1, 0, 0], [0, 0, -1]); face([0, -1, 0], [1, 0, 0], [0, 0, 1]);
  face([0, 0, 1], [1, 0, 0], [0, 1, 0]); face([0, 0, -1], [-1, 0, 0], [0, 1, 0]);
  return new Float32Array(f);
}

/**
 * Line art's edges, black, as line pairs (position, colour) for `lines`: a box's twelve; a mesh's creases, open
 * edges and, seen from `eye`, its silhouettes (an edge between a face toward the eye and one away). With
 * `mirror`, the edges of the carriage as reflected in the glass at z = mirror.
 */
export function edges(list: Box[], meshes: Record<string, Mesh> = {}, eye: V3 = [0, 0, 0], mirror: number | null = null): number[] {
  const out: number[] = [];
  const mz = (p: V3): V3 => (mirror === null ? p : [p[0], p[1], 2 * mirror - p[2]]);
  const E: V3 = mz(eye);
  for (const b of list) {
    const m = b.mesh ? meshes[b.mesh] : undefined;
    if (m) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const o = origin(b);
      const W = (l: V3): V3 => mz([o[0] + l[0] * c + l[2] * s, o[1] + l[1], o[2] - l[0] * s + l[2] * c]);
      const d: V3 = [E[0] - o[0], E[1] - o[1], E[2] - o[2]], eL: V3 = [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
      for (const e of m.edges) {
        let draw = e.crease;
        if (!draw && e.n2) {
          const v: V3 = [eL[0] - e.a[0], eL[1] - e.a[1], eL[2] - e.a[2]];
          draw = (e.n1[0] * v[0] + e.n1[1] * v[1] + e.n1[2] * v[2] > 0) !== (e.n2[0] * v[0] + e.n2[1] * v[1] + e.n2[2] * v[2] > 0);
        }
        if (draw) out.push(...W(e.a), 0, 0, 0, ...W(e.b), 0, 0, 0);
      }
      continue;
    }
    const q = quatOf(b);
    const p = (i: number): V3 => {
      const l = qrot(q, [(i & 1 ? 0.5 : -0.5) * b.s[0], (i & 2 ? 0.5 : -0.5) * b.s[1], (i & 4 ? 0.5 : -0.5) * b.s[2]]);
      return [b.c[0] + l[0], b.c[1] + l[1], b.c[2] + l[2]];
    };
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map(p);
    for (const [a, z] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) out.push(...mz(v[a]), 0, 0, 0, ...mz(v[z]), 0, 0, 0);
  }
  return out;
}

export class Renderer {
  gl: WebGL2RenderingContext;
  private box: WebGLProgram; private line: WebGLProgram;
  private vao: WebGLVertexArrayObject; private inst: WebGLBuffer;
  private lvao: WebGLVertexArrayObject; private lbuf: WebGLBuffer;
  private data = new Float32Array(16 * 4096);
  private u: Record<string, WebGLUniformLocation | null>;
  private lu: WebGLUniformLocation | null;
  private proj: WebGLProgram;
  private card: WebGLProgram; private cu: Record<string, WebGLUniformLocation | null>; private cvao: WebGLVertexArrayObject; private cbuf: WebGLBuffer;
  private cardTex = new Map<string, WebGLTexture>();
  private relief: WebGLProgram; private ru: Record<string, WebGLUniformLocation | null>;
  private actor: WebGLProgram | null; private au: Record<string, WebGLUniformLocation | null>;
  private actors = new Map<string, { vao: WebGLVertexArrayObject; parts: { buf: WebGLBuffer; count: number }[]; lines: { buf: WebGLBuffer; count: number }; nobs: number; fill?: { skin: number[]; ear: number[]; hair: number[] } }>();
  private reliefMesh = new Map<string, { vao: WebGLVertexArrayObject; count: number }>();
  private pu: Record<string, WebGLUniformLocation | null>;
  private meshVao = new Map<string, { vao: WebGLVertexArrayObject; count: number }>();
  meshes: Record<string, Mesh> = {};
  private obs: { img: WebGLTexture; dep: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number; vp: M4; eye: V3; sig?: number; rides?: boolean; shift?: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, stencil: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is needed');
    this.gl = gl;
    this.box = compile(gl, BOX_VS, BOX_FS);
    this.line = compile(gl, LINE_VS, LINE_FS);
    this.u = Object.fromEntries(['vp', 'eye', 'fogD', 'fogC', 'gain', 'mode', 'view', 'dr'].map((k) => [k, gl.getUniformLocation(this.box, k)]));
    this.lu = gl.getUniformLocation(this.line, 'vp');
    this.proj = compile(gl, BOX_VS, PROJ_FS);
    this.card = compile(gl, CARD_VS, CARD_FS);
    this.cu = Object.fromEntries(['tex', 'gain', 'depth', 'add'].map((k) => [k, gl.getUniformLocation(this.card, k)]));
    // (the canonical head's program is optional: where a GPU can't build it, the film plays without the head, not without the film)
    try { this.actor = compile(gl, ACTOR_VS, ACTOR_FS); } catch (e) { this.actor = null; console.warn('the canonical head is off: its shader did not build here', e); }
    this.au = !this.actor ? {} : Object.fromEntries(['vp', 'model', 'modelRest', 'twist', 'tex', 'mode', 'eye', 'flag', ...Array.from({ length: ACTOR_OBS }, (_, k) => `ot${k}`), 'nobs', 'lens', 'hasLens', 'eyeL', 'eyeR', 'gaze', 'gazeYaw', 'gazeLens', 'lidFollow', 'blink', 'blinkTex', 'hasBlink', 'smile', 'smileGeo', 'smileTex', 'hasSmile', 'mouthTex', 'mouthW', 'smileRect', 'smileCell', 'mouthC', 'cornerL', 'cornerR', 'hasFill', 'fillSkin', 'fillEar', 'fillHair', 'cardX', 'cardY'].map((x) => [x, gl.getUniformLocation(this.actor!, x)]));
    this.relief = compile(gl, RELIEF_VS, RELIEF_FS);
    this.ru = Object.fromEntries(['c0', 'c1', 'c2', 'c3', 'eye', 'fw', 'rt', 'up', 'tan2', 'hd', 'k', 'vp', 'tex', 'piv', 'pax', 'yr', 'yaw', 'pitch', 'tpiv', 'tyr', 'tyaw', 'add', 'gain', 'ci0', 'ci1', 'ci2', 'cm0', 'cm1', 'cm2', 'cw0', 'cw1', 'cw2', 'csz', 'cut', 'useCut'].map((x) => [x, gl.getUniformLocation(this.relief, x)]));
    this.cvao = gl.createVertexArray()!; gl.bindVertexArray(this.cvao);
    this.cbuf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.cbuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
    this.pu = Object.fromEntries(['vp', 'mz', 'gain', 'eye', 'fogD', 'fogC', 'cov', 'pick', 'nObs', 'rides', ...SL.map((i) => `sc${i}`), ...SL.flatMap((i) => [`src${i}`, `se${i}`, `img${i}`, `dep${i}`])].map((k) => [k, gl.getUniformLocation(this.proj, k)]));

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const at = (loc: number, size: number, off: number) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 64, off); gl.vertexAttribDivisor(loc, 1);
    };
    at(2, 3, 0); at(3, 3, 12); at(4, 4, 24); at(5, 4, 40); at(6, 1, 56);

    this.lvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lvao);
    this.lbuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lbuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }

  /**
   * An observation to project: the photograph (its alpha 0 where it saw a person, not the set), and the camera it
   * was taken through (`vp`, its view-projection; `eye`). Any number can be added; four at a time are bound
   * (`setActive`). Its depth, what that camera could see, is rendered by `observe`.
   */
  addObservation(image: TexImageSource, vp: M4, eye: V3, rides = false) {
    const gl = this.gl;
    const img = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const w = 2048, h = Math.round(2048 / ((image as HTMLImageElement).width / (image as HTMLImageElement).height || 16 / 9));
    const dep = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, dep);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT32F, w, h, 0, gl.DEPTH_COMPONENT, gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.obs.push({ img, dep, fb, w, h, vp, eye, rides });
  }
  /** forget the observations (another set of them is wanted) */
  /** move an observation's camera (one that rides with the platform: where it is now, relative to the station) */
  setObsCamera(k: number, vp: M4, eye: V3, shift: number) {
    const o = this.obs[k]; if (!o) return;
    if (o.eye[0] !== eye[0] || o.eye[1] !== eye[1] || o.eye[2] !== eye[2]) { o.vp = vp; o.eye = eye; o.shift = shift; o.sig = undefined; }
  }
  clearObservations() { this.obs = []; this.active = SL.slice(); }
  /** the observations bound for this frame (indices, in the order added; at most four: the shader has four slots) */
  private active = SL.slice();
  setActive(idx: number[]) { this.active = idx.slice(0, SLOTS); }
  private get bound() { return this.active.filter((k) => k < this.obs.length).map((k) => this.obs[k]); }
  /** an observation's slot this frame, or -1 (a surface's preferred photograph, `own`, by its index) */
  slotOf(k: number | undefined) { return k === undefined ? -1 : this.active.indexOf(k); }

  /** what the bound observations' cameras could see: the scene's depth from each (call before drawing the frame) */
  observe(list: Box[]) {
    // (redrawn only when what it sees has moved: the set is still but for the doors and the platform)
    let sig = list.length;
    for (const b of list) sig += b.c[0] * 1.3 + b.c[1] * 3.7 + b.c[2] * 7.1 + b.s[0] * 0.7 + b.yaw;
    for (const o of this.bound) if (o.sig !== sig) {
      // (a photograph riding with the platform: the carriage goes with its camera, as it stood when the photograph was
      // taken, so it hides what it hid then, not the walls the moved camera would now be behind)
      const sh = o.rides ? o.shift ?? 0 : 0;
      const seen = sh ? list.map((b) => (b.tag === 'ext' ? b : { ...b, c: [b.c[0] + sh, b.c[1], b.c[2]] as V3, at: b.at ? [b.at[0] + sh, b.at[1], b.at[2]] as V3 : undefined })) : list;
      this.observeOne(o, seen); o.sig = sig;
    }
  }
  private observeOne(o: { fb: WebGLFramebuffer; w: number; h: number; vp: M4; eye: V3 }, list: Box[]) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, o.w, o.h);
    gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    this.use(o.vp, o.eye, 0, [0, 0, 0], 1);
    this.drawList(list, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.CULL_FACE);
  }

  get observing() { return this.obs.length > 0; }
  /** draw coverage instead: white where the observation saw a surface, dark where it didn't */
  coverage = false;
  /** draw which photograph each surface takes instead, each in its colour (`sourceColours`, by slot) */
  sources = false;
  /** how a surface seen by several photographs chooses: 'square' (the squarest and nearest view of it), or 'view'
   * (the one taken from nearest where the camera now is: each photograph reproduced exactly from its own camera) */
  pick: 'square' | 'view' = 'square';
  sourceColours: V3[] = [[1, 0.42, 0.12], [0, 0.78, 1], [1, 0, 0.78], [0.7, 1, 0]];

  private useProj(vp: M4, eye: V3, fog: number, fogC: V3, gain: number, mz: number) {
    const gl = this.gl;
    gl.useProgram(this.proj);
    gl.uniformMatrix4fv(this.pu.vp, false, vp); gl.uniform3fv(this.pu.eye, eye);
    const bound = this.bound;
    gl.uniform1i(this.pu.nObs, bound.length);
    gl.uniform1i(this.pu.rides, bound.reduce((m, o, k) => (o.rides ? m | (1 << k) : m), 0));
    gl.uniform1f(this.pu.fogD, this.coverage || this.sources ? 0 : fog); gl.uniform3fv(this.pu.fogC, fogC); gl.uniform1f(this.pu.gain, gain); gl.uniform1f(this.pu.mz, mz);
    gl.uniform1i(this.pu.cov, this.sources ? 2 : this.coverage ? 1 : 0);
    gl.uniform1i(this.pu.pick, this.pick === 'view' ? 1 : 0);
    for (let i = 0; i < SLOTS; i++) gl.uniform3fv(this.pu[`sc${i}`], this.sourceColours[Math.min(i, this.sourceColours.length - 1)]);
    for (let i = 0; i < SLOTS; i++) {
      // (a slot without an observation still needs a texture bound: the first one's, never looked up)
      const o = bound[Math.min(i, bound.length - 1)];
      gl.uniformMatrix4fv(this.pu[`src${i}`], false, o.vp); gl.uniform3fv(this.pu[`se${i}`], o.eye);
      gl.activeTexture(gl.TEXTURE0 + i * 2); gl.bindTexture(gl.TEXTURE_2D, o.img); gl.uniform1i(this.pu[`img${i}`], i * 2);
      gl.activeTexture(gl.TEXTURE1 + i * 2); gl.bindTexture(gl.TEXTURE_2D, o.dep); gl.uniform1i(this.pu[`dep${i}`], i * 2 + 1);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  /** opaque boxes, wearing the observation where its camera saw them */
  projected(list: Box[], vp: M4, eye: V3, fog = 0, fogC: V3 = [0, 0, 0]) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    this.useProj(vp, eye, fog, fogC, 1, 0);
    this.drawList(list, null);
  }

  /**
   * Everything the window glass shows, drawn so that what's nearer in the reflected room hides what's behind it. The
   * glass adds light, so each thing is added at its strength; added one after another, a reflected man let the
   * seats behind him show through. So per pane: a fresh depth, then the depth alone of the whole reflected room
   * (the carriage, the people, and any actor card in the glass at its head's depth), then the colour, each pixel
   * only from what's frontmost there.
   */
  reflectScene(carriage: Box[], figs: Box[], cards: { id: string; corners: [number, number][]; depth: number; glassSide: number | null; gain: number; relief?: Relief }[], vp: M4, eye: V3, wall: number, sCar: number, sFig: number, projected: boolean) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.stencilMask(0);
    gl.enable(gl.CULL_FACE);
    for (const side of [1, -1]) {
      gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const mine = cards.filter((c) => c.glassSide === side);
      // the depth of the reflected room
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.colorMask(false, false, false, false);
      this.use(vp, eye, 0, [0, 0, 0], 1);
      gl.cullFace(gl.FRONT); this.drawList(carriage.concat(figs), side * wall); gl.cullFace(gl.BACK);
      for (const c of mine) this.glassCard(c, 'depth', side, vp);
      gl.colorMask(true, true, true, true);
      // its light, frontmost only
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      if (projected) this.useProj(vp, eye, 0.05, [0, 0, 0], sCar, side * wall); else this.use(vp, eye, 0.05, [0, 0, 0], sCar);
      gl.cullFace(gl.FRONT); this.drawList(carriage, side * wall);
      this.use(vp, eye, 0.05, [0, 0, 0], sFig); this.drawList(figs, side * wall); gl.cullFace(gl.BACK);
      for (const c of mine) this.glassCard(c, 'add', side, vp);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.enable(gl.CULL_FACE);
  }
  /** a card in the glass as relief where it has one (its own depth, its light added at its gain), else flat */
  private glassCard(c: { id: string; corners: [number, number][]; depth: number; gain: number; relief?: Relief }, mode: 'depth' | 'add', side: number, vp: M4) {
    const gl = this.gl;
    if (c.relief && this.reliefMesh.has(c.id)) {
      gl.disable(gl.CULL_FACE); gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
      this.reliefMeshDraw(c.id, c.relief, vp, 1, c.gain);
      gl.enable(gl.CULL_FACE);
      return;
    }
    this.cardQuad(c, mode, side);
  }
  /** a card in the glass: its depth (alpha-cut, at its head) or its light added, inside one wall's panes */
  private cardQuad(c: { id: string; corners: [number, number][]; depth: number; gain: number }, mode: 'depth' | 'add', side: number) {
    const gl = this.gl, t = this.cardTex.get(c.id); if (!t) return;
    const [a, b, cc, d] = c.corners;
    gl.useProgram(this.card); gl.bindVertexArray(this.cvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.cbuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...a, 0, 0, ...b, 1, 0, ...cc, 1, 1, ...a, 0, 0, ...cc, 1, 1, ...d, 0, 1]), gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.cu.tex, 0);
    gl.uniform1f(this.cu.gain, c.gain); gl.uniform1f(this.cu.depth, c.depth); gl.uniform1i(this.cu.add, 1);
    gl.disable(gl.CULL_FACE);
    gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.CULL_FACE);
  }

  /** the projected carriage, mirrored in each wall's glass, added faintly through the panes (as `reflections`) */
  projectedReflections(list: Box[], vp: M4, eye: V3, wall: number, strength: number) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.stencilMask(0);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.CULL_FACE);
    for (const side of [1, -1]) {
      gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.useProj(vp, eye, 0.05, [0, 0, 0], strength, side * wall);
      gl.cullFace(gl.FRONT); this.drawList(list, side * wall); gl.cullFace(gl.BACK);
    }
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff);
  }

  /** an actor plate's image, uploaded once */
  addCard(id: string, image: TexImageSource) {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.cardTex.set(id, t);
  }
  hasCard(id: string) { return this.cardTex.has(id); }

  /** a card's relief: its offset map (grey 128 + 320 × metres, + farther), one grid point per pixel */
  addRelief(id: string, map: ImageData) {
    const gl = this.gl, { width: w, height: h, data } = map;
    const v = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; v[i * 3] = x / (w - 1); v[i * 3 + 1] = y / (h - 1); v[i * 3 + 2] = (data[i * 4] - 128) / 320;
    }
    const idx = new Uint32Array((w - 1) * (h - 1) * 6); let j = 0;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = y * w + x, b = a + 1, c = a + w, d = c + 1;
      idx.set([a, c, b, b, c, d], j); j += 6;
    }
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    const vb = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
    const ib = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.reliefMesh.set(id, { vao, count: idx.length });
  }
  hasRelief(id: string) { return this.reliefMesh.has(id); }

  /** a canonical actor's mesh (actor.ts): its vertex streams and its parts' indices, and every edge once for the wireframe */
  addActor(id: string, m: { fill?: { skin: number[]; ear: number[]; hair: number[] }; position: Float32Array; normal: Float32Array; uv: Float32Array; conf: Float32Array; region: Uint8Array; index: Record<string, Uint32Array>; obsUv?: Float32Array[]; weightSets?: Float32Array[]; lid?: Float32Array }) {
    const gl = this.gl, vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    const attr = (loc: number, data: Float32Array, size: number) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
    attr(0, m.position, 3); attr(1, m.normal, 3); attr(2, m.uv, 2); attr(3, m.conf, 1); attr(4, Float32Array.from(m.region), 1);
    // (the round's observations: their uvs and weights, where the actor has them)
    // (the observations: uvs two to an attribute, weights four to one)
    const nobs = Math.min(ACTOR_OBS, m.obsUv?.length ?? 0), nv = m.position.length / 3;
    UVLOC.forEach((loc, i) => {
      if (2 * i >= nobs) { gl.disableVertexAttribArray(loc); gl.vertexAttrib4f(loc, 0, 0, 0, 0); return; }
      const d = new Float32Array(nv * 4), a = m.obsUv![2 * i], b = m.obsUv![2 * i + 1];
      for (let v = 0; v < nv; v++) { d[v * 4] = a[v * 2]; d[v * 4 + 1] = a[v * 2 + 1]; if (b) { d[v * 4 + 2] = b[v * 2]; d[v * 4 + 3] = b[v * 2 + 1]; } }
      attr(loc, d, 4);
    });
    WLOC.forEach((loc, i) => { const w = m.weightSets?.[i]; if (nobs > 4 * i && w) attr(loc, w, 4); else { gl.disableVertexAttribArray(loc); gl.vertexAttrib4f(loc, 0, 0, 0, 0); } });
    if (m.lid) attr(10, m.lid, 2); else { gl.disableVertexAttribArray(10); gl.vertexAttrib2f(10, 0, 0); }
    const parts = Object.values(m.index).map((ix) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); return { buf: b, count: ix.length }; });
    const seen = new Set<number>(), edges: number[] = [];
    for (const ix of Object.values(m.index)) for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = ix[t + k], b = ix[t + (k + 1) % 3], key = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (!seen.has(key)) { seen.add(key); edges.push(a, b); }
    }
    const lb = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(edges), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.actors.set(id, { vao, parts, lines: { buf: lb, count: edges.length }, nobs, fill: m.fill });
  }
  hasActor(id: string) { return this.actors.has(id); }
  /** draw a canonical actor: `model` head space to world; `tex` its identity card; mode 0 photographic, 1 clay, 2
   * confidence, 3 wireframe (clay, its edges over it); `flag` tints the unobserved in the photographic pass */
  drawActor(id: string, tex: string, model: M4, vp: M4, eye: V3, mode: number, flag = 0, obsTex: string[] = [], eyes?: ActorEyes, modelRest?: M4) {
    const gl = this.gl, a = this.actors.get(id), t = this.cardTex.get(tex); if (!a || !this.actor) return;
    const ot = obsTex.map((x) => this.cardTex.get(x)); const nobs = ot.every(Boolean) ? Math.min(a.nobs, ot.length) : 0;
    gl.useProgram(this.actor); gl.bindVertexArray(a.vao);
    gl.uniformMatrix4fv(this.au.vp, false, vp); gl.uniformMatrix4fv(this.au.model, false, model); gl.uniform3fv(this.au.eye, eye);
    gl.uniformMatrix4fv(this.au.modelRest, false, modelRest ?? model); gl.uniform1i(this.au.twist, modelRest ? 1 : 0);
    gl.uniform1i(this.au.mode, mode); gl.uniform1f(this.au.flag, flag);
    if (t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.au.tex, 0); }
    gl.uniform1i(this.au.nobs, nobs);
    const fl = a.fill; gl.uniform1i(this.au.hasFill, fl ? 1 : 0);
    if (fl) { gl.uniform3fv(this.au.fillSkin, fl.skin); gl.uniform3fv(this.au.fillEar, fl.ear); gl.uniform3fv(this.au.fillHair, fl.hair); }
    // (the eyes' mechanism: the gaze off reading, radians + up; the lens card, its gaze; the card's affine camera)
    const lt = eyes ? this.cardTex.get(eyes.lensTex) : undefined;
    gl.uniform1i(this.au.hasLens, lt && eyes ? 1 : 0); gl.uniform1f(this.au.gaze, eyes?.gaze ?? 0); gl.uniform1f(this.au.gazeYaw, eyes?.yaw ?? 0); gl.uniform1f(this.au.gazeLens, eyes?.gazeLens ?? 1);
    gl.uniform1f(this.au.lidFollow, eyes?.lidFollow ?? 0.9); gl.uniform1f(this.au.blink, eyes?.blink ?? 0);
    if (eyes) { gl.uniform3fv(this.au.eyeL, eyes.left); gl.uniform3fv(this.au.eyeR, eyes.right); gl.uniform4fv(this.au.cardX, eyes.cardAffine[0]); gl.uniform4fv(this.au.cardY, eyes.cardAffine[1]); }
    gl.activeTexture(gl.TEXTURE1 + ACTOR_OBS); gl.bindTexture(gl.TEXTURE_2D, lt ?? t ?? null); gl.uniform1i(this.au.lens, 1 + ACTOR_OBS);
    const bt = eyes?.blinkTex ? this.cardTex.get(eyes.blinkTex) : undefined;
    gl.uniform1i(this.au.hasBlink, bt ? 1 : 0); gl.activeTexture(gl.TEXTURE2 + ACTOR_OBS); gl.bindTexture(gl.TEXTURE_2D, bt ?? t ?? null); gl.uniform1i(this.au.blinkTex, 2 + ACTOR_OBS);
    const pt = eyes?.patch && eyes.mouth ? this.cardTex.get(eyes.patch.tex) : undefined;
    const st = pt ?? (eyes?.smileTex && eyes.mouth ? this.cardTex.get(eyes.smileTex) : undefined);
    gl.uniform1i(this.au.hasSmile, st ? 1 : 0); gl.uniform1f(this.au.smile, pt ? eyes!.patch!.w : st ? eyes?.smile ?? 0 : 0);
    gl.uniform1f(this.au.smileGeo, eyes?.mouth ? eyes.smile ?? 0 : 0);
    gl.uniform4fv(this.au.smileRect, pt ? eyes!.patch!.rect : [0, 0, 0, 0]); gl.uniform4fv(this.au.smileCell, pt ? [eyes!.patch!.cols, eyes!.patch!.rows, eyes!.patch!.cell, 0] : [1, 1, 0, 0]);
    const mt = eyes?.mouthTex ? this.cardTex.get(eyes.mouthTex) : undefined;
    gl.uniform1f(this.au.mouthW, mt && !pt ? eyes?.mouthW ?? 0 : 0);
    gl.activeTexture(gl.TEXTURE4 + ACTOR_OBS); gl.bindTexture(gl.TEXTURE_2D, mt ?? t ?? null); gl.uniform1i(this.au.mouthTex, 4 + ACTOR_OBS);
    gl.uniform3fv(this.au.mouthC, eyes?.mouth?.centre ?? [0, -1, 0]); gl.uniform3fv(this.au.cornerL, eyes?.mouth?.left ?? [0, -1, 0]); gl.uniform3fv(this.au.cornerR, eyes?.mouth?.right ?? [0, -1, 0]);
    gl.activeTexture(gl.TEXTURE3 + ACTOR_OBS); gl.bindTexture(gl.TEXTURE_2D, st ?? t ?? null); gl.uniform1i(this.au.smileTex, 3 + ACTOR_OBS);
    for (let k = 0; k < ACTOR_OBS; k++) { gl.activeTexture(gl.TEXTURE1 + k); gl.bindTexture(gl.TEXTURE_2D, (k < nobs ? ot[k] : t) ?? null); gl.uniform1i(this.au[`ot${k}`], 1 + k); }
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    if (mode === 3) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); }
    for (const p of a.parts) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.buf); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0); }
    if (mode === 3) {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      // (the edges in the confidence pass's colours: green where the card saw, magenta where nothing did)
      gl.uniform1i(this.au.mode, 2); gl.uniform1f(this.au.flag, 0); gl.depthMask(false);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, a.lines.buf); gl.drawElements(gl.LINES, a.lines.count, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  }

  /**
   * Draw a card as relief: `corners` where the card is placed through the shot's own camera `ref` (its eye, forward,
   * right and up, the tangents of its half angles); `hd` the eyes' distance along that forward; `k` the depth's
   * strength (0: the flat card at the eyes' depth); `vp` the camera it's seen through now; `head` a small turn of
   * the head on the neck (`pivot`; radians of yaw about the vertical and of pitch about `axis`, faded in over the
   * heights `rise`, from the collar up), none by default.
   */
  drawRelief(id: string, corners: [number, number][], ref: ReliefRef, hd: number, k: number, vp: M4, head: ReliefHead = STILL_HEAD, morph?: ReliefMorph, cut?: string) {
    const gl = this.gl;
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.reliefMeshDraw(id, { corners, ref, hd, k, head, morph, cut }, vp, 0, 1);
    gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
  }
  /** a relief's grid with whatever state is set: its colour (add 0), or its light added at `gain` (add 1, the glass) */
  private reliefMeshDraw(id: string, r: Relief, vp: M4, add: number, gain: number) {
    const gl = this.gl, t = this.cardTex.get(id), m = this.reliefMesh.get(id); if (!t || !m) return false;
    const { corners, ref: cam, hd, k, head } = r;
    gl.useProgram(this.relief); gl.bindVertexArray(m.vao);
    corners.forEach((c, i) => gl.uniform2f(this.ru[`c${i}`], c[0], c[1]));
    gl.uniform3fv(this.ru.eye, cam.eye); gl.uniform3fv(this.ru.fw, cam.fw); gl.uniform3fv(this.ru.rt, cam.rt); gl.uniform3fv(this.ru.up, cam.up);
    gl.uniform2f(this.ru.tan2, cam.tan2[0], cam.tan2[1]); gl.uniform1f(this.ru.hd, hd); gl.uniform1f(this.ru.k, k);
    gl.uniform3fv(this.ru.piv, head.pivot); gl.uniform3fv(this.ru.pax, head.axis); gl.uniform2f(this.ru.yr, head.rise[0], head.rise[1]);
    gl.uniform1f(this.ru.yaw, head.yaw); gl.uniform1f(this.ru.pitch, head.pitch);
    const tr = head.trunk ?? { at: [0, 0, 0] as V3, rise: [1e3, 1e3 + 1] as [number, number], yaw: 0 };
    gl.uniform3fv(this.ru.tpiv, tr.at); gl.uniform2f(this.ru.tyr, tr.rise[0], tr.rise[1]); gl.uniform1f(this.ru.tyaw, tr.yaw);
    gl.uniform1i(this.ru.add, add); gl.uniform1f(this.ru.gain, gain);
    const ctls = (r.morph?.controls ?? []).filter((c) => c.w > 0 && this.cardTex.has(c.img) && this.cardTex.has(c.map)).slice(0, 3);
    if (r.morph) gl.uniform2f(this.ru.csz, r.morph.size[0], r.morph.size[1]);
    for (let k = 0; k < 3; k++) {
      const c = ctls[k];
      gl.uniform1f(this.ru[`cw${k}`], c ? c.w : 0);
      gl.activeTexture(gl.TEXTURE1 + k * 2); gl.bindTexture(gl.TEXTURE_2D, c ? this.cardTex.get(c.img)! : t); gl.uniform1i(this.ru[`ci${k}`], 1 + k * 2);
      gl.activeTexture(gl.TEXTURE2 + k * 2); gl.bindTexture(gl.TEXTURE_2D, c ? this.cardTex.get(c.map)! : t); gl.uniform1i(this.ru[`cm${k}`], 2 + k * 2);
    }
    gl.uniformMatrix4fv(this.ru.vp, false, vp);
    const ct = r.cut ? this.cardTex.get(r.cut) : undefined;
    gl.uniform1i(this.ru.useCut, ct ? 1 : 0); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, ct ?? t); gl.uniform1i(this.ru.cut, 7);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.ru.tex, 0);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    return true;
  }


  /**
   * Draw an actor card: `corners` its image's corners (top left, top right, bottom right, bottom left) in clip x, y,
   * `depth` the window depth (0–1) it is tested at. Direct, it is blended over the scene, hidden where the scene is
   * nearer; in the glass (`glassSide`), added faintly (`gain`) inside that side's panes, as a reflection is.
   */
  drawCard(id: string, corners: [number, number][], depth: number, glassSide: number | null = null, gain = 1) {
    const gl = this.gl, t = this.cardTex.get(id); if (!t) return;
    const [a, b, c, d] = corners;
    gl.useProgram(this.card); gl.bindVertexArray(this.cvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.cbuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...a, 0, 0, ...b, 1, 0, ...c, 1, 1, ...a, 0, 0, ...c, 1, 1, ...d, 0, 1]), gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.cu.tex, 0);
    gl.uniform1f(this.cu.gain, gain); gl.uniform1f(this.cu.depth, depth); gl.uniform1i(this.cu.add, glassSide === null ? 0 : 1);
    gl.disable(gl.CULL_FACE);
    if (glassSide === null) {
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); gl.stencilMask(0); gl.stencilFunc(gl.EQUAL, glassSide === 1 ? 1 : 2, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST);
  }

  /** set the drawing rectangle (CSS-free device pixels, origin bottom left) and clear it */
  frame(r: Rect, col: V3) {
    const gl = this.gl;
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(r.x, r.y, r.w, r.h); gl.scissor(r.x, r.y, r.w, r.h);
    gl.clearColor(col[0], col[1], col[2], 1); gl.clearStencil(0);
    gl.depthMask(true); gl.stencilMask(0xff); gl.colorMask(true, true, true, true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  }

  /** a mesh to draw instances of (as boxes with `mesh` set), sharing the boxes' instance data */
  addMesh(m: Mesh) {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    const at = (loc: number, size: number, off: number) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 64, off); gl.vertexAttribDivisor(loc, 1); };
    at(2, 3, 0); at(3, 3, 12); at(4, 4, 24); at(5, 4, 40); at(6, 1, 56);
    gl.bindVertexArray(null);
    this.meshVao.set(m.id, { vao, count: m.count });
    this.meshes[m.id] = m;
  }

  /** draw a list: the cubes in one instanced draw, each mesh's instances in another (with the program in use) */
  private drawList(list: Box[], mirror: number | null) {
    const gl = this.gl, groups = new Map<string, Box[]>();
    for (const b of list) { const k = b.mesh && this.meshVao.has(b.mesh) ? b.mesh : ''; (groups.get(k) ?? groups.set(k, []).get(k)!).push(b); }
    for (const [k, g] of groups) {
      const n = this.upload(g, mirror);
      if (!k) { gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n); }
      else { const m = this.meshVao.get(k)!; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, n); }
    }
  }

  private upload(list: Box[], mirror: number | null, gain = 1): number {
    const n = Math.min(list.length, 4096), d = this.data;
    for (let i = 0; i < n; i++) {
      const b = list[i], o = i * 16, sz = b.mesh ? [1, 1, 1] : b.s;
      // (mirrored: across the plane z = mirror, a reflection, so its z scale turns negative and its rotation is
      // reflected: a quaternion's x and y change sign, as a yaw does)
      const c = origin(b), q = quatOf(b);
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = mirror === null ? c[2] : 2 * mirror - c[2];
      d[o + 3] = sz[0]; d[o + 4] = sz[1]; d[o + 5] = mirror === null ? sz[2] : -sz[2];
      d[o + 6] = mirror === null ? q[0] : -q[0]; d[o + 7] = mirror === null ? q[1] : -q[1]; d[o + 8] = q[2]; d[o + 9] = q[3];
      d[o + 10] = b.col[0] * gain; d[o + 11] = b.col[1] * gain; d[o + 12] = b.col[2] * gain; d[o + 13] = b.e;
      d[o + 14] = b.tag === 'ext' ? -2 : this.slotOf(b.own);
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 16);
    return n;
  }

  private use(vp: M4, eye: V3, fog: number, fogC: V3, gain: number, mode = 0, view?: M4, dr: [number, number] = DEPTH_RANGE) {
    const gl = this.gl;
    gl.useProgram(this.box);
    gl.uniformMatrix4fv(this.u.vp, false, vp);
    gl.uniform3fv(this.u.eye, eye); gl.uniform1f(this.u.fogD, fog); gl.uniform3fv(this.u.fogC, fogC); gl.uniform1f(this.u.gain, gain);
    gl.uniform1i(this.u.mode, mode);
    gl.uniformMatrix4fv(this.u.view, false, view ?? new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
    gl.uniform2fv(this.u.dr, dr);
  }

  /** opaque boxes */
  /**
   * the depth of these boxes, and nothing else: the reflections clear the depth buffer to draw the carriage in the
   * glass, so before the actor cards (depth-tested at the head) the solid carriage's depth is laid down again, and
   * a seat back in front of a man hides him as it should
   */
  depthOnly(list: Box[], vp: M4, eye: V3) {
    const gl = this.gl;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    this.boxes(list, vp, eye);
    gl.colorMask(true, true, true, true);
  }
  boxes(list: Box[], vp: M4, eye: V3, fog = 0, fogC: V3 = [0, 0, 0]) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    this.use(vp, eye, fog, fogC, 1);
    this.drawList(list, null);
  }

  /**
   * The boxes as a conditioning pass, through a camera (`view` its world-to-camera matrix): depth, normals,
   * flat colours (each box's own: the caller gives the ID colours), or line art (white faces held back a
   * little, so the black edges drawn over them win the depth test). Glass draws as a surface like any other.
   */
  pass(kind: 'depth' | 'normal' | 'ids' | 'lines', list: Box[], vp: M4, view: M4, eye: V3, dr: [number, number] = DEPTH_RANGE) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    const mode = kind === 'depth' ? 1 : kind === 'normal' ? 2 : 3;
    const draw = kind === 'lines' ? list.map((b) => ({ ...b, col: [1, 1, 1] as V3 })) : list;
    if (kind === 'lines') { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); }
    this.use(vp, eye, 0, [0, 0, 0], 1, mode, view, dr);
    this.drawList(draw, null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.enable(gl.CULL_FACE);
    if (kind === 'lines') this.lines(edges(list, this.meshes, eye), vp, true);
  }

  /** window panes into the stencil (1 for the +z side, 2 for -z), where they can be seen */
  panes(list: Box[], vp: M4, eye: V3) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.stencilMask(0xff);
    gl.colorMask(false, false, false, false); gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.use(vp, eye, 0, [0, 0, 0], 1);
    for (const side of [1, -1]) {
      const sel = list.filter((b) => b.side === side);
      gl.stencilFunc(gl.ALWAYS, side === 1 ? 1 : 2, 0xff);
      this.drawList(sel, null);
    }
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.CULL_FACE);
  }

  /** the carriage mirrored in each wall's glass, added faintly through the panes */
  reflections(list: Box[], vp: M4, eye: V3, wall: number, strength: number) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.stencilMask(0);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.CULL_FACE);
    this.use(vp, eye, 0.05, [0, 0, 0], strength);
    for (const side of [1, -1]) {
      gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
      // a fresh depth for the mirrored world, kept inside the panes
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.cullFace(gl.FRONT); this.drawList(list, side * wall); gl.cullFace(gl.BACK);
    }
    gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff);
  }

  /**
   * A conditioning pass of what the window glass shows: the carriage mirrored in each wall (`list` as it is; this
   * mirrors it), drawn only where the panes are seen (`panes`), at its apparent depth. Drawn after the pass of the
   * carriage itself, with the glass left out of that.
   */
  mirrorPass(kind: 'depth' | 'normal' | 'ids' | 'lines', list: Box[], panes: Box[], vp: M4, view: M4, eye: V3, wall: number, dr: [number, number] = DEPTH_RANGE) {
    const gl = this.gl;
    this.panes(panes, vp, eye);
    const mode = kind === 'depth' ? 1 : kind === 'normal' ? 2 : 3;
    for (const side of [1, -1]) {
      const w = side * wall;
      const m = kind === 'lines' ? list.map((b) => ({ ...b, col: [1, 1, 1] as V3 })) : list;
      gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.stencilMask(0); gl.stencilFunc(gl.EQUAL, side === 1 ? 1 : 2, 0xff);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      if (kind === 'lines') { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); }
      this.use(vp, eye, 0, [0, 0, 0], 1, mode, view, dr);
      this.drawList(m, w);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (kind === 'lines') this.lines(edges(list, this.meshes, eye, w), vp, true, true);
    }
    gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.enable(gl.CULL_FACE);
  }

  lines(pts: number[], vp: M4, depth: boolean, keepStencil = false) {
    if (!pts.length) return;
    const gl = this.gl;
    gl.useProgram(this.line);
    gl.uniformMatrix4fv(this.lu, false, vp);
    gl.bindVertexArray(this.lvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lbuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
    if (depth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND); if (!keepStencil) gl.disable(gl.STENCIL_TEST);
    gl.drawArrays(gl.LINES, 0, pts.length / 6);
  }
}
