"""The head as the consensus of independent observations (research.md, 7h; Astra's direction): the fitted head is a
strong anatomical prior, not the authority. A few low-dimensional anatomical parameters and every view's camera are
fitted jointly to the observations that were made without the head, and the result is judged on views held out.

**Observations.**
- **Fit:** the reading card, and Astra's turnaround study's five other panels (made from early photographs only, without
  the head).
- **Held out:** the early cards of him turned (`turn-c3`, `window`, `turn-window`). Never fitted to; `turn-c3` was
  one of the study's sources. Rounds 7–8 are left out: they were generated over the head, so they inherit what's tested.

**Parts, apart.** Each image segmented (MediaPipe's multiclass selfie segmenter: hair, face skin, body skin, clothes),
each part of the head rendered with its own label; residuals per part: the hair's silhouette, the head's (hair and
skin above the jaw), the face's landmarks.

**Cameras.** A face view's camera from its rigid face landmarks only (a pose, PnP), so the hair, the skull and the
ears are *predicted* in it, never used to place it: independent validation features. The rear panels (no face) start from
sheet.py's cameras (ears and chin, by hand), which two or three points can't pin, and are fitted with a 2D similarity on
the head's outline: fit views, evidence for the anatomy, not validation. The card's camera too comes from its landmarks.

**Anatomy, low-dimensional** (smooth deformations of the fitted head, each a scale or an offset):
- the face's depth (its front, scaled about the plane 2 cm in front of the eyes' centres);
- the skull's length behind the ears, its width behind them, its crown's height;
- each ear's height and depth;
- the hair's envelope: its thickness over the scalp as a low-order spherical harmonic field (9 terms), on top of
  hair.py's.

Fitted (Powell) to the fit views' hair and head silhouettes and face landmarks, with weak priors toward no change.
Held-out views are evaluated before and after. Writes anatomy.json (the parameters, per-view per-part residuals,
before and after), and with `--apply` the deformed head (then register.py, eyes.py, coverage.py).
  python3 anatomy.py <face_landmarker.task> <selfie_multiclass.tflite> <sheet dir> <out dir> [--apply]
"""
import sys, os, json, time, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
from scipy.optimize import minimize
from scipy.spatial import cKDTree
MODEL, SEGM, SD, OUT = sys.argv[1:5]; APPLY = '--apply' in sys.argv
os.makedirs(OUT, exist_ok=True)
here = os.path.dirname(__file__)
DD = os.path.join(here, '../../static/dialogue/'); D = DD + 'actor/william/'
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in {l['file'] for l in meta['layout'].values()}}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P0 = g('position').astype(np.float64); Nn = g('normal').astype(np.float64); REG = g('region')
LM0 = np.array(meta['landmarks478'])
T_skin = g('index.skin').astype(int); T_hair = g('index.hair').astype(int); T_eyes = g('index.eyes').astype(int)
T_skin = T_skin[(P0[T_skin][:, :, 1] > -0.12).all(1)]
TRIS = np.vstack([T_skin, T_eyes, T_hair]); LAB = np.r_[np.full(len(T_skin) + len(T_eyes), 2), np.full(len(T_hair), 1)]   # (1 hair, 2 skin)
RIGID = np.array(sorted(set([33, 133, 159, 145, 362, 263, 386, 374, 70, 63, 105, 66, 107, 336, 296, 334, 293, 300, 1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327, 64, 294, 61, 291, 0, 17, 13, 14, 152])))
lm_vert = cKDTree(P0).query(LM0)[1]
H = np.nonzero(REG == 3)[0]; cen = P0[REG <= 2].mean(0)
NNd = cKDTree(P0).query(P0, k=2)[0][:, 1]
EAR = {s: np.nonzero((np.sign(P0[:, 0]) == sg) & ((REG == 0) | (REG == 2)) & (NNd < 0.0013) & (P0[:, 2] < -0.04) & (np.abs(P0[:, 0]) > 0.06) & (P0[:, 1] < 0.03) & (P0[:, 1] > -0.08))[0] for s, sg in (('right', -1), ('left', 1))}
ear_w = {}
for s_, idx in EAR.items():
    d = cKDTree(P0[idx]).query(P0)[0]; w = np.clip((0.02 - d) / 0.016, 0, 1); ear_w[s_] = w * w * (3 - 2 * w)
