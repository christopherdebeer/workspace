"""Which five magnets let one sensor tell the fingers best? (29 December 2026; the general-model plan has the rules.) A CPU is enough.

  python3 devtools/simcap-magnets.py make DIR SEED HALF_MINUTES [WHAT=train]     a library: half-minutes with each magnet's share of every reading kept apart. WHAT: train (our three kinds of
                                                                                 movement in turn), every, gestures, or PATHS.f32[,MORE.f32] ([n,1500,19] joint degrees; both halves of each)
  python3 devtools/simcap-magnets.py search OUT.json LIB,LIB.. CHECK SEED START  a small practice model and the magnets learn together. START: built, random; free or axis (only the strength):
                                                                                 built-free, random-axis ...
  python3 devtools/simcap-magnets.py try OUT.json LIB,LIB.. CHECK SEED MAGNETS   a new practice model with the magnets fixed. MAGNETS: a name in SETS, or a file written by search
  python3 devtools/simcap-magnets.py confirm OUT.pt LIB,LIB.. CHECK SEED MAGNETS [STEPS]     a larger practice model with a memory
  python3 devtools/simcap-magnets.py score OUT.json MODEL.pt TEST [TEST ...]     what that one gets on other libraries

A magnet is three numbers, in today's 6 x 3 mm discs: across the finger, along it, and out of it (as built: 0, 0, 1). Together never more than 1, so nothing gets larger than it is.
A reading is a sum over the magnets, so any set of them is one multiplication; Earth, metal, noise, rounding, the sensor's scale and the puck's calibration come after it, as in
simcap_live.render. Left out: the stream's stalls. Score: % of readings, after 11 seconds, with all five fingers within .2.
"""
import importlib.util, json, math, os, sys, time
import numpy as np, torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S
T, LATE, LAGS = 750, 275, torch.tensor([0, 1, 3, 7, 15, 30, 60, 120]); PARTS = ('share', 'rest', 'imu', 'bends', 'ok', 'fix')
out = lambda *k: torch.tensor([[0., 0, v] for v in k]); SETS = {'as built': out(1, 1, 1, 1, 1), 'all a third': out(*[1 / 3] * 5), 'index a third': out(1, 1 / 3, 1, 1, 1), 'index and middle a third': out(1, 1 / 3, 1 / 3, 1, 1), 'index a ninth, little whole, the others a third': out(1 / 3, 1 / 9, 1 / 3, 1 / 3, 1)}

# ---- the library ----
def shares(P, w, g=None, start=None):
    """each magnet's share of the raw reading [B,T,5,3,3] (what a whole disc adds, pointing across, along and out of its finger), everything else in it, and simcap_live.render's inputs and targets"""
    B, T_, _ = P.shape; X, Y, ok = L.render(P, {**w, 'stalls': w['stalls'] * 0}, g, start); s = torch.arange(T_, dtype=P.dtype)[None] / L.HZ + (0 if start is None else start[:, None]); s = s.expand(B, T_)
    turned, shift = S.nudged(P, w); site = L.mv(turned, (w['site'] - w['centre'])[:, None].expand(B, T_, 3)) + w['centre'][:, None] + shift; turn = w['gain'][:, None, :, None] * (torch.tensor(L.STEEL, dtype=P.dtype) @ (w['D'][:, None] @ turned.transpose(-1, -2)))
    c, ax, lat = L.rings(P, w, w['slide'][:, None] + w['creep'][:, None] * (s[..., None] / 60))[2]; frame = torch.stack([lat, L.cross(ax, lat), ax], -1); d = L.mv(frame.transpose(-1, -2), site[..., None, :] - c)[..., None, :] - L.nodes(P.dtype, P.device); i2 = 1 / (d * d).sum(-1); i3 = i2 * i2.sqrt()
    G = 3 * torch.einsum('...ni,...nj,...n->...ij', d, d, i3 * i2) - i3.sum(-1)[..., None, None] * torch.eye(3, dtype=P.dtype); A = turn[:, :, None] @ frame @ G * (.1 * L.MOMENT / d.shape[-2])
    F = L.mv(L.wrist(w, s), w['earth'][:, None] + w['metal'][:, None] + w['wander'][:, None, None] * L.drift(B, T_, 3, 5, g, P)); rest = L.mv(turn, F) + w['offset'][:, None]
    held = torch.where(ok, torch.arange(T_)[None].expand(B, T_), torch.zeros_like(ok, dtype=torch.long)).cummax(1).values; A = A.gather(1, held[..., None, None, None].expand_as(A))                                        # a magnet too close for any field model: the last reading stays, and is not scored
    return dict(share=A, rest=rest, imu=X[..., 3:9] / torch.tensor([100.] * 3 + [9.81] * 3), bends=Y[..., :5], ok=ok, fix=w['fix'])

