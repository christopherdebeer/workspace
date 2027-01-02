"""Do a few magnetic sensors inside one puck hold enough to read a hand? (2 January 2027; static/simcap/2027-01-02-four-in-a-puck-v1.md, whose rule was written first.) One still reading at a time: no search through movement, no network, nothing paid.

  python3 devtools/simcap-puck-four.py OUT.json KIND PEOPLE FIRST LAST LAYOUTS ERRORS
  KIND: tied      any bend as likely as any other, each finger's joints together: the ladder's first world, to check this method against it
        made      our own made-up movement, joints going their own ways
        people    recorded hands, from the folder in RECORDED (never in this repository); the 10 moments of each session that the ladder marks
  THUMB=free in the environment: a thumb that no finger ever stops, to see whether the way it is stopped decides anything
  LAYOUTS: any of one,two,four,wide (LAYOUTS below). ERRORS: any of perfect,small,real (ERRORS below), or numbers: uT, and a room that is known

What is plausible is drawn as thousands of hands. The reading is let in little by little: hands that fit worse give way to ones that fit better, and all keep moving about among those that fit as well (simcap-puck-four.cpp). What is left is every hand that could have given the reading, each as often
as it should be, and the hand most of them agree with is the answer. If that is done right, it is right as often as it says it is. As in the ladder's world each finger's magnet adds its own field, the thumb being stopped by the others as if they were half bent. Writes scores only, never a hand.
"""
import ctypes, importlib.util, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s_ = importlib.util.spec_from_file_location('unlike', f'{HERE}/simcap-ladder-unlike.py'); U = importlib.util.module_from_spec(s_); s_.loader.exec_module(U); M, F, W, L, D = U.M, U.F, U.W, U.L, U.D; arr, ptr = F.arr, F.ptr
# mm from the puck's own chip: across to the little finger, towards the fingertips. All on a circle 24.5 mm across that the original board holds, its middle at MID
MID, SIDE = (11.17, -5.02), (5.02, 11.17); ring = lambda by: [(MID[0] + by * x, MID[1] + by * y) for x, y in ((-MID[0], -MID[1]), MID, SIDE, (-SIDE[0], -SIDE[1]))]
LAYOUTS = dict(one=ring(1)[:1], two=ring(1)[:2], four=ring(1), wide=ring(2)); ALL = ring(1) + ring(2); WHICH = dict(one=[0], two=[0, 1], four=[0, 1, 2, 3], wide=[4, 5, 6, 7])
ERRORS = dict(perfect=(.5, 0.), small=(2., .01), real=(5., .02)); ROOM, MOST = 2., (3000., 4915., 4915., 4915.)          # uT and share of the field; uT, the room's field; uT, where each chip stops
if os.environ.get('THUMB') == 'free': _at = L.thumb_at; L.thumb_at = lambda P, w, pts, steps=0: _at(P, w, pts, 0)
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

def tables(w, sites=ALL):
    """[5,places,3 a site] uT in the puck's axes: what each digit's magnet adds, wherever its three joints are, the other fingers half bent"""
    usual = L.wearings(1, torch.Generator().manual_seed(0), ranges=F.N.ranges(0.))['D'][0]; at = [w['centre'] + L.mv(w['D'].transpose(1, 2), (usual @ torch.tensor([x / 1000, y / 1000, 0.])).to(w['D'])) for x, y in sites]; axes = [torch.linspace(0, 1, n) for n in SIZE]; t = torch.cartesian_prod(*axes); out = []
    def felt(P, digits): T = len(P); R = L.rings(P[None], w, w['slide'][:, None].expand(1, T, 5))[2]; R = [v[:, :, digits].reshape(1, len(digits) * T, 1, 3) for v in R]; return torch.cat([L.mv(w['D'][:, None], L.field(R, c[:, None].expand(1, len(digits) * T, 3)))[0].view(T, len(digits), 3) for c in at], -1)
    lo, hi = torch.tensor(LOW).float(), torch.tensor(HIGH).float(); half = U.HALF[0]; fingers = torch.cat([half[JOINTS][:3].expand(len(t), 3), lo[3:] + t.repeat(1, 4) * (hi - lo)[3:]], 1); thumb = half[JOINTS].expand(len(t), -1).clone(); thumb[:, :3] = lo[:3] + t * (hi - lo)[:3]
    with torch.no_grad(): four = torch.cat([felt(hand(x), [1, 2, 3, 4]) for x in fingers.split(4000)]); own = torch.cat([felt(hand(x), [0]) for x in thumb.split(4000)])
    return torch.cat([own, four], 1).transpose(0, 1).contiguous().numpy()
