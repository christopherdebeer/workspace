'use strict';

const canvas = document.getElementById('orb');
const groupsMount = document.getElementById('dial-groups');
const errorEl = document.getElementById('error');
if (!(canvas instanceof HTMLCanvasElement) || !groupsMount) throw new Error('Geodesica mount is incomplete');

const TAU = Math.PI * 2;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const defaults = {
  baseN: 5,
  maxDepth: 7,
  splitBase: 0.85,
  splitPersistence: 0.76,
  lodBias: 3,
  panelTilt: 0.03,
  seamWidth: 0.045,
  bevelWidth: 1.7,
  roughnessBias: 0,
  grime: 1,
  corrosion: 1,
  stains: 1,
  patina: 1,
  temper: 1,
  iridescence: 0.85,
  filmThickness: 1,
  edgeShine: 1,
  sunAzimuth: 0.92,
  sunHeight: 0.43,
  sunPower: 1,
  environment: 1,
  exposure: 1.5,
  cameraDistance: 3.1,
  sphereTilt: 0.41,
  loopSeconds: 96,
  quality: 0.9,
  samples: 4,
};

const params = { ...defaults };
const dialRefs = new Map();

const dialGroups = [
  ['structure', [
    ['baseN', 'base grid', 2, 10, 1, 0],
    ['maxDepth', 'recursion', 1, 7, 1, 0],
    ['splitBase', 'split chance', 0.05, 1, 0.01, 2],
    ['splitPersistence', 'persistence', 0.2, 1, 0.01, 2],
    ['lodBias', 'pixel LOD', 1, 6, 0.1, 1],
  ]],
  ['facet', [
    ['panelTilt', 'mis-set', 0, 0.09, 0.001, 3],
    ['seamWidth', 'seam', 0.008, 0.1, 0.001, 3],
    ['bevelWidth', 'bevel', 0.9, 3.2, 0.05, 2],
    ['roughnessBias', 'rough bias', -0.25, 0.35, 0.01, 2],
  ]],
  ['weather', [
    ['grime', 'grime', 0, 2, 0.02, 2],
    ['corrosion', 'corrosion', 0, 2, 0.02, 2],
    ['stains', 'rain stain', 0, 2, 0.02, 2],
    ['patina', 'patina', 0, 2, 0.02, 2],
  ]],
  ['temper film', [
    ['temper', 'temper', 0, 2, 0.02, 2],
    ['iridescence', 'chroma', 0, 1.5, 0.01, 2],
    ['filmThickness', 'film path', 0.2, 2.5, 0.02, 2],
    ['edgeShine', 'edge shine', 0, 2, 0.02, 2],
  ]],
  ['light', [
    ['sunAzimuth', 'sun azimuth', -3.14, 3.14, 0.02, 2],
    ['sunHeight', 'sun height', -0.15, 1.35, 0.02, 2],
    ['sunPower', 'sun power', 0, 2.5, 0.02, 2],
    ['environment', 'environment', 0, 2, 0.02, 2],
    ['exposure', 'exposure', 0.3, 3, 0.02, 2],
  ]],
  ['camera / render', [
    ['cameraDistance', 'distance', 2, 5, 0.02, 2],
    ['sphereTilt', 'axis tilt', -1, 1, 0.01, 2],
    ['loopSeconds', 'loop sec', 12, 240, 1, 0],
    ['quality', 'resolution', 0.5, 1.3, 0.05, 2],
    ['samples', 'AA samples', 1, 4, 3, 0],
  ]],
];

function formatValue(value, digits) {
  return digits === 0 ? String(Math.round(value)) : value.toFixed(digits).replace(/^(-?)0\./, '$1.');
}

function refreshDial(key) {
  const ref = dialRefs.get(key);
  if (!ref) return;
  const value = params[key];
  ref.input.value = String(value);
  ref.output.textContent = formatValue(value, ref.digits);
  ref.root.style.setProperty('--p', String((value - ref.min) / (ref.max - ref.min)));
}

