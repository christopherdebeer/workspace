/**
 * Mote's look: volumetric darkfield. Not a microscope's optics exactly, but its way with matter and light: a black
 * field, and only what scatters light seen; thin things nearly invisible, thick things dense; edges, granules and
 * inclusions catching the light.
 *
 * Body motion comes from the solver. Render-only surface filtering and bounded inclusion lag
 * refine that motion; they do not feed forces back into it. Detail follows the same tetrahedra:
 *
 * - the skin, smoothed apart from the solver's mesh (a Taubin filter, which rounds the feet into folds of one
 *   membrane; liquid-mode displacement is capped), textured in its rest coordinates so its detail stays put as it squashes and rolls;
 * - its thickness along each ray, from its back faces drawn first at half resolution: light through it falls off as
 *   e^(−σd), so a stretched foot all but vanishes and the thick middle is dense;
 * - a thousand-odd granules fixed in its tetrahedra, drawn as points: the cytoplasm's grain;
 * - the organs (a nucleus with its double boundary and chromatin, pigmented inclusions, clear vacuoles), each textured
 *   in rest space;
 * - the world drawn richer than it collides: grains of glassy mineral, warm sediment and milky silt (a little
 *   irregular over the same spheres), a floor of detritus, food as glowing green cells packed with chloroplasts, particles drifting in the
 *   water that blur away from the plane in focus, and a few long filaments.
 */
import type { Creature } from '../creature';
import type { World } from '../world';
import { finest, floorHeight, MIN_GRAIN } from '../world';
import { icosphere } from '../mesh';
import { blob, carry, embed, normals, placed, type Embedded } from '../blobs';
import { seeded } from '../../kit/rng';
import * as macro from './macro';
import { sedimentTexture } from './sediment';

export interface DarkScene {
  world: World; creature: Creature; seed: number;
  /** the creature's size (eased, as the view follows it): the scale the field is drawn at (see frame.ts) */
  size?: () => number;
  /** the creature's points now (world, m) */
  pos: () => ArrayLike<number>;
  /** the skin's points now (from the solver's tetrahedra, before smoothing) */
  skinPos: Float32Array;
  /** the food's points now, and its triangles */
  foodPos: Float32Array; foodTris: Uint32Array;
  /** each food point's place on its blob (for its texture), as the food slots are given out */
  foodRest: Float32Array;
  /** the wild things: spheres (x, y, z, r) and their looks (kind, phase, glow, alpha), and how many */
  critters?: { inst: Float32Array; look: Float32Array; count: number; matterStart: number; softPos: Float32Array; softRest: Float32Array; softLook: Float32Array; softTris: Uint32Array; softCount: number; softMax: number };
}
export interface View { vp: Float32Array; eye: number[]; fwd: number[]; at: number[]; w: number; h: number; now: number; fovY: number }

// ─── shaders ──────────────────────────────────────────────────────────────────────────────────────────────────
const NOISE = `
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return (0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + 7.1) + 0.125 * vnoise(p * 4.01 + 3.7)) / 0.875; }`;
// (the light: from a ring round the field, oblique; three of its directions for glints)
const LIGHT = `
const vec3 L1 = normalize(vec3(0.6, 0.55, 0.3)), L2 = normalize(vec3(-0.5, 0.5, 0.55)), L3 = normalize(vec3(-0.1, 0.45, -0.85));
float glint(vec3 N, vec3 V, float k){ vec3 R = reflect(-V, N); return pow(max(dot(R, L1), 0.0), k) + 0.7 * pow(max(dot(R, L2), 0.0), k) + 0.5 * pow(max(dot(R, L3), 0.0), k); }
// (far off: dimmer, greyer, as out of the field's best light. Far against where we look, not against the eye: so
// it is the same field come close or drawn back, not one that goes dark as we pull away)
uniform float uFocusD;
float fade(float d){ return exp(-max(d / max(uFocusD, 0.002) - 1.4, 0.0) * 1.1); }
vec3 depthCue(vec3 c, float d){ float k = fade(d); float l = dot(c, vec3(0.3, 0.55, 0.15)); return mix(vec3(l), c, 0.4 + 0.6 * k) * k; }`;

// (the floor: a grid round where we look, fine in the middle and coarser out, its height from the waves)
const FLOOR_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uVP; uniform vec4 uWaves[4]; uniform vec3 uPatch;
out vec3 vP; out vec3 vN; out vec3 vR; flat out float vBlob;
void main(){
  vec2 u = aPos.xz, a = abs(u);
  vec2 q = uPatch.xy + sign(u) * (a * 0.2 + a * a * a * 0.8) * uPatch.z;
  float y = 0.0, fx = 0.0, fz = 0.0;
  for (int k = 0; k < 4; k++) { vec4 w = uWaves[k]; float ph = w.x * q.x + w.y * q.y + w.w; y += w.z * sin(ph); float c = w.z * cos(ph); fx += c * w.x; fz += c * w.y; }
  vP = vec3(q.x, y, q.y); vN = normalize(vec3(-fx, 1.0, -fz)); vR = vP; vBlob = 0.0;
  gl_Position = uVP * vec4(vP, 1.0);
}`;

const MESH_VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec3 aRest;
uniform mat4 uVP; uniform int uPer;
out vec3 vP; out vec3 vN; out vec3 vR; flat out float vBlob;
void main(){ vP = aPos; vN = aNrm; vR = aRest; vBlob = float(gl_VertexID / max(uPer, 1)); gl_Position = uVP * vec4(aPos, 1.0); }`;

const HEAD = `#version 300 es
precision highp float;
${NOISE}
${LIGHT}
uniform vec3 uEye; uniform float uTime; uniform float uSize;
uniform bool uMaterial; uniform bool uRefine; uniform vec3 uFoot; uniform float uBodyDepth;
in vec3 vP; in vec3 vN; in vec3 vR; flat in float vBlob;
out vec4 o;`;

// Keep the first study available at ?study=1 for direct comparisons.
const firstStudy = typeof location !== 'undefined' && new URLSearchParams(location.search).get('study') === '1';
const study = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('study');
const detailed = !firstStudy && study !== '2';
const optical = detailed && study !== '3';
const material = optical && study !== '4';
export const macroLook = material && study !== '5';
const floorDivisions = macroLook ? 112 : 240;
// The liquid mesh already has a smooth rest surface. Preserve its new folds and
// narrow reaches; the old spiny body retains its original rounding.
const expressive = macroLook && typeof location !== 'undefined' && !new URLSearchParams(location.search).has('jelly');

// RG holds the exit depth, BA the entry depth. Both are linear distances
// along the camera axis. Convert their difference to distance along the ray.
const ENTRY = `
uniform bool uOptical;
uniform sampler2D uShell;
uniform vec2 uViewport;
uniform float uSpan;
float throughSkin(float axial, float rayScale, float size) {
  vec2 ba = texture(uShell, gl_FragCoord.xy/uViewport).ba;
  float entry = (ba.x + ba.y/255.0)*uSpan;
  if (entry <= 0.0) return -1.0;
  return clamp((axial-entry)*rayScale/size,0.0,0.15);
}`;
const FLOOR_FS = `${HEAD}
// (its detritus at a scale: the floor of a world 3^l the size, with its own seed)
vec3 detritus(vec2 q, float near, float l){
  vec3 o = vec3(l * 17.3, 0.0, -l * 9.1);
  float sand = smoothstep(0.93, 1.0, vnoise(vec3(q * 240.0, 0.0) + o)) * near;
  float patchy = smoothstep(0.55, 0.85, fbm(vec3(q * 7.0, 1.0) + o));
  float grit = vnoise(vec3(q * 110.0, 3.0) + o);
  float fibre = smoothstep(0.985, 1.0, 1.0 - abs(vnoise(vec3(q * 18.0, 5.0) + o) - 0.5) * 2.0) * near;
  // Fine sediment stays in world coordinates. Fade detail before it aliases at grazing angles.
  vec3 fines = vec3(0.0);
  if (uRefine) {
    float bed = smoothstep(0.35,0.72,vnoise(vec3(q*13.0,2.0)+o));
    float resolved = 1.0-smoothstep(0.25,1.15,length(fwidth(q))*390.0);
    vec2 tilted = mat2(0.8,0.6,-0.6,0.8)*q;
    float fleck = 0.65*vnoise(vec3(tilted*390.0,9.0)+o) + 0.35*vnoise(vec3(q*710.0,2.0)+o);
    float gritLight = mix(0.065, smoothstep(0.53,0.88,fleck), resolved);
    fines = bed * near * (vec3(0.09,0.08,0.065)*grit + vec3(0.44,0.42,0.40)*gritLight*(0.28+grit*grit));
  }
  return fines + vec3(0.55, 0.45, 0.25) * patchy * (0.04 + 0.45 * grit * grit * grit) + vec3(0.75, 0.8, 0.85) * sand * 0.3 + vec3(0.5, 0.55, 0.35) * fibre * 0.08;
}
void main(){
  vec3 N = normalize(vN); float d = length(uEye - vP), sz = max(uSize, 1e-3), near = 1.0 - smoothstep(0.25, 1.6, d / sz);
  float slope = 1.0 - N.y;
  // (smaller than the world's own size, the detritus of the finer worlds about it, blended between the two nearest)
  float L = min(0.0, log(sz) / log(3.0)), l0 = floor(L), f = L - l0;
  vec3 det = mix(detritus(vP.xz / pow(3.0, l0), near, l0), detritus(vP.xz / pow(3.0, l0 + 1.0), near, l0 + 1.0), f);
  vec3 c = vec3(0.010, 0.012, 0.016) + vec3(0.45, 0.52, 0.6) * slope * 2.2 + det;
  // A soft occlusion footprint. Vertical separation fades it as the body lifts.
  if (uRefine) {
    vec3 gap = (vP-uFoot)/sz;
    gap.y *= 2.4;
    c *= 1.0-0.85*exp(-dot(gap,gap)*510.0);
  }
  o = vec4(depthCue(c, d), 1.0);
}`;

const GRAIN_VS = `#version 300 es
${NOISE}
in vec3 aPos; in vec4 aInst;
uniform mat4 uVP;
out vec3 vP; out vec3 vN; out vec3 vR; flat out float vBlob; flat out float vRad;
float disp(vec3 n, float s){ return 1.0 + 0.16 * (vnoise(n * 2.1 + s) - 0.5) + 0.07 * (vnoise(n * 6.3 + s * 1.7) - 0.5); }
void main(){
  float s = h13(aInst.xyz * 17.0 + 0.5) * 100.0;
  vec3 n = normalize(aPos);
  vec3 t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t2 = cross(n, t1);
  vec3 a = normalize(n + t1 * 0.04), b = normalize(n + t2 * 0.04);
  vec3 p0 = n * disp(n, s), p1 = a * disp(a, s), p2 = b * disp(b, s);
  vec3 N = normalize(cross(p1 - p0, p2 - p0)); vN = dot(N, n) < 0.0 ? -N : N;
  // Negative radii mark embedded sediment. Break up its profile without altering collision grains.
  vec3 axes = aInst.w < 0.0 ? vec3(0.68+0.51*fract(s),0.43+0.45*fract(s*3.1),0.74+0.36*fract(s*7.7)) : vec3(1.0);
  vN = normalize(vN / axes);
  vec3 p = aInst.xyz + p0 * axes * abs(aInst.w); vP = p; vR = p0 * 0.05; vBlob = s; vRad = aInst.w;  // (its markings sized to it: every grain as detailed at its own scale)
  gl_Position = uVP * vec4(p, 1.0);
}`;

