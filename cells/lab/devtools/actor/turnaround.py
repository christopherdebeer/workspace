"""Round 9A against the head (research.md, 7i): Astra's eight-view turnaround (0°–315° round to his left, made
without the head), its cameras estimated, the head's residuals feature by feature, three competing heads compared on
the held-out cards, and leave-one-view-out tests.

**Cameras, constrained** (Astra: a flexible camera with a flexible head can explain any image). The sheet is one bowed
head and a camera circling it at one height. So the camera's direction in the head's frame comes from a shared bow,
a shared elevation and each panel's azimuth; a shared scale (long lens: weak perspective). Each panel may deviate a
little in pitch, roll and scale (penalised) and is free in shift. Solved from rigid features only:
- the face's rigid landmarks facing the camera, where MediaPipe finds the face (0°, 45°, 270°, 315°);
- by hand: each visible ear's helix top and lobe bottom, the nose tip and the chin in the profiles.
Never from silhouettes: the hair and the skull's outline are what's tested.

**Residuals, per feature:** face landmarks, ears (top, lobe), nose tip and chin (the profile's projection), the
facial profile curve (the profiles: the face's front edge, brow to chin), the head's and the hair's silhouettes, the
hairline (the hair against the face's skin above the brows).

**Three heads:**
- **A,** the head as it is (the 7g baseline);
- **B,** with 7h's anatomical fit (not adopted);
- **C,** fitted here from the non-hair features only: the face's depth, the nose's projection, the chin, each ear's
  height and depth. The hair envelope is fitted apart, from the hair's silhouettes, and judged apart, so the hair can't
  move the skull or the face.

**Held out:** the early cards (`turn-c3`, `window`, `turn-window`), each card's camera from its face landmarks alone;
its ear (marked by hand) and its silhouettes are then predictions. **Leave one view out:** C refitted without each face
panel, that panel's ears predicted from its own face.
  python3 turnaround.py <face_landmarker.task> <selfie_multiclass.tflite> <r9a dir: az000.png…, lm.json> <out dir>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
MODEL, SEGM, RD, OUT = sys.argv[1:5]; os.makedirs(OUT, exist_ok=True)
here = os.path.dirname(__file__)
DD = os.path.join(here, '../../static/dialogue/'); D = DD + 'actor/william/'
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in {l['file'] for l in meta['layout'].values()}}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P0 = g('position').astype(np.float64); Nn = g('normal').astype(np.float64); REG = g('region'); LM0 = np.array(meta['landmarks478'])
T_skin = g('index.skin').astype(int); T_hair = g('index.hair').astype(int); T_eyes = g('index.eyes').astype(int)
T_skin = T_skin[(P0[T_skin][:, :, 1] > -0.12).all(1)]
TRIS = np.vstack([T_skin, T_eyes, T_hair]); LAB = np.r_[np.full(len(T_skin) + len(T_eyes), 2), np.full(len(T_hair), 1)]
RIGID = np.array(sorted(set([33, 133, 159, 145, 362, 263, 386, 374, 70, 63, 105, 66, 107, 336, 296, 334, 293, 300, 1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327, 64, 294, 61, 291, 0, 17, 13, 14, 152])))
lm_vert = cKDTree(P0).query(LM0)[1]
NNd = cKDTree(P0).query(P0, k=2)[0][:, 1]
EAR = {s: np.nonzero((np.sign(P0[:, 0]) == sg) & ((REG == 0) | (REG == 2)) & (NNd < 0.0013) & (P0[:, 2] < -0.04) & (np.abs(P0[:, 0]) > 0.06) & (P0[:, 1] < 0.03) & (P0[:, 1] > -0.08))[0] for s, sg in (('right', -1), ('left', 1))}
ear_w = {}
for s_, idx in EAR.items():
    d = cKDTree(P0[idx]).query(P0)[0]; w = np.clip((0.02 - d) / 0.016, 0, 1); ear_w[s_] = w * w * (3 - 2 * w)
sm = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
H = np.nonzero(REG == 3)[0]; cen = P0[REG <= 2].mean(0); radH = P0[H] - cen; radH /= np.linalg.norm(radH, axis=1, keepdims=True)
def sh9(d):
    x, y, z = d[:, 0], d[:, 1], d[:, 2]; return np.stack([np.ones_like(x), y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], 1)
SHH = sh9(radH)
# ── the heads: B is 7h's deformation (anatomy.py's, reproduced); C's parameters are local to the face and the ears
NOSE = LM0[[1, 4]].mean(0); CHIN = LM0[152]
def deform_B(X, th):
    fd, sl, sw, cr = th[:4]; Q = X.copy(); x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    Q[:, 2] = z + (z + 0.01) * fd * sm(z, -0.03, 0.01) * (y > -0.14); Q[:, 2] += (z + 0.05) * sl * sm(-z, 0.05, 0.10)
    Q[:, 0] = x * (1 + sw * sm(-z, 0.02, 0.08) * sm(y, -0.06, -0.02)); Q[:, 1] = y + (y - 0.04) * cr * sm(y, 0.04, 0.10); return Q
CN = ['face_depth', 'nose', 'chin_fwd', 'chin_down', 'ear_r_y', 'ear_r_z', 'ear_l_y', 'ear_l_z']
CS = np.array([0.1, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004])
def deform_C(X, c, ears=None):
    fd, nose, cf, cd = c[:4]; Q = X.copy(); z = X[:, 2]; y = X[:, 1]
    Q[:, 2] = z + (z + 0.01) * fd * sm(z, -0.03, 0.01) * (y > -0.14)                                    # (the face's depth)
    wn = np.clip(1 - np.linalg.norm(X - NOSE, axis=1) / 0.025, 0, 1) ** 2; Q[:, 2] += nose * wn           # (the nose's projection)
    wc = np.clip(1 - np.linalg.norm(X - CHIN, axis=1) / 0.04, 0, 1) ** 2; Q[:, 2] += cf * wc; Q[:, 1] -= cd * wc   # (the chin)
    if ears is not None:
        for s_, (dy, dz) in (('right', c[4:6]), ('left', c[6:8])): Q[:, 1] += dy * ears[s_]; Q[:, 2] += dz * ears[s_]
    return Q
def head(kind, prm=None, hair=None):
    if kind == 'A': P, L = P0.copy(), LM0.copy()
    elif kind == 'B': P, L = deform_B(P0, prm), deform_B(LM0, prm)
    else:
        P = deform_C(P0, prm, ear_w); L = deform_C(LM0, prm)
    if hair is not None: P[H] += radH * np.maximum(SHH @ hair, -0.015)[:, None]
    return P, L
# ── the observations
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=mpp.BaseOptions(model_asset_path=SEGM), output_category_mask=True))
lmj = json.load(open(os.path.join(RD, 'lm.json')))
# (hand marks, image pixels: ear top/bottom by side, nose tip, chin)
MARKS = {
    'az000': {'right.top': (138, 182), 'right.bottom': (142, 233), 'left.top': (300, 176), 'left.bottom': (304, 222)},
    'az045': {'left.top': (300, 158), 'left.bottom': (305, 222)},
    'az090': {'left.top': (262, 157), 'left.bottom': (266, 212), 'nose': (104, 235), 'chin': (158, 318)},
    'az135': {'left.top': (170, 183), 'left.bottom': (168, 226)},
    'az180': {},
    'az225': {'right.top': (305, 161), 'right.bottom': (308, 217)},
    'az270': {'right.top': (192, 157), 'right.bottom': (195, 213), 'nose': (339, 237), 'chin': (291, 309)},
    'az315': {'right.top': (140, 166), 'right.bottom': (145, 234)},
    'turn-c3': {'right.top': (454, 282), 'right.bottom': (504, 366)},
    'window': {'right.top': (377, 253), 'right.bottom': (415, 345)},
    'turn-window': {'right.top': (369, 299), 'right.bottom': (427, 382)},
}
def load(name, f):
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED)
    if im.shape[2] == 4: im = np.where(im[..., 3:] > 127, im[..., :3], 128).astype(np.uint8)
    rgb = np.ascontiguousarray(im[..., ::-1])
    m = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).category_mask.numpy_view().copy().reshape(im.shape[:2])
    if name in lmj: L2 = np.array(lmj[name])
    else:
        r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)) if name.startswith(('turn', 'window')) else None
        L2 = np.array([[q.x * im.shape[1], q.y * im.shape[0]] for q in r.face_landmarks[0]]) if r and r.face_landmarks else None
    return dict(name=name, im=im, seg=m, L2=L2, marks=MARKS.get(name, {}))
PANELS = [load(f'az{a:03d}', os.path.join(RD, f'az{a:03d}.png')) for a in (0, 45, 90, 135, 180, 225, 270, 315)]
AZ = np.radians([0, 45, 90, 135, 180, 225, 270, 315])
HELD = [load(n, DD + f'a-william-{n}.webp') for n in ('turn-c3', 'window', 'turn-window')]
# ── the camera: weak perspective. R from the camera's direction in the head's frame (and a roll); uv = s·(R p)xy + t
def look(d, up, roll):
    d = d / np.linalg.norm(d); x = np.cross(up, d); x /= np.linalg.norm(x); y = np.cross(d, x)
    c, s_ = np.cos(roll), np.sin(roll); x2, y2 = c * x + s_ * y, -s_ * x + c * y
    return np.stack([x2, -y2])                      # (image x right, y down)
def proj(Rm, s, t, X): return s * X @ Rm.T + t
def orbit_dir(bow, elev, az):
    v = np.array([np.sin(az) * np.cos(elev), np.sin(elev), np.cos(az) * np.cos(elev)])
    c, s_ = np.cos(bow), np.sin(bow); Rx = np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]]); up = Rx @ np.array([0, 1.0, 0])
    return Rx @ v, up                                 # (into the head's frame: the head bowed by `bow`)
def ear_ext(uv_e, which): return uv_e[np.argmin(uv_e[:, 1])] if which == 'top' else uv_e[np.argmax(uv_e[:, 1])]
def feat_res(o, Rm, s, t, P, L, use_marks=True, use_lm=True):
    r = []
    if use_lm and o['L2'] is not None:
        cam = -np.cross(Rm[0], Rm[1])                          # (the camera's direction from the head: rows are x and −y)
        # (each rigid landmark weighted by how squarely it faces the camera: continuous, so the residual keeps its length)
        fw = np.clip(((Nn[lm_vert[RIGID]] @ cam) - 0.15) / 0.3, 0, 1); o['use'] = RIGID[fw > 0.5]
        r += list(((proj(Rm, s, t, L[RIGID]) - o['L2'][RIGID]) * fw[:, None]).ravel())
    if use_marks:
        for k, v in o['marks'].items():
            if k in ('nose', 'chin'): q = proj(Rm, s, t, L[[1 if k == 'nose' else 152]])[0]; r += list(q - v)
            else:
                side, which = k.split('.'); q = ear_ext(proj(Rm, s, t, P[EAR[side]]), which); r += list((q - v) * [0.5, 1])   # (an extreme's x is soft)
    return r
def solve_panels(P, L, x0=None, views=None, use_marks_for=None):
    """the orbit camera: shared bow, elevation, log scale; per panel azimuth, dpitch, roll, dlogscale, shift"""
    views = list(range(8)) if views is None else views
    if x0 is None:
        x0 = [np.radians(15), 0.0, np.log(900.0)]
        for i in range(8): x0 += [AZ[i], 0, 0, 0, 220, 230]
        x0 = np.array(x0)
    def cams(x):
        out = []
        for i in range(8):
            az, dp, rl, ds, tx, ty = x[3 + 6 * i:9 + 6 * i]; d, up = orbit_dir(x[0], x[1] + dp, az)
            out.append((look(d, up, rl), np.exp(x[2] + ds), np.array([tx, ty])))
        return out
    def res(x):
        r = []; C_ = cams(x)
        for i in views:
            o = PANELS[i]; Rm, s, t = C_[i]
            r += feat_res(o, Rm, s, t, P, L, use_marks=(use_marks_for is None or i in use_marks_for))
            az, dp, rl, ds = x[3 + 6 * i:7 + 6 * i]
            r += [dp * 200, rl * 200, ds * 100, (np.degrees(az - AZ[i]) / 20.0)]      # (small deviations; the azimuth near its nominal, weakly)
        return np.array(r)
    sol = least_squares(res, x0, x_scale=np.r_[0.05, 0.05, 0.05, np.tile([0.05, 0.02, 0.02, 0.02, 5, 5], 8)])
    return sol.x, cams(sol.x)
def solve_free(o, P, L):
    """a held-out card's camera: weak perspective, free rotation, from its face's landmarks only"""
    def Rm_of(rv): R = cv2.Rodrigues(rv)[0]; return np.stack([R[0], -R[1]])     # (rows: camera x, camera up, toward the camera)
    def res(x): return np.array(feat_res(o, Rm_of(x[:3]), np.exp(x[3]), x[4:6], P, L, use_marks=False))
    best = None
    for yaw0 in (-0.8, -0.4, 0.0, 0.4, 0.8):
        d = np.array([np.sin(yaw0), 0.3, np.cos(yaw0)]); d /= np.linalg.norm(d); x_ = np.cross([0, 1, 0], d); x_ /= np.linalg.norm(x_); y_ = np.cross(d, x_)
        x0 = np.r_[cv2.Rodrigues(np.stack([x_, y_, d]))[0].ravel(), np.log(1550), o['L2'][1]]
        s_ = least_squares(res, x0)
        if best is None or s_.cost < best.cost: best = s_
    x = best.x; return Rm_of(x[:3]), np.exp(x[3]), x[4:6]
def render(o, P, Rm, s, t):
    uv = proj(Rm, s, t, P); dep = (P @ np.cross(Rm[0], Rm[1]))[TRIS].mean(1)
    img = np.zeros(o['im'].shape[:2], np.uint8)
    # (painter's order, far to near: dep is the depth away from the camera, so the largest first. 7i had it reversed: the
    # back of the hair shell painted over the face, and every hair and hairline measure there was of the wrong surface)
    for i in np.argsort(-dep): cv2.fillConvexPoly(img, uv[TRIS[i]].astype(np.int32), int(LAB[i]))
    return img, uv
def measures(o, P, L, Rm, s, t):
    out = {}
    if o['L2'] is not None and 'use' in o:
        out['face_px'] = round(float(np.median(np.linalg.norm(proj(Rm, s, t, L[o['use']]) - o['L2'][o['use']], axis=1))), 1)
    for k, v in o['marks'].items():
        if k in ('nose', 'chin'): q = proj(Rm, s, t, L[[1 if k == 'nose' else 152]])[0]
        else: side, which = k.split('.'); q = ear_ext(proj(Rm, s, t, P[EAR[side]]), which)
        out[k + '_px'] = round(float(np.linalg.norm(q - v)), 1)
    img, uv = render(o, P, Rm, s, t)
    jaw = uv[np.abs(P[:, 1] + 0.10) < 0.004][:, 1]; cut = int(np.median(jaw)) if len(jaw) else img.shape[0]
    sg = o['seg']; oh = sg == 1; oskin = (sg == 3) | (sg == 2)
    mh, mhead = img == 1, img > 0
    iou = lambda a, b: round(float((a & b).sum() / max(1, (a | b).sum())), 3)
    out['head_iou'] = iou(mhead[:cut], (oh | oskin)[:cut]); out['hair_iou'] = iou(mh[:cut], oh[:cut])
    # (the hairline: within the face's box above the brows, hair against skin)
    if o['L2'] is not None:
        bx0, by0 = o['L2'][:, 0].min(), o['L2'][:, 1].min() - 0.25 * np.ptp(o['L2'][:, 1]); bx1, by1 = o['L2'][:, 0].max(), o['L2'][[70, 300], 1].mean()
        win = np.zeros_like(oh); win[int(max(0, by0)):int(by1), int(bx0):int(bx1)] = True
        out['hairline_iou'] = iou(mh & win & mhead, oh & win & (oh | oskin))
    # (the profile: the face's front edge, row by row from the brows to the chin, in the profiles)
    if 'nose' in o['marks']:
        y0_, y1_ = int(o['marks']['nose'][1] - 50), int(o['marks']['chin'][1]); front = 'min' if o['marks']['nose'][0] < o['marks']['chin'][0] + 40 and o['marks']['nose'][0] < img.shape[1] / 2 else 'max'
        dif = []
        for yy in range(max(0, y0_), min(img.shape[0], y1_)):
            a_ = np.nonzero(mhead[yy])[0]; b_ = np.nonzero((oskin | oh)[yy])[0]
            if len(a_) and len(b_): dif.append((a_.min() - b_.min()) if front == 'min' else (b_.max() - a_.max()))
        out['profile_px'] = round(float(np.mean(np.abs(dif))), 1) if dif else None
        out['profile_signed_px'] = round(float(np.mean(dif)), 1) if dif else None   # (+: the head's face stands short of the photograph's)
    o['_img'] = img; o['_cut'] = cut
    return out
def evaluate(kind, prm=None, hair=None, tag=''):
    P, L = head(kind, prm, hair)
    x, C_ = solve_panels(P, L)
    rep = {'camera': {'bow_deg': round(float(np.degrees(x[0])), 1), 'elevation_deg': round(float(np.degrees(x[1])), 1), 'scale_px_per_m': round(float(np.exp(x[2])), 1)}, 'panels': {}, 'held': {}}
    for i, o in enumerate(PANELS):
        Rm, s, t = C_[i]; m = measures(o, P, L, Rm, s, t)
        az, dp, rl, ds = x[3 + 6 * i:7 + 6 * i]
        m['camera'] = {'azimuth_deg': round(float(np.degrees(az)), 1), 'dpitch_deg': round(float(np.degrees(dp)), 1), 'roll_deg': round(float(np.degrees(rl)), 1), 'scale': round(float(np.exp(ds)), 3)}
        rep['panels'][o['name']] = m; o[f'img_{tag}'] = o.pop('_img'); o[f'cut_{tag}'] = o.pop('_cut'); o[f'cam_{tag}'] = (Rm, s, t)
    for o in HELD:
        Rm, s, t = solve_free(o, P, L); feat_res(o, Rm, s, t, P, L, use_marks=False)
        rep['held'][o['name']] = measures(o, P, L, Rm, s, t); o[f'img_{tag}'] = o.pop('_img'); o[f'cut_{tag}'] = o.pop('_cut'); o[f'cam_{tag}'] = (Rm, s, t)
    return rep, x
results = {}
results['A'], xA = evaluate('A', tag='A'); print('A', json.dumps(results['A']['camera']), flush=True)
# (each panel's camera for head A, for the lab's overlays (turnaround.mjs): its direction in the head frame, roll, scale, shift)
cams = {}
for o in PANELS:
    Rm, s_, t_ = o['cam_A']; d = -np.cross(Rm[0], Rm[1])
    up_img = -Rm[1]; yaw = float(np.degrees(np.arctan2(d[0], d[2]))); pitch = float(np.degrees(np.arcsin(np.clip(d[1], -1, 1))))
    cams[o['name']] = {'R': Rm.tolist(), 's': float(s_), 't': t_.tolist(), 'yaw': round(yaw, 2), 'pitch': round(pitch, 2), 'size': list(o['im'].shape[1::-1])}
json.dump(cams, open(os.path.join(here, 'turnaround-cams.json'), 'w'), indent=1)
if '--cams-only' in sys.argv: sys.exit(0)
B = json.load(open(os.path.join(here, 'anatomy.json')))['parameters']; thB = np.array([B['face_depth'], B['skull_length'], B['skull_width'], B['crown']])
results['B'], _ = evaluate('B', thB, tag='B'); print('B done', flush=True)
# ── C: the face's depth, nose, chin and ears from the non-hair features, jointly with the cameras
def fitC(views=None, marks_for=None):
    def res(z):
        c = z[:8] * CS; P, L = head('C', c); x = z[8:]
        r = []
        cams_ = None
        # (cameras inside: re-solved per evaluation would be costly; joint instead)
        bow, elev, ls = x[:3]
        for i in (range(8) if views is None else views):
            az, dp, rl, ds, tx, ty = x[3 + 6 * i:9 + 6 * i]; d, up = orbit_dir(bow, elev + dp, az); Rm = look(d, up, rl)
            r += feat_res(PANELS[i], Rm, np.exp(ls + ds), np.array([tx, ty]), P, L, use_marks=(marks_for is None or i in marks_for))
            r += [dp * 200, rl * 200, ds * 100, (np.degrees(az - AZ[i]) / 20.0)]
        return np.array(r + list(z[:8] * 2.0))                     # (anatomy: a pull toward the head as it is)
    z0 = np.r_[np.zeros(8), xA]
    sol = least_squares(res, z0, x_scale=np.r_[np.ones(8), 0.05, 0.05, 0.05, np.tile([0.05, 0.02, 0.02, 0.02, 5, 5], 8)])
    return sol.x[:8] * CS
cC = fitC(); print('C', dict(zip(CN, np.round(cC, 4))), flush=True)
results['C'], xC = evaluate('C', cC, tag='C')
# ── the hair's envelope, apart: from 9A's hair silhouettes, the cameras fixed (C's); judged on the held-out cards' hair
PC, LC = head('C', cC)
def hair_loss(hcoef):
    Ph = PC.copy(); Ph[H] += radH * np.maximum(SHH @ hcoef, -0.015)[:, None]; tot = 0
    for o in PANELS:
        Rm, s, t = o['cam_C']; img, uv = render(o, Ph, Rm, s, t); cut = o['cut_C']; oh = o['seg'] == 1
        tot += 1 - (((img == 1) & oh)[:cut].sum() / max(1, ((img == 1) | oh)[:cut].sum()))
    return tot + 50 * float((hcoef ** 2).sum())
from scipy.optimize import minimize
hs = minimize(hair_loss, np.zeros(9), method='Powell', options={'maxiter': 2, 'xtol': 1e-3, 'ftol': 1e-3}).x
results['C+hair'], _ = evaluate('C', cC, hs, tag='Ch')
# ── leave one view out: C without each face panel; that panel's ears from its own face
loo = {}
for i in (0, 1, 6, 7):
    ci = fitC(marks_for=[j for j in range(8) if j != i])
    for kind, prm in (('A', None), ('C', ci)):
        P, L = head(kind, prm)
        x, C_ = solve_panels(P, L, use_marks_for=[j for j in range(8) if j != i])
        o = PANELS[i]; Rm, s, t = C_[i]
        ears = {k: v for k, v in measures(o, P, L, Rm, s, t).items() if ('top' in k or 'bottom' in k)}
        loo.setdefault(o['name'], {})[kind] = ears
    print('loo', o['name'], loo[o['name']], flush=True)
results['leave_one_out'] = loo
results['C_parameters'] = {n: round(float(v), 4) for n, v in zip(CN, cC)}
results['hair_sh'] = [round(float(v), 4) for v in hs]
results['B_parameters'] = {k: B[k] for k in ('face_depth', 'skull_length', 'skull_width', 'crown')}
json.dump(results, open(os.path.join(here, 'turnaround.json'), 'w'), indent=1, default=lambda o: None)
# ── sheets: each panel and held-out card, the segmentation's parts against A's and C's
def tile(o, tag):
    im = o['im'].copy(); img = o[f'img_{tag}']
    for m_, col in ((o['seg'] == 1, (255, 200, 60)), ((o['seg'] == 1) | (o['seg'] == 3) | (o['seg'] == 2), (90, 230, 90)), (img == 1, (60, 60, 255)), (img > 0, (200, 60, 255))):
        cs, _ = cv2.findContours(m_.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(im, cs, -1, col, 2)
    for k, v in o['marks'].items(): cv2.circle(im, tuple(int(a) for a in v), 4, (0, 255, 255), -1)
    return im
rows = []
for o in PANELS + HELD:
    a, c = tile(o, 'A'), tile(o, 'C')
    if o in HELD:
        ys, xs = np.nonzero((o['seg'] == 1) | (o['seg'] == 3)); cx, cy, h_ = int(xs.mean()), int(ys.mean()), int(0.75 * max(np.ptp(xs), np.ptp(ys)))
        a = cv2.copyMakeBorder(a, h_, h_, h_, h_, cv2.BORDER_CONSTANT)[cy:cy + 2 * h_, cx:cx + 2 * h_]; c = cv2.copyMakeBorder(c, h_, h_, h_, h_, cv2.BORDER_CONSTANT)[cy:cy + 2 * h_, cx:cx + 2 * h_]
    t_ = np.hstack([cv2.resize(a, (300, 300)), cv2.resize(c, (300, 300))]); cv2.rectangle(t_, (0, 0), (600, 16), (24, 24, 26), -1)
    cv2.putText(t_, f"{o['name']}: A (left), C (right)", (4, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (235, 235, 235), 1, cv2.LINE_AA); rows.append(t_)
while len(rows) % 3: rows.append(np.zeros_like(rows[0]))
cv2.imwrite(os.path.join(OUT, 'turnaround.jpg'), np.vstack([np.hstack(rows[i:i + 3]) for i in range(0, len(rows), 3)]))
print('done')
