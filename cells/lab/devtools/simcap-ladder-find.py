"""Following many possible hands that each find the set-up too (30 December 2026; the rule is step 3 of static/simcap/2026-12-29-ladder-v1.md). No network, no training.

  python3 devtools/simcap-ladder-find.py OUT.json SETUPS.pt SENSORS [SPREAD=1] [FIRST=0] [LAST=24] [KEPT=60] [SEED0=500] [told]

Five free fingers; the session, its movement and its noise are those of simcap-ladder-ceiling.py. SETUPS.pt (simcap-ladder-net.py) holds the true set-ups, which are used to make the readings and for nothing else, unless 'told'.
A possible hand here is an account of the session so far: which finger set off when (each stroke's beginning, how long it takes, how far it goes) and 55 numbers for the set-up: hand size and bone lengths, how each
ring sits, where the puck sits. All it knows of these at the start is how widely they vary, and that the hand is open and still. Every third reading each account is fitted again to the last readings (a Kalman filter
forwards and a smoother backwards, over and over, about what the magnet model says of that very hand), and is then tried with something changed: one finger more has set off; a stroke never was, went elsewhere or was
another finger's. The accounts that fit best and are not all alike go on. Now and then everything is fitted from the start. When even the best no longer fits it goes back a second or so and looks more widely; an
answer once given is never changed. The answer is all accounts together, the better fitting counting for more. The work is done by simcap-ladder-find.cpp, built when first needed.
"""
import ctypes, importlib.util, json, math, os, shutil, subprocess, sys, tempfile, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True
def load(f): s = importlib.util.spec_from_file_location(f.replace('-', '_'), f'{HERE}/{f}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
N = load('simcap-ladder-net'); C_ = load('simcap-ladder-ceiling'); D, L = N.D, N.L; KN, R3 = N.KNOTS, 3 ** .5
PARTS = dict(palm=1, fingers=1, wide=1, thick=1, digit=5, bone=15, fan=5, turn=5, tilt=5, slide=5, radius=5, spin=1, lean=2, place=2, lift=1); P = sum(PARTS.values()); ROOM = 6      # and six for the room: Earth's field and the gyro's steady error, wanted only where there is a field (simcap-ladder-worlds.py)
NAIL = dict(clock=0., turn=10, tilt=10, along=4., slide=2, out=8., radius=1)                    # a magnet on the nail instead of a ring: on the back of the end bone, and how far off it may sit (degrees, mm)
# how it follows. noise: allowed for, uT. trust: how far an account's fit is trusted for the answer. cut: how much worse than the best (log) an account may be and still go on, and least: how many go on whatever. step:
# readings between looks. far: how many readings back are gone over. starts: how many set-ups to start from. late: how many accounts go on once things are settled. whole: how often, in readings, all of it is gone over, when
# the best `look` accounts have every stroke of the last `reach` readings thought about again. rounds: how often one look is gone over while even the best misses the last readings, the best `few` then trying everything.
# amiss: how much (in noise, squared; .7 is right) the last 60 readings may be missed by before their strokes are thought about again. blurred: how much the last 6 may be missed by (as amiss) before what is tried is also fitted blurred. slow, most: how patient a fit that is not yet good is, and how many times over it is tried. again: whether to go back a little when it has lost its way. share: allowed for besides, as a share of all that a sensor reads, for a hand that is not quite the one believed in
WAYS = dict(noise=.6, trust=.5, cut=30, step=3, far=100, starts=12, late=20, whole=15, rounds=4, look=5, slow=12, reach=50, most=12, least=8, few=12, again=1, amiss=.9, blurred=5., share=0.)

def worn(u, spread=1., dtype=torch.float32, nail=False):
    """set-ups from [n,P] numbers, each of mean 0 and spread 1 over the ways a device is worn; as L.wearings makes them. nail: the magnets on the nails, off from there by the same numbers"""
    u = u.to(dtype); q, n = L.RANGES, len(u); w = {k: v.to(dtype) if torch.is_tensor(v) else v for k, v in L.wearings(n, torch.Generator().manual_seed(0), ranges=N.ranges(0.)).items()}; s, i = {}, 0
    for k, m in PARTS.items(): s[k] = u[:, i:i + m] * spread; i += m
    a = lambda k, name=None: s[k] * q[name or k] / R3; w['palm'] = 1 + s['palm'][:, 0] * (q['palm'][1] - 1) / R3; w['fingers'] = w['palm'] * (1 + a('fingers')[:, 0]); w['wide'], w['thick'] = 1 + a('wide')[:, 0], 1 + a('thick')[:, 0]
    w['digits'] = (1 + a('digit')[:, :, None]) * (1 + a('bone').view(n, 5, 3)); w['fan'] = a('fan')
    w['clock'], w['tilt'], w['slide'] = 180 + a('turn'), a('tilt'), a('slide'); w['radius'] = (q['radius'][0] + s['radius'] * q['radius'][1] / R3) * w['fingers'][:, None]
    if nail: k = NAIL; b = lambda name: s[name] * k[name] / R3; w['clock'], w['tilt'], w['slide'], w['radius'] = k['clock'] + b('turn'), b('tilt'), k['along'] + b('slide'), (k['out'] + b('radius')) * w['fingers'][:, None]
    w['nail'] = nail; x, y = (s['lean'] * q['place_tilt'] / 2 * L.RAD).unbind(1); spin = (q['chip'] + s['spin'][:, 0] * q['place_turn'] / R3) * L.RAD - math.atan2(L.CHIP[1], L.CHIP[0]); w['D'] = L.device_from_hand(spin, torch.sqrt(x * x + y * y + 1e-24), torch.atan2(y, x + 1e-15))
    place = L.vec(q['place'][0] + a('place', 'place_mm')[:, 0], q['place'][1] + a('place', 'place_mm')[:, 1]) / 1000 * w['palm'][:, None]; w['centre'] = torch.cat([place, (.0185 * w['palm'] * w['thick'] + L.CHIP_Z + q['lift'] * (spread / 2 + s['lift'][:, 0] / 12 ** .5))[:, None]], 1); return L.finish(w)

_x = torch.linspace(0, 1, KN); _b = torch.full((5, KN, 5), .5); _b[range(5), :, range(5)] = _x; POSES = torch.cat([D.hand(_b.view(-1, 5)), D.hand(torch.full((1, 5), .5))])
def magnets(P_, w):
    """the five magnets of hands P_ [n,m,19]: L.rings, or on the nails"""
    n, m = P_.shape[:2]; slide = w['slide'][:, None].expand(n, m, 5)
    if not w.get('nail'): return L.rings(P_, w, slide)[2]
    pts, _ = L.fingers_at(P_, w); q = P_[..., 3:].unflatten(-1, (4, 4)); yaw = (torch.tensor(L.FAN, dtype=P_.dtype) + q[..., 3] + w['fan'][:, None, 1:]) * L.RAD; a = q[..., :3].cumsum(-1)[..., 2] * L.RAD; s, c, ca, sa = yaw.sin(), yaw.cos(), a.cos(), a.sin()
    f = L.ring(pts[..., 2, :], L.vec(s * ca, c * ca, sa), L.vec(-s * sa, -c * sa, ca), L.vec(c, -s, torch.zeros_like(c)), w['len'][:, None, :, 2], w, L.FINGERS, slide[..., 1:]); t = L.ring(*(x[:, :, None] for x in L.thumb_at(P_, w, pts)[1]), w, L.THUMB, slide[..., :1]); return [torch.cat([x, y], 2) for x, y in zip(t, f)]
def felt(w, sensors):
    """[n,5,KNOTS,3 a sensor], [n,3 a sensor]: simcap-ladder-net.py's tables for these set-ups"""
    m, k = len(w['palm']), len(POSES); R = magnets(POSES.to(w['palm']).expand(m, k, 19), w); F = torch.cat([L.mv(w['D'][:, None], L.field(R, c[:, None].expand(m, k, 3))) for c in sites(w)[:sensors]], -1); return (F[:, :-1] - F[:, -1:]).view(m, 5, KN, 3 * sensors), F[:, -1]
def sites(w): usual = L.wearings(1, torch.Generator().manual_seed(0), ranges=N.ranges(0.))['D'][0]; return w['centre'], w['centre'] + L.mv(w['D'].transpose(1, 2), (usual @ N.SECOND).to(w['D']))

_lib = None
def fast():
    """the compiled part, told the magnet's shape: the disc's 120 points as a point magnet and three corrections, which is the same from about 7 mm on"""
    global _lib
    if _lib is None:
        at = tempfile.mkdtemp(prefix='simcap-find-'); out = os.path.join(at, 'find.so'); subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-fno-finite-math-only', '-mprefer-vector-width=512', '-funroll-loops', '-shared', '-fPIC', '-o', out, f'{HERE}/simcap-ladder-find.cpp'], check=True); _lib = ctypes.CDLL(out); shutil.rmtree(at); _lib.follow.restype = ctypes.c_int
        q = L.nodes(torch.float64, 'cpu'); r2, z = (q * q).sum(1), q[:, 2]; c = [3 * float(((3 * z ** 2 - r2) / 2).mean()), 5 * float(((35 * z ** 4 - 30 * z ** 2 * r2 + 3 * r2 ** 2) / 8).mean()), 7 * float(((231 * z ** 6 - 315 * z ** 4 * r2 + 105 * z ** 2 * r2 ** 2 - 5 * r2 ** 3) / 16).mean())]
        usual = L.wearings(1, torch.Generator().manual_seed(0), ranges=N.ranges(0.))['D'][0]; _lib.magnet(*[ctypes.c_double(v) for v in c + [.1 * L.MOMENT]], ptr((usual @ N.SECOND).double().numpy()))
    return _lib
def ptr(a): return None if a is None else a.ctypes.data_as(ctypes.POINTER(ctypes.c_double))
def arr(a): return None if a is None else np.ascontiguousarray(a.double().numpy() if torch.is_tensor(a) else a, dtype=np.float64)

def reading(b, u, sensors, spread=1., soft=.7e-4, nail=False):
    """the compiled part's reading of bends b [5] with set-up u [P], its slopes, and how far off it may be for want of knowing just where the thumb rests (uT). soft=0: exactly as the simulator stops the thumb"""
    m = 3 * sensors; r, off, Hb, Hs = np.zeros(m), np.zeros(m), np.zeros((m, 5)), np.zeros((m, ROOM + P)); b, u = arr(b), np.concatenate([np.zeros(ROOM), arr(u)]); fast().worn(int(nail)); fast().felt(ptr(b), ptr(u), m, ctypes.c_double(spread), None, None, ptr(r), ptr(Hb), ptr(Hs), ptr(off), ctypes.c_double(soft)); return r, Hb, Hs[:, ROOM:], off ** .5

def follow(z, sensors, spread=1., kept=60, told=None, seed=1, first=None, every=25, gyro=None, nail=False, **ways):
    """z [T,3 a sensor], not a number where a reading is missing: every second the possible hands' bends [marks,kept,5], how unsure each is [marks,kept,5,5], their weights, their set-ups, and how well all readings so far were foreseen (log). gyro [T,3], deg/s in the puck's axes: there is an Earth field to be found. first: what is known of the fit beforehand, its
    mean [55] and how unsure each number is [55], or all of them together [55,55] when an earlier session taught it"""
    q = {**WAYS, **ways}; z = arr(z); z = np.where(np.isnan(z), 1e9, z); T, m = z.shape; M = T // every; x, c, w, e = np.zeros((M, kept, 5 + ROOM + P)), np.zeros((M, kept, 5, 5)), np.zeros((M, kept)), np.zeros((M, 4)); mean, cov = first or (np.zeros(P), np.ones(P)); cov = arr(cov); full = None
    if cov.ndim == 2: full = np.eye(ROOM + P); full[ROOM:, ROOM:] = cov; cov = np.diag(cov).copy(); q['starts'] = 1                                       # taught by an earlier session
    fast().taught(ptr(full)); t, d = [arr(v) for v in told] if told else (None, None)
    mean, cov, gyro = np.concatenate([np.zeros(ROOM), arr(mean)]), np.concatenate([np.full(ROOM, float(gyro is not None)), arr(cov)]), arr(gyro); fast().worn(int(nail)); n = fast().follow(ptr(z), T, m, ctypes.c_double(spread), ptr(t), ptr(d), ptr(gyro), ptr(mean), ptr(cov), kept, ptr(np.array([q[k] for k in WAYS], float)), seed, every, ptr(x), ptr(c), ptr(w), ptr(e)); assert n == M, 'it broke down'
    return x[..., :5], c, w, x[..., 5 + ROOM:], e

def learned():
    """what the last session followed taught about the fit, by its best account: the 55 numbers and how unsure it is of them [55,55]"""
    x, c = np.zeros(ROOM + P), np.zeros((ROOM + P, ROOM + P)); fast().learned(ptr(x), ptr(c)); return x[ROOM:], c[ROOM:, ROOM:]

def answers(b, c, w, truth, g):
    """each mark: is the whole hand right, how sure it is, and each finger. truth [marks,5] only marks the answers"""
    out = []
    for k in range(len(b)):
        i = torch.multinomial(torch.from_numpy(w[k]), 400, replacement=True, generator=g).numpy(); l = np.linalg.cholesky((c[k][i] + c[k][i].transpose(0, 2, 1)) / 2 + 1e-9 * np.eye(5)); q = b[k][i] + (l @ torch.randn(400, 5, 1, generator=g).double().numpy())[..., 0]; sure, hit = D.best(torch.from_numpy(q).clamp(0, 1).float(), truth[k]); out.append([bool(hit.all()), sure] + [bool(v) for v in hit])
    return out

def session(tab, mid, sensors, seed, T=500, noise=.5):
    """simcap-ladder.py's own: the same seed gives the same movement and, with one sensor, the same noise"""
    g = torch.Generator().manual_seed(seed); b = D.moves(1, T, (0, 1, 2, 3, 4), g)[0]; t, m = C_.table(tab[..., :3 * sensors], mid[:3 * sensors]); z = D.added(t, m, b, sensors).permute(1, 0, 2).flatten(1); return b, z + noise * torch.randn(z.shape, generator=g), g

if __name__ == '__main__':
    torch.set_num_threads(1); a = sys.argv[1:]; told = 'told' in a; a = [v for v in a if v != 'told']; out, path, sensors = a[0], a[1], int(a[2]); spread, first, last, kept, seed0 = [f(v) for f, v in zip((float, int, int, int, int), a[3:] + ['1', '0', '24', '60', '500'][len(a) - 3:])]
    T, M = torch.load(path); res = []; ways = json.loads(os.environ.get('WAYS', '{}'))
    for k in range(first, last):
        t0 = time.time(); b, z, g = session(T[k], M[k], sensors, seed0 + k)
        try: x, c, w, s, e = follow(z, sensors, spread, kept, (T[k][..., :3 * sensors], M[k][:3 * sensors]) if told else None, seed0 + k, **ways); r = answers(x, c, w, b[24::25], g)
        except AssertionError: r, e = [[False, 0.] + [False] * 5] * (len(z) // 25), np.full((1, 4), np.nan)                   # it broke down: every answer counts as wrong
        res.append(dict(session=k, right=[int(v[0]) for v in r], sure=[round(v[1], 2) for v in r], each=[[int(q) for q in v[2:]] for v in r], foreseen=None if np.isnan(e[-1, 0]) else round(float(e[-1, 0])), accounts=int(np.nan_to_num(e[-1, 1])), seconds=round(time.time() - t0))); s = [100 * np.mean(v['right'][10:20]) for v in res]; print(k, ''.join(map(str, res[-1]['right'])), 'foreseen', res[-1]['foreseen'], res[-1]['seconds'], 's; so far', round(float(np.mean(s)), 1), flush=True)
        json.dump(dict(sensors=sensors, spread=spread, kept=kept, told=told, ways={**WAYS, **ways}, sessions=res), open(out, 'w'))