const GRAIN_FS = `${HEAD}
flat in float vRad;
void main(){
  vec3 N = normalize(vN), V = normalize(uEye - vP); float d = length(uEye - vP);
  float f = abs(dot(N, V)), rim = 1.0 - f, type = fract(vBlob * 0.61803);
  vec3 c;
  if (type < 0.4) {
    // glassy mineral: dark through the middle, its edge and its fractures bright, glints
    float crack = smoothstep(0.035, 0.0, abs(vnoise(vR * 38.0 + vBlob) - 0.5)) * (0.4 + 0.6 * vnoise(vR * 9.0));
    float incl = smoothstep(0.86, 0.95, vnoise(vR * 70.0 + 3.0));
    c = vec3(0.62, 0.7, 0.8) * (0.015 + 1.3 * pow(rim, 3.0) + 0.35 * crack + 0.25 * incl) + vec3(1.0) * glint(N, V, 90.0) * 0.8;
  } else if (type < 0.78) {
    // sediment: warm, granular, matt, lit where it faces the ring
    float g = fbm(vR * 120.0), sp = smoothstep(0.78, 0.95, vnoise(vR * 260.0 + vBlob));
    vec3 base = mix(vec3(0.33, 0.26, 0.14), vec3(0.72, 0.62, 0.4), g);
    float lit = 0.04 + 0.35 * max(dot(N, L1), 0.0) + 0.2 * max(dot(N, L2), 0.0);
    c = base * (lit * (0.5 + g) + 0.55 * pow(rim, 2.5)) + vec3(0.9, 0.85, 0.7) * sp * 0.4;
  } else {
    // milky silt: soft, translucent, a halo
    float m = fbm(vR * 60.0);
    c = vec3(0.55, 0.6, 0.66) * (0.06 + 0.12 * m + 0.8 * pow(rim, 2.0)) + vec3(1.0) * glint(N, V, 40.0) * 0.15;
  }
  // (silt far smaller than the body: quieter, a speck in the ground and not a jewel; what's its size or bigger, full)
  if (vRad < 0.0) {
    // A broken facet catches the same oblique key as the membrane.
    vec3 facet = normalize(mix(N,normalize(cross(dFdx(vP),dFdy(vP))),uMaterial ? 0.32 : 0.68));
    float light = max(dot(facet,L1),0.0);
    c = c * (0.28+0.65*light) + vec3(0.17,0.15,0.13)*light*light
        + vec3(0.95,0.91,0.86)*glint(facet,V,42.0)*0.76;
    if (uMaterial) {
      float mineral = fbm(vR*125.0+vBlob);
      float warm = fract(vBlob*0.38197);
      vec3 tint = mix(vec3(0.51,0.57,0.61),vec3(0.78,0.53,0.29),warm);
      float flecks = vnoise(vR*430.0+vBlob);
      c = c*(0.48+0.54*mineral) + tint*(0.09+0.55*light)*mineral
        + vec3(0.92,0.84,0.72)*smoothstep(0.77,0.98,flecks)*light;
      c *= 0.42+0.58*smoothstep(-0.2,0.55,N.y);
    }
  } else c *= mix(0.3, 1.0, smoothstep(0.15, 0.6, vRad / (0.05 * uSize)));
  o = vec4(depthCue(c, d), 1.0);
}`;

const FOOD_FS = `${HEAD}
void main(){
  vec3 N = normalize(vN), V = normalize(uEye - vP); float d = length(uEye - vP);
  float rim = 1.0 - abs(dot(N, V));
  // living food, unlike any grain: a clear green cell packed with chloroplasts (bright discs of a vivid green), a
  // pale halo, and a slow glow that breathes, so it reads as alive against the warm sediment and the glassy mineral
  vec3 q = vR * 260.0; vec3 cell = floor(q), f = fract(q) - 0.5;
  float pl = 0.0;
  for (int k = 0; k < 2; k++) { vec3 o = vec3(h13(cell + float(k) * 7.0), h13(cell + 3.1 + float(k)), h13(cell + 5.7 - float(k))) - 0.5; pl = max(pl, smoothstep(0.32, 0.12, length(f - o * 0.5))); }
  float breathe = 0.75 + 0.25 * sin(uTime * 1.7 + vBlob * 0.0 + dot(vP, vec3(31.0, 17.0, 23.0)));
  vec3 chl = vec3(0.25, 0.95, 0.35) * pl * (0.35 + 0.5 * max(dot(N, L1), 0.0) + 0.4 * rim);
  vec3 wall = vec3(0.65, 1.0, 0.7) * pow(rim, 3.0) * 1.4;
  vec3 glow = vec3(0.12, 0.45, 0.16) * breathe * (0.35 + 0.65 * fbm(vR * 90.0));
  vec3 c = chl + wall + glow + vec3(1.0) * glint(N, V, 80.0) * 0.35;
  // (its glow carries further than the field's falloff: food can be spotted from afar)
  float k = fade(d);
  o = vec4(c * (0.35 + 0.65 * k) + glow * 0.5 * (1.0 - k), 1.0);
}`;

// (inside the creature: premultiplied colour, blended over what's behind)
const ORGAN_FS = `${HEAD}
${ENTRY}
uniform int uKind;
void main(){
  vec3 N = normalize(vN), V = normalize(uEye - vP); float d = length(uEye - vP);
  float f = abs(dot(N, V)), rim = 1.0 - f;
  vec3 c; float a;
  if (uKind == 0) {
    // the nucleus: a pale soft mass, its chromatin mottled, its boundary double
    float chrom = fbm(vR * 420.0), coarse = fbm(vR * 120.0 + 4.0);
    float edge = pow(rim, 3.0), band = smoothstep(0.5, 0.6, rim) * (1.0 - smoothstep(0.62, 0.72, rim));
    c = vec3(0.8, 0.77, 0.68) * (0.06 + 0.22 * chrom * coarse + 0.7 * edge + 0.35 * band) + vec3(1.0) * glint(N, V, 50.0) * 0.12;
    a = clamp(0.18 + 0.3 * chrom * coarse + 0.5 * edge, 0.0, 0.85);
  } else if (uKind == 1) {
    // inclusions: olive, amber, pale green; a few clear
    float k = fract(sin(vBlob * 91.7 + 3.1) * 4375.85);
    float gr = fbm(vR * 900.0);
    if (k > 0.82) { c = vec3(0.85, 0.9, 0.95) * (pow(rim, 3.0) * 1.2 + 0.02); a = pow(rim, 3.0) * 0.8 + 0.04; }
    else {
      vec3 t = k < 0.35 ? vec3(0.42, 0.46, 0.12) : k < 0.62 ? vec3(0.78, 0.56, 0.16) : vec3(0.45, 0.66, 0.28);
      c = t * (0.25 + 0.6 * gr + 0.9 * pow(rim, 2.0)) + vec3(1.0) * glint(N, V, 70.0) * 0.3;
      a = 0.85;
    }
  } else {
    // vacuoles: clear, a bright thin boundary, a faint structure inside
    float s = fbm(vR * 300.0);
    float ring = pow(rim, 5.0);
    c = vec3(0.9, 0.93, 0.96) * (ring * 1.4 + 0.025 + 0.05 * s) + vec3(1.0) * glint(N, V, 120.0) * 0.6;
    a = clamp(ring * 0.9 + 0.06, 0.0, 1.0);
  }
  float key = max(dot(N,L1),0.0);
  if (uKind == 0) {
    a = 0.82;
    if (!uRefine) c = vec3(.78,.32,.055)*(.16+.52*key+.14*fbm(vR*420.0)) + vec3(.55)*glint(N,V,75.0);
  }
  else c *= .12+.34*key;
  if (uRefine) {
    // Camera-relative depth within the moving body, independent of camera follow lag.
    float small = smoothstep(0.42,0.95,uFocusD/uSize);
    float farSide = smoothstep(-0.048,0.048,(d-uBodyDepth)/uSize);
    if (uKind == 0) {
      float amber = 0.12 + 0.47*key + 0.17*fbm(vR*420.0) + 0.13*pow(rim,3.0);
      c = vec3(0.92,0.45,0.095)*amber + vec3(0.86)*glint(N,V,80.0);
    } else if (uKind == 1) c *= 1.38;
    if (uOptical) {
      float axial = 1.0/gl_FragCoord.w;
      float path = throughSkin(axial,d/axial,uSize);
      if (path < 0.0) discard;
      // A thin, stretched lobe transmits more detail than the thick middle.
      vec3 transmission = exp(-vec3(15.0,12.5,10.0)*path);
      if (uKind == 0) {
        float core = fbm(vR*230.0);
        float shoulder = pow(max(dot(N,normalize(L1+V)),0.0),18.0);
        c = vec3(0.96,0.42,0.085)*(0.08+0.68*key)*(0.46+core)
          + vec3(0.9,0.78,0.59)*shoulder*0.25 + vec3(0.78)*glint(N,V,100.0);
      }
      if (uMaterial) {
        // Warm light transmitted through the inclusion collects opposite the key.
        float lower = pow(max(dot(N,normalize(V-L1)),0.0),5.0);
        float fleck = vnoise(vR*680.0);
        if (uKind == 0) {
          float pigment = 0.55 + 0.45*fbm(vR*165.0);
          c = vec3(0.90,0.32,0.035)*pigment*(0.15+0.38*key+0.79*lower)
            + vec3(1.0,0.68,0.26)*lower*smoothstep(0.64,0.94,fleck)*0.45
            + vec3(1.0,0.91,0.77)*glint(N,V,155.0)*0.85;
          a = 0.93;
        } else if (uKind == 1) {
          float id = fract(vBlob*0.61803399+0.19);
          vec3 tint = id < 0.27 ? vec3(0.99,0.53,0.10) :
                      id < 0.70 ? vec3(0.48,0.57,0.17) : vec3(0.43,0.36,0.27);
          c = tint*(0.09+0.38*key+0.42*lower)*(0.6+0.55*fleck)
            + vec3(0.85)*glint(N,V,115.0)*0.6;
          a = mix(0.45,0.87,id);
        } else {
          c *= 0.52;
          c += vec3(0.68,0.77,0.81)*glint(N,V,140.0)*0.55;
        }
      }
      c *= (1.64 + 0.45*small)*transmission;
    } else c *= (1.0 + 0.38*small) * mix(vec3(1.22),vec3(0.49,0.54,0.59),farSide);
  }
  c = depthCue(c, d);
  o = vec4(c, a);
}`;

const THICK_FS = `#version 300 es
precision highp float;
uniform vec3 uEye; uniform vec3 uFwd; uniform float uRange;
in vec3 vP; in vec3 vN; in vec3 vR; flat in float vBlob;
out vec4 o;
void main(){ float z = clamp(dot(vP - uEye, uFwd) / uRange, 0.0, 0.99998) * 255.0; o = vec2(floor(z) / 255.0, fract(z)).xyxy; }`;

