"""Monocular depth for actor cards, run here: Depth Anything V2 small (onnx-community/depth-anything-v2-small,
Apache-2.0) through onnxruntime on the CPU. Each RGBA cutout is laid on mid grey, run at 518 px on its long side
(a multiple of 14), and the relative disparity (larger is nearer) is written at the card's own size as
<out>/v-<card>.npy, plus a greyscale preview (light near).
  python3 dav2.py <model.onnx> <out> <card.webp> [...]
"""
import sys, os, numpy as np, cv2, onnxruntime as ort
model, out, files = sys.argv[1], sys.argv[2], sys.argv[3:]
s = ort.InferenceSession(model)
MEAN, STD = np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225])
for f in files:
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED); h, w = im.shape[:2]
    a = im[..., 3:4].astype(np.float32) / 255 if im.shape[2] == 4 else np.ones((h, w, 1), np.float32)
    rgb = (im[..., :3][..., ::-1].astype(np.float32) * a + 128 * (1 - a)) / 255
    k = 518 / max(h, w); H, W = max(14, round(h * k / 14) * 14), max(14, round(w * k / 14) * 14)
    x = (cv2.resize(rgb, (W, H), interpolation=cv2.INTER_CUBIC) - MEAN) / STD
    d = s.run(None, {'pixel_values': x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
    d = cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC)
    name = os.path.basename(f).split('.')[0].removeprefix('a-')
    np.save(os.path.join(out, f'v-{name}.npy'), d.astype(np.float32))
    m = a[..., 0] > 0.5; lo, hi = np.percentile(d[m], [1, 99])
    cv2.imwrite(os.path.join(out, f'v-{name}.png'), (np.clip((d - lo) / (hi - lo), 0, 1) * 255 * m).astype(np.uint8))
    print(name, w, h, 'in', W, H)
