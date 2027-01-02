"""Our usual kind of network on the ladder's moving rungs (30 December 2026; the rules are in static/simcap/2026-12-29-ladder-v1.md). A processor is enough.

  python3 devtools/simcap-ladder-net.py setups OUT.pt SEED [N=5000] [SPREAD=1] [SENSORS=1]     set-ups to practise on: hand, rings and puck drawn as in training, SPREAD times as far from the usual one
  python3 devtools/simcap-ladder-net.py train OUTDIR known|unknown|told FREE SEED [STEPS=2400] [SETUPS.pt ...]
  python3 devtools/simcap-ladder-net.py score OUT.json MODEL.pt [SETUPS.pt]            by the second, on new sessions; and, for 'known', on the very sessions the tracker was scored on

known: one set-up for all. unknown: every session has its own, the same all through, and nobody says which. told: the same, but the network is given it.
Two sensors: the second is a chip 24.5 mm from the puck's, under the little-finger side, fixed to it, so it moves and turns with the puck.
The world is simcap-ladder.py's: nothing but the fingers moves, their fields add up, noise .5 uT. The network is bet 16's (two layers of memory, causal, the same bend and whole-hand loss), with the magnets only,
smaller, and reading a fifth of a second at a time, to fit this machine.
"""
import importlib.util, json, os, sys, time
import numpy as np, torch
from torch import nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; s = importlib.util.spec_from_file_location('ladder', f'{HERE}/simcap-ladder.py'); D = importlib.util.module_from_spec(s); s.loader.exec_module(D); L = D.L
KNOTS, EACH, NOISE, STILL = 41, 5, .5, dict(turn=0, tilt=0, slide=0, creep=0, fingers=0, wide=0, thick=0, digit=0, bone=0, fan=0, place_mm=0, place_turn=0, place_tilt=0, lift=0, palm=(1, 1), radius=(9, 0)); SECOND = torch.tensor([.024, -.005, 0.])      # m, from the puck's sensor in the usual set-up

def moves(n, T, free, g, start='open'):
    """simcap-ladder.py's movement, all sessions at once: bends [n,T,5]"""
    K = int(T / L.HZ / .55) + 2; r = lambda *s: torch.rand(n, 5, *s, generator=g); long, rest, to = .25 * 4 ** r(K), .3 * (2.5 / .3) ** r(K), r(K); at = .3 + 2.2 * r(1) + torch.cat([torch.zeros(n, 5, 1), (long + rest).cumsum(2)[..., :-1]], 2)
    t = (torch.arange(T) / L.HZ).expand(n, 5, T).contiguous(); k = torch.searchsorted(at, t, right=True) - 1; was = torch.cat([torch.zeros(n, 5, 1), to[..., :-1]], 2); i = k.clamp(min=0); a, b = was.gather(2, i), to.gather(2, i); u = L.ease(((t - at.gather(2, i)) / long.gather(2, i)).clamp(0, 1))
    x = torch.where(k >= 0, a + (b - a) * u, torch.zeros(())).transpose(1, 2); on = torch.zeros(5, dtype=torch.bool); on[list(free)] = True; return torch.where(on, x, torch.full((), .5))

def ranges(spread):
    """today's training ranges of hand, rings and puck, drawn in towards the usual set-up"""
    q = dict(STILL)
    for k in q: v = L.RANGES[k]; q[k] = (1 + (v[0] - 1) * spread, 1 + (v[1] - 1) * spread) if k == 'palm' else (v[0], v[1] * spread) if k == 'radius' else v * spread
    q['creep'] = 0; return q

def sites(w):
    """where the two sensors are, [n,3] each: one stiff piece"""
    usual = L.wearings(1, torch.Generator().manual_seed(0), ranges=ranges(0.))['D'][0]; return w['centre'], w['centre'] + L.mv(w['D'].transpose(1, 2), usual @ SECOND)

