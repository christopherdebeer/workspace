"""Three ways on from one model, side by side, on a processor: does learning how the device is worn give better fingers? (28 December 2026; the general-model plan has the rules.)

  python3 devtools/simcap-wearing-pilot.py MODEL.pt OUT_DIR SEED [STEPS=600] [LR=3e-4]

  control   goes on as before: a third overlapping rules, a third every hand, a third deliberate hands, all made as it trains (simcap_live.py)
  opening   the same hands and wearings, each half-minute beginning with a flat hand, a fist and a flat hand (about 7 s, never quite the same twice)
  naming    exactly the control's sessions; the model must also name the wearing (NAMES), which the simulator knows. A straight line from its memory does the naming, so nothing
            is added to the model itself, and the line is dropped afterwards

All three see the same hands in the same order. Network, loss and small batches are simcap-live-pilot.py's. The naming line starts from the best fit to the untouched model, and
its weight is set once, before the first step, so that its pull on the network is half the main loss's. Every 100 steps: the loss and score on two fixed validation sets (ordinary, and the
same with the opening), and OUT_DIR/<arm>/step-NNN/aligned-1s-seedS-still.pt. At the end OUT_DIR/<arm>/full-seedS.pt also has the optimiser, to go on from.
"""
import importlib.util, json, math, os, sys, time
import torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L
spec = importlib.util.spec_from_file_location('pilot', f'{HERE}/simcap-live-pilot.py'); B15 = importlib.util.module_from_spec(spec); spec.loader.exec_module(B15)
ARMS, BATCH, NAMES = ('control', 'opening', 'naming'), 24, ('clock', 'tilt', 'slide', 'radius', 'turn', 'centre', 'palm')

# typical joint angles and their spread from one opening to the next: thumb (3), then knuckle, middle, end joint and spread of each finger
FLAT = torch.tensor([5., 3, 30] + [0., 0, 0, 0] * 4), torch.tensor([6., 3, 20] + [5., 5, 4, 3] * 4)
FIST = torch.tensor([48., 40, 60] + [v for d in (52, 75, 52, 80) for v in (80., 100, d, 0)]), torch.tensor([8., 10, 12] + [8., 8, 10, 2] * 4)
LIM = torch.tensor([(0., 57), (0, 90), (0, 80)] + [(-10., 90), (0, 110), (0, 80), (-15, 15)] * 4)

def opened(P, g):
    """the same paths [n,T,19], each beginning with a flat hand, a fist and a flat hand, with its own times and depths; later on they are untouched"""
    n = len(P); draw = lambda m: (m[0] + m[1] * torch.randn(n, 19, generator=g)).clamp(LIM[:, 0], LIM[:, 1]); a, b, c = draw(FLAT), draw(FIST), draw(FLAT); r = lambda lo, hi: lo + (hi - lo) * torch.rand(n, 1, generator=g)
    t = torch.arange(P.shape[1])[None] / L.HZ; ends, at = [], torch.zeros(n, 1)
    for lo, hi in ((.8, 2.2), (.4, 1.1), (.8, 2.2), (.4, 1.1), (.4, 1.4), (.6, 1.2)): start, at = at, at + r(lo, hi); ends.append((start, at))
    s = [L.ease(((t - p) / (q - p)).clamp(0, 1))[..., None] for p, q in (ends[1], ends[3], ends[5])]; x = a[:, None] + (b - a)[:, None] * s[0] + (c - b)[:, None] * s[1]; return torch.where(s[2] >= 1, P, x + (P - x) * s[2])

def wearing(w):
    n = len(w['palm']); v = {**w, 'turn': w['D'][:, 0, :2]}; return torch.cat([v[k].reshape(n, -1) for k in NAMES], 1)

def follow(net, x): h = net.gru(net.inp(x))[0]; return h
def out(net, h): o = net.head(h); return o[..., :5], o[..., 5:10].clamp(-9, 3), o[..., 10:29], o[..., 29:44]
class Seen:
    """lets the pilot's loss read answers already worked out, so the memory is only computed once"""
    def __init__(s, o): s.o = o
    def __call__(s, x): return s.o

def fit(net, g, n=1200):
    """the straight line from the untouched memory to the wearing, and the wearings' own mean and spread"""
    H, W = [], []
    with torch.no_grad():
        for _ in range(0, n, 120): x, _, _, w = L.hands(120, g, tell=True); H.append(follow(net, x / B15.SCALE)[:, 250::125].contiguous()); W.append(wearing(w))
    H, W = torch.cat(H), torch.cat(W); m, s = W.mean(0), W.std(0); k = H.shape[1]; X = H.reshape(-1, H.shape[-1]).double(); Y = ((W - m) / s).repeat_interleave(k, 0).double(); hm, hs = X.mean(0), X.std(0) + 1e-6; X = (X - hm) / hs
    A = torch.linalg.solve(X.T @ X + 1500 * k * torch.eye(X.shape[1], dtype=torch.double), X.T @ Y); line = nn.Linear(X.shape[1], Y.shape[1]); line.weight.data = (A / hs[:, None]).T.float(); line.bias.data = -(hm / hs @ A).float(); return line, m, s

def naming(line, h, w, m, s): return ((line(h[:, 50:]) - ((wearing(w) - m) / s)[:, None]) ** 2).mean()

