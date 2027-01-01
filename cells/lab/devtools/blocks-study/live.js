import { M, PLAIN, BLOCKS, LAMPS } from './village.js';
const cv = document.querySelector('canvas'), gl = cv.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }); if (!gl) document.getElementById('wait').textContent = 'This browser cannot draw it (it needs WebGL 2).'; gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');
const X = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const nrm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const look = (e, t) => { const f = nrm(e.map((v, i) => v - t[i])), s = nrm(cr(Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], f)), u = cr(f, s); return new Float32Array([s[0], u[0], f[0], 0, s[1], u[1], f[1], 0, s[2], u[2], f[2], 0, -dt(s, e), -dt(u, e), -dt(f, e), 1]); };
const ortho = (w, h, n, f, cx = 0, cy = 0) => new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, -cx / w, -cy / h, -(f + n) / (f - n), 1]), persp = (t, a, n, f) => new Float32Array([1 / (t * a), 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, -(f + n) / (f - n), -1, 0, 0, (-2 * f * n) / (f - n), 0]);
const inv = (m) => { const o = new Float32Array(16), a = m, s = [a[0] * a[5] - a[4] * a[1], a[0] * a[6] - a[4] * a[2], a[0] * a[7] - a[4] * a[3], a[1] * a[6] - a[5] * a[2], a[1] * a[7] - a[5] * a[3], a[2] * a[7] - a[6] * a[3]], c = [a[8] * a[13] - a[12] * a[9], a[8] * a[14] - a[12] * a[10], a[8] * a[15] - a[12] * a[11], a[9] * a[14] - a[13] * a[10], a[9] * a[15] - a[13] * a[11], a[10] * a[15] - a[14] * a[11]], d = 1 / (s[0] * c[5] - s[1] * c[4] + s[2] * c[3] + s[3] * c[2] - s[4] * c[1] + s[5] * c[0]);
  o[0] = (a[5] * c[5] - a[6] * c[4] + a[7] * c[3]) * d; o[1] = (-a[1] * c[5] + a[2] * c[4] - a[3] * c[3]) * d; o[2] = (a[13] * s[5] - a[14] * s[4] + a[15] * s[3]) * d; o[3] = (-a[9] * s[5] + a[10] * s[4] - a[11] * s[3]) * d; o[4] = (-a[4] * c[5] + a[6] * c[2] - a[7] * c[1]) * d; o[5] = (a[0] * c[5] - a[2] * c[2] + a[3] * c[1]) * d; o[6] = (-a[12] * s[5] + a[14] * s[2] - a[15] * s[1]) * d; o[7] = (a[8] * s[5] - a[10] * s[2] + a[11] * s[1]) * d; o[8] = (a[4] * c[4] - a[5] * c[2] + a[7] * c[0]) * d; o[9] = (-a[0] * c[4] + a[1] * c[2] - a[3] * c[0]) * d; o[10] = (a[12] * s[4] - a[13] * s[2] + a[15] * s[0]) * d; o[11] = (-a[8] * s[4] + a[9] * s[2] - a[11] * s[0]) * d; o[12] = (-a[4] * c[3] + a[5] * c[1] - a[6] * c[0]) * d; o[13] = (a[0] * c[3] - a[1] * c[1] + a[2] * c[0]) * d; o[14] = (-a[12] * s[3] + a[13] * s[1] - a[14] * s[0]) * d; o[15] = (a[8] * s[3] - a[9] * s[1] + a[10] * s[0]) * d; return o; };