def setups(n, seed, spread=1., sensors=1, at_once=32):
    """[n,5,KNOTS,3 a sensor] what each finger adds as it bends, and [n,3 a sensor] the middle hand's reading, as the puck feels them"""
    g = torch.Generator().manual_seed(seed); x = torch.linspace(0, 1, KNOTS); b = torch.full((5, KNOTS, 5), .5); b[range(5), :, range(5)] = x; P = torch.cat([D.hand(b.view(-1, 5)), D.hand(torch.full((1, 5), .5))]); T, M = [], []
    for a in range(0, n, at_once):
        m = min(at_once, n - a); w = L.wearings(m, g, ranges=ranges(spread)); w = L.finish(w) if 'len' not in w else w; q = len(P); R = L.rings(P.expand(m, q, 19), w, w['slide'][:, None].expand(m, q, 5))[2]; F = torch.cat([L.mv(w['D'][:, None], L.field(R, c[:, None].expand(m, q, 3))) for c in sites(w)[:sensors]], -1); T.append((F[:, :-1] - F[:, -1:]).view(m, 5, KNOTS, 3 * sensors)); M.append(F[:, -1])
    return torch.cat(T), torch.cat(M)

def one():
    """the known set-up is the ladder's own table"""
    tab, mid, _ = D.tables(); return tab[0][None, :, ::(D.LEVELS - 1) // (KNOTS - 1)], mid[:1]

def readings(tab, mid, b, g):
    """[n,T,3 a sensor] of bends [n,T,5], a set-up a session"""
    K = tab.shape[2]; p = b.clamp(0, 1).transpose(1, 2) * (K - 1); i = p.floor().long().clamp(max=K - 2); f = (p - i)[..., None]; t = tab.expand(len(b), -1, -1, -1); at = lambda j: t.gather(2, j[..., None].expand(-1, -1, -1, tab.shape[-1])); z = (at(i) * (1 - f) + at(i + 1) * f).sum(1) + mid[:, None]; return z + NOISE * torch.randn(z.shape, generator=g)

class Net(nn.Module):
    def __init__(s, hidden=256, told=0, sees=3):
        super().__init__(); s.inp = nn.Sequential(nn.Linear(3 * sees * EACH, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU()); s.told = nn.Sequential(nn.Linear(told, 256), nn.GELU(), nn.Linear(256, 128)) if told else None; s.gru = nn.GRU(256 if told else 128, hidden, num_layers=2, batch_first=True)
        s.head = nn.Sequential(nn.Linear(hidden + (128 if told else 0), 192), nn.GELU(), nn.Linear(192, 10)); s.register_buffer('mean', torch.zeros(sees)); s.register_buffer('sd', torch.ones(sees))
    def forward(s, z, tab=None, mid=None):
        d = z - s.mean; x = torch.cat([d / s.sd, torch.asinh(d / 3) / 3, torch.asinh(d / 30) / 3], -1); x = s.inp(x.unflatten(1, (-1, EACH)).flatten(2))
        if s.told: c = s.told(torch.cat([torch.asinh(tab[:, :, ::5].flatten(1) / 30) / 3, (mid - s.mean) / s.sd], 1))[:, None].expand(-1, x.shape[1], -1); x = torch.cat([x, c], 2)
        o = s.gru(x)[0]; o = s.head(torch.cat([o, c], 2) if s.told else o); return o[..., :5], o[..., 5:].clamp(-9, 3)

def loss(o, y, on):
    """bet 16's two main parts: each free finger's bend with its own doubt, and 15 times the whole hand"""
    mu, lv = o; e = (mu - y) * on; worst = ((e.abs() + 1e-4) ** 8).sum(-1) ** .125; return ((.5 * (lv + e ** 2 / lv.exp())) * on).sum(-1).mean() + 15 * torch.sigmoid((worst - .2) / .07).mean()

right = lambda o, y, on: ((((o[0] - y).abs() < .2) | (on == 0)).all(-1)).float()

def session(n, T, free, g, S, kind):
    tab, mid = S; i = torch.zeros(n, dtype=torch.long) if len(tab) == 1 else torch.randint(len(tab), (n,), generator=g); b = moves(n, T, free, g); z = readings(tab[i], mid[i], b, g); return z, b[:, EACH - 1::EACH], (tab[i], mid[i]) if kind == 'told' else ()

def train(out, kind, free, seed, steps=2400, *files, hidden=256, batch=64, T=500, lr=2e-3):
    os.makedirs(out, exist_ok=True); name = f'{out}/{kind}-{free}-seed{seed}'; F = D.ORDER[free - 1]; on = torch.zeros(5); on[list(F)] = 1; S = one() if kind == 'known' else [torch.cat(v) for v in zip(*(torch.load(f) for f in files))]
    keep = len(S[0]) - 500 if kind != 'known' else 1; P, V = ([v[:keep] for v in S], [v[keep:] for v in S]) if kind != 'known' else (S, S); torch.manual_seed(seed); g = torch.Generator().manual_seed(1000 + seed); sees = S[0].shape[-1]; net = Net(hidden, 46 * sees if kind == 'told' else 0, sees)
    z = session(400, T, F, g, P, kind)[0]; net.mean[:], net.sd[:] = z.mean((0, 1)), z.std((0, 1)); opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=1e-4); sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=.1); val = session(300, T, F, torch.Generator().manual_seed(9), V, kind); log, run, t0 = [], [], time.time()
    for k in range(steps + 1):
        if k % (steps // 12) == 0:
            with torch.no_grad(): o = net(val[0], *val[2]); r = right(o, val[1], on); log.append(dict(step=k, train=round(float(np.mean(run)), 3) if run else None, val=round(float(loss(o, val[1], on)), 3), score=round(100 * float(r[:, 50:].mean()), 1), seconds=round(time.time() - t0))); run = []; print(name.split('/')[-1], log[-1], flush=True); json.dump(log, open(name + '.json', 'w'))
            torch.save(dict(state=net.state_dict(), kind=kind, free=free, seed=seed, step=k, hidden=hidden, sees=sees, opt=opt.state_dict() if k in (steps // 2, steps) else None), f'{name}-step{k:05d}.pt')
        if k == steps: break
        z, y, more = session(batch, T, F, g, P, kind); l = loss(net(z, *more), y, on); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); sched.step(); run.append(float(l))
    return log

def load(path): d = torch.load(path, weights_only=False); sees = d.get('sees', 3); net = Net(d['hidden'], 46 * sees if d['kind'] == 'told' else 0, sees); net.load_state_dict(d['state']); return net.eval(), d

def score(path, *files, n=600, T=1000):
    """by the second, 40 s sessions: the first 20 s are as long as practice was"""
    net, d = load(path); F = D.ORDER[d['free'] - 1]; on = torch.zeros(5); on[list(F)] = 1; S = one() if d['kind'] == 'known' else [v[-500:] for v in torch.load(files[0])]; out = dict(model=os.path.basename(path)); sec = L.HZ // EACH if isinstance(L.HZ, int) else int(L.HZ / EACH)
    with torch.no_grad():
        z, y, more = session(n, T, F, torch.Generator().manual_seed(77), S, d['kind']); o = net(z, *more); r = right(o, y, on)[:, sec - 1::sec]; e = ((o[0] - y).abs() < .2).float()[:, sec - 1::sec]; pc = lambda v: round(100 * float(v), 1)
        out.update(from_11_to_20=pc(r[:, 10:20].mean()), from_31_to_40=pc(r[:, 30:40].mean()), sure=round(100 * float(r[:, 10:20].mean(1).std() / n ** .5), 1), each=[pc(e[:, 10:20, k].mean()) for k in range(5)], by_second=[pc(v) for v in r.mean(0)])
        if d['kind'] == 'known':
            tab, mid, _ = D.tables(); out['the_trackers_own'] = {}
            for seed, m in ((3, 24), (11, 8), (12, 8), (13, 8)): g = torch.Generator().manual_seed(seed); b = D.moves(m, 500, F, g); z = D.added(tab, mid, b.flatten(0, 1), 1).permute(1, 0, 2).flatten(1).view(m, 500, 3); z = z + NOISE * torch.randn(z.shape, generator=g); r = right(net(z), b[:, EACH - 1::EACH], on)[:, sec - 1::sec]; out['the_trackers_own'][seed] = pc(r[:, 10:].mean())
    return out

if __name__ == '__main__':
    torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); what, out, a = sys.argv[1], sys.argv[2], sys.argv[3:]
    if what == 'setups': torch.save(setups(int(a[1]) if len(a) > 1 else 5000, int(a[0]), float(a[2]) if len(a) > 2 else 1., int(a[3]) if len(a) > 3 else 1), out)
    elif what == 'train': train(out, a[0], int(a[1]), int(a[2]), int(a[3]) if len(a) > 3 else 2400, *a[4:])
    else: r = score(a[0], *a[1:]); json.dump(r, open(out, 'w')); print(r)
