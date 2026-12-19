// SIMCAP · the camera as an approximate finger truth: MediaPipe's hand landmarker (21 points per frame, in metres about
// the hand) turned into the simulator's 19 joint angles. Fingers: the bend at MCP, PIP and DIP straight from the
// points; abduction left at 0. Thumb: its MCP and IP bend mapped onto the simulator's one thumb coordinate. The library
// (pinned) and its model are fetched on first use, about 22 MB, then cached by the browser. Camera pose estimates are
// approximate, worst when fingers curl out of view; treat them as a reference to compare against, not ground truth.
import {JOINTS, synergy} from './pose.mjs';

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
export const iOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
const bend = (a, b, c) => {            // the angle between segment a→b and segment b→c, degrees (0 = straight)
  const u = sub(b, a), v = sub(c, b), d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return Math.acos(Math.max(-1, Math.min(1, d / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180 / Math.PI;
};
const clampJ = (i, v) => Math.max(JOINTS[i].min, Math.min(JOINTS[i].max, v));

/** 21 landmarks ({x,y,z}, world or image) → {joints (19, the simulator's order), q (5 flexions, 0 open … 1 closed)} */
export function jointsFromLandmarks(L) {
  const thumbBend = bend(L[1], L[2], L[3]) + bend(L[2], L[3], L[4]);
  const qThumb = Math.max(0, Math.min(1, (thumbBend - 10) / 100));
  const joints = synergy([qThumb, 0, 0, 0, 0]), q = [qThumb];
  [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].forEach(([m, p, d, t], f) => {
    const o = 3 + 4 * f;
    joints[o] = clampJ(o, bend(L[0], L[m], L[p]));
    joints[o + 1] = clampJ(o + 1, bend(L[m], L[p], L[d]));
    joints[o + 2] = clampJ(o + 2, bend(L[p], L[d], L[t]));
    joints[o + 3] = 0;
    q.push(Math.max(0, Math.min(1, (joints[o] + joints[o + 1] + joints[o + 2] - 14) / 189)));   // synergy's range: 14° … 203°
  });
  return {joints, q};
}

/** an open-hand zero: `zero` is a {joints, q} taken with the hand held flat. Each finger joint is measured from its
 *  zero (the simulator's rest bend added back), the thumb's coordinate rescaled from its zero; q recomputed. */
export function applyZero({joints, q}, zero) {
  if (!zero) return {joints, q};
  const rest = synergy([0, 0, 0, 0, 0]), out = synergy([0, 0, 0, 0, 0]);
  const qT = zero.q[0] < 0.9 ? Math.max(0, Math.min(1, (q[0] - zero.q[0]) / (1 - zero.q[0]))) : q[0];
  const th = synergy([qT, 0, 0, 0, 0]); for (let i = 0; i < 3; i++) out[i] = th[i];
  const qs = [qT];
  for (let f = 0; f < 4; f++) {
    const o = 3 + 4 * f;
    for (let k = 0; k < 3; k++) out[o + k] = clampJ(o + k, joints[o + k] - zero.joints[o + k] + rest[o + k]);
    out[o + 3] = 0;
    qs.push(Math.max(0, Math.min(1, (out[o] + out[o + 1] + out[o + 2] - 14) / 189)));
  }
  return {joints: out, q: qs};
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
        const world = r.worldLandmarks[0], {joints, q} = jointsFromLandmarks(world);
        onHand({hostT: now, joints, q, world, image: r.landmarks[0], handedness: r.handedness?.[0]?.[0]?.categoryName ?? null, score: r.handedness?.[0]?.[0]?.score ?? null});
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
