"""Straight or curled: which fingers are down, for the gestures that come down to that (2026-12-27; free, CPU).
python3 devtools/simcap-patterns.py OUT.json HIST_DIR NAME=seed1.pt,seed2.pt [NAME=...]
HIST_DIR holds patterns-place-<seed>.* from simcap-history-data.mjs (set `patterns`): seeds 7200 to 7299 are scored, 7300 on only set the limit for "not sure". The cut is halfway
between straight and curled in the true bends: .55, and .34 for the thumb. How sure: the chance, from the model's own mean and spread, that every finger is on the side it says.
Also how often a hand that is no such pattern (half-bent-place-*: any set, readings with one of the four fingers truly between .25 and .85) gets a sure answer all the same.
`lists` (added after the first result): the hands of the named gestures (client/simcap/gestures.mjs) whose fingers are all straight or curled, when the answer has to be one of
them: six of index to little, ten with the thumb. The answer is the one on the list with the best chance. `outside`: the same limit on the straight-or-curled hands not on the list."""
import glob, importlib.util, json, math, os, sys
import numpy as np
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('ev', f'{HERE}/simcap-setup-eval.py'); EV = importlib.util.module_from_spec(spec); spec.loader.exec_module(EV)
out, root, *models = sys.argv[1:]; models = [a.split('=') for a in models]; CUT = np.array([.34, .55, .55, .55, .55]); rng = np.random.default_rng(1); NAMES = ['thumb', 'index', 'middle', 'ring', 'little']
def read(test, a=0, b=10 ** 9):
    P = []
    for f in sorted(glob.glob(f'{root}/{test}-place-[0-9]*.json')):
        if not a <= int(f[:-5].rsplit('-', 1)[1]) < b: continue
        s = f[:-5]; ses = json.load(open(f))['sessions']; n = len(ses); r = lambda e, t: np.fromfile(f'{s}.{e}', t).reshape(n, -1); V = r('score.u8', 'u1') > 0
        P.append((r('X.f32', '<f4').reshape(n, V.shape[1], 10), r('Y.f32', '<f4').reshape(n, V.shape[1], 5), V))
    return [np.concatenate(v) for v in zip(*P)]
phi = np.vectorize(lambda z: .5 * (1 + math.erf(z / math.sqrt(2))))
def answer(p, X, V):
    mu, sd = EV.predict(p, X)[:2]; mu, sd = mu[V], sd[V]; return mu > CUT, phi(np.abs(mu - CUT) / sd)
LISTS = {'six': ['0000', '0001', '0011', '0111', '0110', '1111'], 'ten': ['00000', '10000', '10001', '00011', '10011', '00111', '10111', '10110', '11111', '01111']}
def listed(a, names):                                                                     # a: the answer's chance of being on the side it says, turned into the best name on the list
    c = np.where(a[0], a[1], 1 - a[1])[:, -len(names[0]):]; M = np.array([[int(b) for b in n] for n in names]); q = np.array([np.where(m, c, 1 - c).prod(1) for m in M]); return q.argmax(0), q.max(0)
def place(true, names): M = np.array([[int(b) for b in n] for n in names]); e = (true[:, None, -len(names[0]):] == M[None]).all(2); return np.where(e.any(1), e.argmax(1), -1)
T, L, H = read('patterns', 7200, 7300), read('patterns', 7300), read('sealed'); res = {}
sess = lambda V: np.repeat(np.arange(len(V)), V.sum(1)); S = sess(T[2]); N = len(T[2]); ix = rng.integers(0, N, (4000, N))
def share(ok, s=S):                                                                       # with a 95 % interval over sessions
    k = np.bincount(s, ok, N); m = np.bincount(s, minlength=N); q = k[ix].sum(1) / np.maximum(m[ix].sum(1), 1); return [round(float(100 * k.sum() / m.sum()), 1), (100 * np.percentile(q, [2.5, 97.5])).round(1).tolist()]
