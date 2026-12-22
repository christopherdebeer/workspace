import { blueOcelli, otherWings } from './markings';
const header = `#version 300 es
precision highp float;
precision highp int;
`;
const uniforms = `
#ifndef IN_MEADOW
uniform mat4 uVP,uLightVP;
uniform vec3 uEye;
uniform float uTime,uShadowPass;
const vec3 sun=vec3(-.385,-.505,.772);
#endif
uniform vec3 uDirection,uRight;
uniform float uSpecies;
uniform vec4 uPose[5];
uniform float uLift;
#ifdef IN_MEADOW
uniform sampler2D uFeet;uniform int uContactRow;
#endif
// (how solid it is drawn, fading in; a bee's wings: where in their stroke, and how much of them this draw is)
uniform float uFade,uBeat,uWingShare,uHairWidth;
void insectFrame(out mat3 basis,out vec3 origin){
#ifdef IN_MEADOW
  vec4 a=uPose[0],b=uPose[1],c=uPose[2],pl=uPose[3];
  vec2 lean=c.xy+swayTilt(pl,a.z)*.9*b.z;
  lean*=min(1.,.8/max(length(lean),.0001));
  vec3 n=vec3(lean,sqrt(1.-dot(lean,lean))),f=vec3(cos(a.w),sin(a.w),0.);
  f=normalize(f-n*dot(f,n));basis=mat3(f,cross(n,f),n)*b.w;
  origin=a.xyz+sway(pl,a.z)*b.z-n*mix(.22*b.w,uLift,b.z);
#else
  basis=mat3(1.);origin=vec3(0);
#endif
}
mat3 headPose(){
  float nod=.085*sin(uTime*2.65)+.026*sin(uTime*5.3);
#ifdef IN_MEADOW
  nod*=uPose[4].x;
#endif
  float c=cos(nod),s=sin(nod);return mat3(c,0,-s,0,1,0,s,0,c);
}
// (where a bee's or a fly's head is hinged; where its wings are, and how far forward they swing to fly)
uniform vec3 uNeck;uniform vec4 uHinge;
// (which it is, as in species.ts: 0 the blue, 1 the honeybee, 2 the white, 3 the copper, 4 the bumblebee, 5 the hoverfly;
// isBee: built as a bee, any of 1, 4 and 5)
bool isBumble(){return uSpecies>3.5&&uSpecies<4.5;}
bool isHover(){return uSpecies>4.5;}
bool isBee(){return uSpecies>.5&&uSpecies<1.5||uSpecies>3.5;}
bool isWhite(){return uSpecies>1.5&&uSpecies<2.5;}
bool isCopper(){return uSpecies>2.5&&uSpecies<3.5;}
`;
const lighting = `
#ifndef IN_MEADOW
uniform highp sampler2DShadow uDepth;
#endif
float hash(vec2 p) { vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z); }
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
#ifndef IN_MEADOW
float visibility(vec3 p,vec3 n){
  vec4 sc=uLightVP*vec4(p+n*.002,1);vec3 q=sc.xyz/sc.w*.5+.5;
  if(any(greaterThan(abs(q.xy-.5),vec2(.497))))return 1.;
  float sum=0.;vec2 px=1./vec2(textureSize(uDepth,0));
  for(int i=0;i<8;i++){float a=float(i)*2.39996,r=sqrt(float(i)+.5)*1.4;sum+=texture(uDepth,vec3(q.xy+vec2(cos(a),sin(a))*px*r,q.z-.00034));}
  return sum*.125;
}
vec3 lit(vec3 base,vec3 n,vec3 p,float sheen,float transmission){
  vec3 v=normalize(uEye-p),h=normalize(sun+v);
  float direct=max(0.,dot(n,sun)),sky=.5+.5*n.z,shade=visibility(p,n);
  vec3 fill=mix(vec3(.43,.44,.32),vec3(.65,.72,.81),sky);
  vec3 c=base*(fill+vec3(.48,.43,.31)*direct*shade+vec3(.25,.2,.105)*transmission*max(0.,-dot(n,sun))*shade);
  c+=vec3(1.,.92,.74)*sheen*shade*pow(max(0.,dot(n,h)),36.);
  return c;
}
#else
vec3 lit(vec3 base,vec3 n,vec3 p,float sheen,float transmission){
  return tonemap(shade(pow(clamp(base,0.,1.),vec3(2.2)),n,p,sheen,transmission));
}
#endif
`;
const solidVS = `
layout(location=0) in vec3 aCorner;
layout(location=1) in vec4 aCentre;
layout(location=2) in vec4 aX;
layout(location=3) in vec4 aY;
layout(location=4) in vec4 aZ;
flat out vec3 centre,bx,by,bz;
flat out float material,shaft;
out vec3 proxy;
void main(){
  centre=aCentre.xyz;material=aCentre.w;shaft=aX.w;bx=aX.xyz;by=aY.xyz;bz=aZ.xyz;
  if(isBee() && aY.w<.5 && (material==8.||material==2.||material==4.||material==5.||material==15.||material==16.||material==18.)){
    mat3 pose=headPose();centre=uNeck+pose*(centre-uNeck);bx=pose*bx;by=pose*by;bz=pose*bz;
  }
  mat3 basis;vec3 origin;insectFrame(basis,origin);
#ifdef IN_MEADOW
  float leg=aY.w;
  if(leg>.5){
    float side=leg>3.5?1.:-1.,pair=mod(leg-1.,3.),attached=uPose[1].z;
    float lower=1.-smoothstep(.008,.22,centre.z);
    vec3 delta=vec3(-.085*(.7+pair*.3),-.097*side,.10)*(1.-attached)
      + vec3(.026*sin(uPose[2].z+pair*3.14159+side*1.57),0,.014*max(0.,cos(uPose[2].z+pair*3.14159+side*1.57)))*attached;
    if(uContactRow>=0){
      vec4 contact=texelFetch(uFeet,ivec2(int(leg)-1,uContactRow),0);
      delta+=(2.*contact.xyz-1.)*contact.w*attached;
    }
    if(shaft>0.){
      float radius=length(bx);vec3 along=normalize(bz),a=centre-along*shaft*radius,b=centre+along*shaft*radius;
      a+=delta*(1.-smoothstep(.008,.22,a.z));b+=delta*(1.-smoothstep(.008,.22,b.z));centre=(a+b)*.5;
      vec3 axis=normalize(b-a),across=normalize(cross(axis,abs(axis.z)>.94?vec3(0,1,0):vec3(0,0,1)));
      shaft=.5*length(b-a)/radius;bx=across*radius;by=cross(axis,across)*radius;bz=axis*(1.+shaft)*radius;
    }else{centre+=lower*delta;}
  }
#endif
  centre=origin+basis*centre;bx=basis*bx;by=basis*by;bz=basis*bz;
  proxy=centre+mat3(bx,by,bz)*(aCorner*1.015);
  gl_Position=uVP*vec4(proxy,1.);
}`;
const solidFS = `
flat in vec3 centre,bx,by,bz;flat in float material,shaft;in vec3 proxy;
out vec4 color;
vec3 toLocal(vec3 p){return vec3(dot(p,bx)/dot(bx,bx),dot(p,by)/dot(by,by),dot(p,bz)/dot(bz,bz));}
// Sphere and capsule distances in uniformly scaled marching coordinates. The abdomen has shallow annular grooves.
float distanceAt(vec3 p){
  p.z-=clamp(p.z,-shaft,shaft);
  float d=length(p)-1.;
  if(material==6. || material==0.){
    float t=clamp((p.x+1.)*.5,0.,1.),gate=smoothstep(.02,.15,t)*(1.-smoothstep(.85,.99,t));
    float ridge=pow(max(0.,cos((t*(isHover()?4.6:7.)+.04)*6.28318)),isHover()?18.:6.);
    d+=gate*(isBumble()?0.:isHover()?.03:material==6.?.041:.026)*ridge+.075*(1.-smoothstep(.02,.55,t))*(1.-p.x*p.x);
  }
  if(material==2. && isBee() && !isHover())d+=.20*max(-p.z,0.)*(1.-p.z*p.z);
  return d;
}
vec3 localGradient(vec3 p){float e=.0012;vec2 o=vec2(e,0);return vec3(distanceAt(p+o.xyy)-distanceAt(p-o.xyy),distanceAt(p+o.yxy)-distanceAt(p-o.yxy),distanceAt(p+o.yyx)-distanceAt(p-o.yyx));}
void main(){
  vec3 ray=uShadowPass>.5?uDirection:normalize(proxy-uEye);
  vec3 start=toLocal(proxy-centre),dir=toLocal(ray);start.z*=1.+shaft;dir.z*=1.+shaft;
  float rate=length(dir);dir/=rate;
  float travel=0.;bool found=false;vec3 p=start;
  for(int i=0;i<52;i++){p=start+dir*travel;float d=distanceAt(p);
    if(d<.0009){found=true;break;}
    travel+=d*((material==6.||material==0.)?.72:1.);
    if(abs(p.x)>1.04||abs(p.y)>1.04||abs(p.z)>1.04+shaft)break;
  }
  if(!found)discard;
  vec3 world=proxy+ray*(travel/rate);
  vec4 projected=uVP*vec4(world,1.);gl_FragDepth=projected.z/projected.w*.5+.5;
  if(uShadowPass>.5){color=vec4(1);return;}
  vec3 g=localGradient(p);g.z*=1.+shaft;
  vec3 n=normalize(bx*g.x/dot(bx,bx)+by*g.y/dot(by,by)+bz*g.z/dot(bz,bz));
  float a=atan(p.z,p.y),t=(1.-p.x)*.5,grain=noise2(vec2(a*48.,p.x*95.)),gloss=.025;
  vec3 c=vec3(.16,.115,.082);
  if(material==0.){c=mix(isCopper()?vec3(.20,.18,.15):isWhite()?vec3(.31,.31,.30):vec3(.18,.19,.22),isCopper()?vec3(.52,.46,.36):isWhite()?vec3(.66,.66,.62):vec3(.38,.39,.4),smoothstep(.77,.96,fract(6.8*t+.08*cos(a))));}
  if(material==1.){c=isCopper()?mix(vec3(.18,.155,.12),vec3(.48,.42,.32),grain*.77):isWhite()?mix(vec3(.19,.19,.18),vec3(.56,.57,.55),grain*.77):mix(vec3(.15,.17,.22),vec3(.40,.46,.55),grain*.77);}
  if(material==2.){
    vec2 st=vec2(atan(p.y,p.x)*14.,asin(clamp(p.z,-1.,1.))*15.);st.x+=mod(floor(st.y),2.)*.5;
    vec2 facetUV=fract(st)-.5;
    float cell=max(abs(facetUV.x)*.866+abs(facetUV.y)*.5,abs(facetUV.y)),facet=1.-smoothstep(.36,.49,cell);
    float detail=1.-smoothstep(.22,.85,length(fwidth(st)));facet=mix(.78,facet,detail);
    vec3 meridian=cross(n,normalize(bz));if(length(meridian)>.001)
      n=normalize(n+.055*detail*(normalize(meridian)*facetUV.x+cross(n,normalize(meridian))*facetUV.y));
    c=mix(vec3(.062,.047,.039),vec3(.129,.095,.071),facet);gloss=.19;
    if(isWhite())c=mix(vec3(.24,.26,.17),vec3(.45,.48,.35),facet)*(.55+.6*smoothstep(.25,.5,noise2(p.xz*9.)));
    if(isHover()){
      // (brick red, darker below; a line of light runs over them)
      c=mix(vec3(.19,.075,.045),vec3(.38,.165,.09),facet)*(.72+.36*smoothstep(-.6,.7,p.z));gloss=.3;
    }
    vec3 refl=reflect(normalize(world-uEye),n);
    float skyGlint=smoothstep(.16,.96,refl.z)*(.55+.45*noise2(refl.xy*3.));
    c+=vec3(.22,.245,.25)*skyGlint+vec3(.07,.08,.095)*pow(1.-abs(dot(n,normalize(uEye-world))),2.5);
  }
  if(material==3.) c=mix(vec3(.38,.40,.39),vec3(.74,.76,.69),.36+.27*sin(p.z*14.));
  if(material==14.)c=vec3(.70,.74,.71);
  if(material==4.) c=mix(vec3(.12,.10,.083),vec3(.46,.40,.31),.45*step(.80,fract(p.z*2.7)));
  if(material==5.) c=vec3(.20,.085,.046);
  if(material==6.){
    float phase=fract(t*5.85+.105*cos(a)+.022*(grain-.5));
    float amber=(1.-smoothstep(.35,.76,t))*smoothstep(.09,.34,phase)*(1.-smoothstep(.48,.88,phase));
    c=mix(vec3(.155,.103,.068),vec3(.615,.345,.113),amber*.88+.07);
    float pile=1.-smoothstep(.08,.28,min(phase,1.-phase));
    c=mix(c,vec3(.70,.61,.45),pile*(.49+.28*grain));
    c*=.86+.17*grain+.10*max(0.,p.z);gloss=.135*(1.-pile*.7);
    if(isBumble()){
      // (what shows between its hairs: skin as dark, or as pale, as they are)
      c=vec3(.085,.074,.066);
      c=mix(c,vec3(.55,.40,.13),smoothstep(.17,.21,t)*smoothstep(.42,.38,t));
      c=mix(c,vec3(.60,.57,.50),smoothstep(.68,.73,t));c*=.8+.3*grain;gloss=.03;
    }
    if(isHover()){
      // (black, glossy: two yellow spots, then two yellow bands notched behind, each plate's hind edge yellow)
      float across=p.y/max(.12,sqrt(max(0.,1.-p.x*p.x))),ay=abs(across),sg=t*4.6-.05*across*across,i=floor(sg),f=fract(sg);
      float notch=.10*smoothstep(.45,.0,ay),soft=.035;
      float band=smoothstep(.20-soft,.20+soft,f-.05*ay*ay)*(1.-smoothstep(.60-notch-soft,.60-notch+soft,f));
      if(i<.5)band=0.;
      if(i>.5&&i<1.5)band*=smoothstep(.09,.17,ay);
      if(i>3.5)band*=smoothstep(.35,.5,ay);
      float rim=i>.5?smoothstep(.93,.965,f)*.75:0.;
      vec3 yellow=mix(vec3(.80,.53,.09),vec3(.93,.70,.17),grain);
      c=mix(vec3(.082,.066,.050),yellow,max(band,rim));
      c=mix(c,vec3(.72,.62,.36)*(.9+.2*grain),smoothstep(-.05,-.35,p.z)*.8);
      gloss=.22;
    }
  }
  if(material==7.){
    c=mix(vec3(.26,.174,.091),vec3(.46,.33,.172),grain);
    if(isBumble())c=mix(vec3(.082,.072,.064),vec3(.55,.40,.13),smoothstep(.38,.46,p.x)*step(-.45,p.z))*(.8+.3*grain);
    if(isHover()){
      // (bronze, polished, with dull stripes along it and dusty yellow sides)
      float stripes=smoothstep(.10,.04,abs(abs(p.y)-.26))*smoothstep(-.85,-.2,p.x);
      c=mix(vec3(.155,.135,.062),vec3(.235,.205,.095),grain);c=mix(c,vec3(.36,.335,.22),stripes*.45);
      c=mix(c,vec3(.52,.45,.24)*(.8+.35*grain),smoothstep(.62,.88,abs(p.y))*smoothstep(-.7,.1,p.z+.35));gloss=.24;
    }
  }
  if(material==8.) c=isHover()?mix(vec3(.40,.34,.16),vec3(.60,.52,.27),grain):isBumble()?vec3(.082,.072,.064)*(.8+.4*grain):mix(vec3(.145,.125,.084),vec3(.32,.272,.18),grain*.7);
  if(material==15.){c=mix(vec3(.14,.112,.074),vec3(.32,.238,.138),grain*.75);gloss=.08;if(isBumble())c=vec3(.10,.086,.075);if(isHover()){c=mix(vec3(.76,.56,.17),vec3(.90,.73,.33),grain);gloss=.14;}}
  if(material==16.){c=vec3(.10,.08,.06);gloss=.2;}
  if(material==17.){c=mix(vec3(.74,.53,.12),vec3(.89,.70,.25),grain);gloss=.16;}
  if(material==18.){c=mix(vec3(.36,.20,.09),vec3(.55,.33,.14),grain);gloss=.08;}
  if(material==9.) {c=vec3(.295,.181,.09)*(.90+.12*grain+.09*smoothstep(.65,.98,abs(p.z)/(shaft+1.)));gloss=.062;
    if(isBumble())c=vec3(.115,.090,.070)*(.9+.2*grain);if(isHover())c=vec3(.66,.44,.14)*(.86+.2*grain);}
  if(material==10.) c=mix(vec3(.77,.41,.049),vec3(.98,.69,.135),noise2(vec2(a*33.,p.x*77.)));
  if(material==11.) c=mix(vec3(.17,.13,.10),vec3(.54,.39,.21),smoothstep(-.4,.8,p.x));
  color=vec4(lit(c,n,world,gloss,0.),1.);
#ifdef IN_MEADOW
  color.a=uFade;
#endif
}`;

