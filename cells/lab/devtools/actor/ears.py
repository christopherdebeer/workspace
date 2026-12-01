"""His ears (research.md, 7f): the template's ears moved and scaled onto his, from where round 7 shows them.

The fitted head keeps MakeHuman's ears where its anatomy puts them; round 7's side and rear views show William's own.
Marked by hand in each picture (1024 frame), the parts of the ear that are visible and unambiguous:
The auricle is picked out by its mesh: MakeHuman meshes it far finer than the skull round it.
- in the 60° side views, the helix's top, its back-most point and the lobe's bottom;
- from behind, each ear's outermost point and its length (top to lobe). Only those: that view is registered by the
  hair's outline, which pins its height less well than the side views' faces do (taken absolutely, its marks put the
  ears 2–4 cm lower than the side views do).
Each ear then gets a translation and a uniform scale (about its root) that best reprojects its own extremes onto those
marks, through each view's registered camera (register.json: the plate camera and its outline similarity). The skin round
the ear follows with a smooth falloff (4 mm full, gone by 2 cm) so nothing tears. The card's projection is affine (weak
perspective), so each moved vertex's card uv is recomputed from the affine map fitted to the old positions; the round 7
observations are then registered again onto the moved head (register.py).
  python3 ears.py        (then register.py, coverage.py)
"""
import os, json, numpy as np
from scipy.optimize import least_squares
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: bytearray(open(D + f'head-{f}.bin', 'rb').read()) for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(bytes(raw[l['file']]), dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
def put(k, arr):
    l = meta['layout'][k]; q = arr / l['scale'] if 'scale' in l else arr
    q = np.clip(np.round(q), np.iinfo(l['dtype']).min, np.iinfo(l['dtype']).max).astype(l['dtype']) if np.dtype(l['dtype']).kind in 'iu' else q.astype(l['dtype'])
    raw[l['file']][l['offset']:l['offset'] + l['bytes']] = q.tobytes()
P = g('position').astype(np.float64); UV = g('uv').astype(np.float64); REG = g('region')
cams = json.load(open(os.path.join(here, 'register.json')))

# (marks, 1024-frame pixels: x, y; None where the view doesn't show that extreme)
MARKS = {
    'right': {'right-60': {'top': 437, 'back': 196, 'bottom': 583}, 'rear': {'outer': 778, 'height': 598 - 452}},
    'left': {'left-60': {'top': 423, 'back': 812, 'bottom': 573}, 'rear': {'outer': 248, 'height': 598 - 452}},
}
def project(view, X):
    c = cams[view]['camera']; R, t, f, S = np.array(c['R']), np.array(c['t']), c['f'], c['size']
    q = X @ R.T + t; uv = np.stack([f * q[:, 0] / q[:, 2] + S / 2, f * q[:, 1] / q[:, 2] + S / 2], 1)
    uv = (uv - S / 2) * c['outline_scale'] + S / 2 + c['outline_shift_px']
    return uv * 1024 / S
def extremes(view, X, which):
    uv = project(view, X); out = {}
    for k in which:
        if k == 'top': out[k] = uv[:, 1].min()
        if k == 'bottom': out[k] = uv[:, 1].max()
        if k in ('back', 'outer'):
            # (the extreme away from the face in that view: the side the ear's root isn't on)
            root_x = project(view, X.mean(0, keepdims=True))[0, 0]; head_x = project(view, np.zeros((1, 3)))[0, 0]
            out[k] = uv[:, 0].min() if head_x > root_x else uv[:, 0].max()
        if k == 'height': out[k] = uv[:, 1].max() - uv[:, 1].min()
    return out

from scipy.spatial import cKDTree
NN = cKDTree(P).query(P, k=2)[0][:, 1]
EARS = []
report = {}; newP = P.copy(); wsum = np.zeros(len(P))
for side, sgn in (('right', -1), ('left', 1)):
    # (the auricle: MakeHuman meshes it far finer than the skull round it, so it's the skin whose nearest neighbour is
    # within 1.3 mm, behind the cheek and level with the ear; fit.py's region 2 also holds the skull's skin round it)
    ear = np.nonzero((np.sign(P[:, 0]) == sgn) & ((REG == 0) | (REG == 2)) & (NN < 0.0013) & (P[:, 2] < -0.04)
                     & (np.abs(P[:, 0]) > 0.06) & (P[:, 1] < 0.03) & (P[:, 1] > -0.08))[0]
    E = P[ear]; EARS.extend(ear.tolist()); root = E[np.argsort(np.abs(E[:, 0]))[:max(8, len(E) // 6)]].mean(0)   # (the innermost sixth: where it joins)
    def tf(p, X): return root + (X - root) * p[3] + p[:3]
    def res(p):
        r = []
        for view, m in MARKS[side].items():
            ex = extremes(view, tf(p, E), m)
            r += [(ex[k] - v) for k, v in m.items()]
        return np.array(r + list(p[:3] * 1000 / 4) + [(p[3] - 1) * 20])     # (a weak pull to no change: 4 mm ~ 1 px)
    p0 = np.array([0, 0, 0, 1.0]); r0 = res(p0)[:5]
    sol = least_squares(res, p0, x_scale=[0.005, 0.005, 0.005, 0.05])
    r1 = res(sol.x)[:5]
    report[side] = dict(vertices=int(len(ear)), shift_mm=(sol.x[:3] * 1000).round(1).tolist(), scale=round(float(sol.x[3]), 3),
                        residual_px_before=np.abs(r0).round(1).tolist(), residual_px_after=np.abs(r1).round(1).tolist())
    # (the skin round it follows: weight 1 on the ear and within 1 cm of it, gone by 3 cm)
    from scipy.spatial import cKDTree
    d = cKDTree(E).query(P)[0]
    w = np.clip((0.02 - d) / 0.016, 0, 1); w = w * w * (3 - 2 * w)
    w[REG == 4] = 0; w[(REG == 3) & (d > 0.004)] *= 0.5           # (eyes untouched; the hair shell follows by half)
    newP += w[:, None] * (tf(sol.x, P) - P); wsum += w
    print(side, report[side])

moved = wsum > 0
# (the card's camera is weak perspective: an affine map, fitted to the old positions, gives each moved vertex its new uv)
A = np.c_[P, np.ones(len(P))]; M, *_ = np.linalg.lstsq(A, UV, rcond=None)
fit_err = np.abs(A @ M - UV).max()
UV2 = UV.copy(); UV2[moved] = np.c_[newP[moved], np.ones(moved.sum())] @ M
report['card_affine_max_err_px'] = round(float(fit_err * 1000), 2)   # (in a 1000 px card, roughly)
put('position', newP); put('uv', UV2)
# (the card sees the ears edge-on: on the moved auricles its picture is hair and background, and its confidence would
# outrank the side views', which see them square. So the card gives them up)
auricle = np.zeros(len(P), bool)
auricle[EARS] = True
C = g('conf').astype(np.float64); C[auricle] = 0; put('conf', C)
report['card_released_vertices'] = int(auricle.sum())
# (normals again, for the moved surface)
I = np.concatenate([g(f'index.{p}') for p in meta['parts']]).astype(int)
fn = np.cross(newP[I[:, 1]] - newP[I[:, 0]], newP[I[:, 2]] - newP[I[:, 0]]); Nn = np.zeros_like(newP)
for k in range(3): np.add.at(Nn, I[:, k], fn)
Nn /= np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-12
put('normal', np.where(moved[:, None], Nn, g('normal').astype(np.float64)))
for f in 'vi': open(D + f'head-{f}.bin', 'wb').write(bytes(raw[f]))
meta['ears'] = report
json.dump(meta, open(D + 'head.json', 'w'), indent=1)
json.dump(report, open(os.path.join(here, 'ears.json'), 'w'), indent=1)
