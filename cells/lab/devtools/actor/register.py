"""Round 7 onto the canonical head (research.md, 7e): Astra's four observations of William (his right side at 60°,
below, his left side at 60°, behind), each made over a plate of the fitted head, registered back onto it and blended in
where the card never saw.

For each observation:
1. **Its cutout:** the PNG's alpha, or (on white) the background flooded from the border.
2. **Its camera:** the plate's (a perspective camera on a sphere round the point between his eyes, 0.62 m, 50 mm), then
   - where the face landmarker finds his face, a perspective pose solved from its 2D landmarks against the head's own
     478 (those facing the camera), so the head is placed by his features;
   - then a small 2D similarity on the outline (scale, shift) against the cutout, for what the landmarks can't pin (the
     hair, the back of the head).
   How far each moved from its plate says how well the picture held the plate's geometry.
3. **What it saw,** per vertex: facing its camera, not hidden (a depth test in its view), inside its cutout.
4. **Its colour matched** to the card where both saw (a per-channel gain and offset, by moments since 7g), or to the matched sides where only
   they overlap (behind).
5. **The blend,** Astra's rule: the card is the identity texture. An observation contributes only where the card's
   confidence fails, weighted by its own confidence; the rest stays clay.

Writes the head again with `uv1`–`uv4` and `weights` (head-v.bin), the matched pictures (o-<view>.webp beside it),
and register.json (each view's landmarks, reprojection, outline overlap before and after, the shift).
  python3 register.py <face_landmarker.task> <r7 dir: right60.jpg low.png left60.png rear.png> <r8 dir: right130.png left130.png> [residual images dir]

Since 7g: registered by features, not the outline (Astra's critique: the outline is mostly hair, and the overlap score
rewards whatever correction the hair asks for). Each view's pose: the face's rigid landmarks where they're found (the
head's landmarks recomputed by landmarks.py; no outline nudge after); else the plate and the ears' hand marks (a 2D
similarity); else, only where nothing else pins it, the outline. Each view reports its residuals apart (face
landmarks, ear marks, the hair outline above the jaw) with a residual image. Round 8 (130° each side) is admitted only
round the ears.
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
def moments(src, dst):
    """a channel's gain and offset matching its mean and spread to the reference's. Not a least-squares line: between
    two pictures registered within a few pixels, that line's slope collapses toward 0 (regression dilution) and flattens
    the texture to its average; the moments don't care which pixel pairs with which. Gain held to 0.6–1.6."""
    g_ = float(np.clip(dst.std() / max(src.std(), 1e-6), 0.6, 1.6)); return np.array([g_, float(dst.mean() - g_ * src.mean())])
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
MODEL, RD, RD8 = sys.argv[1:4]
RES = sys.argv[4] if len(sys.argv) > 4 else None          # (where to write each view's residual image)
SHEET = sys.argv[5] if len(sys.argv) > 5 else None        # (Astra's turnaround study: its panels, sheet.py's cameras)
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); Nn = g('normal').astype(np.float64); UV0 = g('uv'); C0 = g('conf0' if 'conf0' in meta['layout'] else 'conf').astype(np.float64); REG = g('region')
C0_orig = C0.copy()          # (the card's confidence before this run's masks: kept as conf0, so a rerun doesn't compound them)
I = np.concatenate([g(f'index.{p}') for p in meta['parts']]).astype(int)
LM = np.array(meta['landmarks478'])
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
# (7l: a source paints a part only where its own photograph shows that part. The temple's diagnostic found the card
# painting skin onto the hair shell's edge, and four or five sources painting hair onto the ear. So: the hair shell only
# from a source's hair pixels, the ear only from its skin pixels (MediaPipe's multiclass segmenter, the subject
# isolated, each mask widened 4 px for registration). The rest of the skin keeps every source: the card's sparse fringe
# stays painted on the forehead)
SEGM = os.environ.get('SEG_MODEL', os.path.join(os.path.dirname(MODEL), 'selfie_multiclass.tflite'))
segm = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=mpp.BaseOptions(model_asset_path=SEGM), output_category_mask=True))
def semantic(img_bgr):
    m = segm.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img_bgr[..., ::-1]))).category_mask.numpy_view().copy().reshape(img_bgr.shape[:2])
    k = np.ones((9, 9), np.uint8)
    return cv2.dilate((m == 1).astype(np.uint8), k) > 0, cv2.dilate(((m == 2) | (m == 3)).astype(np.uint8), k) > 0
