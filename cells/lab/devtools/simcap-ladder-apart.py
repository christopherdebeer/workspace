"""The linked search with two numbers a digit, for joints that do not bend together (1 January 2027; step 7 of static/simcap/2026-12-29-ladder-v1.md). It is told how the device is worn. No network, no training.

  python3 devtools/simcap-ladder-apart.py OUT.json KIND PEOPLE FIRST LAST [HOW ...]
  HOW: single     step 6's search, one number a digit, told the same fit
       held       only hands within .2 of the true bends are kept: a check on whether the true movement was there to be found
       plain      joints that do bend together, which both searches should read
       limit      each sensor reads only as far as its chip can
KNOBS={"n":50000,"noise":4,"share":.02,...}: how many possible hands, what is allowed for besides the sensors' noise, and the other numbers of KNOBS below. Two sensors always. Writes what simcap-ladder-score.py reads, and for the thumb's swing whether it was within .2 (10 degrees).

The ten numbers: the five bends; the thumb's swing across the palm, 50 degrees being 1; for each finger how much further its knuckle has gone than its second joint, each as a share of its own way. The last joint is taken to follow the second. Fingers going sideways and the
thumb's last joint are left out.
"""
import ctypes, importlib.util, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s_ = importlib.util.spec_from_file_location('unlike', f'{HERE}/simcap-ladder-unlike.py'); U = importlib.util.module_from_spec(s_); s_.loader.exec_module(U); M, F, W, L, D = U.M, U.F, U.W, U.L, U.D; HZ, ptr, arr = M.HZ, F.ptr, F.arr
G, LOW, HIGH, SWING, MOST = 129, -.3, 1.3, .34, 30000.                                                         # the tables' square, close enough together for the places where the thumb slips past a finger and its magnet jumps; the swing of the hand that bends as one, 17 of 50 degrees. MOST: uT, far past what either chip reads
# second: how fast the swing and a finger's difference go beside its bend, from our own made-up movement. together: how strongly a finger's two joints keep together. past: how far a single joint may go beyond open and closed
KNOBS = dict(M.KNOBS, n=100000, noise=4., share=.02, second=(.55, 1.25), together=.02, past=.3)

def joints(x):
    """the 19 joints [N,19] of ten numbers [N,10]"""
    P = D.hand(x[:, :5]); P[:, 1] = 50 * (x[:, 5] + SWING)
    for k in range(4): o = 3 + 4 * k; a, b = x[:, 1 + k] + x[:, 6 + k] / 2, x[:, 1 + k] - x[:, 6 + k] / 2; P[:, o], P[:, o + 1], P[:, o + 2] = 4 + 66 * a, 5 + 76 * b, .64 * (5 + 76 * b)
    return P
def numbers(P):
    """and back: the ten numbers of joints P [T,19]; the swing past 50 degrees counts as bend, as it always has"""
    q = P[:, 3:].unflatten(-1, (4, 4)); return torch.cat([L.bends(P), P[:, 1:2].clamp(max=50) / 50 - SWING, (q[..., 0] - 4) / 66 - (q[..., 1] - 5) / 76], 1)

def tables(w, sensors=2):
    """what each digit adds as its two joints go their own ways, the other four half bent: [5,G,G,3 a sensor] and [3 a sensor]. w: one wearer"""
    v = torch.linspace(LOW, HIGH, G); a, b = [u.flatten() for u in torch.meshgrid(v, v, indexing='ij')]; half = U.HALF[None]; tab = []
    with torch.no_grad():
        mid = U.whole(half, w, sensors)[0, 0]
        for f in range(5):
            x = torch.zeros(G * G, 10); x[:, :5] = .5
            if f: x[:, f], x[:, 5 + f] = (a + b) / 2, a - b
            else: x[:, 0], x[:, 5] = a, b - SWING
            P = half[0].expand(G * G, 19).clone(); P[:, U.OWN[f]] = joints(x)[:, U.OWN[f]]; tab.append(torch.cat([U.whole(p[None], w, sensors)[0] for p in P.split(1000)]) - mid)
    t = torch.stack(tab).view(5, G, G, sensors, 3).double(); return (t * (MOST / t.norm(dim=-1, keepdim=True).clamp(min=MOST))).flatten(3), mid.double()          # a magnet all but inside a sensor would give numbers no search can work with

def linked():
    """how alike the ten numbers' speeds are, in our own made-up movement"""
    import simcap_life
    x = torch.stack([numbers(P) for P in list(simcap_life.KINDS.values())[0](60, 750, torch.Generator().manual_seed(77))]); v = (x[:, 5:] - x[:, :-5])[:, 25:].flatten(0, 1); v = v[v.abs().sum(1) > .02]; return .98 * torch.corrcoef(v.T).double().numpy() + .02 * np.eye(10)

