"""Is a new model ahead of an old one? The same sessions for each, compared session by session (2026-12-27; the rule of bet 15, both steps).
python3 devtools/simcap-paired.py OUT.json DATA_STEM NAME=seed1.pt,seed2.pt NAME=... [--wide]
DATA_STEM: files of simcap-history-data.mjs, such as hist/named-place (each DATA_STEM-<seed>.json is read). With --wide: test files of simcap-seqbench-gen.mjs, 20 sessions
of 60 s each, of which only the deliberate hands are scored, from 1 s on.
Gives the share of readings with all five fingers within .1 to .4, each model's gain over every one named before it with a 95 % interval over sessions, how far out the worst
finger is, and the same shares by how many of index to little are bent part-way (between .15 and 1), where the interval is for the last model against the first."""
import glob, importlib.util, json, os, sys
import numpy as np
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('ev', f'{HERE}/simcap-setup-eval.py'); EV = importlib.util.module_from_spec(spec); spec.loader.exec_module(EV)
wide = '--wide' in sys.argv; out, stem, *models = [a for a in sys.argv[1:] if a != '--wide']; models = [a.split('=') for a in models]; parts = []; rng = np.random.default_rng(3)
for f in sorted(glob.glob(f'{stem}-[0-9]*.json')):
    s = f[:-5]; ses = json.load(open(f))['sessions']; n = len(ses); r = lambda e, t: np.fromfile(f'{s}.{e}', t).reshape(n, -1)
    if wide:
        k = np.array([x['family'] == 'wide' for x in ses]); V = r('valid.u8', 'u1').reshape(n, 1500, -1)[..., 0] > 0; V[:, :25] = False
        parts.append((r('X.f32', '<f4').reshape(n, 1500, 10)[k], r('Y.f32', '<f4').reshape(n, 1500, 39)[k][..., :5], V[k]))
    else:
        V = r('score.u8', 'u1') > 0; parts.append((r('X.f32', '<f4').reshape(n, V.shape[1], 10), r('Y.f32', '<f4').reshape(n, V.shape[1], 5), V))
X, Y, V = [np.concatenate(v) for v in zip(*parts)]; N = len(Y); ix = rng.integers(0, N, (4000, N)); names = [m[0] for m in models]
W = {b: [np.abs(EV.predict(p, X)[0] - Y).max(2) for p in ps.split(',')] for b, ps in models}
gain = lambda d: [round(float(100 * np.nanmean(d)), 1), (100 * np.nanpercentile(np.nanmean(d[ix], 1), [2.5, 97.5])).round(1).tolist()]
o = dict(sessions=N, readings=int(V.sum()), within={}, worst={b: dict(median=round(float(np.mean([np.median(w[V]) for w in W[b]])), 3), p90=round(float(np.mean([np.percentile(w[V], 90) for w in W[b]])), 3)) for b in names}, part_bent={})
for L in (.1, .15, .2, .25, .3, .4):
    A = {b: np.mean([[(w[j][V[j]] < L).mean() if V[j].any() else np.nan for j in range(N)] for w in W[b]], 0) for b in names}
    o['within'][L] = {**{b: round(float(100 * np.nanmean(A[b])), 1) for b in names}, **{f'{b} over {a}': gain(A[b] - A[a]) for i, b in enumerate(names) for a in names[:i]}}
part = ((Y[..., 1:] > .15) & (Y[..., 1:] < 1)).sum(2)
for c in range(5):
    u = V & (part == c); m = u.sum(1)
    if not m.sum(): continue
    q = {b: np.mean([((w < .2) & u).sum(1) for w in W[b]], 0) for b in names}; t = np.maximum(m[ix].sum(1), 1)
    o['part_bent'][c] = dict(share=round(float(100 * m.sum() / V.sum()), 1), **{b: round(float(100 * q[b].sum() / m.sum()), 1) for b in names}, interval=np.percentile(100 * (q[names[-1]] - q[names[0]])[ix].sum(1) / t, [2.5, 97.5]).round(1).tolist())
json.dump(o, open(out, 'w'), indent=1); print(json.dumps(dict(within_2=o['within'][.2], worst=o['worst'], part_bent=o['part_bent'])))
