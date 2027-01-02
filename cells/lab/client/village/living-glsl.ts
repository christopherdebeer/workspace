/**
 * The shaders of what's alive (living.ts). Each draws straight into the colours of the finished picture (`grade`), to be laid
 * over it: what's solid covers it, a shadow only darkens it, and a glint only brightens it.
 */
import { SHADE, CARDS, NOISE, GRADE } from './glsl';

/** the picture's own depth: is what's being drawn behind something in it, by more than so much; and the place seen at a pixel */
const SEEN = `uniform sampler2D tDep; uniform vec2 uPx; uniform vec4 uNF; uniform vec2 uRes;
float away(float d){ return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-(d*2.-1.)*(uNF.y-uNF.x)); } float there(){ return texture(tDep,gl_FragCoord.xy*uPx).r; } bool hid(float by){ return away(gl_FragCoord.z)>away(there())+by; }`;
const LIGHT = `uniform vec3 uSun, uSunC, uUp, uDown, uLo; uniform float uStep, uAir, uEx; uniform ivec4 uN; uniform mat4 uSunM; uniform sampler2DShadow tSun; uniform sampler3D tX, tY, tZ; ${SHADE} ${CARDS}
vec4 round2(vec3 P, vec3 n){ vec4 A=vec4(mix(uDown,uUp,n.y*.5+.5),1.); return uAir>0.?mix(A,air(P+n*uStep*.5,n),uAir):A; }`;

/** a part that moves as a whole (uR, about uPv, and then by uBy); and what hangs or walks besides (uKind: 1 washing, 2 somebody) */
export const LIVE_V = `layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;
uniform mat4 uM; uniform mat3 uR; uniform vec3 uO, uPv, uBy, uDir; uniform float uS, uT, uStride, uSwing; uniform int uKind; uniform vec3 uPal[6]; out vec3 vW; out vec3 vN; out vec3 vC; out float vE;
void main(){ vec3 p=aP*uS+uO, n=aN.xyz; int m=int(aN.w*127.+.5); vC=pow(aC.rgb,vec3(2.2)); vE=aC.a;
  if(uKind==1){ float k=1.-aC.a, s=dot(p,uDir.zyx); if(k>0.){ float a=sin(uT*1.5+s*2.3)+.5*sin(uT*2.9+s*6.1)+.6*sin(uT*.37); p+=uDir*a*.042*k; p.y+=a*a*.006*k; n=normalize(n+vec3(uDir.z,0.,uDir.x)*.25*cos(uT*1.5+s*2.3)); } }
  if(uKind==2){ float q=m>=23?.43:.265, a=(m==21||m==24?1.:-1.)*sin(uStride)*uSwing*(m>=23?.38:.42); if(m>=21){ float c=cos(a), s=sin(a), y=p.y-q; p.yz=vec2(q+y*c+p.z*s,p.z*c-y*s); n.yz=vec2(n.y*c+n.z*s,n.z*c-n.y*s); } p.y-=uSwing*.018*abs(sin(uStride)); vC=uPal[int(aC.r*6.375+.5)]*aC.g; }
  vW=uR*(p-uPv)+uPv+uBy; vN=uR*n; gl_Position=uM*vec4(vW,1.); }`;
export const LIVE_F = `in vec3 vW; in vec3 vN; in vec3 vC; in float vE; out vec4 o; ${SEEN} ${LIGHT} ${GRADE} uniform int uKind; uniform vec3 uGlow, uEye; uniform float uOff;
void main(){ if(hid(.014+(uKind==0?(1.-vE)*.3:0.))) discard; vec3 n=normalize(vN); if(dot(n,uEye-vW)<0.) n=-n;
  vec3 c=uGlow; if(uGlow.x<=0.){ float s=sh(tSun,uSunM,vW+n*.02+uSun*uOff), d=dot(n,uSun), thru=uKind==1?.5:0.; vec3 L=uSunC*s*(max(d,0.)+thru*max(-d,0.)*.8)+round2(vW,n).rgb; if(thru>0.) L+=thru*.6*round2(vW,-n).rgb; c=vC*L; }
  o=vec4(grade(c*uEx*.6,gl_FragCoord.xy/uRes),1.); }`;