function setParam(key, value) {
  const ref = dialRefs.get(key);
  params[key] = ref ? Math.min(ref.max, Math.max(ref.min, value)) : value;
  refreshDial(key);
  if (key === 'quality') resize();
}

for (const [groupName, definitions] of dialGroups) {
  const section = document.createElement('section');
  section.className = 'group';
  const heading = document.createElement('h2');
  heading.textContent = groupName;
  const grid = document.createElement('div');
  grid.className = 'dials';

  for (const [key, label, min, max, step, digits] of definitions) {
    const root = document.createElement('label');
    root.className = 'dial';
    root.title = `${label}: drag horizontally, use arrow keys, or wheel`;
    root.innerHTML = `<span class="dial-face" aria-hidden="true"></span><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}"><span class="dial-name">${label}</span><output></output>`;
    const input = root.querySelector('input');
    const output = root.querySelector('output');
    dialRefs.set(key, { root, input, output, min, max, step, digits });
    input.addEventListener('input', () => setParam(key, Number(input.value)));
    input.addEventListener('wheel', (event) => {
      event.preventDefault();
      const direction = event.deltaY > 0 ? -1 : 1;
      setParam(key, params[key] + direction * step);
    }, { passive: false });
    grid.appendChild(root);
  }

  section.append(heading, grid);
  groupsMount.appendChild(section);
}

for (const key of Object.keys(defaults)) refreshDial(key);

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uPhase;
uniform float uBaseN;
uniform float uMaxDepth;
uniform float uSplitBase;
uniform float uSplitPersistence;
uniform float uLodBias;
uniform float uPanelTilt;
uniform float uSeamWidth;
uniform float uBevelWidth;
uniform float uRoughnessBias;
uniform float uGrime;
uniform float uCorrosion;
uniform float uStains;
uniform float uPatina;
uniform float uTemper;
uniform float uIridescence;
uniform float uFilmThickness;
uniform float uEdgeShine;
uniform float uSunAzimuth;
uniform float uSunHeight;
uniform float uSunPower;
uniform float uEnvironment;
uniform float uExposure;
uniform float uCameraDistance;
uniform float uSphereTilt;
uniform float uSamples;
out vec4 frag;

#define TAU 6.28318530718

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
             mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}

vec3 sunDir;

vec3 env(vec3 r) {
  float h = r.y;
  vec3 sky = mix(vec3(0.030, 0.036, 0.052), vec3(0.36, 0.44, 0.58), smoothstep(-0.1, 0.9, h));
  sky += vec3(0.50, 0.30, 0.14) * exp(-abs(h + 0.02) * 14.0) * 0.7;
  vec3 ground = vec3(0.012, 0.012, 0.014) * (0.6 + 0.4 * smoothstep(-1.0, 0.0, h));
  vec3 e = mix(ground, sky, smoothstep(-0.06, 0.06, h));
  float s = max(dot(r, sunDir), 0.0);
  e += vec3(1.0, 0.86, 0.62) * (pow(s, 900.0) * 40.0 + pow(s, 24.0) * 0.5) * uSunPower;
  return e * uEnvironment;
}

vec3 latVert(vec2 ij, float invN, vec3 sgn) {
  vec2 xy = ij * invN;
  vec3 b = vec3(xy, max(1.0 - xy.x - xy.y, 0.0));
  return normalize(b) * sgn;
}

struct Panel {
  vec3 fn;
  vec3 t1;
  float edge;
  float id;
  float depth;
};

