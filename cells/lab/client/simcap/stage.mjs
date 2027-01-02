// SIMCAP stage: one full-screen WebGL canvas, one context, a perspective camera orbiting the hand.
// Draws a truth hand and an estimated hand from hand-render's meshes (display only: it never changes a plant), as a
// ghost overlay, side by side, or either alone. The estimate can be tinted finger by finger by its error, and each of
// its fingers drawn fainter by a presence (0 … 1), for estimators that state their own uncertainty.
// The view is framed in the part of the screen the glass leaves clear (`setInsets`), at a fixed size: no autoscale
// that could hide an error.
import {skinRelief} from './skin-relief.mjs';
import {handMesh, handCapsules, inspectFit, prototypeEnvelope, seated, devicePlace} from './hand-render.mjs';
import {PUCK_V21} from './puck.mjs';
import {displayFromHand, drawCompass} from './attitude.mjs';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// (the hand's frame, metres: what the camera orbits and the extent it keeps in view)
const CENTER = [0, .052, .012], HALF_H = .102, HALF_W = .076, FOV = 30 * Math.PI / 180, MARGIN = .9;
export const VIEWS = { palm: { yaw: Math.PI, pitch: 0 }, back: { yaw: 0, pitch: 0 }, side: { yaw: Math.PI / 2, pitch: .1 }, home: { yaw: 2.87, pitch: .17 } };
// (the world frame's home: from the south, looking down at the hand a little)
const WORLD_HOME = { yaw: Math.PI, pitch: .55, zoom: 1.3 };

