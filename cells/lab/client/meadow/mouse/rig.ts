/**
 * The mouse's bones, from what it is doing: its back, its head, its ears, and its legs, whose feet are where the
 * ground has them (each leg is bent to reach its foot, not swung). And what is drawn as tubes: shins, feet, toes, tail.
 * All worked out in its own centimetres, then set down in the meadow, in metres.
 */
import { ARM_L, BONES, CHEST, EAR_L, JOINT, NECK, PARENT, RUMP, SKULL, THIGH_L, WAIST, type V3 } from './shape';

export interface Pose {
  /** where it stands (m), and which way it faces (radians) */
  x: number; y: number; z: number; heading: number;
  /** its feet, left and right hind, left and right fore: from where each rests, forward and out (cm), how high off the
   *  ground, how far its heel is up (radians) */
  feet: { x: number; y: number; z: number; heel: number }[];
  /** how its back is bent: sideways (+ to its left), and arched (+) or stretched (−); how low it crouches (0 … 1); how far it sits up (0 … 1) */
  bend: number; arch: number; crouch: number; rise: number;
  /** where its head is turned (+ left, + down) and tipped sideways; its ears, each laid back so far (0 … 1) */
  look: [number, number, number]; ears: [number, number];
  /** its tail: points in the meadow (m), from its root on */
  tail?: V3[];
  /** its muzzle, twitching (−1 … 1) */
  sniff: number;
}
export const STILL: Pose = { x: 0, y: 0, z: 0, heading: 0, feet: [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, heel: 0 })), bend: 0, arch: 0, crouch: 0, rise: 0, look: [0, 0, 0], ears: [0, 0], sniff: 0 };

type M = Float32Array;
const mul = (a: M, b: M): M => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
/** turned about z (yaw, + left), then y (pitch, + nose down), then x (roll), round a point, and moved */
const turn = (yaw: number, pitch: number, roll: number, at: V3, by: V3 = [0, 0, 0]): M => {
  const [a, b, c, d, e, f] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  const m = [a * c, b * c, -d, a * d * f - b * e, b * d * f + a * e, c * f, a * d * e + b * f, b * d * e - a * f, c * e];
  const t = [0, 1, 2].map((i) => at[i] + by[i] - (m[i] * at[0] + m[3 + i] * at[1] + m[6 + i] * at[2]));
  return new Float32Array([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, t[0], t[1], t[2], 1]);
};
export const put = (m: ArrayLike<number>, p: V3, o = 0): V3 => [0, 1, 2].map((i) => m[o + i] * p[0] + m[o + 4 + i] * p[1] + m[o + 8 + i] * p[2] + m[o + 12 + i]) as V3;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a: V3) => Math.hypot(...a), mix = (a: V3, b: V3, t: number): V3 => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as V3;

/** where each limb's parts rest: knee, heel, ball of the foot (hind); elbow, wrist, palm (fore), the left ones */
const REST = { knee: [-.62, .92, .82] as V3, heel: [-1.42, .95, .2] as V3, ball: [-.46, 1.03, .09] as V3, elbow: [.7, .56, .66] as V3, wrist: [1.1, .53, .22] as V3, palm: [1.36, .53, .075] as V3 };
export const FOOT: V3[] = [REST.ball, [REST.ball[0], -REST.ball[1], REST.ball[2]], REST.palm, [REST.palm[0], -REST.palm[1], REST.palm[2]]];
/** the joint between a and c, so far from each, bent toward `way` */
function joint(a: V3, c: V3, la: number, lc: number, way: V3): V3 {
  const d = sub(c, a), D = Math.min(len(d), (la + lc) * .999), k = len(d) || 1, u = d.map((v) => v / k) as V3;
  const x = (la * la - lc * lc + D * D) / (2 * D), h = Math.sqrt(Math.max(0, la * la - x * x)), dot = way[0] * u[0] + way[1] * u[1] + way[2] * u[2];
  let w = [0, 1, 2].map((i) => way[i] - u[i] * dot) as V3; const l = len(w) || 1; w = w.map((v) => v / l) as V3;
  return [0, 1, 2].map((i) => a[i] + u[i] * x + w[i] * h) as V3;
}

