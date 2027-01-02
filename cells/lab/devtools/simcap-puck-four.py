"""Do a few magnetic sensors inside one puck hold enough to read a hand? (2 January 2027; static/simcap/2027-01-02-four-in-a-puck-v1.md, whose rule was written first.) One still reading at a time: no search through movement, no network, nothing paid.

  python3 devtools/simcap-puck-four.py OUT.json KIND PEOPLE FIRST LAST LAYOUTS ERRORS
  KIND: tied      any bend as likely as any other, each finger's joints together: the ladder's first world, to check this method against it
        made      our own made-up movement, joints going their own ways
        people    recorded hands, from the folder in RECORDED (never in this repository); the 10 moments of each session that the ladder marks
  THUMB in the environment: real (if not given) is stopped by the fingers where they are; half as if they were always half bent, as the ladder had it and the first result here; free by nothing
  LAYOUTS: any of one,two,four,wide (LAYOUTS below). ERRORS: any of perfect,small,real (ERRORS below), or numbers: uT, and a room that is known

What is plausible is drawn as thousands of hands. The reading is let in little by little: hands that fit worse give way to ones that fit better, and all keep moving about among those that fit as well (simcap-puck-four.cpp). What is left is every hand that could have given the reading, each as often
as it should be, and the hand most of them agree with is the answer. If that is done right, it is right as often as it says it is. Each digit's magnet adds its own field, read from tables worked out once a hand, and the thumb is moved along its path until it clears the fingers. Writes scores only, never a hand.
"""
import ctypes, importlib.util, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s_ = importlib.util.spec_from_file_location('unlike', f'{HERE}/simcap-ladder-unlike.py'); U = importlib.util.module_from_spec(s_); s_.loader.exec_module(U); M, F, W, L, D = U.M, U.F, U.W, U.L, U.D; arr, ptr = F.arr, F.ptr
# mm from the puck's own chip: across to the little finger, towards the fingertips. All on a circle 24.5 mm across that the original board holds, its middle at MID
MID, SIDE = (11.17, -5.02), (5.02, 11.17); ring = lambda by: [(MID[0] + by * x, MID[1] + by * y) for x, y in ((-MID[0], -MID[1]), MID, SIDE, (-SIDE[0], -SIDE[1]))]
LAYOUTS = dict(one=ring(1)[:1], two=ring(1)[:2], four=ring(1), wide=ring(2)); ALL = ring(1) + ring(2); WHICH = dict(one=[0], two=[0, 1], four=[0, 1, 2, 3], wide=[4, 5, 6, 7])
ERRORS = dict(perfect=(.5, 0.), small=(2., .01), real=(5., .02)); ROOM, MOST = 2., (3000., 4915., 4915., 4915.)          # uT and share of the field; uT, the room's field; uT, where each chip stops
THUMB = os.environ.get('THUMB', 'real'); assert THUMB in ('real', 'half', 'free')
if THUMB == 'free': _at = L.thumb_at; L.thumb_at = lambda P, w, pts, steps=0: _at(P, w, pts, 0)
HANDS, MOVES, LEAST = 4000, 4, .2                                                                                    # how many, how often they move at each step, and how small their steps may get
# three numbers a digit move its ring: the thumb's three joints, a finger's knuckle, second joint and sideways. The last joint does not move the ring; it follows the second
JOINTS = [0, 1, 2] + [3 + 4 * k + j for k in range(4) for j in (0, 1, 3)]; SIZE = (97, 97, 17); LOW = [0, -10, -10] + [-30, -15, -30] * 4; HIGH = [70, 90, 90] + [95, 125, 30] * 4; STEP = [(b - a) / (SIZE[j % 3] - 1) for j, (a, b) in enumerate(zip(LOW, HIGH))]; Z = np.linspace(-4, 4, 161)
def hand(x): P = torch.zeros(len(x), 19); P[:, JOINTS] = torch.as_tensor(x).float(); P[:, 5::4] = .64 * P[:, 4::4]; return P

def plausible(kind):
    """what hands are like, as bell-curve numbers: each joint at 161 places along the number it follows, which number that is, and how the numbers hang together. From made-up movement, and none that is marked"""
    share = torch.distributions.Normal(0., 1.).cdf(torch.as_tensor(Z).float())
    if kind == 'tied': return D.hand(share[:, None].expand(-1, 5))[:, JOINTS].T.double().numpy().copy(), np.repeat(np.arange(5), 3).astype(np.int32), np.eye(5)
    x = []
    for k in range(400): s = 700000 + k; b = M.move('made', k, s); x.append(U.joints('made', k, s, b)[20::24])
    x = torch.cat(x).float()[:, JOINTS]; score = torch.distributions.Normal(0., 1.).icdf((x.argsort(0).argsort(0) + .5) / len(x)); return (torch.quantile(x, share, 0).T.double().numpy() + 1e-4 * Z).copy(), np.arange(15, dtype=np.int32), np.linalg.cholesky(.99 * np.corrcoef(score.T.double().numpy()) + .01 * np.eye(15))