Panel panelAt(vec3 d, float pixBary) {
  vec3 sgn = vec3(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0);
  vec3 a = abs(d);
  vec3 b = a / (a.x + a.y + a.z);
  float oct = sgn.x + sgn.y * 2.0 + sgn.z * 4.0;
  float N = uBaseN;
  float upper = 0.0;
  vec2 cell = vec2(0.0);
  float id = 0.0;
  float depth = 0.0;

  for (int l = 0; l < 7; l++) {
    vec2 uv = b.xy * N;
    cell = floor(uv);
    vec2 f = uv - cell;
    upper = step(1.0, f.x + f.y);
    id = hash13(vec3(cell + oct * 37.0, float(l) * 2.0 + upper));
    bool tooSmall = (0.5 / N) < pixBary * uLodBias;
    float splitChance = clamp(uSplitBase * pow(uSplitPersistence, float(l)), 0.02, 1.0);
    if (tooSmall || id > splitChance || float(l + 1) >= uMaxDepth) break;
    N *= 2.0;
    depth += 1.0;
  }

  vec2 uv = b.xy * N;
  cell = floor(uv);
  vec2 f = uv - cell;
  upper = step(1.0, f.x + f.y);
  float invN = 1.0 / N;
  vec3 v0, v1, v2;

  if (upper < 0.5) {
    v0 = latVert(cell, invN, sgn);
    v1 = latVert(cell + vec2(1, 0), invN, sgn);
    v2 = latVert(cell + vec2(0, 1), invN, sgn);
  } else {
    v0 = latVert(cell + vec2(1, 1), invN, sgn);
    v1 = latVert(cell + vec2(0, 1), invN, sgn);
    v2 = latVert(cell + vec2(1, 0), invN, sgn);
  }

  Panel panel;
  panel.fn = normalize(cross(v1 - v0, v2 - v0));
  if (dot(panel.fn, d) < 0.0) panel.fn = -panel.fn;
  panel.t1 = normalize(v1 - v0);
  panel.edge = upper < 0.5 ? min(min(f.x, f.y), 1.0 - f.x - f.y)
                           : min(min(1.0 - f.x, 1.0 - f.y), f.x + f.y - 1.0);
  panel.id = hash13(vec3(cell + oct * 53.0, N + upper));
  panel.depth = depth;
  return panel;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 shade(vec2 frag2) {
  vec2 uv = (frag2 - uRes * 0.5) / uRes.y;
  vec3 ro = vec3(0.0, 0.12, uCameraDistance);
  vec3 rd = normalize(vec3(uv, -1.62));

  float yaw = TAU * uPhase;
  float cy = cos(yaw), sy = sin(yaw);
  mat3 ry = mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy);
  float ct = cos(uSphereTilt), st = sin(uSphereTilt);
  mat3 rt = mat3(1, 0, 0, 0, ct, -st, 0, st, ct);
  mat3 rotation = ry * rt;
  float sunCos = cos(uSunHeight);
  sunDir = normalize(vec3(cos(uSunAzimuth) * sunCos, sin(uSunHeight), sin(uSunAzimuth) * sunCos));

  float bq = dot(ro, rd);
  float cq = dot(ro, ro) - 1.0;
  float disc = bq * bq - cq;
  if (disc < 0.0) {
    vec3 bg = env(rd) * 0.16;
    bg += vec3(0.05, 0.06, 0.08) * exp(-abs(rd.y + 0.03) * 9.0) * 0.4;
    return bg;
  }

  float t = -bq - sqrt(disc);
  if (t < 0.0) return env(rd) * 0.16;
  vec3 pos = ro + rd * t;
  vec3 n = pos;
  vec3 dObj = transpose(rotation) * n;
  float pixAng = 1.62 / uRes.y;
  float grazing = max(dot(n, -rd), 0.08);
  float pixBary = pixAng * t / grazing * 0.6;

  Panel panel = panelAt(dObj, pixBary);
  vec3 fn = rotation * panel.fn;
  vec3 t1 = rotation * panel.t1;
  float h1 = panel.id;
  float h2 = fract(panel.id * 61.7);
  float h3 = fract(panel.id * 271.3);

  vec3 tiltAxis = normalize(cross(fn, t1));
  fn = normalize(fn + tiltAxis * (h1 - 0.5) * uPanelTilt + t1 * (h2 - 0.5) * uPanelTilt);
  float rough = clamp(0.30 + h2 * 0.40 + uRoughnessBias, 0.05, 0.96);
  vec3 tint = mix(vec3(0.140, 0.146, 0.162), mix(vec3(0.120, 0.122, 0.130), vec3(0.115, 0.135, 0.158), step(0.5, h3)), 0.35);
  float glass = step(0.955, h1);
  tint = mix(tint, vec3(0.030, 0.034, 0.040), glass);
  rough = mix(rough, 0.10, glass);

  float corroded = smoothstep(0.78, 0.92, h3) * uCorrosion;
  tint = mix(tint, vec3(0.058, 0.060, 0.066), clamp(corroded, 0.0, 1.0));
  rough = mix(rough, 0.85, clamp(corroded, 0.0, 1.0));

  vec2 pl = vec2(dot(pos, t1), dot(pos, cross(fn, t1)));
  float brush = n2(pl * vec2(420.0, 26.0) + h1 * 100.0) - 0.5;
  fn = normalize(fn + t1 * brush * 0.020);
  rough += abs(brush) * 0.10;
  float grime = (n2(pl * 13.0 + h2 * 40.0) * 0.6 + n2(pl * 47.0 + h1 * 90.0) * 0.4);
  grime = mix(1.0, grime, clamp(uGrime, 0.0, 1.0)) * mix(1.0, grime, max(uGrime - 1.0, 0.0));
  tint *= mix(1.0, 0.72 + 0.28 * grime, clamp(uGrime, 0.0, 1.0));
  rough += (1.0 - grime) * 0.18 * uGrime;

  float streak = n2(vec2((dObj.x * 8.0 + dObj.z * 13.0) * 16.0, dObj.y * 2.2 + h1));
  float stain = smoothstep(0.58, 0.82, streak * (0.55 + 0.45 * grime)) * uStains;
  tint = mix(tint, vec3(0.042, 0.044, 0.050), clamp(stain * 0.5, 0.0, 1.0));
  rough = min(rough + stain * 0.25, 0.98);
  float bloom = smoothstep(0.6, 0.85, n2(pl * 6.0 + h3 * 70.0)) * stain * uPatina;
  tint = mix(tint, vec3(0.048, 0.066, 0.062), clamp(bloom * 0.35, 0.0, 1.0));

  float ew = uSeamWidth;
  float bevel = smoothstep(ew * uBevelWidth, ew * 0.8, panel.edge);
  vec3 toEdge = normalize(n - fn * dot(n, fn) + 1e-5);
  fn = normalize(mix(fn, normalize(fn + toEdge * 0.8), bevel * 0.22));
  float edgeLight = bevel * (0.4 + 0.6 * h2) * uEdgeShine;
  float seam = smoothstep(ew * 0.5, ew * 0.2, panel.edge);
  float seamAO = 1.0 - smoothstep(ew * 1.6, ew * 0.3, panel.edge) * 0.45;

  vec3 view = -rd;
  vec3 halfVector = normalize(sunDir + view);
  float ndl = max(dot(fn, sunDir), 0.0);
  float ndv = max(dot(fn, view), 0.0);
  float ndh = max(dot(fn, halfVector), 0.0);
  float f0 = mix(mix(0.42, 0.12, clamp(corroded, 0.0, 1.0)), 0.22, glass);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - ndv, 5.0);
  float shininess = max(2.0 / (rough * rough) - 2.0, 0.1);
  float specular = pow(ndh, shininess) * (shininess + 8.0) / 25.0;
  vec3 reflected = env(reflect(rd, fn));

  float film = (1.2 + h3 * 2.6 + grime * 0.9 + panel.depth * 0.23) * uFilmThickness;
  float opticalPath = film * (0.42 + 0.58 * ndv);
  vec3 irid = 0.5 + 0.5 * cos(TAU * (opticalPath * vec3(1.0, 1.21, 1.47) + vec3(0.0, 0.12, 0.24)));
  irid = mix(vec3(dot(irid, vec3(0.299, 0.587, 0.114))), irid, uIridescence);
  float temperAmount = (0.55 + 0.45 * h2) * smoothstep(0.92, 0.3, rough) * (1.0 - stain * 0.7) * (1.0 - glass) * uTemper;
  vec3 filmTint = mix(vec3(1.0), irid * 1.5, clamp(temperAmount, 0.0, 1.0));
  reflected *= filmTint;
  reflected = mix(reflected, vec3(0.055, 0.060, 0.070), smoothstep(0.05, 0.55, rough) * 0.85);

  vec3 color = tint * reflected * fresnel * 2.0;
  color += tint * vec3(1.0, 0.9, 0.76) * filmTint * specular * ndl * 2.6 * uSunPower * (1.0 - stain * 0.7);
  color += tint * (ndl * 0.22 * uSunPower + 0.020 * uEnvironment);
  float fill = max(dot(fn, normalize(vec3(-0.5, 0.25, -0.6))), 0.0);
  color += tint * vec3(0.36, 0.44, 0.60) * fill * 0.045 * uEnvironment;
  color += vec3(0.9, 0.92, 0.95) * edgeLight * specular * ndl * 0.5;
  color *= seamAO;
  color = mix(color, vec3(0.004, 0.005, 0.007), seam);
  color *= 1.0 - panel.depth * 0.022;
  float grazingFilm = pow(1.0 - ndv, 2.2);
  color += irid * grazingFilm * temperAmount * 0.30 * seamAO * (1.0 - seam);
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  color += vec3(0.10, 0.13, 0.18) * rim * 0.18 * uEnvironment;
  return color;
}