sm = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
def sh9(d):
    x, y, z = d[:, 0], d[:, 1], d[:, 2]
    return np.stack([np.ones_like(x), y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], 1)
radH = P0[H] - cen; radH /= np.linalg.norm(radH, axis=1, keepdims=True); SHH = sh9(radH)
NAMES = ['face_depth', 'skull_length', 'skull_width', 'crown', 'ear_r_y', 'ear_r_z', 'ear_l_y', 'ear_l_z'] + [f'hair_sh{k}' for k in range(9)]
SCALE = np.array([0.1, 0.1, 0.1, 0.1, 0.005, 0.005, 0.005, 0.005] + [0.005] * 9)    # (one unit of each, for the optimiser)
def deform(th, X, hair_idx=None):
    """the head (or any points on it: the landmarks) under the parameters"""
    fd, sl, sw, cr, ery, erz, ely, elz = th[:8]; Q = X.copy()
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    wf = sm(z, -0.03, 0.01) * (y > -0.14); z0 = 0.02 * 0 - 0.01
    Q[:, 2] = z + (z - z0) * fd * wf                                       # (the face's depth)
    wb = sm(-z, 0.05, 0.10); Q[:, 2] += (z + 0.05) * sl * wb                # (the skull's length behind the ears)
    Q[:, 0] = x * (1 + sw * sm(-z, 0.02, 0.08) * sm(y, -0.06, -0.02))       # (its width behind them)
    Q[:, 1] = y + (y - 0.04) * cr * sm(y, 0.04, 0.10)                       # (the crown)
    return Q
def deform_head(th):
    Q = deform(th, P0)
    for s_, (dy, dz) in (('right', th[4:6]), ('left', th[6:8])): Q[:, 1] += dy * ear_w[s_]; Q[:, 2] += dz * ear_w[s_]
    Q[H] += radH * np.maximum(SHH @ th[8:], -0.015)[:, None]                # (the hair's envelope)
    return Q
def deform_lm(th): return deform(th, LM0)

# ── the observations
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=mpp.BaseOptions(model_asset_path=SEGM), output_category_mask=True))
SJ = json.load(open(os.path.join(here, 'sheet.json')))
def lab_K_R_t(p, S):
    y_, p_ = np.radians(p['yaw']), np.radians(p['pitch']); Nc = SJ['canvas']
    eye = np.array([np.sin(y_) * np.cos(p_), np.sin(p_), np.cos(y_) * np.cos(p_)]) * SJ['dist']; tgt = np.array([0, -0.02, 0])
    z = eye - tgt; z /= np.linalg.norm(z); x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x); yv = np.cross(z, x)
    Rcv = np.stack([x, -yv, -z]); f = (Nc / 2) * SJ['mm'] / 18 * p['scale']; r = p['roll']
    Rr = np.array([[np.cos(r), -np.sin(r), 0], [np.sin(r), np.cos(r), 0], [0, 0, 1]]); R = Rr @ Rcv
    # (the similarity's shift is about the canvas's centre: the principal point lands at `shift`)
    K = np.array([[f, 0, p['shift'][0]], [0, f, p['shift'][1]], [0, 0, 1.0]]); return K, R, -R @ eye
VIEWS = [('card', DD + 'a-william-direct.webp', 'fit')] + [(pn, os.path.join(SD, pn + '.png'), 'fit') for pn in ['p1-rear-right', 'p2-threequarter-right', 'p4-front-left', 'p5-rear-left', 'p6-rear']] \
      + [('turn-c3', DD + 'a-william-turn-c3.webp', 'held'), ('window', DD + 'a-william-window.webp', 'held'), ('turn-window', DD + 'a-william-turn-window.webp', 'held')]
