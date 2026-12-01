"""The reconstruction's shared parts (research.md, 7j): generic over the actor (ACTOR, default william), so the same
tests can be run on the Stranger. The head (positions, landmarks, parts, the auricle, the hair shell), observations
(segmented, the subject isolated; face landmarks; hand marks), weak-perspective cameras (an orbit model for a
turnaround, a free one for a single card), the label renderer, and per-feature measures. Drivers: turnaround.py
(round 9A), calibrate9.py (the solver's round trip, the hair ablation, the ear's decomposition).
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
SCR = os.environ.get('ACTOR_SCRATCH', '/tmp/claude-0/-home-user/f62f2193-205f-5c71-b1a3-83fe1167a4e4/scratchpad')
MODEL = os.environ.get('FACE_MODEL', SCR + '/mp/face_landmarker.task'); SEGM = os.environ.get('SEG_MODEL', SCR + '/mp/selfie_multiclass.tflite')
here = os.path.dirname(__file__)
DD = os.path.join(here, '../../static/dialogue/'); ACTOR = os.environ.get('ACTOR', 'william'); D = DD + f'actor/{ACTOR}/'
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
def isolate(m):
    """the subject only: the largest connected region of everything not background (fragments elsewhere set to 0)"""
    fg = (m > 0).astype(np.uint8); n_, lab_, st_, _ = cv2.connectedComponentsWithStats(fg)
    if n_ <= 1: return m
    keep = lab_ == 1 + np.argmax(st_[1:, cv2.CC_STAT_AREA]); return np.where(keep, m, 0)
def load(name, f, marks=None, L2=None, detect=True):
    """an observation: the image, its segmentation (the subject isolated), its face landmarks (given, or detected), its hand marks"""
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED) if isinstance(f, str) else f
    if im.shape[2] == 4: im = np.where(im[..., 3:] > 127, im[..., :3], 128).astype(np.uint8)
    rgb = np.ascontiguousarray(im[..., ::-1])
    m = isolate(seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).category_mask.numpy_view().copy().reshape(im.shape[:2]))
    if L2 is None and detect:
        r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
        L2 = np.array([[q.x * im.shape[1], q.y * im.shape[0]] for q in r.face_landmarks[0]]) if r.face_landmarks else None
    return dict(name=name, im=im, seg=m, L2=None if L2 is None else np.asarray(L2), marks=marks or {})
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
# (the ear's attachment, Astra: the helix's top is often under his hair; the tragus and the lobe's attachment are on the
# ear's root. On the model: the tragus, the auricle's most forward point in the middle third of its height; the lobe's
# attachment, its lowest point in its forward third)
def ear_anchor(P, side, which):
    E = P[EAR[side]]; y0, y1 = E[:, 1].min(), E[:, 1].max(); z0, z1 = E[:, 2].min(), E[:, 2].max()
    if which == 'tragus':
        band = (E[:, 1] > y0 + (y1 - y0) / 3) & (E[:, 1] < y0 + 2 * (y1 - y0) / 3); return E[band][np.argmax(E[band][:, 2])]
    if which == 'lobeattach':
        fwd = E[:, 2] > z1 - (z1 - z0) / 3; return E[fwd][np.argmin(E[fwd][:, 1])]
    raise KeyError(which)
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
            elif k.split('.')[1] in ('tragus', 'lobeattach'):
                side, which = k.split('.'); q = proj(Rm, s, t, ear_anchor(P, side, which)[None])[0]; r += list(q - v)
            else:
                side, which = k.split('.'); q = ear_ext(proj(Rm, s, t, P[EAR[side]]), which); r += list((q - v) * [0.5, 1])   # (an extreme's x is soft)
    return r
def solve_panels(PANELS, AZ, P, L, x0=None, views=None, use_marks_for=None, az_prior_deg=20.0):
    """the orbit camera: shared bow, elevation, log scale; per panel azimuth, dpitch, roll, dlogscale, shift"""
    n = len(PANELS); views = list(range(n)) if views is None else views
    if x0 is None:
        x0 = [np.radians(15), 0.0, np.log(900.0)]
        for i in range(n): x0 += [AZ[i], 0, 0, 0, PANELS[i]['im'].shape[1] / 2, PANELS[i]['im'].shape[0] / 2]
        x0 = np.array(x0)
    def cams(x):
        out = []
        for i in range(n):
            az, dp, rl, ds, tx, ty = x[3 + 6 * i:9 + 6 * i]; d, up = orbit_dir(x[0], x[1] + dp, az)
            out.append((look(d, up, rl), np.exp(x[2] + ds), np.array([tx, ty])))
        return out
    def res(x):
        r = []; C_ = cams(x)
        for i in views:
            o = PANELS[i]; Rm, s, t = C_[i]
            r += feat_res(o, Rm, s, t, P, L, use_marks=(use_marks_for is None or i in use_marks_for))
            az, dp, rl, ds = x[3 + 6 * i:7 + 6 * i]
            r += [dp * 200, rl * 200, ds * 100, (np.degrees(az - AZ[i]) / az_prior_deg)]      # (small deviations; the azimuth near its nominal, weakly)
        return np.array(r)
    sol = least_squares(res, x0, x_scale=np.r_[0.05, 0.05, 0.05, np.tile([0.05, 0.02, 0.02, 0.02, 5, 5], n)])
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
        elif k.split('.')[1] in ('tragus', 'lobeattach'): side, which = k.split('.'); q = proj(Rm, s, t, ear_anchor(P, side, which)[None])[0]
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