PUSH = (41, 41, 17, 17)                                                                                              # places for the thumb's three joints and how far along its path it is pushed
def tables(w, sites=ALL, thumb=None):
    """what each digit's magnet adds, wherever its three joints are [5,places,3 a site] uT in the puck's axes; and, for a thumb the fingers stop, the thumb's over its joints and how far it is pushed [places,3 a site], and the hand's sizes"""
    thumb = thumb or THUMB; usual = L.wearings(1, torch.Generator().manual_seed(0), ranges=F.N.ranges(0.))['D'][0]; at = [w['centre'] + L.mv(w['D'].transpose(1, 2), (usual @ torch.tensor([x / 1000, y / 1000, 0.])).to(w['D'])) for x, y in sites]; grid = lambda size: torch.cartesian_prod(*[torch.linspace(0, 1, n) for n in size]); t = grid(SIZE)
    def adds(R, T, n): R = [v.reshape(1, n * T, 1, 3) for v in R]; return torch.cat([L.mv(w['D'][:, None], L.field(R, c[:, None].expand(1, n * T, 3)))[0].view(T, n, 3) for c in at], -1)
    slid = lambda T: w['slide'][:, None].expand(1, T, 5); lo, hi = torch.tensor(LOW).float(), torch.tensor(HIGH).float(); half = U.HALF[0]; place = lambda t: torch.cat([lo[:3] + t[:, :3] * (hi - lo)[:3], half[JOINTS][3:].expand(len(t), -1)], 1)
    def four(x): P = hand(x)[None]; return adds(L.ring(*L.fingers_at(P, w)[1], w, L.FINGERS, slid(len(x))[..., 1:]), len(x), 4)
    def own(x, k=None): P = hand(x)[None]; b = L.thumb_at(P, w, L.fingers_at(P, w)[0], **({} if k is None else dict(steps=0, start=k)))[1]; return adds(L.ring(*(v[:, :, None] for v in b), w, L.THUMB, slid(len(x))[..., :1]), len(x), 1)
    with torch.no_grad():
        tab = torch.cat([four(x) for x in torch.cat([half[JOINTS][:3].expand(len(t), 3), lo[3:] + t.repeat(1, 4) * (hi - lo)[3:]], 1).split(4000)]); tab = torch.cat([torch.zeros_like(tab[:, :1]) if thumb == 'real' else torch.cat([own(x) for x in place(t).split(4000)]), tab], 1).transpose(0, 1).contiguous().numpy()
        if thumb != 'real': return tab, None, None
        g = grid(PUSH); push = torch.cat([own(place(v), v[:, 3]) for v in g.split(8000)])[:, 0].contiguous().numpy()
    size = w['palm']; body = torch.cat([v.reshape(-1).double() for v in (w['fan'][:, 0], w['tlen'], w['cmc'], size, w['wide'], .017 * w['fingers'], .024 * size * w['thick'], torch.tensor(L.FAN) + w['fan'][0, 1:], w['len'], w['roots'])]).numpy().copy(); assert len(body) == 39; return tab, push, body
def only(world, col): return tuple(np.ascontiguousarray(v[..., col]) if i < 2 and v is not None else v for i, v in enumerate(world))
def given(world): tab, push, body = world; none = ctypes.c_void_p(0); return (none,) * 3 if body is None else (ptr(push), ptr(np.array(PUSH, np.int32)), ptr(body))
def read(world, x, more=False):
    """what hands x [T,15] read [T,3 a site]; more: and how far the thumb was pushed [T], and how each joint changes the reading [T,15,3 a site]"""
    x = arr(np.ascontiguousarray(x)); tab = world[0]; m = tab.shape[-1]; assert m <= 12; out, slopes = np.zeros((len(x), m + 1)), np.zeros((len(x), 15, m)); fast().feels(ptr(tab), m, ptr(np.array(SIZE, np.int32)), ptr(arr(LOW)), ptr(arr(STEP)), m, *given(world), ptr(x), len(x), ptr(out), ptr(slopes)); return (out[:, :m], out[:, m], slopes) if more else out[:, :m]

_lib = None
def fast():
    global _lib
    if _lib is None: at = tempfile.mkdtemp(prefix='simcap-four-'); out = os.path.join(at, 'four.so'); subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-fno-finite-math-only', '-shared', '-fPIC', '-o', out, f'{HERE}/simcap-puck-four.cpp'], check=True); _lib = ctypes.CDLL(out); shutil.rmtree(at)
    return _lib