const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;\n' + s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
const IN = `layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;`;
const flat = prog(`${IN} uniform mat4 uM; out vec3 vN; out vec3 vC; void main(){ vN=aN.xyz; vC=aC.rgb; gl_Position=uM*vec4(aP,1.); }`, `in vec3 vN; in vec3 vC; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ o0=vec4(pow(vC,vec3(2.2)),1.); o1=vec4(normalize(vN)*.5+.5,1.); }`);
const lit = prog(`${IN} uniform mat4 uM; out vec3 vW; out vec3 vN; out vec3 vC; out float vE; flat out int vMat; void main(){ vW=aP; vN=aN.xyz; vC=aC.rgb; vE=aC.a; vMat=int(aN.w*127.+.5); gl_Position=uM*vec4(aP,1.); }`, `
in vec3 vW; in vec3 vN; in vec3 vC; in float vE; flat in int vMat; out vec4 o;
uniform vec3 uEye, uSun, uSunC, uSky, uSkyC, uVP, uVN, uVC, uUp, uDown; uniform float uLamp, uNear; uniform vec3 uEnv; uniform mat4 uSunM, uSkyM, uVM; uniform sampler2DShadow tSun, tSky, tV;
float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float ns(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*ns(p); p=p*2.03+7.1; a*=.5; } return s/.9375; }
vec3 bump(vec3 n, float h, float k){ vec3 dx=dFdx(vW), dy=dFdy(vW), r1=cross(dy,n), r2=cross(n,dx); float d=dot(dx,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2)*k; return normalize(abs(d)*n-g); }
vec2 face(vec3 n){ vec3 a=abs(n); return a.y>.7?vW.xz:a.z>a.x?vW.xy:vW.zy; }
/* stones of no set size: how far in from the joint, and which */
vec3 stones(vec2 p, vec2 s){ float v=p.y/s.y+ns(vec3(p*3.,1.))*.5, r=floor(v), w=p.x/s.x+h1(vec3(r,3.,1.))*7.+ns(vec3(p*4.,5.))*.35; float c=floor(w), k=h1(vec3(c,r,2.)); vec2 f=vec2(fract(w),fract(v)); float e=min(min(f.x,1.-f.x)*s.x,min(f.y,1.-f.y)*s.y); return vec3(e,k,h1(vec3(c,r,9.))); }
vec3 env(vec3 d){ float h=d.y; return uEnv*mix(vec3(1.05,.86,.66),vec3(.50,.62,.86),smoothstep(0.,.75,h))*(h<0.?.45:1.); }
float sh(sampler2DShadow t, mat4 m, vec3 p){ vec4 q=m*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5; if(q.w<=0.||any(lessThan(s,vec3(0.)))||any(greaterThan(s,vec3(1.)))) return 1.; return texture(t,s); }
void main(){
  vec3 n=normalize(vN), v=normalize(uEye-vW); bool two=vMat==8||vMat==12; if(!two&&dot(n,v)<0.) n=-n;
  vec3 a=pow(vC,vec3(2.2)), em=vec3(0.), N=n; float gloss=0., thru=0., f0=.04;
  if(vMat==0){ float big=fb(vW*1.3), mid=fb(vW*5.), st=fb(vec3(vW.x*17.,vW.y*1.1,vW.z*17.)), fine=fb(vW*42.);
    a*=mix(.80,1.14,big)*mix(.9,1.08,mid)*mix(.95,1.05,fine); a=mix(a,a*vec3(.62,.58,.54),smoothstep(.52,.82,st)*.55); a=mix(a,mix(a,vec3(.62,.54,.42),.65),smoothstep(.64,.74,mid)*.2);
    float foot=1.-vE; a=mix(a,vec3(.34,.30,.24)*mix(.8,1.2,mid),smoothstep(.45,1.15,foot+(mid-.5)*.9)*.75); n=bump(n,fine*.006+mid*.012,1.); }
  else if(vMat==1){ float f=fb(vW*24.); a*=mix(.78,1.1,f)*mix(.85,1.06,fb(vW*3.)); n=bump(n,f*.006,1.); }
  else if(vMat==2){ vec3 s=stones(face(N),vec2(.17,.1)); float e=smoothstep(.002,.018,s.x), f=fb(vW*26.); a=mix(vec3(.25,.21,.165),a*mix(.62,1.22,s.y)*mix(vec3(1.06,.98,.88),vec3(.92,.97,1.03),s.z),e)*mix(.72,1.16,f); a=mix(a,vec3(.12,.15,.06),smoothstep(.6,.8,fb(vW*4.+3.))*.45); n=bump(n,e*.014*(.6+s.z)+f*.012,1.); }
  else if(vMat==3){ float f=fb(vec3(vW.x*6.,vW.y*1.6,vW.z*6.)), g=fb(vW*17.), c=smoothstep(.55,.8,fb(vec3(vW.x*9.,vW.y*2.2,vW.z*9.)+3.)); a*=mix(.5,1.35,f)*mix(.72,1.2,g); a*=1.-.55*c; a=mix(a,vec3(.13,.145,.06),smoothstep(.56,.76,fb(vW*2.2+9.))*.5*smoothstep(-.1,.6,N.y+.3)); n=bump(n,f*.09+g*.03-c*.03,1.); }
  else if(vMat==4){ float f=fb(vW*30.); a*=mix(.72,1.16,f); a=mix(a,vec3(.16,.135,.09),smoothstep(.58,.82,fb(vW*3.3+2.))*.5); n=bump(n,f*.004,1.); a*=vE; }
  else if(vMat==5){ float f=fb(vec3(vW.x*30.,vW.y*9.,vW.z*30.)); a*=mix(.8,1.12,f); gloss=.25; }
  else if(vMat==6){ gloss=1.; f0=.09; a*=.35; if(vE<(uLamp-1.)*.34){ em=vec3(1.5,.86,.38)*mix(.35,.9,ns(vec3(vW.x*26.+vW.z*26.,vW.y*1.5,vE*9.)))*uLamp*.5; } }
  else if(vMat==7){ float cur=ns(vec3(vW.x*26.+vW.z*26.,vW.y*1.5,vE*9.)); em=a*vec3(1.7,1.15,.62)*mix(.7,1.45,cur)*(vE>.9?3.2:1.25)*uLamp; gloss=.6; f0=.06; a*=.3; }
  else if(vMat==8){ a*=vE; thru=.55; gloss=.12; }
  else if(vMat==9){ vec3 q=vec3(vW.x*1.6,vW.z*2.4,0.); float w=fb(q*1.5)*.5+fb(q*5.)*.16; n=normalize(vec3(0,1,0)+vec3((fb(q*3.+1.)-.5),0.,(fb(q*3.+5.)-.5))*.16); a=vec3(.018,.13,.135)*mix(.7,1.5,w); gloss=1.; f0=.03; }
  else if(vMat==10){ vec3 s=stones(vW.xz,vec2(.24,.17)); float e=smoothstep(.001,.011,s.x), f=fb(vW*20.); a=mix(vec3(.26,.225,.165),a*mix(.74,1.12,s.y),e)*mix(.8,1.12,f); a=mix(a,vec3(.16,.17,.075),smoothstep(.62,.8,fb(vW*2.7))*.5); n=bump(n,e*.006+f*.005,1.); }
  else if(vMat==12){ thru=.5; }
  float off=.014; vec3 P=vW+N*off;
  float nl=dot(n,uSun), s=sh(tSun,uSunM,(two?vW+uSun*.02:P)); vec3 L=uSunC*s*(max(nl,0.)+thru*max(-nl,0.)*.8);
  float ns2=dot(n,uSky), k=sh(tSky,uSkyM,(two?vW+uSky*.03:P+uSky*.01)); L+=uSkyC*k*(max(ns2,0.)+thru*max(-ns2,0.)*.6);
  vec3 d=uVP-vW; float r2=dot(d,d); vec3 dn=d/sqrt(r2); float cv=max(-dot(uVN,dn),0.), cr=max(dot(n,dn),0.)+thru*max(-dot(n,dn),0.)*.5; vec4 q=uVM*vec4(P,1.); L+=uVC*cv*cr/(r2+uNear)*(cv>.0?sh(tV,uVM,P):0.);
  L+=vec3(.05,.045,.04)*(uUp.b+.02)+mix(uDown,uUp,n.y*.5+.5)*mix(.55,1.,k);
  vec3 c=a*L+em; if(gloss>0.){ vec3 rf=reflect(-v,n); float F=f0+(1.-f0)*pow(1.-max(dot(n,v),0.),5.); c+=F*gloss*env(rf)*mix(.55,1.,k); float sp=pow(max(dot(rf,uSun),0.),vMat==9?300.:90.); c+=uSunC*s*sp*gloss*(vMat==9?1.2:.35); }
  o=vec4(c,1.); }`);
