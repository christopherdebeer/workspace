"""How much does one sensor lean on knowing how fingers move? (30 December 2026; the rule is step 5 of static/simcap/2026-12-29-ladder-v1.md). No network, no training.

  python3 devtools/simcap-ladder-moving.py OUT.json today|smooth|linked strokes|together|constant|made|people PEOPLE FIRST LAST [told] [two] [KEPT]

The world is simcap-ladder-worlds.py's with rings, Earth and wrist; what changes is how the fingers move, and what the search expects of that. PEOPLE is the seed the wearers are drawn with.
today: simcap-ladder-find.py's search as it is, which expects strokes and rests. smooth: thousands of possible hands, each finger of which moves smoothly, may rest and stays between open and closed; told the fit only.
linked: the same, and knows which fingers tend to go together, from simcap_life.py's made-up movement. made: that movement, to practise on. people: recorded movement, from the folder in RECORDED (never in this repository);
what is written out then holds scores only.
"""
import importlib.util, json, math, os, sys, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); s_ = importlib.util.spec_from_file_location('worlds', f'{HERE}/simcap-ladder-worlds.py'); W = importlib.util.module_from_spec(s_); s_.loader.exec_module(W); F, L, D = W.F, W.L, W.F.D; HZ = 25

# ---- how the fingers move: bends [T,5] ----
def opened(b, at=.3, long=.7):
    """the same movement, from an open hand"""
    t = torch.arange(len(b)) / HZ; return b * L.ease(((t - at) / long).clamp(0, 1))[:, None]
def together(T, g):
    """all five set off within a tenth of a second, each to its own bend in its own .25 to 1 s; then all rest .3 to 2.5 s"""
    r = lambda *s: torch.rand(*s, generator=g); b, x, at, t = torch.zeros(T, 5), torch.zeros(5), .3 + 1.2 * float(r(())), torch.arange(T) / HZ
    while at < T / HZ:
        own, long, to = at + .1 * r(5), .25 * 4 ** r(5), r(5); b = torch.where(t[:, None] >= own, x + (to - x) * L.ease(((t[:, None] - own) / long).clamp(0, 1)), b); x = to; at = float((own + long).max()) + .3 * (2.5 / .3) ** float(r(()))
    return b
