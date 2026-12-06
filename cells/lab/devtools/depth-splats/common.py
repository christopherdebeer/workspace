"""Shared paths, inputs and the frozen evaluation splits for the Goldberg persistent-set build.

Everything heavy (frames, masks, models, reconstructions) lives in WORK, outside the repository. Only compact results
are published to static/depth-splats/. The solver code takes clips as data and knows nothing about Goldberg.
"""
import hashlib, json, os, subprocess
from pathlib import Path

WORK = Path(os.environ.get('GOLDBERG_WORK', '/tmp/goldberg'))
HERE = Path(__file__).resolve().parent
LAB = HERE.parents[1]
PUBLISH = LAB / 'static' / 'depth-splats'

CLIPS = {
    'A': {'title': 'Towards the counter', 'generation': '189411bc-291d-4868-8f89-ca5092ecb382',
          'url': 'https://d8j0ntlcm91z4.cloudfront.net/user_3MdZWivnO8sdhbpXnMZTW4jd831/hf_20261205_002031_189411bc-291d-4868-8f89-ca5092ecb382.mp4',
          'sha256': '601f72472e40fe0961c8215b6eac19bff29fdf5a640f254f1606d2ec9c4ab141'},
    'B': {'title': 'Towards the seating', 'generation': 'b03860ed-9d86-4abb-a5d1-6d338f9e63c1',
          'url': 'https://d8j0ntlcm91z4.cloudfront.net/user_3MdZWivnO8sdhbpXnMZTW4jd831/hf_20261205_015855_b03860ed-9d86-4abb-a5d1-6d338f9e63c1.mp4',
          'sha256': '75d2a874cd9aaedb9fc5ec1a22db1f99fa4ce76c415ebcb138ae881647400691'},
}
FRAMES = 241
# Frozen before any fitting. Held-out targets are never used for tracking, depth calibration, fusion, texture or
# tuning; the guards either side keep neighbouring frames (nearly identical) out of training too.
HELD_OUT = [(84, 107), (180, 203)]
GUARD = 12
# Development targets, for iteration (excluded from training while they're being evaluated).
DEV = [(36, 47), (140, 151)]
KEY_EVERY = 6   # 4 keyframes a second at 24 fps

def frame_set(ranges):
    return {f for a, b in ranges for f in range(a, b + 1)}

def excluded():
    """frames never used for training: held-out targets with their guards, and the development targets"""
    return frame_set([(a - GUARD, b + GUARD) for a, b in HELD_OUT]) | frame_set(DEV)

def keyframes():
    """4 a second outside the excluded frames, plus the last training frame before each gap (the shortest span
    tracking has to cross)"""
    ex = excluded()
    ks = {f for f in range(0, FRAMES, KEY_EVERY) if f not in ex} | {FRAMES - 1}
    ks |= {f - 1 for f in range(1, FRAMES) if f in ex and f - 1 not in ex}
    return sorted(ks)

def sha256(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()

def frame_path(clip, i):
    return WORK / 'frames' / clip / f'{i:04d}.jpg'

def mask_path(clip, i):
    # COLMAP's convention: <image name>.png beside the image's relative path; 0 = ignore
    return WORK / 'masks' / clip / f'{i:04d}.jpg.png'

def write_json(p, x):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    Path(p).write_text(json.dumps(x, indent=1) + '\n')

def versions():
    import cv2, numpy
    v = {'numpy': numpy.__version__, 'opencv': cv2.__version__}
    try:
        import pycolmap; v['pycolmap'] = pycolmap.__version__
    except Exception: pass
    try:
        import onnxruntime; v['onnxruntime'] = onnxruntime.__version__
    except Exception: pass
    v['ffmpeg'] = subprocess.run(['ffmpeg', '-version'], capture_output=True, text=True).stdout.split('\n')[0]
    return v
