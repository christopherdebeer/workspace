"""Experiment A's measurements, on the lab's renders (evaluate.mjs):
1. Regression at the reference: the head through the identity card's own camera against the card: the landmarks'
   2D disagreement (cm, after one similarity) and the fine-structure correlation of the face (the warp test).
2. Independence: the camera 30° round a still head against the head turned 30° the other way before a still camera.
   The same picture of the face, up to the lighting on the clay; the face's pixels compared.
3. Experiment 0a again, on the canonical head (Astra's ask): the landmarker run on the camera sweep, residuals in
   the four categories against the unturned render.
  python3 measure.py <face_landmarker.task> <renders dir>
"""
import sys, os, json, numpy as np, cv2
MODEL, RD = sys.argv[1:3]
here = os.path.dirname(__file__)
sys.argv = [sys.argv[0], MODEL, RD]
exec(open(os.path.join(here, 'consistency.py')).read().split("pts, ims = {}, {}")[0])
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
CAT = {'structural': RIGID, 'expression': R['lids'] + R['brows'] + R['mouth'], 'silhouette': OVAL}
def lm(img):
    rgb = np.ascontiguousarray(img[..., ::-1]); h, w = rgb.shape[:2]
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    return None if not r.face_landmarks else np.array([[p.x * w, p.y * h, p.z * w] for p in r.face_landmarks[0]])
def cats(L, A, dims=3):
    T, Rm = similarity(L[RIGID][:, :dims] if dims == 3 else np.c_[L[RIGID][:, :2], np.zeros(len(RIGID))], A[RIGID][:, :dims] if dims == 3 else np.c_[A[RIGID][:, :2], np.zeros(len(RIGID))])
    Lx = L if dims == 3 else np.c_[L[:, :2], np.zeros(len(L))]; Ax = A if dims == 3 else np.c_[A[:, :2], np.zeros(len(A))]
    P = T(Lx); cm = 6.4 / np.linalg.norm(A[468, :2] - A[473, :2])
    return {k: round(float(np.median(np.linalg.norm(P[v] - Ax[v], axis=1)) * cm), 2) for k, v in CAT.items()}
out = {}
# 1. regression
card = cv2.imread(os.path.join(here, '../../static/dialogue/a-william-direct.webp'), cv2.IMREAD_UNCHANGED)
cb = (card[..., :3] * (card[..., 3:] / 255) + 41 * (1 - card[..., 3:] / 255)).astype(np.uint8)
ref = cv2.imread(os.path.join(RD, 'ref-close.png'))
Lc, Lr = lm(cb), lm(ref)
out['reference_2d_cm'] = cats(Lr, Lc, dims=2)
# (the fine-structure test: the render warped onto the card through the shared mesh)
from scipy.spatial import Delaunay
tri = Delaunay(Lc[:468, :2]).simplices
def warp_to(Bi, B, Ai, A):
    o = np.zeros_like(Ai); got = np.zeros(Ai.shape[:2], np.uint8)
    for t in tri:
        a, b = A[t, :2].astype(np.float32), B[t, :2].astype(np.float32); x, y, w, h = cv2.boundingRect(a)
        if w < 1 or h < 1: continue
        M = cv2.getAffineTransform(b, a - np.float32([x, y])); pt = cv2.warpAffine(Bi, M, (w, h), borderMode=cv2.BORDER_REFLECT)
        m = np.zeros((h, w), np.uint8); cv2.fillConvexPoly(m, (a - [x, y]).astype(np.int32), 1); sl = (slice(y, y + h), slice(x, x + w))
        o[sl][m > 0] = pt[m > 0]; got[sl][m > 0] = 1
    return o, got
def hp(im): g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); return g - cv2.GaussianBlur(g, (0, 0), 4)
Wd, got = warp_to(ref, Lr, cb, Lc)
hull = cv2.convexHull(Lc[:468, :2].astype(np.float32)).astype(np.int32); msk = np.zeros(cb.shape[:2], np.uint8); cv2.fillConvexPoly(msk, hull, 1); msk = cv2.erode(msk, np.ones((15, 15), np.uint8)) & got
x, y = hp(cb)[msk > 0], hp(Wd)[msk > 0]; x -= x.mean(); y -= y.mean()
out['reference_fine_ncc'] = round(float((x * y).sum() / np.sqrt((x * x).sum() * (y * y).sum())), 3)
# 2. independence: the camera orbiting the neck's pivot by +30 against the head turned −30 on it (and the other way),
# the face's pixels (where either isn't background); only the lighting on the clay may differ (it's the world's)
ind = {}
for cy, hy in ((30, -30), (-30, 30)):
    a = cv2.imread(os.path.join(RD, f'close-neck-{cy}.png')).astype(np.float32); b = cv2.imread(os.path.join(RD, f'close-head-{hy}.png')).astype(np.float32)
    fg = (np.abs(a - 41).sum(2) > 12) | (np.abs(b - 41).sum(2) > 12)
    ind[f'cam {cy} vs head {hy}'] = {'mean_abs_diff': round(float(np.abs(a - b)[fg].mean()), 2), 'silhouette_iou': round(float(((np.abs(a - 41).sum(2) > 12) & (np.abs(b - 41).sum(2) > 12)).sum() / fg.sum()), 3)}
out['independence'] = ind
# 3. the landmarker's baseline on the canonical head
A0 = lm(cv2.imread(os.path.join(RD, 'close-cam-0.png'))); base = {}
for yv in (-40, -20, 20, 40):
    L = lm(cv2.imread(os.path.join(RD, f'close-cam-{yv}.png')))
    base[yv] = cats(L, A0) if L is not None else 'no face'
out['baseline_canonical'] = base
json.dump(out, open(os.path.join(RD, 'measures.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
