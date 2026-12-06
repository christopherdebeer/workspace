
'use strict';
const $=s=>document.getElementById(s), C=$('scene'), P=new URLSearchParams(location.search);
if(P.has('capture'))document.body.classList.add('capture');
if(P.has('preview'))document.body.classList.add('preview');
function fallback(message){
  document.body.classList.add('fallback');
  $('error').hidden=false;
  $('error').textContent=message;
}

const gl=C.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true,premultipliedAlpha:false});
if(!gl)fallback('WebGL 2 isn’t available here. This still is rendered from the same model.');
else try{ init(); }catch(err){fallback('The live renderer could not start. Showing a still from the model.');console.error(err);}
function init(){
const VS=`#version 300 es
precision highp float;
layout(location=0)in vec3 pos;layout(location=1)in vec3 normal;layout(location=2)in float kind;
uniform mat3 R;uniform vec3 scale;uniform vec2 screen;uniform float lift; uniform float flex;
out vec3 p,n;out float m;
void main(){
 float k=smoothstep(.1,1.25,pos.y);
 vec3 q=pos+vec3(flex*k*k,0.,0.);
 vec3 w=R*vec3(q.x*scale.x,(q.y+1.13)*scale.y-1.13,q.z*scale.z)+vec3(0.,lift,0.);
 p=pos;n=normalize(R*(normal/scale));m=kind;
 gl_Position=vec4(w.x*screen.x,w.y*screen.y-.10,-w.z*.28,1.);
}`;
const FS=`#version 300 es
precision highp float;
in vec3 p,n;in float m;out vec4 outColor;
float hash(vec3 a){a=fract(a*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise(vec3 a){vec3 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 vec3 N=normalize(n),L=normalize(vec3(-.61,.82,.92)),F=normalize(vec3(.72,.18,.24));
 float diffuse=max(dot(N,L),0.),rim=pow(1.-abs(N.z),2.15),fill=max(dot(N,F),0.);
 if(m>.5){
  float powr=m<1.5?43.:24.;
  float light=pow(max(dot(N,normalize(L+vec3(0,0,1))),0.),powr);
  float base=.021+.021*diffuse+.018*rim;
  outColor=vec4(vec3(base,base*.70,base*.59)+vec3(.8,.87,.95)*light*(m<1.5?.76:.23),1.);
 }else{
  vec2 uv=vec2(p.x/.74,(p.y+.96)/.50);
  float belly=(1.-smoothstep(.93,1.06,length(uv)))*smoothstep(-.24,.23,p.z);
  vec3 orange=mix(vec3(.94,.29,.073),vec3(1.,.43,.122),smoothstep(-.35,1.1,p.y)*.46);
  vec3 color=mix(orange,vec3(1.,.633,.125),belly);
  float tex=noise(p*63.)*.60+noise(p*126.)*.40-.5;
  float detail=1.-smoothstep(.25,.91,length(fwidth(p*76.)));
  float light=.63+.39*diffuse+.13*fill+.10*rim+.13*max(dot(N,vec3(0.,-.6,.8)),0.);
  color=color*light+(tex*detail*.19)+vec3(.04,.031,.036)*rim;
  outColor=vec4(clamp(color,0.,1.),1.);
 }
}`;
const makeShader=(stage,code)=>{const s=gl.createShader(stage);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
const program=gl.createProgram();gl.attachShader(program,makeShader(gl.VERTEX_SHADER,VS));gl.attachShader(program,makeShader(gl.FRAGMENT_SHADER,FS));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
const loc=Object.fromEntries(['R','scale','screen','lift','flex'].map(n=>[n,gl.getUniformLocation(program,n)]));
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], norm=a=>mul(a,1/(Math.hypot(...a)||1));
const ctrl=[
[[.01,-1.13],[-.58,-1.13],[-.98,-.91],[-1.01,-.45]],
[[-1.01,-.45],[-1.06,.02],[-.68,.25],[-.42,.57]],
[[-.42,.57],[-.22,.83],[-.39,1.02],[-.51,1.16]],
[[-.51,1.16],[-.64,1.35],[-.38,1.42],[-.13,1.25]],
[[-.13,1.25],[.23,1.08],[.40,.75],[.47,.42]],
[[.47,.42],[.53,.20],[.54,.50],[.63,.54]],
[[.63,.54],[.79,.59],[1.04,.05],[1.04,-.32]],
[[1.04,-.32],[1.08,-.89],[.67,-1.13],[.01,-1.13]]
];
const edge=ctrl.flatMap(s=>Array.from({length:18},(_,i)=>{const t=i/18,u=1-t;return s[0].map((_,d)=>u*u*u*s[0][d]+3*u*u*t*s[1][d]+3*u*t*t*s[2][d]+t*t*t*s[3][d]);}));
const points=[],tri=[],material=[];
function vertex(p,m){points.push(p);material.push(m);return points.length-1;}
// A closed pillow built from the signed distance to the flame outline.
// Clip a planar triangular lattice against the outline, then join +Z and -Z at its shared rim.
const nx=64,ny=76,G=[];
function sd(x,y){
 let d=10,inside=false;
 for(let i=0,j=edge.length-1;i<edge.length;j=i++){
  const [ax,ay]=edge[j],[bx,by]=edge[i],dx=bx-ax,dy=by-ay;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
  d=Math.min(d,(x-ax-dx*t)**2+(y-ay-dy*t)**2);
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
 }return Math.sqrt(d)*(inside?1:-1);
}
for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
 let x=-1.15+i*2.32/nx,y=-1.24+j*2.73/ny;G.push({x,y,d:sd(x,y)});
}
const offsets=[-1,1,-(nx+1),nx+1];
let f=G.map(g=>Math.pow(Math.min(1,Math.max(0,g.d/.76)),.83));
for(let k=0;k<16;k++)f=f.map((v,i)=>G[i].d<=0?0:v*.59+offsets.reduce((s,o)=>s+(f[i+o]||0),0)*.1025);
const seam=new Map(),cache=new Map();
function gridAt(i,back){
 const k=(back?'b':'f')+i;
 if(!cache.has(k)){
  const g=G[i], taper=1-.18*Math.max(0,g.y)/1.35;
  cache.set(k,vertex([g.x,g.y,(back?-1:1)*.77*taper*Math.sqrt(f[i])],0));
 }return cache.get(k);
}
function rim(i,j){
 const k=Math.min(i,j)+':'+Math.max(i,j);
 if(!seam.has(k)){const a=G[i],b=G[j],t=a.d/(a.d-b.d);seam.set(k,vertex([a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,0],0));}
 return seam.get(k);
}
function skinFace(face){
 const poly=[];
 for(let j=0;j<3;j++){
  let a=face[j],b=face[(j+1)%3],inside=G[a].d>0,next=G[b].d>0;
  if(inside)poly.push([gridAt(a,false),gridAt(a,true)]);
  if(inside!==next){let q=rim(a,b);poly.push([q,q]);}
 }
 for(let j=1;j+1<poly.length;j++)tri.push([poly[0][0],poly[j][0],poly[j+1][0]],[poly[0][1],poly[j+1][1],poly[j][1]]);
}
for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){let a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;skinFace([a,b,d]);skinFace([a,d,c]);}
const skinTri=tri.slice(), skinNormals=Array.from({length:points.length},()=>[0,0,0]);
for(let t of skinTri){let [a,b,c]=t.map(i=>points[i]),v=cross(sub(b,a),sub(c,a));for(let i of t)skinNormals[i]=add(skinNormals[i],v);}
const adjacent=points.map(()=>new Set()),rimSet=new Set(seam.values());
for(const t of skinTri)for(let i=0;i<3;i++){adjacent[t[i]].add(t[(i+1)%3]);adjacent[t[i]].add(t[(i+2)%3]);}
for(let i=0;i<skinNormals.length;i++){
 const [x,y]=points[i],v=skinNormals[i];
 skinNormals[i]=rimSet.has(i)?norm([sd(x-.012,y)-sd(x+.012,y),sd(x,y-.012)-sd(x,y+.012),0]):norm(v);
}
for(let k=0;k<3;k++){
 const prev=skinNormals.slice();
 for(let i=0;i<prev.length;i++)if(!rimSet.has(i)){
  const ns=[...adjacent[i]], local=ns.reduce((a,j)=>add(a,prev[j]),[0,0,0]);
  skinNormals[i]=norm(add(mul(prev[i],.48),mul(local,.52/Math.max(1,ns.length))));
 }
}
const skin=skinNormals.slice();
function front(x,y){
 let best=null,depth=-Infinity;
 for(let t of skinTri){const [a,b,c]=t.map(i=>points[i]);let w=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(w)<1e-10)continue;
 let p=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/w,q=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/w,z=1-p-q;
 if(Math.min(p,q,z)<-1e-7)continue;
 let D=p*a[2]+q*b[2]+z*c[2];if(D<=depth)continue;
 depth=D;best={p:[x,y,D],n:norm(add(add(mul(skin[t[0]],p),mul(skin[t[1]],q)),mul(skin[t[2]],z)))};
 }if(!best)throw Error('A face anchor is off the body surface.');return best;
}
function ellipsoid(anchor,s,m){
 const R=norm(cross([0,1,0],anchor.n)),U=cross(anchor.n,R),start=points.length,nt=14,np=18;
 const vs=[];for(let j=0;j<=nt;j++){const b=Math.PI*j/nt;vs.push([]);for(let i=0;i<=np;i++){const a=2*Math.PI*i/np,ux=Math.sin(b)*Math.cos(a),uy=Math.cos(b),uz=Math.sin(b)*Math.sin(a);
 const q=add(anchor.p,add(add(mul(R,s[0]*ux),mul(U,s[1]*uy)),mul(anchor.n,s[2]*uz)));
 vs[j].push(vertex(q,m));skinNormals.push(norm(add(add(mul(R,ux/s[0]),mul(U,uy/s[1])),mul(anchor.n,uz/s[2]))));
 }}for(let j=0;j<nt;j++)for(let i=0;i<np;i++){const a=vs[j][i],b=vs[j][i+1],c=vs[j+1][i+1],d=vs[j+1][i];tri.push([a,b,c],[a,c,d]);}return {start,end:points.length};
}
const eyes=[-.29,.29].map(x=>{const a=front(x,-.36);a.p=add(a.p,mul(a.n,.012));const id=ellipsoid(a,[.066,.101,.043],1);return {...id,P:a.p,U:cross(a.n,norm(cross([0,1,0],a.n)))};});
function smile(){const first=points.length, path=Array.from({length:21},(_,i)=>{let t=i/10-1;let a=front(.104*t,-.49-.046*(1-t*t));return {...a,p:add(a.p,mul(a.n,.006))};});
 for(let j=0;j<path.length;j++){const pt=path[j],T=norm(sub(path[Math.min(j+1,path.length-1)].p,path[Math.max(j-1,0)].p)),V=norm(cross(T,pt.n));
 for(let i=0;i<10;i++){const a=i*Math.PI/5;const n=add(mul(pt.n,Math.cos(a)),mul(V,Math.sin(a)));const round=.72+.28*Math.sin(Math.PI*j/(path.length-1));vertex(add(pt.p,mul(n,.022*round)),2);skinNormals.push(n);
 if(j){let k=first+j*10+i,l=first+j*10+(i+1)%10;tri.push([k-10,l-10,l],[k-10,l,k]);}
 }}
}smile();
const packed=new Float32Array(points.length*7), idx=new Uint16Array(tri.flat());if(points.length>65535)throw Error('Mesh index overflow');
for(let i=0;i<points.length;i++)packed.set([...points[i],...skinNormals[i],material[i]],i*7);
const vbo=gl.createBuffer(),ibo=gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,packed,gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
for(let [a,n,o] of [[0,3,0],[1,3,12],[2,1,24]]){gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,28,o);}
gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
let yaw=Number(P.get('yaw')||0),pitch=Number(P.get('pitch')||0),orbit=false,drag=null,hopAt=-1e8,blinkAt=-1e8,lastBlink=1;
const limit=(v,a,b)=>Math.max(a,Math.min(b,v));const wrap=a=>((a+180)%360+360)%360-180;
const time=()=>performance.now()/1000;let dirty=true, frame=0;
function sync(){const y=Math.round(yaw),p=Math.round(pitch);$('yaw').value=y;$('pitch').value=p;$('yv').value=y+'°';$('pv').value=p+'°';$('view').textContent='Y '+y+'°   X '+p+'°';}
function redraw(t){
 let d=Math.min(2,window.devicePixelRatio||1),w=Math.min(1100,Math.round(C.clientWidth*d)),h=Math.min(1100,Math.round(C.clientHeight*d));
 if(C.width!==w||C.height!==h){C.width=w;C.height=h;dirty=true;}
 if(!dirty&&!orbit&&t-hopAt>1&&t-blinkAt>1&&lastBlink===1)return;
 if(orbit){yaw=wrap(yaw+.65);sync();}
 let f=t-hopAt,b=Math.max(0,Math.min(1,(f-.12)/.62)),jump=f>.12&&f<.74?.57*Math.sin(Math.PI*b):0;
 let s=f>=0&&f<.12?1-.13*Math.sin(Math.PI*f/.12):f>.74&&f<.96?1-.12*Math.sin(Math.PI*(f-.74)/.22):1;
 let bb=t-blinkAt;let blink=bb>0&&bb<.32?1-.91*Math.sin(Math.PI*bb/.32)**2:1;
 if(blink!==lastBlink){for(const e of eyes){for(let j=e.start;j<e.end;j++){const v=points[j];const d=dot(sub(v,e.P),e.U);packed.set(add(v,mul(e.U,d*(blink-1))),j*7);}gl.bufferSubData(gl.ARRAY_BUFFER,e.start*28,packed.subarray(e.start*7,e.end*7));}lastBlink=blink;}
 let yy=yaw*Math.PI/180,xx=pitch*Math.PI/180,cy=Math.cos(yy),sy=Math.sin(yy),cx=Math.cos(xx),sx=Math.sin(xx);
 gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.uniformMatrix3fv(loc.R,false,[cy,sx*sy,-cx*sy,0,cx,sx,sy,-sx*cy,cx*cy]);
 let zoom=.56;
 gl.uniform2f(loc.screen,zoom*Math.min(1,h/w),zoom*Math.min(1,w/h));
 gl.uniform3f(loc.scale,1/Math.sqrt(s),s,1/Math.sqrt(s));gl.uniform1f(loc.lift,jump);gl.uniform1f(loc.flex,jump*.04);
 gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_SHORT,0);
 let ctx=$('mini').getContext('2d');ctx.clearRect(0,0,40,40);let crop=Math.min(w,h);ctx.drawImage(C,(w-crop)/2,(h-crop)/2,crop,crop,0,0,40,40);
 dirty=false;frame++;C.dataset.rendered='true';
}
function loop(ms){redraw(ms/1000);requestAnimationFrame(loop);}
function rotate(y,p=0){orbit=false;$('orbit').setAttribute('aria-pressed','false');yaw=y;pitch=p;dirty=true;sync();}
$('yaw').oninput=e=>rotate(+e.target.value,pitch);$('pitch').oninput=e=>rotate(yaw,+e.target.value);
$('front').onclick=()=>rotate(0,0);$('side').onclick=()=>rotate(85,0);$('back').onclick=()=>rotate(179,0);
$('orbit').onclick=()=>{orbit=!orbit;$('orbit').setAttribute('aria-pressed',String(orbit));dirty=true;};
$('hop').onclick=()=>{hopAt=time();dirty=true;};$('blink').onclick=()=>{blinkAt=time();dirty=true;};
C.onpointerdown=e=>{C.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch];};
C.onpointermove=e=>{if(drag)rotate(wrap(drag[2]+(e.clientX-drag[0])*.65),limit(drag[3]+(e.clientY-drag[1])*.55,-55,55));};
C.onpointerup=C.onpointercancel=C.onlostpointercapture=()=>{drag=null;};
window.litStudio={pose(y,p){rotate(y,p);redraw(time());},frameAt(y,p,hop=-100,blink=-100){rotate(y,p);hopAt=hop>=0?0:-1e8;blinkAt=blink>=0?0:-1e8;redraw(hop>=0?hop:blink>=0?blink:100);},mesh:{vertices:points.length,triangles:tri.length,bodyTriangles:skinTri.length},readback(){return C.toDataURL('image/png');}};
sync();redraw(time());if(!P.has('capture')&&!P.has('preview'))requestAnimationFrame(loop);
}
