// SIMCAP · the camera as an approximate finger truth: MediaPipe's hand landmarker (21 points per frame, in metres about
// the hand) turned into the simulator's 19 joint angles: every finger's flexion and spread and the thumb's three
// coordinates, measured in the palm's own frame. The library
// (pinned) and its model are fetched on first use, about 22 MB, then cached by the browser. Camera pose estimates are
// approximate, worst when fingers curl out of view; treat them as a reference to compare against, not ground truth.
import {JOINTS, synergy} from './pose.mjs';

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
export const iOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const unit = (u) => { const n = Math.hypot(...u) || 1; return u.map((v) => v / n); };
const DEG = 180 / Math.PI, clamp01 = (v) => Math.max(0, Math.min(1, v));
const bend = (a, b, c) => {            // the angle between segment a→b and segment b→c, degrees (0 = straight)
  const u = sub(b, a), v = sub(c, b);
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * DEG;
};
const clampJ = (i, v) => Math.max(JOINTS[i].min, Math.min(JOINTS[i].max, v));
const SPREAD = [-8, -2, 6, 14];          // the simulator's resting finger directions in the palm (pose.mjs), degrees
const REST = synergy([0, 0, 0, 0, 0]);

/** the palm's frame from the landmarks: y wrist → middle-finger knuckle, x across the knuckles toward the little
 *  finger, z normal to the palm. z's sign depends on which hand and how the tracker mirrors it, so only |z| is used. */
function palmFrame(L) {
  const y = unit(sub(L[9], L[0])), a = sub(L[17], L[5]), x = unit(a.map((v, i) => v - dot(a, y) * y[i]));
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return (u) => [dot(u, x), dot(u, y), dot(u, z)];
}

/** 19 joint angles → q (5 flexions, 0 open … 1 closed), inverting synergy: fingers by their summed bend, the thumb by
 *  the mean of its three coordinates' fractions */
export function qFromJoints(j) {
  const q = [clamp01(((j[0] - 12) / 45 + j[1] / 35 + (j[2] - 5) / 58) / 3)];
  for (let f = 0; f < 4; f++) { const o = 3 + 4 * f; q.push(clamp01((j[o] + j[o + 1] + j[o + 2] - 14) / 189)); }
  return q;
}

/** 21 landmarks ({x,y,z}, metres: MediaPipe's world landmarks) → {joints (19, the simulator's order), q}.
 *  Fingers: MCP flexion as the proximal phalanx's angle out of the palm plane, PIP and DIP as the bends between
 *  segments, abduction as its direction in the palm plane less the simulator's resting spread (faded out as the finger
 *  flexes past about 70°, where that direction is ill-defined). Thumb (the simulator's v2 thumb): thumb.cmc from the
 *  metacarpal's swing across the palm (averaged with the MCP bend it drives), thumb.opp from the metacarpal's lift out
 *  of the palm plane, thumb.ip as the IP bend. */
export function jointsFromLandmarks(L) {
  const F = palmFrame(L), measured = new Array(JOINTS.length).fill(0);
  const m = unit(F(sub(L[2], L[1])));
  const swing = Math.atan2(-m[0], m[1]) * DEG, lift = Math.asin(Math.min(1, Math.abs(m[2]))) * DEG;
  measured[0] = ((40 - swing) / 0.55 + bend(L[1], L[2], L[3]) / 0.8) / 2;
  measured[1] = (lift - 8) / 0.6;
  measured[2] = bend(L[2], L[3], L[4]);
  [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].forEach(([k, p, d, t], f) => {
    const o = 3 + 4 * f, u = F(sub(L[p], L[k])), plane = Math.hypot(u[0], u[1]), w = clamp01((plane / Math.hypot(...u) - 0.2) / 0.3);
    measured[o] = Math.atan2(Math.abs(u[2]), plane) * DEG;
    measured[o + 1] = bend(L[k], L[p], L[d]);
    measured[o + 2] = bend(L[p], L[d], L[t]);
    measured[o + 3] = w * (Math.atan2(u[0], Math.abs(u[1])) * DEG - SPREAD[f]);
  });
  const joints = measured.map((v, i) => clampJ(i, v));
  return {joints, q: qFromJoints(joints), measured};
}

/** an open-hand zero: `zero` is a {joints} (preferably the unclamped `measured` angles) taken with the hand held flat.
 *  Every joint is then read from its zero, with the simulator's rest pose added back, clamped, and q recomputed. Working
 *  on unclamped angles matters: a real resting spread can sit past the simulator's ±15° abduction limit (the first
 *  camera recording read the little finger at about +27°), and zeroing a clamped value would leave it pinned there. */
export function applyZero({joints, q, measured}, zero) {
  if (!zero) return {joints, q};
  const base = measured || joints, ref = zero.measured || zero.joints;
  const out = base.map((v, i) => clampJ(i, v - ref[i] + REST[i]));
  return {joints: out, q: qFromJoints(out)};
}

/** starts the camera into `video` and runs the landmarker on every new frame: onHand({hostT, joints, q, world, image,
 *  handedness, score}) or onHand(null) when no hand is seen */
export async function startHandCam(video, {facing = 'user', delegate = iOS ? 'CPU' : 'GPU', onHand, onStatus = () => {}} = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('this browser gives pages no camera');
  onStatus('asking for the camera…');
  const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: facing, width: {ideal: 640}, height: {ideal: 480}}, audio: false});
  video.srcObject = stream; video.muted = true; video.playsInline = true; await video.play();
  onStatus('loading the hand tracker (about 22 MB, once)…');
  const url = `${VISION}/vision_bundle.mjs`, {FilesetResolver, HandLandmarker} = await import(/* @vite-ignore */ url);
  const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
  let landmarker;
  try { landmarker = await HandLandmarker.createFromOptions(files, {baseOptions: {modelAssetPath: MODEL, delegate}, runningMode: 'VIDEO', numHands: 1}); }
  catch (e) { if (delegate === 'CPU') throw e; landmarker = await HandLandmarker.createFromOptions(files, {baseOptions: {modelAssetPath: MODEL, delegate: 'CPU'}, runningMode: 'VIDEO', numHands: 1}); }
  onStatus('tracking');
  let running = true, last = -1, frames = 0, t0 = performance.now();
  const loop = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== last) {
      last = video.currentTime; frames++;
      const now = performance.now(), r = landmarker.detectForVideo(video, now);
      if (r.worldLandmarks?.length) {
        const world = r.worldLandmarks[0], {joints, q, measured} = jointsFromLandmarks(world);
        onHand({hostT: now, joints, q, measured, world, image: r.landmarks[0], handedness: r.handedness?.[0]?.[0]?.categoryName ?? null, score: r.handedness?.[0]?.[0]?.score ?? null});
      } else onHand(null);
    }
    video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
  };
  loop();
  return {
    get fps() { return frames / ((performance.now() - t0) / 1000); },
    stop() { running = false; landmarker.close?.(); for (const t of stream.getTracks()) t.stop(); video.srcObject = null; },
  };
}
