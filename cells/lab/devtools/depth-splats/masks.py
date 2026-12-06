"""Stage 1b: masks of everything that shouldn't define the room: people (SegFormer-B4, ADE20K 'person'), grown by a
margin so a silhouette's blurred edge never counts as wall. Written as COLMAP masks (0 = ignore) for every frame.

  python3 masks.py
"""
import numpy as np, cv2, onnxruntime as ort, urllib.request
from common import WORK, CLIPS, FRAMES, frame_path, mask_path, write_json

MODEL = WORK / 'models' / 'segformer-b4-ade.onnx'
if not MODEL.exists():
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve('https://huggingface.co/Xenova/segformer-b4-finetuned-ade-512-512/resolve/main/onnx/model.onnx', MODEL)
sess = ort.InferenceSession(str(MODEL), providers=['CPUExecutionProvider'])
inp = sess.get_inputs()[0].name
PERSON = 12        # ADE20K class index
MARGIN = 0.012     # dilation, as a fraction of the image width
M, SD = np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225])

stats = {}
for c in CLIPS:
    mask_path(c, 0).parent.mkdir(parents=True, exist_ok=True)
    cover = []
    for i in range(FRAMES):
        out = mask_path(c, i)
        if out.exists():
            cover.append(float((cv2.imread(str(out), 0) == 0).mean())); continue
        im = cv2.imread(str(frame_path(c, i)))[:, :, ::-1]
        h, w = im.shape[:2]
        x = (cv2.resize(im, (512, 512), interpolation=cv2.INTER_AREA) / 255.0 - M) / SD
        logits = sess.run(None, {inp: x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        person = (logits.argmax(0) == PERSON).astype(np.uint8)
        person = cv2.resize(person, (w, h), interpolation=cv2.INTER_NEAREST)
        r = max(3, int(MARGIN * w))
        person = cv2.dilate(person, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
        keep = np.where(person > 0, 0, 255).astype(np.uint8)
        cv2.imwrite(str(out), keep)
        cover.append(float((keep == 0).mean()))
        if i % 40 == 0: print(c, i, f'masked {cover[-1]:.1%}', flush=True)
    stats[c] = {'mean_masked': float(np.mean(cover)), 'min': float(np.min(cover)), 'max': float(np.max(cover))}
write_json(WORK / 'masks.json', {'model': 'Xenova/segformer-b4-finetuned-ade-512-512', 'class': 'person', 'margin': MARGIN, 'stats': stats})
print(stats)
