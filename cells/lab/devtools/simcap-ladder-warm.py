"""Can a warm-up of strokes and rests teach the fit well enough for free movement to be read? (31 December 2026, practice only: made-up movement and practice wearers. It is no part of step 5's rule.) No network, no training.

  python3 devtools/simcap-ladder-warm.py OUT.json KIND PEOPLE FIRST LAST [cold]          cold: no warm-up either, the linked search on its own
  ... OUT.json strokes PEOPLE FIRST LAST teach     what each wearer's 20 seconds of made-up strokes teach of the fit, and nothing else. No recorded movement is needed, so it can run anywhere
  TAUGHT=TEACH.json ... OUT.json KIND PEOPLE FIRST LAST taught     the linked search reads KIND with what teach saved, taken as right. KNOBS={"n":3000} follows that many hands, not 400,000: about 13 times faster than live on one core
  ... OUT.json KIND PEOPLE FIRST LAST alone     as cold, once, for a test: only the try foreseen best is marked
  two, and limit or careful, after any of these but alone and cold     a second sensor too; and each only as far as its chip can read, a reading past that being missing
  unlike=build (or joints, touch, build+joints+touch, build:.5 for half as much)     the true hand is not the one the search believes in (simcap-ladder-unlike.py). KNOBS={"warm":{"noise":3,"share":.03},"noise":8,"share":.03}: what is allowed for
teach, taught and alone write what simcap-ladder-score.py reads.

Nobody tells the search the fit. A wearer's warm-up is 20 or 40 seconds of strokes and rests, each finger in its own time, once or several times over, each with a room of its own, read by today's search, which starts each time from what it learned before. Then the
linked search reads KIND (made, together, ...) with what was learned, taken as right and the readings trusted less ('plain'), or with every possible hand carrying what is still unsure of the fit ('each'). Beside them, the same told the fit.
"""
import ctypes, importlib.util, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s_ = importlib.util.spec_from_file_location('moving', f'{HERE}/simcap-ladder-moving.py'); M = importlib.util.module_from_spec(s_); s_.loader.exec_module(M); F, W, D, HZ = M.F, M.W, M.D, M.HZ
WAYS = 26; ptr, arr = F.ptr, F.arr; floats = lambda v: v.ctypes.data_as(ctypes.POINTER(ctypes.c_float))

def fairer(cov, power=.35):
    """the search is sure of the fit to a thousandth where it is right to a twentieth, and right about the rest: its doubt to this power is fair on practice wearers 8200 0 to 3"""
    w, V = np.linalg.eigh((cov + cov.T) / 2); return (V * np.maximum(w, 1e-12) ** power) @ V.T

def warm_up(seed, k, take, T=500, first=None):
    _, b, z, gyro, _ = next(sessions('strokes', seed, k, T=T, take=take)); z = M.within(z, LIMIT) if LIMIT else z; x, c, w, u, e = F.follow(z, SENSORS, 1., 60, None, 10 * seed + k, first, every=5, gyro=gyro, **KNOBS.get('warm', {})); C = F.learned()[1]; v = w[-1] / w[-1].sum(); mean = v @ u[-1]; d = u[-1] - mean
    g = torch.Generator().manual_seed(k); right = ''.join(str(int(((M.answer(x[j], c[j], w[j], g)[0] - b[5 * j + 4]).abs() < .2).all())) for j in range(len(x))); return mean, fairer(C + (v[:, None] * d).T @ d), right

SENSORS, LIMIT, UNLIKE = 1, False, None                                                         # 'two', 'limit' and 'unlike=build' on the command line
_other = None
def sessions(kind, seed, k, **o):
    """session k: the ladder's own, or one of a hand that is not quite the one the search believes in (simcap-ladder-unlike.py)"""
    global _other
    if not UNLIKE: yield from M.sessions(kind, seed, k, k + 1, SENSORS, **o); return
    if _other is None: s = importlib.util.spec_from_file_location('unlike', f'{HERE}/simcap-ladder-unlike.py'); _other = importlib.util.module_from_spec(s); s.loader.exec_module(_other)
    what, _, size = UNLIKE.partition(':')
    for *v, sessions.off in _other.sessions(kind, seed, k, k + 1, what, float(size or 1), SENSORS, **o): yield v