def semantic_gate(img_bgr, ui, vi):
    hair, skin = semantic(img_bgr); g_ = np.ones(len(ui))
    g_[REG == 3] = hair[vi[REG == 3], ui[REG == 3]]; g_[REG == 2] = skin[vi[REG == 2], ui[REG == 2]]; return g_
VIEWS = [('right-60', 'right60.jpg', -60, 0), ('low-jaw', 'low.png', -15, -30), ('left-60', 'left60.png', 60, 0), ('rear', 'rear.png', 180, 5),
         ('right-130', 'r8:right130.png', -130, 0), ('left-130', 'r8:left130.png', 130, 0), ('right-temple', 'r8:right-temple.png', -79, 8)]
# (the ears, marked by hand in each picture, 1024 frame: the helix's top and the lobe's bottom (y), the helix's back-most
# point (x) or, from behind, each ear's outermost point (x))
EAR_MARKS = {
    'right-60': {'right.top': 437, 'right.back': 196, 'right.bottom': 583},
    'left-60': {'left.top': 423, 'left.back': 812, 'left.bottom': 573},
    'rear': {'right.outer': 778, 'left.outer': 248, 'right.top': 452, 'left.top': 452, 'right.bottom': 598, 'left.bottom': 598},
    'right-130': {'right.top': 438, 'right.bottom': 607},
    'left-130': {'left.top': 412, 'left.bottom': 583},
}
LOCAL = {'right-130', 'left-130'}       # (round 8: admitted only round the ears, Astra's advice)
# (9B.3's temple plate: aligned by Astra to the plate's ear rim, tragus, lobe and profile, so on the plate's camera with
# no adjustment; admitted only round his right temple and ear, where it leads the other observations (the card keeps
# its authority wherever it sees squarely: observations only fill where its confidence fails))
NOADJUST = {'right-temple'}; TEMPLE = {'right-temple'}

def load(f):
    im = cv2.imread(os.path.join(RD8, f[3:]) if f.startswith('r8:') else os.path.join(RD, f), cv2.IMREAD_UNCHANGED)
    if im.shape[2] == 4: return im[..., :3], im[..., 3] > 127
    # (on white: the background flooded from the border, through near-white pixels)
    wht = (im.min(2) > 238).astype(np.uint8); h, w = wht.shape; m = np.zeros((h + 2, w + 2), np.uint8); bg = wht.copy()
    for (x, y) in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)): cv2.floodFill(bg, m, (x, y), 2)
    a = bg != 2
    return im, cv2.morphologyEx(a.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
def plate_pose(yaw, pitch, dist=0.62):
    y, p = np.radians(yaw), np.radians(pitch)
    eye = np.array([np.sin(y) * np.cos(p), np.sin(p), np.cos(y) * np.cos(p)]) * dist; tgt = np.array([0, -0.02, 0])
    f = (tgt - eye); f /= np.linalg.norm(f); r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); dn = np.cross(f, r)
    R = np.stack([r, dn, f]); return R, -R @ eye
def project(R, t, K, X):
    c = X @ R.T + t; return np.stack([K[0, 0] * c[:, 0] / c[:, 2] + K[0, 2], K[1, 1] * c[:, 1] / c[:, 2] + K[1, 2]], 1), c[:, 2]
