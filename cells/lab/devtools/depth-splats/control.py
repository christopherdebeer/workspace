"""Negative control for the camera audit: a survey that only turns on the spot must raise the low-parallax warning.

  python3 control.py

Synthesises 13 views from one real frame (A/0000) by rotating a virtual pinhole camera about its own centre (yaw
0–12°, a little pitch and roll), i.e. the exact homography K R K⁻¹, then crops the centre so no view has empty
borders. There is no translation, so there is no depth to recover: either the solver refuses, or it returns a model
whose triangulation angles and camera path are tiny. Either outcome must be flagged; a confident model is a failure
of the audit. Writes WORK/control/rotation/{images, audit.json}.
"""
import cv2, numpy as np
from common import WORK, frame_path, write_json
from sfm import solve, report

src = cv2.imread(str(frame_path('A', 0)))
h, w = src.shape[:2]
f = 2380.0                       # the focal length the real surveys solve to
K = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]])
cw, ch = int(w * 0.72), int(h * 0.72)
x0, y0 = (w - cw) // 2, (h - ch) // 2
root = WORK / 'control' / 'rotation'
gen = root / 'src'; gen.mkdir(parents=True, exist_ok=True)
images = {}
for i in range(13):
    yaw, pitch, roll = np.radians(i * 1.0), np.radians(0.25 * np.sin(i)), np.radians(0.2 * np.cos(i))
    R = cv2.Rodrigues(np.array([pitch, yaw, roll]))[0]
    H = K @ R @ np.linalg.inv(K)
    img = cv2.warpPerspective(src, H, (w, h), flags=cv2.INTER_LANCZOS4)[y0:y0 + ch, x0:x0 + cw]
    p = gen / f'{i:04d}.jpg'; cv2.imwrite(str(p), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    images[f'R/{i:04d}.jpg'] = p
recs = solve(root / 'solve', images)
a = report('rotation', recs, list(images), {'expected': 'low_parallax_warning true', 'yaw_deg': [0, 12], 'translation': 0})
a['passed'] = bool(a['low_parallax_warning'])
write_json(root / 'audit.json', a)
print('control', 'PASSED: warning raised' if a['passed'] else 'FAILED: a pure rotation produced a confident model')