def gestures(n, g):
    """the 19 named gestures in turn, each session in its own order, held 1 to 2 s, a little different every time"""
    s = importlib.util.spec_from_file_location('collisions', HERE + '/simcap-collisions.py'); C = importlib.util.module_from_spec(s); s.loader.exec_module(C); G = torch.tensor([p for _, _, p in C.gestures()]).float(); K = 40; r = lambda *k: torch.rand(*k, generator=g)
    k = torch.stack([torch.cat([torch.randperm(len(G), generator=g) for _ in range(3)])[:K] for _ in range(n)]); V = G[k] + 3 * torch.randn(n, K, 19, generator=g); V[:, 0] = torch.tensor(L.OPEN); move, hold = .3 + .5 * r(n, K - 1), 1 + r(n, K - 1); begin = 1 + (move + hold).cumsum(1) - move - hold
    t = (torch.arange(T) / L.HZ).expand(n, T).contiguous(); i = (torch.searchsorted(begin.contiguous(), t, right=True) - 1).clamp(0); s = L.ease(((t - begin.gather(1, i)) / move.gather(1, i)).clamp(0, 1))[..., None]; i = i[..., None].expand(n, T, 19); a = V.gather(1, i); return a + (V.gather(1, i + 1) - a) * s, s[..., 0] >= 1

def make(where, seed, n, what='train', at_once=24):
    g, done, t0 = torch.Generator().manual_seed(seed), [], time.time(); own = None
    if what.endswith('.f32'): own = torch.cat([torch.from_numpy(np.fromfile(f, '<f4').reshape(-1, 1500, 19).copy()) for f in what.split(',')]); own = own.unflatten(1, (2, T)).flatten(0, 1)
    os.makedirs(where, exist_ok=True); files = None
    for a in range(0, n, at_once):
        k = min(at_once, n - a); late = torch.zeros(k, dtype=torch.bool); still = None
        if own is not None: i = torch.arange(a, a + k) % len(own); P = own[i]; late = i % 2 == 1
        elif what == 'gestures': P, still = gestures(k, g)
        elif what == 'every': P = L.evenly(k, T, g)
        else: late = torch.arange(k) // 3 % 2 == 1; q = [m((k + 2 - j) // 3, T + 50, g) for j, m in enumerate(L.KINDS.values())]; P = torch.stack([q[j % 3][j // 3] for j in range(k)]); P = torch.where(late[:, None, None], P[:, 50:], P[:, :T])
        w = L.wearings(k, g); start = torch.where(late, torch.full((k,), 30.) if own is not None else 2 + 28 * torch.rand(k, generator=g), torch.zeros(k)); d = shares(L.reach(P, w), w, g, start)
        if still is not None: d['ok'] = d['ok'] & still
        if files is None: files = {q: np.lib.format.open_memmap(f'{where}/{q}.npy', 'w+', np.dtype(str(d[q].numpy().dtype)), (n, *d[q].shape[1:])) for q in PARTS}
        for q in PARTS: files[q][a:a + k] = d[q].numpy()
    json.dump(dict(seed=seed, n=n, what=what, seconds=round(time.time() - t0)), open(where + '/about.json', 'w')); print(where, n, 'half-minutes', round(time.time() - t0), 's', flush=True)

