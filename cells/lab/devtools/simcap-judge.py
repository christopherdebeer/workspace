"""A full-size judge for the ring magnets (29 December 2026; bet 17 in the general-model plan has the rules). simcap-live-train.py trains it, when a job has "magnets"; this file has what is
different: what the model sees, the hands with each magnet's share kept apart (simcap-magnets.py), and the search with the finished model.

  python3 devtools/simcap-judge.py slide OUT.json JOB.json SEED MODELS_DIR [cpu|cuda]     the magnets slide to where the judge does best
  python3 devtools/simcap-judge.py score OUT.json MODEL.pt MAGNETS LIB [LIB ...]          a model of this kind on stored libraries (simcap-magnets.py make), with and without the motion sensor

Job: "magnets": "any" (another random set for every half-minute) or fifteen numbers; "reuse": how often each half-minute is used, each time with other magnets, noise and stalls;
"slide": {"steps", "starts", "pool", "check", "batch"}, all but steps for the search.
The model sees 28 numbers a reading: bet 16's ten, the field on a squeezed scale (a weak magnet is a hundredth of a strong one), and the magnets. `widen` turns one of bet 16's models into
one that sees 28: the new inputs count for nothing at first, so with magnets as built it is the same model.
"""
import importlib.util, json, math, os, sys, time
import torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L
def load(name): s = importlib.util.spec_from_file_location(name.replace('-', '_'), f'{HERE}/simcap-{name}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
M, B15 = load('magnets'), load('live-pilot'); WIDE, LATE = 28, M.LATE

def widen(old, wide=WIDE):
    """a model's numbers, or its optimiser's averages of them, with room for the new inputs"""
    pad = lambda v: torch.cat([v, torch.zeros(v.shape[0], wide - v.shape[1], dtype=v.dtype)], 1); return {k: (pad(v) if k == 'inp.0.weight' and v.shape[1] < wide else v) for k, v in old.items()}
def widen_opt(state, wide=WIDE):
    """the first weights are the optimiser's number 0"""
    return {k: {q: (widen({'inp.0.weight': v}, wide)['inp.0.weight'] if k == 0 and torch.is_tensor(v) and v.dim() == 2 else v) for q, v in s.items()} for k, s in state.items()}

def sees(parts, m, g, quiet=None, stalls=None):
    """the 28 numbers [B,T,28] with magnets m [5,3] or [B,5,3]. quiet [B]: the motion sensor says nothing; stalls: how often the stream stops for a moment"""
    A, rest, imu, fix = parts; m = m.expand(len(A), 5, 3); raw = torch.einsum('btkij,bkj->bti', A, m) + rest; n = (raw + .5 * torch.randn(raw.shape, generator=g, device=raw.device)) / L.COUNT; n = n + (n.round() - n).detach(); top = n.clamp(-32768, 32767)
    mag = L.mv(fix[:, None], L.COUNT * top); x = torch.cat([mag / 100, imu, ((n <= -32768) | (n >= 32767)).any(-1, keepdim=True).to(mag.dtype), torch.asinh(mag / 30) / 2], -1)
    if stalls is not None: x = L.stalled(x, torch.full((len(x), 1), stalls, device=x.device), g)
    if quiet is not None: x = torch.cat([x[..., :3], x[..., 3:9] * (~quiet)[:, None, None], x[..., 9:]], -1)
    return torch.cat([x, m.flatten(1)[:, None].expand(-1, x.shape[1], -1)], -1)

def hands(n, g, kinds, dev, T=750, at_once=192):
    """n half-minutes as simcap_live.hands draws them, with each magnet's share apart: (what makes up the readings), targets, scored"""
    k = len(kinds); i = torch.arange(n, device=dev); kind, late = i % k, i // k % 2 == 1; P = torch.empty(n, T, 19, device=dev)
    for j, name in enumerate(kinds): m = kind == j; p = L.KINDS[name](int(m.sum()), T + 50, g, dev); P[m] = torch.where(late[m][:, None, None], p[:, 50:], p[:, :T])
    w = L.wearings(n, g, dev); start = torch.where(late, 2 + 28 * torch.rand(n, generator=g, device=dev), torch.zeros(n, device=dev)); P = L.reach(P, w); out = []
    for a in range(0, n, at_once): d = M.shares(P[a:a + at_once], M.S.pick(w, slice(a, a + at_once)), g, start[a:a + at_once]); out.append([d[q] for q in ('share', 'rest', 'imu', 'fix', 'targets', 'ok')])
    A, b, imu, fix, Y, ok = (torch.cat(o) for o in zip(*out)); return (A, b, imu, fix), Y, ok.float()

def some(parts, i): return tuple(q[i] for q in parts)
def magnets(which, n, g, dev): return M.any_set(n, g) if which == 'any' else torch.tensor(which, device=dev, dtype=torch.float32).view(1, 5, 3).expand(n, 5, 3)

def supply(batch, make, kinds, g, dev, which, reuse=1):
    """batches without end. In half of every batch the motion sensor says nothing"""
    while True:
        with torch.no_grad(): p, y, v = hands(make, g, kinds, dev)
        for a in [a for _ in range(reuse) for a in range(0, make, batch)]:
            i = slice(a, a + batch)
            with torch.no_grad(): x = sees(some(p, i), magnets(which, batch, g, dev), g, torch.rand(batch, generator=g, device=dev) < .5, L.RANGES['stalls'])
            yield x, y[i], v[i]

def validation(path, kinds, n, which):
    """n whole minutes of each kind, made once on the processor: with magnets as built, the same without the motion sensor, and with the magnets of the run (another random set for each, if any)"""
    if os.path.exists(path): return torch.load(path, map_location='cpu', weights_only=False)
    g = torch.Generator().manual_seed(77); P = torch.cat([L.KINDS[k](n, 1500, g) for k in kinds]); w = L.wearings(len(P), g); m, X, parts = len(P), [], []
    for a in range(0, m, 12): u = M.S.pick(w, slice(a, a + 12)); d = M.shares(L.reach(P[a:a + 12], u), u, g); parts.append([d[q] for q in ('share', 'rest', 'imu', 'fix', 'targets', 'ok')])      # a few at a time: little memory there
    *p, Y, ok = (torch.cat(q) for q in zip(*parts))
    for sets, quiet in ((M.SETS['as built'], False), (M.SETS['as built'], True), (magnets(which, m, g, 'cpu'), False)): X.append(sees(p, sets, torch.Generator().manual_seed(78), torch.full((m,), quiet), L.RANGES['stalls']))
    V = ok.float(); V[:, :25] = 0; d = dict(X=torch.cat(X), Y=Y.repeat(3, 1, 1), V=V.repeat(3, 1), kind=[k + q for q in ('', ', silent', ', run') for k in kinds for _ in range(n)]); os.makedirs(os.path.dirname(path), exist_ok=True); torch.save(d, path); return d

# ---- the search ----
def model(path, dev, wide=True):
    d = torch.load(path, map_location='cpu', weights_only=False); s = widen(d['state']) if wide else d['state']; net = B15.Net(s['gru.weight_hh_l0'].shape[1], s['inp.0.weight'].shape[1]).to(dev); net.load_state_dict({k: v.float() for k, v in s.items()}); return net.requires_grad_(False)

def tested(net, p, y, v, m, quiet, at_once=192):
    """% of readings after 11 seconds with all five fingers right, and with each; the noise is the same for every set of magnets"""
    hit, n = 0, 0
    with torch.no_grad():
        for a in range(0, len(y), at_once):
            i = slice(a, a + at_once); q = some(p, i); k = len(q[0]); x = sees(q, m, torch.Generator(y.device).manual_seed(9 + a), torch.full((k,), quiet, device=y.device)); e = (net(x)[0] - y[i][..., :5]).abs()[:, LATE:] < .2; w = v[i][:, LATE:] > 0
            hit = hit + torch.cat([(e.all(-1) & w).sum()[None], (e & w[..., None]).sum((0, 1))]); n += int(w.sum())
    return [round(100 * float(h) / n, 2) for h in hit]

def both(net, held, m): return dict(heard=tested(net, *held, m, False), silent=tested(net, *held, m, True))

def begin(how, g, dev):
    """a start: as built (a little weaker, to have room), or random; free, or axis, where only the strength may change"""
    if how.startswith('built'): return M.SETS['as built'].to(dev) * .7
    if how.endswith('axis'): return torch.cat([torch.zeros(5, 2, device=dev), .05 * 20 ** torch.rand(5, 1, generator=g, device=dev)], 1)
    way = torch.randn(5, 3, generator=g, device=dev); return .05 * 20 ** torch.rand(5, 1, generator=g, device=dev) * way / way.norm(dim=-1, keepdim=True)

STARTS = ('random-free',) * 4 + ('built-free', 'built-axis', 'random-axis', 'random-axis')
def slide(net, seed, kinds, dev, steps=500, starts=STARTS, pool=6144, check=1536, batch=48, lr=.03, say=True):
    """all the starts at once, on the same half-minutes. The model stays as it is; only the magnets move. Returns where they began and ended, how each did on the way (on part of the check), and all sets on the check"""
    t0 = time.time(); g = torch.Generator(dev).manual_seed(3 * 10 ** 6 + seed); net.train(); far = lambda n: [torch.cat(q) for q in zip(*[(*h[0], h[1], h[2]) for h in (hands(min(192, n), g, kinds, dev) for _ in range(-(-n // 192)))])]; cut = lambda q: (tuple(q[:4]), q[4], q[5]); held = cut(far(check)); p, y, v = cut(far(pool)); part = lambda n: (some(held[0], slice(n)), held[1][:n], held[2][:n])
    N = len(starts); axis = torch.tensor([h.endswith('axis') for h in starts], device=dev)[:, None, None]; only = torch.tensor([0., 0, 1], device=dev); keep = lambda m: (lambda q: q / q.norm(dim=-1, keepdim=True).clamp(min=1))(torch.where(axis, m * only, m)); m = nn.Parameter(keep(torch.stack([begin(h, g, dev) for h in starts]))); first = m.tolist()
    opt = torch.optim.Adam([m], lr); sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda k: .05 + .95 * .5 * (1 + math.cos(math.pi * k / steps))); log = []
    for k in range(1, steps + 1):
        i = torch.randint(len(y), (batch,), generator=g, device=dev); q = tuple(x.repeat(N, *[1] * (x.dim() - 1)) for x in some(p, i)); quiet = (torch.arange(batch, device=dev) % 2 == 0).repeat(N); o = net(sees(q, m.repeat_interleave(batch, 0), g, quiet)); l, _ = M.loss(o[:2], y[i][..., :5].repeat(N, 1, 1), v[i].repeat(N, 1)); opt.zero_grad(); (l * N).backward(); opt.step(); sched.step()
        with torch.no_grad(): m.copy_(keep(m))
        if k % max(1, steps // 5) == 0:
            log.append(dict(step=k, magnets=[[[round(v, 3) for v in r] for r in s] for s in m.tolist()], right=[both(net, part(384), s) for s in m.detach()]))
            if say: print('step', k, round(time.time() - t0), 's', [(a['heard'][0], a['silent'][0]) for a in log[-1]['right']], flush=True)
    known = {k: both(net, held, s.to(dev)) for k, s in M.SETS.items()}; return dict(seed=seed, starts=list(starts), first=first, magnets=m.tolist(), check=[both(net, held, s) for s in m.detach()], known=known, log=log, half_minutes=len(held[1]), seconds=round(time.time() - t0)), held

def search(job, seed, models, dev):
    """the slide for a job whose judge has been trained; and, on the same check, the model it came from"""
    arm = f'aligned-1s-seed{seed}'; net = model(f"{models}/{job['name']}/{arm}/last.pt", dev); r, held = slide(net, seed, job['kinds'], dev, **job['slide']); old = model(f"{models}/{job['from']}".replace('{seed}', str(seed)), dev); r['before'] = both(old, held, M.SETS['as built'].to(dev)); print('as built', r['known']['as built'], 'the model before', r['before'], flush=True); return r

def library(name, at_once=48):
    """a stored library, a part at a time, every reading"""
    for d in M.Library(name).d:
        for a in range(0, len(d['ok']), at_once): i = slice(a, a + at_once); yield a, tuple(d[q][i] for q in ('share', 'rest', 'imu', 'fix')), d['bends'][i], d['ok'][i].float()

def score(path, which, libs, at_once=48):
    net = model(path, 'cpu'); m = M.magnets(which); r = {}
    for lib in libs:
        for name, quiet in (('', False), (', motion sensor silent', True)):
            hit, n = torch.zeros(6), 0
            for a, p, y, v in library(lib, at_once):
                with torch.no_grad(): e = (net(sees(p, m, torch.Generator().manual_seed(9 + a), torch.full((len(y),), quiet)))[0] - y).abs()[:, LATE:] < .2
                w = v[:, LATE:] > 0; hit += torch.cat([(e.all(-1) & w).sum()[None], (e & w[..., None]).sum((0, 1))]); n += int(w.sum())
            r[os.path.basename(lib) + name] = [round(100 * float(h) / n, 2) for h in hit]
    return dict(model=path.split('/')[-1], magnets=m.tolist(), right=r)

BR = dict(N35=1.19, N52=1.45); DISCS = [(6, 3, 1.4)] + [(6, h, BR[g]) for h, g in ((3, 'N35'), (2, 'N52'), (2, 'N35'), (1.5, 'N52'), (1.5, 'N35'), (1, 'N52'), (1, 'N35'))] + [(4, 2, BR['N35']), (4, 1, BR['N35'])]; ACROSS = [(6, 3, BR['N35']), (6, 2.5, BR['N35'])]
def strength(d, h, br): return (d / 6) ** 2 * h / 3 * br / 1.4          # in today's discs: 6 by 3 mm, 1.4 T
def real(m):
    """the discs one can buy for a finger's magnet m, nearest first: (how far off, name, its three numbers). Flat ones face out of the finger, either way up; ones magnetised across their width can be turned to any angle in the ring"""
    m = [float(v) for v in m]; flat = math.hypot(m[0], m[1]) or 1.; r = []
    for d, h, br in DISCS: r += [(f'{d}x{h:g} mm, {br} T, ' + way, (0., 0., s * strength(d, h, br))) for way, s in (('out', 1), ('in', -1))]
    for d, h, br in ACROSS: r.append((f'{d}x{h:g} mm, {br} T, across at {math.degrees(math.atan2(m[1], m[0])):.0f} deg', (m[0] / flat * strength(d, h, br), m[1] / flat * strength(d, h, br), 0.)))
    return sorted((round(math.dist(m, v), 3), n, v) for n, v in r)

def buy(path, wanted, lib, few=384, near=3, rounds=2):
    """a free set turned into discs one can buy: the nearest for each finger, then finger by finger any of its `near` nearest that does better on part of a library (mean of the two scores). To be checked on other half-minutes"""
    net = model(path, 'cpu'); held = [torch.cat(q)[:few] for q in zip(*[(*p, y, v) for a, p, y, v in library(lib) if a < few])]; held = (tuple(held[:4]), held[4], held[5]); rate = lambda m: (lambda b: (b['heard'][0] + b['silent'][0]) / 2)(both(net, held, torch.tensor(m, dtype=torch.float32)))
    pick = [real(m)[:near] for m in wanted]; now = [0] * 5; at = lambda k: [pick[f][i][2] for f, i in enumerate(k)]; free, first = rate(wanted), rate(at(now)); best, tried = first, {tuple(now): first}
    for _ in range(rounds):
        for f in range(5):
            for i in range(near):
                k = now[:f] + [i] + now[f + 1:]
                if tuple(k) in tried: continue
                r = tried[tuple(k)] = rate(at(k))
                if r > best: best, now = r, k; print('better', round(r, 2), pick[f][i][1], flush=True)
    return dict(wanted=wanted, magnets=at(now), discs=[pick[f][i][1] for f, i in enumerate(now)], score=dict(free=free, nearest=first, best=best), tried=len(tried))

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1)))
    r = search(json.load(open(a[1])), int(a[2]), a[3], a[4] if len(a) > 4 else 'cpu') if what == 'slide' else buy(a[1], json.loads(a[2]), a[3], *map(int, a[4:])) if what == 'buy' else score(a[1], a[2], a[3:]); json.dump(r, open(a[0], 'w')); print(r.get('right') or r.get('discs') or r['check'])