/** floats to a tube: four points of its curve (3 each), its radius at either end, what it is (0 furred, 1 bare skin, 2 tail), its luck */
export const TUBE = 16, FURRED = 0, BARE = 1, TAIL = 2;
export interface Rigged { bones: Float32Array; tubes: Float32Array; count: number }
export function rig(p: Pose): Rigged {
  const m: M[] = [], drop = -.32 * p.crouch, local = (b: number, yaw: number, pitch: number, roll = 0, by?: V3) => { const t = turn(yaw, pitch, roll, JOINT[b], by); m[b] = PARENT[b] < 0 ? t : mul(m[PARENT[b]], t); };
  // (its back: hinged at the waist, the rump and the chest each turned from there. Sitting up, it all tips back over its hind feet)
  local(WAIST, 0, -.62 * p.rise, 0, [-.55 * p.rise, 0, drop + .5 * p.rise + .16 * p.arch]);
  local(RUMP, -p.bend * .8, -.34 * p.arch + .3 * p.rise);
  local(CHEST, p.bend * .8, .3 * p.arch - .28 * p.rise + .06 * p.crouch);
  local(NECK, p.bend * .4 + p.look[0] * .4, p.look[1] * .4 + .2 * p.rise - .1 * p.arch);
  local(SKULL, p.look[0] * .6, p.look[1] * .6 + .42 * p.rise - .12 * p.arch, p.look[2]);
  for (const [i, s] of [[0, 1], [1, -1]] as const) local(EAR_L + i, -s * .75 * p.ears[i], -.5 * p.ears[i], 0);
  const tubes: number[] = [], tube = (a: V3, b: V3, c: V3, d: V3, r0: number, r1: number, kind: number) => tubes.push(...a, ...b, ...c, ...d, r0, r1, kind, tubes.length * .137 % 1);
  const straight = (a: V3, b: V3, r0: number, r1: number, kind: number, bow: V3 = [0, 0, 0]) => { const c = mix(a, b, .33), d = mix(a, b, .67); tube(a, c.map((v, i) => v + bow[i]) as V3, d.map((v, i) => v + bow[i]) as V3, b, r0, r1, kind); };
  for (let k = 0; k < 4; k++) {
    const hind = k < 2, s = k % 2 ? -1 : 1, f = p.feet[k], side = (v: V3): V3 => [v[0], v[1] * s, v[2]];
    const [K, H, B] = (hind ? [REST.knee, REST.heel, REST.ball] : [REST.elbow, REST.wrist, REST.palm]).map(side), bone = (hind ? THIGH_L : ARM_L) + (k % 2), up = PARENT[bone];
    // (sitting up, its forepaws are held in front of its chest)
    let ball: V3 = [B[0] + f.x, B[1] + s * f.y, B[2] + f.z];
    if (!hind && p.rise > 0) ball = mix(ball, put(m[CHEST], [1.8, s * .26, .66]), p.rise);
    const sole = len(sub(H, B)), rest = Math.atan2(H[2] - B[2], B[0] - H[0]), a = rest + f.heel, heel: V3 = [ball[0] - Math.cos(a) * sole, ball[1] + (H[1] - B[1]), ball[2] + Math.sin(a) * sole];
    const root = put(m[up], JOINT[bone]), knee = joint(root, heel, len(sub(K, JOINT[bone])), len(sub(H, K)), hind ? [1, s * .35, .35] : [-1, s * .3, -.1]);
    // (the thigh turned as its knee has moved, seen from the side)
    const was = sub(K, JOINT[bone]), at = sub(knee, root), pitch = Math.atan2(was[2], was[0]) - Math.atan2(at[2], at[0]), carried = Math.atan2(-m[up][2], m[up][0]);
    // (so far and no farther, or what is under it would show at its side; its shin starts inside it, wherever it got to)
    const swing = Math.atan2(Math.sin(pitch - carried), Math.cos(pitch - carried)); local(bone, 0, (hind ? .5 : .6) * Math.tanh(swing / (hind ? .5 : .6)));
    straight(mix(knee, put(m[bone], [K[0], K[1] - s * .12, K[2]]), .85), heel, hind ? .2 : .18, hind ? .1 : .085, FURRED);
    straight(heel, ball, hind ? .1 : .08, hind ? .095 : .085, BARE, [0, 0, hind ? .015 : .02]);
    // (its toes, spread, curling onto the ground, or in toward each other, held up)
    const n = hind ? 5 : 4, long = hind ? .34 : .25, curl = !hind ? p.rise : 0;
    for (let t = 0; t < n; t++) {
      const u = t / (n - 1) * 2 - 1, az = u * (hind ? .5 : .62) * (1 - .5 * curl) + s * .08, l = long * (1 - .32 * u * u), dir: V3 = [Math.cos(az), Math.sin(az), 0], q = (d: number, z: number): V3 => [ball[0] + dir[0] * d * (1 - .4 * curl), ball[1] + dir[1] * d + u * .05, Math.max(.035 + (p.rise > 0 && !hind ? -9 : 0), ball[2] + z - curl * d * .9)];
      tube(q(-.03, 0), q(l * .35, .035), q(l * .7, .02), q(l, -.04), .05, .032, BARE);
    }
  }
  // set down in the meadow
  const c = Math.cos(p.heading) * .01, s = Math.sin(p.heading) * .01, W = new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, .01, 0, p.x, p.y, p.z, 1]);
  for (let i = 0; i < tubes.length; i += TUBE) {
    for (let q = 0; q < 4; q++) { const w = put(W, [tubes[i + q * 3], tubes[i + q * 3 + 1], tubes[i + q * 3 + 2]]); tubes[i + q * 3] = w[0]; tubes[i + q * 3 + 1] = w[1]; tubes[i + q * 3 + 2] = w[2]; }
    tubes[i + 12] *= .01; tubes[i + 13] *= .01;
  }
  const bones = new Float32Array(16 * BONES);
  m.forEach((b, i) => bones.set(mul(W, b), i * 16));
  // (its tail: a smooth curve through its points)
  const root = put(bones, TAIL_ROOT, RUMP * 16), line = p.tail ? [root, ...p.tail.slice(1)] : TAIL_REST.map((q, i) => i ? put(W, q) : root), T = line.length - 1;
  for (let i = 0; i < T; i++) {
    const at = (j: number) => line[Math.max(0, Math.min(T, j))], a = at(i), b = at(i + 1), d0 = sub(b, at(i - 1)), d1 = sub(at(i + 2), a), r = (u: number) => .00125 * Math.pow(1 - u, .75) + .00032;
    tube(a, a.map((v, k) => v + d0[k] / 6) as V3, b.map((v, k) => v - d1[k] / 6) as V3, b, r(i / T), r((i + 1) / T), TAIL);
    tubes[tubes.length - 1] = i;
  }
  return { bones, tubes: Float32Array.from(tubes), count: tubes.length / TUBE };
}
export const TAIL_ROOT: V3 = [-2.18, 0, .98];
const TAIL_REST: V3[] = [TAIL_ROOT, [-2.8, .05, .5], [-3.6, .2, .17], [-4.5, .5, .1], [-5.4, .75, .08], [-6.3, .7, .07], [-7.1, .4, .06]];
export { NECK };