obs = []
for name, f, role in VIEWS:
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED)
    if im.shape[2] == 4: im = np.where(im[..., 3:] > 127, im[..., :3], 128).astype(np.uint8)
    rgb = np.ascontiguousarray(im[..., ::-1])
    m = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).category_mask.numpy_view().copy().reshape(im.shape[:2])
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    L2 = np.array([[q.x * im.shape[1], q.y * im.shape[0]] for q in r.face_landmarks[0]]) if r.face_landmarks else None
    # (the head's region: hair and face skin, their box widened; the parts inside it)
    hm = ((m == 1) | (m == 3)).astype(np.uint8)
    n_, lab_, st_, _ = cv2.connectedComponentsWithStats(hm); hm = lab_ == 1 + np.argmax(st_[1:, cv2.CC_STAT_AREA])   # (the largest: the head)
    ys, xs = np.nonzero(hm)
    cx, cy = xs.mean(), ys.mean(); half = 0.75 * max(xs.max() - xs.min(), ys.max() - ys.min())
    box = (int(cx - half), int(cy - half), int(2 * half))
    o = dict(name=name, role=role, im=im, seg=m, L2=L2, box=box, size=im.shape[1::-1])
    if L2 is None: o['K'], o['R'], o['t'] = lab_K_R_t(SJ['panels'][name], im.shape[0])
    obs.append(o); print(name, role, 'landmarks' if L2 is not None else 'sheet camera', box, flush=True)
RES = 160
def crop_lab(o, M):
    """a label image in the view's head box at RES"""
    x0, y0, s = o['box']; k = RES / s
    return cv2.resize(M[max(0, y0):y0 + s, max(0, x0):x0 + s].astype(np.uint8), (RES, RES), interpolation=cv2.INTER_NEAREST) if x0 >= 0 and y0 >= 0 else None
for o in obs:
    x0, y0, s = o['box']; pad = cv2.copyMakeBorder(o['seg'], max(0, -y0), s, max(0, -x0), s, cv2.BORDER_CONSTANT, value=0)
    c = pad[y0 + max(0, -y0):y0 + max(0, -y0) + s, x0 + max(0, -x0):x0 + max(0, -x0) + s]
    c = cv2.resize(c, (RES, RES), interpolation=cv2.INTER_NEAREST)
    o['hair'] = c == 1; o['skin'] = (c == 3) | (c == 2)
def camera(o, LMd, Pd):
    if o['L2'] is None: return o['K'], o['R'], o['t']
    W_, H_ = o['size']; f = 3.5 * W_; K = np.array([[f, 0, W_ / 2], [0, f, H_ / 2], [0, 0, 1.0]])
    if 'rv' not in o:
        # (an initial pose: the card's own camera for the cards, the sheet's solved one for its panels)
        if o['name'] in SJ['panels']:
            K0, R0, t0 = lab_K_R_t(SJ['panels'][o['name']], H_); rv0, _ = cv2.Rodrigues(R0); o['rv'], o['tv'] = rv0, (t0 * f / K0[0, 0]).reshape(3, 1)
            o['tv'][:2] = 0
        else:
            v = np.array(meta['camera']['view']); zc = -v; xc = np.cross([0, 1, 0], -zc); xc /= np.linalg.norm(xc); yc = np.cross(zc, xc)
            R0 = np.stack([xc, yc, zc]); o['rv'], _ = cv2.Rodrigues(R0); o['tv'] = np.array([[0], [0], [f / 1550.0]])
    cam_eye = -cv2.Rodrigues(o['rv'])[0].T @ o['tv'].ravel()
    facing = ((cam_eye - LMd) * Nn[lm_vert]).sum(1) / np.linalg.norm(cam_eye - LMd, axis=1) > 0.3
    use = RIGID[facing[RIGID]]
    ok, rv, tv = cv2.solvePnP(LMd[use], o['L2'][use], K, None, o['rv'].copy(), o['tv'].copy(), useExtrinsicGuess=True, flags=cv2.SOLVEPNP_ITERATIVE)
    o['rv'], o['tv'], o['use'] = rv, tv, use
    return K, cv2.Rodrigues(rv)[0], tv.ravel()
