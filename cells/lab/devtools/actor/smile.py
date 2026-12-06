"""William's smile, from the footage: a smiling frame of a generated take registered into his identity card, around
the mouth and cheeks only, so it is a reference "edited in place" (every pixel outside the mask unchanged) like the
blink and the mouth shapes, and the same image serves the relief card (controls.py) and the persistent head (the card's
affine camera, as the blink card does).

The take's face is turned (take 191: about 45° toward the Stranger), so only its near half is trusted: the 478
landmarks of the frame and of the card drive a piecewise-affine warp of the lower face, and the near half is mirrored
across the card's midline (nose bridge to chin) for the far half. A smile is close to symmetric; its asymmetry is lost.
Colour is matched to the card over the mask.

  python3 smile.py <card.webp> <take.mp4> <frame> <face_landmarker.task> <out-dir> [near: left|right]
writes <out-dir>/smile-mask.png and <out-dir>/smile-ref.webp (the card with the smile in place), and a check sheet.

  python3 smile.py <card.webp> <take.mp4> <from>-<to> <face_landmarker.task> <out-dir> [near] --atlas
the patch (the pilot's third version): every frame from..to registered the same way, landmarks smoothed over three
frames so the patch doesn't swim, the mask's bounding rectangle of each packed into an atlas (patch-atlas.webp, alpha
the mask) with patch-atlas.json: the rectangle in card uv, the grid, the frames.
"""
import sys, os, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

ATLAS = '--atlas' in sys.argv
argv = [a for a in sys.argv if a != '--atlas']
CARD, TAKE, FRAME, MODEL, OUT = argv[1:6]
NEAR = argv[6] if len(argv) > 6 else 'left'   # (the side of the image whose half of the face is near the camera)
os.makedirs(OUT, exist_ok=True)
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), num_faces=2))

def landmarks(bgr):
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)))
    assert r.face_landmarks, 'no face'
    k = max(range(len(r.face_landmarks)), key=lambda j: np.ptp([p.x for p in r.face_landmarks[j]]))
    h, w = bgr.shape[:2]
    return np.array([[p.x * w, p.y * h] for p in r.face_landmarks[k]], np.float32)

