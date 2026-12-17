// SIMCAP stage: one full-screen WebGL canvas, one context, a perspective camera orbiting the hand.
// Draws a truth hand and an estimated hand from hand-render's meshes (display only: it never changes a plant), as a
// ghost overlay, side by side, or either alone. The estimate can be tinted finger by finger by its error.
// The view is framed in the part of the screen the glass leaves clear (`setInsets`), at a fixed size: no autoscale
// that could hide an error.
import {handMesh, inspectFit} from './hand-render.mjs';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// (the hand's frame, metres: what the camera orbits and the extent it keeps in view)
const CENTER = [0, .052, .012], HALF_H = .112, HALF_W = .085, FOV = 30 * Math.PI / 180, MARGIN = .9;
export const VIEWS = { palm: { yaw: Math.PI, pitch: 0 }, back: { yaw: 0, pitch: 0 }, side: { yaw: Math.PI / 2, pitch: .1 }, home: { yaw: 2.87, pitch: .17 } };

const HAND_VS = `attribute vec3 p,n,c; attribute float mat; uniform mat4 vp; varying vec3 N,C,P; varying float M;
void main(){ gl_Position=vp*vec4(p,1.); N=n; C=c; P=p; M=mat; }`;
// (hand-render's lighting, with the eye per fragment for a perspective camera; plus tint and the ghost's rim)
const HAND_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 N,C,P; varying float M; uniform vec3 cam; uniform vec4 tint; uniform float ghost;
void main(){ vec3 n=normalize(N); vec3 eye=normalize(cam-P); if(dot(n,eye)<0.) n=-n;
 vec3 l=normalize(vec3(-.65,.7,.8)); vec3 fill=normalize(vec3(.8,-.2,-.7));
 float d=max(0.,dot(n,l)); float f=max(0.,dot(n,fill)); float wrap=clamp((dot(n,l)+.42)/1.42,0.,1.);
 float rim=pow(max(0.,1.-abs(dot(n,eye))),2.); float sp=pow(max(0.,dot(n,normalize(l+eye))),M>1.5?38.:M>.5?28.:12.);
 float grain=fract(sin(dot(mod(floor(P*12000.),64.),vec3(.129898,.78233,.4171)))*127.1)-.5;
 vec3 col=C*(.48+.34*wrap+.24*d+.13*f)+vec3(.10,.055,.035)*rim+sp*.10;
 if(M>1.5&&M<2.5){vec3 r=reflect(-eye,n);float strip=pow(abs(dot(r,normalize(vec3(-.6,.3,.8)))),14.);float stripe=pow(abs(dot(r,normalize(vec3(.7,.1,-.5)))),26.);col=C*(.30+.40*max(0.,r.y)+.31*abs(r.z))+vec3(.65)*strip+vec3(.44)*stripe+sp*.40;}
 else if(M>2.5&&M<3.5){float a=sin((P.x+.32*P.y)*24000.);float b=sin((P.y-.32*P.x+P.z*.55)*21000.);col=C*(.55+.40*wrap+.12*d)+.032*a*b+.014*(a+b);}
 else if(M>4.5){float pal=smoothstep(.15,.65,n.z);float c1=exp(-pow(abs((P.x-(-.018-.018*sin((P.y+.002)*44.)))/.00065),2.))*smoothstep(-.017,-.004,P.y)*(1.-smoothstep(.035,.050,P.y));float c2=exp(-pow(abs((P.y-(.039-.12*P.x-4.*P.x*P.x))/.00060),2.))*smoothstep(-.032,-.016,P.x)*(1.-smoothstep(.024,.036,P.x));float c3=exp(-pow(abs((P.y-(-.009+.09*P.x))/.00072),2.));col*=1.-pal*(.12*c1+.11*c2+.065*c3);}
 else if(M>3.5){col=C*(.55+.36*wrap+.16*d+.10*f)+sp*.12;}
 col+=grain*(M<.5||M>4.5?.025:.006);
 col=mix(col,tint.rgb*(.55+.5*wrap),tint.a);
 float a=1.;
 if(ghost>0.){ float facing=abs(dot(n,eye)); a=ghost*(.18+.82*pow(1.-facing,1.6)); col+=tint.rgb*.25*(1.-facing); }
 gl_FragColor=vec4(clamp(col,0.,1.),a); }`;
// (the backdrop: a dark radial glow centred on the framed hand)
const BACK_VS = `attribute vec2 q; varying vec2 uv; void main(){ uv=q; gl_Position=vec4(q,.999,1.); }`;
const BACK_FS = `precision mediump float; varying vec2 uv; uniform vec2 focus, aspect;
void main(){ vec2 d=(uv-focus)*aspect; float r=length(d);
 vec3 inner=vec3(.135,.19,.205), outer=vec3(.045,.065,.075);
 vec3 col=mix(inner,outer,smoothstep(.0,1.25,r));
 float ring=smoothstep(.006,.0,abs(fract(r*3.2)-.5)-.494)*.018*(1.-smoothstep(.2,1.3,r));
 float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)/255.;
 gl_FragColor=vec4(col+ring+n,1.); }`;

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}

/** error (0 … 1 coordinate units) to a tint: none while small, amber, then coral */
export function errorTint(e) {
  const t = clamp((e - .04) / .2, 0, 1);
  return [.96, .52 - .18 * t, .32 - .08 * t, .55 * t];
}

export function createStage(canvas, overlay, { preview = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const hand = program(gl, HAND_VS, HAND_FS), back = program(gl, BACK_VS, BACK_FS);
  const U = (p, ks) => Object.fromEntries(ks.map((k) => [k, gl.getUniformLocation(p, k)]));
  const hu = U(hand, ['vp', 'cam', 'tint', 'ghost']), bu = U(back, ['focus', 'aspect']);
  const tri = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attrs = [['p', 3, 0], ['n', 3, 12], ['c', 3, 24], ['mat', 1, 36]].map(([k, n, o]) => [gl.getAttribLocation(hand, k), n, o]);
  const qLoc = gl.getAttribLocation(back, 'q');
  const slot = () => ({ buffer: gl.createBuffer(), data: new Float32Array(600000), count: 0, ranges: {}, plant: null });
  const truth = slot(), est = slot();

  const st = {
    yaw: VIEWS.home.yaw, pitch: VIEWS.home.pitch, zoom: 1, compare: 'ghost', xray: false, hardware: true,
    insets: { top: 0, right: 0, bottom: 0, left: 0 }, tints: [null, null, null, null, null], dirty: true, W: 1, H: 1, dpr: 1, lost: false,
  };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); st.lost = true; });

  function upload(s, plant, solved) {
    s.plant = plant;
    if (!plant) { s.count = 0; return; }
    const ranges = {}, mesh = handMesh(plant, { solved, buffer: s.data, hardware: st.hardware && !solved, detail: 1, ranges });
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer); gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.DYNAMIC_DRAW);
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
  function camera(fr) {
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
    return { vp, pos };
  }

  function draw(s, cam, { ghost = 0, tints = null } = {}) {
    if (!s.count) return;
    gl.useProgram(hand);
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
    for (const [loc, n, o] of attrs) if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 40, o); }
    gl.uniformMatrix4fv(hu.vp, false, cam.vp); gl.uniform3fv(hu.cam, cam.pos); gl.uniform1f(hu.ghost, ghost);
    const amber = [.94, .66, .38, ghost ? .5 : 0];
    if (!tints) { gl.uniform4fv(hu.tint, amber); gl.drawArrays(gl.TRIANGLES, 0, s.count); return; }
    // (finger by finger, each with its error's tint; palm and hardware plain)
    for (const k of ['palm', 0, 1, 2, 3, 4, 'hardware']) {
      const r = s.ranges[k]; if (!r || r[1] <= r[0]) continue;
      const t = typeof k === 'number' && tints[k] ? tints[k] : null;
      gl.uniform4fv(hu.tint, t ? (ghost ? [t[0], t[1], t[2], Math.max(.5, t[3] + .3)] : t) : amber);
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
    for (const [loc] of attrs) if (loc >= 0) gl.disableVertexAttribArray(loc);
    gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.enableVertexAttribArray(qLoc); gl.vertexAttribPointer(qLoc, 2, gl.FLOAT, false, 0, 0);
    const i = st.insets, cx = (i.left + (W - i.right - i.left) / 2) / W * 2 - 1, cy = 1 - (i.top + (H - i.top - i.bottom) / 2) / H * 2;
    gl.uniform2f(bu.focus, cx, cy); gl.uniform2f(bu.aspect, Math.max(1, W / H), Math.max(1, H / W)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(qLoc);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    const mode = st.compare, camA = camera(fr[0]), camB = camera(fr[1]);
    if (mode === 'estimate') draw(est, camA, { tints: st.tints });
    else draw(truth, camA);
    if (mode === 'split') draw(est, camB, { tints: st.tints });
    if (mode === 'ghost' && est.count) {
      // (the ghost over everything: its own depth, nearest surface only, then blended by its rim)
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false); draw(est, camA, { ghost: 1 });
      gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      draw(est, camA, { ghost: 1, tints: st.tints }); gl.disable(gl.BLEND);
    }
    drawOverlay(fr, camA, camB);
  }

  // ─── X-ray: the plant's own points, projected with the same cameras, on a 2D canvas above ───
  function drawOverlay(fr, camA, camB) {
    if (!overlay) return;
    const g = overlay.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, overlay.width, overlay.height);
    if (!st.xray) return;
    const W = canvas.width, H = canvas.height;
    const P = (cam) => (p) => { const m = cam.vp, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(x / w + 1) / 2 * W, (1 - y / w) / 2 * H]; };
    const plot = (plant, cam, col, dashed) => {
      if (!plant) return; const pr = P(cam), s = st.dpr;
      g.lineWidth = 1.4 * s; g.setLineDash(dashed ? [4 * s, 3 * s] : []); g.strokeStyle = col;
      for (const f of plant.fingers) { g.beginPath(); f.pts.forEach((p, k) => k ? g.lineTo(...pr(p)) : g.moveTo(...pr(p))); g.stroke(); }
      g.setLineDash([]);
      for (const f of plant.fingers) for (const p of f.pts) { g.beginPath(); g.arc(...pr(p), 2.2 * s, 0, TAU); g.fillStyle = col; g.fill(); }
      for (const f of plant.fingers) { const m = f.marker; if (!m) continue; const a = pr(m.centre), b = pr(m.centre.map((v, k) => v + m.axis[k] * .012)); g.strokeStyle = '#f3c575'; g.beginPath(); g.arc(...a, 4.5 * s, 0, TAU); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
      (plant.sites || []).forEach((p, k) => { const q = pr(p); g.strokeStyle = '#7ae8e4'; g.beginPath(); g.arc(...q, 6 * s, 0, TAU); g.stroke(); g.fillStyle = '#a5ffff'; g.font = `${11 * s}px ui-monospace,monospace`; g.fillText(String.fromCharCode(65 + k), q[0] + 8 * s, q[1] + 4 * s); });
    };
    const mode = st.compare;
    if (mode !== 'estimate') plot(truth.plant, camA, '#d6e4dc', true);
    if (mode === 'ghost' || mode === 'estimate') plot(est.plant, camA, '#eab777', false);
    if (mode === 'split') plot(est.plant, camB, '#eab777', false);
    const flags = truth.plant && mode !== 'estimate' ? inspectFit(truth.plant) : [];
    if (flags.length) { g.fillStyle = '#ffc28c'; g.font = `${11 * st.dpr}px ui-monospace,monospace`; g.fillText(`visual proxy fit: ${flags.length} possible overlap${flags.length > 1 ? 's' : ''}`, fr[0].x + 12 * st.dpr, fr[0].y + fr[0].h - 12 * st.dpr); }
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
    const dpr = Math.min(2, window.devicePixelRatio || 1), r = canvas.getBoundingClientRect();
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
    set({ truth: t, estimate: e, tints } = {}) {
      if (t !== undefined && t !== truth.plant) upload(truth, t, false);
      if (e !== undefined && e !== est.plant) upload(est, e, true);
      if (tints) st.tints = tints;
      st.dirty = true;
    },
    compare(mode) { st.compare = mode; st.dirty = true; },
    xray(on) { st.xray = on; st.dirty = true; },
    hardware(on) { st.hardware = on; const t = truth.plant, e = est.plant; upload(truth, t, false); upload(est, e, true); st.dirty = true; },
    insets(i) { const s = st.dpr; st.insets = { top: i.top * s, right: i.right * s, bottom: i.bottom * s, left: i.left * s }; st.dirty = true; },
    view(name) {
      const v = VIEWS[name]; if (!v) return;
      // (the short way round)
      let yaw = v.yaw; while (yaw - st.yaw > Math.PI) yaw -= TAU; while (st.yaw - yaw > Math.PI) yaw += TAU;
      tween = { t0: performance.now(), a: { yaw: st.yaw, pitch: st.pitch, zoom: st.zoom }, b: { yaw, pitch: v.pitch, zoom: 1 } };
      api.onCamera?.();
    },
    onCamera: null,
    resize,
  };
  return api;
}