def read(tab, x):
    """what hands x [T,15] read from those tables [T,3 a site]"""
    out = 0
    for f in range(5):
        v = np.stack([np.clip((x[:, 3 * f + a] - LOW[3 * f + a]) / STEP[3 * f + a], 0, SIZE[a] - 1.000001) for a in range(3)]); i = v.astype(int); t = v - i
        for c in np.ndindex(2, 2, 2): out = out + np.prod([t[a] if c[a] else 1 - t[a] for a in range(3)], 0)[:, None] * tab[f][((i[0] + c[0]) * SIZE[1] + i[1] + c[1]) * SIZE[2] + i[2] + c[2]]
    return out

_lib = None
def fast():
    global _lib
    if _lib is None: at = tempfile.mkdtemp(prefix='simcap-four-'); out = os.path.join(at, 'four.so'); subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-fno-finite-math-only', '-shared', '-fPIC', '-o', out, f'{HERE}/simcap-puck-four.cpp'], check=True); _lib = ctypes.CDLL(out); shutil.rmtree(at)
    return _lib
def could_be(tab, z, sure, like, seed, hands=HANDS, moves=MOVES, least=LEAST, show=1000):
    """the hands [show,15] that could have given the reading z [m], and how it went: steps, and the share of moves taken at the end"""
    places, goes, chol = like; tab = np.ascontiguousarray(tab, np.float32); places, chol, z, sure = [arr(np.ascontiguousarray(v)) for v in (places, chol, z, sure)]; out, took = np.zeros((show, 16)), np.zeros(3); on = np.flatnonzero(np.diag(sure)); root = np.zeros_like(sure); root[np.ix_(on, on)] = np.linalg.cholesky(np.linalg.inv(sure[np.ix_(on, on)])) if len(on) else 0; size = np.array(SIZE, np.int32)
    n = fast().narrowed(ptr(tab), tab.shape[-1], ptr(size), ptr(arr(LOW)), ptr(arr(STEP)), len(z), ptr(places), ptr(goes), len(Z), ptr(chol), len(chol), ptr(z), ptr(sure), hands, moves, ctypes.c_double(least), ptr(arr(root)), ctypes.c_uint64(seed), show, ptr(out), ptr(took)); return out[:, :15], out[:, 15] / max(1, len(on)), float(took[0])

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
        col = [3 * i + a for i in WHICH[name] for a in range(3)]; t = np.ascontiguousarray(tab[..., col]); clean = read(t, x)
        for err in errors:
            t0 = time.time(); z, sure, past = noisy(clean, ERRORS.get(err) or (float(err), 0.), err not in ERRORS, s + 17); right, says, took, near = [], [], [], []
            for j in range(10): y, miss, share = could_be(t, z[j], sure[j], like, 100 * s + j, **how); fit = miss < 9; near.append(fit.mean()); y = y[fit] if fit.any() else y; h, c = M.answer(L.bends(hand(y)).numpy(), None, np.ones(len(y)), torch.Generator().manual_seed(s + j)); right.append(np.abs(h.double().numpy() - true[j]) < .2); says.append(c); took.append(share)
            r = np.array(right); out['cells'][f'{name} {err}'] = dict(right=[int(v) for v in r.all(1)], each=[[int(v) for v in r[:, f]] for f in range(5)], sure=[round(v, 2) for v in says], past=round(float(past), 2), moves=round(min(took), 2), fit=round(float(np.mean(near)), 2), seconds=round(time.time() - t0, 1))
    return out

if __name__ == '__main__':
    torch.set_num_threads(1); out, kind, seed, first, last, layouts, errors = sys.argv[1:8]; like = plausible(kind); res = []
    for k in range(int(first), int(last)):
        t0 = time.time(); res.append(one(kind, int(seed), k, layouts.split(','), errors.split(','), like)); print(kind, k, {n: 10 * sum(v['right']) for n, v in res[-1]['cells'].items()} if kind != 'people' else 'done', round(time.time() - t0), 's', flush=True)
        json.dump(dict(kind=kind, thumb=os.environ.get('THUMB', 'stopped'), people=int(seed), hands=HANDS, places={n: [[round(c, 2) for c in p] for p in LAYOUTS[n]] for n in layouts.split(',')}, errors={e: ERRORS.get(e) or [float(e), 0] for e in errors.split(',')}, sessions=res), open(out, 'w'))
