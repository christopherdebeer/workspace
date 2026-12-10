import { associatePeople } from './performance.js';
import { trajectory, referenceCamera } from './trajectory.js';
import { openMovie, releaseMovie } from './pipeline.js';
import { seekVideo } from './capture.js';
import { rankSources, confidenceStats } from './confidence.js';
import { placeView } from './place.js';
import { channelSheet, readChannels, looksLikeSheet, matchSheet, thumb, thumbURL } from './sheet.js';
import { evidenceTexture, addSurface, withdrawSurface } from './surface.js';
import { movingClass, sampleGrid } from './segment.js';
import { labelObjects, mergeObjects, fuse, structure } from './objects.js';
import { loadLayers, registerLayers } from './layers.js';
// Depth Splats / Observations. All coordinates are relative. Camera axes right, down, forward.
const $c = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }),
  ctx = (c) => c.getContext('2d', { willReadFrequently: true }),
  clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  id = () => crypto.randomUUID(),
  rad = Math.PI / 180;
const add = (a, b) => a.map((v, i) => v + b[i]),
  sub = (a, b) => a.map((v, i) => v - b[i]),
  mul = (a, s) => a.map((v) => v * s),
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
  len = (a) => Math.hypot(...a),
  unit = (a) => mul(a, 1 / (len(a) || 1)),
  cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
const I = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  tr = (m) => I.map((_, i) => m.map((r) => r[i])),
  mv = (m, v) => m.map((r) => dot(r, v)),
  mm = (m, n) => m.map((r) => mv(tr(n), r)),
  origin = () => ({ R: I, t: [0, 0, 0], s: 1, f: 50 });
export function orbit(p, y, x, zoom = 0) {
  y *= rad;
  x *= rad;
  let c = Math.cos(y),
    s = Math.sin(y),
    a = Math.cos(x),
    b = Math.sin(x),
    R = mm(
      p.R,
      mm(
        [
          [c, 0, s],
          [0, 1, 0],
          [-s, 0, c],
        ],
        [
          [1, 0, 0],
          [0, a, -b],
          [0, b, a],
        ],
      ),
    );
  return { ...p, R, t: add(p.t, mul(sub(mv(p.R, [0, 0, 2]), mv(R, [0, 0, 2 - zoom])), p.s)) };
}
const world = (p, v) => add(p.t, mul(mv(p.R, v), p.s)),
  local = (o, u, v, z) => {
    let k = 2 * Math.tan((o.pose.f * rad) / 2);
    return [(u - 0.5) * k * z, ((v - 0.5) * k * z) / o.aspect, z];
  };
function basis([a, b, c]) {
  let ab = sub(b, a),
    ac = sub(c, a),
    x = unit(ab),
    normal = cross(x, ac);
  if (Math.min(len(ab), len(ac), len(sub(b, c))) < 0.001 || len(normal) < 0.05 * len(ac))
    throw Error('Choose three separated, non-collinear landmarks');
  const z = unit(normal);
  return [x, cross(z, x), z];
}
function register(a, b, f) {
  let R = mm(tr(basis(b)), basis(a)),
    mean = (v) => mul(v.reduce(add), 1 / v.length),
    A = mean(a),
    B = mean(b),
    s =
      a.reduce((v, x, i) => v + dot(mv(R, sub(x, A)), sub(b[i], B)), 0) /
      a.reduce((v, x) => v + len(sub(x, A)) ** 2, 0);
  if (!(s > 0.001)) throw Error('Check landmark order');
  let p = { R, s, t: sub(B, mul(mv(R, A), s)), f };
  return [p, Math.sqrt(a.reduce((v, x, i) => v + len(sub(world(p, x), b[i])) ** 2, 0) / 3) / s];
}
function canvasImage(src, w, h, nearest = false) {
  let c = $c(w, h);
  ctx(c).imageSmoothingEnabled = !nearest;
  ctx(c).drawImage(src, 0, 0, w, h);
  return c;
}
async function decode(url) {
  let im = new Image();
  im.src = url;
  await im.decode();
  return im;
}
const bytes = (a) => {
    let s = '';
    for (let i = 0; i < a.length; i += 16384) s += String.fromCharCode(...a.subarray(i, i + 16384));
    return btoa(s);
  },
  unbytes = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const pack = (d) => bytes(new Uint8Array(Float32Array.from(d).buffer)),
  unpack = (s) => new Float32Array(unbytes(s).buffer);
function mapDepth(d, w, h, W, H) {
  let q = Array.from(d).sort((a, b) => a - b),
    lo = q[Math.floor(q.length * 0.01)],
    hi = q[Math.floor(q.length * 0.99)];
  return Float32Array.from(
    { length: W * H },
    (_, i) =>
      6 /
      (1 +
        5 *
          clamp(
            (d[Math.floor(((Math.floor(i / W) + 0.5) * h) / H) * w + Math.floor((((i % W) + 0.5) * w) / W)] -
              lo) /
              (hi - lo || 1),
            0,
            1,
          )),
  );
}
const rgb = (im, o, nearest = false) =>
  ctx(canvasImage(im, o.w, o.h, nearest)).getImageData(0, 0, o.w, o.h).data;
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
// Fit inverse depth on unchanged pixels. Carry local log-depth residuals across removed silhouettes.
function plateFit(a, b, A, B, mask, w, h) {
  let pairs = [],
    n = w * h;
  for (let i = 0; i < n; i++) {
    let j = i * 4;
    if (
      !mask[i] &&
      Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) < 55
    )
      pairs.push([1 / b[i], 1 / a[i]]);
  }
  if (pairs.length < 32) throw Error('Too little unchanged background. Use a matching camera.');
  let s = 1,
    t = 0;
  for (let k = 0; k < 3; k++) {
    let X = 0,
      Y = 0,
      XX = 0,
      XY = 0;
    for (let [x, y] of pairs) {
      X += x;
      Y += y;
      XX += x * x;
      XY += x * y;
    }
    let m = pairs.length;
    s = clamp((m * XY - X * Y) / (m * XX - X * X || 1), 0.1, 8);
    if (m * XX - X * X < 1e-5) s = 1;
    t = (Y - s * X) / m;
    let e = median(pairs.map(([x, y]) => Math.abs(s * x + t - y)));
    pairs = pairs.filter(([x, y]) => Math.abs(s * x + t - y) <= Math.max(0.01, 3 * e));
  }
  let z = b.map((v) => 1 / Math.max(0.05, s / v + t)),
    hole = Uint8Array.from(a, (v, i) => (mask[i] || z[i] > 1.1 * v ? 1 : 0)),
    d = a.map((v, i) => (hole[i] ? 0 : Math.log(v / z[i]))),
    inside = [];
  for (let i = 0; i < n; i++) if (hole[i]) inside.push(i);
  for (let k = 0; k < 100; k++)
    for (let i of inside)
      d[i] =
        ((i % w ? d[i - 1] : d[i]) +
          (i % w < w - 1 ? d[i + 1] : d[i]) +
          (i >= w ? d[i - w] : d[i]) +
          (i < n - w ? d[i + w] : d[i])) *
        0.25;
  return z.map((v, i) => (hole[i] ? Math.max(a[i] * 1.015, v * Math.exp(d[i])) : a[i]));
}
// OpenGL normal maps (right, up, toward viewer). Integrate slopes within depth/label boundaries.
function refine(o, z, m, n) {
  let { w, h } = o,
    k = (2 * Math.tan((o.pose.f * rad) / 2)) / w,
    L = z.map(Math.log),
    D = L.slice(),
    gx = L.slice(),
    gy = L.slice();
  for (let i = 0; i < z.length; i++) {
    let x = n[4 * i] / 127.5 - 1,
      y = 1 - n[4 * i + 1] / 127.5,
      b = 1 - n[4 * i + 2] / 127.5,
      q = x * ((i % w) + 0.5 - w / 2) * k + y * (Math.floor(i / w) + 0.5 - h / 2) * k + b;
    gx[i] = q < -0.12 ? (-k * x) / q : 0;
    gy[i] = q < -0.12 ? (-k * y) / q : 0;
  }
  for (let j = 0; j < 50; j++)
    for (let i = 0; i < L.length; i++) {
      let v = 0.045 * L[i],
        t = 0.045;
      for (let r of [-1, 1, -w, w]) {
        let p = i + r;
        if (
          p < 0 ||
          p >= L.length ||
          (Math.abs(r) === 1 && Math.floor(i / w) !== Math.floor(p / w)) ||
          m[i] !== m[p] ||
          Math.abs(L[i] - L[p]) > 0.1
        )
          continue;
        let g = Math.abs(r) === 1 ? gx : gy;
        v += D[p] - (Math.sign(r) * (g[i] + g[p])) / 2;
        t++;
      }
      D[i] = v / t;
    }
  return D.map(Math.exp);
}
function grow(o, i, label, tol) {
  let { w, h, z, m } = o,
    seen = new Uint8Array(m.length),
    stack = [i],
    old = m[i];
  while (stack.length) {
    let p = stack.pop();
    if (seen[p] || m[p] !== old || Math.abs(Math.log(z[p] / z[i])) > tol) continue;
    seen[p] = 1;
    m[p] = label;
    o.autoLabels[p] = 0;
    if (p % w) stack.push(p - 1);
    if (p % w < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
}
export function renderer(canvas) {
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, alpha: true, antialias: false });
  if (!gl) throw Error('WebGL 2 is required');
  let prog = gl.createProgram();
  for (let [type, source] of [
    [
      gl.VERTEX_SHADER,
      `#version 300 es
 layout(location=0) in vec3 uvz;
 uniform mat3 rot; uniform vec3 shift; uniform vec4 lens; out vec2 uv;out float depth;out vec3 camPoint,sourceRay;
 void main(){uv=uvz.xy;sourceRay=rot*(vec3((uv-.5)*lens.xy,1.)*uvz.z);camPoint=sourceRay+shift;depth=camPoint.z;
 gl_Position=vec4(camPoint.xy*lens.zw,camPoint.z-.04,camPoint.z);}`,
    ],
    [
      gl.FRAGMENT_SHADER,
      `#version 300 es
 precision highp float;
 in vec2 uv;in float depth;in vec3 camPoint,sourceRay;
 uniform sampler2D photo,mask,palette,evidence,roomDepth,occluders;uniform int actor,layerRole;uniform int mode,only,tracked,own,refined,preferred,guided,restrictFill;
 uniform mat3 toOpening;uniform vec3 openingShift;uniform vec2 openingLens;
 uniform vec3 tint;uniform vec2 sampling;out vec4 color;
 void main(){
   int k=int(texture(mask,uv).r*255.+.5);vec4 label=texelFetch(palette,ivec2(k,0),0);
   if(label.a<.5||(only>=0&&only!=k))discard;
   vec4 src=texture(photo,uv),v=texture(evidence,uv);if(src.a<.5||v.a<.5||(v.b>.5&&own==0))discard;
   if(restrictFill!=0&&preferred==0&&v.g>=.42)discard;
   float n=v.r*255., agreement=v.g, angle=max(0.,dot(normalize(sourceRay),normalize(camPoint)));
   float resolution=clamp(depth/max(.001,length(sourceRay))*sampling.x,0.,1.);
   if(layerRole==2){
     if(n<2. || agreement<.4 || v.b>.5 || angle<.85 || round(v.b*255.)<2.)discard;
     vec3 point=toOpening*camPoint+openingShift;
     vec2 at=.5+openingLens*point.xy/point.z;
     if(point.z>0. && all(greaterThanEqual(at,vec2(0))) && all(lessThan(at,vec2(1)))){
       float front=texture(occluders,at).r;
       if(front>0. && point.z<=1.05*front)discard;
     }
     vec4 plate=texelFetch(roomDepth,ivec2(gl_FragCoord.xy),0);
     float q=dot(round(plate.rg*255.),vec2(256.,1.));
     float predictedZ=2.*q/max(1.,65534.-q);
     if(plate.a>.5 && abs(depth/predictedZ-1.)>.15 && round(v.b*255.)<4.)discard;
   }
   float confidence=(.20+.80*(1.-exp(-.20*n)))*(.7+.3*agreement)*pow(angle,6.)*resolution;
   if(v.b>.5)confidence*=.25;if(tracked==0)confidence=.35*angle*resolution;
   float z=gl_FragCoord.z;
   if(guided!=0){float layer=preferred!=0?0.:refined!=0?.35:confidence<.42?.55:.1;
     z=layer+.07*(1.-confidence)+.02*gl_FragCoord.z;}gl_FragDepth=z;
   if(actor!=0){
     vec4 back=texelFetch(roomDepth,ivec2(gl_FragCoord.xy),0);
     float q=dot(round(back.rg*255.),vec2(256.,1.));
     if(actor==1&&back.a>.5&&depth>1.04*2.*q/max(1.,65534.-q))discard;
     confidence=.18;gl_FragDepth=gl_FragCoord.z;
   }
   if(mode==5){float d=clamp(floor(65534.*depth/(depth+2.)+.5),1.,65533.);color=vec4(floor(d/256.),mod(d,256.),float(k),255.)/255.;return;}
   vec3 c=src.rgb;
   if(mode==1)c=k==0?c*.32:mix(c,label.rgb,.72);
   if(mode==2)c=mix(c,tint,.68);
   if(mode==3)c=vec3(clamp(1./depth,0.,1.));
   if(mode==4||mode==7){vec3 n=normalize(cross(dFdx(camPoint),dFdy(camPoint)));if(n.z>0.)n=-n;n*=vec3(1.,-1.,-1.);c=mode==7?.5+.5*n:vec3(.18+.8*max(0.,dot(n,normalize(vec3(-.5,.4,.75)))));}
   if(layerRole==1)confidence=.08;
   if(mode==6)c=vec3(confidence);
   if(mode==2 && layerRole!=0)c=(layerRole==1||layerRole==4)?vec3(.98,.58,.18):layerRole==2?vec3(.22,.86,.55):vec3(.25,.66,1);
   color=vec4(c,1.);
 }`,
    ],
  ]) {
    let sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  // Fused objects: one round splat per voxel, about its footprint across. Same camera model and output modes as the
  // frame meshes (photograph, segments, depth, and the depth code the performance composites against).
  const cloudProg = gl.createProgram();
  for (let [type, source] of [
    [
      gl.VERTEX_SHADER,
      `#version 300 es
 layout(location=0) in vec3 pos; layout(location=1) in vec4 col; layout(location=2) in float seen;
 uniform mat3 rot; uniform vec3 shift; uniform vec2 lens; uniform float px;
 out vec3 c; flat out int k; out float depth, observers;
 void main(){vec3 q=rot*pos+shift;depth=q.z;c=col.rgb;k=int(col.a*255.+.5);observers=seen;
 gl_Position=vec4(q.xy*lens,q.z-.04,q.z);gl_PointSize=clamp(px/max(q.z,.01),1.,64.);}`,
    ],
    [
      gl.FRAGMENT_SHADER,
      `#version 300 es
 precision highp float; in vec3 c; flat in int k; in float depth, observers;
 uniform sampler2D palette; uniform int mode, only; out vec4 color;
 void main(){vec2 d=gl_PointCoord-.5;if(dot(d,d)>.25)discard;
   vec4 label=texelFetch(palette,ivec2(k,0),0);if(label.a<.5||(only>=0&&only!=k))discard;
   if(mode==5){float e=clamp(floor(65534.*depth/(depth+2.)+.5),1.,65533.);color=vec4(floor(e/256.),mod(e,256.),float(k),255.)/255.;return;}
   vec3 v=c;if(mode==1)v=k==0?v*.32:mix(v,label.rgb,.72);if(mode==3)v=vec3(clamp(1./depth,0.,1.));
   if(mode==2)v=mix(v,observers<.5?vec3(.9,.42,.79):vec3(.25,.66,1.),.6);if(mode==6)v=vec3(observers<.5?.15:.2+.8*(1.-exp(-.2*(observers-1.))));color=vec4(v,1.);}`,
    ],
  ]) {
    let sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(cloudProg, sh);
  }
  gl.linkProgram(cloudProg);
  if (!gl.getProgramParameter(cloudProg, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(cloudProg));
  gl.useProgram(prog);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const U = (k) => gl.getUniformLocation(prog, k),
    texture = (unit, name, src, w, h) => {
      let t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(U(name), unit);
      for (let k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, k, unit ? gl.NEAREST : gl.LINEAR);
      if (w)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          unit === 1 ? gl.R8 : gl.RGBA,
          w,
          h,
          0,
          unit === 1 ? gl.RED : gl.RGBA,
          gl.UNSIGNED_BYTE,
          src,
        );
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return t;
    };
  function free(o) {
    if (!o.g) return;
    let g = o.g;
    gl.deleteVertexArray(g.va);
    for (let b of g.b) gl.deleteBuffer(b);
    for (let t of g.t) gl.deleteTexture(t);
    if (g.occluders) gl.deleteTexture(g.occluders);
    o.g = null;
  }
  function build(o) {
    let { w, h, z, m } = o,
      V = new Array(w * h * 3),
      F = [];
    function tri(a, b, c) {
      if (m[a] === m[b] && m[b] === m[c] && Math.max(z[a], z[b], z[c]) < 1.14 * Math.min(z[a], z[b], z[c]))
        F.push(a, b, c);
    }
    for (let i = 0; i < w * h; i++) {
      V[i * 3] = (i % w) / (w - 1);
      V[i * 3 + 1] = Math.floor(i / w) / (h - 1);
      V[i * 3 + 2] = z[i];
      if (i % w < w - 1 && i < w * (h - 1)) {
        let corners = [i, i + 1, i + w, i + w + 1],
          zs = corners.map((j) => z[j]);
        if (corners.every((j) => m[j] === m[i]) && Math.max(...zs) < 1.14 * Math.min(...zs)) {
          tri(i, i + 1, i + w);
          tri(i + 1, i + w + 1, i + w);
        } else {
          // End each side at the pixel boundary. This covers the source photograph without bridging a depth break.
          let x = i % w,
            y = Math.floor(i / w);
          for (let k = 0; k < 4; k++) {
            let j = corners[k],
              a = k % 2,
              b = k >> 1,
              u = a ? (x + 1) / w : x / (w - 1),
              v = b ? (y + 1) / h : y / (h - 1),
              U = a ? (x + 1) / (w - 1) : (x + 1) / w,
              T = b ? (y + 1) / (h - 1) : (y + 1) / h,
              n = V.length / 3;
            V.push(u, v, z[j], U, v, z[j], u, T, z[j], U, T, z[j]);
            F.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
          }
        }
      }
    }
    let va = gl.createVertexArray();
    gl.bindVertexArray(va);
    let b = [gl.createBuffer(), gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, b[0]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(F), gl.STATIC_DRAW);
    o.g = {
      va,
      b,
      n: F.length,
      t: [
        texture(0, 'photo', o.im),
        texture(1, 'mask', o.maskTexture?.ids || m, o.maskTexture?.w || w, o.maskTexture?.h || h),
        texture(3, 'evidence', evidenceTexture(o), w, h),
      ],
    };
  }
  // A fixed inspection camera can reuse the same room colour and depth while
  // stepping through poses. Cache by actual geometry handles and view settings.
  let actorMesh = null,
    cacheKey = '',
    handles = [],
    rooms = new Map();
  const readFB = gl.createFramebuffer();
  function clearRoom() {
    for (const t of rooms.values()) gl.deleteTexture(t);
    rooms.clear();
    handles = [];
    cacheKey = '';
  }
  function freeCloud(cloud) {
    if (!cloud?.g) return;
    gl.deleteVertexArray(cloud.g.va);
    for (const b of cloud.g.b) gl.deleteBuffer(b);
    cloud.g = null;
  }
  function cloudPass(cloud, p, mode, only, pal) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthRange(0, 1);
    gl.useProgram(cloudProg);
    if (!cloud.g) {
      const va = gl.createVertexArray(), b = [gl.createBuffer(), gl.createBuffer()];
      gl.bindVertexArray(va);
      gl.bindBuffer(gl.ARRAY_BUFFER, b[0]);
      gl.bufferData(gl.ARRAY_BUFFER, cloud.pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b[1]);
      gl.bufferData(gl.ARRAY_BUFFER, cloud.col, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      // Synthetic points follow the observed voxels and have zero observers.
      const observers = new Uint8Array(cloud.n);
      if (cloud.seen) observers.set(cloud.seen);
      else for (let i = 0; i < cloud.n; i++) observers[i] = cloud.filled?.[i] ? 0 : 1;
      b.push(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, b[2]);
      gl.bufferData(gl.ARRAY_BUFFER, observers, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0);
      cloud.g = { va, b };
    }
    const C = gl.getUniformLocation.bind(gl, cloudProg),
      r = tr(p.R),
      f = 1 / Math.tan((p.f * rad) / 2);
    gl.uniformMatrix3fv(C('rot'), false, tr(r).flat().map((v) => v / p.s));
    gl.uniform3fv(C('shift'), mul(mv(r, p.t), -1 / p.s));
    gl.uniform2f(C('lens'), f, (-f * canvas.width) / canvas.height);
    gl.uniform1f(C('px'), (1.7 * cloud.voxel * f * canvas.width) / 2 / p.s);
    gl.uniform1i(C('mode'), mode);
    gl.uniform1i(C('only'), only);
    const pt = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, pt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, pal);
    gl.uniform1i(C('palette'), 2);
    gl.bindVertexArray(cloud.g.va);
    gl.drawArrays(gl.POINTS, 0, cloud.n);
    gl.deleteTexture(pt);
    gl.useProgram(prog);
  }
  function draw(obs, p, mode, only, pal, performer = null, photo = false, cloud = null) {
    const room = (channel) => (cloud ? cloudPass(cloud, p, channel, only, pal) : pass(obs, p, channel, only, pal));
    if (!performer?.actorZ) {
      if (actorMesh) {
        free(actorMesh);
        actorMesh = null;
      }
      clearRoom();
      return room(mode);
    }
    const key = JSON.stringify([
      cloud ? cloud.id : 0,
      canvas.width,
      canvas.height,
      p,
      only,
      Array.from(pal),
      obs.map(([o, r, , pref]) => [o.id, o.pose, r, pref]),
    ]);
    if (key !== cacheKey || obs.some(([o], i) => !o.g || handles[i] !== o.g)) {
      clearRoom();
      cacheKey = key;
    }
    function layer(channel) {
      if (rooms.has(channel)) return rooms.get(channel);
      room(channel);
      handles = obs.map(([o]) => o.g);
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, canvas.width, canvas.height, 0);
      if (rooms.size >= 3) {
        const old = [...rooms.keys()].find((k) => k !== 5);
        gl.deleteTexture(rooms.get(old));
        rooms.delete(old);
      }
      rooms.set(channel, t);
      return t;
    }
    const depth = layer(5),
      color = layer(mode);
    const z = (photo && performer.photoZ) || performer.actorZ;
    if (actorMesh?.source !== performer || actorMesh?.baseMesh !== performer.g || actorMesh?.map !== z) {
      if (actorMesh) free(actorMesh);
      actorMesh = {
        source: performer,
        baseMesh: performer.g,
        map: z,
        pose: performer.pose,
        im: performer.im,
        w: performer.w,
        h: performer.h,
        aspect: performer.aspect,
        m: performer.m,
        z: z.map((v) => v || 1),
        valid: Uint8Array.from(z, (v) => (v > 0 ? 255 : 0)),
      };
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFB);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.blitFramebuffer(
      0,
      0,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST,
    );
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // A photograph taken at this optical centre already resolves visibility.
    const sameCentre = Math.hypot(...performer.pose.t.map((x, i) => x - p.t[i])) < 1e-5;
    pass([[actorMesh, 0, [0.9, 0.42, 0.79], false]], p, mode, only, pal, photo && sameCentre ? 2 : 1);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function pass(obs, p, mode, only, pal, actor = false, role = 0, clear = !actor) {
    gl.uniform1i(U('actor'), Number(actor));
    gl.uniform1i(U('layerRole'), role);
    gl.uniform1i(U('roomDepth'), 4);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    if (clear) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let pt = texture(2, 'palette', pal, 256, 1);
    gl.uniform1i(U('mode'), mode);
    gl.uniform1i(U('only'), only);
    gl.uniform1i(U('guided'), !role && obs.some(([o]) => o.support || o.kind === 'refined') ? 1 : 0);
    let f = 1 / Math.tan((p.f * rad) / 2);
    for (let [o, rank, tint, preferred] of obs) {
      if (!o.g) build(o);
      let { R, t, s } = o.pose,
        r = tr(p.R),
        k = 2 * Math.tan((o.pose.f * rad) / 2);
      gl.uniformMatrix3fv(
        U('rot'),
        false,
        tr(mm(r, R))
          .flat()
          .map((v) => (v * s) / p.s),
      );
      gl.uniform3fv(U('shift'), mul(mv(r, sub(t, p.t)), 1 / p.s));
      gl.uniform4f(U('lens'), k, k / o.aspect, f, (-f * canvas.width) / canvas.height);
      gl.uniform3fv(U('tint'), tint);
      gl.uniform1i(U('tracked'), o.support ? 1 : 0);
      gl.uniform1i(U('own'), rank === 0 ? 1 : 0);
      gl.uniform1i(U('restrictFill'), o.fillConfidence ? 1 : 0);
      gl.uniform1i(U('refined'), o.kind === 'refined' ? 1 : 0);
      gl.uniform1i(U('preferred'), preferred ? 1 : 0);
      gl.uniform2f(U('sampling'), o.im.width / k / ((canvas.width * f) / 2), 0);
      // Reserve consecutive depth ranges for captured texture, corroborated reveals, and guesses.
      // Within each range the physical z-buffer resolves overlapping surfaces.
      const band = role === 1 ? 3 : role === 4 ? 2 : role ? 3-role : rank;
      gl.depthRange(band * 0.23, band * 0.23 + 0.22);
      gl.bindVertexArray(o.g.va);
      o.g.t.forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + (i === 2 ? 3 : i));
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.drawElements(gl.TRIANGLES, o.g.n, gl.UNSIGNED_INT, 0);
    }
    gl.deleteTexture(pt);
  }
  const plateDepth = gl.createTexture();
  function drawLayers(layers, peers, p, mode, only, pal, view, fills = []) {
    const plate = [[layers.predicted, 0, [0.98, 0.58, 0.18], false]];
    if (view === 'predicted') return pass(plate, p, mode, only, pal, false, 1);
    if (peers.length) {
      const source = layers.opening;
      if (!source.g) build(source);
      gl.activeTexture(gl.TEXTURE5);
      if (!source.g.occluders) {
        source.g.occluders = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, source.g.occluders);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, source.w, source.h, 0, gl.RED, gl.FLOAT, source.occluderZ);
      } else gl.bindTexture(gl.TEXTURE_2D, source.g.occluders);
      const inverse = tr(source.pose.R),
        f = 0.5 / Math.tan((source.pose.f * rad) / 2);
      gl.uniform1i(U('occluders'), 5);
      gl.uniform2f(U('openingLens'), f, f * source.aspect);
      gl.uniformMatrix3fv(
        U('toOpening'),
        false,
        tr(mm(inverse, p.R))
          .flat()
          .map((x) => (x * p.s) / source.pose.s),
      );
      gl.uniform3fv(U('openingShift'), mul(mv(inverse, sub(p.t, source.pose.t)), 1 / source.pose.s));
      pass(plate, p, 5, -1, new Uint8Array(1024).fill(255), false, 1);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, plateDepth);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, canvas.width, canvas.height, 0);
    }
    pass(view === 'combined' ? plate : [], p, mode, only, pal, false, 1);
    if (view === 'combined' && fills.length) pass(fills, p, mode, only, pal, false, 4, false);
    if (peers.length) pass(peers, p, mode, only, pal, false, 2, false);
    pass([[layers.opening, 0, [0.25, 0.66, 1], false]], p, mode, only, pal, false, 3, false);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  return { draw, drawLayers, free, freeCloud };
}
// PNG tEXt carries camera lineage through lossless round trips. Edited sheets can use a saved layout.
const enc = new TextEncoder(),
  dec = new TextDecoder(),
  be = (n) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);
