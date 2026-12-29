"""Which five magnets let one sensor tell the fingers best? (29 December 2026; the general-model plan has the rules.) A CPU is enough.

  python3 devtools/simcap-magnets.py make DIR SEED HALF_MINUTES [WHAT=train]     a library: half-minutes with each magnet's share of every reading kept apart. WHAT: train (our three kinds of
                                                                                 movement in turn), every, gestures, or PATHS.f32[,MORE.f32] ([n,1500,19] joint degrees; both halves of each)
  python3 devtools/simcap-magnets.py learn OUT.pt LIB,LIB.. CHECK SEED MAGNETS STEPS [FROM.pt]     a practice model. MAGNETS: any (every half-minute with another random set, which the model is told),
                                                                                 a name in SETS, fifteen numbers, or a file written by search. FROM: go on from that model. WORKERS=4: that many processes
  python3 devtools/simcap-magnets.py search OUT.json MODEL.pt LIB,LIB.. CHECK SEED START [STEPS=600]     the best magnets, by a model that learned with any. START: random or built; free, or axis
                                                                                 (only the strength changes): random-free, built-axis ...
  python3 devtools/simcap-magnets.py score OUT.json MODEL.pt MAGNETS TEST [TEST ...]     what a model gets on other libraries

A magnet is three numbers, in today's 6 x 3 mm discs: across the finger, along it, and out of it (as built: 0, 0, 1). Together never more than 1, so nothing gets larger than it is.
A reading is a sum over the magnets, so any set of them is one multiplication; Earth, metal, noise, rounding, the sensor's scale and the puck's calibration come after it, as in
simcap_live.render. In half of all half-minutes the motion sensor says nothing: it mostly tells a model how far the fingers push the puck (simcap-imu.py), which was never measured on a
real hand, so the magnets must also do without. Every test is scored both ways. Left out: the stream's stalls. The practice model has a memory and sees every fourth reading. Score: % of readings, after 11 seconds, with all five fingers within .2.
"""
import importlib.util, json, math, os, sys, time
import numpy as np, torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S
T, LATE, EVERY, PARTS = 750, 275, 4, ('share', 'rest', 'imu', 'bends', 'ok', 'fix')
out = lambda *k: torch.tensor([[0., 0, v] for v in k]); SETS = {'as built': out(1, 1, 1, 1, 1), 'all a third': out(*[1 / 3] * 5), 'index a third': out(1, 1 / 3, 1, 1, 1), 'index and middle a third': out(1, 1 / 3, 1 / 3, 1, 1), 'index a ninth, little whole, the others a third': out(1 / 3, 1 / 9, 1 / 3, 1 / 3, 1)}