def check(net, sets, stats):
    r = {}
    with torch.no_grad():
        for name, (x, y, v) in sets.items():
            q = [B15.loss(net, x[a:a + 30], y[a:a + 30], v[a:a + 30], stats) for a in range(0, len(x), 30)]; r[name] = dict(loss=round(sum(float(l) for l, _ in q) / len(q), 4), **{k: round(sum(p[k] for _, p in q) / len(q), 4) for k in q[0][1]})
    return r

def pull(params, l): g = torch.autograd.grad(l, params, retain_graph=True, allow_unused=True); return float(sum((q ** 2).sum() for q in g if q is not None) ** .5)

def train(src, folder, seed, steps, lr, arms=ARMS, val_n=30, fit_n=1200, weight=None):
    d = torch.load(src, map_location='cpu', weights_only=False); stats = [torch.tensor(q) for q in d['stats']]; nets, opts = {}, {}
    for a in arms: nets[a] = B15.Net(d['state']['gru.weight_hh_l0'].shape[1]); nets[a].load_state_dict(d['state'])
    g, og = torch.Generator().manual_seed(60000 + seed), torch.Generator().manual_seed(70000 + seed)
    vg = lambda: (torch.Generator().manual_seed(78), torch.Generator().manual_seed(79)); e, o = vg(); sets = {}
    with torch.no_grad():
        for name in ('ordinary', 'opening'): e, o = vg(); x, y, v = L.hands(3 * val_n, e, edit=(lambda P: opened(P, o)) if name == 'opening' else None); sets[name] = (x / B15.SCALE, y, v)
        for q in sets.values(): q[2][:, :225] = 0                                      # both sets are scored after the opening would have ended
    line = None
    if 'naming' in arms:
        line, m, s = fit(nets['naming'], torch.Generator().manual_seed(80000 + seed), fit_n); shared = [p for k, p in nets['naming'].named_parameters() if not k.startswith('head')]; ratio = []
        if weight is None:
            pg = torch.Generator().manual_seed(81000 + seed)
            for _ in range(6): x, y, v, w = L.hands(BATCH, pg, tell=True); x = x / B15.SCALE; h = follow(nets['naming'], x); l, _ = B15.loss(Seen(out(nets['naming'], h)), x, y, v, stats); ratio.append(pull(shared, l) / pull(shared, naming(line, h, w, m, s)))
            weight = .5 * sorted(ratio)[len(ratio) // 2]
        print('naming weight', round(weight, 2), flush=True)
    for a in arms: opts[a] = torch.optim.AdamW([*nets[a].parameters(), *(line.parameters() if a == 'naming' else ())], lr, weight_decay=1e-4)
    log = {a: dict(steps=[], val={0: check(nets[a], sets, stats)}) for a in arms}; t0 = time.time(); os.makedirs(folder, exist_ok=True)
    for k in range(steps):
        rate = lr * min(1, (k + 1) / 30) * .5 * (1 + math.cos(math.pi * k / steps)); state = g.get_state(); made = {}
        with torch.no_grad():
            if set(arms) - {'opening'}: made['ordinary'] = L.hands(BATCH, g, tell=True)
            if 'opening' in arms: g.set_state(state); made['opening'] = L.hands(BATCH, g, edit=lambda P: opened(P, og), tell=True)
        for a in arms:
            x, y, v, w = made['opening' if a == 'opening' else 'ordinary']; x = x / B15.SCALE; net, opt = nets[a], opts[a]; h = follow(net, x); l, part = B15.loss(Seen(out(net, h)), x, y, v, stats); row = dict(loss=round(float(l), 4), **{q: round(b, 4) for q, b in part.items()})
            if a == 'naming': q = naming(line, h, w, m, s); row['naming'] = round(float(q), 4); l = l + weight * q
            for u in opt.param_groups: u['lr'] = rate
            opt.zero_grad(); l.backward(); row['grad'] = round(float(nn.utils.clip_grad_norm_(net.parameters(), 1.)), 3); opt.step(); log[a]['steps'].append(row)
        if (k + 1) % 20 == 0: print(k + 1, round(time.time() - t0), 's', {a: [round(sum(r[q] for r in log[a]['steps'][-20:]) / 20, 3) for q in ('loss', 'all5')] for a in arms}, flush=True)
        if (k + 1) % 100 == 0 or k + 1 == steps:
            for a in arms:
                log[a]['val'][k + 1] = check(nets[a], sets, stats); f = f'{folder}/{a}/step-{k + 1:03d}'; os.makedirs(f, exist_ok=True); torch.save(dict(state=nets[a].state_dict(), stats=d['stats']), f'{f}/aligned-1s-seed{seed}-still.pt')
            json.dump(dict(seed=seed, steps=steps, lr=lr, weight=weight, log=log), open(f'{folder}/log-seed{seed}.json', 'w')); print('val', k + 1, {a: {n: (r['loss'], r['all5']) for n, r in log[a]['val'][k + 1].items()} for a in arms}, flush=True)
    for a in arms: torch.save(dict(state=nets[a].state_dict(), stats=d['stats'], opt=opts[a].state_dict(), step=steps, rng=g.get_state(), line=line.state_dict() if a == 'naming' else None), f'{folder}/{a}/full-seed{seed}.pt')
    return nets, log

if __name__ == '__main__': train(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 600, float(sys.argv[5]) if len(sys.argv) > 5 else 3e-4)