function crc(a) {
  let c = -1;
  for (let b of a) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}
async function tag(blob, data) {
  let a = new Uint8Array(await blob.arrayBuffer()),
    b = enc.encode('tEXtDepthSplats\0' + bytes(enc.encode(JSON.stringify(data))));
  return new Blob([a.slice(0, 33), be(b.length - 4), b, be(crc(b)), a.slice(33)], { type: 'image/png' });
}
async function metadata(file) {
  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (signature[0] !== 137 || dec.decode(signature.slice(1, 4)) !== 'PNG') return;
  for (let pos = 8; pos + 12 <= file.size;) {
    const head = new Uint8Array(await file.slice(pos, pos + 20).arrayBuffer()),
      n = new DataView(head.buffer).getUint32(0),
      end = pos + n + 12;
    if (end > file.size) return;
    if (dec.decode(head.subarray(4, 20)) === 'tEXtDepthSplats\0') {
      const data = new Uint8Array(await file.slice(pos + 4, end).arrayBuffer()),
        chunk = data.subarray(0, n + 4),
        expected = new DataView(data.buffer).getUint32(n + 4);
      if (crc(chunk) === expected) {
        try {
          return JSON.parse(dec.decode(unbytes(dec.decode(chunk.subarray(16)))));
        } catch {
          return;
        }
      }
    }
    pos = end;
  }
}
function saveFile(blob, name) {
  let a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const png = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(Error('Image too large')))));
function storage() {
  return new Promise((res, rej) => {
    let q = indexedDB.open('depth-splats-observations', 3);
    q.onupgradeneeded = () => {
      const db = q.result,
        tx = q.transaction,
        store = (name) =>
          db.objectStoreNames.contains(name) ? tx.objectStore(name) : db.createObjectStore(name),
        meta = store('project'),
        items = store('items'),
        sheets = store('sheets'),
        get = meta.get('current');
      get.onsuccess = () => {
        if (!get.result) return;
        const { items: old, sheets: layouts, ...current } = get.result;
        if (old) {
          for (const o of old) items.put(o, o.id);
          current.ids = old.map((o) => o.id);
        }
        if (layouts) {
          for (const s of layouts) sheets.put(s, s.id);
          current.sheetIds = layouts.map((s) => s.id);
        }
        meta.put(current, 'current');
      };
    };
    q.onerror = () => rej(q.error);
    q.onsuccess = () => res(q.result);
  });
}
const palette = (k) =>
  k === 0 ? [110, 120, 131] : [0, 2, 4].map((i) => Math.round(147 + 93 * Math.cos(k * 2.4 + i)));
