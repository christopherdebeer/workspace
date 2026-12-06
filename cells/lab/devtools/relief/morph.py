"""The reading card and "he heard" as one face with two controls, eyes and brows (research.md, 4).

The two cards register (the same body marks) but "he heard" was regenerated, not edited: its skin detail differs
everywhere, while what actually moves is the lids (lowered over a downward look, then open with the iris to the side)
and the brows (drawn in). So a control can't crossfade the whole card, and can't warp the reading card alone either
(the iris it would need isn't in it). It morphs, inside a mask: both cards warped toward each other along the optical
flow between them, and dissolved. Written as rd-morph-<card>.png at half the card's size: R, G the flow from the
reading card to "he heard" (128 + 4 × pixels, card pixels), B the eyes' mask (lids, sockets); and the brows' mask as
rd-morph-<card>-brows.png.
Also writes "he heard" colour-matched to the reading card over the face (a-<heard>-m.webp), so the dissolve
doesn't change the skin's tone, and prints the held-out check: the reading card morphed fully, against "he heard".
  python3 morph.py <direct.webp> <heard.webp> <out dir>
"""
import sys, os, numpy as np, cv2
A, B, OUT = sys.argv[1:4]
a = cv2.imread(A, cv2.IMREAD_UNCHANGED); b = cv2.imread(B, cv2.IMREAD_UNCHANGED); h, w = a.shape[:2]
EYES = [(527, 307), (645, 302)]
# (`--mouth x,y,rx,ry`: a pair edited in place around the mouth (the Stranger's glass cards): one control, the mouth's
# ellipse, in the first mask's place; no brows; no colour match, the rest of the two cards being the same pixels)
MOUTH = tuple(int(v) for v in sys.argv[sys.argv.index('--mouth') + 1].split(',')) if '--mouth' in sys.argv else None
# (the face's box, for the colour match and the flow)
x0, x1, y0, y1 = (400, 780, 170, 480) if '--mouth' not in sys.argv else (0, w, 0, h)
bm = b.copy()
for c in (range(3) if not MOUTH else []):
    fa, fb = a[y0:y1, x0:x1, c].astype(np.float32), b[y0:y1, x0:x1, c].astype(np.float32)
    k = fa.std() / max(1e-3, fb.std()); bm[..., c] = np.clip((b[..., c] - fb.mean()) * k + fa.mean(), 0, 255)
cv2.imwrite(os.path.join(OUT, os.path.basename(B).replace('.webp', '-m.webp')), bm, [cv2.IMWRITE_WEBP_QUALITY, 95])
ga = cv2.GaussianBlur(cv2.cvtColor(a[..., :3], cv2.COLOR_BGR2GRAY), (0, 0), 1.5)
gb = cv2.GaussianBlur(cv2.cvtColor(bm[..., :3], cv2.COLOR_BGR2GRAY), (0, 0), 1.5)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_ULTRAFAST); dis.setFinestScale(0); dis.setPatchSize(9); dis.setPatchStride(3)
F = dis.calc(ga, gb, None)            # a(x) ~ b(x + F(x))
F = cv2.GaussianBlur(F, (0, 0), 3)
# (the masks: each eye's lids and socket, an ellipse; each brow, a band above it; feathered)
eyes = np.zeros((h, w), np.float32); brows = np.zeros((h, w), np.float32)
if MOUTH: cv2.ellipse(eyes, MOUTH[:2], MOUTH[2:], 0, 0, 360, 1, -1)
for (ex, ey) in ([] if MOUTH else EYES):
    cv2.ellipse(eyes, (ex, ey + 2), (46, 26), 0, 0, 360, 1, -1)
    cv2.ellipse(brows, (ex, ey - 34), (58, 22), 0, 0, 360, 1, -1)
brows = np.clip(brows - eyes, 0, 1)
eyes = cv2.GaussianBlur(eyes, (0, 0), 7); brows = cv2.GaussianBlur(brows, (0, 0), 9)
F *= np.maximum(eyes, brows)[..., None]
half = lambda x: cv2.resize(x, (w // 2, h // 2), interpolation=cv2.INTER_AREA)
# (no alpha channel: a browser may zero the colour where alpha is 0. R dx, G dy, B the eyes; the brows a grey of their own)
name = os.path.basename(A).replace('a-', '').replace('.webp', '')
rgb = np.dstack([half(eyes) * 255, np.clip(128 + 4 * half(F[..., 1]), 0, 255), np.clip(128 + 4 * half(F[..., 0]), 0, 255)]).astype(np.uint8)  # (BGR)
cv2.imwrite(os.path.join(OUT, f'rd-morph-{name}.png'), rgb)
cv2.imwrite(os.path.join(OUT, f'rd-morph-{name}-brows.png'), (half(brows) * 255).astype(np.uint8))
# (the held-out check: the reading card morphed fully, eyes and brows at 1, against "he heard", in the eyes' region)
def morph(t):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); m = np.maximum(eyes, brows)
    wa = cv2.remap(a[..., :3], xx - t * F[..., 0], yy - t * F[..., 1], cv2.INTER_LINEAR)
    wb = cv2.remap(bm[..., :3], xx + (1 - t) * F[..., 0], yy + (1 - t) * F[..., 1], cv2.INTER_LINEAR)
    mix = wa * (1 - t * m[..., None]) + wb * (t * m[..., None])
    return mix.astype(np.uint8)
reg = eyes > 0.5
err = lambda x, y: float(np.abs(x[reg].astype(int) - y[reg].astype(int)).mean())
print(f'eyes region, mean abs difference to "he heard": reading card {err(a[..., :3], bm[..., :3]):.1f}, morphed at 1 {err(morph(1), bm[..., :3]):.1f}, max flow {np.abs(F).max():.1f} px')
strip = [morph(t)[200:420, 440:740] for t in (0, 0.25, 0.5, 0.75, 1)] + [bm[200:420, 440:740, :3]]
cv2.imwrite(os.path.join(OUT, f'morph-strip-{name}.jpg'), np.hstack(strip))
