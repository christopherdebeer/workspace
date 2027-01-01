/**
 * The shaders. Every stuff here (plaster, rubble, tile…) is coloured and roughened by where it is in the world, so a
 * wall runs on without a seam from one piece to the next. `LIT` lights it by three things at once: the sun, one part of
 * the sky, and one small light; drawn many times over with each of those moved, and averaged, they make the soft light
 * of a real place (render.ts). `AIR` averages the same lights at points all through the air of the place, so there's
 * that light to draw by while the view moves.
 */
export const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; precision highp sampler3D;\n';
/** a vertex, unpacked; a piece just made settles (uGrow about its foot), a block just set springs up in its cell */
const PLACE = `layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;
uniform vec3 uO; uniform float uS, uGrow, uFoot;
vec3 place(){ vec3 p=aP*uS+uO; if(uGrow!=1.){ if(int(aN.w*127.+.5)==16){ vec3 b=floor(p+.5)-vec3(0.,.5,0.); p=b+(p-b)*uGrow; } else p.y=uFoot+(p.y-uFoot)*uGrow; } return p; }`;
export const DEPTH_V = `${PLACE} uniform mat4 uM; void main(){ gl_Position=uM*vec4(place(),1.); }`;
export const DEPTH_F = `void main(){}`;
export const LIT_V = `${PLACE} uniform mat4 uM; out vec3 vW; out vec3 vN; out vec3 vC; out float vE; flat out int vMat; void main(){ vW=place(); vN=aN.xyz; vC=aC.rgb; vE=aC.a; vMat=int(aN.w*127.+.5); gl_Position=uM*vec4(vW,1.); }`;
const BACK = `vec3 back(vec2 u){ vec3 top=vec3(.50,.455,.40), low=vec3(.93,.84,.72); return mix(low,top,smoothstep(.45,1.1,u.y)); }`;
/** is a place in the light: what's off the map is (`off` 1), or, by a small light that can't see it, isn't (0); and how strong a small light is, so far round from where it faces (it's gone by the edge of its map) */
export const SHADE = `float shade(sampler2DShadow t, mat4 m, vec3 p, float off){ vec4 q=m*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5; if(q.w<=0.||any(lessThan(s,vec3(0.)))||any(greaterThan(s,vec3(1.)))) return off; return texture(t,s); } float sh(sampler2DShadow t, mat4 m, vec3 p){ return shade(t,m,p,1.); } float wide(float c){ return c*smoothstep(.31,.48,c)*1.12; }`;
/** the light in the air: at each of a grid of points, what would fall on six small cards facing ±x, ±y, ±z. The points are
 * laid out level by level on one flat picture: cards facing up the axes in its first half, down them in its second */
const GRID = `uniform ivec4 uN; uniform int uRows; vec3 point(ivec2 q, out float way){ int H=uRows*uN.z; way=q.y<H?1.:-1.; q.y=q.y%H; int l=q.x/uN.x+(q.y/uN.z)*uN.w; return l<uN.y?vec3(q.x%uN.x,l,q.y%uN.z):vec3(-1.); }
ivec2 flat2(ivec3 c, float way){ return ivec2(c.x+(c.y%uN.w)*uN.x,c.z+(c.y/uN.w)*uN.z+(way<0.?uRows*uN.z:0)); }`;
export const AIR_F = `layout(location=0) out vec4 oX; layout(location=1) out vec4 oY; layout(location=2) out vec4 oZ;
uniform vec3 uLo, uSky, uSkyC, uVP, uVN, uVC; uniform float uStep, uNear, uCap; uniform mat4 uSkyM, uVM; uniform sampler2DShadow tSky, tV; ${GRID} ${SHADE}
void main(){ float way; vec3 c=point(ivec2(gl_FragCoord.xy),way); if(c.x<0.) discard; vec3 P=uLo+(c+.5)*uStep, d=uVP-P; float r2=max(dot(d,d),1e-5), k=sh(tSky,uSkyM,P); vec3 dn=d/sqrt(r2), f=max(way*uSky,0.)*k;
  float cv=wide(-dot(uVN,dn)), lit=cv>0.&&uVC.x>0.?shade(tV,uVM,P,0.):0.; vec3 g=max(way*dn,0.)*cv*lit/(r2+uNear); float m=max(max(uVC.r,uVC.g),.0001); g=min(g,vec3(uCap/m));
  oX=vec4(uSkyC*f.x+uVC*g.x,k); oY=vec4(uSkyC*f.y+uVC*g.y,k); oZ=vec4(uSkyC*f.z+uVC*g.z,k); }`;
