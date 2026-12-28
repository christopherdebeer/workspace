"""What could each mix give, before training on it? The still look-up of simcap-map.py with its library drawn from each mix (28 December 2026)

  python3 devtools/simcap-mixes.py OUT.json FIRST_WEARING END_WEARING LIB=NAME:FILE_OR_DIR … TEST=NAME:FILE_OR_DIR …

The wearing is known and the hand still. A library is 60 000 hands of a mix; its answer to a reading is the estimate most of the 60 nearest hands agree with. So a library
stands for a model that has learnt that mix perfectly, but sees no movement. FILE.f32: joint paths [R,1500,19]; DIR: stored sessions; `rules`: simcap_live.movements;
`even`: every pattern alike. A `+` joins two in equal parts.
"""
import glob, importlib.util, json, os, sys
import numpy as np, torch
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import simcap_live as L
sp = importlib.util.spec_from_file_location('tests', HERE + '/simcap-tests.py'); TS = importlib.util.module_from_spec(sp); sp.loader.exec_module(TS); _pool = {}
def pool(src):
    if src in _pool: return _pool[src]
    if src == 'rules': P = L.movements(600, 1500, torch.Generator().manual_seed(11))[:, 50::10]
    elif src == 'even': r = np.random.default_rng(5); P = torch.from_numpy(np.stack([TS.hand(np.array([q // 81 % 3, q // 27 % 3, q // 9 % 3, q // 3 % 3, q % 3]), r) for q in np.arange(60000) % 243])).float()
    elif src.endswith('.f32'): P = torch.from_numpy(np.fromfile(src, '<f4').reshape(-1, 1500, 19)[:, 25::3].copy())
    else: P = torch.from_numpy(np.concatenate([np.fromfile(q[:-5] + '.Y.f32', '<f4').reshape(-1, 1500, 39)[:, 25::6, 5:24] for q in sorted(glob.glob(src + '/*-[0-9]*.json'))]).copy())
    _pool[src] = P.reshape(-1, 19); return _pool[src]
if __name__ == '__main__':
    out, a, b, *rest = sys.argv[1:]; pairs = [q.split('=', 1)[1].split(':', 1) for q in rest if q.startswith('LIB=')], [q.split('=', 1)[1].split(':', 1) for q in rest if q.startswith('TEST=')]; res = {}
    for s in range(int(a), int(b)):
        g = torch.Generator().manual_seed(7000 + s); w = L.wearings(1, g)
        for k in ('creep', 'stalls', 'metal', 'wander', 'wrist_amp', 'wrist_bias', 'gait_amp', 'turn_amp'): w[k] = w[k] * 0
        def see(P): Q = L.reach(P[None], w); X, Y, V = L.render(Q, w, g); v = V[0]; return torch.asinh(X[0, :, :3] / 30)[v], Y[0, :, :5][v].clamp(-.2, 1.2)
        take = lambda src, n: (lambda P: P[torch.randint(0, len(P), (n,), generator=g)])(pool(src)); tests = {n: see(take(src, 1000)) for n, src in pairs[1]}
        for lib, src in pairs[0]:
            parts = src.split('+'); z, f = [torch.cat(x) for x in zip(*(see(take(p, 5000)) for p in parts for _ in range(12 // len(parts))))]
            for n, (zt, ft) in tests.items():
                ok = []
                for i in range(0, len(zt), 200):
                    near = f[torch.cdist(zt[i:i + 200], z).topk(60, largest=False).indices]; agree = ((near[:, :, None] - near[:, None]).abs() < .2).all(-1).float(); m = agree[torch.arange(len(near)), agree.sum(2).argmax(1)][..., None]; ok.append((((near * m).sum(1) / m.sum(1) - ft[i:i + 200]).abs() < .2).all(1))
                res.setdefault(lib, {}).setdefault(n, []).append(round(100 * float(torch.cat(ok).float().mean()), 1))
        json.dump(res, open(out, 'w')); print(s, {k: {n: v[-1] for n, v in q.items()} for k, q in res.items()}, flush=True)
