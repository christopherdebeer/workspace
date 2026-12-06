"""Round 9A's eight panels against the head (turnaround.mjs renders): each panel, the head photographic laid onto it,
the clay over it, and the parts' outlines (the segmentation's hair and head; the head's). The lab's render is mapped
onto the panel by a 2D similarity fitted between the two projections of the head's vertices (the lab's long lens and
the panel's solved weak-perspective camera).
  python3 turnaround-compose.py <r9a dir> <renders dir> <selfie_multiclass.tflite> <out.jpg>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
RD, RR, SEGM, OUT = sys.argv[1:5]
here = os.path.dirname(__file__); D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in {l['file'] for l in meta['layout'].values()}}
l = meta['layout']['position']; P = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape']) * l['scale']
P = P[::7]
C = json.load(open(os.path.join(here, 'turnaround-cams.json')))
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=mpp.BaseOptions(model_asset_path=SEGM), output_category_mask=True))
def lab_proj(yaw, pitch, X, N=800, dist=4.0, mm=300.0):
    y_, p_ = np.radians(yaw), np.radians(pitch); eye = np.array([np.sin(y_) * np.cos(p_), np.sin(p_), np.cos(y_) * np.cos(p_)]) * dist; tgt = np.array([0, -0.02, 0])
    z = eye - tgt; z /= np.linalg.norm(z); x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x); yv = np.cross(z, x); f = (N / 2) * mm / 18
    c = (X - eye) @ np.stack([x, yv, z]).T; return np.stack([N / 2 + f * c[:, 0] / -c[:, 2], N / 2 - f * c[:, 1] / -c[:, 2]], 1)
def lab_mask(img): return (np.abs(img.astype(int) - [43, 41, 41]).sum(2) > 18).astype(np.uint8)
rows = []
for name, c in C.items():
    pan = cv2.imread(os.path.join(RD, name + '.png')); Hh, Ww = pan.shape[:2]
    m = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(pan[..., ::-1]))).category_mask.numpy_view().reshape(pan.shape[:2])
    src = lab_proj(c['yaw'], c['pitch'], P); dst = c['s'] * P @ np.array(c['R']).T + np.array(c['t'])
    M, _ = cv2.estimateAffinePartial2D(src.astype(np.float32), dst.astype(np.float32))
    ph = cv2.warpAffine(cv2.imread(os.path.join(RR, f'{name}-photo.png')), M, (Ww, Hh), borderValue=(43, 41, 41))
    cl = cv2.warpAffine(cv2.imread(os.path.join(RR, f'{name}-clay.png')), M, (Ww, Hh), borderValue=(43, 41, 41))
    hm = lab_mask(ph); over = pan.copy(); over[hm > 0] = (0.5 * pan[hm > 0] + 0.5 * cl[hm > 0]).astype(np.uint8)
    phov = pan.copy(); phov[hm > 0] = ph[hm > 0]
    ol = pan // 2 + 40
    for mk, col in ((m == 1, (255, 200, 60)), ((m == 1) | (m == 3) | (m == 2), (90, 230, 90)), (hm > 0, (60, 60, 240))):
        cs, _ = cv2.findContours(mk.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(ol, cs, -1, col, 2)
    row = np.hstack([cv2.resize(x, (260, 260)) for x in (pan, phov, over, ol)])
    cv2.rectangle(row, (0, 0), (1040, 16), (24, 24, 26), -1)
    cv2.putText(row, f"{name}: solved yaw {c['yaw']:.0f}, pitch {c['pitch']:.0f}  |  the head photographic  |  clay  |  outlines: hair blue, head green (photo), head red", (4, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (235, 235, 235), 1, cv2.LINE_AA)
    rows.append(row)
cv2.imwrite(OUT, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85]); print('→', OUT)
