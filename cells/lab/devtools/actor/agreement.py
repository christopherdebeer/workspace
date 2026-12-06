"""Do the sources agree? (research.md, 7h; Astra: coverage says a surface has a source, the film shows whether two
sources agree.) The actor's blend weights are fixed per point on the surface (register.py), so its appearance doesn't
swim with the view; what can go wrong is two sources painting one patch differently, a double hairline at the handover.

For each vertex that two or more sources paint (the card, each observation; weight over 0.1 after the shader's own
rule), the colour each gives it (after register.py's colour matching), and their disagreement: the weighted spread in
CIELAB (ΔE, roughly: 2 is barely visible, 10 is a different colour). Reported per part (the face, the skin of the
sides, the ears, the hair, the neck), with the share over 10, and per pair of sources.
  python3 agreement.py
"""
import os, json, numpy as np, cv2
here = os.path.dirname(__file__)
DD = os.path.join(here, '../../static/dialogue/'); D = DD + 'actor/william/'
meta = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in {l['file'] for l in meta['layout'].values()}}
def g(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P = g('position'); REG = g('region'); C = g('conf'); UV = g('uv')
used = np.unique(np.concatenate([g(f'index.{p}').ravel() for p in meta['parts']]))
names = ['card'] + [os.path.basename(f)[2:-5] for f in meta['observations']]
def lab_at(img, uv):
    h, w = img.shape[:2]; x = np.clip((uv[:, 0] * w).astype(int), 0, w - 1); y = np.clip((uv[:, 1] * h).astype(int), 0, h - 1)
    px = img[y, x]; lab = cv2.cvtColor(px[None, :, :3].astype(np.uint8), cv2.COLOR_BGR2LAB)[0].astype(np.float64)
    lab[:, 0] *= 100 / 255; lab[:, 1:] -= 128
    return lab, (px[:, 3] / 255.0 if px.shape[1] == 4 else np.ones(len(px)))
card = cv2.imread(DD + meta['identity'], cv2.IMREAD_UNCHANGED)
cols, ws = [], []
L, a = lab_at(card, UV); sm = lambda x, e0, e1: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))
cols.append(L); ws.append(sm(C, 0.05, 0.45) * sm(a, 0.4, 0.8))
Wsets = [g(k) for k in ('weights', 'weights2', 'weights3') if k in meta['layout']]
Wo = np.concatenate(Wsets, 1) if Wsets else np.zeros((len(P), 0))
for k, f in enumerate(meta['observations']):
    img = cv2.imread(DD + f, cv2.IMREAD_UNCHANGED); L, a = lab_at(img, g(f'uv{k + 1}')); cols.append(L); ws.append(Wo[:, k] * a)
Wm = np.stack(ws, 1); Cm = np.stack(cols, 1)                      # (vertices × sources)
painted = (Wm > 0.1).sum(1) >= 2
Wn = np.where(Wm > 0.1, Wm, 0); Wn = Wn / np.maximum(Wn.sum(1, keepdims=True), 1e-9)
mean = (Cm * Wn[..., None]).sum(1); spread = np.sqrt((Wn * ((Cm - mean[:, None]) ** 2).sum(2)).sum(1))
parts = {'face': (REG == 0) & (P[:, 2] > -0.03), 'side skin': (REG == 0) & (P[:, 2] <= -0.03), 'ears': REG == 2, 'hair': REG == 3, 'neck': REG == 1}
out = {'painted_by_two_or_more': round(float(painted[used].mean()), 3), 'parts': {}, 'pairs': {}}
for n, m in parts.items():
    sel = m & painted; sel[np.setdiff1d(np.arange(len(P)), used)] = False
    if sel.sum() < 20: out['parts'][n] = {'vertices': int(sel.sum())}; continue
    out['parts'][n] = {'vertices': int(sel.sum()), 'median_dE': round(float(np.median(spread[sel])), 1), 'over_10': round(float((spread[sel] > 10).mean()), 3)}
for i in range(len(names)):
    for j in range(i + 1, len(names)):
        both = (Wm[:, i] > 0.1) & (Wm[:, j] > 0.1); both[np.setdiff1d(np.arange(len(P)), used)] = False
        if both.sum() >= 50: out['pairs'][f'{names[i]} / {names[j]}'] = {'vertices': int(both.sum()), 'median_dE': round(float(np.median(np.linalg.norm(Cm[both, i] - Cm[both, j], axis=1))), 1)}
json.dump(out, open(os.path.join(here, 'agreement.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
