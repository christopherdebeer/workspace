/**
 * The rig: a man as a skeleton of real proportions, posed by a few angles, his limbs as boxes along his bones.
 *
 * Proportions are fractions of standing height H (Drillis and Contini's segment lengths, the ones Winter's
 * biomechanics tables use): hip joint 0.530 H, knee 0.285, ankle 0.039, shoulder 0.818, eyes 0.936, top of head 1.0;
 * upper arm 0.186 H, forearm 0.146, hand 0.108, thigh 0.245, shank 0.246, foot 0.152. Widths are a man's: hip joints
 * 17 cm apart, shoulder joints 36 cm, a head 19 cm wide and 23 deep-to-tall.
 *
 * Local frame as the rest of the film has it: he faces +x, +y is up, his right is +z, the origin on the floor under
 * his hips. A pose is the blocking's (`Pose` in world.ts): sitting (0 standing to 1 seated), the stride's phase,
 * the head's turn and bow, knees turned aside; and what his hands hold. The legs and trunk are posed by angles;
 * the hands are put where they hold something (the book, the notebook, his thighs) and the arms reach them by
 * two-bone IK, the elbow dropping down and out as an elbow does.
 */
import { cross, dot, lerp, norm, rotY, smooth, sub, type V3 } from './m';
import type { Box, Q } from './gl';

export interface RigPose {
  x: number; z: number; yaw: number; sit: number; walk: number; aside?: number; head?: number; bow?: number; sway?: number;
  /** what his hands are doing: the book open in them, the notebook (closed in his hands, open on his knee to write,
   * lowered to his lap), or nothing (seated: hands on the thighs; standing: at his sides) */
  holds?: 'book' | 'notebook' | 'notebook-open' | 'notebook-low';
}
export interface RigLook { body: V3; head: V3; face: V3; prop: V3; height: number }
export interface Rigged { head: V3; joints: V3[]; faces: V3; boxes: Box[] }

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mulv = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const D = Math.PI / 180;
/** a direction in the sagittal plane, `a` radians forward of straight down (toward +x), tipped `out` toward z */
const down = (a: number, out = 0): V3 => norm([Math.sin(a), -Math.cos(a), out]);
const up = (a: number): V3 => [Math.sin(a), Math.cos(a), 0];