const surfaceVS = `
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aMaterial;
uniform vec4 uBox[2],uMark[2];
flat out int kind;flat out float side,variation;
out vec3 world,normal;out vec2 uv;
void main(){
  kind=int(aMaterial.x+.5);side=aMaterial.y;variation=aMaterial.z;uv=aUV;world=aP;normal=aN;
  if(kind==5||kind==6||kind==16||kind==17){
    int i=kind>=16?kind-16:kind-5;float root=uMark[i].w,span=abs(aP.y)-root;
    float angle=.76+.46*sin(.74*uTime+.10)+.105*sin(1.47*uTime-.30)+side*.018;
#ifdef IN_MEADOW
    angle=uPose[1].y+side*.014;
#endif
    float twist=.13*(aP.x-.08)*span+.032*span*span;
    angle+=twist;
    float bend=.046*span*span+.026*span*(aP.x-.14);
    world=vec3(aP.x,side*(.043+(span+float(i)*.005)*cos(angle)),.248+span*sin(angle)+bend-float(i)*.027);
    float da=.13*(aP.x-.08)+.064*span;
    vec3 along=vec3(1.,-side*span*sin(angle)*.13*span,span*cos(angle)*.13*span+.026*span);
    vec3 across=vec3(0.,side*(cos(angle)-span*sin(angle)*da),sin(angle)+span*cos(angle)*da+.092*span+.026*(aP.x-.14));
    normal=side*normalize(cross(along,across));world+=normal*aP.z;
  }
  if(kind==7||kind==8){
    float lift=.026*(.5+.5*sin(2.4*uTime+side*.35))+.12*pow(max(0.,sin(.73*uTime+side*.35)),8.);
#ifdef IN_MEADOW
    float flight=uPose[1].y;float wingAngle=flight*(.12+.53*uBeat);
    vec3 root=vec3(uHinge.x,side*uHinge.y,uHinge.z),w=world-root;float sweep=flight*uHinge.w;
    w.xy=mat2(cos(sweep),-side*sin(sweep),side*sin(sweep),cos(sweep))*w.xy;
    w.yz=mat2(cos(wingAngle),side*sin(wingAngle),-side*sin(wingAngle),cos(wingAngle))*w.yz;
    world=root+w;normal=normalize(vec3(-.1,-side*sin(wingAngle),cos(wingAngle)));
#endif
    world.z+=lift*uv.x;normal=normalize(normal+vec3(lift,0,0));
  }
  mat3 basis;vec3 origin;insectFrame(basis,origin);
  if(kind==9){
    if(variation>1.5&&variation<3.5){variation-=2.;mat3 pose=headPose();world=uNeck+pose*(world-uNeck);normal=pose*normal;}
    vec3 line=normalize(transpose(basis)*(uShadowPass>.5?-uDirection:normalize(uEye-origin-basis*world)));
    vec3 across=cross(normal,line);
    world+=(length(across)<.001?uRight:normalize(across))*aUV.x*uHairWidth;
    normal=normalize(normal+.4*line);
  }
  world=origin+basis*world;normal=normalize(basis*normal);gl_Position=uVP*vec4(world,1);
}`;
const surfaceFS = `
uniform highp sampler2DArray uWings;
uniform vec4 uBox[2],uMark[2];uniform int uSheet;
flat in int kind;flat in float side,variation;in vec3 world,normal;in vec2 uv;
out vec4 color;
${blueOcelli}
${otherWings}
float edge(float a,float b,float x){return 1.-smoothstep(a,b,x);}
float segment(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
float veinMesh(vec2 w){
  float d=segment(w,vec2(0,.16),vec2(.54,.65));
  d=min(d,segment(w,vec2(.54,.65),vec2(.91,.46)));
  d=min(d,segment(w,vec2(.02,-.04),vec2(.32,-.08)));
  d=min(d,segment(w,vec2(.32,-.08),vec2(.47,.36)));
  d=min(d,segment(w,vec2(.47,.36),vec2(.54,.65)));
  d=min(d,segment(w,vec2(.32,-.08),vec2(.70,-.36)));
  d=min(d,segment(w,vec2(.47,.36),vec2(.74,.08)));
  d=min(d,segment(w,vec2(.74,.08),vec2(.91,.46)));
  d=min(d,segment(w,vec2(.70,-.36),vec2(.74,.08)));
  d=min(d,segment(w,vec2(.28,-.15),vec2(.48,-.74)));
  d=min(d,segment(w,vec2(.48,-.74),vec2(.70,-.36)));
  return 1.-smoothstep(.005,.012+fwidth(w.x),d);
}
// (a hoverfly's: long veins, the loose one crossing none, and the last ones turned back along the wing's edge)
float flyVeins(vec2 w){
  float d=segment(w,vec2(.02,.62),vec2(.66,.80));
  d=min(d,segment(w,vec2(.04,.42),vec2(.52,.52)));d=min(d,segment(w,vec2(.52,.52),vec2(.84,.66)));
  d=min(d,segment(w,vec2(.24,.44),vec2(.60,.26)));d=min(d,segment(w,vec2(.60,.26),vec2(.93,.36)));
  d=min(d,segment(w,vec2(.04,.10),vec2(.44,.02)));d=min(d,segment(w,vec2(.44,.02),vec2(.80,-.04)));d=min(d,segment(w,vec2(.80,-.04),vec2(.85,.32)));
  d=min(d,segment(w,vec2(.44,.02),vec2(.48,.30)));
  d=min(d,segment(w,vec2(.04,-.02),vec2(.40,-.42)));d=min(d,segment(w,vec2(.40,-.42),vec2(.62,-.44)));d=min(d,segment(w,vec2(.62,-.44),vec2(.66,-.02)));
  d=min(d,segment(w,vec2(.02,-.12),vec2(.34,-.66)));
  float loose=segment(w,vec2(.22,.26),vec2(.68,.12));
  return max(1.-smoothstep(.004,.010+fwidth(w.x),d),.55*(1.-smoothstep(.003,.010+fwidth(w.x),loose)));
}
void main(){
  vec3 n=normalize(normal),v=normalize(uEye-world),c=vec3(0);
#ifdef IN_MEADOW
  vec3 halfVector=normalize(v+uSun);
#else
  vec3 halfVector=normalize(v+sun);
#endif
  float gloss=.02,trans=0.,alpha=1.;
  if(kind==5||kind==6){
    int i=kind-5;vec2 st=(uv-uBox[i].xy)/uBox[i].z;
    vec4 tex=texture(uWings,vec3(st,float(i+uSheet)));
    float dist=tex.x,aa=clamp(fwidth(dist),.0005,.02);
    if(dist>0.)discard;
    if(uShadowPass>.5){color=vec4(1);return;}
    bool dorsal=dot(n,v)>0.;vec2 w=uv-uMark[i].zw;
    float polar=atan(w.y,w.x),r=length(w),radial=noise2(vec2(polar*85.,r*7.));
    float border=-dist,grain=noise2(uv*680.),stripe=noise2(vec2(polar*115.,r*24.));
    float vein=edge(.001,.0045+aa,tex.y);
    float zone=smoothstep(uMark[i].x-.14,uMark[i].x+.04,tex.z)*(1.-smoothstep(uMark[i].y-.04,uMark[i].y+.13,tex.z));
    float fiber=noise2(vec2(tex.z*280.,border*16.));
    float fringeWidth=mix(.008,.025,zone)*(.69+.51*fiber);
    float fringe=edge(fringeWidth-aa,fringeWidth+aa,border)*smoothstep(.07,.40,r);
    vec2 scaleUV=vec2(polar*max(.18,r)*340.,r*420.);
    scaleUV.x+=.48*mod(floor(scaleUV.y),2.);
    float scaleNoise=hash(floor(scaleUV)),resolve=edge(.3,1.2,max(fwidth(scaleUV.x),fwidth(scaleUV.y)));
    float dust=(scaleNoise-.5)*resolve,root=edge(.05,.43,r);
    if(uSpecies>1.5){
      vec4 painted=isWhite()?whiteWing(tex,uv,w,polar,r,i,dorsal,scaleNoise,resolve):copperWing(tex,uv,w,polar,r,i,dorsal,scaleNoise,resolve);
      c=painted.rgb*(.95+.11*dust);fringe*=isWhite()?edge(.004,.009,border):1.;
    }else if(dorsal){
      float reflectance=clamp(.25+.49*pow(abs(dot(n,halfVector)),2.)+.31*radial+.12*stripe+.16*dust,0.,1.);
      c=mix(vec3(.21,.19,.47),vec3(.48,.52,.94),reflectance);
      c=mix(c,vec3(.39,.34,.69),.2*noise2(uv*7.));
      c=mix(c,vec3(.19,.33,.53),root*(.48+.34*radial));
      c+=vec3(.12,.15,.20)*(vein*.52+edge(.0,.13,r)*radial);
      c*=.93+.12*stripe+.17*dust;
      float margin=edge(fringeWidth+.003,fringeWidth+.019,border)*smoothstep(.09,.48,r);
      c=mix(c,vec3(.14,.12,.15),margin);
    }else{
      c=mix(vec3(.57,.54,.47),vec3(.83,.81,.72),.32+.47*noise2(uv*8.)+.17*stripe);
      c=mix(c,vec3(.36,.59,.58),root*(.45+.45*radial));
      float spot=blueOcellus(uv,i)+.15*(grain-.5),soft=clamp(aa*42.,.055,.4);
      c=mix(c,vec3(.96,.94,.84),edge(1.27-soft,1.48+soft,spot));
      c=mix(c,vec3(.08,.074,.077),edge(.82-soft,.98+soft,spot));
      float ph=tex.z*(i==0?9.7:7.8)+.22*sin(tex.z*8.1),wave=.5+.5*cos(6.28318*ph);
      float centre=.083+.028*wave;
      float crescent=edge(.011,.025,abs(border-centre)) * smoothstep(.06,.50,wave)*zone;
      c=mix(c,vec3(.93,.48,.095),crescent);
      c=mix(c,vec3(.13,.12,.12),edge(.005,.012,abs(border-centre-.022))*wave*zone);
      c=mix(c,vec3(.16,.15,.13),edge(.6,1.,length(vec2((border-.047)/.014,sin(ph*3.14159)/.56)))*zone);
      c*=.95+.11*dust+.06*stripe-.035*vein;
    }
    c=mix(c,isCopper()?mix(vec3(.42,.36,.31),vec3(.80,.75,.69),fiber):mix(vec3(.63,.63,.62),vec3(.97,.965,.90),isWhite()?.5+.5*fiber:fiber),fringe);
    if(fringe>.55 && border<.0035*(1.-fiber))discard;
    n=dot(n,v)>0.?n:-n;trans=isWhite()?.5:.35;gloss=dorsal&&uSpecies<.5?.045:.012;
  }else if(kind==7||kind==8){
    if(uShadowPass>.5)discard;
    float vein=isHover()?flyVeins(uv):veinMesh(uv),edgeVein=smoothstep(.89,.997,abs(uv.y));
    float stigma=kind==7?1.-smoothstep(.75,1.,length((uv-vec2(isHover()?.55:.65,.79))/vec2(isHover()?.13:.083,.12))):0.;
    float fres=pow(1.-abs(dot(n,v)),2.);
    vec3 glass=mix(vec3(.76,.83,.73),vec3(.66,.76,.88),.5+.5*sin(uv.x*11.+uv.y*3.+dot(n,v)*7.));
    float ink=max(max(vein,edgeVein),stigma)*mix(.45,1.,step(.99,uWingShare));
    float glint=pow(abs(dot(n,halfVector)),30.);
    if(isBumble())glass=mix(glass,vec3(.40,.32,.23),.55);
    c=mix(glass,vec3(.24,.17,.10),ink);alpha=(isBumble()?.16:.075)+.20*fres+.51*ink+.14*glint;alpha*=uWingShare;gloss=.24;trans=.3;
  }else{
    if(uShadowPass>.5){color=vec4(1.);return;}
    if(kind==16||kind==17){c=isCopper()?mix(vec3(.45,.38,.33),vec3(.80,.75,.69),variation):mix(vec3(.72,.70,.66),vec3(.96,.955,.91),isWhite()?.5+.5*variation:variation);trans=.48;}
    if(kind==0||kind==1){
      float ridges=.5+.5*cos(uv.y*(kind==0?54.:31.)+.65*sin(uv.x*8.+variation)),grain=noise2(uv*vec2(68.,90.));
      c=kind==0?mix(vec3(.58,.17,.36),vec3(.94,.54,.68),smoothstep(-.18,.87,uv.x)+.09*variation):
                mix(vec3(.83,.76,.57),vec3(.972,.965,.865),smoothstep(-.08,.41,uv.x));
      c*=.93+.055*ridges+.047*grain-.047*abs(uv.y);
      n=normalize(n+vec3(.018*cos(uv.y*48.),.02*ridges,0));trans=.52;
    }
    if(kind==2){
      vec3 gold=mix(vec3(.73,.37,.055),vec3(.99,.74,.18),variation*.72+uv.x*.24);
      c=mix(gold*.52,gold,smoothstep(0.,.5,uv.y));c=mix(c,gold*.66,smoothstep(.72,1.,uv.y));gloss=.035;
    }
    if(kind==12)c=vec3(.70,.448,.115);
    if(kind==13)c=mix(vec3(.83,.55,.13),vec3(.99,.835,.32),uv.y*.66+variation*.30);
    if(kind==3||kind==4)c=mix(vec3(.21,.31,.119),vec3(.41,.48,.20),.25+.35*uv.y+.15*cos(uv.x*58.));
    if(kind==9){
      float tint=variation>3.5?variation-4.:variation;
      if(side>1.5)c=side<2.5?mix(vec3(.060,.052,.046),vec3(.185,.165,.15),tint):side<3.5?mix(vec3(.60,.41,.10),vec3(.93,.73,.27),tint):side<4.5?mix(vec3(.62,.58,.50),vec3(.97,.94,.87),tint):mix(vec3(.46,.36,.15),vec3(.80,.67,.36),tint);
      else if(variation>3.5)c=mix(vec3(.40,.345,.27),vec3(.88,.81,.67),variation-4.);
      else c=side>.5?mix(vec3(.28,.205,.115),vec3(.84,.70,.42),variation):isCopper()?mix(vec3(.30,.26,.19),vec3(.72,.64,.50),variation):isWhite()?mix(vec3(.38,.38,.37),vec3(.88,.88,.84),variation):mix(vec3(.31,.34,.43),vec3(.77,.80,.87),variation);
      c*=.88+.12*uv.y;trans=.56;
    }
  }
  if(dot(n,v)<0.)n=-n;
#ifdef IN_MEADOW
  alpha*=uFade;
#endif
  color=vec4(lit(c,n,world,gloss,trans),alpha);
}`;