_lib = None
def fast():
    global _lib
    if _lib is None:
        at = tempfile.mkdtemp(prefix='simcap-apart-'); out = os.path.join(at, 'apart.so'); subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-fno-finite-math-only', '-funroll-loops', '-shared', '-fPIC', '-o', out, f'{HERE}/simcap-ladder-apart.cpp'], check=True); _lib = ctypes.CDLL(out); shutil.rmtree(at); _lib.apartglide.restype = ctypes.c_double
    return _lib

def glide(z, tab, mid, gyro, seed=1, every=5, link=None, near=None, show=2000, **knobs):
    """as simcap-ladder-moving.py's: every few readings `show` of the possible hands [marks,show,10], and how well all was foreseen (log)"""
    q = {**KNOBS, **knobs}; T, m = z.shape; speeds = [q['still'], *q['paces']]; A, Q = [], []
    for share in (1., *q['second']):
        for i, s in enumerate(speeds): a, b = M.step(s * (share if i else 1.), *((.02, .02) if i == 0 else (q['coast'], q['push']))); A.append(a); Q.append(b)
    a = [arr(np.ascontiguousarray(v)) for v in (np.stack(A), np.stack(Q), linked() if link is None else link, np.r_[np.array([q['on'], q['off'], q['swap'], q['all']]) / HZ, q['noisier'], q['share'] ** 2], np.array([q['together'], q['past']]))]
    z, tab, mid, gyro, near = [arr(v) for v in (z, tab, mid, gyro, near)]; X = np.zeros((T // every, show, 10)); d = ctypes.c_double; n = int(q['n'])
    seen = fast().apartglide(ptr(z), T, m, ptr(tab), ptr(mid), G, d(LOW), d((HIGH - LOW) / (G - 1)), d(SWING), ptr(gyro), len(speeds), *[ptr(v) for v in a], d(q['noise']), n, max(10, int(q['few'] * n)), every, show, ptr(near), ctypes.c_uint64(seed), ptr(X)); return X, seen

def wearer(seed, k, n=24): w = F.worn(W.numbers(n, seed), 1., torch.float32); w['nail'] = False; return {a: v[k:k + 1] if torch.is_tensor(v) and v.dim() and len(v) == n else v for a, v in w.items()}

def one(kind, seed, k, how, link):
    t0 = time.time(); _, b, z, gyro, tabs, _ = next(U.sessions(kind, seed, k, k + 1, '' if 'plain' in how else 'joints')); s = 10 * seed + k; z = M.within(z) if 'limit' in how else z; near = b.double() if 'held' in how else None
    if 'single' in how: q = {a: v for a, v in MINE.items() if a in M.KNOBS}; X, seen = M.glide(z, *tabs, gyro, s, MINE.get('n', 400000), 5, M.linked(), near, **q)
    else: X, seen = glide(z, *tables(wearer(seed, k)), gyro, s, link=link, near=near, **MINE)
    g = torch.Generator().manual_seed(s); said = [M.answer(v[:, :5], None, np.ones(len(v)), g) for v in X]; r = M.marks(said, b, k, kind, t0, seen)
    if X.shape[2] > 5:                                                                           # the swing that goes with the hand it says
        P = D.hand(b) if 'plain' in how else U.joints(kind, k, s, b); true = P[4::5, 1].clamp(max=50) / 50 - SWING; its = torch.tensor([float(np.median(v[close, 5])) if (close := (np.abs(v[:, :5] - h.numpy()) < .2).all(1)).any() else 9. for v, (h, _) in zip(X, said)]); r['swing'] = ''.join(str(int(v)) for v in (its - true).abs() < .2)
    return r

MINE = json.loads(os.environ.get('KNOBS', '{}'))
if __name__ == '__main__':
    torch.set_num_threads(1); out, kind = sys.argv[1:3]; seed, first, last = map(int, sys.argv[3:6]); how = sys.argv[6:]; assert set(how) <= {'single', 'held', 'plain', 'limit'}, how; link = None if 'single' in how else linked(); res = []
    for k in range(first, last):
        res.append(one(kind, seed, k, how, link)); r = res[-1]; main = lambda t: round(100 * float(np.mean([int(c) for c in t[54::5]])), 1); print(*how, kind, k, main(r['right']), 'swing', r.get('swing') and main(r['swing']), 'foreseen', r['foreseen'], r['seconds'], 's', flush=True)
        json.dump(dict(search='linked' if 'single' in how else 'apart', moves=kind, people=seed, told=True, **(dict(unlike='joints') if 'plain' not in how else {}), **(dict(limit='limit') if 'limit' in how else {}), **(dict(held=True) if 'held' in how else {}), sensors=2, kept=MINE.get('n', 400000 if 'single' in how else KNOBS['n']), knobs=MINE, every=5, sessions=res), open(out, 'w'))
