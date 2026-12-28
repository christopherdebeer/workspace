"""The map: for each of the 243 patterns, how often can one still reading tell the whole hand? (27 December 2026)

  python3 devtools/simcap-map.py OUT.json FIRST_WEARING END_WEARING [LIBRARY=80000] [TESTS=8]

For each wearing (known exactly, the hand still) a library of hands spread evenly over the patterns is drawn and read by the simulated sensor. For a test hand, the 60 library
hands with the nearest readings are what it could have been; the answer is the estimate with most of them within .2 on all five fingers, the best that can be done for the
strict score. TESTS hands a pattern. As simcap-ceiling.mjs, but with every pattern equally likely and simcap_live.py's fast simulator.
"""
import importlib.util, json, os, sys
import numpy as np, torch
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import simcap_live as L
sp = importlib.util.spec_from_file_location('tests', HERE + '/simcap-tests.py'); TS = importlib.util.module_from_spec(sp); sp.loader.exec_module(TS)
if __name__ == '__main__':
    out, a, b = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); M = int(sys.argv[4]) if len(sys.argv) > 4 else 80000; K = int(sys.argv[5]) if len(sys.argv) > 5 else 8; T = 1000; hit, n, sure = np.zeros(243), np.zeros(243), np.zeros(243); level = lambda y: (y > .25).astype(int) + (y > .75)
    for s in range(a, b):
        g = torch.Generator().manual_seed(7000 + s); r = np.random.default_rng(7000 + s); w = L.wearings(1, g); w['creep'] *= 0; w['stalls'] *= 0; w['metal'] *= 0; w['wander'] *= 0
        for k in ('wrist_amp', 'wrist_bias', 'gait_amp', 'turn_amp'): w[k] = w[k] * 0
        def see(P): Q = L.reach(P, w); X, Y, V = L.render(Q, w, g); v = V[0]; return torch.asinh(X[0, :, :3] / 30)[v], Y[0, :, :5][v]
        def draw(count): c = np.arange(count) % 243; H = np.stack([TS.hand(np.array([q // 81 % 3, q // 27 % 3, q // 9 % 3, q // 3 % 3, q % 3]), r) for q in c]); return torch.from_numpy(H).float()[None]
        z, f = [torch.cat(x) for x in zip(*(see(draw(243 * 20)) for _ in range(M // 4860)))]; zt, ft = see(draw(243 * K)); f = f.clamp(-.2, 1.2)
        for i in range(0, len(zt), 200):
            near = f[torch.cdist(zt[i:i + 200], z).topk(60, largest=False).indices]; agree = ((near[:, :, None] - near[:, None]).abs() < .2).all(-1).float(); best = agree.sum(2).argmax(1); m = agree[torch.arange(len(near)), best][..., None]
            e = (near * m).sum(1) / m.sum(1); ok = ((e - ft[i:i + 200].clamp(-.2, 1.2)).abs() < .2).all(1).numpy(); p = (level(ft[i:i + 200].numpy()) * [81, 27, 9, 3, 1]).sum(1); np.add.at(hit, p, ok); np.add.at(n, p, 1); np.add.at(sure, p, m.mean((1, 2)).numpy())
        print(s, round(100 * hit.sum() / n.sum(), 1), flush=True)
    json.dump(dict(hit=hit.tolist(), n=n.tolist(), sure=sure.tolist(), wearings=b - a, library=M), open(out, 'w'))
