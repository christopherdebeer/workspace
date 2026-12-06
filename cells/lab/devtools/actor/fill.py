"""Each part's own colour, for where no photograph paints it (research.md, 7l). The semantic masks (register.py) leave
some surfaces unpainted on purpose: the back of the ear's rim, which his hair covers in every photograph. Grey clay
there flashes as the head turns; the part's own colour doesn't. Measured from the card, the identity: the face's skin
and the hair by its segmentation (the medians), the ear a little warmer than the skin. Written into head.json (`fill`,
linear 0–1 RGB); the photographic pass uses it under the photographs, the flag (`u`) still shows magenta.
  python3 fill.py <selfie_multiclass.tflite>
"""
import sys, os, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
here = os.path.dirname(os.path.abspath(__file__)); DD = os.path.join(here, '../../static/dialogue/'); D = DD + 'actor/william/'
meta = json.load(open(D + 'head.json'))
card = cv2.imread(DD + meta['identity'], cv2.IMREAD_UNCHANGED); rgb = np.ascontiguousarray(np.where(card[..., 3:] > 127, card[..., :3], 128)[..., ::-1])
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=mpp.BaseOptions(model_asset_path=sys.argv[1]), output_category_mask=True))
m = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).category_mask.numpy_view().reshape(rgb.shape[:2])
m = cv2.erode(m.astype(np.uint8) * 0 + m, np.ones((1, 1), np.uint8))
med = lambda mask: (np.median(rgb[mask], 0) / 255).round(3).tolist()
skin = med((m == 3) & (card[..., 3] > 127)); hair = med((m == 1) & (card[..., 3] > 127))
ear = (np.clip(np.array(skin) * [1.05, 0.97, 0.95], 0, 1)).round(3).tolist()
meta['fill'] = {'skin': skin, 'ear': ear, 'hair': hair, 'note': 'medians from the card by its segmentation; the ear a little warmer'}
json.dump(meta, open(D + 'head.json', 'w'), indent=1); print(meta['fill'])