const quadV = `out vec2 vU; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vU=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;
const BACK = `vec3 back(vec2 u){ vec3 top=vec3(.50,.455,.40), low=vec3(.93,.84,.72); return mix(low,top,smoothstep(.45,1.1,u.y)); }`;
const sky = prog(quadV, `in vec2 vU; out vec4 o; uniform vec3 uB; ${BACK} void main(){ o=vec4(back(vU)*uB,1.); }`);
const copy = prog(quadV, `in vec2 vU; out vec4 o; uniform sampler2D t; uniform float a; void main(){ o=vec4(min(texture(t,vU).rgb,vec3(6.)),a); }`);
const show = prog(quadV, `in vec2 vU; out vec4 o; uniform sampler2D t, m; uniform float k, ex; uniform vec2 px; vec3 at(vec2 u){ ivec2 q=ivec2(clamp(u,vec2(0.),vec2(.9999))/px); return mix(texelFetch(m,q,0).rgb,texelFetch(t,q,0).rgb,k); } float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=at(vU), b=vec3(0.); float w=0.; float a0=h(vU*713.)*6.283; for(int i=0;i<28;i++){ float q=(float(i)+.5)/28., a=a0+float(i)*2.39996, g=exp(-q*q*3.); b+=min(max(at(vU+vec2(cos(a),sin(a))*q*px*26.).rgb*ex-vec3(1.9),0.),vec3(3.))*g; w+=g; } c+=b/w*.45; c*=.60*ex; { float y=dot(c,vec3(.25,.65,.1)), z=film(vec3(y)).x; c=mix(film(c),c*z/max(y,1e-4),.35); c=clamp(c,0.,1.); } c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.04); c=mix(c,c*vec3(1.03,1.,.95),.8); vec2 q=vU-.5; c*=1.-.42*dot(q,q); o=vec4(c+(h(vU*971.)-.5)*.012,1.); }`);
const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b0 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b0); gl.bufferData(gl.ARRAY_BUFFER, M.P, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0); const b1 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, M.B, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 8, 0); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 8, 4);
const empty = gl.createVertexArray();
const tex = (w, h, i, f, t, lin) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, i, w, h); const q = lin ? gl.LINEAR : gl.NEAREST; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, q], [gl.TEXTURE_MAG_FILTER, q], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
const fb = (cols, dep) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0)); if (dep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0); gl.drawBuffers(cols.length ? cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); return f; };
const depth = (s) => { const d = tex(s, s, gl.DEPTH_COMPONENT24, 0, 0, true); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); return d; };
let w = 8, h = 8, NS = 96, cM, dM, fM, cL, fL, cA, fA;
const SS = 2048, dSun = depth(SS), cSun = tex(SS, SS, gl.RGBA8), nSun = tex(SS, SS, gl.RGBA8), fSun = fb([cSun, nSun], dSun), dSky = depth(1024), fSky = fb([], dSky), dV = depth(768), fV = fb([], dV);
// (a phone may not draw to 32-bit colour: then 16)
const wide = (() => { const c = tex(4, 4, gl.RGBA32F), f = fb([c]), ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.deleteFramebuffer(f); gl.deleteTexture(c); return ok ? gl.RGBA32F : gl.RGBA16F; })();
function size() { const r = Math.min(devicePixelRatio || 1, 2), W = Math.round(innerWidth * r), H = Math.round(innerHeight * r), s = Math.min(1, Math.sqrt(1.5e6 / (W * H))), nw = Math.round(W * s), nh = Math.round(H * s); if (nw === w && nh === h) return; for (const x of [cM, dM, cL, ...(cA ?? [])]) if (x) gl.deleteTexture(x); for (const x of [fM, fL, ...(fA ?? [])]) if (x) gl.deleteFramebuffer(x);
  w = cv.width = nw; h = cv.height = nh; cM = tex(w, h, gl.RGBA16F); dM = tex(w, h, gl.DEPTH_COMPONENT24); fM = fb([cM], dM); cL = tex(w, h, gl.RGBA16F); fL = fb([cL], dM); cA = [tex(w, h, wide), tex(w, h, wide)]; fA = cA.map((c) => fb([c])); still = 0; base = false; }
let still = 0, base = false, plain = false;
const mix2 = prog(quadV, `in vec2 vU; out vec4 o; uniform sampler2D t, p; uniform float k; void main(){ o=vec4(mix(texture(p,vU).rgb,min(texture(t,vU).rgb,vec3(6.)),k),1.); }`);
const ht = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const tall = innerHeight > innerWidth, C = tall ? [6.4, 2.6, 12.6] : [6.6, 3.7, 12.8], mid = [7, 4, 14], RAD = 11.5, dist = 42; let yaw = -0.5, pit = 0.3, span = tall ? 7.2 : 6.4, hour = 10.1;
const LX = { sun: [0, 1, 0], c: [0, 0, 0], sky: 1, tint: [1, 1, 1], lamp: 1, ex: 1, back: [1, 1, 1] };
function daylight() { const el = Math.sin(((hour - 6) / 12) * Math.PI) * 34, az = ((90 - (hour - 6) * 15) * Math.PI) / 180, e = (Math.max(el, 1.5) * Math.PI) / 180, s = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); }, k = s(-1, 6, el), high = s(3, 26, el), d = s(-14, 14, el);
  LX.sun = nrm([Math.sin(az) * Math.cos(e), Math.sin(e), -Math.abs(Math.cos(az)) * Math.cos(e) - 0.12]); LX.c = [3.9 * k, (1.75 + 1.2 * high) * k, (0.7 + 1.35 * high) * k]; LX.sky = 0.2 + 0.8 * d; LX.tint = [0.62 + 0.38 * d, 0.78 + 0.22 * d, 1.25 - 0.25 * d]; LX.lamp = 1 + 1.6 * (1 - s(-4, 10, el)); LX.ex = 1 + 1.5 * (1 - s(-10, 12, el)); LX.dark = 1 - s(-4, 8, el); LX.back = LX.tint.map((v) => v * (0.16 + 0.84 * d)); }
daylight();
const geo = (p, m) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uM, false, m); gl.bindVertexArray(vao); if (plain) gl.drawArrays(gl.TRIANGLES, PLAIN[0], PLAIN[1]); else gl.drawArrays(gl.TRIANGLES, 0, PLAIN[0]); };
const around = (d, r, a) => { const s = nrm(cr(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), t = cr(d, s), q = Math.sqrt(r), g = a * 6.28318; return [s, t, q * Math.cos(g), q * Math.sin(g)]; };
const one = new Uint8Array(4); let done = 0;
function pass(i, moving = false) {
  const sunD = LX.sun, SUNC = LX.c, fro = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)], eye0 = C.map((v, q) => v + fro[q] * dist), tan = span / dist;
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL);
  const sunJ = moving ? sunD : (() => { const [s, t, a, b] = around(sunD, ht(i + 1, 2), ht(i + 1, 3)); return nrm(sunD.map((v, k) => v + (s[k] * a + t[k] * b) * 0.022)); })(), sunM = X(ortho(RAD, RAD, 1, 60), look(mid.map((v, k) => v + sunJ[k] * 30), mid));
  // (while it moves, one light and one sky, their shadows kept from frame to frame)
  if (!moving) base = false;
  const fresh = !moving || !base;
  let vp = null, vn, vc, vm = new Float32Array(16);
  if (fresh) { gl.bindFramebuffer(gl.FRAMEBUFFER, fSun); gl.viewport(0, 0, SS, SS); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); geo(flat, sunM); }
  // (a light for what the sunlit places throw back: one of them)
  const I = inv(sunM);
  if (!moving && SUNC[0] > 0.05) for (let t = 0; t < 12 && !vp; t++) { const q = i * 12 + t + 1, x = Math.floor(ht(q, 2) * SS), y = Math.floor(ht(q, 3) * SS); gl.bindFramebuffer(gl.FRAMEBUFFER, fSun); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); if (!one[3]) continue; vc = [one[0] / 255, one[1] / 255, one[2] / 255]; gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); vn = nrm([one[0] / 127.5 - 1, one[1] / 127.5 - 1, one[2] / 127.5 - 1]); if (dt(vn, sunJ) < 0) vn = vn.map((v) => -v);
    // (where it is: the depth there, found by halves against the compare sampler, is slow to read; so march the ray in the light's own frame)
    vp = depthAt(x, y, I); }
  // (after dark: one of the lamps, by turns)
  const dark = !moving && !plain && LX.dark > 0 && (SUNC[0] <= 0.05 || i % 2); if (dark) { const L = LAMPS[Math.floor((i * 0.618034 % 1) * LAMPS.length)]; vp = L[0]; vn = L[1]; vc = [1.5, 0.82, 0.36].map((v) => (v * L[2] * LX.dark * LAMPS.length * (SUNC[0] <= 0.05 ? 1 : 2)) / 26); }
  const uz = -0.22 + 1.22 * ((i + ht(i + 1, 7)) % NS) / NS, ua = ht(i + 1, 5) * 6.28318, ur = Math.sqrt(Math.max(0, 1 - uz * uz)), skyD = moving ? nrm([-0.35, 1, -0.5]) : [Math.cos(ua) * ur, uz, Math.sin(ua) * ur], skyM = X(ortho(RAD, RAD, 1, 60), look(mid.map((v, k) => v + skyD[k] * 30), mid));
  if (fresh) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, fSky); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); geo(flat, skyM); }
  if (moving) base = true;
  if (vp) { const e = vp.map((v, k) => v + vn[k] * 0.06); vm = X(persp(1.9, 1, 0.05, 30), look(e, e.map((v, k) => v + vn[k]))); gl.bindFramebuffer(gl.FRAMEBUFFER, fV); gl.viewport(0, 0, 768, 768); gl.clear(gl.DEPTH_BUFFER_BIT); geo(flat, vm); }
  gl.disable(gl.POLYGON_OFFSET_FILL);
  // (the eye, moved over its lens; and a pixel's width about)
  const [ls, lt, la, lb] = around(fro, ht(i + 1, 3), ht(i + 1, 5)), LENS = moving ? 0 : 0.34 * Math.min(1.4, span / 5), eye = eye0.map((v, k) => v + (ls[k] * la + lt[k] * lb) * LENS), Pm = persp(tan * (h / w > 1 ? h / w : 1), w / h, 10, 90); if (!moving) Pm[8] += ((ht(i + 1, 2) - 0.5) * 2) / w; if (!moving) Pm[9] += ((ht(i + 1, 3) - 0.5) * 2) / h;
  const view = X(Pm, look(eye, C)); gl.bindFramebuffer(gl.FRAMEBUFFER, moving ? fL : fM); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.useProgram(sky.p); gl.uniform3fv(sky.u.uB, LX.back); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
  const u = lit.u; gl.useProgram(lit.p); [[dSun, 'tSun'], [dSky, 'tSky'], [dV, 'tV']].forEach(([t, k], q) => { gl.activeTexture(gl.TEXTURE0 + q); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[k], q); });
  gl.uniformMatrix4fv(u.uSunM, false, sunM); gl.uniformMatrix4fv(u.uSkyM, false, skyM); gl.uniformMatrix4fv(u.uVM, false, vm); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uSun, sunJ); gl.uniform3fv(u.uSunC, SUNC); gl.uniform3fv(u.uSky, skyD);
  const up = Math.max(0, skyD[1]), sc = skyD[1] < 0 ? [0.42, 0.34, 0.26] : [0.98 - 0.52 * up, 0.86 - 0.26 * up, 0.74 + 0.16 * up]; gl.uniform3fv(u.uSkyC, sc.map((v, q) => v * 2.44 * 0.70 * LX.sky * LX.tint[q] * (moving ? 0.34 : 1))); const am = LX.sky * (moving ? 1 : 0); gl.uniform3fv(u.uUp, LX.tint.map((v, q) => v * am * [0.44, 0.47, 0.56][q])); gl.uniform3fv(u.uDown, LX.tint.map((v, q) => v * am * [0.30, 0.24, 0.18][q] * (0.5 + LX.c[0] / 5))); gl.uniform1f(u.uLamp, LX.lamp); gl.uniform3fv(u.uEnv, LX.back); gl.uniform3fv(u.uVP, vp ?? [0, -99, 0]); gl.uniform3fv(u.uVN, vn ?? [0, 1, 0]); const A = 4 * RAD * RAD * 0.55; gl.uniform3fv(u.uVC, vp ? (dark ? vc : vc.map((v, k) => ((v * SUNC[k] * A) / Math.PI) * (LX.dark > 0 ? 2 : 1))) : [0, 0, 0]); gl.uniform1f(u.uNear, dark ? 0.12 : 1.6);
  geo(lit, view);
  if (moving) return;
  gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, fA[i % 2]); gl.useProgram(mix2.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cM); gl.uniform1i(mix2.u.t, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, cA[1 - (i % 2)]); gl.uniform1i(mix2.u.p, 1); gl.uniform1f(mix2.u.k, 1 / (i + 1)); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  done = i + 1;
}
const dRead = prog(quadV, `out vec4 o; uniform sampler2DShadow t; uniform vec2 p; void main(){ float a=0.,b=1.; for(int i=0;i<22;i++){ float m=(a+b)*.5; if(texture(t,vec3(p,m))>.5) a=m; else b=m; } o=vec4(a,0.,0.,1.); }`), cD = tex(1, 1, gl.RGBA32F), fD = fb([cD]), fl = new Float32Array(4);
function depthAt(x, y, I) { gl.bindFramebuffer(gl.FRAMEBUFFER, fD); gl.viewport(0, 0, 1, 1); gl.disable(gl.DEPTH_TEST); gl.useProgram(dRead.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dSun); gl.uniform1i(dRead.u.t, 0); gl.uniform2f(dRead.u.p, (x + 0.5) / SS, (y + 0.5) / SS); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, fl); gl.enable(gl.DEPTH_TEST); const q = [(x + 0.5) / SS * 2 - 1, (y + 0.5) / SS * 2 - 1, fl[0] * 2 - 1, 1], o = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r] += I[c * 4 + r] * q[c]; return o.slice(0, 3).map((v) => v / o[3]); }
function present() { const s = show.u; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.useProgram(show.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cA[(Math.max(1, still) - 1) % 2]); gl.uniform1i(s.t, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, cL); gl.uniform1i(s.m, 1); gl.uniform1f(s.k, Math.min(1, still / 20)); gl.uniform1f(s.ex, LX.ex); gl.uniform2f(s.px, 1 / w, 1 / h); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
// ─── the hand, and when to draw ───
const $ = (q) => document.getElementById(q), say = (q, s) => { $(q).textContent = s; };
let due = false, lastMove = -1e9, prev = 0, avg = 0, began = 0, per = 1, took = 0;
const wake = () => { if (!due) { due = true; requestAnimationFrame(frame); } }, moved = (light) => { lastMove = performance.now(); still = 0; took = 0; if (light) base = false; wake(); };
function frame(t) {
  due = false; const dt = t - prev; prev = t; size(); const now = performance.now();
  if (now - lastMove < 120 || (!base && !still)) { pass(0, true); still = 0; if (dt < 400) avg = avg ? avg * 0.9 + dt * 0.1 : dt; began = 0; present(); if (avg) say('turning', `${Math.round(1000 / avg)} frames a second`); wake(); return; }
  if (still < NS) { if (!began) { began = now; per = 1; } else if (dt < 22 && per < 6) per++; else if (dt > 45 && per > 1) per--; for (let q = 0; q < per && still < NS; q++) { pass(still); still++; } present(); if (still >= NS) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); took = performance.now() - began; say('resting', `${(took / 1000).toFixed(1)} seconds`); } else { say('resting', `${Math.round((100 * still) / NS)}%`); } wake(); }
}
const pts = new Map(); let pinch = 0, pm = null;
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
cv.addEventListener('pointermove', (e) => { const p = pts.get(e.pointerId); if (!p) return; const d = [e.clientX - p[0], e.clientY - p[1]]; pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) { yaw = Math.max(-1.25, Math.min(0.95, yaw + d[0] * 0.006)); pit = Math.max(0.06, Math.min(1.25, pit + d[1] * 0.005)); }
  else if (pts.size === 2) { const [a, b] = [...pts.values()], L = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { span = Math.max(1, Math.min(12, (span * pinch) / L)); const s = (2 * span) / Math.min(innerWidth, innerHeight), q = [-(m[0] - pm[0]) * s, (m[1] - pm[1]) * s]; C[0] = Math.max(-1, Math.min(15, C[0] - q[0] * Math.cos(yaw))); C[2] = Math.max(6, Math.min(21, C[2] - q[0] * Math.sin(yaw))); C[1] = Math.max(0, Math.min(11, C[1] + q[1])); } pinch = L; pm = m; }
  moved(); });
for (const q of ['pointerup', 'pointercancel']) cv.addEventListener(q, (e) => { pts.delete(e.pointerId); pinch = 0; });
cv.addEventListener('wheel', (e) => { e.preventDefault(); span = Math.max(1, Math.min(12, span * Math.exp(e.deltaY * 0.0012))); moved(); }, { passive: false });
$('which').addEventListener('click', () => { plain = !plain; $('which').textContent = plain ? 'Show the village' : 'Show the blocks'; $('which').setAttribute('aria-pressed', plain); moved(true); });
$('hour').addEventListener('input', () => { hour = +$('hour').value; say('clock', `${Math.floor(hour)}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`); daylight(); moved(true); });
addEventListener('resize', () => moved()); document.addEventListener('visibilitychange', () => { if (!document.hidden) moved(true); });
cv.addEventListener('webglcontextlost', () => { $('wait').hidden = false; say('wait', 'The picture was dropped by the browser. Reload the page to draw it again.'); });
say('made', `${(PLAIN[0] / 3 / 1e6).toFixed(1)} million triangles from ${BLOCKS} blocks`); $('wait').hidden = true; window.study = { get still() { return still; }, get took() { return took; }, set: (o) => { if (o.n) NS = o.n; if (o.hour) hour = o.hour; if (o.yaw != null) yaw = o.yaw; if (o.span) span = o.span; if (o.plain != null) plain = o.plain; daylight(); moved(true); }, err: () => gl.getError() }; moved(true);