const SKIN_FS = `${HEAD}
uniform bool uOptical; uniform sampler2D uThick; uniform vec2 uRes; uniform vec3 uFwd; uniform float uRange; uniform int uBack;
void main(){
  vec3 N = normalize(vN), V = normalize(uEye - vP); float d = length(uEye - vP);
  float f = abs(dot(N, V)), rim = 1.0 - f;
  // the membrane: thin, neutral, its edge fringed (a little dispersion), lit unevenly
  float irr = 0.55 + 0.9 * vnoise(vR * 140.0);
  vec3 edge = vec3(pow(rim, 4.4), pow(rim, 5.0), pow(rim, 5.7)) * irr;
  // Retain a faint return along the underside, with a broad bright shoulder.
  edge *= uRefine ? 0.29 + 1.18*pow(max(dot(N,L1),0.0),2.0) + 0.21*max(N.y,0.0)
                  : 0.12 + 1.4 * pow(max(dot(N,L1),0.0),2.0);
  if (uRefine) edge *= 1.0 + 0.45*smoothstep(0.42,0.95,uFocusD/uSize);
  float gl = glint(N, V, 110.0) * (0.4 + 0.8 * vnoise(vR * 60.0));
  if (uOptical) {
    // Uneven silver shoulder above the clear membrane, strongest on the lit side.
    float shoulder = pow(max(0.0,dot(N,normalize(L1+vec3(0.0,0.8,0.0)))),2.0);
    edge *= 0.82 + 0.48*shoulder;
    edge += vec3(0.76,0.79,0.83)*0.48*shoulder*pow(rim,1.85)*irr;
  }
  if (uMaterial) {
    // The inner reflection follows the same folds as the outer rim.
    // Limit the second line to close views and soften it at subpixel widths.
    float closeUp = 1.0-smoothstep(0.38,0.90,uFocusD/uSize);
    float band = 0.29+0.10*(irr-1.0);
    float width = 0.035+fwidth(f);
    float inner = 1.0-smoothstep(0.0,width,abs(f-band));
    float key = max(dot(N,L1),0.0);
    edge *= 0.68+0.32*f;
    edge += vec3(0.88,0.85,0.78)*inner*closeUp*(0.045+0.18*key)*irr;
    gl *= 0.75+0.55*irr;
  }
  if (uBack == 1) { vec3 c = depthCue(edge * vec3(0.55, 0.62, 0.7) * 0.5, d); o = vec4(c, max(c.b, 0.0) * 0.5); return; }
  // the cytoplasm: light lost along its thickness, scattered towards us by its grain
  vec2 b = texture(uThick, gl_FragCoord.xy / uRes).rg;
  float back = (b.r * 255.0 + b.g) / 255.0 * uRange, front = dot(vP - uEye, uFwd);
  float t = clamp((back - front) / max(uSize, 1e-3), 0.0, 0.12);
  float dens = 0.55 + 0.9 * fbm(vR * 55.0), fine = vnoise(vR * 380.0);
  vec3 T = exp(-vec3(19.0, 16.0, 13.0) * dens * t);
  vec3 scatter = vec3(0.6, 0.68, 0.76) * (1.0 - T) * (0.5 + 0.7 * fine) + vec3(0.02, 0.025, 0.03);
  vec3 c = scatter * (uRefine ? vec3(.35,.34,.33) : vec3(.45,.41,.38)) + edge * vec3(0.85, 0.92, 1.0) * 1.35 + vec3(1.0) * gl * 0.6;
  if (uOptical) c -= scatter*vec3(0.10,0.09,0.08);
  if (uMaterial) {
    // Rest coordinates keep the mottling attached as the body rolls.
    // Thin tips clear first. Leave windows through denser regions.
    float cloud = smoothstep(0.28,0.78,fbm(vR*42.0+vec3(2.1,0.7,4.2)));
    float resolved = 1.0-smoothstep(0.3,1.4,length(fwidth(vR))*680.0);
    float dust = mix(0.5,vnoise(vR*680.0),resolved);
    float column = 1.0-exp(-t*(6.0+18.0*cloud));
    float key = max(dot(N,L1),0.0);
    c -= scatter*vec3(0.16,0.15,0.15);
    c += mix(vec3(0.18,0.19,0.19),vec3(0.49,0.40,0.29),cloud)
      * column*(0.28+0.41*key+0.27*fine+0.23*dust);
    c += vec3(0.58,0.47,0.31)*column*cloud*smoothstep(0.77,0.96,dust);
  }
  c = depthCue(c, d);
  // (it scatters light rather than hiding what's inside: little alpha, much added light)
  float a = clamp(0.22 * (1.0 - T.g) + 0.7 * edge.g + gl * 0.3, 0.0, 0.6);
  o = vec4(c, a);
}`;