const html = `<style>
:host {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  background: #151615;
  color: #efeee9;
  font: 14px/1.45 system-ui;
  color-scheme: dark;
  padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
  --line: #393a36;
  --muted: #adaea5;
  --gold: #f0bf81;
}
* { box-sizing: border-box; }
[hidden] { display: none!important; }
header,nav,footer,.row { display: flex; align-items: center; gap: 8px; }
.row { flex-wrap: wrap; }
header {
  height: 64px;
  flex: none;
  padding: 0 clamp(14px,3vw,40px);
  border-bottom: 1px solid var(--line);
  gap: 14px;
}
header b { font-size: 18px; letter-spacing: -.045em; white-space: nowrap; }
nav { margin-left: auto; }
button,select,input {
  font: inherit;
  color: inherit;
  background: #292a27;
  border: 1px solid #454640;
  border-radius: 7px;
  min-height: 36px;
  padding: 6px 11px;
  max-width: 100%;
}
button,select,summary { cursor: pointer; }
button:hover,select:hover { border-color: #aaa99b; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible,summary:focus-visible,select:focus-visible,input:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: 2px;
}
.primary { background: var(--gold); border-color: transparent; color: #292116; font-weight: 650; }
.quiet { background: transparent; border-color: transparent; }
.quiet[aria-expanded=true] { background: #32332f; }
input[type=checkbox] { min-height: auto; }
input[type=range] { width: 110px; accent-color: var(--gold); }
input[type=number] { width: 68px; }
label { color: #d4d4ca; }
main { display: flex; flex: 1; min-height: 0; }
#stage { display: flex; flex: 1; min-width: 0; min-height: 0; flex-direction: column; }
#well {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #111210;
}
canvas { max-width: 100%; max-height: 100%; touch-action: none; }
#gl,#edit { background: repeating-conic-gradient(#20211f 0 25%,#292a27 0 50%) 0/22px 22px; }
#compareCanvas,#feed { position: absolute; pointer-events: none; }
#feed,#sampledPhoto { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; background:#111210; }
#blank {
  width: min(680px,100%);
  padding: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(24px,5vw,64px);
}
#blank h1 {
  font-size: clamp(32px,4.3vw,52px);
  line-height: 1.02;
  letter-spacing: -.06em;
  font-weight: 550;
  margin: 0;
}
#blank p { color: var(--muted); margin: 12px 0 22px; }
#openFiles { padding: 10px 22px; }
#sample {
  flex: 0 1 210px;
  background: transparent;
  padding: 0;
  border: 0;
  text-align: left;
  color: #d3d4c9;
}
#sample img { display: block; width: 100%; border-radius: 8px; margin-bottom: 8px; }
#sample:hover span { text-decoration: underline; }
#sample span { font-size: 13px; }
#transport { padding: 8px 16px; }
.row #seekSource { flex: 1; min-width: 50px; }
#frameBar { display:flex; align-items:center; gap:6px; padding:4px 12px 0; }
#frameTitle { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; }
#frameBar button { font-size:12px; }
#frameBar, #rail { flex-shrink:0; }
#inspector.frame > :not([data-frame]), #inspector:not(.frame) > [data-frame] { display:none; }
#frameHeading { font-size:16px; overflow-wrap:anywhere; }
#sheetPicker { color:inherit; background:#22231f; border:1px solid var(--line); border-radius:8px; max-width:min(420px,90vw); }
#sheetPicker::backdrop { background:#0009; }
#sheetChoices { display:grid; gap:6px; max-height:55vh; overflow:auto; margin:10px 0; }
#sheetChoices button { text-align:left; display:flex; gap:8px; align-items:center; }
#sheetChoices img { width:64px; }
#rail { display: flex; gap: 6px; overflow: auto; padding: 6px 12px; }
#rail button {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  max-width: 175px;
  overflow: hidden;
  white-space: nowrap;
  font-size: 12px;
  padding: 3px 8px 3px 3px;
}
#rail img { width: 42px; height: 28px; object-fit: cover; border-radius: 4px; }
#rail .on { border-color: var(--gold); background:#3c3429; }
#rail button span { overflow:hidden; text-overflow:ellipsis; }
#rail button[data-state=waiting] { border-style:dashed; }
#legend { color: var(--muted); text-align: center; font-size: 12px; padding: 5px; }
#layerPanel { flex:none; padding:0 14px; }
#layerPanel summary { padding:5px 0; }
#layerPanel .row { margin:4px 0; }
#layerFit { font-size:12px; color:var(--muted); }
#done { align-self: center; margin: 4px; }
footer {
  justify-content: space-between;
  min-height: 30px;
  padding: 4px clamp(14px,3vw,40px);
  font-size: 12px;
  color: var(--muted);
}
#msg { overflow-wrap: anywhere; }
#saved { white-space: nowrap; margin-left: auto; }
aside {
  width: min(340px,38%);
  min-width: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 8px 18px 24px;
  background: #1b1c19;
  border-left: 1px solid var(--line);
}
details { border-bottom: 1px solid var(--line); padding: 0 0 2px; }
summary { font-weight: 600; padding: 13px 0; }
details[open] { padding-bottom: 14px; }
p,small { color: var(--muted); }
aside p { margin: 8px 0; }
#inspector:not(.advanced) [data-advanced] { display: none !important; }
#advancedToggle { display: block; padding: 12px 0 4px; color: var(--muted, #888); }
aside .row { margin: 7px 0; }
aside select { max-width: 100%; }
#info,#pins { overflow-wrap: anywhere; }
#confidenceReadout { font-variant-numeric: tabular-nums; font-size: 12px; color: var(--muted); }
#confidenceBars {
  display: inline-flex;
  width: 40px;
  height: 16px;
  gap: 2px;
  align-items: flex-end;
  margin-right: 6px;
}
#confidenceBars i { width: 8px; background: var(--gold); }
@media(max-width:700px) {
  header { height: 55px; padding: 0 10px; gap: 4px; }
  header b { font-size: 16px; }
  nav { gap: 2px; }
  nav button { padding: 6px 8px; font-size: 13px; }
  main { flex-direction: column; }
  aside { width: 100%; max-height: 44%; border: 0; border-top: 1px solid var(--line); flex: none; }
  #blank { padding: 20px; gap: 24px; flex-direction: column; text-align: center; }
  #blank p { margin: 8px 0 16px; }
  #sample { flex: none; text-align: center; width: 144px; }
  #sample img { margin-bottom: 4px; }
  footer { padding: 4px 10px; }
  #transport { padding: 5px; gap: 4px; }
  #transport button { font-size: 12px; padding: 4px 7px; }
}
@media(max-height:570px) {
  #sample img { display: none; }
  #blank { gap: 16px; }
  header { height: 46px; }
}
</style>
<header><b>Depth Splats</b><nav aria-label="Scene actions"><button id="add" class="quiet" hidden>Add files</button><button id="channels" class="primary" hidden>Export sheet</button><button id="bringBack" class="quiet" hidden title="Open a sheet you refined in another tool">Bring back sheet</button><button id="tools" class="quiet" aria-controls="inspector" aria-expanded="false">Scene tools</button></nav><button id="finishLive" hidden>Finish</button></header>
<main><div id="stage"><div id="well"><canvas id="gl" hidden></canvas><canvas id="compareCanvas" hidden></canvas><canvas id="edit" hidden></canvas><img id="sampledPhoto" alt="Selected video frame awaiting its camera" hidden><canvas id="feed" hidden></canvas>
<div id="blank"><div><h1>Open a scene</h1><p>Drop a video, image or PNG sheet here.</p><button id="openFiles" class="primary">Choose files</button></div><button id="sample"><img id="samplePhoto" alt=""><span>Play Goldberg A</span></button></div></div>
<div id="transport" class="row" hidden><button id="watch" class="primary">Build scene</button><button id="playSource">Play</button><input id="seekSource" aria-label="Video time" type="range" min="0" step="0.01"><button id="toggleFeed">Show video</button><button id="still">Keep frame</button></div>
<button id="done" hidden>Finish editing</button><div id="legend" hidden></div>
<details id="layerPanel" hidden><summary>Observation layers</summary><div class="row"><select id="layerView" aria-label="Geometry"><option value="combined">Combined geometry</option><option value="observed">Observed geometry</option><option value="predicted">Predicted empty geometry</option></select><span id="layerAngles" class="row" role="group" aria-label="Orbit from source camera"></span></div><div class="row" id="layerActors" role="group" aria-label="Character visibility"></div><output id="layerFit"></output></details>
<div id="frameBar" hidden><strong id="frameTitle"></strong><button id="frameTools" aria-controls="inspector" aria-expanded="false">Frame tools</button><button id="remove">Delete frame</button></div><div id="rail" role="group" aria-label="Frames" hidden></div></div>
<aside id="inspector" aria-label="Scene tools" hidden>
<details name="scene-tool" id="videoOptions"><summary>Video sources</summary><div class="row"><button id="sampleSource">Play Goldberg A</button><button id="cameraIn">Use camera</button><select id="takes" aria-label="Rushes take"></select></div><button id="close">Capture &amp; recording</button>
<p>Build scene selects frames from the video. You can inspect them as their cameras and depth are solved.</p><div data-advanced><label><input id="fixed" type="checkbox"> Fixed camera · current video only</label><div class="row"><select id="preset" aria-label="Set source"><option value="">Current video or recorded take</option><option value="A">Goldberg A · benchmark frames</option><option value="B">Goldberg B · benchmark frames</option><option value="AB">Goldberg A + B · benchmark frames</option></select><button id="buildSet">Scan full clip</button></div></div><canvas id="previewLive" width="240" height="135" hidden></canvas><p data-advanced>For a locked shot, select Fixed camera. For a moving shot, include sideways motion.</p></details>
<details name="scene-tool" id="importOptions" data-advanced><summary>Import options</summary><div class="row"><select id="layout" aria-label="Import layout"><option value="one">Individual images</option><option value="grid">Split a sheet</option></select><select id="kind" aria-label="Origin"><option value="observed">Observed</option><option value="generated">Generated / refined</option></select></div>
<div class="row" id="grid"><label>Columns <input id="cols" type="number" min="1" max="12" value="2"></label><label>Rows <input id="rows" type="number" min="1" max="12" value="2"></label><label>Gutter px <input id="gap" type="number" min="0" value="0"></label><label>Margin px <input id="margin" type="number" min="0" value="0"></label></div>
<p>Sheets exported here come back on their own, even after an image model strips their metadata.</p>
<label><input id="auto" type="checkbox" checked> Estimate depth on import</label><br><label><input id="autoSeg" type="checkbox"> Segment new source images on import</label></details>
<details name="scene-tool" id="performance" hidden><summary>Scene time</summary><div class="row"><label><input type="checkbox" id="showActors"> Show people and moving objects</label><button id="playPoses">Play moments</button></div><label><input type="checkbox" id="photoPose"> Keep the whole source photograph</label><p>Use its visible surfaces and fill gaps from the set. Leave off to isolate moving subjects.</p><label>Moment <input id="moment" type="range" min="0" max="0" value="0"><output id="stamp"></output></label><p>One retained frame at a time. Pink in Evidence. Check provisional person labels and occlusions before exporting. Older sets need rebuilding to recover people.</p></details>
<details name="scene-tool" id="displayOptions" data-scene><summary>View &amp; confidence</summary><div class="row"><select id="mode" aria-label="Display"><option>Photograph</option><option>Segments</option><option>Evidence</option><option>Depth</option><option>Relief</option><option value="confidence">Confidence</option></select><label><input id="fused" type="checkbox"> Fused objects</label><label><input id="single" type="checkbox"> Selected only</label><button id="home">Source camera</button></div><p id="count"></p><div id="confidenceReadout" aria-live="off"><span id="confidenceBars" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span id="confidenceText"></span></div><button id="compareCoverage">Measure accumulation</button><p id="gain"></p><label><input id="generated" type="checkbox" checked> Show generated fills</label><br><label><input id="prefer" type="checkbox"> Prefer selected image, including refinements</label><p id="legacyHint" hidden>Rebuild this older set to recover its moving subjects.</p></details>
<h2 id="frameHeading" data-frame></h2><details id="frameGeometry" name="frame-tool" data-scene data-frame open><summary>Image &amp; depth</summary><p id="info"></p>
<div class="row"><input id="name" aria-label="Observation name" placeholder="Name"><label><input id="enabled" type="checkbox"> In set</label></div>
<div class="row"><button id="estimate">Estimate depth</button><button id="depth">Depth map…</button><button id="normal">Normals…</button><button id="revert">Undo geometry</button></div>
<label><input type="checkbox" id="invert"> Imported depth is dark near</label>
<p>Use aligned greyscale depth or an OpenGL normal map. Flat images need depth before they have parallax.</p>
<div class="row"><button id="plate">Add empty plate…</button><button id="fit">Refit plate</button><button id="applyMaps" hidden>Apply maps to source frame</button></div>
<p>Use a people-free version from the same camera. The plate fills gaps behind the original.</p></details>
<details name="frame-tool" data-scene data-frame><summary>Labels &amp; masks</summary><div id="poseMask" hidden><button id="isolateMotion">Move label to performance</button><p>For a moving prop, paint or choose its label on this frame. Moving it removes those pixels from static votes.</p></div><div class="row"><select id="label" aria-label="Shared segment"></select><button id="new">+ Segment</button><button id="rename">Rename</button></div>
<div class="row"><label><input type="checkbox" id="visible" checked> Visible in set</label><label><input type="checkbox" id="solo"> Solo</label></div>
<div class="row"><button id="paint">Paint</button><button id="wand">Depth wand</button><button id="erase">Erase</button><button id="undo">Undo mask</button></div>
<label>Brush <input type="range" id="size" min="1" max="32" value="5"></label><label>Wand tolerance <input type="range" id="tol" min="2" max="80" value="15"></label>
<div class="row"><button id="semantic">Auto segment</button><button id="mask">Add mask…</button><button id="saveMask">Save mask</button><button id="transfer">Project labels</button></div>
<p>Labels are shared across observations. Auto uses an optional local scene model and fills unlabelled pixels. Split people into named parts with the brush or a white-on-black mask. Project labels from the reference after alignment.</p></details>
<details name="frame-tool" data-scene data-frame><summary>Align photographs or sets</summary><label><input id="whole" type="checkbox"> Match 3 points for the whole video set</label><p>Copies its enabled video observations into the reference set and recomputes support. Originals stay separate. Pick static details.</p><p>New angles start separate. Match three landmarks on static surfaces to place a view. Same camera copies the reference pose.</p>
<div class="row"><select id="ref" aria-label="Reference observation"></select><button id="match">Match 3 points</button><button id="same">Same camera</button></div>
<div class="row"><label>Horizontal FOV <input type="number" id="fov" min="12" max="120" value="50"></label><label><input id="placed" type="checkbox"> Placed</label></div>
<p id="alignment"></p></details>
<details name="scene-tool" id="goldbergCompare" data-advanced hidden><summary>Goldberg reference frames</summary><div class="row"><select id="targetFrame" aria-label="Reference frame"></select><select id="compareMode" aria-label="Compare reference"><option value="fused">Set</option><option value="target">Reference</option><option value="wipe">Wipe</option><option value="error">Luminance error</option></select><button id="targetGo">View frame</button></div><label id="wipeControl" hidden>Wipe <input id="wipePosition" type="range" min="0" max="100" value="50"></label><p id="comparison"></p></details>
<details name="scene-tool" data-scene data-advanced id="sheetOptions"><summary>Sheet options</summary><label>Tile width <select id="width"><option>512</option><option selected>1024</option><option>1536</option></select></label><p>Export sheet saves image, depth, normals and labels in a 2×2 PNG.</p><button id="pin">Queue this view</button><p>Orbit and queue each angle, or add a sweep.</p>
<div class="row"><label>Arc ±° <input id="arc" type="number" min="1" max="60" value="6"></label><button id="sweep">Add 5 angles</button></div><div id="pins"></div>
<div class="row"><label>Columns <input type="number" id="outcols" value="3" min="1" max="12"></label></div>
<div class="row"><button id="export" class="primary">Save PNG sheet</button><button id="clear">Clear views</button></div>
<p>Exports use the current display and visible segments. Transparent areas are unknown. Cameras, depth and segment IDs travel in the PNG. Reimports are derived and start excluded.</p></details>
<details name="scene-tool" id="projectOptions"><summary>Project</summary><div class="row"><button id="backup">Save project</button><button id="restore">Open project…</button><button id="batch" data-scene data-advanced>Segment all sources</button><button id="reset">New project</button></div><p>Browser storage can be cleared. Save a project to keep pictures, masks, poses and sheet history together.</p></details>
<label id="advancedToggle"><input type="checkbox" id="advanced"> Show advanced tools</label></aside></main><dialog id="sheetPicker" aria-labelledby="sheetPrompt"><b id="sheetPrompt">Which export did you edit?</b><div id="sheetChoices"></div><form method="dialog"><button value="">Cancel</button></form></dialog><footer><span id="msg" role="status"></span><span id="saved"></span></footer>`;
let reopen;
export async function openStudio(api) {
  if (reopen) return reopen(api);
  let host = document.createElement('div');
  host.inert = true;
  document.body.append(host);
  let root = host.attachShadow({ mode: 'open' });
  root.innerHTML = html;
  const $ = (k) => root.getElementById(k),
    msg = (t) => ($('msg').textContent = t),
    show = (k, v) => ($(k).hidden = !v),
    num = (k, l, h) => clamp(Math.round(+$(k).value || 0), l, h),
    opt = (v, t) => new Option(t, v),
    fail = (e) => {
      console.error(e);
      msg(e.message || String(e));
    };
  let comparison = null,
    referenceMovie = null,
    referenceURL = null,
    comparisonVersion = 0;
  let gl = $('gl'),
    ed = $('edit'),
    rr;
  const layerData = new Map(), layerMeshes = new WeakMap();
  try {
    rr = renderer(gl);
    // (any change to a frame's geometry or labels invalidates the fused objects)
    const freeMesh = rr.free;
    rr.free = (o) => {
      if (cloud && o.group === cloud.group) dropCloud();
      const layers = layerMeshes.get(o);
      if (layers) {
        freeMesh(layers.opening);
        freeMesh(layers.predicted);
        layerMeshes.delete(o);
      }
      freeMesh(o);
    };
  } catch (e) {
    host.remove();
    throw e;
  }
  let db,
    items = [],
    labels = [],
    pins = [],
    sheets = [],
    cur,
    tool = '',
    match,
    undo = [],
    busy = false,
    activeBuild = null,
    project = id(),
    base = origin(),
    yaw = 0,
    pitch = 0,
    zoom = 0;
  const selected = () => +$('label').value || 0,
    ref = () => items.find((o) => o.id === $('ref').value),
    need = () => {
      if (!cur) throw Error('Add an observation first');
      return cur;
    },
    camera = () => orbit(base, yaw, pitch, zoom),
    poseCopy = (p) => structuredClone(p),
    choose = (accept = 'image/*', multiple = false) =>
      new Promise((res) => {
        let f = document.createElement('input');
        f.type = 'file';
        f.accept = accept;
        f.multiple = multiple;
        f.onchange = () => res([...f.files]);
        f.oncancel = () => res([]);
        f.click();
      });
  async function run(fn) {
    if (busy) return msg('Wait for the current operation to finish');
    pausePoses();
    busy = true;
    syncSourceControls();
    $('pin').disabled = $('remove').disabled = $('frameTools').disabled = true;
    inspector.inert = true;
    root.querySelector('nav').inert = true;
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      busy = false;
      $('pin').disabled = false;
      inspector.inert = false;
      for (const node of inspector.children) node.inert = false;
      root.querySelector('nav').inert = false;
      refresh();
    }
  }
  function on(k, fn) {
    $(k).onclick = () => run(fn);
  }
  let moment = null,
    playTimer = null,
    finish = false;
  function pausePoses() {
    clearTimeout(playTimer);
    playTimer = null;
    $('playPoses').textContent = 'Play moments';
  }
  function moments(anchor = cur) {
    return items
      .filter((o) => o.actorZ && o.group === anchor?.group && (o.enabled || o === anchor))
      .sort(
        (a, b) =>
          String(a.sequence || a.sourceClip || '').localeCompare(String(b.sequence || b.sourceClip || '')) ||
          a.sourceTime - b.sourceTime,
      );
  }
  function syncMoment() {
    const seq = moments();
    $('performance').hidden = !seq.length;
    if (!seq.length) {
      moment = null;
      return;
    }
    let i = seq.findIndex((o) => o.id === moment);
    if (i < 0) i = Math.max(0, seq.indexOf(cur));
    const o = seq[i];
    $('photoPose').disabled = !o.photoZ;
    moment = o.id;
    $('moment').max = seq.length - 1;
    $('moment').value = i;
    $('stamp').textContent =
      (o.sourceClip || '') + ' ' + o.sourceTime.toFixed(2) + ' s · ' + (i + 1) + ' / ' + seq.length;
  }
  const activePose = () => ($('showActors').checked ? moment : null);
  function moveMoment(i) {
    $('feed').hidden = true;
    syncSourceControls();
    clearComparison();
    moment = moments()[i]?.id;
    $('showActors').checked = true;
    syncMoment();
    layerControls();
    draw();
    save();
  }
  $('photoPose').onchange = () => {
    clearComparison();
    draw();
    save();
  };
  $('moment').oninput = () => {
    pausePoses();
    moveMoment(+$('moment').value);
  };
  $('showActors').onchange = () => {
    pausePoses();
    clearComparison();
    layerControls();
    draw();
    save();
  };
  $('playPoses').onclick = () => {
    if (playTimer) return pausePoses();
    const seq = moments();
    if (!seq.length) return;
    $('playPoses').textContent = 'Pause';
    function tick() {
      let i = (+$('moment').value + 1) % seq.length;
      moveMoment(i);
      playTimer = setTimeout(
        tick,
        clamp(1000 * ((seq[i + 1]?.sourceTime ?? seq[i].sourceTime + 0.4) - seq[i].sourceTime), 100, 1300),
      );
    }
    tick();
  };
  $('finishLive').onclick = () => {
    finish = true;
    $('finishLive').disabled = true;
    msg('Finishing the current solve…');
  };
  function blank() {
    pausePoses();
    moment = null;
    $('showActors').checked = false;
    $('layerView').value = 'combined';
    items.forEach(rr.free);
    items = [];
    labels = [
      { name: 'Set / unlabelled', on: true },
      { name: 'Person', on: true },
    ];
    pins = [];
    sheets = [];
    cur = null;
    project = id();
    undo = [];
    tool = '';
    match = null;
  }
  blank();
  async function bindChannels(file, sha256) {
    const data = await loadLayers(file);
    if (data.spec.source.sha256 !== sha256) throw Error('Video and layer manifest hashes differ');
    layerData.set(file, data);
    return {
      file,
      sha256,
      time: data.spec.source.time,
      actors: data.spec.actors.map((a) => ({ ...a, label: labelFor(a.name) })),
    };
  }
  function itemRecord({
    im,
    g,
    z,
    m,
    autoLabels,
    prev,
    unrefined,
    valid,
    support,
    appearanceSupport,
    agreement,
    violations,
    fillConfidence,
    actorZ,
    photoZ,
    objects,
    ...o
  }) {
    const entry = { ...o, z: pack(z), m: bytes(m), autoLabels: bytes(autoLabels) };
    for (const [key, values] of Object.entries({
      valid,
      support,
      appearanceSupport,
      agreement,
      violations,
      fillConfidence,
      actorZ,
      photoZ,
      objects,
    }))
      if (values) entry[key] = bytes(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
    return entry;
  }
  function record(full = true) {
    const retained = items.filter((o) => !o.waiting);
    return {
      format: 'depth-studio-1',
      project,
      labels,
      pins,
      ...(full ? { sheets } : { sheetIds: sheets.map((s) => s.id) }),
      current: cur?.waiting ? retained[0]?.id : cur?.id,
      moment,
      layerView: $('layerView').value,
      inspection: { base, yaw, pitch, zoom },
      photoPose: $('photoPose').checked,
      showActors: $('showActors').checked,
      ...(full ? { items: retained.map(itemRecord) } : { ids: retained.map((o) => o.id) }),
    };
  }
  async function restore(d) {
    if (d.format !== 'depth-studio-1' || !Array.isArray(d.items) || !d.labels?.length)
      throw Error('Not a Depth Splats project');
    let list = [];
    for (let o of d.items) {
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(o.url) || o.w * o.h > 400000)
        throw Error('Invalid project image');
      let im = await decode(o.url),
        z = unpack(o.z),
        m = unbytes(o.m);
      // Video sampling originally supplies a canvas. Chromium downsamples an Image and a canvas
      // differently even when their full-resolution bytes match, changing the static fit pixels.
      if (o.kind === 'observed' && o.sourceFrame !== undefined) im = canvasImage(im, im.width, im.height);
      if (z.length !== o.w * o.h || m.length !== z.length) throw Error('Invalid map size');
      for (const [key, Type] of Object.entries({
        valid: Uint8Array,
        actorZ: Float32Array,
        photoZ: Float32Array,
        fillConfidence: Uint8Array,
        objects: Uint8Array,
        support: Uint16Array,
        appearanceSupport: Uint16Array,
        agreement: Float32Array,
        violations: Uint16Array,
      }))
        if (o[key]) {
          o[key] = new Type(unbytes(o[key]).buffer);
          if (o[key].length !== z.length) throw Error('Invalid surface evidence');
        }
      list.push({
        ...o,
        im,
        z,
        m,
        autoLabels: o.autoLabels ? unbytes(o.autoLabels) : m.map((v) => (v ? 2 : 0)),
      });
    }
    blank();
    items = list;
    ({ project, labels, pins, sheets } = d);
    await Promise.all(
      [...new Set(items.flatMap((o) => (o.layers ? [o.layers.file] : [])))].map(async (file) => {
        try {
          layerData.set(file, await loadLayers(file));
        } catch (e) {
          msg(e.message);
        }
      }),
    );
    // Earlier benchmark projects retained the survey fingerprint and frame numbers.
    // Keep their solved cameras and manual labels when attaching newly available channels.
    const older = items.filter(
      (o) => o.reference?.videos && !items.some((v) => v.group === o.group && v.layers),
    );
    if (older.length) {
      try {
        const catalogue = (await (await fetch(new URL('set.json', import.meta.url))).json()).videos;
        for (const anchor of older) {
          const group = items.filter((o) => o.group === anchor.group && o.kind === 'observed' && o.support);
          let updated = false;
          for (const [clip, video] of Object.entries(catalogue)) {
            if (video.sha256 !== anchor.reference.videos[clip]?.sha256 || !anchor.preset?.includes(clip))
              continue;
            for (const file of video.layers || []) {
              const data = await loadLayers(file);
              const frame = group.find(
                (o) => o.sourceClip === clip && o.sourceTime === data.spec.source.time,
              );
              if (!frame) continue;
              frame.layers = await bindChannels(file, video.sha256);
              const actors = sampleGrid(data.actors.ids, data.actors, frame.w, frame.h);
              for (let i = 0; i < actors.length; i++) if (actors[i]) frame.valid[i] = 0;
              updated = true;
            }
          }
          if (updated) {
            const peers = [];
            for (const o of group) {
              o.checkAppearance = true;
              if (o.placed && o.enabled) addSurface(peers, o);
              dirtyItems.set(o.id, o);
            }
          }
        }
      } catch (e) {
        msg(e.message);
      }
    }
    select(items.find((o) => o.id === d.current) || items[0]);
    moment = d.moment;
    $('layerView').value = d.layerView || 'combined';
    if (d.inspection?.base && [d.inspection.yaw,d.inspection.pitch,d.inspection.zoom].every(Number.isFinite))
      ({ base, yaw, pitch, zoom } = d.inspection);
    $('photoPose').checked = !!d.photoPose;
    $('showActors').checked = !!d.showActors;
    refresh();
    if (dirtyItems.size) save();
  }
  let timer,
    revision = 0,
    replaceItems = false;
  const dirtyItems = new Map(),
    dirtySheets = new Map(),
    removed = new Set();
  function save(o) {
    if (o) {
      dirtyItems.set(o.id, o);
      lastGain = null;
      $('gain').textContent = '';
    }
    clearTimeout(timer);
    const version = ++revision;
    $('saved').textContent = 'Saving…';
    timer = setTimeout(() => {
      try {
        const tx = db.transaction(['project', 'items', 'sheets'], 'readwrite'),
          store = tx.objectStore('items');
        const pending = new Map(dirtyItems),
          deleted = [...removed],
          replace = replaceItems;
        const sheetStore = tx.objectStore('sheets');
        if (replace) {
          store.clear();
          sheetStore.clear();
        }
        for (const [key, layout] of dirtySheets) sheetStore.put(layout, key);

        for (const k of deleted) store.delete(k);
        for (const [k, v] of pending) if (items.includes(v)) store.put(itemRecord(v), k);
        tx.objectStore('project').put(record(false), 'current');
        tx.oncomplete = () => {
          if (version === revision) {
            dirtyItems.clear();
            dirtySheets.clear();
            removed.clear();
            replaceItems = false;
            $('saved').textContent = 'Saved locally';
          }
        };
        tx.onabort = () => {
          $('saved').textContent = 'Save failed · back up now';
        };
      } catch {
        $('saved').textContent = 'Local save unavailable · use backup';
      }
    }, 150);
  }
  function saveReplacement() {
    replaceItems = true;
    dirtyItems.clear();
    dirtySheets.clear();
    for (const s of sheets) dirtySheets.set(s.id, s);
    for (const o of items) dirtyItems.set(o.id, o);
    save();
  }
  function revealSelectedFrame() {
    $('rail').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  new ResizeObserver(revealSelectedFrame).observe($('rail'));
  $('rail').onkeydown = (event) => {
    if (busy && !activeBuild) return;
    const i = items.indexOf(cur);
    const targets = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: items.length - 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    select(items[clamp(targets[event.key], 0, items.length - 1)]);
    $('rail').querySelector('[aria-pressed=true]')?.focus();
    save();
  };
  function select(o) {
    pausePoses();
    moment = o?.performance || o?.id;
    if (o?.performance) $('showActors').checked = true;
    clearComparison();
    cur = o;
    $('feed').hidden = !!o || !(api.video?.readyState >= 2);
    if (!o && inspector.classList.contains('frame')) showTools(false);
    undo = [];
    tool = '';
    match = null;
    base = poseCopy(o?.pose || origin());
    yaw = pitch = zoom = 0;
    refresh();
    revealSelectedFrame();
  }
  function changed(o = cur) {
    if (o) rr.free(o);
    save(o);
    refresh();
  }
  function resize() {
    let box = $('well').getBoundingClientRect(),
      c = tool ? ed : gl,
      w = Math.min(box.width, (box.height * c.width) / c.height);
    c.style.width = w + 'px';
    c.style.height = (w * c.height) / c.width + 'px';
    if (comparison) {
      $('compareCanvas').style.width = c.style.width;
      $('compareCanvas').style.height = c.style.height;
    }
  }
  new ResizeObserver(resize).observe($('well'));
  function layerFrame(anchor, poseId) {
    if (
      !anchor ||
      anchor.waiting ||
      anchor.kind !== 'observed' ||
      ($('fused').checked && !$('single').checked)
    )
      return;
    const frame = poseId ? items.find((o) => o.id === poseId && o.group === anchor.group) : anchor;
    if (frame?.layers && (frame === anchor || frame.enabled) && layerData.has(frame.layers.file))
      return frame;
  }
  function meshesFor(frame) {
    if (!layerMeshes.has(frame)) {
      try {
        layerMeshes.set(frame, registerLayers(frame, layerData.get(frame.layers.file), frame.layers));
      } catch (e) {
        layerMeshes.set(frame, null);
        msg(e.message);
      }
    }
    return layerMeshes.get(frame);
  }
  $('layerView').onchange = () => {
    clearComparison();
    refresh();
    save();
  };
  for (const angle of [-6, -3, 0, 3, 6]) {
    const b = document.createElement('button');
    b.textContent = (angle > 0 ? '+' : '') + angle + '°';
    b.onclick = () => {
      const frame = layerFrame(cur, activePose());
      if (!frame) return;
      clearComparison();
      base = poseCopy(frame.pose);
      yaw = angle;
      pitch = zoom = 0;
      draw();
      save();
    };
    $('layerAngles').append(b);
  }
  function layerControls() {
    const frame = layerFrame(cur, activePose()),
      layers = frame && meshesFor(frame);
    $('layerPanel').hidden = !layers || !!tool || !$('feed').hidden;
    if ($('layerPanel').hidden) return;
    const controls = $('layerActors');
    if (controls.dataset.frame !== frame.id) {
      controls.replaceChildren();
      for (const actor of frame.layers.actors) {
        const label = document.createElement('label'),
          input = document.createElement('input');
        input.type = 'checkbox';
        input.value = actor.label;
        input.onchange = () => {
          if (!$('showActors').checked) {
            for (const a of frame.layers.actors) labels[a.label].on = false;
            $('showActors').checked = true;
            moment = frame.id;
          }
          labels[actor.label].on = input.checked;
          clearComparison();
          save();
          refresh();
        };
        label.append(input, ' ' + actor.name);
        controls.append(label);
      }
      controls.dataset.frame = frame.id;
    }
    for (const el of controls.querySelectorAll('input')) {
      el.checked = $('showActors').checked && labels[+el.value].on;
      el.disabled = $('layerView').value === 'predicted';
    }
    const { check, median, p90 } = layers.emptyFit;
    $('layerFit').textContent =
      `Empty depth fit · ${check.toLocaleString()} static check ${layers.emptyFit.reference} · median error ${(100 * median).toFixed(1)}% · 90th percentile ${(100 * p90).toFixed(1)}%`;
    $('layerFit').title =
      `${layers.emptyFit.convention} distance · inverse depth slope ${layers.emptyFit.a.toFixed(4)}, shift ${layers.emptyFit.b.toFixed(4)} · ${layers.emptyFit.fit.toLocaleString()} fit ${layers.emptyFit.reference}`;
  }
  function sources(p, anchor = cur, poseId = activePose()) {
    let list = items.filter(
      (o) =>
        (o === anchor ||
          (!$('single').checked && anchor?.placed && o.placed && o.enabled && anchor.group === o.group)) &&
        (!o.performance || o.performance === poseId || (o === anchor && $('single').checked)) &&
        ($('generated').checked || o.kind === 'observed' || o === anchor),
    );
    for (let o of items) if (o.g && !list.includes(o)) rr.free(o);
    // (a refined or generated view you selected is what you want to see: draw all of it, people included, not
    // only where the observed set is thin)
    return rankSources(list, p, $('prefer').checked || $('single').checked || (anchor && anchor.kind !== 'observed') ? anchor : null);
  }
  on('compareCoverage', () => {
    const a = need(),
      p = camera(),
      W = 480,
      H = Math.round(W / a.aspect),
      before = $('single').checked,
      generated = $('generated').checked;
    function coverage(single) {
      $('single').checked = single;
      draw(p, a, W, H, 6, null, false);
      const c = canvasImage(gl, W, H, true);
      return ctx(c).getImageData(0, 0, W, H).data;
    }
    try {
      if (a.kind !== 'observed') throw Error('Select an observed camera to compare coverage.');
      $('generated').checked = false;
      const one = coverage(true),
        all = coverage(false);
      let initial = 0,
        total = 0,
        filled = 0;
      for (let i = 3; i < one.length; i += 4) {
        if (one[i]) initial++;
        if (all[i]) total++;
        if (!one[i] && all[i]) filled++;
      }
      const n = W * H,
        percent = (x, d = n) => ((100 * x) / d).toFixed(1) + '%';
      $('gain').textContent =
        'Static coverage at this view · selected ' +
        percent(initial) +
        ' · accumulated ' +
        percent(total) +
        ' · ' +
        (initial === n ? 'no initial gaps' : percent(filled, n - initial) + ' of gaps filled') +
        '. Excludes performances and refinements. Coverage measures visibility, not accuracy.';
      lastGain = JSON.stringify([a.id, p]);
    } finally {
      $('single').checked = before;
      $('generated').checked = generated;
      draw();
    }
  });

  function reliability(anchor, contributors) {
    if (cloudFor(anchor) || !contributors.length || contributors.some((o) => o.preset !== 'A' || !o.support)) return;
    const reference = items.find((o) => o.group === anchor.group && o.reference)?.reference;
    const frames = new Set(contributors.map((o) => o.sourceFrame));
    if (reference?.cameras.some((c) => c.kind === 'train' && !frames.has(`${c.clip}/${c.frame}`))) return;
    return reference?.reliability;
  }
  let histogramTimer, lastGain;
  // ─── fused objects: the observed frames of a set gathered into one cloud per object (objects.js)
  let cloud = null, cloudSerial = 0;
  const colourCache = new WeakMap();
  function dropCloud() {
    if (cloud) rr.freeCloud(cloud);
    cloud = null;
  }
  function cloudFor(anchor) {
    if (!$('fused').checked || $('single').checked || !anchor?.group || !anchor.placed) return null;
    const views = items.filter((o) => o.group === anchor.group && o.placed && o.enabled && o.kind === 'observed');
    if (views.length < 2) return null;
    const key = views.map((o) => o.id).join();
    if (cloud?.group === anchor.group && cloud.key === key) return cloud;
    dropCloud();
    const colours = (o) => {
      if (!colourCache.has(o.im)) colourCache.set(o.im, rgb(o.im, o));
      return colourCache.get(o.im);
    };
    cloud = { ...structure(fuse(views, labels, colours), views, labels), group: anchor.group, key, id: ++cloudSerial };
    const objects = labels.filter((l, k) => l.object && cloud.count.get(k)).length;
    msg(`Fused ${views.length} frames: ${cloud.n.toLocaleString()} splats, ${objects} objects, ${cloud.planes.length} structural planes${cloud.synthetic ? ` (${cloud.synthetic.toLocaleString()} filled behind occluders, pink in Evidence)` : ''}.`);
    return cloud;
  }
  function draw(
    p = camera(),
    anchor = cur,
    w = 0,
    h = 0,
    mode = $('mode').selectedIndex === 5 ? 6 : $('mode').selectedIndex,
    poseId = activePose(),
    photo = $('photoPose').checked,
  ) {
    if (!anchor || anchor.waiting) return;
    if (!w && lastGain !== JSON.stringify([anchor.id, p])) $('gain').textContent = '';
    let W =
        w ||
        Math.min(
          1600,
          Math.round(1800 * anchor.aspect),
          Math.round($('well').clientWidth * (devicePixelRatio || 1)) || 900,
        ),
      H = h || Math.round(W / anchor.aspect);
    if (gl.width !== W || gl.height !== H) {
      gl.width = W;
      gl.height = H;
    }
    let pal = new Uint8Array(1024);
    labels.forEach((l, i) => pal.set([...palette(i), l.on ? 255 : 0], i * 4));
    const obs = sources(p, anchor, poseId),
      only = $('solo').checked ? selected() : -1;
    const frame = layerFrame(anchor, poseId),
      layers = frame && meshesFor(frame);
    const render = (channel) => {
      if (layers) {
        const visibility = pal.slice();
        if (!poseId) for (const actor of frame.layers.actors) visibility[4 * actor.label + 3] = 0;
        const peers = obs.filter(
          ([o]) => o !== frame && o.kind === 'observed' && o.placed && o.support && o.sourceClip === frame.sourceClip,
        );
        const view =
          !$('generated').checked && $('layerView').value === 'combined' ? 'observed' : $('layerView').value;
        const fills = obs.filter(([o]) => o.kind !== 'observed');
        return rr.drawLayers(layers, peers, p, channel, only, visibility, view, fills);
      }
      rr.draw(
        obs,
        p,
        channel,
        only,
        pal,
        moments(anchor).find((o) => o.id === poseId),
        photo,
        cloudFor(anchor),
      );
    };
    render(mode);
    if (!w) {
      clearTimeout(histogramTimer);
      histogramTimer = setTimeout(() => {
        if (!cur || tool || $('inspector').hidden || !$('displayOptions').open || host.style.display === 'none' || gl.width !== W || gl.height !== H) return;
        render(6);
        const cw = Math.min(320, W),
          ch = Math.max(1, Math.round((cw * H) / W)),
          c = canvasImage(gl, cw, ch, true),
          s = confidenceStats(ctx(c).getImageData(0, 0, cw, ch).data);
        [...$('confidenceBars').children].forEach(
          (bar, i) => (bar.style.height = (100 * s.bins[i]) / (s.covered || 1) + '%'),
        );
        $('confidenceText').textContent =
          `Coverage ${((100 * s.covered) / s.total).toFixed(1)}% · confidence bins (0–25–50–75–100%) ${s.bins.map((n) => Math.round((100 * n) / (s.covered || 1)) + '%').join(' / ')}`;
        const model = !layers && reliability(
          anchor,
          obs.map(([o]) => o),
        );
        if (model && !poseId)
          $('confidenceReadout').title =
            `${model.reference}, chance of ${model.event} for each bin: ${model.rates.map((r) => Math.round(100 * r) + '%').join(' / ')}`;
        else $('confidenceReadout').removeAttribute('title');
        render(mode);
      }, 180);
    }

    resize();
  }
  function options(k, pairs, def) {
    let el = $(k),
      old = el.value;
    el.replaceChildren(...pairs.map(([v, t]) => opt(v, t)));
    el.value = pairs.some(([v]) => String(v) === old) ? old : String(def ?? pairs[0]?.[0] ?? '');
  }
  function refresh() {
    syncMoment();
    $('confidenceReadout').hidden = !cur || !!tool;
    $('legacyHint').hidden = !(cur?.support && !cur.actorZ);
    const groupRef = items.find((o) => o.group === cur?.group && o.reference);
    $('goldbergCompare').hidden = !groupRef;
    if (groupRef)
      options(
        'targetFrame',
        groupRef.reference.cameras.map((c) => [c.clip + '/' + c.frame, `${c.clip} / ${c.frame} · ${c.kind}`]),
      );
    syncSourceControls();
    layerControls();
    $('rail').hidden = $('frameBar').hidden = !cur;
    const frameIndex = items.indexOf(cur);
    $('frameTitle').textContent = cur ? `Frame ${frameIndex + 1} of ${items.length} · ${cur.name}` : '';
    $('frameHeading').textContent = cur ? `${cur.name} · ${cur.kind}` : '';
    $('frameTools').disabled = busy;
    $('frameTools').title = busy ? 'Finish the build to edit frame maps' : 'Edit the selected frame';
    $('remove').disabled = busy && !activeBuild;
    $('remove').title = `Delete ${cur?.name || 'frame'}`;
    $('applyMaps').hidden = !refinementSource(cur);
    $('fit').hidden = !cur?.plateOf;
    $('revert').disabled = !cur?.unrefined && !cur?.prev;
    for (const group of root.querySelectorAll('[data-scene]')) group.hidden = !cur;
    show('gl', !!cur && !cur.waiting && !tool);
    show('sampledPhoto', !!cur?.waiting);
    if (cur?.waiting) $('sampledPhoto').src = cur.url;
    show('edit', !!tool);
    $('done').hidden = !tool;
    $('poseMask').hidden = !cur?.actorZ;
    const active = items.filter(
      (o) => o.group === cur?.group && o.placed && o.enabled && o.kind === 'observed',
    ).length;
    $('count').textContent =
      `${items.length} ${items.length === 1 ? 'image' : 'images'} · ${active} ${active === 1 ? 'source' : 'sources'} in this set`;
    options('layout', [
      ['one', 'Individual images'],
      ['grid', 'Split a sheet'],
      ...sheets.map((s, i) => [s.id, 'Return · ' + s.name]),
    ]);
    show('grid', $('layout').value === 'grid');
    options(
      'label',
      labels.flatMap((l, i) => (l.merged ? [] : [[i, (l.on ? '' : '○ ') + l.name]])),
      1,
    );
    $('visible').checked = labels[selected()]?.on ?? true;
    options(
      'ref',
      items.filter((o) => o !== cur).map((o) => [o.id, o.name]),
    );
    const rail = $('rail');
    // Keep the actual buttons across selection changes and progressive updates so keyboard focus survives.
    const buttons = new Map(Array.from(rail.children, (b) => [b.dataset.id, b]));
    items.forEach((o, i) => {
      let b = buttons.get(o.id);
      if (!b) {
        b = document.createElement('button');
        b.dataset.id = o.id;
        const im = new Image();
        im.alt = '';
        b.append(im, document.createElement('span'));
        b.onclick = () => {
          if (busy && !activeBuild) return;
          select(items.find((item) => item.id === b.dataset.id));
          save();
        };
      }
      buttons.delete(o.id);
      if (rail.children[i] !== b) rail.insertBefore(b, rail.children[i] || null);
      if (b.firstChild.getAttribute('src') !== o.url) b.firstChild.src = o.url;
      b.lastChild.textContent = o.name;
      b.dataset.state = o.waiting ? 'waiting' : o.placed ? 'placed' : 'separate';
      b.title = `${o.name} · ${o.waiting ? 'awaiting camera' : o.kind + (o.placed && o.enabled ? ' · in set' : ' · separate')}`;
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', String(o === cur));
      b.tabIndex = o === cur ? 0 : -1;
      b.classList.toggle('on', o === cur);
      b.disabled = busy && !activeBuild;
    });
    for (const b of buttons.values()) b.remove();
    $('name').value = cur?.name || '';
    $('enabled').checked = !!cur?.enabled;
    $('placed').checked = !!cur?.placed;
    $('fov').value = cur?.pose.f || 50;
    $('info').textContent = cur
      ? [
          cur.kind,
          cur.sourceOrigin,
          cur.depth,
          cur.parent
            ? 'from ' + (items.find((o) => o.id === cur.parent)?.name || cur.parent.slice(0, 8))
            : '',
          cur.sheet ? 'sheet ' + cur.sheet.slice(0, 8) : '',
          cur.placed ? 'placed' : 'separate view',
          cur.enabled ? '' : 'preview only · excluded from other views',
        ]
          .filter(Boolean)
          .join(' · ')
      : 'No image selected';
    $('alignment').textContent = cur?.alignment || '';
    $('pins').replaceChildren(
      ...pins.map((p, i) => {
        let b = document.createElement('button');
        b.textContent = i + 1 + ' ×';
        b.title = 'Remove view ' + (i + 1);
        b.onclick = () => {
          pins.splice(i, 1);
          save();
          refresh();
        };
        return b;
      }),
    );
    $('legend').textContent = cur?.waiting ? 'Source photograph · awaiting camera' : tool
      ? match
        ? matchHint()
        : 'Editing source mask · ' + tool + ' · ' + labels[selected()].name
      : $('mode').selectedIndex === 2
        ? layerFrame(cur,activePose())
          ? 'Blue · source photograph    Green · corroborated video    Amber · predicted café    Checks · unknown'
          : cloudFor(cur)
          ? 'Blue · observed surface    Pink · structural fill    Checks · unknown'
          : 'Blue · preferred source    Green · other source    Amber · generated or returned    Checks · unknown'
        : 'Drag to orbit · wheel or pinch to move closer';
    if (cur) {
      if (tool) editDraw();
      else draw();
    }
    resize();
  }
  async function create(im, name, extra = {}) {
    let scale = Math.min(1, 2048 / Math.max(im.width, im.height)),
      c = canvasImage(
        im,
        Math.max(2, Math.round(im.width * scale)),
        Math.max(2, Math.round(im.height * scale)),
      ),
      aspect = c.width / c.height,
      w = Math.max(8, Math.round(320 * Math.min(1, aspect))),
      h = Math.max(8, Math.round(320 * Math.min(1, 1 / aspect))),
      url = c.toDataURL('image/png'),
      first = !items.length;
    let o = {
      id: id(),
      name,
      url,
      im: await decode(url),
      w,
      h,
      aspect,
      z: new Float32Array(w * h).fill(2),
      m: new Uint8Array(w * h),
      autoLabels: new Uint8Array(w * h),
      pose: origin(),
      depth: 'flat',
      kind: $('kind').value,
      placed: first,
      enabled: first,
      ...extra,
    };
    items.push(o);
    select(o);
    save(o);
    return o;
  }
  function reviseSurface(o, change) {
    if (!o.support) {
      change();
      return;
    }
    const peers = () =>
      items.filter((v) => v !== o && v.group === o.group && v.support && v.enabled && v.placed);
    const before = o.placed && o.enabled ? peers() : [];
    withdrawSurface(before, o);
    change();
    const after = items.includes(o) && o.placed && o.enabled ? peers() : [];
    const affected = new Set([...before, ...after]);
    if (items.includes(o)) {
      addSurface(after, o);
      affected.add(o);
    }
    for (const v of affected) {
      rr.free(v);
      dirtyItems.set(v.id, v);
    }
  }
  function geometry(o, z, depth) {
    o.prev = { z: o.z, depth: o.depth };
    reviseSurface(o, () => {
      o.z = z;
      o.depth = depth;
    });
    changed(o);
  }
  async function estimate(o) {
    msg('Estimating depth locally · ' + o.name);
    let d = await api.depth(o.im);
    geometry(o, mapDepth(d.d, d.w, d.h, o.w, o.h), 'estimated');
  }
  async function read(file) {
    let u = URL.createObjectURL(file);
    try {
      return await decode(u);
    } finally {
      URL.revokeObjectURL(u);
    }
  }
  function validPose(p) {
    return (
      p &&
      p.R?.length === 3 &&
      p.R.every((r) => r.length === 3 && r.every(Number.isFinite)) &&
      p.t?.length === 3 &&
      p.t.every(Number.isFinite) &&
      p.s > 0 &&
      p.s < 1e5 &&
      p.f >= 12 &&
      p.f <= 120
    );
  }
  const samePose = (a, b) =>
    !!a && !!b && Math.abs(a.f - b.f) < 1e-3 && Math.abs(a.s - b.s) < 1e-3 && [0, 1, 2].every((r) => Math.abs(a.t[r] - b.t[r]) < 1e-3 && [0, 1, 2].every((c) => Math.abs(a.R[r][c] - b.R[r][c]) < 1e-3));
  // A refined sheet of an observed frame, at that frame's camera: its depth (fitted to the frame's), and its segment
  // outlines. People keep the identities the set gave them (Person 1, Person 2 …) but take the sheet's cut-outs;
  // static regions take the sheet's finer labels. Which pixels are performance and which are set follows the new
  // labels, and the set's surface votes are recomputed.
  const moving = (k) => movingClass((labels[k]?.name || '').split(' · ')[0].replace(/\s+\d+$/, ''));
  function mergeRefinement(o, z, m, valid, w, h) {
    const N = o.w * o.h,
      at = (i) => Math.min(h - 1, Math.floor(((Math.floor(i / o.w) + 0.5) * h) / o.h)) * w + Math.min(w - 1, Math.floor((((i % o.w) + 0.5) * w) / o.w));
    const ratios = [];
    for (let i = 0; i < N; i += 3) {
      const ref = o.photoZ?.[i] || (!o.valid || o.valid[i] ? o.z[i] : 0), v = z[at(i)];
      if (ref > 0 && v > 0 && valid[at(i)]) ratios.push(ref / v);
    }
    const gain = median(ratios) || 1;
    // (the old label each new region mostly covers)
    const votes = new Map();
    for (let i = 0; i < N; i++) {
      const j = at(i);
      if (!valid[j]) continue;
      const k = m[j], v = votes.get(k) || new Map();
      v.set(o.m[i], (v.get(o.m[i]) || 0) + 1);
      votes.set(k, v);
    }
    // (the largest new region over each old label keeps that label, so labels the other frames share stay shared;
    // the rest are objects the sheet separated, and keep their new labels)
    const map = new Map(), keeper = new Map();
    for (const [k, v] of votes) {
      const [old, n] = [...v.entries()].sort((a, b) => b[1] - a[1])[0];
      map.set(k, moving(old) ? old : k);
      if (!moving(old) && old && n > (keeper.get(old)?.[1] || 0)) keeper.set(old, [k, n]);
    }
    for (const [old, [k]] of keeper) map.set(k, old);
    o.unrefined = {
      z: o.z.slice(), m: o.m.slice(), autoLabels: o.autoLabels?.slice(), valid: o.valid?.slice(),
      actorZ: o.actorZ?.slice(), photoZ: o.photoZ?.slice(), depth: o.depth,
    };
    reviseSurface(o, () => {
      for (let i = 0; i < N; i++) {
        const j = at(i);
        if (!valid[j]) continue;
        const k = map.get(m[j]), d = gain * z[j], person = moving(k);
        o.m[i] = k;
        if (o.autoLabels) o.autoLabels[i] = person ? 2 : 0;
        if (o.actorZ) {
          if (o.photoZ) o.photoZ[i] = d;
          o.actorZ[i] = person ? d : 0;
          o.valid[i] = person ? 0 : 255;
          o.z[i] = o.valid[i] ? d : 1;
        } else {
          o.z[i] = d;
          if (o.valid) o.valid[i] = 255;
        }
      }
      o.depth = 'refined from sheet';
    });
    rr.free(o);
    save(o);
    select(o);
  }
  function refinementSource(o) {
    if (o?.kind !== 'refined' || !o.placed || !o.valid) return;
    const sheet = sheets.find((s) => s.id === o.sheet && s.project === project);
    return sheet && items.find((v) => v.id === sheet.anchor && v.kind === 'observed' && samePose(v.pose, o.pose) && samePose(v.pose, sheet.pose));
  }
  on('applyMaps', () => {
    const o = need(), source = refinementSource(o);
    if (!source || !confirm(`Apply depth and labels from ${o.name} to ${source.name}?`)) return;
    mergeRefinement(source, o.z, o.m, o.valid, o.w, o.h);
    msg(`Updated maps on ${source.name}. Undo geometry is available this session.`);
  });
  function chooseSheet(candidates) {
    const dialog = $('sheetPicker');
    $('sheetChoices').replaceChildren(...candidates.map((sheet) => {
      const b = document.createElement('button');
      if (sheet.thumb) { const im = new Image(); im.alt = ''; im.src = sheet.thumb; b.append(im); }
      b.append(sheet.name);
      b.onclick = () => dialog.close(sheet.id);
      return b;
    }));
    dialog.returnValue = '';
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(candidates.find((s) => s.id === dialog.returnValue)), { once: true });
      dialog.showModal();
    });
  }
  async function imports(files, returning = false) {
    if (!files.length) return;
    const reports = [];
    let autoSeg = $('autoSeg').checked,
      lastLayout = $('layout').value,
      errors = [],
      count = 0,
      auto = $('auto').checked;
    for (let file of files) {
      let embedded = await metadata(file),
        s = ['ds-sheet-1', 'ds-sheet-2'].includes(embedded?.format)
          ? embedded
          : sheets.find((x) => x.id === lastLayout),
        grid = lastLayout === 'grid',
        cols = s?.cols ?? (grid ? num('cols', 1, 12) : 1),
        rows = s?.rows ?? (grid ? num('rows', 1, 12) : 1),
        gap = grid && !s ? num('gap', 0, 5000) : 0,
        margin = grid && !s ? num('margin', 0, 5000) : 0,
        im = await read(file),
        w = (im.width - 2 * margin - gap * (cols - 1)) / cols,
        h = (im.height - 2 * margin - gap * (rows - 1)) / rows;
      if (!s && (returning || (lastLayout === 'one' && looksLikeSheet(im)))) {
        const candidates = sheets.filter((x) => x.format === 'ds-sheet-2' && Math.abs(im.width / im.height / (x.W / x.H) - 1) <= 0.015);
        if (candidates.length) {
          s = await matchSheet(im, candidates) || await chooseSheet(candidates);
          if (!s) { reports.push('Sheet import cancelled.'); continue; }
        } else if (returning) throw Error(sheets.length ? 'Keep the four tiles and their original framing.' : 'Export a sheet first.');
      }
      if (s?.format === 'ds-sheet-2') {
        if (
          !validPose(s.pose) ||
          !Array.isArray(s.labels) ||
          s.labels.length > 256 ||
          !Array.isArray(s.sources)
        )
          throw Error('Invalid sheet camera or labels');
        const aspect = im.width / im.height,
          w = Math.max(8, Math.round(320 * Math.min(1, aspect))),
          h = Math.max(8, Math.round(320 * Math.min(1, 1 / aspect))),
          same = s.project === project;
        const remap = (k, name) =>
          !k
            ? 0
            : same && s.labels[k] && labels[k]?.name === s.labels[k]?.name
              ? k
              : labelFor(s.labels[k]?.name || name || 'Part ' + k);
        // (the photograph it was exported from, when the sheet predates fingerprints and wasn't orbited)
        const anchor = items.find((x) => x.id === s.anchor),
          known = !s.thumb && anchor?.im && samePose(anchor.pose, s.pose) ? thumb(anchor.im) : undefined;
        let maps = await readChannels(im, s, w, h, remap, palette, { thumb: known });
        const fresh = !maps.sameView;
        if (fresh) maps = await readChannels(im, s, w, h, remap, palette, { free: true });
        const o = { w, h, pose: s.pose };
        let z = maps.z;
        if (maps.needsDepth.some(Boolean) && auto) {
          const raw = await api.depth(maps.photo),
            est = mapDepth(raw.d, raw.w, raw.h, w, h),
            ratios = [];
          for (let i = 0; i < z.length; i++)
            if (maps.valid[i] && !maps.needsDepth[i]) ratios.push(z[i] / est[i]);
          const gain = median(ratios) || 1;
          maps.needsDepth.forEach((need, i) => {
            if (need) z[i] = gain * est[i];
          });
        }
        if (!fresh && maps.normalEdits.some(Boolean)) {
          const integrated = refine(o, z, maps.m, maps.normals);
          maps.normalEdits.forEach((edit, i) => {
            if (edit) z[i] = integrated[i];
          });
        }
        if (!sheets.some((x) => x.id === s.id)) {
          sheets.push(s);
          dirtySheets.set(s.id, s);
        }
        const added = maps.newLabels.length ? `, ${maps.newLabels.length} new segment${maps.newLabels.length > 1 ? 's' : ''}` : '';
        if (fresh) {
          // (the image model moved the camera: a view of its own, unplaced, until it's aligned)
          const view = await create(maps.photo, file.name.replace(/\.\w+$/, '') + ' · new angle', {
            kind: 'refined',
            sourceFile: file.name,
            parent: s.anchor, parents: s.sources, sourceKeyframes: s.keyframes,
            sheet: s.id,
            pose: { ...origin(), f: s.pose.f },
            placed: false,
            enabled: false,
            z,
            w,
            h,
            m: maps.m,
            valid: maps.valid,
            depth: 'sheet depth · new angle',
          });
          // (then find where its camera stood, from details it shares with the view the sheet came from)
          const ref = anchor || items.find((x) => x.sheet === s.id && x !== view && !/new angle$/.test(x.depth || ''));
          let placed = null;
          if (ref)
            try {
              placed = await placeView(view, ref, msg);
            } catch (e) {
              reports.push(`New angle from ${file.name}${added}: opened as its own view. ${e.message}`);
            }
          if (placed) {
            reviseSurface(view, () => {
              view.group = ref.group;
              view.pose = placed.pose;
              view.placed = ref.placed;
              view.enabled = true;
            });
            view.alignment = `Placed automatically from ${placed.inliers} of ${placed.matched} shared details · typical error ${(100 * placed.error).toFixed(1)}% of distance`;
            save(view);
            // (show the scene it now fills, not the new angle on its own)
            select(ref);
            reports.push(`New angle from ${file.name}${added}: placed in the scene from ${placed.inliers} shared details. It fills in behind what the scene's own frames can see; select it in the strip to inspect it.`);
          } else if (!ref) reports.push(`New angle from ${file.name}${added}: opened as its own view. To merge it, use Align in advanced tools.`);
          count++;
          continue;
        }
        reports.push(`Refined ${anchor?.name || 'view'} from ${file.name}: ${maps.redrawn ? 'depth refitted' : 'edited depth kept'}${added}${maps.normalEdits.some(Boolean) ? ', normals applied' : ''}.`);
        await create(maps.photo, file.name, {
          kind: 'refined',
          sourceFile: file.name,
          parent: s.anchor,
          sourceLayers: s.observationLayers,
          parents: s.sources,
          sourceKeyframes: s.keyframes,
          // (tied to its moment only where that moment is here: otherwise it would never be drawn)
          performance: (same && s.performance && items.some((x) => x.id === s.performance) && s.performance) || null,
          sheet: s.id,
          group: s.group || undefined,
          pose: poseCopy(s.pose),
          placed: same,
          // (in the set: drawn behind the observed frames, it fills the gaps they leave; tied to its moment, if any)
          enabled: same,
          z,
          w,
          h,
          m: maps.m,
          valid: maps.valid,
          fillConfidence: maps.fillConfidence,
          depth: 'returned depth and normals',
        });
        count++;
        continue;
      }
      if (
        !Number.isInteger(cols) ||
        !Number.isInteger(rows) ||
        cols < 1 ||
        rows < 1 ||
        cols * rows > 144 ||
        w < 2 ||
        h < 2 ||
        (s &&
          (!Array.isArray(s.views) ||
            s.views.length > cols * rows ||
            s.views.some((v) => !validPose(v.pose))))
      )
        throw Error('Check sheet dimensions or camera metadata');
      if (s && Math.abs(w / h / (s.W / s.H) - 1) > 0.04)
        throw Error('Returned tiles have different proportions. Restore the original grid and framing.');
      let group = s?.id || id(),
        same = s?.project === project;
      for (let i = 0; i < (s ? s.views.length : cols * rows); i++) {
        let v = s?.views[i],
          k = Math.min(1, 2048 / Math.max(w, h)),
          c = $c(Math.round(w * k), Math.round(h * k));
        ctx(c).drawImage(
          im,
          margin + (i % cols) * (w + gap),
          margin + Math.floor(i / cols) * (h + gap),
          w,
          h,
          0,
          0,
          c.width,
          c.height,
        );
        let o = await create(c, file.name + (cols * rows > 1 ? ' · ' + (i + 1) : ''), {
          sheet: cols * rows > 1 || s ? group : null,
          tile: i,
          sourceFile: file.name,
          ...(v
            ? {
                pose: poseCopy(v.pose),
                parent: v.anchor,
                performance: v.performance || null,
                group: same ? items.find((x) => x.id === v.anchor)?.group : undefined,
                parents: v.sources,
                kind: embedded ? 'render' : 'refined',
                placed: !!same,
                enabled: false,
                alignment: same
                  ? 'Returned camera restored. Inspect and enable deliberately.'
                  : 'Foreign project. Align before enabling.',
              }
            : {}),
        });
        count++;
        if (v?.guide && /^data:image\/png;base64,/.test(v.guide)) {
          let g = rgb(await decode(v.guide), o, true),
            lookup = new Map(),
            unknown = 0;
          for (let j = 0; j < o.z.length; j++) {
            let k = 4 * j;
            if (!g[k + 3]) {
              unknown++;
              continue;
            }
            let q = g[k] * 256 + g[k + 1];
            o.z[j] = (2 * q) / (65534 - q || 1);
            let l = g[k + 2];
            if (!l) continue;
            if (!lookup.has(l))
              lookup.set(l, same && labels[l] ? l : labelFor(s.labels[l]?.name || 'Part ' + l));
            o.m[j] = lookup.get(l);
          }
          o.depth = 'inherited depth and labels';
          o.guideUnknown = unknown;
          if (unknown && !embedded && auto)
            try {
              let d = await api.depth(o.im),
                z = mapDepth(d.d, d.w, d.h, o.w, o.h),
                ratios = [];
              for (let j = 0; j < z.length; j++) if (g[4 * j + 3]) ratios.push(o.z[j] / z[j]);
              let scale = median(ratios) || 1;
              for (let j = 0; j < z.length; j++) if (!g[4 * j + 3]) o.z[j] = z[j] * scale;
              o.depth += ' + estimated gaps';
            } catch (e) {
              errors.push(e.message);
              auto = false;
            }
          changed(o);
        } else if (auto)
          try {
            await estimate(o);
          } catch (e) {
            errors.push(e.message);
            auto = false;
          }
        if (autoSeg && !v)
          try {
            await segment(o);
          } catch (e) {
            errors.push(e.message);
            autoSeg = false;
          }
      }
    }
    const done = reports.length >= count && reports.length ? reports.join(' ') : `${count} added.`;
    msg(errors.length ? `${done} Some maps unavailable. ${errors[0]}` : done);
  }
  async function openFiles(files) {
    if (!files.length) return;
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|avif|bmp|gif|tiff?)$/i.test(f.name));
    const videoFiles = files.filter((f) => !images.includes(f));
    if (videoFiles.length) {
      await api.openVideoFiles(videoFiles);
      msg('Opening video…');
    }
    if (images.length) await imports(images);
  }
  const pickFiles = () => run(async () => openFiles(await choose('image/*,video/*,.motion.json', true)));
  $('add').onclick = pickFiles;
  $('bringBack').onclick = () => run(async () => imports(await choose('image/*', true), true));
  $('openFiles').onclick = pickFiles;
  host.ondragover = (e) => e.preventDefault();
  host.ondrop = (e) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (files.length) run(() => openFiles(files));
  };
  $('layout').onchange = refresh;
  async function capture() {
    const a = await api.capture();
    if (!a) throw Error('Wait for the video to load');
    const o = await create(a.im, a.name, { source: a.source });
    if ($('auto').checked) await estimate(o);
    if ($('autoSeg').checked) await segment(o);
    msg('Frame added');
  }
  on('estimate', async () => {
    await estimate(need());
    msg('Depth ready');
  });
  async function imageAction(fn) {
    let o = need(),
      [f] = await choose();
    if (f) await fn(o, await read(f), f);
  }
  on('depth', () =>
    imageAction((o, im) => {
      let a = rgb(im, o);
      geometry(
        o,
        Float32Array.from(
          o.z,
          (_, i) => 6 / (1 + 5 * ($('invert').checked ? 1 - a[4 * i] / 255 : a[4 * i] / 255)),
        ),
        'imported depth',
      );
    }),
  );
  on('normal', () =>
    imageAction((o, im) => {
      o.normals = canvasImage(im, o.w, o.h).toDataURL();
      geometry(o, refine(o, o.z, o.m, rgb(im, o)), 'normal refined');
      msg('Refined slopes within continuous surfaces');
    }),
  );
  on('revert', () => {
    let o = need();
    if (o.unrefined) {
      const u = o.unrefined;
      delete o.unrefined;
      reviseSurface(o, () => {
        for (const key of ['z', 'm', 'autoLabels', 'valid', 'actorZ', 'photoZ']) if (u[key]) o[key] = u[key];
        o.depth = u.depth;
      });
      changed(o);
      msg('Refinement reverted.');
      return;
    }
    if (!o.prev) throw Error('No previous geometry in this session');
    geometry(o, o.prev.z, o.prev.depth);
  });
  function fit(o) {
    let a = items.find((x) => x.id === o.plateOf);
    if (!a) throw Error('Select a linked empty plate');
    if (a.depth === 'flat' || o.depth === 'flat') throw Error('Supply depth for both images, then refit');
    const foreground = a.m.map((k) =>
      k && (k === selected() || !labels[k]?.on || labels[k]?.name.toLowerCase() === 'person') ? 1 : 0,
    );
    let z = plateFit(a.z, o.z, rgb(a.im, a), rgb(o.im, a), foreground, a.w, a.h);
    o.pose = poseCopy(a.pose);
    o.placed = a.placed;
    o.enabled = true;
    geometry(o, z, 'fitted plate');
    select(a);
    msg('Plate fitted. Hide the foreground segment to inspect behind it.');
  }
  on('plate', () =>
    imageAction(async (a, im, f) => {
      if (Math.abs(im.width / im.height / a.aspect - 1) > 0.025)
        throw Error('Use an empty plate with the same framing');
      let o = await create(canvasImage(im, a.im.width, a.im.height), f.name, {
        kind: 'generated',
        plateOf: a.id,
        group: a.group,
        parent: a.id,
        pose: poseCopy(a.pose),
        placed: a.placed,
        enabled: false,
      });
      if ($('auto').checked) {
        await estimate(o);
        fit(o);
      } else msg('Add depth to the plate and choose Refit plate');
    }),
  );
  on('fit', () => fit(need()));
  function removeFrame() {
    let o = need();
    const index = items.indexOf(o);
    if (!confirm(`Delete ${o.name} and its queued views from this project?`)) return;
    if (activeBuild && o.group === activeBuild.group) activeBuild.excluded.add(o.sourceFrame);
    rr.free(o);
    removed.add(o.id);
    dirtyItems.delete(o.id);
    if (o.reference) {
      const heir = items.find((v) => v !== o && v.group === o.group && v.support);
      if (heir) {
        heir.reference = o.reference;
        dirtyItems.set(heir.id, heir);
      }
    }
    reviseSurface(o, () => {
      items = items.filter((x) => x !== o);
    });
    pins = pins.filter((v) => v.anchor !== o.id && v.performance !== o.id);
    for (const frame of items) if (frame.performance === o.id) {
      frame.performance = null;
      frame.enabled = false;
      dirtyItems.set(frame.id, frame);
    }
    select(items[Math.min(index, items.length - 1)]);
    save();
    msg(`Deleted ${o.name}.`);
  }
  $('remove').onclick = () => activeBuild ? removeFrame() : run(removeFrame);
  for (let k of ['enabled', 'placed', 'name', 'fov'])
    $(k).onchange = () => {
      if (!cur) return;
      if (k === 'name') {
        cur.name = $(k).value || cur.name;
      } else
        reviseSurface(cur, () => {
          if (k === 'fov') {
            cur.pose.f = num(k, 12, 120);
            base.f = cur.pose.f;
          } else cur[k] = $(k).checked;
        });
      save(cur);
      refresh();
    };
  for (let k of ['mode', 'label', 'solo', 'generated', 'single', 'prefer', 'fused']) $(k).onchange = refresh;
  $('visible').onchange = () => {
    labels[selected()].on = $('visible').checked;
    save();
    refresh();
  };
  function labelFor(name) {
    let i = labels.findIndex((l) => l.name.toLowerCase() === name.toLowerCase());
    if (i >= 0) return i;
    if (labels.length >= 256) throw Error('Maximum 256 labels');
    labels.push({ name, on: true });
    return labels.length - 1;
  }
  on('isolateMotion', () => {
    const o = need(),
      k = selected();
    if (!k || !o.actorZ) throw Error('Choose a named segment in a video set');
    const count = o.m.reduce((n, v, i) => n + (v === k && o.valid[i] ? 1 : 0), 0);
    if (!count) throw Error('No static pixels with this label in this frame');
    if (
      !confirm(
        'Move ' +
          count +
          ' pixels of ' +
          labels[k].name +
          ' out of this static observation? Save a project backup first if you want to reverse this.',
      )
    )
      return;
    reviseSurface(o, () => {
      for (let i = 0; i < o.m.length; i++)
        if (o.m[i] === k && o.valid[i]) {
          o.actorZ[i] = o.z[i];
          o.valid[i] = 0;
        }
    });
    moment = o.id;
    $('showActors').checked = true;
    changed(o);
    msg('Moved this frame’s labelled pixels and recomputed support.');
  });
  on('new', () => {
    let name = prompt('Shared segment name, e.g. Reg or counter')?.trim();
    if (name) {
      let i = labelFor(name);
      refresh();
      $('label').value = i;
      save();
    }
  });
  on('rename', () => {
    let l = labels[selected()],
      n = prompt('Rename across all views', l.name)?.trim();
    if (n) {
      l.name = n;
      save();
    }
  });
  function remember() {
    undo.push([cur.m.slice(), cur.autoLabels.slice()]);
    if (undo.length > 16) undo.shift();
  }
  on('undo', () => {
    if (undo.length) {
      [cur.m, cur.autoLabels] = undo.pop();
      changed();
    }
  });
  function matchHint() {
    return (
      'Point ' +
      (match.a.length + (match.side ? 0 : 1)) +
      ' of 3 · tap ' +
      (match.side ? 'the same detail in ' + match.bObj.name : 'a static detail in ' + cur.name)
    );
  }
  const editing = () => (match?.side ? match.bObj : cur);
  function editDraw() {
    let o = editing(),
      w = (ed.width = o.im.width),
      h = (ed.height = o.im.height),
      x = ctx(ed);
    x.drawImage(o.im, 0, 0);
    let c = $c(o.w, o.h),
      q = ctx(c),
      a = q.createImageData(o.w, o.h);
    o.m.forEach((v, i) => {
      if (v) a.data.set([...palette(v), 125], i * 4);
    });
    q.putImageData(a, 0, 0);
    x.imageSmoothingEnabled = false;
    x.drawImage(c, 0, 0, w, h);
    if (match) {
      x.lineWidth = w / 350;
      x.strokeStyle = '#ffbe67';
      for (let [u, v] of match.side ? match.b : match.a) {
        x.beginPath();
        x.arc(u * w, v * h, w / 70, 0, 7);
        x.stroke();
      }
    }
    resize();
  }
  for (let k of ['paint', 'erase', 'wand'])
    on(k, () => {
      need();
      match = null;
      tool = k;
      msg('Edit the source. Finish editing to see the set.');
    });
  on('done', () => {
    tool = '';
    match = null;
    msg('Viewing accumulated set');
  });
  function index(o, u, v) {
    return clamp(Math.floor(v * o.h), 0, o.h - 1) * o.w + clamp(Math.floor(u * o.w), 0, o.w - 1);
  }
  function at(o, [u, v]) {
    const i = index(o, u, v);
    if ($('whole').checked && o.valid && !o.valid[i])
      throw Error('Landmark is outside the static surface. Pick a visible background detail.');
    return local(o, u, v, o.z[i]);
  }
  // Transport all the cameras by the same similarity. Keep both original
  // projects inspectable and recompute votes only in the destination.
  function joinVideo(p, b) {
    const a = cur;
    if (!a.support || !a.group || a.group === b.group || !b.placed)
      throw Error('Select a video observation and a placed reference in a different set');
    const R = mm(p.R, tr(a.pose.R)),
      s = p.s / a.pose.s;
    const peers = items.filter((o) => o.group === b.group && o.support && o.enabled && o.placed);
    const incoming = items.filter(
      (o) =>
        o.group === a.group &&
        o.support &&
        o.enabled &&
        o.placed &&
        !items.some(
          (v) => v.group === b.group && (v.url === o.url || v.original === o.id || o.original === v.id),
        ),
    );
    if (!incoming.includes(a))
      throw Error('Enable the selected source and choose one not already present in the destination');
    let target;
    for (const o of incoming) {
      const pose = {
        ...o.pose,
        R: mm(R, o.pose.R),
        s: o.pose.s * s,
        t: add(p.t, mul(mv(R, sub(o.pose.t, a.pose.t)), s)),
      };
      const copy = {
        ...o,
        id: id(),
        original: o.original || o.id,
        parent: o.id,
        group: b.group,
        sequence: o.sequence || o.group,
        pose,
        name: o.name + ' · aligned',
        preset: null,
        reference: null,
        g: null,
        prev: null,
      };
      for (const key of ['m', 'autoLabels', 'z', 'valid', 'actorZ']) if (o[key]) copy[key] = o[key].slice();
      addSurface(peers, copy);
      items.push(copy);
      if (o === a) target = copy;
    }
    for (const o of peers) {
      rr.free(o);
      dirtyItems.set(o.id, o);
    }
    $('whole').checked = false;
    return target;
  }
  on('match', () => {
    need();
    if (!ref()) throw Error('Add a reference first');
    match = { a: [], b: [], side: false, bObj: ref() };
    tool = 'match';
    msg('Choose a wide triangle of details at different depths');
  });
  on('same', () => {
    let b = ref();
    if (!b) throw Error('Choose a reference');
    reviseSurface(cur, () => {
      cur.group = b.group;
      cur.pose = poseCopy(b.pose);
      cur.placed = b.placed;
      cur.enabled = true;
    });
    cur.alignment = 'Copied camera · depth scales may still differ';
    select(cur);
    save(cur);
  });
  let last = null;
  function stroke(e, start) {
    if (!tool || busy) return;
    let r = ed.getBoundingClientRect(),
      u = clamp((e.clientX - r.left) / r.width, 0, 1),
      v = clamp((e.clientY - r.top) / r.height, 0, 1);
    if (match) {
      if (!start) return;
      let b = match.bObj;
      (match.side ? match.b : match.a).push([u, v]);
      match.side = !match.side;
      if (match.b.length === 3) {
        try {
          let [p, err] = register(
            match.a.map((x) => at(cur, x)),
            match.b.map((x) => world(b.pose, at(b, x))),
            cur.pose.f,
          );
          if ($('whole').checked) cur = joinVideo(p, b);
          else
            reviseSurface(cur, () => {
              cur.group = b.group;
              cur.pose = p;
              cur.placed = b.placed;
              cur.enabled = true;
            });
          cur.alignment = 'Three-point RMS ' + err.toFixed(3) + ' relative units · inspect before trusting';
          msg(cur.alignment);
          select(cur);
          save(cur);
        } catch (e) {
          match = null;
          tool = '';
          fail(e);
        }
      }
      refresh();
      return;
    }
    let o = cur,
      i = index(o, u, v);
    if (start) remember();
    if (tool === 'wand') {
      if (start) grow(o, i, selected(), +$('tol').value / 100);
    } else {
      let x = i % o.w,
        y = Math.floor(i / o.w),
        R = +$('size').value,
        [a, b] = last || [x, y],
        n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b)));
      for (let k = 0; k <= n; k++) {
        let X = Math.round(a + ((x - a) * k) / n),
          Y = Math.round(b + ((y - b) * k) / n);
        for (let j = Math.max(0, Y - R); j <= Math.min(o.h - 1, Y + R); j++)
          for (let t = Math.max(0, X - R); t <= Math.min(o.w - 1, X + R); t++)
            if ((t - X) ** 2 + (j - Y) ** 2 <= R * R) {
              o.m[j * o.w + t] = tool === 'erase' ? 0 : selected();
              o.autoLabels[j * o.w + t] = 0;
            }
      }
      last = [x, y];
    }
    rr.free(o);
    editDraw();
    save(o);
  }
  ed.onpointerdown = (e) => {
    last = null;
    ed.setPointerCapture(e.pointerId);
    stroke(e, true);
  };
  ed.onpointermove = (e) => {
    if (ed.hasPointerCapture(e.pointerId) && e.buttons) stroke(e, false);
  };
  on('mask', () =>
    imageAction((o, im) => {
      let a = rgb(im, o);
      remember();
      o.m.forEach((_, i) => {
        if (a[4 * i] > 127 && a[4 * i + 3] > 127) {
          o.m[i] = selected();
          o.autoLabels[i] = 0;
        }
      });
      $('mode').selectedIndex = 1;
      changed();
    }),
  );
  on('saveMask', async () => {
    let o = need(),
      c = $c(o.w, o.h),
      x = ctx(c),
      a = x.createImageData(o.w, o.h);
    o.m.forEach((v, i) => a.data.set(v === selected() ? [255, 255, 255, 255] : [0, 0, 0, 255], i * 4));
    x.putImageData(a, 0, 0);
    saveFile(await png(canvasImage(c, o.im.width, o.im.height)), 'segment.png');
  });
  async function segment(o) {
    msg('Segmenting…');
    const { w, h, ids, names } = await api.segment(
      ctx(canvasImage(o.im, o.im.width, o.im.height)).getImageData(0, 0, o.im.width, o.im.height),
    );
    const mapping = new Map();
    remember();
    o.m.forEach((v, i) => {
      const k = ids[Math.floor((Math.floor(i / o.w) * h) / o.h) * w + Math.floor(((i % o.w) * w) / o.w)];
      if (v && o.autoLabels[i] !== 1) {
        // Legacy masks mixed manual and model labels. An explicit segmentation pass can reclaim matching predictions.
        if (o.autoLabels[i] === 2 && labels[v]?.name.toLowerCase() === names[k]?.toLowerCase())
          o.autoLabels[i] = 1;
        return;
      }
      if (!mapping.has(k)) mapping.set(k, labelFor(names[k]));
      o.m[i] = mapping.get(k);
      o.autoLabels[i] = 1;
    });
    $('mode').selectedIndex = 1;
    changed();
    msg('Scene classes added. Check outlines and separate individual people as needed.');
  }
  on('semantic', () => segment(need()));
  on('batch', async () => {
    let original = need();
    try {
      for (let o of items.filter((x) => !['render', 'refined'].includes(x.kind))) {
        select(o);
        await segment(o);
      }
    } finally {
      select(original);
    }
  });
  on('transfer', () => {
    let a = need(),
      b = ref();
    if (!b || !a.placed || !b.placed) throw Error('Place both views first');
    remember();
    let n = 0,
      k = 2 * Math.tan((b.pose.f * rad) / 2),
      R = tr(b.pose.R);
    a.m.forEach((v, i) => {
      if (v && a.autoLabels[i] !== 1) return;
      let p = world(a.pose, at(a, [((i % a.w) + 0.5) / a.w, (Math.floor(i / a.w) + 0.5) / a.h])),
        [x, y, z] = mul(mv(R, sub(p, b.pose.t)), 1 / b.pose.s),
        u = 0.5 + x / (z * k),
        t = 0.5 + (y * b.aspect) / (z * k);
      if (z <= 0 || u < 0 || u >= 1 || t < 0 || t >= 1) return;
      let j = index(b, u, t);
      if (b.m[j] && Math.abs(b.z[j] / z - 1) < 0.08) {
        a.m[i] = b.m[j];
        a.autoLabels[i] = b.autoLabels[j];
        n++;
      }
    });
    $('mode').selectedIndex = 1;
    changed();
    msg(n + ' matching pixels labelled. Check boundaries.');
  });
  let fingers = new Map();
  gl.onpointerdown = (e) => {
    gl.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  gl.onlostpointercapture = (e) => {
    fingers.delete(e.pointerId);
    if (!fingers.size && cur) save();
  };
  gl.onpointermove = (e) => {
    if (!cur || !fingers.has(e.pointerId)) return;
    clearComparison();
    let a = fingers.get(e.pointerId),
      b = [e.clientX, e.clientY],
      c = [...fingers.entries()].find(([k]) => k !== e.pointerId)?.[1];
    if (c) zoom = clamp(zoom + (len(sub(b, c)) - len(sub(a, c))) * 0.006, -4, 1.6);
    else {
      yaw = clamp(yaw + (b[0] - a[0]) * 0.13, -85, 85);
      pitch = clamp(pitch - (b[1] - a[1]) * 0.13, -65, 65);
    }
    fingers.set(e.pointerId, b);
    draw();
  };
  gl.onwheel = (e) => {
    e.preventDefault();
    clearComparison();
    zoom = clamp(zoom - e.deltaY * 0.002, -4, 1.6);
    draw();
    save();
  };
  on('home', () => select(need()));
  function pin(p) {
    need();
    pins.push({
      pose: poseCopy(p),
      anchor: cur.id,
      photoPose: $('photoPose').checked,
      performance: activePose(),
    });
    save();
  }
  on('pin', () => pin(camera()));
  on('sweep', () => {
    for (let k of [-1, -0.5, 0, 0.5, 1]) pin(orbit(camera(), k * num('arc', 1, 60), 0));
  });
  on('clear', () => {
    pins = [];
    save();
  });
  on('channels', async () => {
    const a = need(),
      p = poseCopy(camera()),
      W = +$('width').value,
      H = Math.round(W / a.aspect);
    if (W * H > 4e6) throw Error('Use a smaller tile width');
    try {
      const pack = channelSheet(
        W,
        H,
        (mode) => {
          draw(p, a, W, H, mode);
          return gl;
        },
        palette,
        p.f,
      );
      const layered = layerFrame(a,activePose());
      let contributors = sources(p, a).map(([o]) => o);
      if (layered) contributors = $('layerView').value==='predicted' ? [layered] :
        contributors.filter(o => o===layered || (o.kind==='observed' ? o.support && o.placed : $('layerView').value==='combined'));
      const keyframes = new Map();
      for (const o of contributors) {
        for (const key of o.sourceKeyframes || [
          {
            id: o.id,
            frame: o.sourceFrame,
            time: o.sourceTime,
            clip: o.sourceClip,
            origin: o.sourceOrigin || o.kind,
          },
        ])
          keyframes.set(key.id, key);
      }
      const s = {
        format: 'ds-sheet-2',
        id: id(),
        project,
        group: a.group,
        anchor: a.id,
        sources: contributors.map((o) => o.id),
        keyframes: [...keyframes.values()],
        ...(layered && { observationLayers: { ...layered.layers, parent:layered.id,
          view:$('layerView').value, visibleActors:layered.layers.actors.filter(a=>$('showActors').checked && labels[a.label].on).map(a=>a.value),
          channels:layerData.get(layered.layers.file).spec.channels } }),
        photoPose: $('photoPose').checked,
        performance: activePose(),
        confidenceCalibration: activePose() || layered ? null : reliability(a, contributors),
        pose: p,
        labels: labels.map((label, i) => ({ ...label, rgb: palette(i) })),
        W,
        H,
        cols: 2,
        rows: 2,
        name: `${sheets.length + 1} · ${a.name} · image / depth / normals / segments`,
        depthEncoding:
          'q=256*R+G in guide PNG. Camera z in set units = 2q/(65534-q). A=0 is unknown. B is the label ID.',
        depthTileEncoding: 'disparity, white near: intensity = round(255*(1/z-1/far)/(1/near-1/far)), [near, far] = depthTileRange',
        normalEncoding: 'camera normal RGB = round(127.5*(xyz+1)), axes right/up/toward viewer',
        confidenceEncoding: '8-bit support score in R; A=0 is missing',
        ...pack.maps,
        thumb: (() => { const c = $c(W, H); ctx(c).drawImage(pack.canvas, 0, 0, W, H, 0, 0, W, H); return thumbURL(c); })(),
      };
      const file = await tag(await png(pack.canvas), s);
      sheets.push(s);
      dirtySheets.set(s.id, s);
      save();
      saveFile(file, 'depth-set-' + s.id.slice(0, 8) + '.png');
      msg('Sheet saved. To fill the scene\'s gaps, export from an angle where they show and ask an image model to fill only the empty areas without moving the camera. Then press Bring back sheet.');
      syncSourceControls();
    } finally {
      draw();
    }
  });
  on('export', async () => {
    need();
    let views = pins.length
        ? pins
        : [{ pose: camera(), anchor: cur.id, photoPose: $('photoPose').checked, performance: activePose() }],
      cols = Math.min(views.length, num('outcols', 1, 12)),
      rows = Math.ceil(views.length / cols),
      W = +$('width').value,
      H = Math.round(W / items.find((o) => o.id === views[0].anchor).aspect);
    if (cols * W > 8192 || rows * H > 8192 || W * H * cols * rows > 16000000)
      throw Error('Use smaller tiles or fewer views (16 MP per sheet)');
    let sheet = $c(W * cols, H * rows),
      x = ctx(sheet),
      s = {
        format: 'ds-sheet-1',
        project,
        id: id(),
        name: sheets.length + 1 + ' · ' + cols + '×' + rows + ' · ' + $('mode').value,
        cols,
        rows,
        W,
        H,
        mode: $('mode').value,
        labels: structuredClone(labels),
        solo: $('solo').checked ? selected() : -1,
        views: [],
      };
    try {
      for (let [i, v] of views.entries()) {
        let a = items.find((o) => o.id === v.anchor);
        if (!a) throw Error('A queued source is missing');
        if (Math.abs(a.aspect / (W / H) - 1) > 0.015) throw Error('Use one aspect ratio per sheet');
        draw(v.pose, a, W, H, undefined, v.performance || null, !!v.photoPose);
        x.drawImage(gl, (i % cols) * W, Math.floor(i / cols) * H);
        let mw = Math.max(8, Math.round(320 * Math.min(1, a.aspect))),
          mh = Math.max(8, Math.round(320 * Math.min(1, 1 / a.aspect)));
        draw(v.pose, a, mw, mh, 5, v.performance || null, !!v.photoPose);
        let guide = canvasImage(gl, mw, mh, true).toDataURL();
        s.views.push({ ...v, guide, sources: sources(v.pose, a, v.performance || null).map(([o]) => o.id) });
      }
      let file = await tag(await png(sheet), s);
      sheets.push(s);
      dirtySheets.set(s.id, s);
      save();
      saveFile(file, 'depth-views-' + sheets.length + '-' + s.id.slice(0, 8) + '.png');
      msg('Sheet saved. Choose Return · ' + s.name + ' when importing an edited copy.');
    } finally {
      draw();
    }
  });
  on('backup', () =>
    saveFile(new Blob([JSON.stringify(record())], { type: 'application/json' }), 'depth-studio.json'),
  );
  on('restore', async () => {
    let [f] = await choose('.json,application/json');
    if (f && (!items.length || confirm('Replace this local project? Save a backup first if needed.'))) {
      await restore(JSON.parse(await f.text()));
      saveReplacement();
      msg('Project restored');
    }
  });
  on('reset', () => {
    if (confirm('Clear this browser project? Save a backup first if needed.')) {
      blank();
      saveReplacement();
      msg('New project');
    }
  });
  $('close').onclick = () => {
    showTools(false);
    host.style.display = 'none';
    clearComparison();
    releaseMovie(referenceMovie);
    referenceMovie = null;
    referenceURL = null;
    pausePoses();
    api.close();
  };
  const inspector = $('inspector');
  function showTools(open, frame = false) {
    const wasFrame = inspector.classList.contains('frame');
    inspector.hidden = !open;
    inspector.classList.toggle('frame', open && frame);
    inspector.setAttribute('aria-label', frame ? 'Selected frame tools' : 'Scene tools');
    $('tools').setAttribute('aria-expanded', String(open && !frame));
    $('frameTools').setAttribute('aria-expanded', String(open && frame));
    if (open) {
      const summaries = [...inspector.querySelectorAll('details > summary')].filter((el) => el.getClientRects().length);
      (summaries.find((el) => el.parentNode.open) || summaries[0])?.focus();
    } else $(wasFrame && cur ? 'frameTools' : 'tools').focus();
    if (cur) draw();
  }
  $('tools').onclick = () => showTools(inspector.hidden || inspector.classList.contains('frame'));
  $('frameTools').onclick = () => showTools(inspector.hidden || !inspector.classList.contains('frame'), true);
  {
    let on = false;
    try { on = localStorage.getItem('depthSplatsAdvanced') === '1'; } catch {}
    $('advanced').checked = on;
    inspector.classList.toggle('advanced', on);
    $('advanced').onchange = () => {
      inspector.classList.toggle('advanced', $('advanced').checked);
      try { localStorage.setItem('depthSplatsAdvanced', $('advanced').checked ? '1' : '0'); } catch {}
    };
  }
  host.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('sheetPicker').open && !inspector.hidden) showTools(false);
  });
  $('displayOptions').ontoggle = () => { if (cur && !inspector.hidden) draw(); };
  $('samplePhoto').src = new URL('goldberg-a.jpg', import.meta.url).href;
  function syncSourceControls() {
    const video = api.video, ready = video?.readyState >= 2;
    $('transport').hidden = !ready;
    $('blank').hidden = !!cur || ready;
    $('add').hidden = !cur && !ready;
    $('channels').hidden = !cur || cur.waiting || !!tool || !$('feed').hidden;
    $('bringBack').hidden = $('channels').hidden || !sheets.some((x) => x.format === 'ds-sheet-2');
    $('toggleFeed').hidden = !cur;
    $('toggleFeed').textContent = $('feed').hidden ? 'Show video' : 'Show scene';
    $('legend').hidden = !cur || !$('feed').hidden;
    $('seekSource').hidden = !Number.isFinite(video?.duration);
    $('seekSource').disabled = busy;
    $('playSource').hidden = busy || $('feed').hidden || !Number.isFinite(video?.duration);
    $('playSource').textContent = video?.paused ? 'Play' : 'Pause';
    $('still').disabled = busy;
    $('watch').hidden = busy;
  }
  let sampleSrc = '';
  function mountVideo() {
    const video = api.video, seek = $('seekSource'), feed = $('feed');
    if (!video) return;
    const openSample = async () => {
      msg('Opening Goldberg A…');
      await api.openSample();
      sampleSrc = video.src;
      syncTakes();
      if (!inspector.hidden) showTools(false);
      video.play().catch((e) => { if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') fail(e); });
    };
    on('sample', openSample);
    on('sampleSource', openSample);
    $('videoOptions').ontoggle = () => { if ($('videoOptions').open) api.loadSources(); };
    $('cameraIn').onclick = () => run(async () => { await api.camera(); showTools(false); });
    const syncTakes = () => {
      $('takes').replaceChildren(...Array.from(api.sources.options, (o) => o.cloneNode(true)));
      $('takes').value = api.sources.value;
      $('takes').disabled = !$('takes').querySelector('option[value]:not([value=""])');
    };
    new MutationObserver(syncTakes).observe(api.sources, { childList: true });
    syncTakes();
    $('takes').onchange = () => run(async () => {
      if (!$('takes').value) return;
      api.sources.value = $('takes').value;
      await api.choose(api.sources.value);
      showTools(false);
    });
    function paint() {
      if (feed.hidden || video.readyState < 2) return;
      if (feed.width !== video.videoWidth || feed.height !== video.videoHeight) {
        feed.width = video.videoWidth;
        feed.height = video.videoHeight;
      }
      feed.getContext('2d').drawImage(video, 0, 0);
    }
    function syncTime() {
      seek.max = Number.isFinite(video.duration) ? video.duration : 0;
      seek.value = video.currentTime || 0;
    }
    video.addEventListener('loadeddata', () => { feed.hidden = false; paint(); syncSourceControls(); msg(''); });
    video.addEventListener('emptied', () => { feed.hidden = true; syncSourceControls(); });
    video.addEventListener('error', () => { feed.hidden = true; syncSourceControls(); msg('This video could not be opened.'); });
    video.addEventListener('durationchange', () => { syncTime(); syncSourceControls(); });
    video.addEventListener('canplay', syncSourceControls);
    video.addEventListener('seeked', syncSourceControls);
    for (const event of ['play', 'pause']) video.addEventListener(event, syncSourceControls);
    for (const event of ['timeupdate', 'seeked']) video.addEventListener(event, () => { syncTime(); paint(); });
    video.addEventListener('play', function animate() {
      paint();
      if (!video.paused && !video.ended) requestAnimationFrame(animate);
    });
    seek.oninput = () => { feed.hidden = false; video.currentTime = +seek.value; syncSourceControls(); };
    $('playSource').onclick = () => { if (video.paused) video.play().catch(fail); else video.pause(); };
    $('toggleFeed').onclick = () => { feed.hidden = !feed.hidden; paint(); syncSourceControls(); layerControls(); };
    on('still', () => {
      if (Number.isFinite(video.duration)) video.pause();
      return capture();
    });
    on('watch', async () => {
      feed.hidden = false;
      paint();
      // Use the original sample video. The reference frame split is only used by the benchmark preset.
      if (sampleSrc && (video.currentSrc || video.src) === sampleSrc) return buildSet('', false, 'Goldberg A');
      try { await buildSet('', true); }
      catch (e) {
        if (cur || video.readyState < 2) throw e;
        await capture();
        msg('Kept one frame. ' + e.message);
      }
    });
    feed.hidden = video.readyState < 2;
    paint();
    syncTime();
  }
  mountVideo();
  async function buildSet(preset, follow = false, sourceName = '') {
    const scanFromPlayhead = follow && !preset && api.seekableFile?.();
    const startTime = scanFromPlayhead && !api.video.ended ? api.video.currentTime : 0;
    if (scanFromPlayhead) follow = false;
    const group = id(),
      cache = new WeakMap(),
      ids = new Map(),
      names = [],
      person = labelFor('Person'),
      objectCache = new Map();
    const bindings = new Map(),
      layerWarnings = new Set();
    const frameKey = (clip, time) => (preset ? `${clip}/${Math.round(time * 24)}` : time);
    const videos = preset
      ? (await (await fetch(new URL('set.json', import.meta.url))).json()).videos
      : { '': await api.sourceInfo?.() };
    for (const clip of preset || ['']) {
      const video = videos[clip];
      for (const file of video?.layers || []) {
        try {
          const binding = await bindChannels(file, video.sha256);
          bindings.set(frameKey(clip, binding.time), binding);
        } catch (e) {
          layerWarnings.add(e.message);
        }
      }
    }
    function prepareSeg(seg, key) {
      const binding = bindings.get(key);
      if (!binding) return seg;
      const mask = layerData.get(binding.file).actors;
      const actors = sampleGrid(mask.ids, mask, seg.w, seg.h);
      const personClass = Object.keys(seg.names).find((k) => seg.names[k]?.toLowerCase() === 'person');
      if (personClass === undefined) return seg;
      return { ...seg, ids: seg.ids.map((v, i) => (actors[i] ? Number(personClass) : v)) };
    }
    let current = [], published = false;
    const excluded = new Set(), candidates = new Map();
    const frameName = (key, time) => preset ? `Goldberg ${key}` : `${sourceName || 'Frame'} · ${time.toFixed(2)} s`;
    function sampled(frames) {
      const first = candidates.size === 0;
      for (const frame of frames) {
        if (candidates.has(frame.id) || excluded.has(frame.id)) continue;
        const frameId = id(), aspect = frame.im.width / frame.im.height;
        ids.set(frame.id, frameId);
        const width = Math.min(640, frame.im.width);
        const o = { id: frameId, sourceFrame: frame.id, group, waiting: true, kind: 'observed',
          name: frameName(frame.id, frame.t), aspect, pose: origin(),
          url: canvasImage(frame.im, width, Math.max(1, Math.round(width / aspect))).toDataURL('image/jpeg', 0.85) };
        candidates.set(frame.id, o);
        items.push(o);
      }
      if (first && candidates.size) select(candidates.values().next().value);
      else refresh();
    }
    function publish(views, final = false) {
      // Solving can still use a deleted camera. Only retained frames contribute to the scene's evidence.
      if (views.some((v) => excluded.has(v.sourceFrame))) {
        const retained = [];
        for (const v of views) {
          if (excluded.has(v.sourceFrame)) continue;
          if (v.support) addSurface(retained, { ...v });
          else retained.push(v);
        }
        views = retained;
      }
      let nextPerson = 0,
        previous = new Map();
      const done = [];
      const built = views.map((v) => {
        if (!ids.has(v.sourceFrame)) ids.set(v.sourceFrame, id());
        const m = labelObjects(v, done, { classNames: v.classNames, objectClasses: v.objectClasses, labels, labelFor, cache: objectCache, key: v.sourceFrame + ':' });
        const { classes, classNames, objectClasses, ...o } = v;
        if (!cache.has(v.im)) cache.set(v.im, v.im.toDataURL('image/png'));
        const item = {
          ...o,
          id: ids.get(v.sourceFrame),
          group,
          preset,
          name: frameName(v.sourceFrame, v.sourceTime),
          sourceClip: v.sourceClip || sourceName || undefined,
          url: cache.get(v.im),
          m,
          autoLabels: new Uint8Array(m.length).fill(1),
          enabled: true,
          placed: true,
          depth: (v.fixed ? 'fixed camera · ' : 'landmark-calibrated · ') + v.depthSource,
          sourceOrigin: preset ? 'generated survey' : 'video',
        };
        associatePeople(item, previous.get(v.sourceClip), person, () => {
          const i = nextPerson++;
          if (names[i]) return names[i];
          if (labels.length >= 250) return person;
          let n = 1;
          while (labels.some((l) => l.name === 'Person ' + n)) n++;
          return (names[i] = labelFor('Person ' + n));
        });
        const binding = bindings.get(v.sourceFrame);
        if (binding) {
          item.layers = binding;
          const mask = layerData.get(binding.file).actors,
            ids = sampleGrid(mask.ids, mask, v.w, v.h);
          const named = new Map(binding.actors.map((a) => [a.value, a.label]));
          for (let i = 0; i < m.length; i++) if (named.has(ids[i])) m[i] = named.get(ids[i]);
          item.personIds = [...new Set([...item.personIds, ...named.values()])];
        }
        for (const k of item.personIds) {
          const pos = names.indexOf(k);
          if (pos >= 0) nextPerson = Math.max(nextPerson, pos + 1);
        }
        for (let i = 0; i < m.length; i++) if (item.personIds.includes(m[i])) item.autoLabels[i] = 2;
        previous.set(v.sourceClip, [...(previous.get(v.sourceClip) || []), item]);
        done.push(item);
        return item;
      });
      const merges = mergeObjects(built.filter((o) => o.placed), labels);
      for (const [k, l] of objectCache) if (merges.has(l)) objectCache.set(k, merges.get(l));
      const keep = new Set(built.map((o) => o.id));
      for (const o of current) {
        rr.free(o);
        dirtyItems.delete(o.id);
        if (!keep.has(o.id)) removed.add(o.id);
      }
      items = items.filter((o) => o.group !== group);
      const solved = new Map(built.map((o) => [o.sourceFrame, o]));
      const listed = final || !candidates.size ? built : [...candidates.values()]
        .filter((o) => !excluded.has(o.sourceFrame)).map((o) => solved.get(o.sourceFrame) || o);
      items.push(...listed);
      current = built;
      for (const o of built) dirtyItems.set(o.id, o);
      if (listed.length && cur?.group === group) {
        cur = listed.find((o) => o.id === cur.id) || listed[0];
        base = poseCopy(cur.pose);
        refresh();
      } else if (!listed.length && cur?.group === group) {
        select(items.at(-1));
      } else if (built.length && (!cur || !published)) {
        select(built[0]);
      } else {
        refresh();
      }
      published = true;
      save();
      return built;
    }
    activeBuild = { group, excluded };
    inspector.inert = false;
    for (const node of inspector.children) node.inert = node !== $('performance');
    msg(follow ? 'Sampling playback. Waiting for enough parallax…' : 'Preparing video…');
    finish = false;
    $('finishLive').disabled = false;
    $('finishLive').hidden = !follow;
    $('previewLive').hidden = !follow;
    $('showActors').checked = true;
    let result;
    try {
      result = await api.build(preset, msg, {
        fixed: !preset && $('fixed').checked,
        requiredTimes:[...bindings.values()].map(b=>b.time),
        layerKeys:[...bindings.keys()],
        prepareSeg,
        follow,
        startTime,
        preview: $('previewLive'),
        sampled,
        stopped: () => finish,
        progress: async (views) => {
          if (!cur?.waiting && cur?.group === group && !views.some((v) => v.sourceFrame === cur.sourceFrame)) return false;
          publish(views);
          $('finishLive').hidden = false;
          await new Promise((r) => setTimeout(r, 30));
        },
      });
    } catch (error) {
      items = items.filter((o) => !o.waiting);
      if (cur?.waiting) select(current.find((o) => items.includes(o)) || items.at(-1));
      save();
      throw error;
    } finally {
      activeBuild = null;
      $('finishLive').hidden = true;
      $('previewLive').hidden = true;
    }
    const built = publish(result.views, true);
    if (preset && built.length) {
      const cameras = result.manifest.sets[preset].cameras,
        train = result.poses.map((p) => p && cameras.find((c) => `${c.clip}/${c.frame}` === p.id));
      if (train.filter(Boolean).length >= 3) {
        const { alignment } = trajectory(result.poses, train);
        built[0].reference = {
          alignment,
          size: result.size,
          cameras: cameras.map(({ clip, frame, kind, R, t, f }) => ({ clip, frame, kind, R, t, f })),
          videos: result.manifest.videos,
          reliability: result.reliability,
        };
      }
    }
    built.forEach((o) => dirtyItems.set(o.id, o));
    refresh();
    save();
    msg(
      `${built.length} surfaces · ${result.poses.filter(Boolean).length} placed / ${result.frames} sampled frames · ${built.filter((o) => o.depthSource === 'Bake').length} baked maps reused. ${bindings.size && !built.some(o=>o.layers) ? 'The layered source camera was not registered.' : ''} ${[result.warning,...layerWarnings].filter(Boolean).join(' ')}`,
    );
  }
  on('buildSet', () => buildSet($('preset').value));
  function clearComparison() {
    comparisonVersion++;
    comparison = null;
    $('compareCanvas').hidden = true;
    $('comparison').textContent = '';
    $('wipeControl').hidden = true;
  }
  function paintComparison() {
    if (!comparison) return;
    const overlay = $('compareCanvas'),
      mode = $('compareMode').value;
    overlay.width = gl.width;
    overlay.height = gl.height;
    overlay.style.width = gl.style.width;
    overlay.style.height = gl.style.height;
    overlay.hidden = mode === 'fused';
    $('wipeControl').hidden = mode !== 'wipe';
    if (overlay.hidden) return;
    const g = ctx(overlay),
      W = overlay.width,
      H = overlay.height;
    g.drawImage(comparison, 0, 0, W, H);
    if (mode === 'wipe') {
      g.clearRect(0, 0, (W * +$('wipePosition').value) / 100, H);
      return;
    }
    if (mode === 'error') {
      const target = g.getImageData(0, 0, W, H),
        src = rgb(gl, { w: W, h: H }, true),
        a = target.data;
      let sum = 0,
        n = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (!src[i + 3]) {
          a[i + 3] = 0;
          continue;
        }
        const e = Math.abs(
          0.299 * (a[i] - src[i]) + 0.587 * (a[i + 1] - src[i + 1]) + 0.114 * (a[i + 2] - src[i + 2]),
        );
        sum += e;
        n++;
        a[i] = a[i + 1] = a[i + 2] = Math.min(255, 4 * e);
      }
      g.putImageData(target, 0, 0);
      $('comparison').textContent =
        `Covered pixels · mean |ΔY| ${(sum / (n || 1)).toFixed(1)} / 255 · error shown at 4×`;
    }
  }
  async function inspectReference() {
    pausePoses();
    $('showActors').checked = false;
    const ref = items.find((o) => o.group === cur?.group && o.reference)?.reference,
      target = ref?.cameras.find((c) => c.clip + '/' + c.frame === $('targetFrame').value);
    if (!target) return;
    clearComparison();
    const version = comparisonVersion,
      url = ref.videos[target.clip].url;
    if (url !== referenceURL) {
      releaseMovie(referenceMovie);
      referenceMovie = await openMovie(url);
      referenceURL = url;
    }
    await seekVideo(referenceMovie, (target.frame + 0.5) / 24);
    if (comparisonVersion !== version) return;
    base = referenceCamera(target, ref.alignment, ref.size, referenceMovie.videoWidth);
    yaw = pitch = zoom = 0;
    tool = '';
    $('mode').selectedIndex = 0;
    comparison = canvasImage(referenceMovie, referenceMovie.videoWidth, referenceMovie.videoHeight);
    draw();
    paintComparison();
  }
  on('targetGo', inspectReference);
  $('compareMode').onchange = () => run(inspectReference);
  $('targetFrame').onchange = () => run(inspectReference);
  $('wipePosition').oninput = paintComparison;

  async function enter(next) {
    refresh();
    if (next.stage === 'set' && !next.preset && !next.follow) {
      showTools(true);
      $('videoOptions').open = true;
    }
    if (next.follow) {
      await run(() => buildSet('', true));
      return;
    }
    if (next.preset) {
      $('preset').value = next.preset;
      const existing = items.find((o) => o.preset === next.preset && o.reference && o.actorZ);
      if (existing) {
        if (cur?.group !== existing.group) select(existing);
      }
      else await run(() => buildSet(next.preset));
      if (cur?.preset === next.preset && next.requestedFrame !== null && next.requestedFrame !== undefined) {
        const key = [...$('targetFrame').options].find((o) => o.value.endsWith('/' + next.requestedFrame));
        if (key) {
          $('targetFrame').value = key.value;
          if (['target', 'wipe', 'error', 'fused'].includes(next.requestedView))
            $('compareMode').value = next.requestedView;
          await run(inspectReference);
        }
      }
    }
  }
  reopen = async (next) => {
    host.style.display = '';
    await enter(next);
  };
  try {
    db = await storage();
    let d = await new Promise((res, rej) => {
      const tx = db.transaction(['project', 'items', 'sheets']);
      let q = tx.objectStore('project').get('current');
      const read = (store, key) =>
        new Promise((ok, fail) => {
          const r = tx.objectStore(store).get(key);
          r.onsuccess = () => ok(r.result);
          r.onerror = () => fail(r.error);
        });
      q.onsuccess = () => {
        const meta = q.result;
        if (!meta) return res(null);
        Promise.all([
          Promise.all(meta.ids.map((id) => read('items', id))),
          Promise.all((meta.sheetIds || []).map((id) => read('sheets', id))),
        ]).then(([items, sheets]) => res({ ...meta, items, sheets }), rej);
      };
      q.onerror = () => rej(q.error);
    });
    if (d) await restore(d);
    $('saved').textContent = cur ? 'Saved locally' : '';
  } catch (e) {
    fail(e);
    $('saved').textContent = 'Use project backup';
  }
  host.inert = false;
  await enter(api);
}