/** the quaternion of the frame whose axes are x, y, z (orthonormal, right-handed) */
function quatFromAxes(x: V3, y: V3, z: V3): Q {
  const t = x[0] + y[1] + z[2];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
/** a frame with its y along `along`, its z as near `side` as that allows */
function frame(along: V3, side: V3): [V3, V3, V3] {
  const y = norm(along); let z = sub(side, mulv(y, dot(side, y)));
  if (Math.hypot(...z) < 1e-6) z = Math.abs(y[0]) < 0.9 ? cross([1, 0, 0], y) : cross([0, 0, 1], y);
  z = norm(z); return [cross(y, z), y, z];
}

/** two-bone IK: the elbow (or knee) for a limb from a to the target t, lengths l1, l2, bending toward `hint` */
function ik(a: V3, t: V3, l1: number, l2: number, hint: V3): V3 {
  let d = sub(t, a), L = Math.hypot(...d);
  const reach = (l1 + l2) * 0.999;
  if (L > reach) { d = mulv(d, reach / L); L = reach; }
  const u = norm(d), cosA = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const h = norm(sub(hint, mulv(u, dot(hint, u))));
  return add(a, add(mulv(u, Math.cos(A) * l1), mulv(h, Math.sin(A) * l1)));
}

/**
 * Pose a man. Returns his boxes (already in the world), his head's centre, his COCO-18 joints and which way his
 * face points; the prop his hands hold is among the boxes, classed by its colour as the props were.
 */
export function rig(p: RigPose, look: RigLook): Rigged {
  const H = look.height, k = smooth(p.sit), stand = 1 - k;
  const L = { thigh: 0.245 * H, shank: 0.246 * H, upper: 0.186 * H, fore: 0.146 * H, hand: 0.108 * H, foot: 0.152 * H, spine: (0.818 - 0.53) * H, neck: 0.05 * H };
  const ankleH = 0.039 * H;

  // ── legs: thigh angle forward of down, knee flexion; a stride while standing, seated at 80°/86°
  const ph = p.walk, stride = stand * (p.walk ? 1 : 0);
  const legs = ([1, -1] as const).map((side, i) => {
    const s = Math.sin(ph + (i ? Math.PI : 0));
    const thighA = lerp(0, 80 * D, k) + stride * 22 * D * s, kneeF = lerp(0, 86 * D, k) + stride * Math.max(0, 40 * D * Math.sin(ph + (i ? Math.PI : 0) + 1.1));
    return { side, thighA, shankA: thighA - kneeF, out: (p.aside ?? 0) * -0.35 };
  });
  // (the hips: over the feet standing, on the seat sitting (a little back of the old origin), the height the legs give
  // standing and the seat's when seated; leaning the trunk forward through the rise)
  const hipStandY = ankleH + L.shank + L.thigh;
  const hipY = lerp(hipStandY - stride * 0.015 * (1 + Math.cos(2 * ph)), 0.57, k), hipX = lerp(0, -0.1, k);
  const pelvis: V3 = [hipX, hipY, 0];
  const lean = lerp(3 * D, 6 * D, k) + 28 * D * Math.sin(Math.PI * k) * (k > 0.02 && k < 0.98 ? 1 : 0);
  const J: Record<string, V3> = {};
  for (const g of legs) {
    const hip: V3 = [pelvis[0], pelvis[1], g.side * 0.085];
    const knee = add(hip, mulv(down(g.thighA, g.out), L.thigh));
    const ankle = add(knee, mulv(down(g.shankA, g.out * 0.4), L.shank));
    const toe = add(ankle, [L.foot * 0.75, -ankleH * 0.7, g.out * 0.05]);
    const n = g.side > 0 ? 'R' : 'L';
    J[`hip${n}`] = hip; J[`knee${n}`] = knee; J[`ankle${n}`] = ankle; J[`toe${n}`] = toe;
  }

  // ── trunk, neck and head
  const c7 = add(pelvis, mulv(up(lean), L.spine));
  const chestMid = add(pelvis, mulv(up(lean), L.spine * 0.62));
  J.shoulderR = add(c7, [-0.02, -0.03, 0.18]); J.shoulderL = add(c7, [-0.02, -0.03, -0.18]);
  const bow = p.bow ?? 0, turn = p.head ?? 0;
  // (the neck bows forward with the head; the head pitches further when he reads)
  const neckA = lean + 12 * D + 18 * D * bow, headPitch = 14 * D * bow;
  const c1 = add(c7, mulv(up(neckA), L.neck + 0.03));
  // the head's own frame: forward turned by `turn` about the vertical, pitched down by headPitch
  const fwd0 = rotY([1, 0, 0], turn), side0 = rotY([0, 0, 1], turn);
  const hy = norm(add(mulv([0, 1, 0], Math.cos(headPitch)), mulv(fwd0, Math.sin(headPitch))));
  const [hx, , hz] = frame(hy, side0);
  const headC = add(c1, add(mulv(hy, 0.1), mulv(hx, 0.015)));
  const onHead = (f: number, u: number, r: number): V3 => add(headC, add(add(mulv(hx, f), mulv(hy, u)), mulv(hz, r)));
  J.nose = onHead(0.105, -0.02, 0); J.eyeR = onHead(0.085, 0.03, 0.033); J.eyeL = onHead(0.085, 0.03, -0.033);
  J.earR = onHead(-0.005, 0.01, 0.095); J.earL = onHead(-0.005, 0.01, -0.095); J.neck = c7;

  // ── what the hands hold, and where the hands go
  const props: { c: V3; s: V3; f: [V3, V3, V3] }[] = [];
  let handR: V3, handL: V3;
  const chestFwd = add(chestMid, [0.12, 0, 0]);
  // (the hands that hold the book, as parts: palm behind the cover, fingers up its back, the thumb on the page)
  const grips: { c: V3; s: V3; f: [V3, V3, V3] }[] = [];
  if (p.holds === 'book') {
    // an open paperback (11 × 18 cm a page, 22 × 18 open, 2.4 cm of pages) held 33 cm from his eyes, tilted to face
    // them: its spine on the line from his eyes, the page 55° from the horizontal, a shallow V. Each half is its
    // cover board behind and its pages in five strips from the spine out: the paper curving up out of the gutter
    // and flat by a third of the way across, as a paperback's does when it's held open.
    const eyes = mid(J.eyeR, J.eyeL), gaze = norm(add(rotY([1, 0, 0], 0), [0, -1.25, 0]));
    const bc = add(eyes, mulv(gaze, 0.33));
    const pageN = norm(mulv(gaze, -1)), along: V3 = [0, 0, 1];
    const yAx = norm(cross(along, pageN)); // up the page, away from him and up
    const W = 0.11, N = 5, lift = (z: number) => 0.011 * Math.sin(Math.min(1, z / 0.04) * Math.PI / 2);
    for (const s of [1, -1]) {
      const open = s * 10 * D;
      const nrm = norm(add(mulv(pageN, Math.cos(open)), mulv(along, -Math.sin(open))));  // this half's face normal
      const acr = norm(cross(yAx, nrm)), out = dot(acr, along) * s > 0 ? acr : mulv(acr, -1);    // across it, outward
      // (the cover board, 3 mm, a little larger than the pages, behind them)
      props.push({ c: add(bc, add(mulv(out, W / 2), mulv(nrm, -0.004))), s: [0.003, 0.185, W + 0.003], f: [nrm, yAx, norm(cross(nrm, yAx))] });
      for (let i = 0; i < N; i++) {
        const z0 = (i / N) * W, z1 = ((i + 1) / N) * W, zc = (z0 + z1) / 2, h0 = lift(z0), h1 = lift(z1);
        const slope = Math.atan2(h1 - h0, z1 - z0), tn = norm(add(mulv(nrm, Math.cos(slope)), mulv(out, -Math.sin(slope))));
        const c = add(bc, add(mulv(out, zc), mulv(nrm, (h0 + h1) / 2 - 0.0025)));
        props.push({ c, s: [0.005, 0.18, Math.hypot(z1 - z0, h1 - h0)], f: [tn, yAx, norm(cross(tn, yAx))] });
      }
      // (the hand: its palm behind the cover at the outer edge, low; four fingers up the back; the thumb across the
      // page, pointing in toward the spine and a little up; the side of the hand round the edge)
      const edge = add(bc, add(mulv(out, W - 0.012), mulv(yAx, -0.035)));
      const back = mulv(nrm, -1), fx: [V3, V3, V3] = [nrm, yAx, norm(cross(nrm, yAx))];
      grips.push({ c: add(edge, add(mulv(back, 0.022), mulv(out, -0.02))), s: [0.028, 0.085, 0.075], f: fx });
      for (let k = 0; k < 4; k++) grips.push({ c: add(edge, add(mulv(back, 0.013), add(mulv(out, -0.045 + k * 0.016), mulv(yAx, 0.075)))), s: [0.016, 0.07, 0.015], f: fx });
      grips.push({ c: add(edge, add(mulv(out, 0.006), mulv(back, 0.006))), s: [0.03, 0.08, 0.016], f: fx });
      const thumbDir = norm(add(mulv(out, -1), mulv(yAx, 0.55))), tf = frame(thumbDir, nrm);
      grips.push({ c: add(edge, add(mulv(thumbDir, 0.03), mulv(nrm, lift(W) + 0.009))), s: [0.017, 0.058, 0.02], f: [tf[2], tf[1], mulv(tf[0], -1)] });
    }
    // (his hands at the book's outer edges, a little below the middle, thumbs on the pages)
    handR = add(bc, add(mulv(along, W - 0.01), mulv(yAx, -0.035))); handL = add(bc, add(mulv(along, -(W - 0.01)), mulv(yAx, -0.035)));
  } else if (p.holds === 'notebook-open') {
    // open on his right knee (18 × 14 cm open), the pen hand over it, the other holding its edge
    const kn = mid(J.kneeR, J.hipR), nc = add(kn, [0.08, 0.095, 0.0]);
    props.push({ c: nc, s: [0.14, 0.012, 0.18], f: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] });
    handR = add(nc, [0.03, 0.025, 0.075]); handL = add(nc, [0, 0.015, -0.1]);
  } else if (p.holds === 'notebook' || p.holds === 'notebook-low') {
    // closed (9 × 14 cm) in both hands, before him or lowered to his lap
    const nc = p.holds === 'notebook' ? add(chestFwd, [0.18, -0.2, 0]) : add(mid(mid(J.kneeR, J.hipR), mid(J.kneeL, J.hipL)), [0.05, 0.1, 0]);
    props.push({ c: nc, s: [0.14, 0.02, 0.09], f: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] });
    handR = add(nc, [0, 0.0, 0.06]); handL = add(nc, [0, 0.0, -0.06]);
  } else if (k > 0.5) {
    // seated, nothing in hand: palms on the thighs, toward the knees
    handR = add(mid(J.hipR, J.kneeR), [0.08, 0.09, 0.02]); handL = add(mid(J.hipL, J.kneeL), [0.08, 0.09, -0.02]);
  } else {
    // standing: at his sides, swinging with the stride
    const sw = stride * 18 * D * Math.sin(ph);
    handR = add(J.shoulderR, mulv(down(-sw, 0.08), L.upper + L.fore * 0.98)); handL = add(J.shoulderL, mulv(down(sw, -0.08), L.upper + L.fore * 0.98));
  }
  // (the wrist a hand's palm short of where the hand holds)
  for (const [n, h] of [['R', handR], ['L', handL]] as const) {
    const sh = n === 'R' ? J.shoulderR : J.shoulderL, s = n === 'R' ? 1 : -1;
    const wrist = add(h, mulv(norm(sub(sh, h)), 0.07));
    J[`wrist${n}`] = wrist; J[`hand${n}`] = h;
    J[`elbow${n}`] = ik(sh, wrist, L.upper, L.fore, [-0.3, -1, 0.55 * s]);
  }

  // ── the boxes along the bones, then into the world (yaw about the origin, then his place)
  const out: { c: V3; s: V3; f: [V3, V3, V3]; col: V3 }[] = [];
  const bone = (a: V3, b: V3, w: number, d: number, col: V3, side: V3 = [0, 0, 1], over = 0) => {
    const f = frame(sub(b, a), side), len = dist(a, b) + over;
    out.push({ c: mid(a, b), s: [d, len, w], f, col });
  };
  const B = look.body;
  bone(add(pelvis, [-0.01, -0.06, 0]), add(pelvis, mulv(up(lean), 0.14)), 0.34, 0.23, B);
  bone(add(pelvis, mulv(up(lean), 0.12)), add(pelvis, mulv(up(lean), L.spine * 0.55)), 0.32, 0.21, B);
  bone(add(pelvis, mulv(up(lean), L.spine * 0.5)), add(c7, mulv(up(lean), -0.02)), 0.38, 0.24, B);
  bone(c7, c1, 0.11, 0.11, look.head);
  for (const n of ['R', 'L'] as const) {
    bone(J[`hip${n}`], J[`knee${n}`], 0.155, 0.16, B, [0, 0, 1], 0.08);
    bone(J[`knee${n}`], J[`ankle${n}`], 0.11, 0.115, B, [0, 0, 1], 0.04);
    bone(add(J[`ankle${n}`], [-0.05, -0.02, 0]), J[`toe${n}`], 0.1, 0.075, B);
    bone(J[`shoulder${n}`], J[`elbow${n}`], 0.1, 0.1, B, [0, 0, 1], 0.05);
    bone(J[`elbow${n}`], J[`wrist${n}`], 0.085, 0.08, B, [0, 0, 1], 0.03);
    if (!grips.length) bone(J[`wrist${n}`], add(J[`hand${n}`], mulv(norm(sub(J[`hand${n}`], J[`wrist${n}`])), 0.07)), 0.085, 0.035, look.head);
    else bone(J[`wrist${n}`], add(J[`wrist${n}`], mulv(norm(sub(J[`hand${n}`], J[`wrist${n}`])), 0.035)), 0.06, 0.04, look.head);
    // (the cuff: the jacket's sleeve ends a little wider than the forearm, 2 cm short of the wrist)
    const fa = norm(sub(J[`wrist${n}`], J[`elbow${n}`]));
    bone(add(J[`wrist${n}`], mulv(fa, -0.07)), add(J[`wrist${n}`], mulv(fa, -0.015)), 0.105, 0.1, B);
  }
  // (the head: 21 cm front to back, 23 tall, 19 wide; a nose block on its front says which way it faces)
  out.push({ c: headC, s: [0.21, 0.23, 0.19], f: [hx, hy, hz], col: look.head });
  out.push({ c: add(onHead(0.105, -0.025, 0), mulv(hx, 0.01)), s: [0.04, 0.06, 0.05], f: [hx, hy, hz], col: look.face });
  for (const pr of props) out.push({ ...pr, col: look.prop });
  for (const g of grips) out.push({ ...g, col: look.head });

  // into the world: yaw about the origin, his place, and the ride's sway at the head and shoulders
  const sway = p.sway ?? 0, swayAt = (y: number) => sway * smooth((y - hipY) / (headC[1] - hipY));
  const W = (l: V3): V3 => { const r = rotY(l, p.yaw); return [p.x + r[0], r[1], p.z + r[2] + swayAt(l[1])]; };
  const Wd = (v: V3): V3 => rotY(v, p.yaw);
  const boxes: Box[] = out.map((o) => {
    const [x, y, z] = o.f.map(Wd) as [V3, V3, V3];
    return { c: W(o.c), s: o.s, yaw: 0, q: quatFromAxes(x, y, z), col: o.col, e: 0, tag: 'fig' };
  });
  const coco = [J.nose, J.neck, J.shoulderR, J.elbowR, J.wristR, J.shoulderL, J.elbowL, J.wristL, J.hipR, J.kneeR, J.ankleR, J.hipL, J.kneeL, J.ankleL, J.eyeR, J.eyeL, J.earR, J.earL].map(W);
  return { head: W(headC), joints: coco, faces: rotY([1, 0, 0], p.yaw + turn), boxes };
}