const HAND_VS = `attribute vec3 p,n,c; attribute float mat; attribute vec4 surface; varying mediump vec4 S; uniform mat4 vp; varying vec3 N,C,P; varying float M;
void main(){ gl_Position=vp*vec4(p,1.); S=surface; N=n; C=c; P=p; M=mat; }`;
// The skin and hardware shading. Linear light, a filmic curve at the end. Studio lights that follow the camera: a warm
// key (with soft shadows), a cool fill, a rim from behind that the thin fingers let through as red. Skin scatters
// (wrapped, red-shifted diffuse; a red terminator), with two specular lobes and pores at close range. The hand's own
// capsules (hand-render's handCapsules) give the occlusion in folds and between fingers, and the contact shadows.
const handFS = (MAXC) => `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 N,C,P; varying float M;
varying mediump vec4 S;
uniform sampler2D relief;
uniform float equipped, strapY;
float bell(float x){return exp(-x*x);}
float speck(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z)-.5;}
float skinPatch(vec2 uv,vec2 tile){
  return texture2D(relief,(tile*64.+1.5+61.*clamp(uv,0.,1.))/128.).r-.502;
}
vec2 mirrorTile(vec2 uv){return 1.-abs(mod(uv,2.)-1.);}
uniform vec3 cam, kL, fL, rL; uniform vec4 tint; uniform float ghost, pix, lite, fade; uniform vec2 res, focus, aspect;
uniform vec4 caps[${2 * MAXC}]; uniform int ncap;
#define MAXC ${MAXC}
const vec3 KEY=vec3(1.,.97,.94)*2.57, FILL=vec3(.69,.77,.90)*.59, RIM=vec3(1.,.93,.86)*2.4;
const vec3 SKY=vec3(.32,.35,.39), GROUND=vec3(.16,.12,.10);
float hash(vec3 p){ p=fract(p*.3183099+vec3(.1,.2,.3)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
// (bump a normal by a noise field's gradient at frequency f, faded out once a cycle is smaller than ~3 pixels)
vec3 bump(vec3 n, vec3 p, float f, float amp){
  float k=amp*(1.-smoothstep(.33,1.,pix*f)); if(k<=0.) return n;
  vec3 q=p*f; float e=.35, v=vnoise(q);
  vec3 g=vec3(vnoise(q+vec3(e,0,0))-v, vnoise(q+vec3(0,e,0))-v, vnoise(q+vec3(0,0,e))-v)/e;
  return normalize(n-k*(g-dot(g,n)*n)); }
float occlusion(vec3 p, vec3 n){ float ao=1.;
  for(int i=0;i<MAXC;i++){ if(i>=ncap) break;
    vec4 A=caps[2*i]; vec3 ba=caps[2*i+1].xyz-A.xyz; float h=clamp(dot(p-A.xyz,ba)/max(dot(ba,ba),1e-10),0.,1.);
    vec3 d=A.xyz+h*ba-p; float l=max(length(d),1e-5);
    ao*=1.-clamp(dot(n,d/l)*A.w*A.w/(l*l),0.,1.)*.94; }
  return ao; }
float shadow(vec3 ro, vec3 rd){ float s=1.;
  for(int i=0;i<MAXC;i++){ if(i>=ncap) break;
    vec4 A=caps[2*i]; vec3 ba=caps[2*i+1].xyz-A.xyz, oa=ro-A.xyz;
    float baba=dot(ba,ba), bard=dot(ba,rd), den=baba-bard*bard;
    float h=den>1e-12?clamp((dot(ba,oa)-bard*dot(rd,oa))/den,0.,1.):0.;
    vec3 oc=ro-(A.xyz+h*ba); float b=dot(oc,rd);
    if(b<0.){ float dd=sqrt(max(dot(oc,oc)-b*b,0.)); s*=smoothstep(A.w*.55,A.w+(-b)*.34,dd); } }
  return s; }
float ggx(vec3 n, vec3 v, vec3 l, float rough, float f0){
  vec3 h=normalize(v+l); float nl=max(dot(n,l),0.), nv=max(dot(n,v),1e-3), nh=max(dot(n,h),0.), a=rough*rough, a2=a*a;
  float d=nh*nh*(a2-1.)+1., k=a*.5;
  float G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);
  return a2/(3.14159*d*d)*G*(f0+(1.-f0)*pow(1.-max(dot(v,h),0.),5.))*nl; }
// (a studio around the hand: two softboxes and a strip, over a dim sky-to-floor gradient; directions in world space)
vec3 env(vec3 r, float sharp){
  vec3 c=mix(GROUND,SKY*1.6,smoothstep(-.5,.7,r.y))*1.1;
  c+=KEY*1.5*pow(max(dot(r,kL),0.),20.*sharp)+RIM*1.1*pow(max(dot(r,rL),0.),30.*sharp)+FILL*1.6*pow(max(dot(r,fL),0.),10.*sharp)
    +vec3(1.)*.9*pow(max(r.y,0.),6.*sharp);
  return c; }
vec3 backdrop(vec2 uv){ float r=length((uv-focus)*aspect); return mix(vec3(.16,.17,.18),vec3(.036,.047,.054),smoothstep(.0,1.25,r)); }
vec3 toLinear(vec3 c){ return pow(max(c,0.),vec3(2.2)); }
vec3 tonemap(vec3 x){ x*=.62; return pow(clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2)); }
void main(){
  vec3 v=normalize(cam-P), n=normalize(N);
  // Avoid a discontinuous normal reversal at a smoothed skin silhouette.
  float incidence=dot(n,v);
  if(incidence<0.){
    if(M<.5||M>4.5) n-=2.*incidence*v;
    else n=-n;
  }
  vec3 alb=toLinear(C), col;
  float skin=(M<.5||M>4.5)?1.:0., nail=(M>.5&&M<1.5)?1.:0., metal=(M>1.5&&M<2.5)?1.:0., cloth=(M>2.5&&M<3.5)?1.:0.;
  float ao=1., sh=1.;
  if(lite<.5){
    vec3 nb=n;
    if(skin>.5){
      // Two spatial scales of relief, filtered in screen space.
      n=bump(n,P,2050.,.105); n=bump(n,P*vec3(1.,.6,1.),650.,.057);
    }
    if(cloth>.5) n=bump(n,P*vec3(1.,3.,1.),1800.,.25);
    ao=occlusion(P,nb); sh=shadow(P+nb*.0008,kL);
    if(equipped>.5){
      vec3 mm=P*1000.;
      float strap=abs(mm.y-strapY+.32*mm.x);
      if(skin>.5){
        float under=1.-smoothstep(28.,38.,-mm.x);
        ao*=1.-under*.46*(1.-smoothstep(10.,15.,strap));
        sh*=1.-under*.36*(1.-smoothstep(10.,15.,abs(mm.y-strapY+.32*mm.x+1.)));
      }
      if(cloth>.5||skin>.5){
        float front=smoothstep(1.,9.,mm.z)*(1.-smoothstep(20.,26.,mm.z));
        ao*=1.-front*.68*(1.-smoothstep(15.,20.,length(mm.xy-vec2(0.,strapY))));
        sh*=1.-front*.82*(1.-smoothstep(14.,21.,length(mm.xy-vec2(0.,strapY)-kL.xy*7.)));
      }
    }
  }
  float nk=dot(n,kL), nf=dot(n,fL), nr=dot(n,rL), nv=max(dot(n,v),0.);
  vec3 hemi=mix(GROUND,SKY,n.y*.5+.5)*ao;
  if(skin>.5){
    // (scattering: light wraps further round in red than in blue; the shadow's edge goes red too)
    vec3 w=vec3(.50,.26,.18), dk=clamp((vec3(nk)+w)/(1.+w),0.,1.);
    vec3 shc=vec3(.10,.054,.037)+(1.-vec3(.10,.054,.037))*pow(vec3(sh),vec3(.64,.94,1.1));
    vec3 diff=KEY*dk*dk*shc+FILL*clamp((nf+.3)/1.3,0.,1.)*ao+hemi*.55;
    // (the rim light through the thin parts: fingers glow, the palm barely)
    bool thumbBase=M<.5 && S.z< -90.;
    float thin=M<.5 && !thumbBase?1.:.3, t=pow(clamp(dot(v,-normalize(rL+n*.45)),0.,1.),3.5)*thin*(.35+.65*ao);
    vec3 trans=RIM*vec3(1.,.28,.12)*t*.7;
    float volar=M<.5 && !thumbBase?smoothstep(-.08,.75,S.w):smoothstep(.04,.78,N.z);
    // Softer light across thick palmar skin and the thumb web.
    vec3 scatter=vec3(.34,.295,.26)*(.48+.52*ao);
    col=alb*(mix(diff,diff*.73+scatter,volar)+trans*.53)*(.42+.58*ao);
    // The palm has thick, matte stratum corneum. Dorsal skin carries a narrower oil highlight.
    float palm=M>4.5 || thumbBase?smoothstep(-.2,.7,N.z):.38;
    float rough=mix(.47,.58,palm);
    float spec=.72*ggx(n,v,kL,rough,.029)+.28*ggx(n,v,kL,.73,.025);
    // Adjacent fingers screen the studio rim in the shallow web folds.
    vec3 gap=(P.x-vec3(-.015,.003,.020))/.005;
    vec3 height=(P.y-vec3(.075,.079,.070))/.012;
    float screen=clamp(dot(exp(-gap*gap-height*height),vec3(1.)),0.,1.)*(1.-smoothstep(-.002,.004,P.z));
    if(thumbBase)screen=max(screen,.94*smoothstep(-130.,-107.,S.z));
    col+=KEY*spec*sh+RIM*.8*ggx(n,v,rL,.5,.028)*ao*(1.-.90*screen);
    col+=env(reflect(-v,n),.3)*(.028+.972*pow(1.-nv,5.))*.22*ao*(1.-.84*screen);
    if(thumbBase && lite<.5){
      // The thenar fold stays with the web, deepening in opposition.
      float d=-S.z-100.-2.5+.0028*(S.y-12.)*(S.y-12.)+.29*sin(.61*S.y)+.12*sin(1.4*S.y);
      float fold=bell(d/.53)+.38*bell((d-1.9+.027*S.y)/.44);
      float arc=max(0.,S.w)*bell((S.y-13.)/22.);
      // The gathered saddle has a shorter, oblique crease of its own.
      // S.w is negative here and goes slack as the hand opens.
      float web=max(0.,-S.w);
      float line=-S.z-116.5+.30*(S.y-31.)-.27*(S.x+34.)+.23*sin(.83*S.x)+.12*sin(1.66*S.y);
      col*=1.+web*(.12*bell((line-.85)/.65)-.30*bell(line/.44)-.11*bell((line+2.4)/.60)-.09*bell(line/3.));
      float wrinkles=skinPatch(mirrorTile(S.xy*vec2(.065,.086)),vec2(1.,1.));
      col*=1.+.27*wrinkles+.18*(vnoise(P*232.)-.5)+arc*(.17*bell((d-.8)/.57)-.41*fold-.16*bell(d/2.8));
    }else if(M<.5 && lite<.5){
      float x=S.x, j=S.z+.031*x*x+.22*sin(x*1.1+S.y*.2)+.12*sin(x*3.3);
      float back=smoothstep(.07,.84,-S.w);
      vec2 uv=vec2(.5+S.x/15.,.49+(S.z+.025*S.x*S.x)/17.);
      vec2 border=smoothstep(vec2(0.),vec2(.18),uv)*(1.-smoothstep(vec2(.82),vec2(1.),uv));
      float crease=mix(skinPatch(uv,vec2(0.)),skinPatch(vec2(1.-uv.x,uv.y),vec2(1.,0.)),smoothstep(24.,40.,S.y));
      float grain=skinPatch(mirrorTile(S.xy*vec2(.14,.09)),vec2(0.,1.));
      float fold=bell(j/.28)+.64*bell((j+1.4+.08*x)/.21)+.55*bell((j-1.55+.04*x)/.25);
      float face=smoothstep(.05,.65,abs(S.w));
      float joint=bell(S.z/5.)*face;
      col*=1.+(.48*grain+.72*back*border.x*border.y*crease)*face;
      col*=1.-face*fold*mix(.26,.09,back)*bell(x/6.);
      col*=vec3(1.)-joint*vec3(.048,.142,.13);
      if(S.w>0.){
        float pad=smoothstep(.06,.8,S.w);
        float q=S.z+.013*x*x+.16*sin(.83*x+.15*S.y);
        float creasePair=bell((q-.36)/.43)+.66*bell((q+1.66+.11*x)/.34);
        float line=bell((q+.28)/.38);
        col*=1.+pad*(.16*line-.34*creasePair)*bell(x/7.);
        // Fingerprint loops run in local millimetres. Fade them below two pixels per period.
        vec2 p=vec2(x+.65*sin(.24*S.y),S.z-9.);
        p.x+=.26*p.y+.08*sin(.9*p.y);
        float ridge=length(vec2(p.x,p.y-.78*min(0.,p.y)))+.12*p.x+.12*sin(.66*p.y+.34*p.x);
        float detail=1.-smoothstep(.00010,.00023,pix);
        float pulp=smoothstep(54.,64.,S.y)*smoothstep(1.,6.,S.z);
        // The base fold travels with the moving loft. Values above 32 encode its length fraction.
        if(S.z>32.){
          float a=(S.z-34.55)*1.7-.012*x*x+.21*sin(.72*x);
          col*=1.+pad*bell(x/7.)*(.095*bell((a+.63)/.44)-.21*bell(a/.52)-.16*bell((a-1.75)/.42));
        }
        col*=1.+pad*pulp*(.10+.093*detail*sin(12.6*ridge));
      }
      if(equipped>.5){
        // The sweep centres the physical marker at 50 mm in rest coordinates.
        float band=abs(S.y-50.);
        col*=.46+.54*smoothstep(1.,3.15,band);
      }
    }
    if(lite<.5){
      vec2 st=M<.5?S.xy:P.xy*1000.;
      if(thumbBase)st+=vec2(.31,-.24)*S.z;
      float grain=skinPatch(mirrorTile(st*.37+vec2(.35,.1)),vec2(0.,1.));
      float pores=speck(floor(st*5.))*(1.-smoothstep(.00012,.00045,pix));
      col*=1.+.47*grain+.139*pores;
      float freckles=skinPatch(mirrorTile(st*.043+vec2(.19,.37)),vec2(0.,1.));
      col*=1.+freckles*vec3(.24,.29,.35);
      col*=1.-.035*bell((st.y-40.)/6.);
    }
  } else if(nail>.5){
    vec3 diff=KEY*max(nk,0.)*sh+FILL*max(nf,0.)+hemi*.6;
    float x=S.x,y=S.y;
    float rim=smoothstep(.66,.97,abs(x))+.82*(1.-smoothstep(0.,.17,y));
    float bed=bell((x-.22)/.64)*bell((y-.52)/.41);
    alb*=vec3(1.)-vec3(.035,.18,.14)*bed;
    float freeEdge=smoothstep(.927,1.,y-.06*x*x);
    alb=mix(alb,vec3(.79,.66,.52),.38*freeEdge);
    alb*=1.-.51*rim+.06*sin(61.*x+sin(x*7.));
    col=alb*(diff*.80+.23)+KEY*ggx(n,v,kL,.32,.03)*sh+env(reflect(-v,n),.8)*(.045+.82*pow(1.-nv,5.))*.63*ao;
    col+=vec3(.22,.178,.15)*bell((x+.34)/.22)*bell((y-.56)/.38);
  } else if(metal>.5){
    vec3 r=reflect(-v,n); vec3 f0=alb*vec3(1.,.98,.96);
    vec3 F=f0+(1.-f0)*pow(1.-nv,5.);
    float line=dot(r,normalize(cross(kL,fL)));
    float box=smoothstep(.48,.53,dot(r,kL))*(1.-smoothstep(.28,.37,abs(line)));
    float strip=bell((line-.54)/.068)+.8*bell((line+.72)/.045);
    col=(env(r,1.8)*.69+vec3(2.7*box+2.35*strip))*F*1.14*(.45+.55*ao)+KEY*F*ggx(n,v,kL,.22,1.)*sh*.8;
  } else {
    // (plastic, fabric, magnet faces, ink: diffuse with a clear coat on the hard ones)
    float wrapd=clamp((nk+.25)/1.25,0.,1.);
    col=alb*.82*(KEY*wrapd*sh*.75+FILL*clamp((nf+.2)/1.2,0.,1.)+hemi*.6);
    if(cloth<.5) col+=KEY*ggx(n,v,kL,.3,.04)*sh+env(reflect(-v,n),.7)*(.04+.96*pow(1.-nv,5.))*.6*ao;
    else {
      float across=(P.y+.32*P.x)*1000., yarn=(P.x+.6*P.z)*1000.;
      float weave=.18*cos(across*7.8+.55*sin(yarn*8.1))+.085*cos(yarn*8.1+.85*sin(across*7.8));
      float edge=abs(across-strapY);
      float binding=bell((edge-10.6)/.59);
      col*=.75+.055*speck(floor(vec2(yarn,across)*5.))+.10*ao;
      col*=1.+(weave*1.65+binding*(.32*cos(yarn*5.1)-.13)-.22*bell((edge-9.8)/.26))*(1.-smoothstep(.28,.8,pix*1000.));
    }
  }
  // Subdermal colour stays registered to the static palm mesh during articulation.
  if(M>4.5){
    vec2 mm=P.xy*1000.;
    float dorsal=smoothstep(.25,.85,-normalize(N).z);
    float region=smoothstep(-38.,-19.,mm.y)*(1.-smoothstep(36.,54.,mm.y));
    float path=-8.+.20*mm.y+3.*sin(mm.y*.089);
    float branch=path+max(0.,mm.y+4.)*.47;
    vec2 distanceMm=vec2(mm.x-path,mm.x-branch);
    vec2 vein=exp(-distanceMm*distanceMm/vec2(3.8,2.1));
    float blood=max(vein.x,vein.y*smoothstep(-4.,6.,mm.y))*region*dorsal;
    float wrinkle=skinPatch(mirrorTile(mm*vec2(.077,.061)+vec2(.11,.34)),vec2(step(0.,N.z),1.));
    col*=1.+.34*wrinkle;
    float wrist=mm.y+16.+.095*mm.x+1.4*sin(mm.x*.16)+wrinkle;
    col*=1.-smoothstep(.2,.85,n.z)*(.21*bell(wrist/.45)+.12*bell((wrist-3.)/.32));
    float tendon=bell((mm.x+3.-mm.y*.1)/2.7)+.65*bell((mm.x-8.+mm.y*.12)/2.);
    col*=1.+.085*tendon*bell((mm.y+22.)/23.);
    col*=1.-.10*bell((mm.y+19.)/5.)*dorsal;

    float mottle=vnoise(P*135.)-.5;
    col*=vec3(1.)+mottle*vec3(.19,.15,.12)-blood*vec3(.145,.051,.022);
  }
  if((M>4.5||M<.5)&&P.y>.032&&P.y<.080&&P.z<-.002){
    vec2 mm=P.xy*1000.;
    float dorsal=smoothstep(.1,.8,-normalize(N).z)*smoothstep(.002,.007,-P.z);
    vec4 dx=mm.x-vec4(-25.,-6.,12.,27.);
    vec4 dy=mm.y-vec4(56.,60.,57.,50.);
    vec4 pads=exp(-dx*dx/39.-dy*dy/45.);
    float mcp=dot(pads,vec4(1.))*dorsal;
    float r=mm.y+.033*dot(pads,dx*dx)+.25*sin(mm.x*1.9)+.6*vnoise(P*900.);
    float grain=skinPatch(mirrorTile(mm*vec2(.085,.063)),vec2(0.,1.));
    float creases=pow(.5+.5*cos(r*4.25+grain*8.+.85*sin(mm.x*.66+mm.y*.43)),5.);
    col*=1.+mcp*grain*.90;
    col*=vec3(1.)-vec3(.045,.26,.22)*mcp-.245*mcp*creases;
  }
  // (palm creases, drawn on the palmar skin only)
  if(M>4.5){ float pal=smoothstep(.15,.65,n.z);
    float c1=exp(-pow(abs((P.x-(-.018-.018*sin((P.y+.002)*44.)))/.00065),2.))*smoothstep(-.017,-.004,P.y)*(1.-smoothstep(.035,.050,P.y));
    float c2=exp(-pow(abs((P.y-(.039-.12*P.x-4.*P.x*P.x))/.00060),2.))*smoothstep(-.032,-.016,P.x)*(1.-smoothstep(.024,.036,P.x));
    float c3=exp(-pow(abs((P.y-(-.009+.09*P.x))/.00072),2.));
    vec2 q=P.xy*1000.;
    float bend=q.x+16.-.41*(q.y-8.)+.013*(q.y-8.)*(q.y-8.)+.31*sin(q.y*1.3);
    float life=bell(bend/.42)*bell((q.y-11.)/22.);
    float branch=bell((q.y-15.+.56*q.x-.005*q.x*q.x+.24*sin(.92*q.x))/.43)*bell((q.x-8.)/19.);
    // Branching transverse crease below the finger pads and a softer parallel fold.
    float crossLine=q.y-53.+.33*q.x+.006*q.x*q.x+.35*sin(.66*q.x);
    float crossFold=(.29*bell(crossLine/.45)+.14*bell((crossLine-2.+.08*q.x)/.36)
        -.10*bell((crossLine+.64)/.47))*bell((q.x-3.)/19.);
    float heel=bell((q.y+5.)/17.);
    float trough=bell((q.y+19.+.15*q.x+.004*q.x*q.x)/2.1);
    float flow=q.y+.017*(q.x-8.)*(q.x-8.)+.43*q.x+.2*sin(.57*q.x+.76*q.y);
    float ridges=sin(11.9*flow)*(1.-smoothstep(.0001,.00024,pix));
    float textureFlow=skinPatch(mirrorTile(vec2(.051*q.x+.023*q.y,.11*q.y+.001*q.x*q.x)),vec2(0.,1.));
    col*=1.+pal*(.24*heel-.21*trough+.085*ridges+.62*textureFlow+.15*bell((q.y-54.)/12.)
      -crossFold-.10*c1-.16*c2-.09*c3-.32*life-.27*branch);
  }
  vec3 tl=toLinear(tint.rgb);
  col=mix(col,tl*(KEY*clamp((nk+.4)/1.4,0.,1.)*.45+hemi*.6),tint.a);
  float a=1.;
  if(ghost>0.){
    float facing=abs(dot(n,v));
    a=sqrt(ghost)*(1.-smoothstep(.08,.46,facing));
    col=tl*3.2;
  }
  vec3 outc=tonemap(col);
  // (the forearm fades into the backdrop behind it: the same glow, so no blending is needed)
  if(fade>0.){ float f=(1.-smoothstep(-.08,-.042,P.y)); if(f>0.) outc=mix(outc,backdrop(gl_FragCoord.xy/res*2.-1.),f); }
  gl_FragColor=vec4(outc,a); }`;