const POINT_VS = `#version 300 es
in vec3 aPos; in vec4 aG;
uniform mat4 uVP; uniform vec3 uEye; uniform float uPx; uniform float uGain; uniform float uFocus; uniform float uFocusD; uniform float uBlur; uniform vec3 uAt; uniform vec3 uBox; uniform float uTime; uniform highp int uWrap; uniform float uSize;
out vec4 vG; out float vRing; out float vSize;
void main(){
  vec3 p = aPos;
  if (uWrap == 1) {
    // (the water's motes: a box of them round where we look, wrapped, drifting)
    vec3 drift = vec3(sin(uTime * 0.07 + aG.z * 6.0), cos(uTime * 0.05 + aG.z * 9.0) * 0.5, cos(uTime * 0.06 + aG.z * 4.0)) * 0.03;
    p = uAt + mod(p * uSize + drift * uSize - uAt + 0.5 * uBox, uBox) - 0.5 * uBox;
  }
  gl_Position = uVP * vec4(p, 1.0);
  float dist = length(p - uEye), s = aG.x * uSize * uPx / dist;
  // (away from the plane in focus a point spreads into a dim disc)
  float coc = uBlur * abs(dist - uFocus) / dist * uPx * 0.012 * uSize;
  float px = max(s, coc);
  vSize = px; vRing = coc > s ? clamp((coc - s) / 6.0, 0.0, 1.0) : 0.0;
  vG = aG; vG.y *= uGain * min(1.0, s * s) * min(1.0, (s * s + 1.0) / (px * px + 1.0)) * exp(-max(dist / max(uFocusD, 0.05) - 1.4, 0.0) * 1.1);
  gl_PointSize = clamp(px, 1.0, 64.0);
}`;
const POINT_FS = `#version 300 es
precision highp float;
${ENTRY}
uniform float uSize; uniform highp int uWrap;
in vec4 vG; in float vRing; in float vSize; out vec4 o;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  float rr = sqrt(r);
  float dot0 = pow(1.0 - r, 2.0);
  // (a large granule, or a blurred one: a refracting ring, dim inside)
  float ring = smoothstep(0.62, 0.86, rr) * (1.0 - smoothstep(0.86, 1.0, rr)) + 0.12 * (1.0 - rr);
  float k = max(vRing, vG.w);
  float i = mix(dot0, ring, k) * vG.y;
  vec3 col = vG.z < 0.55 ? vec3(0.92, 0.95, 1.0) : vG.z < 0.82 ? vec3(0.95, 0.85, 0.6) : vec3(0.6, 0.72, 0.35);
  if (uOptical && uWrap == 0) {
    float path = throughSkin(1.0/gl_FragCoord.w,1.0,uSize);
    if (path < 0.0) discard;
    i *= 1.45*exp(-17.0*path);
  }
  o = vec4(col * i, 0.0);
}`;
// (the wild things: instanced spheres, a few to a critter; kind, phase, glow and alpha a sphere)
const CRITTER_VS = `#version 300 es
${NOISE}
in vec3 aPos; in vec4 aInst; in vec4 aG;
uniform mat4 uVP; uniform float uTime;
out vec3 vP; out vec3 vN; out vec3 vR; flat out float vBlob; flat out vec4 vG;
void main(){
  vec3 n = normalize(aPos);
  float wob = aG.x > 0.5 && abs(aG.x - 2.0) > 0.5 ? 1.0 + (aG.x > 2.5 ? 0.35 : 0.16) * (vnoise(n * 3.0 + aG.y) - 0.5) : 1.0 + 0.07 * sin(dot(n, vec3(5.0, 7.0, 3.0)) + uTime * 3.0 + aG.y);
  if (abs(aG.x - 2.0) < 0.5) {
    // a phage: a spiked mine, turning; its spikes reach out further while it holds on
    float a = uTime * (1.2 + 0.4 * sin(aG.y)) + aG.y, ca = cos(a), sa = sin(a);
    vec3 m = vec3(ca * n.x + sa * n.z, n.y, -sa * n.x + ca * n.z);
    float sp = max(0.0, sin(m.x * 6.0 + 1.3) * sin(m.y * 6.0 + 0.4) * sin(m.z * 6.0 + 2.1));
    wob = 0.75 + (1.5 + 0.8 * step(0.5, aG.z)) * pow(sp, 2.5);
  }
  if (aG.x > 5.5) wob = 1.0 + 0.45 * (vnoise(n * 2.5 + aG.y) - 0.5);
  vec3 p = aInst.xyz + n * aInst.w * wob;
  vP = p; vN = n; vR = n * aInst.w; vBlob = aG.y; vG = aG;
  gl_Position = uVP * vec4(p, 1.0);
}`;
// (their soft bodies: a mesh a body, each point with its place on the body and its look)
const SOFT_VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec3 aRest; in vec4 aG;
uniform mat4 uVP;
out vec3 vP; out vec3 vN; out vec3 vR; flat out float vBlob; flat out vec4 vG;
void main(){ vP = aPos; vN = aNrm; vR = aRest; vBlob = aG.y; vG = aG; gl_Position = uVP * vec4(aPos, 1.0); }`;
const CRITTER_FS = `${HEAD}
flat in vec4 vG;
void main(){
  vec3 N = normalize(vN), V = normalize(uEye - vP); float d = length(uEye - vP), rim = 1.0 - abs(dot(N, V));
  int k = int(vG.x + 0.5); float glow = vG.z; vec3 c; float a;
  if (k == 0) {
    // prey: a clear ciliate, its fringe of cilia shimmering round its edge
    float cil = 0.5 + 0.5 * sin(atan(N.z, N.x) * 26.0 + uTime * 24.0 + vG.y * 3.0);
    float gr = vnoise(vR * 900.0 + vG.y);
    // (and a body, not a bubble: a faint teal cytoplasm with its granules and a pale nucleus showing through, so it
    // reads as alive among the glassy grains, which are rim and nothing else)
    float f = 1.0 - rim, body = smoothstep(0.0, 0.6, f), nuc = smoothstep(0.82, 0.95, f) * (0.6 + 0.4 * vnoise(vR * 400.0 + vG.y));
    vec3 cyto = vec3(0.3, 0.7, 0.62) * (0.16 + 0.35 * gr) * body + vec3(0.85, 0.95, 0.8) * nuc * 0.3;
    c = vec3(0.7, 0.92, 1.0) * pow(rim, 2.5) * (0.9 + 1.1 * cil) + cyto + vec3(1.0) * glint(N, V, 90.0) * 0.4;
    c += vec3(0.3, 0.75, 0.8) * glow * 0.5 * pow(rim, 2.0);
    a = clamp(0.3 + 0.25 * gr * body + 0.5 * pow(rim, 2.5), 0.0, 0.85);
  } else if (k == 1) {
    // predator: dense, amber and rust, a darker core, a ridged edge; red when it lunges, dim when stunned
    float m = fbm(vR * 300.0 + vG.y), ridge = smoothstep(0.55, 0.75, vnoise(vR * 500.0 + vG.y));
    vec3 base = mix(vec3(0.35, 0.12, 0.04), vec3(0.85, 0.45, 0.12), m);
    float lit = 0.08 + 0.45 * max(dot(N, L1), 0.0) + 0.25 * max(dot(N, L2), 0.0);
    c = base * (lit + 1.1 * pow(rim, 2.0)) + vec3(1.0, 0.6, 0.3) * ridge * pow(rim, 1.5) * 0.5 + vec3(1.0) * glint(N, V, 60.0) * 0.3;
    if (glow > 0.5) c += vec3(1.0, 0.25, 0.1) * (0.5 + 0.4 * sin(uTime * 30.0)) * 0.6;
    if (glow < -0.5) c *= 0.35 + 0.15 * sin(uTime * 4.0);
    a = 0.9;
  } else if (k == 5) {
    // a rival amoeba: the creature's kin, smaller and cooler; a clear grey-blue membrane, granular inside, a pale nucleus
    float gr = fbm(vR * 260.0 + vG.y), fine = vnoise(vR * 900.0);
    float nuc = smoothstep(0.45, 0.2, length(vR / max(length(vR), 1e-4) * 0.0 + vR * 40.0 - vec3(0.15, 0.1, 0.0)));
    c = vec3(0.6, 0.72, 0.85) * (pow(rim, 3.5) * 1.3 + 0.04 + 0.18 * gr * fine) + vec3(0.85, 0.82, 0.7) * nuc * 0.12 + vec3(1.0) * glint(N, V, 100.0) * 0.4;
    a = clamp(0.12 + 0.25 * gr + 0.6 * pow(rim, 3.5), 0.0, 0.7);
  } else if (k == 3) {
    // grit: sediment, warm and granular like the floor's grains; large pieces a little glassy
    float g = fbm(vR * 900.0 + vG.y), big = smoothstep(0.006, 0.009, length(vR));
    vec3 base = mix(vec3(0.33, 0.26, 0.14), vec3(0.75, 0.66, 0.45), g);
    float lit = 0.06 + 0.4 * max(dot(N, L1), 0.0) + 0.2 * max(dot(N, L2), 0.0);
    c = base * (lit * (0.6 + g) + 0.6 * pow(rim, 2.5)) + vec3(0.7, 0.8, 0.9) * big * pow(rim, 3.0) * 0.8 + vec3(1.0) * glint(N, V, 70.0) * (0.1 + 0.4 * big);
    a = 1.0;
  } else if (k == 4) {
    // organic scraps: soft, brownish olive, translucent at the edge, no glow (food glows; scraps don't)
    float m = fbm(vR * 700.0 + vG.y);
    c = mix(vec3(0.28, 0.22, 0.1), vec3(0.45, 0.42, 0.18), m) * (0.12 + 0.3 * max(dot(N, L1), 0.0) + 0.7 * pow(rim, 2.0));
    a = 0.85;
  } else if (k == 7) {
    // a button: a soft cell of the same glass as the creature, a bright membrane, granular inside, a warm glow when
    // touched or chosen; drawn over the scene, in its own space (no depth cue)
    float gr = fbm(vR * 9.0 + vG.y), fine = vnoise(vR * 40.0 + vG.y);
    vec3 mem = vec3(0.78, 0.9, 1.0) * (pow(rim, 2.4) * 1.6 + 0.03 + 0.12 * gr * fine);
    mem += vec3(1.0, 0.72, 0.35) * glow * (0.25 + 0.5 * (1.0 - rim)) + vec3(1.0) * glint(N, V, 40.0) * 0.5;
    float aa = clamp(0.05 + 0.08 * gr + 0.75 * pow(rim, 2.4) + 0.25 * glow, 0.0, 0.9) * vG.w;
    o = vec4(mem * vG.w, aa);
    return;
  } else if (k == 6) {
    // where a phage holds on to the creature: a dark, spreading stain, veined, throbbing as it drains it
    float v = vnoise(vR * 260.0 + vG.y), vein = smoothstep(0.42, 0.5, v) * smoothstep(0.58, 0.5, v);
    float th = 0.75 + 0.25 * sin(uTime * 6.0 + vG.y);
    c = vec3(0.10, 0.0, 0.06) + vec3(0.9, 0.05, 0.35) * vein * th * 0.8 + vec3(0.5, 0.0, 0.25) * pow(rim, 2.0) * 0.4;
    a = (0.55 + 0.3 * vein) * th;
  } else {
    // phage: a hostile thing, a spiked mine, hot magenta with a white-hot rim; holding on, it throbs hard and flares
    float hot = pow(rim, 1.5);
    c = mix(vec3(0.75, 0.05, 0.4), vec3(1.0, 0.85, 0.95), hot) * (0.6 + 1.6 * hot) + vec3(1.0) * glint(N, V, 20.0) * 1.5;
    if (glow > 0.5) c *= 1.2 + 0.9 * max(0.0, sin(uTime * 14.0 + vG.y));
    a = 0.85;
  }
  c = depthCue(c, d);
  o = vec4(c * vG.w, a * vG.w * ${macroLook ? 'fade(d)' : '1.0'});
}`;
const LINE_VS = `#version 300 es
in vec3 aPos; uniform mat4 uVP; out float vD; uniform vec3 uEye;
void main(){ gl_Position = uVP * vec4(aPos, 1.0); vD = length(aPos - uEye); }`;
const LINE_FS = `#version 300 es
precision highp float; in float vD; out vec4 o; uniform float uFocusD;
void main(){ o = vec4(vec3(0.55, 0.6, 0.38) * 0.35 * exp(-max(vD / max(uFocusD, 0.002) - 1.4, 0.0) * 1.1), 0.0); }`;

// ─── the renderer ─────────────────────────────────────────────────────────────────────────────────────────────
// (words over it all: quads in clip space, from a canvas of text; aRest carries u, v and opacity)
const LABEL_VS = `#version 300 es
in vec3 aPos; in vec3 aRest; out vec3 vT;
void main(){ vT = aRest; gl_Position = vec4(aPos.xy, 0.0, 1.0); }`;
const LABEL_FS = `#version 300 es
precision highp float;
uniform sampler2D uText; in vec3 vT; out vec4 o;
void main(){ vec4 t = texture(uText, vT.xy); o = t * vT.z; }`;

/** a layer drawn over the scene in its own space: soft bodies (the menu's buttons) and words */
export interface Overlay {
  /** its view: projection and eye */
  vp: Float32Array; eye: number[];
  /** the bodies, as the critters' soft bodies are given (points, rest places, looks, triangles), and how many in use */
  bodies: { softPos: Float32Array; softRest: Float32Array; softLook: Float32Array; softTris: Uint32Array; softCount: number; softMax: number } | null;
  /** the words: a canvas of them (premultiplied), redrawn when `version` changes; quads, six vertices each (x, y in clip; u, v, opacity) */
  text: HTMLCanvasElement | null; version: number; quads: Float32Array; nQuads: number;
}

interface Prog { p: WebGLProgram; u: (k: string) => WebGLUniformLocation | null }
interface Vao { vao: WebGLVertexArrayObject; count: number; buf: Record<string, WebGLBuffer>; instances?: number; mode?: number }

export class Darkfield {
  private progs: Record<string, Prog> = {};
  private floor!: Vao; private grains!: Vao; private grainsFar!: Vao; private bed!: Vao; private bedKey = ""; private viewKey = ''; private patch = [0, 0, 1]; private food!: Vao; private nuc!: Vao; private bod!: Vao; private vac!: Vao; private skin!: Vao;
  private gran!: Vao; private motes!: Vao; private fibres!: Vao; private crit: Vao | null = null; private soft: Vao | null = null; private softN: Float32Array | null = null;
  private fbo: WebGLFramebuffer | null = null; private tex: WebGLTexture | null = null; private rb: WebGLRenderbuffer | null = null; private fw = 0; private fh = 0;
  private skinS: Float32Array; private skinN: Float32Array; private skinTmp: Float32Array; private skinNbr: Int32Array; private skinNbrStart: Int32Array;
  private nucP: Float32Array; private nucN: Float32Array; private bodP: Float32Array; private bodN: Float32Array; private vacP: Float32Array; private vacN: Float32Array; private foodN: Float32Array;
  private vacE: Embedded;
  private granTet: Uint32Array; private granW: Float32Array; private granP: Float32Array;
  private bodPer: number;
  private sand: WebGLTexture | null = null;
  private habitat: WebGLTexture | null = null;
  private loose: Vao | null = null;

  constructor(private gl: WebGL2RenderingContext, private s: DarkScene, quality = 1) {
    const { creature: c, world } = s, T = c.mesh.tets, rest = c.mesh.rest;
    const surface = HEAD + macro.illumination;
    for (const [k, vs, fs] of [
      ['floor', FLOOR_VS, macroLook ? surface + macro.soil : FLOOR_FS],
      ['grain', macroLook ? '#version 300 es\n' + NOISE + macro.grainVertex : GRAIN_VS, macroLook ? surface + macro.stone : GRAIN_FS],
      ['organ', MESH_VS, macroLook ? surface + ENTRY + macro.organ : ORGAN_FS],
      ['skin', MESH_VS, macroLook ? surface + macro.membrane : SKIN_FS],
      ['point', POINT_VS, macroLook ? '#version 300 es\nprecision highp float;\nout vec4 o;\n' + ENTRY + macro.particles : POINT_FS],
      ['thick', MESH_VS, THICK_FS], ['food', MESH_VS, macroLook ? surface + macro.food : FOOD_FS], ['line', LINE_VS, LINE_FS],
      ['critter', CRITTER_VS, CRITTER_FS], ['soft', SOFT_VS, CRITTER_FS], ['label', LABEL_VS, LABEL_FS],
    ]) this.progs[k] = this.program(vs, fs);
    if (macroLook) {
      this.progs.sky = this.program(macro.skyVertex, surface + macro.skyFragment);
      this.sand = sedimentTexture(gl, s.seed);
      this.habitat = gl.createTexture();
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,this.habitat);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([29,25,23]));
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0);
      const image = new Image();
      image.onload = () => {
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,this.habitat);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
        gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.activeTexture(gl.TEXTURE0);
      };
      image.src = (document.documentElement.dataset.assets ?? '')+'mineral-light.jpg';
    }
    const r = seeded(s.seed * 104729 + 11);

    // the floor: a grid over [-1, 1]², stretched round where we look by its shader
    this.floor = (() => {
      const N = floorDivisions, p = new Float32Array(3 * (N + 1) * (N + 1));
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) p.set([(2 * i) / N - 1, 0, (2 * j) / N - 1], 3 * (j * (N + 1) + i));
      const idx = new Uint32Array(6 * N * N);
      let q = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.set([a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2], q); q += 6; }
      return this.vao({ aPos: p }, idx);
    })();
    // the grains (irregular in the vertex shader, over the same spheres): near ones finely, far ones coarsely, from
    // the chunks in view (filled in as the view moves)
    const ico = icosphere(1, 3), ico1 = icosphere(1, 1);
    this.grains = this.vao({ aPos: Float32Array.from(ico.pos) }, ico.tris, { aInst: new Float32Array(4) });
    this.grainsFar = this.vao({ aPos: Float32Array.from(ico1.pos) }, ico1.tris, { aInst: new Float32Array(4) });
    const chip = icosphere(1, macroLook ? 1 : 0);
    this.bed = this.vao({ aPos: Float32Array.from(chip.pos) }, chip.tris, { aInst: new Float32Array(4) });
    // the wild things
    if (s.critters) {
      const ic = icosphere(1, 2); this.crit = this.vao({ aPos: Float32Array.from(ic.pos) }, ic.tris, { aInst: s.critters.inst, aG: s.critters.look }); this.crit.instances = 0;
      if (macroLook) {
        this.progs.loose = this.program(CRITTER_VS,surface+'\n#define LOOSE\n'+macro.stone);
        this.loose = this.vao({ aPos: Float32Array.from(ic.pos) },ic.tris,{ aInst: s.critters.inst, aG: s.critters.look });
      }
      const k = s.critters; this.softN = new Float32Array(k.softPos.length);
      this.soft = this.vao({ aPos: k.softPos, aNrm: this.softN, aRest: k.softRest }, k.softTris, undefined, true, { aG: k.softLook });
    }
    // the food, textured where it lay
    this.foodN = new Float32Array(s.foodPos.length);
    this.food = this.vao({ aPos: s.foodPos, aNrm: this.foodN, aRest: s.foodRest }, s.foodTris, undefined, true);
    // the organs, textured in rest space
    const { nucleus, bodies, count } = c.inner;
    const restOf = (e: Embedded) => { const o = new Float32Array(3 * e.n); carry(e, rest, T, o); return o; };
    this.nucP = new Float32Array(3 * nucleus.n); this.nucN = new Float32Array(3 * nucleus.n);
    this.nuc = this.vao({ aPos: this.nucP, aNrm: this.nucN, aRest: restOf(nucleus) }, nucleus.tris, undefined, true);
    this.bodP = new Float32Array(3 * bodies.n); this.bodN = new Float32Array(3 * bodies.n); this.bodPer = bodies.n / count;
    this.bod = this.vao({ aPos: this.bodP, aNrm: this.bodN, aRest: restOf(bodies) }, bodies.tris, undefined, true);
    // vacuoles, clear: one large, three small, inside and clear of the nucleus
    {
      const pts: number[] = [], b0 = blob(r, 2, 3, 0.12);
      for (let k = 0; k < 4; k++) {
        let p: number[];
        for (let tries = 0; ; tries++) {
          p = [(r() - 0.5) * 0.07, (r() - 0.5) * 0.04, (r() - 0.5) * 0.06];
          const dd = Math.hypot(p[0], p[1], p[2]) || 1;
          if ((dd < 0.55 * c.shape(p[0] / dd, p[1] / dd, p[2] / dd) && Math.hypot(p[0], p[1], p[2]) > 0.026) || tries > 200) break;
        }
        const R = k === 0 ? 0.0105 : 0.004 + 0.002 * r();
        pts.push(...placed(blob(r, 2, 3, 0.12), p, [R, R * 0.95, R], r));
      }
      const per = b0.n, tris = new Uint32Array(b0.tris.length * 4);
      for (let k = 0; k < 4; k++) for (let i = 0; i < b0.tris.length; i++) tris[k * b0.tris.length + i] = b0.tris[i] + k * per;
      this.vacE = embed(rest, T, c.mesh.nt, Float64Array.from(pts), tris);
      this.vacP = new Float32Array(3 * this.vacE.n); this.vacN = new Float32Array(3 * this.vacE.n);
      this.vac = this.vao({ aPos: this.vacP, aNrm: this.vacN, aRest: restOf(this.vacE) }, tris, undefined, true);
    }
    // the skin: smoothed, textured in rest space
    const sk = c.skin;
    this.skinS = new Float32Array(3 * sk.n); this.skinN = new Float32Array(3 * sk.n); this.skinTmp = new Float32Array(3 * sk.n);
    {
      const sets: Set<number>[] = Array.from({ length: sk.n }, () => new Set());
      for (let q = 0; q < sk.tris.length; q += 3) for (let k = 0; k < 3; k++) { const a = sk.tris[q + k], b = sk.tris[q + ((k + 1) % 3)]; sets[a].add(b); sets[b].add(a); }
      this.skinNbrStart = new Int32Array(sk.n + 1); sets.forEach((x, i) => (this.skinNbrStart[i + 1] = this.skinNbrStart[i] + x.size));
      this.skinNbr = new Int32Array(this.skinNbrStart[sk.n]); sets.forEach((x, i) => this.skinNbr.set([...x], this.skinNbrStart[i]));
    }
    this.skin = this.vao({ aPos: this.skinS, aNrm: this.skinN, aRest: Float32Array.from(sk.rest) }, sk.tris, undefined, true);
    // the granules: in tetrahedra chosen by volume, at random places in them
    {
      const N = Math.round((macroLook ? 1600 : 1100) * quality), cum = new Float64Array(c.mesh.nt);
      let tot = 0; for (let t = 0; t < c.mesh.nt; t++) { tot += c.V[t]; cum[t] = tot; }
      this.granTet = new Uint32Array(N); this.granW = new Float32Array(4 * N); this.granP = new Float32Array(3 * N);
      const g = new Float32Array(4 * N);
      for (let i = 0; i < N; i++) {
        const u = r() * tot; let lo = 0, hi = c.mesh.nt - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < u) lo = m + 1; else hi = m; }
        this.granTet[i] = lo;
        const e = [0, 0, 0, 0].map(() => -Math.log(1 - r() * 0.999)), es = e[0] + e[1] + e[2] + e[3];
        for (let k = 0; k < 4; k++) this.granW[4 * i + k] = e[k] / es;
        const big = r() < 0.06;
        g.set([big ? 0.0018 + 0.0022 * r() : 0.00035 + 0.0011 * r() ** 3, 0.25 + 0.75 * r(), r(), big ? 1 : 0], 4 * i);
        if (macroLook) {
          // Two looping bands in rest space give the fine fraction flocks and clear gaps.
          // Barycentric anchors carry those bands into the lobe during a pull.
          let x = 0, y = 0, z = 0;
          for (let j = 0; j < 4; j++) {
            const q = 3*T[4*lo+j], w = this.granW[4*i+j];
            x += rest[q]*w; y += rest[q+1]*w; z += rest[q+2]*w;
          }
          const flock = Math.max(0, Math.sin(95*x+2.6*Math.sin(47*z))+0.74*Math.cos(83*y-41*z));
          g[4*i] *= big ? 1.34 : 0.95+0.61*flock;
          g[4*i+1] *= 0.73+0.75*flock;
        }
      }
      this.gran = this.vao({ aPos: this.granP }, null, undefined, true, { aG: g }, N);
    }
    // the water's motes, round where we look
    {
      const N = Math.round(320 * quality), p = new Float32Array(3 * N), g = new Float32Array(4 * N);
      for (let i = 0; i < N; i++) { p.set([r() * 1.6, r() * 0.45 + 0.01, r() * 1.6], 3 * i); g.set([0.0005 + 0.0025 * r() ** 2, 0.25 + 0.6 * r(), r(), r() < 0.15 ? 1 : 0], 4 * i); }
      this.motes = this.vao({ aPos: p }, null, undefined, false, { aG: g }, N);
    }
    // filaments, from the chunks in view (filled in as the view moves)
    this.fibres = this.vao({ aPos: new Float32Array(6) }, null, undefined, false, undefined, 0);
    this.fibres.mode = gl.LINES;
    void r;
  }

  /** the grains and filaments of the chunks within view of `at`, if the view has moved to other chunks */
  private fillView(at: number[], focus: number) {
    const gl = this.gl, world = this.s.world, sz = this.s.size?.() ?? 1;
    const see = Math.min(9, 3.2 * focus + 0.8 * sz), fine = Math.min(see, 2.2 * sz);
    // (moved a fifth of the way across what it sees, or grown or shrunk a little: gathered again)
    const step = 0.2 * see, key = `${Math.floor(at[0] / step)},${Math.floor(at[2] / step)},${Math.round(Math.log(see) * 12)}`;
    // (the floor's patch: moved in whole steps of its finest cells, so its grid doesn't swim)
    const S = Math.max(2.5 * sz, see + 0.5 * sz), cell = (0.4 * S) / floorDivisions;
    this.patch = [Math.round(at[0] / cell) * cell, Math.round(at[2] / cell) * cell, S];
    // Refresh independently of the large terrain chunks so the fine bed follows a close view.
    const stride = 0.16*sz;
    const bedKey = [Math.floor(at[0]/stride),Math.floor(at[2]/stride),Math.round(Math.log(sz)*32),Math.round(Math.log(focus)*8)].join('/');
    if (detailed && bedKey !== this.bedKey) {
      this.bedKey = bedKey;
      const chips: number[] = [];
      // Shallow mineral beds, fixed to world tiles. Crossfade adjacent scales by
      // sinking the smaller relief into the floor. Loose matter remains interactive.
      const level = Math.max(0,-Math.log(sz)/Math.log(3));
      for (let k = Math.max(0,Math.floor(level)-1); k <= Math.ceil(level)+1; k++) {
        const strength = Math.max(0,1-Math.abs(level-k)/1.18);
        if (strength < 0.04) continue;
        const unit = 3 ** -k, tile = 0.145*unit;
        const reach = Math.min(5,Math.ceil((focus*0.65+stride)/tile)+1);
        const ix = Math.floor(at[0]/tile), iz = Math.floor(at[2]/tile);
        for (let i=ix-reach;i<=ix+reach;i++) for (let j=iz-reach;j<=iz+reach;j++) {
          const rand = seeded(this.s.seed ^ Math.imul(i,73856093) ^ Math.imul(j,19349663) ^ Math.imul(k,83492791));
          if (macroLook) {
            // Gravel fills the gaps between the finer drifts. Bury the larger fragments
            // so their broken faces emerge from the bed without covering the contact patch.
            const gravel = seeded(Math.imul(i,2654435761) ^ Math.imul(j,1597334677) ^ k ^ this.s.seed);
            for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) {
              const x = (i + (col+gravel())/5)*tile, z = (j + (row+gravel())/5)*tile;
              const radius = unit*(0.004+0.022*gravel()**1.9);
              const coverage = Math.min(1, Math.max(0, reach-Math.hypot(x-at[0],z-at[2])/tile));
              if (coverage && radius > focus*0.0015) {
                const y = floorHeight(world.waves,x,z) + radius*(0.94*coverage*strength-1.22);
                chips.push(x,y,z,-radius);
              }
            }
          }
          if (rand()<0.17) continue;
          const x0=(i+rand())*tile, z0=(j+rand())*tile, angle=rand()*6.283;
          const ca=Math.cos(angle), sa=Math.sin(angle);
          for (let m=0;m<44;m++) {
            const u=(rand()+rand()-1)*tile, v=(rand()+rand()-1)*tile*0.36;
            const x=x0+u*ca-v*sa, z=z0+u*sa+v*ca;
            const r=unit*(0.0018+0.009*rand()**3)*(material ? 1.23 : 1);
            const distance = Math.hypot(x-at[0],z-at[2])/tile;
            const fade = Math.min(1,Math.max(0,reach-distance));
            if (!fade || r < focus*0.0009) continue;
            const y=floorHeight(world.waves,x,z)+r*(strength*fade-1.12);
            chips.push(x,y,z,-r);
            // Finer fragments collect beside the larger exposed pieces. Use a
            // separate seed so the existing bed keeps its location in A/B views.
            if (material && r > 0.006*unit && distance < 2.4) {
              const bits = seeded((i*19349663)^(j*73856093)^(m*83492791)^this.s.seed);
              for (let n=0;n<5;n++) {
                const angle=bits()*6.283, offset=r*(0.85+bits()*1.28);
                const bx=x+Math.cos(angle)*offset, bz=z+Math.sin(angle)*offset;
                const radius=r*(0.15+0.37*bits());
                if (radius < focus*0.0014) continue;
                const lift = strength*fade*Math.min(1,(2.4-distance)*2);
                chips.push(bx,floorHeight(world.waves,bx,bz)+radius*(lift-1.09),bz,-radius);
              }
            }
          }
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,this.bed.buf.aInst);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(chips),gl.DYNAMIC_DRAW);
      this.bed.instances=chips.length/4;
    }
    if (key === this.viewKey) return;
    this.viewKey = key;
    const near: number[] = [], far: number[] = [], fib: number[] = [];
    // (the grains of every scale big enough to see at this size: each scale's out to a dozen of its chunks)
    const minR = MIN_GRAIN * sz;  // (the grains it would touch: no finer)
    for (let k = 0; k <= finest(minR); k++) {
      const side = 3 ** -k;
      world.aroundAll(at[0], at[2], Math.min(see + 0.6 * side, 12 * side), k, k, (c) => {
        const G = c.grains;
        for (let q = 0; q < G.length; q += 4) {
          if (G[q + 3] < minR) continue;
          const d = Math.hypot(G[q] - at[0], G[q + 2] - at[2]) - G[q + 3], list = d < fine ? near : far;
          if (d > see) continue;
          list.push(G[q], G[q + 1], G[q + 2], G[q + 3]);
        }
        for (const v of c.fibres) fib.push(v);
      });
    }
    const set = (v: Vao, k: string, d: number[]) => { gl.bindBuffer(gl.ARRAY_BUFFER, v.buf[k]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); };
    set(this.grains, 'aInst', near); this.grains.instances = near.length / 4;
    set(this.grainsFar, 'aInst', far); this.grainsFar.instances = far.length / 4;
    set(this.fibres, 'aPos', fib); this.fibres.count = fib.length / 3;
  }

  // Bounded visual displacement of each inclusion relative to its deformed
  // anchor. A rigid translation preserves the solver deformation and normals.
  private centres = new Map<number, number[]>();
  private settle(points: Float32Array, per: number, nucleus: boolean, dt: number, size: number) {
    for (let start=0; start<points.length; start+=3*per) {
      const id = nucleus ? -1 : start/(3*per);
      const tau = nucleus ? 0.16 : 0.05+0.017*(id%5);
      const limit = size*(nucleus ? 0.004 : 0.0019);
      let x=0,y=0,z=0;
      for (let i=start;i<start+3*per;i+=3) {
        x+=points[i]; y+=points[i+1]; z+=points[i+2];
      }
      x/=per; y/=per; z/=per;
      if (nucleus) {
        // Keep a rounded core while carrying the broad strain of the body.
        for (let i=start;i<start+3*per;i+=3) {
          const dx=points[i]-x, dy=points[i+1]-y, dz=points[i+2]-z;
          const round = macroLook ? 0.65 : 0.44, radius = macroLook ? 0.0168 : 0.020;
          const scale=1-round+round*Math.min(1.9,radius*size/Math.max(1e-9,Math.hypot(dx,dy,dz)));
          points[i]=x+dx*scale; points[i+1]=y+dy*scale; points[i+2]=z+dz*scale;
        }
      }
      const old=this.centres.get(id);
      if (!old) { this.centres.set(id,[x,y,z]); continue; }
      const dx=old[0]-x, dy=old[1]-y, dz=old[2]-z;
      const distance=Math.hypot(dx,dy,dz);
      const lag=dt>=0 && dt<0.25 && distance<size*0.15
        ? Math.min(Math.exp(-dt/tau),limit/Math.max(distance,1e-12)) : 0;
      old[0]=x+dx*lag; old[1]=y+dy*lag; old[2]=z+dz*lag;
      for (let i=start;i<start+3*per;i+=3) {
        points[i]+=dx*lag; points[i+1]+=dy*lag; points[i+2]+=dz*lag;
      }
    }
  }
  // Close views only. Resolve the substrate before drawing the transparent
  // organisms. Preserve its depth so a foreground stone can still hide the skin.
  private lens?: Prog;
  private fieldTarget?: { w:number; h:number; fb:WebGLFramebuffer; colour:WebGLTexture; depth:WebGLTexture };
  private lensFailed = false;
  private prepareField(w:number,h:number) {
    const gl=this.gl, old=this.fieldTarget;
    if (this.lensFailed) return false;
    if (old && old.w===w && old.h===h) return true;
    if (old) {
      gl.deleteTexture(old.colour); gl.deleteTexture(old.depth); gl.deleteFramebuffer(old.fb);
      this.fieldTarget=undefined;
    }
    const fb=gl.createFramebuffer(), colour=gl.createTexture(), depth=gl.createTexture();
    if (!fb || !colour || !depth) {
      gl.deleteFramebuffer(fb); gl.deleteTexture(colour); gl.deleteTexture(depth);
      this.lensFailed=true; return false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    for (const tex of [colour,depth]) {
      const z=tex===depth;
      gl.bindTexture(gl.TEXTURE_2D,tex);
      const mips = !z && macroLook ? 1+Math.floor(Math.log2(Math.max(w,h))) : 1;
      // The opaque canvas has RGB channels. Copying its image into an RGBA texture is invalid in WebGL.
      gl.texStorage2D(gl.TEXTURE_2D,mips,z?gl.DEPTH_COMPONENT24:macroLook?gl.RGB8:gl.RGBA8,w,h);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,z?gl.NEAREST:mips>1?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,z?gl.NEAREST:gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,z?gl.DEPTH_ATTACHMENT:gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    }
    const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    if (!ok) {
      gl.deleteFramebuffer(fb); gl.deleteTexture(colour); gl.deleteTexture(depth);
      this.lensFailed=true; return false;
    }
    this.fieldTarget={w,h,fb,colour,depth};
    return true;
  }
  private resolveField(v:View,focus:number,size:number,aperture:number) {
    const gl=this.gl, target=this.fieldTarget!;
    const p=this.lens ??= this.program(`#version 300 es
    void main(){
      vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
      gl_Position=vec4(p*2.0-1.0,0.0,1.0);
    }`,`#version 300 es
    precision highp float;
    uniform sampler2D colour;
    uniform highp sampler2D depth;
    uniform vec4 optical;
    uniform vec2 projection;
    out vec4 outColour;
    void main(){
      vec2 pixel=1.0/vec2(textureSize(colour,0)), uv=gl_FragCoord.xy*pixel;
      float z=texture(depth,uv).r;
      gl_FragDepth=z;
      float distanceZ=projection.y/(2.0*z-1.0-projection.x);
      float shade=1.0;
      vec2 gradient=vec2(dFdx(distanceZ),dFdy(distanceZ));
      if(optical.w>0.0 && abs(distanceZ-optical.x)<0.36*optical.y){
        // A pebble blocks light at its foot. Compare against the local tangent plane
        // so an unobstructed sloping bed does not shadow itself.
        for(int i=0;i<6;i++){
          float angle=float(i)*2.399963;
          vec2 offset=vec2(cos(angle),sin(angle))*clamp(0.004*optical.y/(distanceZ*pixel.y),2.0,18.0);
          float other=projection.y/(2.0*texture(depth,uv+offset*pixel).r-1.0-projection.x);
          float dz=(distanceZ+dot(offset,gradient)-other)/optical.y;
          shade-=0.09*smoothstep(0.002,0.012,dz)*(1.0-smoothstep(0.03,0.08,dz));
        }
      }
      float spread=max(0.0,abs(distanceZ-optical.x)/optical.y-0.055);
      float radius=optical.z*smoothstep(0.0,0.34,spread);
      if(optical.w>0.0){
        float coc=abs(distanceZ-optical.x)/max(distanceZ,0.00001);
        radius=optical.z*smoothstep(0.026,0.92,coc);
        shade=mix(shade,1.0,smoothstep(0.8,3.0,radius));
      }
      vec3 centre=texture(colour,uv).rgb;
      if(radius<0.35){outColour=vec4(centre*shade,1.0);return;}
      vec3 sum=centre*centre;
      float weight=1.0;
      for(int i=0;i<16;i++){
        float a=float(i)*2.399963;
        vec2 q=uv+pixel*radius*sqrt((float(i)+0.5)/16.0)*vec2(cos(a),sin(a));
        float other=projection.y/(2.0*texture(depth,q).r-1.0-projection.x);
        float w=0.16+0.84*smoothstep(0.025,0.12,abs(other-optical.x)/optical.y);
        vec3 c=textureLod(colour,q,max(0.0,log2(radius*0.40))*optical.w).rgb;
        sum+=c*c*w;weight+=w;
      }
      outColour=vec4(sqrt(sum/weight)*shade,1.0);
    }`);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(p.p); gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,target.colour); gl.uniform1i(p.u('colour'),0);
    if (macroLook) gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,target.depth); gl.uniform1i(p.u('depth'),1);
    // Recover the perspective coefficients from the combined view/projection.
    const m=v.vp, a=m[2]*v.fwd[0]+m[6]*v.fwd[1]+m[10]*v.fwd[2];
    gl.uniform2f(p.u('projection'),a,m[14]-a*m[15]);
    const radius = macroLook ? Math.min(29,v.h*0.033) : Math.min(6,v.h*0.009);
    gl.uniform4f(p.u('optical'),focus,size,radius*aperture,macroLook ? 1 : 0);
    gl.depthFunc(gl.ALWAYS); gl.drawArrays(gl.TRIANGLES,0,3); gl.depthFunc(gl.LESS);
    gl.bindTexture(gl.TEXTURE_2D,null); gl.activeTexture(gl.TEXTURE0);
  }

  private lastGrainTime = -Infinity;
  /** Copy only the pixels the refracted skin can sample. The same texture holds
   * the resolved substrate until this point and is redrawn on the next frame. */
  private captureInterior(v: View, size: number, focalPixels: number) {
    const m = v.vp, skin = this.skinS;
    let left = v.w, right = 0, bottom = v.h, top = 0, nearest = Infinity;
    for (let i = 0; i < skin.length; i += 3) {
      const x = skin[i], y = skin[i+1], z = skin[i+2];
      const w = m[3]*x+m[7]*y+m[11]*z+m[15];
      if (w <= 0) { left = bottom = 0; right = v.w; top = v.h; break; }
      nearest = Math.min(nearest,w);
      const u = (1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w)*0.5*v.w;
      const t = (1+(m[1]*x+m[5]*y+m[9]*z+m[13])/w)*0.5*v.h;
      left = Math.min(left,u); right = Math.max(right,u);
      bottom = Math.min(bottom,t); top = Math.max(top,t);
    }
    // Maximum shader deflection (0.078 x 0.17), scattering radius and texture filtering.
    const pad = Math.ceil(0.014*size*focalPixels/nearest)+6;
    const x = Math.max(0,Math.floor(left)-pad), y = Math.max(0,Math.floor(bottom)-pad);
    const w = Math.min(v.w,Math.ceil(right)+pad)-x, h = Math.min(v.h,Math.ceil(top)+pad)-y;
    if (w > 0 && h > 0) this.gl.copyTexSubImage2D(this.gl.TEXTURE_2D,0,x,y,x,y,w,h);
  }

  draw(v: View) {
    const gl = this.gl, s = this.s, c = s.creature, T = c.mesh.tets, x = s.pos();
    // ─ the creature's parts where its tetrahedra are now
    this.smoothSkin();
    carry(c.inner.nucleus, x, T, this.nucP);
    carry(c.inner.bodies, x, T, this.bodP); normals(this.bodP, c.inner.bodies.tris, this.bodN);
    carry(this.vacE, x, T, this.vacP); normals(this.vacP, this.vacE.tris, this.vacN);
    normals(s.foodPos, s.foodTris, this.foodN);
    // Small, bounded lag in the fine suspended fraction. Larger inclusions follow their own
    // anchors with a separate time constant. Reset on discontinuities and after a paused tab.
    const elapsed = (v.now-this.lastGrainTime)*0.001;
    this.lastGrainTime = v.now;
    if (material) {
      this.settle(this.nucP,this.nucP.length/3,true,elapsed,s.size?.() ?? 1);
      this.settle(this.bodP,this.bodPer,false,elapsed,s.size?.() ?? 1);
    }
    normals(this.nucP, c.inner.nucleus.tris, this.nucN);
    const drift = 0.003*(s.size?.() ?? 1);
    const memory = detailed && elapsed >= 0 && elapsed < 0.25 ? Math.exp(-elapsed/0.085) : 0;
    for (let i = 0; i < this.granTet.length; i++) {
      const t = this.granTet[i];
      let px = 0, py = 0, pz = 0;
      for (let k = 0; k < 4; k++) { const vv = 3 * T[4 * t + k], w = this.granW[4 * i + k]; px += w * x[vv]; py += w * x[vv + 1]; pz += w * x[vv + 2]; }
      if (memory && i%3) {
        const dx=this.granP[3*i]-px, dy=this.granP[3*i+1]-py, dz=this.granP[3*i+2]-pz;
        const dist=Math.sqrt(dx*dx+dy*dy+dz*dz);
        const lag=dist>20*drift ? 0 : memory*Math.min(1,drift/Math.max(dist,1e-9));
        px+=dx*lag; py+=dy*lag; pz+=dz*lag;
      }
      this.granP[3 * i] = px; this.granP[3 * i + 1] = py; this.granP[3 * i + 2] = pz;
    }
    this.upload(this.skin, { aPos: this.skinS, aNrm: this.skinN });
    this.upload(this.nuc, { aPos: this.nucP, aNrm: this.nucN });
    this.upload(this.bod, { aPos: this.bodP, aNrm: this.bodN });
    this.upload(this.vac, { aPos: this.vacP, aNrm: this.vacN });
    this.upload(this.food, { aPos: s.foodPos, aNrm: this.foodN, aRest: s.foodRest });
    const focus = Math.hypot(v.eye[0] - v.at[0], v.eye[1] - v.at[1], v.eye[2] - v.at[2]);
    this.fillView(v.at, focus);
    this.upload(this.gran, { aPos: this.granP });

    const range = optical ? focus + 0.5 * (s.size?.() ?? 1) : 4 * Math.min(1, Math.max(0.05, this.s.size?.() ?? 1)), time = v.now / 1000, px = v.h / (2 * Math.tan(v.fovY / 2));
    const sz = s.size?.() ?? 1;
    // Estimate the contact patch from the lowest band of the deformed membrane.
    // Average the band to avoid a jumping shadow when the lowest vertex changes.
    const skin = this.skinS;
    let low = Infinity, cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < skin.length; i += 3) {
      cx += skin[i]; cy += skin[i+1]; cz += skin[i+2];
      low = Math.min(low, skin[i+1]);
    }
    const inv = 3 / skin.length;
    const bodyDepth = Math.hypot(cx*inv-v.eye[0], cy*inv-v.eye[1], cz*inv-v.eye[2]);
    let fx = 0, fz = 0, weight = 0, xx = 0, xz = 0, zz = 0;
    for (let i = 0; i < skin.length; i += 3) {
      const w = Math.max(0, 1-(skin[i+1]-low)/(0.022*sz));
      const dx = (skin[i]-cx*inv)/sz, dz = (skin[i+2]-cz*inv)/sz;
      fx += dx*w; fz += dz*w; weight += w;
      xx += dx*dx*w; xz += dx*dz*w; zz += dz*dz*w;
    }
    fx /= weight; fz /= weight;
    xx = xx/weight-fx*fx+0.00055; xz = xz/weight-fx*fz; zz = zz/weight-fz*fz+0.00055;
    const det = 2*(xx*zz-xz*xz);
    const foot = [cx*inv+sz*fx, low, cz*inv+sz*fz];
    const m = v.vp, rx = Math.hypot(m[0],m[4],m[8]), uy = Math.hypot(m[1],m[5],m[9]);
    const right = [m[0]/rx,m[4]/rx,m[8]/rx], up = [m[1]/uy,m[5]/uy,m[9]/uy];
    const common = (p: Prog) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('uVP'), false, v.vp); gl.uniform3fv(p.u('uEye'), v.eye); gl.uniform1f(p.u('uTime'), time); gl.uniform1i(p.u('uPer'), 0); gl.uniform1f(p.u('uFocusD'), focus); gl.uniform1f(p.u('uSize'), sz);
      if (p === this.progs.skin || p === this.progs.organ || p === this.progs.grain)
        gl.uniform1i(p.u('uMaterial'), material ? 1 : 0);
      if (p === this.progs.floor || p === this.progs.skin || p === this.progs.organ) gl.uniform1i(p.u('uRefine'), firstStudy ? 0 : 1);
      if (macroLook && (p === this.progs.floor || p === this.progs.grain || p === this.progs.loose)) {
        gl.uniform3fv(p.u('uFoot'),foot);
        gl.uniform3f(p.u('uContact'),zz/det,-xz/det,xx/det);
        gl.uniform1i(p.u('uSand'),3);
      }
      if (macroLook) gl.uniform1i(p.u('uHabitat'),4);
    };

    // ─ the skin's far side, to a texture: how far each ray goes before it leaves the body
    this.target(Math.max(1, v.w >> 1), Math.max(1, v.h >> 1));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.fw, this.fh);
    gl.clearColor(1, 1, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    { const p = this.progs.thick; common(p); gl.uniform3fv(p.u('uFwd'), v.fwd); gl.uniform1f(p.u('uRange'), range); this.drawVao(this.skin); }
    if (optical) {
      // Reuse the half-resolution target and its depth buffer. Keep the exit
      // distances intact while finding the nearest front-facing surface.
      gl.colorMask(false,false,true,true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.cullFace(gl.BACK);
      this.drawVao(this.skin);
      gl.colorMask(true,true,true,true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, v.w, v.h);

    // ─ the field
    const aperture = material ? Math.min(1,Math.max(0,(0.65-focus/sz)/0.33)) : 0;
    const closeField = aperture>0.01 && this.prepareField(v.w,v.h);
    if (closeField) gl.bindFramebuffer(gl.FRAMEBUFFER,this.fieldTarget!.fb);
    gl.clearColor(0.004, 0.005, 0.008, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    if (macroLook) {
      const sky = this.progs.sky; common(sky);
      gl.uniform3fv(sky.u('uRight'),right); gl.uniform3fv(sky.u('uUp'),up); gl.uniform3fv(sky.u('uFwd'),v.fwd);
      gl.uniform2f(sky.u('uCone'),1/rx,1/uy);
      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES,0,3); gl.enable(gl.DEPTH_TEST);
    }
    { const p = this.progs.floor; common(p); gl.uniform3fv(p.u('uFoot'),foot); gl.uniform4fv(p.u('uWaves'), s.world.waves); gl.uniform3fv(p.u('uPatch'), this.patch);
      if (this.sand) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,this.sand); gl.uniform1i(p.u('uSand'),3); gl.activeTexture(gl.TEXTURE0); }
      this.drawVao(this.floor); }
    common(this.progs.grain); this.drawVao(this.grains); this.drawVao(this.grainsFar);
    if (detailed && this.bed.instances) this.drawVao(this.bed);
    if (this.loose && s.critters && s.critters.count > s.critters.matterStart) {
      const { inst, look, count, matterStart } = s.critters;
      this.upload(this.loose,{ aInst: inst.subarray(4*matterStart,4*count), aG: look.subarray(4*matterStart,4*count) });
      this.loose.instances = count-matterStart;
      common(this.progs.loose);
      this.drawVao(this.loose);
    }
    if (macroLook) { common(this.progs.food); this.drawVao(this.food); }
    if (closeField) this.resolveField(v,bodyDepth,sz,aperture);
    if (!macroLook) { common(this.progs.food); this.drawVao(this.food); }
    // (the wild things: premultiplied, over the field)
    const nCrit = s.critters ? (macroLook ? s.critters.matterStart : s.critters.count) : 0;
    if (this.crit && s.critters && nCrit > 0) {
      this.upload(this.crit, { aInst: s.critters.inst.subarray(0,nCrit*4), aG: s.critters.look.subarray(0,nCrit*4) }); this.crit.instances = nCrit;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      common(this.progs.critter); this.drawVao(this.crit);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (this.soft && this.softN && s.critters && s.critters.softCount > 0) {
      const k = s.critters;
      normals(k.softPos, k.softTris, this.softN);
      this.upload(this.soft, { aPos: k.softPos, aNrm: this.softN, aRest: k.softRest, aG: k.softLook });
      // (only the bodies in use: each has an equal share of the triangles)
      const total = this.soft.count;
      this.soft.count = (total / k.softMax) * k.softCount;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      common(this.progs.soft); this.drawVao(this.soft);
      gl.depthMask(true); gl.disable(gl.BLEND);
      this.soft.count = total;
    }
    // (the filaments and motes: light only, added)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    common(this.progs.line); this.drawVao(this.fibres);

    // ─ inside the creature, then its skin over it
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.tex);
    const shell = (p: Prog) => {
      gl.uniform1i(p.u('uOptical'),optical ? 1 : 0);
      gl.uniform1i(p.u('uShell'),0);
      gl.uniform2f(p.u('uViewport'),v.w,v.h);
      gl.uniform1f(p.u('uSpan'),range);
    };
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    { const p = this.progs.skin; common(p); gl.uniform1i(p.u('uOptical'),optical ? 1 : 0); gl.uniform1i(p.u('uBack'), 1);
      gl.uniform1f(p.u('uRange'),range); gl.uniform2f(p.u('uRes'),v.w,v.h);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); this.drawVao(this.skin); gl.disable(gl.CULL_FACE); }
    { const p = this.progs.organ; common(p); shell(p); gl.uniform1f(p.u('uBodyDepth'), bodyDepth);
      if (macroLook) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.depthMask(true); }
      else { gl.uniform1i(p.u('uKind'), 2); this.drawVao(this.vac); }
      gl.uniform1i(p.u('uKind'), 0); this.drawVao(this.nuc);
      gl.uniform1i(p.u('uPer'), this.bodPer); gl.uniform1i(p.u('uKind'), 1); this.drawVao(this.bod);
      gl.uniform1i(p.u('uPer'), 0);
      if (macroLook) { gl.depthMask(false); gl.uniform1i(p.u('uKind'),2); this.drawVao(this.vac); gl.disable(gl.CULL_FACE); }
    }
    gl.blendFunc(gl.ONE, macroLook ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
    if (macroLook) {
      const p = this.progs.point; common(p);
      const lamp = (axis: number[]) => 0.20*axis[0]+0.74*axis[1]+0.64*axis[2];
      gl.uniform3f(p.u('uLamp'),lamp(right),lamp(up),-lamp(v.fwd));
      gl.uniform1i(p.u('uSurfaceGrains'),0);
    }
    { const p = this.progs.point; common(p); shell(p); gl.uniform1f(p.u('uPx'), px); gl.uniform1f(p.u('uFocus'), Math.hypot(v.eye[0] - v.at[0], v.eye[1] - v.at[1], v.eye[2] - v.at[2])); gl.uniform1f(p.u('uBlur'), 0.6); gl.uniform1f(p.u('uGain'), 0.8); gl.uniform1i(p.u('uWrap'), 0); this.drawVao(this.gran); }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    { const p = this.progs.skin; common(p); gl.uniform1i(p.u('uBack'), 0); gl.uniform3fv(p.u('uFwd'), v.fwd); gl.uniform1f(p.u('uRange'), range); gl.uniform2f(p.u('uRes'), v.w, v.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(p.u('uThick'), 0);
      if (macroLook) {
        gl.uniform1i(p.u('uRefract'),closeField ? 1 : 0);
        gl.uniform3fv(p.u('uRight'),right); gl.uniform3fv(p.u('uUp'),up); gl.uniform1f(p.u('uPx'),px);
        gl.uniform1i(p.u('uScene'),1); gl.uniform1i(p.u('uTerrainDepth'),2);
        if (closeField) {
          // The substrate has been resolved. Reuse its colour texture for the image
          // behind the front membrane, now including the volume, organs and granules.
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,this.fieldTarget!.colour);
          this.captureInterior(v,sz,px);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,this.fieldTarget!.depth);
          gl.activeTexture(gl.TEXTURE0);
        }
      }
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); this.drawVao(this.skin); gl.disable(gl.CULL_FACE); }

    if (macroLook) {
      // Material just under the lip stays in the focal plane. The deeper fraction
      // has already passed through the fluid's forward-scattering lobe.
      const p = this.progs.point; gl.useProgram(p.p);
      gl.uniform1i(p.u('uSurfaceGrains'),1); this.drawVao(this.gran);
    }
    // ─ the water's motes, last: some in focus, most a soft blur
    gl.blendFunc(gl.ONE, gl.ONE);
    { const p = this.progs.point; common(p); gl.uniform1f(p.u('uPx'), px); gl.uniform1f(p.u('uFocus'), Math.hypot(v.eye[0] - v.at[0], v.eye[1] - v.at[1], v.eye[2] - v.at[2])); gl.uniform1f(p.u('uBlur'), 1.0); gl.uniform1f(p.u('uGain'), 1.0);
      gl.uniform3fv(p.u('uAt'), v.at); const bx = Math.min(6, Math.max(1.6 * sz, 3.5 * focus)); gl.uniform3f(p.u('uBox'), bx, 0.45 * sz, bx); gl.uniform1i(p.u('uWrap'), 1); this.drawVao(this.motes); }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  /** the skin from the solver's tetrahedra, smoothed (Taubin: a step in, a step out, three times), and its normals */
  private smoothSkin() {
    const src = this.s.skinPos, a = this.skinS, t = this.skinTmp, S = this.skinNbrStart, N = this.skinNbr, n = src.length / 3;
    a.set(src);
    for (let it = 0; it < 3; it++) for (const lam of [0.5, -0.53]) {
      for (let i = 0; i < n; i++) {
        let mx = 0, my = 0, mz = 0; const s0 = S[i], s1 = S[i + 1];
        for (let k = s0; k < s1; k++) { const j = 3 * N[k]; mx += a[j]; my += a[j + 1]; mz += a[j + 2]; }
        const m = 1 / (s1 - s0), o = 3 * i;
        t[o] = a[o] + lam * (mx * m - a[o]); t[o + 1] = a[o + 1] + lam * (my * m - a[o + 1]); t[o + 2] = a[o + 2] + lam * (mz * m - a[o + 2]);
      }
      a.set(t);
    }
    if (detailed && !expressive) {
      // Round narrow tips on the render mesh only. Keep the lowest band registered
      // with the feet and retain part of the original displacement on long reaches.
      let bottom=Infinity;
      for(let i=1;i<a.length;i+=3) bottom=Math.min(bottom,a[i]);
      const size=this.s.size?.() ?? 1;
      for(let pass=0;pass<16;pass++){
        for(let i=0;i<n;i++){
          const o=3*i, start=S[i], end=S[i+1];
          let x=0,y=0,z=0;
          for(let j=start;j<end;j++){
            const q=3*N[j]; x+=a[q]; y+=a[q+1]; z+=a[q+2];
          }
          const w=0.66/(end-start);
          t[o]=0.34*a[o]+x*w; t[o+1]=0.34*a[o+1]+y*w; t[o+2]=0.34*a[o+2]+z*w;
        }
        a.set(t);
      }
      for(let i=0;i<a.length;i+=3){
        const foot=Math.max(0,1-(src[i+1]-bottom)/(0.018*size));
        const dx=src[i]-a[i],dy=src[i+1]-a[i+1],dz=src[i+2]-a[i+2];
        const keep=Math.max(0.12,foot,1-0.014*size/Math.max(1e-9,Math.sqrt(dx*dx+dy*dy+dz*dz)));
        a[i]+=dx*keep; a[i+1]+=dy*keep; a[i+2]+=dz*keep;
      }
    }
    if (expressive) {
      // Bound the render/physics discrepancy at every size, especially at contact.
      // A short Taubin pass removes tessellation noise without rounding away strain.
      const limit=0.0015*(this.s.size?.() ?? 1);
      for(let i=0;i<a.length;i+=3){
        const dx=a[i]-src[i],dy=a[i+1]-src[i+1],dz=a[i+2]-src[i+2];
        const w=Math.min(1,limit/Math.max(1e-12,Math.hypot(dx,dy,dz)));
        a[i]=src[i]+dx*w; a[i+1]=src[i+1]+dy*w; a[i+2]=src[i+2]+dz*w;
      }
    }
    normals(a, this.s.creature.skin.tris, this.skinN);
  }

  private target(w: number, h: number) {
    const gl = this.gl;
    if (this.fbo && w === this.fw && h === this.fh) return;
    if (this.fbo) { gl.deleteFramebuffer(this.fbo); gl.deleteTexture(this.tex); gl.deleteRenderbuffer(this.rb); }
    this.fw = w; this.fh = h;
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private ov: { body: Vao | null; n: Float32Array | null; quads: Vao | null; qMax: number; tex: WebGLTexture | null; version: number } = { body: null, n: null, quads: null, qMax: 0, tex: null, version: -1 };
  /** draw a layer over the frame just drawn: its soft bodies (over everything, no depth), then its words */
  overlay(o: Overlay, now: number) {
    const gl = this.gl, ov = this.ov, time = (now / 1000) % 1000;
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const b = o.bodies;
    if (b && b.softCount > 0) {
      if (!ov.body) { ov.n = new Float32Array(b.softPos.length); ov.body = this.vao({ aPos: b.softPos, aNrm: ov.n, aRest: b.softRest }, b.softTris, undefined, true, { aG: b.softLook }); }
      normals(b.softPos, b.softTris, ov.n!);
      this.upload(ov.body, { aPos: b.softPos, aNrm: ov.n!, aRest: b.softRest, aG: b.softLook });
      const p = this.progs.soft; gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u('uVP'), false, o.vp); gl.uniform3fv(p.u('uEye'), o.eye); gl.uniform1f(p.u('uTime'), time); gl.uniform1i(p.u('uPer'), 0); gl.uniform1f(p.u('uFocusD'), 1);
      const total = ov.body.count; ov.body.count = (total / b.softMax) * b.softCount; this.drawVao(ov.body); ov.body.count = total;
    }
    if (o.text && o.nQuads > 0) {
      if (!ov.tex) { ov.tex = gl.createTexture(); }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ov.tex);
      if (ov.version !== o.version) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.text);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        ov.version = o.version;
      }
      if (!ov.quads || ov.qMax < o.nQuads) {
        ov.qMax = Math.max(16, o.nQuads); const nv = 6 * ov.qMax;
        ov.quads = this.vao({ aPos: new Float32Array(3 * nv), aRest: new Float32Array(3 * nv) }, Uint32Array.from({ length: nv }, (_, i) => i), undefined, true);
      }
      const nv = 6 * o.nQuads, P = new Float32Array(3 * 6 * ov.qMax), R = new Float32Array(3 * 6 * ov.qMax);
      for (let i = 0; i < nv; i++) { P[3 * i] = o.quads[5 * i]; P[3 * i + 1] = o.quads[5 * i + 1]; R[3 * i] = o.quads[5 * i + 2]; R[3 * i + 1] = o.quads[5 * i + 3]; R[3 * i + 2] = o.quads[5 * i + 4]; }
      this.upload(ov.quads, { aPos: P, aRest: R });
      const p = this.progs.label; gl.useProgram(p.p); gl.uniform1i(p.u('uText'), 0);
      const total = ov.quads.count; ov.quads.count = nv; this.drawVao(ov.quads); ov.quads.count = total;
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }

  private program(vs: string, fs: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!; gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('mote/darkfield shader: ' + gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    ['aPos', 'aNrm', 'aRest', 'aInst', 'aG'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('mote/darkfield link: ' + gl.getProgramInfoLog(p));
    const cache = new Map<string, WebGLUniformLocation | null>();
    return { p, u: (k) => { if (!cache.has(k)) cache.set(k, gl.getUniformLocation(p, k)); return cache.get(k)!; } };
  }

  private vao(attrs: Record<string, Float32Array>, idx: Uint32Array | null, inst?: Record<string, Float32Array>, dynamic = false, perPoint?: Record<string, Float32Array>, count?: number): Vao {
    const gl = this.gl, vao = gl.createVertexArray()!, buf: Record<string, WebGLBuffer> = {};
    const LOC: Record<string, [number, number]> = { aPos: [0, 3], aNrm: [1, 3], aRest: [2, 3], aInst: [3, 4], aG: [4, 4] };
    gl.bindVertexArray(vao);
    const add = (k: string, data: Float32Array, divisor: number) => {
      const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, dynamic && divisor === 0 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      const [at, size] = LOC[k]; gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(at, divisor); buf[k] = b;
    };
    for (const [k, d] of Object.entries(attrs)) add(k, d, 0);
    for (const [k, d] of Object.entries(perPoint ?? {})) add(k, d, 0);
    for (const [k, d] of Object.entries(inst ?? {})) add(k, d, 1);
    if (!attrs.aNrm) gl.vertexAttrib3f(1, 0, 1, 0);
    if (!attrs.aRest) gl.vertexAttrib3f(2, 0, 0, 0);
    if (idx) { const e = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
    gl.bindVertexArray(null);
    const v: Vao = { vao, count: idx ? idx.length : count ?? 0, buf };
    if (inst) v.instances = Object.values(inst)[0].length / 4;
    if (!idx) v.mode = gl.POINTS;
    return v;
  }
  private upload(v: Vao, data: Record<string, Float32Array>) {
    const gl = this.gl;
    for (const [k, d] of Object.entries(data)) { gl.bindBuffer(gl.ARRAY_BUFFER, v.buf[k]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); }
  }
  private drawVao(v: Vao) {
    const gl = this.gl;
    gl.bindVertexArray(v.vao);
    if (v.mode !== undefined) { if (v.count > 0) gl.drawArrays(v.mode, 0, v.count); }
    else if (v.instances !== undefined) { if (v.instances > 0) gl.drawElementsInstanced(gl.TRIANGLES, v.count, gl.UNSIGNED_INT, 0, v.instances); }
    else gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
}
