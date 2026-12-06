"""Experiment 0a: the landmarker's own error, on one unchanging face. William reading (the card, with its relief:
rd-william-direct.png, depth relative to the eyes in metres) is rendered as a surface turned by known yaws about
his head (a vertical axis 10 cm behind the eyes), seen from 1.3 m on a 50 mm-ish lens. Each render is fitted, aligned
to the unturned render on the rigid landmarks, and its residuals measured in four categories:
- structural (nose, forehead, eye corners, cheekbones: the alignment's own landmarks);
- expression (lids, brows, mouth: free to differ in a performance);
- silhouette (the face's outline: jaw, temples, hairline);
- and the yaw the alignment recovers against the true one.
Any disagreement here is the estimator's (and the render's), never the face's. Then every real card is reported the
same way, beside the baseline at its angle.
  python3 calibrate.py <face_landmarker.task> <out dir>
"""
import sys, os, json, numpy as np, cv2
MODEL, OUT = sys.argv[1:3]
here = os.path.dirname(__file__)
src = open(os.path.join(here, 'consistency.py')).read().split("pts, ims = {}, {}")[0]
exec(src)
D = os.path.join(here, '../../static/dialogue/')
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
CAT = {'structural': RIGID, 'expression': R['lids'] + R['brows'] + R['mouth'], 'silhouette': OVAL}
# ── render the card's relief turned by a yaw
card = cv2.imread(D + 'a-william-direct.webp', cv2.IMREAD_UNCHANGED); H, W = card.shape[:2]
dz = (cv2.resize(cv2.imread(D + 'rd-william-direct.png', 0), (W, H), interpolation=cv2.INTER_LINEAR).astype(np.float32) - 128) / 320
eyes = np.array([[527, 307], [645, 302]], float); em = eyes.mean(0)
ppm = np.linalg.norm(eyes[1] - eyes[0]) / 0.064 / np.cos(np.radians(11))      # (card pixels a metre: its eyes, at its 11° azimuth)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
X = (xx - em[0]) / ppm; Y = -(yy - em[1]) / ppm; Z = -dz                      # (+Z toward the camera; dz + is farther)
alpha = card[..., 3] > 128
def render(yaw):
    a = np.radians(yaw); cz = -0.10                                           # (the axis 10 cm behind the eyes)
    x = X * np.cos(a) + (Z - cz) * np.sin(a); z = -X * np.sin(a) + (Z - cz) * np.cos(a) + cz
    d = 1.3 - z; f = ppm * 1.3                                                # (a camera 1.3 m in front, the card's scale at the eyes)
    u = (x * f / d + W / 2).astype(np.int32); v = (-Y * f / d + H * 0.3).astype(np.int32)
    out = np.full((H, W, 3), 128, np.uint8); zb = np.full((H, W), 1e9, np.float32)
    m = alpha & (u >= 0) & (u < W - 1) & (v >= 0) & (v < H - 1)
    order = np.argsort(-d[m]); uu, vv, dd, col = u[m][order], v[m][order], d[m][order], card[..., :3][m][order]
    for du in (0, 1):
        for dv in (0, 1): out[vv + dv, uu + du] = col; zb[vv + dv, uu + du] = dd
    return out
def fit_img(bgr):
    rgb = np.ascontiguousarray(bgr[..., ::-1]); h, w = rgb.shape[:2]
    res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    if not res.face_landmarks: return None
    return np.array([[p.x * w, p.y * h, p.z * w] for p in res.face_landmarks[0]])
def report(L, A):
    T, Rm = similarity(L[RIGID], A[RIGID]); P = T(L); cm = 6.4 / np.linalg.norm(A[IRIS[0]] - A[IRIS[1]])
    r = {k: round(float(np.median(np.linalg.norm(P[v] - A[v], axis=1)) * cm), 2) for k, v in CAT.items()}
    r['yaw'] = round(float(np.degrees(np.arctan2(Rm[0, 2], Rm[2, 2]))), 1)
    return r
