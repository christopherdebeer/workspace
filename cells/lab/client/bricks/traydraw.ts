/**
 * Drawing the tray and the loose bricks in it, every way up. The same plastic and the same sun as the build's. Its shadows
 * are from a picture of the heap as the sun sees it; how deep in the heap a place is, and what colours are round it, from
 * a picture of it from straight above, looked at more and more coarsely (`uAbove`): so it's dark down between the bricks.
 */
import { PLATE, type C3 } from './build';
import { linear, rgbOf } from './colours';
import { AROUND, COPY_F, FULL_V, HEAD, SHOWN, SHOW_F, STUD_H } from './glsl';
import { type Heap, type Loose } from './heap';
import { Picture, program, spread, type Prog } from './picture';
import { boxMesh, studMesh } from './meshes';
import { cross, unit, type Cam } from './view';

/** how high its sides are, back and front; and how far out its rim goes */
export const SIDE = 5.2, FRONT = 3.4, RIM = 3;
const SUN: C3 = unit([-0.42, 1, 0.5]), TOP = 14, PLASTIC: C3 = [0.62, 0.63, 0.62], ABOVE = 128, SHADE = 1024;

const V = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aOff; layout(location=3) in vec3 aScale; layout(location=4) in vec4 aCol; layout(location=5) in float aKind; layout(location=6) in vec4 aTurn;
uniform mat4 uVP; uniform vec2 uShake; out vec3 vW, vL, vN; flat out vec3 vS; flat out vec4 vC; flat out float vK; flat out vec4 vT;
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vW=aOff+rot(aTurn,aPos*aScale); vL=aPos; vN=aNor; vS=aScale; vC=aCol; vK=aKind; vT=aTurn; gl_Position=uVP*vec4(vW,1.); gl_Position.xy+=uShake*gl_Position.w; }`;
const SHADE_F = `${HEAD}void main(){}`;
const ABOVE_F = `${HEAD}in vec3 vW; flat in vec4 vC; out vec4 o; void main(){ o=vec4(vC.rgb,clamp(vW.y/${TOP.toFixed(1)},0.,1.)); }`;
/** kinds: 0 a brick, 1 the tray */
const F = `${HEAD}
precision highp sampler2DShadow;
in vec3 vW, vL, vN; flat in vec3 vS; flat in vec4 vC; flat in float vK; flat in vec4 vT; out vec4 o;
uniform vec3 uEye, uSun, uGround; uniform float uStud; uniform mat4 uSunVP; uniform sampler2DShadow uShade; uniform sampler2D uAbove; uniform vec2 uWide;
${AROUND}${SHOWN}
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 back(vec4 q, vec3 v){ return rot(vec4(-q.xyz,q.w),v); }
float sunlight(vec3 w){ vec4 p=uSunVP*vec4(w,1.); vec3 c=p.xyz*.5+.5; float s=0.; const float k=.9/${SHADE.toFixed(1)}; s+=texture(uShade,c+vec3(k,k*.4,0.))+texture(uShade,c+vec3(-k*.4,k,0.))+texture(uShade,c+vec3(-k,-k*.4,0.))+texture(uShade,c+vec3(k*.4,-k,0.)); return s*.25; }
/* how much of what's round about is hidden there, and by what colour */
vec4 hidden(vec3 p, vec3 n){
  vec3 c=vec3(0.); float h=0., w=0.; for(int i=0;i<4;i++){ float s=.42*exp2(float(i)), k=i==0?.5:i==1?.9:i==2?1.:.7; vec4 a=textureLod(uAbove,(p.xz+n.xz*s*.8)*vec2(1.,-1.)/(uWide*2.)+.5,log2(s*${(ABOVE / 16).toFixed(1)})); float up=clamp((a.a*${TOP.toFixed(1)}-p.y-n.y*s*.15)/(s*1.3),0.,1.); h+=up*k; c+=a.rgb*up*k; w+=k; }
  return vec4(c/w,h/w);
}
/* a brick's underside: hollow, with a tube between each four studs, or a pin between each two. Where a look into it ends, and how lit that is */
vec3 under(vec3 q, vec3 d, vec3 col, out vec3 n, out float deep){
  const float T=.15; float c=vS.y-.13; vec2 lo=vec2(T), hi=vS.xz-T; n=vec3(0.,-1.,0.); deep=0.;
  if(any(lessThan(q.xz,lo))||any(greaterThan(q.xz,hi))) return col;
  vec2 tw=mix(lo,hi,step(0.,d.xz)); tw=(tw-q.xz)/(abs(d.xz)+1e-5)*sign(d.xz); float t=c/max(d.y,1e-4); if(tw.x<t){ t=tw.x; n=vec3(-sign(d.x),0.,0.); } if(tw.y<t){ t=tw.y; n=vec3(0.,0.,-sign(d.z)); }
  bool pins=vS.x<1.5||vS.z<1.5; float r=pins?.16:.405; vec2 first=vec2(vS.x<1.5?.5:1.,vS.z<1.5?.5:1.); float A=dot(d.xz,d.xz)+1e-6;
  for(int i=0;i<6;i++) for(int j=0;j<6;j++){
    vec2 m=first+vec2(float(i),float(j)); if(m.x>vS.x-.4||m.y>vS.z-.4||(vS.x<1.5&&i>0)||(vS.z<1.5&&j>0)) break; if(vS.x<1.5&&vS.z<1.5) break; if(pins&&((vS.x<1.5&&m.y>vS.z-.9)||(vS.z<1.5&&m.x>vS.x-.9))) break;
    vec2 e=q.xz-m; float l=length(e); if(l<r&&(pins||l>r-.1)){ n=vec3(0.,-1.,0.); deep=0.; return col; }
    float B=dot(e,d.xz), C=dot(e,e)-(l<r?(r-.1)*(r-.1):r*r), D=B*B-A*C; if(D<0.) continue; float s=(-B+(l<r?1.:-1.)*sqrt(D))/A; if(s>0.&&s<t){ t=s; vec2 f=(e+d.xz*s)/r; n=l<r?-vec3(f.x,0.,f.y):vec3(f.x,0.,f.y); }
  }
  deep=t*d.y; return col;
}
void main(){
  vec3 g=normalize(vN), n=g, V=normalize(uEye-vW), base=vC.rgb, a=abs(g), at=vW; float ao=1., sun=1.; bool tray=vK>.5;
  if(uStud<.5){
    vec3 q=vL*vS, hi=vS-q, m=min(q,hi)+a*9.; float e=min(m.x,min(m.y,m.z)), px=max(length(dFdx(vW)),length(dFdy(vW))), w=tray?.16:.05;
    vec3 tilt=(smoothstep(w,0.,hi)-smoothstep(w,0.,q))*(1.-a); n=normalize(g+tilt*.75*clamp(w*.9/px-.7,0.,1.));
    if(!tray){
      base*=1.-.3*min(1.,.028/px)*(1.-smoothstep(0.,max(.03,px),e));
      if(g.y>.5){ vec2 f=fract(q.xz)-.5; ao*=1.-.42*exp(-max(length(f)-R,0.)/.06); }
      if(g.y<-.5){ vec3 h; float deep; vec3 d=back(vT,-V); base=under(q,d,base,h,deep); if(deep>0.){ n=h; ao*=mix(.62,.3,deep/vS.y)*(h.y<-.5?.8:1.); sun*=.25*(1.-deep/vS.y); } }
    }
  } else ao=mix(.62,1.,smoothstep(0.,.12,vL.y));
  n=rot(vT,n); g=rot(vT,g); float face=dot(g,uSun); sun*=face>0.?sunlight(at+g*.05):0.;
  vec4 hid=hidden(at+g*.04,g); ao*=pow(1.-hid.a,1.35)*.94+.06;
  vec3 L=around(n)*ao+hid.rgb*.55*(1.-ao)+vec3(1.,.93,.82)*(.74*max(dot(n,uSun),0.)*sun), h=normalize(uSun+V), r=reflect(-V,n); float dull=tray?.35:1., Fr=.04+.5*pow(1.-max(dot(n,V),0.),5.);
  o=vec4(shown(base*L+dull*(vec3(1.,.96,.9)*pow(max(dot(n,h),0.),110.)*.55*sun+around(r)*Fr*ao*mix(.5,1.,sun))),1.);
}`;

const FLOATS = 15;
/** a flat picture of a box of the world, seen along a way: from the side it comes from */
function flat(dir: C3, mid: C3, r: [number, number, number], up: C3): Float32Array {
  const x = unit(cross(up, dir)), y = cross(dir, x), m = new Float32Array(16); for (let k = 0; k < 3; k++) { m[k * 4] = x[k] / r[0]; m[k * 4 + 1] = y[k] / r[1]; m[k * 4 + 2] = -dir[k] / r[2]; }
  for (let k = 0; k < 3; k++) m[12 + k] = -(m[k] * mid[0] + m[4 + k] * mid[1] + m[8 + k] * mid[2]); m[15] = 1; return m;
}

export class TrayDraw {
  private gl: WebGL2RenderingContext; private main: Prog; private shade: Prog; private above: Prog; pic: Picture;
  private box: { vao: WebGLVertexArrayObject; n: number }; private stud: { vao: WebGLVertexArrayObject; n: number }; private boxes: WebGLBuffer; private studs: WebGLBuffer; private nb = 0; private ns = 0;
  private tShade: WebGLTexture; private fShade: WebGLFramebuffer; private tAbove: WebGLTexture; private fAbove: WebGLFramebuffer; private zAbove: WebGLRenderbuffer;
  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false }); if (!gl) throw new Error('this browser has no WebGL 2'); this.gl = gl;
    this.pic = new Picture(gl, FULL_V, SHOW_F, COPY_F); this.main = program(gl, V, F); this.shade = program(gl, V, SHADE_F); this.above = program(gl, V, ABOVE_F);
    this.boxes = gl.createBuffer()!; this.studs = gl.createBuffer()!; this.box = this.mesh(boxMesh(), this.boxes); this.stud = this.mesh(studMesh(16, 0.035), this.studs);
    const clamped = () => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); };
    this.tShade = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.tShade); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE); clamped(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.fShade = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fShade); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tShade, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    this.tAbove = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.tAbove); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(ABOVE) + 1, gl.RGBA8, ABOVE, ABOVE); clamped(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.zAbove = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, this.zAbove); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, ABOVE, ABOVE); this.fAbove = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fAbove); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tAbove, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.zAbove);
  }
  private mesh(m: number[], buf: WebGLBuffer) {
    const gl = this.gl, vao = gl.createVertexArray()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m), gl.STATIC_DRAW); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [i, n, at] of [[2, 3, 0], [3, 3, 3], [4, 4, 6], [5, 1, 10], [6, 4, 11]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, at * 4); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); return { vao, n: m.length / 6 };
  }
  size(w: number, h: number) { if (this.canvas.width !== w) this.canvas.width = w; if (this.canvas.height !== h) this.canvas.height = h; return this.pic.size(w, h); }
  /** where everything is now */
  fill(heap: Heap, colour: (b: Loose) => number) {
    const gl = this.gl, { wide: W, deep: D } = heap, bi: number[] = [], si: number[] = [], wall = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => bi.push(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0, ...PLASTIC, 1, 1, 0, 0, 0, 1);
    wall(-W, -0.5, -D, W, 0, D); wall(-W - RIM, -1, -D - RIM, W + RIM, SIDE, -D); wall(-W - RIM, -1, -D, -W, SIDE, D); wall(W, -1, -D, W + RIM, SIDE, D); wall(-W - RIM, -9, D, W + RIM, FRONT, D + RIM);
    for (const b of heap.bricks) {
      const c = linear(rgbOf(colour(b))), at = (x: number, y: number, z: number) => [0, 1, 2].map((k) => b.p[k] + b.r[k] * x + b.r[3 + k] * y + b.r[6 + k] * z), tall = b.h[1] * 2 - STUD_H;
      bi.push(...at(-b.h[0], -b.h[1], -b.h[2]), b.h[0] * 2, tall, b.h[2] * 2, ...c, 1, 0, ...b.q);
      for (let z = 0; z < b.h[2] * 2 - 0.5; z++) for (let x = 0; x < b.h[0] * 2 - 0.5; x++) si.push(...at(x - b.h[0], tall - b.h[1], z - b.h[2]), 1, 1, 1, ...c, 1, 0, ...b.q);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.boxes); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bi), gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, this.studs); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(si), gl.DYNAMIC_DRAW); this.nb = bi.length / FLOATS; this.ns = si.length / FLOATS;
  }
  private both(q: Prog) { const gl = this.gl; for (const [m, n, s] of [[this.box, this.nb, 0], [this.stud, this.ns, 1]] as Array<[typeof this.box, number, number]>) { if (!n) continue; if (q.u.uStud) gl.uniform1f(q.u.uStud, s); gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, n); } }
  /** draw it: a first picture, or (`more`) another for the average */
  draw(heap: Heap, cam: Cam, more: boolean, part = 1) {
    const gl = this.gl, { wide: W, deep: D } = heap, i = this.pic.gathered + 1, r = more ? 0.05 * Math.sqrt(spread(i, 5)) : 0, a = spread(i, 7) * Math.PI * 2, x = unit(cross([0, 1, 0], SUN)), y = cross(SUN, x), sun = unit([0, 1, 2].map((k) => SUN[k] + x[k] * Math.cos(a) * r + y[k] * Math.sin(a) * r) as C3), R = Math.hypot(W, D, 3) + 0.6, sunVP = flat(sun, [0, 2.5, 0], [R, R, R + 9], [0, 0, 1]), wide: [number, number] = [W + 1, D + 1];
    gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.enable(gl.CULL_FACE);
    // as the sun sees it
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fShade); gl.viewport(0, 0, SHADE, SHADE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.shade.p); gl.uniformMatrix4fv(this.shade.u.uVP, false, sunVP); gl.uniform2f(this.shade.u.uShake, 0, 0); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.both(this.shade); gl.disable(gl.POLYGON_OFFSET_FILL);
    // from above (nothing's moved, if it's only one more for the average)
    if (!more) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fAbove); gl.viewport(0, 0, ABOVE, ABOVE); gl.clearColor(...PLASTIC, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(this.above.p); gl.uniformMatrix4fv(this.above.u.uVP, false, flat([0, 1, 0], [0, TOP / 2, 0], [wide[0], wide[1], TOP / 2 + 2], [0, 0, -1])); gl.uniform2f(this.above.u.uShake, 0, 0); this.both(this.above); gl.bindTexture(gl.TEXTURE_2D, this.tAbove); gl.generateMipmap(gl.TEXTURE_2D); }
    const { u } = this.main; this.pic.begin(Math.round(this.pic.w * part), Math.round(this.pic.h * part)); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(0.8, 0.8, 0.79, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(this.main.p);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.tShade); gl.uniform1i(u.uShade, 3); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tAbove); gl.uniform1i(u.uAbove, 4); gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform2f(u.uShake, more ? ((spread(i, 2) - 0.5) * 2) / this.pic.w : 0, more ? ((spread(i, 3) - 0.5) * 2) / this.pic.h : 0); gl.uniform3f(u.uEye, ...cam.eye); gl.uniform3f(u.uSun, ...sun); gl.uniform3f(u.uGround, 0.5, 0.5, 0.49); gl.uniformMatrix4fv(u.uSunVP, false, sunVP); gl.uniform2f(u.uWide, ...wide); this.both(this.main);
    if (more) this.pic.more(); else this.pic.first(part);
  }
}
