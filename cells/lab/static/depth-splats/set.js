// Depth Splats · Set mode. A persistent set built offline from many frames (devtools/depth-splats), shown in the
// solved cameras. Independent of Live and Bake: its own canvas, data and controls.
//
// Three clocks: camera time (where the camera is on the solved path), performance time (which frame of the take is
// shown as the target), and an inspection camera (orbit and dolly about a point ahead of the path camera).
// Views: fused (the set; unknown stays empty), target (the frame itself), error (|ΔY| of fused against target),
// wipe (fused left of the pointer, target right).

const $ = (id, root) => root.querySelector('#' + id);
const CSS = `
.set-root{position:fixed;inset:0;z-index:50;background:var(--set-bg,#111);color:#eee;font:13px/1.35 system-ui,sans-serif;display:flex;flex-direction:column}
.set-root canvas{flex:1;min-height:0;width:100%;touch-action:none;display:block;cursor:grab}
.set-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;background:#1b1b1b;border-top:1px solid #333}
.set-bar button{background:#2a2a2a;color:#eee;border:1px solid #444;border-radius:6px;padding:5px 9px;font:inherit;cursor:pointer}
.set-bar button[aria-pressed=true]{background:#e8e2d0;color:#111;border-color:#e8e2d0}
.set-bar label{display:flex;align-items:center;gap:6px;flex:1 1 220px;min-width:180px}
.set-bar input[type=range]{flex:1}
.set-seg{display:inline-flex;gap:2px}
.set-read{padding:6px 12px;background:#161616;color:#bbb;font-size:12px;min-height:1.4em}
.set-read b{color:#eee;font-weight:600}
.set-top{position:absolute;top:10px;right:12px;display:flex;gap:6px}
.set-top button,.set-top a{background:rgba(20,20,20,.8);color:#eee;border:1px solid #444;border-radius:6px;padding:5px 9px;font:inherit;text-decoration:none;cursor:pointer}
.set-tag{position:absolute;top:10px;left:12px;background:rgba(20,20,20,.8);padding:4px 8px;border-radius:6px;font-size:12px;color:#ccc}
@media (max-width:600px){.set-bar label{flex-basis:100%}}
`;

// ---------- small maths
const mat4 = () => new Float32Array(16);
function mul(a, b) { const o = mat4(); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function fromRt(R, t) { // OpenCV world→camera to a GL view matrix (flip y, z), column-major
  const m = mat4();
  for (let r = 0; r < 3; r++) { const s = r === 0 ? 1 : -1; for (let c = 0; c < 3; c++) m[c * 4 + r] = s * R[r * 3 + c]; m[12 + r] = s * t[r]; }
  m[15] = 1; return m;
}
function trans(x, y, z) { const m = mat4(); m[0] = m[5] = m[10] = m[15] = 1; m[12] = x; m[13] = y; m[14] = z; return m; }
function rotX(a) { const m = trans(0, 0, 0), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; }
function rotY(a) { const m = trans(0, 0, 0), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; }
function persp(vfov, asp, n, f) { const t = 1 / Math.tan(vfov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); }
function quat(R) { // row-major 3×3 → [x,y,z,w]
  const [a, b, c, d, e, f, g, h, i] = R, tr = a + e + i; let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
  else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
  else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
  else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; }
  return q;
}
function slerp(p, q, u) {
  let d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]; if (d < 0) { q = q.map(x => -x); d = -d; }
  if (d > 0.9995) { const r = p.map((x, k) => x + u * (q[k] - x)); const n = Math.hypot(...r); return r.map(x => x / n); }
  const th = Math.acos(d), s = Math.sin(th), A = Math.sin((1 - u) * th) / s, B = Math.sin(u * th) / s;
  return p.map((x, k) => A * x + B * q[k]);
}
function rotOf([x, y, z, w]) { return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; }
function centre(R, t) { return [0, 1, 2].map(c => -(R[c] * t[0] + R[3 + c] * t[1] + R[6 + c] * t[2])); }

// ---------- GL
function sh(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; }
function program(gl, vs, fs) { const p = gl.createProgram(); gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); return p; }