/** the points inside walls and ground have no light of their own: each takes it from those about it, and most from the one its card faces */
export const FILL_F = `layout(location=0) out vec4 oX; layout(location=1) out vec4 oY; layout(location=2) out vec4 oZ; uniform sampler2D tX, tY, tZ; ${GRID}
void main(){ float way; ivec2 q=ivec2(gl_FragCoord.xy); vec3 c=point(q,way); if(c.x<0.) discard; oX=texelFetch(tX,q,0); oY=texelFetch(tY,q,0); oZ=texelFetch(tZ,q,0); if(oX.a>.015) return;
  vec4 X=vec4(0.), Y=vec4(0.), Z=vec4(0.); vec3 w=vec3(0.);
  for(int i=0;i<27;i++){ ivec3 d=ivec3(i%3,(i/3)%3,i/9)-1, e=ivec3(c)+d; if(i==13||any(lessThan(e,ivec3(0)))||any(greaterThanEqual(e,uN.xyz))) continue; ivec2 p=flat2(e,way); vec4 x=texelFetch(tX,p,0); if(x.a<=.015) continue;
    vec3 D=vec3(d), g=vec3(1./dot(D,D))*mix(vec3(1.),vec3(12.),step(.5,D*way)*step(dot(D,D),1.5)); X+=x*g.x; Y+=texelFetch(tY,p,0)*g.y; Z+=texelFetch(tZ,p,0)*g.z; w+=g; }
  if(w.x>0.){ oX=X/w.x; oY=Y/w.y; oZ=Z/w.z; } }`;