class Library:
    """one or more libraries, read from the disc as needed"""
    def __init__(s, names): s.d = [{q: torch.from_numpy(np.load(f'{f}/{q}.npy', mmap_mode='c')) for q in PARTS} for f in names.split(',')]; s.n = [len(d['ok']) for d in s.d]
    def moments(s, B, g, late=0):
        """B moments of one library, each with what came before it (LAGS): readings' parts [B,K,...], bends, scored"""
        d = s.d[int(torch.randint(len(s.d), (1,), generator=g))]; i, t = torch.randint(len(d['ok']), (B,), generator=g), torch.randint(late, T, (B,), generator=g); k = (t[:, None] - LAGS).clamp(min=0); i_ = i[:, None]; return (d['share'][i_, k], d['rest'][i_, k], d['imu'][i_, k], d['fix'][i]), d['bends'][i, t], d['ok'][i, t].float()
    def sessions(s, B, g): d = s.d[int(torch.randint(len(s.d), (1,), generator=g))]; i = torch.randint(len(d['ok']), (B,), generator=g); return (d['share'][i], d['rest'][i], d['imu'][i], d['fix'][i]), d['bends'][i], d['ok'][i].float()

def inputs(parts, m, g):
    """what the model sees with magnets m [5,3]: the field on a squeezed scale (the magnets differ tenfold from set to set), whether an axis is off the scale, gyro and accelerometer"""
    A, b, imu, fix = parts; raw = torch.einsum('...kij,kj->...i', A, m) + b; raw = raw + .5 * torch.randn(raw.shape, generator=g); n = raw / L.COUNT; n = n + (n.round() - n).detach(); top = n.clamp(-32768, 32767); off = (n != top).any(-1, keepdim=True).float()
    return torch.cat([torch.asinh(L.mv(fix[:, None], L.COUNT * top) / 30) / 2, imu, off], -1)

# ---- practice models ----
class Moment(nn.Module):
    """from eight moments, up to 4.8 s back"""
    def __init__(s, h=256): super().__init__(); s.net = nn.Sequential(nn.Flatten(), nn.Linear(10 * len(LAGS), h), nn.GELU(), nn.Linear(h, h), nn.GELU(), nn.Linear(h, 10))
    def forward(s, x): o = s.net(x); return o[..., :5], o[..., 5:].clamp(-9, 3)
class Memory(nn.Module):
    """from everything so far"""
    def __init__(s, h=192): super().__init__(); s.inp = nn.Sequential(nn.Linear(10, 96), nn.GELU()); s.gru = nn.GRU(96, h, batch_first=True); s.head = nn.Sequential(nn.Linear(h, 128), nn.GELU(), nn.Linear(128, 10))
    def forward(s, x): o = s.head(s.gru(s.inp(x))[0]); return o[..., :5], o[..., 5:].clamp(-9, 3)

def loss(o, y, v):
    """bet 16's two main parts: each finger's bend with its own doubt, and 15 times the whole hand; and the score"""
    mu, lv = o; e = (mu - y).abs(); worst = ((e + 1e-4) ** 8).sum(-1) ** .125; mean = lambda a: (a * v).sum() / v.sum(); return mean((.5 * (lv + e ** 2 / lv.exp())).sum(-1) + 15 * torch.sigmoid((worst - .2) / .07)), 100 * mean((e.amax(-1) < .2).float())

def held(m, axis): m = m * torch.tensor([0., 0, 1]) if axis else m; return m / m.norm(dim=-1, keepdim=True).clamp(min=1)

def learn(lib, check, seed, m, free=False, axis=False, steps=5000, B=2048, lr=2e-3, say=1000):
    """a practice model, and with free the magnets too"""
    torch.manual_seed(seed); g = torch.Generator().manual_seed(seed + 100); net = Moment(); m = nn.Parameter(m.clone(), requires_grad=free); groups = [dict(params=net.parameters(), lr=lr)] + ([dict(params=[m], lr=.02)] if free else []); opt = torch.optim.Adam(groups); sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda k: min(1, (k + 1) / 200) * (.02 + .98 * .5 * (1 + math.cos(math.pi * k / steps)))); log, seen = [], []
    q = torch.Generator().manual_seed(7); tests = [check.moments(8192, q, LATE) for _ in range(5)]; score = lambda: (lambda r: [round(float(sum(a) / len(a)), 3) for a in zip(*r)])([loss(net(inputs(p, m, torch.Generator().manual_seed(8))), y, v) for p, y, v in tests])
    for k in range(1, steps + 1):
        p, y, v = lib.moments(B, g); l, s = loss(net(inputs(p, m, g)), y, v); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); sched.step(); seen.append((float(l.detach()), float(s)))
        if free:
            with torch.no_grad(): m.copy_(held(m, axis))
        if k % say == 0:
            with torch.no_grad(): c = score()
            log.append(dict(step=k, loss=[round(float(np.mean([a[j] for a in seen])), 3) for j in (0, 1)], check=c, magnets=[[round(v, 3) for v in r] for r in m.tolist()])); seen = []
    return net, log

