"""Register a generated frame to the plate it was made over, by its set's lines: the plate's line pass against the
frame's edges, both blurred, people left out (the plate's figure ids, dilated), solved by ECC for one similarity
(scale, shift; no rotation). Prints the transform and the line agreement before and after; writes the registered
frame if asked.
  python3 register.py <frame> <plate-lines.png> <plate-ids.png> [out.jpg]
"""
import sys, numpy as np, cv2
F, LN, IDS = sys.argv[1:4]; OUT = sys.argv[4] if len(sys.argv) > 4 else None
im = cv2.imread(F); h, w = im.shape[:2]
ln = 1 - cv2.resize(cv2.imread(LN, 0), (w, h)).astype(np.float32) / 255   # (the line pass is dark lines on white)
ids = cv2.resize(cv2.imread(IDS), (w, h), interpolation=cv2.INTER_NEAREST).astype(int)
# (the figures' classes: anything the carriage's own palette doesn't hold; people are the saturated blues/purples/
# yellows of the ids pass, so the set is taken as what's left of a dilated mask of non-set colours)
FIG = [[40, 90, 220], [120, 180, 255], [0, 230, 255], [255, 220, 0], [0, 140, 140], [150, 5, 61], [255, 120, 160], [255, 0, 200], [110, 110, 160], [180, 180, 220], [140, 140, 255]]
fig = np.zeros((h, w), bool)
for c in FIG: fig |= np.abs(ids[..., ::-1] - np.array(c)).sum(2) < 12
keep = ~cv2.dilate(fig.astype(np.uint8), np.ones((41, 41), np.uint8)).astype(bool)
keep[:int(h * 116 / 900)] = True; keep[int(h * 785 / 900):] = True
g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
e = cv2.Canny(g, 40, 110).astype(np.float32) / 255
B = lambda x: cv2.GaussianBlur(x, (0, 0), 3)
L, E = B(ln), B(e)
def lift(Ewarp):
    m = keep & (Ewarp > 0.05)
    return float(L[m].mean() / max(1e-6, L[keep].mean())) if m.any() else 0
warp = np.eye(2, 3, dtype=np.float32)
try:
    _, warp = cv2.findTransformECC(L * keep, E * keep, warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5), keep.astype(np.uint8), 5)
except cv2.error as x:
    print('ecc failed', x)
# (keep only scale and shift)
s = float((warp[0, 0] + warp[1, 1]) / 2); warp = np.array([[s, 0, warp[0, 2]], [0, s, warp[1, 2]]], np.float32)
Ew = cv2.warpAffine(E, warp, (w, h), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP)
print(f'{F}: scale {s:.4f} shift {warp[0,2]:+.1f} {warp[1,2]:+.1f} px  lift {lift(E):.2f} -> {lift(Ew):.2f}')
if OUT:
    cv2.imwrite(OUT, cv2.warpAffine(im, warp, (w, h), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), [cv2.IMWRITE_JPEG_QUALITY, 92])