void main() {
  vec3 color;
  if (uSamples < 2.0) {
    color = shade(gl_FragCoord.xy);
  } else {
    color = shade(gl_FragCoord.xy + vec2(-0.25, -0.25));
    color += shade(gl_FragCoord.xy + vec2(0.25, -0.25));
    color += shade(gl_FragCoord.xy + vec2(-0.25, 0.25));
    color += shade(gl_FragCoord.xy + vec2(0.25, 0.25));
    color *= 0.25;
  }
  vec2 uv = gl_FragCoord.xy / uRes;
  color *= 1.0 - 0.35 * pow(length(uv - vec2(0.5, 0.47)), 2.4);
  color = aces(color * uExposure);
  color = pow(color, vec3(1.0 / 1.1));
  float grain = (hash12(gl_FragCoord.xy + fract(uPhase * 971.0) * 100.0) - 0.5) * 0.02;
  frag = vec4(color + grain, 1.0);
}`;

let gl = null;
let program = null;
let uniforms = {};
let width = 0;
let height = 0;
let dpr = 1;
let raf = 0;
let paused = false;
let pausedPhase = 0;
let phaseOffset = 0;
let startedAt = performance.now();
let fpsStartedAt = performance.now();
let frameCount = 0;

function fail(message) {
  errorEl.style.display = 'block';
  errorEl.textContent = message;
  document.getElementById('renderer-status').textContent = 'unavailable';
}

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'Shader compilation failed');
  }
  return shader;
}

function initGL() {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) return false;
  program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Program link failed');
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const names = ['uRes','uPhase','uBaseN','uMaxDepth','uSplitBase','uSplitPersistence','uLodBias','uPanelTilt','uSeamWidth','uBevelWidth','uRoughnessBias','uGrime','uCorrosion','uStains','uPatina','uTemper','uIridescence','uFilmThickness','uEdgeShine','uSunAzimuth','uSunHeight','uSunPower','uEnvironment','uExposure','uCameraDistance','uSphereTilt','uSamples'];
  for (const name of names) uniforms[name] = gl.getUniformLocation(program, name);
  document.getElementById('renderer-status').textContent = 'webgl2';
  return true;
}

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;
  const pixelBudget = Math.sqrt(2300000 / Math.max(1, width * height));
  dpr = Math.max(0.5, Math.min(devicePixelRatio || 1, 2, pixelBudget) * params.quality);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  document.getElementById('resolution-status').textContent = `${canvas.width}×${canvas.height}`;
}

function uniform1(name, value) { gl.uniform1f(uniforms[name], value); }

function draw(phase) {
  gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
  uniform1('uPhase', phase);
  uniform1('uBaseN', params.baseN);
  uniform1('uMaxDepth', params.maxDepth);
  uniform1('uSplitBase', params.splitBase);
  uniform1('uSplitPersistence', params.splitPersistence);
  uniform1('uLodBias', params.lodBias);
  uniform1('uPanelTilt', params.panelTilt);
  uniform1('uSeamWidth', params.seamWidth);
  uniform1('uBevelWidth', params.bevelWidth);
  uniform1('uRoughnessBias', params.roughnessBias);
  uniform1('uGrime', params.grime);
  uniform1('uCorrosion', params.corrosion);
  uniform1('uStains', params.stains);
  uniform1('uPatina', params.patina);
  uniform1('uTemper', params.temper);
  uniform1('uIridescence', params.iridescence);
  uniform1('uFilmThickness', params.filmThickness);
  uniform1('uEdgeShine', params.edgeShine);
  uniform1('uSunAzimuth', params.sunAzimuth);
  uniform1('uSunHeight', params.sunHeight);
  uniform1('uSunPower', params.sunPower);
  uniform1('uEnvironment', params.environment);
  uniform1('uExposure', params.exposure);
  uniform1('uCameraDistance', params.cameraDistance);
  uniform1('uSphereTilt', params.sphereTilt);
  uniform1('uSamples', params.samples);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function currentPhase(now) {
  if (paused) return pausedPhase;
  const rate = reduceMotion ? 0.35 : 1;
  return (((now - startedAt) / 1000 * rate / params.loopSeconds) + phaseOffset) % 1;
}

function frame(now) {
  const phase = currentPhase(now);
  draw(phase < 0 ? phase + 1 : phase);
  frameCount += 1;
  if (now - fpsStartedAt > 1000) {
    const fps = frameCount * 1000 / (now - fpsStartedAt);
    document.getElementById('fps-status').textContent = `${Math.round(fps)} fps`;
    frameCount = 0;
    fpsStartedAt = now;
  }
  raf = requestAnimationFrame(frame);
}

let dragging = false;
let pointerX = 0;
let pointerY = 0;

canvas.addEventListener('pointerdown', (event) => {
  dragging = true;
  pointerX = event.clientX;
  pointerY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  const dx = event.clientX - pointerX;
  const dy = event.clientY - pointerY;
  pointerX = event.clientX;
  pointerY = event.clientY;
  phaseOffset = (phaseOffset + dx / Math.max(320, width)) % 1;
  setParam('sphereTilt', params.sphereTilt + dy * 0.004);
});

function endDrag(event) {
  dragging = false;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
}

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  setParam('cameraDistance', params.cameraDistance * Math.exp(event.deltaY * 0.0007));
}, { passive: false });

document.getElementById('pause').addEventListener('click', (event) => {
  if (!paused) pausedPhase = currentPhase(performance.now());
  else {
    phaseOffset = pausedPhase;
    startedAt = performance.now();
  }
  paused = !paused;
  event.currentTarget.setAttribute('aria-pressed', paused ? 'true' : 'false');
  event.currentTarget.textContent = paused ? 'resume' : 'pause';
});

document.getElementById('reset').addEventListener('click', () => {
  Object.assign(params, defaults);
  for (const key of Object.keys(defaults)) refreshDial(key);
  phaseOffset = 0;
  startedAt = performance.now();
  resize();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelAnimationFrame(raf);
  else raf = requestAnimationFrame(frame);
});

window.addEventListener('resize', resize);
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  cancelAnimationFrame(raf);
  fail('WebGL context lost. Reload the artifact to reconstruct the shader.');
});

try {
  if (!initGL()) {
    fail('Geodesica needs WebGL 2. This browser has GPU rendering disabled or unavailable.');
  } else {
    resize();
    raf = requestAnimationFrame(frame);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
  throw error;
}
