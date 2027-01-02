"""What a trained model takes from its sensors, from a session's opening, and what it knows about how it is worn. Free: runs on a CPU. (Astra's review, 28 December 2026)

  python3 devtools/simcap-dependence.py sensors MODEL.pt TEST_DIR…           each sensor's stream from another session, held still, or shuffled in time
  python3 devtools/simcap-dependence.py openings PATHS.f32 ENDS.json OUT      the same recorded paths with other first 8 s: OUT-flat, -still, -curls, -careless.f32
  python3 devtools/simcap-dependence.py memory MODEL.pt OUT.json [N=400]      a straight-line read-out from the model's memory to the true wearing

TEST_DIR is made by simcap-seqbench-gen.mjs. ENDS.json is {"people": [one per path], "ends": {person: [flat hand, fist]}}, each 19 joint angles. Make the sessions of every
opening with the same first seed, so the wearings stay the same, and score them all over the same seconds.
"""
import importlib.util, json, os, sys
import numpy as np, torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
def load(f): s = importlib.util.spec_from_file_location(f[:-3].replace('-', '_'), f'{HERE}/{f}'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
ease = lambda t: t ** 3 * (10 - 15 * t + 6 * t * t)

def streams(X, seed=7):
    """name -> readings with one sensor's stream replaced; and which session the swapped stream came from"""
    r = np.random.default_rng(seed); n, T, _ = X.shape; other = np.roll(np.arange(n), n // 2 + 1); still = np.repeat(np.median(X, 1, keepdims=True), T, 1); still[..., 9] = 0; still[..., 3:6] = 0
    mixed = np.stack([x[r.permutation(T)] for x in X]); out = {'as it is': X}
    for name, c in (('magnetometer', [0, 1, 2, 9]), ('motion sensor', [3, 4, 5, 6, 7, 8])):
        for how, Z in (('from another session', X[other]), ('held still', still), ('shuffled', mixed)): A = X.copy(); A[..., c] = Z[..., c]; out[f'{name} {how}'] = A
    return out, other

def opening(kind, path, flat, fist):
    """the path with its first 8 s replaced; the rest is untouched"""
    P, b = path.copy(), path[200].copy()
    for k in range(200):
        z = k / 25
        if kind == 'still': P[k] = b; continue
        if kind == 'flat': x = flat if z < 2 else flat + (fist - flat) * ease((z - 2) / .7) if z < 2.7 else fist if z < 4.7 else fist + (flat - fist) * ease((z - 4.7) / .7) if z < 5.4 else flat
        else:
            x = np.array(flat, float)
            for i in range(5):                                  # finger i goes down 1 + 1.1 i seconds in: .3 s down, .4 s held, .3 s up
                u = z - 1 - 1.1 * i; h = 0 if u < 0 or u > 1 else ease(u / .3) if u < .3 else 1 if u < .7 else 1 - ease((u - .7) / .3); j = slice(0, 3) if i == 0 else slice(4 * i - 1, 4 * i + 2); x[j] = flat[j] + (fist[j] - flat[j]) * h
        P[k] = x if z < 7 else flat + (b - flat) * ease(z - 7)
    return P

def careless(flat, fist, r):
    """a person's flat hand and fist, not quite done: knuckle and middle joints stop up to 20 degrees short of flat and 25 short of the fist"""
    a, b = np.array(flat, float), np.array(fist, float)
    for o in range(3, 19, 4): a[o:o + 2] += r.uniform(0, 20, 2); b[o:o + 2] -= r.uniform(0, 25, 2); b[o + 2] = b[o + 1] * .65
    return a, b

def explained(H, Y, folds=4, lam=(300, 1500, 7000)):
    """share of each target's variation a ridge line from H explains on rows it was not fitted on"""
    X = (H - H.mean(0)) / (H.std(0) + 1e-6); Y = (Y - Y.mean(0)) / Y.std(0); f = np.arange(len(X)) % folds; P = np.zeros((len(lam),) + Y.shape)
    for k in range(folds):
        t = f != k; w, U = np.linalg.eigh(X[t].T @ X[t]); B = U.T @ (X[t].T @ Y[t])
        for i, l in enumerate(lam): P[i][~t] = X[~t] @ U @ (B / (w[:, None].clip(0) + l))
    return (1 - ((P - Y) ** 2).mean(1)).max(0)

def memory(path, n, seed=90001, at=(2, 5, 10, 20, 30)):
    import simcap_live as L
    st = torch.load(path, map_location='cpu', weights_only=True)['state']; h = st['head.0.weight'].shape[1]; part = lambda m, k: (m.load_state_dict({a[len(k):]: b for a, b in st.items() if a.startswith(k)}), m)[1]
    inp = part(nn.Sequential(nn.Linear(10, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU()), 'inp.'); gru = part(nn.GRU(128, h, num_layers=2, batch_first=True), 'gru.'); g = torch.Generator().manual_seed(seed)
    with torch.no_grad():
        P = L.movements(n, 750, g); w = L.wearings(n, g); P = L.reach(P, w); X = torch.cat([L.render(P[a:a + 64], {q: (v[a:a + 64] if q != 'imu' else v) for q, v in w.items()}, g)[0] for a in range(0, n, 64)])
        Z = torch.cat([X[..., :6] / 100, X[..., 6:9] / 9.81, X[..., 9:]], -1); s, a, H = None, 0, []
        for t in at: _, s = gru(inp(Z[:, a:t * 25]), s); a = t * 25; H.append(torch.cat([s[0], s[1]], -1).numpy().astype(float))
    return {k: [round(float(explained(q, w[k].reshape(n, -1).numpy().astype(float)).mean()), 3) for q in H] for k in ('clock', 'tilt', 'slide', 'radius', 'centre', 'palm')}

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]
    if what == 'sensors':
        R, E = load('simcap-review.py'), load('simcap-setup-eval.py'); share = lambda P, Y, V: round(100 * float((np.abs(P - Y).max(2) < .2)[V].mean()), 1)
        for d in a[1:]:
            X, Y, V = R.arrays(d)[:3]; S, o = streams(X)
            for name, A in S.items():
                P = np.concatenate([E.predict(a[0], A[i:i + 32])[0] for i in range(0, len(A), 32)]); print(os.path.basename(d), '|', name, share(P, Y, V), *(('and against the other session\'s hand', share(P, Y[o], V[o])) if name == 'magnetometer from another session' else ()), flush=True)
    elif what == 'openings':
        j = json.load(open(a[1])); P = np.fromfile(a[0], '<f4').reshape(-1, 1500, 19)
        for k in ('flat', 'still', 'curls'): np.stack([opening(k, p, *np.array(j['ends'][str(w)])) for p, w in zip(P, j['people'])]).astype('<f4').tofile(f'{a[2]}-{k}.f32')
        r = np.random.default_rng(3); np.stack([opening('flat', p, *careless(*j['ends'][str(w)], r)) for p, w in zip(P, j['people'])]).astype('<f4').tofile(f'{a[2]}-careless.f32')
    else: r = memory(a[0], int(a[2]) if len(a) > 2 else 400); json.dump(r, open(a[1], 'w')); print(r)
