"""How closely could half a minute of one sensor's readings fix each ring, and each finger? (29 December 2026; the general-model plan has the questions.) No training, a CPU is enough.

  python3 devtools/simcap-tell.py tell OUT.json SEED [SESSIONS=6] [PACE=.6]     what the readings could tell, case by case, and what a trained model gets on the same sessions (MODEL=file.pt)
                                                                                MAGNETS=1,.33,.33,1,1: the same with other magnets, thumb to little finger; CASES='ordinary movement,everything known'
  MODEL=file.pt python3 devtools/simcap-tell.py fit OUT.pt SEED SESSION WHAT    look for a hand and a wearing that explain one session's noisy readings, seeing nothing else. WHAT:
                                                                                known (the movement is given), ordinary, opening (flat, fist, flat is given), other (ordinary, but
                                                                                starting from what the model says about another session), near (ordinary, but starting at the
                                                                                truth and never allowed far off: how good is the best answer around it?), worn (the wearing is
                                                                                given, only the movement is looked for)
                                                                                PUSH=0 or 3.7: the motion sensor counts too. It feels the fingers push the puck, on top of the wrist's turns,
                                                                                which are known to within so many deg/s on each axis at each reading

`tell` only looks close to the truth: the readings are taken as a straight line in every unknown around the true session (slopes from simcap_signal.py), and every unknown as bell-shaped with its true spread and, for the
movement, its true memory from one moment to the next. Under those two assumptions the answer is exact: no estimator does better on average. Real spreads have hard ends and the readings
bend, so it can be far too hopeful: `fit` shows when a quite different hand and wearing explain the readings as well. Unknown: how the rings sit, the puck, the hand, what is left of the steel's stretch, the sensor's offset, Earth, metal nearby, the movement.
Known: the wrist's turns, from the motion sensor. At any moment only what came before is used. An axis off the sensor's scale tells nothing.
"""
import importlib.util, json, math, os, sys, time
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S
F64 = torch.float64; T, HZ, r3 = 750, L.HZ, math.sqrt(3); STEEL = torch.tensor(L.STEEL, dtype=F64); R = L.RANGES; LOST = 1e12; DT = 1 / HZ
RINGS, PUCK, HAND = ('clock', 'tilt', 'slide', 'radius', 'creep'), ('puck turn', 'puck tilt', 'puck place', 'puck height', 'nudge'), ('palm', 'fingers', 'wide', 'thick', 'digits', 'fan')

if os.environ.get('MAGNETS'): L.MAGNETS = S.magnets(os.environ['MAGNETS'])

