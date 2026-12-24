// SIMCAP wrist attitude on the stage: the world frame the hands can be drawn in, and the compass gizmo that compares a
// true attitude with an estimated one. Attitudes are hand-from-world rotation matrices (rows: the hand's axes in world
// coordinates), the convention of imu.rotation and physics.earthInHand: world z up, magnetic north the horizontal part
// of Earth's field. Display only: nothing here feeds an estimator.
import {EARTH} from './model.js';

const deg = (r) => r * 180 / Math.PI, TAU = Math.PI * 2;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
export const UP = [0, 0, 1];
export const NORTH = unit([EARTH[0], EARTH[1], 0]);
export const EAST = [NORTH[1], -NORTH[0], 0];   // north × up
const mm = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const tr = (A) => [0, 1, 2].map((i) => [A[0][i], A[1][i], A[2][i]]);
/** rotation about the world vertical by d degrees, as imu.yawWorld */
const yawWorld = (d) => { const a = d * Math.PI / 180; return [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]]; };

/** the attitude an IMU filter's R stands for once a heading correction d (degrees, as single.trackSingle's) is applied:
 *  earthFrom(R, d) = R·yawWorld(d)·Earth, so R·yawWorld(d) is the estimated hand-from-world rotation */
export const headingCorrected = (R, d) => mm(R, yawWorld(d));

/** the heading correction d that brings an IMU filter's R closest to attitude Rt: what setting the heading once does
 *  (Rt = R·yawWorld(d) when the two differ in heading alone) */
export function headingOffset(R, Rt) {
  const Q = mm(tr(R), Rt); return deg(Math.atan2(Q[0][1] - Q[1][0], Q[0][0] + Q[1][1]));
}

/** display-from-hand rotation for the stage's world frame: display x east, y up, z south (so the stage's orbit, whose
 *  up is +y, keeps the world's vertical up and the home camera looks north) */
export function displayFromHand(R) {
  const A = [EAST, UP, NORTH.map((v) => -v)];
  return mm(A, tr(R));
}

/** heading of the fingers (degrees clockwise from magnetic north, null when they point nearly straight up or down),
 *  their pitch (degrees, up positive), the palm's roll about them (0 palm up), and gravity's direction in the hand */
export function readAttitude(R) {
  const distal = R[1], right = R[0], palm = R[2];
  const h = Math.hypot(dot(distal, NORTH), dot(distal, EAST));
  return {
    heading: h < .17 ? null : (deg(Math.atan2(dot(distal, EAST), dot(distal, NORTH))) + 360) % 360,
    pitch: deg(Math.asin(Math.max(-1, Math.min(1, distal[2])))),
    roll: deg(Math.atan2(right[2], palm[2])),
    up: [R[0][2], R[1][2], R[2][2]],
  };
}
export const wrap = (d) => ((d + 540) % 360) - 180;
/** truth against estimate: heading difference (degrees, signed, null if either is undefined) and tilt (angle between
 *  the two gravity directions in the hand) */
export function attitudeGap(Rt, Re) {
  const a = readAttitude(Rt), b = readAttitude(Re);
  return {heading: a.heading == null || b.heading == null ? null : wrap(b.heading - a.heading), tilt: deg(Math.acos(Math.max(-1, Math.min(1, dot(a.up, b.up)))))};
}

/** the gizmo, on a 2D canvas: a north-up compass with a needle for the fingers' heading (truth, and the estimate when
 *  there is one), an attitude ball inside (horizon from pitch and roll; the estimate's dashed), the camera's facing in
 *  the world frame, and a line or two of numbers. s is the device pixel ratio. */