def render(o, Pd, K, R, t):
    """labels in the head box: painter's order, far to near"""
    c = Pd @ R.T + t; uv = np.stack([K[0, 0] * c[:, 0] / c[:, 2] + K[0, 2], K[1, 1] * c[:, 1] / c[:, 2] + K[1, 2]], 1)
    x0, y0, s = o['box']; q = ((uv - [x0, y0]) * RES / s).astype(np.int32)
    dep = c[TRIS, 2].mean(1); order = np.argsort(-dep)
    img = np.zeros((RES, RES), np.uint8)
    for i in order: cv2.fillConvexPoly(img, q[TRIS[i]], int(LAB[i]))
    return img, uv
def metrics(o, th, Pd=None, LMd=None):
    Pd = deform_head(th) if Pd is None else Pd; LMd = deform_lm(th) if LMd is None else LMd
    K, R, t = camera(o, LMd, Pd); img, uv = render(o, Pd, K, R, t)
    # (above the jaw: the row of the head's points 10 cm below the eyes)
    x0, y0, s = o['box']; jaw = ((uv[np.abs(Pd[:, 1] + 0.10) < 0.004][:, 1] - y0) * RES / s); cut = int(np.clip(np.median(jaw), 0, RES)) if len(jaw) else RES
    if o['L2'] is None:
        # (a rear panel: no face to place it, and its hand-marked camera (two or three points) can't pin it: fitted, a 2D
        # similarity on the head's outline. A fit view, so its outline is evidence for the anatomy, not a validation)
        best = (-1, None); tgt = (o['hair'] | o['skin'])
        for sc in np.linspace(0.6, 1.5, 19):
            for dx in range(-40, 41, 5):
                for dy in range(-40, 41, 5):
                    M = np.float32([[sc, 0, (1 - sc) * RES / 2 + dx], [0, sc, (1 - sc) * RES / 2 + dy]])
                    w_ = cv2.warpAffine(img, M, (RES, RES), flags=cv2.INTER_NEAREST) > 0
                    v = (w_ & tgt).sum() / max(1, (w_ | tgt).sum())
                    if v > best[0]: best = (v, M)
        img = cv2.warpAffine(img, best[1], (RES, RES), flags=cv2.INTER_NEAREST); o['sim'] = best[1].tolist()
        Mx = best[1]; x0, y0, s = o['box']; q = (uv - [x0, y0]) * RES / s; q = q @ Mx[:, :2].T + Mx[:, 2]; uv = q * s / RES + [x0, y0]
    mh, ms = img == 1, img == 2; oh, os_ = o['hair'], o['skin']
    head_m, head_o = (mh | ms)[:cut], (oh | os_)[:cut]
    iou = lambda a, b: float((a & b).sum() / max(1, (a | b).sum()))
    r = {'hair_iou': iou(mh[:cut], oh[:cut]), 'head_iou': iou(head_m, head_o)}
    if o['L2'] is not None:
        c = LMd[o['use']] @ R.T + t; pr = np.stack([K[0, 0] * c[:, 0] / c[:, 2] + K[0, 2], K[1, 1] * c[:, 1] / c[:, 2] + K[1, 2]], 1)
        r['face_px_per_1000'] = float(np.median(np.linalg.norm(pr - o['L2'][o['use']], axis=1)) * 1000 / s)   # (in thousandths of the head box)
    r['_img'] = img; r['_cut'] = cut
    return r
def objective(x):
    th = x * SCALE; Pd = deform_head(th); LMd = deform_lm(th); loss = 0
    for o in obs:
        if o['role'] != 'fit': continue
        m = metrics(o, th, Pd, LMd); w = 0.5 if o['name'] in ('p1-rear-right', 'p5-rear-left', 'p6-rear') else 1.0   # (the rear: the study's invention, and placed by hand)
        loss += w * ((1 - m['hair_iou']) + (1 - m['head_iou']) + 0.01 * m.get('face_px_per_1000', 0))
    return loss + 0.02 * float((x ** 2).sum())       # (a weak pull toward the head as it is)
