/**
 * Bricks' shaders. Light's added up as light (not as the numbers a screen is sent), so a side in the shade is its own
 * colour, darker, and not a muddy one. Three lights: the sun, whose shadows are found by walking the cells toward it; the
 * sky and what's round about, found by looking out from each cell in nine widening cones, for each of six ways a face could
 * look, and kept (`AIR_F`): worked out when a brick's set or taken, not for every picture;
 * and a shine. All of it's worked out from the place alone, so none of it changes as you turn.
 */
import { H, PLATE } from './build';

export const STUD_R = 0.3, STUD_H = 0.21;
export const HEAD = `#version 300 es
precision highp float; precision highp sampler3D; precision highp int;
const float CH = ${PLATE.toFixed(3)}, TALL = ${H.toFixed(1)}, R = ${STUD_R.toFixed(3)}, SH = ${STUD_H.toFixed(3)};
`;
export const FULL_V = `${HEAD}out vec2 vU; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vU=p*.5+.5; gl_Position=vec4(p,.99999,1.); }`;
const BACK = `vec3 back(float y){ return mix(vec3(.905,.9,.885),vec3(.70,.785,.87),smoothstep(.12,1.,y)); }
float grain(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453)-.5; }`;
export const BACK_F = `${HEAD}in vec2 vU; out vec4 o; ${BACK} void main(){ o=vec4(back(vU.y)+grain(gl_FragCoord.xy)/255.,1.); }`;

/** the cells: what fills them, and its colour (times how full, so that wider looks average rightly) */
const CELLS = `uniform sampler3D uCells; uniform sampler2D uHigh; uniform vec3 uBox, uBoxN, uSun; uniform vec4 uBase; uniform float uTop; uniform vec3 uGround;
float filled(ivec3 c){ if(c.y<0) return float(c.x)>=uBase.x&&float(c.z)>=uBase.y&&float(c.x)<uBase.z&&float(c.z)<uBase.w?1.:0.; c-=ivec3(uBox); if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,ivec3(uBoxN)))) return 0.; return texelFetch(uCells,c,0).a; }
/* does the sun reach a place: from cell to cell toward it, till something's in the way. Where it's higher than anything in
   that patch (four cells by four) stands, it goes straight across the patch: there's only air */
float sunlight(vec3 w){
  vec3 p=vec3(w.x,w.y/CH,w.z), d=normalize(vec3(uSun.x,uSun.y/CH,uSun.z)), lo=min(uBox,vec3(uBase.x,-1.,uBase.y)), hi=max(uBox+uBoxN,vec3(uBase.z,0.,uBase.w)); hi.y=uTop; lo.y=-9.;
  vec3 a=(lo-p)/d, b=(hi-p)/d, n=min(a,b), f=max(a,b); float t=max(0.,max(n.x,n.z)), e=min(f.x,min(f.y,f.z)); if(t>=e) return 1.; p+=d*(t>0.?t+1e-4:0.); e-=t;
  ivec3 c=ivec3(floor(p)), s=ivec3(sign(d)); vec3 tD=abs(1./d), tM=(vec3(c)+max(sign(d),0.)-p)/d;
  if(t>0.&&filled(c)>.5) return 0.;
  for(int i=0;i<320;i++){ ivec2 h=c.xz-ivec2(uBox.xz); bool off=any(lessThan(h,ivec2(0)))||any(greaterThanEqual(h,ivec2(uBoxN.xz)));
    if(c.y>=0&&!off&&float(c.y)+.5>texelFetch(uHigh,h>>2,0).r*255.){ vec2 to=vec2(ivec2(uBox.xz)+((h>>2)+max(s.xz,0))*4), k=(to-p.xz)/d.xz; float at=min(k.x,k.y)+2e-4; if(at>=e) return 1.; c=ivec3(floor(p+d*at)); tM=(vec3(c)+max(sign(d),0.)-p)/d; if(filled(c)>.5) return 0.; continue; }
    float at; if(tM.x<tM.y&&tM.x<tM.z){ c.x+=s.x; at=tM.x; tM.x+=tD.x; } else if(tM.y<tM.z){ c.y+=s.y; at=tM.y; tM.y+=tD.y; } else { c.z+=s.z; at=tM.z; tM.z+=tD.z; } if(at>=e) return 1.; if(filled(c)>.5) return 0.; }
  return 1.;
}`;

/* what's seen looking out that way, where nothing's near: sky over, the ground under, and one side a little brighter */
export const AROUND = `
vec3 around(vec3 d){ vec3 s=normalize(vec3(uSun.x,0.,uSun.z)); return mix(uGround,mix(vec3(.93,.9,.85),vec3(.6,.67,.78),smoothstep(-.05,.9,d.y)),smoothstep(-.25,.12,d.y))*(1.+.16*dot(d,s)+.1*dot(d,vec3(s.z,0.,-s.x))); }`;

