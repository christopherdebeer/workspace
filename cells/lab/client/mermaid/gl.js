import {chars,advance} from './font.js'
import {rgb} from './mesh.js'
const vert=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 finish;
layout(location=3) in float part;
uniform highp sampler2D poses;
uniform mat4 camera;
out vec3 P,N;
out vec4 material;
void main(){
  vec4 a=texelFetch(poses,ivec2(0,int(part)),0);
  vec4 b=texelFetch(poses,ivec2(1,int(part)),0);
  if(b.w==0.){gl_Position=vec4(-5.,-5.,-5.,1.);return;}
  float c=cos(a.w),s=sin(a.w);
  mat2 rot=mat2(c,s,-s,c);
  P=point*b.w;P.xz=rot*P.xz;P+=a.xyz;
  N=normal;N.xz=rot*N.xz;
  material=vec4(finish.rgb*b.rgb,finish.a);
  gl_Position=camera*vec4(P,1);
}`
const frag=`
in vec3 N,P;
in vec4 material;
uniform mat4 lightView;
uniform highp sampler2DShadow depthMap;
uniform vec3 eye;
uniform vec2 footprint;
uniform vec4 mounts[32];
uniform int mountCount;
uniform float texel;
out vec4 color;
const vec3 sun=vec3(-.4851,.80845,-.3335);
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float shade(vec3 n){
 vec3 uv=(lightView*vec4(P+n*.006,1)).xyz*.5+.5;
 if(any(greaterThan(abs(uv.xy-.5),vec2(.495))))return 1.;
 float sum=0.;
 float a=hash(gl_FragCoord.xy)*6.283;
 vec2 v=vec2(cos(a),sin(a));
 mat2 r=mat2(-.737,.676,-.676,-.737);
 float kernel=texel*(P.y<-.3?9.0:P.y<.1?5.:2.3);
 for(int i=0;i<12;i++){
   sum+=texture(depthMap,vec3(uv.xy+v*kernel*sqrt((float(i)+.5)/12.),uv.z-.00045));
   v=r*v;
 }
 return sum/12.;
}
void main(){
 vec3 n=normalize(N);
 float l=max(0.,dot(n,sun)),nv=max(.001,dot(n,eye));
 float grit=hash(gl_FragCoord.xy)-.5;
 vec3 base=material.rgb;
 float metal=clamp(material.w,0.,1.);
 float shadow=shade(n);
 float ao=1.;
 if(material.w<-.5){
   vec2 q=abs(P.xz)-footprint+.4;
   float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.4;
   float oc=exp(-max(0.,d)*4.8);
   vec3 paper=base-vec3(.19,.18,.16)*oc-(1.-shadow)*vec3(.14,.132,.124);
   color=vec4(paper+grit*.019,1.);return;
 }
 if(P.y<.03)ao=.87;
 if(P.y>=.03&&P.y<.1){
   for(int i=0;i<mountCount;i++){
     vec4 box=mounts[i];
     vec2 q=abs(P.xz-box.xy)-abs(box.zw);
     float d=box.z<0.?length(P.xz-box.xy)+box.z:length(max(q+.13,0.))-.13;
     ao*=1.-.49*exp(-max(0.,d)*5.1);
   }
 }
 float ambient=.42+.212*n.y;
 vec3 light=vec3(.93,.955,1.)*ambient+shadow*l*vec3(.415,.39,.345);
 light+=vec3(.27,.225,.18)*max(0.,dot(n,vec3(.58,-.6,.55)));
 vec3 r=reflect(-eye,n);
 // A long studio softbox, skylight and a dark strip facing the brushed metal.
 float strip=smoothstep(.88,.965,dot(r,normalize(vec3(-.54,.8,-.64))));
 float band=smoothstep(.82,.94,abs(r.x*.72+r.z*.694))*.65;
 float grad=smoothstep(-.65,.7,r.y);
 vec3 env=mix(vec3(.22,.207,.19),vec3(1.06,1.09,1.14),grad);
 env*=.32+.68*smoothstep(.01,.23,abs(r.y+.09));
 env+=vec3(.92,.89,.85)*(strip*1.4+band);
 env+=.34*smoothstep(.905,.974,abs(.86*r.x-.51*r.z));
 env*=.51+.49*shadow;
 float fres=pow(1.-clamp(nv,0.,1.),4.);
 float glint=pow(max(0.,dot(reflect(-sun,n),eye)),28.)*shadow;
 vec3 c=mix(base*light*ao,base*(.115+.77*env)*ao,metal);
 c+=(.045+.34*metal)*strip+glint*(.11+.6*metal)+fres*.145;
 if(material.w>1.5){
   c=base*light*.925+vec3(.92,.98,1.)*(strip*.87+glint*.45+fres*.3);
   c+=vec3(.19,.17,.135)*smoothstep(.975,.995,abs(r.x));
 }
 c=min(c,vec3(.78))+max(c-.78,vec3(0.))/(1.+4.2*max(c-.78,vec3(0.)));
 c+=grit*(.018+metal*.034);
 color=vec4(c,1.);
}`
const textVert=`
layout(location=0) in vec4 glyph;
layout(location=1) in vec4 tint;
out vec2 uv;
out vec4 ink;
out vec4 plate;
uniform vec2 res;
void main(){
 vec2 q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
 uv=(vec2(mod(glyph.w,16.),floor(glyph.w/16.))+.5+.5*q)/vec2(16.,14.);
 ink=tint;
 vec2 sz=glyph.w<0.?vec2(-glyph.w,glyph.z):vec2(glyph.z*.75);
 plate=vec4(q*sz,sz.x,glyph.w<0.?sz.y:0.);
 vec2 p=(glyph.xy+q*sz)/res;
 gl_Position=vec4((p*2.-1.)*vec2(1,-1),0,1);
}`
const textFrag=`
in vec2 uv;
in vec4 ink;
in vec4 plate;
uniform sampler2D font;
out vec4 color;
void main(){
 if(plate.w>0.){
   vec2 q=abs(plate.xy)-plate.zw+4.;
   float d=length(max(q,0.))+min(max(q.x,q.y),0.)-3.4;
   color=vec4(ink.rgb,ink.w*(1.-smoothstep(-.45,.45,d)));return;
 }
 float s=texture(font,uv).r;
 float w=clamp(fwidth(s)*.6,.01,.22);
 float a=smoothstep(.465-w,.465+w,s);
 
 color=vec4(ink.rgb,a*ink.w);
}`
const {sin,cos,abs,max,min}=Math
function project(yaw,pitch,w,h,scale,ox,oy,range){
 const c=cos(yaw),s=sin(yaw),u=cos(pitch),v=sin(pitch)
 const right=[c,0,-s],up=[-v*s,u,-v*c],eye=[s*u,v,c*u],m=[]
 for(let i=0;i<3;i++)m.push(right[i]*scale*2/w,up[i]*scale*2/h,-eye[i]/range,0)
 m.push(ox*2/w-1,1-oy*2/h,0,1)
 return {eye,m,xy:(x,y,z)=>[ox+(x*c-z*s)*scale,oy-(-v*(x*s+z*c)+u*y)*scale]}
}
export function camera(model,w,h,view,preview){
 const {X,Z}=model
 const tall=w<h*.93
 const yaw=(tall?1.48:.19)+view.yaw,pitch=max(.235,min(1.568,(tall?1.1:.82)+view.pitch))
 const a=abs(cos(yaw)),b=abs(sin(yaw)),px=2*(a*X+b*Z),py=2*(a*Z+b*X)*sin(pitch)+1.68*cos(pitch)
 const top=preview?5:h<=510?46:w<660?79:81,foot=preview?5:h<=510?78:w<660?168:151
 const s=min((w-(preview?14:w<660?25:86))/px,max(90,h-top-foot)/py)*view.zoom
 const cx=w*.5+view.x,cy=(h+top-foot)*.5+view.y+.27*s*cos(pitch)
 return {...project(yaw,pitch,w,h,s,cx,cy,max(30,2*(X+Z))),scale:s,cx,cy}
}
export async function renderer(canvas,asset){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,depth:true})
 if(!gl)throw Error('This instrument needs WebGL 2. Enable hardware acceleration and reload.')
 function program(v,f){
   const p=gl.createProgram()
   for(const [kind,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
     const sh=gl.createShader(kind)
     gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+src);gl.compileShader(sh)
     if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
     gl.attachShader(p,sh)
   }
   gl.linkProgram(p)
   if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
   const loc={}
   return ()=>{gl.useProgram(p);return k=>loc[k]??=gl.getUniformLocation(p,k)}
 }
 const depth=program(vert,'void main(){}'),surface=program(vert,frag),type=program(textVert,textFrag)
 const createBuffer=(attr,instanced=false)=>{
   const vao=gl.createVertexArray(),buf=gl.createBuffer()
   gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf)
   let offset=0
   for(const [i,size] of attr.entries()){
     gl.vertexAttribPointer(i,size,gl.FLOAT,false,attr.reduce((s,a)=>s+a,0)*4,offset)
     gl.enableVertexAttribArray(i);gl.vertexAttribDivisor(i,+instanced);offset+=size*4
   }
   return data=>{
     gl.bindVertexArray(vao)
     if(data){gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,instanced?gl.STREAM_DRAW:gl.STATIC_DRAW)}
   }
 }
 const mesh=createBuffer([3,3,4,1]),ix=gl.createBuffer(),labels=createBuffer([4,4],true)
 function texture(unit,filter){
   gl.activeTexture(gl.TEXTURE0+unit);const tex=gl.createTexture()
   gl.bindTexture(gl.TEXTURE_2D,tex)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
   return tex
 }
 const shadowSize=location.search.includes('preview')?1024:2048
 const z=texture(1,gl.LINEAR)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
 const fb=gl.createFramebuffer()
 gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,z,0)
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer unavailable')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 const img=new Image();img.src=asset+'current.png';await img.decode()
 texture(2,gl.LINEAR)
 gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img)
 texture(0,gl.NEAREST)
 let last,poses,light,mounts
 return (model,cam,frame,text)=>{
   if(last!==model){
     mesh(model.v);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ix);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.i,gl.STATIC_DRAW)
     poses=new Float32Array(model.poses.length*8)
     if(model.poses.length>gl.getParameter(gl.MAX_TEXTURE_SIZE))throw Error('Too many moving parts for this device.')
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,2,model.poses.length,0,gl.RGBA,gl.FLOAT,null)
     const r=Math.hypot(model.X,model.Z)+1.15
     light=project(-2.173,.941,2,2,1/r,1,1,r+5).m
     mounts=model.g.nodes.slice(0,32).flatMap(n=>[n.x,n.z,n.wide?.74:n.role==='wheel'?-n.r-.23:-.71,n.span/2])
     last=model
   }else mesh()
   for(let i=0;i<model.poses.length;i++){
     const p=model.poses[i](frame)
     if(!p){poses[8*i+7]=0;continue}
     poses.set([p[0],p[1],p[2],p[3]||0,...(p[4]?rgb(p[4]):[1,1,1]),p[5]??1],i*8)
   }
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,2,model.poses.length,gl.RGBA,gl.FLOAT,poses)
   gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND)
   gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,shadowSize,shadowSize)
   gl.clear(gl.DEPTH_BUFFER_BIT)
   const d=depth();gl.uniformMatrix4fv(d('camera'),false,light);gl.uniform1i(d('poses'),0)
   gl.drawElements(gl.TRIANGLES,model.i.length-model.skip,gl.UNSIGNED_INT,model.skip*4)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null)
   gl.viewport(0,0,canvas.width,canvas.height)
   gl.clearColor(.932,.921,.89,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   const s=surface();gl.uniformMatrix4fv(s('camera'),false,cam.m);gl.uniformMatrix4fv(s('lightView'),false,light)
   gl.uniform1i(s('poses'),0);gl.uniform1i(s('depthMap'),1);gl.uniform1f(s('texel'),1/shadowSize)
   gl.uniform4fv(s('mounts[0]'),mounts);gl.uniform1i(s('mountCount'),mounts.length/4)
   gl.uniform3fv(s('eye'),cam.eye);gl.uniform2f(s('footprint'),model.X,model.Z)
   gl.drawElements(gl.TRIANGLES,model.i.length,gl.UNSIGNED_INT,0)
   if(!text.length)return
   const data=[]
   for(const {str,x,y,size,col='1d2324'} of text){
     const codes=[...str].map(c=>{const i=chars.indexOf(c);return i<0?31:i})
     let left=x-codes.reduce((a,i)=>a+advance[i]*size,0)/2
     data.push(x,y,size*.76,-(x-left+5),...rgb(col),.94)
     for(const i of codes){const a=advance[i]*size;if(i)data.push(left+a/2,y,size,i,...rgb("fffdef"),1);left+=a}
   }
   labels(new Float32Array(data));gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
   const t=type();gl.uniform1i(t('font'),2);gl.uniform2f(t('res'),innerWidth,innerHeight)
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,data.length/8)
 }
}
