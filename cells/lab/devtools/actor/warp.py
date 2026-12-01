"""Experiment 0b: the photometric test. Each card's face is carried onto the anchor's face (William reading) through
the landmarker's shared mesh: a piecewise-affine warp, triangle by triangle, from the card's points to the anchor's,
only for triangles facing both cameras. Then compared with the anchor in the face's interior: normalised
cross-correlation of their fine structure (high-pass: the skin's lines, the brows, the nostrils, the lids' creases),
so tone and light don't count. Same face: features land on features. Different face: they don't.
  python3 warp.py <face_landmarker.task> <out dir>
"""
import sys, os, numpy as np, cv2, json
sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2]]
here = os.path.dirname(__file__); exec(open(os.path.join(here, 'consistency.py')).read().split("pts, ims = {}, {}")[0])
from scipy.spatial import Delaunay
names = ['william-direct', 'william-heard', 'william-to-lens', 'william-turn-c3', 'william-window', 'william-turn-window', 'william-direct-ex', 'stranger-c2', 'stranger-c4', 'stranger-window-a', 'stranger-rising']
P, I = {}, {}
for n in names:
    L, rgb = fit(n)
    if L is not None: P[n] = L[:468]; I[n] = rgb
A, Ai = P['william-direct'], I['william-direct']
tri = Delaunay(A[:, :2]).simplices
# (the face's interior: the hull of the points less a margin, where every warp has support)
hull = cv2.convexHull(A[:, :2].astype(np.float32)).astype(np.int32)
mask = np.zeros(Ai.shape[:2], np.uint8); cv2.fillConvexPoly(mask, hull, 255); mask = cv2.erode(mask, np.ones((15, 15), np.uint8))
def warp(n):
    B, Bi = P[n], I[n]; out = np.zeros_like(Ai); got = np.zeros(Ai.shape[:2], np.uint8)
    for t in tri:
        a, b = A[t, :2].astype(np.float32), B[t, :2].astype(np.float32)
        # (facing the card's camera: its triangle keeps the anchor's winding)
        cr = lambda u, v: u[0] * v[1] - u[1] * v[0]; sa = cr(a[1] - a[0], a[2] - a[0]); sb = cr(b[1] - b[0], b[2] - b[0])
        if sa * sb <= 0 or abs(sb) < 2: continue
        x, y, w, h = cv2.boundingRect(a); 
        if w < 1 or h < 1: continue
        M = cv2.getAffineTransform(b, a - np.float32([x, y]))
        patch = cv2.warpAffine(Bi, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        m = np.zeros((h, w), np.uint8); cv2.fillConvexPoly(m, (a - [x, y]).astype(np.int32), 1)
        sl = (slice(y, y + h), slice(x, x + w))
        out[sl][m > 0] = patch[m > 0]; got[sl][m > 0] = 1
    return out, got
def hp(im):
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32)
    return g - cv2.GaussianBlur(g, (0, 0), 4)
ha = hp(Ai); rows = []; tiles = []
crop = lambda im: im[int(A[:, 1].min()) - 10:int(A[:, 1].max()) + 10, int(A[:, 0].min()) - 10:int(A[:, 0].max()) + 10]
for n in names:
    if n not in P: continue
    W, got = warp(n); m = (mask > 0) & (got > 0)
    hb = hp(W); x, y = ha[m] - ha[m].mean(), hb[m] - hb[m].mean()
    ncc = float((x * y).sum() / np.sqrt((x * x).sum() * (y * y).sum()))
    rows.append((n, round(ncc, 3), round(float(m.mean() / max(1e-6, (mask > 0).mean())), 2)))
    t = cv2.resize(crop(W)[..., ::-1], (190, 220)); cv2.putText(t, f"{n.replace('william-', 'W ').replace('stranger-', 'S ')} {ncc:.2f}", (3, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1); tiles.append(t)
for r in rows: print(f'{r[1]:6.3f}  coverage {r[2]:.2f}  {r[0]}')
json.dump(rows, open(os.path.join(sys.argv[2], 'warp.json'), 'w'))
while len(tiles) % 6: tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite(os.path.join(sys.argv[2], 'warp-sheet.jpg'), np.vstack([np.hstack(tiles[i:i + 6]) for i in range(0, len(tiles), 6)]))
