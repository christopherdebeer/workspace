"""Head turns in a take, measured in the take's own frames (not the film's).

Per frame: the largest face's head yaw and pitch (MediaPipe face landmarker, from the transformation matrix).
For each take: the biggest turn (the window where yaw changes most within ~0.75 s), its first and last frame,
and the yaw before and after. Frames are the take's: frame f is shown from f/fps to (f+1)/fps.

  WORK_DIR=<dir with mp/face_landmarker.task> TAKES_DIR=<dir with gNN.mp4> python3 turns.py g92 g81 g122 > turns.json
"""
import sys, os, json, math
import numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

W = os.environ.get('WORK_DIR', '/tmp')
T = os.environ.get('TAKES_DIR', W + '/hf/gen')
face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=W + '/mp/face_landmarker.task'), running_mode=vision.RunningMode.VIDEO,
    num_faces=2, output_facial_transformation_matrixes=True))

def yaw_pitch(m):
    r = np.array(m)[:3, :3]
    return math.degrees(math.atan2(-r[2, 0], math.hypot(r[0, 0], r[1, 0]))), math.degrees(math.atan2(r[2, 1], r[2, 2]))

out, base = {}, 0
for name in sys.argv[1:]:
    cap = cv2.VideoCapture(f'{T}/{name}.mp4'); fps = cap.get(cv2.CAP_PROP_FPS) or 24
    base += 10_000_000; yaw, pitch, i = [], [], 0
    while True:
        ok, f = cap.read()
        if not ok: break
        r = face.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), base + int(i * 1000 / fps))
        if r.face_landmarks:
            k = max(range(len(r.face_landmarks)), key=lambda j: np.ptp([p.x for p in r.face_landmarks[j]]))
            y, p = yaw_pitch(r.facial_transformation_matrixes[k]); yaw.append(round(y, 1)); pitch.append(round(p, 1))
        else:
            yaw.append(None); pitch.append(None)
        i += 1
    n = len(yaw); win = max(4, round(fps * 0.75))
    ys = np.array([v if v is not None else np.nan for v in yaw], float)
    # smooth over 3 frames, then the biggest change within the window
    if np.all(np.isnan(ys)):
        out[name] = {'fps': fps, 'frames': n, 'found': 0, 'turn': None, 'yaw': yaw, 'pitch': pitch}
        print(f'{name}: {n} frames, no face', file=sys.stderr); continue
    # fill gaps from the nearest found frame, smooth over 3 frames (edges padded, not zeroed)
    ok = ~np.isnan(ys); found = int(ok.sum()); ys = np.interp(np.arange(n), np.flatnonzero(ok), ys[ok])
    sm = np.convolve(np.pad(ys, 1, mode='edge'), np.ones(3) / 3, mode='valid')
    best = max(((abs(sm[min(n - 1, a + win)] - sm[a]), a) for a in range(0, max(1, n - win))), default=(0, 0))
    a = best[1]; b = min(n - 1, a + win)
    # tighten to where the motion is (frames whose step exceeds a fifth of the turn's peak step)
    steps = np.abs(np.diff(sm[a:b + 1])); thr = (steps.max() if len(steps) else 0) / 5
    idx = [a + j for j, s in enumerate(steps) if s > thr]
    a1, b1 = (idx[0], idx[-1] + 1) if idx else (a, b)
    out[name] = {'fps': fps, 'frames': n, 'found': found,
                 'turn': {'from': int(a1), 'to': int(b1), 'degrees': round(float(sm[b1] - sm[a1]), 1),
                          'yawBefore': round(float(sm[a1]), 1), 'yawAfter': round(float(sm[b1]), 1)},
                 'yaw': yaw, 'pitch': pitch}
    t = out[name]['turn']
    print(f"{name}: {n} frames at {fps:g}, face in {out[name]['found']}; biggest turn frames {t['from']}-{t['to']} "
          f"({t['from']/fps:.2f}-{t['to']/fps:.2f} s), {t['degrees']}°", file=sys.stderr)
print(json.dumps(out))
