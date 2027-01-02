"""Train on hands made on the fly, on a processor: a small pilot (28 December 2026; the general-model plan has its rules).

  [SIMCAP_EVEN=.5] python3 devtools/simcap-live-pilot.py MODEL.pt OUT_DIR SEED [STEPS=600] [LR=3e-4]

Goes on from a stored model (inputs, network and loss as simcap-seqbench-train.py in bet 15: bend + half shape + .3 steadiness + 15 whole hand). Every step draws 24 new
half-minutes from simcap_live.py, half from the open start and half from later on; none is seen twice, so the training loss is itself a score on new hands. Writes
OUT_DIR/step-NNN/aligned-1s-seedS-still.pt every 100 steps and OUT_DIR/log-seedS.json.
SIMCAP_EVEN: the share of each batch that plays every hand evenly (simcap-tests.py) instead of the overlapping rules.
SIMCAP_THIRDS=1: a third overlapping rules, a third every hand evenly, a third deliberate hands.
"""
import importlib.util, json, math, os, sys, time
import torch, torch.nn as nn
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import simcap_live as L
EVEN, THIRDS = float(os.environ.get('SIMCAP_EVEN', '0')), bool(os.environ.get('SIMCAP_THIRDS')); sp = importlib.util.spec_from_file_location('tests', os.path.dirname(os.path.abspath(__file__)) + '/simcap-tests.py'); TS = importlib.util.module_from_spec(sp); sp.loader.exec_module(TS)
class Net(nn.Module):
    def __init__(s, hidden, sees=10):
        super().__init__(); s.inp = nn.Sequential(nn.Linear(sees, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU()); s.gru = nn.GRU(128, hidden, num_layers=2, batch_first=True); s.head = nn.Sequential(nn.Linear(hidden, 192), nn.GELU(), nn.Linear(192, 44))
    def forward(s, x): o = s.head(s.gru(s.inp(x))[0]); return o[..., :5], o[..., 5:10].clamp(-9, 3), o[..., 10:29], o[..., 29:44]
SCALE = torch.tensor([100.] * 6 + [9.81] * 3 + [1.])
def hands(n, g, T=750, later=50):
    """n half-minutes: inputs, targets, scored; the second half of them begin `later` readings in"""
    P = L.movements(n, T + later, g); e = torch.arange(n) % 3 == 0 if THIRDS else torch.arange(n) % 2 == 0 if EVEN == .5 else torch.arange(n) < round(EVEN * n)                # even places, so both halves have them
    if EVEN or THIRDS: P[e] = torch.from_numpy(TS.every(int(e.sum()), 10 ** 6 + int(torch.randint(10 ** 9, (1,), generator=g)))[:, :T + later]).to(P)
    if THIRDS: d = torch.arange(n) % 3 == 1; P[d] = L.deliberate(int(d.sum()), T + later, g)
    w = L.wearings(n, g); X, Y, V = L.render(L.reach(P, w), w, g); at = torch.arange(n) >= n // 2; cut = lambda a: torch.where(at.view(-1, *[1] * (a.dim() - 1)), a[:, later:], a[:, :T]); return cut(X) / SCALE, cut(Y), cut(V).float()
def loss(net, x, y, v, stats, numbers=True):
    jm, js, tm, ts = stats; mu, lv, jo, ti = net(x); n = v.sum(); yj, yt, yf = (y[..., 5:24] - jm) / js, (y[..., 24:39] - tm) / ts, y[..., :5]; mean = lambda a: (a * v).sum() / n
    bend = mean((.5 * (lv + (yf - mu) ** 2 / lv.exp())).sum(-1)); shape = mean(.5 * (((jo - yj) ** 2).mean(-1) + ((ti - yt) ** 2).mean(-1))); worst = (((mu - yf).abs() + 1e-4) ** 8).sum(-1) ** .125; whole = mean(torch.sigmoid((worst - .2) / .07)); steady = 0
    for d in (5, 25):
        w = v[:, d:] * v[:, :-d]; c = lambda a, b: (((a[:, d:] - a[:, :-d]) - (b[:, d:] - b[:, :-d])) ** 2).mean(-1); steady = steady + ((c(mu, yf) / .01 + c(jo, yj) + c(ti, yt)) * w).sum() / w.sum()
    part = dict(bend=bend, shape=shape, whole=whole, steady=steady, all5=mean((((mu - yf).abs().amax(-1)) < .2).float())); return bend + shape + 15 * whole + .3 * steady, {k: float(q) if numbers else q.detach() for k, q in part.items()}
if __name__ == '__main__':
    src, out, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]); steps = int(sys.argv[4]) if len(sys.argv) > 4 else 600; lr = float(sys.argv[5]) if len(sys.argv) > 5 else 3e-4
    d = torch.load(src, map_location='cpu', weights_only=False); net = Net(d['state']['gru.weight_hh_l0'].shape[1]); net.load_state_dict(d['state']); stats = [torch.tensor(q) for q in d['stats']]; opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=1e-4); g = torch.Generator().manual_seed(50000 + seed); log = []; t0 = time.time()
    for k in range(steps):
        for q in opt.param_groups: q['lr'] = lr * min(1, (k + 1) / 30) * .5 * (1 + math.cos(math.pi * k / steps))
        x, y, v = hands(24, g); l, part = loss(net, x, y, v, stats); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); log.append(dict(step=k + 1, loss=round(float(l), 4), **{a: round(b, 4) for a, b in part.items()}))
        if (k + 1) % 20 == 0: print(k + 1, round(time.time() - t0), 's', {a: round(sum(q[a] for q in log[-20:]) / 20, 3) for a in ('loss', 'all5')}, flush=True); json.dump(log, open(f'{out}/log-seed{seed}.json', 'w'))
        if (k + 1) % 100 == 0: f = f'{out}/step-{k + 1:03d}'; os.makedirs(f, exist_ok=True); torch.save(dict(state=net.state_dict(), stats=d['stats']), f'{f}/aligned-1s-seed{seed}-still.pt')
