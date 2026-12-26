"""Does a stricter loss find what the averaged one blurs? Free, CPU (2026-12-24).
feat:  python3 simcap-strict-head.py feat MODEL.pt OUT.npz DIR SPLIT       the frozen network's memory (GRU output), 5 frames a second, for shards DIR/SPLIT-*
named: python3 simcap-strict-head.py named MODEL.pt OUT.npz named-*.json   the same for the 19 named poses, every scored frame
fit:   python3 simcap-strict-head.py fit MODEL.pt OUT.json TRAIN.npz ARM SEED TEST.npz...
The output layers alone are trained again from where they stand, on new sessions. Arms: as-is (none), control (the old finger loss: squared error over the stated
variance), square (plain squared error), worst (8-norm over the five fingers, so nearly the worst one), hit (a soft count of readings with any finger off by > .2).
wide-control, wide-worst: a fresh, larger output network (1024-512), in case the old one is too small. Rule set before the first run: see the note."""
import glob, json, sys
import numpy as np, torch, torch.nn as nn
torch.set_num_threads(int(__import__('os').environ.get('OMP_NUM_THREADS', '2')))
def load(path): return torch.load(path, weights_only=True, map_location='cpu')['state']
def memory(st, X):
    h = st['head.0.weight'].shape[1]; inp = nn.Sequential(nn.Linear(10, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU()); gru = nn.GRU(128, h, num_layers=2, batch_first=True)
    inp.load_state_dict({k[4:]: v for k, v in st.items() if k.startswith('inp.')}); gru.load_state_dict({k[4:]: v for k, v in st.items() if k.startswith('gru.')})
    Z = torch.tensor(np.concatenate([X[..., :6] / 100, X[..., 6:9] / 9.81, X[..., 9:]], -1, dtype=np.float32))
    with torch.no_grad(): return gru(inp(Z))[0].numpy()
def scores(p, y):
    e = np.abs(p - y); w = e.max(1); q = (y[:, 1] < .25) & (y[:, 2] > .7) & (y[:, 3] > .7)
    r = dict(any=np.median(e), worst=np.median(w), worst90=np.percentile(w, 90), all5=(w < .2).mean(), all5_3=(w < .3).mean(), pointing=q.mean())
    if q.sum() > 50: r['index_when_pointing'] = np.median(e[q, 1])
    return {k: round(float(v), 4) for k, v in r.items()}
mode, model, out = sys.argv[1:4]; st = load(model)
if mode == 'feat':
    H, Y, W = [], [], []
    for i, f in enumerate(sorted(glob.glob(f'{sys.argv[4]}/{sys.argv[5]}-*.json'))):
        b = f[:-5]; X = np.fromfile(b + '.X.f32', '<f4').reshape(-1, 1500, 10); y = np.fromfile(b + '.Y.f32', '<f4').reshape(-1, 1500, 39)[..., :5]; v = np.fromfile(b + '.valid.u8', 'u1').reshape(-1, 1500) > 0
        k = np.zeros_like(v); k[:, 25::5] = True; k &= v; H.append(memory(st, X)[k].astype('f2')); Y.append(y[k]); W.append((np.repeat(np.arange(len(v))[:, None], 1500, 1) + i * 1000)[k])
    np.savez(out, H=np.concatenate(H), Y=np.concatenate(Y), who=np.concatenate(W))
elif mode == 'named':
    J = [json.load(open(f)) for f in sys.argv[4:]]; X = np.concatenate([np.array(j['X'], 'f4') for j in J]); R = [r for j in J for r in j['R']]
    k = np.array([[bool(q[0]) for q in r] for r in R]); np.savez(out, H=memory(st, X)[k].astype('f2'), Y=np.array([q[1:] for r in R for q in r if q[0]], 'f4'), who=np.repeat(np.arange(len(R))[:, None], X.shape[1], 1)[k], pose=np.array([q[0] for r in R for q in r if q[0]]))
else:
    T, arm, seed = np.load(sys.argv[4]), sys.argv[5], int(sys.argv[6]); torch.manual_seed(seed); H, Y = torch.tensor(T['H'].astype('f4')), torch.tensor(T['Y']); d = H.shape[1]; kind = arm.replace('wide-', '')
    net = nn.Sequential(nn.Linear(d, 1024), nn.GELU(), nn.Linear(1024, 512), nn.GELU(), nn.Linear(512, 10)) if arm.startswith('wide') else nn.Sequential(nn.Linear(d, 192), nn.GELU(), nn.Linear(192, 44))
    if not arm.startswith('wide'): net.load_state_dict({k[5:]: v for k, v in st.items() if k.startswith('head.')})
    def loss(o, y):
        e = o[:, :5] - y; lv = o[:, 5:10].clamp(-9, 3)
        if kind == 'control': return .5 * (lv + e ** 2 / lv.exp()).sum(1).mean()
        if kind == 'square': return (e ** 2).mean()
        w = ((e.abs() + 1e-4) ** 8).sum(1) ** .125
        return w.mean() if kind == 'worst' else torch.sigmoid((w - .2) / .07).mean()
    if arm != 'as-is':
        EP, B = 10, 2048; n = len(H); opt = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=1e-4); sc = torch.optim.lr_scheduler.OneCycleLR(opt, 1e-3, total_steps=EP * (n // B))
        for ep in range(EP):
            for i in torch.randperm(n)[:n // B * B].split(B): l = loss(net(H[i]), Y[i]); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); sc.step()
    r = {}
    for f in sys.argv[7:]:
        D = np.load(f)
        with torch.no_grad(): p = net(torch.tensor(D['H'].astype('f4')))[:, :5].numpy()
        k = f.split('/')[-1][:-4]; r[k] = scores(p, D['Y'])
        if 'pose' in D: r[k]['poses'] = {q: round(float(np.median(np.abs(p - D['Y'])[D['pose'] == q].max(1))), 2) for q in np.unique(D['pose'])}
    json.dump(r, open(out, 'w')); print(arm, seed, json.dumps({k: {a: b for a, b in v.items() if a != 'poses'} for k, v in r.items()}), flush=True)
