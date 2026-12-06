"""A generated frame as a photograph of the set: its people (and anything else in front of the set) cut out, so
projected they don't land on the seats behind them. People are taken two ways and joined:
  - the plate's figure ids, dilated (where the blocking puts them);
  - the frame's own depth (Depth Anything V2, dav2.py), fitted to the plate's depth over the set (both are linear in
    disparity, so one affine fit), and anything it puts nearer than the plate's set by `--near` (in the plate's
    depth units) is taken out: Astra's men are rarely exactly where the blocking puts them.
Writes <out>.png: the frame with alpha 0 where the set isn't, and <out>-check.jpg.
  python3 mask.py <frame> <plate-depth.png> <plate-ids.png> <dav2 v-*.npy> <out> [--near 0.03]
"""
import sys, numpy as np, cv2
F, PD, IDS, V, OUT = sys.argv[1:6]
NEAR = float(sys.argv[sys.argv.index('--near') + 1]) if '--near' in sys.argv else 0.03
im = cv2.imread(F); h, w = im.shape[:2]
g = cv2.resize(cv2.imread(PD, 0), (w, h)).astype(np.float32) / 255
ids = cv2.resize(cv2.imread(IDS), (w, h), interpolation=cv2.INTER_NEAREST).astype(int)[..., ::-1]
v = cv2.resize(np.load(V), (w, h))
FIG = [[40, 90, 220], [120, 180, 255], [0, 230, 255], [255, 220, 0], [0, 140, 140], [150, 5, 61], [255, 120, 160], [255, 0, 200], [110, 110, 160], [180, 180, 220], [140, 140, 255], [255, 90, 0]]
fig = np.zeros((h, w), bool)
for c in FIG: fig |= np.abs(ids - np.array(c)).sum(2) < 12
setpx = ~cv2.dilate(fig.astype(np.uint8), np.ones((31, 31), np.uint8)).astype(bool) & (g > 0.002)
x, y = v[setpx][::13], g[setpx][::13]; keep = np.ones_like(x, bool)
for _ in range(3):
    p = np.polyfit(x[keep], y[keep], 1); r = np.abs(np.polyval(p, x) - y); keep = r < np.percentile(r, 70)
gp = np.polyval(p, v)
fg = ((gp - g) > NEAR) & (np.abs(ids - np.array([230, 230, 230])).sum(2) >= 12)   # (never the glass: dark windows read wrongly)
fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
# (only the large pieces: a person, not a seam)
# (only pieces that a person is in, by the blocking: the part of each within reach of a figure, so a seat that
# reads near doesn't go, and a man drawn a little off his blocking still does)
n, lab, st, _ = cv2.connectedComponentsWithStats(fg)
reach = cv2.dilate(fig.astype(np.uint8), np.ones((121, 121), np.uint8)).astype(bool)
big = np.zeros((h, w), bool)
for i in range(1, n):
    if st[i, cv2.CC_STAT_AREA] > 0.002 * w * h and (fig & (lab == i)).any(): big |= (lab == i) & reach
# (generous: a man's own card hides the set behind him in the film, so masking wide costs little, while a person's
# pixels on a seat cost a lot; MARGIN, a fraction of the width, round the blocking and round what depth found)
MARGIN = float(sys.argv[sys.argv.index('--margin') + 1]) if '--margin' in sys.argv else 0.05
k = int(MARGIN * w) | 1
people = cv2.dilate((big | fig).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))).astype(bool)
# (with a person matte (matte.py, MODNet): the matte, a little wider, joined with the blocking's figures (the matte
# misses a small passenger, the blocking misses where Astra moved a man); the depth cut isn't needed)
if '--matte' in sys.argv:
    mt = cv2.resize(cv2.imread(sys.argv[sys.argv.index('--matte') + 1], 0), (w, h)) > 76
    el = lambda d: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (d, d))
    people = cv2.dilate(mt.astype(np.uint8), el(int(0.008 * w) | 1)).astype(bool) | cv2.dilate(fig.astype(np.uint8), el(int(0.02 * w) | 1)).astype(bool)
a = np.where(people, 0, 255).astype(np.uint8)
cv2.imwrite(OUT + '.png', np.dstack([im, a]))
chk = im.copy(); chk[people] = (chk[people] * 0.3 + np.array([0, 0, 160]) * 0.7).astype(np.uint8)
cv2.imwrite(OUT + '-check.jpg', cv2.resize(chk, (800, 450)))
print(OUT, f'fit residual {float(np.median(np.abs(np.polyval(p, x) - y))):.4f}', f'people {people.mean():.1%}', f'from depth {big.mean():.1%}')