base = {}; tiles = []
A0 = fit_img(render(0))
for yaw in (0, 10, 20, 30, 40, 50):
    im = render(yaw); L = fit_img(im)
    t = cv2.resize(im[100:650, 250:850], (180, 165)); cv2.putText(t, f'{yaw} deg', (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1); tiles.append(t)
    if L is None: print(yaw, 'no face'); continue
    base[yaw] = report(L, A0); print('baseline', yaw, base[yaw])
cv2.imwrite(os.path.join(OUT, 'calibrate-renders.jpg'), np.hstack(tiles))
# ── the real cards, by the same measure, against the anchor card itself, beside the baseline at their angle
pts = {}
for name, kind in CARDS:
    L, _ = fit(name)
    if L is not None: pts[name] = L
A = pts['william-direct']; rows = []
interp = lambda yaw, k: float(np.interp(abs(yaw), sorted(base), [base[y][k] for y in sorted(base)]))
print(f"\n{'card':26s}{'yaw':>5s}   structural (base)   expression (base)   silhouette (base)")
for name, kind in CARDS:
    if name not in pts or name == 'william-direct': continue
    r = report(pts[name], A); b = {k: round(interp(r['yaw'], k), 2) for k in CAT}
    rows.append(dict(card=name, kind=kind, **r, base=b))
    print(f"{name:26s}{r['yaw']:5.0f}   {r['structural']:5.2f} ({b['structural']:4.2f})       {r['expression']:5.2f} ({b['expression']:4.2f})       {r['silhouette']:5.2f} ({b['silhouette']:4.2f})")
json.dump({'baseline': base, 'cards': rows}, open(os.path.join(OUT, 'calibrate.json'), 'w'), indent=1)

# ── resolution: the unturned render shrunk until its pupils are as far apart as a smaller card's (to-lens 57 px,
# turn-window 66 px against the anchor's 99), refitted, aligned back at full scale
print('\nresolution baseline (the same face, smaller):')
for px in (99, 80, 66, 57, 45):
    k = px / 99; im = render(0); sm = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    L = fit_img(sm)
    if L is None: print(px, 'no face'); continue
    L = L / k; r = report(L, A0); base_res = r; print(f'  pupils {px} px: structural {r["structural"]:.2f}  expression {r["expression"]:.2f}  silhouette {r["silhouette"]:.2f}')

# ── pitch: the reading card's head is bowed over the book; walking or turned, it's level. The same face raised by
# known angles about a horizontal axis through the neck (12 cm below and 6 cm behind the eyes)
def render_pitch(p):
    a = np.radians(p); cy, cz = -0.12, -0.06
    y = (Y - cy) * np.cos(a) - (Z - cz) * np.sin(a) + cy; z = (Y - cy) * np.sin(a) + (Z - cz) * np.cos(a) + cz
    d = 1.3 - z; f = ppm * 1.3
    u = (X * f / d + W / 2).astype(np.int32); v = (-y * f / d + H * 0.3).astype(np.int32)
    out = np.full((H, W, 3), 128, np.uint8)
    m = alpha & (u >= 0) & (u < W - 1) & (v >= 0) & (v < H - 1)
    order = np.argsort(-d[m]); uu, vv, col = u[m][order], v[m][order], card[..., :3][m][order]
    for du in (0, 1):
        for dv in (0, 1): out[vv + dv, uu + du] = col
    return out
print('\npitch baseline (the same face, pitched: rendered bowing further; the size of the rotation is what counts):')
ptiles = []
for p in (0, 10, 20, 30):
    im = render_pitch(p); L = fit_img(im)
    t = cv2.resize(im[60:610, 250:850], (180, 165)); cv2.putText(t, f'pitched {p}', (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1); ptiles.append(t)
    if L is None: print(p, 'no face'); continue
    r = report(L, A0); print(f'  pitched {p}: structural {r["structural"]:.2f}  expression {r["expression"]:.2f}  silhouette {r["silhouette"]:.2f}')
cv2.imwrite(os.path.join(OUT, 'calibrate-pitch.jpg'), np.hstack(ptiles))