/** light, as a screen wants it: the brightest eased off, not cut off */
export const SHOWN = `
vec3 shown(vec3 c){ c=max(c,0.); c=mix(c,.72+.28*tanh((c-.72)/.28),step(.72,c)); return pow(c,vec3(1./2.2)); }`;

/** the light in the air: for a layer of cells, and one way a face there might look, all that comes to it from round about */
export const AIR_F = `${HEAD}out vec4 o; uniform float uZ; uniform vec3 uN; ${CELLS}${AROUND}
vec4 about(vec3 w, float wide){ vec3 q=(vec3(w.x,w.y/CH,w.z)-uBox)/uBoxN; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return vec4(0.); return textureLod(uCells,q,log2(wide)); }
vec3 cone(vec3 p, vec3 d){ vec3 c=vec3(0.); float clear=1., t=.3; for(int i=0;i<5;i++){ vec4 s=about(p+d*t,max(1.,t*.9)); c+=clear*s.rgb*.62; clear*=1.-s.a; t=t*1.75+.3; } return c+clear*around(d); }
void main(){
  vec3 c=vec3(gl_FragCoord.xy,uZ+.5)+uBox; vec3 p=vec3(c.x,c.y*CH,c.z), n=uN, t=abs(n.y)>.7?vec3(1.,0.,0.):vec3(0.,1.,0.), b=cross(n,t); const float k=.82, h=.57, e=.58;
  /* (inside a brick there's none; and it counts for a little beside one, so that corners are darker) */
  if(filled(ivec3(floor(c)))>.5){ o=vec4(0.,0.,0.,.22); return; }
  vec3 s=cone(p,n)*.2; for(int i=0;i<4;i++){ float a=float(i)*1.5708; vec3 u=t*cos(a)+b*sin(a), v=(t*cos(a+.7854)+b*sin(a+.7854)); s+=cone(p,n*h+u*k)*.1+cone(p,n*.82+v*e)*.1; }
  o=vec4(s,1.);
}`;
const LIGHT = `uniform highp sampler3D uAir; uniform float uRows;
${AROUND}
/* the light that comes to a place from round about, looking that way: kept in the air, by six ways to look */
vec3 air(vec3 w, vec3 n){
  if(uPlain>.5||uRows<1.) return around(n);
  vec3 q=vec3(w.x-uBox.x,clamp(w.y/CH,.5,uRows-.5),clamp(w.z-uBox.z,.5,uBoxN.z-.5)), k=n*n; vec4 s=vec4(0.); float D=uBoxN.z; vec3 z=vec3(uBoxN.x,uRows,D*6.);
  if(k.x>.02) s+=k.x*texture(uAir,(q+vec3(0.,0.,n.x>0.?0.:D))/z); if(k.y>.02) s+=k.y*texture(uAir,(q+vec3(0.,0.,n.y>0.?2.*D:3.*D))/z); if(k.z>.02) s+=k.z*texture(uAir,(q+vec3(0.,0.,n.z>0.?4.*D:5.*D))/z);
  return s.rgb/max(s.a,.05);
}
${SHOWN}`;

