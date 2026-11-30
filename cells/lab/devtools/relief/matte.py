"""People mattes for generated frames, run here: MODNet (Xenova/modnet, Apache-2.0) through onnxruntime. The frame
is run at 512 px high (a multiple of 32 on both sides), values to [-1, 1]; the matte (1: person) is written at the
frame's size as <out>/matte-<name>.png.
  python3 matte.py <modnet.onnx> <out> <frame> [...]
"""
import sys, os, numpy as np, cv2, onnxruntime as ort
model, out, files = sys.argv[1], sys.argv[2], sys.argv[3:]
s = ort.InferenceSession(model)
for f in files:
    im = cv2.imread(f); h, w = im.shape[:2]
    H = 512; W = int(round(w * H / h / 32) * 32)
    x = cv2.resize(im[..., ::-1], (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 127.5 - 1
    m = s.run(None, {'input': x.transpose(2, 0, 1)[None]})[0][0, 0]
    m = cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR)
    name = os.path.basename(f).split('.')[0]
    cv2.imwrite(os.path.join(out, f'matte-{name}.png'), np.clip(m * 255, 0, 255).astype(np.uint8))
    print(name, f'person {float((m > 0.5).mean()):.1%}')
