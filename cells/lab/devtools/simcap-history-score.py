"""Every model there has been, on the same sessions: the average finger, the worst finger, and how often all five are right (2026-12-26).
python3 devtools/simcap-history-score.py OUT.json DATA_DIR LABEL=model.pt[,model.pt] ...     (DATA_DIR: TEST-<seed>.* from simcap-history-data.mjs)
`one`: share of single fingers within .2. `all5`: all five within .2 at once, which is the same as the worst finger within .2."""
import glob, importlib.util, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('ev', f'{HERE}/simcap-setup-eval.py'); EV = importlib.util.module_from_spec(spec); spec.loader.exec_module(EV)
out, root = sys.argv[1:3]; models = [a.split('=') for a in sys.argv[3:]]; res = {}
def read(test):
    P = []
    for f in sorted(glob.glob(f'{root}/{test}-[0-9]*.json')):
        s = f[:-5]; m = json.load(open(f)); n = len(m['sessions']); r = lambda e, t: np.fromfile(f'{s}.{e}', t).reshape(n, -1)
        V = r('score.u8', 'u1') > 0; P.append((r('X.f32', '<f4').reshape(n, V.shape[1], 10), r('Y.f32', '<f4').reshape(n, V.shape[1], 5), V, r('C.f32', '<f4')))
    return [np.concatenate(v) for v in zip(*P)]
def stats(mu, Y, V):
    e = np.abs(mu - Y)[V]; w = e.max(1); return dict(any=np.median(e), one=(e < .2).mean(), worst=np.median(w), all5=(w < .2).mean())
for t in sorted({os.path.basename(f).rsplit('-', 1)[0] for f in glob.glob(f'{root}/*.json')}):
    X, Y, V, C = read(t); rng = np.random.default_rng(1); n = len(Y); res[t] = {'sessions': n, 'readings': int(V.sum()), 'guess': {k: round(float(v), 4) for k, v in stats(np.broadcast_to(np.median(Y[V], 0), Y.shape), Y, V).items()}}
    for label, ps in models:
        mus = [EV.predict(p, X, C)[0] for p in ps.split(',')]; S = [stats(m, Y, V) for m in mus]
        per = np.array([[(np.abs(m[i] - Y[i])[V[i]].max(1) < .2).sum() for i in range(n)] for m in mus]).mean(0); c = V.sum(1); ix = rng.integers(0, n, (4000, n))
        res[t][label] = {**{k: round(float(np.mean([s[k] for s in S])), 4) for k in S[0]}, 'models': [round(float(s['all5']), 3) for s in S], 'ci': np.percentile(per[ix].sum(1) / c[ix].sum(1), [2.5, 97.5]).round(3).tolist()}
        print(t, label, res[t][label], flush=True)
json.dump(res, open(out, 'w'), indent=1)