# ---- the library ----
def shares(P, w, g=None, start=None):
    """each magnet's share of the raw reading [B,T,5,3,3] (what a whole disc adds, pointing across, along and out of its finger), everything else in it, and simcap_live.render's inputs and targets"""
    B, T_, _ = P.shape; X, Y, ok = L.render(P, {**w, 'stalls': w['stalls'] * 0}, g, start); s = torch.arange(T_, device=P.device, dtype=P.dtype)[None] / L.HZ + (0 if start is None else start[:, None]); s = s.expand(B, T_)
    turned, shift = S.nudged(P, w); site = L.mv(turned, (w['site'] - w['centre'])[:, None].expand(B, T_, 3)) + w['centre'][:, None] + shift; turn = w['gain'][:, None, :, None] * (torch.tensor(L.STEEL, device=P.device, dtype=P.dtype) @ (w['D'][:, None] @ turned.transpose(-1, -2)))
    c, ax, lat = L.rings(P, w, w['slide'][:, None] + w['creep'][:, None] * (s[..., None] / 60))[2]; frame = torch.stack([lat, L.cross(ax, lat), ax], -1); d = L.mv(frame.transpose(-1, -2), site[..., None, :] - c)[..., None, :] - L.nodes(P.dtype, P.device); i2 = 1 / (d * d).sum(-1); i3 = i2 * i2.sqrt()
    G = 3 * torch.einsum('...ni,...nj,...n->...ij', d, d, i3 * i2) - i3.sum(-1)[..., None, None] * torch.eye(3, device=P.device, dtype=P.dtype); A = turn[:, :, None] @ frame @ G * (.1 * L.MOMENT / d.shape[-2])
    F = L.mv(L.wrist(w, s), w['earth'][:, None] + w['metal'][:, None] + w['wander'][:, None, None] * L.drift(B, T_, 3, 5, g, P)); rest = L.mv(turn, F) + w['offset'][:, None]
    held = L.held_back(~ok); A = A.gather(1, held[..., None, None, None].expand_as(A))                                        # a magnet too close for any field model: the last reading stays, and is not scored
    return dict(share=A, rest=rest, imu=X[..., 3:9] / torch.tensor([100.] * 3 + [9.81] * 3, device=P.device), bends=Y[..., :5], targets=Y, ok=ok, fix=w['fix'])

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
    def __init__(s, names): s.d = [{q: torch.from_numpy(np.load(f'{f}/{q}.npy', mmap_mode='c')) for q in PARTS} for f in names.split(',')]
    def some(s, d, i, first=0):
        """half-minutes i of one library, every fourth reading: what makes up the readings, the bends, and what is scored"""
        k = slice(first, None, EVERY); return (d['share'][i, k], d['rest'][i, k], d['imu'][i, k], d['fix'][i]), d['bends'][i, k], d['ok'][i, k].float()
    def draw(s, B, g): d = s.d[int(torch.randint(len(s.d), (1,), generator=g))]; return s.some(d, torch.randint(len(d['ok']), (B,), generator=g), int(torch.randint(EVERY, (1,), generator=g)))
    def all(s, B, most=10 ** 6):
        """every half-minute once, with only what comes after 11 seconds scored"""
        for n, d in enumerate(s.d):
            for a in range(0, min(most, len(d['ok'])), B): p, y, v = s.some(d, torch.arange(a, min(most, len(d['ok']), a + B))); v[:, :-(-LATE // EVERY)] = 0; yield 1000 * n + a, p, y, v

def any_set(B, g):
    """random magnets [B,5,3]: each from a twentieth of today's disc to a whole one; a tenth of the sets as built, in half of the others all point in or out of the finger"""
    r = lambda *s: torch.rand(*s, generator=g, device=g.device); way = torch.randn(B, 5, 3, generator=g, device=g.device); way = way / way.norm(dim=-1, keepdim=True); axis = torch.zeros(B, 5, 3, device=g.device); axis[..., 2] = torch.where(r(B, 5) < .8, 1., -1.); m = .05 * 20 ** r(B, 5, 1) * torch.where(r(B, 1, 1) < .5, axis, way)
    return torch.where(r(B, 1, 1) < .1, SETS['as built'].to(m), m)

def inputs(parts, m, g, told=False):
    """what the model sees with magnets m [5,3] or [B,5,3]: the field on a squeezed scale (the magnets differ tenfold from set to set), gyro and accelerometer, whether an axis is off the scale, and, if told, the magnets"""
    A, b, imu, fix = parts; m = m.expand(len(A), 5, 3); raw = torch.einsum('btkij,bkj->bti', A, m) + b; raw = raw + .5 * torch.randn(raw.shape, generator=g); n = raw / L.COUNT; n = n + (n.round() - n).detach(); top = n.clamp(-32768, 32767); off = (n != top).any(-1, keepdim=True).float()
    x = [torch.asinh(L.mv(fix[:, None], L.COUNT * top) / 30) / 2, imu, off]; return torch.cat(x + ([m.flatten(1)[:, None].expand(-1, A.shape[1], -1)] if told else []), -1)

def silent(parts, which=True):
    """the same half-minutes with the motion sensor saying nothing, in all of them or some [B]"""
    A, b, imu, fix = parts; return A, b, imu * 0 if which is True else imu * (~which)[:, None, None], fix

# ---- practice models ----
class Memory(nn.Module):
    def __init__(s, h=192, told=False): super().__init__(); s.told = told; s.inp = nn.Sequential(nn.Linear(25 if told else 10, 96), nn.GELU(), nn.Linear(96, 96), nn.GELU()); s.gru = nn.GRU(96, h, batch_first=True); s.head = nn.Sequential(nn.Linear(h, 128), nn.GELU(), nn.Linear(128, 10))
    def forward(s, x): o = s.head(s.gru(s.inp(x))[0]); return o[..., :5], o[..., 5:].clamp(-9, 3)

def loss(o, y, v):
    """bet 16's two main parts: each finger's bend with its own doubt, and 15 times the whole hand; and the score"""
    mu, lv = o; e = (mu - y).abs(); worst = ((e + 1e-4) ** 8).sum(-1) ** .125; mean = lambda a: (a * v).sum() / v.sum(); return mean((.5 * (lv + e ** 2 / lv.exp())).sum(-1) + 15 * torch.sigmoid((worst - .2) / .07)), 100 * mean((e.amax(-1) < .2).float())

def tested(net, m, lib, most=10 ** 6, quiet=False):
    """loss and score, and how often each finger is right; quiet: without the motion sensor"""
    r = []
    with torch.no_grad():
        for a, p, y, v in lib.all(48, most):
            if quiet: p = silent(p)
            if float(v.sum()): o = net(inputs(p, m, torch.Generator().manual_seed(9 + a), net.told)); l, s = loss(o, y, v); r.append([float(l), float(s), *(100 * (((o[0] - y).abs() < .2) * v[..., None]).sum((0, 1)) / v.sum()).tolist(), float(v.sum())])
    r = np.array(r); return (r[:, :-1] * r[:, -1:]).sum(0) / r[:, -1].sum()

def learn(path, libs, check, seed, which, steps, start=None, me=0, workers=1, B=24, lr=4e-3):
    """trains on half-minutes drawn from the libraries; saved ten times on the way, with its curves and all that is needed to go on. Several workers: each draws its own, and they agree on every step"""
    torch.set_num_threads(1); torch.manual_seed(seed); g = torch.Generator().manual_seed(1000 * seed + me); lib = Library(libs); told = which == 'any' or bool(start and torch.load(start, weights_only=False)['told']); net = Memory(told=told); m = None if which == 'any' else magnets(which); t0 = time.time(); log, seen = [], []
    if start: net.load_state_dict(torch.load(start, weights_only=False)['net']); lr = lr / 4
    opt = torch.optim.Adam(net.parameters(), lr); sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda k: min(1, (k + 1) / 200) * (.02 + .98 * .5 * (1 + math.cos(math.pi * k / steps)))); look = [SETS['as built'], SETS['index a ninth, little whole, the others a third']] if m is None else [m]
    if workers > 1: import torch.distributed as D; D.init_process_group('gloo', init_method='file://' + os.path.abspath(path) + '.meet', rank=me, world_size=workers)
    for k in range(1, steps + 1):
        p, y, v = lib.draw(B, g); p = silent(p, torch.rand(B, generator=g) < .5); l, s = loss(net(inputs(p, any_set(B, g) if m is None else m, g, told)), y, v); opt.zero_grad(); l.backward()
        if workers > 1:
            flat = torch.cat([q.grad.flatten() for q in net.parameters()]); D.all_reduce(flat); i = 0
            for q in net.parameters(): q.grad.copy_(flat[i:i + q.numel()].view_as(q) / workers); i += q.numel()
        nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); sched.step(); seen.append((float(l.detach()), float(s)))
        if k % (steps // 20) == 0 and me == 0:
            log.append(dict(step=k, loss=[round(float(np.mean([a[j] for a in seen])), 3) for j in (0, 1)], check=[[round(float(a), 2) for a in tested(net, q, Library(check), 192, quiet)] for q in look for quiet in (False, True)], seconds=round(time.time() - t0))); seen = []; print(os.path.basename(path), log[-1], flush=True)
            if k % (steps // 10) == 0: torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), told=told, magnets=which if m is None else m.tolist(), seed=seed, step=k, steps=steps, start=start, log=log), path)
    if workers > 1: D.barrier(); D.destroy_process_group()

def _worker(me, args, workers): learn(*args, me=me, workers=workers)

# ---- the search ----
def held(m, axis=False): m = m * torch.tensor([0., 0, 1]) if axis else m; return m / m.norm(dim=-1, keepdim=True).clamp(min=1)

def search(model, libs, check, seed, how, steps=600, B=48, lr=.03):
    """slides the magnets, and nothing else, to where a model that has learned with any set does best"""
    d = torch.load(model, weights_only=False); net = Memory(told=True); net.load_state_dict(d['net']); net.requires_grad_(False); g = torch.Generator().manual_seed(seed + 300); axis = how.endswith('axis'); lib = Library(libs)
    m = SETS['as built'] * .7 if how.startswith('built') else held(any_set(2, g)[1] if not axis else torch.stack([0 * torch.rand(5), 0 * torch.rand(5), .05 * 20 ** torch.rand(5, generator=g)], 1), axis); first = m.tolist(); m = nn.Parameter(m.clone()); opt = torch.optim.Adam([m], lr); sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda k: .05 + .95 * .5 * (1 + math.cos(math.pi * k / steps))); log = []
    for k in range(1, steps + 1):
        p, y, v = lib.draw(B, g); p = silent(p, torch.arange(B) % 2 == 0); l, s = loss(net(inputs(p, m, g, True)), y, v); opt.zero_grad(); l.backward(); opt.step(); sched.step()
        with torch.no_grad(): m.copy_(held(m, axis))
        if k % (steps // 6) == 0: log.append(dict(step=k, check=[[round(float(a), 2) for a in tested(net, m, Library(check), quiet=q)] for q in (False, True)], magnets=[[round(v, 3) for v in r] for r in m.tolist()]))
    return dict(how=how, seed=seed, model=os.path.basename(model), first=first, magnets=log[-1]['magnets'], log=log)

def magnets(name):
    if name in SETS: return SETS[name]
    return torch.tensor(json.load(open(name))['magnets']) if os.path.exists(name) else torch.tensor([float(v) for v in name.split(',')]).view(5, 3)
if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); t0 = time.time()
    if what == 'make': make(a[0], int(a[1]), int(a[2]), *a[3:4])
    elif what == 'learn':
        args = (a[0], a[1], a[2], int(a[3]), a[4], int(a[5]), a[6] if len(a) > 6 else None); n = int(os.environ.get('WORKERS', 1))
        if n > 1: torch.multiprocessing.spawn(_worker, (args, n), n)
        else: learn(*args)
    elif what == 'search': r = search(a[1], a[2], a[3], int(a[4]), a[5], *map(int, a[6:7])); json.dump(r, open(a[0], 'w')); print(r['how'], r['seed'], r['log'][-1], round(time.time() - t0), 's', flush=True)
    elif what == 'score':
        d = torch.load(a[1], weights_only=False); net = Memory(told=d['told']); net.load_state_dict(d['net']); m = magnets(a[2]); r = {os.path.basename(q) + n: [round(float(v), 2) for v in tested(net, m, Library(q), quiet=quiet)] for q in a[3:] for n, quiet in (('', False), (', motion sensor silent', True))}; json.dump(dict(model=os.path.basename(a[1]), seed=d['seed'], magnets=m.tolist(), right=r), open(a[0], 'w')); print(os.path.basename(a[1]), a[2][:60], {k: v[1] for k, v in r.items()}, round(time.time() - t0), 's', flush=True)
