"""The pilot's fitted performance (plan-takes.md part 1): William's head, smile and blink in shot 19, from take 191,
measured in the take's own frames and mapped to the film through cut G's edit (take time = film time into 19 + 0.39 s,
one anchor, speed 1: the ledger's edit for g191).

- yaw: the take's head yaw (turns.json, MediaPipe, camera-relative) scaled to the rig's turn by a measurement of the
  rig itself: the persistent head rendered through C3 at perf yaw -40, 0, +40 and measured by the same landmarker
  read -36.8, -1.0, +37.7 (at nod -15: +42.7 for +40), so perf yaw = 0.937 x take yaw;
- pitch: from one view at about 45° the landmarker reads only about a third of a nod (the rig at perf pitch 0 and -15
  read 20.9 and 15.9), and reads the take's the same way, so the take's nods about its mean are scaled by 3 (smoothed
  over five frames) around the rig's -15, which reads as the take's mean;
- smile: mouthSmile (both sides' mean) from 0.05 (none) to 0.42 (frame 48, the smile card's frame: 1);
- blink: eyeBlink (both) from 0.35 to 0.75;
- the eyes on the Stranger (the rig solves them as the head moves).
After the take (it covers shot 19 and 0.11 s of 20) the hand version's keys for 20 carry on, so the versions differ
only where there is footage. The patch version adds the take's frames registered into the card (smile.py --atlas).

  python3 fit.py <take.mp4> <face_landmarker.task> <turns.json> <atlas.json> > ../../client/dialogue/perf-19.ts
"""
import sys, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

TAKE, MODEL, TURNS, ATLAS = sys.argv[1:5]
ENTRY = 0.39          # (take seconds at the start of shot 19 in cut G: the ledger's edit.used[0] for g191)
F0 = 9                # (the first frame the film shows)
YAW_K, PITCH_K, PITCH_BASE = 0.937, 3.0, -15.0

det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL),
      running_mode=vision.RunningMode.VIDEO, output_face_blendshapes=True))
cap = cv2.VideoCapture(TAKE); fps = cap.get(cv2.CAP_PROP_FPS) or 24; smile, blink, i = [], [], 0
while True:
    ok, f = cap.read()
    if not ok: break
    r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), int(i * 1000 / fps))
    b = {c.category_name: c.score for c in r.face_blendshapes[0]} if r.face_blendshapes else None
    smile.append((b['mouthSmileLeft'] + b['mouthSmileRight']) / 2 if b else np.nan)
    blink.append((b['eyeBlinkLeft'] + b['eyeBlinkRight']) / 2 if b else np.nan); i += 1
n = len(smile)
tr = json.load(open(TURNS))['g191']
fill = lambda a: np.interp(np.arange(len(a)), np.flatnonzero(~np.isnan(a)), np.asarray(a)[~np.isnan(a)])
yaw = fill(np.array([v if v is not None else np.nan for v in tr['yaw']], float))
pitch = fill(np.array([v if v is not None else np.nan for v in tr['pitch']], float))
sm3 = lambda a, k: np.convolve(np.pad(a, k // 2, mode='edge'), np.ones(k) / k, mode='valid')
pitch = sm3(pitch, 5); smile = sm3(fill(np.array(smile)), 3); blink = fill(np.array(blink))
pm = pitch[F0:].mean()
r2 = lambda v: round(float(v), 2)
samples = [{'t': r2(f / fps - ENTRY), 'yaw': r2(YAW_K * yaw[f]), 'pitch': r2(PITCH_BASE + PITCH_K * (pitch[f] - pm)),
            'smile': r2(np.clip((smile[f] - 0.05) / 0.37, 0, 1)), 'blink': r2(np.clip((blink[f] - 0.35) / 0.4, 0, 1)),
            **({'look': 'stranger'} if f == F0 else {})} for f in range(F0, n)]
last = samples[-1]
# (shot 20 from the hand version's keys, from where the take leaves him)
tail = [{'t': 3.9, 'smile': 0.35, 'yaw': last['yaw'], 'pitch': last['pitch']}, {'t': 4.4, 'smile': 0.7}, {'t': 5.6, 'smile': 0.75},
        {'t': 6.4, 'smile': 1, 'yaw': round(last['yaw'] - 2, 2)}, {'t': 8.5, 'smile': 1}]
for k in tail: k.setdefault('blink', 0)
atlas = json.load(open(ATLAS))
patch = {'atlas': 'a-william-patch-g191.webp', 'rect': [round(x, 5) for x in atlas['rect']], 'cols': atlas['cols'], 'rows': atlas['rows'],
         'frames': atlas['frames'], 'fps': fps, 't0': r2(atlas['from'] / fps - ENTRY)}
print("/** Written by devtools/takes/fit.py: the pilot's fitted performance of shot 19 from take 191 (don't edit; rerun). */")
print("import type { PerfSample, Perf } from './takes';")
print(f"export const FIT_19: PerfSample[] = {json.dumps(samples + tail)};")
print(f"export const PATCH_19: NonNullable<Perf['patch']> = {json.dumps(patch)};")
print(f"// smile peak {max(s['smile'] for s in samples)} at t {max(samples, key=lambda s: s['smile'])['t']}; yaw {min(s['yaw'] for s in samples)}..{max(s['yaw'] for s in samples)}; pitch {min(s['pitch'] for s in samples)}..{max(s['pitch'] for s in samples)}", file=sys.stderr)
