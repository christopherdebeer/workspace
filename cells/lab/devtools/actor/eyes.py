"""His eyes as a mechanism (research.md, 7f): the globe turns, the upper lid follows it, and the picture of the open
eye comes from a real photograph of it, not a painted one.

The card (`a-william-direct`) has him reading: lids lowered, the globes turned down to the book. Its face control
`a-william-direct-lens` is the same framing, the same head, with his eyes raised to the lens. So the raised eye is
observed, by the same camera. The mechanism:
- **The globe** (the template's eyeballs, rigid) turns by the gaze about its own centre. The picture on it is the lens
  card's, re-projected through the card's camera with the globe turned from the lens card's gaze to the current one:
  the iris moves on the globe as it turns, not as a slide.
- **The upper lid** (skin hugging the globe above it, `lid` weight) turns with the globe about the same centre, by
  `lidFollow` of the gaze, faded to nothing at the brow and the eye's corners. Its skin goes with it.
- **The lens card** replaces the reading card round the eyes (`lens` weight) as the gaze approaches the lens card's,
  sampled at where each vertex now is, so the raised lid's crease and the open eye are the photograph's.
Gaze is measured in the head frame (+ up): reading at `restDeg`; the lens card's at the card camera's elevation (he's
looking into it). The card's camera is weak perspective, so its projection is an affine map, fitted here to the stored
uvs (`cardAffine`, head metres → card uv).
Writes `lid` (two channels, uint8) into head-i.bin (head-v.bin is at the push limit), `cardAffine` and `gaze` into head.json.
  python3 eyes.py        (after register.py, which rewrites head-v.bin but keeps head-i.bin's streams)
"""
import os, json, numpy as np
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in 'vi'}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); UV = g('uv').astype(np.float64); REG = g('region')
A = np.c_[P, np.ones(len(P))]; ok = g('conf') > 0.2
M, *_ = np.linalg.lstsq(A[ok], UV[ok], rcond=None)
err_px = np.abs(A[ok] @ M - UV[ok]).max(0) * [1122, 1402]
REST, LENS = -25.0, float(meta['camera']['pitchDeg'])
lid = np.zeros((len(P), 2))
for side in ('left', 'right'):
    c = np.array(meta['eyes'][side]['centre']); R = meta['eyes'][side]['radius']
    d = P - c; r = np.linalg.norm(d, axis=1); phi = np.degrees(np.arctan2(d[:, 1], d[:, 2]))
    sm = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    skin = REG == 0
    horiz = 1 - sm(np.abs(d[:, 0]), 0.010, 0.019)          # (full across the eye, gone at the corners)
    hug = 1 - sm(r - R, 0.003, 0.011)                      # (the lid lies on the globe; the brow stands off it)
    upper = sm(phi, -40, -25) * (1 - sm(phi, 55, 80))      # (above the lowered margin, up to the crease's fold)
    front = d[:, 2] > -0.002
    lid[:, 0] = np.maximum(lid[:, 0], skin * horiz * hug * upper * front)
    # (the lens card round the eye: the lids, the crease, the brow's underside; wider and softer than the lid)
    near = (1 - sm(np.abs(d[:, 0]), 0.016, 0.028)) * (1 - sm(r - R, 0.006, 0.02)) * (1 - sm(-d[:, 1], 0.004, 0.016)) * front
    lid[:, 1] = np.maximum(lid[:, 1], np.where(REG == 4, 1.0, near * (skin | (REG == 4))))
# ── write into head-i.bin, keeping its streams
ilay = {k: v for k, v in meta['layout'].items() if v['file'] == 'i' and k != 'lid'}
blob = bytearray(); newlay = {}
for k, v in sorted(ilay.items(), key=lambda kv: kv[1]['offset']):
    b = raw['i'][v['offset']:v['offset'] + v['bytes']]; newlay[k] = {**v, 'offset': len(blob)}; blob += b; blob += b'\0' * ((-len(blob)) % 4)
q = np.round(np.clip(lid, 0, 1) * 255).astype(np.uint8).tobytes()
newlay['lid'] = {'file': 'i', 'offset': len(blob), 'bytes': len(q), 'dtype': 'uint8', 'shape': [len(P), 2], 'scale': 1 / 255}; blob += q
open(D + 'head-i.bin', 'wb').write(bytes(blob))
meta['layout'] = {**{k: v for k, v in meta['layout'].items() if v['file'] != 'i'}, **newlay}
meta['cardAffine'] = M.T.round(6).tolist()          # (2 × 4: uv = cardAffine · [x y z 1])
meta['gaze'] = {'restDeg': REST, 'lensDeg': LENS, 'lensCard': 'a-william-direct-lens.webp', 'lidFollow': 0.9,
                'note': 'gaze in the head frame, + up; reading at restDeg (assumed), the lens card at the card camera’s elevation'}
json.dump(meta, open(D + 'head.json', 'w'), indent=1)
print('card affine max error px', err_px.round(2), 'lid verts', int((lid[:, 0] > 0.05).sum()), 'lens verts', int((lid[:, 1] > 0.05).sum()))
