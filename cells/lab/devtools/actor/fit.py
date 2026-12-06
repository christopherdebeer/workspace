"""Experiment A′: William's head from an anatomical prior (research.md, 7d). MakeHuman's CC0 base mesh (hm08) is fitted
to William in his canonical head frame (head.py's: origin between the pupils, +x his left, +y up, +z out of his face,
metres), so the anatomy (cranium, orbits, ears, jaw, throat, neck, the eyeballs and the mouth's interior) is a real
head's, and only the identity is fitted.

1. **Correspondence:** the face landmarker on a clay render of the template (template.py) gives each of the 478
   landmarks a template vertex; on William's anchor card it gives their positions in his head frame (head.py's fit).
2. **Similarity:** the template's head frame built from its landmarks exactly as William's was, then one rotation,
   scale and shift on the expression-invariant landmarks (nose, forehead, eye corners, cheekbones).
3. **Identity:** a thin-plate spline from the template's landmarks to William's, on the structural landmarks, the
   face's outline, the brows, the nose and the lips' outer corners; his lowered lids, his irises and his inner lips
   are left out (expression, not identity). Smoothed (a regularised spline), it carries the whole head with it: the
   skull, the ears and the neck follow the face, keeping the template's own anatomy.
4. **The eyes and the teeth** move rigidly with their sockets (the spline at their centres), keeping their shape.
5. **The card's appearance** (head.py's projection, depth test and confidence), and the relief's detail, faint.

Writes static/dialogue/actor/william/head-v.bin, head-i.bin, head.json, in head.py's format (regions: skin, neck,
ear, hair, eye, mouth).
  python3 fit.py <base.obj> <template-landmarks.json> <face_landmarker.task>
"""
import sys, os, json, numpy as np, cv2
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
OBJ, TLM, MODEL = sys.argv[1:4]
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/'); OUT = os.path.join(D, 'actor/william/')

# ── William's landmarks in his head frame, and the card's camera (head.py's own fit, reused)
src = open(os.path.join(here, 'head.py')).read()
pre = src.split('# ── the cranium')[0]
sys.argv = [sys.argv[0], MODEL]
exec(pre)          # (defines F, Rh, view, to_uv, depth_cam, card, alpha, W, H, ppx, eyemid_px, CARD, RELIEF, D, OUT)

# ── the template
V, G, group = [], {}, None
for line in open(OBJ):
    if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): group = line.split()[1]
    elif line.startswith('f '):
        idx = [int(t.split('/')[0]) - 1 for t in line.split()[1:]]
        for k in range(1, len(idx) - 1): G.setdefault(group, []).append([idx[0], idx[k], idx[k + 1]])
V = np.array(V) * 0.1          # (decimetres → metres)
T = json.load(open(TLM)); lmv = np.array(T['landmark_vertex'])
body = np.array(G['body'])
neck_y = T['neck_y'] * 0.1
head = body[(V[body][:, :, 1] > neck_y + 0.015).all(1)]          # (down to the base of the neck, the shoulders off)
eyesL, eyesR = np.array(G['helper-l-eye']), np.array(G['helper-r-eye'])
teeth = np.concatenate([np.array(G['helper-upper-teeth']), np.array(G['helper-lower-teeth']), np.array(G['helper-tongue'])])
hair = np.array(G['helper-hair'])
TL = V[lmv]                                                          # (the template's landmarks, 478)

