"""9B.3's target head (research.md, 7l; Astra: keep A's face and ears, the floored 9A hair envelope as the target):
the hair candidate baked in, and the shell's edge tapered to the scalp.

The diagnostic at the temple (temple.mjs, flat materials, no photograph) showed the "ledge" above the ear is geometry:
the shell ends in a blunt, stepped edge standing off the skin. So the shell's standoff is tapered to 1 mm at its
boundary over 1.5 cm (measured over the shell), and the hair meets the skin instead of stopping above it.
The card's uv for the moved shell, through its affine camera. Then register.py (with its semantic masks), eyes.py,
coverage.py.
  python3 bake.py
"""
import os, json, numpy as np
from scipy.spatial import cKDTree
here = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: bytearray(open(D + f'head-{f}.bin', 'rb').read()) for f in {l['file'] for l in meta['layout'].values()}}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(bytes(raw[l['file']]), dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
def put(k, arr):
    l = meta['layout'][k]; q = np.round(arr / l['scale']) if 'scale' in l else arr
    q = np.clip(q, np.iinfo(l['dtype']).min, np.iinfo(l['dtype']).max).astype(l['dtype']); raw[l['file']][l['offset']:l['offset'] + l['bytes']] = q.tobytes()
P = g('position').astype(np.float64); REG = g('region'); H = np.nonzero(REG == 3)[0]
c = meta['candidates']['hair9a']; sh = np.array(c['sh']); floor = np.array(c['floorMm']) / 1000
cen = np.array(c['centre']); d = P[H] - cen; d /= np.linalg.norm(d, axis=1, keepdims=True)
x, y, z = d[:, 0], d[:, 1], d[:, 2]
B = np.stack([np.ones_like(x), y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], 1)
off = np.maximum(np.maximum(B @ sh, -c['limit']), -floor)
Q = P.copy(); Q[H] += d * off[:, None]
# ── the edge: the shell's boundary vertices, and each shell vertex's distance to them (over the shell's own vertices)
T = g('index.hair').astype(int); e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
u, cnt = np.unique(e, axis=0, return_counts=True); edge = np.unique(u[cnt == 1])
dist_edge = cKDTree(Q[edge]).query(Q[H])[0]
skin = cKDTree(Q[REG == 0]); s_d, s_i = skin.query(Q[H]); base = Q[REG == 0][s_i]          # (the scalp under each)
stand = np.linalg.norm(Q[H] - base, axis=1)
w = np.clip(dist_edge / 0.015, 0, 1); w = w * w * (3 - 2 * w)                                  # (0 at the edge, 1 by 1.5 cm in)
target = np.minimum(stand, 0.001 + (stand - 0.001) * w)                                       # (1 mm off at the edge)
Q[H] = base + (Q[H] - base) * (target / np.maximum(stand, 1e-6))[:, None]
# ── normals for the moved shell, and the card's uv through its affine camera
fn = np.cross(Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]]); Nh = np.zeros_like(Q)
for k in range(3): np.add.at(Nh, T[:, k], fn)
Nh /= np.linalg.norm(Nh, axis=1, keepdims=True) + 1e-12
N = g('normal').astype(np.float64).copy(); N[H] = Nh[H]; flip = ((Q[H] - cen) * N[H]).sum(1) < 0; N[H[flip]] *= -1
A = np.array(meta['cardAffine']); UV = g('uv').astype(np.float64).copy(); UV[H] = np.c_[Q[H], np.ones(len(H))] @ A.T
put('position', Q); put('normal', np.clip(N, -1, 1)); put('uv', np.clip(UV, 0, 1))
for f in raw: open(D + f'head-{f}.bin', 'wb').write(bytes(raw[f]))
meta['hairBaked'] = {'from': 'candidates.hair9a', 'edgeTaper': '1 mm at the shell boundary, full by 1.5 cm', 'meanChangeMm': round(float((np.linalg.norm(Q[H] - P[H], axis=1)).mean() * 1000), 1)}
meta['candidates'].pop('hair9a')
json.dump(meta, open(D + 'head.json', 'w'), indent=1); print(meta['hairBaked'])
