"""Train a small MLP per polarity on static-gen.mjs's readings and compare on held-out rigs. numpy only.
OPENBLAS_NUM_THREADS=1 python3 -I static-train.py DIR GEOMETRY TURN OUT.json"""
import json, sys
import numpy as np

def mlp(X, Y, Xt, seed, epochs=30, hidden=128, batch=1024):
    r = np.random.default_rng(seed); s = [X.shape[1], hidden, hidden, Y.shape[1]]
    p = [r.normal(0, 1 / np.sqrt(a), (a, b)).astype('f4') for a, b in zip(s, s[1:])] + [np.zeros(b, 'f4') for b in s[1:]]
    m = [0 * a for a in p]; v = [0 * a for a in p]; t = 0; n = len(X); steps = epochs * (n // batch)
    def forward(x):
        a = [x]
        for i in range(3):
            x = x @ p[i] + p[3 + i]; x = np.tanh(x) if i < 2 else x; a.append(x)
        return a
    for _ in range(epochs):
        o = r.permutation(n)
        for k in range(0, n - batch + 1, batch):
            i = o[k:k + batch]; a = forward(X[i]); e = a[3] - Y[i]
            d = np.clip(e / .02, -1, 1) / batch; g = [None] * 6   # smoothed absolute error
            for l in (2, 1, 0):
                g[l] = a[l].T @ d; g[3 + l] = d.sum(0)
                if l: d = (d @ p[l].T) * (1 - a[l] ** 2)
            t += 1; lr = float(3e-3 * (1 + np.cos(np.pi * t / steps)))
            for j in range(6):
                m[j] = .9 * m[j] + .1 * g[j]; v[j] = .999 * v[j] + .001 * g[j] ** 2
                p[j] -= lr * (m[j] / (1 - .9 ** t)) / (np.sqrt(v[j] / (1 - .999 ** t)) + 1e-8)
    return forward(Xt)[3]

DIR, geometry, turn, OUT = sys.argv[1:5]; errs, out = {}, dict(geometry=geometry, turnDeg=float(turn))
for pol in ('aligned', 'current'):
    d = json.load(open(f'{DIR}/{geometry}-{turn}-{pol}.json'))
    X = np.array(d['X'], 'f4').reshape(-1, 3); Y = np.array(d['Y'], 'f4').reshape(-1, 5); T = np.array(d['T']) == 1
    n = np.linalg.norm(X, axis=1, keepdims=True); F = np.hstack([X / n, np.log(n), np.arcsinh(X / 100)])
    F = (F - F[~T].mean(0)) / F[~T].std(0)
    E = [np.abs(mlp(F[~T], Y[~T], F[T], s) - Y[T]) for s in range(2)]; errs[pol] = np.mean(E, 0).reshape(300, -1)
    out[pol] = dict(medianPerSeed=[round(float(np.median(e)), 4) for e in E], p90=round(float(np.quantile(E[0], .9)), 4),
                    perFingerMedian=[round(float(x), 4) for x in np.median(E[0], 0)])
    out['constantMedian'] = round(float(np.median(np.abs(Y[T] - np.median(Y[~T], 0)))), 4)
D = np.median(errs['aligned'], 1) - np.median(errs['current'], 1); r = np.random.default_rng(0)
boot = [D[r.integers(0, len(D), len(D))].mean() for _ in range(2000)]
out['alignedMinusCurrent'] = [round(float(x), 4) for x in (D.mean(), *np.quantile(boot, [.025, .975]))]   # per rig, 95 % rig bootstrap
json.dump(out, open(OUT, 'w')); print(json.dumps(out))