true = T[1][T[2]] > CUT; lim_true = L[1][L[2]] > CUT; code = true[:, 1:] @ [8, 4, 2, 1]; four = slice(1, 5); hy = H[1][H[2]][:, four]; half = ((hy > .25) & (hy < .85)).any(1); right4 = {}
for name, ps in models:
    A = [answer(p, T[0], T[2]) for p in ps.split(',')]; ok = np.mean([a[0] == true for a in A], 0); o = res[name] = dict(finger={n: share(ok[:, i]) for i, n in enumerate(NAMES)})
    r4 = [(a[0] == true)[:, four].all(1) for a in A]; r5 = [(a[0] == true).all(1) for a in A]; right4[name] = np.mean(r4, 0); o['four'] = share(np.mean(r4, 0)); o['five'] = share(np.mean(r5, 0)); o['models'] = [round(float(100 * v.mean()), 1) for v in r4]
    said = [a[0][:, 1:] @ [8, 4, 2, 1] for a in A]; C = np.mean([np.histogram2d(code, s, bins=(np.arange(17) - .5,) * 2)[0] for s in said], 0); o['taken_for'] = C.round(1).tolist()
    o['patterns'] = {format(k, '04b'): dict(right=round(100 * C[k, k] / C[k].sum(), 1), believed=round(100 * C[k, k] / max(C[:, k].sum(), 1), 1), readings=int(C[k].sum())) for k in range(16)}
    o['good'] = [k for k, v in o['patterns'].items() if v['right'] >= 90 and v['believed'] >= 90]
    curve = []; sure = []                                                                 # the least limit at which 95 % of the answers on the other sessions are right
    for p, a, r in zip(ps.split(','), A, r4):
        b = answer(p, L[0], L[2]); q = b[1][:, four].prod(1); w = (b[0] == lim_true)[:, four].all(1); order = np.argsort(-q); acc = np.cumsum(w[order]) / np.arange(1, len(q) + 1); keep = np.where(acc >= .95)[0]; t = q[order][keep[-1]] if len(keep) else 1.
        c = a[1][:, four].prod(1); h = answer(p, H[0], H[2]); hq = h[1][:, four].prod(1); sure.append((float(t), float((c >= t).mean()), float(r[c >= t].mean()), float((hq[half] >= t).mean())))
        e = np.argsort(-c); curve.append([float(r[e][:max(1, int(len(e) * g))].mean()) for g in np.arange(.1, 1.01, .1)])
    o['lists'] = {}
    for key, names in LISTS.items():
        w, wl = place(true, names), place(lim_true, names); on, onl = w >= 0, wl >= 0; hit = []; cm = np.zeros((len(names),) * 2); lim = []
        for p, a in zip(ps.split(','), A):
            g, q = listed(a, names); hit.append(g[on] == w[on]); np.add.at(cm, (w[on], g[on]), 1 / len(A)); b = listed(answer(p, L[0], L[2]), names); z = np.argsort(-b[1][onl]); ac = np.cumsum((b[0] == wl)[onl][z]) / np.arange(1, onl.sum() + 1); t = b[1][onl][z][np.where(ac >= .98)[0][-1]]; hh = listed(answer(p, H[0], H[2]), names)[1]
            lim.append(((q[on] >= t).mean(), (g == w)[on & (q >= t)].mean(), (q[~on] >= t).mean(), (hh[half] >= t).mean()))
        ls = (100 * np.mean(lim, 0)).round(1).tolist()
        o['lists'][key] = dict(right=share(np.mean(hit, 0), S[on]), each={n: dict(right=round(100 * cm[i, i] / cm[i].sum(), 1), believed=round(100 * cm[i, i] / cm[:, i].sum(), 1)) for i, n in enumerate(names)}, taken_for=cm.round(1).tolist(), not_sure=dict(aim='98 % right on the other sessions', answers=ls[0], right=ls[1], outside=ls[2], half_bent=ls[3]))
    m = np.mean(sure, 0); o['not_sure'] = dict(limit=[round(s[0], 3) for s in sure], answers=round(100 * m[1], 1), right=round(100 * m[2], 1), half_bent_given_a_sure_answer=round(100 * m[3], 1), right_by_share_answered=dict(zip(range(10, 101, 10), (100 * np.mean(curve, 0)).round(1).tolist())))
    print(name, json.dumps({k: v for k, v in o.items() if k not in ('taken_for', 'patterns', 'finger', 'lists')}), *[(k, {a: b for a, b in v.items() if a != 'taken_for'}) for k, v in o['lists'].items()], sep='\n  ', flush=True)
first = models[0][0]
for name, _ in models[1:]: res[name]['four_gain_over_' + first] = share(right4[name] - right4[first]); print(name, 'over', first, res[name]['four_gain_over_' + first])
res['tests'] = dict(sessions=N, readings=int(T[2].sum()), limit_sessions=len(L[2]), half_bent_readings=int(half.sum())); json.dump(res, open(out, 'w'), indent=1)
