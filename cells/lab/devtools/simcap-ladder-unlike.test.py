"""python3 devtools/simcap-ladder-unlike.test.py: checks simcap-ladder-unlike.py on made-up movement, in under a minute"""
import importlib.util, os, numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('unlike', f'{HERE}/simcap-ladder-unlike.py'); U = importlib.util.module_from_spec(s); s.loader.exec_module(U); M, F, L, D = U.M, U.F, U.L, U.D; torch.set_num_threads(1); bad = 0
def ok(what, yes, *more):
    global bad; bad += not yes; print('ok ' if yes else 'BAD', what, *more, flush=True)
one = lambda *a, **o: next(U.sessions('strokes', 41, 2, 3, *a, T=100, **o))

w = F.worn(U.W.numbers(24, 41), 1., torch.float32); w['nail'] = False; tab, mid = F.felt(w, 2); me = {a: v[2:3] if torch.is_tensor(v) and v.dim() and len(v) == 24 else v for a, v in w.items()}; b = torch.randint(41, (100, 5), generator=torch.Generator().manual_seed(1)) / 40
ok("the search's own hand reads as the ladder's tables say, at every bend they hold", (U.added(D.hand(b)[None], me, U.HALF[None])[0] - D.added(*F.C_.table(tab[2], mid[2]), b, 2).permute(1, 0, 2).flatten(1)).abs().max() < .1)
plain = next(M.sessions('strokes', 41, 2, 3, 2, T=100)); ok('no difference, or one of size 0, changes nothing', torch.equal(one('')[2], plain[2]) and float(one('build', 0.)[-1].abs().max()) < 1e-3)
x = one('build+joints+touch'); ok('the movement, the room and the gyro stay as they were', torch.equal(x[1], plain[1]) and torch.equal(x[3], plain[3]) and torch.allclose(x[2] - x[-1], plain[2]))
P = U.joints('made', 2, 412, x[1]); ok('joints that do not bend together still make the same bends', float((L.bends(P) - x[1]).abs().max()) < 1e-3 and float((P - D.hand(x[1])).abs().max()) > 5, float((P - D.hand(x[1])).abs().max()))
q = U.drawn(24, 48); k = {a: v[2:3] for a, v in q.items()}; ok('a hand is made one way for good: the same differences each time, others for the next wearer', torch.equal(U.drawn(24, 48)['knuckle'], q['knuckle']) and not torch.equal(q['knuckle'][0], q['knuckle'][1]))
two = lambda a, b: float(torch.corrcoef(torch.stack([q[a].flatten(), q[b].flatten()]))[0, 1]); ok("a finger's three joints differ each in its own way", max(abs(two(*v)) for v in (('first', 'second'), ('first', 'last'), ('second', 'last'))) < .3, [round(two(*v), 2) for v in (('first', 'second'), ('first', 'last'), ('second', 'last'))])
o, c = U.bent(D.hand(torch.zeros(1, 5))[None], k), U.bent(D.hand(torch.ones(1, 5))[None], k); ok('each joint goes its own way, by about the share it should', abs(float(((c - o)[0, 0, 3::4] / 66).std()) - .1) < .08 and abs(float((c - o)[0, 0, 3] / 66 - k['first'][0, 1])) < 1e-4)
far = [float(one('build', s)[-1].abs().median()) for s in (.25, 1.)]; ok('a hand made more differently reads more differently', far[1] > 2 * far[0], far)
print('all fine' if not bad else f'{bad} BAD'); raise SystemExit(bool(bad))