# ── 2. the template's head frame, from its own landmarks (origin between its pupils, +x its left, +y up, +z out of
# its face), scaled to William's size by the pupils (6.4 cm between them)
nrm = lambda v: v / np.linalg.norm(v)
tx = nrm(TL[263] - TL[33]); ty = nrm(TL[10] - TL[152]); ty = nrm(ty - tx * (ty @ tx)); tz = np.cross(tx, ty)
if tz[2] < 0: tz = -tz
Rt = np.stack([tx, ty, tz], 1); o = (TL[468] + TL[473]) / 2
k_size = 0.064 / np.linalg.norm(TL[468] - TL[473])
Vs = (V - o) @ Rt * k_size; TLs = Vs[lmv]
# ── 2b–4b. jointly: how far his head is bowed to the card's camera (`bow`), the camera, his identity, his cranium and
# his hair. From a face alone, a more bowed head and a shorter forehead look alike; the crown's outline in the card tells
# them apart. For each bow: the camera's rotation and position solved from the photograph's 2D landmarks against the
# template's anatomy (weak perspective; its scale fixed by William's pupils, 6.4 cm apart, as the rig has them), the
# identity fitted in the image plane only (depth stays the template's), then the cranium and hair against his outline.
# Scored by the landmarks' reprojection and the outline together; the best is kept.
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Rot
from scipy.spatial import cKDTree as _T
uv_px = Lp[:, :2]
RIG = [1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327, 10, 67, 69, 104, 108, 109, 151, 297, 299, 333, 337, 338, 33, 133, 362, 263, 50, 280, 116, 345, 123, 352, 117, 346]
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
BROWS = [70, 63, 105, 66, 107, 336, 296, 334, 293, 300]
NOSE = [1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 98, 327, 64, 294, 48, 278, 129, 358, 102, 331]
LIPS = [61, 291, 0, 17, 37, 267, 84, 314, 40, 270, 91, 321]
CHEEK = [50, 280, 116, 345, 123, 352, 117, 346, 205, 425, 207, 427, 187, 411]
USE = sorted(set(RIG + OVAL + BROWS + NOSE + LIPS + CHEEK))
def make_proj(R3, sc, t2):
    def f(P3): c = P3 @ R3.T; return np.stack([sc * c[:, 0] + t2[0], -sc * c[:, 1] + t2[1]], 1)
    return f
card_a = alpha > 0.5
def outline_err(maskq):
    top, side = [], []
    rows_top = int(eyemid_px[1] - 0.025 * ppx)
    for x in np.arange(int(eyemid_px[0] - 0.11 * ppx), int(eyemid_px[0] + 0.11 * ppx), 6):
        a_ = np.nonzero(card_a[:rows_top, x])[0]; b_ = np.nonzero(maskq[:rows_top, x])[0]
        top.append(abs((a_.min() if len(a_) else rows_top) - (b_.min() if len(b_) else rows_top)))
    for y in range(int(eyemid_px[1] - 0.09 * ppx), rows_top, 8):
        a_ = np.nonzero(card_a[y])[0]; b_ = np.nonzero(maskq[y])[0]
        if len(a_) and len(b_): side += [abs(a_.min() - b_.min()), abs(a_.max() - b_.max())]
        else: side += [40, 40]
    return (np.mean(top) + 0.5 * np.mean(side)) / ppx
