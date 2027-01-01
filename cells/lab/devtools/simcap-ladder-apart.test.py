"""python3 devtools/simcap-ladder-apart.test.py: checks the search with two numbers a digit on made-up movement, in about a minute"""
import importlib.util, os, numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('apart', f'{HERE}/simcap-ladder-apart.py'); A = importlib.util.module_from_spec(s); s.loader.exec_module(A); U, M, D, L = A.U, A.M, A.D, A.L; torch.set_num_threads(4); bad = 0
def ok(what, yes, *more):
    global bad; bad += not yes; print('ok ' if yes else 'BAD', what, *more, flush=True)
g = torch.Generator().manual_seed(3); w = A.wearer(41, 2); tab, mid = A.tables(w); x = torch.rand(4000, 10, generator=g); x[:, 5] -= A.SWING; x[:, 6:] = .8 * (x[:, 6:] - .5)
def read(x):
    """what the compiled part makes of ten numbers, done slowly"""
    r = mid.expand(len(x), -1).clone(); step = (A.HIGH - A.LOW) / (A.G - 1)
    for f in range(5):
        p, q = (x[:, f] + x[:, 5 + f] / 2, x[:, f] - x[:, 5 + f] / 2) if f else (x[:, 0], x[:, 5] + A.SWING); p, q = (p - A.LOW) / step, (q - A.LOW) / step; i, j = p.long().clamp(0, A.G - 2), q.long().clamp(0, A.G - 2); u, v = (p - i)[:, None], (q - j)[:, None]; t = tab[f]
        r += (1 - u) * ((1 - v) * t[i, j] + v * t[i, j + 1]) + u * ((1 - v) * t[i + 1, j] + v * t[i + 1, j + 1])
    return r
ok('ten numbers and back', float((A.numbers(A.joints(x)) - x).abs().max()) < 1e-4)
ok('joints that bend together are the ladder\'s own hand', float((A.joints(torch.cat([x[:, :5], torch.zeros(4000, 5)], 1)) - D.hand(x[:, :5])).abs().max()) < 1e-3)
off = (read(x) - U.added(A.joints(x)[None], w, U.HALF[None])[0]).abs().amax(1); ok('the tables read as the hand does, but for the few places where the thumb slips past a finger and its magnet jumps', float(off.median()) < .5 and float(off.quantile(.95)) < 10 and float((off > 30).float().mean()) < .03, [round(float(off.quantile(v)), 2) for v in (.5, .95)], round(float((off > 30).float().mean()), 4))
_, b, z, gyro, tabs, _ = next(U.sessions('made', 41, 2, 3, '', T=200)); two = (read(torch.cat([b, torch.zeros(200, 5)], 1).float()) - D.added(*A.F.C_.table(*tabs), b, 2).permute(1, 0, 2).flatten(1)).abs().amax(1); ok('and the same as the one-number tables where joints bend together', float(two.median()) < 1 and float(two.quantile(.9)) < 10, [round(float(two.quantile(v)), 2) for v in (.5, .9, 1.)])
link = A.linked(); ok('how alike the speeds are can be drawn from', np.linalg.eigvalsh(link).min() > .01 and link[1, 2] > .5)
hit = lambda X, b: float(np.mean([(np.abs(np.median(v[:, :5], 0) - b[5 * j + 4].numpy()) < .2).all() for j, v in enumerate(X)]))
go = lambda *a, n=20000, **o: A.glide(z, tab, mid, gyro, *a, link=link, n=n, noise=2., share=.01, **o); X, seen = go(); ok('it reads movement whose joints bend together', hit(X, b) > .6, round(hit(X, b), 2), round(seen)); Y, again = go(); ok('twice the same', np.array_equal(X, Y) and seen == again)
_, b2, z, gyro, _, _ = next(U.sessions('made', 41, 2, 3, 'joints', T=200)); X, free = go(); _, held = go(near=b2.double()); ok('held to the true bends it still finds a way through', np.isfinite(held) and held > free - 200, round(free), round(held))
z[50:60, 3:] = float('nan'); X, _ = go(); ok('a sensor past its limit does not break it', np.isfinite(X).all())
_, b, z, gyro, _, _ = next(U.sessions('made', 8200, 2, 3, 'joints')); raw = float(z.abs().max()); z = M.within(z); t2, m2 = A.tables(A.wearer(8200, 2)); X, seen = A.glide(z[250:], t2, m2, gyro[250:], link=link, n=2000, noise=8., share=.04); ok('a magnet that all but touches a sensor does not break it either', np.isfinite(X).all() and seen > -1e6 and raw > 1e5, round(raw), round(seen))
print('all fine' if not bad else f'{bad} BAD'); raise SystemExit(bool(bad))