/** what falls, from all round, on a face at P that looks along n: from the light in the air */
export const CARDS = `vec4 card(sampler3D t, vec3 q, float way){ vec3 N=vec3(uN.xyz); return texture(t,vec3(q.x/N.x,q.z/N.z,(q.y+(way<0.?N.y:0.))/(2.*N.y))); }
vec4 air(vec3 P, vec3 n){ vec3 q=clamp((P-uLo)/uStep,vec3(.5),vec3(uN.xyz)-.5), w=n*n; w*=step(.02,w); w/=w.x+w.y+w.z; vec4 f=vec4(0.); if(w.x>0.) f+=card(tX,q,n.x)*w.x; if(w.y>0.) f+=card(tY,q,n.y)*w.y; if(w.z>0.) f+=card(tZ,q,n.z)*w.z; return f; }`;
/** any noise that's wanted */
export const NOISE = `float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float ns(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
export const LIT_F = `
in vec3 vW; in vec3 vN; in vec3 vC; in float vE; flat in int vMat; out vec4 o;
uniform vec3 uEye, uSun, uSunC, uSky, uSkyC, uVP, uVN, uVC, uUp, uDown, uEnv, uMid; uniform float uLamp, uNear, uWide, uCap; uniform vec2 uRes; uniform mat4 uSunM, uSkyM, uVM; uniform sampler2DShadow tSun, tSky, tV;
/* (uAir: under 0, lit by this picture's own part of the sky and small light; or how much of what's known of the light in the air to go by) */
uniform float uAir, uStep; uniform vec3 uLo; uniform ivec4 uN; uniform sampler3D tX, tY, tZ;
${BACK}
${NOISE}
float fb(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*ns(p); p=p*2.03+7.1; a*=.5; } return s/.9375; }
vec3 bump(vec3 n, float h, float k){ vec3 dx=dFdx(vW), dy=dFdy(vW), r1=cross(dy,n), r2=cross(n,dx); float d=dot(dx,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2)*k; /* (no steeper than this: a joint narrower than a pixel isn't a cliff) */ g*=min(1.,.45*abs(d)/max(length(g),1e-9)); return normalize(abs(d)*n-g); }
vec2 face(vec3 n){ vec3 a=abs(n); return a.y>.7?vW.xz:a.z>a.x?vW.xy:vW.zy; }
/* the same; and again with nothing in it finer than can be drawn, for relief (k: how many times over p is; px: how much of the place a pixel takes in) */
float px; vec2 fine(vec3 p, float k){ vec2 s=vec2(0.); float a=.5; for(int i=0;i<4;i++){ float v=ns(p); s+=a*vec2(v,mix(v,.5,smoothstep(.16,.5,px*k))); p=p*2.03+7.1; k*=2.03; a*=.5; } return s/.9375; }
/* stones of no set size: how far in from the joint, and two numbers of its own */
vec3 stones(vec2 p, vec2 s){ float v=p.y/s.y+ns(vec3(p*3.,1.))*.5, r=floor(v), w=p.x/s.x+h1(vec3(r,3.,1.))*7.+ns(vec3(p*4.,5.))*.35; float c=floor(w); vec2 f=vec2(fract(w),fract(v)); return vec3(min(min(f.x,1.-f.x)*s.x,min(f.y,1.-f.y)*s.y),h1(vec3(c,r,2.)),h1(vec3(c,r,9.))); }
vec3 env(vec3 d){ float h=d.y; return uEnv*mix(vec3(1.05,.86,.66),vec3(.50,.62,.86),smoothstep(0.,.75,h))*(h<0.?.45:1.); }
${SHADE}
${CARDS}
/* open ground: dry earth, grass and pebbles; and, as it's more trodden, a lane laid with small stones */
vec3 turf(out float hi, float trod){ float b=fb(vW*.9+4.), m=fb(vW*3.1), f=fine(vW*23.,23.).y, g=.9*smoothstep(.40,.70,b+(m-.5)*.6), p=smoothstep(.62,.72,ns(vec3(vW.xz*19.,2.))); vec3 dry=vec3(.47,.385,.27)*mix(.78,1.14,m)*mix(.8,1.14,f), grass=mix(vec3(.17,.20,.075),vec3(.30,.285,.12),m)*mix(.66,1.22,f), c=mix(dry,grass,g); c=mix(c,vec3(.52,.47,.39),p*(1.-g)*.5); hi=f*.012+p*.008*(1.-g)+g*f*.02;
  if(trod>0.){ float bare=smoothstep(.12,.45,trod+(m-.5)*.5), laid=smoothstep(.42,.62,trod+(f-.5)*.45+(m-.5)*.3); c=mix(c,dry*1.04,bare); hi*=1.-.6*bare; vec3 s=stones(vW.xz+vec2(ns(vW*2.)*.2,0.),vec2(.13,.10)); float e=smoothstep(.001,.014,s.x); c=mix(c,mix(vec3(.25,.215,.15),vec3(.50,.43,.33)*mix(.72,1.14,s.y)*mix(vec3(1.05,.98,.9),vec3(.94,.98,1.02),s.z),e)*mix(.82,1.12,f),laid); hi=mix(hi,e*.008+f*.005,laid); }
  return c; }