# (the landmarks' own best rotation first; then each bow held fixed on top of it, only scale and position solved, so
# the landmarks say how much each bow costs them and the outline how much it buys)
sol0 = least_squares(lambda p: (make_proj(Rot.from_rotvec(p[:3]).as_matrix(), p[3], p[4:6])(TLs[RIG]) - uv_px[RIG]).ravel(), np.r_[Rot.from_matrix(Rh).as_rotvec(), ppx, eyemid_px[0], eyemid_px[1]])
R0 = Rot.from_rotvec(sol0.x[:3]).as_matrix()
best = None
for bow in (-8, 0, 8, 16, 24, 32):
    rb = Rot.from_euler('x', bow, degrees=True).as_matrix()           # (the head bowed further, about its own x)
    R3 = R0 @ rb
    sol = least_squares(lambda p: (make_proj(R3, p[0], p[1:3])(TLs[RIG]) - uv_px[RIG]).ravel(), np.r_[sol0.x[3], sol0.x[4:6]])
    sol.x = np.r_[0, 0, 0, sol.x]; sc = sol.x[3]
    # (William's size: the rig's 6.4 cm pupils, ppx pixels a metre in the card; the template scaled to match)
    k = sc / ppx; Vb = Vs * k; TLb = Vb[lmv]
    pr = make_proj(R3, ppx, sol.x[4:6])
    lm_err = np.median(np.linalg.norm(pr(TLb[RIG]) - uv_px[RIG], axis=1)) / ppx
    # (identity in the image plane)
    nres = (uv_px[USE] - pr(TLb[USE])) / ppx
    disp = np.c_[nres[:, 0], -nres[:, 1], np.zeros(len(USE))] @ R3
    fd, _ = _T(TLb[USE]).query(Vb); hv0 = np.unique(head); far = hv0[fd[hv0] > 0.035]
    anch = Vb[far[np.random.default_rng(0).choice(len(far), min(220, len(far)), replace=False)]]
    rbf_b = RBFInterpolator(np.vstack([TLb[USE], anch]), np.vstack([disp, np.zeros((len(anch), 3))]), kernel='thin_plate_spline', smoothing=1e-5)
    Vfb = Vb + rbf_b(Vb); Fb = Vfb[lmv]
    # (the cranium and the hair against the outline: the face kept still)
    yb = Fb[[9, 168]][:, 1].mean() + 0.01
    face_d, _ = _T(Fb[USE]).query(Vfb); keepface = np.clip((face_d - 0.012) / 0.035, 0, 1)
    scalp_tri = head[(Vfb[head].reshape(-1, 3)[:, 1] > Fb[[10, 109, 338]][:, 1].mean() - 0.004).reshape(-1, 3).all(1) |
                     ((Vfb[head].reshape(-1, 3)[:, 2] < Fb[10, 2] - 0.08) & (Vfb[head].reshape(-1, 3)[:, 1] > Fb[[234, 454], 1].mean() + 0.02)).reshape(-1, 3).all(1)]
    # (anatomy bounds the skull: the crown about as far above the pupils as the chin is below, at most 1.1 times; what
    # the outline wants beyond that is hair, which on him runs 2–4 cm)
    for ky in (1.0, 1.05, 1.1):
        for kx in (1.0, 1.04, 1.08, 1.12):
            Q = Vfb.copy(); up = np.clip((Q[:, 1] - yb) / 0.03, 0, 1)
            Q[:, 1] = np.where(Q[:, 1] > yb, yb + (Q[:, 1] - yb) * ky, Q[:, 1])
            side_w = np.clip((Vfb[:, 1] - Fb[[234, 454], 1].mean()) / 0.06, 0, 1); Q[:, 0] *= 1 + (kx - 1) * side_w
            back_w = np.clip(-(Vfb[:, 2] - Fb[10, 2] + 0.03) / 0.06, 0, 1) * up; Q[:, 2] -= (ky - 1) * 0.04 * back_w
            Q = Vfb + (Q - Vfb) * keepface[:, None]
            cen = Q[np.unique(head)].mean(0)
            crown_r = (Q[np.unique(head), 1].max() if False else 0)
            for hc in (0.01, 0.02, 0.03, 0.04):
                sv_ = np.unique(scalp_tri); nr = Q[sv_] - cen; nr /= np.linalg.norm(nr, axis=1, keepdims=True)
                crown = np.clip((Q[sv_, 1] - Fb[10, 1]) / 0.07, 0, 1)
                Qh = Q.copy(); Qh[sv_] = Q[sv_] + nr * (0.002 + hc * crown)[:, None]
                uvq = pr(Qh); m = np.zeros((H, W), np.uint8)
                for t_ in head: cv2.fillConvexPoly(m, uvq[t_].astype(np.int32), 1)
                oe = outline_err(m > 0)
                cr = Q[np.unique(head), 1].max() / max(1e-3, -Fb[152, 1])
                total = oe + 2 * lm_err + (0.05 * max(0, cr - 1.1))
                if best is None or total < best[0]:
                    best = (total, bow, ky, kx, hc, oe, lm_err, R3, sol.x[4:6].copy(), Vb, rbf_b, Q.copy(), scalp_tri, k)
    print(f'bow {bow:3d}: landmarks {lm_err * 1000:.1f} mm; best so far: bow {best[1]}, outline {best[5] * 100:.2f} cm, landmarks {best[6] * 1000:.1f} mm', flush=True)
