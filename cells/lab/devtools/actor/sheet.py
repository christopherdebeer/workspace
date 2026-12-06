"""Astra's turnaround study against the head (research.md, 7g): six views of William made from three early photographs
only (the reading card, the turned C3 card, a frame of his performance sheet), the fitted head and rounds 7–8 having
had no part in them. The comparison is reversed: the sheet is the evidence, the head is what's tested.

Each panel's camera, from features, never from the outline (the outline is what's under test):
- the three face panels: MediaPipe's face landmarks, the rigid ones only (eyes, brows, nose, lips; the face oval is
  left out: it's the silhouette);
- the three from behind: by hand, the helix's top and the lobe's bottom of each visible ear, and the chin where it
  shows past the cheek.
Solved for the lab camera's angles (on its sphere round his eyes, yaw + to his left, pitch + above), with a 2D
similarity (scale, roll, shift) onto the panel, so the lab's render can be laid over it exactly. Writes sheet.json
(per panel: the angles, the residual in panel pixels, the points used); sheet.mjs renders and composes.
  python3 sheet.py <panel dir: p1-…png, lm.json>
"""
import sys, os, json, numpy as np
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
SD = sys.argv[1]
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); Nn = g('normal').astype(np.float64); REG = g('region')
LM = np.array(meta['landmarks478'])
NN = cKDTree(P).query(P, k=2)[0][:, 1]
EAR = {s: np.nonzero((np.sign(P[:, 0]) == sg) & ((REG == 0) | (REG == 2)) & (NN < 0.0013) & (P[:, 2] < -0.04) & (np.abs(P[:, 0]) > 0.06) & (P[:, 1] < 0.03) & (P[:, 1] > -0.08))[0]
       for s, sg in (('right', -1), ('left', 1))}
lm2d = json.load(open(os.path.join(SD, 'lm.json')))
RIGID = sorted(set([33, 133, 159, 145, 362, 263, 386, 374, 70, 63, 105, 66, 107, 336, 296, 334, 293, 300, 1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327, 64, 294, 61, 291, 0, 17, 13, 14]))
N, DIST, MM = 800, 1.5, 100.0
def lab_project(yaw, pitch, X):
    """the lab's camera (main.ts drawActorLab): on a sphere round the eyes, looking 2 cm below them; px in an N canvas"""
    y, p = np.radians(yaw), np.radians(pitch)
    eye = np.array([np.sin(y) * np.cos(p), np.sin(p), np.cos(y) * np.cos(p)]) * DIST; tgt = np.array([0, -0.02, 0])
    z = eye - tgt; z /= np.linalg.norm(z); x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x); yv = np.cross(z, x)
    c = (X - eye) @ np.stack([x, yv, z]).T; f = (N / 2) * MM / 18
    return np.stack([N / 2 + f * c[:, 0] / -c[:, 2], N / 2 - f * c[:, 1] / -c[:, 2]], 1), eye
def sim(q, s, r, t): R2 = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]]); return (q - N / 2) @ R2.T * s + t
# (from behind, a bowed head puts a level camera below his head's own axes: pitch −)
# (the rear panels' hand marks, 512-px panel coordinates)
MARKS = {
    'p1-rear-right': {'yaw0': -145, 'pitch0': -20, 'pts': {'right.top': (345, 198), 'right.bottom': (342, 258), 'chin': (320, 392)}},
    'p5-rear-left': {'yaw0': 145, 'pitch0': -20, 'pts': {'left.top': (175, 196), 'left.bottom': (172, 258), 'chin': (162, 380)}},
    'p6-rear': {'yaw0': 180, 'pitch0': -20, 'pts': {'left.bottom': (165, 282), 'right.bottom': (385, 282)}},
}
FACE0 = {'p2-threequarter-right': (-45, 15), 'p3-front': (-5, 20), 'p4-front-left': (20, 20)}
out = {}
for name in ['p1-rear-right', 'p2-threequarter-right', 'p3-front', 'p4-front-left', 'p5-rear-left', 'p6-rear']:
    if name in lm2d:
        L2 = np.array(lm2d[name]); y0, p0 = FACE0[name]
        # (only the landmarks facing the camera at the eye's estimate: the far side's are the landmarker extrapolating)
        lmv = cKDTree(P).query(LM)[1]; _, eye0 = lab_project(y0, p0, LM[:1])
        vd = eye0 - LM; vd /= np.linalg.norm(vd, axis=1, keepdims=True)
        USE = [i for i in RIGID if (Nn[lmv[i]] @ vd[i]) > 0.35]
        def res(v):
            yaw, pitch, s, r, tx, ty = v
            uv, eye = lab_project(yaw, pitch, LM[USE])
            return (sim(uv, s, r, [tx, ty]) - L2[USE]).ravel()
        x0 = [y0, p0, 0.5, 0, 256, 256]
    else:
        m = MARKS[name]; y0, p0 = m['yaw0'], m['pitch0']
        def pts(yaw, pitch):
            o = {}
            for k in m['pts']:
                if k == 'chin': o[k] = lab_project(yaw, pitch, LM[[152]])[0][0]; continue
                side, which = k.split('.'); uv, _ = lab_project(yaw, pitch, P[EAR[side]])
                o[k] = uv[np.argmin(uv[:, 1])] if which == 'top' else uv[np.argmax(uv[:, 1])]
            return o
        def res(v):
            yaw, pitch, s, r, tx, ty = v; o = pts(yaw, pitch)
            # (few points: the angles are held near the eye's estimate, softly)
            return np.concatenate([(sim(np.array([o[k]]), s, r, [tx, ty])[0] - np.array(m['pts'][k])) for k in m['pts']] + [[(yaw - y0) / 2, (pitch - p0) / 2, r * 20]])
        x0 = [y0, p0, 0.5, 0, 256, 256]
    # (several starts round the eye's estimate: at 3/4 a single start can settle on the frontal mirror solution)
    sols = [least_squares(res, [x0[0] + dy] + x0[1:], x_scale=[5, 5, 0.05, 0.05, 10, 10]) for dy in (-30, -15, 0, 15, 30)]
    sol = min(sols, key=lambda q: q.cost)
    rr = res(sol.x); npts = len(USE) if name in lm2d else len(MARKS[name]['pts'])
    yaw, pitch, s, r, tx, ty = sol.x
    out[name] = dict(yaw=round(float(yaw), 1), pitch=round(float(pitch), 1), scale=float(s), roll=float(r), shift=[float(tx), float(ty)],
                     points=int(npts), residual_px_median=round(float(np.median(np.abs(rr[:2 * npts].reshape(-1, 2)).max(1))), 1),
                     by='face landmarks (rigid)' if name in lm2d else 'ears and chin, by hand')
    print(name, out[name])
json.dump({'canvas': N, 'dist': DIST, 'mm': MM, 'panels': out}, open(os.path.join(here, 'sheet.json'), 'w'), indent=1)