// (the backdrop: a dark radial glow centred on the framed hand)
const BACK_VS = `attribute vec2 q; varying vec2 uv; void main(){ uv=q; gl_Position=vec4(q,.999,1.); }`;
const BACK_FS = `precision mediump float; varying vec2 uv; uniform vec2 focus, aspect;
void main(){ vec2 d=(uv-focus)*aspect; float r=length(d);
 vec3 inner=vec3(.16,.17,.18), outer=vec3(.036,.047,.054);
 vec3 col=mix(inner,outer,smoothstep(.0,1.25,r));
 
 float n=fract(sin(dot(mod(gl_FragCoord.xy,256.),vec2(12.9898,78.233)))*43758.5453)/255.;
 gl_FragColor=vec4(col+n,1.); }`;

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}

// Encode the nearest estimated digit, confidence and error. The palm occludes
// folded fingers, but never paints over the truth hand or its equipment.
const MASK_VS = `attribute vec3 p;
attribute vec4 surface;
uniform mat4 vp;
varying mediump float weight;
void main(){
  // The loft starts at the palm seam. Fade there instead of outlining the cut.
  weight=surface.z>=31.9?smoothstep(32.,39.,surface.z):1.;
  gl_Position=vp*vec4(p,1.);
}`;
const MASK_FS = `precision mediump float; uniform vec4 tag;
varying mediump float weight;
void main(){ gl_FragColor=vec4(tag.r,tag.g*weight,tag.ba); }`;
const FILL_FS = `precision highp float;
uniform sampler2D mask;
varying vec2 uv;
vec3 ink(float e){ return mix(vec3(1.,.825,.43),vec3(1.,.37,.22),e); }
void main(){
  vec2 p=.5+.5*uv;
  vec4 m=texture2D(mask,p);
  gl_FragColor=vec4(ink(m.b),.28*sqrt(m.g));
}`;
const EDGE_FS = `precision highp float;
uniform sampler2D mask;
uniform vec2 pixel;
uniform float radius;
varying vec2 uv;
vec3 ink(float e){return mix(vec3(1.,.865,.54),vec3(1.,.55,.39),e);}
void main(){
  vec2 p=.5+.5*uv;
  vec4 m=texture2D(mask,p);
  vec2 d=pixel*radius;
  vec4 a=texture2D(mask,p+vec2(d.x,0.)), b=texture2D(mask,p-vec2(d.x,0.));
  vec4 c=texture2D(mask,p+vec2(0.,d.y)), f=texture2D(mask,p-vec2(0.,d.y));
  float lo=min(min(a.r,b.r),min(c.r,f.r)), hi=max(max(a.r,b.r),max(c.r,f.r));
  float edge=smoothstep(.035,.145,max(m.r-lo,hi-m.r));
  float nearDigit=max(max(a.g,b.g),max(c.g,f.g));
  // Keep a faint outline readable even when the gate dims the fill.
  float line=pow(m.g,.33)*edge;
  float shadow=nearDigit*(1.-step(.001,m.g))*edge;
  gl_FragColor=vec4(mix(vec3(.095,.045,.025),ink(m.b),smoothstep(.0,.22,line)),max(line,.80*sqrt(shadow)));
}`;