total, bow, ky, kx, hc, oe, lm_err, Rc, t2, Vs, rbf, Vf, scalp_tri, k = best
print(f'joint fit: bowed {bow} deg further than the landmarker\'s frame; crown x{ky}, breadth x{kx}, hair {hc * 100:.0f} cm; '
      f'outline {oe * 100:.2f} cm, landmarks {lm_err * 1000:.1f} mm; template scaled x{k * k_size / 0.1:.3f}')
cam_proj = make_proj(Rc, ppx, t2)
def to_uv(p): return cam_proj(p) / [W, H]
def depth_cam(p): return (p @ Rc.T)[:, 2]
view = Rc.T @ np.array([0, 0, 1.0])
yaw = float(np.degrees(np.arctan2(view[0], view[2]))); pitch = float(np.degrees(np.arcsin(np.clip(view[1], -1, 1))))
F = Vf[lmv]; s = k
# ── 4. the eyes and the teeth: rigidly, by the spline at their centres
for grp in (eyesL, eyesR):
    ids = np.unique(grp); c = Vs[ids].mean(0); Vf[ids] = Vs[ids] + (c + rbf(c[None])[0] - c)
for grp in (teeth,):
    ids = np.unique(grp); c = Vs[ids].mean(0); Vf[ids] = Vs[ids] + rbf(c[None])[0]
# (the hair: MakeHuman's helper is a long-hair cage over the whole face, so it's not used. A shell over the template's
# own scalp instead: its triangles above the hairline and behind the ears' tops, copied and stood off 1.2 cm at the
# crown, tapering to nothing at the hairline and the nape)
hv_all = np.unique(head)
# (the scalp the joint fit chose, its stand-off the fitted hair thickness)
hairline_y = F[[10, 109, 338, 67, 297]][:, 1].mean() - 0.004
ear_top = F[[234, 454], 1].mean() + 0.03
def on_scalp(p):
    front = p[:, 2] > F[10, 2] - 0.04
    return np.where(front, p[:, 1] > hairline_y, (p[:, 1] > ear_top) | (p[:, 2] < F[10, 2] - 0.12) & (p[:, 1] > F[152, 1] + 0.05))
scalp_tri = head[on_scalp(Vf[head].reshape(-1, 3)).reshape(-1, 3).all(1)]
sv = np.unique(scalp_tri); cen = Vf[hv_all].mean(0)
nrm_s = (Vf[sv] - cen); nrm_s /= np.linalg.norm(nrm_s, axis=1, keepdims=True)
crown = np.clip((Vf[sv, 1] - hairline_y) / 0.07, 0, 1)
newv = Vf[sv] + nrm_s * (0.002 + hc * crown)[:, None]
base_n = len(Vf); Vf = np.vstack([Vf, newv]); V = np.vstack([V, V[sv]])
mapping = -np.ones(base_n, np.int64); mapping[sv] = base_n + np.arange(len(sv))
hair = mapping[scalp_tri]

