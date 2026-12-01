"""The hair's volume, again (research.md, 7k). 7g pushed the shell out (back 3 cm, sides 2 cm) to fit the first study,
whose crown and rear Astra flagged as fuller than the card. Three later, independent sources say it's too big: the
held-out early cards (the head too big at the crown and the back), 9A (its envelope, fitted on the head as it is,
shrinks the hair 9–13 mm everywhere and presses against the fit's −15 mm limit) and 9B's profiles (scaled by the face,
the head runs 2.5 cm past the hair at the back and 3.5 cm at the crown).

Here 9A's envelope is fitted on A with that limit relaxed to −35 mm, and a floor: the shell no closer than 2 mm to the scalp. Fitted on 9A only; judged on what took no part
in it: the held-out cards (the head's and the hair's outline above the jaw, the hairline) and 9B's two profiles (the
head's outline, each profile's camera from its face, as profiles9b.py solves it).
  python3 hair9.py <r9a dir> <r9b dir>
"""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import recon as R
from scipy.optimize import minimize
RD, RB = sys.argv[1:3]
here = os.path.dirname(os.path.abspath(__file__))
lmj = json.load(open(os.path.join(RD, 'lm.json')))
M9 = {'az000': {'right.top': (138, 182), 'right.bottom': (142, 233), 'left.top': (300, 176), 'left.bottom': (304, 222)}, 'az045': {'left.top': (300, 158), 'left.bottom': (305, 222)},
      'az090': {'left.top': (262, 157), 'left.bottom': (266, 212), 'nose': (104, 235), 'chin': (158, 318)}, 'az135': {'left.top': (170, 183), 'left.bottom': (168, 226)}, 'az180': {},
      'az225': {'right.top': (305, 161), 'right.bottom': (308, 217)}, 'az270': {'right.top': (192, 157), 'right.bottom': (195, 213), 'nose': (339, 237), 'chin': (291, 309)}, 'az315': {'right.top': (140, 166), 'right.bottom': (145, 234)}}
AZ9 = np.radians([0, 45, 90, 135, 180, 225, 270, 315])
P9 = [R.load(f'az{a:03d}', os.path.join(RD, f'az{a:03d}.png'), marks=M9[f'az{a:03d}'], L2=lmj.get(f'az{a:03d}'), detect=False) for a in (0, 45, 90, 135, 180, 225, 270, 315)]
x, CA = R.solve_panels(P9, AZ9, R.P0, R.LM0)
# (a floor: the shell comes down no closer than 2 mm to the scalp under it; without it, where the shell stood only 2 mm
# off (the front), a shrink put it inside the skull and uncovered untextured scalp, which also flattered the hairline)
from scipy.spatial import cKDTree
STAND = cKDTree(R.P0[R.REG == 0]).query(R.P0[R.H])[0]
FLOOR = np.maximum(STAND - 0.002, 0.0)
def with_hair(h, lim): P = R.P0.copy(); P[R.H] += R.radH * np.maximum(np.maximum(R.SHH @ h, -lim), -FLOOR)[:, None]; return P
def iou_above_jaw(img, uv, P, seg_hair, seg_head):
    jaw = uv[np.abs(P[:, 1] + 0.10) < 0.004][:, 1]; cut = int(np.median(jaw)); a, b = (img > 0)[:cut], seg_head[:cut]; h1, h2 = (img == 1)[:cut], seg_hair[:cut]
    return float((a & b).sum() / max(1, (a | b).sum())), float((h1 & h2).sum() / max(1, (h1 | h2).sum()))
def loss(h, lim):
    Ph = with_hair(h, lim); tot = 0
    for i, o in enumerate(P9):
        if o['name'] == 'az180': continue
        Rm, s, t = CA[i]; img, uv = R.render(o, Ph, Rm, s, t); tot += 1 - iou_above_jaw(img, uv, Ph, o['seg'] == 1, o['seg'] > 0)[1]
    return tot + 50 * float((h ** 2).sum())
fits = {}
for lim in (0.035,):
    h = minimize(lambda v: loss(v, lim), np.zeros(9), method='Powell', options={'maxiter': 2, 'xtol': 1e-3, 'ftol': 1e-3}).x; fits[lim] = h
    off = np.maximum(np.maximum(R.SHH @ h, -lim), -FLOOR) * 1000; print('limit', lim, 'mean change mm', round(float(off.mean()), 1), flush=True)
# ── judged on the held-out cards
HELD = [R.load(n, R.DD + f'a-william-{n}.webp') for n in ('turn-c3', 'window', 'turn-window')]
def held(P):
    o = {}
    for ob in HELD:
        Rm, s, t = R.solve_free(ob, P, R.LM0); R.feat_res(ob, Rm, s, t, P, R.LM0, use_marks=False)
        m = R.measures(ob, P, R.LM0, Rm, s, t); o[ob['name']] = (m['head_iou'], m['hair_iou'], m.get('hairline_iou'))
    return o
# ── and on 9B's profiles (each one's camera from its face, at its best azimuth; profiles9b's solver)
sys.argv = ['x', RB, '/tmp/x']; exec(open(os.path.join(here, 'profiles9b.py')).read().split("def sweep(P, L):")[0])
PB = {side: R.load(side, os.path.join(RB, pr['file']), detect=False) for side, pr in PROF.items()}
def prof(P):
    o = {}
    for side, pr in PROF.items():
        best = min(range(-30, 31, 2), key=lambda d: solve_at(side, np.radians(pr['az0'] + d), P, R.LM0)[3])
        Rm, s, t, fr, _ = solve_at(side, np.radians(pr['az0'] + best), P, R.LM0); img, uv = R.render(PB[side], P, Rm, s, t)
        o[side] = tuple(round(v, 3) for v in iou_above_jaw(img, uv, P, PB[side]['seg'] == 1, PB[side]['seg'] > 0))
    return o
res = {'A': {'held (head, hair, hairline)': held(R.P0), '9B (head, hair)': prof(R.P0)}}
for lim, h in fits.items():
    P = with_hair(h, lim); res[f'A + 9A hair (limit {int(lim * 1000)} mm)'] = {'held (head, hair, hairline)': held(P), '9B (head, hair)': prof(P),
        'mean_change_mm': round(float((np.maximum(np.maximum(R.SHH @ h, -lim), -FLOOR) * 1000).mean()), 1), 'floor_mm': np.round(FLOOR * 1000).astype(int).tolist(), 'sh': [round(float(v), 4) for v in h]}
for k, v in res.items(): print(k, json.dumps(v), flush=True)
json.dump(res, open(os.path.join(here, 'hair9.json'), 'w'), indent=1)
