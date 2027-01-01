/**
 * The shaders. Every stuff here (plaster, rubble, tile…) is coloured and roughened by where it is in the world, so a
 * wall runs on without a seam from one piece to the next. `LIT` lights it by three things at once: the sun, one part of
 * the sky, and one small light; drawn many times over with each of those moved, and averaged, they make the soft light
 * of a real place (render.ts).
 */
export const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;\n';
/** a vertex, unpacked; a piece just made settles (uGrow about its foot), a block just set springs up in its cell */
const PLACE = `layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;
uniform vec3 uO; uniform float uS, uGrow, uFoot;
vec3 place(){ vec3 p=aP*uS+uO; if(uGrow!=1.){ if(int(aN.w*127.+.5)==16){ vec3 b=floor(p+.5)-vec3(0.,.5,0.); p=b+(p-b)*uGrow; } else p.y=uFoot+(p.y-uFoot)*uGrow; } return p; }`;
export const DEPTH_V = `${PLACE} uniform mat4 uM; void main(){ gl_Position=uM*vec4(place(),1.); }`;
export const DEPTH_F = `void main(){}`;
export const LIT_V = `${PLACE} uniform mat4 uM; out vec3 vW; out vec3 vN; out vec3 vC; out float vE; flat out int vMat; void main(){ vW=place(); vN=aN.xyz; vC=aC.rgb; vE=aC.a; vMat=int(aN.w*127.+.5); gl_Position=uM*vec4(vW,1.); }`;
const BACK = `vec3 back(vec2 u){ vec3 top=vec3(.50,.455,.40), low=vec3(.93,.84,.72); return mix(low,top,smoothstep(.45,1.1,u.y)); }`;
export const LIT_F = `
in vec3 vW; in vec3 vN; in vec3 vC; in float vE; flat in int vMat; out vec4 o;
uniform vec3 uEye, uSun, uSunC, uSky, uSkyC, uVP, uVN, uVC, uUp, uDown, uEnv, uMid; uniform float uLamp, uNear, uWide, uCap; uniform vec2 uRes; uniform mat4 uSunM, uSkyM, uVM; uniform sampler2DShadow tSun, tSky, tV;
${BACK}
float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float ns(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*ns(p); p=p*2.03+7.1; a*=.5; } return s/.9375; }
vec3 bump(vec3 n, float h, float k){ vec3 dx=dFdx(vW), dy=dFdy(vW), r1=cross(dy,n), r2=cross(n,dx); float d=dot(dx,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2)*k; return normalize(abs(d)*n-g); }
vec2 face(vec3 n){ vec3 a=abs(n); return a.y>.7?vW.xz:a.z>a.x?vW.xy:vW.zy; }
/* stones of no set size: how far in from the joint, and two numbers of its own */
vec3 stones(vec2 p, vec2 s){ float v=p.y/s.y+ns(vec3(p*3.,1.))*.5, r=floor(v), w=p.x/s.x+h1(vec3(r,3.,1.))*7.+ns(vec3(p*4.,5.))*.35; float c=floor(w); vec2 f=vec2(fract(w),fract(v)); return vec3(min(min(f.x,1.-f.x)*s.x,min(f.y,1.-f.y)*s.y),h1(vec3(c,r,2.)),h1(vec3(c,r,9.))); }
vec3 env(vec3 d){ float h=d.y; return uEnv*mix(vec3(1.05,.86,.66),vec3(.50,.62,.86),smoothstep(0.,.75,h))*(h<0.?.45:1.); }
float sh(sampler2DShadow t, mat4 m, vec3 p){ vec4 q=m*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5; if(q.w<=0.||any(lessThan(s,vec3(0.)))||any(greaterThan(s,vec3(1.)))) return 1.; return texture(t,s); }
void main(){
  vec3 n=normalize(vN), v=normalize(uEye-vW); bool two=vMat==8||vMat==12; if(!two&&dot(n,v)<0.) n=-n;
  vec3 a=pow(vC,vec3(2.2)), em=vec3(0.), N=n; float gloss=0., thru=0., f0=.04;
  if(vMat==0){ float big=fb(vW*1.3), mid=fb(vW*5.), st=fb(vec3(vW.x*17.,vW.y*1.1,vW.z*17.)), fine=fb(vW*42.);
    a*=mix(.80,1.14,big)*mix(.9,1.08,mid)*mix(.95,1.05,fine); a=mix(a,a*vec3(.62,.58,.54),smoothstep(.52,.82,st)*.55); a=mix(a,mix(a,vec3(.62,.54,.42),.65),smoothstep(.64,.74,mid)*.2);
    a=mix(a,vec3(.34,.30,.24)*mix(.8,1.2,mid),smoothstep(.45,1.15,1.-vE+(mid-.5)*.9)*.75); n=bump(n,fine*.006+mid*.012,1.); }
  else if(vMat==1){ float f=fb(vW*24.); a*=mix(.78,1.1,f)*mix(.85,1.06,fb(vW*3.)); n=bump(n,f*.006,1.); }
  else if(vMat==2){ vec3 s=stones(face(N),vec2(.17,.1)); float e=smoothstep(.002,.018,s.x), f=fb(vW*26.); a=mix(vec3(.25,.21,.165),a*mix(.62,1.22,s.y)*mix(vec3(1.06,.98,.88),vec3(.92,.97,1.03),s.z),e)*mix(.72,1.16,f); a=mix(a,vec3(.12,.15,.06),smoothstep(.6,.8,fb(vW*4.+3.))*.45); n=bump(n,e*.014*(.6+s.z)+f*.012,1.); }
  else if(vMat==3){ float f=fb(vec3(vW.x*6.,vW.y*1.6,vW.z*6.)), g=fb(vW*17.), c=smoothstep(.55,.8,fb(vec3(vW.x*9.,vW.y*2.2,vW.z*9.)+3.)); a*=mix(.5,1.35,f)*mix(.72,1.2,g); a*=1.-.55*c; a=mix(a,vec3(.13,.145,.06),smoothstep(.56,.76,fb(vW*2.2+9.))*.5*smoothstep(-.1,.6,N.y+.3)); n=bump(n,f*.09+g*.03-c*.03,1.); }
  else if(vMat==4){ float f=fb(vW*30.); a*=mix(.72,1.16,f); a=mix(a,vec3(.16,.135,.09),smoothstep(.58,.82,fb(vW*3.3+2.))*.5); n=bump(n,f*.004,1.); a*=vE; }
  else if(vMat==5){ float f=fb(vec3(vW.x*30.,vW.y*9.,vW.z*30.)); a*=mix(.8,1.12,f); gloss=.25; }
  else if(vMat==6){ gloss=1.; f0=.09; a*=.35; if(vE<(uLamp-1.)*.34){ em=vec3(1.5,.86,.38)*mix(.35,.9,ns(vec3(vW.x*26.+vW.z*26.,vW.y*1.5,vE*9.)))*uLamp*.5; } }
  else if(vMat==7){ float cur=ns(vec3(vW.x*26.+vW.z*26.,vW.y*1.5,vE*9.)); em=a*vec3(1.7,1.15,.62)*mix(.7,1.45,cur)*(vE>.9?3.2:1.25)*uLamp*uLamp*.42; gloss=.6; f0=.06; a*=.3; }
  else if(vMat==8){ a*=vE; thru=.55; gloss=.12; }
  else if(vMat==9){ vec3 q=vec3(vW.x*1.6,vW.z*2.4,0.); float w=fb(q*1.5)*.5+fb(q*5.)*.16; n=N.y>.5?normalize(vec3(0,1,0)+vec3((fb(q*3.+1.)-.5),0.,(fb(q*3.+5.)-.5))*.16):N; a*=mix(.7,1.5,w); gloss=1.; f0=.03; }
  else if(vMat==10){ vec3 s=stones(vW.xz,vec2(.24,.17)); float e=smoothstep(.001,.011,s.x), f=fb(vW*20.); a=mix(vec3(.26,.225,.165),a*mix(.74,1.12,s.y),e)*mix(.8,1.12,f); a=mix(a,vec3(.16,.17,.075),smoothstep(.62,.8,fb(vW*2.7))*.5); n=bump(n,e*.006+f*.005,1.); }
  else if(vMat==12){ thru=.5; }
  else if(vMat==14){ float q=fract(vW.y/.024), w=max(fwidth(vW.y)/.024,.001), k=clamp(1.2-w,0.,1.); a*=mix(.78,mix(.34,1.06,smoothstep(0.,.3,q))*mix(1.,.86,q),k)*mix(.86,1.1,fb(vec3(vW.x*30.,vW.y*9.,vW.z*30.))); n=normalize(n+vec3(0.,-.5*k*(1.-q),0.)); gloss=.2; }
  else if(vMat==15){ float b=fb(vW*.9+4.), m=fb(vW*3.1), f=fb(vW*23.), g=smoothstep(.44,.62,b+(m-.5)*.5), p=smoothstep(.62,.72,ns(vec3(vW.xz*19.,2.))); vec3 dry=vec3(.47,.385,.27)*mix(.78,1.14,m)*mix(.8,1.14,f), grass=mix(vec3(.17,.20,.075),vec3(.30,.285,.12),m)*mix(.66,1.22,f); a=mix(dry,grass,g); a=mix(a,vec3(.52,.47,.39),p*(1.-g)*.5); if(N.y<.5){ a=mix(vec3(.21,.155,.105),vec3(.33,.26,.185),ns(vec3(vW.x*2.,vW.y*14.,vW.z*2.)))*mix(.75,1.15,f); a=mix(a,vec3(.16,.17,.07),smoothstep(-.56,-.5,vW.y)); } n=bump(n,f*.012+p*.008*(1.-g)+g*f*.02,1.); }
  else if(vMat==16){ float f=fb(vW*16.); a*=mix(.86,1.08,f)*mix(.92,1.05,fb(vW*3.)); n=bump(n,f*.006,1.); }
  else if(vMat==17){ float f=fb(vW*14.), s=fb(vec3(vW.x*9.,vW.y*1.3,vW.z*9.)); a*=mix(.8,1.12,f); a=mix(a,a*vec3(.72,.86,.80),smoothstep(.5,.8,s)*.6); gloss=.3; f0=.06; n=bump(n,f*.004,1.); }
  vec3 P=vW+N*.014;
  float s=sh(tSun,uSunM,(two?vW+uSun*.02:P)), nl=dot(n,uSun); vec3 L=uSunC*s*(max(nl,0.)+thru*max(-nl,0.)*.8);
  float ns2=dot(n,uSky), k=sh(tSky,uSkyM,(two?vW+uSky*.03:P+uSky*.01)); L+=uSkyC*k*(max(ns2,0.)+thru*max(-ns2,0.)*.6);
  vec3 d=uVP-vW; float r2=dot(d,d); vec3 dn=d/sqrt(r2); float cv=max(-dot(uVN,dn),0.), cr=max(dot(n,dn),0.)+thru*max(-dot(n,dn),0.)*.5; vec3 bl=uVC*cv*cr/(r2+uNear)*(cv*cr>0.&&uVC.x>0.?sh(tV,uVM,P):0.); L+=bl*min(1.,uCap/max(max(bl.r,bl.g),.001));
  L+=vec3(.05,.045,.04)*(uUp.b+.02)+mix(uDown,uUp,n.y*.5+.5)*mix(.55,1.,k);
  vec3 c=a*L+em; if(gloss>0.){ vec3 rf=reflect(-v,n); float F=f0+(1.-f0)*pow(1.-max(dot(n,v),0.),5.); c+=F*gloss*env(rf)*mix(.55,1.,k); float sp=pow(max(dot(rf,uSun),0.),vMat==9?300.:90.); c+=uSunC*s*sp*gloss*(vMat==9?1.2:.35); }
  /* (the table it all stands on, lost in the paper behind it further off) */
  if(vMat==18){ float q=length((vW-uMid).xz)/uWide; vec3 b=back(gl_FragCoord.xy/uRes)*uEnv; float lum=dot(L,vec3(.3,.5,.2)), open=dot(uSunC*max(uSun.y,0.),vec3(.3,.5,.2)); c=mix(b*mix(.42,1.,clamp(lum/max(open*.9+.35,.05),0.,1.)),b,smoothstep(.55,1.,q)); }
  o=vec4(c,1.); }`;