# ── 5. the card's appearance: projection, a depth test in its view, facing, the cutout
# (the mouth's interior, the teeth and the tongue, is left out until a take opens the mouth: closed, the lips hide it,
# and fitted rigidly it pokes through lips the spline has moved)
parts = {'skin': head, 'eyes': np.vstack([eyesL, eyesR]), 'hair': hair}
used = np.unique(np.concatenate([p.ravel() for p in parts.values()]))
remap = -np.ones(len(V), np.int64); remap[used] = np.arange(len(used))
P = Vf[used]; parts = {k: remap[v] for k, v in parts.items()}
# (one subdivision: each triangle into four at its edges' midpoints, the new points pushed toward the surface's
# curvature by a quarter of their neighbours' bulge; about 1 cm triangles become 5 mm)
def subdivide(Pv, parts_):
    Pv = list(map(tuple, Pv)); idx = {}; out = {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in idx: idx[k] = len(Pv); Pv.append(tuple((np.array(Pv[a]) + np.array(Pv[b])) / 2))
        return idx[k]
    for name, tris in parts_.items():
        nt = []
        for a, b, c in tris:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a); nt += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
        out[name] = np.array(nt)
    return np.array(Pv), out, idx
P, parts, mids = subdivide(P, parts)
region = np.zeros(len(P), np.uint8)
region[np.unique(parts['eyes'])] = 4; region[np.unique(parts['hair'])] = 3
skin_v = np.unique(parts['skin'])
region[skin_v[P[skin_v, 1] < F[152, 1] - 0.015]] = 1                                     # (below the chin: the neck)
earmask = (np.abs(P[skin_v, 0]) > np.abs(F[[234, 454], 0]).mean() * 0.96) & (P[skin_v, 2] < F[[234, 454], 2].mean() - 0.005)
region[skin_v[earmask & (np.abs(P[skin_v, 1] - F[[234, 454], 1].mean()) < 0.035)]] = 2
def normals(Vv, I):
    n = np.zeros_like(Vv); tt = Vv[I]; fn = np.cross(tt[:, 1] - tt[:, 0], tt[:, 2] - tt[:, 0])
    for k in range(3): np.add.at(n, I[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
allI = np.concatenate(list(parts.values()))
Nn = normals(P, allI)
UV = to_uv(P); dc = depth_cam(P)
zb = np.full((H, W), -1e9, np.float32)
occluders = np.concatenate([parts['skin'], parts['hair']])      # (what the card's camera could be blocked by)
# (the depth at each pixel interpolated across its triangle, barycentrically: a whole triangle at its nearest depth hid
# its own neighbours)
for tt_, d in zip(UV[occluders] * [W, H], dc[occluders]):
    x0, y0 = np.floor(tt_.min(0)).astype(int); x1, y1 = np.ceil(tt_.max(0)).astype(int)
    if x1 < 0 or y1 < 0 or x0 >= W or y0 >= H or (x1 - x0) * (y1 - y0) > 6000: continue
    xs, ys = np.meshgrid(np.arange(max(0, x0), min(W, x1 + 1)), np.arange(max(0, y0), min(H, y1 + 1)))
    (ax, ay), (bx, by), (cx_, cy_) = tt_
    den = (by - cy_) * (ax - cx_) + (cx_ - bx) * (ay - cy_)
    if abs(den) < 1e-9: continue
    l1 = ((by - cy_) * (xs - cx_) + (cx_ - bx) * (ys - cy_)) / den; l2 = ((cy_ - ay) * (xs - cx_) + (ax - cx_) * (ys - cy_)) / den; l3 = 1 - l1 - l2
    inside_ = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
    if not inside_.any(): continue
    dd = l1 * d[0] + l2 * d[1] + l3 * d[2]
    np.maximum.at(zb, (ys[inside_], xs[inside_]), dd[inside_].astype(np.float32))
facing = np.clip((Nn @ view - 0.05) / 0.35, 0, 1)
ui = np.clip((UV[:, 0] * W).astype(int), 0, W - 1); vi = np.clip((UV[:, 1] * H).astype(int), 0, H - 1)
seen = dc >= zb[vi, ui] - 0.0025
# (the card's cutout of his tousled hair has gaps between strands: for the hair, the cutout closed over them)
alpha_hair = cv2.morphologyEx((alpha > 0.5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)) > 0
cut_ok = np.where(region == 3, alpha_hair[vi, ui], alpha[vi, ui] > 0.5)
conf = (facing * seen * cut_ok * ((UV >= 0) & (UV <= 1)).all(1)).astype(np.float32)
# (the scalp under the hair cap is the hair's to show; the eyes and mouth inside take the card only where it truly saw them)
under_hair = (region == 0) & (P[:, 1] > F[[10, 109, 338]][:, 1].mean() + 0.005) & (P[:, 2] < F[10, 2] + 0.01)
conf[under_hair] = 0
conf[region == 1] *= (P[region == 1, 1] > F[152, 1] - 0.06)
# ── write (head.py's format)
files, layout, offs = {'v': [], 'i': []}, {}, {'v': 0, 'i': 0}
def add(f, name, arr, scale=None):
    b = np.ascontiguousarray(arr).tobytes(); layout[name] = {'file': f, 'offset': offs[f], 'bytes': len(b), 'dtype': str(arr.dtype), 'shape': list(arr.shape), **({'scale': scale} if scale else {})}
    files[f].append(b); offs[f] += len(b); pad = (-offs[f]) % 4; files[f].append(b'\0' * pad); offs[f] += pad
add('v', 'position', np.round(P / 1e-4).astype(np.int16), 1e-4)
add('v', 'normal', np.round(Nn * 127).astype(np.int8), 1 / 127)
add('v', 'uv', np.round(np.clip(UV, 0, 1) * 65535).astype(np.uint16), 1 / 65535)
add('v', 'conf', np.round(np.clip(conf, 0, 1) * 255).astype(np.uint8), 1 / 255)
add('v', 'region', region)
for k, v in parts.items(): add('i', f'index.{k}', v.astype(np.uint16))
for f in ('v', 'i'): open(OUT + f'head-{f}.bin', 'wb').write(b''.join(files[f]))
res = np.linalg.norm(cam_proj(Vf[lmv][USE]) - uv_px[USE], axis=1) / ppx
meta = {
  'actor': 'william', 'identity': CARD, 'prior': 'MakeHuman hm08 base mesh (CC0), fitted', 'frame': 'origin between the pupils; +x his left, +y up, +z out of his face; metres',
  'layout': layout, 'parts': list(parts), 'regions': ['skin', 'neck', 'ear', 'hair', 'eye', 'mouth'],
  'camera': {'card': CARD, 'view': view.tolist(), 'yawDeg': round(yaw, 1), 'pitchDeg': round(pitch, 1), 'pixelsPerMetre': float(ppx)},
  'landmarks478': np.round(Vf[lmv], 5).tolist(),
  'landmarks': {'eyeR': F[468].tolist(), 'eyeL': F[473].tolist(), 'nose': F[1].tolist(), 'chin': F[152].tolist(), 'forehead': F[10].tolist()},
  'eyes': {side: {'centre': Vf[np.unique(g)].mean(0).tolist(), 'radius': float(np.linalg.norm(Vf[np.unique(g)] - Vf[np.unique(g)].mean(0), axis=1).max())} for side, g in (('left', eyesL), ('right', eyesR))},
  'measures': {'scale': round(float(s), 3), 'fitResidualMm (2D, in the card)': [round(float(np.percentile(res, q)) * 1000, 1) for q in (50, 95)],
               'breadthCm': round(float(np.ptp(P[skin_v, 0][P[skin_v, 1] > F[152, 1]])) * 100, 1), 'lengthCm': round(float(np.ptp(P[skin_v, 2][P[skin_v, 1] > F[1, 1]])) * 100, 1),
               'eyeToCrownCm': round(float(P[skin_v, 1].max()) * 100, 1),
               'observed': round(float((conf > 0.05).mean()), 3), 'vertices': int(len(P)), 'triangles': int(len(allI))},
}
json.dump(meta, open(OUT + 'head.json', 'w'), indent=1)
print(json.dumps(meta['measures']), json.dumps(meta['eyes']))
