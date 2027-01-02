#version 300 es
precision highp float;
precision highp int;
out vec4 frag;
uniform vec2 uResolution;
uniform sampler2D uDem,uCover,uVectors;
uniform vec4 uBox;
uniform vec3 uEye,uTarget;
uniform float uTime,uHour,uWeather,uBiome,uQuality;
uniform int uDebug,uCamera,uMeshForest;
uniform vec2 uJitter;
uniform vec3 uStand;
uniform sampler2D uMeshShadow;
uniform mat4 uLightVP;
float meshVisibility(vec3 p){vec4 l=uLightVP*vec4(p,1.);vec3 q=l.xyz/l.w*.5+.5;if(any(lessThan(q,vec3(0)))||any(greaterThan(q,vec3(1))))return 1.;float sum=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){sum+=q.z-.0015<texture(uMeshShadow,q.xy+vec2(i,j)/2048.).r?1.:.08;}return sum/9.;}
const float PI=3.14159265;
float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+1.),f.x),f.y),f.z);}
float fbm3(vec3 p){return n3(p)*.55+n3(p*2.03+7.)*.27+n3(p*4.11-9.)*.13+n3(p*8.17)*.05;}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.03+11.)*.27+noise(p*4.07-9.)*.12+noise(p*8.13)*.06;}
vec2 uv(vec2 p){return clamp((p-uBox.xy)/uBox.zw,vec2(0),vec2(1));}
float ground(vec2 p){vec2 sz=vec2(textureSize(uDem,0)),q=uv(p)*sz-.5,i=floor(q),f=fract(q);ivec2 a=ivec2(clamp(i,vec2(0),sz-1.)),b=ivec2(clamp(i+1.,vec2(0),sz-1.));return mix(mix(texelFetch(uDem,a,0).r,texelFetch(uDem,ivec2(b.x,a.y),0).r,f.x),mix(texelFetch(uDem,ivec2(a.x,b.y),0).r,texelFetch(uDem,b,0).r,f.x),f.y);}
float cover(vec2 p){return floor(texture(uCover,uv(p)).r*255.+.5);}
vec3 vectors(vec2 p){return texture(uVectors,uv(p)).rgb;}
float forest(vec2 p){float c=cover(p);float f=(abs(c-10.)<1.||abs(c-95.)<1.)?1.:((abs(c-20.)<1.)?.12:0.);vec3 v=vectors(p);return f*(1.-smoothstep(.04,.3,max(v.r,max(v.g,v.b))));}
float relief(vec2 p){return .055*(noise(p*7.)-.5)+.10*(noise(p*.85)-.5);}
float shelter(vec2 p){return forest(p)*(.6+.4*noise(p*.013));}
vec3 sunDir(){float a=(uHour-6.)/12.*PI;return normalize(vec3(cos(a)*.7,sin(a),.35));}
float capsule(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,v=b-a;return length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.))-r;}
vec2 choose(vec2 a,vec2 b){return a.x<b.x?a:b;}
float ellipsoid(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/max(k1,.0001);}
// Nine bounded neighbouring cells; crown radii never reach an unvisited cell.
// All shape detail is analytic world space, independent of output resolution.
vec2 trees(vec3 p,float detail){vec2 best=vec2(1e4,3.);vec2 cell=floor(p.xz/12.);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
 vec2 id=cell+vec2(i,j),r=vec2(hash(id),hash(id+17.));vec2 c=(id+.25+r*.5)*12.;float dx=length(p.xz-c);if(dx>7.)continue;if(uMeshForest==1&&length(c-uStand.xz)<105.)continue;
 float occupancy=forest(c);float stand=mix(.46,.98,smoothstep(.25,.7,noise(c*.025)));if(hash(id+73.)>occupancy*stand)continue;
 float base=ground(c),h=9.+pow(hash(id+9.),.65)*23.,age=.65+.35*noise(c*.021);h*=age;
 float family=hash(id+41.);bool conifer=(uBiome==5.||uBiome==6.||uBiome==3.)?family<.87:family<.12;
 bool palm=(uBiome==1.||uBiome==14.)&&family>.8;bool umbrella=uBiome==7.||uBiome==12.;
 float rad=conifer?2.1+r.x:3.1+r.x*1.7;float trunk=.09+h*.018;vec3 q=p-vec3(c.x,base,c.y);vec2 lean=(r-.5)*.07;q.xz-=lean*q.y;
 float bark=capsule(q,vec3(0),vec3(lean.x*h*.1,h*.87,lean.y*h*.1),trunk*(1.-clamp(q.y/h,0.,.9)*.65));best=choose(best,vec2(bark,2.));
 if(!palm&&q.y<h*.97&&dx<5.8){for(int b=0;b<6;b++){float a=float(b)*2.399+r.x*6.;float rise=.38+.07*float(b);float spread=conifer?clamp((1.-rise)/.65,.12,1.):1.;vec3 start=vec3(0,h*rise,0),end=start+vec3(cos(a)*rad*.88*spread,h*(conifer?-.025:.19),sin(a)*rad*.88*spread);float br=mix(.16,.055,float(b)/6.);
 best=choose(best,vec2(capsule(q,start,end,br),2.));
 if(detail>.15){for(int k=0;k<2;k++){float aa=a+(k==0?-.65:.65);vec3 tip=end+vec3(cos(aa)*rad*.35*spread,h*(conifer?.005:.07),sin(aa)*rad*.35*spread);best=choose(best,vec2(capsule(q,mix(start,end,.55),tip,br*.43),2.));}}
 if(q.y<1.4){vec3 root=vec3(cos(a)*(1.4+r.x),.025,sin(a)*(1.4+r.x));best=choose(best,vec2(capsule(q,vec3(0,.6,0),root,.12),2.));}
 }}
 float crown;
 if(conifer){float yy=q.y-h*.67;float rr=rad*clamp((h-q.y)/(h*.65),0.,1.);crown=max(length(q.xz)-rr,abs(yy)-h*.34);crown+=.16*sin(q.y*3.2);}
 else if(palm){float rr=length(q.xz);float angle=atan(q.z,q.x);float frond=abs(sin(angle*5.+r.x*6.));crown=max(abs(q.y-(h-.10*rr*rr))-.23,rr-rad*1.35);crown=max(crown,(frond-.28)*rr);}
 else{vec3 radii=vec3(rad*.72,umbrella?h*.12:h*.22,rad*.67);crown=ellipsoid(q-vec3(0,h*.80,0),radii);
 for(int l=0;l<4;l++){float a=float(l)*2.399+r.x*6.;vec3 off=vec3(cos(a)*rad*.45,(hash(id+float(l)*13.)-.5)*h*.13,sin(a)*rad*.45);crown=min(crown,ellipsoid(q-vec3(0,h*.79,0)-off,radii*vec3(.79,.8,.8)));}
 // Lower lateral boughs terminate in foliage, breaking the lollipop outline.
 for(int b=0;b<6;b++){float a=float(b)*2.399+r.x*6.;float rise=.38+.07*float(b);vec3 tip=vec3(cos(a)*rad*.88,h*(rise+.19),sin(a)*rad*.88);vec3 rr=vec3(rad*.42,h*.09,rad*.37);crown=min(crown,ellipsoid(q-tip,rr));}
 crown+=.055*sin(q.x*3.6)*sin(q.z*3.4)*sin(q.y*3.7);}
 // A porous volume of leaf clusters, not a displaced opaque shell. Wind bends
 // only the crown; the same field participates in camera and shadow rays.
 vec3 w=q+vec3(sin(uTime*.65+r.x*8.+q.y*.18),0,cos(uTime*.51+r.y*8.+q.y*.18))*.055*clamp(q.y/h,0.,1.);
 if(!palm){float macro=fbm3(w*1.05+vec3(r*19.,0.));
 crown=max(crown,(.35-macro)*1.15);
 // Repeated, jittered three-dimensional clusters supply holes and scalloped edges.
 float sc=conifer?.43:.63;
 float angle=r.x*6.28,tilt=.37+r.y*.6;vec3 domain=w;
 domain.xy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*domain.xy;
 domain.xz=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*domain.xz;
 domain+=.19*sin(domain.yzx*2.3+sin(domain.zxy*1.7));
 vec3 cell3=floor(domain/sc),local=fract(domain/sc)-.5;
 vec3 jitter=vec3(hash3(cell3),hash3(cell3+17.),hash3(cell3+39.))-.5;
 float cluster=(length((local-jitter*.24)*vec3(1.,1.3,1.))-(.43+.12*hash3(cell3+8.)))*sc;
 crown=max(crown,cluster);
 if(detail>.1)crown+=.022*sin(w.x*38.+w.y*16.)*sin(w.z*33.-w.y*19.)*detail;
 }
 best=choose(best,vec2(crown,3.));
 // Sparse boulders, fallen timber and low habitat have the same site identity.
 if(r.y>.88){vec3 rock=q-vec3(3.,.6,-2.);float d=ellipsoid(rock,vec3(1.1,.8,.7));best=choose(best,vec2(d,4.));}
 if(detail>0.&&r.y>.63&&q.y<1.8){vec3 v=q-vec3(-3.,.45,2.);float a=atan(v.z,v.x),rr=length(v.xz);float fern=max(abs(v.y-(.7-rr*.55))-.035,rr-1.1);fern=max(fern,(abs(sin(a*5.+r.x*5.))-.16)*rr);best=choose(best,vec2(fern,3.));}
 if(r.x>.93){float logD=capsule(q,vec3(-3.,.3,0),vec3(2.8,.7,2.),.22);best=choose(best,vec2(logD,2.));}
 }return best;}