function ghostLayer(gl,tri){
  const tagger=program(gl,MASK_VS,MASK_FS);
  const coords=gl.getAttribLocation(tagger,'surface');
  const pos=gl.getAttribLocation(tagger,'p'), matrix=gl.getUniformLocation(tagger,'vp'), tag=gl.getUniformLocation(tagger,'tag');
  const passes=[FILL_FS,EDGE_FS].map(fs=>{
    const prog=program(gl,BACK_VS,fs);
    return {prog,q:gl.getAttribLocation(prog,'q'),pixel:gl.getUniformLocation(prog,'pixel'),radius:gl.getUniformLocation(prog,'radius')};
  });
  const fb=gl.createFramebuffer(), tex=gl.createTexture(), depth=gl.createRenderbuffer();
  if(!fb||!tex||!depth) return null;
  let w=0,h=0,ready=false;
  return (est,cam,st)=>{
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    if(w!==st.W || h!==st.H){
      w=st.W; h=st.H;
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      gl.bindRenderbuffer(gl.RENDERBUFFER,null);
      ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    }
    if(!ready){gl.bindFramebuffer(gl.FRAMEBUFFER,null);return false;}
    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(tagger);gl.uniformMatrix4fv(matrix,false,cam.vp);
    gl.bindBuffer(gl.ARRAY_BUFFER,est.buffer);
    gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos,3,gl.FLOAT,false,40,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,est.surfaceBuffer);
    gl.enableVertexAttribArray(coords);gl.vertexAttribPointer(coords,4,gl.FLOAT,false,16,0);
    for(const k of ['palm',0,1,2,3,4]){
      const r=est.ranges[k], palm=k==='palm', strength=palm?0:clamp(st.presence[k]??1,0,1);
      if(!r || r[1]<=r[0] || (!palm && !strength)) continue;
      // errorTint stores the normalized error ramp in its alpha channel.
      const error=palm?0:clamp((st.tints[k]?.[3]??0)/.55,0,1);
      gl.uniform4f(tag,palm?0:(k+1)/5,strength,error,1);
      gl.drawArrays(gl.TRIANGLES,r[0]/10,(r[1]-r[0])/10);
    }
    gl.disableVertexAttribArray(pos);gl.disableVertexAttribArray(coords);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER,tri);
    // A far-plane fill passes only on the background. Contours cross the
    // truth silhouette, so even a finger behind the truth hand stays legible.
    for(const pass of passes){
      if(pass===passes[1])gl.disable(gl.DEPTH_TEST);
      gl.useProgram(pass.prog);
      gl.enableVertexAttribArray(pass.q);gl.vertexAttribPointer(pass.q,2,gl.FLOAT,false,0,0);
      if(pass.pixel!==null){
        gl.uniform2f(pass.pixel,1/w,1/h);
        gl.uniform1f(pass.radius,1.75*st.dpr);
      }
      gl.drawArrays(gl.TRIANGLES,0,3);gl.disableVertexAttribArray(pass.q);
    }
    gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);
    return true;
  };
}

/** error (0 … 1 coordinate units) to a tint: none while small, amber, then coral */
export function errorTint(e) {
  const t = clamp((e - .04) / .2, 0, 1);
  return [.96, .52 - .18 * t, .32 - .08 * t, .55 * t];
}

