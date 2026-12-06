"""The neck's cut edge (research.md, 7g). The fitted head kept the template down to the base of its neck, with the
start of the shoulders; seen turned, that edge stood out past the collar as ragged flaps (the sheet's comparison shows
them in every turned view). The skin's triangles are trimmed: none below 16 cm under the eyes (the collar), and none
reaching out beyond 7.5 cm from the neck's axis below 12 cm (the shoulders' start). Vertices stay (unused); only the
skin's index changes. head-i.bin is repacked, keeping its other streams.
  python3 trim.py
"""
import os, json, numpy as np
here = os.path.dirname(__file__)
D = os.path.join(here, '../../static/dialogue/actor/william/')
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in {l['file'] for l in meta['layout'].values()}}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position').astype(np.float64); T = g('index.skin').astype(np.int64)
V = P[T]; radial = np.hypot(V[..., 0], V[..., 2] + 0.06)
drop = (V[..., 1] < -0.16).any(1) | ((V[..., 1] < -0.12) & (radial > 0.075)).any(1)
keep = T[~drop]
# (and the hair shell's islands: pieces of it detached from the rest (a 15-vertex fleck behind his right ear))
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
TH = g('index.hair').astype(np.int64); e = np.concatenate([TH[:, [0, 1]], TH[:, [1, 2]], TH[:, [2, 0]]])
_, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(P), len(P))), directed=False)
cs, cnt = np.unique(lab[np.unique(TH)], return_counts=True); big = cs[cnt >= 50]
keep_h = TH[np.isin(lab[TH[:, 0]], big)]
ilay = {k: v for k, v in meta['layout'].items() if v['file'] == 'i'}
blob = bytearray(); newlay = {}
for k, v in sorted(ilay.items(), key=lambda kv: kv[1]['offset']):
    new = {'index.skin': keep, 'index.hair': keep_h}.get(k)
    b = new.astype(v['dtype']).tobytes() if new is not None else raw['i'][v['offset']:v['offset'] + v['bytes']]
    newlay[k] = {**v, 'offset': len(blob), 'bytes': len(b), **({'shape': [int(len(new)), 3]} if new is not None else {})}
    blob += b; blob += b'\0' * ((-len(blob)) % 4)
open(D + 'head-i.bin', 'wb').write(bytes(blob))
meta['layout'] = {**{k: v for k, v in meta['layout'].items() if v['file'] != 'i'}, **newlay}
meta['trim'] = {'skin_triangles_before': int(len(T)), 'after': int(len(keep)), 'hair_triangles_before': int(len(TH)), 'hair_after': int(len(keep_h))}
json.dump(meta, open(D + 'head.json', 'w'), indent=1)
print(meta['trim'])