float boxSDF(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
 vec2 rig(vec3 p){vec2 f=normalize((uTarget-uEye).xz),r=vec2(f.y,-f.x);vec2 center=uEye.xz+f*5.;vec2 v=p.xz-center;vec3 q=vec3(dot(v,r),p.y-ground(center),dot(v,f));float body=boxSDF(q-vec3(0,.8,0),vec3(.86,.36,1.6))-.07;float cabin=boxSDF(q-vec3(0,1.35,-.28),vec3(.72,.38,.78))-.08;float tyre=1e3;for(int k=0;k<4;k++){vec3 w=q-vec3(k%2==0?-.87:.87,.45,k<2?-1.05:1.05);tyre=min(tyre,max(length(w.yz)-.43,abs(w.x)-.19));}return choose(vec2(min(body,cabin),8.),vec2(tyre,9.));}
 vec2 mapScene(vec3 p,float dist){float h=ground(p.xz);vec3 v=vectors(p.xz);float water=max(v.g,abs(cover(p.xz)-80.)<1.?1.:0.);float d=(p.y-h-relief(p.xz))*.38;vec2 hit=vec2(d,water>.45?5.:(v.r>.2?6.:1.));
 if(v.b>.01){float bh=v.b*60.;hit=choose(hit,vec2(max(p.y-h-bh,-(p.y-h))*.65,7.));}
 if(dist<320.&&p.y-h<42.&&p.y-h>-.5)hit=choose(hit,trees(p,1.-smoothstep(45.,130.,dist)));
 if((uMeshForest==0||length(p.xz-uStand.xz)>65.)&&dist<52.&&p.y-h<1.2&&p.y-h>-.2&&water<.3&&v.r<.1&&v.b<.01){
 vec2 gi=floor(p.xz/1.4),rr=vec2(hash(gi+91.),hash(gi+37.)),gc=(gi+.2+rr*.6)*1.4;float g=ground(gc);vec3 q=p-vec3(gc.x,g,gc.y);float habitatPatch=noise(gc*.09),sh=shelter(gc);
 if(habitatPatch>.46&&rr.x>.30){float height=mix(.18,.85,rr.y)*(1.-sh*.5);for(int b=0;b<4;b++){float a=float(b)*2.399+rr.x*6.;vec3 tip=vec3(cos(a)*height*.32,height*(.6+.1*float(b)),sin(a)*height*.32);hit=choose(hit,vec2(capsule(q,vec3(0),tip,.014),10.));}}
 if(rr.y>.81){float pebble=ellipsoid(q-vec3(.25,.055,0),vec3(.14,.085,.10));hit=choose(hit,vec2(pebble,4.));}
 }
 if(uCamera==1)hit=choose(hit,rig(p));return hit;}
vec3 normalAt(vec3 p,float t,float mat){float e=max(.008,t*.00025);if(mat==1.||mat==5.||mat==6.){float span=max(.055,t*.0015);float h=ground(p.xz)+relief(p.xz),hx=ground(p.xz+vec2(span,0))+relief(p.xz+vec2(span,0)),hz=ground(p.xz+vec2(0,span))+relief(p.xz+vec2(0,span));vec3 n=normalize(vec3(h-hx,span,h-hz));return n;}
 vec2 k=vec2(1,-1);return normalize(k.xyy*mapScene(p+k.xyy*e,t).x+k.yyx*mapScene(p+k.yyx*e,t).x+k.yxy*mapScene(p+k.yxy*e,t).x+k.xxx*mapScene(p+k.xxx*e,t).x);}
vec3 sky(vec3 rd,vec3 sun){float day=smoothstep(-.12,.2,sun.y);float horizon=pow(1.-max(rd.y,0.),3.);vec3 c=mix(vec3(.008,.016,.038),mix(vec3(.17,.35,.48),vec3(.65,.71,.60),horizon),day);
 float sunset=exp(-abs(sun.y)*9.)*day;c+=vec3(.42,.14,.035)*sunset*pow(max(dot(rd,normalize(vec3(sun.x,.1,sun.z))),0.),5.);
 float disc=pow(max(dot(rd,sun),0.),1300.);c+=vec3(5.,3.9,2.1)*disc*day;
 // Eight samples through a world-anchored cloud slab, composited front to back.
 if(rd.y>.025){float trans=1.;for(int i=0;i<8;i++){float height=800.+float(i)*70.,t=(height-uEye.y)/rd.y;vec2 q=(uEye.xz+rd.xz*t+vec2(uTime*2.,0))*.00065;float density=smoothstep(.48-uWeather*.055,.73,fbm(q))* .24;vec3 lit=mix(vec3(.18,.22,.25),vec3(.87,.85,.75),float(i)/8.)*mix(.1,1.,day);c=c* (1.-density*trans)+lit*density*trans;trans*=1.-density;}}
 return c;}
float shadow(vec3 p,vec3 sun){if(sun.y<.02)return 0.;float res=1.,t=.25;for(int i=0;i<48;i++){vec3 q=p+sun*t;float d=mapScene(q,t).x;if(d<.012)return .035;res=min(res,12.*d/t);t+=clamp(d*.8,.06,4.);if(t>95.)break;}return clamp(res,.035,1.);}
vec3 material(vec3 p,vec3 n,float id,float dist){
 float detail=1.-smoothstep(45.,160.,dist),cv=cover(p.xz),sh=shelter(p.xz);vec3 c=vec3(.18,.21,.08);
 if(id==1.){
 float moss=smoothstep(.44,.73,fbm(p.xz*.19))*sh;float rock=1.-smoothstep(.40,.75,n.y);
 c=mix(vec3(.16,.22,.065),vec3(.135,.087,.042),sh);
 c=mix(c,vec3(.065,.13,.033),moss*.8);
 if(cv==60.)c=vec3(.40,.31,.19);if(cv==70.)c=vec3(.73,.80,.84);if(cv==40.)c=vec3(.30,.29,.09);if(cv==50.)c=vec3(.25,.24,.22);
 c=mix(c,vec3(.28,.29,.26),rock);c*=.65+.65*fbm(p.xz*.75);
 // Individual fallen leaves, with an oriented lamina and central vein.
 vec2 id2=floor(p.xz*7.),v=fract(p.xz*7.)-.5;float a=hash(id2)*6.28;v=mat2(cos(a),-sin(a),sin(a),cos(a))*v;
 float leaf=1.-smoothstep(.85,1.,length(v/vec2(.38,.16)));float vein=1.-smoothstep(.008,.026,abs(v.y));
 vec3 litter=mix(vec3(.20,.085,.025),vec3(.38,.25,.08),hash(id2+9.));litter*=1.-vein*.4;
 c=mix(c,litter,leaf*sh*detail*.72);c*=1.+(noise(p.xz*60.)-.5)*.18*detail;
 }
 if(id==2.){
 vec2 cell=floor(p.xz/12.),center=vec2(0);float best=1e6;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 id2=cell+vec2(i,j),r=vec2(hash(id2),hash(id2+17.)),cc=(id2+.25+r*.5)*12.;float d=length(p.xz-cc);if(d<best){best=d;center=cc;}}
 vec2 q=p.xz-center;float angle=atan(q.y,q.x);float furrow=abs(sin(angle*19.+noise(vec2(angle*4.,p.y*.6))*5.));float flakes=fbm(vec2(angle*8.,p.y*3.));
 c=mix(vec3(.065,.038,.018),vec3(.25,.18,.095),smoothstep(.08,.36,furrow));c*=.65+.65*flakes;
 float lichen=smoothstep(.63,.76,fbm3(p*4.));c=mix(c,vec3(.31,.36,.22),lichen*.65);
 float foot=exp(-max(p.y-ground(p.xz),0.)*1.6);c=mix(c,vec3(.07,.12,.035),foot*.5);
 }
 if(id==3.||id==10.){float variation=fbm3(p*.7);c=mix(vec3(.033,.095,.018),vec3(.18,.28,.046),variation);if(uBiome==5.||uBiome==6.)c*=vec3(.70,.86,.92);c*=.75+.5*n3(p*17.)*detail;if(id==10.)c*=vec3(.9,1.2,.8);}
 if(id==4.){float strata=.5+.5*sin(p.y*17.+fbm(p.xz*2.)*8.);c=mix(vec3(.16,.18,.18),vec3(.34,.34,.29),strata*.6);float fleck=smoothstep(.72,.88,n3(p*45.));c+=fleck*.08*detail;c=mix(c,vec3(.08,.14,.045),smoothstep(.58,.74,fbm3(p*3.))*max(n.y,0.));}
 if(id==6.)c=vec3(.13,.125,.105)*(.7+.5*noise(p.xz*25.));
 if(id==7.){vec2 brick=vec2(p.x+p.z+mod(floor(p.y/.24),2.)*.25,p.y);float mortar=step(.025,fract(brick.x*2.))*step(.08,fract(brick.y/.24));c=mix(vec3(.11,.12,.11),vec3(.32,.24,.17),mortar);c*=.7+.5*fbm3(p*7.);}
 if(id==8.)c=vec3(.22,.29,.12);if(id==9.)c=vec3(.02,.024,.02);
 return c;
}
float occlusion(vec3 p,vec3 n){float occ=0.,weight=1.;for(int k=0;k<4;k++){float d=.18+float(k)*.55;float h=mapScene(p+n*d,d).x;occ+=max(d-h,0.)*weight;weight*=.5;}return clamp(1.-occ*.55,.22,1.);}
float skyVisibility(vec3 p){float shade=0.;for(int k=0;k<3;k++){vec3 q=p+vec3(float(k-1)*1.7,4.+float(k)*4.,float(k%2)*2.);shade+=smoothstep(-.1,1.8,trees(q,0.).x);}return .22+.78*shade/3.;}
void main(){vec2 s=(gl_FragCoord.xy-uJitter-.5*uResolution)/uResolution.y;vec3 fw=normalize(uTarget-uEye),rt=normalize(cross(fw,vec3(0,1,0))),up=cross(rt,fw);vec3 rd=normalize(fw+rt*s.x*1.42+up*s.y*1.42),sun=sunDir();
 // Terrain has its own guaranteed budget: exhausting foliage work never turns ground into sky.
 float terrainT=.12;bool terrainFound=false;
 for(int i=0;i<220;i++){vec3 p=uEye+rd*terrainT;if(any(lessThan(p.xz,uBox.xy))||any(greaterThan(p.xz,uBox.xy+uBox.zw)))break;float d=(p.y-ground(p.xz))*.38;if(d<max(.025,terrainT*.0008)){terrainFound=true;break;}terrainT+=clamp(d,.04,60.);if(terrainT>2600.)break;}
 float t=.12;vec2 hit=vec2(0);bool found=false;int steps=0;int budget=uQuality<.5?192:(uQuality>1.5?640:384);
 for(int i=0;i<640;i++){if(i>=budget)break;steps=i;vec3 p=uEye+rd*t;if(any(lessThan(p.xz,uBox.xy))||any(greaterThan(p.xz,uBox.xy+uBox.zw)))break;hit=mapScene(p,t);if(hit.x<max(.009,t*.00035)){found=true;break;}t+=clamp(hit.x*.65,.012,t<320.?4.:36.);if(t>min(320.,terrainT))break;}
 if(!found&&terrainFound){t=terrainT;vec3 p=uEye+rd*t;vec3 v=vectors(p.xz);hit=vec2(0,max(v.g,abs(cover(p.xz)-80.)<1.?1.:0.)>.45?5.:(v.r>.2?6.:1.));found=true;}
 vec3 col=sky(rd,sun);float day=smoothstep(-.12,.15,sun.y);
 if(found){vec3 p=uEye+rd*t,n=normalAt(p,t,hit.y);float sh=shelter(p.xz),shade=shadow(p+n*.15,sun);if(uMeshForest==1)shade*=meshVisibility(p+n*.035);vec3 albedo=material(p,n,hit.y,t);float ndl=max(dot(n,sun),0.);float ao=occlusion(p+n*.035,n),sv=skyVisibility(p+n*.15);vec3 ambient=mix(vec3(.09,.12,.16),vec3(.23,.29,.34),sv);ambient*=.4+.6*max(n.y,0.);ambient+=vec3(.025,.025,.009)*(1.-max(n.y,0.));vec3 direct=vec3(1.65,1.42,1.05)*ndl*shade*(1.-uWeather*.19);
 col=albedo*(ambient*ao+direct)*day+albedo*vec3(.018,.030,.055)*(1.-day)*ao;
 if(hit.y==3.||hit.y==10.){float back=pow(max(dot(rd,sun),0.),4.);float wrap=clamp((dot(n,sun)+.5)/1.5,0.,1.);col+=albedo*vec3(.65,.9,.20)*(back*.7+wrap*.15)*day*max(shade,.25);}
 float wet=clamp(uWeather-1.,0.,1.);float rough=hit.y==3.?.65:hit.y==8.?.3:.85;rough=mix(rough,.22,wet);vec3 halfway=normalize(sun-rd);float nh=max(dot(n,halfway),0.),nv=max(dot(n,-rd),.001);float a2=pow(rough,4.);float D=a2/(PI*pow(nh*nh*(a2-1.)+1.,2.));float k=pow(rough+1.,2.)/8.;float G=(nv/(nv*(1.-k)+k))*(ndl/(ndl*(1.-k)+k));float fres=.035+.965*pow(1.-max(dot(halfway,-rd),0.),5.);col+=vec3(1.5,1.35,1.05)*D*G*fres/max(4.*nv,.01)*shade*day;
 col*=1.-wet*.22;
 if(hit.y==5.){vec2 wave=vec2(sin(p.x*1.7+uTime*1.6+p.z*.5),cos(p.z*2.1-uTime*1.2+p.x*.4));n=normalize(n+vec3(wave.x*.16,0,wave.y*.16));float fres=.025+.975*pow(1.-max(dot(n,-rd),0.),5.);col=mix(vec3(.035,.13,.12)*(.5+.5*day),sky(reflect(rd,n),sun),.35+.65*fres);col+=vec3(2.,1.7,1.1)*pow(max(dot(reflect(-sun,n),-rd),0.),140.)*day;}
 float fogDensity=.00032+uWeather*.0009;float low=exp(-max(p.y-ground(p.xz),0.)*.045);float optical=0.;float shafts=0.;for(int a=0;a<10;a++){float tt=t*(float(a)+.5)/10.;vec3 q=uEye+rd*tt;float agl=max(q.y-ground(q.xz),0.);float density=exp(-agl*.11)*(.4+.6*noise(q.xz*.014));optical+=density;float canopyGap=clamp(trees(q+sun*9.,0.).x*.3,0.,1.);shafts+=density*canopyGap;}
 float fog=1.-exp(-t*fogDensity*(.5+optical/10.));vec3 fogCol=mix(vec3(.055,.085,.13),vec3(.48,.58,.56),day);float phase=pow(max(dot(rd,sun),0.),8.);fogCol+=vec3(.3,.24,.12)*phase*day*(.3+shafts*.07);col=mix(col,fogCol,fog);
 if(uDebug==1)col=hit.y==1.?vec3(.5,.35,.12):hit.y==2.?vec3(.8,.2,.05):hit.y==3.?vec3(.1,.7,.2):hit.y==5.?vec3(.1,.3,.9):vec3(.6,.5,.6);
 if(uDebug==2)col=n*.5+.5;if(uDebug==4)col=vec3(1.-exp(-t/140.));if(uDebug==5)col=vec3(sh,1.-sh,.15);if(uDebug==6)col=vec3(cover(p.xz)/100.,forest(p.xz),vectors(p.xz).g);
 }
 if(uDebug==3)col=mix(vec3(.02,.15,.3),vec3(1.,.2,.02),float(steps)/float(budget));
 // Rain streaks are a light overlay, attenuated by overhead forest shelter.
 if(uWeather>1.&&uDebug==0){vec2 r=gl_FragCoord.xy;float streak=step(.989,hash(vec2(floor((r.x+r.y*.17)*.8),floor((r.y+uTime*170.)/13.))));col+=streak*.16*(1.-shelter(uEye.xz)*.75);}
 frag=vec4(max(col,vec3(0)),found?t/2600.:1.);
}
