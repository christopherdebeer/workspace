"""The head's 478 landmarks, again (research.md, 7g). The stored ones came from the template (template.py), matched to
the nearest vertex in 2D without a depth test, so some landed on surfaces behind the one seen: the upper lip (0) on the
throat 10 cm below and 6 cm behind, the nose (4) behind the face. 59 sat more than 2 cm behind the face's plane. Any
pose solved from them was pulled off (round 7's landmark poses, 34–47° from their plates, were probably this, not
only the landmarker extrapolating).

Here, from the card itself: MediaPipe's landmarks on `a-william-direct`, each cast through the card's camera (an affine
map, `cardAffine`) onto the front-most surface of the head: of the vertices that project within 1.5 px of it, the one
nearest the camera. The landmarks of the face's far edge (its oval at the cheeks) land where the card sees that edge.
Writes `landmarks478` into head.json, and the change per landmark into landmarks.json.
  python3 landmarks.py <face_landmarker.task>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/')
meta = json.load(open(D + 'actor/william/head.json')); raw = {f: open(D + f'actor/william/head-{f}.bin', 'rb').read() for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); REG = g('region')
A = np.array(meta['cardAffine'])                        # (2 × 4: card uv from head metres)
im = cv2.imread(D + meta['identity'], cv2.IMREAD_UNCHANGED); H, W = im.shape[:2]
rgb = np.ascontiguousarray(np.where(im[..., 3:] > 127, im[..., :3], 128)[..., ::-1])
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=sys.argv[1]), num_faces=1))
L2 = np.array([[p.x * W, p.y * H] for p in det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).face_landmarks[0]])
# (the card camera's viewing direction: perpendicular to both rows of the affine map, pointing from the head to the camera)
r1, r2 = A[0, :3], A[1, :3]; vdir = np.cross(r1, r2); vdir /= np.linalg.norm(vdir)
if vdir[2] < 0: vdir = -vdir                          # (the camera is in front of his face)
uvp = (np.c_[P, np.ones(len(P))] @ A.T) * [W, H]; depth = P @ vdir    # (larger: nearer the camera)
cand = (REG != 3) & (REG != 4)                          # (skin only: not the hair shell, not the eyeballs)
old = np.array(meta['landmarks478']); new = old.copy(); moved = []
for i, q in enumerate(L2):
    near = np.nonzero(cand & (np.linalg.norm(uvp - q, axis=1) < 1.5))[0]
    if len(near) == 0: near = np.nonzero(cand & (np.linalg.norm(uvp - q, axis=1) < 4))[0]
    if len(near) == 0: continue
    new[i] = P[near[np.argmax(depth[near])]]
    moved.append(float(np.linalg.norm(new[i] - old[i])))
mv = np.array(moved)
report = {'landmarks': int(len(L2)), 'moved_over_1cm': int((mv > 0.01).sum()), 'moved_median_mm': round(float(np.median(mv)) * 1000, 1),
          'behind_face_before': int((old[:468, 2] < -0.02).sum()), 'behind_face_after': int((new[:468, 2] < -0.02).sum()),
          'examples_cm': {str(i): {'before': (old[i] * 100).round(1).tolist(), 'after': (new[i] * 100).round(1).tolist()} for i in (0, 4, 13, 152, 234)}}
meta['landmarks478'] = np.round(new, 5).tolist()
json.dump(meta, open(D + 'actor/william/head.json', 'w'), indent=1)
json.dump(report, open(os.path.join(here, 'landmarks.json'), 'w'), indent=1)
print(json.dumps(report))
