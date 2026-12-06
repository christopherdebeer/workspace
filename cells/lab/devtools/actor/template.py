"""The anatomical prior (research.md, 7d): MakeHuman's base mesh hm08 (makehumancommunity/makehuman, data/3dobjs/
base.obj; "explicitly released as CC0 in september 2020"). Reads its head: the body's surface above the shoulders,
and its helpers: the eyes, the teeth, the tongue, the hair cap. Renders the head front-on in clay and runs the face
landmarker on the render, which gives each of the 478 landmarks a vertex of the template: the template and every card
then speak the same anatomical language.
  python3 template.py <base.obj> <face_landmarker.task> <out dir>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
OBJ, MODEL, OUT = sys.argv[1:4]
V, G, faces, group = [], {}, [], None
for line in open(OBJ):
    if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): group = line.split()[1]
    elif line.startswith('f '):
        idx = [int(t.split('/')[0]) - 1 for t in line.split()[1:]]
        for k in range(1, len(idx) - 1): G.setdefault(group, []).append([idx[0], idx[k], idx[k + 1]])
V = np.array(V)
body = np.array(G['body'])
# (the head: the body's triangles whose vertices are all above the base of the neck)
neck_y = V[body].reshape(-1, 3)[:, 1].max() - 3.0       # (hm08 is in decimetres; the crown's top less 30 cm)
head = body[(V[body][:, :, 1] > neck_y).all(1)]
print('vertices', len(V), 'body tris', len(body), 'head tris', len(head), 'groups', [g for g in G if g.startswith('helper') and ('eye' in g or 'teeth' in g or 'tongue' in g or 'hair' in g)])
hv = np.unique(head)
top = V[hv, 1].max(); print('head height range dm', round(V[hv, 1].min(), 2), round(top, 2), 'x', round(V[hv, 0].min(), 2), round(V[hv, 0].max(), 2), 'z', round(V[hv, 2].min(), 2), round(V[hv, 2].max(), 2))
# ── a clay render, front-on (looking down −z at the face, which faces +z), orthographic, 1024 px
S = 1024
c = V[hv].mean(0); span = (V[hv, 1].max() - V[hv, 1].min()) * 1.15
def render(tris, idbuf=False):
    u = (V[:, 0] - c[0]) / span * S + S / 2; v = -(V[:, 1] - c[1]) / span * S + S / 2; d = V[:, 2]
    img = np.full((S, S, 3), 255, np.uint8); ids = np.full((S, S), -1, np.int32); zb = np.full((S, S), -1e9)
    order = np.argsort(d[tris].mean(1)); L = np.array([0.3, 0.5, 0.8]); L /= np.linalg.norm(L)
    for t in tris[order]:
        p = V[t]; n = np.cross(p[1] - p[0], p[2] - p[0]); nl = np.linalg.norm(n)
        if nl == 0 or n[2] <= 0: continue
        sh = 0.25 + 0.75 * max(0, (n / nl) @ L)
        pts = np.stack([u[t], v[t]], 1).astype(np.int32)
        cv2.fillConvexPoly(img, pts, tuple(int(x) for x in np.array([200, 185, 175]) * sh))
        if idbuf:
            m = np.zeros((S, S), np.uint8); cv2.fillConvexPoly(m, pts, 1); ys, xs = np.nonzero(m)
            # (the vertex of the triangle nearest each pixel)
            for y, x in zip(ys[::1], xs[::1]):
                k = np.argmin((u[t] - x) ** 2 + (v[t] - y) ** 2); ids[y, x] = t[k]
    return img, ids, (u, v)
img, _, (u, v) = render(head)
cv2.imwrite(os.path.join(OUT, 'template-front.png'), img)
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img[..., ::-1])))
if not r.face_landmarks: print('NO FACE on the template render'); sys.exit(1)
Lp = np.array([[p.x * S, p.y * S] for p in r.face_landmarks[0]])
# (each landmark's vertex: the head vertex nearest it in the image, among those facing the camera)
front = hv[np.isin(hv, np.unique(head[(np.cross(V[head][:, 1] - V[head][:, 0], V[head][:, 2] - V[head][:, 0])[:, 2] > 0)]))]
uv = np.stack([u[front], v[front]], 1)
from scipy.spatial import cKDTree
tr = cKDTree(uv); dist, k = tr.query(Lp)
lmv = front[k]
print('landmarks matched; median pixel distance to their vertex', round(float(np.median(dist)), 2))
chk = img.copy()
for (x, y) in Lp: cv2.circle(chk, (int(x), int(y)), 2, (0, 0, 255), -1)
cv2.imwrite(os.path.join(OUT, 'template-landmarks.jpg'), chk)
json.dump({'landmark_vertex': lmv.tolist(), 'neck_y': neck_y, 'unit': 'dm'}, open(os.path.join(OUT, 'template-landmarks.json'), 'w'))
