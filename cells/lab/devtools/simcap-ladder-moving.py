"""How much does one sensor lean on knowing how fingers move? (30 December 2026; the rule is step 5 of static/simcap/2026-12-29-ladder-v1.md). No network, no training.

  python3 devtools/simcap-ladder-moving.py OUT.json today|smooth|linked strokes|together|constant|made|people PEOPLE FIRST LAST [KEPT] [told] [two] [warm] [limit|careful|wide] [held]

The world is simcap-ladder-worlds.py's with rings, Earth and wrist; what changes is how the fingers move, and what the search expects of that. PEOPLE is the seed the wearers are drawn with.
today: simcap-ladder-find.py's search as it is, which expects strokes and rests. smooth: thousands of possible hands, each finger of which moves smoothly, may rest and stays between open and closed; told the fit only.
linked: the same, and knows which fingers tend to go together, from simcap_life.py's made-up movement. warm: a session of strokes and rests comes first, and what today's search learns of the fit from it is where it starts from (it is never told).
made: that movement, to practise on. people: recorded movement, from the folder in RECORDED (never in this repository);
limit, careful, wide: a sensor past a real chip's range is missing for that reading (LIMITS below). SECOND=22.34,-10.04 in the environment: the second sensor where the housing holds rev 3A's. held: only hands within .2 of the true ones may be followed, to see how well the truth foresees the readings beside what the search finds.

what is written out then holds scores only.
"""
import ctypes, importlib.util, json, math, os, shutil, subprocess, sys, tempfile, time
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

def sessions(kind, seed, first, last, sensors=1, T=500, n=24, noise=.5, take=0):
    """session by session: bends, readings [T,3 a sensor], gyro, the fit's tables. Wearers as simcap-ladder-worlds.py draws them. take: another session of the same wearers, with a room and a movement of its own"""
    w = F.worn(W.numbers(n, seed), 1., torch.float32); w['nail'] = False; tab, mid = F.felt(w, sensors); field, rate = W.rooms(n, seed + 1 + 100003 * take, T)
    for k in range(first, last):
        b = move(kind, k, 10 * seed + k + 1000003 * take, T); t, m = F.C_.table(tab[k], mid[k]); z = D.added(t, m, b, sensors).permute(1, 0, 2).flatten(1); turn = w['D'][k].double()
        yield k, b, z.double() + (field[k] @ turn.T).repeat(1, sensors) + noise * torch.randn(z.shape, generator=torch.Generator().manual_seed(10 * seed + k + 5 + 1000003 * take)).double(), rate[k] @ turn.T, (tab[k], mid[k])

# ---- the search that expects no more than smooth movement, told the fit ----
# Each possible hand is a place for every finger, whether each rests or moves, and what is then left to know, which is a Gaussian: the fingers' speeds and pushes, the room's field and the gyro's error (16 numbers).
# Fixed on 31 December, before any test, from practice on our own made-up movement (24 wearers, linked, 400,000 hands, fit told): still .03 65 %, .05 73, .08 82, .12 78, .2 73, .35 60; looking anew, and speeds learned from that movement, did not help
KNOBS = dict(paces=(.4, 1.5, 5.), coast=.4, push=.05, still=.08, on=.8, off=2., swap=2., all=.6, noise=.6, few=.01, jump=0., noisier=0., share=0.)          # a finger's usual speeds, bends a second; how long a speed and a push last, s; at rest; how often a finger sets off, stops, changes pace, how often the whole hand does, and how often it is looked for anew (a second)
def step(speed, coast, push, h=1 / HZ):
    """place, speed and push after one reading [3,3], and what chance adds [3,3]"""
    A = np.array([[0, 1, 0], [0, -1 / coast, 1], [0, 0, -1 / push]]); q = 2 * speed ** 2 * (coast + push) / (coast * push) ** 2; M = np.zeros((6, 6)); M[:3, :3] = -A; M[2, 5] = q; M[3:, 3:] = A.T
    E = torch.linalg.matrix_exp(torch.from_numpy(M * h)).numpy(); Fi = E[3:, 3:].T; return Fi, Fi @ E[:3, 3:]
def linked():
    """how alike the fingers' speeds are, in made-up movement"""
    g = torch.Generator().manual_seed(77); v = torch.cat([(lambda b: (b[5:] - b[:-5])[25:])(made(750, g)) for _ in range(60)]); v = v[v.abs().sum(1) > .02]; c = torch.corrcoef(v.T).double().numpy(); return c