def could_be(world, z, sure, like, seed, hands=HANDS, moves=MOVES, least=LEAST, show=1000):
    """the hands [show,15] that could have given the reading z [m], and how it went: steps, and the share of moves taken at the end"""
    places, goes, chol = like; tab = world[0]; places, chol, z, sure = [arr(np.ascontiguousarray(v)) for v in (places, chol, z, sure)]; out, took = np.zeros((show, 16)), np.zeros(3); on = np.flatnonzero(np.diag(sure)); root = np.zeros_like(sure); root[np.ix_(on, on)] = np.linalg.cholesky(np.linalg.inv(sure[np.ix_(on, on)])) if len(on) else 0; size = np.array(SIZE, np.int32)
    n = fast().narrowed(ptr(tab), tab.shape[-1], ptr(size), ptr(arr(LOW)), ptr(arr(STEP)), len(z), ptr(places), ptr(goes), len(Z), ptr(chol), len(chol), ptr(z), ptr(sure), *given(world), hands, moves, ctypes.c_double(least), ptr(arr(root)), ctypes.c_uint64(seed), show, ptr(out), ptr(took)); return out[:, :15], out[:, 15] / max(1, len(on)), float(took[0])

def noisy(z, errors, known, seed):
    """readings [T,m] as chips would give them, and how sure each number is [T,m,m]. Chance for each chip, and the room's share the same for all; what is past a chip's range says nothing"""
    T, m = z.shape; g = np.random.default_rng(seed); e, room = g.standard_normal((T, 12)), ROOM * g.standard_normal((T, 3)) * (not known); size = lambda v: np.sqrt(errors[0] ** 2 + (errors[1] * np.linalg.norm(v.reshape(T, -1, 3), axis=2)) ** 2).repeat(3, 1); gone = (np.abs(z.reshape(T, -1, 3)).max(2) > np.array(MOST[:m // 3])).repeat(3, 1)
    z = z + e[:, :m] * size(z) + np.tile(room, m // 3); sure = np.zeros((T, m, m))
    for t in range(T): on = np.flatnonzero(~gone[t]); R = np.diag(size(z)[t] ** 2) + (not known) * ROOM ** 2 * np.tile(np.eye(3), (m // 3, m // 3)); sure[np.ix_([t], on, on)] = np.linalg.inv(R[np.ix_(on, on)])
    return z, sure, gone.reshape(T, -1, 3)[..., 0].mean()

def one(kind, seed, k, layouts, errors, like, **how):
    w = F.worn(W.numbers(24, seed), 1., torch.float32); w['nail'] = False; w = {a: v[k:k + 1] if torch.is_tensor(v) and v.dim() and len(v) == 24 else v for a, v in w.items()}; s = 10 * seed + k
    if kind == 'tied': b = torch.rand(10, 5, generator=torch.Generator().manual_seed(s)); P = D.hand(b)
    else: b = M.move(kind, k, s); P = U.joints(kind, k, s, b)[4::5][54::5]; b = b[4::5][54::5]
    tab = tables(w); x = P[:, JOINTS].double().numpy(); true = b.clamp(0, 1).double().numpy(); out = dict(session=k, cells={}, outside=round(float(((x < LOW) | (x > HIGH)).any(1).mean()), 2))
    for name in layouts:
        col = [3 * i + a for i in WHICH[name] for a in range(3)]; t = only(tab, col); clean = read(t, x)
        for err in errors:
            t0 = time.time(); z, sure, past = noisy(clean, ERRORS.get(err) or (float(err), 0.), err not in ERRORS, s + 17); right, says, took, near = [], [], [], []
            for j in range(10): y, miss, share = could_be(t, z[j], sure[j], like, 100 * s + j, **how); fit = miss < 9; near.append(fit.mean()); y = y[fit] if fit.any() else y; h, c = M.answer(L.bends(hand(y)).numpy(), None, np.ones(len(y)), torch.Generator().manual_seed(s + j)); right.append(np.abs(h.double().numpy() - true[j]) < .2); says.append(c); took.append(share)
            r = np.array(right); out['cells'][f'{name} {err}'] = dict(right=[int(v) for v in r.all(1)], each=[[int(v) for v in r[:, f]] for f in range(5)], sure=[round(v, 2) for v in says], past=round(float(past), 2), moves=round(min(took), 2), fit=round(float(np.mean(near)), 2), seconds=round(time.time() - t0, 1))
    return out

if __name__ == '__main__':
    torch.set_num_threads(1); out, kind, seed, first, last, layouts, errors = sys.argv[1:8]; like = plausible(kind); res = []
    for k in range(int(first), int(last)):
        t0 = time.time(); res.append(one(kind, int(seed), k, layouts.split(','), errors.split(','), like)); print(kind, k, {n: 10 * sum(v['right']) for n, v in res[-1]['cells'].items()} if kind != 'people' else 'done', round(time.time() - t0), 's', flush=True)
        json.dump(dict(kind=kind, thumb=THUMB, people=int(seed), hands=HANDS, places={n: [[round(c, 2) for c in p] for p in LAYOUTS[n]] for n in layouts.split(',')}, errors={e: ERRORS.get(e) or [float(e), 0] for e in errors.split(',')}, sessions=res), open(out, 'w'))