/** a box round some of the place, to work out what falls there: somebody's shadow, or the light of the lantern they carry */
export const FALL_V = `layout(location=0) in vec3 aP; uniform mat4 uM; uniform vec3 uC, uH; void main(){ gl_Position=uM*vec4(uC+aP*uH,1.); }`;
export const FALL_F = `out vec4 o; ${SEEN} ${LIGHT} uniform mat4 uInv; uniform vec3 uFoot; uniform float uTall, uDark, uLit;
void main(){ float z=there(); vec4 q=uInv*vec4(gl_FragCoord.xy/uRes*2.-1.,z*2.-1.,1.); vec3 Q=q.xyz/q.w, e=Q-uFoot;
  if(uLit>0.){ vec3 n=normalize(cross(dFdx(Q),dFdy(Q))), d=uFoot+vec3(0.,uTall,0.)-Q; float r=dot(d,d); o=vec4(vec3(1.,.62,.27)*uLit*(.25+.75*max(dot(abs(n),abs(normalize(d))),0.))*max(0.,1.-r/1.2)/(.10+r*3.),0.); return; }
  /* (how near the way from here to the sun goes by the upright through them) */
  float a=dot(uSun,uSun), b=uSun.y, c=1., d=dot(uSun,-e), f=-e.y, k=max(a*c-b*b,1e-4), h=clamp((b*d-a*f)/k,uTall*.1,uTall*.9), t=max(dot(vec3(0.,h,0.)-e,uSun),0.); float g=length(e+uSun*t-vec3(0.,h,0.)), w=.012+.05*t, dark=t>.01?1.-smoothstep(.055-w,.055+w,g):0.;
  dark*=sh(tSun,uSunM,Q+uSun*.03)*uDark; float foot=.34*(1.-smoothstep(.01,.15,length(e*vec3(1.,1.6,1.)))); float keep=(1.-dark)*(1.-foot); if(keep>.995) discard; o=vec4(0.,0.,0.,1.-pow(keep,.55)); }`;

/** smoke: some soft rounds of it, each rising, spreading and going */
export const SMOKE_V = `uniform mat4 uM; uniform vec3 uAt, uRight, uOver; uniform float uT, uSeed; out vec2 vQ; out float vA; out float vG; out vec3 vW;
void main(){ float i=float(gl_InstanceID), a=fract(uT/9.+i/11.+uSeed), b=uSeed*40.+i*2.4; vec2 c=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1.,gl_VertexID==2||gl_VertexID>=4?1.:-1.);
  vec3 p=uAt+vec3(0.,1.15*pow(a,.8),0.)+vec3(.62,0.,.3)*(.25+.75*a)*a*(1.+.35*sin(uT*.21+uSeed*9.))+vec3(sin(b+a*5.),0.,cos(b*1.7+a*4.))*.06*a; float r=.035+.17*a; vQ=c; vG=b; vA=.85*smoothstep(0.,.05,a)*pow(1.-a,1.25); vW=p; gl_Position=uM*vec4(p+(uRight*c.x+uOver*c.y)*r,1.); }`;
export const SMOKE_F = `in vec2 vQ; in float vA; in float vG; in vec3 vW; out vec4 o; ${SEEN} ${LIGHT} ${NOISE} ${GRADE}
void main(){ if(hid(.02)) discard; float n=ns(vec3(vQ*1.7+vG,vG)), k=vA*(1.-smoothstep(.05,1.,length(vQ)+(n-.5)*.6)); if(k<.004) discard; vec3 c=vec3(.86,.85,.84)*(uSunC*.5*sh(tSun,uSunM,vW)+round2(vW,vec3(0.,1.,0.)).rgb*1.25); o=vec4(grade(c*uEx*.6,gl_FragCoord.xy/uRes)*k,k); }`;