def silhouette(uv, S):
    m = np.zeros((S, S), np.uint8)
    for t in I: cv2.fillConvexPoly(m, uv[t].astype(np.int32), 1)
    return m > 0
def zbuffer(uv, dep, S):
    zb = np.full((S, S), 1e9, np.float32)
    for t in I:
        tt, d = uv[t], dep[t]
        x0, y0 = np.floor(tt.min(0)).astype(int); x1, y1 = np.ceil(tt.max(0)).astype(int)
        if x1 < 0 or y1 < 0 or x0 >= S or y0 >= S or (x1 - x0) * (y1 - y0) > 8000: continue
        xs, ys = np.meshgrid(np.arange(max(0, x0), min(S, x1 + 1)), np.arange(max(0, y0), min(S, y1 + 1)))
        (ax, ay), (bx, by), (cx, cy) = tt; den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9: continue
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den; l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den; l3 = 1 - l1 - l2
        ins = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
        if ins.any(): np.minimum.at(zb, (ys[ins], xs[ins]), (l1 * d[0] + l2 * d[1] + l3 * d[2])[ins].astype(np.float32))
    return zb
from scipy.spatial import cKDTree
lm_vert = cKDTree(P).query(LM)[1]
NNd = cKDTree(P).query(P, k=2)[0][:, 1]
EAR = {s_: np.nonzero((np.sign(P[:, 0]) == sg) & ((REG == 0) | (REG == 2)) & (NNd < 0.0013) & (P[:, 2] < -0.04) & (np.abs(P[:, 0]) > 0.06) & (P[:, 1] < 0.03) & (P[:, 1] > -0.08))[0]
       for s_, sg in (('right', -1), ('left', 1))}
def ear_extremes(uv, S, marks):
    """each marked extreme of the auricle in the view, 1024 frame, and its axis (0 x, 1 y)"""
    out = {}
    for k in marks:
        side, which = k.split('.'); q = uv[EAR[side]] * 1024 / S
        if which == 'top': out[k] = (q[:, 1].min(), 1)
        elif which == 'bottom': out[k] = (q[:, 1].max(), 1)
        else:
            head_x = (uv[EAR[side]].mean(0) * 1024 / S)[0]; centre_x = 512
            out[k] = (q[:, 0].min() if head_x < centre_x else q[:, 0].max(), 0)
    return out
def outline_iou(uv, a, S):
    # (the hair's outline, reported apart: above the jaw, where it's the hair and skull that make it)
    m = silhouette(uv, S); jaw = uv[np.abs(P[:, 1] + 0.09) < 0.004][:, 1]; cut = int(np.median(jaw)) if len(jaw) else S
    return float((m[:cut] & a[:cut]).sum() / max(1, (m[:cut] | a[:cut]).sum())), m
