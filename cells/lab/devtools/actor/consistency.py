"""Experiment 0 for the persistent actor (research.md, 7): do the generated cards of one man agree with each other
well enough to share one face?

Every card (and every in-place face reference) is fitted with MediaPipe's face landmarker (Apache 2.0; the
face_landmarker.task model), which places the same 478 points (468 face, 10 iris) on any face: the same index means
the same place on the face in every picture. Each card's points (x, y in pixels, z the model's depth, same scale) are
aligned to the anchor's (William reading) by one similarity (rotation, scale, shift) fitted on the face's rigid
parts (nose, forehead, eye corners, upper cheeks), scaled to centimetres by the rig's eye spacing (6.4 cm between
pupils), and the remaining disagreement reported per region.

Controls, so the numbers mean something:
- the floor: references edited in place from the anchor (blink, the mouth shapes): the same pixels outside a mask,
  so whatever they show in the rigid regions is the landmarker's own noise;
- the ceiling: a different man (the Stranger's cards against William's anchor): what a different identity scores.
William's other cards fall between; nearer the floor is one face, nearer the ceiling is a different man.

  python3 consistency.py <face_landmarker.task> <out dir>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
MODEL, OUT = sys.argv[1:3]
D = os.path.join(os.path.dirname(__file__), '../../static/dialogue/')
R = {
  'nose': [1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327],
  'forehead': [10, 67, 69, 104, 108, 109, 151, 297, 299, 333, 337, 338],
  'eye corners': [33, 133, 362, 263],
  'cheekbones': [50, 280, 116, 345, 123, 352, 117, 346],
  'jaw': [172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397],
  'lids': [159, 145, 386, 374, 158, 153, 385, 380],
  'brows': [70, 63, 105, 66, 107, 336, 296, 334, 293, 300],
  'mouth': [0, 13, 14, 17, 61, 291, 78, 308, 37, 267, 84, 314],
}
RIGID = R['nose'] + R['forehead'] + R['eye corners'] + R['cheekbones']
IRIS = (468, 473)   # (the two iris centres)
CARDS = [
  ('william-direct', 'anchor'), ('william-heard', 'william'), ('william-turn-c3', 'william'), ('william-window', 'william'),
  ('william-turn-window', 'william'), ('william-leaving', 'william'), ('william-to-lens', 'william'), ('william-leaving-turned', 'william'),
  ('william-direct-blink', 'floor'), ('william-direct-sorry', 'floor'), ('william-direct-ex', 'floor'), ('william-direct-lens', 'floor'),
  ('stranger-c2', 'other'), ('stranger-c4', 'other'), ('stranger-window-a', 'other'), ('stranger-rising', 'other'),
]
opts = vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1, output_facial_transformation_matrixes=True)
det = vision.FaceLandmarker.create_from_options(opts)
def fit(name):
    im = cv2.imread(D + f'a-{name}.webp', cv2.IMREAD_UNCHANGED)
    if im is None: return None, None
    a = im[..., 3:4].astype(np.float32) / 255 if im.shape[2] == 4 else 1
    rgb = (im[..., :3][..., ::-1] * a + 128 * (1 - a)).astype(np.uint8)
    h, w = rgb.shape[:2]
    # (a small face in a large card: the landmarker sees better on a crop round the head, found on a first pass)
    res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
    if not res.face_landmarks: return None, rgb
    L = np.array([[p.x * w, p.y * h, p.z * w] for p in res.face_landmarks[0]])
    x0, y0 = L[:, :2].min(0); x1, y1 = L[:, :2].max(0); s = max(x1 - x0, y1 - y0) * 0.9
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; X0, Y0 = int(max(0, cx - 1.5 * s)), int(max(0, cy - 1.5 * s)); X1, Y1 = int(min(w, cx + 1.5 * s)), int(min(h, cy + 1.5 * s))
    crop = np.ascontiguousarray(rgb[Y0:Y1, X0:X1]); res2 = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=crop))
    if res2.face_landmarks:
        cw, ch = X1 - X0, Y1 - Y0
        L = np.array([[X0 + p.x * cw, Y0 + p.y * ch, p.z * cw] for p in res2.face_landmarks[0]])
    return L, rgb
def similarity(A, B):
    """B ≈ s·R·A + t, least squares (Umeyama)"""
    ma, mb = A.mean(0), B.mean(0); a, b = A - ma, B - mb
    U, S, Vt = np.linalg.svd(b.T @ a); d = np.sign(np.linalg.det(U @ Vt)); Dm = np.diag([1, 1, d])
    Rm = U @ Dm @ Vt; s = np.trace(np.diag(S) @ Dm) / (a ** 2).sum()
    return lambda X: s * (X - ma) @ Rm.T + mb, Rm
pts, ims = {}, {}
for name, _ in CARDS:
    L, rgb = fit(name)
    if L is not None: pts[name] = L; ims[name] = rgb
    print(name, 'face found' if L is not None else 'NO FACE')
A = pts['william-direct']
cm = 6.4 / np.linalg.norm(A[IRIS[0]] - A[IRIS[1]])   # (centimetres per anchor pixel, by the pupils)
rows = []
for name, kind in CARDS:
    if name not in pts or name == 'william-direct': continue
    T, Rm = similarity(pts[name][RIGID], A[RIGID])
    P = T(pts[name])
    yaw = float(np.degrees(np.arctan2(Rm[0, 2], Rm[2, 2])))
    r = {k: round(float(np.median(np.linalg.norm(P[v] - A[v], axis=1)) * cm), 2) for k, v in R.items()}
    rows.append(dict(card=name, kind=kind, rot_deg=round(yaw, 1), **r))
json.dump(rows, open(os.path.join(OUT, 'consistency.json'), 'w'), indent=1)
keys = list(R)
print(f"\n{'card':26s}{'kind':9s}{'rot':>6s}" + ''.join(f'{k[:10]:>11s}' for k in keys) + '   (cm, median per region, after aligning the rigid parts)')
for r in rows: print(f"{r['card']:26s}{r['kind']:9s}{r['rot_deg']:6.0f}" + ''.join(f"{r[k]:11.2f}" for k in keys))
# (an overlay sheet: each card's mesh, and its points aligned onto the anchor in red against the anchor's in green)
tiles = []
for name, kind in CARDS:
    if name not in ims: continue
    im = ims[name].copy()[..., ::-1].copy()
    if name in pts:
        for x, y, _ in pts[name][:468]: cv2.circle(im, (int(x), int(y)), 1, (0, 255, 255), -1)
        L = pts[name]; x0, y0 = L[:, :2].min(0); x1, y1 = L[:, :2].max(0); m = int(0.25 * (x1 - x0))
        im = im[max(0, int(y0) - m):int(y1) + m, max(0, int(x0) - m):int(x1) + m]
    im = cv2.resize(im, (200, 230)); cv2.putText(im, name.replace('william-', 'W ').replace('stranger-', 'S ')[:22], (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
    tiles.append(im)
while len(tiles) % 8: tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite(os.path.join(OUT, 'consistency-sheet.jpg'), np.vstack([np.hstack(tiles[i:i + 8]) for i in range(0, len(tiles), 8)]))

# (pairs: every card against every other, the rigid parts' median disagreement in cm (by the first card's pupils), with
# the yaw between them and each face's size in pixels: separates "a different man" from "a different angle" and
# "a smaller picture")
names = [n for n, _ in CARDS if n in pts and not n.startswith('william-direct-')]
size = {n: float(np.linalg.norm(pts[n][IRIS[0]] - pts[n][IRIS[1]])) for n in names}
M = {}
for a in names:
    for b in names:
        if a >= b: continue
        T, Rm = similarity(pts[b][RIGID], pts[a][RIGID]); P = T(pts[b])
        c = 6.4 / size[a]
        M[f'{a}|{b}'] = (round(float(np.median(np.linalg.norm(P[RIGID] - pts[a][RIGID], axis=1)) * c), 2), round(float(np.degrees(np.arctan2(Rm[0, 2], Rm[2, 2]))), 0))
json.dump({'pupil_px': size, 'pairs': M}, open(os.path.join(OUT, 'consistency-pairs.json'), 'w'), indent=1)
print('\npupil spacing, px:', {k: round(v) for k, v in size.items()})
for k, (d, yaw) in sorted(M.items(), key=lambda x: x[1][0]): print(f'{d:5.2f} cm  {yaw:5.0f}°  {k}')