def constant(T, g, pace=.09):
    """no finger rests: each goes after a goal that jumps every .15 to .8 s, through three equal lags, so it never jerks and is often turned round on its way"""
    n = 8; b = torch.zeros(T, 5); h = 1 / (HZ * n)
    for f in range(5):
        x = [0., 0., 0.]; next_, goal, k = .3 * float(torch.rand(1, generator=g)), 0., 1 - math.exp(-h / pace)
        for i in range(T * n):
            if i * h >= next_: goal = float(torch.rand(1, generator=g)); next_ += .15 + .65 * float(torch.rand(1, generator=g))
            if i % n == 0: b[i // n, f] = x[2]
            x[0] += (goal - x[0]) * k; x[1] += (x[0] - x[1]) * k; x[2] += (x[1] - x[2]) * k
    return b
def made(T, g): import simcap_life; name = list(simcap_life.KINDS)[0]; return opened(L.bends(simcap_life.KINDS[name](1, T, g))[0].clamp(0, 1))
def people(k, T):
    """session k of 24: 12 from daily activities, 12 from the new movements; the people take turns, and each new session of one is another recording"""
    name = 'daily' if k < 12 else 'new'; who = json.load(open(f"{os.environ['RECORDED']}/who.json"))['judge-' + name]; b = torch.load(f"{os.environ['RECORDED']}/{name}.pt", weights_only=False, mmap=True)['bends']; j, all_ = k % 12, sorted(set(who)); own = [i for i, v in enumerate(who) if v == all_[j % len(all_)]]
    i = own[(j // len(all_)) * max(1, len(own) // 3) % len(own)]; return opened(b[2 * i][:T].float().clamp(0, 1))
def move(kind, k, seed, T=500):
    g = torch.Generator().manual_seed(seed); return people(k, T) if kind == 'people' else D.moves(1, T, range(5), g)[0] if kind == 'strokes' else dict(together=together, constant=constant, made=made)[kind](T, g)

def sessions(kind, seed, first, last, sensors=1, T=500, n=24, noise=.5):
    """session by session: bends, readings [T,3 a sensor], gyro, the fit's tables. Wearers as simcap-ladder-worlds.py draws them"""
    w = F.worn(W.numbers(n, seed), 1., torch.float32); w['nail'] = False; tab, mid = F.felt(w, sensors); field, rate = W.rooms(n, seed + 1, T)
    for k in range(first, last):
        b = move(kind, k, 10 * seed + k, T); t, m = F.C_.table(tab[k], mid[k]); z = D.added(t, m, b, sensors).permute(1, 0, 2).flatten(1); turn = w['D'][k].double()
        yield k, b, z.double() + (field[k] @ turn.T).repeat(1, sensors) + noise * torch.randn(z.shape, generator=torch.Generator().manual_seed(10 * seed + k + 5)).double(), rate[k] @ turn.T, (tab[k], mid[k])

# ---- the search that expects no more than smooth movement, told the fit ----
# Each possible hand is a place for every finger, whether each rests or moves, and what is then left to know, which is a Gaussian: the fingers' speeds and pushes, the room's field and the gyro's error (16 numbers).
WATCH = None
KNOBS = dict(paces=(.4, 1.5, 5.), coast=.4, push=.05, still=.03, on=.8, off=2., swap=2., all=.6, noise=.6, wide=1., few=60)          # a finger's usual speeds, bends a second; how long a speed and a push last, s; at rest; how often a finger sets off, stops, changes pace, and how often the whole hand does (a second)
def step(speed, coast, push, h=1 / HZ):
    """place, speed and push after one reading [3,3], and what chance adds [3,3]"""
    A = np.array([[0, 1, 0], [0, -1 / coast, 1], [0, 0, -1 / push]]); q = 2 * speed ** 2 * (coast + push) / (coast * push) ** 2; M = np.zeros((6, 6)); M[:3, :3] = -A; M[2, 5] = q; M[3:, 3:] = A.T
    E = torch.linalg.matrix_exp(torch.from_numpy(M * h)).numpy(); Fi = E[3:, 3:].T; return Fi, Fi @ E[:3, 3:]
def linked():
    """how alike the fingers' speeds are, in made-up movement"""
    g = torch.Generator().manual_seed(77); v = torch.cat([(lambda b: (b[5:] - b[:-5])[25:])(made(750, g)) for _ in range(60)]); v = v[v.abs().sum(1) > .02]; c = torch.corrcoef(v.T).double().numpy(); return c

def glide(z, tab, mid, gyro, seed=1, n=4000, every=5, link=None, **knobs):
    """z [T,3 a sensor]; every few readings the possible hands [marks,n,5] and their weights [marks,n]; and how well all was foreseen (log)"""
    q = {**KNOBS, **knobs}; g = torch.Generator().manual_seed(seed); z = z.double(); T, m = z.shape; tab, mid = tab.double(), mid.double(); K = tab.shape[1]; dt = 1 / HZ; lib = F.fast(); gy = F.arr(gyro); I = torch.eye
    sp = [q['still'], *q['paces']]; kinds = len(q['paces']); Fm, Qm = zip(*[step(s, *((.02, .02) if i == 0 else (q['coast'], q['push']))) for i, s in enumerate(sp)]); Fm, Qm = torch.from_numpy(np.stack(Fm)), torch.from_numpy(np.stack(Qm)); LQ = torch.linalg.cholesky(Qm + 1e-16 * I(3).double()); link = I(5).double() if link is None else torch.from_numpy(link)
    def h(p):
        x = p * (K - 1); i = x.floor().long().clamp(0, K - 2); f = (x - i)[..., None]; k = torch.arange(5).expand_as(i); lo, hi = tab[k, i], tab[k, i + 1]; return (lo + (hi - lo) * f).sum(-2) + mid, ((hi - lo) * (K - 1)).transpose(-1, -2)
    p = torch.zeros(n, 5).double() + .001 * torch.randn(n, 5, generator=g).double(); mode = torch.zeros(n, 5, dtype=torch.long); y = torch.zeros(n, 16).double(); C = torch.diag(torch.tensor([1e-6] * 10 + [1.] * 6)).double().expand(n, 16, 16).clone(); lw = torch.zeros(n).double(); u = np.zeros(6); seen = 0.; X, V = [], []; R = q['noise'] ** 2 * I(m).double(); r5 = torch.arange(5)
    for t in range(T):
        # who sets off, who stops
        a = torch.rand(n, 5, generator=g); at = torch.rand(n, 1, generator=g) < q['all'] * dt; a2 = torch.rand(n, 5, generator=g); pace = torch.randint(1, kinds + 1, (n, 5), generator=g); rest = mode == 0
        flip = torch.where(rest, (a < q['on'] * dt) | (at & (a2 < .8)), (a < q['off'] * dt) | (at & (a2 < .5) & ~rest.any(1, keepdim=True))); swap = ~rest & ~flip & (a2 < q['swap'] * dt); mode = torch.where(flip, torch.where(rest, pace, 0), torch.where(swap, pace, mode))
        if not t: mode[:] = 0
        Fk, Lk = Fm[mode], LQ[mode]; M = torch.zeros(n, 21, 16).double()                                                  # Fk [n,5,3,3]
        for i in range(3): M[:, 5 * i + r5, r5], M[:, 5 * i + r5, 5 + r5] = Fk[:, :, i, 1], Fk[:, :, i, 2]
        M[:, torch.arange(15, 21), torch.arange(10, 16)] = 1; alike = torch.where(((mode[:, :, None] > 0) & (mode[:, None] > 0)), link, I(5).double()); Q = torch.einsum('naij,nblj,nab->nialb', Lk, Lk, alike).reshape(n, 15, 15)
        mu = (M @ y[..., None])[..., 0]; mu[:, :5] += p; S = M @ C @ M.transpose(1, 2); S[:, :15, :15] += Q; S[:, :5, :5] += 1e-10 * I(5).double()
        ru, Hu = np.zeros(3), np.zeros((3, 6)); lib.room(F.ptr(gy), t, F.ptr(u), F.ptr(ru), F.ptr(Hu)); ru, Hu = torch.from_numpy(ru).repeat(m // 3), torch.from_numpy(Hu).repeat(m // 3, 1); u_ = torch.from_numpy(u.copy()); left = z[t] - ru - (mu[:, 15:] - u_) @ Hu.T
        x = mu[:, :5]; Spp = S[:, :5, :5]; H = torch.zeros(n, m, 21).double(); H[:, :, 15:] = Hu
        for _ in range(3): v, J = h(x); H[:, :, :5] = J; PH = S @ H.transpose(1, 2); G = torch.linalg.solve(H @ PH + R, PH.transpose(1, 2)).transpose(1, 2); x = mu[:, :5] + (G[:, :5] @ (left - v - (J @ (mu[:, :5] - x)[..., None])[..., 0])[..., None])[..., 0]
        Pn = Spp - G[:, :5] @ PH[:, :5].transpose(1, 2); Pn = q['wide'] ** 2 * (Pn + Pn.transpose(1, 2)) / 2 + 1e-12 * I(5).double(); l, bad = torch.linalg.cholesky_ex(Pn); l = torch.where((bad > 0)[:, None, None], 1e-4 * I(5).double(), l); e = torch.randn(n, 5, generator=g).double(); p = x + (l @ e[..., None])[..., 0]
        # exactly how likely that place was, and the reading there
        lp = torch.linalg.cholesky(Spp); d = (p - mu[:, :5])[..., None]; a_ = torch.linalg.solve_triangular(lp, d, upper=False)[..., 0]; prior = -.5 * (a_ ** 2).sum(1) - lp.diagonal(dim1=1, dim2=2).log().sum(1); drawn = -.5 * (e ** 2).sum(1) - l.diagonal(dim1=1, dim2=2).log().sum(1)
        B = torch.cholesky_solve(S[:, :5, 5:], lp).transpose(1, 2); y = mu[:, 5:] + (B @ d)[..., 0]; C = S[:, 5:, 5:] - B @ S[:, :5, 5:]; v, _ = h(p); Hy = torch.zeros(m, 16).double(); Hy[:, 10:] = Hu; o = z[t] - ru - v - (y[:, 10:] - u_) @ Hu.T; PH = C @ Hy.T; S2 = Hy @ PH + R; ls = torch.linalg.cholesky(S2)
        o_ = torch.linalg.solve_triangular(ls, o[..., None], upper=False)[..., 0]; G = torch.cholesky_solve(PH.transpose(1, 2), ls).transpose(1, 2); y = y + (G @ o[..., None])[..., 0]; C = C - G @ PH.transpose(1, 2); C = (C + C.transpose(1, 2)) / 2; out = (p - p.clamp(0, 1)).abs()
        lw = lw + prior - drawn - .5 * (o_ ** 2).sum(1) - ls.diagonal(dim1=1, dim2=2).log().sum(1) - .5 * ((out / .02) ** 2).sum(1); lw = lw.nan_to_num(-1e30, -1e30, -1e30); s = torch.logsumexp(lw, 0); w = (lw - s).exp()
        if 1 / float((w ** 2).sum()) < q['few']:                                                                         # nearly all are ruled out at once: rule them out more gently, so that more than one way of moving stays in play
            lo, hi = 0., 1.
            for _ in range(20): k = (lo + hi) / 2; w = (lw * k).softmax(0); lo, hi = (k, hi) if 1 / float((w ** 2).sum()) > q['few'] else (lo, k)
            w = (lw * lo).softmax(0); lw = w.log() + s
        u = (w @ y[:, 10:]).numpy().copy()
        if WATCH is not None: WATCH(t, p, y, C, w, mode, o, S2, float(s))
        if (t + 1) % every == 0: X.append(p.clamp(0, 1).float()); V.append(w.clone())
        if 1 / float((w ** 2).sum()) < n / 2:
            seen += float(s) - math.log(n); i = torch.searchsorted(w.cumsum(0), (torch.arange(n) + torch.rand(1, generator=g)).double() / n).clamp(max=n - 1); p, y, C, mode = p[i], y[i], C[i], mode[i]; lw = torch.zeros(n).double()
    return torch.stack(X), torch.stack(V), seen + float(torch.logsumexp(lw, 0)) - math.log(n)

# ---- marking ----
def answer(x, c, w, g):
    """the hand most of the possible ones agree with, and how sure it is: as simcap-ladder-find.py's answers, but says the hand"""
    i = torch.multinomial(torch.as_tensor(w), 400, replacement=True, generator=g); b = torch.as_tensor(x)[i].double()
    if c is not None: k = torch.as_tensor(c)[i]; b = b + (torch.linalg.cholesky((k + k.transpose(1, 2)) / 2 + 1e-9 * torch.eye(5).double()) @ torch.randn(400, 5, 1, generator=g).double())[..., 0]
    b = b.clamp(0, 1).float(); near = ((b[:300, None] - b[None]).abs() < .2).all(-1).float().mean(1); k = int(near.argmax()); return b[k], float(near[k])

def one(search, kind, seed, k, told, sensors, kept, every=5, **knobs):
    k, b, z, gyro, tables = next(sessions(kind, seed, k, k + 1, sensors)); t0 = time.time(); g = torch.Generator().manual_seed(10 * seed + k); foreseen = None
    if search == 'today':
        try: x, c, w, _, e = F.follow(z, sensors, 1., kept or 60, tables if told else None, 10 * seed + k, every=every, gyro=gyro, **knobs); foreseen = float(e[-1, 0]); said = [answer(x[j], c[j], w[j], g) for j in range(len(x))]
        except AssertionError: said = None                                                       # it broke down
    else: assert told; X, V, foreseen = glide(z, *tables, gyro, 10 * seed + k, kept or 6000, every, linked() if search == 'linked' else None, **knobs); said = [answer(X[j], None, V[j], g) for j in range(len(X))]
    at = torch.arange(every - 1, len(b), every); speed = torch.zeros_like(b); speed[1:] = (b[1:] - b[:-1]).abs() * HZ; r = dict(session=k, seconds=round(time.time() - t0), foreseen=foreseen and round(foreseen), broke=said is None, moving=[int(v) for v in (speed[at] > .25).sum(1)])
    h = torch.stack([v[0] for v in said]) if said else torch.full((len(at), 5), 9.); off = (h - b[at]).abs(); r |= dict(right=''.join(str(int(v)) for v in (off < .2).all(1)), closer=''.join(str(int(v)) for v in (off < .1).all(1)), each=[''.join(str(int(v)) for v in (off[:, f] < .2)) for f in range(5)], sure=[round(v[1], 2) for v in said] if said else [0] * len(at), error=[round(float(v), 3) for v in off.mean(0)])
    if kind != 'people' and said: r['said'] = [[round(float(v), 3) for v in q] for q in h]
    return r

if __name__ == '__main__':
    torch.set_num_threads(1); a = sys.argv[1:]; told, two = 'told' in a, 'two' in a; a = [v for v in a if v not in ('told', 'two')]; out, search, kind = a[:3]; seed, first, last = map(int, a[3:6]); kept = int(a[6]) if len(a) > 6 else 0; knobs = json.loads(os.environ.get('KNOBS', '{}')); res = []
    for k in range(first, last):
        res.append(one(search, kind, seed, k, told, 2 if two else 1, kept, **knobs)); r = res[-1]['right']; print(search, kind, k, r[4::5], 'foreseen', res[-1]['foreseen'], res[-1]['seconds'], 's; so far', round(float(np.mean([[int(c) for c in v['right'][54::5]] for v in res])) * 100, 1), flush=True)
        json.dump(dict(search=search, moves=kind, people=seed, told=told, sensors=2 if two else 1, kept=kept, knobs=knobs, every=5, sessions=res), open(out, 'w'))