export function insectShaders(environment?: { head: string; light: string }) {
  const prefix = environment ? environment.head + '\n#define IN_MEADOW\n' : header;
  const vertex = prefix + uniforms;
  const fragment = prefix + (environment ? environment.light : '') + uniforms + lighting;
  return {
    solidVertex: vertex + solidVS,
    solidFragment: fragment + solidFS,
    surfaceVertex: vertex + surfaceVS,
    surfaceFragment: fragment + surfaceFS,
  };
}

export const skyVertex =
  header +
  `out vec2 coord;void main(){coord=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(coord,1,1);}`;
export const skyFragment =
  header +
  `
in vec2 coord;out vec4 color;uniform vec3 uRight,uDirection;uniform float uSpecies,uAspect;
float h(vec2 x){return fract(sin(dot(x,vec2(26.12,91.37)))*4375.73);}
float field(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){
  vec3 up=cross(uRight,uDirection),ray=normalize(uDirection+.27*(uRight*coord.x*uAspect+up*coord.y));
  vec2 plane=ray.xy/(1.75-ray.z)*3.6+vec2(1.4+uSpecies*6.,3.);
  float a=field(plane*2.),b=field(plane*5.+a),light=a*.62+b*.38;
  vec3 col=mix(vec3(.074,.137,.11),vec3(.44,.49,.29),smoothstep(.12,.90,light));
  col+=vec3(.07,.062,.025)*field(plane*9.);
  for(int i=0;i<3;i++){
    vec2 p=plane*(5.+float(i)*2.4),id=floor(p),j=fract(p)-vec2(.22+.54*h(id+float(i)),.27+.48*h(id+8.));
    float circle=1.-smoothstep(.09,.31,length(j));col+=vec3(.105,.103,.051)*circle*smoothstep(.56,.95,h(id+3.));
  }
  col*=.99-.072*dot(coord,coord);color=vec4(col,1);
}`;