export function drawCompass(g, {cx, cy, r, s = 1, truth, estimate = null, label = '', note = '', viewHeading = null}) {
  if (!truth) return;
  const T = readAttitude(truth), E = estimate ? readAttitude(estimate) : null, ri = r * .56;
  const TRUTH = '#c99a83', EST = '#eab777', at = (hd, rad) => { const a = hd * Math.PI / 180; return [cx + Math.sin(a) * rad, cy - Math.cos(a) * rad]; };
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fillStyle = 'rgba(10,14,16,.62)'; g.fill(); g.lineWidth = 1 * s; g.strokeStyle = 'rgba(255,255,255,.14)'; g.stroke();
  // the attitude ball: sky above the true horizon, ground below; the estimate's horizon dashed
  const horizon = (A) => ({off: Math.max(-1, Math.min(1, A.pitch / 90)) * ri, rot: -A.roll * Math.PI / 180});
  g.save(); g.beginPath(); g.arc(cx, cy, ri, 0, TAU); g.clip();
  const ht = horizon(T); g.translate(cx, cy); g.rotate(ht.rot);
  g.fillStyle = 'rgba(110,150,180,.30)'; g.fillRect(-ri, -ri, 2 * ri, ri + ht.off);
  g.fillStyle = 'rgba(150,108,78,.32)'; g.fillRect(-ri, ht.off, 2 * ri, ri - ht.off);
  g.strokeStyle = TRUTH; g.lineWidth = 1.6 * s; g.beginPath(); g.moveTo(-ri, ht.off); g.lineTo(ri, ht.off); g.stroke();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (E) { const he = horizon(E); g.translate(cx, cy); g.rotate(he.rot); g.strokeStyle = EST; g.setLineDash([4 * s, 3 * s]); g.beginPath(); g.moveTo(-ri, he.off); g.lineTo(ri, he.off); g.stroke(); g.setLineDash([]); g.setTransform(1, 0, 0, 1, 0, 0); }
  g.restore();
  g.beginPath(); g.arc(cx, cy, ri, 0, TAU); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1 * s; g.stroke();
  // the ring: ticks every 30°, the cardinal letters, north in amber
  for (let k = 0; k < 12; k++) { const a = at(k * 30, r - 2 * s), b = at(k * 30, r - (k % 3 ? 5 : 8) * s); g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
  g.font = `600 ${9 * s}px ui-monospace,monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['N', 'E', 'S', 'W'].forEach((c, k) => { const p = at(k * 90, r - 14 * s); g.fillStyle = k ? 'rgba(220,230,226,.7)' : '#f3c575'; g.fillText(c, ...p); });
  // the camera's facing (world frame only): a small wedge outside the ring
  if (viewHeading != null) { const p = at(viewHeading, r + 1 * s), q = at(viewHeading - 9, r - 6 * s), w = at(viewHeading + 9, r - 6 * s); g.fillStyle = 'rgba(165,255,255,.55)'; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(...w); g.closePath(); g.fill(); }
  // the needles, and the arc between them
  const needle = (hd, col, w) => { const a = at(hd, ri + 2 * s), b = at(hd, r - 3 * s); g.strokeStyle = col; g.lineWidth = w * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
  if (E && E.heading != null && T.heading != null) {
    const d = wrap(E.heading - T.heading), a0 = (T.heading - 90) * Math.PI / 180, a1 = a0 + d * Math.PI / 180;
    g.strokeStyle = 'rgba(234,183,119,.35)'; g.lineWidth = 5 * s; g.beginPath(); g.arc(cx, cy, (ri + r) / 2, Math.min(a0, a1), Math.max(a0, a1)); g.stroke();
  }
  if (T.heading != null) needle(T.heading, TRUTH, 3);
  if (E?.heading != null) needle(E.heading, EST, 2.2);
  // the numbers, above the gizmo, level with the legend (under it they crossed the raised fingers)
  const lines = [];
  if (E) { const gap = attitudeGap(truth, estimate); lines.push(`heading Δ ${gap.heading == null ? '—' : `${Math.round(gap.heading)}°`} · tilt Δ ${gap.tilt.toFixed(gap.tilt < 10 ? 1 : 0)}°`); if (label) lines.push(label); }
  else { lines.push(`heading ${T.heading == null ? '—' : `${Math.round(T.heading)}°`} · pitch ${Math.round(T.pitch)}°`); if (note) lines.push(note); }
  g.font = `${10 * s}px ui-monospace,monospace`; g.textAlign = 'right'; g.textBaseline = 'top';
  lines.forEach((t, k) => { const y = cy - r - (6 + 13 * (lines.length - k)) * s, w = g.measureText(t).width; g.fillStyle = 'rgba(10,14,16,.62)'; g.fillRect(cx + r - w - 6 * s, y - 2 * s, w + 8 * s, 14 * s); g.fillStyle = k ? 'rgba(207,216,212,.72)' : '#dfe7e3'; g.fillText(t, cx + r - 2 * s, y); });
  g.restore();
}