def moved(w, name, i, d):
    """the wearings with one unknown changed by d (its own units; sizes as a share)"""
    w = dict(w)
    if name in ('clock', 'tilt', 'slide', 'radius', 'creep', 'fan'): w[name] = w[name].clone(); w[name][:, i] += d; return w
    if name == 'nudge': w[name] = w[name] + d; return w
    if name in ('puck turn', 'puck tilt'):
        a = torch.zeros(3, dtype=F64); a[2 if name == 'puck turn' else i] = d * L.RAD; k = torch.tensor([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]], dtype=F64); w['D'] = w['D'] @ torch.linalg.matrix_exp(k)
    c = w['centre'].clone()
    if name == 'puck place': c[:, i] += d / 1000 * w['palm']
    if name == 'puck height': c[:, 2] += d / 1000
    if name == 'palm': c[:, :2] *= 1 + d; c[:, 2] += .0185 * w['palm'] * w['thick'] * d; w['palm'] = w['palm'] * (1 + d); w['fingers'] = w['fingers'] * (1 + d); w['radius'] = w['radius'] * (1 + d)
    if name == 'fingers': w['fingers'] = w['fingers'] * (1 + d); w['radius'] = w['radius'] * (1 + d)
    if name == 'wide': w['wide'] = w['wide'] * (1 + d)
    if name == 'thick': c[:, 2] += .0185 * w['palm'] * w['thick'] * d; w['thick'] = w['thick'] * (1 + d)
    if name == 'digits': w['digits'] = w['digits'].clone(); w['digits'][:, i // 3, i % 3] *= 1 + d
    w['centre'] = c; return L.finish(w)

# every unknown of a wearing: name, which one, its spread (the standard deviation of its range)
UNKNOWN = [(k, i, s) for k, s in (('clock', R['turn'] / r3), ('tilt', R['tilt'] / r3), ('slide', R['slide'] / r3), ('radius', R['radius'][1] / r3), ('creep', R['creep'] / r3), ('fan', R['fan'] / r3)) for i in range(5)]
UNKNOWN += [('puck turn', 0, R['place_turn'] / r3), ('puck tilt', 0, R['place_tilt'] / 2), ('puck tilt', 1, R['place_tilt'] / 2), ('puck place', 0, R['place_mm'] / r3), ('puck place', 1, R['place_mm'] / r3), ('puck height', 0, R['lift'] * 1000 / math.sqrt(12)), ('nudge', 0, 1 / math.sqrt(12))]
UNKNOWN += [('palm', 0, .26 / math.sqrt(12)), ('fingers', 0, R['fingers'] / r3), ('wide', 0, R['wide'] / r3), ('thick', 0, R['thick'] / r3)] + [('digits', i, math.hypot(R['digit'], R['bone']) / r3) for i in range(15)]
NAMES = [k for k, _, _ in UNKNOWN]; SD = torch.tensor([s for _, _, s in UNKNOWN], dtype=F64)

def coarse(k):
    """look at every k-th reading only: quicker, for the fits"""
    global T, DT; T, DT = -(-750 // k), k / HZ

def double(w): return {k: (v.double() if torch.is_tensor(v) else v) for k, v in w.items()}
def slopes(P, w, mins, fast=0):
    """d reading / d unknown [B,T,3,U] in spreads, and / d joint [B,T,3,19] a degree; and the reading. fast: from one side only, over this many degrees (and a tenth as many spreads)"""
    f = lambda P, w: S.signal(P, w, mins)[0]
    if fast: s, turn = S.signal(P, w, mins); return torch.stack([(f(P, moved(w, k, i, .1 * fast * s_)) - s) / (.1 * fast) for k, i, s_ in UNKNOWN], -1), torch.stack([(f(P + fast * e, w) - s) / fast for e in torch.eye(19, dtype=F64)], -1), s, turn
    W = torch.stack([(f(P, moved(w, k, i, .25 * s)) - f(P, moved(w, k, i, -.25 * s))) / .5 for k, i, s in UNKNOWN], -1)
    J = torch.stack([(f(P + 2 * e, w) - f(P - 2 * e, w)) / 4 for e in torch.eye(19, dtype=F64)], -1); return W, J, *S.signal(P, w, mins)

def habits(pace, n=400, seed=5):
    """how our hands move at one pace: the joints' spread that stays all session [19,19], the rest by how far apart in time [T,19,19], and the middle"""
    g = torch.Generator().manual_seed(seed); P = torch.cat([L.reach(L.movements(100, 1500, g, knobs=dict(pace=(pace, pace * 1.001))), L.wearings(100, g))[:, 50:] for _ in range(n // 100)]).double(); mid = P.mean((0, 1)); P = P - mid; m = P.mean(1); Q = P - m[:, None]; N = Q.shape[1]
    f = torch.fft.rfft(Q, 2 * N, dim=1); C = torch.fft.irfft(torch.einsum('bfi,bfj->fij', f.conj(), f) / n, 2 * N, dim=0)[:T] / N; return m.T @ m / n, C, mid                                    # C[k][i,j]: joint i now with joint j k readings later

def bend_map():
    P = torch.tensor(L.OPEN, dtype=F64)[None, None] + 15; return torch.stack([(L.bends(P + e) - L.bends(P - e))[0, 0] / 2 for e in torch.eye(19, dtype=F64)], -1)       # [5,19]

def gate(t, known):
    """how free the movement is at each moment: 0 while it is known"""
    return torch.zeros_like(t) if known == 'all' else L.ease(((t - known) / .8).clamp(0, 1))

def lagged(hab, a):
    """the movement's spread between moment a and every moment [T,19,19]"""
    C0, C = hab[:2]; return torch.cat([C[1:a + 1].flip(0).transpose(1, 2), C[:T - a]]) + C0

def expected(A, G, s, turn, Rw, hab, wander=5., off=None, loose=0., rough=0.):
    """how the readings vary together, all moments and axes [3T,3T]: the wearing (A, slopes in spreads), the movement (G, slopes a degree), and all that is in the way.
    loose: a share of each reading that the simulator gets wrong, for about half a second at a time; rough: the same, but a new error each reading"""
    t = torch.arange(T, dtype=F64) * DT; eye = torch.eye(3, dtype=F64)
    Y = A @ A.T + (spread_of(G, hab) if G.any() else 0); c = s.clamp(-S.RAIL, S.RAIL); u = torch.linalg.solve(STEEL, c.T).T; sr = c.reshape(-1); lag = (t[:, None] - t).abs()
    Y = Y + R['fix'] ** 2 * torch.kron(u @ u.T, STEEL @ STEEL.T) + ((R['gain'] ** 2 / 3) * torch.outer(sr, sr) + R['offset'] ** 2 / 3) * eye.repeat(T, T); M = (turn @ Rw).reshape(3 * T, 3)
    world = 32. ** 2 + (R['metal'] ** 2 / 3) / 3 + wander ** 2 * (-lag / 5).exp(); Y = Y + (M @ M.T) * world.repeat_interleave(3, 0).repeat_interleave(3, 1); Y = Y + torch.diag(.25 + L.COUNT ** 2 / 12 + (0 if off is None else LOST * off.reshape(-1).double()))
    if rough: Y = Y + torch.diag((rough * c.norm(dim=1)).repeat_interleave(3) ** 2)
    if loose: n = c.norm(dim=1); Y = Y + torch.kron(loose ** 2 * torch.outer(n, n) * (-(lag / .5) ** 2).exp(), eye)
    return Y

def case(W, J, s, turn, Rw, w, hab, known=1., fixed={}, clip=True, loose=0., at=(275, 350, 425, 500, 575, 650, 725)):
    """one session: the share of each unknown's variation the readings explain by the end of 2, 5, 10, 20 and 30 s, and the spread of the five bends' errors at some moments.
    known: seconds of movement known at the start, or 'all'; fixed: {name: share of its usual spread that is left}"""
    e = gate(torch.arange(T, dtype=F64) * DT, known); sd = torch.tensor([fixed.get(k, 1.) for k in NAMES], dtype=F64); A = (W * sd).reshape(3 * T, -1); G = J * e[:, None, None]; off = (s.abs() > S.RAIL) & clip
    H = torch.linalg.cholesky(expected(A, G, s if clip else s.clamp(-1e9, 1e9), turn, Rw, hab, float(w['wander']), off, loose)); Z = torch.linalg.solve_triangular(H, A, upper=False) ** 2
    told = torch.stack([Z[:3 * n].sum(0) for n in (50, 125, 250, 500, 750)]); B = bend_map(); errs = []
    for a in at:
        x = torch.einsum('bi,sij,syj->bsy', B * e[a], lagged(hab, a), G)[:, :a + 1].reshape(5, -1); z = torch.linalg.solve_triangular(H[:3 * a + 3, :3 * a + 3], x.T, upper=False); errs.append(B @ (hab[0] + hab[1][0]) @ B.T * e[a] ** 2 - z.T @ z)
    return told, torch.stack(errs)

def model(path):
    sp = importlib.util.spec_from_file_location('pilot', f'{HERE}/simcap-live-pilot.py'); B = importlib.util.module_from_spec(sp); sp.loader.exec_module(B); d = torch.load(path, map_location='cpu', weights_only=False); net = B.Net(384); net.load_state_dict(d['state']); return net, B.SCALE, d['stats']

def standard(like):
    """the wearing in the middle of every range"""
    w = L.wearings(1, torch.Generator().manual_seed(0), ranges=dict(turn=0, tilt=0, slide=0, radius=(9, 0), creep=0, palm=(1., 1.), fingers=0, wide=0, thick=0, digit=0, bone=0, fan=0, place_mm=0, place_turn=0, place_tilt=0, offset=0, gain=0, nudge=(1., 1.))); w['centre'][:, 2] = .0185 + L.CHIP_Z + L.RANGES['lift'] / 2; w = {**w, 'fix': like['fix']}; return double(L.finish(w))

def worn(z):
    """the standard wearing with every unknown moved by z spreads"""
    w = standard({'fix': torch.eye(3)[None]})
    for (k, i, s), v in zip(UNKNOWN, z.tolist()): w = moved(w, k, i, v * s)
    return w

def seen(X, V, w, i):
    """session i's readings along the sensor's axes, as far as its calibration knows them [T,3], and which of them tell nothing: off the scale, or the last one repeated"""
    x = X[i, :, :3].double(); raw = torch.linalg.solve(w['fix'][i].double(), x.T).T; stuck = torch.cat([torch.zeros(1, dtype=torch.bool), (x[1:] == x[:-1]).all(-1)]); return (STEEL @ x.T).T, (raw.abs() > S.RAIL - 1) | stuck[:, None] | ~V[i][:, None]

def pushed(P, z, open_=False):
    """how far the fingers have turned the puck [T,3], degrees, for a movement and a wearing in spreads; open_: and its slopes, by joint [3,19] and by unknown [T,3,U]"""
    joints, zero, per = L.seat_map(); M = torch.zeros(3, 19, dtype=F64); M[:, joints] = torch.tensor(per, dtype=F64)[3:]; o = torch.zeros(19, dtype=F64); o[joints] = torch.tensor(zero, dtype=F64); j = NAMES.index('nudge'); k = 1 + z[j] * SD[j]; q = P.clone(); q[:, 1] = q[:, 1].clamp(max=50); one = (q - o) @ M.T
    if not open_: return one * k
    W = torch.zeros(len(P), 3, len(NAMES), dtype=F64); W[:, :, j] = one * SD[j]; J = M.expand(len(P), 3, 19).clone(); J[:, :, 1] *= (P[:, 1] < 50)[:, None]; return one * k, W, J * k

def fit(y, off, Rw, hab, P0, z0, known=False, before=None, given=1., near=False, worn_known=False, rounds=((1., 3), (.3, 4), (.1, 6), (.03, 8), (.01, 12)), wander=5., say=False, push=None):
    """the wearing (in spreads) and the movement that explain readings y [T,3] best, from a first guess (known: the movement is P0, only the wearing is looked for). rounds: how far off the
    simulator is allowed to be, and for how many steps, so that the fit is not caught in the first hollow it meets. before, given: the movement [T,19] of the first `given` seconds, when
    it is known (an open hand for a second otherwise). Every step is cut until it lowers the cost: the misfit, and how
    unusual the wearing and the movement are. Returns movement, wearing, and those three costs at the end.
    push: how far the puck has been turned [T,3], as the motion sensor has it, and how far off that may be [T,T]: three more numbers at every moment"""
    t = torch.arange(T, dtype=F64) * DT; mins = (t / 60)[None]; lim = torch.tensor([(0., 57), (0, 90), (0, 80)] + [(-10., 90), (0, 110), (0, 80), (-15, 15)] * 4, dtype=F64); e = gate(t, given)[:, None]; o = torch.tensor(L.OPEN, dtype=F64) if before is None else before; mean = o + e * (hab[2] - o); z = z0.clone(); keep = ~off.reshape(-1)
    if not known: K = torch.stack([lagged(hab, k) for k in range(T)]).transpose(1, 2).reshape(19 * T, 19 * T)
    times = lambda q: (K @ (q * e).reshape(-1)).view(T, 19) * e                                                             # the movement's own spread, times q
    if known: q = P = None; at = lambda q: P0
    else: q = first(hab, e, P0 - mean, times, *((1e-5, 1500) if near else ())); at = lambda q: (mean + times(q)).clamp(lim[:, 0], lim[:, 1])
    size = (y.clamp(-S.RAIL, S.RAIL).norm(dim=1)).repeat_interleave(3); base = None; C = 3; seen_ = lambda P, z: S.signal(P[None], worn(z), mins)[0][0]; all_ = y
    if push is not None: C = 6; all_ = torch.cat([y, push[0]], 1); keep = torch.cat([~off, off | True], 1).reshape(-1); size = torch.stack([size.view(T, 3), torch.zeros(T, 3, dtype=F64)], 1).reshape(-1); mag = seen_; seen_ = lambda P, z: torch.cat([mag(P, z), pushed(P, z)], 1)
    for loose, steps in rounds:
        wide = {}; now = None
        for _ in range(steps):
            P = at(q); w = worn(z); W, J, s, turn = (x[0] for x in slopes(P[None], w, mins, fast=min(1., max(.02, 10 * loose if loose > .01 else 0)))); 
            if push is not None: s_, W_, J_ = pushed(P, z, True); W, J, s = torch.cat([W, W_], 1), torch.cat([J, J_], 1), torch.cat([s, s_], 1)
            W = W * (not worn_known); A = W.reshape(C * T, -1)
            if not known: J = J * (P == mean + times(q))[:, None]                          # a joint at the end of its range: going further changes nothing
            G = J * e[:, :, None] * (not known)
            if base is None:
                base = expected(torch.zeros(3 * T, 1, dtype=F64), 0 * G, y, turn, Rw, hab, wander, off)
                if push is not None: both = torch.zeros(T, 6, T, 6, dtype=F64); both[:, :3, :, :3] = base.view(T, 3, T, 3); both[:, 3:, :, 3:] = torch.einsum('ij,ab->iajb', push[1], torch.eye(3, dtype=F64)); base = both.reshape(6 * T, 6 * T)
            noise = lambda m: base + torch.diag((m * loose * size) ** 2); N = wide.setdefault(1, torch.linalg.cholesky(noise(1)))
            def cost(z, q):
                r = (all_ - seen_(at(q), z)).reshape(-1) * keep; a = torch.linalg.solve_triangular(N, r[:, None], upper=False); return float((a ** 2).sum()), float((z ** 2).sum()), 0. if known else float((q * times(q)).sum())
            now = now or sum(cost(z, q)); line = lambda d: (W @ z).reshape(-1) + (0 if known else (J @ d[..., None])[..., 0].reshape(-1)); r = (all_ - s).reshape(-1) + line(None if known else P - mean); D = A @ A.T + (0 if known else spread_of(G, hab)); best = (now, z, q); held = line(None if known else times(q))
            for h, m in ((0, 1), (0, 3), (0, 10), (0, 40), (.1, 1), (1, 1), (10, 1), (100, 1), (1000, 1)):      # trust the slopes less and less: a looser fit, or a shorter step (h: how strongly the last answer is held on to)
                c = h / (1 + h); a = torch.cholesky_solve(((r - c * held) * keep)[:, None], torch.linalg.cholesky(noise(m) + D / (1 + h)))[:, 0]; z1, q1 = z if worn_known else c * z + A.T @ a / (1 + h), None if known else c * q + torch.einsum('txi,tx->ti', J, a.view(T, C)) / (1 + h)
                for k in (1., .4):
                    z2, q2 = z + k * (z1 - z), None if known else q + k * (q1 - q); c = sum(cost(z2, q2)); best = (c, z2, q2) if c < best[0] else best
            if say: print('   loose', loose, 'cost', round(now), '->', round(best[0]), flush=True)
            done = now - best[0] < (.001 if near else .003) * now; now, z, q = best
            if done: break
    return at(q), z, cost(z, q)

def first(hab, e, d, times, ridge=.02, steps=120):
    """the q whose movement comes closest to d: a first guess, smoothed to what our hands do"""
    q = torch.zeros_like(d); r = d.clone(); f = lambda v: times(times(v)) + ridge * times(v); b = times(d); r = b; p = r.clone(); rr = (r * r).sum()
    for _ in range(steps): Ap = f(p); a = rr / (p * Ap).sum().clamp(min=1e-12); q = q + a * p; r = r - a * Ap; new = (r * r).sum(); p = r + new / rr * p; rr = new
    return q

def spread_of(G, hab):
    C = G.shape[1]; Y = torch.empty(T, C, T, C, dtype=F64)
    for a in range(T): Y[a] = torch.einsum('xi,sij,syj->xsy', G[a], lagged(hab, a), G)
    Y = Y.reshape(C * T, C * T); return (Y + Y.T) / 2

def right(E, n=4000):
    """how often all five fingers come within .2, for bell-shaped errors with these spreads [k,5,5]"""
    H = torch.linalg.cholesky(E + 1e-9 * torch.eye(5, dtype=F64)); z = torch.randn(n, 5, dtype=F64, generator=torch.Generator().manual_seed(1)); return ((torch.einsum('kij,nj->kni', H, z).abs() < .2).all(-1).double().mean(1))

def spreads(w, i):
    """the wearing of session i, as `worn` takes it: every unknown in spreads"""
    w = double(S.pick(w, slice(i, i + 1))); p, f = w['palm'][0], w['fingers'][0]; q = standard(w)['D'][0].T @ w['D'][0]; turn = torch.stack([q[2, 1] - q[1, 2], q[0, 2] - q[2, 0], q[1, 0] - q[0, 1]]) / 2 / L.RAD
    v = {'clock': lambda j: w['clock'][0, j] - 180, 'radius': lambda j: w['radius'][0, j] / f - 9, 'nudge': lambda j: w['nudge'][0] - 1, 'puck turn': lambda j: turn[2], 'puck tilt': lambda j: turn[j], 'puck place': lambda j: w['centre'][0, j] / p * 1000 - R['place'][j],
         'puck height': lambda j: (w['centre'][0, 2] - .0185 * p * w['thick'][0] - L.CHIP_Z) * 1000 - R['lift'] * 500, 'palm': lambda j: p - 1, 'fingers': lambda j: f / p - 1, 'wide': lambda j: w['wide'][0] - 1, 'thick': lambda j: w['thick'][0] - 1, 'digits': lambda j: w['digits'][0, j // 3, j % 3] - 1}
    return torch.tensor([float(v.get(k, lambda j: w[k][0, j])(j)) / s for k, j, s in UNKNOWN], dtype=F64)

FLAT, FIST = torch.tensor([5., 3, 30] + [0., 0, 0, 0] * 4, dtype=F64), torch.tensor([48., 40, 60] + [v for d in (52, 75, 52, 80) for v in (80., 100, d, 0)], dtype=F64)
def opened(P, w):
    """the same movements with a flat hand, a fist and a flat hand for the first 7 seconds"""
    t = torch.arange(750, dtype=F64) / HZ; b = L.ease(((t - 2) / .7).clamp(0, 1)) - L.ease(((t - 4.7) / .7).clamp(0, 1)); return L.reach(torch.where((t < 7)[None, :, None], (FLAT + (FIST - FLAT) * b[:, None])[None], FLAT + (P - FLAT) * L.ease((t - 7).clamp(0, 1))[None, :, None]).float(), w)

def sessions(n, seed, pace):
    g = torch.Generator().manual_seed(60000 + seed); w = L.wearings(n, g); P = L.reach(L.movements(n, T, g, knobs=dict(pace=(pace, pace * 1.001))), w); return P, w, g

REST = {k: 0. for k in PUCK + HAND}; NONE = {k: 0. for k in RINGS}; TIGHT = {'clock': 1 / 3, 'tilt': 1 / 3, 'slide': 1 / 4, 'creep': 1 / 4, 'radius': 1.}
CASES = {'ordinary movement': {}, 'flat, fist, flat known': dict(known=7.), 'all movement known': dict(known='all'), 'everything known': dict(fixed={**REST, **NONE}), 'rings known': dict(fixed=NONE), 'puck and hand known': dict(fixed=REST),
         'rings within 5 degrees and 2 mm': dict(fixed=TIGHT), 'never off the scale': dict(clip=False), 'simulator 5 % off': dict(loose=.05)}

def tell(out, seed, n, pace):
    P, w, g = sessions(n, seed, pace); hab = habits(pace); mins = (torch.arange(T, dtype=F64) * DT / 60).expand(n, T); wd = double(w); Pd = P.double(); W, J, s, turn = slopes(Pd, wd, mins); Rw = L.wrist(wd, mins * 60); r = {}; t0 = time.time()
    for name, kw in CASES.items():
        if name not in os.environ.get('CASES', name).split(','): continue
        a = (W, J, s, turn)
        if kw.get('known') == 7.: a = slopes(opened(Pd, w).double(), wd, mins)                     # the movement itself changes
        q = [case(*(x[i] for x in a), Rw[i], S.pick(wd, i), hab, **kw) for i in range(n)]; told = torch.stack([x[0] for x in q]).mean(0); E = torch.cat([x[1] for x in q])
        r[name] = dict(told={k: [round(100 * float(v), 1) for v in told[-1][[j for j, m in enumerate(NAMES) if m == k]]] for k in dict.fromkeys(NAMES)}, by_time={k: [round(100 * float(told[a][[j for j, m in enumerate(NAMES) if m == k]].mean()), 1) for a in range(5)] for k in RINGS + ('puck turn', 'palm')}, right=round(100 * float(right(E).mean()), 1) if kw.get('known') != 'all' else None, spread=[round(float(v), 3) for v in E.diagonal(dim1=1, dim2=2).clamp(min=0).sqrt().mean(0)])
        print(name, r[name]['right'], r[name]['spread'], {k: r[name]['told'][k] for k in ('clock', 'slide', 'puck turn', 'palm')}, round(time.time() - t0), 's', flush=True)
    if os.environ.get('MODEL'):
        net, scale, _ = model(os.environ['MODEL'])
        with torch.no_grad(): X, Y, V = L.render(P, w, g); ok = ((net(X / scale)[0] - Y[..., :5]).abs().amax(-1) < .2)[:, 275:]; r['the model'] = dict(right=round(100 * float(ok[V[:, 275:]].float().mean()), 1)); print('the model', r['the model'])
    json.dump(dict(seed=seed, sessions=n, pace=pace, off_scale=round(100 * float((s.abs() > S.RAIL).any(-1).double().mean()), 1), cases=r), open(out, 'w'))

def shaky(hab, deg=3., memory=.3):
    """the same habits, with every joint also wandering a little by itself: hands are less smooth than our rules"""
    C = hab[1].clone(); return hab[0], C + deg ** 2 * (-(torch.arange(len(C), dtype=F64) / HZ) / memory).exp()[:, None, None] * torch.eye(19, dtype=F64), hab[2]

def free_thumb():
    """from here on the thumb passes through the fingers. Otherwise it slides round whatever it touches and, at the tipping point, flips to the other side: a thousandth of a degree can change a
    reading by 1000 uT, a wall no fit gets over. The recording is made the same way, so the fit is asked a fair question"""
    ring, T_ = L.ring, L.THUMB
    def rings(P, w, slide): pts, b = L.fingers_at(P, w); f = ring(*b, w, L.FINGERS, slide[..., 1:]); a, tb = L.thumb_at(P, w, None, 0); t = ring(*(x[:, :, None] for x in tb), w, T_, slide[..., :1]); return a, pts, [torch.cat([x, y], 2) for x, y in zip(t, f)]
    L.rings = rings

def whole(d, pace=.6, n=12, step=3, wander=5., loose=.01):
    """a saved `fit`: all that its hand and wearing would have the sensor say [T,3], with the Earth, offset, calibration and metal that suit it best, beside what was read (d['y'], where not d['off'])"""
    free_thumb(); _, w, _ = sessions(n, d['seed'], pace); coarse(step); m = torch.arange(T, dtype=F64) * DT; Rw = L.wrist(double(w), m.expand(n, T))[d['session']]; s, turn = S.signal(d['p'][None], worn(d['z']), (m / 60)[None]); s, turn = s[0], turn[0]
    y, off = d['y'], d['off']; zero = torch.zeros(3 * T, 1, dtype=F64), torch.zeros(T, 3, 19, dtype=F64); hab = (None, None, None); size = y.clamp(-S.RAIL, S.RAIL).norm(dim=1).repeat_interleave(3)
    N = expected(*zero, y, turn, Rw, hab, wander, off) + torch.diag((loose * size) ** 2); shared = expected(*zero, y, turn, Rw, hab, wander, ~off & off) - torch.eye(3 * T, dtype=F64) * (.25 + L.COUNT ** 2 / 12)
    return s + (shared @ torch.cholesky_solve(((y - s) * ~off).reshape(-1, 1), torch.linalg.cholesky(N))).view(T, 3)

def explain(out, seed, i, what, pace=.6, n=12, step=3):
    """`fit` on one session. Kept: truth and answer (movement, wearing in spreads), what each costs, and the readings"""
    P, w, g = sessions(n, seed, pace); P = opened(P.double(), w) if what == 'opening' else P; X, _, _ = L.render(P, w, g); net, scale, st = model(os.environ['MODEL'])
    with torch.no_grad(): mu, _, jo, _ = net(X / scale)
    free_thumb(); X, Y, V = L.render(P, w, g); mins = (torch.arange(750, dtype=F64) / HZ / 60).expand(n, 750); Rw = L.wrist(double(w), mins * 60)[i]; y, off = seen(X, V, w, i); hab = shaky(habits(pace))
    guess = (jo * torch.tensor(st[1]) + torch.tensor(st[0])).double(); start = P[i].double() if what in ('known', 'near') else guess[(i + 1) % n if what == 'other' else i].clamp(-10, 100); coarse(step); k = slice(None, None, step); hab = (hab[0], hab[1][k], hab[2]); kw = dict(before=P[i].double()[k], given=7.) if what == 'opening' else {}
    if os.environ.get('PUSH'):                                                                # what the motion sensor would have of the push: the truth, with the wrist's error adding up from reading to reading
        a = math.hypot(float(os.environ['PUSH']), .07) / HZ * math.sqrt(step); m = torch.arange(1, T + 1, dtype=F64); true = pushed(P[i].double()[k], spreads(w, i)); kw['push'] = (true + (a * torch.randn(T, 3, dtype=F64, generator=torch.Generator().manual_seed(900 + i))).cumsum(0), a ** 2 * torch.minimum(m[:, None], m) + .02 ** 2 * torch.eye(T, dtype=F64))
    p, z, cost = fit(y[k], off[k], Rw[k], hab, start[k], spreads(w, i) if what in ('near', 'worn') else torch.zeros(len(UNKNOWN), dtype=F64), known=what == 'known', worn_known=what == 'worn', **(dict(near=True, rounds=((.01, 40),)) if what == 'near' else {}), **kw); s, _ = S.signal(p[None], worn(z), mins[:1, k]); m = mins[0, k] * 60 >= 11; right = lambda b: round(100 * float(((b - Y[i][k][:, :5]).abs().amax(-1) < .2)[m & V[i][k]].float().mean()), 1)
    r = dict(what=what, seed=seed, session=i, cost=cost, readings=int((~off[k]).sum()), right=right(L.bends(p).float()), model=right(mu[i][k]), z=z, true_z=spreads(w, i), p=p, true_p=P[i][k].double(), y=y[k], off=off[k], fitted=s[0], model_bends=mu[i][k]); turn = lambda a: (a[1:] - a[:-1]) / DT; r['push_apart'] = float((turn(pushed(p, z)) - turn(pushed(r['true_p'], r['true_z']))).norm(dim=1).median()); torch.save(r, out); e = z - r['true_z']; f = lambda name: [round(float(v), 1) for v in e[[j for j, q in enumerate(NAMES) if q == name]]]
    print(what, i, 'misfit', round(cost[0]), 'for', r['readings'], 'readings | right', r['right'], 'model', r['model'], '| push', round(r['push_apart'], 2), 'deg/s apart | off by, in spreads: turn', f('clock'), 'slide', f('slide'), 'puck', f('puck turn'), flush=True)

if __name__ == '__main__':
    what, out, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]); n = int(sys.argv[4]) if len(sys.argv) > 4 else 6
    if what == 'fit': explain(out, seed, int(sys.argv[4]), sys.argv[5])
    else: tell(out, seed, n, float(sys.argv[5]) if len(sys.argv) > 5 else .6)