card = cv2.imread(CARD, cv2.IMREAD_UNCHANGED); H, W = card.shape[:2]
def frame_landmarks(frame):
    # (the frame's face is small: detect on a 2x upscale of a crop round it, for steadier landmarks)
    L0 = landmarks(frame); x0, y0 = np.maximum(0, L0.min(0) - 60).astype(int); x1, y1 = (L0.max(0) + 60).astype(int)
    crop = cv2.resize(frame[y0:y1, x0:x1], None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    return landmarks(crop) / 2 + [x0, y0], (x0, y0, x1, y1)
Lc = landmarks(card[..., :3])

# the lower face: mouth, chin, cheeks up to the cheekbones (MediaPipe's canonical indices)
REGION = [50, 101, 118, 117, 116, 123, 147, 213, 192, 214, 210, 211, 32, 208, 199, 428, 262, 431, 430, 434, 416, 433, 376, 352, 345, 346, 347, 330, 280, 425, 266, 36, 205]
# (the nose is left as the card has it: the turned take's nose doesn't warp to a frontal one)
NOSE = [6, 197, 195, 5, 4, 1, 19, 94, 2, 98, 327, 64, 294, 48, 278, 129, 358, 49, 279, 102, 331, 240, 460, 166, 392, 79, 309]
hull = cv2.convexHull(Lc[REGION].astype(np.int32))
mask = np.zeros((H, W), np.float32); cv2.fillConvexPoly(mask, hull, 1.0)
face_w = float(np.ptp(Lc[:, 0]))
nose = np.zeros((H, W), np.float32); cv2.fillConvexPoly(nose, cv2.convexHull(Lc[NOSE].astype(np.int32)), 1.0)
mask = mask * (1 - cv2.dilate(nose, np.ones((int(face_w * .04) | 1,) * 2, np.uint8)))
mask = cv2.erode(mask, np.ones((int(face_w * .03) | 1,) * 2, np.uint8))
mask = cv2.GaussianBlur(mask, (0, 0), face_w * 0.035)

# the piecewise-affine warp, frame -> card, over a Delaunay triangulation of the card's landmarks
sub = cv2.Subdiv2D((0, 0, W, H))
for p in Lc: sub.insert((float(min(W - 1, max(0, p[0]))), float(min(H - 1, max(0, p[1])))))
key = {(round(float(p[0]), 1), round(float(p[1]), 1)): i for i, p in enumerate(Lc)}
def register(frame, Lf):
    warped = np.zeros((H, W, 3), np.float32); cover = np.zeros((H, W), np.float32)
    for t in sub.getTriangleList():
        pts = t.reshape(3, 2); ids = [key.get((round(float(x), 1), round(float(y), 1))) for x, y in pts]
        if None in ids: continue
        dst = Lc[ids]; src = Lf[ids]
        bx, by, bw, bh = cv2.boundingRect(dst.astype(np.int32))
        if bw < 1 or bh < 1: continue
        M = cv2.getAffineTransform(src.astype(np.float32), (dst - [bx, by]).astype(np.float32))
        patch = cv2.warpAffine(frame, M, (bw, bh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).astype(np.float32)
        tm = np.zeros((bh, bw), np.float32); cv2.fillConvexPoly(tm, (dst - [bx, by]).astype(np.int32), 1.0)
        ys, xs = slice(by, by + bh), slice(bx, bx + bw)
        region = warped[ys, xs]; rc = cover[ys, xs]
        hh, ww = region.shape[:2]; tm = tm[:hh, :ww]; patch = patch[:hh, :ww]
        region[:] = region * (1 - tm[..., None]) + patch * tm[..., None]; rc[:] = np.maximum(rc, tm)

    # the near half kept, mirrored across the midline (nose bridge 168 to chin 152) for the far half
    a, b = Lc[168], Lc[152]; d = (b - a) / np.linalg.norm(b - a); n = np.array([d[1], -d[0]])
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); P = np.dstack([xx, yy]) - a
    side = P @ n                                   # (signed distance from the midline)
    near_sign = 1 if (Lc[205] - a) @ n > 0 else -1  # (205: the cheek on the image's left)
    if NEAR == 'right': near_sign = -near_sign
    refl = np.dstack([xx, yy]) - 2 * side[..., None] * n
    mx, my = refl[..., 0], refl[..., 1]
    mirrored = cv2.remap(warped, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    blend = np.clip(0.5 + near_sign * side / (face_w * 0.04), 0, 1)[..., None]   # (a short crossfade across the midline)
    smile = warped * blend + mirrored * (1 - blend)

    # colour: the warped region's mean and spread matched to the card's, per Lab channel, over the mask
    lab_c = cv2.cvtColor(card[..., :3], cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_s = cv2.cvtColor(np.clip(smile, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
    m = mask > 0.5
    for c in range(3):
        mc, sc = lab_c[..., c][m].mean(), lab_c[..., c][m].std(); ms, ss = lab_s[..., c][m].mean(), lab_s[..., c][m].std()
        lab_s[..., c] = (lab_s[..., c] - ms) * (sc / max(ss, 1e-3)) + mc
    # (and the colour at a coarse scale from the card, point by point: the take's chroma detail kept, its cast dropped)
    sig = face_w * 0.06
    for c in (1, 2):
        lab_s[..., c] = lab_s[..., c] - cv2.GaussianBlur(lab_s[..., c], (0, 0), sig) + cv2.GaussianBlur(lab_c[..., c], (0, 0), sig)
    smile = cv2.cvtColor(np.clip(lab_s, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)


    return smile

if ATLAS:
    import json
    f0, f1 = map(int, FRAME.split('-'))
    cap = cv2.VideoCapture(TAKE); frames, Ls = [], []
    for i in range(f1 + 1):
        ok, fr = cap.read()
        if not ok: break
        if i >= f0: frames.append(fr); Ls.append(frame_landmarks(fr)[0])
    Ls = np.array(Ls); Ls = np.array([Ls[max(0, k - 1):k + 2].mean(0) for k in range(len(Ls))])
    ys, xs = np.nonzero(mask > 0.02); rx0, ry0, rx1, ry1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    cw = 128; ch = int(round(cw * (ry1 - ry0) / (rx1 - rx0))); cols = 10; rows = (len(frames) + cols - 1) // cols
    atlas = np.zeros((rows * ch, cols * cw, 4), np.uint8)
    am = cv2.resize(mask[ry0:ry1, rx0:rx1], (cw, ch), interpolation=cv2.INTER_AREA)
    for k, (fr, L) in enumerate(zip(frames, Ls)):
        sm = register(fr, L)[ry0:ry1, rx0:rx1]
        cell = np.dstack([cv2.resize(np.clip(sm, 0, 255).astype(np.uint8), (cw, ch), interpolation=cv2.INTER_AREA), (am * 255).astype(np.uint8)])
        r, c = divmod(k, cols); atlas[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] = cell
    cv2.imwrite(os.path.join(OUT, 'patch-atlas.webp'), atlas, [cv2.IMWRITE_WEBP_QUALITY, 88])
    meta = {'rect': [rx0 / W, ry0 / H, (rx1 - rx0) / W, (ry1 - ry0) / H], 'cols': cols, 'rows': rows, 'frames': len(frames), 'from': f0, 'cell': [cw, ch]}
    json.dump(meta, open(os.path.join(OUT, 'patch-atlas.json'), 'w'))
    print('atlas', len(frames), 'frames', atlas.shape, meta['rect'])
    sys.exit(0)

cap = cv2.VideoCapture(TAKE); cap.set(cv2.CAP_PROP_POS_FRAMES, int(FRAME)); ok, frame = cap.read(); assert ok
Lf, (x0, y0, x1, y1) = frame_landmarks(frame)
smile = register(frame, Lf)
out = card.copy().astype(np.float32)
out[..., :3] = card[..., :3] * (1 - mask[..., None]) + smile * mask[..., None]
out = np.clip(out, 0, 255).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'smile-ref.webp'), out, [cv2.IMWRITE_WEBP_QUALITY, 95])
cv2.imwrite(os.path.join(OUT, 'smile-mask.png'), (mask * 255).astype(np.uint8))
# (the check: card, the frame's face, the result, the result at phone-ish size)
fx0, fy0 = np.maximum(0, Lc.min(0) - 40).astype(int); fx1, fy1 = (Lc.max(0) + 40).astype(int)
def face(im): return cv2.resize(im[fy0:fy1, fx0:fx1, :3], (360, int(360 * (fy1 - fy0) / (fx1 - fx0))))
fr = cv2.resize(frame[y0:y1, x0:x1], (360, int(360 * (y1 - y0) / (x1 - x0))))
hh = max(face(card).shape[0], fr.shape[0])
pad = lambda im: cv2.copyMakeBorder(im, 0, hh - im.shape[0], 0, 0, cv2.BORDER_CONSTANT)
small = cv2.resize(cv2.resize(face(out), (60, int(60 * face(out).shape[0] / 360))), (360, face(out).shape[0]), interpolation=cv2.INTER_NEAREST)
cv2.imwrite(os.path.join(OUT, 'smile-check.jpg'), np.hstack([pad(face(card)), pad(fr), pad(face(out)), pad(small)]))
print(f'card face {face_w:.0f} px wide; frame face {float(np.ptp(Lf[:, 0])):.0f} px; mask {float((mask > .5).mean()):.1%} of the card')
