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
m = np.zeros((H, W), np.uint8)
for part in meta['parts']:
    T = g(f'index.{part}').astype(int)
    if part == 'skin': T = T[(P[T][:, :, 1] > -0.145).all(1)]          # (down to just above the collar: the collar stays the card's)
    for t in T: cv2.fillConvexPoly(m, uv[t].astype(np.int32), 255)
# (wider than the footprint, within the card's own cutout: the card's ears are where it photographed them, and the fitted
# ears were moved (ears.py, his right 12 mm in), so a sliver of the card's ear would be left behind as the head turns)
m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))) & (card[..., 3] > 0).astype(np.uint8) * 255
cv2.imwrite(D + 'actor/william/card-head-mask.png', m)
print('mask', W, H, round(float((m > 0).mean()), 3))
