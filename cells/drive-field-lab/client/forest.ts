import {sampleHeight} from './data';
import type {Field} from './data';
type V=[number,number,number];
const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul=(a:V,s:number):V=>[a[0]*s,a[1]*s,a[2]*s];
const sub=(a:V,b:V):V=>add(a,mul(b,-1));
const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:V):V=>mul(a,1/Math.max(.00001,Math.hypot(...a)));
function rng(seed:number){return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
export function classify(f:Field,x:number,z:number){const u=Math.max(0,Math.min(.999999,(x-f.box[0])/f.box[2])),v=Math.max(0,Math.min(.999999,(z-f.box[1])/f.box[3]));const ci=(Math.floor(v*f.coverSize)*f.coverSize+Math.floor(u*f.coverSize))*4,vi=(Math.floor(v*f.vectorSize)*f.vectorSize+Math.floor(u*f.vectorSize))*4;return {cover:f.cover[ci],blocked:Math.max(f.vectors[vi],f.vectors[vi+1],f.vectors[vi+2])>20};}
class FloatWriter {
 parts:Float32Array[]=[];part=new Float32Array(262144);used=0;length=0;
 push(...values:number[]){for(const v of values){if(this.used===this.part.length){this.parts.push(this.part);this.part=new Float32Array(262144);this.used=0;}this.part[this.used++]=v;this.length++;}}
 finish(){const out=new Float32Array(this.length);let at=0;for(const part of this.parts){out.set(part,at);at+=part.length;}out.set(this.part.subarray(0,this.used),at);return out;}
}
export interface Stand{wood:Float32Array;leaves:Float32Array;trees:number;origin:V;radius:number;triangles:number;}
// Procedural botanical assets. CPU constructs topology once; the GPU rasterises
// actual tapered branches and individual curved leaves, not opaque crown blobs.
export function buildStand(f:Field,cx=0,cz=0):Stand{
 const wood=new FloatWriter(),leaves=new FloatWriter();let count=0;const radius=105;
 function segment(a:V,b:V,r0:number,r1:number,seed:number){const axis=norm(sub(b,a)),u=norm(cross(axis,Math.abs(axis[1])>.95?[1,0,0]:[0,1,0])),v=cross(axis,u);const sides=r0>.25?10:6;const len=Math.hypot(...sub(b,a));
 const point=(j:number,t:number)=>{const angle=j/sides*Math.PI*2,rad=add(mul(u,Math.cos(angle)),mul(v,Math.sin(angle)));const pos=add(add(a,mul(sub(b,a),t)),mul(rad,(r0*(1-t)+r1*t)*(1+.06*Math.sin(j*3+seed))));return [...pos,...rad,j/sides*6.283*(r0*(1-t)+r1*t),dot(a,axis)+t*len,seed];};
 for(let j=0;j<sides;j++)wood.push(...point(j,0),...point(j+1,0),...point(j,1),...point(j+1,0),...point(j+1,1),...point(j,1));}
 function leaf(p:V,axis:V,size:number,type:number,random:()=>number){const n=norm(add(axis,[random()-.5,.6+random(),random()-.5])),u=norm(cross(n,Math.abs(n[1])>.95?[1,0,0]:[0,1,0]));const v=cross(n,u);leaves.push(...p,...mul(u,size*(type===1?.13:.48)),...mul(v,size),random(),type,random());}
 function tree(x:number,z:number,seed:number){const random=rng(seed),site=classify(f,x,z);if(site.blocked||![10,20,95].includes(site.cover))return;if(site.cover===20&&random()>.13)return;
 if(f.fixture&&Math.hypot(x-cx,z-cz)<9)return;count++;const conifer=[3,5,6].includes(f.biome)?random()<.85:random()<.16;const height=12+random()*15,base:V=[x,sampleHeight(f,x,z),z],trunk=.18+height*.017,lean:V=[(random()-.5)*1.6,0,(random()-.5)*1.6],tone=random();
 let prev=base;for(let k=1;k<=8;k++){const t=k/8;const next=add(base,[lean[0]*t*t,height*t,lean[2]*t*t]);segment(prev,next,trunk*Math.pow(1-(k-1)/8,1.2)+.02,trunk*Math.pow(1-t,1.2)+.02,tone);prev=next;}
 for(let k=0;k<6;k++){const a=k*2.399+random();const end:V=[x+Math.cos(a)*(1.3+random()),0,z+Math.sin(a)*(1.3+random())];end[1]=sampleHeight(f,end[0],end[2])+.03;segment(add(base,[0,.45,0]),end,trunk*.47,.025,tone);}
 function bough(a:V,dir:V,length:number,rad:number,depth:number){const bend=norm(add(dir,[(random()-.5)*.25,conifer?-.08:.27,(random()-.5)*.25]));const mid=add(a,mul(dir,length*.48)),end=add(mid,mul(bend,length*.52));segment(a,mid,rad,rad*.7,tone);segment(mid,end,rad*.7,rad*.36,tone);
 if(depth>0){const sides=conifer?2:3;for(let k=0;k<sides;k++){const angle=k*6.283/sides+random()*1.1;const spread=norm(add(bend,[Math.cos(angle)*.9,.12,Math.sin(angle)*.9]));bough(add(mid,mul(sub(end,mid),.2+k*.2)),spread,length*(.5+random()*.16),rad*.47,depth-1);}}
 else {const n=conifer?60:96;for(let k=0;k<n;k++){const t=random(),along=add(mid,mul(sub(end,mid),t));const p=add(along,[(random()-.5)*.9,(random()-.5)*.6,(random()-.5)*.9]);leaf(p,conifer?dir:[random()-.5,.3,random()-.5],conifer?.16+random()*.12:.075+random()*.065,conifer?4:0,random);}}
 }
 const n=conifer?17:12;for(let k=0;k<n;k++){const t=conifer?.28+k/n*.65:.38+k/n*.49,angle=k*2.399+tone*6.283;const a=add(base,[lean[0]*t*t,height*t,lean[2]*t*t]);const len=conifer?(1-t)*6.8:(2.1+random()*2.1)*(1-.35*t);bough(a,norm([Math.cos(angle),conifer?.02:.32+random()*.5,Math.sin(angle)]),len,trunk*.32*(1-t*.6),2);}
 }
 const gx=Math.floor(cx/15),gz=Math.floor(cz/15);for(let z=gz-7;z<=gz+7;z++)for(let x=gx-7;x<=gx+7;x++){const seed=Math.imul(x,73856093)^Math.imul(z,19349663)^5173,random=rng(seed);const px=(x+.15+random()*.7)*15,pz=(z+.15+random()*.7)*15;if(Math.hypot(px-cx,pz-cz)>radius-9||random()>.8)continue;tree(px,pz,seed);}
 // Habitat comes in patches. Dense litter under trees, grasses and flowers at
 // openings; enough actual blades to form silhouettes and cast thin shadows.
 const random=rng(8123+Math.floor(cx)*7+Math.floor(cz)*19);for(let k=0;k<69000;k++){const a=random()*6.283,r=Math.sqrt(random())*(k<45000&&f.fixture?12:65),x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r;const site=classify(f,x,z);if(site.blocked||[0,50,60,70,80].includes(site.cover))continue;const forest=[10,95].includes(site.cover),clearing=f.fixture&&r<11;const patch=.5+.5*Math.sin(x*.16+Math.sin(z*.12));if(forest&&!clearing&&random()>.19*patch)continue;
 const h=sampleHeight(f,x,z),height=(forest&&!clearing?.15:.35)+random()*.48;const p:V=[x,h,z];leaf(add(p,[0,height*.46,0]),[random()-.5,.05,random()-.5],height*.55,1,random);
 if(random()<.025&&(!forest||clearing)){leaf(add(p,[0,height*.85,0]),[0,1,0],.045+random()*.035,3,random);}
 }
 return {wood:wood.finish(),leaves:leaves.finish(),trees:count,origin:[cx,sampleHeight(f,cx,cz),cz],radius,triangles:wood.length/27+leaves.length/12*2};
}
export const forestVertex=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aUVSeed;
layout(location=3) in vec3 iCenter;
layout(location=4) in vec3 iU;
layout(location=5) in vec3 iV;
layout(location=6) in vec3 iData;
uniform mat4 uVP,uLightVP;
uniform int uLeaves,uShadowPass;
uniform float uTime;
uniform vec2 uJitter,uResolution;
out vec3 vWorld,vNormal;
out vec2 vUV;
out float vSeed,vType;
out vec4 vLight;
void main(){vec3 p=aPosition,n=aNormal;vUV=aUVSeed.xy;vSeed=aUVSeed.z;vType=-1.;
 if(uLeaves==1){vec2 corners[6]=vec2[6](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(-1,1),vec2(1,-1),vec2(1,1));vec2 q=corners[gl_VertexID%6];vUV=q*.5+.5;vSeed=iData.x;vType=iData.y;float grass=step(.5,vType)*(1.-step(1.5,vType));vec3 U=iU,V=iV;
 if(grass>.5){V=vec3(0,length(iV),0);p=iCenter+U*q.x*(1.-vUV.y*.9)+V*q.y;float bend=vUV.y*vUV.y; p.xz+=vec2(sin(uTime*.8+iCenter.x*.2),cos(uTime*.7+iCenter.z*.2))*.13*bend;n=normalize(cross(U,V));}
 else{n=normalize(cross(U,V));p=iCenter+U*q.x+V*q.y+n*(.07*length(V)*(1.-q.x*q.x));p.xz+=vec2(sin(uTime*.7+iCenter.x*.12),cos(uTime*.61+iCenter.z*.14))*.018;}
 }
 vWorld=p;vNormal=n;vLight=uLightVP*vec4(p,1.);gl_Position=(uShadowPass==1?uLightVP:uVP)*vec4(p,1.);if(uShadowPass==0)gl_Position.xy+=uJitter*2./uResolution*gl_Position.w;
}`;
export const forestFragment=`#version 300 es
precision highp float;
precision highp int;
in vec3 vWorld,vNormal;in vec2 vUV;in float vSeed,vType;in vec4 vLight;
out vec4 frag;
uniform sampler2D uWorld,uShadow,uBarkColour,uBarkNormal;
uniform int uBarkReady;
uniform vec3 uEye,uSun;
uniform float uWeather,uDay;
uniform int uShadowPass,uDebug;
uniform vec2 uResolution;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float visibility(){vec3 q=vLight.xyz/vLight.w*.5+.5;if(any(lessThan(q,vec3(0)))||any(greaterThan(q,vec3(1))))return 1.;float sum=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){float z=texture(uShadow,q.xy+vec2(i,j)/2048.).r;sum+=q.z-.001<z?1.:.08;}return sum/9.;}
void main(){vec2 q=vUV*2.-1.;bool leaf=vType>=0.;if(leaf){float width=sqrt(max(0.,1.-q.y*q.y));if(vType<.5&&abs(q.x)>width*(.85+.05*sin(q.y*35.)))discard;if(vType>3.5&&abs(q.x)>max(.12,.8*(1.-abs(q.y))))discard;if(vType>2.5&&vType<3.5){float a=atan(q.y,q.x);if(length(q)>.7+.22*cos(a*5.))discard;}}
 if(uShadowPass==1){frag=vec4(1);return;}
 float dist=length(vWorld-uEye);vec4 background=texelFetch(uWorld,ivec2(gl_FragCoord.xy),0);if(dist>background.a*2600.+max(.025,dist*.0005))discard;
 vec3 n=normalize(vNormal);if(!gl_FrontFacing)n=-n;float detail=1.-smoothstep(35.,100.,dist);vec3 base;float rough=.85;
 if(!leaf){float groove=abs(sin(vUV.x*6.283*17.+noise(vec2(vUV.x*25.,vUV.y*2.))*4.));base=mix(vec3(.045,.027,.013),vec3(.23,.16,.083),smoothstep(.08,.36,groove));base*=.65+.65*noise(vUV*vec2(70.,9.));float lichen=smoothstep(.65,.78,noise(vUV*vec2(40.,12.)+vSeed*20.));base=mix(base,vec3(.26,.29,.16),lichen*.7);n=normalize(n+vec3(sin(vUV.x*220.),0,cos(vUV.x*220.))*.12*detail);}
 else{base=mix(vec3(.032,.082,.013),vec3(.15,.23,.034),vSeed);if(vType>3.5)base*=vec3(.7,.85,.9);float vein=exp(-abs(q.x)*90.)+.22*pow(.5+.5*cos((abs(q.x)*2.+q.y)*45.),12.);base*=1.-vein*.22*detail;if(vType>2.5&&vType<3.5)base=mix(vec3(.78,.73,.58),vec3(.43,.24,.028),1.-smoothstep(.12,.3,length(q)));rough=.48;}
 if(!leaf&&uBarkReady==1){vec2 texUV=vUV+vec2(vSeed*3.,0.);base=pow(texture(uBarkColour,texUV).rgb,vec3(2.2));vec3 mapN=texture(uBarkNormal,texUV).xyz*2.-1.;vec3 px=dFdx(vWorld),py=dFdy(vWorld);vec2 ux=dFdx(texUV),uy=dFdy(texUV);vec3 tangent=normalize(px*uy.y-py*ux.y),bitangent=normalize(-px*uy.x+py*ux.x);n=normalize(tangent*mapN.x+bitangent*mapN.y+n*max(.1,mapN.z));}
 float shade=visibility(),ndl=max(dot(n,uSun),0.),nv=max(dot(n,normalize(uEye-vWorld)),.001);float wet=clamp(uWeather-1.,0.,1.);rough=mix(rough,.19,wet);vec3 view=normalize(uEye-vWorld),halfway=normalize(uSun+view);float nh=max(dot(n,halfway),0.),vh=max(dot(view,halfway),0.);float a2=pow(rough,4.),D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)),k=pow(rough+1.,2.)/8.;float G=nv/(nv*(1.-k)+k)*ndl/(ndl*(1.-k)+k);float F=.035+.965*pow(1.-vh,5.);
 vec3 ambient=mix(vec3(.065,.075,.035),vec3(.20,.26,.33),n.y*.5+.5);vec3 col=base*(ambient+vec3(1.55,1.35,.98)*ndl*shade*(1.-uWeather*.18))*uDay;
 if(leaf){float through=pow(max(dot(-view,uSun),0.),6.);col+=base*vec3(.6,.95,.20)*(through*.8+max(-dot(n,uSun),0.)*.3)*uDay*max(shade,.2);}
 col+=vec3(1.5,1.35,1.05)*D*G*F/max(4.*nv,.01)*shade*uDay;col*=1.-wet*.2;col+=base*vec3(.018,.03,.055)*(1.-uDay);
 float fog=1.-exp(-dist*(.00042+uWeather*.0012));col=mix(col,mix(vec3(.055,.085,.13),vec3(.48,.58,.56),uDay),fog);
 if(uDebug==1)col=leaf?vec3(.1,.7,.2):vec3(.8,.2,.05);if(uDebug==2)col=n*.5+.5;if(uDebug==4)col=vec3(1.-exp(-dist/140.));
 frag=vec4(max(col,vec3(0)),dist/2600.);
}`;
