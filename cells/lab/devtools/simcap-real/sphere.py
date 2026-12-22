# fit |M - c| = r per session (hard-iron centre c, radius r = ambient field); rotation coverage from the spread of directions
import json, sys, os, numpy as np
d, out = sys.argv[1], sys.argv[2]; res = {}
for f in sorted(os.listdir(d)):
    if not f.endswith('Z.json'): continue
    try: s = json.load(open(f'{d}/{f}'))['samples']
    except Exception: continue
    M = np.array([[x['mx_ut'], x['my_ut'], x['mz_ut']] for x in s], float); M = M[~np.all(M == 0, 1)]
    if len(M) < 300: continue
    A = np.c_[2 * M, np.ones(len(M))]; b = (M ** 2).sum(1); sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    c = sol[:3]; r = np.sqrt(sol[3] + c @ c); resid = np.linalg.norm(M - c, axis=1) - r
    u = (M - c) / np.linalg.norm(M - c, axis=1)[:, None]; cover = float(np.linalg.eigvalsh(np.cov(u.T)).min())  # 0 = one direction, 1/3 = all
    res[f[:24]] = dict(centre=c.round(1).tolist(), radius=float(r), residualRms=float(np.sqrt((resid ** 2).mean())), coverage=cover)
json.dump(res, open(out, 'w'), indent=1)
for k, v in res.items():
    if v['coverage'] > .05: print(k, 'r', round(v['radius'], 1), 'rms', round(v['residualRms'], 1), 'cover', round(v['coverage'], 3), 'centre', v['centre'])
