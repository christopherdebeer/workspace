"""C1 cards from Astra's round 3 wide (r3-06-sit): both men seated, from C1 itself, so at the right angle and size
for the wides (2, 6, 21) where their C2-level cards were too big and square to the lens. Each man is his person
matte (matte.py) less the seat backs in front of him (nearer than 4.7 m in the plate's depth: those are drawn by the
set, and Astra's men sit about 80 px from the blocking, so the card's own seat backs would show beside the set's),
cropped to his box. Writes static/dialogue/a-<card>.webp and prints its head pixel (the card's anchor).
  python3 c1cards.py <r3-06-sit> <matte> <plate depth> <plate depthRange near,far>
"""
import sys, os, numpy as np, cv2
F, M, PD, DR = sys.argv[1:5]; n, f = map(float, DR.split(','))
DL = os.path.join(os.path.dirname(__file__), '../../static/dialogue/')
im = cv2.imread(F); h, w = im.shape[:2]
mt = cv2.imread(M, 0).astype(np.float32) / 255
g = cv2.resize(cv2.imread(PD, 0), (w, h)).astype(np.float32) / 255
d = 1 / (g * (1 / n - 1 / f) + 1 / f)
front = (d < 4.7) & (g > 0.002)
a = np.where(front, 0, mt)
# (the two men, by hand from the frame (1600 × 900): William by the window, the Stranger on the aisle; each card's
# box and the centre of his head)
MEN = {'william-c1': ((372, 360, 520, 600), (443, 420)), 'stranger-c1': ((520, 350, 700, 600), (600, 417))}
for cid, ((x0, y0, x1, y1), (hx, hy)) in MEN.items():
    rgba = np.dstack([im[y0:y1, x0:x1], (np.clip(a[y0:y1, x0:x1], 0, 1) * 255).astype(np.uint8)])
    # (the other man's pixels out: only the largest piece of matte in the box)
    nl, lab, st, _ = cv2.connectedComponentsWithStats((rgba[..., 3] > 127).astype(np.uint8))
    if nl > 1:
        k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); keep = cv2.dilate((lab == k).astype(np.uint8), np.ones((5, 5), np.uint8))
        rgba[..., 3] = rgba[..., 3] * keep
    cv2.imwrite(os.path.join(DL, f'a-{cid}.webp'), rgba, [cv2.IMWRITE_WEBP_QUALITY, 95])
    print(cid, 'size', x1 - x0, y1 - y0, 'head', hx - x0, hy - y0)