void main(){
  px=length(fwidth(vW)); vec3 n=normalize(vN), v=normalize(uEye-vW); bool two=vMat==8||vMat==12; if(!two&&dot(n,v)<0.) n=-n;
  vec3 a=pow(vC,vec3(2.2)), em=vec3(0.), N=n; float gloss=0., thru=0., f0=.04;
  if(vMat==0){ float big=fb(vW*1.3), mid=fb(vW*5.), st=fb(vec3(vW.x*17.,vW.y*1.1,vW.z*17.)), fine=fb(vW*42.);
    a*=mix(.80,1.14,big)*mix(.9,1.08,mid)*mix(.95,1.05,fine); a=mix(a,a*vec3(.62,.58,.54),smoothstep(.52,.82,st)*.55); a=mix(a,mix(a,vec3(.62,.54,.42),.65),smoothstep(.64,.74,mid)*.2);
    a=mix(a,vec3(.34,.30,.24)*mix(.8,1.2,mid),smoothstep(.45,1.15,1.-vE+(mid-.5)*.9)*.75); n=bump(n,fine*.006+mid*.012,1.); }
  else if(vMat==1){ float f=fb(vW*24.); a*=mix(.78,1.1,f)*mix(.85,1.06,fb(vW*3.)); n=bump(n,f*.006,1.); }
  else if(vMat==2){ vec3 s=stones(face(N),vec2(.17,.1)); float e=smoothstep(.002,.018,s.x), f=fb(vW*26.); a=mix(min(vec3(.25,.21,.165),a*.75),a*mix(.62,1.22,s.y)*mix(vec3(1.06,.98,.88),vec3(.92,.97,1.03),s.z),e)*mix(.72,1.16,f); a=mix(a,vec3(.12,.15,.06),smoothstep(.6,.8,fb(vW*4.+3.))*.45); n=bump(n,e*.014*(.6+s.z)+f*.012,1.); }
  else if(vMat==3){ vec2 F=fine(vec3(vW.x*6.,vW.y*1.6,vW.z*6.),6.), G=fine(vW*17.,17.); float f=F.x, g=G.x, c=smoothstep(.52,.9,ns(vec3(vW.x*11.,vW.y*2.6,vW.z*11.)+3.));
    /* (its faces are chipped flat, more than round) */ n=normalize(n+.75*normalize(cross(dFdx(vW),dFdy(vW)))); a*=mix(.7,1.22,f)*mix(.8,1.14,g)*mix(.42,1.,vE); a*=1.-.35*c; a=mix(a,vec3(.155,.165,.075),smoothstep(.5,.9,ns(vW*3.1+9.)*.75+f*.25)*.5*smoothstep(-.1,.6,N.y+.3)); float hi=F.y*.05+G.y*.034;
    /* (earth and turf lie where it's level enough to hold them) */
    float lie=smoothstep(.70,.86,N.y+(g-.5)*.3); if(lie>0.){ float h2; vec3 e=turf(h2,0.); a=mix(a,e,lie); hi=mix(hi,h2,lie); } n=bump(n,hi,1.); }
  else if(vMat==4){ float f=fb(vW*30.); a*=mix(.72,1.16,f); a=mix(a,vec3(.16,.135,.09),smoothstep(.58,.82,fb(vW*3.3+2.))*.5); n=bump(n,f*.004,1.); a*=vE; }
  else if(vMat==5){ float f=fb(vec3(vW.x*30.,vW.y*9.,vW.z*30.)); a*=mix(.8,1.12,f); gloss=.25; }
  else if(vMat==6){ gloss=1.; f0=.09; a*=.35; if(vE<(uLamp-1.)*.34){ em=vec3(1.5,.86,.38)*mix(.35,.9,ns(vec3(vW.x*26.+vW.z*26.,vW.y*1.5,vE*9.)))*uLamp*.5; } }
  else if(vMat==7){ float cur=ns(vec3(vW.x*26.+vW.z*26.,vW.y*1.5,vE*9.)); em=a*vec3(1.7,1.15,.62)*mix(.7,1.45,cur)*(vE>.9?3.2:1.25)*uLamp*uLamp*.42; gloss=.6; f0=.06; a*=.3; }
  else if(vMat==8){ a*=vE; thru=.55; gloss=.12; }
  else if(vMat==9){ vec3 q=vec3(vW.x*1.6,vW.z*2.4,0.); float w=fb(q*1.5)*.5+fb(q*5.)*.16; n=N.y>.5?normalize(vec3(0,1,0)+vec3((fb(q*3.+1.)-.5),0.,(fb(q*3.+5.)-.5))*.16):N; a*=mix(.7,1.5,w); gloss=1.; f0=.03; }
  else if(vMat==10){ vec3 s=stones(vW.xz,vec2(.24,.17)); float e=smoothstep(.001,.011,s.x), f=fb(vW*20.); a=mix(vec3(.26,.225,.165),a*mix(.74,1.12,s.y),e)*mix(.8,1.12,f); a=mix(a,vec3(.16,.17,.075),smoothstep(.62,.8,fb(vW*2.7))*.5); n=bump(n,e*.006+f*.005,1.); }
  else if(vMat==12){ thru=.5; }
  else if(vMat==14){ float q=fract(vW.y/.024), w=max(fwidth(vW.y)/.024,.001), k=clamp(1.2-w,0.,1.); a*=mix(.78,mix(.34,1.06,smoothstep(0.,.3,q))*mix(1.,.86,q),k)*mix(.86,1.1,fb(vec3(vW.x*30.,vW.y*9.,vW.z*30.))); n=normalize(n+vec3(0.,-.5*k*(1.-q),0.)); gloss=.2; }
  else if(vMat==15){ float hi; vec3 c=turf(hi,1.-vE); if(N.y<.5){ float f=fb(vW*23.); c=mix(vec3(.21,.155,.105),vec3(.33,.26,.185),ns(vec3(vW.x*2.,vW.y*14.,vW.z*2.)))*mix(.75,1.15,f); c=mix(c,vec3(.16,.17,.07),smoothstep(-.56,-.5,vW.y)); hi=f*.012; } a=c; n=bump(n,hi,1.); }
  else if(vMat==16){ float f=fb(vW*16.); a*=mix(.86,1.08,f)*mix(.92,1.05,fb(vW*3.)); n=bump(n,f*.006,1.); }
  else if(vMat==17){ float f=fb(vW*14.), s=fb(vec3(vW.x*9.,vW.y*1.3,vW.z*9.)); a*=mix(.8,1.12,f); a=mix(a,a*vec3(.72,.86,.80),smoothstep(.5,.8,s)*.6); gloss=.3; f0=.06; n=bump(n,f*.004,1.); }
  vec3 P=vW+N*(vMat==3?.03+.04*(1.-max(dot(N,uSun),0.)):.014);
  float s=sh(tSun,uSunM,(two?vW+uSun*.02:P)), nl=dot(n,uSun); /* (what's turned from the sun can't catch it, however rough it is) */ if(!two) s*=smoothstep(-.02,.14,dot(N,uSun)); vec3 L=uSunC*s*(max(nl,0.)+thru*max(-nl,0.)*.8);
  float k=1.; if(uAir<0.){ float ns2=dot(n,uSky); k=sh(tSky,uSkyM,(two?vW+uSky*.03:P+uSky*.01)); L+=uSkyC*k*(max(ns2,0.)+thru*max(-ns2,0.)*.6);
  vec3 d=uVP-vW; float r2=dot(d,d); vec3 dn=d/sqrt(r2); float cv=wide(-dot(uVN,dn)), cr=max(dot(n,dn),0.)+thru*max(-dot(n,dn),0.)*.5; vec3 bl=uVC*cv*cr/(r2+uNear)*(cv*cr>0.&&uVC.x>0.?shade(tV,uVM,P,0.):0.); L+=bl*min(1.,uCap/max(max(bl.r,bl.g),.001)); }
  else { vec3 A=mix(uDown,uUp,n.y*.5+.5); if(uAir>0.){ vec3 at=vW+(two?n:N)*uStep*.5; vec4 f=air(at,n); if(thru>0.) f.rgb+=thru*.6*air(at,-n).rgb;
      if(vMat==18){ vec3 hi=uLo+vec3(uN.xyz)*uStep, e=max(uLo-vW,vW-hi); f=mix(f,air(vec3(hi.x,hi.y,hi.z),vec3(0.,1.,0.)),smoothstep(-.9,.3,max(e.x,e.z))); } A=mix(A,f.rgb,uAir); k=mix(1.,f.a,uAir); } L+=A; }
  vec3 c=a*L+em; if(gloss>0.){ vec3 rf=reflect(-v,n); float F=f0+(1.-f0)*pow(1.-max(dot(n,v),0.),5.); c+=F*gloss*env(rf)*mix(.55,1.,k); float sp=pow(max(dot(rf,uSun),0.),vMat==9?300.:90.);
    /* (through so long a lens the sun would catch a whole pool at once, and turn it white: it's the tops of a few ripples that do) */
    if(vMat==9) sp*=.05+.5*smoothstep(.60,.74,fb(vec3(vW.x*5.+fb(vW*1.1)*3.,1.7,vW.z*8.))); c+=uSunC*s*sp*gloss*(vMat==9?1.:.35); }
  /* (the table it all stands on, lost in the paper behind it further off) */
  if(vMat==18){ float q=length((vW-uMid).xz)/uWide; vec3 b=back(gl_FragCoord.xy/uRes)*uEnv; float lum=dot(L,vec3(.3,.5,.2)), open=dot(uSunC*max(uSun.y,0.),vec3(.3,.5,.2)); c=mix(b*mix(.42,1.,clamp(lum/max(open*.9+.35,.05),0.,1.)),b,smoothstep(.55,1.,q)); }
  o=vec4(c,1.); }`;
export const FULL_V = `out vec2 vU; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vU=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;
export const BACK_F = `in vec2 vU; out vec4 o; uniform vec3 uB; ${BACK} void main(){ o=vec4(back(vU)*uB,1.); }`;
/** one more picture into the average */
export const MIX_F = `in vec2 vU; out vec4 o; uniform sampler2D t, p; uniform float k; void main(){ ivec2 q=ivec2(gl_FragCoord.xy); o=vec4(mix(texelFetch(p,q,0).rgb,min(texelFetch(t,q,0).rgb,vec3(6.)),k),1.); }`;
const AT = `in vec2 vU; out vec4 o; uniform sampler2D t, m; uniform float k, ex, em, sc; uniform vec2 px;
/* (the picture drawn while it moves is sharp all through: it's put out of focus here, as far as the lens does it. uDof: near, far, where it's in focus, how wide) */
uniform sampler2D dep; uniform vec4 uDof;
vec3 soft(vec2 u){ float d=texture(dep,u*sc).r; if(d>.99999) return texture(m,u*sc).rgb; d=d*2.-1.; float z=2.*uDof.x*uDof.y/(uDof.y+uDof.x-d*(uDof.y-uDof.x)), r=uDof.w*abs(z-uDof.z)/z; if(r<.8*px.y) return texture(m,u*sc).rgb; vec3 c=vec3(0.); for(int i=0;i<9;i++){ float q=sqrt((float(i)+.5)/9.)*r, a=float(i)*2.39996; c+=texture(m,clamp(u+vec2(cos(a)*px.x/px.y,sin(a))*q,vec2(0.),vec2(.999))*sc).rgb; } return c/9.; }
vec3 at(vec2 u){ u=clamp(u,vec2(0.),vec2(.9999)); return mix((k<1.?soft(u):vec3(0.))*em,texelFetch(t,ivec2(u/px),0).rgb*ex,k); }`;
/** the bright parts of it, small; and those, spread */
export const BRIGHT_F = `${AT} void main(){ vec3 c=vec3(0.); for(int i=0;i<16;i++) c+=min(at(vU+(vec2(float(i&3),float(i>>2))-1.5)*px),vec3(8.)); c/=16.; float l=max(c.r,max(c.g,c.b)); o=vec4(c*max(l-1.9,0.)/max(l,.01),1.); }`;
export const BLUR_F = `in vec2 vU; out vec4 o; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); float s=0.; for(int i=-7;i<=7;i++){ float g=exp(-float(i*i)/18.); c+=texture(t,vU+d*float(i)).rgb*g; s+=g; } o=vec4(c/s,1.); }`;
/** light, as film shows it: its curve, a little colour taken out, and the corners of the picture a little darker */
export const GRADE = `float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 grade(vec3 c, vec2 u){ float y=dot(c,vec3(.25,.65,.1)), z=film(vec3(y)).x; c=clamp(mix(film(c),c*z/max(y,1e-4),.35),0.,1.); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,.84); c=mix(c,c*vec3(1.03,1.,.95),.8); vec2 q=u-.5; return c*(1.-.42*dot(q,q)); }`;
/** what's shown: the average, over the picture drawn while it moved (each as bright as its own hour shows it); bright things glow a little; the film's curve */
export const SHOW_F = `${AT} uniform sampler2D g;
${GRADE}
void main(){ vec3 c=grade(at(vU)*.6+texture(g,vU).rgb*.3,vU); o=vec4(c+(h(vU*971.)-.5)*.012,1.); }`;
/** the block to come, or to go: a faint box over the picture */
export const GHOST_V = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aQ; uniform mat4 uM; uniform vec3 uO; out vec3 vQ; out vec3 vP; void main(){ vP=aP; vQ=aQ; gl_Position=uM*vec4(uO+aP*.5,1.); }`;
export const GHOST_F = `in vec3 vQ; in vec3 vP; out vec4 o; uniform vec4 uC; uniform vec3 uZ; uniform vec2 uPx; uniform sampler2D dep;
void main(){ vec3 q=(1.-abs(vP))*uZ*.5; float a=vQ.x!=0.?min(q.y,q.z):vQ.y!=0.?min(q.x,q.z):min(q.x,q.y), e=1.-smoothstep(.02,.035,a); /* (what's behind something shows faintly through it) */ float back=gl_FragCoord.z>texture(dep,gl_FragCoord.xy*uPx).r+2e-4?.3:1.; o=vec4(uC.rgb*(vQ.y>0.?1.06:vQ.x!=0.?.94:.86),1.)*uC.a*back*mix(.5,1.,e); }`;