_lib = None
def fast():
    global _lib
    if _lib is None:
        at = tempfile.mkdtemp(prefix='simcap-smooth-'); out = os.path.join(at, 'smooth.so'); subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-fno-finite-math-only', '-funroll-loops', '-shared', '-fPIC', '-o', out, f'{HERE}/simcap-ladder-smooth.cpp'], check=True); _lib = ctypes.CDLL(out); shutil.rmtree(at); _lib.glide.restype = ctypes.c_double
    return _lib

def glide(z, tab, mid, gyro, seed=1, n=100000, every=5, link=None, near=None, show=2000, **knobs):
    """z [T,3 a sensor]; every few readings `show` of the possible hands, each as likely as the next [marks,show,5]; and how well all was foreseen (log). near [T,5]: only hands within .2 of these on every finger are kept, a check on
    whether the true movement was there to be found"""
    q = {**KNOBS, **knobs}; T, m = z.shape; A, Q = zip(*[step(s, *((.02, .02) if i == 0 else (q['coast'], q['push']))) for i, s in enumerate([q['still'], *q['paces']])]); a = [F.arr(np.ascontiguousarray(v)) for v in (np.stack(A), np.stack(Q), np.eye(5) if link is None else link, np.array([q['on'], q['off'], q['swap'], q['all'], q['jump']]) / HZ)]; a[3] = np.append(a[3], [q['noisier'], q['share'] ** 2])
    z, tab, mid, gyro, near = [F.arr(v) for v in (z, tab, mid, gyro, near)]; X = np.zeros((T // every, show, 5)); seen = fast().glide(F.ptr(z), T, m, F.ptr(tab), F.ptr(mid), F.ptr(gyro), len(A), *[F.ptr(v) for v in a], ctypes.c_double(q['noise']), n, max(10, int(q['few'] * n)), every, show, F.ptr(near), ctypes.c_uint64(seed), F.ptr(X)); return X, seen

# ---- marking ----
def answer(x, c, w, g):
    """the hand most of the possible ones agree with, and how sure it is: as simcap-ladder-find.py's answers, but says the hand"""
    if not (np.isfinite(w).all() and np.isfinite(x).all() and (w >= 0).all() and w.sum() > 0): return torch.full((5,), 9.), 0.                 # it broke down here: counts as wrong
    i = torch.multinomial(torch.as_tensor(w), 400, replacement=True, generator=g); b = torch.as_tensor(x)[i].double()
    if c is not None: k = torch.as_tensor(np.nan_to_num(c))[i]; b = b + (torch.linalg.cholesky_ex((k + k.transpose(1, 2)) / 2 + 1e-9 * torch.eye(5).double())[0].nan_to_num(0.) @ torch.randn(400, 5, 1, generator=g).double())[..., 0]
    b = b.clamp(0, 1).float(); near = ((b[:300, None] - b[None]).abs() < .2).all(-1).float().mean(1); k = int(near.argmax()); return b[k], float(near[k])

def warm_up(seed, k, sensors=1, kept=60, wider=100.):
    """20 seconds of strokes and rests, each finger in its own time, read by today's search, which nobody tells the fit: the 55 numbers it ends with, how unsure they are [55,55], and how well it read the strokes. It is far too sure of the fit it finds, about ten times
    going by practice wearers 8200 0 to 3; wider makes up for that"""
    k, b, z, gyro, _ = next(sessions('strokes', seed, k, k + 1, sensors, take=1)); x, c, w, u, e = F.follow(z, sensors, 1., kept, None, 10 * seed + k, every=5, gyro=gyro); mean, C = F.learned(); v = w[-1] / w[-1].sum(); mean = v @ u[-1]; d = u[-1] - mean
    g = torch.Generator().manual_seed(k); right = ''.join(str(int(((answer(x[j], c[j], w[j], g)[0] - b[5 * j + 4]).abs() < .2).all())) for j in range(len(x))); return mean, wider * (C + (v[:, None] * d).T @ d), right

def marks(said, b, k, kind, began, foreseen, every=5):
    """a session as the scores read it. said: (hand, how sure) for every answer, or None where the search broke down"""
    at = torch.arange(every - 1, len(b), every); speed = torch.zeros_like(b); speed[1:] = (b[1:] - b[:-1]).abs() * HZ; r = dict(session=k, seconds=round(time.time() - began), foreseen=foreseen and round(foreseen), broke=said is None, moving=[int(v) for v in (speed[at] > .25).sum(1)])
    h = torch.stack([v[0] for v in said]) if said else torch.full((len(at), 5), 9.); off = (h - b[at]).abs(); r |= dict(right=''.join(str(int(v)) for v in (off < .2).all(1)), closer=''.join(str(int(v)) for v in (off < .1).all(1)), each=[''.join(str(int(v)) for v in (off[:, f] < .2)) for f in range(5)], sure=[round(v[1], 2) for v in said] if said else [0] * len(at), error=[round(float(v), 3) for v in off.mean(0)])
    if kind != 'people' and said: r['said'] = [[round(float(v), 3) for v in q] for q in h]
    return r

if os.environ.get('SECOND'): F.N.SECOND = torch.tensor([float(v) / 1000 for v in os.environ['SECOND'].split(',')] + [0.])          # mm: the second sensor somewhere else, seen from the first (across to the little finger, towards the fingertips)
# uT: the most rev 3A's two chips can read on any axis (MMC5603NJ, LIS2MDL). limit: what their data sheets promise first. careful: what they promise when it matters: the first no more than 16 gauss on an axis for long, the second 25 when the field is strong
# across it. wide: the same first chip, and for the second one that reads to 50 mT (as an MLX90397 does) with five times the noise. On the morning of 31 December limit meant 4915 for both; no recorded session has the first past 3000, so nothing changes
LIMITS = dict(limit=(3000., 4915.), careful=(1600., 2457.), wide=(1600., 50000.)); WIDE = 2.5
def within(z, how='limit'):
    """the readings a real chip could give: where a sensor passes its limit on any axis, all three of its numbers are missing"""
    v = z.clone().view(len(z), -1, 3); v[v.abs().amax(2) > torch.tensor(LIMITS[how][:v.shape[1]], dtype=v.dtype)] = float('nan'); return v.flatten(1)

def one(search, kind, seed, k, told, sensors, kept, every=5, warm=False, limit=False, held=False, **knobs):
    t0 = time.time(); first = strokes = None
    if warm:
        try: *first, strokes = warm_up(seed, k, sensors)
        except AssertionError: pass                                                              # it broke down: the free movement starts from nothing
    k, b, z, gyro, tables = next(sessions(kind, seed, k, k + 1, sensors)); g = torch.Generator().manual_seed(10 * seed + k); foreseen = None
    if limit:
        if limit == 'wide': z[:, 3:] += (WIDE ** 2 - .25) ** .5 * torch.randn(len(z), 3, generator=torch.Generator().manual_seed(10 * seed + k + 9)).double(); knobs['noisier'] = 1.44 * (WIDE ** 2 - .25)          # as with the first sensor, the search allows for a fifth more than there is
        z = within(z, limit)
    if search == 'today':
        try: x, c, w, _, e = F.follow(z, sensors, 1., kept or 60, tables if told else None, 10 * seed + k, first, every=every, gyro=gyro, **knobs); foreseen = float(e[-1, 0]); said = [answer(x[j], c[j], w[j], g) for j in range(len(x))]
        except AssertionError: said = None                                                       # it broke down
    else: assert told; X, foreseen = glide(z, *tables, gyro, 10 * seed + k, kept or 400000, every, linked() if search == 'linked' else None, b.double() if held else None, **knobs); said = [answer(v, None, np.ones(len(v)), g) for v in X]
    r = marks(said, b, k, kind, t0, foreseen, every)
    if warm: r['strokes'] = strokes
    if limit: r['missing'] = [round(100 * float(v), 1) for v in z.view(len(z), -1, 3)[..., 0].isnan().double().mean(0)]
    return r

if __name__ == '__main__':
    torch.set_num_threads(1); a = sys.argv[1:]; told, two, warm, held = [v in a for v in ('told', 'two', 'warm', 'held')]; limit = next((v for v in a if v in LIMITS), False); a = [v for v in a if v not in ('told', 'two', 'warm', 'held', *LIMITS)]; out, search, kind = a[:3]; seed, first, last = map(int, a[3:6]); kept = int(a[6]) if len(a) > 6 else 0; knobs = json.loads(os.environ.get('KNOBS', '{}')); res = []
    for k in range(first, last):
        res.append(one(search, kind, seed, k, told, 2 if two else 1, kept, warm=warm, limit=limit, held=held, **knobs)); r = res[-1]['right']; print(search, kind, k, r[4::5], 'foreseen', res[-1]['foreseen'], res[-1]['seconds'], 's; so far', round(float(np.mean([[int(c) for c in v['right'][54::5]] for v in res])) * 100, 1), flush=True)
        json.dump(dict(search=search, moves=kind, people=seed, told=told, **{n: v for n, v in (('warm', warm), ('limit', limit), ('held', held), ('second', os.environ.get('SECOND'))) if v}, sensors=2 if two else 1, kept=kept, knobs=knobs, every=5, sessions=res), open(out, 'w'))