export function createStage(canvas, overlay, { preview = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
    // (20 capsules need about 55 uniform vectors; a device that offers fewer shades without them)
  const MAXC = gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) >= 64 ? 20 : 1;
  const hand = program(gl, HAND_VS, handFS(MAXC)), back = program(gl, BACK_VS, BACK_FS);
  const reliefTexture=gl.createTexture();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,reliefTexture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,128,128,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,Uint8Array.from(atob(skinRelief),c=>c.charCodeAt(0)));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.useProgram(hand); gl.uniform1i(gl.getUniformLocation(hand,'relief'),0);
  const surfaceLoc=gl.getAttribLocation(hand,'surface');
  const U = (p, ks) => Object.fromEntries(ks.map((k) => [k, gl.getUniformLocation(p, k)]));
  const hu = U(hand, ['strapY','equipped', 'vp', 'cam', 'tint', 'ghost', 'kL', 'fL', 'rL', 'pix', 'lite', 'fade', 'caps', 'ncap', 'res', 'focus', 'aspect']), bu = U(back, ['focus', 'aspect']);
  const tri = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attrs = [['p', 3, 0], ['n', 3, 12], ['c', 3, 24], ['mat', 1, 36]].map(([k, n, o]) => [gl.getAttribLocation(hand, k), n, o]);
  const qLoc = gl.getAttribLocation(back, 'q');
  const slot = () => ({ buffer: gl.createBuffer(), surfaceBuffer:gl.createBuffer(), surface:new Float32Array(560000), data: new Float32Array(1400000), count: 0, ranges: {}, plant: null, caps: new Float32Array(0) });
  const truth = slot(), est = slot();
  let trace;

  const st = {
    yaw: VIEWS.home.yaw, pitch: VIEWS.home.pitch, zoom: 1, compare: 'ghost', xray: false, hardware: true, device: null,
    // (wrist attitudes, hand-from-world: the gizmo compares them, and the world frame draws each hand at its own)
    world: false, att: { truth: null, estimate: null, label: '', note: '' },
    insets: { top: 0, right: 0, bottom: 0, left: 0 }, tints: [null, null, null, null, null], presence: [1, 1, 1, 1, 1], dirty: true, W: 1, H: 1, dpr: 1, lost: false,
  };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); st.lost = true; });

  function upload(s, plant, solved) {
    s.plant = plant;
    if (!plant) { s.count = 0; return; }
    const ranges = {}, mesh = handMesh(plant, { solved, buffer: s.data, surface:s.surface, hardware: st.hardware && !solved, detail: solved && st.compare === 'ghost' ? 1 : 2, forearm: true, open: st.xray && !solved, device: solved ? null : st.device, ranges });   // (a ghost needs less: about half the time)
    s.caps = handCapsules(plant, { forearm: true }).subarray(0, MAXC > 1 ? 8 * MAXC : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer); gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,s.surfaceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,s.surface.subarray(0,mesh.length/10*4),gl.DYNAMIC_DRAW);
    s.count = mesh.length / 10; s.ranges = ranges;
  }

  // ─── framing: the clear part of the screen, one frame or two (side by side, or stacked when tall) ───
  function frames() {
    const { W, H } = st, i = st.insets, x0 = i.left, y0 = i.top, w = Math.max(40, W - i.left - i.right), h = Math.max(40, H - i.top - i.bottom);
    const one = { x: x0, y: y0, w, h };
    if (st.compare !== 'split') return [one, one];
    return w >= h ? [{ x: x0, y: y0, w: w / 2, h }, { x: x0 + w / 2, y: y0, w: w / 2, h }]
      : [{ x: x0, y: y0, w, h: h / 2 }, { x: x0, y: y0 + h / 2, w, h: h / 2 }];
  }
  function camera(fr, R = null) {
    const { W, H } = st, f = 1 / Math.tan(FOV / 2), aspect = W / H;
    const dist = st.zoom * f * H / MARGIN * Math.max(HALF_H / fr.h, HALF_W / fr.w);
    const e = [Math.sin(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.cos(st.yaw) * Math.cos(st.pitch)];
    const pos = [CENTER[0] + e[0] * dist, CENTER[1] + e[1] * dist, CENTER[2] + e[2] * dist];
    const fwd = unit(sub(CENTER, pos)), right = unit(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
    const view = [right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, -dot(right, pos), -dot(up, pos), dot(fwd, pos), 1];
    // (an off-centre frustum: the hand sits in the middle of its frame, not of the screen)
    const ox = 2 * (fr.x + fr.w / 2) / W - 1, oy = 1 - 2 * (fr.y + fr.h / 2) / H, n = dist * .3, fa = dist * 3;
    const proj = [f / aspect, 0, 0, 0, 0, f, 0, 0, -ox, -oy, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0];
    const vp = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += proj[k * 4 + r] * view[c * 4 + k]; vp[c * 4 + r] = s; }
    // (the lights, set in the camera's frame and turned into the world's: key upper left, fill right, rim behind)
    const toWorld = (x, y, z) => unit([right[0] * x + up[0] * y - fwd[0] * z, right[1] * x + up[1] * y - fwd[1] * z, right[2] * x + up[2] * y - fwd[2] * z]);
    const cam = { vp, pos, kL: toWorld(-.72, .58, .69), fL: toWorld(.8, -.15, .45), rL: toWorld(.45, .5, -.75), pix: dist * 2 * Math.tan(FOV / 2) / H, fwd };
    return st.world && R ? placed(cam, displayFromHand(R)) : cam;
  }
  // (the world frame: a hand turned by M about CENTER. Folded into the camera: vp·M, and the eye and lights taken into
  // the hand's frame, so the shading, the capsule shadows and the X-ray all stay in the hand's own coordinates)
  function placed(cam, M) {
    const t = [0, 1, 2].map((i) => CENTER[i] - dot(M[i], CENTER)), m4 = [M[0][0], M[1][0], M[2][0], 0, M[0][1], M[1][1], M[2][1], 0, M[0][2], M[1][2], M[2][2], 0, t[0], t[1], t[2], 1];
    const vp = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += cam.vp[k * 4 + r] * m4[c * 4 + k]; vp[c * 4 + r] = s; }
    const back = (v) => [0, 1, 2].map((j) => M[0][j] * v[0] + M[1][j] * v[1] + M[2][j] * v[2]);   // Mᵀv
    const pos = back(sub(cam.pos, CENTER)).map((v, i) => v + CENTER[i]);
    return { ...cam, vp, pos, kL: back(cam.kL), fL: back(cam.fL), rL: back(cam.rL) };
  }

  function draw(s, cam, { ghost = 0, tints = null } = {}) {
    if (!s.count) return;
    gl.useProgram(hand);
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
    for (const [loc, n, o] of attrs) if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 40, o); }
    gl.uniform1f(hu.strapY,1000*(s.plant.sites?.[0]?.[1]??.033));
    gl.uniform1f(hu.equipped,s===truth && st.hardware && s.plant.sites?.length===1?1:0);
    gl.uniformMatrix4fv(hu.vp, false, cam.vp); gl.uniform3fv(hu.cam, cam.pos); gl.uniform1f(hu.ghost, ghost);
    gl.uniform3fv(hu.kL, cam.kL); gl.uniform3fv(hu.fL, cam.fL); gl.uniform3fv(hu.rL, cam.rL); gl.uniform1f(hu.pix, cam.pix);
    gl.uniform1f(hu.lite, ghost ? 1 : 0); gl.uniform1f(hu.fade, 0);
    gl.uniform2f(hu.res, st.W, st.H); gl.uniform2fv(hu.focus, st.focus); gl.uniform2fv(hu.aspect, st.aspect);
    gl.bindBuffer(gl.ARRAY_BUFFER,s.surfaceBuffer);gl.enableVertexAttribArray(surfaceLoc);
    gl.vertexAttribPointer(surfaceLoc,4,gl.FLOAT,false,16,0);
    if (s.caps.length) gl.uniform4fv(hu.caps, s.caps); gl.uniform1i(hu.ncap, s.caps.length / 8);
    const amber = [.94, .66, .38, ghost ? .5 : 0];
    if (!tints) { gl.uniform4fv(hu.tint, amber); gl.drawArrays(gl.TRIANGLES, 0, s.count); return; }
    // (finger by finger, each with its error's tint; palm and hardware plain)
    for (const k of ['palm', 0, 1, 2, 3, 4, 'hardware']) {
      const r = s.ranges[k]; if (!r || r[1] <= r[0]) continue;
      const t = typeof k === 'number' && tints[k] ? tints[k] : null, p = typeof k === 'number' ? st.presence[k] ?? 1 : 1;
      // (an uncertain finger is drawn faint: a fainter ghost, or greyed when the estimate is drawn solid)
      if (ghost && (p<=0 || typeof k!=='number')) continue;
      if (ghost) gl.uniform1f(hu.ghost, ghost * p);
      gl.uniform4fv(hu.tint, t ? (ghost ? [t[0], t[1], t[2], Math.max(.5, t[3] + .3)] : t) : !ghost && p < 1 ? [.56, .6, .62, .7 * (1 - p)] : amber);
      gl.drawArrays(gl.TRIANGLES, r[0] / 10, (r[1] - r[0]) / 10);
    }
  }

  function render() {
    if (st.lost || gl.isContextLost()) return;
    const W = canvas.width, H = canvas.height;
    gl.viewport(0, 0, W, H); gl.clearColor(.05, .07, .08, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const fr = frames();
    // backdrop, focused on the first frame
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(back);
    gl.disableVertexAttribArray(surfaceLoc);
    for (const [loc] of attrs) if (loc >= 0) gl.disableVertexAttribArray(loc);
    gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.enableVertexAttribArray(qLoc); gl.vertexAttribPointer(qLoc, 2, gl.FLOAT, false, 0, 0);
    const i = st.insets, cx = (i.left + (W - i.right - i.left) / 2) / W * 2 - 1, cy = 1 - (i.top + (H - i.top - i.bottom) / 2) / H * 2;
    st.focus = [cx, cy]; st.aspect = [Math.max(1, W / H), Math.max(1, H / W)];
    gl.uniform2fv(bu.focus, st.focus); gl.uniform2fv(bu.aspect, st.aspect); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(qLoc);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    const mode = st.compare, Rt = st.att.truth, Re = st.att.estimate ?? Rt;
    const camT = camera(fr[0], Rt), camA = camera(fr[0], Re), camB = camera(fr[1], Re);
    // (each frame of a split keeps to its own half: the forearm runs out of its frame)
    const clip = (f) => { if (mode === 'split') { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.round(f.x), Math.round(H - f.y - f.h), Math.round(f.w), Math.round(f.h)); } };
    clip(fr[0]);
    if (mode === 'estimate') draw(est, camA, { tints: st.tints });
    else draw(truth, camT);
    if (mode === 'split') { clip(fr[1]); draw(est, camB, { tints: st.tints }); }
    gl.disable(gl.SCISSOR_TEST);
    if (mode === 'ghost' && est.count) {
      if(trace===undefined){
        try { trace=ghostLayer(gl,tri); }
        catch(e){ console.warn('SIMCAP outline unavailable',e); trace=null; }
      }
      const drawn=trace?.(est,camA,st);
      gl.bindTexture(gl.TEXTURE_2D,reliefTexture);
      if(!drawn){
        // Reduced-opacity rim for devices unable to allocate the mask.
        gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false,false,false,false); draw(est,camA,{ghost:1});
        gl.colorMask(true,true,true,true); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        draw(est,camA,{ghost:1,tints:st.tints}); gl.disable(gl.BLEND);
      }
    }
    drawOverlay(fr, camA, camB, camT);
  }

  // ─── X-ray: the plant's own points, projected with the same cameras, on a 2D canvas above ───
  function drawOverlay(fr, camA, camB, camT) {
    if (!overlay) return;
    const g = overlay.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, overlay.width, overlay.height);
    const mode = st.compare, W = canvas.width, H = canvas.height;
    const P = (cam) => (p) => { const m = cam.vp, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(x / w + 1) / 2 * W, (1 - y / w) / 2 * H]; };
    if (st.att.truth && !preview) attitudeLayer(g, fr[0], P);
    if (!st.xray && mode !== 'bones') return;
    // Bones: both skeletons white, the truth dashed and the estimate solid, so colour is left for what separates them: the
    // gap between each true bone and its estimate is filled and hatched, yellow to red by the distance between the two.
    const gapBones = (prT, prE) => {
      const T = truth.plant, E = est.plant, s = st.dpr; if (!T) return;
      const mixp = (a, b, u) => a.map((v, k) => v + (b[k] - v) * u), heat = (mm, alpha) => { const u = clamp((mm - 4) / 21, 0, 1); return `rgba(255,${Math.round(205 - 150 * u)},${Math.round(70 - 10 * u)},${(alpha * clamp((mm - 2) / 5, 0, 1)).toFixed(3)})`; };
      const path = (pts, pr) => { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(...pr(p)) : g.moveTo(...pr(p))); };
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      if (E) T.fingers.forEach((f, i) => { const e = E.fingers[i].pts, N = 8;
        for (let j = 0; j < Math.min(f.pts.length, e.length) - 1; j++) for (let n = 0; n < N; n++) {
          const a0 = mixp(f.pts[j], f.pts[j + 1], n / N), a1 = mixp(f.pts[j], f.pts[j + 1], (n + 1) / N), b0 = mixp(e[j], e[j + 1], n / N), b1 = mixp(e[j], e[j + 1], (n + 1) / N);
          const mm = 1000 * Math.hypot(...a1.map((v, k) => v - b1[k])); if (mm < 2) continue;
          g.fillStyle = heat(mm, .42); g.beginPath(); g.moveTo(...prT(a0)); g.lineTo(...prT(a1)); g.lineTo(...prE(b1)); g.lineTo(...prE(b0)); g.fill();
          g.strokeStyle = heat(mm, .95); g.lineWidth = 1.1 * s; g.beginPath(); g.moveTo(...prT(a1)); g.lineTo(...prE(b1)); g.stroke();
        } });
      const halo = 'rgba(8,12,14,.6)';
      T.fingers.forEach((f) => { path(f.pts, prT); g.setLineDash([]); g.strokeStyle = halo; g.lineWidth = 3.4 * s; g.stroke(); path(f.pts, prT); g.setLineDash([4 * s, 4.5 * s]); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.6 * s; g.stroke(); });
      g.setLineDash([]);
      E?.fingers.forEach((f, i) => { const p = clamp(st.presence[i] ?? 1, 0, 1); g.globalAlpha = .35 + .65 * p;
        path(f.pts, prE); g.strokeStyle = halo; g.lineWidth = 5 * s; g.stroke(); path(f.pts, prE); g.strokeStyle = '#fff'; g.lineWidth = 2.6 * s; g.stroke();
        for (const q of f.pts) { g.beginPath(); g.arc(...prE(q), 3 * s, 0, TAU); g.fillStyle = '#fff'; g.fill(); } g.globalAlpha = 1; });
      for (const f of T.fingers) for (const q of f.pts) { g.beginPath(); g.arc(...prT(q), 3 * s, 0, TAU); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.3 * s; g.stroke(); }
      // how far a fingertip is off, where that is worth reading
      if (E) { g.font = `600 ${11 * s}px ui-monospace,monospace`; g.textAlign = 'left'; g.textBaseline = 'middle';
        T.fingers.forEach((f, i) => { const a = f.pts.at(-1), b = E.fingers[i].pts.at(-1), mm = 1000 * Math.hypot(...a.map((v, k) => v - b[k])); if (mm < 12) return;
          const [x, y] = mixp(prT(a), prE(b), .5), t = `${Math.round(mm)} mm`, w = g.measureText(t).width; g.fillStyle = 'rgba(8,12,14,.78)'; g.fillRect(x + 7 * s, y - 8 * s, w + 8 * s, 16 * s); g.fillStyle = heat(mm, 1); g.fillText(t, x + 11 * s, y); }); }
      g.restore();
    };
    // the ring magnets and the sensor alone, without a skeleton
    const hardwareMarks = (plant, cam) => { const pr = P(cam), s = st.dpr; g.lineWidth = 1.4 * s;
      for (const f of plant.fingers) { const m = f.marker; if (!m) continue; const a = pr(m.centre), b = pr(m.centre.map((v, k) => v + m.axis[k] * .012)); g.strokeStyle = '#7ae8e4'; g.beginPath(); g.arc(...a, 4.5 * s, 0, TAU); g.moveTo(...a); g.lineTo(...b); g.stroke(); } };
    const plot = (plant, cam, col, dashed) => {
      if (!plant) return; const pr = P(cam), s = st.dpr;
      g.lineWidth = 1.4 * s; g.setLineDash(dashed ? [4 * s, 3 * s] : []);
      plant.fingers.forEach((f, i) => { g.strokeStyle = col; g.beginPath(); f.pts.forEach((p, k) => k ? g.lineTo(...pr(p)) : g.moveTo(...pr(p))); g.stroke(); });
      g.setLineDash([]); g.lineWidth = 1.4 * s;
      plant.fingers.forEach((f) => { for (const p of f.pts) { g.beginPath(); g.arc(...pr(p), 2.2 * s, 0, TAU); g.fillStyle = col; g.fill(); } });
      for (const f of plant.fingers) { const m = f.marker; if (!m) continue; const a = pr(m.centre), b = pr(m.centre.map((v, k) => v + m.axis[k] * .012)); g.strokeStyle = '#f3c575'; g.beginPath(); g.arc(...a, 4.5 * s, 0, TAU); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
      (plant.sites || []).forEach((p, k) => { const q = pr(p); g.strokeStyle = '#7ae8e4'; g.beginPath(); g.arc(...q, 6 * s, 0, TAU); g.stroke(); g.fillStyle = '#a5ffff'; g.font = `${11 * s}px ui-monospace,monospace`; g.fillText(String.fromCharCode(65 + k), q[0] + 8 * s, q[1] + 4 * s); });
    };
    if (mode !== 'estimate' && st.xray) { if (st.hardware && truth.plant?.sites?.length === 1) puckInside(g, P(camT), truth.plant.sites[0], truth.plant.puck); if (mode === 'bones') { if (truth.plant) hardwareMarks(truth.plant, camT); } else plot(truth.plant, camT, '#d6e4dc', true); }
    if (mode === 'ghost' || mode === 'estimate') plot(est.plant, camA, '#eab777', false);
    if (mode === 'bones') gapBones(P(camT), P(camA));
    if (mode === 'split') plot(est.plant, camB, '#eab777', false);
    const flags = truth.plant && mode !== 'estimate' && mode !== 'bones' && st.xray && !st.device ? inspectFit(truth.plant) : [];   // (the check knows the Puck's case only)
    if (flags.length) { g.fillStyle = '#ffc28c'; g.font = `${11 * st.dpr}px ui-monospace,monospace`; g.fillText(`visual proxy fit: ${flags.length} possible overlap${flags.length > 1 ? 's' : ''}`, fr[0].x + 12 * st.dpr, fr[0].y + fr[0].h - 12 * st.dpr); }
  }

  // The same for a loaded housing and board: their own parts, by name, and the line from magnetometer A to the simulated sensor.
  function deviceInside(g, pr, site, puck, device) {
    const s = st.dpr, {p, spin} = devicePlace(device, site, puck), C = Math.cos(spin), Q = Math.sin(spin), at = (v) => pr(seated(puck, [p[0] + C * v[0] - Q * v[1], p[1] + Q * v[0] + C * v[1], p[2] + v[2]]));
    const line = (o, col, w) => { g.beginPath(); o.forEach((q, k) => k ? g.lineTo(...q) : g.moveTo(...q)); g.strokeStyle = col; g.lineWidth = w * s; g.stroke(); };
    const rim = Array.from({length: 32}, (_, k) => at([device.radius * Math.cos(k / 32 * TAU), device.radius * Math.sin(k / 32 * TAU), device.height])), a = pr(site), pts = device.marks.map(([t, col, v]) => [t, col, at(v)]);
    g.save(); for (const [t, col, q] of pts) if (/^magnetometer/.test(t)) { g.strokeStyle = col; g.lineWidth = 1.4 * s; g.beginPath(); g.arc(...q, 5 * s, 0, TAU); g.stroke(); }
    if (pts[0]) line([pts[0][2], a], 'rgba(122,232,228,.6)', 1);
    const area = -rim.reduce((t, q, k) => { const n = rim[(k + 1) % 32]; return t + q[0] * n[1] - n[0] * q[1]; }, 0) / 2, wide = Math.max(...rim.map((q) => Math.hypot(q[0] - rim[0][0], q[1] - rim[0][1])));
    if (st.compare === 'bones' || area < .3 * Math.PI * wide * wide / 4) { g.restore(); return; }
    const xs = rim.map((q) => q[0]), left = a[0] > Math.max(...xs), lx = left ? Math.min(...xs) - 8 * s : Math.max(...xs) + 8 * s, mid = at([0, 0, device.height / 2])[1];
    g.font = `${11 * s}px ui-monospace,monospace`; g.textAlign = 'left'; g.textBaseline = 'middle';
    pts.sort((m, n) => m[2][1] - n[2][1]).forEach(([t, col, q], i) => { const ly = mid + (i - (pts.length - 1) / 2) * 17 * s, w = g.measureText(t).width, tx = left ? lx - w - 5 * s : Math.min(lx, st.W - w - 8 * s); line([q, [left ? lx : tx, ly]], col, .9);
      g.fillStyle = 'rgba(12,18,20,.76)'; g.fillRect(tx, ly - 7.5 * s, w + 5 * s, 15 * s); g.fillStyle = col; g.fillText(t, tx + 2.5 * s, ly); });
    g.restore();
  }

  // Names for the open puck's parts (the mesh is hand-render's openPuck), the case as an outline where the cover was,
  // and a thin line from the magnetometer to A, where this view's simulation puts the sensor.
  function puckInside(g, pr, site, puck = null) {
    if (st.device) return deviceInside(g, pr, site, puck, st.device);
    const s = st.dpr, e = prototypeEnvelope(site, puck), [x, y, z0] = e.center, K = PUCK_V21, C = Math.cos((puck?.spin ?? 0) * Math.PI / 180), Q = Math.sin((puck?.spin ?? 0) * Math.PI / 180), at = (p, h) => pr(seated(puck, [x + C * p[0] - Q * p[1], y + Q * p[0] + C * p[1], z0 + h]));
    const rim = (R, h) => { const o = []; for (let k = 0; k <= 48; k++) o.push(at([R * Math.cos(k / 48 * TAU), R * Math.sin(k / 48 * TAU)], h)); return o; };
    const line = (o, col, w, dash = []) => { g.beginPath(); o.forEach((q, k) => k ? g.lineTo(...q) : g.moveTo(...q)); g.strokeStyle = col; g.lineWidth = w * s; g.setLineDash(dash.map((v) => v * s)); g.stroke(); g.setLineDash([]); };
    g.save(); for (const h of [.24, .74]) line(rim(e.radius, h * e.height), 'rgba(255,255,255,.4)', 1);
    line(rim(K.cell.radius, (K.cell.z0 + K.cell.z1) / 2), 'rgba(150,170,190,.75)', 1, [3, 3]);
    const c = at(K.chip.at, K.chip.z + .0005), a = pr(site); line([c, a], 'rgba(122,232,228,.6)', 1);
    g.strokeStyle = '#7ae8e4'; g.lineWidth = 1.4 * s; g.beginPath(); g.arc(...c, 5 * s, 0, TAU); g.stroke();
    // (no names in bones mode, where they would cover the fingers; else only while the board faces the viewer: seen from the edge or behind they would point at nothing visible)
    const face = rim(e.radius, e.height), wide = Math.max(...face.map((q) => Math.hypot(q[0] - face[0][0], q[1] - face[0][1])), Math.hypot(face[12][0] - face[36][0], face[12][1] - face[36][1]));
    const area = -face.reduce((t, q, k) => { const n = face[(k + 1) % face.length]; return t + q[0] * n[1] - n[0] * q[1]; }, 0) / 2;
    if (st.compare === 'bones' || area < .3 * Math.PI * wide * wide / 4) { g.restore(); return; }
    // the names in a column beside the case, top to bottom as the parts lie on screen
    const ex = [...rim(e.radius, 0), ...rim(e.radius, e.height)].map((q) => q[0]), left = a[0] > Math.max(...ex), lx = left ? Math.min(...ex) - 12 * s : Math.max(...ex) + 12 * s;
    const cell = rim(K.cell.radius, (K.cell.z0 + K.cell.z1) / 2).reduce((p, q) => (left ? q[0] < p[0] : q[0] > p[0]) ? q : p);
    const rows = [['magnetometer', '#7ae8e4', c], ['accelerometer + gyro', '#e8d9a8', at(K.imu.at, K.imu.z)], ['radio + processor', '#d8b974', at(K.radio.at, K.radio.z)], ['steel coin cell', '#b9c6d2', cell]].sort((p, q) => p[2][1] - q[2][1]);
    const mid = pr([x, y, z0 + e.height / 2])[1]; g.font = `${11 * s}px ui-monospace,monospace`; g.textAlign = 'left'; g.textBaseline = 'middle';
    rows.forEach(([t, col, q], i) => { const ly = mid + (i - 1.5) * 17 * s, w = g.measureText(t).width, tx = left ? lx - w - 5 * s : lx; line([q, [lx, ly]], col, .9);
      g.fillStyle = 'rgba(12,18,20,.76)'; g.fillRect(tx, ly - 7.5 * s, w + 5 * s, 15 * s); g.fillStyle = col; g.fillText(t, tx + 2.5 * s, ly); });
    g.restore();
  }

  // ─── attitude: the compass gizmo (always, when the view gives an attitude) and, in the world frame, a north ring
  // on the ground under the hand ───
  function attitudeLayer(g, f, P) {
    const s = st.dpr, cam = camera(f);
    if (st.world) {
      const pr = P(cam), y = CENTER[1] - .09, R0 = .075, ring = [];
      for (let k = 0; k <= 48; k++) { const a = k / 48 * TAU; ring.push(pr([CENTER[0] + Math.sin(a) * R0, y, CENTER[2] - Math.cos(a) * R0])); }
      g.strokeStyle = 'rgba(165,255,255,.22)'; g.lineWidth = 1.2 * s; g.beginPath(); ring.forEach((p, k) => k ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
      // (display −z is north: a tick and an N on the ring)
      const a = pr([CENTER[0], y, CENTER[2] - R0]), b = pr([CENTER[0], y, CENTER[2] - R0 - .018]);
      g.strokeStyle = 'rgba(243,197,117,.8)'; g.lineWidth = 2 * s; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      g.fillStyle = 'rgba(243,197,117,.9)'; g.font = `600 ${11 * s}px ui-monospace,monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', ...pr([CENTER[0], y, CENTER[2] - R0 - .03]));
    }
    const r = (Math.min(f.w, f.h) < 520 * s ? 38 : 46) * s, cx = f.x + f.w - r - 14 * s, cy = f.y - (st.insets.strip ?? 0) + r + 44 * s;   // (two lines of numbers above it)
    // (the camera's facing, display to world: east +x, south +z)
    const viewHeading = st.world ? ((Math.atan2(cam.fwd[0], -cam.fwd[2]) * 180 / Math.PI) + 360) % 360 : null;
    drawCompass(g, { cx, cy, r, s, truth: st.att.truth, estimate: st.att.estimate, label: st.att.label, note: st.att.note, viewHeading });
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';
  }

  // ─── input: drag to orbit, pinch or wheel to zoom, double tap to reset ───
  const pointers = new Map(); let pinch = 0, lastTap = 0, tapAt = null, moved = 0;
  if (!preview) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture?.(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0;
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    });
    canvas.addEventListener('pointermove', (e) => {
      const was = pointers.get(e.pointerId); if (!was) return; const now = [e.clientX, e.clientY]; pointers.set(e.pointerId, now);
      if (pointers.size === 1) { const dx = now[0] - was[0], dy = now[1] - was[1]; moved += Math.abs(dx) + Math.abs(dy); st.yaw += dx * .01; st.pitch = clamp(st.pitch + dy * .01, -1.45, 1.45); }
      else if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) st.zoom = clamp(st.zoom * pinch / d, .35, 2.5); pinch = d; moved += 99; }
      st.dirty = true; api.onCamera?.();
    });
    const up = (e) => {
      if (!pointers.delete(e.pointerId)) return; pinch = 0;
      if (e.type === 'pointerup' && moved < 8 && pointers.size === 0) {
        const t = performance.now(), here = [e.clientX, e.clientY];
        if (t - lastTap < 320 && tapAt && Math.hypot(here[0] - tapAt[0], here[1] - tapAt[1]) < 30) { api.view('home'); lastTap = 0; } else { lastTap = t; tapAt = here; }
      }
    };
    for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = clamp(st.zoom * Math.exp(e.deltaY * .0012), .35, 2.5); st.dirty = true; api.onCamera?.(); }, { passive: false });
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'Home') { e.preventDefault(); api.view('home'); return; }
      const d = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] }[e.key];
      if (d) { e.preventDefault(); st.yaw += d[0]; st.pitch = clamp(st.pitch + d[1], -1.45, 1.45); st.dirty = true; api.onCamera?.(); }
    });
  }

  function resize() {
    const dpr = Math.min(preview ? 1.5 : 2, window.devicePixelRatio || 1), r = canvas.getBoundingClientRect();
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; if (overlay) { overlay.width = W; overlay.height = H; } }
    st.W = W; st.H = H; st.dpr = dpr; st.dirty = true;
  }
  new ResizeObserver(resize).observe(canvas); resize();

  // (an eased camera move to a named view)
  let tween = null;
  const loop = (t) => {
    if (tween) { const k = clamp((t - tween.t0) / 420, 0, 1), e = k * k * (3 - 2 * k); st.yaw = tween.a.yaw + (tween.b.yaw - tween.a.yaw) * e; st.pitch = tween.a.pitch + (tween.b.pitch - tween.a.pitch) * e; st.zoom = tween.a.zoom + (tween.b.zoom - tween.a.zoom) * e; st.dirty = true; if (k >= 1) tween = null; }
    if (st.dirty) { st.dirty = false; render(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const api = {
    state: st,
    /** new hands to show (plants as hand-render takes them); null hides one */
    set({ truth: t, estimate: e, tints, presence } = {}) {
      if (t !== undefined && t !== truth.plant) upload(truth, t, false);
      if (e !== undefined && e !== est.plant) upload(est, e, true);
      if (tints) st.tints = tints;
      if (presence) st.presence = presence;
      st.dirty = true;
    },
    compare(mode) { const was = st.compare; st.compare = mode; if ((was === 'ghost') !== (mode === 'ghost')) upload(est, est.plant, true); st.dirty = true; },
    xray(on) { st.xray = on; upload(truth, truth.plant, false); st.dirty = true; },   // (X-ray takes the puck's cover off)
    /** wrist attitudes (hand-from-world 3×3, or null): the gizmo shows them; `label` says what the estimate is,
     *  `note` why there is none. The estimate's hand is drawn at the truth's attitude when it has none of its own. */
    attitude({ truth: t = null, estimate: e = null, label = '', note = '' } = {}) { st.att = { truth: t, estimate: e, label, note }; st.dirty = true; },
    /** the world frame: each hand at its own attitude, the camera orbiting the world (up stays up) */
    world(on) { st.world = on; api.view('home'); st.dirty = true; },
    /** a housing and board from files (device-model.mjs compose), or null for the drawn puck */
    device(d) {
      st.device = d; const room = 1400000 + (d ? Math.max(d.open.length, d.closed?.length ?? 0) : 0);
      if (truth.data.length < room) { truth.data = new Float32Array(room); truth.surface = new Float32Array(room / 10 * 4); }
      upload(truth, truth.plant, false); st.dirty = true;
    },
    hardware(on) { st.hardware = on; const t = truth.plant, e = est.plant; upload(truth, t, false); upload(est, e, true); st.dirty = true; },
    insets(i) { const s = st.dpr; st.insets = { top: i.top * s, right: i.right * s, bottom: i.bottom * s, left: i.left * s, strip: (i.strip ?? 0) * s }; st.dirty = true; },
    view(name) {
      const v = name === 'home' && st.world ? WORLD_HOME : VIEWS[name]; if (!v) return;
      // (the short way round)
      let yaw = v.yaw; while (yaw - st.yaw > Math.PI) yaw -= TAU; while (st.yaw - yaw > Math.PI) yaw += TAU;
      tween = { t0: performance.now(), a: { yaw: st.yaw, pitch: st.pitch, zoom: st.zoom }, b: { yaw, pitch: v.pitch, zoom: v.zoom ?? 1 } };
      api.onCamera?.();
    },
    onCamera: null,
    resize,
  };
  return api;
}