def tables(U): w = F.worn(torch.from_numpy(np.atleast_2d(U)).double(), 1., torch.float32); w['nail'] = False; t, d = F.felt(w, SENSORS); return t.double().numpy(), d.double().numpy()
def reads(U, b): t, d = tables(U); t, d = F.C_.table(torch.from_numpy(t[0]).float(), torch.from_numpy(d[0]).float()); return D.added(t, d, b, SENSORS).permute(1, 0, 2).flatten(1).double().numpy()

_lib = None
def fast():
    global _lib
    if _lib is None:
        at = tempfile.mkdtemp(prefix='simcap-taught-'); out = os.path.join(at, 'taught.so'); subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-fno-finite-math-only', '-funroll-loops', '-shared', '-fPIC', '-o', out, f'{HERE}/simcap-ladder-taught.cpp'], check=True); _lib = ctypes.CDLL(out); shutil.rmtree(at); _lib.taughtglide.restype = ctypes.c_double
    return _lib

def unsure(mean, cov, about=None):
    """the ways of the fit that change the readings most, as the warm-up left them, each about 1: the tables, how each way changes them [5,41,3,WAYS] and [3,WAYS], what the rest amount to, uT, the ways themselves [WAYS,55], and where the
    expected fit is among them. about: lines are drawn about this fit rather than the expected one"""
    expected = mean; mean = mean if about is None else about
    L = np.linalg.cholesky(cov + 1e-9 * np.eye(55)); t, d = tables(np.r_[mean + .3 * L.T, mean - .3 * L.T]); J = np.nan_to_num(np.concatenate([(t[:55] - t[55:]).reshape(55, -1), 3 * (d[:55] - d[55:])], 1) / .6); U, s, _ = np.linalg.svd(J, full_matrices=False); V = (L @ U).T[:WAYS]
    t, d = tables(np.r_[mean + V, mean - V, mean[None]]); half = lambda a: np.ascontiguousarray(np.moveaxis((a[:WAYS] - a[WAYS:2 * WAYS]) / 2, 0, -1), np.float32); return t[-1], d[-1], half(t), half(d), float((s[WAYS:] ** 2).sum() / J.shape[1]) ** .5, V, np.ascontiguousarray((U.T @ np.linalg.solve(L, expected - mean))[:WAYS], np.float32)

