"""Experiment A: William's canonical head (research.md, 7c). One persistent volume, built in his own head frame,
independent of any camera:

- **The frame:** origin between the pupils; x to his left, y up (from his chin to his forehead), z out of his face.
  Built from the face landmarker's points on the anchor card (William reading), so it is the head's frame, not the
  card camera's: the card's camera is recorded as an observation of it (`camera`), not used to place it.
- **The anatomy, low frequency:**
  - the cranium, an ellipsoid sized by the face: breadth from the temples (at least an adult's 15.4 cm), length 19.5 cm
    back from the brow, its top as far above the eyes as the chin is below (the eyes are about halfway down a head);
  - the face, the landmarker's surface (its learned prior is a plausible human face), fitted onto the cranium's front
    and feathered into it over 1.5 cm;
  - the jaw tapering under the face into the neck, a tilted cylinder; the ears, flattened ellipsoids at the tragus.
- **The relief, high frequency only:** the card's depth (rd-william-direct, metres relative to the eyes) less the
  mesh's own depth along the card's line of sight, its slow part (a 2 cm average) removed, clamped to ±6 mm, and laid
  only on the face's skin where the card sees it squarely. Monocular depth refines the nose; it doesn't make it.
- **The hair, its own shell:** the cranium above the hairline, offset 1.4 cm at the crown tapering to nothing at the
  hairline and nape; textured from the card where it saw it.
- **What the card saw:** per vertex, `conf`: facing the card's camera, not hidden from it (a depth test in its view),
  inside the cutout. Below 0.05 it's unobserved: the player draws it clay and can flag it, never stretches texture
  onto it.

Writes static/dialogue/actor/william/head.bin (float32 positions, normals, uvs, conf; uint8 region; uint32 indices
per part) and head.json (the layout, the parts, the card camera, the landmarks in head space, the measurements).
  python3 head.py <face_landmarker.task>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.vision import FaceLandmarksConnections as FC
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import cKDTree
from matplotlib.path import Path

MODEL = sys.argv[1]
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/')
OUT = os.path.join(D, 'actor/william/'); os.makedirs(OUT, exist_ok=True)
CARD, RELIEF = 'a-william-direct.webp', 'rd-william-direct.png'

# ── the anchor's landmarks
card = cv2.imread(D + CARD, cv2.IMREAD_UNCHANGED); H, W = card.shape[:2]
alpha = card[..., 3].astype(np.float32) / 255
rgb = np.ascontiguousarray((card[..., :3][..., ::-1] * alpha[..., None] + 128 * (1 - alpha[..., None])).astype(np.uint8))
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
r0 = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).face_landmarks[0]
Lp = np.array([[p.x * W, p.y * H, p.z * W] for p in r0])
x0, y0 = Lp[:, :2].min(0); x1, y1 = Lp[:, :2].max(0); s = max(x1 - x0, y1 - y0) * 0.9; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
X0, Y0, X1, Y1 = int(max(0, cx - 1.5 * s)), int(max(0, cy - 1.5 * s)), int(min(W, cx + 1.5 * s)), int(min(H, cy + 1.5 * s))
r1 = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb[Y0:Y1, X0:X1]))).face_landmarks[0]
Lp = np.array([[X0 + p.x * (X1 - X0), Y0 + p.y * (Y1 - Y0), p.z * (X1 - X0)] for p in r1])
# (card pixels to the card camera's metres: weak perspective, its scale by the pupils, 6.4 cm apart in 3D)
ppx = np.linalg.norm(Lp[468] - Lp[473]) / 0.064
eyemid_px = (Lp[468] + Lp[473]) / 2
P = np.stack([(Lp[:, 0] - eyemid_px[0]) / ppx, -(Lp[:, 1] - eyemid_px[1]) / ppx, -(Lp[:, 2] - eyemid_px[2]) / ppx], 1)   # (camera: x right, y up, z to the camera)

# ── the head frame, from the face itself
nrm = lambda v: v / np.linalg.norm(v)
xh = nrm(P[263] - P[33])                     # (his right eye's outer corner to his left's: +x is his left, the image's right)
yh = nrm(P[10] - P[152]); yh = nrm(yh - xh * (yh @ xh))
zh = np.cross(xh, yh)
if zh[2] < 0: zh = -zh                       # (out of his face, toward the camera that sees it)
Rh = np.stack([xh, yh, zh], 1)               # (head → camera)
F = P @ Rh                                    # (the landmarks in head space)
view = Rh.T @ np.array([0, 0, 1.0])          # (toward the card's camera, in head space)
yaw = float(np.degrees(np.arctan2(view[0], view[2]))); pitch = float(np.degrees(np.arcsin(np.clip(view[1], -1, 1))))
def to_uv(p):
    c = p @ Rh.T
    return np.stack([(c[:, 0] * ppx + eyemid_px[0]) / W, (-c[:, 1] * ppx + eyemid_px[1]) / H], 1)
def depth_cam(p): return (p @ Rh.T)[:, 2]    # (toward the camera)

# ── the cranium
oval = [c.start for c in FC.FACE_LANDMARKS_FACE_OVAL]
glabella_z = F[[9, 168]][:, 2].mean()
breadth = max(0.154, abs(F[454, 0] - F[234, 0]) + 0.012)
chin_y = F[152, 1]; top_y = -chin_y * 0.98
bot_y = chin_y - 0.012                                                  # (the volume runs from the crown to just under the chin)
a, b, c = breadth / 2, (top_y - bot_y) / 2, 0.0975                     # (half breadth, half its height, half its length)
C0 = np.array([0.0, (top_y + bot_y) / 2, glabella_z + 0.004 - c])
NU, NV = 128, 96
th = np.linspace(0, np.pi, NV)[:, None]; ph = np.linspace(-np.pi, np.pi, NU + 1)[None, :-1]
S = np.stack([a * np.sin(th) * np.sin(ph), b * np.cos(th) * np.ones_like(ph), c * np.sin(th) * np.cos(ph)], -1).reshape(-1, 3) + C0
# (below the cheekbones, the jaw: narrower toward the chin (a jaw is about 11 cm across at its angles against the
# cranium's 15–16), and the back of it comes forward to the neck: the skull's back stops at the occiput)
cheek_y = F[[234, 454], 1].mean()
lowk = np.clip((cheek_y - S[:, 1]) / (cheek_y - bot_y), 0, 1)
S[:, 0] = C0[0] + (S[:, 0] - C0[0]) * (1 - 0.25 * lowk ** 1.2)
back = S[:, 2] < C0[2] + 0.01
S[back, 2] = C0[2] + 0.01 + (S[back, 2] - C0[2] - 0.01) * (1 - 0.55 * lowk[back] ** 1.1)
# (the face onto its front: inside the oval, the landmarker's surface; feathered over 1.5 cm at the oval's edge)
face_xy, face_z = F[:468, :2], F[:468, 2]
# (the landmarker's surface, its facets eased: each point's depth averaged with its neighbours' within 8 mm, twice)
ft = cKDTree(face_xy)
for _ in range(2): face_z = np.array([face_z[ft.query_ball_point(p, 0.008)].mean() for p in face_xy])
zf = LinearNDInterpolator(face_xy, face_z)
poly = Path(F[oval, :2])
# (the cranium brought to meet the face: at each point of the face's outline, how far the face stands off the
# ellipsoid along z; spread over the cranium's front, fading over 6 cm away from the outline, so the face sits on it)
oval_xy, oval_z = F[oval, :2], face_z[oval]
front_c = S[:, 2] > C0[2]
ot = cKDTree(oval_xy)
dd, ii = ot.query(S[:, :2], k=4)
wk = 1 / (dd + 1e-3); wk /= wk.sum(1, keepdims=True)
ell_at_oval = np.array([S[np.argmin(np.linalg.norm(S[:, :2] - q, axis=1) + 10 * (~front_c)), 2] for q in oval_xy])
gap = oval_z - ell_at_oval
fall = np.clip(1 - dd[:, 0] / 0.06, 0, 1) ** 2 * front_c
S[:, 2] += (wk * gap[ii]).sum(1) * fall
inside = poly.contains_points(S[:, :2]) & (S[:, 2] > C0[2] + 0.02)
ovtree = cKDTree(F[oval, :2]); dist, _ = ovtree.query(S[:, :2])
wface = np.where(inside, np.clip(dist / 0.015, 0, 1), 0.0); wface = wface * wface * (3 - 2 * wface)
zz = zf(S[:, :2]); ok = inside & np.isfinite(zz)
S[ok, 2] = S[ok, 2] * (1 - wface[ok]) + zz[ok] * wface[ok]
# (the jaw line under the face: front vertices below the oval's lowest points pulled up to meet the chin and jaw)
below = (~inside) & (S[:, 2] > C0[2]) & (S[:, 1] < F[oval, 1].min() + 0.03)
S[below, 2] = np.minimum(S[below, 2], np.interp(S[below, 1], [chin_y - 0.03, chin_y + 0.02], [C0[2] + 0.02, F[152, 2] - 0.01]))
quads = []
for i in range(NV - 1):
    for j in range(NU):
        a0, b0 = i * NU + j, i * NU + (j + 1) % NU; quads += [[a0, a0 + NU, b0], [b0, a0 + NU, b0 + NU]]
skin_idx = np.array(quads, np.uint32)

# ── the relief's detail on the face
reliefimg = (cv2.resize(cv2.imread(D + RELIEF, 0), (W, H), interpolation=cv2.INTER_LINEAR).astype(np.float32) - 128) / 320
reliefimg = cv2.medianBlur((reliefimg * 1000).astype(np.float32), 5) / 1000
uv = to_uv(S); u_px = np.clip(uv[:, 0] * W, 0, W - 1).astype(int); v_px = np.clip(uv[:, 1] * H, 0, H - 1).astype(int)
eye_rel = reliefimg[int(eyemid_px[1]), int(eyemid_px[0])]
target = -(reliefimg[v_px, u_px] - eye_rel)          # (the relief's depth toward the camera, relative to the eyes)
disp = target - depth_cam(S)
skinface = inside & (wface > 0.5)
tree = cKDTree(S)
slow = np.array([disp[tree.query_ball_point(S[i], 0.02)].mean() if skinface[i] else 0 for i in range(len(S))])
detail = np.clip(disp - slow, -0.003, 0.003) * skinface
# (at this mesh's spacing, about 5 mm, the relief's finest detail is the monocular depth's noise: kept only what
# survives a 6 mm average, at most 2 mm)
detail = np.clip(np.array([detail[tree.query_ball_point(S[i], 0.006)].mean() if skinface[i] else 0 for i in range(len(S))]), -0.002, 0.002)
# (a vertex's normal, for the card's facing test and the clay)
def normals(V, I):
    n = np.zeros_like(V); t = V[I]; fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    for k in range(3): np.add.at(n, I[:, k], fn)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    if (n * (V - C0)).sum(1).mean() < 0: n = -n
    return n
N0 = normals(S, skin_idx)
S = S + N0 * detail[:, None] * np.clip(N0 @ view, 0, 1)[:, None]

# ── the neck: a tilted cylinder from under the jaw down to the collar
NNU, NNV = 48, 10
nth = np.linspace(0, 2 * np.pi, NNU + 1)[:-1]; nv = np.linspace(0, 1, NNV)
neck_top = np.array([0, cheek_y - 0.02, C0[2] - 0.005]); neck_bot = np.array([0, chin_y - 0.11, C0[2] - 0.025])
NK = np.array([neck_top + (neck_bot - neck_top) * t + np.array([0.056 * np.sin(q), 0, 0.06 * np.cos(q)]) for t in nv for q in nth])
nq = []
for i in range(NNV - 1):
    for j in range(NNU):
        a0, b0 = i * NNU + j, i * NNU + (j + 1) % NNU; nq += [[a0, b0, a0 + NNU], [b0, b0 + NNU, a0 + NNU]]
neck_idx = np.array(nq, np.uint32) + len(S)

# ── the ears: flattened ellipsoids at the tragus (landmarks 234, 454 at the face's edge, carried back to the cranium)
def ellipsoid(cen, rad, rot, nu=24, nv=16):
    t = np.linspace(0, np.pi, nv)[:, None]; p = np.linspace(-np.pi, np.pi, nu + 1)[None, :-1]
    E = np.stack([rad[0] * np.sin(t) * np.sin(p), rad[1] * np.cos(t) * np.ones_like(p), rad[2] * np.sin(t) * np.cos(p)], -1).reshape(-1, 3) @ rot.T + cen
    q = []
    for i in range(nv - 1):
        for j in range(nu):
            a0, b0 = i * nu + j, i * nu + (j + 1) % nu; q += [[a0, a0 + nu, b0], [b0, a0 + nu, b0 + nu]]
    return E, np.array(q, np.uint32)
ears, ear_idx = [], []
base = len(S) + len(NK)
for side, lm in ((-1, 234), (1, 454)):
    # (seated on the surface: the outermost skull vertex at the tragus's height, a little behind the cranium's middle)
    ey = F[lm, 1] + 0.004; band = np.abs(S[:, 1] - ey) < 0.01; band &= (np.abs(S[:, 2] - (C0[2] - 0.005)) < 0.02) & (np.sign(S[:, 0]) == side)
    sx = np.abs(S[band, 0]).max() if band.any() else a
    cen = np.array([side * (sx + 0.004), ey, C0[2] - 0.005])
    ang = np.radians(-18 * side); rot = np.array([[np.cos(ang), 0, np.sin(ang)], [0, 1, 0], [-np.sin(ang), 0, np.cos(ang)]])
    E, q = ellipsoid(cen, (0.011, 0.031, 0.019), rot)
    ears.append(E); ear_idx.append(q + base); base += len(E)

# ── the hair: the cranium above the hairline, offset 1.4 cm at the crown, tapering to nothing at its edges
hair_front_y = F[[10, 109, 338, 67, 297]][:, 1].mean() - 0.004
hy = S[:, 1]; front = S[:, 2] > glabella_z - 0.035
edge_y = np.where(front, hair_front_y, np.interp(S[:, 2], [C0[2] - c, glabella_z - 0.035], [C0[1] - 0.06, hair_front_y - 0.02]))
# (at the sides, the hair comes down to the top of the ear)
ear_top = F[[234, 454], 1].mean() + 0.035
edge_y = np.where((~front) & (np.abs(S[:, 0]) > a * 0.7), np.maximum(edge_y, ear_top), edge_y)
h = np.clip((hy - edge_y) / 0.035, 0, 1)
onhair = (hy > edge_y) & ~(inside & (wface > 0.2))
thick = (0.004 + 0.010 * np.clip((hy - C0[1]) / b, 0, 1)) * h * onhair
HV = S + N0 * thick[:, None]
hair_tris = [t for t in skin_idx if onhair[t].all()]
hair_idx = np.array(hair_tris, np.uint32) + 0   # (indices into HV, appended after the ears)

# ── assemble: skin (cranium, face, jaw), neck, ears, hair; regions 0 skin, 1 neck, 2 ear, 3 hair
V = np.concatenate([S, NK] + ears + [HV])
hair_base = len(V) - len(HV)
region = np.concatenate([np.zeros(len(S)), np.ones(len(NK))] + [np.full(len(e), 2) for e in ears] + [np.full(len(HV), 3)]).astype(np.uint8)
parts = {'skin': skin_idx, 'neck': neck_idx, 'ears': np.concatenate(ear_idx), 'hair': hair_idx + hair_base}
allI = np.concatenate(list(parts.values()))
Nn = normals(V, allI)
# (per vertex: what the card saw. Its camera's view of the mesh, depth-tested at 1024 px; facing; inside the cutout)
UV = to_uv(V); dc = depth_cam(V)
zb = np.full((H, W), -1e9, np.float32)
tri_uv = UV[allI] * [W, H]; tri_d = dc[allI]
for t, d in zip(tri_uv, tri_d):
    x0, y0 = np.floor(t.min(0)).astype(int); x1, y1 = np.ceil(t.max(0)).astype(int)
    if x1 < 0 or y1 < 0 or x0 >= W or y0 >= H or (x1 - x0) * (y1 - y0) > 4000: continue
    m = np.zeros((y1 - y0 + 1, x1 - x0 + 1), np.uint8); cv2.fillConvexPoly(m, (t - [x0, y0]).astype(np.int32), 1)
    ys, xs = np.nonzero(m); ys += y0; xs += x0; k = (ys >= 0) & (ys < H) & (xs >= 0) & (xs < W)
    np.maximum.at(zb, (ys[k], xs[k]), d.max())
facing = np.clip((Nn @ view - 0.05) / 0.35, 0, 1)
ui = np.clip((UV[:, 0] * W).astype(int), 0, W - 1); vi = np.clip((UV[:, 1] * H).astype(int), 0, H - 1)
seen = dc >= zb[vi, ui] - 0.006
cut = alpha[vi, ui] > 0.5
inframe = (UV[:, 0] > 0) & (UV[:, 0] < 1) & (UV[:, 1] > 0) & (UV[:, 1] < 1)
conf = (facing * seen * cut * inframe).astype(np.float32)
# (the skin under the hair is never what's seen there: the hair is; the neck below the collar is the jumper's)
conf[(region == 0) & onhair[np.minimum(np.arange(len(V)), len(S) - 1)] & (np.arange(len(V)) < len(S))] = 0
collar_y = F[152, 1] - 0.05
conf[(region == 1) & (V[:, 1] < collar_y)] = 0

# ── write: two files, each under the cell's single-push limit (about 720 KB): head-v.bin, the vertices quantised
# (positions int16 at 0.1 mm, normals int8, uvs uint16, conf and region uint8), head-i.bin, the indices (uint16: under
# 65,536 vertices). The loader (actor.ts) scales them back
files, layout = {'v': [], 'i': []}, {}
offs = {'v': 0, 'i': 0}
def add(f, name, arr, scale=None):
    b = np.ascontiguousarray(arr).tobytes(); layout[name] = {'file': f, 'offset': offs[f], 'bytes': len(b), 'dtype': str(arr.dtype), 'shape': list(arr.shape), **({'scale': scale} if scale else {})}
    files[f].append(b); offs[f] += len(b); pad = (-offs[f]) % 4; files[f].append(b'\0' * pad); offs[f] += pad
assert len(V) < 65536
add('v', 'position', np.round(V / 1e-4).astype(np.int16), 1e-4)
add('v', 'normal', np.round(Nn * 127).astype(np.int8), 1 / 127)
add('v', 'uv', np.round(np.clip(UV, 0, 1) * 65535).astype(np.uint16), 1 / 65535)
add('v', 'conf', np.round(np.clip(conf, 0, 1) * 255).astype(np.uint8), 1 / 255)
add('v', 'region', region)
for k, v in parts.items(): add('i', f'index.{k}', v.astype(np.uint16))
for f in ('v', 'i'): open(OUT + f'head-{f}.bin', 'wb').write(b''.join(files[f]))
if os.path.exists(OUT + 'head.bin'): os.remove(OUT + 'head.bin')
meta = {
  'actor': 'william', 'identity': CARD, 'relief': RELIEF, 'frame': 'origin between the pupils; +x his left, +y up, +z out of his face; metres',
  'layout': layout, 'parts': list(parts), 'regions': ['skin', 'neck', 'ear', 'hair'],
  'camera': {'card': CARD, 'view': view.tolist(), 'yawDeg': round(yaw, 1), 'pitchDeg': round(pitch, 1), 'pixelsPerMetre': float(ppx)},
  'landmarks': {'eyeR': F[468].tolist(), 'eyeL': F[473].tolist(), 'nose': F[1].tolist(), 'chin': F[152].tolist(), 'forehead': F[10].tolist()},
  'measures': {'breadthCm': round(breadth * 100, 1), 'lengthCm': 19.5, 'eyeToVertexCm': round(top_y * 100, 1), 'eyeToChinCm': round(-chin_y * 100, 1),
               'detailMm': [round(float(np.percentile(detail[skinface], q)) * 1000, 1) for q in (2, 50, 98)],
               'observed': round(float((conf > 0.05).mean()), 3), 'vertices': int(len(V)), 'triangles': int(len(allI))},
}
json.dump(meta, open(OUT + 'head.json', 'w'), indent=1)
print(json.dumps(meta['camera']), json.dumps(meta['measures']))
print('face depth (cm, +out): glabella %.1f nose tip %.1f upper lip %.1f chin %.1f temples %.1f' % tuple(100 * F[k, 2] for k in (9, 1, 0, 152, 234)))