export const SOLID_V = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aOff; layout(location=3) in vec3 aScale; layout(location=4) in vec4 aCol; layout(location=5) in float aKind;
uniform mat4 uVP; uniform vec2 uShake;
out vec3 vW, vL, vN; flat out vec3 vS; flat out vec4 vC; flat out float vK;
void main(){ vW=aOff+aPos*aScale; vL=aPos; vN=aNor; vS=aScale; vC=aCol; vK=aKind; gl_Position=uVP*vec4(vW,1.); gl_Position.xy+=uShake*gl_Position.w; }`;

/** kinds: 0 a brick, 1 one in hand (see-through), 2 the lines round one that's chosen, 3 the base */
export const SOLID_F = `${HEAD}
in vec3 vW, vL, vN; flat in vec3 vS; flat in vec4 vC; flat in float vK; out vec4 o;
uniform vec3 uEye; uniform float uStud, uPlain;
${CELLS}${LIGHT}
void main(){
  vec3 g=normalize(vN), n=g, V=normalize(uEye-vW), base=vC.rgb, a=abs(g); float ao=1., sun=1., line=0.; bool box=uStud<.5;
  if(box){
    vec3 q=vL*vS, hi=vS-q, m=min(q,hi)+a*9.; float e=min(m.x,min(m.y,m.z)), px=max(length(dFdx(vW)),length(dFdy(vW)));
    if(vK>.5&&vK<2.5) line=1.-smoothstep(.02,.02+max(.04,px*1.4),e);
    if(vK>1.5&&vK<2.5){ /* white, and dark beside it: so it shows on any colour */ float w=.02+max(.04,px*1.4), dark=(1.-smoothstep(w*1.2,w*1.2+max(.03,px*1.5),e))*(1.-line)*.6, al=max(max(.05,line*.98),dark)*vC.a; o=vec4(vec3(1.-dark/max(dark,line+.05))*al,al); return; }
    /* its moulded edges: rounded, so they catch the light; and the fine line where it meets the next */
    vec3 tilt=(smoothstep(.05,0.,hi)-smoothstep(.05,0.,q))*(1.-a); n=normalize(g+tilt*.75*clamp(.045/px-.7,0.,1.));
    if(vK<2.5) base*=1.-.4*min(1.,.028/px)*(1.-smoothstep(0.,max(.03,px),e));
    if(g.y>.5){
      /* its studs: each darkens the place it stands in, and throws a shadow of its own */
      vec2 f=fract(q.xz+(vK>2.5?-.02:0.))-.5, s=-uSun.xz/max(uSun.y,.2)*SH; float r=length(f)-R, t=clamp(dot(f,s)/dot(s,s),0.,1.);
      ao*=1.-.42*exp(-max(r,0.)/.06); sun*=smoothstep(R-.015,R+.045,length(f-s*t));
    }
  } else ao=mix(.62,1.,smoothstep(0.,.12,vL.y));
  float face=dot(g,uSun); sun*=face>0.?(uPlain>.5?1.:sunlight(vW+g*.03)):0.;
  vec3 out1=box?g*(a.y>.5?.22:.5):vec3(n.x*.3,.2,n.z*.3), L=air(vW+out1,n)*ao+vec3(1.,.93,.82)*(.74*max(dot(n,uSun),0.)*sun);
  /* the shine: the sun's, and what the plastic mirrors */
  vec3 h=normalize(uSun+V), r=reflect(-V,n); float dull=vK>2.5?.45:1., F=.04+.5*pow(1.-max(dot(n,V),0.),5.);
  vec3 c=base*L+dull*(vec3(1.,.96,.9)*pow(max(dot(n,h),0.),110.)*.55*sun+around(r)*F*ao*mix(.5,1.,sun));
  c=shown(c);
  if(vK>.5&&vK<1.5){ float al=vC.a; c=mix(c,vec3(1.),line*.85); al=mix(al,1.,line); o=vec4(c*al,al); return; }
  o=vec4(c,1.);
}`;

/** what the base stands on: nothing but the shade that falls there */
export const FLOOR_F = `${HEAD}in vec3 vW; out vec4 o; ${CELLS}
void main(){ vec2 q=max(uBase.xy-vW.xz,vW.xz-uBase.zw); float d=length(max(q,0.)); if(max(q.x,q.y)<0.){ o=vec4(1.); return; }
  float k=mix(.8,1.,sunlight(vW+vec3(0.,.02,0.)))*(1.-.24*exp(-d*1.5)-.1*exp(-d*.3)); o=vec4(mix(vec3(1.),vec3(k,mix(1.,k,.97),mix(1.,k,.9)),exp(-max(d-6.,0.)/14.)),1.); }`;
export const FLOOR_V = `${HEAD}uniform mat4 uVP; uniform vec2 uShake; uniform vec4 uBase; out vec3 vW; void main(){ vec2 p=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:0.,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:0.); vec2 w=mix(uBase.xy-70.,uBase.zw+70.,p); vW=vec3(w.x,-.33,w.y); gl_Position=uVP*vec4(vW,1.); gl_Position.xy+=uShake*gl_Position.w; }`;
/** the tile the next brick lies on, in its corner */
export const CARD_F = `${HEAD}in vec2 vU; out vec4 o; uniform vec2 uSize; uniform float uOn; void main(){ vec2 p=abs(vU-.5)*uSize, c=uSize*.5-.16*uSize.x; float d=length(max(p-c,0.))+min(max(p.x-c.x,p.y-c.y),0.)-.16*uSize.x; float al=(1.-smoothstep(-1.,.5,d))*mix(.5,.86,uOn); o=vec4(vec3(1.,.995,.985)*al,al); }`;
/** the picture as it moved, and over it the average of the still ones, as it comes up */
export const SHOW_F = `${HEAD}in vec2 vU; out vec4 o; uniform sampler2D uOne, uSum; uniform float uN, uMix; uniform vec2 uPart; void main(){ vec3 c=uMix<1.?texture(uOne,vU*uPart).rgb:vec3(0.); if(uMix>0.) c=mix(c,texelFetch(uSum,ivec2(gl_FragCoord.xy),0).rgb/uN,uMix); o=vec4(c,1.); }`;
export const COPY_F = `${HEAD}out vec4 o; uniform sampler2D uOne; void main(){ o=vec4(texelFetch(uOne,ivec2(gl_FragCoord.xy),0).rgb,1.); }`;