export const FULL_V = `out vec2 vU; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vU=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;
export const BACK_F = `in vec2 vU; out vec4 o; uniform vec3 uB; ${BACK} void main(){ o=vec4(back(vU)*uB,1.); }`;
/** one more picture into the average */
export const MIX_F = `in vec2 vU; out vec4 o; uniform sampler2D t, p; uniform float k; void main(){ ivec2 q=ivec2(gl_FragCoord.xy); o=vec4(mix(texelFetch(p,q,0).rgb,min(texelFetch(t,q,0).rgb,vec3(6.)),k),1.); }`;
const AT = `in vec2 vU; out vec4 o; uniform sampler2D t, m; uniform float k, ex, sc; uniform vec2 px;
vec3 at(vec2 u){ u=clamp(u,vec2(0.),vec2(.9999)); return mix(texture(m,u*sc).rgb,texelFetch(t,ivec2(u/px),0).rgb,k); }`;
/** the bright parts of it, small; and those, spread */
export const BRIGHT_F = `${AT} void main(){ vec3 c=vec3(0.); for(int i=0;i<16;i++) c+=min(at(vU+(vec2(float(i&3),float(i>>2))-1.5)*px),vec3(8.)); c*=ex/16.; float l=max(c.r,max(c.g,c.b)); o=vec4(c*max(l-1.9,0.)/max(l,.01),1.); }`;
export const BLUR_F = `in vec2 vU; out vec4 o; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); float s=0.; for(int i=-7;i<=7;i++){ float g=exp(-float(i*i)/18.); c+=texture(t,vU+d*float(i)).rgb*g; s+=g; } o=vec4(c/s,1.); }`;
/** what's shown: the average, over the picture drawn while it moved; bright things glow a little; the film's curve */
export const SHOW_F = `${AT} uniform sampler2D g;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=at(vU)*.6*ex+texture(g,vU).rgb*.3;
  float y=dot(c,vec3(.25,.65,.1)), z=film(vec3(y)).x; c=clamp(mix(film(c),c*z/max(y,1e-4),.35),0.,1.); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.04); c=mix(c,c*vec3(1.03,1.,.95),.8); vec2 q=vU-.5; c*=1.-.42*dot(q,q); o=vec4(c+(h(vU*971.)-.5)*.012,1.); }`;
/** the block to come, or to go: a faint box over the picture */
export const GHOST_V = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aQ; uniform mat4 uM; uniform vec3 uO; out vec3 vQ; out vec3 vP; void main(){ vP=aP; vQ=aQ; gl_Position=uM*vec4(uO+aP*.5,1.); }`;
export const GHOST_F = `in vec3 vQ; in vec3 vP; out vec4 o; uniform vec4 uC; void main(){ vec3 q=abs(vP); float a=vQ.x!=0.?max(q.y,q.z):vQ.y!=0.?max(q.x,q.z):max(q.x,q.y), e=smoothstep(.93,.96,a); o=vec4(uC.rgb*(vQ.y>0.?1.06:vQ.x!=0.?.94:.86),1.)*uC.a*mix(.5,1.,e); }`;