report, obs = {}, []
for name, f, yaw, pitch in VIEWS:
    im, a = load(f); S = im.shape[0]
    K = np.array([[1422.22 * S / 1024, 0, S / 2], [0, 1422.22 * S / 1024, S / 2], [0, 0, 1]])
    R, t = plate_pose(yaw, pitch)
    uv, dep = project(R, t, K, P)
    r = {'round': 8 if name in LOCAL else 7}
    r['plate_outline_iou'] = round(outline_iou(uv, a, S)[0], 3)
    # (1. by the face, where it's found: a pose from the rigid landmarks facing the camera, no outline after it)
    rgb = np.ascontiguousarray(np.where(a[..., None], im, 128)[..., ::-1].astype(np.uint8))
    res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    L2 = None; use = None
    if res.face_landmarks:
        L2 = np.array([[p_.x * S, p_.y * S] for p_ in res.face_landmarks[0]])
        cam_eye = -R.T @ t
        facing = ((cam_eye - LM) * Nn[lm_vert]).sum(1) / np.linalg.norm(cam_eye - LM, axis=1) > 0.35
        RIG = np.array(sorted(set([33, 133, 159, 145, 362, 263, 386, 374, 70, 63, 105, 66, 107, 336, 296, 334, 293, 300, 1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327, 64, 294, 61, 291, 0, 17, 13, 14, 152])))
        use = RIG[facing[RIG]]
        rv, _ = cv2.Rodrigues(R)
        ok, rv2, t2 = cv2.solvePnP(LM[use], L2[use], K, None, rv.copy(), t.reshape(3, 1).copy(), useExtrinsicGuess=True, flags=cv2.SOLVEPNP_ITERATIVE)
        R2, _ = cv2.Rodrigues(rv2); t2 = t2.ravel()
        dang = np.degrees(np.arccos(np.clip((np.trace(R2 @ R.T) - 1) / 2, -1, 1))); dpos = np.linalg.norm(-R2.T @ t2 - cam_eye)
        r.update(face_landmarks=int(len(use)), pose_moved_deg=round(float(dang), 1), pose_moved_cm=round(float(dpos) * 100, 1))
        if dang < 15 and dpos < 0.10 and name not in NOADJUST: R, t = R2, t2; r['pose'] = 'face landmarks'
    uv, dep = project(R, t, K, P); sc, dx, dy = 1.0, 0.0, 0.0; c0 = np.array([S / 2, S / 2])
    if name in NOADJUST: r['pose'] = 'the plate, as aligned by Astra'
    if r.get('pose') != 'face landmarks' and name not in NOADJUST:
        marks = EAR_MARKS.get(name)
        if marks:
            # (2. by the ears: a 2D similarity (scale, shift) putting the auricle's extremes on the marks)
            from scipy.optimize import least_squares
            def er(v):
                u2 = (uv - c0) * v[0] + c0 + v[1:] * S / 1024; ex = ear_extremes(u2, S, marks)
                return [ex[k][0] - marks[k] for k in marks] + [(v[0] - 1) * 50]
            v = least_squares(er, [1.0, 0.0, 0.0]).x
            sc, dx, dy = float(v[0]), float(v[1] * S / 1024), float(v[2] * S / 1024); r['pose'] = 'plate, then the ears'
        else:
            # (3. the outline, as before: only where nothing else pins the view)
            sil = silhouette(uv, S); best = ((sil & a).sum() / (sil | a).sum(), 1.0, 0, 0)
            for sc_ in np.linspace(0.92, 1.08, 9):
                for dx_ in range(-36, 37, 6):
                    for dy_ in range(-36, 37, 6):
                        m = silhouette((uv - c0) * sc_ + c0 + [dx_, dy_], S); iou = (m & a).sum() / (m | a).sum()
                        if iou > best[0]: best = (iou, sc_, dx_, dy_)
            _, sc, dx, dy = best; r['pose'] = 'plate, then the outline'
    uv = (uv - c0) * sc + c0 + [dx, dy]
    ppm = K[0, 0] / 0.62
    r['camera'] = dict(R=R.round(6).tolist(), t=t.round(6).tolist(), f=float(K[0, 0]), size=int(S), outline_scale=float(sc), outline_shift_px=[float(dx), float(dy)])
    r.update(scale=round(float(sc), 3), shift_mm=round(float(np.hypot(dx, dy) / ppm * 1000), 1))
    # ── the residuals, feature by feature (Astra: one overlap score hides which feature paid for the fit)
    oiou, sil = outline_iou(uv, a, S); r['hair_outline_iou'] = round(oiou, 3)
    if L2 is not None:
        pr, _ = project(R, t, K, LM[use]); pr = (pr - c0) * sc + c0 + [dx, dy]
        r['face_residual_px'] = round(float(np.median(np.linalg.norm(pr - L2[use], axis=1))) * 1024 / S, 1)
    if name in EAR_MARKS:
        ex = ear_extremes(uv, S, EAR_MARKS[name]); r['ear_residual_px'] = {k: round(float(ex[k][0] - v_), 1) for k, v_ in EAR_MARKS[name].items()}
    if RES:
        vis = np.where(a[..., None], im, (im * 0.35).astype(np.uint8)).copy()
        for m_, col in ((a, (90, 230, 90)), (sil, (60, 60, 240))):
            cs, _ = cv2.findContours(m_.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(vis, cs, -1, col, 2)
        if L2 is not None:
            for p_ in L2[use]: cv2.circle(vis, tuple(int(v) for v in p_), 3, (0, 220, 255), -1)
            for p_ in pr: cv2.circle(vis, tuple(int(v) for v in p_), 2, (255, 80, 80), -1)
        if name in EAR_MARKS:
            for k, v_ in EAR_MARKS[name].items():
                got, ax = ex[k]; k_ = S / 1024
                if ax == 1: cv2.line(vis, (0, int(v_ * k_)), (S, int(v_ * k_)), (255, 0, 255), 1); cv2.line(vis, (0, int(got * k_)), (S, int(got * k_)), (255, 255, 255), 1)
                else: cv2.line(vis, (int(v_ * k_), 0), (int(v_ * k_), S), (255, 0, 255), 1); cv2.line(vis, (int(got * k_), 0), (int(got * k_), S), (255, 255, 255), 1)
        cv2.imwrite(os.path.join(RES, f'reg-{name}.jpg'), cv2.resize(vis, (512, 512)))
    # (what it saw)
    zb = zbuffer(uv, dep, S)
    ui = np.clip(uv[:, 0].astype(int), 0, S - 1); vi = np.clip(uv[:, 1].astype(int), 0, S - 1)
    cam_eye = -R.T @ t; vdir = cam_eye - P; vdir /= np.linalg.norm(vdir, axis=1, keepdims=True)
    face = np.clip(((Nn * vdir).sum(1) - 0.05) / 0.35, 0, 1)
    seen = dep <= zb[vi, ui] + 0.003
    # (the hair shell stands off further than the hair these pictures were made over (hair.py, after them): for the
    # shell only, a band beyond the cutout, about 3 cm, into which the picture's own edge is carried out (inpainted))
    band_px = int(0.03 * K[0, 0] / 0.62) | 1
    a_hair = cv2.dilate(a.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (band_px, band_px))) > 0
    inside = np.where(REG == 3, a_hair[vi, ui], a[vi, ui]) & (uv >= 0).all(1) & (uv < S).all(1)
    # (carried out from inside the cutout only: a normalised blur of the cutout's own colour, wider and wider, fills the
    # band; the background, white or black, never enters it)
    if (a_hair & ~a).any():
        col = im.astype(np.float32); w = a.astype(np.float32); out = col * w[..., None]; filled = a.copy()
        for k in (5, 11, 23, 47, 95):
            num = cv2.GaussianBlur(col * w[..., None], (0, 0), k / 3); den = cv2.GaussianBlur(w, (0, 0), k / 3)
            take = a_hair & ~filled & (den > 0.05)
            out[take] = num[take] / den[take, None]; filled |= take
        im = np.where(a[..., None], im, np.clip(out, 0, 255).astype(np.uint8))
    conf = face * seen * inside * semantic_gate(np.where(a[..., None], im, 128).astype(np.uint8), ui, vi)
    conf[REG == 4] = 0                         # (the eyeballs behind the lids: the card's, or nothing)
    conf[REG == 3] *= 0.25                    # (the hair shell's shape is the sheet's (hair.py): its panels lead there)
    if name in TEMPLE:
        # (the temple and the pinna, his right: full within 4 cm of the ear region's right side and the temple above
        # it, gone by 6 cm; there, three times the weight, so its one account leads)
        tz = (P[:, 0] < -0.03) & (P[:, 2] < 0.0) & (P[:, 1] > -0.10) & (P[:, 1] < 0.07)
        d_t = cKDTree(P[(REG == 2) & (P[:, 0] < 0)]).query(P)[0]
        conf *= np.where(tz, 1 - np.clip((d_t - 0.04) / 0.02, 0, 1), 0) * 3.0
    if name in LOCAL:
        # (round 8 only round the ears: full within 1.5 cm of the ear region, gone by 3.5)
        d_ear = cKDTree(P[REG == 2]).query(P)[0]; conf *= 1 - np.clip((d_ear - 0.015) / 0.02, 0, 1)
    r['observed'] = round(float((conf > 0.05).mean()), 3)
    obs.append(dict(name=name, im=im, a=a, a_hair=a_hair, uv=uv / S, conf=conf)); report[name] = r
    print(name, r, flush=True)

