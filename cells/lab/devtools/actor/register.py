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
4. **Its colour matched** to the card where both saw (a per-channel gain and offset), or to the matched sides where only
   they overlap (behind).
5. **The blend,** Astra's rule: the card is the identity texture. An observation contributes only where the card's
   confidence fails, weighted by its own confidence; the rest stays clay.

Writes the head again with `uv1`–`uv4` and `weights` (head-v.bin), the matched pictures (o-<view>.webp beside it),
and register.json (each view's landmarks, reprojection, outline overlap before and after, the shift).
  python3 register.py <face_landmarker.task> <r7 dir: right60.jpg low.png left60.png rear.png>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
MODEL, RD = sys.argv[1:3]
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); Nn = g('normal').astype(np.float64); UV0 = g('uv'); C0 = g('conf').astype(np.float64); REG = g('region')
I = np.concatenate([g(f'index.{p}') for p in meta['parts']]).astype(int)
LM = np.array(meta['landmarks478'])
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
VIEWS = [('right-60', 'right60.jpg', -60, 0), ('low-jaw', 'low.png', -15, -30), ('left-60', 'left60.png', 60, 0), ('rear', 'rear.png', 180, 5)]

def load(f):
    im = cv2.imread(os.path.join(RD, f), cv2.IMREAD_UNCHANGED)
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
report, obs = {}, []
for name, f, yaw, pitch in VIEWS:
    im, a = load(f); S = im.shape[0]
    K = np.array([[1422.22 * S / 1024, 0, S / 2], [0, 1422.22 * S / 1024, S / 2], [0, 0, 1]])
    R, t = plate_pose(yaw, pitch)
    uv, dep = project(R, t, K, P)
    iou0 = (silhouette(uv, S) & a).sum() / (silhouette(uv, S) | a).sum()
    r = {'plate_outline_iou': round(float(iou0), 3)}
    # (by the face, where it's found)
    rgb = np.ascontiguousarray(np.where(a[..., None], im, 128)[..., ::-1].astype(np.uint8))
    res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    if res.face_landmarks:
        L2 = np.array([[p_.x * S, p_.y * S] for p_ in res.face_landmarks[0]])
        cam_eye = -R.T @ t
        facing = ((cam_eye - LM) * Nn[lm_vert]).sum(1) / np.linalg.norm(cam_eye - LM, axis=1) > 0.25
        use = np.nonzero(facing[:468])[0]
        rv, _ = cv2.Rodrigues(R)
        ok, rv2, t2 = cv2.solvePnP(LM[use], L2[use], K, None, rv.copy(), t.reshape(3, 1).copy(), useExtrinsicGuess=True, flags=cv2.SOLVEPNP_ITERATIVE)
        R2, _ = cv2.Rodrigues(rv2); t2 = t2.ravel()
        pr, _ = project(R2, t2, K, LM[use])
        # (a pose the landmarks pull far from the plate is the estimator failing at the angle, not the picture: kept only
        # within 10 cm and 15° of it)
        dang = np.degrees(np.arccos(np.clip((np.trace(R2 @ R.T) - 1) / 2, -1, 1))); dpos = np.linalg.norm(-R2.T @ t2 - cam_eye)
        r.update(landmarks=int(len(use)), reprojection_px=round(float(np.median(np.linalg.norm(pr - L2[use], axis=1))), 1), pose_moved_deg=round(float(dang), 1), pose_moved_cm=round(float(dpos) * 100, 1))
        if dang < 15 and dpos < 0.10: R, t = R2, t2; r['pose'] = 'landmarks'
        else: r['pose'] = 'plate (the landmarks pulled too far)'
    else: r.update(landmarks=0, pose='plate')
    uv, dep = project(R, t, K, P)
    # (then the outline: a small 2D similarity, the best overlap with the cutout)
    sil = silhouette(uv, S); best = ((sil & a).sum() / (sil | a).sum(), 1.0, 0, 0)
    c0 = np.array([S / 2, S / 2]); rng = 36 if r['pose'] != 'landmarks' else 12
    for sc in np.linspace(0.92, 1.08, 9):
        for dx in range(-rng, rng + 1, 6):
            for dy in range(-rng, rng + 1, 6):
                u2 = (uv - c0) * sc + c0 + [dx, dy]; m = silhouette(u2, S)
                iou = (m & a).sum() / (m | a).sum()
                if iou > best[0]: best = (iou, sc, dx, dy)
    iou1, sc, dx, dy = best
    uv = (uv - c0) * sc + c0 + [dx, dy]
    ppm = K[0, 0] / 0.62
    r['camera'] = dict(R=R.round(6).tolist(), t=t.round(6).tolist(), f=float(K[0, 0]), size=int(S), outline_scale=float(sc), outline_shift_px=[int(dx), int(dy)])
    r.update(outline_iou=round(float(iou1), 3), outline_scale=round(float(sc), 3), outline_shift_mm=round(float(np.hypot(dx, dy) / ppm * 1000), 1))
    # (what it saw)
    zb = zbuffer(uv, dep, S)
    ui = np.clip(uv[:, 0].astype(int), 0, S - 1); vi = np.clip(uv[:, 1].astype(int), 0, S - 1)
    cam_eye = -R.T @ t; vdir = cam_eye - P; vdir /= np.linalg.norm(vdir, axis=1, keepdims=True)
    face = np.clip(((Nn * vdir).sum(1) - 0.05) / 0.35, 0, 1)
    seen = dep <= zb[vi, ui] + 0.003
    a_closed = cv2.morphologyEx(a.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8)) > 0
    inside = np.where(REG == 3, a_closed[vi, ui], a[vi, ui]) & (uv >= 0).all(1) & (uv < S).all(1)
    conf = face * seen * inside
    conf[REG == 4] = 0                         # (the eyeballs behind the lids: the card's, or nothing)
    r['observed'] = round(float((conf > 0.05).mean()), 3)
    obs.append(dict(name=name, im=im, a=a, uv=uv / S, conf=conf)); report[name] = r
    print(name, r, flush=True)