const VS = `#version 300 es
in vec2 aCorner; in vec4 aPos; in vec4 aAttr;   // pos.xyz, radius · lum, support, frame, contradicted ? view+1 : 0
uniform mat4 uView, uProj; uniform float uFrame, uNear, uBand, uProv, uScale;
out vec2 vC; out float vL; out float vProv;
void main(){
  vec4 v = uView * vec4(aPos.xyz, 1.0);
  float r = aPos.w * uScale;
  v.xy += aCorner * r;                 // disc facing the camera
  gl_Position = uProj * v;
  // prefer observations near the camera's own time: push the others back by up to uBand of their depth, so they
  // mostly show only where nothing nearer in time was seen (the offline renderer does this exactly)
  float dt = min(abs(aAttr.z - uFrame) / 48.0, 1.0);
  float zb = v.z * (1.0 + uBand * dt);
  float A = uProj[2][2], B = uProj[3][2];
  gl_Position.z = (A * zb + B) / (-zb) * gl_Position.w;
  if (aAttr.w > 0.5 && abs(aAttr.w - 1.0 - uNear) > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // contradicted: own view only
  vC = aCorner; vL = aAttr.x; vProv = (aAttr.y < 0.5 ? 1.0 : 0.0) * uProv;
}`;
const FS = `#version 300 es
precision highp float; in vec2 vC; in float vL; in float vProv; out vec4 o;
void main(){ if (dot(vC, vC) > 1.0) discard; vec3 c = vec3(vL); c = mix(c, vec3(1.0, 0.55, 0.15) * (0.4 + 0.6 * vL), vProv * 0.6); o = vec4(c, 1.0); }`;
const QV = `#version 300 es
in vec2 aQ; out vec2 vUV; void main(){ vUV = aQ * 0.5 + 0.5; gl_Position = vec4(aQ, 0.0, 1.0); }`;
const QF = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uSet, uTgt; uniform int uMode; uniform float uWipe, uHasTgt; uniform vec2 uPx; out vec4 o;
vec3 inferno(float x){ x = clamp(x, 0.0, 1.0); return vec3(clamp(1.6*x, 0.0, 1.0), clamp(2.0*x-0.6, 0.0, 1.0)*0.9, clamp(0.6-abs(x-0.35)*2.0, 0.0, 1.0) + max(0.0, x-0.85)*3.0); }
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  vec4 s = texture(uSet, vUV); vec3 t = texture(uTgt, vec2(vUV.x, 1.0 - vUV.y)).rgb;
  vec2 g = floor(vUV * uPx / 8.0); vec3 hole = vec3(mod(g.x + g.y, 2.0) < 1.0 ? 0.13 : 0.18);
  vec3 f = s.a > 0.5 ? s.rgb : hole;
  vec3 c = f;
  if (uMode == 1) c = uHasTgt > 0.5 ? t : hole;
  else if (uMode == 2) c = (s.a > 0.5 && uHasTgt > 0.5) ? inferno(abs(lum(s.rgb) - lum(t)) * 4.0) : hole * 0.8;
  else if (uMode == 3) { c = vUV.x < uWipe ? f : (uHasTgt > 0.5 ? t : hole); if (abs(vUV.x - uWipe) < 1.5 / uPx.x) c = vec3(1.0, 0.8, 0.2); }
  o = vec4(c, 1.0);
}`;

export async function openSet(base, opts = {}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const root = document.createElement('div'); root.className = 'set-root';
  root.innerHTML = `
    <canvas id="c"></canvas>
    <div class="set-tag" id="tag">loading set…</div>
    <div class="set-top"><a id="report" target="_blank" rel="noopener">Report</a><button id="close">Close</button></div>
    <div class="set-read" id="read"></div>
    <div class="set-bar">
      <span class="set-seg" id="sets"></span>
      <span class="set-seg" id="paths"></span>
      <span class="set-seg" id="views"></span>
      <button id="prov" aria-pressed="false" title="Tint surfels no other frame confirms">One-view</button>
      <button id="lock" aria-pressed="true" title="Performance time follows camera time">Lock clocks</button>
      <button id="home">Path camera</button>
      <label>Camera <input id="ct" type="range" min="0" max="240" step="0.25" value="94"><span id="ctv"></span></label>
      <label>Performance <input id="pt" type="range" min="0" max="240" step="1" value="94"><span id="ptv"></span></label>
    </div>`;
  document.body.append(root);
  const cv = $('c', root), gl = cv.getContext('webgl2', { antialias: false });
  if (!gl) { $('tag', root).textContent = 'WebGL2 is needed for the set.'; return; }
  $('report', root).href = base + 'set.md';
  const man = await (await fetch(base + 'set.json')).json();

  const S = { set: opts.set && man.sets[opts.set] ? opts.set : 'A', path: 'A', view: opts.view || 'fused', camF: +(opts.frame ?? 94), perfF: +(opts.frame ?? 94),
    lock: true, prov: false, scale: +(opts.scale || 0.9), yaw: 0, pitch: 0, dolly: 0, wipe: 0.5, dirty: true };
  const loaded = {};   // set → {buf, n, cams}

  // geometry
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const P = program(gl, VS, FS), Q = program(gl, QV, QF);
  const U = n => gl.getUniformLocation(P, n), UQ = n => gl.getUniformLocation(Q, n);
  let fbo, ftex, frb, fw = 0, fh = 0, tgtTex = gl.createTexture(), hasTgt = 0, tgtName = '';
  for (const t of [tgtTex]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }

  async function loadSet(name) {
    if (loaded[name]) return loaded[name];
    const s = man.sets[name], lo = s.bounds[0], hi = s.bounds[1];
    const n = s.chunks.reduce((a, c) => a + c.count, 0);
    const pos = new Float32Array(n * 4), attr = new Float32Array(n * 4);
    let k = 0;
    const L = { n: 0, vao: gl.createVertexArray(), pb: gl.createBuffer(), ab: gl.createBuffer() };
    loaded[name] = L;
    for (const c of s.chunks) {
      const dv = new DataView(await (await fetch(base + c.file)).arrayBuffer());
      for (let i = 0; i < c.count; i++, k++) {
        const o = i * 12;
        for (let a = 0; a < 3; a++) pos[k * 4 + a] = lo[a] + (dv.getInt16(o + a * 2, true) + 32768) / 65535 * (hi[a] - lo[a]);
        pos[k * 4 + 3] = Math.pow(2, dv.getUint8(o + 7) / 16 - 12);
        const sb = dv.getUint8(o + 8); attr[k * 4] = dv.getUint8(o + 6) / 255; attr[k * 4 + 1] = sb & 127; attr[k * 4 + 2] = dv.getUint16(o + 10, true); attr[k * 4 + 3] = sb >> 7 ? dv.getUint8(o + 9) + 1 : 0;
      }
      L.n = k; upload(L, pos, attr, k); S.dirty = true;
      $('tag', root).textContent = `${s.label} · ${k.toLocaleString()} / ${n.toLocaleString()} surfels`;
    }
    return L;
  }
  function upload(L, pos, attr, k) {
    gl.bindVertexArray(L.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, L.pb); gl.bufferData(gl.ARRAY_BUFFER, pos.subarray(0, k * 4), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, L.ab); gl.bufferData(gl.ARRAY_BUFFER, attr.subarray(0, k * 4), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }
  gl.bindAttribLocation(P, 0, 'aCorner'); gl.bindAttribLocation(P, 1, 'aPos'); gl.bindAttribLocation(P, 2, 'aAttr'); gl.linkProgram(P);
  gl.bindAttribLocation(Q, 0, 'aQ'); gl.linkProgram(Q);
  const qvao = gl.createVertexArray(); gl.bindVertexArray(qvao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  const camsOf = () => man.sets[S.set].cameras.filter(c => c.clip === S.path).sort((a, b) => a.frame - b.frame);
  function pathCam(f) {
    const cs = camsOf(); let i = cs.findIndex(c => c.frame >= f);
    if (i <= 0) return cs[Math.max(i, 0)] ?? cs[cs.length - 1];
    const a = cs[i - 1], b = cs[i], u = (f - a.frame) / (b.frame - a.frame);
    const R = rotOf(slerp(quat(a.R), quat(b.R), u)), Ca = centre(a.R, a.t), Cb = centre(b.R, b.t), C = Ca.map((x, k) => x + u * (Cb[k] - x));
    const t = [0, 1, 2].map(r => -(R[r * 3] * C[0] + R[r * 3 + 1] * C[1] + R[r * 3 + 2] * C[2]));
    return { R, t, f: a.f + u * (b.f - a.f), frame: f, interpolated: true };
  }
  function nearestTrain(f) { let b = null; for (const c of camsOf()) if (c.kind === 'train' && (!b || Math.abs(c.frame - f) < Math.abs(b.frame - f))) b = c;
    return b ? man.sets[S.set].views.indexOf(`${b.clip}/${String(b.frame).padStart(4, '0')}.jpg`) : -1; }
  // target frames come from the take itself: one hidden video per clip, seeked to the frame, uploaded on 'seeked'
  const vids = {};
  function setTarget(f) {
    const clip = S.path, key = clip + ':' + f;
    if (key === tgtName) return; tgtName = key;
    let v = vids[clip];
    if (!v) {
      v = vids[clip] = document.createElement('video');
      Object.assign(v, { crossOrigin: 'anonymous', muted: true, playsInline: true, preload: 'auto' });
      v.src = man.videos[clip].url;
      v.addEventListener('seeked', () => {
        if (v.want !== tgtName) return;
        try { gl.bindTexture(gl.TEXTURE_2D, tgtTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); hasTgt = 1; }
        catch (e) { hasTgt = 0; }
        S.dirty = true;
        if (v.next) { const n = v.next; v.next = null; seekTo(v, n); }
      });
      v.addEventListener('error', () => { hasTgt = 0; $('read', root).insertAdjacentHTML('beforeend', ' · <b>the take could not be loaded, so no target</b>'); });
    }
    if (v.seeking) { v.next = key; v.want = key; return; }
    seekTo(v, key);
  }
  function seekTo(v, key) {
    v.want = key; const f = +key.split(':')[1];
    const go = () => { v.currentTime = Math.min(v.duration || 10, (f + 0.5) / 24); };
    if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
  }

  function ensureFbo(w, h) {
    if (w === fw && h === fh) return; fw = w; fh = h;
    fbo ??= gl.createFramebuffer(); ftex ??= gl.createTexture(); frb ??= gl.createRenderbuffer();
    gl.bindTexture(gl.TEXTURE_2D, ftex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindRenderbuffer(gl.RENDERBUFFER, frb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ftex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, frb); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function readout() {
    const s = man.sets[S.set], sm = s.summary, cam = camsOf().find(c => Math.abs(c.frame - S.camF) < 0.5);
    let h = `<b>${s.label}</b> · ${s.surfels.toLocaleString()} surfels (from ${s.thinned_from.toLocaleString()}) · gate ${sm.gate.passed ? 'passed' : 'not passed'}: median held-out frame recovers ${(sm.gate.holes_recovered_median * 100).toFixed(0)}% of single-frame holes, common-region error ${(sm.gate.common_err_increase_median * 100).toFixed(1)}% vs ≤5%`;
    if (cam?.scores) {
      const sc = cam.scores;
      h = `<b>Held-out frame ${cam.clip}/${cam.frame}</b> (never used to build): the nearest training frame leaves ${(cam.holes_share * 100).toFixed(0)}% holes · fused fills ${(sc.fused.holes_filled * 100).toFixed(0)}% of them · common-region |ΔY| ${sc.fused.common_err.toFixed(1)} vs ${sc.fused.common_err_nearest.toFixed(1)} (${(sc.fused.common_err_rel_increase * 100).toFixed(1)}%) · layered fills ${(sc.layered.holes_filled * 100).toFixed(0)}%`;
    } else if (cam) h += ` · <b>training frame ${cam.clip}/${cam.frame}</b>`;
    else h += ` · camera interpolated between solved frames`;
    $('read', root).innerHTML = h;
  }

  function draw() {
    if (!S.dirty) return requestAnimationFrame(draw); S.dirty = false;
    const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    // letterbox to the take's 2036:1016 so the target lines up with the render
    const asp = 2036 / 1016; let vw = W, vh = Math.round(W / asp); if (vh > H) { vh = H; vw = Math.round(H * asp); }
    const vx = (W - vw) >> 1, vy = (H - vh) >> 1;
    ensureFbo(vw, vh);
    const L = loaded[S.set], c = pathCam(S.camF);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, vw, vh);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (L?.n && c) {
      const d = 1.6;  // orbit pivot, units ahead of the camera
      let V = fromRt(c.R, c.t);
      V = mul(trans(0, 0, d), V); V = mul(rotY(S.yaw), V); V = mul(rotX(S.pitch), V); V = mul(trans(0, 0, -d + S.dolly), V);
      gl.useProgram(P); gl.enable(gl.DEPTH_TEST);
      gl.uniformMatrix4fv(U('uView'), false, V);
      gl.uniformMatrix4fv(U('uProj'), false, persp(2 * Math.atan(1016 / 2 / c.f), asp, 0.02, 50));
      gl.uniform1f(U('uFrame'), S.camF); gl.uniform1f(U('uNear'), nearestTrain(S.camF)); gl.uniform1f(U('uBand'), 0.6); gl.uniform1f(U('uProv'), S.prov ? 1 : 0); gl.uniform1f(U('uScale'), S.scale);
      gl.bindVertexArray(L.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.n); gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0.07, 0.07, 0.07, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.viewport(vx, vy, vw, vh); gl.useProgram(Q);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ftex); gl.uniform1i(UQ('uSet'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tgtTex); gl.uniform1i(UQ('uTgt'), 1);
    gl.uniform1i(UQ('uMode'), { fused: 0, target: 1, error: 2, wipe: 3 }[S.view]); gl.uniform1f(UQ('uWipe'), S.wipe); gl.uniform1f(UQ('uHasTgt'), hasTgt); gl.uniform2f(UQ('uPx'), vw, vh);
    gl.bindVertexArray(qvao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    requestAnimationFrame(draw);
  }

  // ---------- controls
  function seg(id, items, key, after) {
    const el = $(id, root); el.innerHTML = '';
    for (const [v, label] of items) {
      const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', String(S[key] === v));
      b.onclick = () => { S[key] = v; for (const x of el.children) x.setAttribute('aria-pressed', String(x === b)); after?.(); sync(); };
      el.append(b);
    }
  }
  function paths() { const clips = [...new Set(man.sets[S.set].cameras.map(c => c.clip))]; if (!clips.includes(S.path)) S.path = clips[0];
    seg('paths', clips.length > 1 ? clips.map(c => [c, 'Path ' + c]) : [], 'path', () => { tgtName = ''; }); }
  seg('sets', Object.entries(man.sets).map(([k, s]) => [k, s.label]), 'set', () => { paths(); loadSet(S.set); tgtName = ''; sync(); });
  seg('views', [['fused', 'Fused'], ['target', 'Target'], ['error', 'Error'], ['wipe', 'Wipe']], 'view');
  paths();
  const ct = $('ct', root), pt = $('pt', root);
  function sync() {
    if (S.lock) S.perfF = Math.round(S.camF);
    ct.value = S.camF; pt.value = S.perfF;
    const ho = f => man.held_out.some(([a, b]) => f >= a && f <= b) ? ' held-out' : '';
    $('ctv', root).textContent = `${(S.camF / 24).toFixed(2)} s${ho(Math.round(S.camF))}`;
    $('ptv', root).textContent = `${(S.perfF / 24).toFixed(2)} s · frame ${S.perfF}`;
    setTarget(S.perfF); readout(); S.dirty = true;
  }
  ct.oninput = () => { S.camF = +ct.value; sync(); };
  pt.oninput = () => { S.perfF = +pt.value; S.lock = false; $('lock', root).setAttribute('aria-pressed', 'false'); sync(); };
  $('lock', root).onclick = e => { S.lock = !S.lock; e.target.setAttribute('aria-pressed', String(S.lock)); sync(); };
  $('prov', root).onclick = e => { S.prov = !S.prov; e.target.setAttribute('aria-pressed', String(S.prov)); S.dirty = true; };
  $('home', root).onclick = () => { S.yaw = S.pitch = S.dolly = 0; S.dirty = true; };
  $('close', root).onclick = () => { root.remove(); style.remove(); opts.onClose?.(); };
  addEventListener('resize', () => S.dirty = true);
  // inspection camera: drag to orbit, wheel or pinch to dolly; in wipe view a drag moves the divider
  const pts = new Map(); let pinch = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  cv.addEventListener('pointerup', e => { pts.delete(e.pointerId); pinch = 0; });
  cv.addEventListener('pointercancel', e => { pts.delete(e.pointerId); pinch = 0; });
  cv.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) S.dolly += (d - pinch) * 0.004; pinch = d; }
    else if (S.view === 'wipe' && !e.shiftKey) { const r = cv.getBoundingClientRect(); S.wipe = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); }
    else { S.yaw += (e.clientX - p[0]) * 0.004; S.pitch = Math.max(-1.2, Math.min(1.2, S.pitch + (e.clientY - p[1]) * 0.004)); }
    p[0] = e.clientX; p[1] = e.clientY; S.dirty = true;
  });
  cv.addEventListener('wheel', e => { e.preventDefault(); S.dolly -= e.deltaY * 0.0015; S.dirty = true; }, { passive: false });

  sync(); requestAnimationFrame(draw);
  await loadSet(S.set);
  return root;
}