/** water: ripples going over it. Only what they change is drawn: a little lighter here, a little darker there, and the sun on a few of them */
export const WATER_V = `layout(location=0) in vec3 aP; uniform mat4 uM; uniform vec3 uO; uniform float uS; out vec3 vW; void main(){ vW=aP*uS+uO; gl_Position=uM*vec4(vW,1.); }`;
export const WATER_F = `in vec3 vW; out vec4 o; ${SEEN} ${LIGHT} ${NOISE} uniform vec3 uEye; uniform float uT;
/* noise, and how steep it is across and along */
vec3 nd(vec3 p){ vec3 i=floor(p), f=fract(p), u=f*f*(3.-2.*f); vec2 d=6.*f.xy*(1.-f.xy); float a=mix(h1(i),h1(i+vec3(0,0,1)),u.z), b=mix(h1(i+vec3(1,0,0)),h1(i+vec3(1,0,1)),u.z), c=mix(h1(i+vec3(0,1,0)),h1(i+vec3(0,1,1)),u.z), e=mix(h1(i+vec3(1,1,0)),h1(i+vec3(1,1,1)),u.z); return vec3(mix(mix(a,b,u.x),mix(c,e,u.x),u.y),d.x*mix(b-a,e-c,u.y),d.y*(mix(c,e,u.x)-mix(a,b,u.x))); }
/* how high the ripples are, and how steep */
vec3 high(vec2 p){ vec3 a=nd(vec3(p*2.1+vec2(uT*.16,uT*.07),uT*.22)), b=nd(vec3(p.yx*4.7-vec2(uT*.21,-uT*.12),uT*.38+5.)).xzy, c=nd(vec3(p*10.3+vec2(-uT*.3,uT*.2),uT*.6+9.)); return a*vec3(.55,1.155,1.155)+b*vec3(.3,1.41,1.41)+c*vec3(.15,1.545,1.545); }
void main(){ if(hid(.02)) discard; vec2 p=vW.xz; vec3 H=high(p); float h=H.x; vec2 g=H.yz; vec3 n=normalize(vec3(-g.x*.16,1.,-g.y*.16)), v=normalize(uEye-vW), r=reflect(-v,n), r0=reflect(-v,vec3(0.,1.,0.));
  float s=sh(tSun,uSunM,vW+vec3(0.,.02,0.)), lum=dot(uSunC,vec3(.3,.5,.2)), d=(h-.5)*.5+dot(r-r0,normalize(vec3(.3,1.,.2)))*-.4; float day=clamp(lum*.5+uAir*.2,.12,1.);
  float glint=smoothstep(.60,.70,ns(vec3(p*13.+g*1.5,uT*1.1)))*smoothstep(.55,.72,h+.12)*pow(max(dot(r,uSun),0.),3.)*s*min(lum*.5,1.);
  o=d>0.?vec4(vec3(.50,.62,.62)*d*day*.5,0.):vec4(0.,0.,0.,-d*.55); o.rgb+=vec3(1.,.93,.78)*glint*.75; }`;

/** the finished picture, as it was */
export const COPY_F = `out vec4 o; uniform sampler2D t; void main(){ o=vec4(texelFetch(t,ivec2(gl_FragCoord.xy),0).rgb,1.); }`;
/** what's alive, laid over it (out of focus, as far as the picture is there) */
export const PUT_F = `in vec2 vU; out vec4 o; uniform sampler2D v, dep; uniform vec4 uDof; uniform vec2 px; uniform float sc;
void main(){ float d=texture(dep,vU*sc).r*2.-1., z=2.*uDof.x*uDof.y/(uDof.y+uDof.x-d*(uDof.y-uDof.x)), r=min(uDof.w*abs(z-uDof.z)/z,4.*px.y); vec4 L=texelFetch(v,ivec2(gl_FragCoord.xy),0);
  /* (most of it's empty: two looks more, and it's left at that) */
  if(r>.8*px.y){ vec2 k=vec2(px.x/px.y,1.)*r; vec4 a=texture(v,vU+k*vec2(.5,.4)), b=texture(v,vU-k*vec2(.5,.4)); L+=a+b; if(L.a+L.r>0.){ L+=texture(v,vU+k*vec2(-.4,.5))+texture(v,vU+k*vec2(.4,-.5))+texture(v,vU+k*vec2(.95,-.1))+texture(v,vU-k*vec2(.95,-.1)); L/=7.; } } o=L; }`;