# ── colour: each matched to the card where both saw, a per-channel gain and offset; behind, to the matched sides
card = cv2.imread(os.path.join(here, '../../static/dialogue/', meta['identity']))
def sample(img, uv):
    h, w = img.shape[:2]; x = np.clip(uv[:, 0] * w, 0, w - 1).astype(int); y = np.clip(uv[:, 1] * h, 0, h - 1).astype(int); return img[y, x].astype(np.float64)
ref_col = np.where((C0 > 0.5)[:, None], sample(card, UV0), np.nan)
for o in obs:
    both = (o['conf'] > 0.5) & np.isfinite(ref_col[:, 0])
    if both.sum() < 200: o['match'] = None; continue
    src = sample(o['im'], o['uv'])[both]; dst = ref_col[both]
    o['match'] = [np.polyfit(src[:, c], dst[:, c], 1) for c in range(3)]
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
        o['match'] = [np.polyfit(src[:, c], dst[:, c], 1) for c in range(3)] if both.sum() > 100 else [np.array([1.0, 0.0])] * 3
        report[o['name']]['colour_overlap_vertices'] = int(both.sum())
    corrected = np.stack([np.clip(np.polyval(o['match'][c], o['im'][..., c].astype(np.float64)), 0, 255) for c in range(3)], -1).astype(np.uint8)
    cv2.imwrite(D + f"o-{o['name']}.webp", np.dstack([corrected, o['a'].astype(np.uint8) * 255]), [cv2.IMWRITE_WEBP_QUALITY, 92])
    report[o['name']]['colour_gain'] = [round(float(m[0]), 3) for m in o['match']]

# ── the blend: the card where it saw; each observation, by its confidence, only where the card's fails
ss = lambda x, a_, b_: np.clip((x - a_) / (b_ - a_), 0, 1) ** 2 * (3 - 2 * np.clip((x - a_) / (b_ - a_), 0, 1))
rest = 1 - ss(C0, 0.15, 0.55)
Wo = np.stack([o['conf'] ** 2 for o in obs], 1)
tot = Wo.sum(1, keepdims=True); Wo = np.where(tot > 0, Wo / np.maximum(tot, 1e-9), 0) * np.clip(tot, 0, 1) ** 0.5
Wo *= rest[:, None]
# ── write: the head's vertex file again, with the observations' uvs and weights
layout, files, offs = {k: v for k, v in meta['layout'].items() if v['file'] == 'i'}, [], 0
def add(name, arr, scale=None):
    global offs
    b = np.ascontiguousarray(arr).tobytes(); layout[name] = {'file': 'v', 'offset': offs, 'bytes': len(b), 'dtype': str(arr.dtype), 'shape': list(arr.shape), **({'scale': scale} if scale else {})}
    files.append(b); offs += len(b); pad = (-offs) % 4; files.append(b'\0' * pad); offs += pad
add('position', np.round(P / 1e-4).astype(np.int16), 1e-4)
add('normal', np.round(Nn * 127).astype(np.int8), 1 / 127)
add('uv', np.round(np.clip(UV0, 0, 1) * 65535).astype(np.uint16), 1 / 65535)
add('conf', np.round(np.clip(C0, 0, 1) * 255).astype(np.uint8), 1 / 255)
add('region', REG.astype(np.uint8))
for k, o in enumerate(obs): add(f'uv{k + 1}', np.round(np.clip(o['uv'], 0, 1) * 65535).astype(np.uint16), 1 / 65535)
add('weights', np.round(np.clip(Wo, 0, 1) * 255).astype(np.uint8), 1 / 255)
open(D + 'head-v.bin', 'wb').write(b''.join(files))
meta['layout'] = layout; meta['observations'] = [f"actor/william/o-{o['name']}.webp" for o in obs]
cover = lambda w: float((w > 0.05).mean())
meta['measures']['observedCard'] = round(cover(C0), 3); meta['measures']['observedAll'] = round(cover(np.maximum(C0, Wo.sum(1))), 3)
json.dump(meta, open(D + 'head.json', 'w'), indent=1)
json.dump(report, open(os.path.join(here, 'register.json'), 'w'), indent=1)
print('observed: card', meta['measures']['observedCard'], 'with round 7', meta['measures']['observedAll'])