def practise(lib, check, seed, m, steps, path, B=16, lr=2e-3):
    """the larger one, on whole half-minutes; saved every quarter of the way, with its curves and all that is needed to go on"""
    torch.manual_seed(seed); g = torch.Generator().manual_seed(seed + 200); net = Memory(); opt = torch.optim.Adam(net.parameters(), lr); sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda k: min(1, (k + 1) / 200) * (.02 + .98 * .5 * (1 + math.cos(math.pi * k / steps)))); log, seen, t0 = [], [], time.time()
    for k in range(1, steps + 1):
        p, y, v = lib.sessions(B, g); l, s = loss(net(inputs(p, m, g)), y, v); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); sched.step(); seen.append((float(l.detach()), float(s)))
        if k % (steps // 20) == 0: log.append(dict(step=k, loss=[round(float(np.mean([a[j] for a in seen])), 3) for j in (0, 1)], check=[round(a, 3) for a in tested(net, m, check, 192)], seconds=round(time.time() - t0))); seen = []; print(path.split('/')[-1], log[-1], flush=True)
        if k % (steps // 4) == 0: torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), magnets=m, seed=seed, step=k, log=log), path)
    return net

@torch.no_grad()
def tested(net, m, lib, most=10 ** 6, each=False):
    r = []
    for d in lib.d:
        for a in range(0, min(most, len(d['ok'])), 24):
            b = slice(a, min(most, a + 24)); x = inputs((d['share'][b], d['rest'][b], d['imu'][b], d['fix'][b]), m, torch.Generator().manual_seed(9 + a)); v = d['ok'][b].clone().float(); v[:, :LATE] = 0
            if float(v.sum()): l, s = loss(net(x), d['bends'][b], v); r.append((float(l), float(s), float(v.sum())))
    r = np.array(r); return [float((r[:, j] * r[:, 2]).sum() / r[:, 2].sum()) for j in (0, 1)]

def magnets(name): return SETS[name] if name in SETS else torch.tensor(json.load(open(name))['magnets'])
if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); t0 = time.time()
    if what == 'make': make(a[0], int(a[1]), int(a[2]), *a[3:4])
    elif what in ('search', 'try'):
        lib, check, seed, how = Library(a[1]), Library(a[2]), int(a[3]), a[4]; free = what == 'search'; steps = int(a[5]) if len(a) > 5 else 5000
        if os.environ.get('WIDTH'): Moment.__init__.__defaults__ = (int(os.environ['WIDTH']),)
        if free: r = torch.Generator().manual_seed(seed + 300); axis = how.endswith('axis'); m = SETS['as built'] * .7 if how.startswith('built') else held(torch.randn(5, 3, generator=r) * (.6 if not axis else 1), axis)
        else: axis, m = False, magnets(how)
        net, log = learn(lib, check, seed, m, free, axis, steps); json.dump(dict(what=what, how=how, seed=seed, magnets=log[-1]['magnets'], log=log), open(a[0], 'w')); print(what, how, seed, 'loss', log[-1]['check'][0], 'right', log[-1]['check'][1], log[-1]['magnets'] if free else '', round(time.time() - t0), 's', flush=True)
    elif what == 'confirm': practise(Library(a[1]), Library(a[2]), int(a[3]), magnets(a[4]), int(a[5]) if len(a) > 5 else 3000, a[0])
    elif what == 'score':
        d = torch.load(a[1], weights_only=False); net = Memory(); net.load_state_dict(d['net']); r = {os.path.basename(q): round(tested(net, d['magnets'], Library(q))[1], 1) for q in a[2:]}; json.dump(dict(model=os.path.basename(a[1]), seed=d['seed'], magnets=d['magnets'].tolist(), right=r), open(a[0], 'w')); print(a[1], r, flush=True)
