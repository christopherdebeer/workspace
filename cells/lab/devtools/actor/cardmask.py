"""Where the head covers its own card (research.md, 7g): the head's footprint at rest, through the card's affine camera,
as a mask the size of the card. In a shot where the canonical head plays William, his card's relief is drawn with this
region cut out (the body, the book and the collar stay the card's); the head is drawn in its place.
  python3 cardmask.py        (writes static/dialogue/actor/william/card-head-mask.png)
"""
import os, json, numpy as np, cv2
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/')
meta = json.load(open(D + 'actor/william/head.json')); raw = {f: open(D + f'actor/william/head-{f}.bin', 'rb').read() for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); A = np.array(meta['cardAffine'])
card = cv2.imread(D + meta['identity'], cv2.IMREAD_UNCHANGED); H, W = card.shape[:2]
uv = (np.c_[P, np.ones(len(P))] @ A.T) * [W, H]
# (two footprints: the head above the jaw, widened 20 px within the card's cutout (the card's ears are where it
# photographed them; the fitted ears were moved), and the neck from the jaw to just above the collar, widened only 2 px:
# widening the neck too cut away a band of the card's own neck and collar that the head's mesh doesn't cover, and the seat
# behind showed through it (7m))
head_m = np.zeros((H, W), np.uint8); neck_m = np.zeros((H, W), np.uint8)
for part in meta['parts']:
    T = g(f'index.{part}').astype(int)
    if part == 'skin':
        Y = P[T][:, :, 1]
        for t in T[(Y > -0.10).all(1)]: cv2.fillConvexPoly(head_m, uv[t].astype(np.int32), 255)
        for t in T[(Y > -0.145).all(1) & ~(Y > -0.10).all(1)]: cv2.fillConvexPoly(neck_m, uv[t].astype(np.int32), 255)
    else:
        for t in T: cv2.fillConvexPoly(head_m, uv[t].astype(np.int32), 255)
head_m = cv2.dilate(head_m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))) & (card[..., 3] > 0).astype(np.uint8) * 255
neck_m = cv2.dilate(neck_m, np.ones((5, 5), np.uint8))
m = np.maximum(head_m, neck_m)
cv2.imwrite(D + 'actor/william/card-head-mask.png', m)
print('mask', W, H, round(float((m > 0).mean()), 3))