# ── Astra's turnaround study (sheet.py): five panels (the sixth, frontal, is the card), each through the camera solved
# from its features, nothing adjusted. Made without the head, they show the hair the shell's volume was fitted to
# (hair.py), so on the hair shell and the skin behind the ears they're consistent with it where rounds 7–8 (made over
# the thinner shell) aren't. Admitted there only: the card keeps the face, rounds 7–8 the rest of the skin.
if SHEET:
    SJ = json.load(open(os.path.join(here, 'sheet.json')))
    def lab_cam(p):
        y_, p_ = np.radians(p['yaw']), np.radians(p['pitch']); Nc = SJ['canvas']
        eye = np.array([np.sin(y_) * np.cos(p_), np.sin(p_), np.cos(y_) * np.cos(p_)]) * SJ['dist']; tgt = np.array([0, -0.02, 0])
        z = eye - tgt; z /= np.linalg.norm(z); x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x); yv = np.cross(z, x)
        Rcv = np.stack([x, -yv, -z]); f = (Nc / 2) * SJ['mm'] / 18
        def proj(X):
            c = X @ Rcv.T - Rcv @ eye; q = np.stack([f * c[:, 0] / c[:, 2] + Nc / 2, f * c[:, 1] / c[:, 2] + Nc / 2], 1)
            r_ = p['roll']; R2 = np.array([[np.cos(r_), -np.sin(r_)], [np.sin(r_), np.cos(r_)]])
            return (q - Nc / 2) @ R2.T * p['scale'] + np.array(p['shift']), c[:, 2]
        return proj, eye
    for pn, p in SJ['panels'].items():
        if pn == 'p3-front': continue
        im = cv2.imread(os.path.join(SHEET, pn + '.png')); S = im.shape[0]
        bg = np.median(np.concatenate([im[:8].reshape(-1, 3), im[:, :8].reshape(-1, 3)]), 0)
        a = cv2.morphologyEx((np.abs(im.astype(int) - bg).sum(2) > 40).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
        proj, cam_eye = lab_cam(p); uv, dep = proj(P)
        name = 'sheet-' + pn.split('-', 1)[1]
        r = {'round': 'sheet', 'pose': 'the sheet\'s camera, from its features (sheet.py: ' + p['by'] + ')', 'feature_residual_px': p['residual_px_median']}
        oiou, sil = outline_iou(uv, a, S); r['hair_outline_iou'] = round(oiou, 3)
        zb = zbuffer(uv, dep, S)
        ui = np.clip(uv[:, 0].astype(int), 0, S - 1); vi = np.clip(uv[:, 1].astype(int), 0, S - 1)
        vdir = cam_eye - P; vdir /= np.linalg.norm(vdir, axis=1, keepdims=True)
        face = np.clip(((Nn * vdir).sum(1) - 0.05) / 0.35, 0, 1); seen = dep <= zb[vi, ui] + 0.003
        inside = a[vi, ui] & (uv >= 0).all(1) & (uv < S).all(1)
        where = (REG == 3) | ((REG == 0) & (P[:, 2] < -0.06) & (P[:, 1] > -0.09))   # (the hair, and the skin behind the ears above the jaw: not the neck, where the panels' jacket collar stands high)
        conf = face * seen * inside * where * semantic_gate(im, ui, vi)
        r['observed'] = round(float((conf > 0.05).mean()), 3)
        if RES:
            vis = im.copy()
            for m_, col in ((a, (90, 230, 90)), (sil, (60, 60, 240))):
                cs, _ = cv2.findContours(m_.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(vis, cs, -1, col, 2)
            cv2.imwrite(os.path.join(RES, f'reg-{name}.jpg'), vis)
        obs.append(dict(name=name, im=im, a=a, a_hair=a, uv=uv / S, conf=conf)); report[name] = r
        print(name, r, flush=True)

# ── colour: each matched to the card where both saw, a per-channel gain and offset; behind, to the matched sides
card_a = cv2.imread(os.path.join(here, '../../static/dialogue/', meta['identity']), cv2.IMREAD_UNCHANGED); card = card_a[..., :3]
# (the card's confidence only where its uv lands inside its own cutout: a surface moved since the fit (the ears, the hair
# shell's volume) can land outside it, and a stale confidence there would hold off the views that do see it)
hc_, wc_ = card_a.shape[:2]
inside_card = card_a[np.clip((UV0[:, 1] * hc_).astype(int), 0, hc_ - 1), np.clip((UV0[:, 0] * wc_).astype(int), 0, wc_ - 1), 3] > 127
C0 = C0 * inside_card
_cu = np.clip((UV0[:, 0] * wc_).astype(int), 0, wc_ - 1); _cv = np.clip((UV0[:, 1] * hc_).astype(int), 0, hc_ - 1)
# (the card: the rule only where it sees the surface obliquely (its confidence under 0.85, fading in from 0.5): that's where
# it painted skin onto the hair at the temple. Where it sees squarely it's the identity's anchor, whatever its pixel
# shows: his left temple recedes, the shell covers it, and refusing the card there put a dark block on the card's view)
_ss = lambda x, a_, b_: np.clip((x - a_) / (b_ - a_), 0, 1) ** 2 * (3 - 2 * np.clip((x - a_) / (b_ - a_), 0, 1))
C0 = C0 * np.maximum(semantic_gate(np.where(card_a[..., 3:] > 127, card, 128).astype(np.uint8), _cu, _cv), _ss(C0, 0.5, 0.85))
def sample(img, uv):
    h, w = img.shape[:2]; x = np.clip(uv[:, 0] * w, 0, w - 1).astype(int); y = np.clip(uv[:, 1] * h, 0, h - 1).astype(int); return img[y, x].astype(np.float64)
ref_col = np.where((C0 > 0.5)[:, None], sample(card, UV0), np.nan)
for o in obs:
    both = (o['conf'] > 0.5) & np.isfinite(ref_col[:, 0])
    if both.sum() < 200: o['match'] = None; continue
    src = sample(o['im'], o['uv'])[both]; dst = ref_col[both]
    o['match'] = [moments(src[:, c], dst[:, c]) for c in range(3)]
    report[o['name']]['colour_overlap_vertices'] = int(both.sum())
for o in obs:
    if o['match'] is None:
        # (behind: matched to whichever matched observations overlap it)
        prev = [p for p in obs if p['match'] is not None]
        acc = np.full((len(P), 3), np.nan)
        for p in prev:
            m_ = p['conf'] > 0.5; col = sample(p['im'], p['uv']); col = np.stack([np.polyval(p['match'][c], col[:, c]) for c in range(3)], 1)
            acc[m_] = col[m_]
        both = (o['conf'] > 0.5) & np.isfinite(acc[:, 0])
        src = sample(o['im'], o['uv'])[both]; dst = acc[both]
        o['match'] = [moments(src[:, c], dst[:, c]) for c in range(3)] if both.sum() > 100 else [np.array([1.0, 0.0])] * 3
        report[o['name']]['colour_overlap_vertices'] = int(both.sum())
    corrected = np.stack([np.clip(np.polyval(o['match'][c], o['im'][..., c].astype(np.float64)), 0, 255) for c in range(3)], -1).astype(np.uint8)
    # (the band's alpha is half: the shader weighs by it, so carried-out hair counts less than seen hair)
    alpha = np.where(o['a'], 255, np.where(o['a_hair'], 128, 0)).astype(np.uint8)
    cv2.imwrite(D + f"o-{o['name']}.webp", np.dstack([corrected, alpha]), [cv2.IMWRITE_WEBP_QUALITY, 92])
    report[o['name']]['colour_gain'] = [round(float(m[0]), 3) for m in o['match']]

# ── the blend: the card where it saw; each observation, by its confidence, only where the card's fails
ss = lambda x, a_, b_: np.clip((x - a_) / (b_ - a_), 0, 1) ** 2 * (3 - 2 * np.clip((x - a_) / (b_ - a_), 0, 1))
rest = 1 - ss(C0, 0.15, 0.55)
Wo = np.stack([o['conf'] ** 2 for o in obs], 1)
tot = Wo.sum(1, keepdims=True); Wo = np.where(tot > 0, Wo / np.maximum(tot, 1e-9), 0) * np.clip(tot, 0, 1) ** 0.5
Wo *= rest[:, None]
# ── write: the head's vertex file again, with the observations' uvs and weights
# (two files: the head's own streams (v) and the observations' uvs (o), each under the push limit)
layout = {k: v for k, v in meta['layout'].items() if v['file'] == 'i'}; files = {'v': [], 'o': [], 'p': []}; offs = {'v': 0, 'o': 0, 'p': 0}
def add(name, arr, scale=None, file='v'):
    b = np.ascontiguousarray(arr).tobytes(); layout[name] = {'file': file, 'offset': offs[file], 'bytes': len(b), 'dtype': str(arr.dtype), 'shape': list(arr.shape), **({'scale': scale} if scale else {})}
    files[file].append(b); offs[file] += len(b); pad = (-offs[file]) % 4; files[file].append(b'\0' * pad); offs[file] += pad
add('position', np.round(P / 1e-4).astype(np.int16), 1e-4)
add('normal', np.round(Nn * 127).astype(np.int8), 1 / 127)
add('uv', np.round(np.clip(UV0, 0, 1) * 65535).astype(np.uint16), 1 / 65535)
add('conf', np.round(np.clip(C0, 0, 1) * 255).astype(np.uint8), 1 / 255)
add('conf0', np.round(np.clip(C0_orig, 0, 1) * 255).astype(np.uint8), 1 / 255)
add('region', REG.astype(np.uint8))
for k, o in enumerate(obs): add(f'uv{k + 1}', np.round(np.clip(o['uv'], 0, 1) * 65535).astype(np.uint16), 1 / 65535, 'o' if k < 6 else 'p')
Wq = np.round(np.clip(Wo, 0, 1) * 255).astype(np.uint8)
Wq = np.pad(Wq, ((0, 0), (0, (-Wq.shape[1]) % 4)))
for j in range(Wq.shape[1] // 4): add('weights' + (str(j + 1) if j else ''), np.ascontiguousarray(Wq[:, 4 * j:4 * j + 4]), 1 / 255)
for f_ in files:
    if files[f_]: open(D + f'head-{f_}.bin', 'wb').write(b''.join(files[f_]))
meta['layout'] = layout; meta['observations'] = [f"actor/william/o-{o['name']}.webp" for o in obs]
cover = lambda w: float((w > 0.05).mean())
meta['measures']['observedCard'] = round(cover(C0), 3); meta['measures']['observedAll'] = round(cover(np.maximum(C0, Wo.sum(1))), 3)
json.dump(meta, open(D + 'head.json', 'w'), indent=1)
json.dump(report, open(os.path.join(here, 'register.json'), 'w'), indent=1)
print('observed: card', meta['measures']['observedCard'], 'with rounds 7 and 8', meta['measures']['observedAll'])
