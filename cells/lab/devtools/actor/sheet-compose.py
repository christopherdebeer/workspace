"""The turnaround comparison sheet (research.md, 7g): first the likeness (the reading card beside the sheet's frontal
panel, laid onto it by their landmarks), then each panel beside the head rendered at its solved camera (sheet.py,
sheet.mjs): the panel, the head photographic, the clay over the panel, and the two outlines (green the panel, red the
head) over the panel.
  python3 sheet-compose.py <panel dir> <renders dir> <face_landmarker.task> <out.jpg>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
SD, RD, MODEL, OUT = sys.argv[1:5]
here = os.path.dirname(__file__)
S = json.load(open(os.path.join(here, 'sheet.json'))); N = S['canvas']; T = 256
def warp(img, p):
    s, r, (tx, ty) = p['scale'], p['roll'], p['shift']; R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]]) * s
    M = np.c_[R, np.array([tx, ty]) - R @ [N / 2, N / 2]]
    return cv2.warpAffine(img, M, (512, 512), flags=cv2.INTER_AREA, borderValue=(43, 41, 41))
def mask_render(img): return (np.abs(img.astype(int) - [43, 41, 41]).sum(2) > 18).astype(np.uint8)
def mask_panel(img):
    bg = np.median(np.concatenate([img[:8].reshape(-1, 3), img[:, :8].reshape(-1, 3)]), 0)
    m = (np.abs(img.astype(int) - bg).sum(2) > 40).astype(np.uint8)
    return cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
def label(img, t):
    cv2.rectangle(img, (0, 0), (img.shape[1], 18), (24, 24, 26), -1); cv2.putText(img, t, (5, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (230, 230, 230), 1, cv2.LINE_AA); return img
rows = []
# ── the likeness: the card laid onto the frontal panel by their landmarks (a similarity)
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))
def lms(img):
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img[..., ::-1])))
    return np.array([[q.x * img.shape[1], q.y * img.shape[0]] for q in r.face_landmarks[0]])
card = cv2.imread(os.path.join(here, '../../static/dialogue/', 'a-william-direct.webp'), cv2.IMREAD_UNCHANGED)
card_rgb = np.where(card[..., 3:] > 127, card[..., :3], 128).astype(np.uint8)
front = cv2.imread(os.path.join(SD, 'p3-front.png'))
Lc, Lf = lms(card_rgb), lms(front)
RIG = [33, 133, 362, 263, 1, 4, 6, 168, 61, 291, 0, 17, 152, 70, 300, 105, 334]
M, _ = cv2.estimateAffinePartial2D(Lc[RIG], Lf[RIG])
card_on = cv2.warpAffine(card_rgb, M, (512, 512), borderValue=(128, 128, 128))
blend = cv2.addWeighted(card_on, 0.5, front, 0.5, 0)
lres = float(np.median(np.linalg.norm((np.c_[Lc, np.ones(len(Lc))] @ M.T) - Lf, axis=1)))
row = [label(cv2.resize(card_on, (T, T)), 'the reading card'), label(cv2.resize(front, (T, T)), 'the sheet: frontal'),
       label(cv2.resize(blend, (T, T)), 'half and half'), label(cv2.resize(np.abs(card_on.astype(int) - front.astype(int)).astype(np.uint8) * 2, (T, T)), f'difference (landmarks {lres:.1f} px)')]
rows.append(np.hstack(row))
report = {'likeness_landmark_residual_px': round(lres, 1), 'panels': {}}
for name, p in S['panels'].items():
    pan = cv2.imread(os.path.join(SD, name + '.png'))
    ph = warp(cv2.imread(os.path.join(RD, name + '-photo.png')), p); cl = warp(cv2.imread(os.path.join(RD, name + '-clay.png')), p)
    mr = mask_render(ph); mp_ = mask_panel(pan)
    # (only above the head's lowest point: the panel has his jacket, the head stops at the collar)
    rows_r = np.nonzero(mr.any(1))[0]; cut = rows_r.max() - 30 if len(rows_r) else 512
    a, b = mr[:cut], mp_[:cut]; iou = float((a & b).sum() / max(1, (a | b).sum()))
    over = pan.copy(); over[mr > 0] = (0.5 * over[mr > 0] + 0.5 * cl[mr > 0]).astype(np.uint8)
    ol = pan.copy() // 2 + 40
    for m, col in ((mp_, (90, 230, 90)), (mr, (60, 60, 240))):
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(ol, cs, -1, col, 2)
    tag = f"{name.split('-', 1)[1]}: yaw {p['yaw']:.0f}, pitch {p['pitch']:.0f}"
    rows.append(np.hstack([label(cv2.resize(pan, (T, T)), tag), label(cv2.resize(ph, (T, T)), 'the head, photographic'),
                           label(cv2.resize(over, (T, T)), 'the clay over it'), label(cv2.resize(ol, (T, T)), f'outlines: green sheet, red head ({iou:.2f})')]))
    report['panels'][name] = {'outline_iou_above_collar': round(iou, 3), 'yaw': p['yaw'], 'pitch': p['pitch'], 'by': p['by'], 'residual_px': p['residual_px_median']}
cv2.imwrite(OUT, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 86])
json.dump(report, open(os.path.join(here, 'sheet-compare.json'), 'w'), indent=1)
print(json.dumps(report))