def report(th, tag):
    out = {}
    for o in obs:
        m = metrics(o, th); out[o['name']] = {k: round(v, 3) for k, v in m.items() if not k.startswith('_')} | {'role': o['role']}
        o[f'img_{tag}'] = m['_img']; o['cut'] = m['_cut']
    return out
# ── the diagnostic sheet: each view's head box, the segmentation's parts against the head's, before and after
def outlines(base, labs, cols):
      for lab_m, col in zip(labs, cols):
          cs, _ = cv2.findContours(lab_m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(base, cs, -1, col, 1)
      return base
def sheet_img(path, tags):
  tiles = []
  for o in obs:
      x0_, y0_, s = o['box']; pad = cv2.copyMakeBorder(o['im'], s, s, s, s, cv2.BORDER_CONSTANT, value=(30, 30, 30))
      crop = cv2.resize(pad[y0_ + s:y0_ + 2 * s, x0_ + s:x0_ + 2 * s], (RES, RES))
      row = []
      for tag in ('before', 'after'):
          b = crop.copy(); img = o[f'img_{tag}']
          b = outlines(b, [o['hair'], o['hair'] | o['skin']], [(255, 200, 60), (90, 230, 90)])        # (the segmentation: hair cyan-blue, head green)
          b = outlines(b, [img == 1, img > 0], [(60, 60, 255), (200, 60, 255)])                     # (the head: hair red, head magenta)
          cv2.line(b, (0, o['cut']), (RES, o['cut']), (120, 120, 120), 1)
          row.append(cv2.resize(b, (240, 240)))
      t = np.hstack(row); cv2.rectangle(t, (0, 0), (480, 14), (24, 24, 26), -1)
      cv2.putText(t, f"{o['name']} ({o['role']}): head {before[o['name']]['head_iou']:.2f}>{after[o['name']]['head_iou']:.2f} hair {before[o['name']]['hair_iou']:.2f}>{after[o['name']]['hair_iou']:.2f}", (4, 11), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (235, 235, 235), 1, cv2.LINE_AA)
      tiles.append(t)
  while len(tiles) % 3: tiles.append(np.zeros_like(tiles[0]))
  cv2.imwrite(path, np.vstack([np.hstack(tiles[i:i + 3]) for i in range(0, len(tiles), 3)]))
x0 = np.zeros(len(NAMES)); before = report(x0 * SCALE, 'before')
after = before
for o in obs: o['img_after'] = o['img_before']
sheet_img(os.path.join(OUT, 'anatomy-before.jpg'), ('before',))
for k, v in before.items(): print('before', k, v, flush=True)
t0 = time.time()
sol = minimize(objective, x0, method='Powell', options={'maxiter': 3, 'xtol': 0.05, 'ftol': 1e-3})
th = sol.x * SCALE; after = report(th, 'after')
sheet_img(os.path.join(OUT, 'anatomy.jpg'), ('before', 'after'))
for k, v in after.items(): print('after', k, v, flush=True)
def agg(rep, role, key): v = [r[key] for r in rep.values() if r['role'] == role and key in r]; return round(float(np.mean(v)), 3) if v else None
summary = {role: {key: {'before': agg(before, role, key), 'after': agg(after, role, key)} for key in ('hair_iou', 'head_iou', 'face_px_per_1000')} for role in ('fit', 'held')}
params = {n: round(float(v), 4) for n, v in zip(NAMES, th)}
json.dump({'parameters': params, 'summary': summary, 'before': before, 'after': after, 'seconds': round(time.time() - t0)}, open(os.path.join(here, 'anatomy.json'), 'w'), indent=1)
print(json.dumps(summary), json.dumps(params))
if APPLY:
    Q = deform_head(th); l = meta['layout']['position']
    b = bytearray(raw[l['file']]); b[l['offset']:l['offset'] + l['bytes']] = np.round(Q / l['scale']).astype(l['dtype']).tobytes(); open(D + f"head-{l['file']}.bin", 'wb').write(bytes(b))
    meta['landmarks478'] = np.round(deform_lm(th), 5).tolist(); meta['anatomy'] = {'parameters': params, 'summary': summary}
    json.dump(meta, open(D + 'head.json', 'w'), indent=1); print('applied')
