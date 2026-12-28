"""Are a model's big misses mix-ups between fingers ("index or middle")? Free, CPU (2026-12-24).
python3 devtools/simcap-mixups.py DATA_DIR OUT.json MODEL.pt
Rule set before the first run: among readings whose worst finger is off by > .3, the share with another finger off by > .15 the other way,
minus chance. >= .10: mix-ups are the main cause; < .03: they are not. Chance keeps each reading's error sizes and redraws each finger's
direction from how often errors of that size, at that guess, go that way for that finger. Intervals resample sessions."""
import importlib.util, itertools, json, os, sys
import numpy as np
os.environ['TESTS'] = 'broad'; here = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('e', f'{here}/simcap-setup-eval.py'); E = importlib.util.module_from_spec(spec); spec.loader.exec_module(E)
F = ['thumb', 'index', 'middle', 'ring', 'little']; rng = np.random.default_rng(0)
X, Y, V, ses = E.data(sys.argv[1], 'broad'); Y = Y[..., :5]; mu, sd = E.predict(sys.argv[3], X, None)[:2]
step = np.zeros_like(V); step[:, ::5] = True; K = V & step; who = np.repeat(np.arange(len(V))[:, None], V.shape[1], 1)[K]      # five readings a second
m, s, y = mu[K], sd[K], Y[K]; e = y - m; n = len(V); fam = np.array([q.get('family') for q in ses])[who]; out = {'readings': len(e)}
b = np.clip((m * 8).astype(int), 0, 7) * 8 + np.clip((np.abs(e) / .1).astype(int), 0, 7)
up = np.stack([(np.bincount(b[:, f], e[:, f] > 0, 64) / np.maximum(np.bincount(b[:, f], minlength=64), 1))[b[:, f]] for f in range(5)], 1)
def opposite(sign):
    a = np.abs(e); w = a.argmax(1); sw = np.take_along_axis(sign, w[:, None], 1); o = (sign != sw) & (a > .15); same = (sign == sw) & (a > .15); same[np.arange(len(a)), w] = False
    return o.any(1), same.any(1)
big = np.abs(e).max(1) > .3; O, SM = opposite(e > 0); ch = [opposite(rng.random(e.shape) < up) for _ in range(20)]; CO = np.mean([c[0] for c in ch], 0); CS = np.mean([c[1] for c in ch], 0)
def ci(x, sel):
    t, c = np.bincount(who[sel], x[sel], n), np.bincount(who[sel], minlength=n); r = [t[i].sum() / c[i].sum() for i in rng.integers(0, n, (400, n))]; return [round(float(v), 3) for v in (t.sum() / c.sum(), *np.percentile(r, [2.5, 97.5]))]
for name, sel in [('all', big)] + [(f, big & (fam == f)) for f in sorted(set(fam))]:
    out[name] = dict(share_big=round(float(big[fam == name].mean() if name != 'all' else big.mean()), 3), other_way=round(float(O[sel].mean()), 3), chance=round(float(CO[sel].mean()), 3), excess=ci(O - CO, sel), same_way=round(float(SM[sel].mean()), 3), same_excess=ci(SM - CS, sel))
z = e / s; out['correlation of errors'] = np.corrcoef(np.clip(z, -4, 4).T).round(2).tolist()
blur = (m > .25) & (m < .75) & (s > .15); P = {}
for i, j in itertools.combinations(range(5), 2):
    k = blur[:, i] & blur[:, j]; p, q = y[k, i] > .5, y[k, j] > .5; one = (p != q).mean(); a, c = p.mean(), q.mean()
    P[f'{F[i]}+{F[j]}'] = dict(readings=int(k.sum()), exactly_one_bent=round(float(one), 3), if_unrelated=round(float(a * (1 - c) + c * (1 - a)), 3), gap=round(float(one - (a * (1 - c) + c * (1 - a))), 3))
out['both guessed half-bent'] = P
t = y[blur]; out['truth when guessed half-bent'] = dict(straight_under_25=round(float((t < .25).mean()), 3), middle=round(float(((t >= .25) & (t <= .75)).mean()), 3), bent_over_75=round(float((t > .75).mean()), 3), share_of_guesses=round(float(blur.mean()), 3))
json.dump(out, open(sys.argv[2], 'w'), indent=1); print(json.dumps(out))