def taught(z, gyro, mean, cov, seed=1, n=200000, every=5, link=None, show=2000, curve=.1, noise=None, about=None, **knobs):
    """as simcap-ladder-moving.py's glide, but every hand is unsure of the fit too. Also gives what was learned of the fit [55]"""
    tab, mid, st, sd, left, V, start = unsure(mean, cov, about); learned = np.zeros(WAYS + WAYS ** 2); q = {**M.KNOBS, **knobs}; T, m = z.shape; A, Q = zip(*[M.step(s, *((.02, .02) if i == 0 else (q['coast'], q['push']))) for i, s in enumerate([q['still'], *q['paces']])]); a = [arr(np.ascontiguousarray(v)) for v in (np.stack(A), np.stack(Q), np.eye(5) if link is None else link, np.array([q['on'], q['off'], q['swap'], q['all'], 0.]) / HZ)]
    z, tab, mid, gyro = [arr(v) for v in (z, tab, mid, gyro)]; X = np.zeros((T // every, show, 5)); seen = fast().taughtglide(ptr(z), T, m, ptr(tab), ptr(mid), floats(st), floats(sd), ctypes.c_double(curve), floats(start), ptr(learned), ptr(gyro), len(A), *[ptr(v) for v in a], ctypes.c_double(noise or (q['noise'] ** 2 + left ** 2) ** .5), n, max(10, int(q['few'] * n)), every, show, None, ctypes.c_uint64(seed), ptr(X)); return X, seen, (mean if about is None else about) + learned[:WAYS] @ V

def cold(z, gyro, seed=1, n=100000, link=None, tries=6, passes=3, **knobs):
    """nobody tells the fit and nothing teaches it: several tries from nothing, each gone over again with the lines drawn about the fit it came to; what was foreseen best is to be believed. All of them [tries][passes] (possible hands, foreseen, fit)"""
    out = []
    for go in range(tries):
        out.append([]); about = None
        for again in range(passes): out[-1].append(taught(z, gyro, np.zeros(55), np.eye(55), seed + 1000 * go + 100000 * again, n, 5, link, about=about, **knobs)); about = np.clip(out[-1][-1][2], -2.5, 2.5)
    return out

def magnet():
    """tells the second compiled part the magnet's shape, as simcap-ladder-find.py's fast() tells the first"""
    q = F.L.nodes(torch.float64, 'cpu'); r2, z = (q * q).sum(1), q[:, 2]; c = [3 * float(((3 * z ** 2 - r2) / 2).mean()), 5 * float(((35 * z ** 4 - 30 * z ** 2 * r2 + 3 * r2 ** 2) / 8).mean()), 7 * float(((231 * z ** 6 - 315 * z ** 4 * r2 + 105 * z ** 2 * r2 ** 2 - 5 * r2 ** 3) / 16).mean())]
    usual = F.L.wearings(1, torch.Generator().manual_seed(0), ranges=F.N.ranges(0.))['D'][0]; fast().magnet(*[ctypes.c_double(v) for v in c + [.1 * F.L.MOMENT]], ptr((usual @ F.N.SECOND).double().numpy()))

def marked(X, b, seed):
    g = torch.Generator().manual_seed(seed); said = [M.answer(v, None, np.ones(len(v)), g) for v in X]; h = torch.stack([v[0] for v in said]); return ''.join(str(int(v)) for v in ((h - b[4::5]).abs() < .2).all(1)), [round(v[1], 2) for v in said]
main = lambda right: round(100 * float(np.mean([int(c) for c in right[54::5]])), 1)

def one(kind, seed, k, hands=(400000, 200000), plans=dict(one=[500], long=[1000], three=[500, 500, 500])):
    _, b, z, gyro, tabs = next(sessions(kind, seed, k)); z = M.within(z, LIMIT) if LIMIT else z; link = M.linked(); true = W.numbers(24, seed)[k].numpy(); at = b[::5]; real = reads(true, at) + (sessions.off.numpy()[::5] if UNLIKE else 0); r = dict(session=k); s = 10 * seed + k; magnet(); hands = (KNOBS.get('n', hands[0]), hands[1]); allow = [(n, 0.) for n in ((4., 10.) if SENSORS == 1 else (1., 2., 4., 8.))]; allow = KNOBS.get('tries', allow)
    X, seen = M.glide(z, *tabs, gyro, s, hands[0], 5, link, noise=allow[-1][0] if UNLIKE else .6, share=allow[-1][1]); right, _ = marked(X, b, s); r['told'] = dict(score=main(right), right=right, foreseen=round(seen))
    for name, plan in plans.items():
        t0 = time.time(); first = None; r[name] = q = dict(strokes=[], off=[])
        try:
            for take, T in enumerate(plan): *first, right = warm_up(seed, k, take + 1, T, first); e = np.abs(reads(first[0], at) - real); q['strokes'].append(round(100 * np.mean([int(c) for c in right[-50:]]))); q['off'].append([round(float((e ** 2).mean() ** .5), 1), round(float(np.median(e)), 1)])
        except AssertionError: q['broke'] = True; continue
        q['warm_seconds'] = round(time.time() - t0); t, d = tables(first[0])
        for noise, share in allow: X, seen = M.glide(z, t[0], d[0], gyro, s, hands[0], 5, link, noise=noise, share=share); right, sure = marked(X, b, s); q[f'plain {noise:g}' + f' {share:g}' * (share > 0)] = dict(score=main(right), right=right, sure=sure[54::5], foreseen=round(seen))
        if SENSORS > 1: continue                                                                 # 'each' knows one sensor only
        X, seen, _ = taught(z, gyro, *first, s, hands[1], 5, link); right, sure = marked(X, b, s); q['each'] = dict(score=main(right), right=right, sure=sure[54::5], foreseen=round(seen))
    return r

def one_cold(kind, seed, k, **ways):
    _, b, z, gyro, tabs = next(M.sessions(kind, seed, k, k + 1)); link = M.linked(); true = W.numbers(24, seed)[k].numpy(); at = b[::5]; real = reads(true, at); s = 10 * seed + k; magnet(); r = dict(session=k, tries=[])
    X, seen = M.glide(z, *tabs, gyro, s, 400000, 5, link); right, _ = marked(X, b, s); r['told'] = dict(score=main(right), right=right, foreseen=round(seen))
    for t in cold(z, gyro, s, link=link, **ways): r['tries'].append([dict(zip(('score', 'right', 'foreseen', 'off'), (main(q), q, round(e), round(float(np.median(np.abs(reads(u, at) - real))), 1)))) for X, e, u in t for q in [marked(X, b, s)[0]]])
    best = max((q for t in r['tries'] for q in t), key=lambda q: q['foreseen']); r['cold'] = best; return r

def answers(X, s): g = torch.Generator().manual_seed(s); return [M.answer(v, None, np.ones(len(v)), g) for v in X]

def one_teach(kind, seed, k):
    t0 = time.time()
    try: mean, _, right = warm_up(seed, k, 1)
    except AssertionError: return dict(session=k, broke=True)                                    # nothing learned: what follows counts as wrong
    return dict(session=k, fit=[float(v) for v in mean], strokes=right, seconds=round(time.time() - t0))

def one_taught(kind, seed, k):
    t0 = time.time(); fit = {v['session']: v.get('fit') for v in json.load(open(os.environ['TAUGHT']))['sessions']}[k]; _, b, z, gyro, _ = next(sessions(kind, seed, k)); z = M.within(z, LIMIT) if LIMIT else z; s = 10 * seed + k
    if fit is None: return M.marks(None, b, k, kind, t0, None)
    t, d = tables(np.array(fit)); X, seen = M.glide(z, t[0], d[0], gyro, s, KNOBS.get('n', 400000), 5, M.linked(), noise=KNOBS.get('noise', 4.), share=KNOBS.get('share', 0.)); return M.marks(answers(X, s), b, k, kind, t0, seen)

def one_alone(kind, seed, k):
    t0 = time.time(); _, b, z, gyro, _ = next(M.sessions(kind, seed, k, k + 1)); s = 10 * seed + k; magnet(); X, seen, _ = max((q for t in cold(z, gyro, s, link=M.linked(), **KNOBS) for q in t), key=lambda q: q[1]); return M.marks(answers(X, s), b, k, kind, t0, seen)

KNOBS = json.loads(os.environ.get('KNOBS', '{}'))
if __name__ == '__main__':
    torch.set_num_threads(1); SENSORS, LIMIT = 1 + ('two' in sys.argv), next((v for v in sys.argv if v in ('limit', 'careful')), False); UNLIKE = next((v[7:] for v in sys.argv if v.startswith('unlike=')), None); sys.argv = [v for v in sys.argv if v not in ('two', 'limit', 'careful') and not v.startswith('unlike=')]; out, kind = sys.argv[1:3]; seed, first, last = map(int, sys.argv[3:6]); res = []
    for k in range(first, last):
        t0 = time.time(); how = sys.argv[6] if len(sys.argv) > 6 else ''
        if how in ('teach', 'taught', 'alone'):
            res.append(dict(teach=one_teach, taught=one_taught, alone=one_alone)[how](kind, seed, k)); r = res[-1]; print(how, kind, k, r.get('right', r.get('strokes', 'broke'))[4::5], 'foreseen', r.get('foreseen'), r.get('seconds'), 's', flush=True)
            json.dump(dict(search='linked', moves=kind, people=seed, told=False, **({} if how == 'alone' else dict(warm=True)), **(dict(limit=LIMIT) if LIMIT else {}), **(dict(unlike=UNLIKE) if UNLIKE else {}), **(dict(second=os.environ['SECOND']) if os.environ.get('SECOND') else {}), sensors=SENSORS, kept=KNOBS.get('n', 400000) if how == 'taught' else KNOBS.get('n', 100000), knobs=KNOBS, every=5, sessions=res), open(out, 'w')); continue
        if 'cold' in sys.argv: res.append(one_cold(kind, seed, k, **KNOBS)); r = res[-1]; print(kind, k, 'told', r['told']['score'], r['told']['foreseen'], 'cold', r['cold']['score'], r['cold']['foreseen'], [[(q['score'], q['foreseen'], q['off']) for q in t] for t in r['tries']], round(time.time() - t0), 's', flush=True); json.dump(dict(moves=kind, people=seed, cold=True, sessions=res), open(out, 'w')); continue
        res.append(one(kind, seed, k, **(dict(plans=dict(one=[KNOBS.get('strokes', 500)])) if SENSORS > 1 else {}))); r = res[-1]; print(kind, k, 'told', r['told']['score'], {n: {'off': v['off'], **{w: q['score'] for w, q in v.items() if isinstance(q, dict)}} for n, v in r.items() if isinstance(v, dict) and n != 'told'}, round(time.time() - t0), 's', flush=True); json.dump(dict(moves=kind, people=seed, warm=True, unlike=UNLIKE, knobs=KNOBS, sessions=res), open(out, 'w'))
